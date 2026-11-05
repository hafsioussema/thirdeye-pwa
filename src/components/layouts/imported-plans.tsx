'use client';

import { useState } from 'react';
import Image from 'next/image';
import { ChevronDown, FileImage, FileText, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ImportedPlan } from '@/lib/layouts/offline';
import { useConfirm } from '@/components/ui/confirm-dialog';

export const PLAN_ASSET_DRAG_TYPE = 'application/x-thirdeye-blueprint';

interface Actions { busy: boolean; activeData?: string; onPlace: (plan: ImportedPlan) => void; onPdfPage: (plan: ImportedPlan, page: number) => Promise<void>; onRename: (id: string, name: string) => void; onRemove: (id: string) => void }
export function ImportedPlans({ plans, ...actions }: Actions & { plans: ImportedPlan[] }) {
  const t = useTranslations('Twin');
  return <details className="studio-disclosure studio-imports" open={plans.length > 0}>
    <summary><FileImage />{t('imports.title')}<span className="studio-import-count">{plans.length}</span><ChevronDown /></summary>
    <div>
      <p className="text-xs text-muted-foreground">{t(plans.length ? 'imports.hint' : 'imports.empty')}</p>
      <div className="studio-import-list">{plans.map(plan => <ImportedPlanCard key={plan.id} plan={plan} {...actions} />)}</div>
      <p className="text-xs text-muted-foreground">{t('imports.local')}</p>
    </div>
  </details>;
}

function ImportedPlanCard({ plan, busy, activeData, onPlace, onPdfPage, onRename, onRemove }: Actions & { plan: ImportedPlan }) {
  const t = useTranslations('Twin');
  const [page, setPage] = useState(String(plan.blueprint.page ?? 1));
  const [renaming, setRenaming] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const inUse = activeData === plan.blueprint.data;
  const [confirm, confirmDialog] = useConfirm();
  const pdf = plan.blueprint.sourceFormat === 'pdf';
  const format = pdf ? 'PDF' : plan.blueprint.sourceFormat === 'svg' ? 'SVG' : plan.blueprint.name.split('.').pop()?.toUpperCase() ?? t('imports.image');
  return <article className="studio-import-card" draggable={!busy} data-import-id={plan.id} onDragStart={e => { e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData(PLAN_ASSET_DRAG_TYPE, plan.id); }}>
    <div className="studio-import-thumbnail">{broken ? <small className="text-muted-foreground">{t('imports.unavailable')}</small> : <Image src={plan.blueprint.data} alt="" fill unoptimized sizes="220px" className="object-contain" draggable={false} onError={() => setBroken(true)} />}<span><GripVertical /></span></div>
    <div className="studio-import-name"><span aria-hidden="true">{pdf ? <FileText /> : <FileImage />}</span><strong title={plan.blueprint.name}>{plan.blueprint.name}</strong></div>
    {inUse && <p className="studio-import-active">● {t('imports.inUse')}</p>}
    {renaming !== null && <form className="studio-import-rename" onSubmit={e => { e.preventDefault(); if (renaming.trim()) { onRename(plan.id, renaming); setRenaming(null); } }}><Label htmlFor={`rename-${plan.id}`}>{t('imports.renameLabel')}</Label><Input id={`rename-${plan.id}`} value={renaming} maxLength={180} required autoFocus onChange={e => setRenaming(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null); } }} /><div className="flex gap-2"><Button type="button" variant="outline" onClick={() => setRenaming(null)}>{t('imports.cancel')}</Button><Button type="submit" disabled={!renaming.trim()}>{t('imports.saveName')}</Button></div></form>}
    <p className="studio-import-format">{format}{pdf ? ` · ${t('imports.page', { page: plan.blueprint.page ?? 1 })}` : ''}</p>
    {pdf && plan.blueprint.sourcePdf && <div className="studio-import-page"><Label htmlFor={`pdf-page-${plan.id}`}>{t('pdfPage')}</Label><Input id={`pdf-page-${plan.id}`} type="number" min={1} max={10000} value={page} onChange={e => setPage(e.target.value)} /><Button variant="outline" disabled={busy || !Number.isInteger(Number(page)) || Number(page) < 1 || Number(page) > 10000 || Number(page) === (plan.blueprint.page ?? 1)} onClick={() => void onPdfPage(plan, Number(page))}>{t('imports.loadPage')}</Button></div>}
    <Button variant="outline" disabled={busy} className="w-full" onClick={() => onPlace(plan)}><Plus />{t('imports.place')}</Button>
    <div className="studio-import-actions"><Button variant="ghost" disabled={busy} aria-label={`${t('imports.rename')} : ${plan.blueprint.name}`} onClick={() => setRenaming(plan.blueprint.name)}><Pencil />{t('imports.rename')}</Button><Button variant="ghost" disabled={busy} aria-label={`${t('imports.remove')} : ${plan.blueprint.name}`} onClick={async () => { if (await confirm({ title: t('confirm.removeImportTitle'), body: t(inUse ? 'confirm.removeActiveBody' : 'confirm.removeImportBody', { name: plan.blueprint.name }), confirmLabel: t('confirm.removeImportAction'), destructive: true })) onRemove(plan.id); }}><Trash2 />{t('imports.remove')}</Button></div>
    {confirmDialog}
  </article>;
}
