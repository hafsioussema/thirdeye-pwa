import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { Store3DScene, type Stand3D } from './store-3d-scene';
import type { FloorPlan } from '@/lib/spaces/floor-plan';

export interface Store3DCanvasProps {
  plan?: FloorPlan;
  stands: Stand3D[];
  selectedStandId: string | null;
  onSelectStand: (id: string) => void;
  drawMode: boolean;
  onPlaceStand: (coords: { x: number; y: number; surfaceArea: number }) => void;
}

export default function Store3DCanvas(props: Store3DCanvasProps) {
  return (
    <Canvas
      shadows
      camera={{ position: [0, 16, 22], fov: 42 }}
      className="w-full h-full"
      style={{ background: '#0b0f19' }}
      onCreated={({ gl }) => {
        gl.shadowMap.type = THREE.PCFShadowMap;
      }}
    >
      <Store3DScene {...props} />
    </Canvas>
  );
}
