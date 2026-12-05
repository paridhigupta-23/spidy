export const GESTURE_CLASSES = [
  'open_palm',
  'closed_fist',
  'punch',
  'left_swipe',
  'right_swipe',
  'upward_move',
  'downward_move',
] as const;

export type GestureClass = (typeof GESTURE_CLASSES)[number];

export const GESTURE_META: Record<
  GestureClass,
  { label: string; gameAction: string; hint: string }
> = {
  open_palm: {
    label: 'Open Palm',
    gameAction: 'Stop Movement',
    hint: 'Hold all 5 fingers open facing the camera.',
  },
  closed_fist: {
    label: 'Closed Fist',
    gameAction: 'Combat Stance / Strike',
    hint: 'Curl all fingers tightly into a fist.',
  },
  punch: {
    label: 'Punch',
    gameAction: 'Jump',
    hint: 'Thrust a closed fist briskly forward toward the camera.',
  },
  left_swipe: {
    label: 'Left Swipe',
    gameAction: 'Web Dash Left',
    hint: 'Sweep your hand swiftly from right to left.',
  },
  right_swipe: {
    label: 'Right Swipe',
    gameAction: 'Web Dash Right',
    hint: 'Sweep your hand swiftly from left to right.',
  },
  upward_move: {
    label: 'Upward Movement',
    gameAction: 'Shoot Web / Swing',
    hint: 'Raise your hand sharply upward above neutral.',
  },
  downward_move: {
    label: 'Downward Movement',
    gameAction: 'Drop / Web Slam',
    hint: 'Move your hand briskly downward.',
  },
};

export interface HandPoint {
  x: number;
  y: number;
  z: number;
}

export interface LandmarkFrame {
  timestamp: number;
  landmarks: HandPoint[] | null; // 21 MediaPipe hand landmarks
}

export interface GestureSample {
  id: string;
  label: GestureClass;
  frames: LandmarkFrame[];
  createdAt: string;
}

export interface TrainingEpochLog {
  epoch: number;
  trainLoss: number;
  trainAcc: number;
  valLoss: number;
  valAcc: number;
}

export interface ClassMetric {
  label: GestureClass;
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface EvaluationReport {
  accuracy: number;
  macroPrecision: number;
  macroRecall: number;
  macroF1: number;
  confusionMatrix: number[][];
  perClass: ClassMetric[];
  splitSizes: {
    train: number;
    val: number;
    test: number;
  };
}

export interface SerializedCnnModel {
  version: string;
  architecture: string;
  sequenceLength: number;
  featureDim: number;
  classes: GestureClass[];
  trainedAt: string;
  sampleCount: number;
  weights: {
    conv1W: number[];
    conv1B: number[];
    conv2W: number[];
    conv2B: number[];
    denseW: number[];
    denseB: number[];
  };
  evaluation: EvaluationReport;
}

export interface GesturePrediction {
  gesture: GestureClass | 'neutral';
  confidence: number;
  source: 'cnn' | 'rule-fallback';
  probabilities?: Record<GestureClass, number>;
}
