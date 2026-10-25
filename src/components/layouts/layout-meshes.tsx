'use client';
import { Billboard, Instances, Instance } from '@react-three/drei';
import { useTranslations } from 'next-intl';
import { CanvasTextureCache, PromotionalKiosk } from '@/components/spaces/three/promotional-kiosk';
import { useMemo, useEffect } from 'react';
import * as THREE from 'three';
import { wallSegments } from '@/lib/layouts/geometry';
import type { StoreLayout } from '@/lib/layouts/schema';

export function LayoutMeshes({ layout, selected, onSelect, spaceStates }: { layout: StoreLayout; selected: string | null; onSelect: (id: string) => void; spaceStates?: Record<string, 'available' | 'reserved' | 'unavailable' | 'pending'> }) {
  const t = useTranslations('Twin');
  const textureCache = useMemo(() => new CanvasTextureCache(), []);
  useEffect(() => () => textureCache.disposeAll(), [textureCache]);
  const colors = useMemo(() => {
    const style = getComputedStyle(document.documentElement);
    const token = (key: string) => new THREE.Color(style.getPropertyValue(key).trim());
    return { primary: token('--primary'), danger: token('--danger-fg'), muted: token('--ink-muted'), surface: token('--surface'), warning: token('--warning-fg') };
  }, []);
  return <group>{layout.objects.filter(o => o.visible).map(o => {
    const flat = ['zone', 'restricted', 'aisle', 'entrance'].includes(o.type);
    const status = o.linkedSpaceId ? spaceStates?.[o.linkedSpaceId] : undefined;
    const color = o.material === 'brand' ? colors.primary : status === 'reserved' ? colors.danger : status === 'unavailable' || status === 'pending' ? colors.warning : selected === o.id ? colors.primary : flat ? colors.warning : ['shelf', 'fridge', 'freezer', 'checkout'].includes(o.type) ? colors.surface : colors.muted;
    return <group key={o.id} position={[o.x, 0, o.z]} rotation={[0, o.rotation, 0]} onClick={e => { e.stopPropagation(); onSelect(o.id); }}>
      {o.type === 'wall' ? <group>{wallSegments(o, layout.objects).map((segment, index) => <mesh key={index} position={[segment.x, segment.y, 0]} castShadow receiveShadow><boxGeometry args={[segment.width, segment.height, o.depth]} /><meshStandardMaterial color={color} roughness={0.8} /></mesh>)}</group> : ['stand', 'sampling', 'kiosk'].includes(o.type) ? <group scale={[o.width / 3.2, o.height / 2.8, o.depth / 2.4]}><PromotionalKiosk position={[0, 0, 0]} textureCache={textureCache} customization={{ brandName: o.name, primaryColor: `#${colors.primary.getHexString()}`, layout: o.type === 'sampling' ? 'SAMPLING' : 'RECEPTION', accessories: { ledGlow: false, brochureRack: false, rollupBanner: true } }} /></group> : o.type === 'shelf' ? <group>
        <mesh position={[0, o.height / 2, -o.depth / 2 + 0.025]} castShadow><boxGeometry args={[o.width, o.height, 0.05]} /><meshStandardMaterial color={colors.surface} roughness={0.65} /></mesh>
        {[-1, 1].map(side => <mesh key={side} position={[side * (o.width / 2 - 0.025), o.height / 2, 0]} castShadow><boxGeometry args={[0.05, o.height, o.depth]} /><meshStandardMaterial color={colors.muted} metalness={0.5} roughness={0.4} /></mesh>)}
        {[0.08, 0.32, 0.56, 0.8].map(level => <group key={level}><mesh position={[0, o.height * level, 0]} castShadow receiveShadow><boxGeometry args={[o.width, 0.05, o.depth]} /><meshStandardMaterial color={color} roughness={0.5} /></mesh></group>)}
      </group> : o.polygon ? <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow><shapeGeometry args={[new THREE.Shape(o.polygon.map(p => new THREE.Vector2(p.x, -p.z)))]} /><meshStandardMaterial color={color} transparent opacity={0.35} side={THREE.DoubleSide} /></mesh> : <mesh position={[0, flat ? 0.03 : o.height / 2 + 0.025, 0]} castShadow={!flat} receiveShadow>
        {o.type === 'column' ? <cylinderGeometry args={[o.width / 2, o.width / 2, o.height, 16]} /> : <boxGeometry args={[o.width, flat ? 0.05 : o.height, o.depth]} />}
        <meshStandardMaterial color={color} roughness={o.material === 'matte' || flat ? 0.9 : 0.55} metalness={o.material === 'metal' ? 0.8 : ['fridge', 'freezer', 'checkout'].includes(o.type) ? 0.35 : 0.05} transparent={flat} opacity={flat ? 0.25 : 1} />
      </mesh>}
      {['fridge', 'display'].includes(o.type) && [0.2, 0.45, 0.7, 0.95].map(f => <mesh key={f} position={[0, o.height * f, o.depth / 2 + 0.01]} castShadow><boxGeometry args={[o.width, 0.04, 0.06]} /><meshStandardMaterial color={colors.muted} roughness={0.4} metalness={0.4} /></mesh>)}
      {status && <Billboard position={[0, o.height + 0.6, 0]}><mesh><planeGeometry args={[2.8, 1]} /><meshBasicMaterial map={textureCache.getBadgeTexture(o.name, t(status), selected === o.id)} transparent /></mesh></Billboard>}
    </group>;
  })}
    <Instances limit={16000} castShadow receiveShadow><boxGeometry /><meshStandardMaterial roughness={0.7} />
      {layout.objects.filter(o => o.visible && o.type === 'shelf').map(o => <group key={o.id} position={[o.x, 0, o.z]} rotation={[0, o.rotation, 0]}>{[0.08, 0.32, 0.56, 0.8].flatMap(level => [-0.3, -0.1, 0.1, 0.3].map((x, index) => <Instance key={`${level}:${x}`} position={[x * o.width, o.height * level + o.height * 0.08, o.depth * 0.15]} scale={[o.width * 0.15, o.height * 0.13, o.depth * 0.5]} color={index % 2 ? colors.primary : colors.warning} onClick={e => { e.stopPropagation(); onSelect(o.id); }} />))}</group>)}
    </Instances>
  </group>;
}
