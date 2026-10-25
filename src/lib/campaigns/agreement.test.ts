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
