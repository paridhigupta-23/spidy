import {
  clearPersistedModel,
  loadPersistedModel,
  savePersistedModel,
} from './datasetStore.ts';
import { preprocessSequence, SEQUENCE_LENGTH } from './preprocessor.ts';
import { Temporal1DCNN, validateSerializedModel } from './temporalCnn.ts';
import {
  GESTURE_CLASSES,
  type GestureClass,
  type GesturePrediction,
  type LandmarkFrame,
  type SerializedCnnModel,
} from './types.ts';

export class CnnGestureInferenceEngine {
  private model: Temporal1DCNN | null = null;
  private metadata: SerializedCnnModel | null = null;
  private smoothedProbs: Record<GestureClass, number> | null = null;
  private hydrated = false;

  /**
   * Loads any previously trained & persisted Temporal 1D CNN from IndexedDB once.
   */
  public async hydrateFromStorage(): Promise<SerializedCnnModel | null> {
    if (this.hydrated) return this.metadata;
    this.hydrated = true;
    const saved = await loadPersistedModel();
    if (!saved) return null;
    const check = validateSerializedModel(saved);
    if (!check.valid || !check.model) {
      await clearPersistedModel();
      return null;
    }
    this.model = Temporal1DCNN.fromSerialized(check.model);
    this.metadata = check.model;
    this.smoothedProbs = null;
    return this.metadata;
  }

  public async loadModel(serialized: SerializedCnnModel, persist = true) {
    const check = validateSerializedModel(serialized);
    if (!check.valid || !check.model) {
      throw new Error(check.error || 'Invalid Temporal 1D CNN weights.');
    }
    this.model = Temporal1DCNN.fromSerialized(check.model);
    this.metadata = check.model;
    this.smoothedProbs = null;
    if (persist) {
      await savePersistedModel(check.model);
    }
  }

  public async clearModel() {
    this.model = null;
    this.metadata = null;
    this.smoothedProbs = null;
    await clearPersistedModel();
  }

  public resetTemporalState() {
    this.smoothedProbs = null;
  }

  public isReady(): boolean {
    return this.model !== null;
  }

  public getMetadata(): SerializedCnnModel | null {
    return this.metadata;
  }

  /**
   * Runs Temporal 1D CNN inference on the live sliding window with exponential probability smoothing
   * to prevent jittery frame-to-frame false triggers, returning neutral below confidenceThreshold.
   */
  public predictFromWindow(
    frames: LandmarkFrame[],
    confidenceThreshold = 0.65,
    smoothingAlpha = 0.45
  ): GesturePrediction | null {
    if (!this.model || frames.length < Math.min(10, SEQUENCE_LENGTH)) {
      return null;
    }
    const recent = frames.slice(-SEQUENCE_LENGTH);
    const tensor = preprocessSequence(recent);
    if (!tensor) {
      this.smoothedProbs = null;
      return null;
    }

    const raw = this.model.predict(tensor);

    // Temporal EMA probability smoothing across consecutive frames
    if (!this.smoothedProbs) {
      this.smoothedProbs = { ...raw.probabilities };
    } else {
      for (const cls of GESTURE_CLASSES) {
        this.smoothedProbs[cls] =
          this.smoothedProbs[cls] * (1 - smoothingAlpha) + raw.probabilities[cls] * smoothingAlpha;
      }
    }

    let bestClass: GestureClass = GESTURE_CLASSES[0];
    let bestProb = -1;
    for (const cls of GESTURE_CLASSES) {
      if (this.smoothedProbs[cls] > bestProb) {
        bestProb = this.smoothedProbs[cls];
        bestClass = cls;
      }
    }

    if (bestProb < confidenceThreshold) {
      return {
        gesture: 'neutral',
        confidence: bestProb,
        source: 'cnn',
        probabilities: { ...this.smoothedProbs },
      };
    }

    return {
      gesture: bestClass,
      confidence: bestProb,
      source: 'cnn',
      probabilities: { ...this.smoothedProbs },
    };
  }
}

export const cnnInferenceEngine = new CnnGestureInferenceEngine();
