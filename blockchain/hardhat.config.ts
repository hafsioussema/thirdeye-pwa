import hardhatToolboxViem from "@nomicfoundation/hardhat-toolbox-viem";
import { configVariable, defineConfig } from "hardhat/config";

// Local network for development and tests; Sepolia for the demo. The Sepolia RPC URL and the deployer's private key
// are read from the environment or Hardhat's encrypted keystore (`npx hardhat keystore set SEPOLIA_PRIVATE_KEY`),
// never written here. Use a wallet made for testing only.
export default defineConfig({
  plugins: [hardhatToolboxViem],
  solidity: {
    profiles: {
      default: { version: "0.8.28" },
      production: { version: "0.8.28", settings: { optimizer: { enabled: true, runs: 200 } } },
    },
  },
  networks: {
    hardhatMainnet: { type: "edr-simulated", chainType: "l1" },
    sepolia: {
      type: "http",
      chainType: "l1",
      url: configVariable("SEPOLIA_RPC_URL"),
      accounts: [configVariable("SEPOLIA_PRIVATE_KEY")],
    },
    // Hedera testnet through its JSON-RPC relay (Hashio). The deployer must be an ECDSA account with test HBAR
    // (portal.hedera.com): `npx hardhat keystore set HEDERA_PRIVATE_KEY`.
    hederaTestnet: {
      type: "http",
      chainType: "generic",
      chainId: 296,
      url: "https://testnet.hashio.io/api",
      accounts: [configVariable("HEDERA_PRIVATE_KEY")],
    },
  },
});
