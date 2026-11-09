import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildContractPdf } from "./contract-pdf";

const data = {
  reference: "6650f0c2a1b2c3d4e5f60718",
  brandName: "Marque",
  client: "Client",
  campaignName: "Rentrée",
  standName: "Allée centrale, entrée principale",
  storeName: "Hypermarché Tunis City",
  city: "Tunis",
  from: "1 oct. 2026",
  to: "7 oct. 2026",
  days: 7,
  price: "1 050 TND",
  contractAddress: "0x4bBbBe7b956143836B0DB88557D86ce5BBFD25Ac",
  network: "Sepolia",
  generatedOn: "25 oct. 2026",
};

describe("buildContractPdf", () => {
  it("writes a one-page PDF with every key, French accents included", async () => {
    const used: string[] = [];
    const t = (key: string, values?: Record<string, string | number>) => {
      used.push(key);
      return `${key} é à « ${Object.values(values ?? {}).join(" ")} »`;
    };
    const bytes = await buildContractPdf(t, data);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    for (const key of ["title", "brandLabel", "hypermarketLabel", "clientLine", "object", "period", "price", "priceTtc", "signBrand", "signStore", "signature", "contractAddress", "footer"]) {
      expect(used).toContain(key);
    }
  });

  it("shows the tax breakdown table and survives non-Latin names on one page", async () => {
    const used: string[] = [];
    const t = (key: string, values?: Record<string, string | number>) => {
      used.push(key);
      return `${key} ${Object.values(values ?? {}).join(" ")}`;
    };
    const bytes = await buildContractPdf(t, {
      ...data,
      brandName: "شركة الحليب 🥛",
      storeName: "Hypermarché Sfax Ő",
      taxDetails: { ht: "882,353 TND", tva: "167,647 TND", timbre: "1 TND", ttc: "1 051 TND", fiscalId: "1234567A/M/000" },
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    for (const key of ["priceHt", "priceTva", "priceTimbre", "priceTtc", "fiscalMention"]) expect(used).toContain(key);
  });
});
