import mongoose, { Model, Schema, Types } from 'mongoose';
import { DEPOSIT_STATES, type DepositState } from '@/lib/campaigns/agreement';
import { CHAIN_KEYS, type ChainKey } from '@/lib/campaigns/chains';

/**
 * The rental contract of a stand booked for a campaign. Created as soon as the hypermarket accepts the booking; terms
 * are fixed and the PDF is built (GridFS bucket `campaignContracts`); it gets its own StandAgreement contract on chain
 * (blockchain/), at `agreementAddress`, holding only the PDF's SHA-256 and the two wallets, created once both wallets are
 * known. The status is derived (`contractStatusOf` in src/lib/campaigns/types.ts).
 */
export interface CampaignContractDoc {
  _id: Types.ObjectId;
  campaignId: Types.ObjectId;
  companyId: Types.ObjectId;
  spaceId: Types.ObjectId;
  bookingId: string;
  stand: { id: string; name: string; storeName: string; city: string; hypermarketId: string };
  from: Date;
  to: Date;
  /** 0x + keccak256 of this document's id: the CREATE2 salt of its StandAgreement. */
  agreementId: string;
  /** The testnet it is signed on: its campaign's, copied at creation. Absent on older contracts (Sepolia). */
  chainKey?: ChainKey;
  /**
   * Its own StandAgreement contract, predicted at acceptance (CREATE2 through BookingFactory) and created on chain with
   * the first signature that has both wallets. Both parties sign for this address. Null while no chain is configured.
   */
  agreementAddress?: string | null;
  /** Fixed at acceptance; absent while pending. */
  terms?: { campaignName: string; client: string; brandName: string; price: number } | null;
  pdf?: { fileId: Types.ObjectId; size: number } | null;
  /** 0x + SHA-256 of the PDF bytes, as registered on chain. */
  documentHash?: string | null;
  /** The wallet each party signed with (set at its signature), or the one registered on chain. */
  brandWallet?: string | null;
  hypermarketWallet?: string | null;
  /** Set when registered on chain: as soon as both parties' wallets are known. */
  /** registerTx is null when the creation was recovered from the chain and its transaction couldn't be found. */
  chain?: { chainId: number; contractAddress: string; registerTx: string | null } | null;
  /**
   * A party's EIP-712 signature, checked by the server, kept until it is relayed on chain (its *SignTx). A party may
   * sign before the other has a wallet: its signature waits here and is relayed at registration.
   */
  brandSignature?: string | null;
  hypermarketSignature?: string | null;
  brandSignedAt?: Date | null;
  brandSignTx?: string | null;
  hypermarketSignedAt?: Date | null;
  hypermarketSignTx?: string | null;
  /** The booking was refused or cancelled before both signed. */
  cancelledAt?: Date | null;
  /** Set if unsigned after CONTRACT_EXPIRATION_DAYS. */
  expiredAt?: Date | null;
  /**
   * The hypermarket's deposit, as last read from the rental's StandAgreement (the chain decides, the app records):
   * its amount in the chain's native unit (decimal string; null for contracts from before deposits), where it is, and
   * the transactions the hypermarket sent from its wallet.
   */
  depositAmount?: string | null;
  depositState?: DepositState;
  depositPaidAt?: Date | null;
  depositTx?: string | null;
  /** The hypermarket withdrew from the signed rental on chain (StandAgreement.withdraw). */
  withdrawnAt?: Date | null;
  withdrawTx?: string | null;
  /** The brand's collection card (RentalCard NFT) is minted: both signatures and the deposit are in. */
  cardMinted?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const optional = { type: String, default: null };

const schema = new Schema<CampaignContractDoc>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    spaceId: { type: Schema.Types.ObjectId, ref: 'CampaignSpace', required: true },
    bookingId: { type: String, required: true },
    stand: {
      id: { type: String, required: true },
      name: { type: String, required: true },
      storeName: { type: String, required: true },
      city: { type: String, required: true },
      hypermarketId: { type: String, required: true },
    },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    agreementId: { type: String, required: true },
    chainKey: { type: String, enum: CHAIN_KEYS },
    agreementAddress: optional,
    terms: {
      type: new Schema(
        { campaignName: { type: String, required: true }, client: { type: String, required: true }, brandName: { type: String, required: true }, price: { type: Number, required: true, min: 0 } },
        { _id: false },
      ),
      default: null,
    },
    pdf: { type: new Schema({ fileId: { type: Schema.Types.ObjectId, required: true }, size: { type: Number, required: true } }, { _id: false }), default: null },
    documentHash: optional,
    brandWallet: optional,
    hypermarketWallet: optional,
    chain: {
      type: new Schema({ chainId: { type: Number, required: true }, contractAddress: { type: String, required: true }, registerTx: { type: String, default: null } }, { _id: false }),
      default: null,
    },
    brandSignature: optional,
    hypermarketSignature: optional,
    brandSignedAt: { type: Date, default: null },
    brandSignTx: optional,
    hypermarketSignedAt: { type: Date, default: null },
    hypermarketSignTx: optional,
    cancelledAt: { type: Date, default: null },
    expiredAt: { type: Date, default: null },
    depositAmount: optional,
    depositState: { type: String, enum: DEPOSIT_STATES, default: 'none' },
    depositPaidAt: { type: Date, default: null },
    depositTx: optional,
    withdrawnAt: { type: Date, default: null },
    withdrawTx: optional,
    cardMinted: { type: Boolean, default: false },
  },
  { timestamps: true },
);

schema.index({ spaceId: 1 }, { unique: true }); // one contract per booked stand
schema.index({ bookingId: 1 }); // the booking's contract (a signed one blocks cancelling the booking)
schema.index({ companyId: 1, createdAt: -1 }); // a brand's contracts, newest first
schema.index({ companyId: 1, campaignId: 1 }); // a campaign's contracts
schema.index({ 'stand.hypermarketId': 1, createdAt: -1 }); // a hypermarket's contracts, newest first

// Re-register on every evaluation so `next dev` hot reload never keeps an old schema (see TeamAssignment).
if (mongoose.models.CampaignContract) mongoose.deleteModel('CampaignContract');
export const CampaignContract: Model<CampaignContractDoc> = mongoose.model<CampaignContractDoc>('CampaignContract', schema);
