'use client';

import { useState } from 'react';
import Image from 'next/image';
import { ChevronDown, FileImage, FileText, GripVertical, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ImportedPlan } from '@/lib/layouts/offline';

export const PLAN_ASSET_DRAG_TYPE = 'application/x-thirdeye-blueprint';

export function ImportedPlans({ plans, busy, onPlace, onPdfPage }: { plans: ImportedPlan[]; busy: boolean; onPlace: (plan: ImportedPlan) => void; onPdfPage: (plan: ImportedPlan, page: number) => Promise<void> }) {
  const t = useTranslations('Twin');
  return <details className="studio-disclosure studio-imports" open={plans.length > 0}>
    <summary><FileImage />{t('imports.title')}<span className="studio-import-count">{plans.length}</span><ChevronDown /></summary>
    <div>
      <p className="text-xs text-muted-foreground">{t(plans.length ? 'imports.hint' : 'imports.empty')}</p>
      <div className="studio-import-list">{plans.map(plan => <ImportedPlanCard key={plan.id} plan={plan} busy={busy} onPlace={onPlace} onPdfPage={onPdfPage} />)}</div>
      <p className="text-xs text-muted-foreground">{t('imports.local')}</p>
    </div>
  </details>;
}

function ImportedPlanCard({ plan, busy, onPlace, onPdfPage }: { plan: ImportedPlan; busy: boolean; onPlace: (plan: ImportedPlan) => void; onPdfPage: (plan: ImportedPlan, page: number) => Promise<void> }) {
  const t = useTranslations('Twin');
  const [page, setPage] = useState(String(plan.blueprint.page ?? 1));
  const pdf = plan.blueprint.sourceFormat === 'pdf';
  const format = pdf ? 'PDF' : plan.blueprint.sourceFormat === 'svg' ? 'SVG' : plan.blueprint.name.split('.').pop()?.toUpperCase() ?? t('imports.image');
  return <article className="studio-import-card" draggable={!busy} data-import-id={plan.id} onDragStart={e => { e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData(PLAN_ASSET_DRAG_TYPE, plan.id); }}>
    <div className="studio-import-thumbnail"><Image src={plan.blueprint.data} alt="" fill unoptimized sizes="220px" className="object-contain" draggable={false} /><span><GripVertical /></span></div>
    <div className="studio-import-name"><span aria-hidden="true">{pdf ? <FileText /> : <FileImage />}</span><strong title={plan.blueprint.name}>{plan.blueprint.name}</strong></div>
    <p className="studio-import-format">{format}{pdf ? ` · ${t('imports.page', { page: plan.blueprint.page ?? 1 })}` : ''}</p>
    {pdf && plan.blueprint.sourcePdf && <div className="studio-import-page"><Label htmlFor={`pdf-page-${plan.id}`}>{t('pdfPage')}</Label><Input id={`pdf-page-${plan.id}`} type="number" min={1} max={10000} value={page} onChange={e => setPage(e.target.value)} /><Button variant="outline" disabled={busy || !Number.isInteger(Number(page)) || Number(page) < 1 || Number(page) > 10000 || Number(page) === (plan.blueprint.page ?? 1)} onClick={() => void onPdfPage(plan, Number(page))}>{t('imports.loadPage')}</Button></div>}
    <Button variant="outline" disabled={busy} className="w-full" onClick={() => onPlace(plan)}><Plus />{t('imports.place')}</Button>
  </article>;
}
