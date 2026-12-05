import type { GesturePrediction, HandPoint, LandmarkFrame } from '../ml/types.ts';

function dist2D(a: HandPoint, b: HandPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function getPalmCenter(landmarks: HandPoint[]): HandPoint {
  const idxs = [0, 5, 9, 13, 17];
  let x = 0;
  let y = 0;
  let z = 0;
  for (const i of idxs) {
    x += landmarks[i].x;
    y += landmarks[i].y;
    z += landmarks[i].z;
  }
  return { x: x / idxs.length, y: y / idxs.length, z: z / idxs.length };
}

export function getPalmScale(landmarks: HandPoint[]): number {
  // Average of wrist->middleMCP and indexMCP->pinkyMCP gives much stabler depth estimation
  const len = dist2D(landmarks[0], landmarks[9]);
  const width = dist2D(landmarks[5], landmarks[17]);
  return Math.max(0.025, (len + width) * 0.5);
}

function countExtendedFingers(landmarks: HandPoint[]): number {
  const wrist = landmarks[0];
  const fingerPairs: Array<[number, number]> = [
    [8, 6],   // Index tip vs PIP
    [12, 10], // Middle tip vs PIP
    [16, 14], // Ring tip vs PIP
    [20, 18], // Pinky tip vs PIP
  ];
  let extended = 0;
  for (const [tipIdx, pipIdx] of fingerPairs) {
    if (dist2D(landmarks[tipIdx], wrist) > dist2D(landmarks[pipIdx], wrist) * 1.1) {
      extended += 1;
    }
  }
  // Thumb extension relative to pinky MCP
  if (dist2D(landmarks[4], landmarks[17]) > dist2D(landmarks[3], landmarks[17]) * 1.07) {
    extended += 1;
  }
  return extended;
}

/**
 * Reliable MediaPipe rule-based gesture recognizer used as fallback
 * until sufficient real user samples are collected to train the Temporal 1D CNN.
 */
export function classifyRuleBasedGesture(
  frames: LandmarkFrame[],
  neutralY = 0.52
): GesturePrediction {
  const valid = frames.filter((f) => f.landmarks && f.landmarks.length === 21);
  if (valid.length === 0) {
    return { gesture: 'neutral', confidence: 0, source: 'rule-fallback' };
  }

  const latest = valid[valid.length - 1].landmarks!;
  const extended = countExtendedFingers(latest);
  const currCenter = getPalmCenter(latest);
  const currScale = getPalmScale(latest);

  // Temporal window over last ~5 frames (~160ms)
  const lookbackIdx = Math.max(0, valid.length - 5);
  const prev = valid[lookbackIdx].landmarks!;
  const prevCenter = getPalmCenter(prev);
  const prevScale = getPalmScale(prev);

  // Camera preview is mirrored: decreasing raw X = hand moving right on screen
  const screenDx = -(currCenter.x - prevCenter.x);
  const screenDy = currCenter.y - prevCenter.y; // negative = moving upward
  const scaleGrowth = (currScale - prevScale) / Math.max(0.03, prevScale);

  // 1. Punch-like forward thrust (rapid hand enlargement toward camera with curled fingers)
  if (scaleGrowth > 0.17 && extended <= 2) {
    return {
      gesture: 'punch',
      confidence: Math.min(0.96, 0.72 + scaleGrowth),
      source: 'rule-fallback',
    };
  }

  // 2. Quick left/right swipes
  if (Math.abs(screenDx) > 0.12 && Math.abs(screenDx) > Math.abs(screenDy) * 1.35) {
    const conf = Math.min(0.95, 0.68 + Math.abs(screenDx) * 1.25);
    return {
      gesture: screenDx < 0 ? 'left_swipe' : 'right_swipe',
      confidence: conf,
      source: 'rule-fallback',
    };
  }

  // 3. Raise hand upward to shoot web & swing
  if (screenDy < -0.11 || currCenter.y < neutralY - 0.19) {
    return {
      gesture: 'upward_move',
      confidence: Math.min(0.94, 0.72 + Math.abs(screenDy)),
      source: 'rule-fallback',
    };
  }

  // 4. Brisk downward motion
  if (screenDy > 0.14) {
    return {
      gesture: 'downward_move',
      confidence: Math.min(0.91, 0.7 + Math.abs(screenDy)),
      source: 'rule-fallback',
    };
  }

  // 5. Static hand poses: Open palm = Stop, Closed fist = Combat Stance
  if (extended >= 5) {
    return { gesture: 'open_palm', confidence: 0.91, source: 'rule-fallback' };
  }
  if (extended === 0) {
    return { gesture: 'closed_fist', confidence: 0.89, source: 'rule-fallback' };
  }

  return { gesture: 'neutral', confidence: 0.45, source: 'rule-fallback' };
}
