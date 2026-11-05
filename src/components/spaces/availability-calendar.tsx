'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { sessionFetch } from '@/lib/client/api';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { monthDays, overlaps, utcDay, validCalendarRange } from '@/lib/spaces/calendar';
interface Slot {
    id: string;
    spaceId: string;
    startsAt: string;
    endsAt: string;
    status: string;
}
interface Context {
    id: string;
    spaceId: string;
    spaceName?: string | null;
    startsAt: string | Date;
    endsAt: string | Date;
    status: string;
}
export function AvailabilityCalendar({ bookings = [], role = 'COMPANY', revision = 0, spaces: givenSpaces, fixedSpaceId, preferredSpaceId, onRange }: {
    bookings?: Context[];
    role?: string;
    revision?: number;
    spaces?: {
        id: string;
        name: string;
    }[];
    fixedSpaceId?: string;
    /** Opened from a booking link: show that booking's space until the user picks another. */
    preferredSpaceId?: string;
    onRange?: (start: string, end: string) => void;
}) {
    const t = useTranslations('Maintenance');
    const today = utcDay(new Date());
    const [month, setMonth] = useState(today.slice(0, 7)), [spaces, setSpaces] = useState<{
        id: string;
        name: string;
    }[]>([]), [selected, setSelected] = useState(''), [slots, setSlots] = useState<Slot[]>([]), [loading, setLoading] = useState(false), [error, setError] = useState(''), [reload, setReload] = useState(0), [start, setStart] = useState(''), [end, setEnd] = useState(''), [day, setDay] = useState('');
    const choices = givenSpaces ?? (role === 'HYPERMARKET' ? spaces : Array.from(new Map(bookings.map(b => [b.spaceId, { id: b.spaceId, name: b.spaceName ?? t('missingSpace') }])).values()));
    const preferred = preferredSpaceId && choices.some(c => c.id === preferredSpaceId) ? preferredSpaceId : '';
    const spaceId = fixedSpaceId ?? (selected || preferred || choices[0]?.id || '');
    useEffect(() => { if (givenSpaces || role !== 'HYPERMARKET')
        return; const abort = new AbortController(); void sessionFetch('/api/spaces', { signal: abort.signal }).then(async (r) => { if (!r.ok)
        throw Error(); const data = await r.json(); if (!abort.signal.aborted)
        setSpaces(data); }).catch(() => { if (!abort.signal.aborted)
        setError(t('error')); }); return () => abort.abort(); }, [givenSpaces, role, t]);
    useEffect(() => { if (!spaceId)
        return; const abort = new AbortController(); async function load() { await Promise.resolve(); if (abort.signal.aborted)
        return; setStart(''); setEnd(''); setDay(''); setLoading(true); setError(''); setSlots([]); try {
        const r = await sessionFetch(`/api/bookings/calendar?spaceId=${spaceId}`, { signal: abort.signal });
        if (!r.ok)
            throw Error();
        const data = await r.json();
        if (!abort.signal.aborted)
            setSlots(data);
    }
    catch {
        if (!abort.signal.aborted)
            setError(t('error'));
    }
    finally {
        if (!abort.signal.aborted)
            setLoading(false);
    } } void load(); return () => abort.abort(); }, [spaceId, revision, reload, t]);
    function move(offset: number) { const [y, m] = month.split('-').map(Number); setMonth(utcDay(new Date(Date.UTC(y, m - 1 + offset, 1))).slice(0, 7)); }
    function choose(value: string) { setDay(value); if (!onRange || loading || error || value < today)
        return; const first = !start || end ? value : start, last = !start || end ? '' : value; if (last && !validCalendarRange(first, last, today)) {
        setError(t('invalidRange'));
        setStart('');
        setEnd('');
        return;
    } if (slots.some(s => s.status === 'ACCEPTED' && overlaps(first, last || first, s.startsAt, s.endsAt))) {
        setError(t('occupiedRange'));
        return;
    } setStart(first); setEnd(last); if (last)
        onRange(first, last); }
    const proposals = bookings.filter(b => b.spaceId === spaceId && b.status === 'COUNTER_OFFER');
    const details = bookings.filter(b => ['PENDING', 'ACCEPTED', 'COUNTER_OFFER'].includes(b.status) && b.spaceId === spaceId && day && overlaps(day, day, new Date(b.startsAt).toISOString(), new Date(b.endsAt).toISOString()));
    return <section className="rounded-lg border border-input bg-card p-3 sm:p-4 space-y-3" aria-label={t('calendar')}><h2 className="font-semibold">{t('calendar')}</h2>
 {!fixedSpaceId && <><Label htmlFor="calendar-space">{t('space')}</Label><select id="calendar-space" className="min-h-11 w-full border border-input bg-card rounded-sm" value={spaceId} onChange={e => setSelected(e.target.value)}><option value="">{t('selectSpace')}</option>{choices.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></>}
 {!choices.length && !fixedSpaceId && <p>{t('noCalendarSpaces')}</p>}
 {spaceId && <><div className="flex items-center justify-between gap-2"><Button variant="outline" aria-label={t('previousMonth')} onClick={() => move(-1)}>‹</Button><h3>{new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`))}</h3><Button variant="outline" aria-label={t('nextMonth')} onClick={() => move(1)}>›</Button></div>
 <p className="text-xs text-muted-foreground">{t('calendarLegend')}</p>{loading && <p role="status">{t('loading')}</p>}{error && <div role="alert"><p>{error}</p><Button variant="outline" onClick={() => { setError(''); setReload(n => n + 1); }}>{t('retry')}</Button></div>}
 <div className="grid grid-cols-7 gap-0.5" aria-label={t('monthDays')}>{t('weekdays').split(',').map(label => <span key={label} className="text-center text-xs">{label}</span>)}{monthDays(month).map((value, i) => { if (!value)
            return <span key={`pad-${i}`}/>; const occupied = slots.some(s => s.status === 'ACCEPTED' && overlaps(value, value, s.startsAt, s.endsAt)), pending = slots.some(s => s.status === 'PENDING' && overlaps(value, value, s.startsAt, s.endsAt)) || bookings.some(b => b.spaceId === spaceId && b.status === 'PENDING' && overlaps(value, value, new Date(b.startsAt).toISOString(), new Date(b.endsAt).toISOString())), proposal = proposals.some(s => overlaps(value, value, new Date(s.startsAt).toISOString(), new Date(s.endsAt).toISOString())); return <button type="button" key={value} data-calendar-day={value} disabled={loading || !!error} aria-pressed={day === value || !!start && value >= start && value <= (end || start)} aria-label={`${value} ${t(occupied ? 'occupied' : pending ? 'pending' : proposal ? 'proposal' : 'available')}`} onClick={() => choose(value)} className={`min-h-11 min-w-11 rounded-sm border border-input text-xs flex flex-col items-center justify-center focus-visible:ring-2 focus-visible:ring-ring ${day === value || !!start && value >= start && value <= (end || start) ? 'bg-primary text-primary-foreground' : occupied ? 'bg-danger-soft text-danger' : pending || proposal ? 'bg-warning-soft text-warning' : 'bg-background text-foreground'}`}><span>{Number(value.slice(-2))}</span><span aria-hidden="true">{occupied ? '●' : pending ? '?' : proposal ? '~' : ''}</span></button>; })}</div>
 {!loading && !slots.length && <p className="text-xs">{t('noOccupancy')}</p>}
 {onRange && <p className="text-sm" role="status">{t('rangeHint')} {start}{end ? ` / ${end}` : ''}</p>}
 {day && <div className="text-sm space-y-1"><p>{day}</p>{details.map(b => <p key={b.id}>{b.spaceName ?? t('missingSpace')} #{b.id.slice(-6)} · {t(b.status === 'ACCEPTED' ? 'occupied' : b.status === 'PENDING' ? 'pending' : 'proposal')}</p>)}{!details.length && <p>{t(slots.some(s => s.status === 'ACCEPTED' && overlaps(day, day, s.startsAt, s.endsAt)) ? 'occupied' : 'noPersonalDetails')}</p>}</div>}
 {!onRange && role === 'COMPANY' && <Button asChild variant="outline"><Link href="/app/espaces">{t('newRequest')}</Link></Button>}
 </>}
 </section>;
}
