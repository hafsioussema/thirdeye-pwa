import { network } from "hardhat";
import { formatEther } from "viem";

// Checks a network's setup without showing any secret: prints the deployer's public address and balance.
// Run: npx hardhat run scripts/check-account.ts --network sepolia   (or --network hederaTestnet)
const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const [deployer] = await viem.getWalletClients();
const balance = await publicClient.getBalance({ address: deployer.account.address });
const chainId = await publicClient.getChainId();
// Hedera's JSON-RPC relay reports balances in weibars (18 decimals), like ether.
const currency = chainId === 296 ? "HBAR" : chainId === 11155111 ? "SepoliaETH" : "ETH";

console.log(`Chain id: ${chainId}`);
console.log(`Deployer address: ${deployer.account.address}`);
console.log(`Balance: ${formatEther(balance)} ${currency}`);
