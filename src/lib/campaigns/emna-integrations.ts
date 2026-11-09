/*
 * ⚠️ FICHIER CRÉÉ ET MAINTENU PAR EMNA (étudiant 2, module Campagnes, budget et paiements).
 * NE PAS MODIFIER CE FICHIER SANS EN PARLER À EMNA AVANT.
 * Besoin d'un champ en plus ou d'un changement ? Contactez Emna : elle met le fichier à jour.
 *
 * À quoi il sert
 *   Il décrit ce que le module Campagnes consomme des autres modules, et ce qu'il leur offre.
 *   Il ne contient que des types : chaque module écrit sa propre implémentation chez lui, en respectant
 *   l'interface qui le concerne. En attendant, Campagnes utilise des données marquées « exemple ».
 *   Quand votre implémentation est prête, prévenez Emna : elle la branche côté Campagnes.
 *
 * Ce que Campagnes consomme
 *   Interface        Pour quoi faire                                   Fourni par
 *   StandDirectory   chercher des stands, voir leur fiche, leurs prix  étudiant 1 (PromotionSpace, SpaceOffer, Availability)
 *                    (jour, semaine, campagne), leurs disponibilités
 *                    et le lien vers leur vue 3D (view3dUrl)
 *   Bookings         demander, annuler et suivre une réservation       étudiant 1 (Booking, BookingRequest)
 *                    depuis une campagne
 *   HypermarketWallets  adresse du portefeuille de l'hypermarché, qui    étudiant 1 (profil de l'établissement)
 *                    signe le contrat de location sur la blockchain
 *   PromoterRates    tarif journalier d'un promoteur selon son niveau  étudiant 3 (rémunération, niveaux de carrière)
 *                    (pour estimer le coût à la création)
 *   PromoterCosts    coût des promoteurs d'une campagne                étudiant 3 (rémunération) et étudiant 4 (heures pointées)
 *   SalesReports     ventes réalisées, pour calculer le ROI            étudiant 4 (DailyReport, Performance)
 *   LogisticsCatalog articles de logistique et leur prix               étudiant 5
 *                    (pour les choisir à la création)
 *   LogisticsCosts   coûts de matériel et de transport                 étudiant 5
 *
 * Ce que Campagnes offre
 *   BookingEvents    à appeler par l'étudiant 1 quand une réservation est acceptée, refusée ou annulée.
 *                    Une réservation acceptée devient une dépense « espaces » au prix final négocié,
 *                    et son contrat peut être généré.
 *
 * Conventions : jours au format "YYYY-MM-DD", montants en TND (3 décimales au plus).
 * Partagé avec les composants client : aucun import réservé au serveur ici.
 */
import type { Principal } from '../auth/principal';
import type { CampaignType, PromoterLevel, SpaceStatus } from './types';

/* ---------- étudiant 1: marketplace ---------- */

/** One published space. A price is null when the offer doesn't propose that period. */
export type Stand = {
  id: string;
  /** The HYPERMARKET user who answers bookings and signs the contract. */
  hypermarketId: string;
  storeName: string;
  name: string;
  city: string;
  location: { lat: number; lng: number };
  surfaceM2: number;
  /** Mission types allowed on this space. */
  allowedTypes: CampaignType[];
  prices: { perDay: number | null; perWeek: number | null; perCampaign: number | null };
  /** 0 to 5; null when not rated yet. */
  rating: number | null;
  photoUrl: string | null;
  /** The marketplace's 3D view of the space (étudiant 1); null until it has one. */
  view3dUrl: string | null;
};

export type StandSearch = {
  city?: string;
  maxPricePerDay?: number;
  minSurfaceM2?: number;
  minRating?: number;
  /** Only stands free on the whole period. */
  from?: string;
  to?: string;
  type?: CampaignType;
};

export interface StandDirectory {
  /** BF-13 */
  search(q: StandSearch): Promise<Stand[]>;
  /** BF-14; null when unknown or unpublished. */
  get(standId: string): Promise<Stand | null>;
  /** BF-15: checked again by Bookings.request, this is for the UI. */
  isAvailable(standId: string, from: string, to: string): Promise<boolean>;
}

/** Statuses as Campaigns needs them: pending, negotiating, accepted, refused, cancelled (SPACE_STATUSES in types.ts). */
export type BookingStatus = SpaceStatus;

export type Booking = {
  id: string;
  standId: string;
  campaignId: string;
  /** The brand (COMPANY user) that asked. */
  companyId: string;
  from: string;
  to: string;
  status: BookingStatus;
  /** The price agreed at acceptance (after any counter-offer); null until then. */
  agreedPrice: number | null;
};

export interface Bookings {
  /** BF-15: the marketplace checks availability and blocks the slot. Throws HttpError 409 when taken. */
  request(company: Principal, b: { standId: string; campaignId: string; from: string; to: string }): Promise<Booking>;
  /** BF-17: only the brand's own booking, while pending, negotiating or accepted. */
  cancel(company: Principal, bookingId: string): Promise<Booking>;
  /** BF-16; null when it is not this brand's booking. */
  get(company: Principal, bookingId: string): Promise<Booking | null>;
  listForCampaign(company: Principal, campaignId: string): Promise<Booking[]>;
}

/** The wallet (0x address) a hypermarket signs booking contracts with; null until it has linked one. */
export interface HypermarketWallets {
  walletOf(hypermarketId: string): Promise<string | null>;
}

/** Inbound: the marketplace calls these when a booking changes, Campaigns implements them. */
export interface BookingEvents {
  /** BF-12 and BF-18: the agreed price becomes an "espaces" expense and the contract can be generated. Idempotent. */
  accepted(booking: Booking): Promise<void>;
  /** The campaign shows it; an existing expense or contract is left for the brand to settle. Idempotent. */
  closed(booking: Booking & { status: 'refused' | 'cancelled' }): Promise<void>;
}

/* ---------- étudiants 3 and 4: teams and field app ---------- */

export interface PromoterRates {
  /** TND per promoter per day for a career level; null = any level (the lowest rate). */
  dailyRate(level: PromoterLevel | null): Promise<number>;
}

export interface PromoterPool {
  /** How many promoters a campaign can count on at most (the AI never proposes more). */
  size(): Promise<number>;
}

export type PromoterCost = { promoterId: string; days: number; amount: number };

export interface PromoterCosts {
  /** BF-09, "promoteurs" category: what each promoter on the campaign costs so far. */
  forCampaign(company: Principal, campaignId: string): Promise<PromoterCost[]>;
}

/** Promoters planned for a campaign (its needs, null when not given) against those with a current mission on it. */
export type CampaignStaffing = { needed: number | null; staffed: number };

export interface PromoterStaffing {
  /** null when the campaign is not the company's. */
  forCampaign(company: Principal, campaignId: string): Promise<CampaignStaffing | null>;
}

/**
 * BF-29: what the promoters of a campaign reported from the field so far, added up over their day reports
 * (TeamDayReport: units sold, shoppers spoken to, samples given). `days` = day reports counted; `reportedUntil` = the
 * last reported day. Needs the missions (TeamAssignment) to know their campaign: see the spec in roi.ts.
 */
export type FieldResults = { units: number; contacts: number; samples: number; days: number; reportedUntil: string };

export interface SalesReports {
  /** null when nothing is reported for the campaign yet. */
  forCampaign(company: Principal, campaignId: string): Promise<FieldResults | null>;
}

/* ---------- étudiant 5: logistics ---------- */

/** A logistics order (a delivery or a return) tied to a campaign, as the campaign page shows it. Days as YYYY-MM-DD. */
export type CampaignLogisticsOrder = {
  id: string;
  number: string;
  kind: 'delivery' | 'return';
  status: 'draft' | 'confirmed' | 'preparing' | 'ready' | 'in_transit' | 'delivered' | 'delivered_issues' | 'cancelled';
  site: string;
  from: string;
  to: string;
  /** Its share of the transport, TND; null until a cost is entered. */
  cost: number | null;
  /** Where the order opens in the logistics module. */
  path: string;
};

export interface LogisticsOrders {
  /** The campaign's deliveries and returns, earliest first. The logistics module plans the equipment, not Campaigns. */
  forCampaign(company: Principal, campaignId: string): Promise<CampaignLogisticsOrder[]>;
  /** Where to prepare a new order for this campaign in the logistics module. */
  newOrderPath(campaignId: string): string;
}

/** One real cost of the logistics module for a campaign: `amount` in TND (up to 3 decimals), `spentOn` as YYYY-MM-DD. */
export type LogisticsCost = { category: 'materiel' | 'logistique'; label: string; amount: number; spentOn: string };

export interface LogisticsCosts {
  /**
   * BF-09, "matériel" and "logistique" categories: only costs actually spent (finished tours, repairs, losses). `id` is
   * stable in the logistics module ("order:<id>", "repair:<id>", "loss:<id>"): the same id again updates the expense
   * (an amount can be corrected), an id no longer returned removes it.
   */
  forCampaign(company: Principal, campaignId: string): Promise<(LogisticsCost & { id: string })[]>;
}

/**
 * A logistics item a brand can ask for, priced per unit for the whole campaign. `available`: how many pieces the brand
 * has in working order in its own fleet (the most a campaign can ask for); absent for items without a stock.
 */
export type LogisticsItem = { id: string; label: string; unitPrice: number; available?: number };

export interface LogisticsCatalog {
  /** Everything this brand can ask for, at creation: its own equipment. */
  items(company: Principal): Promise<LogisticsItem[]>;
}

/** BF-24: What hypermarkets trigger when validating bank receipts for campaign invoices */
export interface HypermarketPaymentEvents {
  confirm(hypermarket: Principal, campaignId: string, invoiceId: string, paymentId: string): Promise<void>;
  dispute(hypermarket: Principal, campaignId: string, invoiceId: string, paymentId: string, reason: string): Promise<void>;
}
