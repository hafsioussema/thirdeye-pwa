'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, ContactShadows } from '@react-three/drei';
import {
  PromotionalKiosk,
  CanvasTextureCache,
  type StandCustomizationConfig,
} from './promotional-kiosk';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Palette, Layers, Box, Check, X, AlertTriangle } from 'lucide-react';

const emptySubscribe = () => () => {};
function useMounted() {
  return useSyncExternalStore(emptySubscribe, () => true, () => false);
}

function checkWebGLSupport(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

/**
 * Ensures complete WebGL and Three.js memory disposal upon dialog close / unmount.
 */
function SceneDisposer({ textureCache }: { textureCache: CanvasTextureCache }) {
  const { scene, gl } = useThree();

  useEffect(() => {
    return () => {
      textureCache.disposeAll();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.geometry) {
            obj.geometry.dispose();
          }
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else if (obj.material) {
            obj.material.dispose();
          }
        }
      });
      gl.dispose();
    };
  }, [scene, gl, textureCache]);

  return null;
}

function getLayoutLabel(l: string) {
  switch (l) {
    case 'SAMPLING':
      return 'Dégustation & Présentoir (podiums + hygiaphone)';
    case 'RECEPTION':
      return 'Accueil & Conseil (comptoir + tabourets)';
    case 'SHOWCASE':
      return 'Lancement de produit (vitrine surélevée)';
    default:
      return 'Modulaire standard';
  }
}

interface StandTextSummaryProps {
  customization?: StandCustomizationConfig | null;
}

export function StandTextSummary({ customization }: StandTextSummaryProps) {
  const brandName = customization?.brandName?.trim() || 'Votre marque';
  const primaryColor = customization?.primaryColor || '#8b5cf6';
  const layout = customization?.layout || 'SAMPLING';
  const hasLedGlow = customization?.accessories?.ledGlow ?? true;
  const hasRollup = customization?.accessories?.rollupBanner ?? true;
  const hasBrochure = customization?.accessories?.brochureRack ?? true;

  return (
    <Card className="p-4 sm:p-5 border-input bg-card space-y-3.5">
      <div className="flex items-center justify-between border-b border-border pb-2.5">
        <div className="flex items-center gap-2">
          <Palette className="size-4 text-primary shrink-0" />
          <h4 className="font-semibold text-sm">Spécifications du stand personnalisé</h4>
        </div>
        <Badge tone="info">Fiche technique</Badge>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="p-2.5 rounded-lg bg-muted/50 border border-input space-y-1">
          <span className="text-muted-foreground font-medium block">Nom de marque / Enseigne</span>
          <p className="font-bold text-foreground text-sm">{brandName}</p>
        </div>

        <div className="p-2.5 rounded-lg bg-muted/50 border border-input space-y-1">
          <span className="text-muted-foreground font-medium block">Couleur principale</span>
          <div className="flex items-center gap-2">
            <span
              className="size-4 rounded-full border border-border shadow-xs shrink-0"
              style={{ backgroundColor: primaryColor }}
            />
            <span className="font-mono font-semibold text-foreground">{primaryColor}</span>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-muted/50 border border-input space-y-1 sm:col-span-2">
          <span className="text-muted-foreground font-medium block">Disposition scénographique</span>
          <p className="font-medium text-foreground flex items-center gap-1.5">
            <Layers className="size-3.5 text-muted-foreground" />
            {getLayoutLabel(layout)}
          </p>
        </div>
      </div>

      <div className="pt-1 border-t border-border">
        <span className="text-xs text-muted-foreground font-medium block mb-2">
          Accessoires & Options demandées :
        </span>
        <div className="flex flex-wrap gap-2 text-xs">
          <span
            className={`px-2.5 py-1 rounded-md border flex items-center gap-1.5 ${
              hasLedGlow
                ? 'bg-primary/10 border-primary/20 text-primary font-medium'
                : 'bg-muted border-border text-muted-foreground line-through'
            }`}
          >
            {hasLedGlow ? <Check className="size-3 shrink-0" /> : <X className="size-3 shrink-0" />}
            Bandeau LED rétroéclairé
          </span>
          <span
            className={`px-2.5 py-1 rounded-md border flex items-center gap-1.5 ${
              hasRollup
                ? 'bg-primary/10 border-primary/20 text-primary font-medium'
                : 'bg-muted border-border text-muted-foreground line-through'
            }`}
          >
            {hasRollup ? <Check className="size-3 shrink-0" /> : <X className="size-3 shrink-0" />}
            Totem Roll-up publicitaire
          </span>
          <span
            className={`px-2.5 py-1 rounded-md border flex items-center gap-1.5 ${
              hasBrochure
                ? 'bg-primary/10 border-primary/20 text-primary font-medium'
                : 'bg-muted border-border text-muted-foreground line-through'
            }`}
          >
            {hasBrochure ? <Check className="size-3 shrink-0" /> : <X className="size-3 shrink-0" />}
            Porte-brochures plexiglas
          </span>
        </div>
      </div>
    </Card>
  );
}

export interface StandPreview3DProps {
  customization?: StandCustomizationConfig | null;
  spaceName?: string;
}

export function StandPreview3D({ customization, spaceName }: StandPreview3DProps) {
  const mounted = useMounted();
  const hasWebGL = useMemo(() => checkWebGLSupport(), []);
  const textureCache = useMemo(() => new CanvasTextureCache(), []);

  // If no customization at all or WebGL not available
  if (!customization || !hasWebGL) {
    return (
      <div className="space-y-3">
        {!hasWebGL && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" />
            <span>WebGL n&apos;est pas supporté par votre navigateur. Affichage du résumé textuel.</span>
          </div>
        )}
        <StandTextSummary customization={customization} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 3D Scene Viewport */}
      <div className="relative w-full h-[320px] sm:h-[380px] bg-slate-950 rounded-xl overflow-hidden border border-input shadow-inner">
        {!mounted ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-2">
            <div className="size-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <span className="text-xs">Chargement du modèle 3D...</span>
          </div>
        ) : (
          <Canvas
            shadows
            camera={{ position: [0, 2.8, 4.8], fov: 44 }}
            className="w-full h-full cursor-grab active:cursor-grabbing"
            style={{ background: '#0b0f19' }}
            gl={{
              toneMapping: THREE.ACESFilmicToneMapping,
              toneMappingExposure: 1.1,
              antialias: true,
              powerPreference: 'high-performance',
            }}
            onCreated={({ gl }) => {
              gl.shadowMap.enabled = true;
              gl.shadowMap.type = THREE.PCFShadowMap;
            }}
          >
            <SceneDisposer textureCache={textureCache} />

            {/* Orbit Controls */}
            <OrbitControls
              makeDefault
              enableDamping
              dampingFactor={0.06}
              minDistance={2.5}
              maxDistance={8}
              maxPolarAngle={Math.PI / 2.05}
              minPolarAngle={Math.PI / 8}
              target={[0, 1.1, 0]}
            />

            {/* Balanced Studio Lighting */}
            <ambientLight intensity={0.6} color="#f8fafc" />
            <directionalLight
              position={[6, 9, 5]}
              intensity={1.2}
              castShadow
              shadow-mapSize-width={1024}
              shadow-mapSize-height={1024}
              shadow-bias={-0.0001}
            />
            <pointLight position={[-4, 3, -2]} intensity={0.4} color="#e0f2fe" />
            <pointLight position={[0, 4, 0]} intensity={0.5} color="#ffffff" />

            {/* Stand Model */}
            <PromotionalKiosk
              position={[0, 0, 0]}
              textureCache={textureCache}
              customization={customization}
            />

            {/* Neutral Floor Base */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
              <planeGeometry args={[14, 14]} />
              <meshStandardMaterial color="#0f172a" roughness={0.8} metalness={0.05} />
            </mesh>

            {/* Ground Contact Shadows */}
            <ContactShadows
              position={[0, 0.005, 0]}
              opacity={0.65}
              scale={7}
              blur={1.4}
              far={3}
            />
          </Canvas>
        )}

        {/* Floating Controls Guidance Overlay */}
        <div className="absolute bottom-2.5 inset-x-3 flex justify-between items-center pointer-events-none">
          <div className="bg-slate-900/80 border border-slate-800 text-slate-200 text-[11px] px-3 py-1.5 rounded-lg backdrop-blur-md flex items-center gap-1.5 shadow-md">
            <Box className="size-3 text-primary shrink-0" />
            <span>Faites pivoter pour inspecter le stand sous tous les angles</span>
          </div>

          {spaceName && (
            <span className="hidden sm:inline-block bg-slate-900/80 border border-slate-800 text-slate-300 text-[11px] px-2.5 py-1.5 rounded-lg backdrop-blur-md">
              {spaceName}
            </span>
          )}
        </div>
      </div>

      {/* Accordion / Text Summary underneath the 3D canvas */}
      <StandTextSummary customization={customization} />
    </div>
  );
}
