import { MercatorCoordinate, type CustomLayerInterface, type Map as MapLibreMap } from "maplibre-gl";
import * as THREE from "three";

/**
 * A 3D delivery truck on a MapLibre map (a custom layer drawn with three.js in the map's own WebGL context). Built from
 * boxes and cylinders in code (no model file): white box body with a petrol band, petrol cab, tinted windscreen, six
 * wheels. It keeps about the same size on screen at any zoom, glides from one position to the next and turns smoothly
 * to its heading (`moveTo`). With reduced motion it jumps instead.
 */

type At = { lng: number; lat: number; heading: number };

const LENGTH_M = 7; // the model's real length
const SCREEN_PX = 64; // how long it looks on screen

function buildTruck(petrol: string) {
  const truck = new THREE.Group();
  const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, ...extra });
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    truck.add(mesh);
    return mesh;
  };
  // Forward is -Z (three.js convention); y is up; units are metres.
  box(2.4, 2.6, 4.8, mat("#f7f7f4"), 0, 1.95, 1.1); // cargo box
  box(2.42, 0.45, 4.82, mat(petrol), 0, 1.15, 1.1); // brand band
  box(2.3, 1.9, 1.9, mat(petrol), 0, 1.55, -2.35); // cab
  box(2.1, 0.8, 0.06, mat("#1c2a33", { roughness: 0.15, metalness: 0.6 }), 0, 2.0, -3.31); // windscreen
  box(2.36, 0.35, 7.0, mat("#2b2f33"), 0, 0.55, -0.2); // chassis
  const wheel = new THREE.CylinderGeometry(0.48, 0.48, 0.36, 18);
  const tyre = mat("#141414", { roughness: 0.9 });
  for (const z of [-2.5, 1.0, 2.6]) {
    for (const x of [-1.15, 1.15]) {
      const w = new THREE.Mesh(wheel, tyre);
      w.rotation.z = Math.PI / 2;
      w.position.set(x, 0.48, z);
      truck.add(w);
    }
  }
  return truck;
}

const shortest = (from: number, to: number) => from + ((((to - from) % 360) + 540) % 360) - 180;
const ease = (t: number) => 1 - (1 - t) ** 3;

export class TruckLayer implements CustomLayerInterface {
  id = "truck-3d";
  type = "custom" as const;
  renderingMode = "3d" as const;
  private map: MapLibreMap | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private from: At;
  private to: At;
  private start = 0;
  private duration = 0;

  constructor(at: At, private petrol: string, private reduced: boolean) {
    this.from = at;
    this.to = at;
  }

  /** Where the truck is drawn right now (between its last two positions while it glides). */
  current(): At {
    const t = this.duration ? Math.min(1, (performance.now() - this.start) / this.duration) : 1;
    const k = ease(t);
    const heading = this.from.heading + (shortest(this.from.heading, this.to.heading) - this.from.heading) * k;
    return { lng: this.from.lng + (this.to.lng - this.from.lng) * k, lat: this.from.lat + (this.to.lat - this.from.lat) * k, heading: (heading + 360) % 360 };
  }

  moveTo(at: At, ms: number) {
    this.from = this.current();
    this.to = at;
    this.start = performance.now();
    this.duration = this.reduced ? 0 : ms;
    this.map?.triggerRepaint();
  }

  onAdd(map: MapLibreMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f94, 2.2)); // lit from every side the camera can see it
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-30, 80, -40);
    this.scene.add(sun);
    this.scene.add(buildTruck(this.petrol));
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
  }

  onRemove() {
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
    });
    this.renderer?.dispose();
    this.renderer = null;
    this.map = null;
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: { defaultProjectionData: { mainMatrix: ArrayLike<number> } }) {
    const map = this.map;
    if (!map || !this.renderer) return;
    const at = this.current();
    const origin = MercatorCoordinate.fromLngLat([at.lng, at.lat], 0);
    // Metres per screen pixel here (512 px tiles), so the truck keeps ~SCREEN_PX on screen whatever the zoom.
    const mpp = (78271.517 * Math.cos((at.lat * Math.PI) / 180)) / 2 ** map.getZoom();
    const scale = origin.meterInMercatorCoordinateUnits() * Math.max(1, (SCREEN_PX * mpp) / LENGTH_M);
    const model = new THREE.Matrix4()
      .makeTranslation(origin.x, origin.y, origin.z)
      .scale(new THREE.Vector3(scale, -scale, scale))
      .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
      .multiply(new THREE.Matrix4().makeRotationY(-(at.heading * Math.PI) / 180));
    this.camera.projectionMatrix = new THREE.Matrix4().fromArray(Array.from(args.defaultProjectionData.mainMatrix)).multiply(model);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
    if (this.duration && performance.now() - this.start < this.duration) map.triggerRepaint();
  }
}
