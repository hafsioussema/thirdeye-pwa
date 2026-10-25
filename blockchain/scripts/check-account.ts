import { network } from "hardhat";
import { formatEther } from "viem";

// Checks the Sepolia setup without showing any secret: prints the deployer's public address and balance.
// Run: npx hardhat run scripts/check-account.ts --network sepolia
const { viem } = await network.create();
const [deployer] = await viem.getWalletClients();
const balance = await (await viem.getPublicClient()).getBalance({ address: deployer.account.address });

console.log(`Deployer address: ${deployer.account.address}`);
console.log(`Balance: ${formatEther(balance)} SepoliaETH`);
