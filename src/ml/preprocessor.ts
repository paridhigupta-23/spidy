import type { GestureClass, GestureSample, HandPoint, LandmarkFrame } from './types.ts';
import { GESTURE_CLASSES } from './types.ts';

export const SEQUENCE_LENGTH = 24;
export const LANDMARK_COUNT = 21;
// 21 * 3 wrist-centered, palm-scale-normalized coords
// + 3 sequence-relative normalized trajectory (dx0, dy0, dScale0)
// + 3 frame-to-frame temporal velocity (vx, vy, vScale)
export const FEATURE_DIM = LANDMARK_COUNT * 3 + 6; // 69

export interface ProcessedSample {
  id: string;
  features: Float32Array; // length = SEQUENCE_LENGTH * FEATURE_DIM
  labelIndex: number;
  label: GestureClass;
}

export interface DatasetSplits {
  train: ProcessedSample[];
  val: ProcessedSample[];
  test: ProcessedSample[];
}

export interface DatasetValidationResult {
  valid: boolean;
  samples: GestureSample[];
  rejectedCount: number;
  error?: string;
}

function dist3(a: HandPoint, b: HandPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Robust hand scale invariant to finger curling (averages wrist->middleMCP and palm width indexMCP->pinkyMCP).
 */
export function computeHandScale(points: HandPoint[]): number {
  const length = dist3(points[0], points[9]);
  const width = dist3(points[5], points[17]);
  return Math.max(0.025, (length + width) * 0.5);
}

function palmCenter(points: HandPoint[]): HandPoint {
  const indices = [0, 5, 9, 13, 17];
  let x = 0;
  let y = 0;
  let z = 0;
  for (const idx of indices) {
    x += points[idx].x;
    y += points[idx].y;
    z += points[idx].z;
  }
  return { x: x / indices.length, y: y / indices.length, z: z / indices.length };
}

/**
 * Handles brief occluded frames by linearly interpolating between nearest valid 21-point frames.
 */
export function fillMissingFrames(frames: LandmarkFrame[]): HandPoint[][] {
  const validIndices: number[] = [];
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].landmarks && frames[i].landmarks!.length === LANDMARK_COUNT) {
      validIndices.push(i);
    }
  }
  if (validIndices.length === 0) {
    return [];
  }

  const filled: HandPoint[][] = [];
  for (let i = 0; i < frames.length; i++) {
    const lm = frames[i].landmarks;
    if (lm && lm.length === LANDMARK_COUNT) {
      filled.push(lm);
      continue;
    }
    let prev = -1;
    let next = -1;
    for (const v of validIndices) {
      if (v < i) prev = v;
      if (v > i && next === -1) next = v;
    }
    if (prev !== -1 && next !== -1) {
      const alpha = (i - prev) / (next - prev);
      const a = frames[prev].landmarks!;
      const b = frames[next].landmarks!;
      filled.push(
        a.map((p, k) => ({
          x: p.x + (b[k].x - p.x) * alpha,
          y: p.y + (b[k].y - p.y) * alpha,
          z: p.z + (b[k].z - p.z) * alpha,
        }))
      );
    } else if (prev !== -1) {
      filled.push(frames[prev].landmarks!);
    } else {
      filled.push(frames[next].landmarks!);
    }
  }
  return filled;
}

/**
 * Normalizes a landmark sequence into a fixed [SEQUENCE_LENGTH x FEATURE_DIM] Float32Array.
 * Invariant to distance from camera, user hand size, and position in frame, while encoding
 * both sequence-level displacement and frame-to-frame temporal velocity.
 */
export function preprocessSequence(frames: LandmarkFrame[]): Float32Array | null {
  const filled = fillMissingFrames(frames);
  if (filled.length < 4) return null;

  // Resample to fixed SEQUENCE_LENGTH via linear interpolation
  const resampled: HandPoint[][] = [];
  for (let t = 0; t < SEQUENCE_LENGTH; t++) {
    const pos = (t / (SEQUENCE_LENGTH - 1)) * (filled.length - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(filled.length - 1, i0 + 1);
    const alpha = pos - i0;
    const f0 = filled[i0];
    const f1 = filled[i1];
    const pts: HandPoint[] = new Array(LANDMARK_COUNT);
    for (let k = 0; k < LANDMARK_COUNT; k++) {
      pts[k] = {
        x: f0[k].x + (f1[k].x - f0[k].x) * alpha,
        y: f0[k].y + (f1[k].y - f0[k].y) * alpha,
        z: f0[k].z + (f1[k].z - f0[k].z) * alpha,
      };
    }
    resampled.push(pts);
  }

  const out = new Float32Array(SEQUENCE_LENGTH * FEATURE_DIM);
  const firstCenter = palmCenter(resampled[0]);
  const firstScale = computeHandScale(resampled[0]);

  let prevCenter = firstCenter;
  let prevScale = firstScale;

  for (let t = 0; t < SEQUENCE_LENGTH; t++) {
    const pts = resampled[t];
    const wrist = pts[0];
    const scale = computeHandScale(pts);
    const center = palmCenter(pts);
    const offset = t * FEATURE_DIM;

    // 1. Local pose: translation-invariant (wrist=0) and scale/distance-invariant (/ scale)
    for (let k = 0; k < LANDMARK_COUNT; k++) {
      out[offset + k * 3] = (pts[k].x - wrist.x) / scale;
      out[offset + k * 3 + 1] = (pts[k].y - wrist.y) / scale;
      out[offset + k * 3 + 2] = (pts[k].z - wrist.z) / scale;
    }

    // 2. Normalized trajectory relative to sequence start (scale-normalized so hand distance cancels out)
    out[offset + 63] = (center.x - firstCenter.x) / firstScale;
    out[offset + 64] = (center.y - firstCenter.y) / firstScale;
    out[offset + 65] = (scale - firstScale) / firstScale;

    // 3. Consecutive frame-to-frame temporal velocity (critical for punch, swipe, upward/downward bursts)
    out[offset + 66] = ((center.x - prevCenter.x) / scale) * 6.0;
    out[offset + 67] = ((center.y - prevCenter.y) / scale) * 6.0;
    out[offset + 68] = ((scale - prevScale) / prevScale) * 6.0;

    prevCenter = center;
    prevScale = scale;
  }

  return out;
}

/**
 * Validates imported JSON gesture datasets strictly before accepting them.
 */
export function validateImportedDataset(raw: unknown): DatasetValidationResult {
  if (!Array.isArray(raw)) {
    return {
      valid: false,
      samples: [],
      rejectedCount: 0,
      error: 'Dataset JSON must be an array of recorded gesture sequences.',
    };
  }
  if (raw.length === 0) {
    return {
      valid: false,
      samples: [],
      rejectedCount: 0,
      error: 'Dataset JSON is empty (0 sequences).',
    };
  }

  const validSamples: GestureSample[] = [];
  const seenIds = new Set<string>();
  let rejectedCount = 0;

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') {
      rejectedCount++;
      continue;
    }

    const label = item.label;
    if (typeof label !== 'string' || !GESTURE_CLASSES.includes(label as GestureClass)) {
      rejectedCount++;
      continue;
    }

    if (!Array.isArray(item.frames) || item.frames.length < 6) {
      rejectedCount++;
      continue;
    }

    const parsedFrames: LandmarkFrame[] = [];
    let validLandmarkFrames = 0;
    let corruptFrame = false;

    for (const f of item.frames) {
      if (!f || typeof f !== 'object') {
        corruptFrame = true;
        break;
      }
      const frameObj = f as { timestamp?: unknown; landmarks?: unknown };
      const ts = typeof frameObj.timestamp === 'number' && Number.isFinite(frameObj.timestamp)
        ? frameObj.timestamp
        : parsedFrames.length * 33;

      if (frameObj.landmarks === null) {
        parsedFrames.push({ timestamp: ts, landmarks: null });
        continue;
      }

      if (!Array.isArray(frameObj.landmarks) || frameObj.landmarks.length !== LANDMARK_COUNT) {
        corruptFrame = true;
        break;
      }

      const pts: HandPoint[] = [];
      for (const p of frameObj.landmarks) {
        const pt = p as { x?: unknown; y?: unknown; z?: unknown };
        if (
          typeof pt?.x !== 'number' ||
          typeof pt?.y !== 'number' ||
          typeof pt?.z !== 'number' ||
          !Number.isFinite(pt.x) ||
          !Number.isFinite(pt.y) ||
          !Number.isFinite(pt.z)
        ) {
          corruptFrame = true;
          break;
        }
        pts.push({ x: pt.x, y: pt.y, z: pt.z });
      }
      if (corruptFrame) break;

      validLandmarkFrames++;
      parsedFrames.push({ timestamp: ts, landmarks: pts });
    }

    if (corruptFrame || validLandmarkFrames < 6) {
      rejectedCount++;
      continue;
    }

    let id =
      typeof item.id === 'string' && item.id.trim().length > 0
        ? item.id.trim()
        : `imp-${Date.now()}-${i}`;
    while (seenIds.has(id)) {
      id = `${id}-${Math.random().toString(36).slice(2, 5)}`;
    }
    seenIds.add(id);

    validSamples.push({
      id,
      label: label as GestureClass,
      frames: parsedFrames,
      createdAt:
        typeof item.createdAt === 'string' && item.createdAt
          ? item.createdAt
          : new Date().toISOString(),
    });
  }

  if (validSamples.length === 0) {
    return {
      valid: false,
      samples: [],
      rejectedCount,
      error: `No valid hand-landmark sequences found (${rejectedCount} rejected). Each sequence needs a valid gesture label and at least 6 frames with 21 finite (x,y,z) landmarks.`,
    };
  }

  return {
    valid: true,
    samples: validSamples,
    rejectedCount,
  };
}

/**
 * Deterministic seeded shuffle + stratified train/val/test split (70/15/15) with zero sample overlap.
 */
export function buildDatasetSplits(samples: GestureSample[], seed = 42): DatasetSplits {
  let rngState = seed >>> 0;
  const rand = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  const byClass = new Map<GestureClass, ProcessedSample[]>();
  for (const cls of GESTURE_CLASSES) byClass.set(cls, []);

  for (const s of samples) {
    const labelIndex = GESTURE_CLASSES.indexOf(s.label);
    if (labelIndex === -1) continue;
    const features = preprocessSequence(s.frames);
    if (!features) continue;
    byClass.get(s.label)!.push({ id: s.id, features, labelIndex, label: s.label });
  }

  const train: ProcessedSample[] = [];
  const val: ProcessedSample[] = [];
  const test: ProcessedSample[] = [];

  for (const list of byClass.values()) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    const n = list.length;
    if (n === 0) continue;
    if (n === 1) {
      train.push(list[0]);
      continue;
    }
    if (n === 2) {
      train.push(list[0]);
      test.push(list[1]);
      continue;
    }
    const testCount = Math.max(1, Math.round(n * 0.15));
    const valCount = Math.max(1, Math.round(n * 0.15));
    const trainCount = Math.max(1, n - testCount - valCount);

    train.push(...list.slice(0, trainCount));
    val.push(...list.slice(trainCount, trainCount + valCount));
    test.push(...list.slice(trainCount + valCount));
  }

  return { train, val, test };
}
