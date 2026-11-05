import { MAX_ANALYSIS_SIDE, type PlanPixels } from './plan-analysis';

/** Browser only: decodes a blueprint data URL into pixels, at most `maxSide` on the long side, on white. */
export function blueprintPixels(dataUrl: string, maxSide = MAX_ANALYSIS_SIDE): Promise<PlanPixels> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.max(1, Math.round(image.naturalWidth * scale)), height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return reject(new Error('Canvas unavailable'));
      context.fillStyle = 'white';
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);
      resolve({ width, height, data: context.getImageData(0, 0, width, height).data });
    };
    image.onerror = () => reject(new Error('Image unreadable'));
    image.src = dataUrl;
  });
}
