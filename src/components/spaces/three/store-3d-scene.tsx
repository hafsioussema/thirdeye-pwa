'use client';

import { useRef, useState, useMemo, useEffect } from 'react';
import { type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  DEFAULT_ROOM_DEPTH,
  DEFAULT_ROOM_HEIGHT,
  DEFAULT_ROOM_WIDTH,
  getStandDimensions,
  spotToWorld,
  worldToSpot,
} from '@/lib/spaces/stand-geometry';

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

interface Store3DSceneProps {
  stands: Stand3D[];
  selectedStandId: string | null;
  onSelectStand: (id: string) => void;
  drawMode: boolean;
  onPlaceStand: (coords: { x: number; y: number; surfaceArea: number }) => void;
  cameraPreset?: 'iso' | 'top' | 'front';
}

const ROOM_WIDTH = DEFAULT_ROOM_WIDTH;
const ROOM_DEPTH = DEFAULT_ROOM_DEPTH;
const ROOM_HEIGHT = DEFAULT_ROOM_HEIGHT;

function toWorldCoords(spot: { x: number; y: number }) {
  const { x, z } = spotToWorld(spot, ROOM_WIDTH, ROOM_DEPTH);
  return [x, 0.05, z] as const;
}

function fromWorldCoords(x: number, z: number) {
  return worldToSpot(x, z, ROOM_WIDTH, ROOM_DEPTH);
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

  getBannerTexture(text: string): THREE.CanvasTexture {
    const key = `banner|${text}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#7c3aed';
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 46px sans-serif';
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

// 3D Kiosk Booth Model (matching the center booth in reference picture)
function PromotionalKiosk({
  position,
  textureCache,
}: {
  position: [number, number, number];
  textureCache: CanvasTextureCache;
}) {
  const bannerTexture = textureCache.getBannerTexture('Votre marque');

  return (
    <group position={position}>
      {/* Base Floor Platform / Carpet */}
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[3.2, 0.06, 2.4]} />
        <meshStandardMaterial color="#6366f1" transparent opacity={0.25} />
      </mesh>

      {/* Main Counter */}
      <mesh position={[0, 0.55, 0.35]}>
        <boxGeometry args={[1.8, 0.95, 0.7]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.3} metalness={0.1} />
      </mesh>

      {/* Counter Top Wood Inlay */}
      <mesh position={[0, 1.04, 0.35]}>
        <boxGeometry args={[1.9, 0.05, 0.75]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.2} metalness={0.2} />
      </mesh>

      {/* Front LED Glow Strip on Counter */}
      <mesh position={[0, 0.25, 0.71]}>
        <planeGeometry args={[1.6, 0.08]} />
        <meshBasicMaterial color="#a855f7" />
      </mesh>

      {/* Acrylic / Glass Sneeze Guard */}
      <mesh position={[0, 1.3, 0.5]}>
        <boxGeometry args={[1.6, 0.5, 0.02]} />
        <meshPhysicalMaterial
          color="#ffffff"
          transparent
          opacity={0.35}
          roughness={0.1}
          transmission={0.9}
          thickness={0.05}
        />
      </mesh>

      {/* Canopy Vertical Support Pillars */}
      <mesh position={[-1.2, 1.4, -0.6]}>
        <cylinderGeometry args={[0.04, 0.04, 2.7, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
      </mesh>
      <mesh position={[1.2, 1.4, -0.6]}>
        <cylinderGeometry args={[0.04, 0.04, 2.7, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
      </mesh>
      <mesh position={[-1.2, 1.4, 0.8]}>
        <cylinderGeometry args={[0.04, 0.04, 2.7, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
      </mesh>
      <mesh position={[1.2, 1.4, 0.8]}>
        <cylinderGeometry args={[0.04, 0.04, 2.7, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
      </mesh>

      {/* Purple Glowing Canopy / Header Box ("Votre marque") */}
      <group position={[0, 2.5, 0.1]}>
        <mesh>
          <boxGeometry args={[2.6, 0.55, 1.6]} />
          <meshStandardMaterial
            color="#8b5cf6"
            transparent
            opacity={0.45}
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

      {/* Product Display Podium / Stool */}
      <mesh position={[-0.8, 0.4, -0.2]}>
        <cylinderGeometry args={[0.25, 0.25, 0.8, 24]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
      </mesh>
      <mesh position={[0.8, 0.4, -0.2]}>
        <cylinderGeometry args={[0.25, 0.25, 0.8, 24]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
      </mesh>
    </group>
  );
}

// Architectural Column / Pillar
function Column({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, ROOM_HEIGHT / 2, 0]}>
        <cylinderGeometry args={[0.6, 0.6, ROOM_HEIGHT, 32]} />
        <meshStandardMaterial color="#ffffff" roughness={0.25} metalness={0.05} />
      </mesh>
      {/* Plinth */}
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.7, 0.7, 0.2, 32]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.4} />
      </mesh>
    </group>
  );
}

// Mall Bench
function Bench({
  position,
  rotation = [0, 0, 0],
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
}) {
  return (
    <group position={position} rotation={rotation}>
      {/* Wooden Seat */}
      <mesh position={[0, 0.45, 0]}>
        <boxGeometry args={[2.2, 0.08, 0.6]} />
        <meshStandardMaterial color="#d4a373" roughness={0.5} />
      </mesh>
      {/* Legs */}
      <mesh position={[-0.8, 0.22, 0]}>
        <boxGeometry args={[0.1, 0.44, 0.5]} />
        <meshStandardMaterial color="#64748b" metalness={0.7} />
      </mesh>
      <mesh position={[0.8, 0.22, 0]}>
        <boxGeometry args={[0.1, 0.44, 0.5]} />
        <meshStandardMaterial color="#64748b" metalness={0.7} />
      </mesh>
    </group>
  );
}

// Decorative Potted Ficus Plant
function PottedPlant({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* White Pot */}
      <mesh position={[0, 0.4, 0]}>
        <cylinderGeometry args={[0.45, 0.35, 0.8, 24]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.3} />
      </mesh>
      {/* Foliage Spheres */}
      <mesh position={[0, 1.05, 0]}>
        <sphereGeometry args={[0.55, 16, 16]} />
        <meshStandardMaterial color="#22c55e" roughness={0.7} />
      </mesh>
      <mesh position={[-0.15, 1.45, 0.1]}>
        <sphereGeometry args={[0.45, 16, 16]} />
        <meshStandardMaterial color="#16a34a" roughness={0.7} />
      </mesh>
      <mesh position={[0.15, 1.35, -0.1]}>
        <sphereGeometry args={[0.4, 16, 16]} />
        <meshStandardMaterial color="#4ade80" roughness={0.7} />
      </mesh>
    </group>
  );
}

// Storefront with Illuminated Sign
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
      {/* Back Wall Panel */}
      <mesh position={[0, 2.2, 0]}>
        <boxGeometry args={[width, 4.4, 0.2]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
      </mesh>

      {/* Recessed Shop Window Glass */}
      <mesh position={[0, 1.6, 0.05]}>
        <planeGeometry args={[width - 0.4, 3]} />
        <meshPhysicalMaterial
          color="#94a3b8"
          transmission={0.8}
          transparent
          opacity={0.3}
          roughness={0.1}
        />
      </mesh>

      {/* Illuminated Header Sign Box */}
      <mesh position={[0, 3.8, 0.18]}>
        <planeGeometry args={[width - 0.6, 0.7]} />
        <meshBasicMaterial map={signTexture} />
      </mesh>
    </group>
  );
}

export function Store3DScene({
  stands,
  selectedStandId,
  onSelectStand,
  drawMode,
  onPlaceStand,
}: Store3DSceneProps) {
  const [hoveredFloor, setHoveredFloor] = useState<[number, number] | null>(null);
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);

  const textureCache = useMemo(() => new CanvasTextureCache(), []);

  // Custom tiled floor texture created programmatically
  const floorGrid = useMemo(() => {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 3;
      ctx.strokeRect(0, 0, size, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(ROOM_WIDTH, ROOM_DEPTH);
    return texture;
  }, []);

  // Clean up WebGL textures on unmount to prevent GPU memory leaks
  useEffect(() => {
    return () => {
      textureCache.disposeAll();
      floorGrid.dispose();
    };
  }, [textureCache, floorGrid]);

  const handleFloorClick = (e: ThreeEvent<MouseEvent>) => {
    if (!drawMode) return;
    e.stopPropagation();
    const { point } = e;
    const coords = fromWorldCoords(point.x, point.z);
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
      {/* Smooth Orbit Navigation */}
      <OrbitControls
        ref={controlsRef}
        makeDefault
        minDistance={8}
        maxDistance={45}
        maxPolarAngle={Math.PI / 2.05} // prevent going under floor
        minPolarAngle={Math.PI / 8}
        target={[0, 0.5, 0]}
        enableDamping
        dampingFactor={0.06}
      />

      {/* Lighting */}
      <ambientLight intensity={0.8} color="#ffffff" />
      <directionalLight
        position={[10, 18, 12]}
        intensity={1.2}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />
      <pointLight position={[0, 5, 0]} intensity={0.6} color="#e0e7ff" distance={20} />
      <pointLight position={[-10, 4.5, -8]} intensity={0.5} color="#fae8ff" distance={15} />
      <pointLight position={[10, 4.5, -8]} intensity={0.5} color="#fae8ff" distance={15} />

      {/* Floor */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
        onClick={handleFloorClick}
        onPointerMove={handleFloorPointerMove}
      >
        <planeGeometry args={[ROOM_WIDTH, ROOM_DEPTH]} />
        <meshStandardMaterial map={floorGrid} roughness={0.3} metalness={0.05} />
      </mesh>

      {/* Perimeter Walls */}
      {/* Back Wall with Storefronts */}
      <mesh position={[0, ROOM_HEIGHT / 2, -ROOM_DEPTH / 2]}>
        <boxGeometry args={[ROOM_WIDTH, ROOM_HEIGHT, 0.2]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.6} />
      </mesh>

      {/* Left Wall */}
      <mesh position={[-ROOM_WIDTH / 2, ROOM_HEIGHT / 2, 0]} rotation={[0, Math.PI / 2, 0]}>
        <boxGeometry args={[ROOM_DEPTH, ROOM_HEIGHT, 0.2]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.6} />
      </mesh>

      {/* Right Wall */}
      <mesh position={[ROOM_WIDTH / 2, ROOM_HEIGHT / 2, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <boxGeometry args={[ROOM_DEPTH, ROOM_HEIGHT, 0.2]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.6} />
      </mesh>

      {/* Back Storefronts */}
      <Storefront name="MODA 21" position={[-10.5, 0, -ROOM_DEPTH / 2 + 0.2]} textureCache={textureCache} />
      <Storefront name="PHARMA+" position={[-3.5, 0, -ROOM_DEPTH / 2 + 0.2]} textureCache={textureCache} />
      <Storefront name="SPORT ZONE" position={[3.5, 0, -ROOM_DEPTH / 2 + 0.2]} textureCache={textureCache} />
      <Storefront name="CAFÉ LAC" position={[10.5, 0, -ROOM_DEPTH / 2 + 0.2]} textureCache={textureCache} />

      {/* Columns */}
      <Column position={[-4.5, 0, 1]} />
      <Column position={[4.5, 0, 1]} />

      {/* Benches */}
      <Bench position={[-7.5, 0, 1.2]} />
      <Bench position={[7.5, 0, 1.2]} />

      {/* Potted Plants */}
      <PottedPlant position={[-13.5, 0, -ROOM_DEPTH / 2 + 2.5]} />
      <PottedPlant position={[13.5, 0, -ROOM_DEPTH / 2 + 2.5]} />
      <PottedPlant position={[-13.5, 0, ROOM_DEPTH / 2 - 4.5]} />
      <PottedPlant position={[13.5, 0, ROOM_DEPTH / 2 - 4.5]} />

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
        const [x, y, z] = toWorldCoords(stand.floorSpot);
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
                opacity={isSelected ? 0.45 : 0.25}
                roughness={0.4}
              />
            </mesh>

            {/* Dashed Outline Box Frame */}
            <lineSegments rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
              <edgesGeometry args={[new THREE.PlaneGeometry(width, depth)]} />
              <lineBasicMaterial
                color={isSelected ? '#a855f7' : stand.isRecommended ? '#ea580c' : '#f43f5e'}
                linewidth={2}
              />
            </lineSegments>

            {/* 3D Kiosk Booth on Selected Stand or Entrée */}
            {isSelected && <PromotionalKiosk position={[0, 0, 0]} textureCache={textureCache} />}

            {/* Floating Billboard Label Badge (Matching reference screenshot) */}
            <mesh
              position={[0, isSelected ? 3.3 : 1.9, 0]}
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
              <planeGeometry args={[3.2, 1.25]} />
              <meshBasicMaterial map={badgeTexture} transparent />
            </mesh>
          </group>
        );
      })}
    </>
  );
}
