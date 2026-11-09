import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { getTranslations } from 'next-intl/server';
import { type Address, getAddress, type Hex, verifyTypedData } from 'viem';
import { formatDay, formatTnd } from '@/components/campaigns/format';
import { Campaign } from '@/models/Campaign';
import { CampaignContract, type CampaignContractDoc } from '@/models/CampaignContract';
import { CampaignExpense } from '@/models/CampaignExpense';
import { CampaignSpace, type CampaignSpaceDoc } from '@/models/CampaignSpace';
import { User } from '@/models/User';
import { syncCampaignFinance } from '@/lib/finance/campaign-sync';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { Role } from '../auth/roles';
import { HttpError } from '../http/errors';
import { dayString } from '../teams/days';
import { agreementIdOf, judgeAgreement, signAgreementTypedData } from './agreement';
import { agreementAddressOf, agreementExists, chainConfigured, createAgreement, factoryDeposit, findAgreementTx, readAgreement, readRental, readRentalCard, releaseDeposit, submitSignature, waitForTx } from './chain';
import { CHAINS, chainOf, type ChainKey } from './chains';
import { buildContractPdf } from './contract-pdf';
import { issueInvoice } from './invoices';
import { hypermarketWallets } from './marketplace';
import { openFile, readFile, saveFile } from './receipt-store';
import type { ContractVerification, ContractView } from './schemas';
import { findOwn, scopeFor } from './service';
import { computeTunisianTaxes, CONTRACT_EXPIRATION_DAYS, CONTRACT_STATUSES, type ContractStatus, contractStatusOf, dayCount, OPEN_SPACE_STATUSES } from './types';

const iso = (d?: Date | null) => d?.toISOString() ?? null;

/** Each contract has two parties: the brand that booked the stand, and the hypermarket that owns its store. */
type Side = 'brand' | 'hypermarket';
const sideOf = (user: Principal): Side => (user.role === Role.HYPERMARKET ? 'hypermarket' : 'brand');

/** The contracts a caller is a party to: the brand's own (companyId), or those of the hypermarket's stores. */
function contractScope(user: Principal) {
  return sideOf(user) === 'hypermarket' ? { 'stand.hypermarketId': user.id } : scopeFor(user);
}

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
    chain: chainOf(c.chainKey).key,
    contractAddress: c.chain?.contractAddress ?? c.agreementAddress ?? null,
    registered: Boolean(c.chain),
    registerTx: c.chain?.registerTx ?? null,
    brandWallet: c.brandWallet ?? null,
    hypermarketWallet: c.hypermarketWallet ?? null,
    brandSignedAt: iso(c.brandSignedAt),
    brandSignTx: c.brandSignTx ?? null,
    hypermarketSignedAt: iso(c.hypermarketSignedAt),
    hypermarketSignTx: c.hypermarketSignTx ?? null,
    cancelledAt: iso(c.cancelledAt),
    expiredAt: iso(c.expiredAt),
    depositAmount: c.depositAmount ?? null,
    depositState: c.depositState ?? 'none',
    depositPaidAt: iso(c.depositPaidAt),
    depositTx: c.depositTx ?? null,
    withdrawnAt: iso(c.withdrawnAt),
    withdrawTx: c.withdrawTx ?? null,
    cardMinted: Boolean(c.cardMinted),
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

/** BF-18: creates the contract record for an accepted stand. Generates agreementId from contract ObjectId. Idempotent. */
export async function openContract(space: CampaignSpaceDoc): Promise<void> {
  const _id = new Types.ObjectId(); // used only if inserted: the on-chain key derives from it
  const campaign = await Campaign.findById(space.campaignId, { chain: 1 }).lean();
  await CampaignContract.updateOne(
    { spaceId: space._id },
    {
      $setOnInsert: {
        _id,
        agreementId: agreementIdOf(String(_id), String(space.companyId), String(space.stand.hypermarketId)),
        chainKey: chainOf(campaign?.chain).key, // the campaign's network, for good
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

  // The rental's own contract, known before it exists (CREATE2): it is printed in the PDF and both parties sign for it.
  const network = chainOf(contract.chainKey);
  const agreementAddress = chainConfigured(network.key) ? await agreementAddressOf(network.key, contract.agreementId as Hex) : null;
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
    contractAddress: agreementAddress,
    network: network.label,
    generatedOn: formatDay(dayString(new Date())),
  });
  const documentHash = `0x${createHash('sha256').update(pdf).digest('hex')}`;
  const fileId = await saveFile('campaignContracts', pdf, `contrat-${contract._id}.pdf`, 'application/pdf');
  await CampaignContract.updateOne({ _id: contract._id, documentHash: null }, { $set: { terms, from: space.from, to: space.to, pdf: { fileId, size: pdf.byteLength }, documentHash, agreementAddress } });
  audit('campaign.contract_ready', { campaignId: String(space.campaignId), contractId: String(contract._id) });
}

/**
 * The booking was refused or cancelled: an unsigned contract is cancelled. A fully signed one stays as it is (the
 * marketplace refuses to cancel such a booking, see assertNoSignedContract in src/lib/spaces/service.ts).
 */
export async function closeContract(spaceId: Types.ObjectId): Promise<void> {
  const contract = await CampaignContract.findOneAndUpdate(
    { spaceId, cancelledAt: null, $or: [{ brandSignedAt: null }, { hypermarketSignedAt: null }] },
    { $set: { cancelledAt: new Date() } },
    { returnDocument: 'after' },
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
 * An expired contract takes its stand off the campaign, for good: the space is marked cancelled (so reading the
 * marketplace again never replays it: only open spaces are synced) and its "espaces" expense is voided, which
 * releases the budget. Conditional on the space still being open, so it runs once even when called concurrently.
 *
 * The marketplace booking itself is the marketplace's to release: it has no server-side release yet (asked to
 * étudiant 1), so the stand's slot stays held there until the brand or the hypermarket cancels it in Réservations.
 */
async function retireStandOf(contract: Pick<CampaignContractDoc, '_id' | 'spaceId'>, reason: 'expiry' | 'withdrawal' = 'expiry'): Promise<void> {
  const space = await CampaignSpace.findOneAndUpdate(
    { _id: contract.spaceId, status: { $in: OPEN_SPACE_STATUSES } },
    { $set: { status: 'cancelled', expenseId: null, confirmedAt: null } },
    { returnDocument: 'before' },
  ).lean();
  if (!space) return; // already closed
  // The stand's cost, by its id and by its booking (an expense the old flow re-created has another id).
  const { deletedCount } = await CampaignExpense.deleteMany({
    $or: [...(space.expenseId ? [{ _id: space.expenseId }] : []), { campaignId: space.campaignId, source: 'stand', sourceRef: space.bookingId }],
  });
  audit(`campaign.stand_retired_on_contract_${reason}`, { contractId: String(contract._id), spaceId: String(space._id), expensesVoided: deletedCount });
  if (deletedCount) await syncCampaignFinance(space.companyId, space.campaignId);
}

/**
 * BF-18: unsigned contracts older than CONTRACT_EXPIRATION_DAYS expire, and their stand leaves the campaign
 * (retireStandOf). Also heals stands whose contract expired earlier but which were re-engaged since (before the
 * engageSpace guard existed). Safe and idempotent.
 */
export async function expireStaleContracts(company?: Principal, campaignId?: string): Promise<void> {
  const cutoff = new Date(Date.now() - CONTRACT_EXPIRATION_DAYS * 86_400_000);
  const scope = [...(company ? [contractScope(company)] : []), ...(campaignId ? [{ campaignId: new Types.ObjectId(campaignId) }] : [])];

  const stale = await CampaignContract.find({
    $and: [
      { cancelledAt: null, expiredAt: null, documentHash: { $ne: null }, createdAt: { $lte: cutoff } },
      { $or: [{ brandSignedAt: null }, { hypermarketSignedAt: null }] },
      ...scope,
    ],
  }, { _id: 1, campaignId: 1, spaceId: 1 }).lean();
  const now = new Date();
  for (const c of stale) {
    const res = await CampaignContract.updateOne({ _id: c._id, expiredAt: null }, { $set: { expiredAt: now } });
    if (res.modifiedCount) audit('campaign.contract_expired', { contractId: String(c._id), campaignId: String(c.campaignId), spaceId: String(c.spaceId) });
  }

  // Every expired contract whose stand is still open: the ones just expired, and any left over by the old flow.
  const expired = await CampaignContract.find({ $and: [{ expiredAt: { $ne: null } }, ...scope] }, { _id: 1, spaceId: 1 }).lean();
  if (!expired.length) return;
  const open = new Set(
    (await CampaignSpace.find({ _id: { $in: expired.map((c) => c.spaceId) }, status: { $in: OPEN_SPACE_STATUSES } }, { _id: 1 }).lean()).map((s) => String(s._id)),
  );
  for (const c of expired) if (open.has(String(c.spaceId))) await retireStandOf(c);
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

/** The caller's contracts (brand or hypermarket), newest first: all of them, or still to act on ("open"), or signed. */
export async function listContracts(company: Principal, filter: ContractFilter = 'all', campaignId?: string): Promise<ContractView[]> {
  if (sideOf(company) === 'brand') await backfillContracts(company, campaignId); // the brand's stands are its own
  await expireStaleContracts(company, campaignId);
  const rows = await CampaignContract.find({ $and: [contractScope(company), ...(campaignId ? [{ campaignId: new Types.ObjectId(campaignId) }] : [])] })
    .sort({ createdAt: -1, _id: -1 })
    .limit(500)
    .lean();
  await bindLateAddresses(rows);
  const views = await toContracts(rows);
  if (filter === 'all') return views;
  return views.filter((c) => (filter === 'signed' ? c.status === 'signed' : c.status !== 'signed' && c.status !== 'cancelled' && c.status !== 'expired'));
}

/**
 * Contracts accepted while their network wasn't configured have no on-chain address. It only depends on agreementId
 * (CREATE2), so once the network is configured it is fixed here, before the card shows it (the browser signs for that
 * address). Only for contracts nobody signed yet; a chain that can't be read leaves them as they are, for next time.
 */
async function bindLateAddresses(rows: CampaignContractDoc[]): Promise<void> {
  for (const row of rows) {
    if (row.agreementAddress || !row.documentHash || row.brandSignature || row.hypermarketSignature || row.cancelledAt || row.expiredAt) continue;
    const key = chainOf(row.chainKey).key;
    if (!chainConfigured(key)) continue;
    try {
      const address = await agreementAddressOf(key, row.agreementId as Hex);
      const r = await CampaignContract.updateOne({ _id: row._id, agreementAddress: null, brandSignature: null, hypermarketSignature: null }, { $set: { agreementAddress: address } });
      if (r.modifiedCount) {
        row.agreementAddress = address;
        audit('campaign.contract_address_bound_late', { contractId: String(row._id) });
      }
    } catch {
      // chain unreachable: try again on the next read
    }
  }
}

/** How many contracts are in each state, for the dashboard. */
export async function contractCounts(company: Principal): Promise<Record<ContractStatus, number>> {
  await expireStaleContracts(company);
  const counts = Object.fromEntries(CONTRACT_STATUSES.map((s) => [s, 0])) as Record<ContractStatus, number>;
  const rows = await CampaignContract.find(contractScope(company), { documentHash: 1, brandSignedAt: 1, hypermarketSignedAt: 1, cancelledAt: 1, expiredAt: 1, withdrawnAt: 1, createdAt: 1 }).lean();
  for (const r of rows) counts[contractStatusOf(r)]++;
  return counts;
}

/**
 * One contract the caller is a party to, with its campaign's name. The brand must own the campaign; the hypermarket
 * only sees the contract (and the campaign name in its terms), never the brand's campaign itself. 404 otherwise.
 */
async function findOwnContract(company: Principal, id: string, contractId: string) {
  if (sideOf(company) === 'brand') await findOwn(company, id);
  await expireStaleContracts(company, id);
  const row = await CampaignContract.findOne({ $and: [{ _id: contractId, campaignId: new Types.ObjectId(id) }, contractScope(company)] }).lean();
  if (!row) throw new HttpError(404, 'Introuvable');
  const campaignName = row.terms?.campaignName ?? (await Campaign.findById(row.campaignId, { name: 1 }).lean())?.name ?? '';
  return { campaignName, row };
}

export async function getContract(company: Principal, id: string, contractId: string): Promise<ContractView> {
  const { campaignName, row } = await findOwnContract(company, id, contractId);
  return toContract(row, campaignName);
}

/** The stored PDF, exactly the bytes whose hash is signed. 404 while the contract is pending. */
export async function contractPdf(company: Principal, id: string, contractId: string) {
  const { row } = await findOwnContract(company, id, contractId);
  if (!row.pdf) throw new HttpError(404, 'Introuvable');
  return { name: `contrat-${row._id}.pdf`, size: row.pdf.size, stream: openFile('campaignContracts', row.pdf.fileId) };
}

/* ---------- signing (BF-19) ---------- */

/** The wallet the brand linked to its account, or null. */
async function brandWalletOf(companyId: Types.ObjectId): Promise<string | null> {
  return (await User.findById(companyId, { walletAddress: 1 }).lean())?.walletAddress ?? null;
}

/** Per-side field names of a contract. */
const FIELDS = {
  brand: { wallet: 'brandWallet', signature: 'brandSignature', signedAt: 'brandSignedAt', tx: 'brandSignTx' },
  hypermarket: { wallet: 'hypermarketWallet', signature: 'hypermarketSignature', signedAt: 'hypermarketSignedAt', tx: 'hypermarketSignTx' },
} as const;

/**
 * The brand or the hypermarket signs with the wallet linked to its account. The signature (EIP-712, made in the
 * browser) is checked here before any gas is spent, then kept. Each party signs for itself: nobody signs for the other.
 * - First signature: it waits (the contract shows as signed by this party). Nothing goes on chain yet.
 * - Second signature: the contract is deployed on chain (BookingFactory.create), then both signatures are relayed, the
 *   earlier one first. A failed transaction (502) loses nothing: the next signature attempt picks up where it stopped.
 * The invoice is issued once both signatures are on chain.
 * 409 `CONTRACT_NOT_READY` while pending, `CONTRACT_CANCELLED`, `CONTRACT_EXPIRED`, `ALREADY_SIGNED`,
 * `WALLET_NOT_LINKED`, `WALLET_MISMATCH` (not the linked wallet, or signed/registered with another), `SAME_WALLET`
 * (both parties on one wallet); 400 for a signature that isn't this wallet's for this document.
 */
export async function signContract(user: Principal, id: string, contractId: string, wallet: string, signature: Hex): Promise<ContractView> {
  const side = sideOf(user);
  const other: Side = side === 'brand' ? 'hypermarket' : 'brand';
  const mine = FIELDS[side];
  const { campaignName, row } = await findOwnContract(user, id, contractId);
  const status = contractStatusOf(row);
  if (status === 'cancelled') throw new HttpError(409, 'Ce contrat a été annulé', 'CONTRACT_CANCELLED');
  if (status === 'expired') throw new HttpError(409, 'Ce contrat a expiré', 'CONTRACT_EXPIRED');
  if (status === 'pending' || !row.documentHash) throw new HttpError(409, "L'hypermarché n'a pas encore accepté", 'CONTRACT_NOT_READY');
  if (row[mine.signedAt]) throw new HttpError(409, 'Vous avez déjà signé', 'ALREADY_SIGNED');

  const linked = (await User.findById(user.id, { walletAddress: 1 }).lean())?.walletAddress;
  if (!linked) throw new HttpError(409, "Aucun portefeuille n'est lié à votre compte. Liez-en un avant de signer.", 'WALLET_NOT_LINKED');
  const signer = getAddress(wallet);
  if (signer !== getAddress(linked)) throw new HttpError(409, 'Le portefeuille qui signe ne correspond pas à celui lié à votre compte', 'WALLET_MISMATCH');
  const registered = row[mine.wallet];
  if (row.chain && registered && getAddress(registered) !== signer) throw new HttpError(409, 'Le contrat est enregistré avec un autre portefeuille', 'WALLET_MISMATCH');
  const key = chainOf(row.chainKey).key;
  // Accepted while its network wasn't configured: the address is derived from agreementId alone (CREATE2), so it can
  // be fixed now, as long as nothing was signed for it yet. Only the PDF doesn't print it.
  if (!row.agreementAddress) {
    if (!chainConfigured(key)) throw new HttpError(503, "La signature blockchain n'est pas configurée sur ce réseau", 'CONTRACTS_DISABLED');
    const late = await agreementAddressOf(key, row.agreementId as Hex);
    await CampaignContract.updateOne({ _id: row._id, agreementAddress: null, brandSignature: null, hypermarketSignature: null }, { $set: { agreementAddress: late } });
    row.agreementAddress = (await CampaignContract.findById(row._id, { agreementAddress: 1 }).lean())?.agreementAddress ?? null;
    if (!row.agreementAddress) throw new HttpError(409, "Ce contrat n'a pas d'adresse sur la blockchain", 'CONTRACT_NO_CHAIN');
  }
  const address = getAddress(row.agreementAddress);
  const typed = signAgreementTypedData(key, address, row.agreementId as Hex, row.documentHash as Hex);
  if (!(await verifyTypedData({ ...typed, address: signer, signature }))) throw new HttpError(400, "signature : ce n'est pas la signature de ce portefeuille pour ce contrat");

  // The other party's wallet: the one it already signed with (its waiting signature is tied to it), else its linked one.
  const otherWallet = row[FIELDS[other].wallet]
    ?? (other === 'brand' ? await brandWalletOf(row.companyId) : await hypermarketWallets.walletOf(row.stand.hypermarketId));
  if (otherWallet && getAddress(otherWallet) === signer) throw new HttpError(409, "Les portefeuilles de la marque et de l'hypermarché doivent être différents", 'SAME_WALLET');

  // Keep the checked signature first: whatever happens on chain next, it is not lost.
  await CampaignContract.updateOne({ _id: row._id, [mine.signedAt]: null }, { $set: { [mine.wallet]: signer, [mine.signature]: signature } });
  audit('campaign.contract_signed', { actorId: user.id, side, campaignId: id, contractId });

  // Three steps: nobody signed -> one party signed (its signature waits, nothing on chain, no gas spent on a deal that
  // may never close) -> the second signs: the contract is deployed and both signatures are relayed, the first one first.
  // Re-read after saving: if both signed at the same moment, whichever request sees both signatures deploys.
  const now = (await CampaignContract.findById(row._id, { brandSignature: 1, hypermarketSignature: 1 }).lean())!;
  if (!now.brandSignature || !now.hypermarketSignature) {
    await CampaignContract.updateOne({ _id: row._id, [mine.signedAt]: null }, { $set: { [mine.signedAt]: new Date() } });
  } else {
    await settleOnChain(String(row._id), key, address);
  }

  const signed = (await CampaignContract.findById(row._id).lean())!;
  await issueInvoice(signed); // BF-22: only once both have really signed
  return toContract(signed, campaignName);
}

/**
 * Creates the rental's StandAgreement at `address` (both wallets known) if not yet, then relays every waiting
 * signature to it, the party who signed first going first. A signature only counts as signed once its transaction is
 * mined (or it was signed while waiting for the other wallet). Throws 502 `CHAIN_FAILED` and stops at the first
 * failure; calling it again resumes.
 *
 * The chain and the database can't change together: a transaction may be mined while its result never reaches the
 * database (Atlas down, server restarted, RPC timeout). So each step first checks what the chain already holds and
 * only records it, instead of sending it again (which would revert with AlreadyCreated or AlreadySigned for good).
 */
async function settleOnChain(contractId: string, key: ChainKey, address: Address): Promise<void> {
  let row = (await CampaignContract.findById(contractId).lean())!;
  if (!row.chain) {
    const brand = getAddress(row.brandWallet ?? (await brandWalletOf(row.companyId)) ?? '');
    const hypermarket = getAddress(row.hypermarketWallet ?? (await hypermarketWallets.walletOf(row.stand.hypermarketId)) ?? '');
    let registerTx: Hex | null;
    if (await agreementExists(key, address)) {
      // Created by an earlier attempt: keep it only if it is exactly this contract.
      const onChain = await readAgreement(key, address);
      const same = onChain.documentHash.toLowerCase() === row.documentHash!.toLowerCase() && getAddress(onChain.brand) === brand && getAddress(onChain.hypermarket) === hypermarket;
      if (!same) throw new HttpError(409, 'Le contrat sur la blockchain ne correspond pas à celui-ci', 'CHAIN_MISMATCH');
      registerTx = await findAgreementTx(key, address, 'AgreementRegistered');
      audit('campaign.contract_creation_recovered', { contractId, tx: registerTx });
    } else {
      registerTx = await createAgreement(key, row.agreementId as Hex, row.documentHash as Hex, brand, hypermarket, ...periodOf(row));
    }
    const deposit = await factoryDeposit(key); // what the hypermarket now pays to guarantee the rental
    await CampaignContract.updateOne(
      { _id: row._id, chain: null },
      {
        $set: {
          brandWallet: brand,
          hypermarketWallet: hypermarket,
          chain: { chainId: CHAINS[key].viem.id, contractAddress: address, registerTx },
          depositAmount: deposit && deposit > BigInt(0) ? deposit.toString() : null,
        },
      },
    );
    row = (await CampaignContract.findById(contractId).lean())!;
  }
  const order: Side[] = row.hypermarketSignedAt && !row.brandSignedAt ? ['hypermarket', 'brand'] : ['brand', 'hypermarket'];
  let onChain: Awaited<ReturnType<typeof readAgreement>> | null = null; // read once, only if a signature is to relay
  for (const s of order) {
    const f = FIELDS[s];
    const waiting = row[f.signature];
    if (!waiting || row[f.tx]) continue;
    onChain ??= await readAgreement(key, address);
    const signedOnChainAt = s === 'brand' ? onChain.brandSignedAt : onChain.hypermarketSignedAt;
    if (signedOnChainAt > BigInt(0)) {
      // Relayed by an earlier attempt: record it, with its transaction when it can be found.
      const tx = await findAgreementTx(key, address, 'AgreementSigned', getAddress(row[f.wallet]!));
      const signedAt = row[f.signedAt] ?? new Date(Number(signedOnChainAt) * 1000);
      await CampaignContract.updateOne({ _id: row._id }, { $set: { [f.tx]: tx, [f.signedAt]: signedAt } });
      audit('campaign.contract_signature_recovered', { contractId, side: s, tx });
      continue;
    }
    const tx = await submitSignature(key, address, waiting as Hex);
    await CampaignContract.updateOne({ _id: row._id }, { $set: { [f.tx]: tx, [f.signedAt]: row[f.signedAt] ?? new Date() } });
    audit('campaign.contract_signature_relayed', { contractId, side: s, tx });
  }
  await refreshRental(contractId, key, address); // the last signature may complete the rental (and mint the card)
}

/* ---------- deposit, withdrawal and collection card ---------- */

/** The rental's period on chain: the start of its first day and the end of its last day (days are UTC midnights). */
const periodOf = (c: Pick<CampaignContractDoc, 'from' | 'to'>): [bigint, bigint] => [
  BigInt(Math.floor(c.from.getTime() / 1000)),
  BigInt(Math.floor(c.to.getTime() / 1000) + 86_400),
];

/**
 * Records what the rental's StandAgreement holds now: where the deposit is, whether the brand's card is minted, and
 * a withdrawal by the hypermarket (which takes the stand off the campaign, like an expiry: its expense is voided).
 * The chain decides; this only copies. A contract from before deposits is left as it is.
 */
async function refreshRental(contractId: string, key: ChainKey, address: Address): Promise<void> {
  const onChain = await readRental(key, address);
  if (!onChain) return;
  const row = await CampaignContract.findById(contractId, { spaceId: 1, withdrawnAt: 1 }).lean();
  if (!row) return;
  const at = (seconds: bigint) => (seconds > BigInt(0) ? new Date(Number(seconds) * 1000) : null);
  await CampaignContract.updateOne(
    { _id: row._id },
    {
      $set: {
        depositAmount: onChain.depositAmount > BigInt(0) ? onChain.depositAmount.toString() : null,
        depositState: onChain.depositState,
        depositPaidAt: at(onChain.depositPaidAt),
        cardMinted: onChain.completed,
        ...(onChain.cancelledAt > BigInt(0) && !row.withdrawnAt && { withdrawnAt: at(onChain.cancelledAt) }),
      },
    },
  );
  if (onChain.cancelledAt > BigInt(0) && !row.withdrawnAt) {
    audit('campaign.contract_withdrawn', { contractId, depositState: onChain.depositState });
    await retireStandOf(row, 'withdrawal');
  }
}

/** A registered, not-from-before-deposits contract the caller is a party to: its chain and its own address. */
async function rentalOf(user: Principal, id: string, contractId: string) {
  const { campaignName, row } = await findOwnContract(user, id, contractId);
  if (!row.chain) throw new HttpError(409, "Le contrat n'est pas encore sur la blockchain : il y est enregistré dès que les deux portefeuilles sont connus", 'CONTRACT_NOT_REGISTERED');
  return { campaignName, row, key: chainOf(row.chainKey).key, address: getAddress(row.chain.contractAddress) };
}

/**
 * The hypermarket paid its deposit (StandAgreement.payDeposit) or withdrew (StandAgreement.withdraw) from its own
 * wallet: waits for that transaction, checks it is this contract's, then records what the chain now holds. Only the
 * hypermarket. 409 `CONTRACT_NOT_REGISTERED`; 400 for another contract's transaction; 502 `CHAIN_FAILED`.
 */
export async function recordRentalTx(user: Principal, id: string, contractId: string, action: 'deposit' | 'withdraw', tx: Hex): Promise<ContractView> {
  if (sideOf(user) !== 'hypermarket') throw new HttpError(403, "Seul l'hypermarché dépose la caution ou se désiste");
  const { campaignName, row, key, address } = await rentalOf(user, id, contractId);
  await waitForTx(key, tx, address);
  await CampaignContract.updateOne({ _id: row._id }, { $set: action === 'deposit' ? { depositTx: tx } : { withdrawTx: tx } });
  await refreshRental(String(row._id), key, address);
  audit(`campaign.contract_${action}_recorded`, { actorId: user.id, campaignId: id, contractId, tx });
  return toContract((await CampaignContract.findById(row._id).lean())!, campaignName);
}

/**
 * Once the rental is over, gives the hypermarket its deposit back (StandAgreement.releaseDeposit, relayed by the app,
 * which pays the gas). Either party may ask. 409 `RENTAL_NOT_OVER` before the end of its last day, `NO_DEPOSIT_HELD`
 * when there is nothing to give back.
 */
export async function releaseRentalDeposit(user: Principal, id: string, contractId: string): Promise<ContractView> {
  const { campaignName, row, key, address } = await rentalOf(user, id, contractId);
  await refreshRental(String(row._id), key, address);
  const fresh = (await CampaignContract.findById(row._id).lean())!;
  if (fresh.depositState !== 'held' || fresh.withdrawnAt) throw new HttpError(409, "Il n'y a pas de caution à rendre", 'NO_DEPOSIT_HELD');
  if (Date.now() < Number(periodOf(fresh)[1]) * 1000) throw new HttpError(409, "La location n'est pas terminée : la caution sera rendue après son dernier jour", 'RENTAL_NOT_OVER');
  await releaseDeposit(key, address);
  await refreshRental(String(row._id), key, address);
  audit('campaign.contract_deposit_released', { actorId: user.id, campaignId: id, contractId });
  return toContract((await CampaignContract.findById(row._id).lean())!, campaignName);
}

/** The brand's collection card, drawn on chain from the rental's live state. 404 while it isn't minted. */
export async function rentalCard(user: Principal, id: string, contractId: string) {
  const { row, key, address } = await rentalOf(user, id, contractId);
  if (!row.cardMinted) await refreshRental(String(row._id), key, address); // completed since the last read?
  const card = await readRentalCard(key, row.agreementId as Hex);
  if (!card) throw new HttpError(404, "La carte n'existe pas encore : il faut les deux signatures et la caution");
  if (!row.cardMinted) await CampaignContract.updateOne({ _id: row._id }, { $set: { cardMinted: true } });
  return { ...card, chain: key };
}

/**
 * BF-20: hashes the stored PDF again and checks it against the rental's own StandAgreement (read-only, no gas).
 * 409 `CONTRACT_NOT_REGISTERED` before the first signature.
 */
export async function verifyContract(company: Principal, id: string, contractId: string): Promise<ContractVerification> {
  const { row } = await findOwnContract(company, id, contractId);
  if (!row.chain || !row.pdf || !row.documentHash) throw new HttpError(409, "Le contrat n'est pas encore sur la blockchain : il y est enregistré à la première signature", 'CONTRACT_NOT_REGISTERED');
  const pdf = await readFile('campaignContracts', row.pdf.fileId);
  const pdfHash = `0x${createHash('sha256').update(pdf).digest('hex')}`;
  const key = chainOf(row.chainKey).key;
  const chain = await readAgreement(key, getAddress(row.chain.contractAddress));
  const verdict = judgeAgreement(pdfHash, { documentHash: row.documentHash, brandWallet: row.brandWallet ?? null, hypermarketWallet: row.hypermarketWallet ?? null }, chain);
  audit('campaign.contract_verified', { actorId: company.id, campaignId: id, contractId, certified: verdict.certified });
  return { ...verdict, chain: key, contractAddress: row.chain.contractAddress, checkedAt: new Date().toISOString() };
}
