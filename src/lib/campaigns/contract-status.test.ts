import { describe, expect, it } from "vitest";
import { CONTRACT_EXPIRATION_DAYS, isDeadContract } from "./types";

const now = new Date("2026-11-07T12:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

describe("isDeadContract", () => {
  it("is dead once expired or cancelled before both signed: its stand must not be engaged again", () => {
    expect(isDeadContract({ documentHash: "0x1", expiredAt: daysAgo(1), createdAt: daysAgo(9) }, now)).toBe(true);
    expect(isDeadContract({ documentHash: "0x1", cancelledAt: daysAgo(1), createdAt: daysAgo(2) }, now)).toBe(true);
  });
  it("is dead past the signing delay even before the expiry job marked it", () => {
    expect(isDeadContract({ documentHash: "0x1", createdAt: daysAgo(CONTRACT_EXPIRATION_DAYS + 1) }, now)).toBe(true);
  });
  it("is alive while it can still be signed, and once both parties signed", () => {
    expect(isDeadContract({ createdAt: daysAgo(1) }, now)).toBe(false);
    expect(isDeadContract({ documentHash: "0x1", createdAt: daysAgo(1), brandSignedAt: daysAgo(1) }, now)).toBe(false);
    expect(isDeadContract({ documentHash: "0x1", createdAt: daysAgo(30), brandSignedAt: daysAgo(29), hypermarketSignedAt: daysAgo(28) }, now)).toBe(false);
  });
});
