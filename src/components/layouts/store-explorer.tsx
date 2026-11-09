'use client';
import { sessionFetch } from '@/lib/client/api';
import Link from 'next/link';
import { MarketplaceOffers } from '@/components/spaces/marketplace-offers';
import { AvailabilityCalendar } from '@/components/spaces/availability-calendar';
import { saveSnapshot, snapshotKey } from '@/lib/layouts/offline';
import { usePlanAccount, useConnection } from './offline-account';
import { PlanDrawing } from './plan-drawing';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import type { StoreLayout } from '@/lib/layouts/schema';
import { toFloorPlan } from '@/lib/layouts/geometry';
import { daysInclusive } from '@/lib/spaces/booking-machine';
import type { LinkedSpace } from './layout-editor';
const Canvas = dynamic(() => import('@/components/spaces/three/store-3d-canvas'), { ssr: false });
interface Offer { id: string; spaceId: string; pricePerDay: number; title: string; restrictions: string[]; minDurationDays: number; maxDurationDays: number | null }
interface Published { name: string; layout: StoreLayout; spaces: LinkedSpace[]; offers: Offer[] }
interface CalendarSlot { id: string; status: string; spaceId: string; startsAt: string; endsAt: string }
export function StoreExplorer({ stores }: { stores: Array<{ id: string; name: string }> }) {
  const t = useTranslations('Twin');
  const accountId = usePlanAccount();
  const online = useConnection();
  const loadErrorText = t('loadError'), noPublishedText = t('noPublished'), availabilityErrorText = t('availabilityError');
  const [storeId, setStoreId] = useState(stores[0]?.id ?? '');
  const [requestedSpace,setRequestedSpace]=useState('');
  const [data, setData] = useState<Published | null>(null);
  const [myRequests, setMyRequests] = useState<CalendarSlot[]>([]);
  const [calendar, setCalendar] = useState<CalendarSlot[] | null>(null);
  const [startsAt, setStartsAt] = useState(new Date().toISOString().slice(0, 10));
  const [endsAt, setEndsAt] = useState(new Date().toISOString().slice(0, 10));
  const [selected, setSelected] = useState<string | null>(null);
  const [offerId, setOfferId] = useState('');
  const [activity, setActivity] = useState('');
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'2d' | '3d'>('3d');
  const [preset, setPreset] = useState<'iso' | 'top' | 'front'>('iso');
  useEffect(() => {
    if (!storeId) return;
    const abort = new AbortController();
    async function load() {
      setData(null); setCalendar(null); setSelected(null); setMessage('');
      try {
        const [planRes, calendarRes, requestsRes] = await Promise.all([sessionFetch(`/api/marketplace/stores/${storeId}/layout`, { signal: abort.signal }), sessionFetch('/api/bookings/calendar', { signal: abort.signal }), sessionFetch('/api/bookings', { signal: abort.signal })]);
        if (!planRes.ok) throw new Error(noPublishedText);
        if (!calendarRes.ok || !requestsRes.ok) throw new Error(availabilityErrorText);
        const [plan, dates, requests] = await Promise.all([planRes.json(), calendarRes.json(), requestsRes.ok ? requestsRes.json() : Promise.resolve([])]);
        if (!abort.signal.aborted) { setData(plan); if(requestedSpace)setSelected(plan.layout.objects.find((o:{id:string;linkedSpaceId?:string})=>o.linkedSpaceId===requestedSpace)?.id??null); setCalendar(dates); setMyRequests(requests.filter((r: { status: string }) => ['PENDING', 'COUNTER_OFFER'].includes(r.status))); }
      } catch (err) { if (!abort.signal.aborted) setMessage(err instanceof Error ? err.message : loadErrorText); }
    }
    void load(); return () => abort.abort();
  }, [storeId, requestedSpace, loadErrorText, noPublishedText, availabilityErrorText]);
  useEffect(() => {
    if (!storeId) return;
    const abort = new AbortController();
    const refresh = async () => {
      try {
        const [response, requestsResponse] = await Promise.all([sessionFetch('/api/bookings/calendar', { signal: abort.signal }), sessionFetch('/api/bookings', { signal: abort.signal })]);
        if (!response.ok || !requestsResponse.ok) throw new Error();
        const [slots, requests] = await Promise.all([response.json(), requestsResponse.json()]);
        if (!abort.signal.aborted) { setCalendar(slots); setMyRequests(requests.filter((r: { status: string }) => ['PENDING', 'COUNTER_OFFER'].includes(r.status))); }
      } catch { if (!abort.signal.aborted) setCalendar(null); }
    };
    const timer = setInterval(() => void refresh(), 30_000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); abort.abort(); };
  }, [storeId]);
  const selectedObject = data?.layout.objects.find(o => o.id === selected);
  const space = data?.spaces.find(s => s.id === selectedObject?.linkedSpaceId);
  const offers = data?.offers.filter(o => o.spaceId === space?.id) ?? [];
  const offer = offers.find(o => o.id === offerId);
  const days = startsAt && endsAt && startsAt <= endsAt ? daysInclusive(new Date(startsAt), new Date(endsAt)) : 0;
  const validDates = startsAt.length === 10 && endsAt.length === 10 && startsAt >= new Date().toISOString().slice(0, 10) && startsAt <= endsAt;
  const pending = (id: string) => myRequests.some(b => b.spaceId === id && b.startsAt.slice(0, 10) <= endsAt && b.endsAt.slice(0, 10) >= startsAt);
  const available = (id: string) => calendar !== null && validDates && !calendar.some(b => b.spaceId === id && b.startsAt.slice(0, 10) <= endsAt && b.endsAt.slice(0, 10) >= startsAt);
  function select(id: string) { setSelected(id); setOfferId(''); setActivity(''); setMessage(''); }
  async function download() {
    if (!data || !accountId) return;
    setBusy(true);
    try {
      await saveSnapshot({ key: snapshotKey(accountId, storeId, 'published'), accountId, storeId, name: data.name, kind: 'published', at: new Date().toISOString(), layout: data.layout, spaces: data.spaces, zones: [], revision: 0, saved: '' });
      setMessage(t('offline.downloaded'));
    } catch { setMessage(t('offline.storageError')); }
    finally { setBusy(false); }
  }
  const submitting = useRef(false);
  async function reserve(e: React.FormEvent) {
    e.preventDefault(); if (!space || !offer || busy || submitting.current || !online) return;
    submitting.current = true; setBusy(true); setMessage('');
    try {
      const res = await sessionFetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ spaceId: space.id, offerId: offer.id, startsAt, endsAt, proposedDailyRate: offer.pricePerDay, activityType: activity, notes: notes.trim() || undefined }) });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.error || result.message || t('saveError'));
      setMyRequests(old => [...old, result]); setMessage(t('requested'));
    } catch (err) { setMessage(err instanceof Error && !(err instanceof TypeError) ? err.message : t('saveError')); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3 justify-between"><h1 className="text-2xl font-semibold">{t('explore')}</h1><Button asChild variant="outline"><Link href="/app/reservations">{t('followBookings')}</Link></Button></div>
    <MarketplaceOffers onChoose={(store,space)=>{setStoreId(store);setRequestedSpace(space);}}/>
    <Card className="p-4 grid gap-4 md:grid-cols-3">
      <div><Label htmlFor="explore-store">{t('store')}</Label><select id="explore-store" value={storeId} onChange={e => setStoreId(e.target.value)} className="min-h-11 w-full border border-input bg-card rounded-sm px-2"><option value="">{t('select')}</option>{stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      <div><Label htmlFor="explore-start">{t('startsAt')}</Label><Input id="explore-start" type="date" min={new Date().toISOString().slice(0, 10)} value={startsAt} onChange={e => setStartsAt(e.target.value)} /></div>
      <div><Label htmlFor="explore-end">{t('endsAt')}</Label><Input id="explore-end" type="date" min={startsAt} value={endsAt} onChange={e => setEndsAt(e.target.value)} /></div>
    </Card>
    {space&&<AvailabilityCalendar bookings={myRequests} fixedSpaceId={space.id} onRange={(start,end)=>{setStartsAt(start);setEndsAt(end);}} />}
    <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!data || !accountId || busy || !online} onClick={() => void download()}>{t('offline.download')}</Button><Button asChild variant="outline"><a href="/offline/plans">{t('offline.title')}</a></Button></div>
    {!online && <p role="status" className="rounded-md bg-muted p-3">{t('offline.limits')}</p>}
    {message && <p role="status" className="bg-muted p-3 rounded-md">{message}</p>}
    {data && <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <Card className="p-3"><div className="flex flex-wrap gap-2 mb-3"><Button variant="outline" onClick={() => setView(view === '2d' ? '3d' : '2d')}>{t(view === '2d' ? '3d' : '2d')}</Button>{(['iso', 'top', 'front'] as const).map(p => <Button key={p} variant="outline" onClick={() => setPreset(p)}>{t(p)}</Button>)}</div><div className="relative h-[min(60dvh,540px)] min-h-72 rounded-md overflow-hidden">{view === '2d' ? <PlanDrawing layout={data.layout} selected={selected} onSelect={select} /> : <Canvas spaceStates={Object.fromEntries(data.spaces.map(s => [s.id, calendar === null || !validDates || s.status !== 'ACTIVE' || !data.offers.some(o => o.spaceId === s.id) ? 'unavailable' : !available(s.id) ? 'reserved' : pending(s.id) ? 'pending' : 'available']))} plan={toFloorPlan(data.layout)} layout={data.layout} stands={[]} selectedStandId={selected} onSelectStand={select} drawMode={false} onPlaceStand={() => {}} cameraPreset={preset} />}</div><p className="text-sm text-muted-foreground mt-3">{t('availabilityHint')}</p></Card>
      <Card className="p-4 space-y-4"><h2 className="font-semibold">{data.name}</h2>
        {data.layout.objects.filter(o => o.linkedSpaceId).map(o => { const s = data.spaces.find(s => s.id === o.linkedSpaceId); const status = !s || calendar === null || !validDates || s.status !== 'ACTIVE' || !data.offers.some(f => f.spaceId === s.id) ? 'unavailable' : !available(s.id) ? 'reserved' : pending(s.id) ? 'pending' : 'available'; return <Button key={o.id} variant={selected === o.id ? 'default' : 'outline'} className="w-full h-auto min-h-11 flex justify-between gap-3 text-wrap" onClick={() => select(o.id)}><span>{o.name}</span><span className="text-xs">{t(status)}</span></Button>; })}
        {space && selectedObject && <form onSubmit={reserve} className="space-y-3 border-t border-border pt-3"><h3 className="font-semibold">{space.name}</h3><p>{selectedObject.width.toFixed(2)} × {selectedObject.depth.toFixed(2)} m · {space.surfaceArea} m²</p><p>{t('capacity', { count: space.agentCapacity })}</p><p>{space.equipmentProvided.join(', ')}</p>
          <Label htmlFor="explore-offer">{t('offer')}</Label><select id="explore-offer" className="min-h-11 w-full border border-input rounded-sm bg-card" required value={offerId} onChange={e => setOfferId(e.target.value)}><option value="">{t('select')}</option>{offers.map(o => <option key={o.id} value={o.id}>{o.title}: {o.pricePerDay} TND/j</option>)}</select>
          {offer && <><p className="text-sm">{t('offerDuration', { min: offer.minDurationDays, max: offer.maxDurationDays ?? t('unbounded') })}</p><p className="text-sm">{offer.restrictions.join(', ')}</p><p className="font-semibold">{t('total', { days, price: (days * offer.pricePerDay).toFixed(3) })}</p></>}
          <Label htmlFor="explore-activity">{t('activity')}</Label><select id="explore-activity" className="min-h-11 w-full border border-input rounded-sm bg-card" required value={activity} onChange={e => setActivity(e.target.value)}><option value="">{t('select')}</option>{space.allowedActivities.map(a => <option key={a} value={a}>{t(`activities.${a}`)}</option>)}</select>
          <Label htmlFor="explore-notes">{t('notes')}</Label><Input id="explore-notes" value={notes} maxLength={500} onChange={e => setNotes(e.target.value)} />
          <Button type="submit" disabled={!online || busy || !offer || !activity || !days || !available(space.id) || pending(space.id) || space.status !== 'ACTIVE' || days < (offer?.minDurationDays ?? 1) || !!offer?.maxDurationDays && days > offer.maxDurationDays} className="w-full">{t('request')}</Button>
        </form>}
      </Card>
    </div>}
  </div>;
}
