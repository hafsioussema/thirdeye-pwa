import { type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibreMap, MercatorCoordinate } from "maplibre-gl";
import type { MapStore } from "@/lib/teams/map";
import { storeShape } from "./store-kit";

// Paints each store's name on the coral sign band of its 3D hypermarket, in real perspective. MapLibre has no text on
// 3D faces, so this is a small custom WebGL layer: one textured quad per store, drawn in the 3D pass so nearer
// buildings hide it. Vertices are stored relative to the store's pin (and the pin is folded into the matrix in
// float64) so they stay precise at street zoom.

const VERTEX = `
attribute vec3 a_pos;
attribute vec2 a_uv;
uniform mat4 u_matrix;
varying vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = u_matrix * vec4(a_pos, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
uniform sampler2D u_texture;
varying vec2 v_uv;
void main() {
  vec4 c = texture2D(u_texture, v_uv);
  if (c.a < 0.02) discard;
  gl_FragColor = vec4(c.rgb * c.a, c.a);
}`;

/** Below this zoom the sign is a few pixels wide: not drawn at all. */
const MIN_ZOOM = 15;
/** Texture height in pixels; the width follows each panel's proportions so the letters are never stretched. */
const TEXTURE_HEIGHT = 108;

type Sign = { origin: [number, number, number]; first: number; texture: WebGLTexture };
type GL = WebGLRenderingContext | WebGL2RenderingContext;

/** The store name as an image: one line, upper case, shrunk to fit the panel. */
function nameImage(name: string, color: string, font: string, aspect: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(2048, Math.max(256, Math.round(TEXTURE_HEIGHT * aspect)));
  canvas.height = TEXTURE_HEIGHT;
  const ctx = canvas.getContext("2d")!;
  const text = name.toUpperCase();
  let size = 86;
  ctx.font = `700 ${size}px ${font}`;
  const room = canvas.width * 0.94;
  const width = ctx.measureText(text).width;
  if (width > room) {
    size = Math.max(32, Math.floor((size * room) / width));
    ctx.font = `700 ${size}px ${font}`;
  }
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  return canvas;
}

/** Width ÷ height of a name panel, in metres. */
function panelAspect([bl, br, , tl]: [number, number, number][]) {
  const cos = Math.cos((bl[1] * Math.PI) / 180);
  const width = Math.hypot((br[0] - bl[0]) * 111_320 * cos, (br[1] - bl[1]) * 111_320);
  return width / Math.max(0.1, tl[2] - bl[2]);
}

/** `main` × translate(origin), in float64, as the float32 uniform the shader gets. */
function translated(main: ArrayLike<number>, [x, y, z]: [number, number, number]) {
  const out = Float32Array.from(main);
  for (let row = 0; row < 4; row++) out[12 + row] = main[row] * x + main[4 + row] * y + main[8 + row] * z + main[12 + row];
  return out;
}

function compile(gl: GL, type: number, source: string) {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`Sign shader: ${gl.getShaderInfoLog(shader)}`);
  return shader;
}

export type SignLayer = CustomLayerInterface & { setStores: (stores: MapStore[]) => void };

/**
 * The panel of each store comes from its 3D shape (store-kit.ts). `look` reads the text colour and font when textures are
 * (re)built, so a theme switch only needs `setStores` again.
 */
export function signLayer(look: () => { color: string; font: string }): SignLayer {
  let map: MapLibreMap | null = null;
  let program: WebGLProgram | null = null;
  let buffer: WebGLBuffer | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let loc = { pos: -1, uv: -1, matrix: null as WebGLUniformLocation | null, texture: null as WebGLUniformLocation | null };
  let stores: MapStore[] = [];
  let signs: Sign[] = [];
  let dirty = true;

  function rebuild(gl: GL) {
    for (const s of signs) gl.deleteTexture(s.texture);
    const { color, font } = look();
    const data: number[] = [];
    signs = stores.map((store, i) => {
      const pin = MercatorCoordinate.fromLngLat([store.lng, store.lat], 0);
      const origin: [number, number, number] = [pin.x, pin.y, pin.z];
      const corners = storeShape(store).sign;
      const [bl, br, tr, tl] = corners.map(([lng, lat, alt]) => {
        const m = MercatorCoordinate.fromLngLat([lng, lat], alt);
        return [m.x - origin[0], m.y - origin[1], m.z - origin[2]];
      });
      // Two triangles; the canvas y axis points down, so the top edge gets v = 0.
      for (const [p, u, v] of [[bl, 0, 1], [br, 1, 1], [tr, 1, 0], [bl, 0, 1], [tr, 1, 0], [tl, 0, 0]] as const) data.push(p[0], p[1], p[2], u, v);
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, nameImage(store.name, color, font, panelAspect(corners)));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return { origin, first: i * 6, texture };
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    dirty = false;
  }

  /** Own vertex array (WebGL2), so MapLibre's bound one is never modified. */
  function bindAttributes(gl: GL) {
    if ("bindVertexArray" in gl) gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(loc.pos);
    gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(loc.uv);
    gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, 20, 12);
  }

  return {
    id: "te-signs",
    type: "custom",
    renderingMode: "3d",

    onAdd(m: MapLibreMap, gl: GL) {
      map = m;
      program = gl.createProgram()!;
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
      gl.linkProgram(program);
      loc = {
        pos: gl.getAttribLocation(program, "a_pos"),
        uv: gl.getAttribLocation(program, "a_uv"),
        matrix: gl.getUniformLocation(program, "u_matrix"),
        texture: gl.getUniformLocation(program, "u_texture"),
      };
      buffer = gl.createBuffer();
      vao = "createVertexArray" in gl ? gl.createVertexArray() : null;
      signs = [];
      dirty = true;
    },

    onRemove(_m: MapLibreMap, gl: GL) {
      for (const s of signs) gl.deleteTexture(s.texture);
      signs = [];
      if (buffer) gl.deleteBuffer(buffer);
      if (vao && "deleteVertexArray" in gl) gl.deleteVertexArray(vao);
      if (program) gl.deleteProgram(program);
      program = null;
      map = null;
    },

    render(gl: GL, args: CustomRenderMethodInput) {
      if (!program || !map || map.getZoom() < MIN_ZOOM) return;
      if (dirty) rebuild(gl);
      if (!signs.length) return;
      gl.useProgram(program);
      bindAttributes(gl);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(loc.texture, 0);
      const main = args.defaultProjectionData.mainMatrix as ArrayLike<number>;
      for (const s of signs) {
        gl.uniformMatrix4fv(loc.matrix, false, translated(main, s.origin));
        gl.bindTexture(gl.TEXTURE_2D, s.texture);
        gl.drawArrays(gl.TRIANGLES, s.first, 6);
      }
      if ("bindVertexArray" in gl) gl.bindVertexArray(null);
    },

    setStores(next: MapStore[]) {
      stores = next;
      dirty = true;
      map?.triggerRepaint();
    },
  };
}
