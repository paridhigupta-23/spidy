import {
  Camera,
  CameraOff,
  Cpu,
  Download,
  Play,
  RefreshCw,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameState } from '../context/GameStateContext.tsx';
import { cnnInferenceEngine } from '../ml/cnnInference.ts';
import {
  clearPersistedSamples,
  deletePersistedSample,
  loadPersistedSamples,
  replacePersistedSamples,
  savePersistedSample,
} from '../ml/datasetStore.ts';
import {
  buildDatasetSplits,
  SEQUENCE_LENGTH,
  validateImportedDataset,
} from '../ml/preprocessor.ts';
import { Temporal1DCNN, validateSerializedModel } from '../ml/temporalCnn.ts';
import {
  GESTURE_CLASSES,
  GESTURE_META,
  type EvaluationReport,
  type GestureClass,
  type GestureSample,
  type LandmarkFrame,
  type SerializedCnnModel,
  type TrainingEpochLog,
} from '../ml/types.ts';
import {
  drawHandPreviewOverlay,
  getCameraStatusDisplay,
  INITIAL_CAMERA_DIAGNOSTICS,
  isCameraActiveStatus,
  listAvailableCameras,
  LocalHandTracker,
  type CameraDeviceOption,
  type CameraDiagnostics,
  type CameraErrorDetails,
  type CameraStatus,
} from '../vision/handTracker.ts';
import { classifyRuleBasedGesture } from '../vision/ruleGestureClassifier.ts';
import { CameraDiagnosticsCard } from './CameraDiagnosticsCard.tsx';

const MIN_EXPERIMENT_SAMPLES = 14;
const RECOMMENDED_PER_CLASS = 30;
const TRAIN_EPOCHS = 35;

export function GestureLabView() {
  const { showToast } = useGameState();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackerRef = useRef<LocalHandTracker | null>(null);
  const recordingBufferRef = useRef<LandmarkFrame[]>([]);
  const isRecordingRef = useRef(false);
  const countdownTimerRef = useRef<number | null>(null);
  const liveWindowRef = useRef<LandmarkFrame[]>([]);

  // Keep latest selectedClass & showToast in refs so switching gesture labels NEVER restarts camera
  const [selectedClass, setSelectedClass] = useState<GestureClass>('open_palm');
  const selectedClassRef = useRef<GestureClass>(selectedClass);
  selectedClassRef.current = selectedClass;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const [samples, setSamples] = useState<GestureSample[]>([]);
  const [storageLoaded, setStorageLoaded] = useState(false);
  const [sampleFilter, setSampleFilter] = useState<GestureClass | 'all'>('all');

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<CameraErrorDetails | null>(null);
  const [cameraDiag, setCameraDiag] = useState<CameraDiagnostics>(INITIAL_CAMERA_DIAGNOSTICS);
  const [cameras, setCameras] = useState<CameraDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  const [countdown, setCountdown] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordedFramesCount, setRecordedFramesCount] = useState(0);
  const [recordedValidCount, setRecordedValidCount] = useState(0);

  const [training, setTraining] = useState(false);
  const [epochLogs, setEpochLogs] = useState<TrainingEpochLog[]>([]);
  const [evaluation, setEvaluation] = useState<EvaluationReport | null>(
    () => cnnInferenceEngine.getMetadata()?.evaluation || null
  );
  const [trainedModel, setTrainedModel] = useState<SerializedCnnModel | null>(
    () => cnnInferenceEngine.getMetadata()
  );
  const [liveRecognition, setLiveRecognition] = useState<{
    label: string;
    confidence: number;
    source: 'cnn' | 'rule-fallback';
  } | null>(null);

  // Hydrate persisted dataset & trained model from IndexedDB on mount
  useEffect(() => {
    let active = true;
    Promise.all([loadPersistedSamples(), cnnInferenceEngine.hydrateFromStorage()]).then(
      ([savedSamples, savedModel]) => {
        if (!active) return;
        setSamples(savedSamples);
        if (savedModel) {
          setTrainedModel(savedModel);
          setEvaluation(savedModel.evaluation || null);
        }
        setStorageLoaded(true);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const refreshCameraList = useCallback(async () => {
    const list = await listAvailableCameras();
    setCameras(list);
  }, []);

  useEffect(() => {
    refreshCameraList();
    const md = navigator.mediaDevices;
    if (!md || typeof md.addEventListener !== 'function') return;
    md.addEventListener('devicechange', refreshCameraList);
    return () => {
      md.removeEventListener('devicechange', refreshCameraList);
    };
  }, [refreshCameraList]);

  const cancelCountdownAndRecording = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
    isRecordingRef.current = false;
    setRecording(false);
    setRecordedFramesCount(0);
    setRecordedValidCount(0);
    recordingBufferRef.current = [];
  }, []);

  const handleDisableCamera = useCallback(() => {
    cancelCountdownAndRecording();
    trackerRef.current?.stop();
    setCameraStatus('idle');
    setCameraError(null);
    setCameraDiag(INITIAL_CAMERA_DIAGNOSTICS);
    setLiveRecognition(null);
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }, [cancelCountdownAndRecording]);

  // Explicit user-triggered camera start (never auto-started inside useEffect)
  const handleEnableCamera = useCallback(
    async (overrideDeviceId?: string) => {
      const videoEl = videoRef.current;
      if (!videoEl) return;

      cancelCountdownAndRecording();

      if (!trackerRef.current) {
        trackerRef.current = new LocalHandTracker();
      }

      const targetDevice = overrideDeviceId !== undefined ? overrideDeviceId : selectedDeviceId;
      setCameraError(null);

      const started = await trackerRef.current.start(
        videoEl,
        (landmarks, timestamp) => {
          if (canvasRef.current) {
            drawHandPreviewOverlay(canvasRef.current, landmarks, { x: 0.5, y: 0.52 });
          }

          const frame: LandmarkFrame = { timestamp, landmarks };
          liveWindowRef.current.push(frame);
          if (liveWindowRef.current.length > SEQUENCE_LENGTH) {
            liveWindowRef.current.shift();
          }

          if (isRecordingRef.current) {
            recordingBufferRef.current.push(frame);
            const total = recordingBufferRef.current.length;
            const valid = recordingBufferRef.current.filter((f) => f.landmarks !== null).length;
            setRecordedFramesCount(total);
            setRecordedValidCount(valid);

            if (total >= SEQUENCE_LENGTH) {
              isRecordingRef.current = false;
              setRecording(false);
              const captured = [...recordingBufferRef.current];
              const targetCls = selectedClassRef.current;
              if (valid >= 10) {
                const newSample: GestureSample = {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  label: targetCls,
                  frames: captured,
                  createdAt: new Date().toISOString(),
                };
                setSamples((prev) => [...prev, newSample]);
                savePersistedSample(newSample).catch(() => {});
                showToastRef.current(
                  `Saved ${GESTURE_META[targetCls].label} sequence (${valid}/${SEQUENCE_LENGTH} hand frames).`
                );
              } else {
                showToastRef.current(
                  `Discarded recording: only ${valid}/${SEQUENCE_LENGTH} frames detected your hand. Keep your hand inside the frame and retry.`
                );
              }
            }
          } else if (landmarks) {
            // Live recognition feedback: Trained CNN if available, else clearly labelled MediaPipe Rule Fallback
            if (cnnInferenceEngine.isReady()) {
              const pred = cnnInferenceEngine.predictFromWindow(liveWindowRef.current, 0.55);
              if (pred && pred.gesture !== 'neutral') {
                setLiveRecognition({
                  label: GESTURE_META[pred.gesture].label,
                  confidence: pred.confidence,
                  source: 'cnn',
                });
              } else {
                setLiveRecognition({
                  label: 'Neutral / Rest',
                  confidence: pred?.confidence ?? 0,
                  source: 'cnn',
                });
              }
            } else {
              const rulePred = classifyRuleBasedGesture(liveWindowRef.current, 0.52);
              if (rulePred.gesture !== 'neutral') {
                setLiveRecognition({
                  label: GESTURE_META[rulePred.gesture].label,
                  confidence: rulePred.confidence,
                  source: 'rule-fallback',
                });
              } else {
                setLiveRecognition({
                  label: 'Neutral / Rest',
                  confidence: 0,
                  source: 'rule-fallback',
                });
              }
            }
          } else {
            setLiveRecognition(null);
          }
        },
        (status, error, diagnostics) => {
          setCameraStatus(status);
          setCameraError(error);
          setCameraDiag(diagnostics);
        },
        targetDevice || undefined
      );

      if (started) {
        await refreshCameraList();
      }
    },
    [selectedDeviceId, refreshCameraList, cancelCountdownAndRecording]
  );

  const handleCameraDeviceChange = async (newDeviceId: string) => {
    setSelectedDeviceId(newDeviceId);
    if (isCameraActiveStatus(cameraStatus)) {
      await handleEnableCamera(newDeviceId);
    }
  };

  // Guaranteed cleanup when leaving Gesture Lab
  useEffect(() => {
    return () => {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
      }
      isRecordingRef.current = false;
      trackerRef.current?.dispose();
      trackerRef.current = null;
    };
  }, []);

  const canRecordNow = cameraStatus === 'detecting-hand' || cameraStatus === 'no-hand';

  const handleStartRecordWithCountdown = () => {
    if (!canRecordNow) {
      showToast('Enable the webcam and wait until MediaPipe is ready before recording.');
      return;
    }
    if (recording || countdown !== null) return;

    let remaining = 3;
    setCountdown(remaining);
    countdownTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        setCountdown(remaining);
      } else {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdown(null);
        recordingBufferRef.current = [];
        setRecordedFramesCount(0);
        setRecordedValidCount(0);
        isRecordingRef.current = true;
        setRecording(true);
      }
    }, 700);
  };

  const handleDeleteSample = async (sampleId: string) => {
    setSamples((prev) => prev.filter((s) => s.id !== sampleId));
    await deletePersistedSample(sampleId);
    showToast('Deleted recording from dataset.');
  };

  const countByClass = (cls: GestureClass) => samples.filter((s) => s.label === cls).length;
  const distinctClasses = GESTURE_CLASSES.filter((c) => countByClass(c) > 0).length;
  const classesWithAtLeast3 = GESTURE_CLASSES.filter((c) => countByClass(c) >= 3).length;
  const classesAtRecommended = GESTURE_CLASSES.filter(
    (c) => countByClass(c) >= RECOMMENDED_PER_CLASS
  ).length;
  const canTrain = samples.length >= MIN_EXPERIMENT_SAMPLES && classesWithAtLeast3 >= 2;

  const handleTrainCnn = async () => {
    if (!canTrain) {
      showToast(
        `Collect at least ${MIN_EXPERIMENT_SAMPLES} real sequences (with ≥3 samples in at least 2 gesture classes) before training.`
      );
      return;
    }
    setTraining(true);
    setEpochLogs([]);

    try {
      const splits = buildDatasetSplits(samples, 42);
      if (splits.train.length === 0) {
        throw new Error('Not enough valid sequences to build a training split.');
      }
      const net = new Temporal1DCNN(1337);
      const { history, evaluation: evalReport } = await net.trainAsync(splits, {
        epochs: TRAIN_EPOCHS,
        lr: 0.007,
        onEpoch: (log) => {
          setEpochLogs((prev) => [...prev, log]);
        },
      });
      const serialized = net.serialize(samples.length, evalReport);
      await cnnInferenceEngine.loadModel(serialized, true);
      setEpochLogs(history);
      setEvaluation(evalReport);
      setTrainedModel(serialized);
      showToast(
        `Temporal 1D CNN trained and saved (${(evalReport.accuracy * 100).toFixed(1)}% test accuracy). Now active in Open World.`
      );
    } catch (err) {
      showToast((err as Error).message || 'Training failed.');
    } finally {
      setTraining(false);
    }
  };

  const downloadJson = (data: unknown, filename: string) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportModel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file
      .text()
      .then(async (text) => {
        const parsed = JSON.parse(text);
        const check = validateSerializedModel(parsed);
        if (!check.valid || !check.model) {
          throw new Error(check.error || 'Invalid Temporal 1D CNN model JSON.');
        }
        await cnnInferenceEngine.loadModel(check.model, true);
        setTrainedModel(check.model);
        setEvaluation(check.model.evaluation || null);
        showToast(
          `Loaded validated Temporal 1D CNN (${check.model.sampleCount} training samples) into browser inference.`
        );
      })
      .catch((err) => showToast((err as Error).message))
      .finally(() => {
        e.target.value = '';
      });
  };

  const handleImportDataset = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file
      .text()
      .then(async (text) => {
        const parsed = JSON.parse(text);
        const result = validateImportedDataset(parsed);
        if (!result.valid) {
          throw new Error(result.error || 'Dataset validation failed.');
        }
        setSamples(result.samples);
        await replacePersistedSamples(result.samples);
        const note =
          result.rejectedCount > 0 ? ` (${result.rejectedCount} invalid entries rejected)` : '';
        showToast(`Imported ${result.samples.length} validated gesture sequences${note}.`);
      })
      .catch((err) => showToast((err as Error).message))
      .finally(() => {
        e.target.value = '';
      });
  };

  const statusDisplay = getCameraStatusDisplay(cameraStatus);
  const isCameraRunning = isCameraActiveStatus(cameraStatus);
  const videoIsLive =
    cameraStatus === 'camera-ready' ||
    cameraStatus === 'detecting-hand' ||
    cameraStatus === 'no-hand';

  const latestEpoch = epochLogs.length > 0 ? epochLogs[epochLogs.length - 1] : null;
  const filteredSamples =
    sampleFilter === 'all' ? samples : samples.filter((s) => s.label === sampleFilter);

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="display-title">Temporal 1D CNN Gesture Lab</h1>
            <p>
              Verify your live laptop webcam, inspect real 21-point MediaPipe hand landmarks,
              record persistent sequences across all 7 gesture classes, and train a Temporal 1D CNN
              with real train/val/test evaluation for Open World controls.
            </p>
          </div>
          <div className="meta-line">
            <span>Active Recognizer:</span>
            <strong style={{ color: trainedModel ? '#34d399' : '#fbbf24' }}>
              {trainedModel
                ? `Trained Temporal 1D CNN (${trainedModel.sampleCount} samples)`
                : `MediaPipe Rule-Based Fallback (${samples.length} samples — Not Trained)`}
            </strong>
          </div>
        </div>

        <div className="ml-grid" style={{ marginBottom: 28 }}>
          {/* Left: Live Webcam, Diagnostics, Landmark Overlay & Countdown Recorder */}
          <div className="surface-panel">
            <div className="lab-panel-head">
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.1rem' }}>
                01. Live Webcam &amp; Sequence Recording
              </h2>
              <div className="lab-cam-btns">
                <span className={`mono webcam-status-tag webcam-status-tag--${statusDisplay.tone}`}>
                  {statusDisplay.label}
                </span>
                {isCameraRunning ? (
                  <>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => handleEnableCamera()}
                      title="Restart Camera Stream"
                    >
                      <RefreshCw size={14} />
                      Retry
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={handleDisableCamera}
                    >
                      <CameraOff size={14} />
                      Disable
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => handleEnableCamera()}
                  >
                    <Camera size={14} />
                    Enable Camera
                  </button>
                )}
              </div>
            </div>

            {cameras.length > 0 && (
              <div className="form-field" style={{ marginBottom: 12 }}>
                <label htmlFor="lab-camera-select">Laptop Camera Device</label>
                <select
                  id="lab-camera-select"
                  className="form-input"
                  value={selectedDeviceId}
                  onChange={(e) => handleCameraDeviceChange(e.target.value)}
                >
                  <option value="">Auto / Default Camera</option>
                  {cameras.map((cam) => (
                    <option key={cam.deviceId} value={cam.deviceId}>
                      {cam.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="ml-video-box" style={{ marginBottom: 12 }}>
              <video ref={videoRef} className="webcam-video" autoPlay muted playsInline />
              <canvas
                ref={canvasRef}
                width={480}
                height={360}
                className="webcam-overlay-canvas"
              />

              {countdown !== null && (
                <div className="record-countdown-overlay">
                  <span className="record-countdown-num mono">{countdown}</span>
                  <span>Get ready: {GESTURE_META[selectedClass].label}</span>
                </div>
              )}

              {recording && (
                <div className="record-live-badge mono">
                  REC {recordedFramesCount}/{SEQUENCE_LENGTH} ({recordedValidCount} hand frames)
                </div>
              )}

              {!videoIsLive && (
                <div className="webcam-idle-overlay">
                  {cameraStatus === 'initializing' ? (
                    <span className="mono">
                      Requesting laptop webcam permission &amp; waiting for live frames...
                    </span>
                  ) : (
                    <>
                      <span>
                        Click <strong>Enable Camera</strong> to start your real laptop webcam
                        (processed 100% locally in your browser).
                      </span>
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => handleEnableCamera()}
                      >
                        <Camera size={14} />
                        Enable Camera
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Live Camera Diagnostics Bar */}
            <div className="lab-diag-strip mono">
              <span>Device: {cameraDiag.deviceLabel}</span>
              <span>
                Feed: {cameraDiag.width > 0 ? `${cameraDiag.width}×${cameraDiag.height}` : '—'}
              </span>
              <span>FPS: {cameraDiag.fps}</span>
              <span>
                ML:{' '}
                {cameraDiag.mediapipeStatus === 'ready'
                  ? `Ready (${cameraDiag.delegate || 'CPU'})`
                  : cameraDiag.mediapipeStatus}
              </span>
              <span>Landmarks: {cameraDiag.landmarkCount}/21</span>
            </div>

            {cameraDiag.trackMuted && (
              <div className="webcam-warn-strip" style={{ marginBottom: 12 }}>
                Camera track is muted by OS or hardware shutter. Open your laptop shutter or pick a
                different camera device above.
              </div>
            )}

            {cameraError && (
              <div style={{ marginBottom: 14 }}>
                <CameraDiagnosticsCard
                  error={cameraError}
                  onRetry={() => handleEnableCamera()}
                />
              </div>
            )}

            {/* Real-time Gesture Recognition Bar */}
            {videoIsLive && (
              <div className="lab-live-recog">
                <div className="lab-live-recog__head">
                  <span>
                    Live Prediction:{' '}
                    <strong>{liveRecognition ? liveRecognition.label : 'No Hand Detected'}</strong>
                  </span>
                  <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    {liveRecognition
                      ? `${Math.round(liveRecognition.confidence * 100)}% · ${
                          liveRecognition.source === 'cnn' ? 'Trained 1D CNN' : 'MediaPipe Rule Fallback'
                        }`
                      : 'Hold hand in view'}
                  </span>
                </div>
                <div className="hud-meter__track">
                  <div
                    className="hud-meter__fill hud-meter__fill--stamina"
                    style={{
                      width: `${Math.round((liveRecognition?.confidence ?? 0) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="gesture-class-select">Target Gesture Label</label>
              <select
                id="gesture-class-select"
                className="form-input"
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value as GestureClass)}
              >
                {GESTURE_CLASSES.map((cls) => (
                  <option key={cls} value={cls}>
                    {GESTURE_META[cls].label} — {GESTURE_META[cls].gameAction} ({countByClass(cls)}{' '}
                    samples)
                  </option>
                ))}
              </select>
            </div>

            <p style={{ margin: '0 0 12px', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              {GESTURE_META[selectedClass].hint}
            </p>

            {/* Recording Progress Bar */}
            {(recording || countdown !== null) && (
              <div className="record-progress-box">
                <div className="hud-meter__label mono">
                  <span>
                    {countdown !== null
                      ? `Starting in ${countdown}...`
                      : `Capturing ${GESTURE_META[selectedClass].label}`}
                  </span>
                  <span>
                    {recordedFramesCount} / {SEQUENCE_LENGTH} frames
                  </span>
                </div>
                <div className="hud-meter__track">
                  <div
                    className="hud-meter__fill hud-meter__fill--health"
                    style={{
                      width: `${Math.round((recordedFramesCount / SEQUENCE_LENGTH) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {recording || countdown !== null ? (
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={cancelCountdownAndRecording}
                >
                  <Square size={14} />
                  Cancel Recording
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={!canRecordNow}
                  onClick={handleStartRecordWithCountdown}
                >
                  <Play size={15} />
                  Record {SEQUENCE_LENGTH}-Frame Sequence (3s Countdown)
                </button>
              )}

              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={samples.length === 0}
                onClick={() => downloadJson(samples, 'spidy-gesture-dataset.json')}
              >
                <Download size={14} />
                Export Dataset JSON
              </button>

              <label className="btn btn--ghost btn--sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} />
                Import Dataset JSON
                <input
                  type="file"
                  accept="application/json"
                  onChange={handleImportDataset}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
          </div>

          {/* Right: Persistent Dataset Counts, Sample Deletion & Real Temporal 1D CNN Training */}
          <div className="surface-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.1rem' }}>
                02. Dataset (IndexedDB) &amp; Temporal 1D CNN Training
              </h2>
              <span className="mono" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {storageLoaded ? `${samples.length} real samples` : 'Loading IndexedDB...'}
              </span>
            </div>

            <table className="ml-class-table" style={{ marginBottom: 16 }}>
              <thead>
                <tr>
                  <th>Gesture Class</th>
                  <th>Game Action</th>
                  <th>Samples</th>
                  <th>Target ({RECOMMENDED_PER_CLASS}+)</th>
                </tr>
              </thead>
              <tbody>
                {GESTURE_CLASSES.map((cls) => {
                  const count = countByClass(cls);
                  const pct = Math.min(100, Math.round((count / RECOMMENDED_PER_CLASS) * 100));
                  return (
                    <tr key={cls}>
                      <td>{GESTURE_META[cls].label}</td>
                      <td style={{ color: 'var(--text-secondary)' }}>
                        {GESTURE_META[cls].gameAction}
                      </td>
                      <td className="mono">{count}</td>
                      <td style={{ width: 96 }}>
                        <div className="hud-meter__track">
                          <div
                            className="hud-meter__fill hud-meter__fill--stamina"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Training Controls */}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
              <button
                type="button"
                className="btn btn--primary"
                disabled={!canTrain || training}
                onClick={handleTrainCnn}
              >
                <Cpu size={15} />
                {training
                  ? `Training Epoch ${latestEpoch?.epoch ?? 0}/${TRAIN_EPOCHS}...`
                  : 'Train Temporal 1D CNN'}
              </button>

              {trainedModel && (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => downloadJson(trainedModel, 'spidy-gesture-cnn.json')}
                >
                  <Download size={14} />
                  Export Model JSON
                </button>
              )}

              <label className="btn btn--ghost btn--sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} />
                Load Model JSON
                <input
                  type="file"
                  accept="application/json"
                  onChange={handleImportModel}
                  style={{ display: 'none' }}
                />
              </label>

              {(samples.length > 0 || trainedModel) && (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={async () => {
                    setSamples([]);
                    await clearPersistedSamples();
                    await cnnInferenceEngine.clearModel();
                    setTrainedModel(null);
                    setEvaluation(null);
                    setEpochLogs([]);
                    setLiveRecognition(null);
                    showToast('Cleared dataset and model weights. Using MediaPipe rule fallback.');
                  }}
                >
                  <Trash2 size={14} />
                  Clear All
                </button>
              )}
            </div>

            {/* Honest Sample Guidance */}
            <div className="lab-readiness-note">
              {!canTrain ? (
                <p style={{ margin: 0 }}>
                  <strong>Insufficient recordings to train:</strong> Currently {samples.length} real
                  samples across {distinctClasses}/7 classes. Record at least{' '}
                  <strong>{MIN_EXPERIMENT_SAMPLES} sequences</strong> (≥3 samples in at least 2
                  classes) for an initial experiment, and aim for{' '}
                  <strong>30–50 varied recordings per class</strong> for reliable gameplay. Until a
                  real model finishes training, Open World uses the MediaPipe rule-based fallback.
                </p>
              ) : classesAtRecommended < GESTURE_CLASSES.length ? (
                <p style={{ margin: 0 }}>
                  Ready for an initial training run ({samples.length} samples across{' '}
                  {distinctClasses}/7 classes). For reliable generalization across lighting and
                  distances, collect <strong>30–50 sequences per class</strong> (
                  {classesAtRecommended}/7 classes currently at 30+).
                </p>
              ) : (
                <p style={{ margin: 0, color: '#34d399' }}>
                  Full dataset target reached ({samples.length} real sequences across all 7
                  classes). Ready to train and evaluate the Temporal 1D CNN.
                </p>
              )}
            </div>

            {/* Live Training Progress */}
            {(training || latestEpoch) && (
              <div className="lab-train-progress">
                <div className="hud-meter__label mono">
                  <span>
                    {training ? 'Training Temporal 1D CNN...' : 'Last Training Run Complete'}
                  </span>
                  <span>
                    Epoch {latestEpoch?.epoch ?? 0} / {TRAIN_EPOCHS}
                  </span>
                </div>
                <div className="hud-meter__track" style={{ marginBottom: 8 }}>
                  <div
                    className="hud-meter__fill hud-meter__fill--health"
                    style={{
                      width: `${Math.round(((latestEpoch?.epoch ?? 0) / TRAIN_EPOCHS) * 100)}%`,
                    }}
                  />
                </div>
                {latestEpoch && (
                  <div className="meta-line mono" style={{ fontSize: '0.76rem' }}>
                    <span>Train Loss: {latestEpoch.trainLoss.toFixed(4)}</span>
                    <span className="meta-sep">·</span>
                    <span>Val Loss: {latestEpoch.valLoss.toFixed(4)}</span>
                    <span className="meta-sep">·</span>
                    <span>Train Acc: {(latestEpoch.trainAcc * 100).toFixed(1)}%</span>
                    <span className="meta-sep">·</span>
                    <span>Val Acc: {(latestEpoch.valAcc * 100).toFixed(1)}%</span>
                  </div>
                )}
              </div>
            )}

            {/* Individual Sample Inspector & Deletion */}
            <div className="sample-list-section">
              <div className="sample-list-head">
                <strong style={{ fontSize: '0.86rem' }}>
                  Recorded Sequences ({filteredSamples.length})
                </strong>
                <select
                  className="camera-select"
                  style={{ width: 'auto', marginBottom: 0 }}
                  aria-label="Filter recorded sequences by gesture"
                  value={sampleFilter}
                  onChange={(e) => setSampleFilter(e.target.value as GestureClass | 'all')}
                >
                  <option value="all">All Classes ({samples.length})</option>
                  {GESTURE_CLASSES.map((cls) => (
                    <option key={cls} value={cls}>
                      {GESTURE_META[cls].label} ({countByClass(cls)})
                    </option>
                  ))}
                </select>
              </div>

              {filteredSamples.length === 0 ? (
                <p style={{ margin: '8px 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  No recorded sequences yet. Enable your webcam above and capture real hand
                  gestures.
                </p>
              ) : (
                <div className="sample-list-scroll">
                  {[...filteredSamples].reverse().map((s) => {
                    const validFrames = s.frames.filter((f) => f.landmarks !== null).length;
                    return (
                      <div key={s.id} className="sample-list-row">
                        <div>
                          <strong>{GESTURE_META[s.label].label}</strong>
                          <span className="mono sample-list-meta">
                            {validFrames}/{s.frames.length} hand frames ·{' '}
                            {new Date(s.createdAt).toLocaleTimeString()}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => handleDeleteSample(s.id)}
                          title="Delete this recording"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Evaluation Metrics & 7x7 Confusion Matrix */}
        {evaluation && (
          <div className="surface-panel">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
                marginBottom: 18,
              }}
            >
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.15rem' }}>
                03. Model Evaluation &amp; 7×7 Confusion Matrix
              </h2>
              <div className="meta-line mono">
                <span>Test Accuracy: {(evaluation.accuracy * 100).toFixed(1)}%</span>
                <span className="meta-sep">·</span>
                <span>Macro Precision: {(evaluation.macroPrecision * 100).toFixed(1)}%</span>
                <span className="meta-sep">·</span>
                <span>Macro Recall: {(evaluation.macroRecall * 100).toFixed(1)}%</span>
                <span className="meta-sep">·</span>
                <span>Macro F1: {(evaluation.macroF1 * 100).toFixed(1)}%</span>
                <span className="meta-sep">·</span>
                <span>
                  Disjoint Splits (Train/Val/Test): {evaluation.splitSizes.train}/
                  {evaluation.splitSizes.val}/{evaluation.splitSizes.test}
                </span>
              </div>
            </div>

            <div className="ml-grid">
              <div style={{ overflowX: 'auto' }}>
                <table className="ml-class-table">
                  <thead>
                    <tr>
                      <th>Class</th>
                      <th>Precision</th>
                      <th>Recall</th>
                      <th>F1-Score</th>
                      <th>Support</th>
                    </tr>
                  </thead>
                  <tbody>
                    {evaluation.perClass.map((row) => (
                      <tr key={row.label}>
                        <td>{GESTURE_META[row.label].label}</td>
                        <td className="mono">{(row.precision * 100).toFixed(1)}%</td>
                        <td className="mono">{(row.recall * 100).toFixed(1)}%</td>
                        <td className="mono">{(row.f1 * 100).toFixed(1)}%</td>
                        <td className="mono">{row.support}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="confusion-table mono">
                  <thead>
                    <tr>
                      <th>Actual \ Pred</th>
                      {GESTURE_CLASSES.map((c) => (
                        <th key={c}>{c.slice(0, 4)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {evaluation.confusionMatrix.map((row, rIdx) => (
                      <tr key={GESTURE_CLASSES[rIdx]}>
                        <th style={{ textAlign: 'left' }}>{GESTURE_CLASSES[rIdx].slice(0, 6)}</th>
                        {row.map((val, cIdx) => (
                          <td
                            key={cIdx}
                            className={
                              val === 0
                                ? ''
                                : rIdx === cIdx
                                  ? 'confusion-cell--diag'
                                  : 'confusion-cell--err'
                            }
                          >
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
