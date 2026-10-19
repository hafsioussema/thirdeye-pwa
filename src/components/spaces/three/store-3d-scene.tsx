'use client';

import { useRef, useState, useMemo, useEffect } from 'react';
import { type ThreeEvent, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Environment, Lightformer, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import {
  CARREFOUR_FLOOR_PLAN,
  floorSpotToWorld,
  worldToFloorSpot,
  type FloorPlan,
} from '@/lib/spaces/floor-plan';
import { getStandDimensions } from '@/lib/spaces/stand-geometry';

export interface Stand3D {
  id: string;
  name: string;
  zoneName?: string;
  surfaceArea: number;
  agentCapacity?: number;
  status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
  floorSpot: { x: number; y: number };
  isRecommended?: boolean;
  dailyRate?: number;
}

export interface StandCustomizationConfig {
  brandName?: string;
  primaryColor?: string;
  layout?: 'SAMPLING' | 'RECEPTION' | 'SHOWCASE';
  accessories?: {
    ledGlow?: boolean;
    brochureRack?: boolean;
    rollupBanner?: boolean;
  };
}

export interface Store3DSceneProps {
  plan?: FloorPlan;
  stands: Stand3D[];
  selectedStandId: string | null;
  onSelectStand: (id: string) => void;
  drawMode: boolean;
  onPlaceStand: (coords: { x: number; y: number; surfaceArea: number }) => void;
  cameraPreset?: 'iso' | 'top' | 'front';
  customization?: StandCustomizationConfig;
}

/**
 * Cache for procedurally generated 2D canvas textures mapped onto 3D meshes.
 * Avoids re-creating canvases & textures on every frame and disposes all GPU memory on unmount.
 */
class CanvasTextureCache {
  private cache = new Map<string, THREE.CanvasTexture>();

  getBadgeTexture(
    title: string,
    subtitle: string,
    isSelected: boolean,
    isRecommended?: boolean,
  ): THREE.CanvasTexture {
    const key = `badge|${title}|${subtitle}|${isSelected}|${!!isRecommended}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 200;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = isSelected ? 'rgba(15, 23, 42, 0.96)' : 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = isSelected ? '#a855f7' : isRecommended ? '#f97316' : '#475569';
      ctx.lineWidth = isSelected ? 8 : 4;

      const r = 32;
      ctx.beginPath();
      ctx.roundRect(10, 10, 512 - 20, 200 - 20, r);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 36px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, 256, 75);

      ctx.fillStyle = isRecommended ? '#fb923c' : '#fde047';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(subtitle, 256, 128);

      if (isRecommended) {
        ctx.fillStyle = '#fb923c';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('★ RECOMMANDÉ IA', 256, 168);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    this.cache.set(key, texture);
    return texture;
  }

  getSignTexture(text: string): THREE.CanvasTexture {
    const key = `sign|${text}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, 504, 120);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 44px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 64);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    this.cache.set(key, texture);
    return texture;
  }

  getBannerTexture(text: string, bgColor = '#7c3aed'): THREE.CanvasTexture {
    const key = `banner|${text}|${bgColor}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 44px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 64);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    this.cache.set(key, texture);
    return texture;
  }

  disposeAll() {
    for (const texture of this.cache.values()) {
      texture.dispose();
    }
    this.cache.clear();
  }
}

// 3D Kiosk Booth Model (featured active booth with glowing canopy and sneeze guard)
function PromotionalKiosk({
  position,
  textureCache,
  customization,
}: {
  position: [number, number, number];
  textureCache: CanvasTextureCache;
  customization?: StandCustomizationConfig;
}) {
  const brandName = customization?.brandName?.trim() || 'Votre marque';
  const primaryColor = customization?.primaryColor || '#8b5cf6';
  const bannerTexture = textureCache.getBannerTexture(brandName, primaryColor);
  const layout = customization?.layout || 'SAMPLING';
  const hasLedGlow = customization?.accessories?.ledGlow ?? true;
  const hasRollup = customization?.accessories?.rollupBanner ?? true;
  const hasBrochure = customization?.accessories?.brochureRack ?? true;

  return (
    <group position={position}>
      {/* Base Floor Platform / Carpet */}
      <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.2, 0.06, 2.4]} />
        <meshStandardMaterial
          color={primaryColor}
          transparent
          opacity={0.32}
          roughness={0.45}
          metalness={0.08}
        />
      </mesh>

      {/* Main Counter */}
      <mesh position={[0, 0.55, 0.35]} castShadow receiveShadow>
        <boxGeometry args={[1.8, 0.95, 0.7]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.28} metalness={0.12} />
      </mesh>

      {/* Counter Top Wood Inlay */}
      <mesh position={[0, 1.04, 0.35]} castShadow>
        <boxGeometry args={[1.9, 0.05, 0.75]} />
        <meshStandardMaterial color="#b45309" roughness={0.35} metalness={0.04} />
      </mesh>

      {/* Front LED Glow Strip on Counter */}
      {hasLedGlow && (
        <mesh position={[0, 0.25, 0.71]}>
          <planeGeometry args={[1.6, 0.08]} />
          <meshBasicMaterial color={primaryColor} />
        </mesh>
      )}

      {/* Layout: SAMPLING (Dégustation & Présentoir) */}
      {layout === 'SAMPLING' && (
        <>
          {/* Acrylic / Glass Sneeze Guard */}
          <mesh position={[0, 1.3, 0.5]}>
            <boxGeometry args={[1.6, 0.5, 0.02]} />
            <meshPhysicalMaterial
              color="#ffffff"
              transparent
              opacity={0.35}
              roughness={0.08}
              transmission={0.92}
              thickness={0.05}
            />
          </mesh>
          {/* Product Tasting Display Podiums */}
          <mesh position={[-0.85, 0.45, -0.2]} castShadow receiveShadow>
            <cylinderGeometry args={[0.26, 0.26, 0.9, 24]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.3} metalness={0.05} />
          </mesh>
          <mesh position={[0.85, 0.45, -0.2]} castShadow receiveShadow>
            <cylinderGeometry args={[0.26, 0.26, 0.9, 24]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.3} metalness={0.05} />
          </mesh>
        </>
      )}

      {/* Layout: RECEPTION (Accueil / Conseil avec 2 tabourets) */}
      {layout === 'RECEPTION' && (
        <>
          {[-0.6, 0.6].map((sx, idx) => (
            <group key={idx} position={[sx, 0, -0.3]}>
              <mesh position={[0, 0.02, 0]} castShadow>
                <cylinderGeometry args={[0.22, 0.22, 0.04, 24]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.15} />
              </mesh>
              <mesh position={[0, 0.35, 0]} castShadow>
                <cylinderGeometry args={[0.025, 0.025, 0.68, 16]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.15} />
              </mesh>
              <mesh position={[0, 0.72, 0]} castShadow>
                <cylinderGeometry args={[0.2, 0.18, 0.08, 24]} />
                <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.1} />
              </mesh>
            </group>
          ))}
        </>
      )}

      {/* Layout: SHOWCASE (Lancement de produit avec vitrine surélevée) */}
      {layout === 'SHOWCASE' && (
        <group position={[0, 0.7, -0.2]}>
          <mesh position={[0, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.9, 0.8, 0.6]} />
            <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0.6, 0]}>
            <boxGeometry args={[0.8, 0.45, 0.5]} />
            <meshPhysicalMaterial
              color="#ffffff"
              transparent
              opacity={0.3}
              roughness={0.05}
              transmission={0.95}
              thickness={0.05}
            />
          </mesh>
        </group>
      )}

      {/* Accessory: Acrylic Literature/Brochure Stand */}
      {hasBrochure && (
        <group position={[-1.3, 0.5, 0.4]}>
          <mesh castShadow>
            <boxGeometry args={[0.32, 0.95, 0.22]} />
            <meshPhysicalMaterial
              color="#e2e8f0"
              transparent
              opacity={0.6}
              roughness={0.1}
              transmission={0.8}
            />
          </mesh>
        </group>
      )}

      {/* Accessory: Roll-up Brand Totem */}
      {hasRollup && (
        <group position={[1.35, 0.9, -0.4]}>
          <mesh position={[0, -0.87, 0]} castShadow>
            <boxGeometry args={[0.6, 0.06, 0.15]} />
            <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0, 0.01]} castShadow>
            <planeGeometry args={[0.55, 1.7]} />
            <meshStandardMaterial map={bannerTexture} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0, -0.04]}>
            <cylinderGeometry args={[0.012, 0.012, 1.8, 12]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.18} />
          </mesh>
        </group>
      )}

      {/* Canopy Vertical Support Pillars */}
      {([-1.2, 1.2] as const).flatMap((cx) =>
        ([-0.6, 0.8] as const).map((cz, i) => (
          <mesh key={`${cx}-${cz}-${i}`} position={[cx, 1.4, cz]} castShadow>
            <cylinderGeometry args={[0.035, 0.035, 2.7, 16]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.88} roughness={0.18} />
          </mesh>
        )),
      )}

      {/* Glowing Canopy / Header Box with dynamic brand color & name */}
      <group position={[0, 2.5, 0.1]}>
        <mesh castShadow>
          <boxGeometry args={[2.6, 0.55, 1.6]} />
          <meshStandardMaterial
            color={primaryColor}
            transparent
            opacity={0.7}
            roughness={0.2}
            metalness={0.1}
          />
        </mesh>
        {/* Front Banner Text Plane */}
        <mesh position={[0, 0, 0.81]}>
          <planeGeometry args={[2.2, 0.45]} />
          <meshBasicMaterial map={bannerTexture} />
        </mesh>
      </group>
    </group>
  );
}

// Modular Stand Booth for non-selected or reserved stands
function StandardStandBooth({
  width,
  depth,
  isSelected,
  isRecommended,
  textureCache,
  name,
}: {
  width: number;
  depth: number;
  isSelected: boolean;
  isRecommended?: boolean;
  textureCache: CanvasTextureCache;
  name: string;
}) {
  const bannerTexture = textureCache.getBannerTexture(name);

  return (
    <group>
      {/* Raised Flooring / Carpet Platform */}
      <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, 0.06, depth]} />
        <meshStandardMaterial
          color={isSelected ? '#7c3aed' : isRecommended ? '#ea580c' : '#475569'}
          roughness={0.42}
          metalness={0.08}
          transparent
          opacity={0.32}
        />
      </mesh>

      {/* Perimeter LED Accent Trim */}
      <mesh position={[0, 0.065, depth / 2]}>
        <boxGeometry args={[width, 0.02, 0.02]} />
        <meshBasicMaterial color={isSelected ? '#a855f7' : isRecommended ? '#fb923c' : '#38bdf8'} />
      </mesh>

      {/* Compact Reception / Demo Counter */}
      <mesh position={[0, 0.48, depth * 0.15]} castShadow receiveShadow>
        <boxGeometry args={[Math.min(1.4, width * 0.6), 0.86, 0.5]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.28} metalness={0.12} />
      </mesh>
      {/* Wood Top Inlay */}
      <mesh position={[0, 0.92, depth * 0.15]} castShadow>
        <boxGeometry args={[Math.min(1.48, width * 0.64), 0.04, 0.54]} />
        <meshStandardMaterial color="#b45309" roughness={0.38} metalness={0.04} />
      </mesh>

      {/* Vertical Roll-up Banner Stand at Back Corner */}
      <group position={[width * 0.32, 0.9, -depth * 0.3]}>
        {/* Metal Base Cassette */}
        <mesh position={[0, -0.87, 0]} castShadow>
          <boxGeometry args={[0.65, 0.06, 0.15]} />
          <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.2} />
        </mesh>
        {/* Banner Graphic Face */}
        <mesh position={[0, 0, 0.01]} castShadow>
          <planeGeometry args={[0.6, 1.7]} />
          <meshStandardMaterial map={bannerTexture} roughness={0.45} />
        </mesh>
        {/* Support Rod */}
        <mesh position={[0, 0, -0.04]}>
          <cylinderGeometry args={[0.012, 0.012, 1.8, 12]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.18} />
        </mesh>
      </group>
    </group>
  );
}

// Architectural Column / Pillar with Stainless Collar and Capital
function Column({
  position,
  height = 5.5,
  radius = 0.6,
}: {
  position: [number, number, number];
  height?: number;
  radius?: number;
}) {
  return (
    <group position={position}>
      {/* Base Plinth / Stainless Steel Collar */}
      <mesh position={[0, 0.15, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius + 0.08, radius + 0.12, 0.3, 32]} />
        <meshStandardMaterial color="#64748b" roughness={0.22} metalness={0.78} />
      </mesh>
      {/* Architectural Concrete / Polished Plaster Shaft */}
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, height, 32]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.45} metalness={0.04} />
      </mesh>
      {/* Capital Trim near Ceiling */}
      <mesh position={[0, height - 0.15, 0]} castShadow>
        <cylinderGeometry args={[radius + 0.1, radius, 0.3, 32]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.3} metalness={0.5} />
      </mesh>
    </group>
  );
}

// Mall Bench with Teak Slats & Black Steel Legs
function Bench({
  position,
  rotation = [0, 0, 0],
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
}) {
  return (
    <group position={position} rotation={rotation}>
      {/* Wooden Slats (3 individual slats for realistic wood texture and gaps) */}
      {[-0.18, 0, 0.18].map((offsetZ, i) => (
        <mesh key={i} position={[0, 0.45, offsetZ]} castShadow receiveShadow>
          <boxGeometry args={[2.2, 0.05, 0.15]} />
          <meshStandardMaterial color="#d97706" roughness={0.4} metalness={0.02} />
        </mesh>
      ))}
      {/* Black Powder-coated Steel Legs */}
      <mesh position={[-0.85, 0.22, 0]} castShadow>
        <boxGeometry args={[0.08, 0.44, 0.55]} />
        <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.8} />
      </mesh>
      <mesh position={[0.85, 0.22, 0]} castShadow>
        <boxGeometry args={[0.08, 0.44, 0.55]} />
        <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.8} />
      </mesh>
      {/* Crossbar */}
      <mesh position={[0, 0.15, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.02, 0.02, 1.7, 12]} />
        <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.8} />
      </mesh>
    </group>
  );
}

// Decorative Potted Ficus Plant with Architectural Planter
function PottedPlant({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Modern Planter Pot */}
      <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.42, 0.32, 0.8, 24]} />
        <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.1} />
      </mesh>
      {/* Soil Rim */}
      <mesh position={[0, 0.78, 0]} receiveShadow>
        <cylinderGeometry args={[0.39, 0.39, 0.05, 24]} />
        <meshStandardMaterial color="#1c1917" roughness={0.95} />
      </mesh>
      {/* Natural Foliage Clusters */}
      <mesh position={[0, 1.1, 0]} castShadow>
        <sphereGeometry args={[0.55, 16, 16]} />
        <meshStandardMaterial color="#15803d" roughness={0.35} metalness={0.02} />
      </mesh>
      <mesh position={[-0.15, 1.5, 0.1]} castShadow>
        <sphereGeometry args={[0.42, 16, 16]} />
        <meshStandardMaterial color="#16a34a" roughness={0.35} metalness={0.02} />
      </mesh>
      <mesh position={[0.18, 1.4, -0.12]} castShadow>
        <sphereGeometry args={[0.38, 16, 16]} />
        <meshStandardMaterial color="#22c55e" roughness={0.35} metalness={0.02} />
      </mesh>
    </group>
  );
}

// Storefront with Illuminated Sign and Architectural Portal
function Storefront({
  name,
  position,
  width = 4.8,
  textureCache,
}: {
  name: string;
  position: [number, number, number];
  width?: number;
  textureCache: CanvasTextureCache;
}) {
  const signTexture = textureCache.getSignTexture(name);

  return (
    <group position={position}>
      {/* Anthracite Aluminium Frame / Portal */}
      <mesh position={[0, 2.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[width, 4.4, 0.25]} />
        <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.6} />
      </mesh>

      {/* Recessed Warm Interior Store Box */}
      <mesh position={[0, 1.7, -0.3]} receiveShadow>
        <boxGeometry args={[width - 0.4, 3.2, 0.5]} />
        <meshStandardMaterial color="#0f172a" roughness={0.7} />
      </mesh>

      {/* Interior Warm Light Glow */}
      <mesh position={[0, 3.1, -0.1]}>
        <boxGeometry args={[width - 0.6, 0.06, 0.1]} />
        <meshStandardMaterial color="#fef08a" emissive="#fde047" emissiveIntensity={0.8} />
      </mesh>

      {/* Tinted Reflective Glass Window */}
      <mesh position={[0, 1.7, 0.06]}>
        <planeGeometry args={[width - 0.35, 3.2]} />
        <meshStandardMaterial
          color="#bfdbfe"
          transparent
          opacity={0.28}
          roughness={0.05}
          metalness={0.2}
        />
      </mesh>

      {/* Illuminated Header Sign */}
      <mesh position={[0, 3.8, 0.14]} castShadow>
        <planeGeometry args={[width - 0.6, 0.68]} />
        <meshBasicMaterial map={signTexture} />
      </mesh>
    </group>
  );
}

function CameraController({
  preset,
  selectedStandWorldPos,
  roomDepth,
}: {
  preset?: 'iso' | 'top' | 'front';
  selectedStandWorldPos?: [number, number, number] | null;
  roomDepth: number;
}) {
  const { camera } = useThree();
  const targetPos = useRef<THREE.Vector3 | null>(null);
  const targetLook = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    if (!preset) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (preset === 'top') {
      targetPos.current = new THREE.Vector3(0, 34, 0.1);
      targetLook.current = new THREE.Vector3(0, 0, 0);
    } else if (preset === 'front') {
      targetPos.current = new THREE.Vector3(0, 3.5, roomDepth / 2 + 5);
      targetLook.current = new THREE.Vector3(0, 1.5, 0);
    } else {
      targetPos.current = new THREE.Vector3(0, 16, 22);
      targetLook.current = new THREE.Vector3(0, 0.5, 0);
    }

    if (reducedMotion) {
      camera.position.copy(targetPos.current);
      camera.lookAt(targetLook.current);
      targetPos.current = null;
      targetLook.current = null;
    }
  }, [preset, roomDepth, camera]);

  useEffect(() => {
    if (!selectedStandWorldPos) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    targetLook.current = new THREE.Vector3(
      selectedStandWorldPos[0],
      1,
      selectedStandWorldPos[2],
    );
    targetPos.current = new THREE.Vector3(
      selectedStandWorldPos[0] + 4,
      5.5,
      selectedStandWorldPos[2] + 6,
    );

    if (reducedMotion) {
      camera.position.copy(targetPos.current);
      camera.lookAt(targetLook.current);
      targetPos.current = null;
      targetLook.current = null;
    }
  }, [selectedStandWorldPos, camera]);

  useFrame(() => {
    if (!targetPos.current) return;
    camera.position.lerp(targetPos.current, 0.08);
    if (camera.position.distanceTo(targetPos.current) < 0.1) {
      targetPos.current = null;
    }
  });

  return null;
}

export function Store3DScene({
  plan = CARREFOUR_FLOOR_PLAN,
  stands,
  selectedStandId,
  onSelectStand,
  drawMode,
  onPlaceStand,
  cameraPreset,
  customization,
}: Store3DSceneProps) {
  const [hoveredFloor, setHoveredFloor] = useState<[number, number] | null>(null);
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);

  const selectedStand = stands.find((s) => s.id === selectedStandId);
  const selectedStandWorldPos = useMemo(() => {
    if (!selectedStand?.floorSpot) return null;
    const pt = floorSpotToWorld(plan, selectedStand.floorSpot);
    return [pt.x, pt.y, pt.z] as [number, number, number];
  }, [selectedStand, plan]);

  const textureCache = useMemo(() => new CanvasTextureCache(), []);

  // Procedural tiled floor texture with realistic marble/terrazzo grain and roughness map
  const floorTextures = useMemo(() => {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = 512;
    roughCanvas.height = 512;
    const roughCtx = roughCanvas.getContext('2d');

    if (ctx && roughCtx) {
      const tileSize = size / 2;
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 2; c++) {
          const x = c * tileSize;
          const y = r * tileSize;

          // Ceramic tile base with subtle checker tone
          const isAlt = (r + c) % 2 === 1;
          ctx.fillStyle = isAlt ? '#f8fafc' : '#f1f5f9';
          ctx.fillRect(x, y, tileSize, tileSize);

          // Subtle terrazzo speckles
          ctx.fillStyle = isAlt ? 'rgba(148, 163, 184, 0.22)' : 'rgba(203, 213, 225, 0.28)';
          for (let i = 0; i < 30; i++) {
            const fx = x + ((i * 37) % (tileSize - 12)) + 6;
            const fy = y + ((i * 59) % (tileSize - 12)) + 6;
            const radius = (i % 3) * 0.7 + 0.8;
            ctx.beginPath();
            ctx.arc(fx, fy, radius, 0, Math.PI * 2);
            ctx.fill();
          }

          // Antialiased thin grout line
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 4;
          ctx.strokeRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
        }
      }

      // Roughness map: tiles polished (~0.18 roughness), grout matte (~0.65 roughness)
      const rTile = 512 / 2;
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 2; c++) {
          const x = c * rTile;
          const y = r * rTile;
          roughCtx.fillStyle = '#2e2e2e';
          roughCtx.fillRect(x, y, rTile, rTile);
          roughCtx.strokeStyle = '#a3a3a3';
          roughCtx.lineWidth = 4;
          roughCtx.strokeRect(x + 2, y + 2, rTile - 4, rTile - 4);
        }
      }
    }

    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(plan.widthM / 2, plan.depthM / 2);

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(plan.widthM / 2, plan.depthM / 2);

    return { map, roughnessMap };
  }, [plan.widthM, plan.depthM]);

  // Clean up WebGL textures on unmount to prevent GPU memory leaks
  useEffect(() => {
    return () => {
      textureCache.disposeAll();
      floorTextures.map.dispose();
      floorTextures.roughnessMap.dispose();
    };
  }, [textureCache, floorTextures]);

  const handleFloorClick = (e: ThreeEvent<MouseEvent>) => {
    if (!drawMode) return;
    e.stopPropagation();
    const { point } = e;
    const coords = worldToFloorSpot(plan, { x: point.x, z: point.z });
    onPlaceStand({ ...coords, surfaceArea: 10 });
  };

  const handleFloorPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!drawMode) {
      if (hoveredFloor) setHoveredFloor(null);
      return;
    }
    setHoveredFloor([e.point.x, e.point.z]);
  };

  return (
    <>
      <CameraController
        preset={cameraPreset}
        selectedStandWorldPos={selectedStandWorldPos}
        roomDepth={plan.depthM}
      />

      {/* Smooth Orbit Navigation */}
      <OrbitControls
        ref={controlsRef}
        makeDefault
        minDistance={8}
        maxDistance={50}
        maxPolarAngle={Math.PI / 2.05} // prevent going under floor
        minPolarAngle={Math.PI / 8}
        target={[0, 0.5, 0]}
        enableDamping
        dampingFactor={0.06}
      />

      {/* Offline Realistic Environment Lighting using Lightformers */}
      <Environment background={false}>
        {/* Main overhead longitudinal skylight */}
        <Lightformer
          form="rect"
          intensity={2.2}
          position={[0, (plan.heightM ?? 5.5) + 3, 0]}
          scale={[plan.widthM * 0.75, 4, 1]}
          rotation={[Math.PI / 2, 0, 0]}
          color="#ffffff"
        />
        {/* Soft side fill - warm mall gallery tone */}
        <Lightformer
          form="rect"
          intensity={1.4}
          position={[-plan.widthM * 0.3, (plan.heightM ?? 5.5) + 2, 0]}
          scale={[plan.widthM * 0.5, 3, 1]}
          rotation={[Math.PI / 2, 0, 0]}
          color="#fef3c7"
        />
        {/* Soft side fill - cool architectural tone */}
        <Lightformer
          form="rect"
          intensity={1.4}
          position={[plan.widthM * 0.3, (plan.heightM ?? 5.5) + 2, 0]}
          scale={[plan.widthM * 0.5, 3, 1]}
          rotation={[Math.PI / 2, 0, 0]}
          color="#e0f2fe"
        />
        {/* Central circular diffuse glow */}
        <Lightformer
          form="ring"
          intensity={1.6}
          position={[0, 14, 0]}
          scale={18}
          rotation={[Math.PI / 2, 0, 0]}
          color="#ffffff"
        />
      </Environment>

      {/* Primary Key Sunlight / Skylight with Soft Shadows */}
      <directionalLight
        position={[14, 20, 12]}
        intensity={1.1}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={0.5}
        shadow-camera-far={65}
        shadow-camera-left={-plan.widthM / 1.6}
        shadow-camera-right={plan.widthM / 1.6}
        shadow-camera-top={plan.depthM / 1.6}
        shadow-camera-bottom={-plan.depthM / 1.6}
        shadow-bias={-0.0001}
      />

      {/* Balanced Soft Ambient Light */}
      <ambientLight intensity={0.45} color="#f8fafc" />

      {/* Accent Point Lights at Key Hubs */}
      <pointLight position={[0, plan.heightM - 1, 0]} intensity={0.6} color="#e0e7ff" distance={25} />
      <pointLight
        position={[-plan.widthM / 3, plan.heightM - 1.2, -plan.depthM / 3]}
        intensity={0.5}
        color="#fef3c7"
        distance={20}
      />
      <pointLight
        position={[plan.widthM / 3, plan.heightM - 1.2, -plan.depthM / 3]}
        intensity={0.5}
        color="#e0f2fe"
        distance={20}
      />
      <pointLight
        position={[0, plan.heightM - 1.2, plan.depthM / 3]}
        intensity={0.5}
        color="#fae8ff"
        distance={20}
      />

      {/* Soft Contact Shadows on Floor under Stands & Furniture */}
      <ContactShadows
        position={[0, 0.015, 0]}
        opacity={0.7}
        scale={Math.max(plan.widthM, plan.depthM) + 6}
        blur={2.0}
        far={5}
        resolution={1024}
        color="#090d16"
      />

      {/* Floor with Realistic Ceramic Tiles & Roughness */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
        onClick={handleFloorClick}
        onPointerMove={handleFloorPointerMove}
      >
        <planeGeometry args={[plan.widthM, plan.depthM]} />
        <meshStandardMaterial
          map={floorTextures.map}
          roughnessMap={floorTextures.roughnessMap}
          roughness={0.22}
          metalness={0.06}
        />
      </mesh>

      {/* Perimeter Walls with Architectural Skirting / Baseboards */}
      {plan.walls.map((wall, idx) => (
        <group key={idx}>
          {/* Main Wall */}
          <mesh
            position={wall.position}
            rotation={[0, wall.rotationY ?? 0, 0]}
            receiveShadow
            castShadow
          >
            <boxGeometry args={wall.size} />
            <meshStandardMaterial color="#f8fafc" roughness={0.65} metalness={0.04} />
          </mesh>
          {/* Baseboard / Skirting Trim at Floor level */}
          <mesh
            position={[wall.position[0], 0.08, wall.position[2]]}
            rotation={[0, wall.rotationY ?? 0, 0]}
          >
            <boxGeometry args={[wall.size[0], 0.16, wall.size[2] + 0.03]} />
            <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.2} />
          </mesh>
        </group>
      ))}

      {/* Storefronts (purely data-driven from plan) */}
      {plan.shops.map((shop, idx) => (
        <Storefront
          key={idx}
          name={shop.name}
          position={[shop.rect.x, 0, shop.rect.z]}
          width={shop.rect.width}
          textureCache={textureCache}
        />
      ))}

      {/* Columns (purely data-driven from plan) */}
      {plan.columns.map((col, idx) => (
        <Column
          key={idx}
          position={col.position}
          height={plan.heightM}
          radius={col.radius ?? 0.6}
        />
      ))}

      {/* Benches (purely data-driven from plan) */}
      {plan.benches.map((bench, idx) => (
        <Bench
          key={idx}
          position={bench.position}
          rotation={[0, bench.rotationY ?? 0, 0]}
        />
      ))}

      {/* Potted Plants (purely data-driven from plan) */}
      {plan.plants.map((plant, idx) => (
        <PottedPlant key={idx} position={plant.position} />
      ))}

      {/* Live Drawing Cursor Preview */}
      {drawMode && hoveredFloor && (
        <group position={[hoveredFloor[0], 0.05, hoveredFloor[1]]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[3.2, 2.2]} />
            <meshBasicMaterial color="#3b82f6" transparent opacity={0.4} />
          </mesh>
        </group>
      )}

      {/* Render Stands on Floor */}
      {stands.map((stand) => {
        const [x, y, z] = floorSpotToWorld(plan, stand.floorSpot);
        const isSelected = stand.id === selectedStandId;
        const { width, depth } = getStandDimensions(stand.surfaceArea);
        const badgeTexture = textureCache.getBadgeTexture(
          stand.name,
          `${stand.status === 'ACTIVE' ? 'Libre' : 'Réservé'} · ${stand.surfaceArea} m²`,
          isSelected,
          stand.isRecommended,
        );

        return (
          <group key={stand.id} position={[x, y, z]}>
            {/* Ground Stand Footprint / Highlight Pad */}
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              position={[0, 0.005, 0]}
              receiveShadow
              onClick={(e) => {
                e.stopPropagation();
                onSelectStand(stand.id);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              <planeGeometry args={[width, depth]} />
              <meshStandardMaterial
                color={isSelected ? '#8b5cf6' : stand.isRecommended ? '#f97316' : '#ec4899'}
                transparent
                opacity={isSelected ? 0.45 : 0.22}
                roughness={0.3}
              />
            </mesh>

            {/* Stand Model: Either Full Featured Promotional Kiosk (if selected) or Modular Stand Booth */}
            {isSelected ? (
              <PromotionalKiosk
                position={[0, 0, 0]}
                textureCache={textureCache}
                customization={customization}
              />
            ) : (
              <StandardStandBooth
                width={width}
                depth={depth}
                isSelected={isSelected}
                isRecommended={stand.isRecommended}
                textureCache={textureCache}
                name={stand.name}
              />
            )}

            {/* Floating Billboard Label Badge */}
            <mesh
              position={[0, isSelected ? 3.3 : 2.2, 0]}
              onClick={(e) => {
                e.stopPropagation();
                onSelectStand(stand.id);
              }}
            >
              <planeGeometry args={[2.5, 0.98]} />
              <meshBasicMaterial map={badgeTexture} transparent />
            </mesh>
          </group>
        );
      })}
    </>
  );
}
