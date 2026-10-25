'use client';

import { useState, useRef, useSyncExternalStore, useMemo, useEffect } from 'react';

const emptySubscribe = () => () => {};
function useMounted() {
  return useSyncExternalStore(emptySubscribe, () => true, () => false);
}
import {
  Sparkles,
  Upload,
  MousePointer,
  Pencil,
  Check,
  X,
  Compass,
  CheckCircle2,
  Building2,
  AlertCircle,
  Palette,
  Calendar,
  Layers,
  Ruler,
  Save,
  Scan,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ALLOWED_ACTIVITIES } from '@/lib/spaces/constants';
import {
  CARREFOUR_FLOOR_PLAN,
  GEANT_FLOOR_PLAN,
  type FloorPlan,
  standFitsInFloorPlan,
} from '@/lib/spaces/floor-plan';
import {
  BLUEPRINT_TEMPLATES,
  type PlanRecommendation,
  type StoreBlueprintTemplate,
} from '@/lib/spaces/ai-plan';
import {
  estimateFloorPlanFromSketch,
  recalibrateFloorPlan,
  DEFAULT_SKETCH_CALIBRATION,
  type SketchCalibration,
  type SketchAnalysisResult,
} from '@/lib/spaces/sketch-to-plan';
import type { Stand3D, StandCustomizationConfig } from './store-3d-scene';
import Store3DCanvas from './store-3d-canvas';

interface Store3DStudioProps {
  storeId?: string;
  storeName?: string;
  userRole?: 'HYPERMARKET' | 'COMPANY' | 'ADMIN';
  initialFloorPlan?: FloorPlan;
  initialZones: { id: string; name: string }[];
  initialSpaces: {
    id: string;
    zoneId: string;
    name: string;
    surfaceArea: number;
    agentCapacity: number;
    allowedActivities: string[];
    equipmentProvided: string[];
    photos: string[];
    floorSpot?: { x: number; y: number } | null;
    status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
  }[];
  onSpacesUpdated?: () => void;
}

export function Store3DStudio({
  storeName,
  userRole = 'HYPERMARKET',
  initialFloorPlan,
  initialZones,
  initialSpaces,
  onSpacesUpdated,
}: Store3DStudioProps) {
  const mounted = useMounted();
  const [floorPlan, setFloorPlan] = useState<FloorPlan>(
    initialFloorPlan || CARREFOUR_FLOOR_PLAN,
  );
  const [template, setTemplate] = useState<StoreBlueprintTemplate>(BLUEPRINT_TEMPLATES[0]);
  const [recommendations, setRecommendations] = useState<PlanRecommendation[]>(
    BLUEPRINT_TEMPLATES[0].defaultRecommendations,
  );
  const [spaces, setSpaces] = useState(initialSpaces);
  const [selectedStandId, setSelectedStandId] = useState<string | null>(
    initialSpaces[0]?.id || null,
  );
  const [drawMode, setDrawMode] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [showAiPanel, setShowAiPanel] = useState(true);
  const [notification, setNotification] = useState<string | null>(null);
  const [notificationType, setNotificationType] = useState<'info' | 'error'>('info');

  // Stand Customizer State (3D live feedback)
  const [customization, setCustomization] = useState<StandCustomizationConfig>({
    brandName: 'Ma Marque',
    primaryColor: '#8b5cf6',
    layout: 'SAMPLING',
    accessories: {
      ledGlow: true,
      brochureRack: true,
      rollupBanner: true,
    },
  });
  const [inspectorTab, setInspectorTab] = useState<'info' | 'customize' | 'book'>('info');

  // Booking Form State
  const [bookingStartsAt, setBookingStartsAt] = useState(new Date().toISOString().slice(0, 10));
  const [bookingEndsAt, setBookingEndsAt] = useState(new Date().toISOString().slice(0, 10));
  const [bookingRate, setBookingRate] = useState('120');
  const [bookingActivity, setBookingActivity] = useState<string>('ANIMATION');
  const [bookingNotes, setBookingNotes] = useState('');
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);

  // New Stand Placement State
  const [pendingPlacement, setPendingPlacement] = useState<{
    x: number;
    y: number;
    surfaceArea: number;
  } | null>(null);
  const [newStandName, setNewStandName] = useState('');
  const [newStandZoneId, setNewStandZoneId] = useState(initialZones[0]?.id || '');
  const [newStandSurface, setNewStandSurface] = useState('8');
  const [isSaving, setIsSaving] = useState(false);

  // Sketch to 3D Plan State (Phase D)
  const [uploadedSketchImage, setUploadedSketchImage] = useState<string | null>(null);
  const [sketchAnalysis, setSketchAnalysis] = useState<SketchAnalysisResult | null>(null);
  const [sketchCalibration, setSketchCalibration] = useState<SketchCalibration>(DEFAULT_SKETCH_CALIBRATION);
  const [showCalibrationModal, setShowCalibrationModal] = useState(false);
  const [isSavingOfficialPlan, setIsSavingOfficialPlan] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<'iso' | 'top' | 'front'>('iso');

  const [acceptedSpaceIds, setAcceptedSpaceIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let isSubscribed = true;
    fetch('/api/bookings/calendar')
      .then((res) => (res.ok ? res.json() : []))
      .then((items: Array<{ spaceId: string; status: string; startsAt: string; endsAt: string }>) => {
        if (!isSubscribed) return;
        const today = new Date().toISOString().slice(0, 10);
        const ids = new Set(
          items.filter((item) =>
            item.status === 'ACCEPTED' &&
            item.startsAt.slice(0, 10) <= today &&
            item.endsAt.slice(0, 10) >= today,
          ).map((item) => item.spaceId),
        );
        setAcceptedSpaceIds(ids);
      })
      .catch(() => {});
    return () => {
      isSubscribed = false;
    };
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Combine real database stands with AI recommendations for 3D visualization
  const sceneStands: Stand3D[] = [
    // Real stored spaces
    ...spaces.map((s, idx) => ({
      id: s.id,
      name: s.name,
      surfaceArea: s.surfaceArea,
      agentCapacity: s.agentCapacity,
      status: s.status,
      floorSpot: s.floorSpot || {
        x: 0.25 + (idx % 3) * 0.25,
        y: 0.3 + Math.floor(idx / 3) * 0.25,
      },
      isRecommended: false,
      isReserved: acceptedSpaceIds.has(s.id),
    })),
    // Pending AI recommendations not yet confirmed
    ...recommendations
      .filter((r) => r.status === 'PENDING')
      .map((r) => ({
        id: r.id,
        name: r.name,
        zoneName: r.zoneName,
        surfaceArea: r.surfaceArea,
        agentCapacity: r.agentCapacity,
        status: 'ACTIVE' as const,
        floorSpot: r.floorSpot,
        isRecommended: true,
        dailyRate: r.suggestedPricePerDay,
      })),
  ];

  const selectedStand =
    spaces.find((s) => s.id === selectedStandId) ||
    (() => {
      const rec = recommendations.find((r) => r.id === selectedStandId);
      return rec ? { ...rec, isRecommended: true as const } : undefined;
    })();

  // Handle plan file upload & sketch estimation
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsScanning(true);
    setScanProgress(20);

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      setUploadedSketchImage(dataUrl);

      const img = new Image();
      img.onload = () => {
        setScanProgress(70);
        setTimeout(() => {
          setScanProgress(100);
          const result = estimateFloorPlanFromSketch({
            imageWidth: img.naturalWidth,
            imageHeight: img.naturalHeight,
            fileName: file.name,
            calibration: sketchCalibration,
          });

          setSketchAnalysis(result);
          setSketchCalibration({
            widthM: result.plan.widthM,
            depthM: result.plan.depthM,
            heightM: result.plan.heightM,
            theme: result.plan.theme || 'modern',
          });
          setFloorPlan(result.plan);
          setRecommendations(result.recommendations);
          setIsScanning(false);
          setShowCalibrationModal(true);
          setShowAiPanel(true);
          setNotificationType('info');
          setNotification(`Plan "${file.name}" importé : modèle 3D généré et échelle calibrée !`);
          setTimeout(() => setNotification(null), 4000);
        }, 150);
      };
      img.onerror = () => {
        const result = estimateFloorPlanFromSketch({
          fileName: file.name,
          calibration: sketchCalibration,
        });
        setSketchAnalysis(result);
        setFloorPlan(result.plan);
        setRecommendations(result.recommendations);
        setIsScanning(false);
        setShowCalibrationModal(true);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleUpdateCalibration = (updates: Partial<SketchCalibration>) => {
    const nextCal: SketchCalibration = { ...sketchCalibration, ...updates };
    setSketchCalibration(nextCal);
    if (sketchAnalysis) {
      const updatedPlan = recalibrateFloorPlan(sketchAnalysis.plan, nextCal);
      setFloorPlan(updatedPlan);
      setSketchAnalysis({
        ...sketchAnalysis,
        plan: updatedPlan,
        detectedFeatures: {
          ...sketchAnalysis.detectedFeatures,
          estimatedSurfaceM2: Math.round(nextCal.widthM * nextCal.depthM),
          estimatedAspect: Math.round((nextCal.widthM / nextCal.depthM) * 100) / 100,
        },
      });
    }
  };

  const handleSaveOfficialPlan = async () => {
    setIsSavingOfficialPlan(true);
    try {
      const res = await fetch('/api/stores/mine/floor-plan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(floorPlan),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Impossible d\'enregistrer le plan');
      }

      setNotificationType('info');
      setNotification('Plan architectural officiel enregistré avec succès dans votre magasin !');
      setTimeout(() => setNotification(null), 4000);
      setShowCalibrationModal(false);
    } catch (err: unknown) {
      setNotificationType('error');
      setNotification(err instanceof Error ? err.message : 'Erreur lors de l\'enregistrement');
      setTimeout(() => setNotification(null), 4000);
    } finally {
      setIsSavingOfficialPlan(false);
    }
  };

  // Switch template
  const handleSelectTemplate = (t: StoreBlueprintTemplate) => {
    setTemplate(t);
    setRecommendations(t.defaultRecommendations);
    setFloorPlan(t.id === 'geant-mall' ? GEANT_FLOOR_PLAN : CARREFOUR_FLOOR_PLAN);
    setNotificationType('info');
    setNotification(`Gabarit "${t.name}" chargé.`);
    setTimeout(() => setNotification(null), 3000);
  };

  // Confirm / Accept an AI recommendation -> creates a real stand in DB
  const handleConfirmRecommendation = async (rec: PlanRecommendation) => {
    try {
      // Find or pick a zone
      const targetZoneId =
        initialZones.find((z) => z.name.toLowerCase().includes(rec.zoneName.toLowerCase()))?.id ||
        initialZones[0]?.id;

      if (!targetZoneId) return;

      const res = await fetch('/api/spaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneId: targetZoneId,
          name: rec.name,
          surfaceArea: rec.surfaceArea,
          agentCapacity: rec.agentCapacity,
          allowedActivities: rec.allowedActivities,
          equipmentProvided: rec.equipmentProvided,
          photos: [],
          floorSpot: rec.floorSpot,
        }),
      });

      if (res.ok) {
        const created = await res.json();
        setSpaces((prev) => [created, ...prev]);
        setRecommendations((prev) =>
          prev.map((r) => (r.id === rec.id ? { ...r, status: 'CONFIRMED' } : r)),
        );
        setSelectedStandId(created.id);
        setNotification(`Stand "${rec.name}" confirmé et ajouté au magasin !`);
        setTimeout(() => setNotification(null), 3500);
        onSpacesUpdated?.();
      }
    } catch {
      setNotification('Erreur lors de la confirmation du stand.');
    }
  };

  // Reject / Refuse an AI recommendation
  const handleRejectRecommendation = (recId: string) => {
    setRecommendations((prev) =>
      prev.map((r) => (r.id === recId ? { ...r, status: 'REJECTED' } : r)),
    );
  };

  // Accept all pending recommendations
  const handleAcceptAllRecommendations = async () => {
    const pending = recommendations.filter((r) => r.status === 'PENDING');
    for (const rec of pending) {
      await handleConfirmRecommendation(rec);
    }
  };

  // Handle click on 3D floor during drawing mode
  const handlePlaceStand = (coords: { x: number; y: number; surfaceArea: number }) => {
    const candidate = {
      floorSpot: { x: coords.x, y: coords.y },
      surfaceArea: coords.surfaceArea || 8,
    };
    const fitCheck = standFitsInFloorPlan(floorPlan, candidate, sceneStands);
    if (!fitCheck.ok) {
      setNotificationType('error');
      setNotification(fitCheck.message);
      setTimeout(() => setNotification(null), 4000);
      return;
    }

    setPendingPlacement(coords);
    setNewStandName(`Stand Allée ${spaces.length + 1}`);
    setNewStandSurface(String(coords.surfaceArea || 8));
  };

  // Save custom stand created via 3D drawing
  const handleSaveCustomStand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPlacement || !newStandName.trim() || !newStandZoneId) return;

    const surfaceArea = parseFloat(newStandSurface) || 8;
    const candidate = {
      floorSpot: { x: pendingPlacement.x, y: pendingPlacement.y },
      surfaceArea,
    };
    const fitCheck = standFitsInFloorPlan(floorPlan, candidate, sceneStands);
    if (!fitCheck.ok) {
      setNotificationType('error');
      setNotification(fitCheck.message);
      setTimeout(() => setNotification(null), 4000);
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/spaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneId: newStandZoneId,
          name: newStandName.trim(),
          surfaceArea,
          agentCapacity: 2,
          allowedActivities: ['ANIMATION', 'VENTE_DIRECTE', 'DEGUSTATION'],
          equipmentProvided: ['Prise 220V', 'Wifi'],
          photos: [],
          floorSpot: { x: pendingPlacement.x, y: pendingPlacement.y },
        }),
      });

      if (res.ok) {
        const created = await res.json();
        setSpaces((prev) => [created, ...prev]);
        setSelectedStandId(created.id);
        setPendingPlacement(null);
        setDrawMode(false);
        setNotificationType('info');
        setNotification(`Nouveau stand "${created.name}" créé avec succès en 3D !`);
        setTimeout(() => setNotification(null), 3500);
        onSpacesUpdated?.();
      }
    } catch {
      setNotificationType('error');
      setNotification('Erreur lors de la création du stand.');
      setTimeout(() => setNotification(null), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  const bookingDays = useMemo(() => {
    try {
      const start = new Date(bookingStartsAt);
      const end = new Date(bookingEndsAt);
      const diff = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
      return Math.max(1, diff);
    } catch {
      return 1;
    }
  }, [bookingStartsAt, bookingEndsAt]);

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStand || isSubmittingBooking || userRole !== 'COMPANY') return;

    if (!/^[0-9a-f]{24}$/i.test(selectedStand.id)) {
      setNotificationType('error');
      setNotification('Ce stand est une suggestion. Veuillez d\'abord cliquer sur "Confirmer et créer ce stand" avant de le réserver.');
      setTimeout(() => setNotification(null), 5000);
      return;
    }

    setIsSubmittingBooking(true);
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          spaceId: selectedStand.id,
          startsAt: bookingStartsAt,
          endsAt: bookingEndsAt,
          proposedDailyRate: Number(bookingRate) || 100,
          activityType: bookingActivity,
          notes: bookingNotes.trim() || undefined,
          customization,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = Array.isArray(err.message) ? err.message.join(', ') : (err.message || 'Erreur lors de la réservation');
        throw new Error(msg);
      }

      setNotificationType('info');
      setNotification(`Demande de réservation envoyée pour le stand "${selectedStand.name}" !`);
      setTimeout(() => setNotification(null), 4000);
      setInspectorTab('info');
    } catch (err: unknown) {
      setNotificationType('error');
      setNotification(err instanceof Error ? err.message : 'Erreur lors de la réservation');
      setTimeout(() => setNotification(null), 4000);
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const pendingRecommendations = recommendations.filter((r) => r.status === 'PENDING');

  return (
    <div className="grid gap-4">
      {/* Top Controls Toolbar */}
      <Card className="p-3 sm:p-4 bg-card border-input flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Gabarit Selector */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-muted-foreground font-medium hidden sm:inline">Gabarit :</span>
            <select
              value={template.id}
              onChange={(e) => {
                const found = BLUEPRINT_TEMPLATES.find((t) => t.id === e.target.value);
                if (found) handleSelectTemplate(found);
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-lg border border-input bg-background text-xs sm:text-sm font-medium"
            >
              {BLUEPRINT_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {/* Upload Plan Button */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf,.svg"
            className="hidden"
            onChange={handleFileUpload}
          />
          <Button
            variant="outline"
            size="sm"
            className="min-h-[40px] text-xs"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="size-3.5 me-1.5" />
            Importer un plan (photo) et le calibrer
          </Button>

          {/* Calibrate scale button */}
          <Button
            variant="outline"
            size="sm"
            className="min-h-[40px] text-xs"
            onClick={() => setShowCalibrationModal(true)}
          >
            <Ruler className="size-3.5 me-1.5 text-primary" />
            Calibrer le plan ({floorPlan.widthM}m x {floorPlan.depthM}m)
          </Button>

          {/* AI Recommendations Toggle Badge Button */}
          {pendingRecommendations.length > 0 && (
            <Button
              variant={showAiPanel ? 'default' : 'outline'}
              size="sm"
              className="min-h-[40px] text-xs"
              onClick={() => setShowAiPanel(!showAiPanel)}
            >
              <Sparkles className="size-3.5 me-1.5 text-amber-300" />
              Emplacements suggérés ({pendingRecommendations.length})
            </Button>
          )}
        </div>

        {/* 3D Interaction Mode Toggles */}
        <div className="flex items-center gap-2">
          <Button
            variant={!drawMode ? 'default' : 'outline'}
            size="sm"
            className="min-h-[40px] text-xs flex-1 sm:flex-initial"
            onClick={() => setDrawMode(false)}
          >
            <MousePointer className="size-3.5 me-1.5" />
            Explorer 3D
          </Button>
          <Button
            variant={drawMode ? 'default' : 'outline'}
            size="sm"
            className="min-h-[40px] text-xs flex-1 sm:flex-initial"
            onClick={() => {
              setDrawMode(!drawMode);
              if (!drawMode) {
                setNotification('Mode Dessin activé : cliquez sur le sol 3D pour placer un stand.');
                setTimeout(() => setNotification(null), 3500);
              }
            }}
          >
            <Pencil className="size-3.5 me-1.5" />
            {drawMode ? 'Dessin actif' : 'Dessiner un stand'}
          </Button>
        </div>
      </Card>

      {/* Notification Toast */}
      {notification && (
        <div
          role="alert"
          aria-live="polite"
          className={`p-3 rounded-lg border text-xs sm:text-sm flex items-center gap-2 animate-in fade-in-50 ${
            notificationType === 'error'
              ? 'bg-destructive/10 border-destructive/30 text-destructive'
              : 'bg-primary/10 border-primary/20 text-primary'
          }`}
        >
          {notificationType === 'error' ? (
            <AlertCircle className="size-4 shrink-0 text-destructive" />
          ) : (
            <CheckCircle2 className="size-4 shrink-0 text-primary" />
          )}
          <span>{notification}</span>
        </div>
      )}

      {/* Scanning AI Banner */}
      {isScanning && (
        <Card className="p-4 bg-primary/5 border-primary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-pulse">
          <div className="flex items-center gap-3">
            <Sparkles className="size-5 text-primary animate-spin" />
            <div>
              <p className="font-semibold text-sm">Lecture des proportions du plan...</p>
              <p className="text-xs text-muted-foreground">
                Calcul du ratio d&apos;aspect et ajustement des dimensions de base.
              </p>
            </div>
          </div>
          <div className="w-full sm:w-48 bg-muted rounded-full h-2 overflow-hidden">
            <div
              className="bg-primary h-full transition-all duration-300"
              style={{ width: `${scanProgress}%` }}
            />
          </div>
        </Card>
      )}

      {/* Main 3D Studio Area + AI Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(320px,28vw,390px)] gap-4 items-start w-full min-w-0">
        {/* 3D Canvas Viewport */}
        <div
          role="region"
          aria-label="Studio 3D interactif du magasin. Utilisez les touches 1, 2, 3 pour changer d'angle de caméra, la touche R pour réinitialiser la vue."
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === '1') setCameraPreset('iso');
            else if (e.key === '2') setCameraPreset('top');
            else if (e.key === '3') setCameraPreset('front');
            else if (e.key.toLowerCase() === 'r') {
              setCameraPreset('iso');
              setSelectedStandId(null);
            } else if (e.key === 'Escape') {
              setSelectedStandId(null);
              setDrawMode(false);
            }
          }}
          className="relative w-full h-[clamp(500px,65vh,720px)] min-h-[500px] min-w-0 rounded-2xl overflow-hidden border border-input bg-slate-950 shadow-2xl flex flex-col focus:outline-none focus:ring-2 focus:ring-primary/50"
        >
          {/* Floating Canvas Badges */}
          <div className="absolute top-3 start-3 z-10 flex flex-wrap items-center gap-1.5 sm:gap-2 pointer-events-none max-w-[calc(100%-190px)] sm:max-w-[calc(100%-230px)]">
            <Badge tone="neutral" className="bg-slate-900/80 border-slate-700 text-white backdrop-blur truncate max-w-full">
              <Building2 className="size-3 me-1 text-primary shrink-0" />
              <span className="truncate max-w-[120px] sm:max-w-[200px] md:max-w-[260px]">
                {storeName ? `${storeName} · ${template.name}` : template.name}
              </span>
            </Badge>
            <Badge tone="info" className="hidden sm:inline-flex bg-slate-900/80 border-slate-700 text-blue-300 backdrop-blur shrink-0">
              {sceneStands.length} emplacements modélisés
            </Badge>
            {drawMode && (
              <Badge tone="warning" className="bg-amber-500/90 text-white font-bold animate-pulse shrink-0">
                Mode Dessin
              </Badge>
            )}
          </div>

          {/* Floating Camera Preset Controls */}
          <div className="absolute top-3 end-3 z-10 flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-700 backdrop-blur shadow-lg pointer-events-auto">
            <button
              type="button"
              onClick={() => setCameraPreset('iso')}
              className={`min-h-[36px] px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1 ${
                cameraPreset === 'iso'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
              title="Vue Perspective (Touche 1)"
              aria-label="Vue Perspective"
            >
              Perspective
            </button>
            <button
              type="button"
              onClick={() => setCameraPreset('top')}
              className={`min-h-[36px] px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1 ${
                cameraPreset === 'top'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
              title="Vue du dessus (Touche 2)"
              aria-label="Vue du dessus"
            >
              Plan 2D
            </button>
            <button
              type="button"
              onClick={() => setCameraPreset('front')}
              className={`min-h-[36px] px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1 ${
                cameraPreset === 'front'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
              title="Vue Entrée (Touche 3)"
              aria-label="Vue Entrée"
            >
              Entrée
            </button>
          </div>

          {/* Three.js Canvas */}
          <div className="relative w-full h-full flex-1 min-w-0 min-h-0">
            {!mounted ? (
              <div
                className="w-full h-full min-h-[500px] bg-slate-950 flex flex-col items-center justify-center text-slate-400 gap-3"
                aria-busy="true"
              >
                <div className="size-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                <span className="text-sm">Chargement de l&apos;environnement 3D...</span>
              </div>
            ) : (
              <Store3DCanvas
                plan={floorPlan}
                stands={sceneStands}
                selectedStandId={selectedStandId}
                onSelectStand={(id: string) => setSelectedStandId(id)}
                drawMode={drawMode}
                onPlaceStand={handlePlaceStand}
                customization={customization}
                cameraPreset={cameraPreset}
              />
            )}
          </div>

          {/* Bottom Guidance Pill */}
          <div className="absolute bottom-3 inset-x-3 flex justify-center pointer-events-none">
            <div className="bg-slate-900/90 border border-slate-800 text-slate-200 text-xs px-3 sm:px-4 py-2 rounded-xl shadow-xl backdrop-blur-md flex items-center gap-2 select-none max-w-full">
              <Compass className="size-3.5 text-primary shrink-0" />
              <span className="hidden sm:inline truncate">
                Glisser pour tourner, molette ou pincer pour zoomer, touches 1/2/3 pour la caméra
              </span>
              <span className="sm:hidden text-[11px] truncate">
                Glisser pour tourner · Pincer pour zoomer
              </span>
            </div>
          </div>

          {/* Screen Reader Live Announcement */}
          <div className="sr-only" aria-live="polite" role="status">
            {selectedStand
              ? `Stand sélectionné : ${selectedStand.name}, surface ${selectedStand.surfaceArea} mètres carrés.`
              : 'Aucun stand sélectionné.'}
          </div>
        </div>

        {/* Right Sidebar: AI Recommendations & Stand Inspector */}
        <div className="w-full min-w-0 space-y-4">
          {/* AI Recommendations Panel */}
          {showAiPanel && pendingRecommendations.length > 0 && (
            <Card className="p-4 bg-card border-primary/30 shadow-md space-y-3">
              <div className="flex items-center justify-between border-b border-input pb-2.5">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="size-4 text-amber-400" />
                  <h3 className="font-bold text-sm">Emplacements suggérés ({pendingRecommendations.length})</h3>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs px-2 text-primary"
                  onClick={handleAcceptAllRecommendations}
                >
                  Tout valider
                </Button>
              </div>

              <div className="space-y-3 max-h-[380px] overflow-y-auto pe-1">
                {pendingRecommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3 rounded-xl border border-input bg-muted/30 hover:border-primary/40 transition-colors space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-1">
                      <div>
                        <h4 className="font-bold text-foreground text-sm">{rec.name}</h4>
                        <span className="text-[11px] text-muted-foreground">{rec.zoneName}</span>
                      </div>
                      <Badge tone="warning" className="text-[10px] shrink-0">
                        Flux estimé : {rec.trafficScore} %
                      </Badge>
                    </div>

                    <div className="flex items-center gap-3 text-muted-foreground text-[11px]">
                      <span>{rec.surfaceArea} m²</span>
                      <span>·</span>
                      <span>{rec.agentCapacity} agents</span>
                      <span>·</span>
                      <strong className="text-foreground">
                        Prix suggéré (estimation) : {rec.suggestedPricePerDay} TND/j
                      </strong>
                    </div>

                    <p className="text-[11px] text-muted-foreground italic bg-background/50 p-1.5 rounded border border-border/50">
                      &quot;{rec.aiRationale}&quot;
                    </p>

                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs flex-1 text-destructive hover:bg-destructive/10"
                        onClick={() => handleRejectRecommendation(rec.id)}
                      >
                        <X className="size-3 me-1" />
                        Refuser
                      </Button>
                      <Button
                        size="sm"
                        className="h-8 text-xs flex-1"
                        onClick={() => handleConfirmRecommendation(rec)}
                      >
                        <Check className="size-3 me-1" />
                        Confirmer
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground pt-2 border-t border-input">
                Suggestions basées sur un gabarit, non calculées à partir de votre plan.
              </p>
            </Card>
          )}

          {/* Stand Inspector / Details / 3D Customizer / Booking */}
          {selectedStand && (() => {
            const isRec = Boolean(
              ('isRecommended' in selectedStand && selectedStand.isRecommended) ||
              !/^[0-9a-f]{24}$/i.test(selectedStand.id)
            );
            const isReserved = !isRec && acceptedSpaceIds.has(selectedStand.id);
            return (
              <Card className="p-4 bg-card border-input space-y-3 shadow-md">
                <div className="flex items-start justify-between gap-2 border-b border-input pb-2.5">
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                      Stand sélectionné
                    </span>
                    <h3 className="font-bold text-base mt-0.5">{selectedStand.name}</h3>
                  </div>
                  <Badge
                    tone={isRec ? 'warning' : isReserved ? 'neutral' : 'success'}
                    className="text-xs"
                  >
                    {isRec ? 'Suggestion' : isReserved ? 'Réservé' : 'Actif'}
                  </Badge>
                </div>

                {/* Inspector Tabs (for active database stands) */}
                {!isRec ? (
                  <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setInspectorTab('info')}
                      className={`flex-1 min-h-[36px] px-2 py-1 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 ${
                        inspectorTab === 'info'
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Layers className="size-3.5" />
                      <span>Détails</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('customize')}
                      className={`flex-1 min-h-[36px] px-2 py-1 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 ${
                        inspectorTab === 'customize'
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Palette className="size-3.5 text-primary" />
                      <span>Personnaliser</span>
                    </button>
                    {userRole === 'COMPANY' && (<button
                      type="button"
                      onClick={() => setInspectorTab('book')}
                      className={`flex-1 min-h-[36px] px-2 py-1 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 ${
                        inspectorTab === 'book'
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Calendar className="size-3.5 text-amber-500" />
                      <span>Réserver</span>
                    </button>)}
                  </div>
                ) : null}

                {/* Tab 1: Info & Details */}
                {(inspectorTab === 'info' || isRec) && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2 rounded bg-muted/40">
                      <span className="text-muted-foreground block text-[10px]">Surface</span>
                      <strong className="text-sm">{selectedStand.surfaceArea} m²</strong>
                    </div>
                    <div className="p-2 rounded bg-muted/40">
                      <span className="text-muted-foreground block text-[10px]">Capacité</span>
                      <strong className="text-sm">
                        {selectedStand.agentCapacity || 2} pers.
                      </strong>
                    </div>
                  </div>

                  {'aiRationale' in selectedStand && selectedStand.aiRationale && (
                    <div className="text-xs p-2 rounded bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-200">
                      <strong>Estimation :</strong> {selectedStand.aiRationale}
                    </div>
                  )}

                  {'allowedActivities' in selectedStand && (
                    <div>
                      <span className="text-xs text-muted-foreground block mb-1">Activités permises :</span>
                      <div className="flex flex-wrap gap-1">
                        {selectedStand.allowedActivities?.map((act) => (
                          <span
                            key={act}
                            className="px-2 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-medium"
                          >
                            {act.replace('_', ' ')}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {'isRecommended' in selectedStand && selectedStand.isRecommended ? (
                    <Button
                      className="w-full min-h-[44px] text-xs justify-center"
                      onClick={() => handleConfirmRecommendation(selectedStand as PlanRecommendation)}
                    >
                      <Check className="size-3.5 me-1.5" />
                      Confirmer et créer ce stand
                    </Button>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-[44px] text-xs justify-center flex items-center gap-1.5"
                        onClick={() => setInspectorTab('customize')}
                      >
                        <Palette className="size-3.5 text-primary" />
                        <span>Personnaliser 3D</span>
                      </Button>
                      {userRole === 'COMPANY' && (<Button
                        type="button"
                        className="min-h-[44px] text-xs justify-center flex items-center gap-1.5"
                        onClick={() => setInspectorTab('book')}
                      >
                        <Calendar className="size-3.5" />
                        <span>Réserver</span>
                      </Button>)}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 2: 3D Stand Customizer */}
              {inspectorTab === 'customize' && !('isRecommended' in selectedStand && selectedStand.isRecommended) && (
                <div className="space-y-3.5 text-xs animate-in fade-in-50">
                  {/* Brand Name Input */}
                  <div>
                    <Label htmlFor="cust-brand-name" className="text-xs font-semibold block mb-1">
                      Enseigne / Nom de marque (affiché en 3D)
                    </Label>
                    <Input
                      id="cust-brand-name"
                      value={customization.brandName || ''}
                      onChange={(e) =>
                        setCustomization((prev) => ({ ...prev, brandName: e.target.value }))
                      }
                      placeholder="ex: Danone, Samsung, Coca-Cola..."
                      className="min-h-[44px] text-xs"
                    />
                  </div>

                  {/* Signature Color Swatches */}
                  <div>
                    <Label className="text-xs font-semibold block mb-1.5">Couleur signature</Label>
                    <div className="grid grid-cols-6 gap-1.5">
                      {[
                        { name: 'Violet Pop', hex: '#8b5cf6' },
                        { name: 'Bleu Royal', hex: '#2563eb' },
                        { name: 'Rouge Rubis', hex: '#dc2626' },
                        { name: 'Vert Émeraude', hex: '#059669' },
                        { name: 'Or Ambré', hex: '#d97706' },
                        { name: 'Anthracite', hex: '#0f172a' },
                      ].map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() =>
                            setCustomization((prev) => ({ ...prev, primaryColor: c.hex }))
                          }
                          style={{ backgroundColor: c.hex }}
                          className={`size-8 rounded-lg transition-transform min-h-[36px] min-w-[36px] ${
                            customization.primaryColor === c.hex
                              ? 'ring-2 ring-primary ring-offset-2 scale-105'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                          title={c.name}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Stand Layout Modes */}
                  <div>
                    <Label className="text-xs font-semibold block mb-1.5">Configuration d&apos;agencement</Label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { id: 'SAMPLING', label: 'Dégustation', desc: 'Comptoir & vitrine' },
                        { id: 'RECEPTION', label: 'Accueil', desc: 'Comptoir & tabourets' },
                        { id: 'SHOWCASE', label: 'Lancement', desc: 'Vitrine produit' },
                      ].map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() =>
                            setCustomization((prev) => ({
                              ...prev,
                              layout: l.id as 'SAMPLING' | 'RECEPTION' | 'SHOWCASE',
                            }))
                          }
                          className={`p-2 rounded-lg border text-start transition-all min-h-[44px] ${
                            customization.layout === l.id
                              ? 'border-primary bg-primary/10 text-primary font-bold shadow-sm'
                              : 'border-input bg-card text-muted-foreground hover:bg-muted'
                          }`}
                        >
                          <span className="block text-xs font-semibold">{l.label}</span>
                          <span className="block text-[10px] opacity-75">{l.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Accessories Toggles */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold block">Accessoires & Équipements</Label>
                    <label className="flex items-center justify-between p-2 rounded-lg border border-input text-xs cursor-pointer hover:bg-muted/40 min-h-[44px]">
                      <span>Bandeau lumineux LED</span>
                      <input
                        type="checkbox"
                        checked={customization.accessories?.ledGlow ?? true}
                        onChange={(e) =>
                          setCustomization((prev) => ({
                            ...prev,
                            accessories: { ...prev.accessories, ledGlow: e.target.checked },
                          }))
                        }
                        className="size-4 rounded accent-primary"
                      />
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg border border-input text-xs cursor-pointer hover:bg-muted/40 min-h-[44px]">
                      <span>Présentoir brochures acrylique</span>
                      <input
                        type="checkbox"
                        checked={customization.accessories?.brochureRack ?? true}
                        onChange={(e) =>
                          setCustomization((prev) => ({
                            ...prev,
                            accessories: { ...prev.accessories, brochureRack: e.target.checked },
                          }))
                        }
                        className="size-4 rounded accent-primary"
                      />
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg border border-input text-xs cursor-pointer hover:bg-muted/40 min-h-[44px]">
                      <span>Totem Roll-up de marque</span>
                      <input
                        type="checkbox"
                        checked={customization.accessories?.rollupBanner ?? true}
                        onChange={(e) =>
                          setCustomization((prev) => ({
                            ...prev,
                            accessories: { ...prev.accessories, rollupBanner: e.target.checked },
                          }))
                        }
                        className="size-4 rounded accent-primary"
                      />
                    </label>
                  </div>

                  {userRole === 'COMPANY' && (<Button
                    type="button"
                    className="w-full min-h-[44px] text-xs justify-center mt-2 flex items-center gap-1.5"
                    onClick={() => setInspectorTab('book')}
                  >
                    <Calendar className="size-3.5" />
                    <span>Valider et réserver ce stand</span>
                  </Button>)}
                </div>
              )}

              {/* Tab 3: Booking Form Submission */}
              {inspectorTab === 'book' && userRole === 'COMPANY' && !('isRecommended' in selectedStand && selectedStand.isRecommended) && (
                <form onSubmit={handleCreateBooking} className="space-y-3 text-xs animate-in fade-in-50">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label htmlFor="book-start" className="text-xs">Date début</Label>
                      <Input
                        id="book-start"
                        type="date"
                        value={bookingStartsAt}
                        onChange={(e) => setBookingStartsAt(e.target.value)}
                        className="min-h-[44px] text-xs"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="book-end" className="text-xs">Date fin</Label>
                      <Input
                        id="book-end"
                        type="date"
                        value={bookingEndsAt}
                        onChange={(e) => setBookingEndsAt(e.target.value)}
                        className="min-h-[44px] text-xs"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label htmlFor="book-rate" className="text-xs">Tarif proposé (TND/j)</Label>
                      <Input
                        id="book-rate"
                        type="number"
                        min="1"
                        value={bookingRate}
                        onChange={(e) => setBookingRate(e.target.value)}
                        className="min-h-[44px] text-xs"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="book-activity" className="text-xs">Activité</Label>
                      <select
                        id="book-activity"
                        value={bookingActivity}
                        onChange={(e) => setBookingActivity(e.target.value)}
                        className="w-full min-h-[44px] px-2 py-1.5 rounded-lg border border-input bg-background text-xs"
                      >
                        {ALLOWED_ACTIVITIES.map((act) => (
                          <option key={act} value={act}>
                            {act.replace('_', ' ')}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Summary Banner */}
                  <div className="p-2.5 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">
                      Estimation ({bookingDays} j · {bookingRate} TND/j) :
                    </span>
                    <strong className="text-sm text-primary font-bold">
                      {bookingDays * (Number(bookingRate) || 0)} TND
                    </strong>
                  </div>

                  <div>
                    <Label htmlFor="book-notes" className="text-xs">Notes / Demande particulière</Label>
                    <textarea
                      id="book-notes"
                      rows={2}
                      value={bookingNotes}
                      onChange={(e) => setBookingNotes(e.target.value)}
                      placeholder="Précisez votre concept ou besoin en matériel..."
                      className="w-full p-2 rounded-lg border border-input bg-background text-xs resize-none"
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={isSubmittingBooking}
                    className="w-full min-h-[44px] text-xs justify-center"
                  >
                    {isSubmittingBooking ? 'Envoi en cours...' : 'Envoyer la demande de réservation'}
                  </Button>
                </form>
              )}
            </Card>
          );
        })()}
        </div>
      </div>

      {/* Modal / Sheet: Placement of Stand drawn on 3D floor */}
      {pendingPlacement && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <Card className="w-full sm:max-w-md p-5 sm:p-6 bg-card border-input shadow-2xl animate-in fade-in-50 rounded-t-2xl sm:rounded-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center gap-2 mb-3">
              <div className="size-8 rounded-lg bg-primary/10 text-primary grid place-items-center">
                <Pencil className="size-4" />
              </div>
              <div>
                <h3 className="text-base font-bold">Nouveau stand tracé en 3D</h3>
                <p className="text-xs text-muted-foreground">
                  Coordonnées 3D enregistrées à l&apos;emplacement cliqué.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveCustomStand} className="grid gap-4">
              <div>
                <Label htmlFor="draw-name">Nom du stand</Label>
                <Input
                  id="draw-name"
                  value={newStandName}
                  onChange={(e) => setNewStandName(e.target.value)}
                  placeholder="ex: Kiosque Allée Centrale 2"
                  className="min-h-[44px]"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="draw-zone">Zone intérieure</Label>
                  <select
                    id="draw-zone"
                    value={newStandZoneId}
                    onChange={(e) => setNewStandZoneId(e.target.value)}
                    className="w-full rounded-md border border-input bg-background px-3 min-h-[44px] text-sm"
                    required
                  >
                    {initialZones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label htmlFor="draw-surface">Surface ($m^2$)</Label>
                  <Input
                    id="draw-surface"
                    type="number"
                    min="1"
                    max="100"
                    step="0.5"
                    value={newStandSurface}
                    onChange={(e) => setNewStandSurface(e.target.value)}
                    className="min-h-[44px]"
                    required
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 mt-4">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => setPendingPlacement(null)}
                >
                  Annuler
                </Button>
                <Button type="submit" disabled={isSaving} className="min-h-[44px]">
                  {isSaving ? 'Création en cours...' : 'Valider et placer en 3D'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Modal / Dialog: Plan Calibration & 3D Reconstruction Review (Phase D) */}
      {showCalibrationModal && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <Card className="w-full max-w-4xl p-5 sm:p-6 bg-card border-input shadow-2xl rounded-2xl max-h-[92vh] overflow-y-auto space-y-6 animate-in fade-in-50">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-input pb-4">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-primary/10 text-primary grid place-items-center">
                  <Ruler className="size-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold">Calibration du plan et reconstruction 3D</h3>
                  <p className="text-xs text-muted-foreground">
                    Numérisation de votre croquis papier ou plan d&apos;architecte. Ajustez l&apos;échelle métrique réelle avant validation.
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="size-9 p-0"
                onClick={() => setShowCalibrationModal(false)}
              >
                <X className="size-4" />
              </Button>
            </div>

            {/* Body */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column: Sketch Photo & Detected Metrics */}
              <div className="space-y-4">
                <div className="relative rounded-xl overflow-hidden border border-input bg-muted/30 aspect-[4/3] flex items-center justify-center">
                  {uploadedSketchImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={uploadedSketchImage}
                      alt="Croquis importé"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="text-center p-4 text-muted-foreground space-y-2">
                      <Scan className="size-8 mx-auto text-primary/60" />
                      <p className="text-xs">Aucune image téléchargée (gabarit paramétrique actif)</p>
                    </div>
                  )}
                  <Badge
                    tone="info"
                    className="absolute top-2 start-2 text-[10px] bg-background/80 backdrop-blur"
                  >
                    Aspect ratio : {sketchAnalysis?.detectedFeatures.estimatedAspect || Math.round((floorPlan.widthM / floorPlan.depthM) * 100) / 100}
                  </Badge>
                </div>

                {/* Detected Features Grid */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-muted/40 border border-input">
                    <span className="text-muted-foreground block text-[10px]">Surface au sol</span>
                    <strong className="text-sm font-bold text-foreground">
                      {Math.round(floorPlan.widthM * floorPlan.depthM)} m²
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/40 border border-input">
                    <span className="text-muted-foreground block text-[10px]">Murs et cloisons</span>
                    <strong className="text-sm font-bold text-foreground">
                      {floorPlan.walls.length} segments
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/40 border border-input">
                    <span className="text-muted-foreground block text-[10px]">Piliers modélisés</span>
                    <strong className="text-sm font-bold text-foreground">
                      {floorPlan.columns.length} colonnes
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/40 border border-input">
                    <span className="text-muted-foreground block text-[10px]">Entrée principale</span>
                    <strong className="text-sm font-bold text-foreground">
                      {floorPlan.entrances[0]?.width || 6} m de dégagement
                    </strong>
                  </div>
                </div>
              </div>

              {/* Right Column: Calibration Inputs */}
              <div className="space-y-4">
                <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 text-xs text-muted-foreground">
                  Modifiez les cotes réelles du bâtiment : les murs, allées et emplacements 3D se recalculent instantanément.
                </div>

                <div className="space-y-3">
                  <div>
                    <Label htmlFor="cal-width" className="text-xs font-semibold">
                      Largeur totale du magasin (mètres)
                    </Label>
                    <Input
                      id="cal-width"
                      type="number"
                      min="10"
                      max="120"
                      step="1"
                      value={sketchCalibration.widthM}
                      onChange={(e) =>
                        handleUpdateCalibration({ widthM: Math.max(10, Number(e.target.value) || 10) })
                      }
                      className="min-h-[44px]"
                    />
                  </div>

                  <div>
                    <Label htmlFor="cal-depth" className="text-xs font-semibold">
                      Profondeur totale du magasin (mètres)
                    </Label>
                    <Input
                      id="cal-depth"
                      type="number"
                      min="10"
                      max="100"
                      step="1"
                      value={sketchCalibration.depthM}
                      onChange={(e) =>
                        handleUpdateCalibration({ depthM: Math.max(10, Number(e.target.value) || 10) })
                      }
                      className="min-h-[44px]"
                    />
                  </div>

                  <div>
                    <Label htmlFor="cal-height" className="text-xs font-semibold">
                      Hauteur sous plafond (mètres)
                    </Label>
                    <Input
                      id="cal-height"
                      type="number"
                      min="3.5"
                      max="15"
                      step="0.5"
                      value={sketchCalibration.heightM}
                      onChange={(e) =>
                        handleUpdateCalibration({ heightM: Math.max(3.5, Number(e.target.value) || 3.5) })
                      }
                      className="min-h-[44px]"
                    />
                  </div>

                  <div>
                    <Label htmlFor="cal-theme" className="text-xs font-semibold">
                      Ambiance architecturale
                    </Label>
                    <select
                      id="cal-theme"
                      value={sketchCalibration.theme || 'modern'}
                      onChange={(e) =>
                        handleUpdateCalibration({
                          theme: e.target.value as 'modern' | 'warm' | 'dark' | 'default',
                        })
                      }
                      className="w-full rounded-md border border-input bg-background px-3 min-h-[44px] text-sm"
                    >
                      <option value="modern">Moderne épuré (carrelage blanc et inox)</option>
                      <option value="warm">Chaleureux (bois clair et éclairage doux)</option>
                      <option value="dark">Sombre haut de gamme (sol anthracite)</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-input">
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => setShowCalibrationModal(false)}
              >
                Fermer
              </Button>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => {
                    setShowCalibrationModal(false);
                    setNotification('Dimensions appliquées au studio 3D.');
                    setTimeout(() => setNotification(null), 3000);
                  }}
                >
                  Tester dans la vue 3D
                </Button>
                <Button
                  type="button"
                  disabled={isSavingOfficialPlan}
                  onClick={handleSaveOfficialPlan}
                  className="min-h-[44px]"
                >
                  <Save className="size-4 me-1.5" />
                  {isSavingOfficialPlan ? 'Enregistrement...' : 'Enregistrer comme plan officiel'}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
