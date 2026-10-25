'use client';

import * as THREE from 'three';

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

/**
 * Cache for procedurally generated 2D canvas textures mapped onto 3D meshes.
 * Avoids re-creating canvases & textures on every frame and disposes all GPU memory on unmount.
 */
export class CanvasTextureCache {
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
        ctx.fillText('★ SUGGÉRÉ', 256, 168);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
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
    texture.colorSpace = THREE.SRGBColorSpace;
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
    texture.colorSpace = THREE.SRGBColorSpace;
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

/**
 * 3D Promotional Kiosk / Booth model with brand customization.
 * Reused in both the Store 3D studio and the booking stand preview.
 */
export function PromotionalKiosk({
  position = [0, 0, 0],
  textureCache,
  customization,
}: {
  position?: [number, number, number];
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
