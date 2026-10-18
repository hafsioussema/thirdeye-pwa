'use client';

import { useState } from 'react';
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
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface NegotiationItem {
  senderId: string;
  role: 'HYPERMARKET' | 'COMPANY';
  message: string;
  proposedDailyRate?: number | null;
  proposedDates?: { startsAt: string | Date; endsAt: string | Date } | null;
  createdAt: string | Date;
}

interface BookingData {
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
  negotiation: NegotiationItem[];
  createdAt: string | Date;
}

interface BookingsViewProps {
  initialBookings: BookingData[];
  userRole: 'HYPERMARKET' | 'COMPANY' | string;
}

export function BookingsView({ initialBookings, userRole }: BookingsViewProps) {
  const [bookings, setBookings] = useState<BookingData[]>(initialBookings);
  const [activeTab, setActiveTab] = useState<'ALL' | 'PENDING' | 'ACCEPTED' | 'COUNTER_OFFER'>('ALL');
  const [counterModalBooking, setCounterModalBooking] = useState<BookingData | null>(null);
  const [counterRate, setCounterRate] = useState('');
  const [counterMessage, setCounterMessage] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);

  const formatDate = (d: string | Date) => {
    return new Date(d).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  const handleRespond = async (bookingId: string, action: 'ACCEPT' | 'REFUSE') => {
    try {
      const res = await fetch(`/api/bookings/${bookingId}/respond`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          message: action === 'ACCEPT' ? 'Réservation acceptée' : 'Réservation refusée',
        }),
      });

      if (res.ok) {
        const updated = await res.json();
        setBookings((prev) => prev.map((b) => (b.id === bookingId ? updated : b)));
        setFeedback({
          text: action === 'ACCEPT' ? 'Réservation acceptée et confirmée !' : 'Réservation refusée.',
        });
        setTimeout(() => setFeedback(null), 3000);
      }
    } catch {
      setFeedback({ text: "Erreur lors de l'enregistrement de l'action.", error: true });
    }
  };

  const handleSendCounter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!counterModalBooking || !counterRate) return;

    try {
      const res = await fetch(`/api/bookings/${counterModalBooking.id}/respond`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'COUNTER',
          counterDailyRate: parseFloat(counterRate),
          message: counterMessage.trim() || `Proposition ajustée à ${counterRate} TND/jour`,
        }),
      });

      if (res.ok) {
        const updated = await res.json();
        setBookings((prev) => prev.map((b) => (b.id === counterModalBooking.id ? updated : b)));
        setCounterModalBooking(null);
        setFeedback({ text: 'Contre-proposition envoyée à la marque.' });
        setTimeout(() => setFeedback(null), 3000);
      }
    } catch {
      setFeedback({ text: "Erreur lors de l'envoi de la contre-proposition.", error: true });
    }
  };

  const filteredBookings = bookings.filter((b) => {
    if (activeTab === 'ALL') return true;
    return b.status === activeTab;
  });

  const getStatusBadge = (status: BookingData['status']) => {
    switch (status) {
      case 'ACCEPTED':
        return <Badge tone="success">Confirmée</Badge>;
      case 'PENDING':
        return <Badge tone="warning">En attente</Badge>;
      case 'COUNTER_OFFER':
        return <Badge tone="info">Contre-proposition</Badge>;
      case 'REFUSED':
        return <Badge tone="danger">Refusée</Badge>;
      default:
        return <Badge tone="neutral">{status}</Badge>;
    }
  };

  return (
    <div className="grid gap-6">
      {/* Toast Feedback */}
      {feedback && (
        <div
          className={`p-4 rounded-lg text-sm flex items-center gap-2 border ${
            feedback.error
              ? 'bg-destructive/10 border-destructive/20 text-destructive'
              : 'bg-primary/10 border-primary/20 text-primary'
          }`}
        >
          {feedback.error ? <AlertCircle className="size-4 shrink-0" /> : <CheckCircle2 className="size-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-input pb-2 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        {(['ALL', 'PENDING', 'ACCEPTED', 'COUNTER_OFFER'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            {tab === 'ALL' && `Toutes (${bookings.length})`}
            {tab === 'PENDING' && `En attente (${bookings.filter((b) => b.status === 'PENDING').length})`}
            {tab === 'ACCEPTED' && `Confirmées (${bookings.filter((b) => b.status === 'ACCEPTED').length})`}
            {tab === 'COUNTER_OFFER' && `Négociations (${bookings.filter((b) => b.status === 'COUNTER_OFFER').length})`}
          </button>
        ))}
      </div>

      {/* Bookings List */}
      {filteredBookings.length === 0 ? (
        <Card className="p-8 sm:p-12 text-center border-dashed border-input flex flex-col items-center justify-center">
          <CalendarCheck className="size-10 sm:size-12 text-muted-foreground/40 mb-3" />
          <h3 className="font-semibold text-base sm:text-lg">Aucune demande trouvée</h3>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-sm mt-1">
            Les demandes de réservation soumises par les marques apparaîtront ici avec leurs dates et tarifs.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4">
          {filteredBookings.map((b) => (
            <Card key={b.id} className="p-4 sm:p-5 border-input bg-card flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {getStatusBadge(b.status)}
                  <span className="text-xs px-2 py-0.5 rounded bg-muted font-medium">
                    {b.activityType.replace('_', ' ')}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Demande #{b.id.slice(-6).toUpperCase()}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1.5 sm:gap-4 text-xs sm:text-sm">
                  <div className="flex items-center gap-1.5 text-foreground font-medium">
                    <Calendar className="size-4 text-muted-foreground shrink-0" />
                    <span>
                      Du {formatDate(b.startsAt)} au {formatDate(b.endsAt)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 text-foreground font-medium">
                    <DollarSign className="size-4 text-muted-foreground shrink-0" />
                    <span>
                      {b.proposedDailyRate} TND / jour (Total: <strong>{b.totalPrice} TND</strong>)
                    </span>
                  </div>
                </div>

                {b.notes && (
                  <p className="text-xs text-muted-foreground bg-muted/40 p-2.5 rounded break-words">
                    <strong>Note :</strong> {b.notes}
                  </p>
                )}

                {b.negotiation.length > 0 && (
                  <details className="text-xs text-muted-foreground cursor-pointer pt-1">
                    <summary className="hover:text-foreground font-medium flex items-center gap-1 min-h-[32px]">
                      <MessageSquare className="size-3.5 shrink-0" />
                      Historique des échanges ({b.negotiation.length})
                    </summary>
                    <div className="space-y-1.5 mt-2 ps-2 border-s-2 border-border">
                      {b.negotiation.map((msg, i) => (
                        <div key={i} className="text-xs break-words">
                          <span className="font-semibold text-foreground">
                            {msg.role === 'HYPERMARKET' ? 'Grande surface' : 'Entreprise'} :
                          </span>{' '}
                          {msg.message}
                          {msg.proposedDailyRate && ` (${msg.proposedDailyRate} TND/j)`}
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>

              {/* Actions for Hypermarket owner */}
              {userRole === 'HYPERMARKET' && (b.status === 'PENDING' || b.status === 'COUNTER_OFFER') && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full md:w-auto shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-border">
                  <Button
                    variant="outline"
                    className="min-h-[44px] justify-center text-xs text-destructive hover:bg-destructive/10"
                    onClick={() => handleRespond(b.id, 'REFUSE')}
                  >
                    <X className="size-3.5 me-1.5 shrink-0" />
                    Refuser
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-[44px] justify-center text-xs"
                    onClick={() => {
                      setCounterModalBooking(b);
                      setCounterRate(String(b.proposedDailyRate));
                    }}
                  >
                    <ArrowRightLeft className="size-3.5 me-1.5 shrink-0" />
                    Contre-offre
                  </Button>
                  <Button
                    className="min-h-[44px] justify-center text-xs"
                    onClick={() => handleRespond(b.id, 'ACCEPT')}
                  >
                    <Check className="size-3.5 me-1.5 shrink-0" />
                    Accepter
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Modal: Counter Offer */}
      {counterModalBooking && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <Card className="w-full sm:max-w-md p-5 sm:p-6 bg-card border-input shadow-xl animate-in fade-in-50 rounded-t-2xl sm:rounded-xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold mb-2">Formuler une contre-proposition</h3>
            <p className="text-xs text-muted-foreground mb-4">
              Proposez un nouveau tarif journalier ou envoyez un message explicatif à l&apos;entreprise.
            </p>

            <form onSubmit={handleSendCounter} className="grid gap-4">
              <div>
                <Label htmlFor="counter-rate">Nouveau tarif journalier (TND / jour)</Label>
                <Input
                  id="counter-rate"
                  type="number"
                  min="1"
                  step="5"
                  value={counterRate}
                  onChange={(e) => setCounterRate(e.target.value)}
                  className="min-h-[44px]"
                  required
                />
              </div>

              <div>
                <Label htmlFor="counter-msg">Message d&apos;accompagnement</Label>
                <Input
                  id="counter-msg"
                  value={counterMessage}
                  onChange={(e) => setCounterMessage(e.target.value)}
                  placeholder="ex: Tarif ajusté pour forte affluence le weekend"
                  className="min-h-[44px]"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 mt-5">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => setCounterModalBooking(null)}
                >
                  Annuler
                </Button>
                <Button type="submit" className="min-h-[44px]">Transmettre la contre-offre</Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
