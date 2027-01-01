export type DocumentFilterMode = 'magic' | 'bw' | 'grayscale' | 'original';

export interface CropRect {
  /** Normalized 0..1 coordinates */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ScannerOptions {
  mode: DocumentFilterMode;
  rotation: 0 | 90 | 180 | 270;
  brightness: number; // -40..40
  contrast: number; // -40..60
  sharpness: number; // 0..100
  crop: CropRect;
  maxDim?: number;
  quality?: number;
}

export const DEFAULT_CROP: CropRect = { x: 0, y: 0, w: 1, h: 1 };

export const DEFAULT_SCANNER_OPTIONS: ScannerOptions = {
  mode: 'magic',
  rotation: 0,
  brightness: 0,
  contrast: 15,
  sharpness: 45,
  crop: { ...DEFAULT_CROP },
};

function clamp(v: number, min = 0, max = 255): number {
  return v < min ? min : v > max ? max : v;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ছবিটি লোড করা যায়নি।'));
    img.src = src;
  });
}

/**
 * Computes a fast integral image of luminance values so local adaptive background
 * estimation (shadow removal) runs in O(W*H) independent of window radius.
 */
function buildLuminanceIntegral(data: Uint8ClampedArray, w: number, h: number): Float32Array {
  const integral = new Float32Array((w + 1) * (h + 1));
  const stride = w + 1;
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const rowOff = (y + 1) * stride;
    const prevOff = y * stride;
    const pixRow = y * w * 4;
    for (let x = 0; x < w; x++) {
      const i = pixRow + x * 4;
      const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      rowSum += lum;
      integral[rowOff + x + 1] = integral[prevOff + x + 1] + rowSum;
    }
  }
  return integral;
}

function getBoxMean(
  integral: Float32Array,
  w: number,
  h: number,
  x: number,
  y: number,
  radius: number
): number {
  const x0 = x - radius < 0 ? 0 : x - radius;
  const y0 = y - radius < 0 ? 0 : y - radius;
  const x1 = x + radius >= w ? w - 1 : x + radius;
  const y1 = y + radius >= h ? h - 1 : y + radius;
  const stride = w + 1;
  const sum =
    integral[(y1 + 1) * stride + (x1 + 1)] -
    integral[y0 * stride + (x1 + 1)] -
    integral[(y1 + 1) * stride + x0] +
    integral[y0 * stride + x0];
  const area = (x1 - x0 + 1) * (y1 - y0 + 1);
  return sum / area;
}

/**
 * Unsharp-mask sharpening tuned for printed text and digits.
 */
function applyUnsharpMask(data: Uint8ClampedArray, w: number, h: number, amount: number): void {
  if (amount <= 0) return;
  const strength = (amount / 100) * 1.1;
  const copy = new Uint8ClampedArray(data);
  const rowBytes = w * 4;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * rowBytes + x * 4;
      for (let c = 0; c < 3; c++) {
        const center = copy[idx + c];
        const avg =
          (copy[idx - 4 + c] +
            copy[idx + 4 + c] +
            copy[idx - rowBytes + c] +
            copy[idx + rowBytes + c]) *
          0.25;
        data[idx + c] = clamp(center + (center - avg) * strength);
      }
    }
  }
}

/**
 * Applies CamScanner-style document enhancement directly onto an ImageData buffer.
 */
function enhanceImageData(
  imgData: ImageData,
  mode: DocumentFilterMode,
  brightness: number,
  contrast: number,
  sharpness: number
): void {
  const { data, width: w, height: h } = imgData;
  const brightnessShift = brightness * 2.1;
  const contrastFactor = Math.pow((contrast + 100) / 100, 1.35);

  if (mode === 'original') {
    if (brightness !== 0 || contrast !== 0) {
      for (let i = 0; i < data.length; i += 4) {
        for (let c = 0; c < 3; c++) {
          const val = (data[i + c] + brightnessShift - 128) * contrastFactor + 128;
          data[i + c] = clamp(val);
        }
      }
    }
    if (sharpness > 0) applyUnsharpMask(data, w, h, sharpness * 0.5);
    return;
  }

  // Adaptive radius scaled to image resolution to eliminate paper shadows smoothly
  const radius = Math.max(12, Math.min(48, Math.round(Math.min(w, h) / 22)));
  const integral = buildLuminanceIntegral(data, w, h);

  if (mode === 'bw') {
    // Bradley-Roth adaptive threshold for razor-sharp B&W document scan
    const thresholdRatio = 0.87 + (brightness / 40) * 0.06 - (contrast / 60) * 0.06;
    const softBand = 22;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
        const localMean = getBoxMean(integral, w, h, x, y, radius);
        const t = localMean * thresholdRatio;
        let out: number;
        if (lum < t - softBand) {
          out = 10;
        } else if (lum > t + 4) {
          out = 255;
        } else {
          // Smooth anti-aliased edge so Bengali glyphs & thin digits stay crisp
          const frac = (lum - (t - softBand)) / (softBand + 4);
          out = clamp(10 + frac * frac * 245);
        }
        data[i] = out;
        data[i + 1] = out;
        data[i + 2] = out;
      }
    }
    if (sharpness > 0) applyUnsharpMask(data, w, h, sharpness * 0.45);
    return;
  }

  if (mode === 'grayscale') {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
        const localBg = Math.max(40, getBoxMean(integral, w, h, x, y, radius));
        // Divide out shadow illumination and snap bright paper to pure white
        let normalized = (lum / localBg) * 238;
        normalized = (normalized + brightnessShift - 128) * contrastFactor + 128;
        if (normalized > 218) {
          normalized = 218 + ((normalized - 218) / 37) * 37 * 1.25;
        }
        if (normalized < 95) {
          normalized *= 0.85;
        }
        const out = clamp(normalized);
        data[i] = out;
        data[i + 1] = out;
        data[i + 2] = out;
      }
    }
    if (sharpness > 0) applyUnsharpMask(data, w, h, sharpness * 0.75);
    return;
  }

  // 'magic' — CamScanner Magic Color: white paper background, vivid stamps, sharp black text
  const magicContrast = contrastFactor * 1.18;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const localBg = Math.max(45, getBoxMean(integral, w, h, x, y, radius));
      const scale = 246 / localBg;

      // Normalize channels against local illumination to remove dim corners/shadows
      let nr = r * scale;
      let ng = g * scale;
      let nb = b * scale;

      // Mild color saturation boost so blue/red headers & ink seals remain clear
      const lum = nr * 0.299 + ng * 0.587 + nb * 0.114;
      const sat = lum > 205 ? 0.5 : 1.18; // whiten near-white paper tint
      nr = lum + (nr - lum) * sat;
      ng = lum + (ng - lum) * sat;
      nb = lum + (nb - lum) * sat;

      nr = (nr + brightnessShift - 134) * magicContrast + 134;
      ng = (ng + brightnessShift - 134) * magicContrast + 134;
      nb = (nb + brightnessShift - 134) * magicContrast + 134;

      // Clean white clip for paper background
      if (lum > 224 && Math.abs(r - g) < 28 && Math.abs(g - b) < 28) {
        nr = 255;
        ng = 255;
        nb = 255;
      }

      data[i] = clamp(nr);
      data[i + 1] = clamp(ng);
      data[i + 2] = clamp(nb);
    }
  }
  if (sharpness > 0) applyUnsharpMask(data, w, h, sharpness * 0.85);
}

/**
 * Renders a rotated + cropped + enhanced document scan image to a JPEG data URL.
 */
export async function renderDocumentScan(
  sourceDataUrl: string,
  options: ScannerOptions
): Promise<{ dataUrl: string; mimeType: string; width: number; height: number }> {
  const img = await loadImage(sourceDataUrl);
  const maxDim = options.maxDim ?? 1800;
  const quality = options.quality ?? 0.9;

  // Step 1: Rotate original image cleanly onto an intermediate canvas
  const rotCanvas = document.createElement('canvas');
  const isRightAngle = options.rotation === 90 || options.rotation === 270;
  const fullW = isRightAngle ? img.naturalHeight : img.naturalWidth;
  const fullH = isRightAngle ? img.naturalWidth : img.naturalHeight;

  // Keep intermediate image capped reasonably for mobile memory safety
  const preScale = Math.min(1, 2200 / Math.max(fullW, fullH));
  const rw = Math.max(1, Math.round(fullW * preScale));
  const rh = Math.max(1, Math.round(fullH * preScale));
  rotCanvas.width = rw;
  rotCanvas.height = rh;
  const rctx = rotCanvas.getContext('2d');
  if (!rctx) throw new Error('ক্যানভাস চালু করা যায়নি।');

  rctx.save();
  rctx.translate(rw / 2, rh / 2);
  rctx.rotate((options.rotation * Math.PI) / 180);
  rctx.drawImage(
    img,
    -(img.naturalWidth * preScale) / 2,
    -(img.naturalHeight * preScale) / 2,
    img.naturalWidth * preScale,
    img.naturalHeight * preScale
  );
  rctx.restore();

  // Step 2: Crop selected region and scale to target maxDim
  const cx = Math.max(0, Math.min(0.95, options.crop.x));
  const cy = Math.max(0, Math.min(0.95, options.crop.y));
  const cw = Math.max(0.05, Math.min(1 - cx, options.crop.w));
  const ch = Math.max(0.05, Math.min(1 - cy, options.crop.h));

  const sx = Math.round(cx * rw);
  const sy = Math.round(cy * rh);
  const sw = Math.max(1, Math.round(cw * rw));
  const sh = Math.max(1, Math.round(ch * rh));

  const outScale = Math.min(1, maxDim / Math.max(sw, sh));
  const ow = Math.max(1, Math.round(sw * outScale));
  const oh = Math.max(1, Math.round(sh * outScale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = ow;
  outCanvas.height = oh;
  const octx = outCanvas.getContext('2d');
  if (!octx) throw new Error('ছবি প্রসেস করা যায়নি।');

  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, ow, oh);
  octx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, ow, oh);

  // Step 3: Apply CamScanner enhancement
  const imgData = octx.getImageData(0, 0, ow, oh);
  enhanceImageData(imgData, options.mode, options.brightness, options.contrast, options.sharpness);
  octx.putImageData(imgData, 0, 0);

  return {
    dataUrl: outCanvas.toDataURL('image/jpeg', quality),
    mimeType: 'image/jpeg',
    width: ow,
    height: oh,
  };
}

/**
 * Generates a high-contrast B&W OCR-optimized image specifically for Tesseract.js.
 */
export async function prepareImageForLocalOCR(sourceDataUrl: string): Promise<string> {
  const res = await renderDocumentScan(sourceDataUrl, {
    mode: 'bw',
    rotation: 0,
    brightness: 4,
    contrast: 25,
    sharpness: 55,
    crop: { ...DEFAULT_CROP },
    maxDim: 1800,
    quality: 0.92,
  });
  return res.dataUrl;
}

/**
 * Reads a File into a compressed base data URL while preserving clarity for scanner editing.
 */
export async function readFileAsCleanDataUrl(
  file: File,
  maxDim = 2000,
  quality = 0.92
): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: String(reader.result), mimeType: file.type || 'image/jpeg' });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', quality), mimeType: 'image/jpeg' });
      };
      img.onerror = () => reject(new Error('ছবিটি পড়া যায়নি।'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('ফাইলটি পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });
}
