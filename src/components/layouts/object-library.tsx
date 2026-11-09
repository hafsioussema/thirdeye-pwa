'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { GripVertical, Plus, Search } from 'lucide-react';
import { makeObject, type LayoutObject } from '@/lib/layouts/schema';
import { matchesSearch, objectCategories, objectParts } from '@/lib/layouts/object-parts';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export const OBJECT_DRAG_TYPE = 'application/x-thirdeye-object';
export function ObjectPreview({ type, size }: { type: LayoutObject['type']; size?: Pick<LayoutObject, 'width' | 'depth' | 'height'> }) {
  const object = size ?? makeObject(type, 'preview', 'preview');
  const scale = 64 / Math.max(object.width, object.depth, object.height);
  const project = (x: number, y: number, z: number) => `${80 + (x - z) * scale * 0.7},${96 + (x + z) * scale * 0.32 - y * scale}`;
  return <svg viewBox="0 0 160 120" aria-hidden="true" className="studio-model-preview">{objectParts(type).map((part, i) => {
    const [x, y, z] = part.position, [w, h, d] = part.size;
    const point = (a: number, b: number, c: number) => project((x + a * w / 2) * object.width, (y + b * h / 2) * object.height, (z + c * d / 2) * object.depth);
    return <g key={i} className={part.accent ? 'is-accent' : ''}>
      <polygon points={[point(-1, -1, 1), point(1, -1, 1), point(1, 1, 1), point(-1, 1, 1)].join(' ')} className="model-front" />
      <polygon points={[point(1, -1, -1), point(1, -1, 1), point(1, 1, 1), point(1, 1, -1)].join(' ')} className="model-side" />
      <polygon points={[point(-1, 1, -1), point(1, 1, -1), point(1, 1, 1), point(-1, 1, 1)].join(' ')} className="model-top" />
    </g>;
  })}</svg>;
}
export function ObjectLibrary({ onPlace }: { onPlace: (type: LayoutObject['type']) => void }) {
  const t = useTranslations('Twin');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const groups = objectCategories.filter(group => category === 'all' || group.id === category)
    .map(group => ({ ...group, types: group.types.filter(type => matchesSearch(query, t(`types.${type}`), t(`library.descriptions.${type}`), t(`library.categories.${group.id}`))) }))
    .filter(group => group.types.length);
  const size = (value: number) => value.toLocaleString('fr', { maximumFractionDigits: 2 });
  return <>
    <p className="text-xs text-muted-foreground">{t('library.hint')}</p>
    <div className="studio-library-filters">
      <div className="studio-library-search"><Label htmlFor="library-search" className="sr-only">{t('library.search')}</Label><Search aria-hidden="true" /><Input id="library-search" type="search" value={query} placeholder={t('library.search')} onChange={e => setQuery(e.target.value)} /></div>
      <Label htmlFor="library-category" className="sr-only">{t('library.category')}</Label>
      <select id="library-category" className="min-h-11 w-full border border-input rounded-sm bg-card" value={category} onChange={e => setCategory(e.target.value)}><option value="all">{t('library.allCategories')}</option>{objectCategories.map(group => <option key={group.id} value={group.id}>{t(`library.categories.${group.id}`)}</option>)}</select>
    </div>
    {!groups.length && <p role="status" className="text-sm text-muted-foreground">{t('library.noResults')}</p>}
    {groups.map(group => <section key={group.id} aria-labelledby={`library-${group.id}`} className="studio-library-group"><h4 id={`library-${group.id}`}>{t(`library.categories.${group.id}`)}</h4><div className="studio-object-library">{group.types.map(type => {
      const defaults = makeObject(type, 'preview', 'preview');
      return <button type="button" key={type} data-library-type={type} draggable onDragStart={e => { e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData(OBJECT_DRAG_TYPE, type); }} onClick={() => onPlace(type)} aria-label={t('library.add', { name: t(`types.${type}`) })} aria-describedby={`library-info-${type}`}>
        <span className="studio-model-grip"><GripVertical size={14} /></span><ObjectPreview type={type} /><span className="studio-model-name">{t(`types.${type}`)}<Plus size={14} /></span>
        <span id={`library-info-${type}`} className="studio-model-info"><span>{t(`library.descriptions.${type}`)}</span><span>{t('library.size', { width: size(defaults.width), depth: size(defaults.depth), height: size(defaults.height) })}</span></span>
      </button>;
    })}</div></section>)}
  </>;
}
