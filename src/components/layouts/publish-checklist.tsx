'use client';
import { useTranslations } from 'next-intl';
import { AlertTriangle, CircleCheck, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { PublishIssue } from '@/lib/layouts/checklist';
import type { LayoutObject } from '@/lib/layouts/schema';

export function PublishChecklist({ issues, objects, onFocus, compact = false }: { issues: PublishIssue[]; objects: LayoutObject[]; onFocus: (issue: PublishIssue) => void; compact?: boolean }) {
  const t = useTranslations('Twin.checklist');
  if (!issues.length) return <p className="flex items-center gap-2 py-3 text-sm"><CircleCheck aria-hidden="true" className="text-success" />{t('none')}</p>;
  const sorted = [...issues].sort((a, b) => Number(b.blocking) - Number(a.blocking));
  return <ul className={`studio-checklist ${compact ? 'is-compact' : ''}`} aria-label={t('title')}>
    {(compact ? sorted.slice(0, 8) : sorted).map((issue, i) => {
      const name = objects.find(o => o.id === issue.objectId)?.name;
      return <li key={`${issue.code}:${issue.objectId ?? ''}:${i}`} data-issue={issue.code} data-blocking={issue.blocking}>
        <span className={issue.blocking ? 'text-destructive' : 'text-muted-foreground'} aria-hidden="true">{issue.blocking ? <AlertTriangle /> : <Info />}</span>
        <span><strong>{t(issue.blocking ? 'blocking' : 'warning')}</strong> {t(`issues.${issue.code}`)}{name && <small>{name}</small>}</span>
        {(issue.objectId || issue.field) && <Button variant="outline" onClick={() => onFocus(issue)} aria-label={t('fixLabel', { issue: t(`issues.${issue.code}`), name: name ?? t('plan') })}>{t('fix')}</Button>}
      </li>;
    })}
  </ul>;
}
