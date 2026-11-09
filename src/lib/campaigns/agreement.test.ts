import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Abi, type AbiFunction, toFunctionSignature } from "viem";
import { agreementIdOf, bookingFactoryAbi, predictAgreementAddress, rentalCardAbi, signAgreementTypedData, standAgreementAbi } from "./agreement";

// The app's ABIs must match the compiled contracts (`npm run build` in blockchain/ writes blockchain/artifacts/).
// blockchain/artifacts/ is git-ignored: on a fresh clone (or CI) without that build, the check is skipped, not failed.
const artifactOf = (contract: string) => `blockchain/artifacts/contracts/${contract}.sol/${contract}.json`;
const compiled = ["BookingFactory", "StandAgreement", "RentalCard"].every((c) => existsSync(artifactOf(c)));
const functionsOf = (contract: string) => {
  const { abi } = JSON.parse(readFileSync(artifactOf(contract), "utf8")) as { abi: AbiFunction[] };
  return new Set(abi.filter((e) => e.type === "function").map(toFunctionSignature));
};
const signatures = (abi: Abi) => abi.filter((e): e is AbiFunction => e.type === "function").map(toFunctionSignature);

describe("contract ABIs", () => {
  it.skipIf(!compiled)("only use functions the compiled contracts have, with the same signatures (run `npm run build` in blockchain/ first)", () => {
    const factory = functionsOf("BookingFactory");
    for (const fn of signatures(bookingFactoryAbi)) expect(factory).toContain(fn);
    const agreement = functionsOf("StandAgreement");
    for (const fn of signatures(standAgreementAbi)) expect(agreement).toContain(fn);
    const card = functionsOf("RentalCard");
    for (const fn of signatures(rentalCardAbi)) expect(card).toContain(fn);
  });
});

describe("predictAgreementAddress", () => {
  const factory = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
  const implementation = "0xa16E02E87b7454126E5E10d957A927A7F5B5d2be";

  it("gives each rental its own stable address", () => {
    const a = agreementIdOf("6650f0c2a1b2c3d4e5f60718");
    const b = agreementIdOf("6650f0c2a1b2c3d4e5f60719");
    expect(predictAgreementAddress(factory, implementation, a)).toBe(predictAgreementAddress(factory, implementation, a));
    expect(predictAgreementAddress(factory, implementation, a)).not.toBe(predictAgreementAddress(factory, implementation, b));
    expect(predictAgreementAddress(factory, implementation, a)).toMatch(/^0x[0-9a-fA-F]{40}$/);
  });

  it("depends on the factory, so another deployment means other addresses", () => {
    const id = agreementIdOf("x");
    expect(predictAgreementAddress(factory, implementation, id)).not.toBe(predictAgreementAddress(implementation, factory, id));
  });

  it("is what the parties sign for", () => {
    const id = agreementIdOf("x");
    const address = predictAgreementAddress(factory, implementation, id);
    const typed = signAgreementTypedData("hedera-testnet", address, id, `0x${"ab".repeat(32)}`);
    expect(typed.domain).toMatchObject({ name: "ThirdEye StandAgreement", chainId: 296, verifyingContract: address });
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
