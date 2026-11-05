'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ACCOUNT_KEY, listSnapshots, removeSnapshot, type PlanSnapshot } from '@/lib/layouts/offline';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LayoutEditor } from './layout-editor';
import { PlanDrawing } from './plan-drawing';
import { PlanAccount, useConnection } from './offline-account';
import { useConfirm } from '@/components/ui/confirm-dialog';

export function OfflinePlans() {
  const t = useTranslations('Twin.offline');
  const tc = useTranslations('Twin.confirm');
  const [confirm, confirmDialog] = useConfirm();
  const online = useConnection();
  const [accountId, setAccountId] = useState('');
  const [rows, setRows] = useState<PlanSnapshot[]>([]);
  const [current, setCurrent] = useState<PlanSnapshot | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const id = localStorage.getItem(ACCOUNT_KEY) ?? '';
        const data = id ? await listSnapshots(id) : [];
        if (!cancelled) { setAccountId(id); setRows(data); }
      } catch { if (!cancelled) setError(t('storageError')); }
    }
    void load();
    return () => { cancelled = true; };
  }, [t]);
  useEffect(() => {
    const clear = (e: StorageEvent) => { if (e.key === ACCOUNT_KEY || e.key === null) { setRows([]); setCurrent(null); setAccountId(''); } };
    window.addEventListener('storage', clear); return () => window.removeEventListener('storage', clear);
  }, []);
  async function open(row: PlanSnapshot) {
    if (current?.key === row.key) return;
    try {
      const latest = await listSnapshots(accountId);
      setRows(latest); setCurrent(latest.find(item => item.key === row.key) ?? null); setSelected(null);
    } catch { setError(t('storageError')); }
  }
  const space = current?.spaces.find(s => s.id === current.layout.objects.find(o => o.id === selected)?.linkedSpaceId);
  return <main id="main" className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">{confirmDialog}
    <h1 className="text-2xl font-semibold">{t('title')}</h1>
    <p role="status" className="rounded-md bg-muted p-3">{t(online ? 'connected' : 'banner')}</p>
    <p className="text-muted-foreground">{t('limits')}</p>
    {/* Returning to the app resumes its server-protected routes. */}
    {online && <Button asChild variant="outline"><Link href={current?.kind === 'draft' ? '/app/espaces/atelier' : current ? '/app/explorer' : '/app'}>{t('return')}</Link></Button>}
    {error && <p role="alert">{error}</p>}
    {!rows.length && <p>{t('empty')}</p>}
    <div className="flex flex-wrap gap-2">{rows.map(row => <Button key={row.key} className="h-auto min-h-11 max-w-full whitespace-normal text-start" variant={current?.key === row.key ? 'default' : 'outline'} onClick={() => void open(row)}>{row.name} · {t(row.kind)}</Button>)}</div>
    {current && <>
      <p>{t('savedAt', { date: new Date(current.at).toLocaleString('fr-FR') })}</p>
      <Button variant="outline" onClick={async () => { if (await confirm({ title: tc('removeCopyTitle'), body: tc('removeCopyBody'), confirmLabel: tc('removeCopyAction'), destructive: true })) void removeSnapshot(current.key).then(() => { setRows(old => old.filter(r => r.key !== current.key)); setCurrent(null); }).catch(() => setError(t('storageError'))); }}>{t('remove')}</Button>
      {current.kind === 'draft' ? <PlanAccount accountId={accountId}><LayoutEditor key={current.key} storeId={current.storeId} spaces={current.spaces} zones={current.zones} initialOffline={current} /></PlanAccount> : <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="h-[min(60dvh,540px)] min-h-72 p-3"><PlanDrawing layout={current.layout} selected={selected} onSelect={setSelected} /></Card>
        <Card className="min-w-0 space-y-3 p-4"><h2 className="text-xl font-semibold">{current.name}</h2>
          {current.spaces.map(s => <Button key={s.id} className="h-auto min-h-11 w-full whitespace-normal" variant={space?.id === s.id ? 'default' : 'outline'} onClick={() => setSelected(current.layout.objects.find(o => o.linkedSpaceId === s.id)?.id ?? null)}>{s.name}</Button>)}
          {space && <div className="space-y-2"><h3 className="font-semibold">{space.name}</h3><p>{space.surfaceArea} m²</p><p>{t('capacity', { count: space.agentCapacity })}</p><p>{space.equipmentProvided.join(', ')}</p><p>{space.allowedActivities.join(', ')}</p></div>}
        </Card>
      </div>}
    </>}
  </main>;
}
