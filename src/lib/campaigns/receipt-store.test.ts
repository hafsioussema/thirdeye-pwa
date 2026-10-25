import { describe, expect, it } from "vitest";
import { cleanName, sniffType } from "./receipt-store";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe("sniffType", () => {
  it("recognises the accepted formats from their first bytes", () => {
    expect(sniffType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffType(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffType(bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "))).toBe("image/webp");
    expect(sniffType(bytes("%PDF-1.7"))).toBe("application/pdf");
  });

  it("refuses anything else, whatever its name", () => {
    expect(sniffType(bytes("<svg xmlns="))).toBeNull();
    expect(sniffType(bytes("<html>"))).toBeNull();
    expect(sniffType(bytes("RIFF", [0, 0, 0, 0], "WAVE"))).toBeNull();
    expect(sniffType(new Uint8Array())).toBeNull();
  });
});

describe("cleanName", () => {
  it("keeps the base name only, without control characters or quotes", () => {
    expect(cleanName("C:\\fakepath\\facture.pdf")).toBe("facture.pdf");
    expect(cleanName("../../etc/passwd")).toBe("passwd");
    expect(cleanName('re"çu\n.png')).toBe("reçu.png");
  });

  it("falls back to a default and stays bounded", () => {
    expect(cleanName("  ")).toBe("justificatif");
    expect(cleanName("a".repeat(300))).toHaveLength(120);
  });
});
