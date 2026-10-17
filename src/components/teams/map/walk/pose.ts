// How a promoter stands and moves behind their counter: breathing and a slight sway, the head turning to whoever
// comes close, a wave when the manager's round arrives, then a hand towards the products. Pure (angles in radians,
// time in seconds), so it is unit tested; promoter.tsx applies it to the figure's joints.
//
// Joints hang down (-y) from their pivot; the figure faces +z. Rotation z swings an arm sideways (negative raises the
// right arm, which is on -x), rotation x swings it forwards (negative = to the front).

export type Arm = { x: number; z: number; foreX: number; foreZ: number };
export type Pose = {
  /** Hips sideways (m) and roll: the weight shifting from one foot to the other. */
  hipsX: number;
  hipsRoll: number;
  /** Chest height scale: breathing. */
  chest: number;
  torsoYaw: number;
  headYaw: number;
  left: Arm;
  right: Arm;
};

/** The wave, then the hand towards the products, then back to rest (seconds). */
export const WAVE = 2.2;
export const PRESENT = 1.8;
export const GREETING = WAVE + PRESENT + 0.6;
/** Further than this, a promoter does not turn to look at you (m). */
export const LOOK_RANGE = 10;
const HEAD_MAX = 1.05;

const REST_LEFT: Arm = { x: 0.06, z: 0.11, foreX: -0.22, foreZ: 0 };
const REST_RIGHT: Arm = { x: 0.06, z: -0.11, foreX: -0.22, foreZ: 0 };
const WAVING: Arm = { x: -0.25, z: -2.45, foreX: 0, foreZ: 0 };
const PRESENTING: Arm = { x: -1.05, z: -0.32, foreX: -0.45, foreZ: 0.2 };

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const mix = (a: Arm, b: Arm, k: number): Arm => ({
  x: a.x + (b.x - a.x) * k,
  z: a.z + (b.z - a.z) * k,
  foreX: a.foreX + (b.foreX - a.foreX) * k,
  foreZ: a.foreZ + (b.foreZ - a.foreZ) * k,
});

/** Where the head turns to face a point at `x` (to the promoter's left) and `z` (in front), or 0 when it is too far. */
export function lookYaw(x: number, z: number): number {
  if (Math.hypot(x, z) > LOOK_RANGE || z < -0.2) return 0;
  return Math.max(-HEAD_MAX, Math.min(HEAD_MAX, Math.atan2(x, z)));
}

/**
 * The pose at time `t`. `phase` desynchronises promoters; `look` is the head's target yaw (lookYaw); `greeting` is the
 * time since the round arrived at this stand, or null. With `still` (reduced motion) nothing moves by itself: no
 * breathing, no sway, no wave; the head still faces you.
 */
export function pose(t: number, phase: number, look: number, greeting: number | null, still: boolean): Pose {
  const breath = still ? 0 : Math.sin(t * 1.7 + phase);
  const sway = still ? 0 : Math.sin(t * 0.45 + phase * 2);
  let right = { ...REST_RIGHT, z: REST_RIGHT.z - 0.02 * breath };
  const left = { ...REST_LEFT, z: REST_LEFT.z + 0.02 * breath };
  if (greeting !== null && !still && greeting < GREETING) {
    if (greeting < WAVE) {
      // Up in 0.35 s, a hand waving side to side, and down towards the products.
      right = mix(right, WAVING, smooth(greeting / 0.35));
      right.foreZ = Math.sin(greeting * 11) * 0.45 * smooth((WAVE - greeting) / 0.3);
    } else if (greeting < WAVE + PRESENT) {
      right = mix(WAVING, PRESENTING, smooth((greeting - WAVE) / 0.45));
    } else {
      right = mix(PRESENTING, right, smooth((greeting - WAVE - PRESENT) / 0.6));
    }
  }
  return {
    hipsX: 0.014 * sway,
    hipsRoll: 0.022 * sway,
    chest: 1 + 0.012 * breath,
    torsoYaw: look * 0.28,
    headYaw: look * 0.72,
    left,
    right,
  };
}

/** True while the pose changes by itself and the scene needs frames (the greeting); breathing alone never asks. */
export const animating = (greeting: number | null, still: boolean) => !still && greeting !== null && greeting < GREETING;
