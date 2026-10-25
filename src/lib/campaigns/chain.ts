import { type Address, createPublicClient, createWalletClient, type Hex, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { env } from '../env';
import { HttpError } from '../http/errors';
import { bookingContractAbi, CONTRACT_CHAIN } from './agreement';

// Server side of BookingContract: the app's owner account registers contracts and relays signatures (it pays the gas).
// Keys come from env() only, and never leave this file.

/** Contract generation needs the contract address, an RPC URL and the owner key; without them it is hidden. */
export const contractsConfigured = () => {
  const { bookingContractAddress, sepoliaRpcUrl, contractOwnerKey } = env();
  return Boolean(bookingContractAddress && sepoliaRpcUrl && contractOwnerKey);
};

function clients() {
  const { bookingContractAddress, sepoliaRpcUrl, contractOwnerKey } = env();
  if (!bookingContractAddress || !sepoliaRpcUrl || !contractOwnerKey) throw new HttpError(503, 'Booking contracts are not configured', 'CONTRACTS_DISABLED');
  const transport = http(sepoliaRpcUrl, { timeout: 20_000 });
  return {
    address: bookingContractAddress as Address,
    account: privateKeyToAccount(contractOwnerKey as Hex),
    publicClient: createPublicClient({ chain: CONTRACT_CHAIN, transport }),
    walletClient: createWalletClient({ chain: CONTRACT_CHAIN, transport }),
  };
}

/** Sends a contract call from the owner account and waits until it is mined. 502 `CHAIN_FAILED` on any failure. */
async function send(functionName: 'register' | 'sign', args: readonly unknown[]): Promise<Hex> {
  const { address, account, publicClient, walletClient } = clients();
  try {
    const hash = await walletClient.writeContract({ address, abi: bookingContractAbi, functionName, args, account } as Parameters<typeof walletClient.writeContract>[0]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (receipt.status !== 'success') throw new Error('reverted');
    return hash;
  } catch (e) {
    // Log the kind of failure only: never the key, never the RPC URL.
    console.error(`BookingContract.${functionName} failed`, e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, 'The blockchain transaction failed, try again', 'CHAIN_FAILED');
  }
}

export const registerAgreement = (agreementId: Hex, documentHash: Hex, brand: Address, hypermarket: Address) =>
  send('register', [agreementId, documentHash, brand, hypermarket]);

export const submitSignature = (agreementId: Hex, signature: Hex) => send('sign', [agreementId, signature]);

export const contractAddress = () => clients().address;
