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
