#!/usr/bin/env node
/**
 * Standalone Temporal 1D CNN training & evaluation pipeline for Spidy gesture datasets.
 *
 * Usage:
 *   npm run train:cnn -- ml/dataset.json [public/models/spidy-gesture-cnn.json]
 *
 * Export real labelled webcam samples from the in-app ML Gesture Lab first.
 */
import fs from 'node:fs';
import path from 'node:path';

const GESTURE_CLASSES = [
  'open_palm',
  'closed_fist',
  'punch',
  'left_swipe',
  'right_swipe',
  'upward_move',
  'downward_move',
];
const SEQUENCE_LENGTH = 24;
const LANDMARK_COUNT = 21;
const FEATURE_DIM = LANDMARK_COUNT * 3 + 6;
const CONV1_OUT = 16;
const CONV2_OUT = 24;
const KERNEL = 3;
const T_POOL = SEQUENCE_LENGTH / 2;

const inputPath = process.argv[2] || 'ml/dataset.json';
const outputPath = process.argv[3] || 'public/models/spidy-gesture-cnn.json';

if (!fs.existsSync(inputPath)) {
  console.error(`Dataset file not found: ${inputPath}`);
  console.error('Record labelled webcam samples in the ML Gesture Lab, export dataset.json, and rerun.');
  process.exit(1);
}

const rawSamples = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
if (!Array.isArray(rawSamples) || rawSamples.length < 14) {
  console.error('Need at least 14 labelled gesture samples across 2+ classes to train the Temporal 1D CNN.');
  process.exit(1);
}

function dist3(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function handScale(pts) {
  return Math.max(0.025, (dist3(pts[0], pts[9]) + dist3(pts[5], pts[17])) * 0.5);
}

function palmCenter(pts) {
  const idxs = [0, 5, 9, 13, 17];
  let x = 0, y = 0, z = 0;
  for (const i of idxs) {
    x += pts[i].x;
    y += pts[i].y;
    z += pts[i].z;
  }
  return { x: x / idxs.length, y: y / idxs.length, z: z / idxs.length };
}

function preprocess(frames) {
  const valid = frames.filter((f) => Array.isArray(f.landmarks) && f.landmarks.length === LANDMARK_COUNT).map((f) => f.landmarks);
  if (valid.length < 4) return null;
  const resampled = [];
  for (let t = 0; t < SEQUENCE_LENGTH; t++) {
    const pos = (t / (SEQUENCE_LENGTH - 1)) * (valid.length - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(valid.length - 1, i0 + 1);
    const a = pos - i0;
    resampled.push(valid[i0].map((p, k) => ({
      x: p.x + (valid[i1][k].x - p.x) * a,
      y: p.y + (valid[i1][k].y - p.y) * a,
      z: p.z + (valid[i1][k].z - p.z) * a,
    })));
  }
  const out = new Float32Array(SEQUENCE_LENGTH * FEATURE_DIM);
  const c0 = palmCenter(resampled[0]);
  const s0 = handScale(resampled[0]);
  let prevC = c0;
  let prevS = s0;
  for (let t = 0; t < SEQUENCE_LENGTH; t++) {
    const pts = resampled[t];
    const w = pts[0];
    const s = handScale(pts);
    const c = palmCenter(pts);
    const off = t * FEATURE_DIM;
    for (let k = 0; k < LANDMARK_COUNT; k++) {
      out[off + k * 3] = (pts[k].x - w.x) / s;
      out[off + k * 3 + 1] = (pts[k].y - w.y) / s;
      out[off + k * 3 + 2] = (pts[k].z - w.z) / s;
    }
    out[off + 63] = (c.x - c0.x) / s0;
    out[off + 64] = (c.y - c0.y) / s0;
    out[off + 65] = (s - s0) / s0;
    out[off + 66] = ((c.x - prevC.x) / s) * 6.0;
    out[off + 67] = ((c.y - prevC.y) / s) * 6.0;
    out[off + 68] = ((s - prevS) / prevS) * 6.0;
    prevC = c;
    prevS = s;
  }
  return out;
}

const processed = [];
for (const sample of rawSamples) {
  const idx = GESTURE_CLASSES.indexOf(sample.label);
  if (idx === -1) continue;
  const features = preprocess(sample.frames || []);
  if (features) processed.push({ features, labelIndex: idx, label: sample.label });
}

console.log(`Loaded ${processed.length} valid gesture sequences from ${inputPath}.`);

// Stratified 70/15/15 split
const train = [], val = [], test = [];
for (let c = 0; c < GESTURE_CLASSES.length; c++) {
  const group = processed.filter((p) => p.labelIndex === c);
  const nTest = group.length >= 3 ? Math.max(1, Math.round(group.length * 0.15)) : 0;
  const nVal = group.length >= 3 ? Math.max(1, Math.round(group.length * 0.15)) : 0;
  const nTrain = Math.max(0, group.length - nTest - nVal);
  train.push(...group.slice(0, nTrain));
  val.push(...group.slice(nTrain, nTrain + nVal));
  test.push(...group.slice(nTrain + nVal));
}

console.log(`Split sizes -> Train: ${train.length}, Val: ${val.length}, Test: ${test.length}`);

// He-initialized Temporal 1D CNN
let seed = 1337;
const randn = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  const u1 = Math.max(1e-7, seed / 4294967296);
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * (seed / 4294967296));
};
const initW = (n, fanIn) => Float32Array.from({ length: n }, () => randn() * Math.sqrt(2 / fanIn));

const conv1W = initW(CONV1_OUT * KERNEL * FEATURE_DIM, KERNEL * FEATURE_DIM);
const conv1B = new Float32Array(CONV1_OUT);
const conv2W = initW(CONV2_OUT * KERNEL * CONV1_OUT, KERNEL * CONV1_OUT);
const conv2B = new Float32Array(CONV2_OUT);
const denseW = initW(GESTURE_CLASSES.length * CONV2_OUT, CONV2_OUT);
const denseB = new Float32Array(GESTURE_CLASSES.length);

function forward(x) {
  const c1Pre = new Float32Array(SEQUENCE_LENGTH * CONV1_OUT);
  const c1Relu = new Float32Array(SEQUENCE_LENGTH * CONV1_OUT);
  for (let t = 0; t < SEQUENCE_LENGTH; t++) {
    for (let oc = 0; oc < CONV1_OUT; oc++) {
      let sum = conv1B[oc];
      for (let k = 0; k < KERNEL; k++) {
        const ti = t + k - 1;
        if (ti < 0 || ti >= SEQUENCE_LENGTH) continue;
        for (let ic = 0; ic < FEATURE_DIM; ic++) {
          sum += x[ti * FEATURE_DIM + ic] * conv1W[(oc * KERNEL + k) * FEATURE_DIM + ic];
        }
      }
      c1Pre[t * CONV1_OUT + oc] = sum;
      c1Relu[t * CONV1_OUT + oc] = sum > 0 ? sum : 0;
    }
  }
  const pool = new Float32Array(T_POOL * CONV1_OUT);
  const poolArg = new Int32Array(T_POOL * CONV1_OUT);
  for (let p = 0; p < T_POOL; p++) {
    for (let c = 0; c < CONV1_OUT; c++) {
      const a = c1Relu[p * 2 * CONV1_OUT + c];
      const b = c1Relu[(p * 2 + 1) * CONV1_OUT + c];
      pool[p * CONV1_OUT + c] = a >= b ? a : b;
      poolArg[p * CONV1_OUT + c] = a >= b ? p * 2 : p * 2 + 1;
    }
  }
  const c2Pre = new Float32Array(T_POOL * CONV2_OUT);
  const c2Relu = new Float32Array(T_POOL * CONV2_OUT);
  for (let t = 0; t < T_POOL; t++) {
    for (let oc = 0; oc < CONV2_OUT; oc++) {
      let sum = conv2B[oc];
      for (let k = 0; k < KERNEL; k++) {
        const ti = t + k - 1;
        if (ti < 0 || ti >= T_POOL) continue;
        for (let ic = 0; ic < CONV1_OUT; ic++) {
          sum += pool[ti * CONV1_OUT + ic] * conv2W[(oc * KERNEL + k) * CONV1_OUT + ic];
        }
      }
      c2Pre[t * CONV2_OUT + oc] = sum;
      c2Relu[t * CONV2_OUT + oc] = sum > 0 ? sum : 0;
    }
  }
  const gap = new Float32Array(CONV2_OUT);
  for (let t = 0; t < T_POOL; t++) {
    for (let c = 0; c < CONV2_OUT; c++) gap[c] += c2Relu[t * CONV2_OUT + c] / T_POOL;
  }
  const logits = new Float32Array(GESTURE_CLASSES.length);
  let maxL = -Infinity;
  for (let cls = 0; cls < GESTURE_CLASSES.length; cls++) {
    let sum = denseB[cls];
    for (let c = 0; c < CONV2_OUT; c++) sum += gap[c] * denseW[cls * CONV2_OUT + c];
    logits[cls] = sum;
    if (sum > maxL) maxL = sum;
  }
  const probs = new Float32Array(GESTURE_CLASSES.length);
  let expSum = 0;
  for (let cls = 0; cls < GESTURE_CLASSES.length; cls++) {
    probs[cls] = Math.exp(logits[cls] - maxL);
    expSum += probs[cls];
  }
  for (let cls = 0; cls < GESTURE_CLASSES.length; cls++) probs[cls] /= expSum;
  return { x, c1Pre, pool, poolArg, c2Pre, gap, probs };
}

const params = [conv1W, conv1B, conv2W, conv2B, denseW, denseB];
const grads = params.map((p) => new Float32Array(p.length));
const mArr = params.map((p) => new Float32Array(p.length));
const vArr = params.map((p) => new Float32Array(p.length));

for (let epoch = 1; epoch <= 30; epoch++) {
  grads.forEach((g) => g.fill(0));
  let loss = 0;
  let ok = 0;
  for (const s of train) {
    const cache = forward(s.features);
    loss += -Math.log(Math.max(1e-7, cache.probs[s.labelIndex]));
    let pred = 0;
    for (let i = 1; i < GESTURE_CLASSES.length; i++) if (cache.probs[i] > cache.probs[pred]) pred = i;
    if (pred === s.labelIndex) ok++;

    const dLogits = cache.probs.map((p, cls) => (p - (cls === s.labelIndex ? 1 : 0)) / train.length);
    const dGap = new Float32Array(CONV2_OUT);
    for (let cls = 0; cls < GESTURE_CLASSES.length; cls++) {
      grads[5][cls] += dLogits[cls];
      for (let c = 0; c < CONV2_OUT; c++) {
        grads[4][cls * CONV2_OUT + c] += dLogits[cls] * cache.gap[c];
        dGap[c] += dLogits[cls] * denseW[cls * CONV2_OUT + c];
      }
    }
    const dC2Pre = new Float32Array(T_POOL * CONV2_OUT);
    for (let t = 0; t < T_POOL; t++) {
      for (let c = 0; c < CONV2_OUT; c++) {
        dC2Pre[t * CONV2_OUT + c] = cache.c2Pre[t * CONV2_OUT + c] > 0 ? dGap[c] / T_POOL : 0;
      }
    }
    const dPool = new Float32Array(T_POOL * CONV1_OUT);
    for (let t = 0; t < T_POOL; t++) {
      for (let oc = 0; oc < CONV2_OUT; oc++) {
        const gv = dC2Pre[t * CONV2_OUT + oc];
        if (!gv) continue;
        grads[3][oc] += gv;
        for (let k = 0; k < KERNEL; k++) {
          const ti = t + k - 1;
          if (ti < 0 || ti >= T_POOL) continue;
          for (let ic = 0; ic < CONV1_OUT; ic++) {
            grads[2][(oc * KERNEL + k) * CONV1_OUT + ic] += gv * cache.pool[ti * CONV1_OUT + ic];
            dPool[ti * CONV1_OUT + ic] += gv * conv2W[(oc * KERNEL + k) * CONV1_OUT + ic];
          }
        }
      }
    }
    const dC1Pre = new Float32Array(SEQUENCE_LENGTH * CONV1_OUT);
    for (let p = 0; p < T_POOL; p++) {
      for (let c = 0; c < CONV1_OUT; c++) {
        const winT = cache.poolArg[p * CONV1_OUT + c];
        if (cache.c1Pre[winT * CONV1_OUT + c] > 0) dC1Pre[winT * CONV1_OUT + c] += dPool[p * CONV1_OUT + c];
      }
    }
    for (let t = 0; t < SEQUENCE_LENGTH; t++) {
      for (let oc = 0; oc < CONV1_OUT; oc++) {
        const gv = dC1Pre[t * CONV1_OUT + oc];
        if (!gv) continue;
        grads[1][oc] += gv;
        for (let k = 0; k < KERNEL; k++) {
          const ti = t + k - 1;
          if (ti < 0 || ti >= SEQUENCE_LENGTH) continue;
          for (let ic = 0; ic < FEATURE_DIM; ic++) {
            grads[0][(oc * KERNEL + k) * FEATURE_DIM + ic] += gv * cache.x[ti * FEATURE_DIM + ic];
          }
        }
      }
    }
  }
  const bc1 = 1 - 0.9 ** epoch;
  const bc2 = 1 - 0.999 ** epoch;
  for (let pIdx = 0; pIdx < params.length; pIdx++) {
    for (let i = 0; i < params[pIdx].length; i++) {
      const gi = grads[pIdx][i];
      mArr[pIdx][i] = 0.9 * mArr[pIdx][i] + 0.1 * gi;
      vArr[pIdx][i] = 0.999 * vArr[pIdx][i] + 0.001 * gi * gi;
      params[pIdx][i] -= (0.008 * (mArr[pIdx][i] / bc1)) / (Math.sqrt(vArr[pIdx][i] / bc2) + 1e-8);
    }
  }
  if (epoch % 5 === 0 || epoch === 1) {
    console.log(`Epoch ${String(epoch).padStart(2, '0')}/30 | Train Loss: ${(loss / train.length).toFixed(4)} | Train Acc: ${((ok / train.length) * 100).toFixed(1)}%`);
  }
}

const evalSet = test.length > 0 ? test : val.length > 0 ? val : train;
const confusionMatrix = Array.from({ length: GESTURE_CLASSES.length }, () => Array(GESTURE_CLASSES.length).fill(0));
let correct = 0;
for (const s of evalSet) {
  const { probs } = forward(s.features);
  let pred = 0;
  for (let i = 1; i < GESTURE_CLASSES.length; i++) if (probs[i] > probs[pred]) pred = i;
  confusionMatrix[s.labelIndex][pred]++;
  if (pred === s.labelIndex) correct++;
}

const perClass = GESTURE_CLASSES.map((label, c) => {
  const tp = confusionMatrix[c][c];
  let fp = 0, fn = 0, support = 0;
  for (let i = 0; i < GESTURE_CLASSES.length; i++) {
    support += confusionMatrix[c][i];
    if (i !== c) {
      fp += confusionMatrix[i][c];
      fn += confusionMatrix[c][i];
    }
  }
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { label, precision, recall, f1, support };
});

const active = perClass.filter((x) => x.support > 0);
const denom = Math.max(1, active.length);
const evaluation = {
  accuracy: evalSet.length ? correct / evalSet.length : 0,
  macroPrecision: active.reduce((a, b) => a + b.precision, 0) / denom,
  macroRecall: active.reduce((a, b) => a + b.recall, 0) / denom,
  macroF1: active.reduce((a, b) => a + b.f1, 0) / denom,
  confusionMatrix,
  perClass,
  splitSizes: { train: train.length, val: val.length, test: test.length },
};

const exported = {
  version: '1.0.0',
  architecture: 'Conv1D(66->16,k=3)+ReLU+MaxPool(2)+Conv1D(16->24,k=3)+ReLU+GAP+Dense(24->7)+Softmax',
  sequenceLength: SEQUENCE_LENGTH,
  featureDim: FEATURE_DIM,
  classes: GESTURE_CLASSES,
  trainedAt: new Date().toISOString(),
  sampleCount: processed.length,
  weights: {
    conv1W: Array.from(conv1W),
    conv1B: Array.from(conv1B),
    conv2W: Array.from(conv2W),
    conv2B: Array.from(conv2B),
    denseW: Array.from(denseW),
    denseB: Array.from(denseB),
  },
  evaluation,
};

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, JSON.stringify(exported, null, 2));
console.log(`\nEvaluation Accuracy: ${(evaluation.accuracy * 100).toFixed(1)}% | Macro F1: ${(evaluation.macroF1 * 100).toFixed(1)}%`);
console.log(`Saved browser-ready Temporal 1D CNN weights to ${outputPath}`);
