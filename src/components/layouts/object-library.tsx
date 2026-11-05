'use client';
import { useTranslations } from 'next-intl';
import { GripVertical, Plus } from 'lucide-react';
import { objectTypes, makeObject, type LayoutObject } from '@/lib/layouts/schema';
import { objectParts } from '@/lib/layouts/object-parts';

export const OBJECT_DRAG_TYPE = 'application/x-thirdeye-object';
export function ObjectPreview({ type }: { type: LayoutObject['type'] }) {
  const object = makeObject(type, 'preview', 'preview');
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
  return <><p className="text-xs text-muted-foreground">{t('library.hint')}</p><div className="studio-object-library">{objectTypes.filter(type => type !== 'zone').map(type => <button type="button" key={type} data-library-type={type} draggable onDragStart={e => { e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData(OBJECT_DRAG_TYPE, type); }} onClick={() => onPlace(type)} aria-label={t('library.add', { name: t(`types.${type}`) })}>
    <span className="studio-model-grip"><GripVertical size={14} /></span><ObjectPreview type={type} /><span className="studio-model-name">{t(`types.${type}`)}<Plus size={14} /></span>
  </button>)}</div></>;
}
