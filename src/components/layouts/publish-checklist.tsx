'use client';
import { useTranslations } from 'next-intl';
import { AlertTriangle, CircleCheck, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { PublishIssue } from '@/lib/layouts/checklist';
import type { LayoutObject } from '@/lib/layouts/schema';

export function PublishChecklist({ issues, objects, onFocus, onConfirmDetected, compact = false }: { issues: PublishIssue[]; objects: LayoutObject[]; onFocus: (issue: PublishIssue) => void; onConfirmDetected?: () => void; compact?: boolean }) {
  const t = useTranslations('Twin.checklist');
  if (!issues.length) return <p className="flex items-center gap-2 py-3 text-sm"><CircleCheck aria-hidden="true" className="text-success" />{t('none')}</p>;
  // Detections are listed as one row: a scan can add hundreds, which would bury every other issue.
  const detected = issues.filter(i => i.code === 'unconfirmed');
  const sorted = issues.filter(i => i.code !== 'unconfirmed').sort((a, b) => Number(b.blocking) - Number(a.blocking));
  return <ul className={`studio-checklist ${compact ? 'is-compact' : ''}`} aria-label={t('title')}>
    {detected.length > 0 && <li data-issue="unconfirmed" data-blocking="true" className="studio-checklist-detected">
      <span className="text-destructive" aria-hidden="true"><AlertTriangle /></span>
      <span><strong>{t('blocking')}</strong> {t('detected', { count: detected.length })}<small>{t('detectedHint')}</small></span>
      <span className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => onFocus(detected[0])} aria-label={t('reviewLabel', { count: detected.length })}>{t('review')}</Button>
        {onConfirmDetected && <Button variant="outline" onClick={onConfirmDetected}>{t('confirmAll')}</Button>}
      </span>
    </li>}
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
