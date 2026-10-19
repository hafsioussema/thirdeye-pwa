import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { Store3DScene, type Stand3D, type StandCustomizationConfig } from './store-3d-scene';
import type { FloorPlan } from '@/lib/spaces/floor-plan';

export interface Store3DCanvasProps {
  plan?: FloorPlan;
  stands: Stand3D[];
  selectedStandId: string | null;
  onSelectStand: (id: string) => void;
  drawMode: boolean;
  onPlaceStand: (coords: { x: number; y: number; surfaceArea: number }) => void;
  customization?: StandCustomizationConfig;
  cameraPreset?: 'iso' | 'top' | 'front';
}

export default function Store3DCanvas(props: Store3DCanvasProps) {
  return (
    <Canvas
      shadows
      camera={{ position: [0, 16, 22], fov: 42 }}
      className="w-full h-full"
      style={{ background: '#070b14' }}
      gl={{
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.15,
        antialias: true,
      }}
      onCreated={({ gl }) => {
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
      }}
    >
      <Store3DScene {...props} />
    </Canvas>
  );
}
