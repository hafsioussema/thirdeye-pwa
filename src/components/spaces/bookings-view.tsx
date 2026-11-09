'use client';

import { sessionFetch } from '@/lib/client/api';
import { AvailabilityCalendar } from './availability-calendar';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Paging } from './paging';
import { BOOKING_STATUSES } from '@/lib/spaces/constants';

import { isoBookingDay, validProposedDates } from '@/lib/spaces/booking-dates';
import {
  Calendar,
  Check,
  DollarSign,
  MessageSquare,
  X,
  ArrowRightLeft,
  CalendarCheck,
  CheckCircle2,
  AlertCircle,
  Box,
  Ban,
  Clock,
  Sparkles,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  getAllowedActions,
  getNegotiationTurn,
  countCounterOffers,
  daysInclusive,
  MAX_COUNTER_OFFERS,
  type BookingStateSnapshot,
  type BookingActorRole,
} from '@/lib/spaces/booking-machine';
import { StandPreview3D } from './three/stand-preview-3d';
import type { StandCustomizationConfig } from './three/promotional-kiosk';

interface NegotiationItem {
  senderId: string;
  role: 'HYPERMARKET' | 'COMPANY';
  message: string;
  proposedDailyRate?: number | null;
  proposedDates?: { startsAt: string | Date; endsAt: string | Date } | null;
  createdAt: string | Date;
}

export interface BookingData {
  storeName?: string | null; spaceName?: string | null; companyName?: string | null;
  id: string;
  spaceId: string;
  storeId: string;
  companyId: string;
  startsAt: string | Date;
  endsAt: string | Date;
  proposedDailyRate: number;
  totalPrice: number;
  activityType: string;
  status: 'PENDING' | 'ACCEPTED' | 'REFUSED' | 'COUNTER_OFFER' | 'CANCELLED';
  notes?: string | null;
  customization?: StandCustomizationConfig | null;
  negotiation: NegotiationItem[];
  cancellationReason?: string | null;
  createdAt: string | Date;
}

interface BookingsViewProps {
  initialTotal?: number;
  initialBookings: BookingData[];
  userRole: 'HYPERMARKET' | 'COMPANY' | string;
}

function normalizeBooking(booking: BookingData): BookingData {
  return { ...booking, negotiation: (booking.negotiation ?? []).map(message => ({
    ...message, proposedDates: validProposedDates(message.proposedDates),
  })) };
}

export function BookingsView({ initialBookings, initialTotal, userRole }: BookingsViewProps) {
  const t = useTranslations('Maintenance');
  const p2 = useTranslations('Phase2');
  const params = useSearchParams();
  const [filters,setFilters] = useState<Record<string,string>>({search:params.get('booking')??''});
  const [page,setPage]=useState(1),[total,setTotal]=useState(initialTotal??initialBookings.length),[loading,setLoading]=useState(false),[loadError,setLoadError]=useState(''),[reload,setReload]=useState(0);
  const reference=params.get('booking')??'';
  const [previousReference,setPreviousReference]=useState(reference);
  if(previousReference!==reference){setPreviousReference(reference);setFilters({search:reference});setPage(1);}
  const [calendarRevision,setCalendarRevision] = useState(0);
  const [bookings, setBookings] = useState<BookingData[]>(() => initialBookings.map(normalizeBooking));
  const [activeTab, setActiveTab] = useState<string>('ALL');
  
  // Modals state
  const [counterModalBooking, setCounterModalBooking] = useState<BookingData | null>(null);
  const [counterRate, setCounterRate] = useState('');
  const [counterStartsAt, setCounterStartsAt] = useState('');
  const [counterEndsAt, setCounterEndsAt] = useState('');
  const [counterMessage, setCounterMessage] = useState('');
  const [counterFormError, setCounterFormError] = useState<string | null>(null);

  const [reasonModalBooking, setReasonModalBooking] = useState<{
    booking: BookingData;
    action: 'REFUSE' | 'CANCEL';
  } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);

  const [previewBooking, setPreviewBooking] = useState<BookingData | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);

  const formatDate = (d: string | Date) => {
    return new Date(d).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  const toIsoDateString = (d: string | Date) => {
    return isoBookingDay(d);
  };

  const query = new URLSearchParams({page:String(page),pageSize:'20',...Object.fromEntries(Object.entries(filters).filter(([,v])=>v)),...(activeTab==='ALL'?{}:{status:activeTab})}).toString();
  useEffect(()=>{const abort=new AbortController();async function load(){await Promise.resolve();if(abort.signal.aborted)return;setLoading(true);setLoadError('');try{const res=await sessionFetch(`/api/bookings?${query}`,{signal:abort.signal});if(!res.ok)throw Error();const data=await res.json();if(!abort.signal.aborted){setBookings(data.items.map(normalizeBooking));setTotal(data.total);if(page>1&&data.items.length===0)setPage(Math.max(1,Math.ceil(data.total/20)));}}catch{if(!abort.signal.aborted)setLoadError(p2('loadError'));}finally{if(!abort.signal.aborted)setLoading(false);}}void load();return()=>abort.abort();},[query,reload,page,p2]);
  const refreshBookings = async () => {setCalendarRevision(n=>n+1);setReload(n=>n+1);};

  const mapErrorMessage = (status: number, data: { message?: string; error?: string; code?: string }) => {
    const raw = data.code || data.error || data.message || '';
    if (status === 409) {
      if (raw.includes('NOT_YOUR_TURN') || raw.includes('tour')) {
        return "Ce n'est pas votre tour de répondre à cette contre-proposition.";
      }
      if (raw.includes('SPACE_CONFLICT') || raw.includes('réservé') || raw.includes('conflit')) {
        return 'Cet emplacement est déjà réservé aux dates sélectionnées.';
      }
    }
    if (status === 400) {
      if (raw.includes('MAX_COUNTERS_REACHED') || raw.includes('maximal')) {
        return 'Le nombre maximal de 6 contre-propositions a été atteint pour cette réservation.';
      }
      if (raw.includes('CANCELLATION_REASON_REQUIRED') || raw.includes('motif')) {
        return 'Un motif est obligatoire pour annuler une réservation confirmée.';
      }
      if (raw.includes('ALREADY_ACCEPTED')) {
        return 'Impossible de modifier une réservation déjà confirmée (seule l\'annulation est autorisée).';
      }
    }
    return data.error || data.message || "Une erreur est survenue lors de l'enregistrement de l'action.";
  };

  const toSnapshot = (b: BookingData): BookingStateSnapshot => ({
    status: b.status,
    startsAt: new Date(b.startsAt),
    endsAt: new Date(b.endsAt),
    proposedDailyRate: b.proposedDailyRate,
    totalPrice: b.totalPrice,
    negotiation: (b.negotiation || []).map((n) => ({
      role: n.role,
      proposedDailyRate: n.proposedDailyRate,
      proposedDates: n.proposedDates
        ? {
            startsAt: new Date(n.proposedDates.startsAt),
            endsAt: new Date(n.proposedDates.endsAt),
          }
        : null,
      message: n.message,
      createdAt: new Date(n.createdAt),
    })),
  });

  const getEndpoint = (bookingId: string) => {
    return userRole === 'HYPERMARKET'
      ? `/api/bookings/${bookingId}/respond`
      : `/api/bookings/${bookingId}/counter`;
  };

  const handleAccept = async (booking: BookingData) => {
    setIsSubmitting(true);
    try {
      const res = await sessionFetch(getEndpoint(booking.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ACCEPT',
          message: 'Proposition acceptée et réservation confirmée.',
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setBookings((prev) => prev.map((b) => (b.id === booking.id ? normalizeBooking({...b,...data}) : b)));
        await refreshBookings();
        setFeedback({ text: 'Réservation acceptée et confirmée avec succès !' });
      } else {
        setFeedback({ text: mapErrorMessage(res.status, data), error: true });
      }
    } catch {
      setFeedback({ text: "Erreur réseau lors de l'enregistrement de l'action.", error: true });
    } finally {
      setIsSubmitting(false);
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  const handleOpenCounter = (b: BookingData) => {
    setCounterModalBooking(b);
    setCounterFormError(null);

    // Default values from current active proposal
    const latestProposal = [...(b.negotiation || [])]
      .reverse()
      .find((n) => n.proposedDailyRate != null || n.proposedDates != null);

    const initialRate = latestProposal?.proposedDailyRate ?? b.proposedDailyRate;
    const initialStartsAt = latestProposal?.proposedDates?.startsAt ?? b.startsAt;
    const initialEndsAt = latestProposal?.proposedDates?.endsAt ?? b.endsAt;

    setCounterRate(String(initialRate));
    setCounterStartsAt(toIsoDateString(initialStartsAt));
    setCounterEndsAt(toIsoDateString(initialEndsAt));
    setCounterMessage('');
  };

  const handleSendCounter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!counterModalBooking) return;

    const rateNum = parseFloat(counterRate);
    if (isNaN(rateNum) || rateNum < 1) {
      setCounterFormError('Le tarif journalier doit être supérieur ou égal à 1 TND.');
      return;
    }

    if (!counterStartsAt || !counterEndsAt) {
      setCounterFormError('Les dates de début et de fin sont requises.');
      return;
    }

    if (counterStartsAt > counterEndsAt) {
      setCounterFormError('La date de début doit être antérieure ou égale à la date de fin.');
      return;
    }

    const trimmedMsg = counterMessage.trim();
    if (!trimmedMsg) {
      setCounterFormError("Un message d'accompagnement est requis (1 à 1000 caractères).");
      return;
    }

    setIsSubmitting(true);
    setCounterFormError(null);

    try {
      const res = await sessionFetch(getEndpoint(counterModalBooking.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'COUNTER',
          counterDailyRate: rateNum,
          counterDates: {
            startsAt: counterStartsAt,
            endsAt: counterEndsAt,
          },
          message: trimmedMsg,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setBookings((prev) => prev.map((b) => (b.id === counterModalBooking.id ? normalizeBooking({...b,...data}) : b)));
        setCounterModalBooking(null);
        await refreshBookings();
        setFeedback({ text: 'Contre-proposition transmise avec succès !' });
      } else {
        setCounterFormError(mapErrorMessage(res.status, data));
      }
    } catch {
      setCounterFormError("Erreur réseau lors de l'envoi de la contre-proposition.");
    } finally {
      setIsSubmitting(false);
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  const handleOpenReasonModal = (booking: BookingData, action: 'REFUSE' | 'CANCEL') => {
    setReasonModalBooking({ booking, action });
    setReasonText('');
    setReasonError(null);
  };

  const handleConfirmReasonAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonModalBooking) return;

    const { booking, action } = reasonModalBooking;
    const trimmed = reasonText.trim();

    if (booking.status === 'ACCEPTED' && !trimmed) {
      setReasonError('Un motif d\'annulation est obligatoire pour annuler une réservation confirmée.');
      return;
    }

    setIsSubmitting(true);
    setReasonError(null);

    try {
      const res = await sessionFetch(getEndpoint(booking.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          message: trimmed || (action === 'REFUSE' ? 'Réservation refusée' : 'Réservation annulée'),
          cancellationReason: trimmed || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setBookings((prev) => prev.map((b) => (b.id === booking.id ? normalizeBooking({...b,...data}) : b)));
        setReasonModalBooking(null);
        await refreshBookings();
        setFeedback({
          text: action === 'REFUSE' ? 'Demande de réservation refusée.' : 'Réservation annulée.',
        });
      } else {
        setReasonError(mapErrorMessage(res.status, data));
      }
    } catch {
      setReasonError("Erreur réseau lors de l'enregistrement de l'action.");
    } finally {
      setIsSubmitting(false);
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  const filteredBookings = bookings;

  // Calculate recomputed total for counter preview modal
  const counterDays =
    counterStartsAt && counterEndsAt && counterStartsAt <= counterEndsAt
      ? daysInclusive(new Date(counterStartsAt), new Date(counterEndsAt))
      : 0;
  const counterPreviewTotal = counterDays * (parseFloat(counterRate) || 0);

  return (
    <div className="grid gap-6">
      {/* Toast Feedback */}
      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`p-4 rounded-lg text-xs sm:text-sm flex items-center gap-2 border ${
            feedback.error
              ? 'bg-destructive/10 border-destructive/20 text-destructive'
              : 'bg-primary/10 border-primary/20 text-primary'
          }`}
        >
          {feedback.error ? <AlertCircle className="size-4 shrink-0" /> : <CheckCircle2 className="size-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <AvailabilityCalendar revision={calendarRevision} bookings={bookings} role={userRole} preferredSpaceId={reference ? bookings.find(b => b.id === reference || b.id.endsWith(reference))?.spaceId : undefined} />
      <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);setFilters(Object.fromEntries(Array.from(data.entries()).map(([k,v])=>[k,String(v)])));setPage(1);}}>
      {(['search','company','space','from','to'] as const).map(key=><div key={key}><Label htmlFor={`filter-${key}`}>{p2(key)}</Label><Input id={`filter-${key}`} name={key} type={key==='from'||key==='to'?'date':'text'} defaultValue={filters[key]??''} maxLength={120}/></div>)}<Button type="submit" disabled={loading}>{p2('apply')}</Button><Button type="reset" variant="outline" onClick={e=>{e.preventDefault();e.currentTarget.form?.querySelectorAll('input').forEach(input=>{input.value='';});setFilters({});setActiveTab('ALL');setPage(1);}}>{p2('reset')}</Button></form>
      {loading&&<p role="status">{p2('loading')}</p>}{loadError&&<p role="alert">{loadError}<Button variant="outline" onClick={()=>setReload(n=>n+1)}>{p2('retry')}</Button></p>}
      <Paging page={page} total={total} pageSize={20} busy={loading} onPage={setPage}/>
      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-input pb-2 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        {(['ALL', ...BOOKING_STATUSES] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => {setActiveTab(tab);setPage(1);}}
            className={`min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            {p2(`statuses.${tab}`)}
          </button>
        ))}
      </div>

      {/* Bookings List */}
      {filteredBookings.length === 0 ? (
        <Card className="p-8 sm:p-12 text-center border-dashed border-input flex flex-col items-center justify-center">
          <CalendarCheck className="size-10 sm:size-12 text-muted-foreground/40 mb-3" />
          <h3 className="font-semibold text-base sm:text-lg">Aucune demande trouvée</h3>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-sm mt-1">
            Les demandes de réservation et contre-propositions apparaîtront ici avec leurs dates et tarifs.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4">
          {filteredBookings.map((b) => {
            const snapshot = toSnapshot(b);
            const isRoleActor = userRole === 'HYPERMARKET' || userRole === 'COMPANY';
            const allowedActions = isRoleActor
              ? getAllowedActions(snapshot, userRole as BookingActorRole)
              : [];
            const activeTurn = getNegotiationTurn(snapshot);
            const counterRounds = countCounterOffers(snapshot.negotiation);

            // Latest proposal terms
            const latestProposal = [...(b.negotiation || [])]
              .reverse()
              .find((n) => n.proposedDailyRate != null || n.proposedDates != null);

            const activeRate = latestProposal?.proposedDailyRate ?? b.proposedDailyRate;
            const activeStarts = latestProposal?.proposedDates?.startsAt ?? b.startsAt;
            const activeEnds = latestProposal?.proposedDates?.endsAt ?? b.endsAt;
            const activeDays = daysInclusive(new Date(activeStarts), new Date(activeEnds));
            const activeTotalPrice = activeDays * activeRate;

            // Turn Badge determination
            const renderTurnBadge = () => {
              if (b.status === 'ACCEPTED') {
                return <Badge tone="success">Confirmée</Badge>;
              }
              if (b.status === 'REFUSED') {
                return <Badge tone="danger">Refusée</Badge>;
              }
              if (b.status === 'CANCELLED') {
                return <Badge tone="neutral">Annulée</Badge>;
              }
              if (b.status === 'PENDING') {
                if (userRole === 'HYPERMARKET') {
                  return <Badge tone="warning">À vous de répondre</Badge>;
                }
                return <Badge tone="neutral">En attente du magasin</Badge>;
              }
              if (b.status === 'COUNTER_OFFER') {
                if (activeTurn === userRole) {
                  return <Badge tone="warning">À vous de répondre</Badge>;
                }
                if (activeTurn === 'COMPANY') {
                  return <Badge tone="neutral">En attente de la marque</Badge>;
                }
                return <Badge tone="neutral">En attente du magasin</Badge>;
              }
              return <Badge tone="neutral">{b.status}</Badge>;
            };

            return (
              <Card
                key={b.id} data-booking={b.id}
                className="p-4 sm:p-5 border-input bg-card flex flex-col gap-4 transition-shadow hover:shadow-xs"
              >
                {/* Header row: status, turn badge, activity and id */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {renderTurnBadge()}
                    <span className="text-xs px-2 py-0.5 rounded bg-muted font-medium">
                      {b.activityType.replace('_', ' ')}
                    </span>
                    <span className="text-xs text-muted-foreground font-mono">
                      #{b.id.slice(-6).toUpperCase()}
                    </span>
                  </div>

                  {b.status === 'COUNTER_OFFER' && (
                    <span className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground font-medium flex items-center gap-1">
                      <Clock className="size-3" />
                      Round {counterRounds}/{MAX_COUNTER_OFFERS}
                    </span>
                  )}
                </div>

                {/* Highlighted CURRENTLY PROPOSED terms */}
                <div className="p-3.5 rounded-lg bg-primary/5 border border-primary/20 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-primary text-xs flex items-center gap-1.5">
                      <CheckCircle2 className="size-3.5" />
                      Termes actuellement proposés
                    </span>
                    <span className="text-xs font-semibold text-foreground">
                      Total : {activeTotalPrice} TND ({activeDays} jour{activeDays > 1 ? 's' : ''})
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-4 text-xs">
                    <div className="flex items-center gap-1.5 text-foreground font-medium">
                      <Calendar className="size-3.5 text-muted-foreground shrink-0" />
                      <span>
                        Du {formatDate(activeStarts)} au {formatDate(activeEnds)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-foreground font-medium">
                      <DollarSign className="size-3.5 text-muted-foreground shrink-0" />
                      <span>{activeRate} TND / jour</span>
                    </div>

                    {b.customization?.brandName && (
                      <div className="flex items-center gap-1.5 text-foreground">
                        <Sparkles className="size-3.5 text-primary shrink-0" />
                        <span>Enseigne : <strong>{b.customization.brandName}</strong></span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-sm space-y-1"><p className="font-semibold">{b.storeName??t('missingStore')} / {b.spaceName??t('missingSpace')}</p><p>{t('company')}: {b.companyName??t('missingCompany')}</p></div>
                {/* Initial request note or cancellation reason */}
                {b.notes && (
                  <p className="text-xs text-muted-foreground bg-muted/40 p-2.5 rounded break-words">
                    <strong>Note initiale :</strong> {b.notes}
                  </p>
                )}

                {b.cancellationReason && (
                  <p className="text-xs text-destructive bg-destructive/10 border border-destructive/20 p-2.5 rounded break-words">
                    <strong>Motif d&apos;annulation :</strong> {b.cancellationReason}
                  </p>
                )}

                {/* Negotiation Thread with Term Diffs */}
                {b.negotiation && b.negotiation.length > 0 && (
                  <details className="text-xs text-muted-foreground cursor-pointer pt-1">
                    <summary className="hover:text-foreground font-medium flex items-center gap-1.5 min-h-[36px] select-none">
                      <MessageSquare className="size-3.5 shrink-0" />
                      Historique des échanges ({b.negotiation.length})
                    </summary>
                    <div className="space-y-2 mt-2 ps-3 border-s-2 border-border">
                      {b.negotiation.map((msg, i) => {
                        // Calendar day of a date, or null when missing/invalid (an empty proposedDates subdoc).
                        const day = (d: unknown) => {
                          if (d == null) return null;
                          const t = new Date(d as string);
                          return Number.isNaN(t.getTime()) ? null : t.toISOString().slice(0, 10);
                        };
                        const hasDates = (n: typeof msg) =>
                          day(n.proposedDates?.startsAt) != null && day(n.proposedDates?.endsAt) != null;

                        // Check diff compared to preceding terms
                        const prevProposal = [...b.negotiation.slice(0, i)]
                          .reverse()
                          .find((n) => n.proposedDailyRate != null || hasDates(n));

                        const prevRate = prevProposal?.proposedDailyRate ?? b.proposedDailyRate;
                        const prevHasDates = prevProposal != null && hasDates(prevProposal);
                        const prevStarts = prevHasDates ? prevProposal!.proposedDates!.startsAt : b.startsAt;
                        const prevEnds = prevHasDates ? prevProposal!.proposedDates!.endsAt : b.endsAt;

                        const hasRateDiff =
                          msg.proposedDailyRate != null && msg.proposedDailyRate !== prevRate;
                        const hasDatesDiff =
                          hasDates(msg) &&
                          (day(msg.proposedDates?.startsAt) !== day(prevStarts) ||
                            day(msg.proposedDates?.endsAt) !== day(prevEnds));

                        return (
                          <div
                            key={i}
                            className="p-2.5 rounded-md bg-muted/40 border border-input space-y-1 text-xs break-words"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                              <span className="font-semibold text-foreground">
                                {msg.role === 'HYPERMARKET' ? 'Magasin (Galerie)' : 'Marque (Entreprise)'}
                              </span>
                              <span className="text-muted-foreground">{formatDate(msg.createdAt)}</span>
                            </div>

                            <p className="text-foreground">{msg.message}</p>

                            {(hasRateDiff || hasDatesDiff) && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {hasRateDiff && (
                                  <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-medium">
                                    Tarif : {prevRate} → {msg.proposedDailyRate} TND/j
                                  </span>
                                )}
                                {hasDatesDiff && msg.proposedDates && (
                                  <span className="px-1.5 py-0.5 rounded bg-muted text-foreground text-[10px] font-medium border border-border">
                                    Dates : {formatDate(prevStarts)} - {formatDate(prevEnds)} →{' '}
                                    {formatDate(msg.proposedDates.startsAt)} - {formatDate(msg.proposedDates.endsAt)}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </details>
                )}

                {/* Footer Action Controls for BOTH roles */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                  {/* Stand 3D preview button */}
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px] text-xs flex items-center gap-1.5"
                    onClick={() => setPreviewBooking(b)}
                  >
                    <Box className="size-3.5 text-primary shrink-0" />
                    <span>Visualiser le stand 3D</span>
                  </Button>

                  {/* Actions allowed by state machine */}
                  <div className="flex flex-wrap items-center gap-2 ms-auto">
                    {allowedActions.includes('CANCEL') && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-[44px] text-xs text-destructive hover:bg-destructive/10"
                        onClick={() => handleOpenReasonModal(b, 'CANCEL')}
                        disabled={isSubmitting}
                      >
                        <Ban className="size-3.5 me-1.5 shrink-0" />
                        Annuler
                      </Button>
                    )}

                    {allowedActions.includes('REFUSE') && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-[44px] text-xs text-destructive hover:bg-destructive/10"
                        onClick={() => handleOpenReasonModal(b, 'REFUSE')}
                        disabled={isSubmitting}
                      >
                        <X className="size-3.5 me-1.5 shrink-0" />
                        Refuser
                      </Button>
                    )}

                    {allowedActions.includes('COUNTER') && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-[44px] text-xs"
                        onClick={() => handleOpenCounter(b)}
                        disabled={isSubmitting || counterRounds >= MAX_COUNTER_OFFERS}
                        title={
                          counterRounds >= MAX_COUNTER_OFFERS
                            ? 'Nombre maximal de contre-propositions atteint'
                            : undefined
                        }
                      >
                        <ArrowRightLeft className="size-3.5 me-1.5 shrink-0" />
                        Contre-offre ({counterRounds}/{MAX_COUNTER_OFFERS})
                      </Button>
                    )}

                    {allowedActions.includes('ACCEPT') && (
                      <Button
                        type="button"
                        className="min-h-[44px] text-xs"
                        onClick={() => handleAccept(b)}
                        disabled={isSubmitting}
                      >
                        <Check className="size-3.5 me-1.5 shrink-0" />
                        Accepter
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal: Counter Offer Form with live preview */}
      {counterModalBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="counter-title"
          className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <Card className="w-full sm:max-w-lg p-5 sm:p-6 bg-card border-input shadow-xl animate-in fade-in-50 rounded-t-2xl sm:rounded-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <h3 id="counter-title" className="text-base sm:text-lg font-bold">
                Formuler une contre-proposition
              </h3>
              <button
                type="button"
                onClick={() => setCounterModalBooking(null)}
                className="size-8 rounded-md flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground"
                aria-label="Fermer la modal"
              >
                <X className="size-4" />
              </button>
            </div>

            <p className="text-xs text-muted-foreground mb-4">
              Ajustez le tarif journalier, les dates d&apos;occupation et fournissez un message d&apos;explication.
            </p>

            {counterFormError && (
              <div
                role="alert"
                className="p-3 mb-4 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2"
              >
                <AlertCircle className="size-4 shrink-0" />
                <span>{counterFormError}</span>
              </div>
            )}

            <form onSubmit={handleSendCounter} className="grid gap-4">
              <div>
                <Label htmlFor="counter-rate">Tarif journalier proposé (TND / jour)</Label>
                <Input
                  id="counter-rate"
                  type="number"
                  min="1"
                  step="any"
                  value={counterRate}
                  onChange={(e) => setCounterRate(e.target.value)}
                  className="min-h-[44px]"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="counter-starts">Date de début</Label>
                  <Input
                    id="counter-starts"
                    type="date"
                    value={counterStartsAt}
                    onChange={(e) => setCounterStartsAt(e.target.value)}
                    className="min-h-[44px]"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="counter-ends">Date de fin</Label>
                  <Input
                    id="counter-ends"
                    type="date"
                    value={counterEndsAt}
                    onChange={(e) => setCounterEndsAt(e.target.value)}
                    className="min-h-[44px]"
                    required
                  />
                </div>
              </div>

              {/* Recomputed Total Price Preview */}
              <div className="p-3 rounded-lg bg-primary/10 border border-primary/20 text-xs text-primary flex items-center justify-between">
                <span>Total estimé (aperçu) :</span>
                <span className="font-bold text-sm">
                  {counterPreviewTotal > 0 ? `${counterPreviewTotal} TND` : 'Dates invalides'}
                  {counterDays > 0 && ` (${counterDays} j)`}
                </span>
              </div>

              <div>
                <Label htmlFor="counter-msg">Message d&apos;accompagnement (obligatoire)</Label>
                <Input
                  id="counter-msg"
                  value={counterMessage}
                  onChange={(e) => setCounterMessage(e.target.value)}
                  placeholder="ex: Proposition ajustée selon la période et les affluences attendues"
                  className="min-h-[44px]"
                  maxLength={1000}
                  required
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 mt-4">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => setCounterModalBooking(null)}
                  disabled={isSubmitting}
                >
                  Annuler
                </Button>
                <Button type="submit" className="min-h-[44px]" disabled={isSubmitting}>
                  {isSubmitting ? 'Transmission...' : 'Transmettre la contre-offre'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Modal: Refuse / Cancel with Reason */}
      {reasonModalBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reason-title"
          className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <Card className="w-full sm:max-w-md p-5 sm:p-6 bg-card border-input shadow-xl animate-in fade-in-50 rounded-t-2xl sm:rounded-xl">
            <div className="flex items-center justify-between mb-2">
              <h3 id="reason-title" className="text-base sm:text-lg font-bold">
                {reasonModalBooking.action === 'REFUSE'
                  ? 'Refuser la demande'
                  : 'Annuler la réservation'}
              </h3>
              <button
                type="button"
                onClick={() => setReasonModalBooking(null)}
                className="size-8 rounded-md flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-foreground"
                aria-label="Fermer la modal"
              >
                <X className="size-4" />
              </button>
            </div>

            <p className="text-xs text-muted-foreground mb-4">
              {reasonModalBooking.booking.status === 'ACCEPTED'
                ? 'Cette réservation est confirmée. Vous devez obligatoirement spécifier un motif d\'annulation.'
                : 'Indiquez un motif d\'annulation ou de refus pour informer l\'autre partie.'}
            </p>

            {reasonError && (
              <div
                role="alert"
                className="p-3 mb-4 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2"
              >
                <AlertCircle className="size-4 shrink-0" />
                <span>{reasonError}</span>
              </div>
            )}

            <form onSubmit={handleConfirmReasonAction} className="grid gap-4">
              <div>
                <Label htmlFor="action-reason">
                  Motif {reasonModalBooking.booking.status === 'ACCEPTED' ? '(obligatoire)' : '(optionnel)'}
                </Label>
                <Input
                  id="action-reason"
                  value={reasonText}
                  onChange={(e) => setReasonText(e.target.value)}
                  placeholder="ex: Indisponibilité de l'équipe, maintenance exceptionnelle..."
                  className="min-h-[44px]"
                  maxLength={300}
                  required={reasonModalBooking.booking.status === 'ACCEPTED'}
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 mt-4">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => setReasonModalBooking(null)}
                  disabled={isSubmitting}
                >
                  Retour
                </Button>
                <Button
                  type="submit"
                  variant="outline"
                  className="min-h-[44px] text-destructive hover:bg-destructive/10"
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? 'Traitement...'
                    : reasonModalBooking.action === 'REFUSE'
                    ? 'Confirmer le refus'
                    : 'Confirmer l\'annulation'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Modal: Stand 3D Detail Dialog (ONLY one WebGL canvas mounted) */}
      {previewBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-title"
          className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
        >
          <Card className="w-full sm:max-w-2xl p-5 sm:p-6 bg-card border-input shadow-2xl animate-in fade-in-50 rounded-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
              <div className="flex items-center gap-2">
                <Box className="size-5 text-primary shrink-0" />
                <div>
                  <h3 id="preview-title" className="font-bold text-base sm:text-lg">
                    Inspection 3D du Stand
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Demande #{previewBooking.id.slice(-6).toUpperCase()} · {previewBooking.activityType.replace('_', ' ')}
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                className="size-9 p-0 flex items-center justify-center rounded-lg"
                onClick={() => setPreviewBooking(null)}
                aria-label="Fermer la vue 3D"
              >
                <X className="size-4" />
              </Button>
            </div>

            <StandPreview3D
              customization={previewBooking.customization}
              spaceName={`Demande #${previewBooking.id.slice(-6).toUpperCase()}`}
            />

            <div className="flex justify-end pt-4 mt-4 border-t border-border">
              <Button
                type="button"
                className="min-h-[44px]"
                onClick={() => setPreviewBooking(null)}
              >
                Fermer l&apos;aperçu
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
