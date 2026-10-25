import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type AbiFunction, toFunctionSignature } from "viem";
import { bookingContractAbi } from "./agreement";

// The app's ABI must match the contract deployed on Sepolia (Hardhat Ignition keeps its artifact in blockchain/).
const artifact = JSON.parse(
  readFileSync("blockchain/ignition/deployments/chain-11155111/artifacts/BookingContractModule#BookingContract.json", "utf8"),
) as { abi: AbiFunction[] };

describe("bookingContractAbi", () => {
  it("only uses functions the deployed contract has, with the same signatures", () => {
    const deployed = new Set(artifact.abi.filter((e) => e.type === "function").map(toFunctionSignature));
    for (const fn of bookingContractAbi) expect(deployed).toContain(toFunctionSignature(fn));
  });
});

describe("toPrivateKey", () => {
  const hex = "a".repeat(64);
  it("accepts a key with or without 0x, quotes or spaces", async () => {
    const { toPrivateKey } = await import("./chain");
    expect(toPrivateKey(`0x${hex}`, "K")).toBe(`0x${hex}`);
    expect(toPrivateKey(hex, "K")).toBe(`0x${hex}`);
    expect(toPrivateKey(` "${hex}" `, "K")).toBe(`0x${hex}`);
  });

  it("refuses anything else with a 503, without echoing the value", async () => {
    const { toPrivateKey } = await import("./chain");
    for (const bad of ["0x1234", "0x5cc267f2cfabc60ed625b0a2e04690d726db2366", "word ".repeat(12)]) {
      expect(() => toPrivateKey(bad, "K")).toThrow(expect.objectContaining({ status: 503, code: "CONTRACTS_MISCONFIGURED" }));
    }
  });
});

describe("judgeAgreement", async () => {
  const { judgeAgreement } = await import("./agreement");
  const hash = `0x${"ab".repeat(32)}`;
  const brand = "0x5cc267f2cfabc60ed625b0a2e04690d726db2366";
  const hm = "0x0000000000000000000000000000000000000001";
  const stored = { documentHash: hash, brandWallet: brand, hypermarketWallet: hm };
  const chain = { documentHash: hash, brand: brand.toUpperCase().replace("0X", "0x"), hypermarket: hm, registeredAt: BigInt(1_700_000_000), brandSignedAt: BigInt(1_700_000_100), hypermarketSignedAt: BigInt(1_700_000_200) };

  it("certifies the same file, signed by both, with the recorded wallets", () => {
    const v = judgeAgreement(hash, stored, chain);
    expect(v.certified).toBe(true);
    expect(v.registeredAt).toBe(new Date(1_700_000_000_000).toISOString());
  });

  it("says why it is not certified", () => {
    expect(judgeAgreement(`0x${"cd".repeat(32)}`, stored, chain)).toMatchObject({ certified: false, fileMatches: false });
    expect(judgeAgreement(hash, stored, { ...chain, hypermarketSignedAt: BigInt(0) })).toMatchObject({ certified: false, signedByBoth: false, hypermarketSignedAt: null });
    expect(judgeAgreement(hash, { ...stored, brandWallet: hm }, chain)).toMatchObject({ certified: false, partiesMatch: false });
    expect(judgeAgreement(hash, stored, { ...chain, registeredAt: BigInt(0) })).toMatchObject({ certified: false, registered: false, onChainHash: null });
  });
});
