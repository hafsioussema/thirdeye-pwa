import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from 'pdf-lib';
import type { Principal } from '../auth/principal';
import { EngagementResponse } from '@/models/EngagementResponse';
import { EngagementSurvey } from '@/models/EngagementSurvey';
import { type Analytics, type AnalyticsFilter, computeAnalytics, sessionsInScope } from './analytics';
import { companyScope, oid } from './scope';

/** Exports use the same service and scope as the screens: whatever the caller cannot see on screen is not in the file. */

/** A spreadsheet runs a cell that starts with = + - @ as a formula: customer text must never be able to. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const csv = (rows: unknown[][]) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
const pct = (v: number | null) => (v === null ? 'non disponible' : `${(v * 100).toFixed(1)} %`);

export const summaryCsv = (a: Analytics) =>
  csv([
    ['Séance', 'Magasin', 'Ville', 'État', 'Début', 'Fin', 'Objectif', 'Enquêtes complétées', 'Coupons émis', 'Coupons utilisés', 'Taux d’utilisation (cohorte)', 'Note moyenne', 'Réponses notées', 'Utilisations dans la période', 'Version enquête', 'Démonstration'],
    ...a.sessions.map((s) => [s.name, s.storeName, s.city, s.status, s.startsAt, s.endsAt, s.target, s.responses, s.couponsIssued, s.couponsRedeemed, pct(s.redemptionRate), s.avgRating ?? 'non disponible', s.ratingCount, s.redemptionsInPeriod, s.surveyVersion, s.isDemo ? 'oui' : 'non']),
    [],
    ['TOTAL', '', '', '', '', '', '', a.totals.responses, a.totals.couponsIssued, a.totals.couponsRedeemed, pct(a.totals.redemptionRate), a.totals.avgRating ?? 'non disponible', a.totals.ratingCount, a.totals.redemptionsInPeriod],
  ]);

/** One row per answer. Free text is the customer's own words, so it goes through csvCell like everything else. */
export async function responsesCsv(user: Principal, f: AnalyticsFilter): Promise<string> {
  const sessions = await sessionsInScope(user, f);
  const rows = await EngagementResponse.find({ $and: [companyScope(user), { sessionId: { $in: sessions.map((s) => s._id) } }, ...(f.from || f.to ? [{ submittedAt: { ...(f.from && { $gte: new Date(`${f.from}T00:00:00.000Z`) }), ...(f.to && { $lt: new Date(new Date(`${f.to}T00:00:00.000Z`).getTime() + 86_400_000) }) } }] : [])] })
    .sort({ submittedAt: 1 })
    .limit(20_000)
    .lean();
  const surveys = await EngagementSurvey.find({ _id: { $in: [...new Set(rows.map((r) => String(r.surveyId)))].map(oid) } }).lean();
  const sv = new Map(surveys.map((s) => [String(s._id), s]));
  const name = new Map(sessions.map((s) => [String(s._id), s.name]));
  const out: unknown[][] = [['Séance', 'Date', 'Version enquête', 'Coupon', 'Question', 'Type', 'Réponse']];
  for (const r of rows) {
    const survey = sv.get(String(r.surveyId));
    for (const a of r.answers) {
      const q = survey?.questions.find((x) => x.id === a.questionId);
      const value = a.t ?? (a.n !== undefined ? a.n : (a.c ?? []).map((id) => q?.options.find((o) => o.id === id)?.label ?? id).join(' | '));
      out.push([name.get(String(r.sessionId)), r.submittedAt.toISOString(), r.surveyVersion, r.couponOutcome, q?.prompt ?? a.questionId, q?.type ?? '', value]);
    }
  }
  return csv(out);
}

const INK = rgb(0.1, 0.13, 0.15);
const MUTED = rgb(0.4, 0.45, 0.48);

export async function summaryPdf(user: Principal, f: AnalyticsFilter): Promise<Uint8Array> {
  const a = await computeAnalytics(user, f);
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = (font: PDFFont, s: string) => [...s].map((ch) => { try { font.encodeText(ch); return ch; } catch { return '?'; } }).join('');
  let page: PDFPage = doc.addPage([595, 842]);
  let y = 800;
  const line = (text: string, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; x?: number; gap?: number } = {}) => {
    const size = o.size ?? 10;
    if (y < 60) {
      page = doc.addPage([595, 842]);
      y = 800;
    }
    page.drawText(safe(o.font ?? regular, text), { x: o.x ?? 48, y, size, font: o.font ?? regular, color: o.color ?? INK, maxWidth: 500 });
    y -= o.gap ?? size + 6;
  };
  line('Engagement client : rapport de synthèse', { size: 18, font: bold, gap: 28 });
  if (a.demo) line('Données de démonstration (synthétiques), à ne pas présenter comme des résultats réels.', { font: bold, color: rgb(0.7, 0.25, 0.1), gap: 20 });
  const period = a.filter.from || a.filter.to ? `Période : ${a.filter.from ?? '…'} au ${a.filter.to ?? '…'}` : 'Sans période : totaux actuels';
  line(`${period}. Généré le ${a.generatedAt.slice(0, 10)}.`, { color: MUTED, gap: 24 });

  line('Chiffres clés', { size: 13, font: bold, gap: 20 });
  for (const row of [
    `Enquêtes complétées : ${a.totals.responses}`,
    `Coupons émis : ${a.totals.couponsIssued}`,
    `Coupons utilisés : ${a.totals.couponsRedeemed}`,
    `Taux d’utilisation des coupons émis : ${pct(a.totals.redemptionRate)}`,
    `Note moyenne : ${a.totals.avgRating === null ? 'non disponible' : `${a.totals.avgRating} / 5 (${a.totals.ratingCount} réponses)`}`,
  ]) line(row, { size: 11, gap: 17 });
  y -= 10;

  line('Par séance', { size: 13, font: bold, gap: 20 });
  for (const s of a.sessions) {
    line(`${s.name} (${s.storeName}, ${s.city})`, { font: bold, gap: 14 });
    line(`Enquêtes ${s.responses}/${s.target} · coupons émis ${s.couponsIssued} · utilisés ${s.couponsRedeemed} (${pct(s.redemptionRate)}) · note ${s.avgRating ?? 'non disponible'} sur ${s.ratingCount} réponses`, { color: MUTED, gap: 18 });
  }
  if (a.anomalies.length) {
    y -= 6;
    line(`À vérifier : ${a.anomalies.length} signal(s) automatique(s) à examiner (ce ne sont pas des accusations).`, { font: bold, gap: 18 });
  }

  y -= 10;
  line('Définitions et limites', { size: 13, font: bold, gap: 20 });
  for (const d of [
    'Une enquête complétée est une réponse envoyée. Elle ne mesure ni l’affluence ni le nombre d’échantillons distribués.',
    'Le taux d’utilisation compare, parmi les coupons émis dans la période, ceux déjà utilisés. Sans coupon émis, il n’est pas calculé.',
    'Une utilisation de coupon n’est pas une vente vérifiée : sans caisse connectée, ni chiffre d’affaires ni retour sur investissement ne sont déduits.',
    'Les comparaisons entre séances ne valent que pour des questions identiques (même type et mêmes options).',
  ]) line(`- ${d}`, { size: 9, color: MUTED, gap: 15 });
  return doc.save();
}
