'use client';
import { sessionFetch } from '@/lib/client/api';
import Link from 'next/link';
import NextImage from 'next/image';
import { Building2, CloudCheck, CloudUpload, Undo2, Redo2, Upload, SquareDashed, Store, Eye, Grid2X2, Magnet, Ruler, Tags, Plus, Minus, Maximize, RotateCcw, RotateCw, X, MousePointer2, Hand, Settings2, Copy, Trash2, ChevronDown, FolderOpen, SlidersHorizontal } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { ObjectLibrary, ObjectPreview } from './object-library';
import { StudioToggle } from './studio-controls';
import { ImportedPlans, PLAN_ASSET_DRAG_TYPE } from './imported-plans';
import { DimensionInput } from './dimension-input';
import { PublishChecklist } from './publish-checklist';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { PlanAnalysisPanel } from './plan-analysis-panel';
import { analysePlan, type Namer } from '@/lib/layouts/plan-analysis';
import { analyseBlueprint } from '@/lib/layouts/analyse-blueprint';
import { detectWithModel } from '@/lib/layouts/plan-model';
import { trainingExport, viewRegion } from '@/lib/layouts/training-export';
import { blueprintPixels } from '@/lib/layouts/plan-pixels';
import { recommendStands, type StandSuggestion } from '@/lib/layouts/stand-recommendations';
import { publishIssues, removeImport, renameImport, standStatus, type CommercialOffer, type PublishIssue } from '@/lib/layouts/checklist';
import { StudioHeader, type StudioRoute } from '@/components/app/studio-header-slot';
import { useRouter } from 'next/navigation';
import { listSnapshots, saveSnapshot, snapshotKey, type PlanSnapshot, type ImportedPlan } from '@/lib/layouts/offline';
import { usePlanAccount, useConnection } from './offline-account';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { extractSvg, fitToPlan, renderPdf } from '@/lib/layouts/blueprint';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { objectTypes, emptyLayout, blueprintSchema, layoutSchema, makeObject, type LayoutObject, type LayoutEnvelope, type StoreLayout } from '@/lib/layouts/schema';
import { alignToWall, calibrateDistance, editHistory, fromDegrees, normalizeRotation, redo, rotationDegrees, rotationToward, toFloorPlan, undo, type History } from '@/lib/layouts/geometry';
const Canvas = dynamic(() => import('@/components/spaces/three/store-3d-canvas'), { ssr: false });
export interface LinkedSpace { photos?: string[]; zoneId?: string; id: string; name: string; surfaceArea: number; agentCapacity: number; allowedActivities: string[]; equipmentProvided: string[]; status: string }

export function LayoutEditor({ focusSpaceId, storeId, storeName, headerRoute, onManageSpaces, spaces: initialSpaces, zones, onSpacesUpdated, initialOffline }: { focusSpaceId?: string; headerRoute?: StudioRoute; storeName?: string; onManageSpaces?: () => void; initialOffline?: PlanSnapshot; storeId: string; spaces: LinkedSpace[]; zones: Array<{ id: string; name: string }>; onSpacesUpdated?: () => void }) {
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
  const liveLayout = useRef(layout);
  useEffect(() => { liveLayout.current = layout; }, [layout]);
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
  const [canvasScale, setCanvasScale] = useState(0.05);
  const [pan, setPan] = useState({ x: 0, z: 0 });
  const [mode, setMode] = useState<'2d' | '3d' | 'split'>('2d');
  const [preset, setPreset] = useState<'iso' | 'top' | 'front' | 'side' | 'focus'>('iso');
  const [cameraRequest, setCameraRequest] = useState(0);
  const [snap, setSnap] = useState(true);
  const [grid, setGrid] = useState(true);
  const [labels, setLabels] = useState(false);
  const [measurements, setMeasurements] = useState(false);
  const [handTool, setHandTool] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'properties' | 'style'>('properties');
  const uploadRef = useRef<HTMLInputElement>(null);
  const resize = useRef<{ id: string; sx: number; sz: number } | null>(null);
  const rotating = useRef<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [recovery, setRecovery] = useState<PlanSnapshot | null>(null);
  const [polygonMode, setPolygonMode] = useState(false);
  const [points, setPoints] = useState<Array<{ x: number; z: number }>>([]);
  const [distance, setDistance] = useState('1');
  const [importedPlans, setImportedPlans] = useState<ImportedPlan[]>(initialOffline?.imports ?? (initialOffline?.layout.blueprint ? [{ id: 'saved-reference', blueprint: initialOffline.layout.blueprint }] : []));
  const [uploadProgress, setUploadProgress] = useState(0);
  const [offers, setOffers] = useState<CommercialOffer[] | null>(null);
  const [published, setPublished] = useState<StoreLayout | null | undefined>(undefined);
  const [protectedSpaceIds, setProtectedSpaceIds] = useState<string[] | undefined>(undefined);
  const checklistRef = useRef<HTMLDialogElement>(null);
  const [confirm, confirmDialog] = useConfirm();
  const [suggestions, setSuggestions] = useState<{ for: StoreLayout; items: StandSuggestion[] } | null>(null);
  const analysing = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ startX: number; startZ: number; original: StoreLayout; ids: string[] } | null>(null);
  const panning = useRef<{ clientX: number; clientY: number; x: number; z: number } | null>(null);
  const storageKey = snapshotKey(accountId, storeId, 'draft');
  const object = layout.objects.find(o => o.id === selection[0]);
  const linkedSpace = spaces.find(space => space.id === object?.linkedSpaceId);
  const issues = useMemo(() => publishIssues(layout, { spaces, offers: offers ?? undefined, published, protectedSpaceIds }), [layout, spaces, offers, published, protectedSpaceIds]);
  const blocking = issues.some(issue => issue.blocking);
  const standState = object?.type === 'stand' && (offers || !object.linkedSpaceId) ? standStatus(object, spaces, offers ?? []) : null;
  const dirty = saved !== JSON.stringify(layout);
  const localVersion = JSON.stringify({ layout, revision, saved, imports: importedPlans });
  const edit = (next: StoreLayout) => { setLocalSaved(''); setHistory(h => editHistory(h, next)); setMessage(''); };
  const patch = (patches: Partial<LayoutObject>) => edit({ ...layout, objects: layout.objects.map(o => selection.includes(o.id) && !o.locked ? { ...o, ...patches } : o) });
  /** Turns every unlocked selected element about its own centre, counter-clockwise on the plan for a positive angle. */
  const turnSelection = (deg: number) => edit({ ...layout, objects: layout.objects.map(o => selection.includes(o.id) && !o.locked ? { ...o, rotation: normalizeRotation(o.rotation + deg * Math.PI / 180) } : o) });
  const select = (id: string, multiple = false) => { setSelection(ids => multiple ? ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id] : [id]); setPropertiesOpen(true); setToolsOpen(false); };
  async function analyse() {
    const current = liveLayout.current;
    if (!current.blueprint || busy || preview || analysing.current) return;
    analysing.current = true; setBusy(true); setMessage(t('analysis.running'));
    try {
      const namer: Namer = (type, n, unknown) => unknown ? t('analysis.unknown') : `${t(`types.${type}`)} ${n}`;
      const { analysis: result, usedModel } = await analyseBlueprint(current.blueprint.data, { width: current.width, depth: current.depth }, namer, { pixels: blueprintPixels, model: detectWithModel, rules: analysePlan });
      const lead = usedModel ? '' : `${t('analysis.modelUnavailable')} `, tail = current.calibrated ? '' : ` ${t('analysis.uncalibrated')}`;
      if (!result.objects.length) { setMessage(`${lead}${t('analysis.none')}${tail}`); return; }
      const kept = current.objects.filter(o => !o.id.startsWith('scan:'));
      const added = result.objects.map(d => d.object).slice(0, Math.max(0, 1000 - kept.length));
      edit({ ...current, objects: [...kept, ...added] });
      setSelection([]); setSuggestions(null);
      const done = t('analysis.done', { count: added.length, details: Object.entries(result.summary).map(([type, n]) => `${t(`types.${type}`)} : ${n}`).join(', ') });
      setMessage(`${lead}${done}${tail}`);
    } catch { setMessage(t('analysis.decodeError')); }
    finally { analysing.current = false; setBusy(false); }
  }
  function suggest() {
    const items = recommendStands(layout);
    setSuggestions({ for: layout, items });
    setMessage(!items.length ? t('analysis.noSuggestion') : layout.objects.some(o => o.type === 'entrance') ? '' : t('analysis.noEntrance'));
  }
  function placeSuggestion(s: StandSuggestion) {
    if (preview || layout.objects.length >= 1000) return;
    const stand = { ...makeObject('stand', crypto.randomUUID(), t('types.stand'), s.x, s.z), width: s.width, depth: s.depth, rotation: s.rotation };
    const next = { ...layout, objects: [...layout.objects, stand] };
    edit(next); setSelection([stand.id]); setPropertiesOpen(true);
    setSuggestions({ for: next, items: recommendStands(next) });
  }
  const visibleSuggestions = suggestions?.for === layout ? suggestions.items : [];
  /** One edit, so one undo restores every detection. */
  const confirmDetected = () => { edit({ ...layout, objects: layout.objects.map(o => o.provenance === 'detected' ? { ...o, provenance: 'confirmed' } : o) }); setMessage(t('analysis.allConfirmed')); };
  function focusIssue(issue: PublishIssue) {
    const target = layout.objects.find(o => o.id === issue.objectId);
    setSelection(target ? [target.id] : []); setInspectorTab('properties'); setPropertiesOpen(true); setSheetExpanded(true); setToolsOpen(false);
    if (target) setPan({ x: target.x, z: target.z });
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const field = issue.field ? document.getElementById(issue.field) : null;
      let parent = field?.closest('details');
      while (parent) { parent.open = true; parent = parent.parentElement?.closest('details') ?? null; }
      (field ?? svgRef.current)?.focus();
    }));
  }
  const focusedSpace = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (focusedSpace.current === focusSpaceId || !ready || !focusSpaceId) return;
    const item = layout.objects.find(o => o.linkedSpaceId === focusSpaceId);
    const frame = requestAnimationFrame(() => {
      focusedSpace.current = focusSpaceId;
      if (item) { setSelection([item.id]); setPan({x:item.x,z:item.z}); setPropertiesOpen(true); svgRef.current?.focus(); }
      else setMessage(t('unlinked'));
    });
    return () => cancelAnimationFrame(frame);
  }, [focusSpaceId, ready, layout.objects, t]);
  const activateTool = (next: typeof tool) => { if (next === 'measure') setSelection([]); setTool(next); setMode('2d'); setPoints([]); setHandTool(false); setToolsOpen(false); setPropertiesOpen(false); requestAnimationFrame(() => svgRef.current?.focus()); };
  const resetView = () => { setZoom(1); setPan({ x: 0, z: 0 }); setPreset('iso'); setCameraRequest(n => n + 1); };
  const formatLength = (value: number) => shown(value).toLocaleString('fr', { maximumFractionDigits: 2 });
  const formatArea = (value: number) => (value / unitFactor ** 2).toLocaleString('fr', { maximumFractionDigits: 2 });

  useEffect(() => {
    if (!accountId) return;
    if (initialOffline) return;
    let cancelled = false;
    sessionFetch('/api/stores/mine/layout').then(async res => {
      if (!res.ok) throw new Error(loadErrorText);
      const data: LayoutEnvelope = await res.json();
      if (cancelled) return;
      setHistory({ past: [], present: data.draft, future: [] }); setRevision(data.revision); setSaved(JSON.stringify(data.draft)); setPublished(data.published); setProtectedSpaceIds(data.protectedSpaceIds);
      try {
        const recovered = (await listSnapshots(accountId)).find(row => row.key === storageKey);
        if (!cancelled) {
          const plans = [...(recovered?.imports ?? [])];
          for (const blueprint of [data.draft.blueprint, recovered?.layout.blueprint]) {
            if (blueprint && !plans.some(plan => plan.blueprint.data === blueprint.data)) plans.push({ id: crypto.randomUUID(), blueprint });
          }
          setImportedPlans(plans);
        }
        if (!cancelled && recovered && JSON.stringify(recovered.layout) !== JSON.stringify(data.draft) && JSON.stringify(recovered.layout) !== recovered.saved) setRecovery(recovered);
      } catch { if (data.draft.blueprint) setImportedPlans([{ id: crypto.randomUUID(), blueprint: data.draft.blueprint }]); }
      if (!cancelled) setReady(true);
    }).catch(err => { if (!cancelled) setMessage(err.message); });
    return () => { cancelled = true; };
  }, [storageKey, loadErrorText, accountId, initialOffline]);

  useEffect(() => {
    if (!online || !accountId) return;
    let cancelled = false;
    sessionFetch('/api/marketplace/offers?owned=true', { cache: 'no-store' }).then(res => res.ok ? res.json() : null).then(data => { if (!cancelled && Array.isArray(data)) setOffers(data); }).catch(() => {});
    return () => { cancelled = true; };
  }, [online, accountId]);
  useEffect(() => {
    if (!ready || recovery || !accountId) return;
    const timer = setTimeout(() => {
      void saveSnapshot({ key: storageKey, accountId, storeId, name: storeName ?? initialOffline?.name ?? t('title'), kind: 'draft', at: new Date().toISOString(), layout, spaces, zones, revision, saved, imports: importedPlans })
        .then(() => setLocalSaved(localVersion)).catch(() => { setLocalSaved(''); setMessage(t('offline.storageError')); });
    }, 600);
    return () => clearTimeout(timer);
  }, [layout, ready, revision, storageKey, t, recovery, accountId, storeId, spaces, zones, saved, initialOffline, localVersion, storeName, importedPlans]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const update = () => {
      const bounds = svg.getBoundingClientRect(), box = svg.viewBox.baseVal;
      const scale = Math.max(box.width / bounds.width, box.height / bounds.height);
      if (Number.isFinite(scale) && scale > 0) setCanvasScale(scale);
    };
    const observer = new ResizeObserver(update);
    observer.observe(svg); update();
    const frame = requestAnimationFrame(update);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [ready, mode, zoom, layout.width, layout.depth]);

  function exportDraft() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ revision, layout }, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `plan-${storeId}.json`; a.click(); URL.revokeObjectURL(url);
  }
  function exportTraining() {
    if (!layout.blueprint) return;
    const data = trainingExport(layout, viewRegion(layout, pan, zoom));
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `entrainement-${storeId}.json`; a.click(); URL.revokeObjectURL(url);
  }

  const saving = useRef(false);
  async function save(publish = false) {
    if (busy || saving.current || !ready || !online || recovery) return;
    saving.current = true; setBusy(true); setMessage('');
    try {
      // Always check live identity and revision before sending an offline draft.
      const identity = await sessionFetch('/api/users/me', { cache: 'no-store' });
      if (!identity.ok || (await identity.json()).id !== accountId) throw new Error(t('offline.signIn'));
      const latest = await sessionFetch('/api/stores/mine/layout', { cache: 'no-store' });
      if (!latest.ok) throw new Error(t('loadError'));
      if ((await latest.json()).revision !== revision) { setConflict(true); throw new Error(t('offline.conflict')); }
      let nextRevision = revision;
      if (dirty) {
        const res = await sessionFetch('/api/stores/mine/layout', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, layout }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { if (res.status === 409) setConflict(true); throw new Error(data.error || data.message || t('saveError')); }
        nextRevision = data.revision; setRevision(nextRevision); setSaved(JSON.stringify(layout));
      }
      if (publish) {
        const res = await sessionFetch('/api/stores/mine/layout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: nextRevision }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { if (res.status === 409) setConflict(true); throw new Error(data.error || data.message || t('saveError')); }
        setRevision(data.revision); setPublished(data.published);
      }
      setConflict(false); setMessage(t(publish ? 'published' : 'saved'));
    } catch (err) { setMessage(err instanceof TypeError ? t('offline.networkError') : err instanceof Error ? err.message : t('saveError')); }
    finally { saving.current = false; setBusy(false); }
  }

  async function createCommercialSpace() {
    if (!object || object.type !== 'stand' || object.linkedSpaceId || !newZone || busy || !online) return;
    setBusy(true); setMessage('');
    try {
      const res = await sessionFetch('/api/spaces', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ zoneId: newZone, name: object.name, surfaceArea: object.width * object.depth, agentCapacity: 2, allowedActivities: ['ANIMATION'], equipmentProvided: [], photos: [], dimensions: { widthM: object.width, depthM: object.depth, rotationDeg: object.rotation * 180 / Math.PI } }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || t('saveError'));
      setSpaces(old => [...old, data]); onSpacesUpdated?.(); patch({ linkedSpaceId: data.id }); setMessage(t('spaceCreated'));
    } catch (err) { setMessage(err instanceof TypeError ? t('offline.networkError') : err instanceof Error ? err.message : t('saveError')); }
    finally { setBusy(false); }
  }
  function duplicate() {
    const copies = layout.objects.filter(o => selection.includes(o.id) && !o.locked && !o.linkedSpaceId).map(o => ({ ...o, id: crypto.randomUUID(), x: o.x + 0.5, z: o.z + 0.5 }));
    edit({ ...layout, objects: [...layout.objects, ...copies] }); setSelection(copies.map(o => o.id));
  }
  async function remove() {
    const ids = selection;
    if (!ids.length || !await confirm({ title: t('confirm.deleteTitle'), body: t('confirm.deleteBody'), confirmLabel: t('confirm.deleteAction'), destructive: true })) return;
    const current = liveLayout.current;
    edit({ ...current, objects: current.objects.filter(o => !ids.includes(o.id) || o.locked) }); setSelection([]);
  }
  function keyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { setSelection([]); setTool('select'); setPoints([]); setPropertiesOpen(false); setToolsOpen(false); svgRef.current?.focus(); return; }
    if ((e.target as HTMLElement).closest('input,textarea,select,button')) return;
    const modifier = e.metaKey || e.ctrlKey;
    if (modifier && e.key.toLowerCase() === 'z') { e.preventDefault(); setHistory(h => e.shiftKey ? redo(h) : undo(h)); }
    else if (modifier && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); }
    else if (modifier && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); void remove(); }
    else if (object && !modifier && !e.altKey && e.key.toLowerCase() === 'r') { e.preventDefault(); turnSelection(e.shiftKey ? -90 : 90); }
    else if (object && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault(); const step = e.shiftKey ? 1 : 0.25;
      edit({ ...layout, objects: layout.objects.map(o => selection.includes(o.id) && !o.locked ? { ...o, x: o.x + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0), z: o.z + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0) } : o) });
    }
  }
  function coords(e: React.PointerEvent<SVGSVGElement> | React.DragEvent<SVGSVGElement>, raw = false) {
    const svg = svgRef.current!; const matrix = svg.getScreenCTM();
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix!.inverse());
    return { x: snap && !raw ? Math.round(point.x * 4) / 4 : point.x, z: snap && !raw ? Math.round(point.y * 4) / 4 : point.y };
  }
  function finishPolygon() {
    if (points.length < 3 || !['zone', 'aisle', 'restricted'].includes(tool)) return;
    const minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x));
    const minZ = Math.min(...points.map(p => p.z)), maxZ = Math.max(...points.map(p => p.z));
    if (maxX - minX < 0.1 || maxZ - minZ < 0.1) return;
    const x = (minX + maxX) / 2, z = (minZ + maxZ) / 2;
    const item = { ...makeObject(tool as LayoutObject['type'], crypto.randomUUID(), t(`types.${tool}`), x, z), width: maxX - minX, depth: maxZ - minZ, polygon: points.map(p => ({ x: p.x - x, z: p.z - z })) };
    edit({ ...layout, objects: [...layout.objects, item] }); setSelection([item.id]); setPropertiesOpen(true); setPoints([]); setTool('select');
  }
  function add(type: LayoutObject['type'], x = 0, z = 0) {
    if (preview || layout.objects.length >= 1000) return;
    const item = makeObject(type, crypto.randomUUID(), t(`types.${type}`), Math.min(layout.width / 2, Math.max(-layout.width / 2, x)), Math.min(layout.depth / 2, Math.max(-layout.depth / 2, z)));
    edit({ ...layout, objects: [...layout.objects, item] }); setSelection([item.id]); setPropertiesOpen(true); setTool('select');
  }
  function placeImported(plan: ImportedPlan) {
    try {
      if (preview) return;
      const current = { ...liveLayout.current, ...fitToPlan(liveLayout.current, plan.blueprint) };
      const additions = plan.blueprint.sourceSvg ? extractSvg(plan.blueprint.sourceSvg, current.width, current.depth).objects.map((item, index) => ({ ...item, id: `${plan.id}:${index}` })) : [];
      const next = layoutSchema.parse({ ...current, calibrated: false, blueprint: plan.blueprint, objects: [...current.objects, ...additions.filter(item => !current.objects.some(existing => existing.id === item.id))] });
      edit(next); setMode('2d'); setToolsOpen(false); setSelection([]); resetView();
      setMessage(t(plan.blueprint.sourceSvg ? 'svgReview' : 'imports.placed', { name: plan.blueprint.name }));
    } catch { setMessage(t('fileError')); }
  }
  function dropReference(e: React.DragEvent) {
    if (preview) return false;
    const asset = importedPlans.find(plan => plan.id === e.dataTransfer.getData(PLAN_ASSET_DRAG_TYPE));
    if (!asset && !e.dataTransfer.files.length) return false;
    e.preventDefault(); e.stopPropagation();
    if (asset) placeImported(asset);
    else void upload(e.dataTransfer.files[0], true);
    return true;
  }
  function rememberImport(blueprint: NonNullable<StoreLayout['blueprint']>, place: boolean) {
    const parsed = blueprintSchema.safeParse(blueprint);
    if (!parsed.success) { setMessage(t('fileError')); return; }
    const plan = importedPlans.find(item => item.blueprint.name === blueprint.name && item.blueprint.data === blueprint.data) ?? { id: crypto.randomUUID(), blueprint };
    setImportedPlans(plans => plans.some(item => item.blueprint.name === blueprint.name && item.blueprint.data === blueprint.data) ? plans : [...plans, plan]);
    setUploadProgress(100);
    if (place) placeImported(plan);
    else setMessage(t('imports.added', { name: blueprint.name }));
  }
  async function changePdfPage(plan: ImportedPlan, page: number) {
    if (!plan.blueprint.sourcePdf || busy) return;
    setBusy(true);
    try {
      const raw = atob(plan.blueprint.sourcePdf.split(',')[1]);
      const rendered = await renderPdf(Uint8Array.from(raw, char => char.charCodeAt(0)), page);
      setImportedPlans(plans => plans.map(item => item.id === plan.id ? { ...item, blueprint: { ...item.blueprint, ...rendered, page } } : item));
    } catch { setMessage(t('fileError')); } finally { setBusy(false); }
  }
  async function upload(file?: File, place = false) {
    if (!file) return;
    setMode('2d');
    setMessage(''); setUploadProgress(0);
    if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'image/svg+xml'].includes(file.type) || file.size > 3_000_000) { setMessage(t('fileError')); return; }
    if (file.type === 'application/pdf') {
      setBusy(true);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') throw new Error();
        setUploadProgress(30);
        const rendered = await renderPdf(bytes, 1);
        const reader = new FileReader();
        reader.readAsDataURL(file);
        const sourcePdf = await new Promise<string>((resolve, reject) => { reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; });
        const next = { ...layout, calibrated: false, blueprint: { name: file.name, sourceFormat: 'pdf' as const, sourcePdf, page: 1, ...rendered } };
        const parsed = layoutSchema.safeParse(next); if (!parsed.success) throw new Error(); rememberImport(parsed.data.blueprint!, place);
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
        const next = { ...layout, calibrated: false, blueprint: { name: file.name, sourceFormat: 'svg' as const, sourceSvg, data: canvas.toDataURL('image/png'), pixelWidth: canvas.width, pixelHeight: canvas.height } };
        const parsed = layoutSchema.safeParse(next); if (!parsed.success) throw new Error(); rememberImport(parsed.data.blueprint!, place);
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
        rememberImport({ name: file.name, sourceFormat: 'image', data: String(reader.result), pixelWidth: image.width, pixelHeight: image.height }, place);
      };
      image.onerror = () => setMessage(t('fileError')); image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  if (!ready) return <Card className="p-6" role="status">{message || t('loading')}</Card>;
  return <section className={`twin-editor ${initialOffline ? 'studio-offline' : ''}`} onKeyDown={keyDown} tabIndex={0} aria-label={t('title')}>
    <StudioHeader route={headerRoute}>
      <div className="studio-brand"><Logo markOnly /><span>ThirdEye<small>{t('studio.name')}</small></span></div>
      <div className="studio-store"><span className="studio-store-icon"><Building2 /></span><span>{storeName ?? initialOffline?.name ?? t('store')}</span><span className="studio-breadcrumb">/</span><h1>{t('studio.name')}</h1></div>
      <h2 className="sr-only">{t('title')}</h2>
      <div className="studio-header-actions">
        <Button variant="ghost" className="studio-save" disabled={!online || busy || !dirty || !!recovery || conflict} onClick={() => void save()} title={t('save')} aria-label={t(initialOffline ? 'offline.sync' : 'save')}><CloudCheck /><span>{t(dirty ? 'unsaved' : 'saved')}</span></Button>
        <div className="studio-history"><Button variant="ghost" size="icon" aria-label={t('undo')} title={t('undo')} disabled={!history.past.length} onClick={() => setHistory(undo)}><Undo2 /></Button><Button variant="ghost" size="icon" aria-label={t('redo')} title={t('redo')} disabled={!history.future.length} onClick={() => setHistory(redo)}><Redo2 /></Button></div>
        <Button className="studio-publish" disabled={!online || !!recovery || conflict || busy} onClick={() => checklistRef.current?.showModal()} title={blocking ? t('checklist.blocked') : undefined} data-blocking={blocking}><CloudUpload />{t('publish')}</Button>
        <details className="studio-menu"><summary aria-label={t('studio.menu')}><Settings2 /><span className="sr-only">{t('studio.menu')}</span></summary><div>
          {onManageSpaces ? <Button variant="ghost" onClick={onManageSpaces}><FolderOpen />{t('manageSpaces')}</Button> : <Button asChild variant="ghost"><Link href="/app/espaces?view=inventory"><FolderOpen />{t('manageSpaces')}</Link></Button>}
          <Button className="studio-menu-history" variant="ghost" disabled={!history.past.length} onClick={() => setHistory(undo)}><Undo2 />{t('undo')}</Button><Button className="studio-menu-history" variant="ghost" disabled={!history.future.length} onClick={() => setHistory(redo)}><Redo2 />{t('redo')}</Button>
          <Button variant="ghost" onClick={() => setPreview(!preview)}><Eye />{t(preview ? 'edit' : 'preview')}</Button>
          <Button variant="ghost" onClick={() => void save()} disabled={!online || busy || !dirty || !!recovery || conflict}><CloudCheck />{t(initialOffline ? 'offline.sync' : 'save')}</Button>
          <Button asChild variant="ghost"><Link href="/offline/plans"><FolderOpen />{t('offline.title')}</Link></Button>
          <Button variant="ghost" onClick={exportDraft}><Upload />{t('offline.export')}</Button>
          <Button variant="ghost" disabled={!layout.blueprint} onClick={exportTraining}><Upload />{t('analysis.exportTraining')}</Button>
          <Button variant="ghost" onClick={async () => { if (await confirm({ title: t('confirm.resetTitle'), body: t('confirm.resetBody'), confirmLabel: t('confirm.resetAction'), destructive: true })) { edit(emptyLayout()); setSelection([]); } }}>{t('empty')}</Button>
        </div></details>
      </div>
    </StudioHeader>
    <div className="studio-notices">
    {conflict && <Card className="space-y-3 p-3"><p>{t('offline.conflict')}</p><Button variant="outline" onClick={async () => { if (await confirm({ title: t('confirm.replaceTitle'), body: t('confirm.replaceBody'), confirmLabel: t('confirm.replaceAction'), destructive: true })) { void import('@/lib/layouts/offline').then(({ removeSnapshot }) => removeSnapshot(storageKey)).then(() => { router.push('/app/espaces/atelier'); router.refresh(); }).catch(() => setMessage(t('offline.storageError'))); } }}>{t('offline.loadServer')}</Button></Card>}
    {message && <p role="status" className="rounded-md bg-muted p-3">{message}</p>}
    {recovery && <Card className="p-3 flex flex-wrap items-center gap-3"><p>{t('recovery')}</p><Button onClick={() => { edit(recovery.layout); setRevision(recovery.revision); setSaved(recovery.saved); setRecovery(null); }}>{t('restore')}</Button><Button variant="outline" onClick={() => setRecovery(null)}>{t('dismiss')}</Button></Card>}

    </div>
    <div className={`twin-workspace ${preview ? 'twin-preview' : ''}`}>
      {!preview && <Card className={`twin-tools ${toolsOpen ? 'is-open' : ''}`} aria-label={t('studio.tools')}>
        <div className="studio-panel-heading"><h2>{t('studio.tools')}</h2><Button variant="ghost" size="icon" className="studio-panel-close" aria-label={t('studio.close')} onClick={() => setToolsOpen(false)}><X /></Button></div>
        <div className="studio-tool-cards" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void upload(e.dataTransfer.files[0]); }}>
          <input ref={uploadRef} id="twin-upload" type="file" className="sr-only" tabIndex={-1} aria-label={t('import')} accept="image/png,image/jpeg,image/webp,application/pdf,image/svg+xml" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; void upload(file); }} />
          <button className="studio-tool-card studio-import" onClick={() => uploadRef.current?.click()}><span className="studio-tool-icon"><Upload /></span><span><strong>{t('import')}</strong><small>{t('studio.formats')}</small></span></button>
          <button className="studio-tool-card" aria-pressed={tool === 'zone'} onClick={() => activateTool('zone')}><span className="studio-tool-icon"><SquareDashed /></span><span><strong>{t('studio.createZone')}</strong><small>{t('studio.zoneHint')}</small></span></button>
          <button className="studio-tool-card" aria-pressed={tool === 'stand'} onClick={() => activateTool('stand')}><span className="studio-tool-icon"><Store /></span><span><strong>{t('studio.addStand')}</strong><small>{t('studio.standHint')}</small></span></button>
        </div>
        <ImportedPlans plans={importedPlans} busy={busy} activeData={layout.blueprint?.data} onPlace={placeImported} onPdfPage={changePdfPage} onRename={(id, name) => { const next = renameImport(importedPlans, layout, id, name); setImportedPlans(next.plans); if (next.layout !== layout) edit(next.layout); }} onRemove={id => { const next = removeImport(importedPlans, layout, id); setImportedPlans(next.plans); if (next.layout !== layout) edit(next.layout); }} />
        <PlanAnalysisPanel hasBlueprint={!!layout.blueprint} busy={busy || preview} suggestions={visibleSuggestions} onAnalyse={() => void analyse()} onSuggest={suggest} onPlace={placeSuggestion} />
        {uploadProgress > 0 && uploadProgress < 100 && <progress value={uploadProgress} max={100} aria-label={t('import')} className="w-full" />}
        <details className="studio-disclosure studio-display"><summary>{t('studio.display')}<ChevronDown /></summary><div>
          <StudioToggle icon={<Grid2X2 />} label={t('studio.grid')} checked={grid} onChange={setGrid} />
          <StudioToggle icon={<Magnet />} label={t('studio.snapping')} checked={snap} onChange={setSnap} />
          <StudioToggle icon={<Ruler />} label={t('studio.measurements')} checked={measurements} onChange={setMeasurements} />
          <StudioToggle icon={<Tags />} label={t('studio.labels')} checked={labels} onChange={setLabels} />
        </div></details>
        <details className="studio-disclosure" open={tool !== 'select' && tool !== 'stand' && tool !== 'zone'}><summary>{t('offline.tools')}<ChevronDown /></summary><div className="space-y-3">
          <Label htmlFor="twin-tool">{t('tool')}</Label><select id="twin-tool" className="studio-select" value={tool} onChange={e => { setTool(e.target.value as typeof tool); setPoints([]); setHandTool(false); }}><option value="select">{t('select')}</option><option value="measure">{t('measure')}</option>{objectTypes.map(type => <option key={type} value={type}>{t(`types.${type}`)}</option>)}</select>
        </div></details>
        <details className="studio-disclosure studio-library" open><summary><Plus />{t('library.title')}<ChevronDown /></summary><div className="space-y-3">
          <ObjectLibrary onPlace={type => { add(type, pan.x, pan.z); setToolsOpen(false); }} />
        </div></details>
        {['zone', 'aisle', 'restricted'].includes(tool) && <div><label className="min-h-11 flex gap-2 items-center"><input type="checkbox" checked={polygonMode} onChange={e => { setPolygonMode(e.target.checked); setPoints([]); }} />{t('polygon')}</label>{polygonMode && <Button variant="outline" disabled={points.length < 3} onClick={finishPolygon}>{t('finishPolygon')}</Button>}</div>}
      </Card>}
      <div className={`twin-stage ${grid ? 'has-grid' : ''}`} onDragOver={e => { if (!preview && (e.dataTransfer.types.includes(PLAN_ASSET_DRAG_TYPE) || e.dataTransfer.types.includes('Files'))) e.preventDefault(); }} onDrop={dropReference}>
        <div className="studio-canvas-toolbar">
          <div className="studio-segments" aria-label={t('studio.views')}>{(['2d', '3d', 'split'] as const).map(view => <Button key={view} disabled={!online && view !== '2d'} aria-label={t(view)} aria-pressed={mode === view} variant="ghost" onClick={() => setMode(view)}>{t(`studio.${view}`)}</Button>)}</div>
          <div className="studio-zoom"><Button variant="ghost" size="icon" aria-label={t('zoomOut')} onClick={() => setZoom(n => Math.max(0.5, n / 1.25))}><Minus /></Button><output aria-label={t('studio.zoom')}>{Math.round(zoom * 100)}%</output><Button variant="ghost" size="icon" aria-label={t('zoomIn')} onClick={() => setZoom(n => Math.min(8, n * 1.25))}><Plus /></Button></div>
          <Button className="studio-fit" variant="outline" onClick={resetView} aria-label={t('studio.fit')}><Maximize /><span>{t('studio.fit')}</span></Button>
          <Button className="studio-reset" variant="outline" onClick={resetView} aria-label={t('resetView')}><RotateCcw /><span>{t('studio.reset')}</span></Button>
        </div>
        {mode !== '2d' && <div className="studio-camera"><Label htmlFor="studio-camera">{t('studio.camera')}</Label><select id="studio-camera" className="studio-select" value={preset} onChange={e => { setPreset(e.target.value as typeof preset); setCameraRequest(n => n + 1); }}>{(['iso', 'top', 'front', 'side', 'focus'] as const).map(view => <option key={view} value={view} disabled={view === 'focus' && !selection.length}>{t(view)}</option>)}</select></div>}
        <div className={`twin-views ${mode === 'split' ? 'twin-split' : ''}`}>
          {mode !== '3d' && <svg ref={svgRef} tabIndex={0} role="img" aria-label={t('plan')} viewBox={`${pan.x - (layout.width + 4) / zoom / 2} ${pan.z - (layout.depth + 4) / zoom / 2} ${(layout.width + 4) / zoom} ${(layout.depth + 4) / zoom}`} className={`twin-plan ${handTool ? 'is-panning' : tool === 'select' ? 'is-selecting' : 'is-drawing'}`} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (preview) return; if (dropReference(e)) return; const type = e.dataTransfer.getData('application/x-thirdeye-object'); if (objectTypes.includes(type as LayoutObject['type'])) { const p = coords(e); add(type as LayoutObject['type'], p.x, p.z); } }}
            onPointerDown={e => {
              // Keep pointer gestures on the canvas: the browser otherwise focuses the SVG handle after this handler.
              e.preventDefault();
              e.currentTarget.focus({ preventScroll: true });
              if (handTool || e.altKey || e.button === 1) { panning.current = { clientX: e.clientX, clientY: e.clientY, ...pan }; e.currentTarget.setPointerCapture(e.pointerId); return; }
              if (preview) return;
              const p = coords(e);
              if (polygonMode && ['zone', 'aisle', 'restricted'].includes(tool)) { setPoints(old => [...old, p].slice(0, 100)); return; }
              if (tool === 'measure') { setPoints(old => old.length >= 2 ? [p] : [...old, p]); return; }
              if (tool !== 'select') { setPoints([p]); drag.current = { startX: p.x, startZ: p.z, original: layout, ids: [] }; e.currentTarget.setPointerCapture(e.pointerId); return; }
              const id = (e.target as Element).closest('[data-object]')?.getAttribute('data-object');
              if (!id) { setSelection([]); setPropertiesOpen(false); return; }
              const ids = e.shiftKey ? [...new Set([...selection, id])] : selection.includes(id) ? selection : [id]; setSelection(ids); setPropertiesOpen(true); setToolsOpen(false);
              const handle = (e.target as Element).closest('[data-resize]');
              resize.current = handle ? { id, sx: Number(handle.getAttribute('data-sx')), sz: Number(handle.getAttribute('data-sz')) } : null;
              rotating.current = (e.target as Element).closest('[data-rotate]') ? id : null;
              drag.current = { startX: p.x, startZ: p.z, original: layout, ids }; e.currentTarget.setPointerCapture(e.pointerId);
            }} onPointerMove={e => {
              if (panning.current) { const p = panning.current; const rect = e.currentTarget.getBoundingClientRect(); const units = Math.max((layout.width + 4) / zoom / rect.width, (layout.depth + 4) / zoom / rect.height); setPan({ x: p.x - (e.clientX - p.clientX) * units, z: p.z - (e.clientY - p.clientY) * units }); return; }
              const d = drag.current; if (!d) return; const p = coords(e);
              if (rotating.current) {
                const original = d.original.objects.find(o => o.id === rotating.current)!;
                // Snap to 15° steps; Shift turns freely.
                const rotation = rotationToward(original, coords(e, true), e.shiftKey ? 0 : 15);
                if (rotation !== null) setHistory(h => ({ ...h, present: { ...d.original, objects: d.original.objects.map(o => o.id === original.id ? { ...o, rotation } : o) } }));
                return;
              }
              if (resize.current) {
                const handle = resize.current, original = d.original.objects.find(o => o.id === handle.id)!;
                const dx = p.x - d.startX, dz = p.z - d.startZ, c = Math.cos(original.rotation), sn = Math.sin(original.rotation);
                const width = Math.min(200, Math.max(0.1, original.width + handle.sx * (dx * c - dz * sn)));
                const depth = Math.min(200, Math.max(0.1, original.depth + handle.sz * (dx * sn + dz * c)));
                const shiftX = handle.sx * (width - original.width) / 2, shiftZ = handle.sz * (depth - original.depth) / 2;
                setHistory(h => ({ ...h, present: { ...d.original, objects: d.original.objects.map(o => o.id === original.id ? { ...o, width, depth, x: original.x + shiftX * c + shiftZ * sn, z: original.z - shiftX * sn + shiftZ * c } : o) } })); return;
              }
              if (!d.ids.length) { setPoints([{ x: d.startX, z: d.startZ }, p]); return; }
              setHistory(h => ({ ...h, present: { ...d.original, objects: d.original.objects.map(o => d.ids.includes(o.id) && !o.locked ? { ...o, x: o.x + p.x - d.startX, z: o.z + p.z - d.startZ } : o) } }));
            }} onPointerCancel={() => { const d = drag.current; if (d) setHistory(h => ({ ...h, present: d.original })); drag.current = null; resize.current = null; rotating.current = null; panning.current = null; setPoints([]); }} onPointerUp={e => {
              if (panning.current) { panning.current = null; return; }
              const d = drag.current; drag.current = null; resize.current = null; rotating.current = null; if (!d) return;
              if (d.ids.length) { setHistory(h => ({ past: [...h.past.slice(-49), d.original], present: h.present, future: [] })); return; }
              const p = coords(e); const dx = p.x - d.startX, dz = p.z - d.startZ;
              if (tool !== 'select' && tool !== 'measure') {
                if (Math.hypot(dx, dz) < 0.1) { setPoints([]); return; }
                const item = makeObject(tool, crypto.randomUUID(), t(`types.${tool}`), (p.x + d.startX) / 2, (p.z + d.startZ) / 2);
                if (tool === 'wall') { item.width = Math.max(0.1, Math.hypot(dx, dz)); item.rotation = -Math.atan2(dz, dx); item.height = layout.height; }
                else { item.width = Math.max(0.1, Math.abs(dx)); item.depth = Math.max(0.1, Math.abs(dz)); }
                edit({ ...layout, objects: [...layout.objects, item] }); setSelection([item.id]); setPropertiesOpen(true); setTool('select');
              }
              setPoints([]);
            }}>
            <defs><pattern id="twin-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M 1 0 L 0 0 0 1" fill="none" className="stroke-border" strokeWidth="0.025" /></pattern></defs>
            <rect x={-layout.width / 2} y={-layout.depth / 2} width={layout.width} height={layout.depth} fill={grid ? "url(#twin-grid)" : "none"} className="stroke-input" strokeWidth="0.06" />
            {measurements && <g className="studio-dimension-lines" aria-hidden="true">
              <path d={`M ${-layout.width / 2} ${layout.depth / 2 + 0.7} h ${layout.width} M ${-layout.width / 2} ${layout.depth / 2 + 0.45} v 0.5 M ${layout.width / 2} ${layout.depth / 2 + 0.45} v 0.5 M ${layout.width / 2 + 0.7} ${-layout.depth / 2} v ${layout.depth}`} fill="none" className="stroke-muted-foreground" strokeWidth="0.04" />
              <text x="0" y={layout.depth / 2 + 1.2} textAnchor="middle" fontSize={11 * canvasScale} className="fill-muted-foreground">{formatLength(layout.width)} {layout.displayUnits}</text>
              <text x={layout.width / 2 + 1} y="0" textAnchor="middle" fontSize="0.4" transform={`rotate(-90 ${layout.width / 2 + 1} 0)`} className="fill-muted-foreground">{formatLength(layout.depth)} {layout.displayUnits}</text>
            </g>}
            {layout.blueprint && !preview && <image href={layout.blueprint.data} x={-layout.width / 2} y={-layout.depth / 2} width={layout.width} height={layout.depth} opacity="0.65" preserveAspectRatio="none" />}
            {layout.objects.filter(o => o.visible && (!preview || o.visibility === 'company' && o.type !== 'restricted')).map(o => <g key={o.id} data-object={o.id} transform={`translate(${o.x} ${o.z}) rotate(${-o.rotation * 180 / Math.PI})`} className="cursor-move">{o.polygon ? <polygon points={o.polygon.map(p => `${p.x},${p.z}`).join(' ')} className={selection.includes(o.id) ? 'fill-primary/30 stroke-primary' : 'fill-muted/70 stroke-foreground'} strokeWidth="0.07" /> : <rect x={-o.width / 2} y={-o.depth / 2} width={o.width} height={o.depth} className={selection.includes(o.id) ? 'fill-primary/30 stroke-primary' : 'fill-muted/70 stroke-foreground'} strokeWidth="0.07" strokeDasharray={o.provenance === 'detected' ? '0.2 0.1' : undefined} />}{labels && <g className="pointer-events-none">
                <rect x={-(Math.min(o.name.length, 18) * 6 + 18) * canvasScale / 2} y={-18 * canvasScale} width={(Math.min(o.name.length, 18) * 6 + 18) * canvasScale} height={38 * canvasScale} rx={5 * canvasScale} className={selection.includes(o.id) ? 'fill-primary stroke-primary' : 'fill-card/95 stroke-input'} strokeWidth={canvasScale} />
                <text fontSize={11 * canvasScale} textAnchor="middle" className={selection.includes(o.id) ? 'fill-primary-foreground' : 'fill-foreground'}>{o.name.length > 18 ? `${o.name.slice(0, 17)}…` : o.name}</text>
                <text y={13 * canvasScale} fontSize={9 * canvasScale} textAnchor="middle" className={selection.includes(o.id) ? 'fill-primary-foreground' : 'fill-muted-foreground'}>{formatArea(o.width * o.depth)} {layout.displayUnits}²</text>
              </g>}

              {selection.includes(o.id) && !o.locked && !o.polygon && !preview && <g data-rotate="true" className="studio-rotate-handle" role="button" tabIndex={0} aria-label={t('studio.rotate')} aria-keyshortcuts="R" onKeyDown={e => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault(); e.stopPropagation();
                const step = e.shiftKey ? 1 : 15;
                edit({ ...layout, objects: layout.objects.map(item => item.id === o.id ? { ...item, rotation: normalizeRotation(item.rotation + (e.key === 'ArrowLeft' ? step : -step) * Math.PI / 180) } : item) });
              }}><line x1={0} y1={-o.depth / 2} x2={0} y2={-o.depth / 2 - 28 * canvasScale} stroke="var(--primary)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" pointerEvents="none" /><circle cx={0} cy={-o.depth / 2 - 28 * canvasScale} r={22 * canvasScale} fill="transparent" fillOpacity={0} stroke="none" pointerEvents="all" /><circle cx={0} cy={-o.depth / 2 - 28 * canvasScale} r={6 * canvasScale} fill="var(--primary)" stroke="var(--surface)" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" /><circle className="studio-handle-focus-ring" cx={0} cy={-o.depth / 2 - 28 * canvasScale} r={10 * canvasScale} fill="none" stroke="var(--ring)" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" /></g>}
              {selection.includes(o.id) && !o.locked && !o.polygon && !preview && ([-1, 1] as const).flatMap(sx => ([-1, 1] as const).map(sz => <g key={`${sx}:${sz}`} data-resize="true" data-sx={sx} data-sz={sz} className="studio-resize-handle" role="button" tabIndex={0} aria-label={t('studio.resize')} onKeyDown={e => {
                if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
                e.preventDefault(); e.stopPropagation();
                const step = e.shiftKey ? 1 : 0.25;
                patch({ width: Math.min(200, Math.max(0.1, o.width + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0))), depth: Math.min(200, Math.max(0.1, o.depth + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0))) });
              }}><circle cx={sx * o.width / 2} cy={sz * o.depth / 2} r={22 * canvasScale} fill="transparent" fillOpacity={0} stroke="none" pointerEvents="all" /><circle cx={sx * o.width / 2} cy={sz * o.depth / 2} r={4 * canvasScale} fill="var(--surface)" stroke="var(--primary)" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" /><circle className="studio-handle-focus-ring" cx={sx * o.width / 2} cy={sz * o.depth / 2} r={8 * canvasScale} fill="none" stroke="var(--ring)" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" /></g>))}
              </g>)}
            {polygonMode && points.length > 1 && <polyline points={points.map(p => `${p.x},${p.z}`).join(' ')} className="fill-primary/20 stroke-primary" strokeWidth="0.1" />}
            {points.length === 2 && <line x1={points[0].x} y1={points[0].z} x2={points[1].x} y2={points[1].z} className="stroke-primary" strokeWidth="0.1" />}
            {!preview && visibleSuggestions.map((s, i) => <g key={s.id} data-suggestion={i + 1} transform={`translate(${s.x} ${s.z}) rotate(${-s.rotation * 180 / Math.PI})`} pointerEvents="none">
              <rect x={-s.width / 2} y={-s.depth / 2} width={s.width} height={s.depth} className="fill-primary/10 stroke-primary" strokeWidth={2 * canvasScale} strokeDasharray={`${8 * canvasScale} ${5 * canvasScale}`} />
              <text fontSize={14 * canvasScale} textAnchor="middle" dominantBaseline="central" className="fill-primary">{i + 1}</text>
            </g>)}
          </svg>}
          {mode !== '2d' && <div className="twin-scene relative h-full min-h-0 overflow-hidden rounded-md border border-input"><Canvas onDropObject={preview ? undefined : (type, x, z) => add(type, x, z)} key={preview ? 'preview' : 'editor'} plan={toFloorPlan(layout)} layout={preview ? { ...layout, objects: layout.objects.filter(o => o.visibility === 'company' && o.type !== 'restricted') } : layout} stands={[]} selectedStandId={selection[0] ?? null} onSelectStand={id => select(id)} drawMode={false} onPlaceStand={() => {}} cameraPreset={preset} cameraRequest={cameraRequest} /></div>}
        </div>

        <div className="studio-mobile-zoom"><Button variant="outline" size="icon" aria-label={t('zoomIn')} onClick={() => setZoom(n => Math.min(8, n * 1.25))}><Plus /></Button><Button variant="outline" size="icon" aria-label={t('zoomOut')} onClick={() => setZoom(n => Math.max(0.5, n / 1.25))}><Minus /></Button></div>
        <div className="studio-compass" aria-label={t('studio.north')}><span>{t('studio.northShort')}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 7 19-7-5-7 5Z" fill="currentColor" /></svg></div>
        {!preview && <div className="studio-canvas-tools"><Button variant="outline" aria-pressed={!handTool && tool === 'select'} onClick={() => { setHandTool(false); setTool('select'); }}><MousePointer2 /><span className="sr-only">{t('select')}</span></Button><Button variant="outline" aria-pressed={handTool} onClick={() => setHandTool(!handTool)}><Hand /><span className="sr-only">{t('studio.pan')}</span></Button><Button className="studio-mobile-tools" variant="outline" aria-expanded={toolsOpen} onClick={() => { setToolsOpen(!toolsOpen); setPropertiesOpen(false); }}><SlidersHorizontal />{t('studio.toolsShort')}</Button></div>}
        {!preview && <Button className="studio-add-stand" onClick={() => activateTool('stand')}><Plus />{t('studio.addStand')}</Button>}
        {!preview && tool === 'select' && !layout.blueprint && layout.objects.length === 0 && <div className="studio-empty"><SquareDashed /><h3>{t('studio.emptyTitle')}</h3><p>{t('studio.emptyHint')}</p><Button variant="outline" onClick={() => uploadRef.current?.click()}><Upload />{t('import')}</Button></div>}
        <div className="studio-canvas-status"><span>{preview ? t('preview') : t('studio.activeTool', { tool: handTool ? t('studio.pan') : tool === 'select' ? t('select') : tool === 'measure' ? t('measure') : t(`types.${tool}`) })}</span><span>{t('studio.objectCount', { count: layout.objects.length })}</span><details className="studio-shortcuts"><summary>{t('studio.help')}</summary><p>{t('shortcuts')}</p></details></div>
      </div>
      {!preview && <Card className={`twin-properties ${propertiesOpen ? 'is-open' : ''} ${object ? 'has-selection' : ''} ${sheetExpanded ? 'is-expanded' : ''}`} aria-label={t('offline.properties')}>
        <button className="studio-sheet-handle" aria-label={t(sheetExpanded ? 'studio.collapse' : 'studio.expand')} aria-expanded={sheetExpanded} onClick={() => setSheetExpanded(!sheetExpanded)}><span /></button>
        <div className="studio-panel-heading"><h2><Store />{object ? t('studio.selected') : t('studio.planProperties')}</h2><Button variant="ghost" size="icon" aria-label={t('studio.close')} onClick={() => { setPropertiesOpen(false); setSelection([]); }}><X /></Button></div>
        {object && <>
          <div className="studio-selection-preview" aria-hidden="true">{linkedSpace?.photos?.[0] ? <NextImage src={linkedSpace.photos[0]} alt="" fill unoptimized className="object-cover" /> : <ObjectPreview type={object.type} size={object} />}<span>{t(`types.${object.type}`)}</span></div>
          <div className="studio-selection-title"><h3>{object.name}</h3><p>{t(`types.${object.type}`)} · {formatArea(object.width * object.depth)} {layout.displayUnits}²</p></div>
          <div className="studio-inspector-tabs"><button aria-pressed={inspectorTab === 'properties'} onClick={() => setInspectorTab('properties')}>{t('studio.properties')}</button><button aria-pressed={inspectorTab === 'style'} onClick={() => setInspectorTab('style')}>{t('studio.style')}</button></div>
          <div hidden={inspectorTab !== 'properties'} className="studio-object-properties">
            <div><Label htmlFor="object-name">{t('name')}</Label><Input id="object-name" value={object.name} disabled={object.locked} onChange={e => patch({ name: e.target.value })} /></div>
            <div><Label htmlFor="object-type">{t('analysis.type')}</Label><select id="object-type" className="min-h-11 w-full border border-input rounded-sm bg-card" value={object.type} disabled={object.locked || !!object.linkedSpaceId} onChange={e => { const type = e.target.value as LayoutObject['type']; patch({ type, ...(type === 'restricted' ? { visibility: 'owner' as const } : {}) }); }}>{(object.polygon ? (['zone', 'aisle', 'restricted'] as const) : objectTypes).map(type => <option key={type} value={type}>{t(`types.${type}`)}</option>)}</select></div>
            <div className="studio-object-fields">
          {(['width', 'depth'] as const).map(field => <div key={field}><Label htmlFor={`object-${field}`}><span className="studio-dimension-label-full">{t('metricLabel', { label: t(field), unit: layout.displayUnits })}</span><span className="studio-dimension-label-short" aria-hidden="true">{t(field)}</span></Label><DimensionInput id={`object-${field}`} step="0.25" min={0.1 / unitFactor} max={200 / unitFactor} disabled={object.locked} value={shown(object[field])} onValueChange={value => { const n = value * unitFactor; if (Number.isFinite(n)) patch({ [field]: n, ...(object.polygon && (field === 'width' || field === 'depth') && object[field] > 0 ? { polygon: object.polygon.map(p => ({ ...p, [field === 'width' ? 'x' : 'z']: p[field === 'width' ? 'x' : 'z'] * n / object[field] })) } : {}) }); }} /></div>)}

            </div>
            <div className="studio-surface"><span>{t('studio.surface')}</span><output>{formatArea(object.width * object.depth)} {layout.displayUnits}²</output></div>
          {linkedSpace && <dl className="studio-linked-info"><div><dt>{t('studio.state')}</dt><dd><span className={linkedSpace.status === 'ACTIVE' ? 'text-success' : 'text-muted-foreground'}>●</span>{t(`studio.states.${linkedSpace.status === 'ACTIVE' ? 'active' : linkedSpace.status === 'MAINTENANCE' ? 'maintenance' : 'inactive'}`)}</dd></div>{linkedSpace.zoneId && <div><dt>{t('zone')}</dt><dd><FolderOpen />{zones.find(zone => zone.id === linkedSpace.zoneId)?.name ?? t('unlinked')}</dd></div>}</dl>}
          {object.type === 'stand' && <details className="studio-disclosure studio-configure" open={!object.linkedSpaceId}><summary onClick={e => { if (window.matchMedia('(max-width: 1023px)').matches && !sheetExpanded) { e.preventDefault(); setSheetExpanded(true); e.currentTarget.parentElement?.setAttribute('open', ''); } }}><Settings2 />{t('studio.configure')}{standState && <span className="studio-commercial-badge" data-stand-status={standState}><span aria-hidden="true" className={standState === 'published' ? 'text-success' : 'text-muted-foreground'}>●</span><span className="sr-only">{t('commercial.label')} : </span>{t(`commercial.${standState}`)}</span>}<ChevronDown /></summary><div>{standState && <div className="studio-commercial" data-stand-status={standState}><p className="text-xs text-muted-foreground">{t(`commercial.${standState}Hint`)}</p>{linkedSpace && <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link href={`/app/espaces?view=inventory&space=${linkedSpace.id}`}>{t('commercial.viewSpace')}</Link></Button><Button asChild variant="outline"><Link href={`/app/espaces?view=inventory&offer=${linkedSpace.id}`}>{t(standState === 'noOffer' ? 'commercial.createOffer' : 'commercial.editOffer')}</Link></Button></div>}</div>}<Label htmlFor="linked-space">{t('linkedSpace')}</Label><select id="linked-space" disabled={object.locked} className="min-h-11 w-full border border-input rounded-sm bg-card" value={object.linkedSpaceId ?? ''} onChange={e => { const space = spaces.find(s => s.id === e.target.value); patch({ linkedSpaceId: e.target.value || undefined, ...(space ? { width: Math.sqrt(space.surfaceArea), depth: Math.sqrt(space.surfaceArea), name: space.name } : {}) }); }}><option value="">{t('unlinked')}</option>{spaces.filter(s => !layout.objects.some(o => o.id !== object.id && o.linkedSpaceId === s.id)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select><p className="text-xs text-muted-foreground">{t('linkHint')}</p>{!object.linkedSpaceId && <><Label htmlFor="new-space-zone">{t('zone')}</Label><select id="new-space-zone" className="min-h-11 w-full border border-input bg-card rounded-sm" value={newZone} onChange={e => setNewZone(e.target.value)}><option value="">{t('select')}</option>{zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select><Button disabled={!online || busy || !newZone || object.locked || object.width * object.depth > 500 || object.width < 0.5 || object.depth < 0.5} onClick={() => void createCommercialSpace()}>{t('createSpace')}</Button><p className="text-xs text-muted-foreground">{t('createSpaceHint')}</p></>}</div></details>}
          <details className="studio-disclosure studio-position"><summary>{t('studio.position')}<ChevronDown /></summary><div className="studio-object-fields">
          {(['x', 'z', 'height'] as const).map(field => <div key={field}><Label htmlFor={`object-${field}`}>{t('metricLabel', { label: t(field), unit: layout.displayUnits })}</Label><DimensionInput id={`object-${field}`} step="0.25" min={(field === 'height' ? 0.05 : -200) / unitFactor} max={(field === 'height' ? 30 : 200) / unitFactor} disabled={object.locked} value={shown(object[field])} onValueChange={value => { const n = value * unitFactor; if (Number.isFinite(n)) patch({ [field]: n }); }} /></div>)}
          <div><Label htmlFor="object-rotation">{t('rotation')}</Label><DimensionInput id="object-rotation" step="15" min={-360} max={360} disabled={object.locked} value={rotationDegrees(object.rotation)} onValueChange={value => patch({ rotation: fromDegrees(value) })} /></div>
          <Button id="object-rotate" variant="outline" className="studio-rotate-button" disabled={object.locked} aria-keyshortcuts="R" onClick={() => turnSelection(90)}><RotateCw />{t('studio.rotate90')}</Button></div></details>
          <label className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={object.locked} onChange={e => edit({ ...layout, objects: layout.objects.map(o => o.id === object.id ? { ...o, locked: e.target.checked } : o) })} />{t('locked')}</label>
          <label className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={object.visibility === 'company'} disabled={object.locked || object.type === 'restricted'} onChange={e => patch({ visibility: e.target.checked ? 'company' : 'owner' })} />{t('companyVisible')}</label>
          {object.provenance === 'detected' && <Button id="object-confirm" onClick={() => patch({ provenance: 'confirmed' })}>{t('confirmDetection')}</Button>}
          <Button variant="outline" disabled={object.locked || !layout.objects.some(o => o.type === 'wall' && o.id !== object.id)} onClick={() => {
            const walls = layout.objects.filter(o => o.type === 'wall' && o.id !== object.id);
            const candidates = walls.map(w => alignToWall(object, w)).sort((a, b) => Math.hypot(a.x - object.x, a.z - object.z) - Math.hypot(b.x - object.x, b.z - object.z));
            if (candidates[0]) patch({ x: candidates[0].x, z: candidates[0].z, rotation: candidates[0].rotation });
          }}>{t('alignWall')}</Button>

            <div className="studio-object-actions"><Button variant="outline" disabled={object.locked || !!object.linkedSpaceId} onClick={duplicate}><Copy />{t('duplicate')}</Button><Button variant="destructive" disabled={object.locked} onClick={remove}><Trash2 />{t('delete')}</Button></div>
          </div>
          <div hidden={inspectorTab !== 'style'} className="space-y-3 py-4">
          <Label htmlFor="object-material">{t('material')}</Label><select id="object-material" className="min-h-11 w-full border border-input bg-card rounded-sm" value={object.material ?? 'neutral'} disabled={object.locked} onChange={e => patch({ material: e.target.value as LayoutObject['material'] })}>{(['neutral', 'brand', 'metal', 'matte'] as const).map(m => <option key={m} value={m}>{t(`materials.${m}`)}</option>)}</select>

          </div>
        </>}
        <details className="studio-disclosure studio-plan-settings" open={!object}><summary><Ruler />{t('dimensions')}<ChevronDown /></summary><div className="space-y-3">
        <h3 className="font-semibold">{t('dimensions')}</h3><Label htmlFor="display-unit">{t('displayUnits')}</Label><select id="display-unit" className="min-h-11 w-full border border-input rounded-sm bg-card" value={layout.displayUnits} onChange={e => edit({ ...layout, displayUnits: e.target.value as StoreLayout['displayUnits'] })}>{(['m', 'cm', 'ft'] as const).map(u => <option key={u} value={u}>{t(`units.${u}`)}</option>)}</select>
        {(['width', 'depth', 'height', 'elevation'] as const).map(field => <div key={field}><Label htmlFor={`layout-${field}`}>{t('metricLabel', { label: t(field), unit: layout.displayUnits })}</Label><DimensionInput id={`layout-${field}`} min={(field === 'elevation' ? -100 : field === 'height' ? 3 : 10) / unitFactor} max={(field === 'height' ? 30 : field === 'elevation' ? 100 : 200) / unitFactor} value={shown(layout[field])} onValueChange={value => { const n = value * unitFactor; if (Number.isFinite(n)) edit({ ...layout, [field]: n, calibrated: false }); }} /></div>)}
        <label className="min-h-11 flex gap-2 items-center"><input id="layout-calibrated" type="checkbox" checked={layout.calibrated} onChange={e => edit({ ...layout, calibrated: e.target.checked })} />{t('calibrated')}</label>
        {points.length === 2 && tool === 'measure' && <div className="space-y-2"><p>{t('measured', { value: Math.hypot(points[1].x - points[0].x, points[1].z - points[0].z).toFixed(2) })}</p><Label htmlFor="real-distance">{t('metricLabel', { label: t('knownDistance'), unit: layout.displayUnits })}</Label><Input id="real-distance" type="number" min="0.01" value={distance} onChange={e => setDistance(e.target.value)} /><Button onClick={() => {
          try { const ratio = calibrateDistance(Math.hypot(points[1].x - points[0].x, points[1].z - points[0].z), Number(distance) * unitFactor); const next = { ...layout, width: layout.width * ratio, depth: layout.depth * ratio, calibrated: true, objects: layout.objects.map(o => ({ ...o, x: o.x * ratio, z: o.z * ratio, width: o.width * ratio, depth: o.depth * ratio })) }; const parsed = layoutSchema.safeParse(next); if (!parsed.success) throw new Error(); edit(parsed.data); setPoints([]); } catch { setMessage(t('scaleError')); }
        }}>{t('applyScale')}</Button></div>}

        </div></details>
        {issues.length > 0 && <PublishChecklist issues={issues} objects={layout.objects} onFocus={focusIssue} onConfirmDetected={confirmDetected} compact />}

      </Card>}
      {!preview && <Button variant="outline" className="studio-mobile-properties" onClick={() => { setPropertiesOpen(!propertiesOpen); setToolsOpen(false); }}><Settings2 />{t('studio.properties')}</Button>}
    </div>
    {confirmDialog}
    <dialog ref={checklistRef} onKeyDown={e => e.stopPropagation()} className="studio-checklist-dialog m-auto w-[min(95vw,560px)] max-h-[90dvh] overflow-y-auto rounded-lg border border-input bg-card p-5 text-foreground backdrop:bg-background/80" aria-labelledby="checklist-title">
      <h2 id="checklist-title" className="text-lg font-semibold">{t('checklist.title')}</h2>
      <p className="text-sm text-muted-foreground">{t(blocking ? 'checklist.blocked' : issues.length ? 'checklist.warningsOnly' : 'checklist.ready')}</p>
      <PublishChecklist issues={issues} objects={layout.objects} onFocus={issue => { checklistRef.current?.close(); focusIssue(issue); }} onConfirmDetected={confirmDetected} />
      <div className="mt-4 flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => checklistRef.current?.close()}>{t('checklist.close')}</Button><Button disabled={blocking || busy || !online} onClick={() => { checklistRef.current?.close(); void save(true); }}><CloudUpload />{t('checklist.confirm')}</Button></div>
    </dialog>
    <footer className="studio-footer" role="status"><CloudCheck /><span>{!online ? t('offline.banner') + ' ' : ''}{localSaved === localVersion ? t('offline.localSaved') : t('offline.localPending')}</span><span>{t('studio.revision', { revision })}</span></footer>
  </section>;
}
