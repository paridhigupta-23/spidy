import type { PlayerInputState } from '../game/types.ts';
import { cnnInferenceEngine } from '../ml/cnnInference.ts';
import { SEQUENCE_LENGTH } from '../ml/preprocessor.ts';
import type { GestureClass, GesturePrediction, HandPoint, LandmarkFrame } from '../ml/types.ts';
import {
  classifyRuleBasedGesture,
  getPalmCenter,
  getPalmScale,
} from './ruleGestureClassifier.ts';

export interface CalibrationPoint {
  x: number;
  y: number;
  scale: number;
}

export interface HandControllerConfig {
  smoothingAlpha: number; // EMA factor (0.1 - 0.8)
  deadZone: number; // Normalized neutral deadzone
  sensitivity: number; // Movement sensitivity multiplier (0.5 - 2.0)
  confidenceThreshold: number; // Minimum probability to trigger discrete action
  actionCooldownMs: number; // Cooldown between discrete actions
  gesturesEnabled: boolean; // Allows toggling gesture triggers while keeping camera/tracking visible
  preferCnn: boolean;
}

export interface HandControllerTelemetry {
  handDetected: boolean;
  landmarkCount: number;
  prediction: GesturePrediction;
  smoothedX: number;
  smoothedZ: number;
  calibrated: boolean;
  neutralCenter: CalibrationPoint;
  lastTriggeredAction: string | null;
}

const DEFAULT_NEUTRAL: CalibrationPoint = { x: 0.5, y: 0.54, scale: 0.16 };

export class HandGestureController {
  public config: HandControllerConfig = {
    smoothingAlpha: 0.34,
    deadZone: 0.075,
    sensitivity: 1.0,
    confidenceThreshold: 0.65,
    actionCooldownMs: 550,
    gesturesEnabled: true,
    preferCnn: true,
  };

  private ringBuffer: LandmarkFrame[] = [];
  private neutral: CalibrationPoint = { ...DEFAULT_NEUTRAL };
  private calibrated = false;
  private autoCalibFrames = 0;
  private smoothMoveX = 0;
  private smoothMoveZ = 0;
  private cooldowns = new Map<string, number>();
  private lastTriggeredAction: string | null = null;
  private lastLandmarks: HandPoint[] | null = null;
  // Edge-trigger latch prevents repeated jumps/dashes/slams from one held gesture
  private latchedDiscreteGesture: GestureClass | null = null;

  public calibrateNow(): boolean {
    if (!this.lastLandmarks) return false;
    const center = getPalmCenter(this.lastLandmarks);
    const scale = getPalmScale(this.lastLandmarks);
    this.neutral = { x: center.x, y: center.y, scale };
    this.calibrated = true;
    this.autoCalibFrames = 99;
    this.smoothMoveX = 0;
    this.smoothMoveZ = 0;
    this.latchedDiscreteGesture = null;
    return true;
  }

  public resetCalibration() {
    this.neutral = { ...DEFAULT_NEUTRAL };
    this.calibrated = false;
    this.autoCalibFrames = 0;
    this.smoothMoveX = 0;
    this.smoothMoveZ = 0;
    this.latchedDiscreteGesture = null;
    cnnInferenceEngine.resetTemporalState();
  }

  public getNeutral(): CalibrationPoint {
    return this.neutral;
  }

  private canFire(actionKey: string, now: number): boolean {
    const last = this.cooldowns.get(actionKey) || 0;
    if (now - last < this.config.actionCooldownMs) return false;
    this.cooldowns.set(actionKey, now);
    return true;
  }

  public processFrame(
    landmarks: HandPoint[] | null,
    timestamp: number
  ): { input: Partial<PlayerInputState>; telemetry: HandControllerTelemetry } {
    this.lastLandmarks = landmarks;
    this.ringBuffer.push({ timestamp, landmarks });
    if (this.ringBuffer.length > SEQUENCE_LENGTH) {
      this.ringBuffer.shift();
    }

    if (!landmarks) {
      this.smoothMoveX *= 0.7;
      this.smoothMoveZ *= 0.7;
      this.latchedDiscreteGesture = null;
      cnnInferenceEngine.resetTemporalState();
      return {
        input: {
          moveX: Math.abs(this.smoothMoveX) < 0.05 ? 0 : this.smoothMoveX,
          moveZ: Math.abs(this.smoothMoveZ) < 0.05 ? 0 : this.smoothMoveZ,
          webHeld: false,
          combatStance: false,
          stopAll: false,
        },
        telemetry: {
          handDetected: false,
          landmarkCount: 0,
          prediction: {
            gesture: 'neutral',
            confidence: 0,
            source: cnnInferenceEngine.isReady() && this.config.preferCnn ? 'cnn' : 'rule-fallback',
          },
          smoothedX: this.smoothMoveX,
          smoothedZ: this.smoothMoveZ,
          calibrated: this.calibrated,
          neutralCenter: this.neutral,
          lastTriggeredAction: this.lastTriggeredAction,
        },
      };
    }

    // 1. Continuous hand position relative to neutral calibration point
    const palm = getPalmCenter(landmarks);
    const scale = getPalmScale(landmarks);

    // Gently auto-calibrate on the 6th detected frame so first-time play doesn't drift
    if (!this.calibrated) {
      this.autoCalibFrames += 1;
      if (this.autoCalibFrames === 6) {
        this.neutral = { x: palm.x, y: palm.y, scale };
        this.calibrated = true;
      }
    }

    // Mirrored X so moving hand left moves Spidey left
    const rawDeltaX = -(palm.x - this.neutral.x);
    // Hand pushed closer to camera (larger scale) => move forward (+Z), pulled back => backward (-Z)
    const rawDeltaZ = (scale - this.neutral.scale) / Math.max(0.05, this.neutral.scale);

    const applyDeadZone = (val: number, dz: number, gain: number) => {
      if (Math.abs(val) <= dz) return 0;
      const sign = Math.sign(val);
      return Math.max(-1, Math.min(1, sign * (Math.abs(val) - dz) * gain));
    };

    const sens = Math.max(0.4, Math.min(2.2, this.config.sensitivity));
    const targetX = applyDeadZone(rawDeltaX, this.config.deadZone, 4.6 * sens);
    const targetZ = applyDeadZone(rawDeltaZ, this.config.deadZone * 1.35, 2.35 * sens);

    const alpha = this.config.smoothingAlpha;
    this.smoothMoveX = this.smoothMoveX + (targetX - this.smoothMoveX) * alpha;
    this.smoothMoveZ = this.smoothMoveZ + (targetZ - this.smoothMoveZ) * alpha;

    // 2. Discrete gesture classification: Trained Temporal 1D CNN if loaded & preferred, else clearly labelled MediaPipe rule fallback
    let prediction: GesturePrediction;
    if (this.config.preferCnn && cnnInferenceEngine.isReady()) {
      const cnnPred = cnnInferenceEngine.predictFromWindow(
        this.ringBuffer,
        this.config.confidenceThreshold
      );
      prediction = cnnPred || {
        gesture: 'neutral',
        confidence: 0,
        source: 'cnn',
      };
    } else {
      prediction = classifyRuleBasedGesture(this.ringBuffer, this.neutral.y);
    }

    if (!this.config.gesturesEnabled) {
      return {
        input: {
          moveX: 0,
          moveZ: 0,
          webHeld: false,
          combatStance: false,
          stopAll: false,
        },
        telemetry: {
          handDetected: true,
          landmarkCount: landmarks.length,
          prediction,
          smoothedX: this.smoothMoveX,
          smoothedZ: this.smoothMoveZ,
          calibrated: this.calibrated,
          neutralCenter: this.neutral,
          lastTriggeredAction: 'Paused (Gestures Disabled)',
        },
      };
    }

    const input: Partial<PlayerInputState> = {
      moveX: this.smoothMoveX,
      moveZ: this.smoothMoveZ,
      webHeld: false,
      combatStance: false,
      stopAll: false,
    };

    const meetsThreshold =
      prediction.gesture !== 'neutral' && prediction.confidence >= this.config.confidenceThreshold;

    if (!meetsThreshold) {
      // Returning to neutral releases the one-shot action latch
      this.latchedDiscreteGesture = null;
    } else {
      const gesture = prediction.gesture as GestureClass;
      const isNewGestureEdge = this.latchedDiscreteGesture !== gesture;

      switch (gesture) {
        case 'open_palm':
          input.stopAll = true;
          input.moveX = 0;
          input.moveZ = 0;
          this.latchedDiscreteGesture = 'open_palm';
          this.lastTriggeredAction = 'Stop Movement (Open Palm)';
          break;
        case 'closed_fist':
          input.combatStance = true;
          if (isNewGestureEdge && this.canFire('combat_strike', timestamp)) {
            input.attackTrigger = true;
            this.lastTriggeredAction = 'Combat Stance + Strike (Closed Fist)';
          } else {
            this.lastTriggeredAction = 'Combat Stance (Closed Fist)';
          }
          this.latchedDiscreteGesture = 'closed_fist';
          break;
        case 'punch':
          if (isNewGestureEdge && this.canFire('jump', timestamp)) {
            input.jumpPressed = true;
            this.lastTriggeredAction = 'Jump (Punch)';
          }
          this.latchedDiscreteGesture = 'punch';
          break;
        case 'left_swipe':
          if (isNewGestureEdge && this.canFire('dash_left', timestamp)) {
            input.dashLeft = true;
            this.lastTriggeredAction = 'Web Dash Left';
          }
          this.latchedDiscreteGesture = 'left_swipe';
          break;
        case 'right_swipe':
          if (isNewGestureEdge && this.canFire('dash_right', timestamp)) {
            input.dashRight = true;
            this.lastTriggeredAction = 'Web Dash Right';
          }
          this.latchedDiscreteGesture = 'right_swipe';
          break;
        case 'upward_move':
          input.webHeld = true;
          if (isNewGestureEdge && this.canFire('shoot_web', timestamp)) {
            input.webTrigger = true;
            this.lastTriggeredAction = 'Shoot Web / Swing (Upward)';
          }
          this.latchedDiscreteGesture = 'upward_move';
          break;
        case 'downward_move':
          input.webHeld = false;
          if (isNewGestureEdge && this.canFire('down_slam', timestamp)) {
            input.attackTrigger = true;
            this.lastTriggeredAction = 'Drop / Web Slam (Downward)';
          }
          this.latchedDiscreteGesture = 'downward_move';
          break;
        default:
          break;
      }
    }

    return {
      input,
      telemetry: {
        handDetected: true,
        landmarkCount: landmarks.length,
        prediction,
        smoothedX: this.smoothMoveX,
        smoothedZ: this.smoothMoveZ,
        calibrated: this.calibrated,
        neutralCenter: this.neutral,
        lastTriggeredAction: this.lastTriggeredAction,
      },
    };
  }
}
