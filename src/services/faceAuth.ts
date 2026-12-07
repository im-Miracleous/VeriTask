import * as faceapi from '@vladmandic/face-api';
import type {
  FaceMatchResult,
  ModelLoadProgress,
  UserAccount,
} from '../types';

export const LOCAL_MODEL_URL = './models';
export const CDN_MODEL_URL =
  'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model';
export const DEFAULT_MATCH_THRESHOLD = 0.45;

const TINY_DETECTOR_OPTIONS = new faceapi.TinyFaceDetectorOptions({
  inputSize: 320,
  scoreThreshold: 0.5,
});

let modelsLoaded = false;
let activeModelSource: 'local' | 'cdn' | null = null;
let loadPromise: Promise<'local' | 'cdn'> | null = null;

async function loadFromBaseUrl(
  baseUrl: string,
  source: 'local' | 'cdn',
  onProgress?: (progress: ModelLoadProgress) => void
): Promise<void> {
  onProgress?.({
    status: 'loading',
    stage:
      source === 'local'
        ? 'Loading face detector weights...'
        : 'Switching to CDN fallback — loading face detector...',
    percent: 18,
    source,
  });
  await faceapi.nets.tinyFaceDetector.loadFromUri(baseUrl);

  onProgress?.({
    status: 'loading',
    stage: 'Loading 68-point facial landmark model...',
    percent: 55,
    source,
  });
  await faceapi.nets.faceLandmark68Net.loadFromUri(baseUrl);

  onProgress?.({
    status: 'loading',
    stage: 'Loading 128D face recognition model...',
    percent: 85,
    source,
  });
  await faceapi.nets.faceRecognitionNet.loadFromUri(baseUrl);
}

export async function initializeFaceModels(
  onProgress?: (progress: ModelLoadProgress) => void
): Promise<'local' | 'cdn'> {
  if (modelsLoaded && activeModelSource) {
    onProgress?.({
      status: 'ready',
      stage: 'Biometric models ready on-device',
      percent: 100,
      source: activeModelSource,
    });
    return activeModelSource;
  }

  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = (async () => {
    try {
      await loadFromBaseUrl(LOCAL_MODEL_URL, 'local', onProgress);
      modelsLoaded = true;
      activeModelSource = 'local';
      onProgress?.({
        status: 'ready',
        stage: 'Biometric models ready on-device',
        percent: 100,
        source: 'local',
      });
      return 'local';
    } catch {
      try {
        await loadFromBaseUrl(CDN_MODEL_URL, 'cdn', onProgress);
        modelsLoaded = true;
        activeModelSource = 'cdn';
        onProgress?.({
          status: 'ready',
          stage: 'Biometric models ready (CDN cached)',
          percent: 100,
          source: 'cdn',
        });
        return 'cdn';
      } catch (cdnError) {
        loadPromise = null;
        const message =
          cdnError instanceof Error
            ? cdnError.message
            : 'Unable to load face recognition model weights.';
        onProgress?.({
          status: 'error',
          stage: 'Model initialization failed',
          percent: 0,
          error: `Could not load facial recognition models from ./models or CDN. ${message}`,
        });
        throw new Error(
          'Face recognition models could not be loaded from local storage or CDN. Check your connection or use Fallback PIN.'
        );
      }
    }
  })();

  return loadPromise;
}

export function areFaceModelsLoaded(): boolean {
  return modelsLoaded;
}

export interface LiveFaceStatus {
  detected: boolean;
  centered: boolean;
  goodSize: boolean;
  wellLit: boolean;
  score: number;
  message: string;
}

function captureVideoFrameCanvas(
  video: HTMLVideoElement
): HTMLCanvasElement | null {
  if (
    video.readyState < 2 ||
    video.videoWidth === 0 ||
    video.videoHeight === 0 ||
    video.ended
  ) {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function estimateFrameBrightness(source: HTMLCanvasElement): number {
  const sampleWidth = 64;
  const sampleHeight = 48;
  const canvas = document.createElement('canvas');
  canvas.width = sampleWidth;
  canvas.height = sampleHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return 128;
  }

  ctx.drawImage(source, 0, 0, sampleWidth, sampleHeight);
  const { data } = ctx.getImageData(0, 0, sampleWidth, sampleHeight);

  let luminanceSum = 0;
  const pixelCount = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    // Rec. 709 relative luminance approximation
    luminanceSum +=
      0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }

  return luminanceSum / pixelCount;
}

export async function inspectLiveFace(
  video: HTMLVideoElement
): Promise<LiveFaceStatus> {
  if (!modelsLoaded) {
    return {
      detected: false,
      centered: false,
      goodSize: false,
      wellLit: true,
      score: 0,
      message: 'Loading facial recognition models...',
    };
  }

  const frameCanvas = captureVideoFrameCanvas(video);
  if (!frameCanvas) {
    return {
      detected: false,
      centered: false,
      goodSize: false,
      wellLit: true,
      score: 0,
      message: 'Initializing camera feed...',
    };
  }

  const brightness = estimateFrameBrightness(frameCanvas);
  const wellLit = brightness >= 42;

  const detection = await faceapi.detectSingleFace(
    frameCanvas,
    TINY_DETECTOR_OPTIONS
  );

  if (!detection) {
    return {
      detected: false,
      centered: false,
      goodSize: false,
      wellLit,
      score: 0,
      message: wellLit
        ? 'Position your face inside the oval guide'
        : 'Lighting looks dim — face a light source for better accuracy',
    };
  }

  const box = detection.box;
  const centerX = (box.x + box.width / 2) / frameCanvas.width;
  const centerY = (box.y + box.height / 2) / frameCanvas.height;
  const widthRatio = box.width / frameCanvas.width;

  const centered =
    centerX >= 0.3 && centerX <= 0.7 && centerY >= 0.22 && centerY <= 0.78;
  const goodSize = widthRatio >= 0.18 && widthRatio <= 0.78;

  if (!wellLit) {
    return {
      detected: true,
      centered,
      goodSize,
      wellLit: false,
      score: detection.score,
      message: 'Low lighting detected — move toward a brighter light',
    };
  }

  if (!goodSize) {
    return {
      detected: true,
      centered,
      goodSize: false,
      wellLit: true,
      score: detection.score,
      message:
        widthRatio < 0.18
          ? 'Move slightly closer to the camera'
          : 'Move slightly back so your face fits the oval',
    };
  }

  if (!centered) {
    return {
      detected: true,
      centered: false,
      goodSize: true,
      wellLit: true,
      score: detection.score,
      message: 'Center your face inside the oval outline',
    };
  }

  return {
    detected: true,
    centered: true,
    goodSize: true,
    wellLit: true,
    score: detection.score,
    message: 'Face aligned — ready to capture',
  };
}

export async function extractFaceDescriptor(
  video: HTMLVideoElement
): Promise<number[]> {
  if (!modelsLoaded) {
    throw new Error('Face recognition models are still loading.');
  }

  const frameCanvas = captureVideoFrameCanvas(video);
  if (!frameCanvas) {
    throw new Error(
      'Camera video stream is not ready yet. Please wait a moment and try again.'
    );
  }

  const brightness = estimateFrameBrightness(frameCanvas);
  if (brightness < 28) {
    throw new Error(
      'Lighting is too dark to extract facial features reliably. Please brighten the room or face your screen.'
    );
  }

  const detections = await faceapi
    .detectAllFaces(frameCanvas, TINY_DETECTOR_OPTIONS)
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (detections.length === 0) {
    throw new Error(
      'No face detected. Align your face clearly inside the oval guide and look directly at the camera.'
    );
  }

  if (detections.length > 1) {
    throw new Error(
      'Multiple faces detected. Ensure only your face is visible in the frame.'
    );
  }

  const single = detections[0];
  if (single.detection.score < 0.55) {
    throw new Error(
      'Face detection confidence was too low. Hold still with even lighting and try again.'
    );
  }

  return Array.from(single.descriptor);
}

export function euclideanDistance(
  descriptorA: number[] | Float32Array,
  descriptorB: number[] | Float32Array
): number {
  if (descriptorA.length !== descriptorB.length || descriptorA.length === 0) {
    return Number.POSITIVE_INFINITY;
  }
  let sumSquared = 0;
  for (let i = 0; i < descriptorA.length; i += 1) {
    const diff = descriptorA[i] - descriptorB[i];
    sumSquared += diff * diff;
  }
  return Math.sqrt(sumSquared);
}

export function matchFaceDescriptor(
  liveDescriptor: number[],
  registeredUsers: UserAccount[],
  threshold: number = DEFAULT_MATCH_THRESHOLD
): FaceMatchResult | null {
  let bestMatch: FaceMatchResult | null = null;

  for (const user of registeredUsers) {
    if (user.faceDescriptor.length !== 128) {
      continue;
    }
    const distance = euclideanDistance(liveDescriptor, user.faceDescriptor);
    if (
      distance < threshold &&
      (!bestMatch || distance < bestMatch.distance)
    ) {
      bestMatch = { user, distance };
    }
  }

  return bestMatch;
}
