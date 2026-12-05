import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { HandPoint } from '../ml/types.ts';

export type CameraStatus =
  | 'idle'
  | 'initializing'
  | 'camera-ready'
  | 'detecting-hand'
  | 'no-hand'
  | 'permission-denied'
  | 'not-found'
  | 'in-use'
  | 'iframe-blocked'
  | 'insecure-context'
  | 'unsupported'
  | 'no-frames'
  | 'mediapipe-error'
  | 'error';

export interface CameraErrorDetails {
  status: CameraStatus;
  errorName: string;
  title: string;
  message: string;
  troubleshooting: string;
  technicalDetail: string;
  isEmbeddedIframe: boolean;
}

export interface CameraDiagnostics {
  status: CameraStatus;
  deviceLabel: string;
  width: number;
  height: number;
  fps: number;
  framesProcessed: number;
  trackState: 'none' | 'live' | 'ended';
  trackMuted: boolean;
  mediapipeStatus: 'idle' | 'loading' | 'ready' | 'error';
  delegate: 'GPU' | 'CPU' | null;
  landmarkCount: number;
  lastDetectError: string | null;
}

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
}

export const INITIAL_CAMERA_DIAGNOSTICS: CameraDiagnostics = {
  status: 'idle',
  deviceLabel: 'None',
  width: 0,
  height: 0,
  fps: 0,
  framesProcessed: 0,
  trackState: 'none',
  trackMuted: false,
  mediapipeStatus: 'idle',
  delegate: null,
  landmarkCount: 0,
  lastDetectError: null,
};

export function getCameraStatusDisplay(status: CameraStatus): {
  label: string;
  tone: 'idle' | 'info' | 'ready' | 'ok' | 'warn' | 'err';
} {
  switch (status) {
    case 'idle':
      return { label: 'Idle', tone: 'idle' };
    case 'initializing':
      return { label: 'Initializing', tone: 'info' };
    case 'camera-ready':
      return { label: 'Camera Ready', tone: 'ready' };
    case 'detecting-hand':
      return { label: 'Detecting Hand', tone: 'ok' };
    case 'no-hand':
      return { label: 'No Hand', tone: 'warn' };
    default:
      return { label: 'Error', tone: 'err' };
  }
}

export function isCameraActiveStatus(status: CameraStatus): boolean {
  return (
    status === 'initializing' ||
    status === 'camera-ready' ||
    status === 'detecting-hand' ||
    status === 'no-hand'
  );
}

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

// Local version-matched WASM (1.3.0) served by server.ts / Vite build first; matching 1.3.0 CDN fallback
const LOCAL_WASM_ROOT = '/mediapipe-wasm';
const CDN_WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const LOCAL_MODEL_URL = '/mediapipe-models/hand_landmarker.task';
const CDN_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// Global singleton lock to prevent multiple simultaneous camera streams across views
let activeTrackerInstance: LocalHandTracker | null = null;

export function isInsideIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function isCameraBlockedByPermissionsPolicy(): boolean {
  try {
    const doc = document as Document & {
      featurePolicy?: { allowsFeature?: (feature: string) => boolean };
      permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
    };
    const policy = doc.permissionsPolicy || doc.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      return !policy.allowsFeature('camera');
    }
  } catch {
    // Ignore unsupported Permissions Policy API
  }
  return false;
}

function extractErrorInfo(err: unknown): { name: string; message: string } {
  if (err instanceof DOMException) {
    return { name: err.name || 'DOMException', message: err.message || err.name };
  }
  if (err instanceof Error) {
    return { name: err.name || 'Error', message: err.message || String(err) };
  }
  if (err && typeof err === 'object') {
    const obj = err as { name?: unknown; message?: unknown; type?: unknown };
    return {
      name:
        typeof obj.name === 'string'
          ? obj.name
          : typeof obj.type === 'string'
            ? obj.type
            : 'Error',
      message:
        typeof obj.message === 'string' && obj.message ? obj.message : JSON.stringify(err),
    };
  }
  return { name: 'Error', message: String(err || 'Unknown error') };
}

function classifyCameraFailure(
  err: unknown,
  stage: 'camera' | 'video-frames' | 'mediapipe',
  deviceLabel?: string
): CameraErrorDetails {
  const embedded = isInsideIframe();
  const { name, message } = extractErrorInfo(err);
  const combined = `${name}: ${message}`;

  if (stage === 'video-frames') {
    return {
      status: 'no-frames',
      errorName: name,
      title: 'Camera Stream Opened With No Video Frames',
      message: deviceLabel
        ? `Opened "${deviceLabel}", but no live video frames arrived (black/stalled feed).`
        : 'Camera stream opened, but no live video frames arrived (black/stalled feed).',
      troubleshooting:
        'Check if your laptop privacy shutter is closed, try selecting a different webcam from the Camera Device selector (avoid IR or virtual cameras), or close other apps (Zoom, Meet, Teams, OBS) locking the camera.',
      technicalDetail: combined,
      isEmbeddedIframe: embedded,
    };
  }

  if (stage === 'mediapipe') {
    return {
      status: 'mediapipe-error',
      errorName: name,
      title: 'MediaPipe Hand Landmarker Failed to Initialize',
      message: `Live webcam feed opened, but MediaPipe Hand Landmarker could not initialize (${message}).`,
      troubleshooting:
        'Verify /mediapipe-wasm and /mediapipe-models/hand_landmarker.task are reachable, reload the page, or open in a standalone Chrome/Edge tab if WebGL/WASM is restricted.',
      technicalDetail: combined,
      isEmbeddedIframe: embedded,
    };
  }

  if (
    name === 'SecurityError' ||
    (embedded && isCameraBlockedByPermissionsPolicy()) ||
    /permissions policy|feature policy|disallowed by policy/i.test(message)
  ) {
    return {
      status: 'iframe-blocked',
      errorName: name,
      title: 'Camera Blocked by Embedded Preview Policy',
      message: 'This embedded preview iframe restricts webcam access via browser Permissions-Policy.',
      troubleshooting:
        'Open the app in a standalone browser tab using the button below, or run locally via `npm run dev` on http://localhost:3000 to grant webcam permissions.',
      technicalDetail: combined,
      isEmbeddedIframe: embedded,
    };
  }

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    /denied|dismissed/i.test(message)
  ) {
    return {
      status: 'permission-denied',
      errorName: name,
      title: embedded
        ? 'Camera Permission Denied (or Blocked by Preview)'
        : 'Camera Permission Denied',
      message: embedded
        ? 'Camera access was denied or blocked inside this embedded preview iframe.'
        : 'Browser camera permission was denied for this site.',
      troubleshooting: embedded
        ? 'Click the camera icon in your browser address bar to allow Camera, or open this app in a standalone browser tab / http://localhost:3000.'
        : 'Click the lock/camera icon in your browser address bar, allow Camera access, and click Retry Camera.',
      technicalDetail: combined,
      isEmbeddedIframe: embedded,
    };
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    /requested device not found/i.test(message)
  ) {
    return {
      status: 'not-found',
      errorName: name,
      title: 'No Camera Device Found',
      message: 'No webcam device was detected on this laptop.',
      troubleshooting:
        'Enable your built-in camera in OS privacy settings or connect a USB webcam, then click Retry Camera.',
      technicalDetail: combined,
      isEmbeddedIframe: embedded,
    };
  }

  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    /could not start video source|in use|already in use/i.test(message)
  ) {
    return {
      status: 'in-use',
      errorName: name,
      title: 'Camera Currently In Use',
      message: 'Your webcam is currently locked by another application or browser tab.',
      troubleshooting:
        'Close Zoom, Meet, Teams, OBS, or other tabs using the webcam, or select a different camera from the dropdown and click Retry Camera.',
      technicalDetail: combined,
      isEmbeddedIframe: embedded,
    };
  }

  if (name === 'OverconstrainedError') {
    return {
      status: 'error',
      errorName: name,
      title: 'Selected Camera Unavailable',
      message: 'The chosen camera device could not satisfy the video constraints.',
      troubleshooting: 'Select "Auto / Default Camera" from the selector and click Retry Camera.',
      technicalDetail: combined,
      isEmbeddedIframe: embedded,
    };
  }

  return {
    status: 'error',
    errorName: name,
    title: 'Webcam Initialization Failed',
    message: `Could not start webcam (${message}).`,
    troubleshooting: embedded
      ? 'If this error occurs inside an embedded preview, open the app in a standalone browser tab or run locally at http://localhost:3000.'
      : 'Check OS/browser camera permissions and ensure no other application is holding the camera.',
    technicalDetail: combined,
    isEmbeddedIframe: embedded,
  };
}

export async function listAvailableCameras(): Promise<CameraDeviceOption[]> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'videoinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Camera ${idx + 1}`,
      }));
  } catch {
    return [];
  }
}

export class LocalHandTracker {
  private landmarker: HandLandmarker | null = null;
  private activeDelegate: 'GPU' | 'CPU' | null = null;
  private cachedModelBytes: Uint8Array | null = null;
  private stream: MediaStream | null = null;
  private videoTrack: MediaStreamTrack | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private rafId = 0;
  private running = false;
  private startSequenceId = 0;
  private lastVideoTime = -1;
  private lastTimestampMs = 0;
  private consecutiveDetectErrors = 0;
  private fallbackAttempted = false;

  public status: CameraStatus = 'idle';
  public lastError: CameraErrorDetails | null = null;
  public diagnostics: CameraDiagnostics = { ...INITIAL_CAMERA_DIAGNOSTICS };

  public getDelegate(): 'GPU' | 'CPU' | null {
    return this.activeDelegate;
  }

  private async fetchModelBytesOnce(): Promise<Uint8Array | null> {
    if (this.cachedModelBytes && this.cachedModelBytes.byteLength > 100000) {
      return this.cachedModelBytes;
    }
    try {
      const res = await fetch(LOCAL_MODEL_URL, { method: 'GET' });
      if (res.ok) {
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 100000) {
          this.cachedModelBytes = new Uint8Array(buf);
          return this.cachedModelBytes;
        }
      }
    } catch {
      // Fall through to CDN modelAssetPath
    }
    return null;
  }

  private async createLandmarkerWithDelegate(
    preferredDelegates: Array<'GPU' | 'CPU'>
  ): Promise<HandLandmarker> {
    const wasmRoots = [LOCAL_WASM_ROOT, CDN_WASM_ROOT];
    const localBytes = await this.fetchModelBytesOnce();

    let lastErr: unknown = null;

    for (const wasmRoot of wasmRoots) {
      const vision = await FilesetResolver.forVisionTasks(wasmRoot);

      // Try local cached model buffer first (ALWAYS pass .slice() so failed GPU never detaches buffer for CPU!)
      if (localBytes) {
        for (const delegate of preferredDelegates) {
          try {
            const lm = await HandLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetBuffer: localBytes.slice(),
                delegate,
              },
              runningMode: 'VIDEO',
              numHands: 1,
              minHandDetectionConfidence: 0.45,
              minHandPresenceConfidence: 0.45,
              minTrackingConfidence: 0.45,
            });
            this.activeDelegate = delegate;
            return lm;
          } catch (err) {
            lastErr = err;
          }
        }
      }

      // Fallback to direct official CDN model URL
      for (const delegate of preferredDelegates) {
        try {
          const lm = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: CDN_MODEL_URL,
              delegate,
            },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.45,
            minHandPresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
          this.activeDelegate = delegate;
          return lm;
        } catch (err) {
          lastErr = err;
        }
      }
    }

    throw lastErr || new Error('Unable to load MediaPipe Hand Landmarker WASM/model.');
  }

  private async ensureLandmarker(forceCpu = false): Promise<HandLandmarker> {
    if (this.landmarker && !forceCpu) return this.landmarker;
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
      this.activeDelegate = null;
    }
    const delegates: Array<'GPU' | 'CPU'> = forceCpu ? ['CPU'] : ['GPU', 'CPU'];
    this.landmarker = await this.createLandmarkerWithDelegate(delegates);
    return this.landmarker;
  }

  /**
   * Waits until the <video> element actually decodes at least one real frame (videoWidth > 0, readyState >= 2).
   * Rejects with a descriptive error instead of silently letting a black spinner hang.
   */
  private async waitForLiveVideoFrames(
    videoElement: HTMLVideoElement,
    track: MediaStreamTrack,
    timeoutMs = 6000
  ): Promise<{ width: number; height: number }> {
    const start = performance.now();

    while (performance.now() - start < timeoutMs) {
      if (track.readyState === 'ended') {
        throw new Error(`Video track ended immediately (${track.label || 'camera'}).`);
      }
      if (
        videoElement.readyState >= 2 &&
        videoElement.videoWidth > 0 &&
        videoElement.videoHeight > 0
      ) {
        return { width: videoElement.videoWidth, height: videoElement.videoHeight };
      }
      await new Promise((r) => window.setTimeout(r, 120));
    }

    const mutedNote = track.muted ? ' Video track is muted by OS/hardware shutter.' : '';
    throw new Error(
      `Timed out waiting for live frames from "${track.label || 'webcam'}" (readyState=${videoElement.readyState}, size=${videoElement.videoWidth}x${videoElement.videoHeight}).${mutedNote}`
    );
  }

  public async start(
    videoElement: HTMLVideoElement,
    onFrame: (landmarks: HandPoint[] | null, timestamp: number) => void,
    onStatusChange: (
      status: CameraStatus,
      error: CameraErrorDetails | null,
      diagnostics: CameraDiagnostics
    ) => void,
    deviceId?: string
  ): Promise<boolean> {
    // Release any other active tracker stream globally first (prevents dual streams)
    if (activeTrackerInstance && activeTrackerInstance !== this) {
      activeTrackerInstance.stop();
    }
    this.stop();

    const seqId = ++this.startSequenceId;
    activeTrackerInstance = this;
    this.videoEl = videoElement;
    this.consecutiveDetectErrors = 0;
    this.fallbackAttempted = false;

    const emit = (status: CameraStatus, error: CameraErrorDetails | null) => {
      this.status = status;
      this.lastError = error;
      this.diagnostics = { ...this.diagnostics, status };
      onStatusChange(status, error, { ...this.diagnostics });
    };

    this.diagnostics = {
      ...INITIAL_CAMERA_DIAGNOSTICS,
      status: 'initializing',
      mediapipeStatus: 'idle',
    };
    emit('initializing', null);

    // Pre-flight check 1: Secure context (HTTPS or localhost)
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      const details: CameraErrorDetails = {
        status: 'insecure-context',
        errorName: 'SecurityError',
        title: 'HTTPS or Localhost Required',
        message: 'Browsers only allow webcam access over HTTPS or http://localhost.',
        troubleshooting: 'Open the app over HTTPS or run locally on http://localhost:3000.',
        technicalDetail: `window.isSecureContext = false (${window.location.origin})`,
        isEmbeddedIframe: isInsideIframe(),
      };
      emit(details.status, details);
      return false;
    }

    // Pre-flight check 2: MediaDevices API availability
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const embedded = isInsideIframe();
      const details: CameraErrorDetails = {
        status: 'unsupported',
        errorName: 'NotSupportedError',
        title: 'Webcam API Unavailable',
        message: 'navigator.mediaDevices.getUserMedia is not available in this browser context.',
        troubleshooting: embedded
          ? 'This embedded frame does not expose camera devices. Open the app in a standalone Chrome, Edge, or Safari tab or run locally on http://localhost:3000.'
          : 'Use a modern desktop or mobile browser (Chrome, Edge, Firefox, or Safari).',
        technicalDetail: 'navigator.mediaDevices.getUserMedia is undefined',
        isEmbeddedIframe: embedded,
      };
      emit(details.status, details);
      return false;
    }

    // Pre-flight check 3: Iframe Permissions-Policy explicitly denying camera
    if (isInsideIframe() && isCameraBlockedByPermissionsPolicy()) {
      const details: CameraErrorDetails = {
        status: 'iframe-blocked',
        errorName: 'PermissionsPolicyError',
        title: 'Camera Restricted in Embedded Preview',
        message: 'The surrounding preview iframe Permissions-Policy disallows camera access.',
        troubleshooting:
          'Open the app link in a standalone browser tab or run `npm run dev` locally at http://localhost:3000 to grant webcam permissions.',
        technicalDetail: 'Permissions-Policy camera=()',
        isEmbeddedIframe: true,
      };
      emit(details.status, details);
      return false;
    }

    // Step A: Request laptop webcam stream (avoid forcing facingMode on desktop so default webcam opens cleanly)
    let stream: MediaStream;
    try {
      const primaryVideoConstraint: MediaTrackConstraints = deviceId
        ? {
            deviceId: { exact: deviceId },
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30, max: 30 },
          }
        : {
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30, max: 30 },
          };

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: primaryVideoConstraint,
          audio: false,
        });
      } catch (constraintErr) {
        const info = extractErrorInfo(constraintErr);
        if (info.name === 'OverconstrainedError' || info.name === 'NotReadableError') {
          // Retry with unconstrained camera (or bare deviceId) in case 640x480@30fps isn't supported by laptop webcam
          stream = await navigator.mediaDevices.getUserMedia({
            video: deviceId ? { deviceId: { exact: deviceId } } : true,
            audio: false,
          });
        } else {
          throw constraintErr;
        }
      }
    } catch (err) {
      if (seqId !== this.startSequenceId) return false;
      const details = classifyCameraFailure(err, 'camera');
      this.stopStreamOnly();
      emit(details.status, details);
      return false;
    }

    if (seqId !== this.startSequenceId) {
      stream.getTracks().forEach((t) => t.stop());
      return false;
    }

    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) {
      stream.getTracks().forEach((t) => t.stop());
      const details = classifyCameraFailure(
        new Error('MediaStream contained no video tracks.'),
        'camera'
      );
      emit(details.status, details);
      return false;
    }

    this.stream = stream;
    this.videoTrack = videoTrack;
    this.diagnostics = {
      ...this.diagnostics,
      deviceLabel: videoTrack.label || 'Webcam',
      trackState: videoTrack.readyState === 'live' ? 'live' : 'ended',
      trackMuted: Boolean(videoTrack.muted),
    };

    // Monitor live track disconnect / mute events
    videoTrack.onended = () => {
      if (seqId !== this.startSequenceId || !this.running) return;
      this.running = false;
      cancelAnimationFrame(this.rafId);
      const details = classifyCameraFailure(
        new Error(`Camera track ended unexpectedly (${videoTrack.label || 'webcam'}).`),
        'video-frames',
        videoTrack.label
      );
      this.diagnostics = { ...this.diagnostics, trackState: 'ended' };
      emit(details.status, details);
    };

    videoTrack.onmute = () => {
      if (seqId !== this.startSequenceId) return;
      this.diagnostics = { ...this.diagnostics, trackMuted: true };
      onStatusChange(this.status, this.lastError, { ...this.diagnostics });
    };

    videoTrack.onunmute = () => {
      if (seqId !== this.startSequenceId) return;
      this.diagnostics = { ...this.diagnostics, trackMuted: false };
      onStatusChange(this.status, this.lastError, { ...this.diagnostics });
    };

    // Step B: Attach stream to <video>, start playback, and VERIFY actual video frames decode
    try {
      videoElement.muted = true;
      videoElement.playsInline = true;
      videoElement.autoplay = true;
      videoElement.srcObject = stream;

      const playPromise = videoElement.play();
      if (playPromise !== undefined) {
        await playPromise;
      }

      const dims = await this.waitForLiveVideoFrames(videoElement, videoTrack, 6500);
      if (seqId !== this.startSequenceId) {
        this.stopStreamOnly();
        return false;
      }

      this.diagnostics = {
        ...this.diagnostics,
        width: dims.width,
        height: dims.height,
        trackState: videoTrack.readyState === 'live' ? 'live' : 'ended',
        trackMuted: Boolean(videoTrack.muted),
        mediapipeStatus: 'loading',
      };

      // IMMEDIATELY report Camera Ready so the user sees their live video right away while MediaPipe loads!
      emit('camera-ready', null);
    } catch (err) {
      if (seqId !== this.startSequenceId) return false;
      const details = classifyCameraFailure(err, 'video-frames', videoTrack.label);
      this.stopStreamOnly();
      emit(details.status, details);
      return false;
    }

    // Step C: Initialize MediaPipe Hand Landmarker (local 1.3.0 WASM + cloned buffer + GPU->CPU fallback)
    try {
      await this.ensureLandmarker(false);
    } catch (err) {
      if (seqId !== this.startSequenceId) return false;
      const details = classifyCameraFailure(err, 'mediapipe', videoTrack.label);
      this.diagnostics = { ...this.diagnostics, mediapipeStatus: 'error' };
      // Keep live video visible or stop cleanly? Stop stream so Retry starts fresh without leaks
      this.stopStreamOnly();
      emit(details.status, details);
      return false;
    }

    if (seqId !== this.startSequenceId) {
      this.stopStreamOnly();
      return false;
    }

    this.running = true;
    this.lastVideoTime = -1;
    this.lastTimestampMs = 0;
    this.diagnostics = {
      ...this.diagnostics,
      mediapipeStatus: 'ready',
      delegate: this.activeDelegate,
      framesProcessed: 0,
      lastDetectError: null,
    };
    emit('no-hand', null);

    // Step D: Real-time local detection loop with FPS & runtime GPU->CPU recovery
    let fpsWindowStart = performance.now();
    let fpsFrameCount = 0;
    let lastDiagPush = performance.now();

    const loop = () => {
      if (!this.running || !this.videoEl || !this.landmarker) return;
      const now = performance.now();

      if (
        this.videoEl.readyState >= 2 &&
        this.videoEl.videoWidth > 0 &&
        this.videoEl.videoHeight > 0 &&
        this.videoEl.currentTime !== this.lastVideoTime
      ) {
        this.lastVideoTime = this.videoEl.currentTime;
        const tsMs = Math.max(this.lastTimestampMs + 1, Math.round(now));
        this.lastTimestampMs = tsMs;

        try {
          const result = this.landmarker.detectForVideo(this.videoEl, tsMs);
          this.consecutiveDetectErrors = 0;
          fpsFrameCount += 1;
          this.diagnostics.framesProcessed += 1;
          this.diagnostics.lastDetectError = null;
          this.diagnostics.width = this.videoEl.videoWidth;
          this.diagnostics.height = this.videoEl.videoHeight;

          const firstHand = result.landmarks?.[0];
          if (firstHand && firstHand.length === 21) {
            const pts: HandPoint[] = firstHand.map((p) => ({ x: p.x, y: p.y, z: p.z }));
            this.diagnostics.landmarkCount = 21;
            if (this.status !== 'detecting-hand') {
              emit('detecting-hand', null);
            }
            onFrame(pts, tsMs);
          } else {
            this.diagnostics.landmarkCount = 0;
            if (this.status !== 'no-hand') {
              emit('no-hand', null);
            }
            onFrame(null, tsMs);
          }
        } catch (err) {
          const info = extractErrorInfo(err);
          this.consecutiveDetectErrors += 1;
          this.diagnostics.lastDetectError = `${info.name}: ${info.message}`;
          onFrame(null, tsMs);

          // If GPU delegate crashes at runtime (common when sharing WebGL with Three.js), auto-switch to CPU!
          if (
            this.consecutiveDetectErrors >= 3 &&
            this.activeDelegate === 'GPU' &&
            !this.fallbackAttempted
          ) {
            this.fallbackAttempted = true;
            this.running = false;
            this.ensureLandmarker(true)
              .then(() => {
                if (seqId !== this.startSequenceId) return;
                this.running = true;
                this.consecutiveDetectErrors = 0;
                this.diagnostics.delegate = this.activeDelegate;
                this.diagnostics.lastDetectError = null;
                emit('no-hand', null);
                this.rafId = requestAnimationFrame(loop);
              })
              .catch((cpuErr) => {
                if (seqId !== this.startSequenceId) return;
                const details = classifyCameraFailure(cpuErr, 'mediapipe', this.diagnostics.deviceLabel);
                this.stopStreamOnly();
                emit(details.status, details);
              });
            return;
          }

          // Surface persistent detection errors honestly instead of silently hanging on NO HAND
          if (this.consecutiveDetectErrors >= 10) {
            this.running = false;
            const details = classifyCameraFailure(err, 'mediapipe', this.diagnostics.deviceLabel);
            this.stopStreamOnly();
            emit(details.status, details);
            return;
          }
        }
      }

      // Push FPS + diagnostic telemetry roughly 2x/sec
      if (now - fpsWindowStart >= 1000) {
        this.diagnostics.fps = Math.round((fpsFrameCount * 1000) / (now - fpsWindowStart));
        fpsFrameCount = 0;
        fpsWindowStart = now;
      }
      if (now - lastDiagPush >= 500) {
        lastDiagPush = now;
        onStatusChange(this.status, this.lastError, { ...this.diagnostics });
      }

      this.rafId = requestAnimationFrame(loop);
    };

    this.rafId = requestAnimationFrame(loop);
    return true;
  }

  private stopStreamOnly() {
    if (this.videoTrack) {
      this.videoTrack.onended = null;
      this.videoTrack.onmute = null;
      this.videoTrack.onunmute = null;
      this.videoTrack = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.srcObject = null;
    }
  }

  public stop() {
    this.startSequenceId += 1;
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.stopStreamOnly();
    this.status = 'idle';
    this.lastError = null;
    this.diagnostics = { ...INITIAL_CAMERA_DIAGNOSTICS };
    if (activeTrackerInstance === this) {
      activeTrackerInstance = null;
    }
  }

  public dispose() {
    this.stop();
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
      this.activeDelegate = null;
    }
  }
}

export function drawHandPreviewOverlay(
  canvas: HTMLCanvasElement,
  landmarks: HandPoint[] | null,
  neutralCenter: { x: number; y: number } | null
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Neutral calibration target reticle (mirrored X)
  if (neutralCenter) {
    const nx = (1 - neutralCenter.x) * w;
    const ny = neutralCenter.y * h;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(nx, ny, 22, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(nx - 8, ny);
    ctx.lineTo(nx + 8, ny);
    ctx.moveTo(nx, ny - 8);
    ctx.lineTo(nx, ny + 8);
    ctx.stroke();
  }

  if (!landmarks) return;

  // Draw hand skeleton bones (mirrored horizontally for natural selfie view)
  ctx.strokeStyle = '#dc2638';
  ctx.lineWidth = 2.2;
  for (const [a, b] of HAND_CONNECTIONS) {
    const pA = landmarks[a];
    const pB = landmarks[b];
    ctx.beginPath();
    ctx.moveTo((1 - pA.x) * w, pA.y * h);
    ctx.lineTo((1 - pB.x) * w, pB.y * h);
    ctx.stroke();
  }

  // Draw 21 landmark nodes with fingertip highlights
  const fingertips = new Set([4, 8, 12, 16, 20]);
  for (let i = 0; i < landmarks.length; i++) {
    const pt = landmarks[i];
    ctx.fillStyle = i === 0 || i === 9 ? '#38bdf8' : fingertips.has(i) ? '#fbbf24' : '#f8fafc';
    ctx.beginPath();
    ctx.arc((1 - pt.x) * w, pt.y * h, i === 0 ? 5 : fingertips.has(i) ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
