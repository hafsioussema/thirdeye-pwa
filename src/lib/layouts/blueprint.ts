import { makeObject, type LayoutObject } from './schema';

/** SVG is parsed as inert XML. Only primitive geometry is extracted; original markup is never mounted. */
export function extractSvg(source: string, widthM: number, depthM: number): { objects: LayoutObject[]; width: number; height: number } {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg') throw new Error('Invalid SVG');
  if (doc.querySelector('script,foreignObject,image,use,iframe,style,animate,animateTransform,set') || [...doc.querySelectorAll('*')].some(el => [...el.attributes].some(a => /^on/i.test(a.name) || /href|url\(/i.test(a.name + a.value)))) throw new Error('Unsafe SVG');
  if (doc.querySelector('[transform]')) throw new Error('SVG transforms require flattening');
  const viewBox = doc.documentElement.getAttribute('viewBox')?.trim().split(/[ ,]+/).map(Number);
  if (!viewBox || viewBox.length !== 4 || !viewBox.every(Number.isFinite) || viewBox[2] <= 0 || viewBox[3] <= 0) throw new Error('SVG viewBox required');
  const [originX, originY, width, height] = viewBox;
  const sx = widthM / width, sz = depthM / height;
  const objects: LayoutObject[] = [];
  const point = (x: number, y: number) => ({ x: (x - originX) * sx - widthM / 2, z: (y - originY) * sz - depthM / 2 });
  for (const node of [...doc.querySelectorAll('line,rect')].slice(0, 500)) {
    const n = (attr: string, fallback = 0) => { const value = Number(node.getAttribute(attr) ?? fallback); if (!Number.isFinite(value)) throw new Error('Invalid SVG number'); return value; };
    if (node.localName === 'line') {
      const a = point(n('x1'), n('y1')), b = point(n('x2'), n('y2'));
      const length = Math.hypot(b.x - a.x, b.z - a.z); if (length < 0.1) continue;
      objects.push({ ...makeObject('wall', crypto.randomUUID(), `SVG ${objects.length + 1}`, (a.x + b.x) / 2, (a.z + b.z) / 2), width: length, rotation: -Math.atan2(b.z - a.z, b.x - a.x), provenance: 'detected' });
    } else {
      const w = n('width') * sx, d = n('height') * sz; if (w < 0.1 || d < 0.1) continue;
      const p = point(n('x') + n('width') / 2, n('y') + n('height') / 2);
      objects.push({ ...makeObject('zone', crypto.randomUUID(), `SVG ${objects.length + 1}`, p.x, p.z), width: w, depth: d, provenance: 'detected' });
    }
  }
  if (!objects.length) throw new Error('No supported SVG geometry');
  return { objects, width, height };
}

export async function renderPdf(data: Uint8Array, pageNumber = 1) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const task = pdfjs.getDocument({ data, useWorkerFetch: false, disableFontFace: true });
  try {
    const pdf = await task.promise;
    if (pageNumber > pdf.numPages || pageNumber < 1) throw new Error('Invalid page');
    const page = await pdf.getPage(pageNumber);
    const natural = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, 2400 / Math.max(natural.width, natural.height)) });
    const canvas = document.createElement('canvas'); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const result = { data: canvas.toDataURL('image/jpeg', 0.85), pixelWidth: canvas.width, pixelHeight: canvas.height };
    canvas.width = 0; canvas.height = 0;
    return result;
  } finally { await task.destroy(); }
}
