// The person walking in the store: where they are, where they look, and how they move (along a path, turning to a
// promoter, or with the keyboard). Plan metres; `apply` puts the three.js camera at their eyes.
import type { Camera } from "three";
import type { AB } from "../store-floor";
import { type Grid, isFree } from "./nav";

/** Eye height of a standing adult. */
export const EYE = 1.65;
export const WALK_SPEED = 1.5;
export const ROUND_SPEED = 2.4;
/** How fast the view turns towards where it should look (per second). */
const TURN = 4.5;
const PITCH_MAX = 0.6;
const REST_PITCH = -0.05;

const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

export class Walker {
  pos: AB;
  /** 0 looks straight into the store (+b); positive turns to the right. */
  yaw: number;
  pitch = REST_PITCH;
  paused = false;
  /** Keys held down: forward, back, left, right (turn), strafe-left, strafe-right, fast. */
  keys = new Set<"fwd" | "back" | "turnL" | "turnR" | "left" | "right" | "fast">();
  /** The phone's on-screen joystick: x to the right, y forwards, each -1 to 1. */
  private stick = { x: 0, y: 0 };
  private path: AB[] | null = null;
  private next = 0;
  private speed = WALK_SPEED;
  private arrive: (() => void) | null = null;
  private aim: { yaw: number; pitch: number; done: (() => void) | null } | null = null;

  constructor(private grid: Grid, start: AB, yaw = 0) {
    this.pos = { ...start };
    this.yaw = yaw;
  }

  /** Walk on another grid (the scanned store, or the drawn one). */
  setGrid(grid: Grid) {
    this.grid = grid;
  }


  /** Walk along `path` (its first point is where we are), then call `onArrive`. */
  walk(path: AB[], speed: number, onArrive?: () => void) {
    this.path = path.length > 1 ? path : null;
    this.next = 1;
    this.speed = speed;
    this.aim = null;
    this.arrive = onArrive ?? null;
    if (!this.path) onArrive?.();
  }

  /** Turn to look at a point (at `height` above the floor), then call `onDone`. */
  lookAt(p: AB, height: number, onDone?: () => void) {
    const da = p.a - this.pos.a;
    const db = p.b - this.pos.b;
    this.aim = { yaw: Math.atan2(da, db), pitch: Math.atan2(height - EYE, Math.hypot(da, db)), done: onDone ?? null };
  }

  /** Be there at once (reduced motion), looking at `look` if given. */
  teleport(p: AB, look?: AB, height = 1.55) {
    this.stop();
    this.pos = { ...p };
    if (look) {
      const da = look.a - p.a;
      const db = look.b - p.b;
      this.yaw = Math.atan2(da, db);
      this.pitch = Math.atan2(height - EYE, Math.hypot(da, db));
    }
  }

  /** Pause or resume (the guided round's pause button). */
  pause(on: boolean) {
    this.paused = on;
  }

  stop() {
    this.path = null;
    this.arrive = null;
    this.aim = null;
  }

  /** Joystick input; (0, 0) when released. */
  setStick(x: number, y: number) {
    this.stick = { x, y };
    if (x || y) {
      this.path = null;
      this.arrive = null;
      this.aim = null;
    }
  }

  /** Look where the phone points (gyroscope), in radians. */
  setLook(yaw: number, pitch: number) {
    this.aim = null;
    this.yaw = wrap(yaw);
    this.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, pitch));
  }

  /** Drag to look around (pixels). */
  drag(dx: number, dy: number) {
    this.aim = null;
    this.yaw = wrap(this.yaw + dx * 0.0045);
    this.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, this.pitch - dy * 0.0035));
  }

  get walking() {
    return this.path !== null;
  }

  /** Advance by `dt` seconds. True while something still moves (the scene needs another frame). */
  update(dt: number): boolean {
    if (this.paused) return false;
    let busy = false;
    if (this.path) {
      busy = true;
      let step = this.speed * dt;
      while (step > 0 && this.path) {
        const target = this.path[this.next];
        const da = target.a - this.pos.a;
        const db = target.b - this.pos.b;
        const dist = Math.hypot(da, db);
        if (dist <= step) {
          this.pos = { ...target };
          step -= dist;
          this.next++;
          if (this.next >= this.path.length) {
            const done = this.arrive;
            this.path = null;
            this.arrive = null;
            done?.();
          }
        } else {
          this.pos = { a: this.pos.a + (da / dist) * step, b: this.pos.b + (db / dist) * step };
          step = 0;
        }
      }
      // Look where we are going: a point a little ahead on the path.
      if (this.path) {
        const ahead = this.path[Math.min(this.next, this.path.length - 1)];
        const da = ahead.a - this.pos.a;
        const db = ahead.b - this.pos.b;
        if (Math.hypot(da, db) > 0.3) this.turnTowards(Math.atan2(da, db), REST_PITCH, dt);
      }
    }
    if (this.aim) {
      busy = true;
      this.turnTowards(this.aim.yaw, this.aim.pitch, dt);
      if (Math.abs(wrap(this.aim.yaw - this.yaw)) < 0.01 && Math.abs(this.aim.pitch - this.pitch) < 0.01) {
        const done = this.aim.done;
        this.aim = null;
        done?.();
      }
    }
    const stick = Math.hypot(this.stick.x, this.stick.y) > 0.12;
    if ((this.keys.size || stick) && !this.path) {
      busy = true;
      const turn = (this.keys.has("turnR") ? 1 : 0) - (this.keys.has("turnL") ? 1 : 0);
      this.yaw = wrap(this.yaw + turn * 1.6 * dt);
      const fwd = (this.keys.has("fwd") ? 1 : 0) - (this.keys.has("back") ? 1 : 0) + (stick ? this.stick.y : 0);
      const side = (this.keys.has("right") ? 1 : 0) - (this.keys.has("left") ? 1 : 0) + (stick ? this.stick.x : 0);
      if (fwd || side) {
        const v = WALK_SPEED * (this.keys.has("fast") ? 2 : 1) * dt;
        const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
        const da = (s * fwd + c * side) * v;
        const db = (c * fwd - s * side) * v;
        this.move(da, db);
      }
    }
    return busy;
  }

  /** Move by (da, db), sliding along shelves and walls instead of going through them. */
  private move(da: number, db: number) {
    const probe = (a: number, b: number) => {
      const len = Math.hypot(a, b) || 1;
      return isFree(this.grid, { a: this.pos.a + a + (a / len) * 0.15, b: this.pos.b + b + (b / len) * 0.15 });
    };
    if (probe(da, db)) this.pos = { a: this.pos.a + da, b: this.pos.b + db };
    else if (da && probe(da, 0)) this.pos = { a: this.pos.a + da, b: this.pos.b };
    else if (db && probe(0, db)) this.pos = { a: this.pos.a, b: this.pos.b + db };
  }

  private turnTowards(yaw: number, pitch: number, dt: number) {
    const k = 1 - Math.exp(-TURN * dt);
    const dy = wrap(yaw - this.yaw);
    this.yaw = Math.abs(dy) < 0.005 ? yaw : wrap(this.yaw + dy * k);
    this.pitch = Math.abs(pitch - this.pitch) < 0.005 ? pitch : this.pitch + (pitch - this.pitch) * k;
  }

  /** Put the camera at the walker's eyes. */
  apply(camera: Camera) {
    const { a, b } = this.pos;
    const cp = Math.cos(this.pitch);
    camera.position.set(a, EYE, -b);
    camera.lookAt(a + Math.sin(this.yaw) * cp, EYE + Math.sin(this.pitch), -(b + Math.cos(this.yaw) * cp));
  }
}
