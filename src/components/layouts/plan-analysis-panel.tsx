'use client';
import { useTranslations } from 'next-intl';
import { ChevronDown, MapPin, ScanSearch, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { StandSuggestion } from '@/lib/layouts/stand-recommendations';

export function PlanAnalysisPanel({ hasBlueprint, busy, suggestions, onAnalyse, onSuggest, onPlace }: {
  hasBlueprint: boolean; busy: boolean; suggestions: StandSuggestion[];
  onAnalyse: () => void; onSuggest: () => void; onPlace: (suggestion: StandSuggestion) => void;
}) {
  const t = useTranslations('Twin.analysis');
  return <details className="studio-disclosure studio-analysis" open><summary><ScanSearch />{t('title')}<ChevronDown /></summary><div className="space-y-3">
    <p className="text-xs text-muted-foreground">{t(hasBlueprint ? 'help' : 'noBlueprint')}</p>
    <Button variant="outline" className="w-full" disabled={!hasBlueprint || busy} onClick={onAnalyse}><ScanSearch />{t('analyse')}</Button>
    <Button variant="outline" className="w-full" disabled={busy} onClick={onSuggest}><Sparkles />{t('suggest')}</Button>
    {suggestions.length > 0 && <ol className="studio-suggestions" aria-label={t('suggestions')}>{suggestions.map((s, i) => <li key={s.id}>
      <span className="studio-suggestion-number" aria-hidden="true">{i + 1}</span>
      <span><strong>{t('suggestionTitle', { n: i + 1 })}</strong><small>{s.reasons.map(r => t(`reasons.${r}`)).join(' · ')}</small></span>
      <Button variant="outline" aria-label={t('placeLabel', { n: i + 1 })} onClick={() => onPlace(s)}><MapPin />{t('place')}</Button>
    </li>)}</ol>}
  </div></details>;
}
