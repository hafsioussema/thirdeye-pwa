import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Placement } from "@/lib/logistics/load-plan";
import type { Cargo } from "@/lib/logistics/vehicles";

/**
 * The load plan in 3D (lot 3), drawn with three.js: the van's load space as a wire box (cab wall shaded, floor), each
 * piece a block in its stop's colour with the stop number on its top and on the side facing the doors. Turned with a
 * finger or the mouse; redrawn only when something changes (battery). Plan axes in cm: x cab to doors, y left to right,
 * z up; three.js: X along the van, Y up, Z across, in metres.
 */

export type LoadView = "doors" | "top" | "side";
export type LoadColors = { fills: string[]; texts: string[]; edge: string; floor: string; ring: string };

const M = 0.01; // cm to m

function label(n: number, fill: string, text: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = fill;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = text;
  g.font = "bold 72px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(n), 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class LoadScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
  private controls: OrbitControls;
  private pieces: THREE.Object3D[] = [];
  private ring: THREE.LineSegments;
  private observer: ResizeObserver;
  private size: { L: number; W: number; H: number };

  constructor(private el: HTMLElement, cargo: Cargo, placements: Placement[], colors: LoadColors) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.style.display = "block";
    el.appendChild(this.renderer.domElement);
    const [L, W, H] = [cargo.l * M, cargo.w * M, cargo.h * M];
    this.size = { L, W, H };

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f94, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(L, H * 3, W * 2);
    this.scene.add(sun);

    // The load space: wire box, floor, and the cab wall (x = 0) shaded so "the back" reads at a glance.
    const shell = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(L, H, W)), new THREE.LineBasicMaterial({ color: colors.edge }));
    shell.position.set(0, H / 2, 0);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(L, W), new THREE.MeshStandardMaterial({ color: colors.floor, side: THREE.DoubleSide }));
    floor.rotation.x = -Math.PI / 2;
    const cab = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: colors.edge, transparent: true, opacity: 0.18, side: THREE.DoubleSide }));
    cab.rotation.y = Math.PI / 2;
    cab.position.set(-L / 2, H / 2, 0);
    this.scene.add(shell, floor, cab);

    for (const p of placements) {
      const i = (p.stop - 1 + colors.fills.length * 10) % colors.fills.length;
      const plain = new THREE.MeshStandardMaterial({ color: colors.fills[i], roughness: 0.7 });
      const tagged = new THREE.MeshStandardMaterial({ map: label(p.stop, colors.fills[i], colors.texts[i]), roughness: 0.7 });
      // Faces: +X (doors), -X, +Y (top), -Y, +Z, -Z.
      const box = new THREE.Mesh(new THREE.BoxGeometry(p.dx * M * 0.97, p.dz * M * 0.97, p.dy * M * 0.97), [tagged, plain, tagged, plain, plain, plain]);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: colors.edge }));
      const piece = new THREE.Group().add(box, edges);
      piece.position.set((p.x + p.dx / 2) * M - L / 2, (p.z + p.dz / 2) * M, (p.y + p.dy / 2) * M - W / 2);
      this.pieces.push(piece);
      this.scene.add(piece);
    }

    // The piece of the current step, outlined.
    this.ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: colors.ring }));
    this.ring.visible = false;
    this.scene.add(this.ring);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, H / 3, 0);
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02; // never under the floor
    this.controls.addEventListener("change", () => this.render());

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(el);
    this.resize();
    this.view("doors");
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.el;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  private render() {
    this.renderer.render(this.scene, this.camera);
  }

  /** Pieces 1..n shown (the loading so far), the n-th outlined. */
  setStep(n: number) {
    this.pieces.forEach((p, i) => { p.visible = i < n; });
    const current = this.pieces[n - 1];
    this.ring.visible = Boolean(current) && n < this.pieces.length;
    if (current) {
      const box = new THREE.Box3().setFromObject(current);
      box.getCenter(this.ring.position);
      box.getSize(this.ring.scale).multiplyScalar(1.04);
    }
    this.render();
  }

  view(v: LoadView) {
    const { L, W, H } = this.size;
    const d = Math.max(L, W, H) * 1.5;
    if (v === "doors") this.camera.position.set(L / 2 + d * 0.8, H + d * 0.45, W / 2 + d * 0.5);
    if (v === "top") this.camera.position.set(0.001, H + d * 1.3, 0.001);
    if (v === "side") this.camera.position.set(0, H * 0.7, W / 2 + d * 1.1);
    this.controls.target.set(0, v === "top" ? 0 : H / 3, 0);
    this.controls.update();
    this.render();
  }

  dispose() {
    this.observer.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
        o.geometry.dispose();
        for (const m of [o.material].flat() as THREE.Material[]) {
          (m as THREE.MeshStandardMaterial).map?.dispose();
          m.dispose();
        }
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
