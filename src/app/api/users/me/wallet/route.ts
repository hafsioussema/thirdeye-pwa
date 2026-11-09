import { route } from '@/lib/http/route';
import { linkWalletBody, linkedWalletResponse } from '@/lib/users/schemas';
import { getLinkedWallet, linkWallet, unlinkWallet } from '@/lib/users/wallet';

export const GET = route(
  {
    summary: 'Get linked wallet status and proof challenge',
    description: 'Returns the currently linked Ethereum address and the challenge message to sign for proof of possession.',
    access: 'any',
    allowRestricted: true,
    response: linkedWalletResponse,
  },
  async ({ user }) => getLinkedWallet(user),
);

export const POST = route(
  {
    summary: 'Link Ethereum wallet with cryptographic proof of possession',
    description: 'Verifies the signature of the proof challenge with viem verifyMessage, then binds the wallet to the account.',
    access: 'any',
    allowRestricted: true,
    body: linkWalletBody,
    response: linkedWalletResponse,
  },
  async ({ user, body }) => linkWallet(user, body as Parameters<typeof linkWallet>[1]),
);

export const DELETE = route(
  {
    summary: 'Unlink Ethereum wallet from account',
    description: 'Removes the bound wallet address from the user profile.',
    access: 'any',
    allowRestricted: true,
    response: linkedWalletResponse,
  },
  async ({ user }) => unlinkWallet(user),
);
