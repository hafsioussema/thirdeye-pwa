'use client';
import { useTranslations } from 'next-intl';
import type { StoreLayout } from '@/lib/layouts/schema';
export function PlanDrawing({ layout, selected, onSelect }: { layout: StoreLayout; selected: string | null; onSelect: (id: string) => void }) {
  const t = useTranslations('Twin');
  return <svg role="img" aria-label={t('plan')} viewBox={`${-layout.width / 2 - 1} ${-layout.depth / 2 - 1} ${layout.width + 2} ${layout.depth + 2}`} className="w-full h-full bg-background">
    {layout.objects.filter(o => o.visible).map(o => <g key={o.id} transform={`translate(${o.x} ${o.z}) rotate(${-o.rotation * 180 / Math.PI})`} onClick={() => onSelect(o.id)}>
      {o.polygon ? <polygon points={o.polygon.map(p => `${p.x},${p.z}`).join(' ')} className={selected === o.id ? 'fill-primary/40 stroke-primary' : 'fill-muted stroke-foreground'} strokeWidth="0.05" /> : <rect x={-o.width / 2} y={-o.depth / 2} width={o.width} height={o.depth} className={selected === o.id ? 'fill-primary/40 stroke-primary' : 'fill-muted stroke-foreground'} strokeWidth="0.05" />}
      {o.linkedSpaceId && <text textAnchor="middle" fontSize="0.4" className="fill-foreground">{o.name}</text>}
    </g>)}
  </svg>;
}
