import type { Floor, Namer, PlanAnalysis, PlanPixels } from './plan-analysis';
import { boxesToAnalysis, decodeTile, nms, tileOrigins, tileTensor, TILE, type RawBox } from './plan-tiles';

/** Keep equal to the installed onnxruntime-web and the folder under public/vendor (test/ort-vendor.test.ts). */
export const ORT_VERSION = '1.31.1';
/** A new model gets a new folder (plan-detector-v2) so a cached old model is never reused. */
export const MODEL_URL = '/vendor/plan-detector-v1/plan-detector.onnx';

type Ort = typeof import('onnxruntime-web/wasm');
let loading: Promise<{ ort: Ort; session: import('onnxruntime-web').InferenceSession }> | null = null;

/** Loads the runtime and the model once, on first use; a failure is retried on the next click. */
function load() {
  loading ??= (async () => {
    const ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.wasmPaths = `/vendor/onnxruntime-web-${ORT_VERSION}/`;
    ort.env.wasm.numThreads = 1;
    const response = await fetch(MODEL_URL);
    if (!response.ok) throw new Error(`Model unavailable (${response.status})`);
    const session = await ort.InferenceSession.create(new Uint8Array(await response.arrayBuffer()), { executionProviders: ['wasm'] });
    return { ort, session };
  })().catch(error => { loading = null; throw error; });
  return loading;
}

/** Browser only: runs the detector on every tile of the plan and merges the results. */
export async function detectWithModel(pixels: PlanPixels, floor: Floor, name: Namer): Promise<PlanAnalysis> {
  const { ort, session } = await load();
  const boxes: RawBox[] = [];
  for (const ty of tileOrigins(pixels.height)) {
    for (const tx of tileOrigins(pixels.width)) {
      const feeds = { [session.inputNames[0]]: new ort.Tensor('float32', tileTensor(pixels, tx, ty), [1, 3, TILE, TILE]) };
      const output = (await session.run(feeds))[session.outputNames[0]];
      const [, rows, width] = output.dims;
      boxes.push(...decodeTile(output.data as Float32Array, rows, width - 5, tx, ty));
    }
  }
  return boxesToAnalysis(nms(boxes), pixels, floor, name);
}
