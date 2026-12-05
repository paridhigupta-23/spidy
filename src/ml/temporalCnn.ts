import { FEATURE_DIM, SEQUENCE_LENGTH, type DatasetSplits, type ProcessedSample } from './preprocessor.ts';
import {
  GESTURE_CLASSES,
  type ClassMetric,
  type EvaluationReport,
  type GestureClass,
  type SerializedCnnModel,
  type TrainingEpochLog,
} from './types.ts';

const CONV1_OUT = 16;
const CONV2_OUT = 24;
const KERNEL = 3;
const NUM_CLASSES = GESTURE_CLASSES.length;
const T1 = SEQUENCE_LENGTH; // 24
const T_POOL = T1 / 2; // 12

interface ForwardCache {
  x: Float32Array; // [T1, FEATURE_DIM]
  c1Pre: Float32Array; // [T1, CONV1_OUT]
  c1Relu: Float32Array; // [T1, CONV1_OUT]
  pool: Float32Array; // [T_POOL, CONV1_OUT]
  poolArgMax: Int32Array; // [T_POOL, CONV1_OUT]
  c2Pre: Float32Array; // [T_POOL, CONV2_OUT]
  c2Relu: Float32Array; // [T_POOL, CONV2_OUT]
  gap: Float32Array; // [CONV2_OUT]
  logits: Float32Array; // [NUM_CLASSES]
  probs: Float32Array; // [NUM_CLASSES]
}

export function validateSerializedModel(raw: unknown): {
  valid: boolean;
  model?: SerializedCnnModel;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Model JSON must be an object.' };
  }
  const m = raw as Partial<SerializedCnnModel>;
  if (!m.weights || typeof m.weights !== 'object') {
    return { valid: false, error: 'Missing weights object in model JSON.' };
  }
  if (!Array.isArray(m.classes) || m.classes.length !== NUM_CLASSES) {
    return { valid: false, error: `Model must map all ${NUM_CLASSES} gesture classes.` };
  }
  if (typeof m.sampleCount !== 'number' || m.sampleCount <= 0) {
    return { valid: false, error: 'Model JSON has 0 training samples and cannot be loaded.' };
  }
  if (m.sequenceLength !== SEQUENCE_LENGTH || m.featureDim !== FEATURE_DIM) {
    return {
      valid: false,
      error: `Model input shape [${m.sequenceLength}x${m.featureDim}] does not match current pipeline [${SEQUENCE_LENGTH}x${FEATURE_DIM}]. Retrain on your dataset.`,
    };
  }

  const expected = {
    conv1W: CONV1_OUT * KERNEL * FEATURE_DIM,
    conv1B: CONV1_OUT,
    conv2W: CONV2_OUT * KERNEL * CONV1_OUT,
    conv2B: CONV2_OUT,
    denseW: NUM_CLASSES * CONV2_OUT,
    denseB: NUM_CLASSES,
  };

  for (const [key, len] of Object.entries(expected)) {
    const arr = (m.weights as Record<string, unknown>)[key];
    if (!Array.isArray(arr) || arr.length !== len) {
      return {
        valid: false,
        error: `Weight tensor "${key}" has invalid length (expected ${len}).`,
      };
    }
    for (let i = 0; i < arr.length; i++) {
      if (typeof arr[i] !== 'number' || !Number.isFinite(arr[i])) {
        return { valid: false, error: `Weight tensor "${key}" contains non-finite values.` };
      }
    }
  }

  return { valid: true, model: m as SerializedCnnModel };
}

export class Temporal1DCNN {
  public conv1W: Float32Array; // [CONV1_OUT, KERNEL, FEATURE_DIM]
  public conv1B: Float32Array; // [CONV1_OUT]
  public conv2W: Float32Array; // [CONV2_OUT, KERNEL, CONV1_OUT]
  public conv2B: Float32Array; // [CONV2_OUT]
  public denseW: Float32Array; // [NUM_CLASSES, CONV2_OUT]
  public denseB: Float32Array; // [NUM_CLASSES]

  constructor(seed = 1337) {
    let s = seed >>> 0;
    const randn = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      const u1 = Math.max(1e-7, s / 4294967296);
      s = (s * 1664525 + 1013904223) >>> 0;
      const u2 = s / 4294967296;
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    };

    const heInit = (size: number, fanIn: number) => {
      const arr = new Float32Array(size);
      const std = Math.sqrt(2 / fanIn);
      for (let i = 0; i < size; i++) arr[i] = randn() * std;
      return arr;
    };

    this.conv1W = heInit(CONV1_OUT * KERNEL * FEATURE_DIM, KERNEL * FEATURE_DIM);
    this.conv1B = new Float32Array(CONV1_OUT);
    this.conv2W = heInit(CONV2_OUT * KERNEL * CONV1_OUT, KERNEL * CONV1_OUT);
    this.conv2B = new Float32Array(CONV2_OUT);
    this.denseW = heInit(NUM_CLASSES * CONV2_OUT, CONV2_OUT);
    this.denseB = new Float32Array(NUM_CLASSES);
  }

  public static fromSerialized(model: SerializedCnnModel): Temporal1DCNN {
    const net = new Temporal1DCNN();
    net.conv1W = Float32Array.from(model.weights.conv1W);
    net.conv1B = Float32Array.from(model.weights.conv1B);
    net.conv2W = Float32Array.from(model.weights.conv2W);
    net.conv2B = Float32Array.from(model.weights.conv2B);
    net.denseW = Float32Array.from(model.weights.denseW);
    net.denseB = Float32Array.from(model.weights.denseB);
    return net;
  }

  private cloneWeights(): Float32Array[] {
    return [
      this.conv1W.slice(),
      this.conv1B.slice(),
      this.conv2W.slice(),
      this.conv2B.slice(),
      this.denseW.slice(),
      this.denseB.slice(),
    ];
  }

  private restoreWeights(snapshot: Float32Array[]) {
    this.conv1W.set(snapshot[0]);
    this.conv1B.set(snapshot[1]);
    this.conv2W.set(snapshot[2]);
    this.conv2B.set(snapshot[3]);
    this.denseW.set(snapshot[4]);
    this.denseB.set(snapshot[5]);
  }

  public serialize(sampleCount: number, evaluation: EvaluationReport): SerializedCnnModel {
    return {
      version: '2.0.0',
      architecture: `Conv1D(${FEATURE_DIM}->${CONV1_OUT},k=3)+ReLU+MaxPool(2)+Conv1D(${CONV1_OUT}->${CONV2_OUT},k=3)+ReLU+GAP+Dense(${CONV2_OUT}->${NUM_CLASSES})+Softmax`,
      sequenceLength: SEQUENCE_LENGTH,
      featureDim: FEATURE_DIM,
      classes: [...GESTURE_CLASSES],
      trainedAt: new Date().toISOString(),
      sampleCount,
      weights: {
        conv1W: Array.from(this.conv1W),
        conv1B: Array.from(this.conv1B),
        conv2W: Array.from(this.conv2W),
        conv2B: Array.from(this.conv2B),
        denseW: Array.from(this.denseW),
        denseB: Array.from(this.denseB),
      },
      evaluation,
    };
  }

  public forward(x: Float32Array): ForwardCache {
    // Conv1D Layer 1 (same padding = 1) + ReLU
    const c1Pre = new Float32Array(T1 * CONV1_OUT);
    const c1Relu = new Float32Array(T1 * CONV1_OUT);
    for (let t = 0; t < T1; t++) {
      for (let oc = 0; oc < CONV1_OUT; oc++) {
        let sum = this.conv1B[oc];
        for (let k = 0; k < KERNEL; k++) {
          const ti = t + k - 1;
          if (ti < 0 || ti >= T1) continue;
          const xBase = ti * FEATURE_DIM;
          const wBase = (oc * KERNEL + k) * FEATURE_DIM;
          for (let ic = 0; ic < FEATURE_DIM; ic++) {
            sum += x[xBase + ic] * this.conv1W[wBase + ic];
          }
        }
        const idx = t * CONV1_OUT + oc;
        c1Pre[idx] = sum;
        c1Relu[idx] = sum > 0 ? sum : 0;
      }
    }

    // MaxPool1D (stride 2)
    const pool = new Float32Array(T_POOL * CONV1_OUT);
    const poolArgMax = new Int32Array(T_POOL * CONV1_OUT);
    for (let p = 0; p < T_POOL; p++) {
      const tA = p * 2;
      const tB = tA + 1;
      for (let c = 0; c < CONV1_OUT; c++) {
        const vA = c1Relu[tA * CONV1_OUT + c];
        const vB = c1Relu[tB * CONV1_OUT + c];
        const outIdx = p * CONV1_OUT + c;
        if (vA >= vB) {
          pool[outIdx] = vA;
          poolArgMax[outIdx] = tA;
        } else {
          pool[outIdx] = vB;
          poolArgMax[outIdx] = tB;
        }
      }
    }

    // Conv1D Layer 2 + ReLU
    const c2Pre = new Float32Array(T_POOL * CONV2_OUT);
    const c2Relu = new Float32Array(T_POOL * CONV2_OUT);
    for (let t = 0; t < T_POOL; t++) {
      for (let oc = 0; oc < CONV2_OUT; oc++) {
        let sum = this.conv2B[oc];
        for (let k = 0; k < KERNEL; k++) {
          const ti = t + k - 1;
          if (ti < 0 || ti >= T_POOL) continue;
          const pBase = ti * CONV1_OUT;
          const wBase = (oc * KERNEL + k) * CONV1_OUT;
          for (let ic = 0; ic < CONV1_OUT; ic++) {
            sum += pool[pBase + ic] * this.conv2W[wBase + ic];
          }
        }
        const idx = t * CONV2_OUT + oc;
        c2Pre[idx] = sum;
        c2Relu[idx] = sum > 0 ? sum : 0;
      }
    }

    // Global Average Pooling over temporal dimension
    const gap = new Float32Array(CONV2_OUT);
    for (let t = 0; t < T_POOL; t++) {
      const base = t * CONV2_OUT;
      for (let c = 0; c < CONV2_OUT; c++) {
        gap[c] += c2Relu[base + c];
      }
    }
    for (let c = 0; c < CONV2_OUT; c++) gap[c] /= T_POOL;

    // Dense + Softmax
    const logits = new Float32Array(NUM_CLASSES);
    let maxLogit = -Infinity;
    for (let cls = 0; cls < NUM_CLASSES; cls++) {
      let sum = this.denseB[cls];
      const wBase = cls * CONV2_OUT;
      for (let c = 0; c < CONV2_OUT; c++) {
        sum += gap[c] * this.denseW[wBase + c];
      }
      logits[cls] = sum;
      if (sum > maxLogit) maxLogit = sum;
    }

    const probs = new Float32Array(NUM_CLASSES);
    let expSum = 0;
    for (let cls = 0; cls < NUM_CLASSES; cls++) {
      const e = Math.exp(logits[cls] - maxLogit);
      probs[cls] = e;
      expSum += e;
    }
    for (let cls = 0; cls < NUM_CLASSES; cls++) probs[cls] /= expSum;

    return { x, c1Pre, c1Relu, pool, poolArgMax, c2Pre, c2Relu, gap, logits, probs };
  }

  public predict(x: Float32Array): {
    label: GestureClass;
    confidence: number;
    probabilities: Record<GestureClass, number>;
  } {
    const { probs } = this.forward(x);
    let bestIdx = 0;
    for (let i = 1; i < NUM_CLASSES; i++) {
      if (probs[i] > probs[bestIdx]) bestIdx = i;
    }
    const probabilities = {} as Record<GestureClass, number>;
    GESTURE_CLASSES.forEach((cls, idx) => {
      probabilities[cls] = probs[idx];
    });
    return {
      label: GESTURE_CLASSES[bestIdx],
      confidence: probs[bestIdx],
      probabilities,
    };
  }

  public evaluate(
    samples: ProcessedSample[],
    splitSizes: EvaluationReport['splitSizes']
  ): EvaluationReport {
    const matrix: number[][] = Array.from({ length: NUM_CLASSES }, () =>
      Array(NUM_CLASSES).fill(0)
    );
    let correct = 0;

    for (const s of samples) {
      const { probs } = this.forward(s.features);
      let pred = 0;
      for (let i = 1; i < NUM_CLASSES; i++) {
        if (probs[i] > probs[pred]) pred = i;
      }
      matrix[s.labelIndex][pred] += 1;
      if (pred === s.labelIndex) correct += 1;
    }

    const perClass: ClassMetric[] = GESTURE_CLASSES.map((label, c) => {
      const tp = matrix[c][c];
      let fp = 0;
      let fn = 0;
      let support = 0;
      for (let i = 0; i < NUM_CLASSES; i++) {
        support += matrix[c][i];
        if (i !== c) {
          fp += matrix[i][c];
          fn += matrix[c][i];
        }
      }
      const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
      const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
      const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
      return { label, precision, recall, f1, support };
    });

    const activeClasses = perClass.filter((m) => m.support > 0);
    const denom = Math.max(1, activeClasses.length);
    const macroPrecision = activeClasses.reduce((acc, m) => acc + m.precision, 0) / denom;
    const macroRecall = activeClasses.reduce((acc, m) => acc + m.recall, 0) / denom;
    const macroF1 = activeClasses.reduce((acc, m) => acc + m.f1, 0) / denom;
    const accuracy = samples.length > 0 ? correct / samples.length : 0;

    return {
      accuracy,
      macroPrecision,
      macroRecall,
      macroF1,
      confusionMatrix: matrix,
      perClass,
      splitSizes,
    };
  }

  private runOneEpoch(
    splits: DatasetSplits,
    epoch: number,
    lr: number,
    grads: Float32Array[],
    mArr: Float32Array[],
    vArr: Float32Array[],
    params: Float32Array[]
  ): TrainingEpochLog {
    const beta1 = 0.9;
    const beta2 = 0.999;
    const eps = 1e-8;
    const weightDecay = 2e-4;

    grads.forEach((g) => g.fill(0));
    let trainLoss = 0;
    let trainOk = 0;

    const batchSize = Math.max(1, splits.train.length);
    for (const sample of splits.train) {
      const cache = this.forward(sample.features);
      trainLoss += -Math.log(Math.max(1e-7, cache.probs[sample.labelIndex]));
      let pred = 0;
      for (let i = 1; i < NUM_CLASSES; i++) if (cache.probs[i] > cache.probs[pred]) pred = i;
      if (pred === sample.labelIndex) trainOk += 1;

      const dLogits = new Float32Array(NUM_CLASSES);
      for (let cls = 0; cls < NUM_CLASSES; cls++) {
        dLogits[cls] = (cache.probs[cls] - (cls === sample.labelIndex ? 1 : 0)) / batchSize;
      }

      const dGap = new Float32Array(CONV2_OUT);
      for (let cls = 0; cls < NUM_CLASSES; cls++) {
        grads[5][cls] += dLogits[cls];
        const wBase = cls * CONV2_OUT;
        for (let c = 0; c < CONV2_OUT; c++) {
          grads[4][wBase + c] += dLogits[cls] * cache.gap[c];
          dGap[c] += dLogits[cls] * this.denseW[wBase + c];
        }
      }

      const dC2Pre = new Float32Array(T_POOL * CONV2_OUT);
      for (let t = 0; t < T_POOL; t++) {
        const base = t * CONV2_OUT;
        for (let c = 0; c < CONV2_OUT; c++) {
          dC2Pre[base + c] = cache.c2Pre[base + c] > 0 ? dGap[c] / T_POOL : 0;
        }
      }

      const dPool = new Float32Array(T_POOL * CONV1_OUT);
      for (let t = 0; t < T_POOL; t++) {
        for (let oc = 0; oc < CONV2_OUT; oc++) {
          const gVal = dC2Pre[t * CONV2_OUT + oc];
          if (gVal === 0) continue;
          grads[3][oc] += gVal;
          for (let k = 0; k < KERNEL; k++) {
            const ti = t + k - 1;
            if (ti < 0 || ti >= T_POOL) continue;
            const pBase = ti * CONV1_OUT;
            const wBase = (oc * KERNEL + k) * CONV1_OUT;
            for (let ic = 0; ic < CONV1_OUT; ic++) {
              grads[2][wBase + ic] += gVal * cache.pool[pBase + ic];
              dPool[pBase + ic] += gVal * this.conv2W[wBase + ic];
            }
          }
        }
      }

      const dC1Pre = new Float32Array(T1 * CONV1_OUT);
      for (let p = 0; p < T_POOL; p++) {
        for (let c = 0; c < CONV1_OUT; c++) {
          const idx = p * CONV1_OUT + c;
          const winT = cache.poolArgMax[idx];
          const c1Idx = winT * CONV1_OUT + c;
          if (cache.c1Pre[c1Idx] > 0) {
            dC1Pre[c1Idx] += dPool[idx];
          }
        }
      }

      for (let t = 0; t < T1; t++) {
        for (let oc = 0; oc < CONV1_OUT; oc++) {
          const gVal = dC1Pre[t * CONV1_OUT + oc];
          if (gVal === 0) continue;
          grads[1][oc] += gVal;
          for (let k = 0; k < KERNEL; k++) {
            const ti = t + k - 1;
            if (ti < 0 || ti >= T1) continue;
            const xBase = ti * FEATURE_DIM;
            const wBase = (oc * KERNEL + k) * FEATURE_DIM;
            for (let ic = 0; ic < FEATURE_DIM; ic++) {
              grads[0][wBase + ic] += gVal * cache.x[xBase + ic];
            }
          }
        }
      }
    }

    // Adam update with L2 weight decay
    const bc1 = 1 - beta1 ** epoch;
    const bc2 = 1 - beta2 ** epoch;
    for (let pIdx = 0; pIdx < params.length; pIdx++) {
      const p = params[pIdx];
      const g = grads[pIdx];
      const m = mArr[pIdx];
      const v = vArr[pIdx];
      const isWeightMatrix = pIdx % 2 === 0;
      for (let i = 0; i < p.length; i++) {
        const gi = g[i] + (isWeightMatrix ? weightDecay * p[i] : 0);
        m[i] = beta1 * m[i] + (1 - beta1) * gi;
        v[i] = beta2 * v[i] + (1 - beta2) * gi * gi;
        const mHat = m[i] / bc1;
        const vHat = v[i] / bc2;
        p[i] -= (lr * mHat) / (Math.sqrt(vHat) + eps);
      }
    }

    let valLoss = trainLoss / batchSize;
    let valAcc = trainOk / batchSize;
    if (splits.val.length > 0) {
      let vl = 0;
      let vok = 0;
      for (const s of splits.val) {
        const { probs } = this.forward(s.features);
        vl += -Math.log(Math.max(1e-7, probs[s.labelIndex]));
        let pred = 0;
        for (let i = 1; i < NUM_CLASSES; i++) if (probs[i] > probs[pred]) pred = i;
        if (pred === s.labelIndex) vok += 1;
      }
      valLoss = vl / splits.val.length;
      valAcc = vok / splits.val.length;
    }

    return {
      epoch,
      trainLoss: trainLoss / batchSize,
      trainAcc: trainOk / batchSize,
      valLoss,
      valAcc,
    };
  }

  public train(
    splits: DatasetSplits,
    options: { epochs?: number; lr?: number; onEpoch?: (log: TrainingEpochLog) => void } = {}
  ): { history: TrainingEpochLog[]; evaluation: EvaluationReport } {
    const epochs = options.epochs ?? 32;
    const lr = options.lr ?? 0.007;

    const params = [this.conv1W, this.conv1B, this.conv2W, this.conv2B, this.denseW, this.denseB];
    const grads = params.map((p) => new Float32Array(p.length));
    const mArr = params.map((p) => new Float32Array(p.length));
    const vArr = params.map((p) => new Float32Array(p.length));
    const history: TrainingEpochLog[] = [];

    let bestValLoss = Infinity;
    let bestSnapshot: Float32Array[] | null = null;

    for (let epoch = 1; epoch <= epochs; epoch++) {
      const log = this.runOneEpoch(splits, epoch, lr, grads, mArr, vArr, params);
      history.push(log);
      if (splits.val.length > 0 && log.valLoss < bestValLoss) {
        bestValLoss = log.valLoss;
        bestSnapshot = this.cloneWeights();
      }
      options.onEpoch?.(log);
    }

    if (bestSnapshot) {
      this.restoreWeights(bestSnapshot);
    }

    const evalSet = splits.test.length > 0 ? splits.test : splits.val.length > 0 ? splits.val : splits.train;
    const evaluation = this.evaluate(evalSet, {
      train: splits.train.length,
      val: splits.val.length,
      test: splits.test.length,
    });

    return { history, evaluation };
  }

  /**
   * Non-blocking epoch-by-epoch training so UI displays live loss/accuracy progress.
   */
  public async trainAsync(
    splits: DatasetSplits,
    options: { epochs?: number; lr?: number; onEpoch?: (log: TrainingEpochLog) => void } = {}
  ): Promise<{ history: TrainingEpochLog[]; evaluation: EvaluationReport }> {
    const epochs = options.epochs ?? 35;
    const lr = options.lr ?? 0.007;

    const params = [this.conv1W, this.conv1B, this.conv2W, this.conv2B, this.denseW, this.denseB];
    const grads = params.map((p) => new Float32Array(p.length));
    const mArr = params.map((p) => new Float32Array(p.length));
    const vArr = params.map((p) => new Float32Array(p.length));
    const history: TrainingEpochLog[] = [];

    let bestValLoss = Infinity;
    let bestSnapshot: Float32Array[] | null = null;

    for (let epoch = 1; epoch <= epochs; epoch++) {
      const log = this.runOneEpoch(splits, epoch, lr, grads, mArr, vArr, params);
      history.push(log);
      if (splits.val.length > 0 && log.valLoss < bestValLoss) {
        bestValLoss = log.valLoss;
        bestSnapshot = this.cloneWeights();
      }
      options.onEpoch?.(log);
      // Yield to browser paint loop so live progress bar & epoch loss metrics render smoothly
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    }

    if (bestSnapshot) {
      this.restoreWeights(bestSnapshot);
    }

    const evalSet = splits.test.length > 0 ? splits.test : splits.val.length > 0 ? splits.val : splits.train;
    const evaluation = this.evaluate(evalSet, {
      train: splits.train.length,
      val: splits.val.length,
      test: splits.test.length,
    });

    return { history, evaluation };
  }
}
