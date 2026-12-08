import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ScanFace,
  ShieldCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  inspectLiveFace,
  type LiveFaceStatus,
} from '../services/faceAuth';

const SWISS_EASE = [0.16, 1, 0.3, 1] as const;

interface WebcamScannerProps {
  isActive: boolean;
  modelsReady: boolean;
  isProcessing: boolean;
  actionLabel: string;
  capturedReady?: boolean;
  onRequestCamera: () => void;
  onStopCamera: () => void;
  onCapture: (video: HTMLVideoElement) => Promise<void>;
  onResetCapture?: () => void;
  onCameraError?: (message: string) => void;
}

const INITIAL_LIVE_STATUS: LiveFaceStatus = {
  detected: false,
  centered: false,
  goodSize: false,
  wellLit: true,
  score: 0,
  message: 'Initializing camera feed...',
};

export default function WebcamScanner({
  isActive,
  modelsReady,
  isProcessing,
  actionLabel,
  capturedReady = false,
  onRequestCamera,
  onStopCamera,
  onCapture,
  onResetCapture,
  onCameraError,
}: WebcamScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onCameraErrorRef = useRef(onCameraError);
  onCameraErrorRef.current = onCameraError;

  const [cameraState, setCameraState] = useState<
    'idle' | 'starting' | 'streaming' | 'error'
  >('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] =
    useState<LiveFaceStatus>(INITIAL_LIVE_STATUS);

  const stopTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!isActive) {
      stopTracks();
      setCameraState('idle');
      setCameraError(null);
      setLiveStatus(INITIAL_LIVE_STATUS);
      return;
    }

    let cancelled = false;

    async function waitForVideoFrame(video: HTMLVideoElement): Promise<void> {
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        return;
      }
      await new Promise<void>((resolve) => {
        const onReady = () => {
          if (video.videoWidth > 0 && video.videoHeight > 0) {
            cleanup();
            resolve();
          }
        };
        const timer = window.setTimeout(() => {
          cleanup();
          resolve();
        }, 3000);
        const cleanup = () => {
          window.clearTimeout(timer);
          video.removeEventListener('loadeddata', onReady);
          video.removeEventListener('canplay', onReady);
        };
        video.addEventListener('loadeddata', onReady);
        video.addEventListener('canplay', onReady);
      });
    }

    async function startStream() {
      setCameraState('starting');
      setCameraError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        const msg =
          'Camera access is unavailable in this browser context. Use HTTPS or localhost, or sign in with your Fallback PIN.';
        setCameraError(msg);
        setCameraState('error');
        onCameraErrorRef.current?.(msg);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          await waitForVideoFrame(videoRef.current);
        }
        if (!cancelled) {
          setCameraState('streaming');
        }
      } catch (err) {
        if (cancelled) {
          return;
        }
        let msg =
          'Unable to access your camera. Please check browser permissions or use Fallback PIN.';
        if (err instanceof DOMException) {
          if (
            err.name === 'NotAllowedError' ||
            err.name === 'PermissionDeniedError'
          ) {
            msg =
              'Camera permission was denied. Allow camera access in your browser address bar, or switch to Fallback PIN.';
          } else if (
            err.name === 'NotFoundError' ||
            err.name === 'DevicesNotFoundError'
          ) {
            msg =
              'No camera device was detected on this computer. Connect a webcam or use Fallback PIN.';
          } else if (err.name === 'NotReadableError') {
            msg =
              'Your camera is currently in use by another application. Close other video apps and retry.';
          }
        }
        setCameraError(msg);
        setCameraState('error');
        onCameraErrorRef.current?.(msg);
      }
    }

    startStream();

    return () => {
      cancelled = true;
      stopTracks();
    };
  }, [isActive]);

  useEffect(() => {
    if (cameraState !== 'streaming' || !modelsReady || capturedReady) {
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;

    const runInspection = async () => {
      if (cancelled || !videoRef.current) {
        return;
      }
      try {
        const status = await inspectLiveFace(videoRef.current);
        if (!cancelled) {
          setLiveStatus(status);
        }
      } catch {
        // Keep previous live guidance on transient frame errors
      }
      if (!cancelled) {
        timerId = window.setTimeout(runInspection, 420);
      }
    };

    timerId = window.setTimeout(runInspection, 250);

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [cameraState, modelsReady, capturedReady]);

  const handleTriggerCapture = async () => {
    if (!videoRef.current || cameraState !== 'streaming' || isProcessing) {
      return;
    }
    await onCapture(videoRef.current);
  };

  const isAligned =
    liveStatus.detected &&
    liveStatus.centered &&
    liveStatus.goodSize &&
    liveStatus.wellLit;

  const ovalStrokeColor = isProcessing
    ? '#3B82F6'
    : isAligned
      ? '#10B981'
      : liveStatus.detected
        ? '#F59E0B'
        : 'rgba(226, 232, 240, 0.75)';

  if (capturedReady) {
    return (
      <motion.div
        key="scanner-captured-ready"
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.2, ease: SWISS_EASE }}
        className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.22, ease: SWISS_EASE }}
            className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-400"
          >
            <CheckCircle2 className="h-7 w-7" />
          </motion.div>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            128D Face Signature Captured
          </h3>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Your facial vector was computed locally in memory. Complete your
            profile details to save your account on this device.
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            128 dimensions · Local only
          </span>
          {onResetCapture && (
            <button
              type="button"
              onClick={onResetCapture}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Recapture Face
            </button>
          )}
        </div>
      </motion.div>
    );
  }

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-3 pb-4">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            On-Device Biometric Scanner
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            128D descriptor · Euclidean threshold &lt; 0.45
          </p>
        </div>
        {isActive && (
          <button
            type="button"
            onClick={onStopCamera}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
          >
            <CameraOff className="h-3.5 w-3.5" />
            Stop Camera
          </button>
        )}
      </div>

      {/* Camera Viewport Area */}
      <div
        className={`relative w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-950 dark:border-slate-800 ${
          isActive && cameraState !== 'error'
            ? 'aspect-[4/3]'
            : 'flex min-h-[260px] flex-col sm:aspect-[4/3]'
        }`}
      >
        {!isActive ? (
          <div className="flex flex-1 flex-col items-center justify-center bg-slate-50 px-4 py-6 text-center sm:px-6 sm:py-8 dark:bg-slate-950/90">
            <div className="mb-3.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-600 sm:mb-4 sm:h-12 sm:w-12 dark:border-slate-800 dark:bg-slate-900 dark:text-blue-400">
              <ShieldCheck className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              All facial data stays 100% on your device
            </p>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Your webcam stream is analyzed locally in browser memory. No video
              frames or facial vectors are ever transmitted to a server.
            </p>
            <button
              type="button"
              onClick={onRequestCamera}
              disabled={!modelsReady}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:mt-5 sm:text-sm dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap shrink-0"
            >
              <Camera className="h-4 w-4" />
              {modelsReady ? 'Allow Camera & Start Guide' : 'Loading Models...'}
            </button>
          </div>
        ) : cameraState === 'error' ? (
          <div className="flex flex-1 flex-col items-center justify-center bg-slate-950 px-4 py-6 text-center sm:px-6 sm:py-8">
            <div className="mb-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-red-900/60 bg-red-950/50 text-red-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-slate-100">
              Camera Unavailable
            </p>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-300">
              {cameraError}
            </p>
            <button
              type="button"
              onClick={() => {
                onStopCamera();
                window.setTimeout(onRequestCamera, 60);
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Camera
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full -scale-x-100 object-cover"
            />

            {cameraState === 'starting' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-slate-200">
                <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
                <span className="mt-2.5 text-xs font-medium">
                  Connecting to camera...
                </span>
              </div>
            )}

            {/* Precision Oval Alignment Guide */}
            <svg
              viewBox="0 0 400 300"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              <defs>
                <mask id="veritask-oval-mask">
                  <rect width="400" height="300" fill="white" />
                  <ellipse cx="200" cy="146" rx="84" ry="112" fill="black" />
                </mask>
              </defs>
              <rect
                width="400"
                height="300"
                fill="rgba(15, 23, 42, 0.48)"
                mask="url(#veritask-oval-mask)"
              />
              <ellipse
                cx="200"
                cy="146"
                rx="84"
                ry="112"
                fill="none"
                stroke={ovalStrokeColor}
                strokeWidth={isProcessing || isAligned ? '2.5' : '2'}
                strokeDasharray={isAligned || isProcessing ? 'none' : '6 5'}
                className={isProcessing ? 'biometric-ring-active' : ''}
              />
            </svg>

            {/* Measured Scrim for High-Contrast Live Alignment Status */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent px-4 pb-3 pt-8">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-white">
                  {isProcessing
                    ? 'Extracting 128D facial descriptor...'
                    : liveStatus.message}
                </span>
                {liveStatus.detected && (
                  <span className="font-mono text-[11px] text-slate-300 tabular-nums shrink-0">
                    {Math.round(liveStatus.score * 100)}% conf
                  </span>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Capture Action Footer */}
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {isActive && cameraState === 'streaming'
            ? isAligned
              ? 'Alignment verified'
              : 'Face the camera in even lighting'
            : 'Camera activates only on your request'}
        </span>

        <button
          type="button"
          onClick={handleTriggerCapture}
          disabled={
            !isActive ||
            cameraState !== 'streaming' ||
            !modelsReady ||
            isProcessing
          }
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-blue-500 dark:hover:bg-blue-600 whitespace-nowrap shrink-0"
        >
          {isProcessing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Scanning...
            </>
          ) : (
            <>
              <ScanFace className="h-4 w-4" />
              {actionLabel}
            </>
          )}
        </button>
      </div>
    </div>
  );
}
