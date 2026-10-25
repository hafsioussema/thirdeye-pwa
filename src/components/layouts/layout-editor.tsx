'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { listSnapshots, saveSnapshot, snapshotKey, type PlanSnapshot } from '@/lib/layouts/offline';
import { usePlanAccount, useConnection } from './offline-account';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { extractSvg, renderPdf } from '@/lib/layouts/blueprint';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { objectTypes, emptyLayout, layoutSchema, makeObject, type LayoutObject, type LayoutEnvelope, type StoreLayout } from '@/lib/layouts/schema';
import { alignToWall, calibrateDistance, editHistory, layoutWarnings, redo, toFloorPlan, undo, type History } from '@/lib/layouts/geometry';
const Canvas = dynamic(() => import('@/components/spaces/three/store-3d-canvas'), { ssr: false });
export interface LinkedSpace { id: string; name: string; surfaceArea: number; agentCapacity: number; allowedActivities: string[]; equipmentProvided: string[]; status: string }

export function LayoutEditor({ storeId, spaces: initialSpaces, zones, onSpacesUpdated, initialOffline }: { initialOffline?: PlanSnapshot; storeId: string; spaces: LinkedSpace[]; zones: Array<{ id: string; name: string }>; onSpacesUpdated?: () => void }) {
  const [spaces, setSpaces] = useState(initialSpaces);
  const [newZone, setNewZone] = useState(zones[0]?.id ?? '');
  const t = useTranslations('Twin');
  const router = useRouter();
  const accountId = usePlanAccount();
  const online = useConnection();
  const [localSaved, setLocalSaved] = useState('');
  const [conflict, setConflict] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const loadErrorText = t('loadError');
  const [history, setHistory] = useState<History<StoreLayout>>({ past: [], present: initialOffline?.layout ?? emptyLayout(), future: [] });
  const layout = history.present;
  const unitFactor = layout.displayUnits === 'cm' ? 0.01 : layout.displayUnits === 'ft' ? 0.3048 : 1;
  const shown = (value: number) => Number((value / unitFactor).toFixed(6));
  const [revision, setRevision] = useState(initialOffline?.revision ?? 0);
  const [ready, setReady] = useState(!!initialOffline);
  const [saved, setSaved] = useState(initialOffline?.saved ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [selection, setSelection] = useState<string[]>([]);
  const [tool, setTool] = useState<LayoutObject['type'] | 'select' | 'measure'>('select');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, z: 0 });
  const [mode, setMode] = useState<'2d' | '3d' | 'split'>(initialOffline ? '2d' : 'split');
  const [preset, setPreset] = useState<'iso' | 'top' | 'front' | 'side' | 'focus'>('iso');
  const [cameraRequest, setCameraRequest] = useState(0);
  const [snap, setSnap] = useState(true);
  const [preview, setPreview] = useState(false);
  const [recovery, setRecovery] = useState<PlanSnapshot | null>(null);
  const [polygonMode, setPolygonMode] = useState(false);
  const [points, setPoints] = useState<Array<{ x: number; z: number }>>([]);
  const [distance, setDistance] = useState('1');
  const [pdfPage, setPdfPage] = useState(1);
  const [uploadProgress, setUploadProgress] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ startX: number; startZ: number; original: StoreLayout; ids: string[] } | null>(null);
  const panning = useRef<{ clientX: number; clientY: number; x: number; z: number } | null>(null);
  const storageKey = snapshotKey(accountId, storeId, 'draft');
  const object = layout.objects.find(o => o.id === selection[0]);
  const warnings = layoutWarnings(layout);
  const dirty = saved !== JSON.stringify(layout);
  const localVersion = JSON.stringify({ layout, revision, saved });
  const edit = (next: StoreLayout) => { setLocalSaved(''); setHistory(h => editHistory(h, next)); setMessage(''); };
  const patch = (patches: Partial<LayoutObject>) => edit({ ...layout, objects: layout.objects.map(o => selection.includes(o.id) && !o.locked ? { ...o, ...patches } : o) });
  const select = (id: string, multiple = false) => setSelection(ids => multiple ? ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id] : [id]);

  useEffect(() => {
    if (!accountId) return;
    if (initialOffline) return;
    let cancelled = false;
    fetch('/api/stores/mine/layout').then(async res => {
      if (!res.ok) throw new Error(loadErrorText);
      const data: LayoutEnvelope = await res.json();
      if (cancelled) return;
      setHistory({ past: [], present: data.draft, future: [] }); setRevision(data.revision); setSaved(JSON.stringify(data.draft));
      try {
        const recovered = (await listSnapshots(accountId)).find(row => row.key === storageKey);
        if (!cancelled && recovered && JSON.stringify(recovered.layout) !== JSON.stringify(data.draft) && JSON.stringify(recovered.layout) !== recovered.saved) setRecovery(recovered);
      } catch { /* Editing remains available when device storage is unavailable. */ }
      if (!cancelled) setReady(true);
    }).catch(err => { if (!cancelled) setMessage(err.message); });
    return () => { cancelled = true; };
  }, [storageKey, loadErrorText, accountId, initialOffline]);

  useEffect(() => {
    if (!ready || recovery || !accountId) return;
    const timer = setTimeout(() => {
      void saveSnapshot({ key: storageKey, accountId, storeId, name: initialOffline?.name ?? t('title'), kind: 'draft', at: new Date().toISOString(), layout, spaces, zones, revision, saved })
        .then(() => setLocalSaved(localVersion)).catch(() => { setLocalSaved(''); setMessage(t('offline.storageError')); });
    }, 600);
    return () => clearTimeout(timer);
  }, [layout, ready, revision, storageKey, t, recovery, accountId, storeId, spaces, zones, saved, initialOffline, localVersion]);

  function exportDraft() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ revision, layout }, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `plan-${storeId}.json`; a.click(); URL.revokeObjectURL(url);
  }

  async function save(publish = false) {
    if (busy || !ready || !online || recovery) return;
    setBusy(true); setMessage('');
    try {
      // Always check live identity and revision before sending an offline draft.
      const identity = await fetch('/api/users/me', { cache: 'no-store' });
      if (!identity.ok || (await identity.json()).id !== accountId) throw new Error(t('offline.signIn'));
      const latest = await fetch('/api/stores/mine/layout', { cache: 'no-store' });
      if (!latest.ok) throw new Error(t('loadError'));
      if ((await latest.json()).revision !== revision) { setConflict(true); throw new Error(t('offline.conflict')); }
      let nextRevision = revision;
      if (dirty) {
        const res = await fetch('/api/stores/mine/layout', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, layout }) });
        const data = await res.json();
        if (!res.ok) { if (res.status === 409) setConflict(true); throw new Error(data.error || data.message || t('saveError')); }
        nextRevision = data.revision; setRevision(nextRevision); setSaved(JSON.stringify(layout));
      }
      if (publish) {
        const res = await fetch('/api/stores/mine/layout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: nextRevision }) });
        const data = await res.json();
        if (!res.ok) { if (res.status === 409) setConflict(true); throw new Error(data.error || data.message || t('saveError')); }
        setRevision(data.revision);
      }
      setConflict(false); setMessage(t(publish ? 'published' : 'saved'));
    } catch (err) { setMessage(err instanceof Error ? err.message : t('saveError')); }
    finally { setBusy(false); }
  }

  async function createCommercialSpace() {
    if (!object || object.type !== 'stand' || object.linkedSpaceId || !newZone || busy || !online) return;
    setBusy(true); setMessage('');
    try {
      const res = await fetch('/api/spaces', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ zoneId: newZone, name: object.name, surfaceArea: object.width * object.depth, agentCapacity: 2, allowedActivities: ['ANIMATION'], equipmentProvided: [], photos: [], dimensions: { widthM: object.width, depthM: object.depth, rotationDeg: object.rotation * 180 / Math.PI } }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t('saveError'));
      setSpaces(old => [...old, data]); onSpacesUpdated?.(); patch({ linkedSpaceId: data.id }); setMessage(t('spaceCreated'));
    } catch (err) { setMessage(err instanceof Error ? err.message : t('saveError')); }
    finally { setBusy(false); }
  }
  function duplicate() {
    const copies = layout.objects.filter(o => selection.includes(o.id) && !o.locked && !o.linkedSpaceId).map(o => ({ ...o, id: crypto.randomUUID(), x: o.x + 0.5, z: o.z + 0.5 }));
    edit({ ...layout, objects: [...layout.objects, ...copies] }); setSelection(copies.map(o => o.id));
  }
  function remove() {
    if (!selection.length || !window.confirm(t('deleteConfirm'))) return;
    edit({ ...layout, objects: layout.objects.filter(o => !selection.includes(o.id) || o.locked) }); setSelection([]);
  }
  function keyDown(e: React.KeyboardEvent) {
    if ((e.target as HTMLElement).closest('input,textarea,select,button')) return;
    const modifier = e.metaKey || e.ctrlKey;
    if (modifier && e.key.toLowerCase() === 'z') { e.preventDefault(); setHistory(h => e.shiftKey ? redo(h) : undo(h)); }
    else if (modifier && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); }
    else if (modifier && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
    else if (e.key === 'Escape') { setSelection([]); setTool('select'); setPoints([]); }
    else if (object && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault(); const step = e.shiftKey ? 1 : 0.25;
      edit({ ...layout, objects: layout.objects.map(o => selection.includes(o.id) && !o.locked ? { ...o, x: o.x + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0), z: o.z + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0) } : o) });
    }
  }
  function coords(e: React.PointerEvent<SVGSVGElement> | React.DragEvent<SVGSVGElement>) {
    const svg = svgRef.current!; const matrix = svg.getScreenCTM();
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix!.inverse());
    return { x: snap ? Math.round(point.x * 4) / 4 : point.x, z: snap ? Math.round(point.y * 4) / 4 : point.y };
  }
  function finishPolygon() {
    if (points.length < 3 || !['zone', 'aisle', 'restricted'].includes(tool)) return;
    const minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x));
    const minZ = Math.min(...points.map(p => p.z)), maxZ = Math.max(...points.map(p => p.z));
    if (maxX - minX < 0.1 || maxZ - minZ < 0.1) return;
    const x = (minX + maxX) / 2, z = (minZ + maxZ) / 2;
    const item = { ...makeObject(tool as LayoutObject['type'], crypto.randomUUID(), t(`types.${tool}`), x, z), width: maxX - minX, depth: maxZ - minZ, polygon: points.map(p => ({ x: p.x - x, z: p.z - z })) };
    edit({ ...layout, objects: [...layout.objects, item] }); setSelection([item.id]); setPoints([]); setTool('select');
  }
  function add(type: LayoutObject['type'], x = 0, z = 0) {
    const item = makeObject(type, crypto.randomUUID(), t(`types.${type}`), x, z);
    edit({ ...layout, objects: [...layout.objects, item] }); setSelection([item.id]); setTool('select');
  }
  async function upload(file?: File) {
    if (!file) return;
    setMessage(''); setUploadProgress(0);
    if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'image/svg+xml'].includes(file.type) || file.size > 3_000_000) { setMessage(t('fileError')); return; }
    if (file.type === 'application/pdf') {
      setBusy(true);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') throw new Error();
        setUploadProgress(30);
        const rendered = await renderPdf(bytes, pdfPage);
        const reader = new FileReader();
        reader.readAsDataURL(file);
        const sourcePdf = await new Promise<string>((resolve, reject) => { reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; });
        const next = { ...layout, calibrated: false, blueprint: { name: file.name, sourceFormat: 'pdf' as const, sourcePdf, page: pdfPage, ...rendered } };
        const parsed = layoutSchema.safeParse(next); if (!parsed.success) throw new Error(); edit(parsed.data); setUploadProgress(100);
      } catch { setMessage(t('fileError')); } finally { setBusy(false); }
      return;
    }
    if (file.type === 'image/svg+xml') {
      try {
        const sourceSvg = await file.text();
        const extracted = extractSvg(sourceSvg, layout.width, layout.depth);
        const canvas = document.createElement('canvas'); canvas.width = Math.round(1600 * layout.width / Math.max(layout.width, layout.depth)); canvas.height = Math.round(1600 * layout.depth / Math.max(layout.width, layout.depth));
        const ctx = canvas.getContext('2d'); if (!ctx) throw new Error();
        ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--surface'); ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--ink'); ctx.lineWidth = 2;
        for (const object of extracted.objects) {
          const sx = canvas.width / layout.width, sz = canvas.height / layout.depth;
          ctx.save(); ctx.translate((object.x + layout.width / 2) * sx, (object.z + layout.depth / 2) * sz); ctx.rotate(-object.rotation);
          ctx.strokeRect(-object.width * sx / 2, -object.depth * sz / 2, object.width * sx, object.depth * sz); ctx.restore();
        }
        const next = { ...layout, calibrated: false, objects: [...layout.objects, ...extracted.objects], blueprint: { name: file.name, sourceFormat: 'svg' as const, sourceSvg, data: canvas.toDataURL('image/png'), pixelWidth: canvas.width, pixelHeight: canvas.height } };
        const parsed = layoutSchema.safeParse(next); if (!parsed.success) throw new Error(); edit(parsed.data); setUploadProgress(100); setMessage(t('svgReview'));
      } catch { setMessage(t('svgError')); }
      return;
    }
    const signature = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const valid = file.type === 'image/png' ? signature[0] === 137 && signature[1] === 80 : file.type === 'image/jpeg' ? signature[0] === 255 && signature[1] === 216 : String.fromCharCode(...signature.slice(0, 4)) === 'RIFF';
    if (!valid) { setMessage(t('fileError')); return; }
    const reader = new FileReader();
    reader.onprogress = e => { if (e.lengthComputable) setUploadProgress(Math.round(e.loaded / e.total * 100)); };
    reader.onerror = () => setMessage(t('fileError'));
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        if (image.width > 16000 || image.height > 16000) { setMessage(t('fileError')); return; }
        edit({ ...layout, calibrated: false, blueprint: { name: file.name, data: String(reader.result), pixelWidth: image.width, pixelHeight: image.height } }); setUploadProgress(100);
      };
      image.onerror = () => setMessage(t('fileError')); image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  if (!ready) return <Card className="p-6" role="status">{message || t('loading')}</Card>;
  return <section className="space-y-4" onKeyDown={keyDown} tabIndex={0} aria-label={t('title')}>
    <div className="flex flex-wrap gap-2 items-center">
      <h2 className="text-xl font-semibold me-auto">{t('title')}</h2><Button asChild variant="outline"><Link href="/app/espaces">{t('manageSpaces')}</Link></Button>
      <Button variant="outline" disabled={!history.past.length} onClick={() => setHistory(undo)}>{t('undo')}</Button>
      <Button variant="outline" disabled={!history.future.length} onClick={() => setHistory(redo)}>{t('redo')}</Button>
      <Button variant="outline" onClick={() => setPreview(!preview)}>{t(preview ? 'edit' : 'preview')}</Button>
      <Button disabled={!online || busy || !dirty || !!recovery || conflict} onClick={() => void save()}>{t(initialOffline ? 'offline.sync' : 'save')}</Button>
      <Button variant="pop" disabled={!online || !!recovery || conflict || busy || !layout.calibrated || warnings.length > 0} onClick={() => { if (window.confirm(t('publishConfirm'))) void save(true); }}>{t('publish')}</Button>
    </div>
    <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><a href="/offline/plans">{t('offline.title')}</a></Button><Button variant="outline" onClick={exportDraft}>{t('offline.export')}</Button></div>
    <p role="status" className="rounded-md bg-muted p-3">{!online ? t('offline.banner') + ' ' : ''}{localSaved === localVersion ? t('offline.localSaved') : t('offline.localPending')}</p>
    {conflict && <Card className="space-y-3 p-3"><p>{t('offline.conflict')}</p><Button variant="outline" onClick={() => { if (window.confirm(t('offline.replaceConfirm'))) { void import('@/lib/layouts/offline').then(({ removeSnapshot }) => removeSnapshot(storageKey)).then(() => { router.push('/app/espaces/atelier'); router.refresh(); }).catch(() => setMessage(t('offline.storageError'))); } }}>{t('offline.loadServer')}</Button></Card>}
    {message && <p role="status" className="rounded-md bg-muted p-3">{message}</p>}
    {recovery && <Card className="p-3 flex flex-wrap items-center gap-3"><p>{t('recovery')}</p><Button onClick={() => { edit(recovery.layout); setRevision(recovery.revision); setSaved(recovery.saved); setRecovery(null); }}>{t('restore')}</Button><Button variant="outline" onClick={() => setRecovery(null)}>{t('dismiss')}</Button></Card>}
    <div className="flex flex-wrap gap-2 xl:hidden"><Button variant="outline" aria-expanded={toolsOpen} onClick={() => setToolsOpen(!toolsOpen)}>{t('offline.tools')}</Button><Button variant="outline" aria-expanded={propertiesOpen} onClick={() => setPropertiesOpen(!propertiesOpen)}>{t('offline.properties')}</Button></div>
    <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_240px]">
      {!preview && <Card className={`p-3 space-y-4 order-2 xl:order-none ${toolsOpen ? '' : 'hidden xl:block'}`}>
        <div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void upload(e.dataTransfer.files[0]); }} className="rounded-md border border-dashed border-input p-3">
          <Label htmlFor="twin-upload">{t('import')}</Label><Input id="twin-upload" type="file" accept="image/png,image/jpeg,image/webp,application/pdf,image/svg+xml" onChange={e => void upload(e.target.files?.[0])} />
          <p className="text-xs text-muted-foreground mt-2">{t('importHint')}</p><Label htmlFor="pdf-page">{t('pdfPage')}</Label><Input id="pdf-page" type="number" min={1} max={10000} value={pdfPage} onChange={e => setPdfPage(Number(e.target.value))} />{uploadProgress > 0 && <progress value={uploadProgress} max={100} aria-label={t('import')} className="w-full" />}
        </div>
        <p className="text-xs text-muted-foreground">{t('tracingHint')}</p>
        <Button variant="outline" className="w-full" onClick={() => { if (window.confirm(t('resetConfirm'))) { edit(emptyLayout()); setSelection([]); } }}>{t('empty')}</Button>
        <Label htmlFor="twin-tool">{t('tool')}</Label><select id="twin-tool" className="min-h-11 w-full rounded-sm border border-input bg-card px-2" value={tool} onChange={e => { setTool(e.target.value as typeof tool); setPoints([]); }}><option value="select">{t('select')}</option><option value="measure">{t('measure')}</option>{objectTypes.map(type => <option key={type} value={type}>{t(`types.${type}`)}</option>)}</select>
        {['zone', 'aisle', 'restricted'].includes(tool) && <><label className="min-h-11 flex gap-2 items-center"><input type="checkbox" checked={polygonMode} onChange={e => { setPolygonMode(e.target.checked); setPoints([]); }} />{t('polygon')}</label>{polygonMode && <Button variant="outline" disabled={points.length < 3} onClick={finishPolygon}>{t('finishPolygon')}</Button>}</>}
        <div className="grid grid-cols-2 gap-2">{objectTypes.map(type => <button key={type} type="button" draggable onDragStart={e => e.dataTransfer.setData('application/x-thirdeye-object', type)} onClick={() => add(type)} className="min-h-11 border border-input rounded-sm text-xs p-2 hover:bg-muted">{t(`types.${type}`)}</button>)}</div>
        <label className="min-h-11 flex gap-2 items-center"><input type="checkbox" checked={snap} onChange={e => setSnap(e.target.checked)} />{t('snap')}</label>
      </Card>}
      <Card className={`p-3 min-w-0 ${preview ? 'xl:col-span-2' : ''}`}>
        <div className="flex flex-wrap gap-2 mb-3"><Button variant="outline" onClick={() => setZoom(n => Math.min(8, n * 1.25))}>{t('zoomIn')}</Button><Button variant="outline" onClick={() => setZoom(n => Math.max(0.5, n / 1.25))}>{t('zoomOut')}</Button><Button variant="outline" onClick={() => { setZoom(1); setPan({ x: 0, z: 0 }); setPreset('iso'); setCameraRequest(n => n + 1); }}>{t('resetView')}</Button>{(['2d', '3d', 'split'] as const).map(view => <Button key={view} disabled={!online && view !== '2d'} variant={mode === view ? 'default' : 'outline'} onClick={() => setMode(view)}>{t(view)}</Button>)}{(['iso', 'top', 'front', 'side', 'focus'] as const).map(view => <Button key={view} variant="outline" disabled={view === 'focus' && !selection.length} onClick={() => { setPreset(view); setCameraRequest(n => n + 1); }}>{t(view)}</Button>)}</div>
        <div className={mode === 'split' ? 'grid gap-3 lg:grid-cols-2' : ''}>
          {mode !== '3d' && <svg ref={svgRef} role="img" aria-label={t('plan')} viewBox={`${pan.x - (layout.width + 2) / zoom / 2} ${pan.z - (layout.depth + 2) / zoom / 2} ${(layout.width + 2) / zoom} ${(layout.depth + 2) / zoom}`} className="w-full h-[min(60dvh,480px)] min-h-72 bg-background touch-none border border-input rounded-md" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (preview) return; const type = e.dataTransfer.getData('application/x-thirdeye-object'); if (objectTypes.includes(type as LayoutObject['type'])) { const p = coords(e); add(type as LayoutObject['type'], p.x, p.z); } }}
            onPointerDown={e => {
              if (e.altKey || e.button === 1) { panning.current = { clientX: e.clientX, clientY: e.clientY, ...pan }; e.currentTarget.setPointerCapture(e.pointerId); return; }
              if (preview) return;
              const p = coords(e);
              if (polygonMode && ['zone', 'aisle', 'restricted'].includes(tool)) { setPoints(old => [...old, p].slice(0, 100)); return; }
              if (tool === 'measure') { setPoints(old => old.length >= 2 ? [p] : [...old, p]); return; }
              if (tool !== 'select') { setPoints([p]); drag.current = { startX: p.x, startZ: p.z, original: layout, ids: [] }; e.currentTarget.setPointerCapture(e.pointerId); return; }
              const id = (e.target as Element).closest('[data-object]')?.getAttribute('data-object');
              if (!id) { setSelection([]); return; }
              const ids = e.shiftKey ? [...new Set([...selection, id])] : selection.includes(id) ? selection : [id]; setSelection(ids);
              drag.current = { startX: p.x, startZ: p.z, original: layout, ids }; e.currentTarget.setPointerCapture(e.pointerId);
            }} onPointerMove={e => {
              if (panning.current) { const p = panning.current; const rect = e.currentTarget.getBoundingClientRect(); const units = Math.max((layout.width + 2) / zoom / rect.width, (layout.depth + 2) / zoom / rect.height); setPan({ x: p.x - (e.clientX - p.clientX) * units, z: p.z - (e.clientY - p.clientY) * units }); return; }
              const d = drag.current; if (!d) return; const p = coords(e);
              if (!d.ids.length) { setPoints([{ x: d.startX, z: d.startZ }, p]); return; }
              setHistory(h => ({ ...h, present: { ...d.original, objects: d.original.objects.map(o => d.ids.includes(o.id) && !o.locked ? { ...o, x: o.x + p.x - d.startX, z: o.z + p.z - d.startZ } : o) } }));
            }} onPointerUp={e => {
              if (panning.current) { panning.current = null; return; }
              const d = drag.current; drag.current = null; if (!d) return;
              if (d.ids.length) { setHistory(h => ({ past: [...h.past.slice(-49), d.original], present: h.present, future: [] })); return; }
              const p = coords(e); const dx = p.x - d.startX, dz = p.z - d.startZ;
              if (tool !== 'select' && tool !== 'measure') {
                const item = makeObject(tool, crypto.randomUUID(), t(`types.${tool}`), (p.x + d.startX) / 2, (p.z + d.startZ) / 2);
                if (tool === 'wall') { item.width = Math.max(0.1, Math.hypot(dx, dz)); item.rotation = -Math.atan2(dz, dx); item.height = layout.height; }
                else { item.width = Math.max(0.1, Math.abs(dx)); item.depth = Math.max(0.1, Math.abs(dz)); }
                edit({ ...layout, objects: [...layout.objects, item] }); setSelection([item.id]); setTool('select');
              }
              setPoints([]);
            }}>
            <defs><pattern id="twin-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M 1 0 L 0 0 0 1" fill="none" className="stroke-border" strokeWidth="0.025" /></pattern></defs>
            <rect x={-layout.width / 2} y={-layout.depth / 2} width={layout.width} height={layout.depth} fill="url(#twin-grid)" className="stroke-input" strokeWidth="0.06" />
            {layout.blueprint && !preview && <image href={layout.blueprint.data} x={-layout.width / 2} y={-layout.depth / 2} width={layout.width} height={layout.depth} opacity="0.4" preserveAspectRatio="none" />}
            {layout.objects.filter(o => o.visible && (!preview || o.visibility === 'company' && o.type !== 'restricted')).map(o => <g key={o.id} data-object={o.id} transform={`translate(${o.x} ${o.z}) rotate(${-o.rotation * 180 / Math.PI})`} className="cursor-move">{o.polygon ? <polygon points={o.polygon.map(p => `${p.x},${p.z}`).join(' ')} className={selection.includes(o.id) ? 'fill-primary/30 stroke-primary' : 'fill-muted/70 stroke-foreground'} strokeWidth="0.07" /> : <rect x={-o.width / 2} y={-o.depth / 2} width={o.width} height={o.depth} className={selection.includes(o.id) ? 'fill-primary/30 stroke-primary' : 'fill-muted/70 stroke-foreground'} strokeWidth="0.07" strokeDasharray={o.provenance === 'detected' ? '0.2 0.1' : undefined} />}<text fontSize="0.4" textAnchor="middle" className="fill-foreground pointer-events-none">{o.name}</text><text y="0.5" fontSize="0.28" textAnchor="middle" className="fill-foreground pointer-events-none">{o.width.toFixed(2)} × {o.depth.toFixed(2)} m</text></g>)}
            {polygonMode && points.length > 1 && <polyline points={points.map(p => `${p.x},${p.z}`).join(' ')} className="fill-primary/20 stroke-primary" strokeWidth="0.1" />}
            {points.length === 2 && <line x1={points[0].x} y1={points[0].z} x2={points[1].x} y2={points[1].z} className="stroke-primary" strokeWidth="0.1" />}
          </svg>}
          {mode !== '2d' && <div className="relative h-[min(60dvh,480px)] min-h-72 overflow-hidden rounded-md border border-input"><Canvas key={preview ? 'preview' : 'editor'} plan={toFloorPlan(layout)} layout={preview ? { ...layout, objects: layout.objects.filter(o => o.visibility === 'company' && o.type !== 'restricted') } : layout} stands={[]} selectedStandId={selection[0] ?? null} onSelectStand={id => select(id)} drawMode={false} onPlaceStand={() => {}} cameraPreset={preset} cameraRequest={cameraRequest} /></div>}
        </div>
        <p className="text-xs text-muted-foreground mt-3">{t('status', { count: selection.length, revision, state: t(dirty ? 'unsaved' : 'saved') })}</p>
        <p className="text-xs text-muted-foreground mt-2">{t('shortcuts')}</p>
      </Card>
      {!preview && <Card className={`p-3 space-y-3 order-3 xl:order-none ${propertiesOpen ? '' : 'hidden xl:block'}`}>
        <h3 className="font-semibold">{t('dimensions')}</h3><Label htmlFor="display-unit">{t('displayUnits')}</Label><select id="display-unit" className="min-h-11 w-full border border-input rounded-sm bg-card" value={layout.displayUnits} onChange={e => edit({ ...layout, displayUnits: e.target.value as StoreLayout['displayUnits'] })}>{(['m', 'cm', 'ft'] as const).map(u => <option key={u} value={u}>{t(`units.${u}`)}</option>)}</select>
        {(['width', 'depth', 'height', 'elevation'] as const).map(field => <div key={field}><Label htmlFor={`layout-${field}`}>{t('metricLabel', { label: t(field), unit: layout.displayUnits })}</Label><Input id={`layout-${field}`} type="number" min={(field === 'elevation' ? -100 : field === 'height' ? 3 : 10) / unitFactor} max={(field === 'height' ? 30 : 200) / unitFactor} value={shown(layout[field])} onChange={e => { const n = Number(e.target.value) * unitFactor; if (Number.isFinite(n)) edit({ ...layout, [field]: n, calibrated: false }); }} /></div>)}
        <label className="min-h-11 flex gap-2 items-center"><input type="checkbox" checked={layout.calibrated} onChange={e => edit({ ...layout, calibrated: e.target.checked })} />{t('calibrated')}</label>
        {points.length === 2 && tool === 'measure' && <div className="space-y-2"><p>{t('measured', { value: Math.hypot(points[1].x - points[0].x, points[1].z - points[0].z).toFixed(2) })}</p><Label htmlFor="real-distance">{t('metricLabel', { label: t('knownDistance'), unit: layout.displayUnits })}</Label><Input id="real-distance" type="number" min="0.01" value={distance} onChange={e => setDistance(e.target.value)} /><Button onClick={() => {
          try { const ratio = calibrateDistance(Math.hypot(points[1].x - points[0].x, points[1].z - points[0].z), Number(distance) * unitFactor); const next = { ...layout, width: layout.width * ratio, depth: layout.depth * ratio, calibrated: true, objects: layout.objects.map(o => ({ ...o, x: o.x * ratio, z: o.z * ratio, width: o.width * ratio, depth: o.depth * ratio })) }; const parsed = layoutSchema.safeParse(next); if (!parsed.success) throw new Error(); edit(parsed.data); setPoints([]); } catch { setMessage(t('scaleError')); }
        }}>{t('applyScale')}</Button></div>}
        {object && <div className="space-y-3 border-t border-border pt-3">
          <Label htmlFor="object-name">{t('name')}</Label><Input id="object-name" value={object.name} disabled={object.locked} onChange={e => patch({ name: e.target.value })} />
          {(['x', 'z', 'width', 'depth', 'height', 'rotation'] as const).map(field => <div key={field}><Label htmlFor={`object-${field}`}>{field === 'rotation' ? t(field) : t('metricLabel', { label: t(field), unit: layout.displayUnits })}</Label><Input id={`object-${field}`} type="number" step="0.25" disabled={object.locked} value={field === 'rotation' ? object[field] : shown(object[field])} onChange={e => { const n = Number(e.target.value) * (field === 'rotation' ? 1 : unitFactor); if (Number.isFinite(n)) patch({ [field]: n, ...(object.polygon && (field === 'width' || field === 'depth') && object[field] > 0 ? { polygon: object.polygon.map(p => ({ ...p, [field === 'width' ? 'x' : 'z']: p[field === 'width' ? 'x' : 'z'] * n / object[field] })) } : {}) }); }} /></div>)}
          <label className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={object.locked} onChange={e => edit({ ...layout, objects: layout.objects.map(o => o.id === object.id ? { ...o, locked: e.target.checked } : o) })} />{t('locked')}</label>
          <label className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={object.visibility === 'company'} disabled={object.locked || object.type === 'restricted'} onChange={e => patch({ visibility: e.target.checked ? 'company' : 'owner' })} />{t('companyVisible')}</label>
          {object.provenance === 'detected' && <Button onClick={() => patch({ provenance: 'confirmed' })}>{t('confirmDetection')}</Button>}
          {object.type === 'stand' && <><Label htmlFor="linked-space">{t('linkedSpace')}</Label><select id="linked-space" disabled={object.locked} className="min-h-11 w-full border border-input rounded-sm bg-card" value={object.linkedSpaceId ?? ''} onChange={e => { const space = spaces.find(s => s.id === e.target.value); patch({ linkedSpaceId: e.target.value || undefined, ...(space ? { width: Math.sqrt(space.surfaceArea), depth: Math.sqrt(space.surfaceArea), name: space.name } : {}) }); }}><option value="">{t('unlinked')}</option>{spaces.filter(s => !layout.objects.some(o => o.id !== object.id && o.linkedSpaceId === s.id)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select><p className="text-xs text-muted-foreground">{t('linkHint')}</p>{!object.linkedSpaceId && <><Label htmlFor="new-space-zone">{t('zone')}</Label><select id="new-space-zone" className="min-h-11 w-full border border-input bg-card rounded-sm" value={newZone} onChange={e => setNewZone(e.target.value)}><option value="">{t('select')}</option>{zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select><Button disabled={!online || busy || !newZone || object.locked || object.width * object.depth > 500 || object.width < 0.5 || object.depth < 0.5} onClick={() => void createCommercialSpace()}>{t('createSpace')}</Button><p className="text-xs text-muted-foreground">{t('createSpaceHint')}</p></>}</>}
          <Button variant="outline" disabled={object.locked || !layout.objects.some(o => o.type === 'wall' && o.id !== object.id)} onClick={() => {
            const walls = layout.objects.filter(o => o.type === 'wall' && o.id !== object.id);
            const candidates = walls.map(w => alignToWall(object, w)).sort((a, b) => Math.hypot(a.x - object.x, a.z - object.z) - Math.hypot(b.x - object.x, b.z - object.z));
            if (candidates[0]) patch({ x: candidates[0].x, z: candidates[0].z, rotation: candidates[0].rotation });
          }}>{t('alignWall')}</Button>
          <Label htmlFor="object-material">{t('material')}</Label><select id="object-material" className="min-h-11 w-full border border-input bg-card rounded-sm" value={object.material ?? 'neutral'} disabled={object.locked} onChange={e => patch({ material: e.target.value as LayoutObject['material'] })}>{(['neutral', 'brand', 'metal', 'matte'] as const).map(m => <option key={m} value={m}>{t(`materials.${m}`)}</option>)}</select>
          <Button variant="outline" disabled={object.locked || !!object.linkedSpaceId} onClick={duplicate}>{t('duplicate')}</Button><Button variant="outline" disabled={object.locked} onClick={remove}>{t('delete')}</Button>
        </div>}
        <h3 className="font-semibold">{t('layers')}</h3>{layout.objects.map(o => <div key={o.id} className="flex gap-2 items-center"><input type="checkbox" checked={o.visible} aria-label={t('visibility', { name: o.name })} onChange={e => edit({ ...layout, objects: layout.objects.map(item => item.id === o.id ? { ...item, visible: e.target.checked } : item) })} /><button className="min-h-11 text-sm text-start flex-1" onClick={e => select(o.id, e.shiftKey)}>{o.name}</button></div>)}
        {warnings.length > 0 && <div role="status" className="bg-warning-soft text-warning rounded-md p-3 text-sm"><p>{t('warnings', { count: warnings.length })}</p>{warnings.slice(0, 8).map(w => <p key={w}>{t(`warning.${w.split(':')[0]}`)}: {layout.objects.find(o => o.id === w.split(':')[1])?.name}</p>)}<p>{t('safetyHint')}</p></div>}
      </Card>}
    </div>
  </section>;
}
