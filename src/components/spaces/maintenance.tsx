'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/client/api';
import { SpacePhotos } from './space-photos';
import { ALLOWED_ACTIVITIES } from '@/lib/spaces/constants';
export interface ManagedSpace {
    id: string;
    name: string;
    zoneId: string;
    surfaceArea: number;
    agentCapacity: number;
    allowedActivities: string[];
    equipmentProvided: string[];
    photos: string[];
    locationDetails?: string | null;
    floorSpot?: {
        x: number;
        y: number;
    } | null;
    dimensions?: {
        widthM: number;
        depthM: number;
        rotationDeg?: number;
    };
    status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
}
interface Offer {
    id: string;
    spaceId: string;
    title: string;
    description: string | null;
    pricePerDay: number;
    pricePerWeek: number | null;
    pricePerCampaign: number | null;
    minDurationDays: number;
    maxDurationDays: number | null;
    restrictions: string[];
    isPublished: boolean;
    archivedAt?: string | null;
}
function Modal({ title, onClose, children }: {
    title: string;
    onClose: () => void;
    children: ReactNode;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => { const element = ref.current; element?.showModal(); return () => element?.close(); }, []);
    return <dialog ref={ref} onCancel={e => { e.preventDefault(); onClose(); }} className="m-auto w-[min(95vw,640px)] max-h-[90dvh] overflow-y-auto rounded-lg border border-input bg-card p-5 text-foreground backdrop:bg-background/80" aria-label={title}><h2 className="text-lg font-semibold mb-4">{title}</h2>{children}</dialog>;
}
export function SpaceMaintenance({ space, zones, onSaved, onPlan }: {
    space: ManagedSpace;
    zones: {
        id: string;
        name: string;
    }[];
    onSaved: (space: ManagedSpace, deleted?: boolean) => void;
    onPlan: () => void;
}) {
    const t = useTranslations('Maintenance');
    const [editing, setEditing] = useState(false), [confirm, setConfirm] = useState<'archive' | 'delete' | null>(null), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
    async function mutate(body?: unknown, method = 'PATCH') {
        if (busy)
            return;
        setBusy(true);
        setMessage('');
        const r = await api<ManagedSpace & {
            message?: string;
            error?: string;
        }>(`/api/spaces/${space.id}`, { method, body });
        setBusy(false);
        if (!r.ok) {
            setMessage(r.data?.message || r.data?.error || t('error'));
            return;
        }
        setEditing(false);
        setConfirm(null);
        setMessage(t('saved'));
        onSaved(method === 'DELETE' ? space : r.data, method === 'DELETE');
    }
    return <div className="space-y-3 border-t border-border pt-3">
  <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => { setMessage(''); setEditing(true); }}>{t('detailsEdit')}</Button><Button variant="outline" onClick={onPlan}>{t('showPlan')}</Button><Button variant="outline" disabled={space.status === 'INACTIVE'} onClick={() => setConfirm('archive')}>{t('archiveSpace')}</Button><Button variant="destructive" onClick={() => setConfirm('delete')}>{t('delete')}</Button></div>
  {message && <p role="status" className="text-sm">{message}</p>}
  {editing && <Modal title={t('detailsEdit')} onClose={() => !busy && setEditing(false)}><form className="grid gap-3" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); const dimensions = space.dimensions ? { widthM: Number(f.get('widthM')), depthM: Number(f.get('depthM')), rotationDeg: Number(f.get('rotationDeg')) } : undefined; void mutate({ name: f.get('name'), zoneId: f.get('zoneId'), surfaceArea: Number(f.get('surfaceArea')), agentCapacity: Number(f.get('agentCapacity')), allowedActivities: f.getAll('activities'), equipmentProvided: String(f.get('equipment')).split(',').map(v => v.trim()).filter(Boolean), locationDetails: f.get('locationDetails'), status: f.get('status'), ...(f.get('floor-x') !== '' && f.get('floor-y') !== '' ? { floorSpot: { x: Number(f.get('floor-x')), y: Number(f.get('floor-y')) } } : {}), ...(dimensions && JSON.stringify(dimensions) !== JSON.stringify({ ...space.dimensions, rotationDeg: space.dimensions?.rotationDeg ?? 0 }) ? { dimensions } : {}) }); }}>
   {(['name', 'surfaceArea', 'agentCapacity', 'locationDetails'] as const).map(key => <div key={key}><Label htmlFor={`${space.id}-${key}`}>{t(key)}</Label><Input id={`${space.id}-${key}`} name={key} defaultValue={space[key] ?? ''} type={key === 'surfaceArea' || key === 'agentCapacity' ? 'number' : 'text'} min={key === 'surfaceArea' ? 0.5 : 1} max={key === 'surfaceArea' ? 500 : key === 'agentCapacity' ? 50 : undefined} step={key === 'surfaceArea' ? 'any' : 1} required={key !== 'locationDetails'} maxLength={key === 'name' ? 120 : 250}/></div>)}
   <Label htmlFor={`${space.id}-zone`}>{t('zone')}</Label><select id={`${space.id}-zone`} name="zoneId" defaultValue={space.zoneId} className="min-h-11 border border-input rounded-sm bg-card">{zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select>
   {space.dimensions && <div className="grid grid-cols-3 gap-2">{(['widthM', 'depthM', 'rotationDeg'] as const).map(key => <div key={key}><Label htmlFor={`${space.id}-${key}`}>{t(key)}</Label><Input id={`${space.id}-${key}`} name={key} defaultValue={space.dimensions?.[key] ?? 0} type="number" step="any" min={key === 'rotationDeg' ? undefined : 0.5} required/></div>)}</div>}
   <fieldset><legend>{t('activities')}</legend>{ALLOWED_ACTIVITIES.map(a => <label key={a} className="min-h-11 flex items-center gap-2"><input type="checkbox" name="activities" value={a} defaultChecked={space.allowedActivities.includes(a)}/>{t(`activitiesList.${a}`)}</label>)}</fieldset>
   <Label htmlFor={`${space.id}-equipment`}>{t('equipment')}</Label><Input id={`${space.id}-equipment`} name="equipment" defaultValue={space.equipmentProvided.join(', ')}/>
   <SpacePhotos spaceId={space.id} photos={space.photos} onChange={photos=>onSaved({...space,photos})}/>
   <Label htmlFor={`${space.id}-status`}>{t('status')}</Label><select id={`${space.id}-status`} name="status" defaultValue={space.status} className="min-h-11 border border-input bg-card rounded-sm">{(['ACTIVE', 'MAINTENANCE', 'INACTIVE'] as const).map(v => <option key={v} value={v}>{t(v)}</option>)}</select>
   <div className="grid grid-cols-2 gap-2">{(['x', 'y'] as const).map(axis => <div key={axis}><Label htmlFor={`${space.id}-floor-${axis}`}>{t(axis === 'x' ? 'floorX' : 'floorY')}</Label><Input id={`${space.id}-floor-${axis}`} name={`floor-${axis}`} type="number" min="0" max="1" step="any" defaultValue={space.floorSpot?.[axis] ?? ''}/></div>)}</div>
   <div className="flex gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(false)}>{t('cancel')}</Button><Button type="submit" disabled={busy}>{busy ? t('saving') : t('save')}</Button></div><p role="alert">{message}</p>
  </form></Modal>}
  {confirm && <Modal title={t(confirm === 'archive' ? 'archiveSpace' : 'delete')} onClose={() => !busy && setConfirm(null)}><p>{t(confirm === 'archive' ? 'archiveSpaceHint' : 'deleteHint')}</p><div className="flex gap-2 mt-4"><Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>{t('cancel')}</Button><Button disabled={busy} onClick={() => void mutate(confirm === 'archive' ? { status: 'INACTIVE' } : undefined, confirm === 'archive' ? 'PATCH' : 'DELETE')}>{t('confirm')}</Button></div><p role="alert">{message}</p></Modal>}
 </div>;
}
export function OfferMaintenance({ spaces, onSpace, openFor }: {
    spaces: ManagedSpace[];
    onSpace: (id: string) => void;
    openFor?: string;
}) {
    const t = useTranslations('Maintenance');
    const [offers, setOffers] = useState<Offer[]>([]), [loading, setLoading] = useState(true), [reload, setReload] = useState(0), [error, setError] = useState(''), [busy, setBusy] = useState(false), [editing, setEditing] = useState<Offer | 'new' | null>(null), [confirm, setConfirm] = useState<{
        offer: Offer;
        archive: boolean;
    } | null>(null);
    useEffect(() => { let active = true; void api<Offer[]>('/api/marketplace/offers?owned=true').then(r => { if (!active)
        return; setLoading(false); if (r.ok)
        setOffers(r.data);
    else
        setError(t('error')); }); return () => { active = false; }; }, [t, reload]);
    async function save(body: unknown, offer?: Offer) { if (busy)
        return; setBusy(true); setError(''); const r = await api<Offer & {
        error?: string;
        message?: string;
    }>(offer ? `/api/marketplace/offers/${offer.id}` : '/api/marketplace/offers', { method: offer ? 'PATCH' : 'POST', body }); setBusy(false); if (!r.ok) {
        setError(r.data?.message || r.data?.error || t('error'));
        return;
    } setOffers(old => offer ? old.map(o => o.id === offer.id ? r.data : o) : [r.data, ...old]); setEditing(null); setConfirm(null); }
    const opened = useRef(false);
    useEffect(() => { if (loading || opened.current || !openFor || !spaces.some(s => s.id === openFor)) return; opened.current = true; const current = offers.find(o => o.spaceId === openFor && !o.archivedAt); const frame = requestAnimationFrame(() => setEditing(current ?? 'new')); return () => cancelAnimationFrame(frame); }, [loading, openFor, offers, spaces]);
    const offer = editing && editing !== 'new' ? editing : null;
    return <section id="offers" className="space-y-3 rounded-lg border border-input p-4" aria-label={t('offers')}><h2 className="text-xl font-semibold">{t('offers')}</h2><Button disabled={!spaces.length} onClick={() => setEditing('new')}>{t('newOffer')}</Button>{loading && <p role="status">{t('loading')}</p>}{error && <div role="alert"><p>{error}</p><Button variant="outline" onClick={() => setReload(n => n + 1)}>{t('retry')}</Button></div>}{!loading && !offers.length && <p>{t('noOffers')}</p>}
 {offers.map(o => <article key={o.id} className="border border-border rounded-md p-3 space-y-2"><h3 className="font-semibold">{o.title}</h3><p>{spaces.find(s => s.id === o.spaceId)?.name ?? t('missingSpace')} · {o.pricePerDay} TND/j · {t(o.archivedAt ? 'archived' : o.isPublished ? 'published' : 'unpublished')}</p><p>{t('duration')}: {o.minDurationDays} / {o.maxDurationDays ?? t('unbounded')}</p><p>{o.restrictions.join(', ')}</p><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => onSpace(o.spaceId)}>{t('showSpace')}</Button>{!o.archivedAt && <><Button variant="outline" onClick={() => setEditing(o)}>{t('editOffer')}</Button><Button variant="outline" onClick={() => o.isPublished ? setConfirm({ offer: o, archive: false }) : void save({ isPublished: true }, o)}>{t(o.isPublished ? 'unpublish' : 'publish')}</Button><Button variant="outline" onClick={() => setConfirm({ offer: o, archive: true })}>{t('archiveOffer')}</Button></>}</div></article>)}
 {editing && <Modal title={t(offer ? 'editOffer' : 'newOffer')} onClose={() => !busy && setEditing(null)}><form className="grid gap-3" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); const body = { title: f.get('title'), description: f.get('description'), pricePerDay: Number(f.get('pricePerDay')), pricePerWeek: f.get('pricePerWeek') ? Number(f.get('pricePerWeek')) : offer ? null : undefined, pricePerCampaign: f.get('pricePerCampaign') ? Number(f.get('pricePerCampaign')) : offer ? null : undefined, minDurationDays: Number(f.get('minDurationDays')), maxDurationDays: f.get('maxDurationDays') ? Number(f.get('maxDurationDays')) : offer ? null : undefined, restrictions: String(f.get('restrictions')).split('\n').map(v => v.trim()).filter(Boolean), isPublished: f.get('isPublished') === 'on', ...(!offer ? { spaceId: f.get('spaceId') } : {}) }; void save(body, offer ?? undefined); }}>
  {!offer && <><Label htmlFor="offer-space">{t('space')}</Label><select id="offer-space" name="spaceId" required defaultValue={openFor} className="min-h-11 border border-input bg-card">{spaces.filter(s => s.status === 'ACTIVE').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></>}
  {(['title', 'description', 'pricePerDay', 'pricePerWeek', 'pricePerCampaign', 'minDurationDays', 'maxDurationDays'] as const).map(key => <div key={key}><Label htmlFor={`manage-${key}`}>{t(key)}</Label><Input id={`manage-${key}`} name={key} type={key === 'title' || key === 'description' ? 'text' : 'number'} min="1" step={key.includes('Duration') ? '1' : 'any'} maxLength={key === 'title' ? 120 : key === 'description' ? 1000 : undefined} defaultValue={offer?.[key] ?? (key === 'minDurationDays' ? 1 : '')} required={['title', 'pricePerDay', 'minDurationDays'].includes(key)}/></div>)}
  <Label htmlFor="manage-restrictions">{t('restrictions')}</Label><textarea id="manage-restrictions" name="restrictions" defaultValue={offer?.restrictions.join('\n')} className="border border-input bg-card min-h-22 p-2"/><label className="flex gap-2 min-h-11 items-center"><input type="checkbox" name="isPublished" defaultChecked={offer?.isPublished ?? false}/>{t('published')}</label><div className="flex gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>{t('cancel')}</Button><Button type="submit" disabled={busy}>{busy ? t('saving') : t('save')}</Button></div><p role="alert">{error}</p>
 </form></Modal>}
 {confirm && <Modal title={t(confirm.archive ? 'archiveOffer' : 'unpublish')} onClose={() => !busy && setConfirm(null)}><p>{t('offerPreserve')}</p><div className="flex gap-2 mt-4"><Button variant="outline" disabled={busy} onClick={() => setConfirm(null)}>{t('cancel')}</Button><Button disabled={busy} onClick={() => void save(confirm.archive ? { archive: true } : { isPublished: false }, confirm.offer)}>{t('confirm')}</Button></div><p role="alert">{error}</p></Modal>}
 </section>;
}
