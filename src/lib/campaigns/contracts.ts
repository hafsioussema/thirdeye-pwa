import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { getTranslations } from 'next-intl/server';
import { type Address, getAddress, type Hex, verifyTypedData } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { formatDay, formatTnd } from '@/components/campaigns/format';
import { Campaign } from '@/models/Campaign';
import { CampaignContract, type CampaignContractDoc } from '@/models/CampaignContract';
import { CampaignExpense } from '@/models/CampaignExpense';
import { CampaignSpace, type CampaignSpaceDoc } from '@/models/CampaignSpace';
import { User } from '@/models/User';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { env } from '../env';
import { HttpError } from '../http/errors';
import { dayString } from '../teams/days';
import { agreementIdOf, CONTRACT_CHAIN, judgeAgreement, signAgreementTypedData } from './agreement';
import { contractAddress, readAgreement, registerAgreement, submitSignature, toPrivateKey } from './chain';
import { buildContractPdf } from './contract-pdf';
import { issueInvoice } from './invoices';
import { HYPERMARKET_WALLETS_ARE_SAMPLE, hypermarketWallets } from './marketplace';
import { openFile, readFile, saveFile } from './receipt-store';
import type { ContractVerification, ContractView } from './schemas';
import { findOwn, scopeFor } from './service';
import { computeTunisianTaxes, CONTRACT_EXPIRATION_DAYS, CONTRACT_STATUSES, type ContractStatus, contractStatusOf, dayCount } from './types';

const iso = (d?: Date | null) => d?.toISOString() ?? null;

function toContract(c: CampaignContractDoc, campaignName: string): ContractView {
  return {
    id: String(c._id),
    campaignId: String(c.campaignId),
    campaignName: c.terms?.campaignName ?? campaignName,
    spaceId: String(c.spaceId),
    status: contractStatusOf(c),
    stand: { id: c.stand.id, name: c.stand.name, storeName: c.stand.storeName, city: c.stand.city },
    from: dayString(c.from),
    to: dayString(c.to),
    price: c.terms?.price ?? null,
    hasPdf: Boolean(c.pdf),
    documentHash: c.documentHash ?? null,
    agreementId: c.agreementId,
    contractAddress: c.chain?.contractAddress ?? env().bookingContractAddress ?? null,
    registerTx: c.chain?.registerTx ?? null,
    brandWallet: c.brandWallet ?? null,
    hypermarketWallet: c.hypermarketWallet ?? null,
    brandSignedAt: iso(c.brandSignedAt),
    brandSignTx: c.brandSignTx ?? null,
    hypermarketSignedAt: iso(c.hypermarketSignedAt),
    hypermarketSignTx: c.hypermarketSignTx ?? null,
    cancelledAt: iso(c.cancelledAt),
    expiredAt: iso(c.expiredAt),
    createdAt: c.createdAt.toISOString(),
  };
}

/** Views with each campaign's current name (pending contracts have no terms yet), in one query. */
async function toContracts(rows: CampaignContractDoc[]): Promise<ContractView[]> {
  const names = new Map(
    (await Campaign.find({ _id: { $in: [...new Set(rows.map((r) => String(r.campaignId)))] } }, { name: 1 }).lean()).map((c) => [String(c._id), c.name]),
  );
  return rows.map((r) => toContract(r, names.get(String(r.campaignId)) ?? ''));
}

/* ---------- lifecycle, driven by the booking (spaces.ts) ---------- */

/** BF-18: creates the contract record for an accepted stand once confirmed by the brand. Generates agreementId from contract ObjectId. Idempotent. */
export async function openContract(space: CampaignSpaceDoc): Promise<void> {
  const _id = new Types.ObjectId(); // used only if inserted: the on-chain key derives from it
  await CampaignContract.updateOne(
    { spaceId: space._id },
    {
      $setOnInsert: {
        _id,
        agreementId: agreementIdOf(String(_id), String(space.companyId), String(space.stand.hypermarketId)),
        campaignId: space.campaignId,
        companyId: space.companyId,
        spaceId: space._id,
        bookingId: space.bookingId,
        stand: space.stand,
        from: space.from,
        to: space.to,
      },
    },
    { upsert: true },
  );
}

/**
 * BF-18: the hypermarket accepted at `price`. The terms are fixed now (campaign, brand, price) and the PDF is built
 * and stored with its SHA-256: that exact file is what both parties sign. Idempotent: an existing PDF is never rebuilt.
 */
export async function prepareContract(space: CampaignSpaceDoc, price: number): Promise<void> {
  await openContract(space); // spaces requested before contracts existed
  const contract = await CampaignContract.findOne({ spaceId: space._id }).lean();
  if (!contract || contract.documentHash) return;
  const [campaign, brand] = await Promise.all([Campaign.findById(space.campaignId).lean(), User.findById(space.companyId, { name: 1 }).lean()]);
  if (!campaign) return;

  const terms = { campaignName: campaign.name, client: campaign.client, brandName: brand?.name ?? '', price };
  const from = dayString(space.from);
  const to = dayString(space.to);
  const t = await getTranslations({ locale: 'fr', namespace: 'ContractPdf' });
  const pdf = await buildContractPdf((key, values) => t(key, values), {
    reference: String(contract._id),
    brandName: terms.brandName,
    client: terms.client,
    campaignName: terms.campaignName,
    standName: space.stand.name,
    storeName: space.stand.storeName,
    city: space.stand.city,
    from: formatDay(from),
    to: formatDay(to),
    days: dayCount(from, to),
    price: formatTnd(computeTunisianTaxes(price).ttc),
    taxDetails: {
      ht: formatTnd(computeTunisianTaxes(price).ht),
      tva: formatTnd(computeTunisianTaxes(price).tva),
      timbre: formatTnd(computeTunisianTaxes(price).timbre),
      ttc: formatTnd(computeTunisianTaxes(price).ttc),
      fiscalId: computeTunisianTaxes(price).fiscalId,
    },
    contractAddress: env().bookingContractAddress ?? null,
    network: CONTRACT_CHAIN.name,
    generatedOn: formatDay(dayString(new Date())),
  });
  const documentHash = `0x${createHash('sha256').update(pdf).digest('hex')}`;
  const fileId = await saveFile('campaignContracts', pdf, `contrat-${contract._id}.pdf`, 'application/pdf');
  await CampaignContract.updateOne({ _id: contract._id, documentHash: null }, { $set: { terms, from: space.from, to: space.to, pdf: { fileId, size: pdf.byteLength }, documentHash } });
  audit('campaign.contract_ready', { campaignId: String(space.campaignId), contractId: String(contract._id) });
}

/** The booking was refused or cancelled: an unsigned contract is cancelled; a fully signed one stays as it is. */
export async function closeContract(spaceId: Types.ObjectId): Promise<void> {
  const contract = await CampaignContract.findOneAndUpdate(
    { spaceId, cancelledAt: null, $or: [{ brandSignedAt: null }, { hypermarketSignedAt: null }] },
    { $set: { cancelledAt: new Date() } },
    { new: true },
  ).lean();
  if (contract) {
    const space = await CampaignSpace.findById(spaceId).lean();
    if (space?.expenseId) {
      await CampaignExpense.deleteOne({ _id: space.expenseId });
      await CampaignSpace.updateOne({ _id: spaceId }, { $set: { expenseId: null, confirmedAt: null } });
      audit('campaign.expense_voided_on_contract_cancelled', { expenseId: String(space.expenseId), spaceId: String(spaceId) });
      await syncCampaignFinance(space.companyId, space.campaignId);
    }
  }
}

/**
 * BF-18 & flow: checks unsigned contracts that have passed CONTRACT_EXPIRATION_DAYS.
 * Marks them expired and voids the associated space expense so the budget is released.
 * Safe and idempotent.
 */
export async function expireStaleContracts(company?: Principal, campaignId?: string): Promise<void> {
  const cutoff = new Date(Date.now() - CONTRACT_EXPIRATION_DAYS * 86_400_000);
  const query: Record<string, unknown> = {
    cancelledAt: null,
    expiredAt: null,
    documentHash: { $ne: null },
    $or: [{ brandSignedAt: null }, { hypermarketSignedAt: null }],
    createdAt: { $lte: cutoff },
  };
  if (company) {
    query.companyId = new Types.ObjectId(company.id);
  }
  if (campaignId) {
    query.campaignId = new Types.ObjectId(campaignId);
  }

  const staleContracts = await CampaignContract.find(query).lean();
  if (staleContracts.length === 0) return;

  const now = new Date();
  for (const c of staleContracts) {
    await CampaignContract.updateOne({ _id: c._id, expiredAt: null }, { $set: { expiredAt: now } });
    audit('campaign.contract_expired', {
      contractId: String(c._id),
      campaignId: String(c.campaignId),
      spaceId: String(c.spaceId),
    });

    const space = await CampaignSpace.findById(c.spaceId).lean();
    if (space?.expenseId) {
      await CampaignExpense.deleteOne({ _id: space.expenseId });
      await CampaignSpace.updateOne({ _id: space._id }, { $set: { expenseId: null, confirmedAt: null } });
      audit('campaign.expense_voided_on_contract_expiry', {
        expenseId: String(space.expenseId),
        spaceId: String(space._id),
        contractId: String(c._id),
      });
      await syncCampaignFinance(space.companyId, space.campaignId);
    }
  }
}

/* ---------- reading ---------- */

export type ContractFilter = 'open' | 'signed' | 'all';

/**
 * Catches up stands booked before contracts existed (or whose event was missed): each gets its contract, with its PDF
 * when already accepted. Cheap when nothing is missing: one query each way.
 */
async function backfillContracts(company: Principal, campaignId?: string): Promise<void> {
  const scope = { $and: [scopeFor(company), ...(campaignId ? [{ campaignId: new Types.ObjectId(campaignId) }] : [])] };
  const [spaces, ready] = await Promise.all([
    CampaignSpace.find(scope).lean(),
    CampaignContract.find(scope, { spaceId: 1, documentHash: 1 }).lean(),
  ]);
  const bySpace = new Map(ready.map((c) => [String(c.spaceId), c]));
  for (const space of spaces) {
    const contract = bySpace.get(String(space._id));
    const confirmed = Boolean(space.confirmedAt || space.expenseId);
    if (space.status === 'accepted' && space.agreedPrice && confirmed && !contract?.documentHash) {
      await prepareContract(space, space.agreedPrice);
    }
  }
}

/** The brand's contracts, newest first: all of them, or still to act on ("open"), or signed. */
export async function listContracts(company: Principal, filter: ContractFilter = 'all', campaignId?: string): Promise<ContractView[]> {
  await backfillContracts(company, campaignId);
  await expireStaleContracts(company, campaignId);
  const rows = await CampaignContract.find({ $and: [scopeFor(company), ...(campaignId ? [{ campaignId: new Types.ObjectId(campaignId) }] : [])] })
    .sort({ createdAt: -1, _id: -1 })
    .limit(500)
    .lean();
  const views = await toContracts(rows);
  if (filter === 'all') return views;
  return views.filter((c) => (filter === 'signed' ? c.status === 'signed' : c.status !== 'signed' && c.status !== 'cancelled' && c.status !== 'expired'));
}

/** How many contracts are in each state, for the dashboard. */
export async function contractCounts(company: Principal): Promise<Record<ContractStatus, number>> {
  await expireStaleContracts(company);
  const counts = Object.fromEntries(CONTRACT_STATUSES.map((s) => [s, 0])) as Record<ContractStatus, number>;
  const rows = await CampaignContract.find(scopeFor(company), { documentHash: 1, brandSignedAt: 1, hypermarketSignedAt: 1, cancelledAt: 1, expiredAt: 1, createdAt: 1 }).lean();
  for (const r of rows) counts[contractStatusOf(r)]++;
  return counts;
}

async function findOwnContract(company: Principal, id: string, contractId: string) {
  const campaign = await findOwn(company, id);
  await expireStaleContracts(company, id);
  const row = await CampaignContract.findOne({ $and: [{ _id: contractId, campaignId: campaign._id }, scopeFor(company)] }).lean();
  if (!row) throw new HttpError(404, 'Not Found');
  return { campaign, row };
}

export async function getContract(company: Principal, id: string, contractId: string): Promise<ContractView> {
  const { campaign, row } = await findOwnContract(company, id, contractId);
  return toContract(row, campaign.name);
}

/** The stored PDF, exactly the bytes whose hash is signed. 404 while the contract is pending. */
export async function contractPdf(company: Principal, id: string, contractId: string) {
  const { row } = await findOwnContract(company, id, contractId);
  if (!row.pdf) throw new HttpError(404, 'Not Found');
  return { name: `contrat-${row._id}.pdf`, size: row.pdf.size, stream: openFile('campaignContracts', row.pdf.fileId) };
}

/* ---------- signing (BF-19) ---------- */

/** While hypermarkets have no wallet: the demo hypermarket wallet signs, as soon as the brand has. */
async function signAsSampleHypermarket(row: CampaignContractDoc, address: Address) {
  const key = env().sampleHypermarketKey;
  if (!HYPERMARKET_WALLETS_ARE_SAMPLE || !key || row.hypermarketSignedAt) return;
  const signature = await privateKeyToAccount(toPrivateKey(key, 'SAMPLE_HYPERMARKET_PRIVATE_KEY')).signTypedData(signAgreementTypedData(address, row.agreementId as Hex, row.documentHash as Hex));
  const tx = await submitSignature(row.agreementId as Hex, signature);
  await CampaignContract.updateOne({ _id: row._id }, { $set: { hypermarketSignedAt: new Date(), hypermarketSignTx: tx } });
}

/**
 * The brand signs with its wallet. The signature (EIP-712, made in the browser) is checked here before any gas is
 * spent. At the first signature the contract is registered on chain with both wallets, then the signature is relayed.
 * 409 `CONTRACT_NOT_READY` while pending, `CONTRACT_CANCELLED`, `ALREADY_SIGNED`, `WALLET_MISMATCH` (registered with
 * another wallet), `HYPERMARKET_NO_WALLET`; 400 for a signature that isn't this wallet's for this document.
 */
export async function signContract(company: Principal, id: string, contractId: string, wallet: string, signature: Hex): Promise<ContractView> {
  const { campaign, row } = await findOwnContract(company, id, contractId);
  const status = contractStatusOf(row);
  if (status === 'cancelled') throw new HttpError(409, 'This contract was cancelled', 'CONTRACT_CANCELLED');
  if (status === 'expired') throw new HttpError(409, 'This contract has expired', 'CONTRACT_EXPIRED');
  if (status === 'pending' || !row.documentHash) throw new HttpError(409, 'The hypermarket has not accepted yet', 'CONTRACT_NOT_READY');
  if (row.brandSignedAt) throw new HttpError(409, 'The brand has already signed', 'ALREADY_SIGNED');

  const brandUser = await User.findById(company.id, { walletAddress: 1 }).lean();
  if (!brandUser?.walletAddress) {
    throw new HttpError(409, 'Brand account has no linked wallet. Please link your wallet before signing.', 'WALLET_NOT_LINKED');
  }
  const brand = getAddress(wallet);
  if (brand.toLowerCase() !== brandUser.walletAddress.toLowerCase()) {
    throw new HttpError(409, 'Signing wallet does not match the linked brand account wallet', 'WALLET_MISMATCH');
  }
  if (row.brandWallet && getAddress(row.brandWallet) !== brand) throw new HttpError(409, 'The contract is registered with another wallet', 'WALLET_MISMATCH');
  const address = contractAddress();
  const typed = signAgreementTypedData(address, row.agreementId as Hex, row.documentHash as Hex);
  if (!(await verifyTypedData({ ...typed, address: brand, signature }))) throw new HttpError(400, "signature: not this wallet's signature for this contract");

  if (!row.chain) {
    const hmWallet = await hypermarketWallets.walletOf(row.stand.hypermarketId);
    if (!hmWallet) throw new HttpError(409, 'The hypermarket has no wallet to sign with yet', 'HYPERMARKET_NO_WALLET');
    const hypermarket = getAddress(hmWallet);
    if (hypermarket === brand) throw new HttpError(400, "wallet: must differ from the hypermarket's wallet");
    const registerTx = await registerAgreement(row.agreementId as Hex, row.documentHash as Hex, brand, hypermarket);
    await CampaignContract.updateOne(
      { _id: row._id },
      { $set: { brandWallet: brand, hypermarketWallet: hypermarket, chain: { chainId: CONTRACT_CHAIN.id, contractAddress: address, registerTx } } },
    );
  }

  const brandSignTx = await submitSignature(row.agreementId as Hex, signature);
  await CampaignContract.updateOne({ _id: row._id }, { $set: { brandSignedAt: new Date(), brandSignTx } });
  audit('campaign.contract_signed', { actorId: company.id, campaignId: id, contractId, tx: brandSignTx });

  const fresh = (await CampaignContract.findById(row._id).lean())!;
  await signAsSampleHypermarket(fresh, address);
  const signed = (await CampaignContract.findById(row._id).lean())!;
  await issueInvoice(signed); // BF-22: once both have signed
  return toContract(signed, campaign.name);
}

/**
 * BF-20: hashes the stored PDF again and checks it against BookingContract on Sepolia (read-only, no gas).
 * 409 `CONTRACT_NOT_REGISTERED` before the first signature.
 */
export async function verifyContract(company: Principal, id: string, contractId: string): Promise<ContractVerification> {
  const { row } = await findOwnContract(company, id, contractId);
  if (!row.chain || !row.pdf || !row.documentHash) throw new HttpError(409, 'The contract is not on chain yet: it is registered at the first signature', 'CONTRACT_NOT_REGISTERED');
  const pdf = await readFile('campaignContracts', row.pdf.fileId);
  const pdfHash = `0x${createHash('sha256').update(pdf).digest('hex')}`;
  const chain = await readAgreement(row.agreementId as Hex);
  const verdict = judgeAgreement(pdfHash, { documentHash: row.documentHash, brandWallet: row.brandWallet ?? null, hypermarketWallet: row.hypermarketWallet ?? null }, chain);
  audit('campaign.contract_verified', { actorId: company.id, campaignId: id, contractId, certified: verdict.certified });
  return { ...verdict, contractAddress: row.chain.contractAddress, checkedAt: new Date().toISOString() };
}
