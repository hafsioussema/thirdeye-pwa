import { describe, expect, it, vi } from 'vitest';
import { Role } from '@/lib/auth/roles';
import { GUARDED, type RouteOptions, type Access } from '@/lib/http/route';
import { idParams } from '@/lib/users/schemas';
import { POST as scanRouteHandler } from '@/app/api/campaigns/[id]/expenses/scan/route';
import { extractFromText, scanReceipt } from './receipt-scan';
import { scanReceiptResponse } from './schemas';
import type { Principal } from '@/lib/auth/principal';
import * as service from './service';
import * as gemini from '@/lib/ai/gemini';
import { Types } from 'mongoose';

describe('Receipt OCR & Scan (IA Vision)', () => {
  describe('extractFromText (NLP / rule-based fallback)', () => {
    it('extracts date, total amount, supplier, reference and category from French invoice text', () => {
      const sampleInvoice = `
        IMPRIMERIE CENTRALE TUNIS
        Avenue Habib Bourguiba, Tunis
        Facture N° FAC-2026-0089
        Date: 12/03/2026
        
        Désignation                Qté   Prix Unit.  Total HT
        Kakemonos personnalisés      4     45.000    180.000 DT
        Comptoir d'accueil pliable  1    120.000    120.000 DT
        
        Total HT : 300.000 DT
        TVA 19% : 57.000 DT
        Droit de timbre : 1.000 DT
        Total TTC : 358,000 DT
        
        Merci de votre confiance.
      `;

      const result = extractFromText(sampleInvoice);
      expect(result.amount).toBe(358);
      expect(result.spentOn).toBe('2026-03-12');
      expect(result.supplier).toBe('IMPRIMERIE CENTRALE TUNIS');
      expect(result.reference).toBe('FAC-2026-0089');
      expect(result.category).toBe('materiel');
    });

    it('extracts supermarket receipt with logistics / fuel category', () => {
      const sampleTicket = `
        STATION SHELL TUNIS AUTOROUTE
        TICKET DE CAISSE
        Date: 2026-01-20
        Réf: TK-9941
        
        Carburant Gasoil 50         75.500 DT
        Net à payer : 75.500 DT
      `;

      const result = extractFromText(sampleTicket);
      expect(result.amount).toBe(75.5);
      expect(result.spentOn).toBe('2026-01-20');
      expect(result.supplier).toBe('STATION SHELL TUNIS AUTOROUTE');
      expect(result.reference).toBe('TK-9941');
      expect(result.category).toBe('logistique');
    });

    it('ignores future dates', () => {
      const sample = `
        CARREFOUR MARKET
        Date: 2099-12-31
        Total: 42.000 DT
      `;
      const result = extractFromText(sample);
      expect(result.spentOn).toBeNull();
      expect(result.amount).toBe(42);
    });
  });

  describe('scanReceiptResponse schema validation', () => {
    it('validates a complete extraction payload', () => {
      const parsed = scanReceiptResponse.safeParse({
        amount: 145.5,
        spentOn: '2026-03-15',
        supplier: 'Bureau Vallée',
        reference: 'FAC-2026-12',
        category: 'materiel',
        confidence: 'high',
      });
      expect(parsed.success).toBe(true);
    });

    it('accepts nullables for unreadable receipt items', () => {
      const parsed = scanReceiptResponse.safeParse({
        amount: null,
        spentOn: null,
        supplier: null,
        reference: null,
        category: null,
        confidence: 'low',
      });
      expect(parsed.success).toBe(true);
    });

    it('rejects invalid amounts with more than 3 decimal places', () => {
      const parsed = scanReceiptResponse.safeParse({
        amount: 145.5004,
        spentOn: null,
        supplier: null,
        reference: null,
        category: null,
        confidence: 'high',
      });
      expect(parsed.success).toBe(false);
    });
  });

  describe('Route Configuration (POST /api/campaigns/[id]/expenses/scan)', () => {
    it('exports route handler guarded for COMPANY role only', () => {
      const opts = (scanRouteHandler as unknown as Record<symbol, RouteOptions<Access, unknown, unknown, unknown>>)[GUARDED];
      expect(opts).toBeDefined();
      expect(opts.access).toEqual([Role.COMPANY]);
      expect(opts.params).toBe(idParams);
      expect(opts.response).toBe(scanReceiptResponse);
    });
  });

  describe('scanReceipt service integration', () => {
    const mockCompany: Principal = {
      id: new Types.ObjectId().toString(),
      email: 'brand@test.tn',
      role: Role.COMPANY,
      sessionId: new Types.ObjectId().toString(),
      isHired: true,
      mustChangePassword: false,
    };
    const campaignId = new Types.ObjectId().toString();

    it('refuses invalid file format (non-image, non-pdf)', async () => {
      vi.spyOn(service, 'findOwn').mockResolvedValueOnce({
        _id: new Types.ObjectId(campaignId),
        archivedAt: null,
      } as Awaited<ReturnType<typeof service.findOwn>>);

      const fakeFile = new File(['text content here'], 'receipt.txt', { type: 'text/plain' });
      await expect(scanReceipt(mockCompany, campaignId, fakeFile)).rejects.toThrow('Le justificatif doit être une image JPEG, PNG, WebP ou un PDF');
    });

    it('refuses archived campaigns', async () => {
      vi.spyOn(service, 'findOwn').mockResolvedValueOnce({
        _id: new Types.ObjectId(campaignId),
        archivedAt: new Date(),
      } as Awaited<ReturnType<typeof service.findOwn>>);

      const fakeFile = new File(['%PDF-1.4 test'], 'receipt.pdf', { type: 'application/pdf' });
      await expect(scanReceipt(mockCompany, campaignId, fakeFile)).rejects.toThrow('Campagne archivée');
    });

    it('parses receipt successfully via Gemini vision', async () => {
      vi.spyOn(service, 'findOwn').mockResolvedValueOnce({
        _id: new Types.ObjectId(campaignId),
        archivedAt: null,
      } as Awaited<ReturnType<typeof service.findOwn>>);

      vi.spyOn(gemini, 'readReceiptGemini').mockResolvedValueOnce({
        amount: 88.5,
        date: '2026-02-14',
        supplier: 'Magasin Général',
        reference: 'TKT-5512',
        category: 'materiel',
        model: 'gemini-3.5-flash-lite',
      });

      // Valid JPEG header bytes
      const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
      const file = new File([jpegBytes], 'ticket.jpg', { type: 'image/jpeg' });

      const res = await scanReceipt(mockCompany, campaignId, file);
      expect(res.amount).toBe(88.5);
      expect(res.spentOn).toBe('2026-02-14');
      expect(res.supplier).toBe('Magasin Général');
      expect(res.reference).toBe('TKT-5512');
      expect(res.category).toBe('materiel');
      expect(res.confidence).toBe('high');
    });
  });
});
