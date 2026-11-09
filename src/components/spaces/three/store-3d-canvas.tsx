import { objectTypes, type LayoutObject } from '@/lib/layouts/schema';
import type { StoreLayout } from '@/lib/layouts/schema';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { Component, useEffect, useRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Store3DScene, type Stand3D, type StandCustomizationConfig } from './store-3d-scene';
import type { FloorPlan } from '@/lib/spaces/floor-plan';

export interface Store3DCanvasProps {
  layout?: StoreLayout;
  onDropObject?: (type: LayoutObject['type'], x: number, z: number) => void;
  spaceStates?: Record<string, 'available' | 'reserved' | 'unavailable' | 'pending'>;
  plan?: FloorPlan;
  stands: Stand3D[];
  selectedStandId: string | null;
  onSelectStand: (id: string) => void;
  drawMode: boolean;
  onPlaceStand: (coords: { x: number; y: number; surfaceArea: number }) => void;
  customization?: StandCustomizationConfig;
  cameraPreset?: 'iso' | 'top' | 'front' | 'side' | 'focus';
  cameraRequest?: number;
}

function ObjectDropTarget({ onDrop }: { onDrop?: Store3DCanvasProps['onDropObject'] }) {
  const { gl, camera } = useThree();
  useEffect(() => {
    if (!onDrop) return;
    const canvas = gl.domElement;
    const over = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('application/x-thirdeye-object')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }
    };
    const drop = (event: DragEvent) => {
      const type = event.dataTransfer?.getData('application/x-thirdeye-object');
      if (!objectTypes.includes(type as LayoutObject['type'])) return;
      event.preventDefault(); event.stopPropagation();
      const rect = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), camera);
      const point = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      if (point) onDrop(type as LayoutObject['type'], point.x, point.z);
    };
    canvas.addEventListener('dragover', over); canvas.addEventListener('drop', drop);
    return () => { canvas.removeEventListener('dragover', over); canvas.removeEventListener('drop', drop); };
  }, [gl, camera, onDrop]);
  return null;
}

function CanvasResizeSync() {
  const setSize = useThree((s) => s.setSize);
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const loggedRef = useRef(false);

  useEffect(() => {
    // The canvas is mounted inside R3F's container div, which is inside our explicit relative wrapper
    const wrapper = gl.domElement.parentElement?.parentElement || gl.domElement.parentElement;
    if (!wrapper || typeof ResizeObserver === 'undefined') return;

    const syncSize = (width: number, height: number) => {
      if (width > 0 && height > 0) {
        setSize(width, height);
        invalidate();
        if (process.env.NODE_ENV !== 'production' && !loggedRef.current) {
          loggedRef.current = true;
          console.log(`[Store3DCanvas] Canvas size matched wrapper: ${width}x${height}px`);
        }
      }
    };

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        syncSize(Math.round(width), Math.round(height));
      }
    });

    ro.observe(wrapper);
    const rect = wrapper.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      syncSize(Math.round(rect.width), Math.round(rect.height));
    }

    return () => ro.disconnect();
  }, [gl, setSize, invalidate]);

  return null;
}

class CanvasBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export default function Store3DCanvas(props: Store3DCanvasProps) {
  const t = useTranslations('Twin');
  const fallback = <p role="status" className="p-4 text-muted-foreground">{t('webglError')}</p>;
  return (
    <CanvasBoundary fallback={fallback}>
    <Canvas
      fallback={fallback}
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [0, 16, 22], fov: 42 }}
      className="w-full h-full block"
      style={{
        background: '#070b14',
        width: '100%',
        height: '100%',
        position: 'absolute',
        inset: 0,
      }}
      gl={{
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.15,
        antialias: true,
      }}
      onCreated={({ gl }) => {
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = THREE.PCFShadowMap;
      }}
    >
      <CanvasResizeSync />
      <ObjectDropTarget onDrop={props.onDropObject} />
      <Store3DScene {...props} />
    </Canvas>
    </CanvasBoundary>
  );
}
