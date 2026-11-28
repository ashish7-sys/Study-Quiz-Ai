export interface CapturedImagePayload {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  data: string; // raw base64 without data: prefix
  label: string;
  previewUrl: string;
  fingerprint?: number[];
}

const MAX_DIMENSION = 1280;

function computeGrayscaleFingerprint(source: CanvasImageSource): number[] {
  try {
    const thumbW = 32;
    const thumbH = 18;
    const canvas = document.createElement('canvas');
    canvas.width = thumbW;
    canvas.height = thumbH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];
    ctx.drawImage(source, 0, 0, thumbW, thumbH);
    const { data } = ctx.getImageData(0, 0, thumbW, thumbH);
    const luma: number[] = [];
    for (let i = 0; i < data.length; i += 4) {
      // Standard luminance approximation
      luma.push(Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]));
    }
    return luma;
  } catch {
    return [];
  }
}

/**
 * Returns normalized mean absolute difference (0..1) between two frame fingerprints.
 * Values >= 0.065 typically indicate a new slide, page turn, or meaningful screen change.
 */
export function computeFrameChangeScore(prev: number[] | null, next: number[] | undefined): number {
  if (!prev || !next || prev.length === 0 || prev.length !== next.length) {
    return 1;
  }
  let diffSum = 0;
  for (let i = 0; i < prev.length; i += 1) {
    diffSum += Math.abs(prev[i] - next[i]);
  }
  return diffSum / (prev.length * 255);
}

function drawScaledCanvas(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number
): { base64: string; previewUrl: string; fingerprint: number[] } {
  let width = srcWidth || 1280;
  let height = srcHeight || 720;

  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas context for frame capture.');
  }

  ctx.drawImage(source, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  const base64 = dataUrl.split(',')[1] ?? '';
  const fingerprint = computeGrayscaleFingerprint(canvas);
  return { base64, previewUrl: dataUrl, fingerprint };
}

export async function compressImageFile(file: File): Promise<CapturedImagePayload> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to read image: ${file.name}`));
      el.src = objectUrl;
    });

    const { base64, previewUrl, fingerprint } = drawScaledCanvas(
      img,
      img.naturalWidth,
      img.naturalHeight
    );
    return {
      mimeType: 'image/jpeg',
      data: base64,
      label: file.name,
      previewUrl,
      fingerprint,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function loadImageUrlAsPayload(
  url: string,
  label: string
): Promise<CapturedImagePayload> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Unable to load sample image: ${label}`));
    el.src = url;
  });

  const { base64, previewUrl, fingerprint } = drawScaledCanvas(
    img,
    img.naturalWidth,
    img.naturalHeight
  );
  return {
    mimeType: 'image/jpeg',
    data: base64,
    label,
    previewUrl,
    fingerprint,
  };
}

export function captureFrameFromVideoElement(
  video: HTMLVideoElement,
  label: string
): CapturedImagePayload | null {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }
  const { base64, previewUrl, fingerprint } = drawScaledCanvas(
    video,
    video.videoWidth,
    video.videoHeight
  );
  return {
    mimeType: 'image/jpeg',
    data: base64,
    label,
    previewUrl,
    fingerprint,
  };
}

/**
 * Extracts evenly-spaced key frames from a local lecture video file so the AI
 * can generate exam questions across the entire video without huge uploads.
 */
export async function extractKeyFramesFromVideoFile(
  file: File,
  maxFrames = 5
): Promise<CapturedImagePayload[]> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error(`Unable to decode video: ${file.name}`));
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
    const count = Math.min(maxFrames, Math.max(1, Math.ceil(duration / 15)));
    const frames: CapturedImagePayload[] = [];

    for (let i = 0; i < count; i += 1) {
      const targetTime =
        count === 1 ? Math.min(1, duration * 0.25) : ((i + 0.5) / count) * duration;

      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        video.addEventListener('seeked', onSeeked);
        video.currentTime = Math.min(Math.max(0.1, targetTime), Math.max(0.1, duration - 0.1));
      });

      const mins = Math.floor(targetTime / 60);
      const secs = Math.floor(targetTime % 60);
      const tsLabel = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      const frame = captureFrameFromVideoElement(video, `${file.name} (${tsLabel})`);
      if (frame) frames.push(frame);
    }

    return frames;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
