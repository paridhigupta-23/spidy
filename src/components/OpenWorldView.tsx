import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Crosshair,
  HelpCircle,
  Keyboard,
  RefreshCw,
  RotateCcw,
  Sliders,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameState } from '../context/GameStateContext.tsx';
import { SpidyGameEngine } from '../game/GameEngine.ts';
import { soundFX } from '../game/soundEffects.ts';
import type { GameHudSnapshot } from '../game/types.ts';
import { cnnInferenceEngine } from '../ml/cnnInference.ts';
import { GESTURE_META } from '../ml/types.ts';
import {
  HandGestureController,
  type HandControllerTelemetry,
} from '../vision/gestureController.ts';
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
import { CameraDiagnosticsCard } from './CameraDiagnosticsCard.tsx';

const INITIAL_HUD: GameHudSnapshot = {
  health: 100,
  maxHealth: 100,
  stamina: 100,
  maxStamina: 100,
  speed: 0,
  altitude: 0,
  mode: 'idle',
  isWebAttached: false,
  isCombatStance: false,
  sessionCoins: 0,
  sessionSwings: 0,
  sessionEnemiesDefeated: 0,
  sessionRooftopsVisited: 0,
  activeEnemiesCount: 5,
  nearbyCoinsCount: 18,
  notification: null,
};

export function OpenWorldView() {
  const {
    profile,
    missions,
    activeSuitPalette,
    hasWebUpgrade,
    recordGameplayDelta,
    showToast,
  } = useGameState();

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SpidyGameEngine | null>(null);
  const rewardCallbackRef = useRef(recordGameplayDelta);
  rewardCallbackRef.current = recordGameplayDelta;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackerRef = useRef<LocalHandTracker | null>(null);
  const gestureCtrlRef = useRef<HandGestureController>(new HandGestureController());

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [controlMode, setControlMode] = useState<'keyboard' | 'webcam'>('keyboard');
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<CameraErrorDetails | null>(null);
  const [cameraDiag, setCameraDiag] = useState<CameraDiagnostics>(INITIAL_CAMERA_DIAGNOSTICS);
  const [cameras, setCameras] = useState<CameraDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [handTelemetry, setHandTelemetry] = useState<HandControllerTelemetry | null>(null);

  const [gesturesEnabled, setGesturesEnabled] = useState(true);
  const [sensitivity, setSensitivity] = useState(1.0);
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.65);
  const [showTuning, setShowTuning] = useState(false);
  const [cnnReady, setCnnReady] = useState(() => cnnInferenceEngine.isReady());

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(soundFX.muted);
  const [showControlsGuide, setShowControlsGuide] = useState(false);
  const [webglLost, setWebglLost] = useState(false);

  // Auto-hydrate any genuinely trained Temporal 1D CNN saved in IndexedDB
  useEffect(() => {
    cnnInferenceEngine.hydrateFromStorage().then((model) => {
      setCnnReady(Boolean(model));
    });
  }, []);

  // Sync sensitivity / confidence / enablement into controller
  useEffect(() => {
    gestureCtrlRef.current.config.gesturesEnabled = gesturesEnabled;
    gestureCtrlRef.current.config.sensitivity = sensitivity;
    gestureCtrlRef.current.config.confidenceThreshold = confidenceThreshold;
  }, [gesturesEnabled, sensitivity, confidenceThreshold]);

  // Mount Three.js engine once in isolated container
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const engine = new SpidyGameEngine(
      container,
      {
        onHudUpdate: (snap) => setHud(snap),
        onRewardEvent: (delta) => rewardCallbackRef.current(delta),
        onContextLost: () => setWebglLost(true),
      },
      activeSuitPalette,
      hasWebUpgrade
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Intentionally mounted once for stable WebGL lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync suit & upgrades without recreating WebGL context
  useEffect(() => {
    engineRef.current?.setSuitPalette(activeSuitPalette);
  }, [activeSuitPalette]);

  useEffect(() => {
    engineRef.current?.setWebUpgrade(hasWebUpgrade);
  }, [hasWebUpgrade]);

  // Keyboard shortcut 'H' to toggle collapsible control dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'KeyH') setDockCollapsed((c) => !c);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const refreshCameraList = useCallback(async () => {
    const list = await listAvailableCameras();
    setCameras(list);
  }, []);

  // Refresh camera list when webcam panel opens or devices change
  useEffect(() => {
    if (controlMode !== 'webcam') return;
    refreshCameraList();
    const md = navigator.mediaDevices;
    if (!md || typeof md.addEventListener !== 'function') return;
    md.addEventListener('devicechange', refreshCameraList);
    return () => {
      md.removeEventListener('devicechange', refreshCameraList);
    };
  }, [controlMode, refreshCameraList]);

  const stopWebcam = useCallback(() => {
    trackerRef.current?.stop();
    setCameraStatus('idle');
    setCameraError(null);
    setCameraDiag(INITIAL_CAMERA_DIAGNOSTICS);
    setHandTelemetry(null);
    if (overlayCanvasRef.current) {
      const ctx = overlayCanvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, overlayCanvasRef.current.width, overlayCanvasRef.current.height);
    }
    engineRef.current?.setExternalInput({
      moveX: 0,
      moveZ: 0,
      webHeld: false,
      combatStance: false,
      stopAll: false,
    });
  }, []);

  // Request camera ONLY when the user explicitly clicks Enable Camera / Retry / selects a camera while active
  const handleEnableCamera = useCallback(
    async (overrideDeviceId?: string) => {
      const videoEl = videoRef.current;
      if (!videoEl) return;

      if (!trackerRef.current) {
        trackerRef.current = new LocalHandTracker();
      }

      const targetDevice = overrideDeviceId !== undefined ? overrideDeviceId : selectedDeviceId;
      setCameraError(null);

      const started = await trackerRef.current.start(
        videoEl,
        (landmarks, timestamp) => {
          const { input, telemetry } = gestureCtrlRef.current.processFrame(landmarks, timestamp);
          engineRef.current?.setExternalInput(input);
          setHandTelemetry(telemetry);
          if (overlayCanvasRef.current) {
            drawHandPreviewOverlay(
              overlayCanvasRef.current,
              landmarks,
              telemetry.neutralCenter
            );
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
    [selectedDeviceId, refreshCameraList]
  );

  const handleSelectControlMode = (mode: 'keyboard' | 'webcam') => {
    if (mode === 'keyboard') {
      stopWebcam();
    }
    setControlMode(mode);
  };

  const handleCameraDeviceChange = async (newDeviceId: string) => {
    setSelectedDeviceId(newDeviceId);
    if (isCameraActiveStatus(cameraStatus)) {
      await handleEnableCamera(newDeviceId);
    }
  };

  // Guaranteed cleanup on unmount
  useEffect(() => {
    return () => {
      trackerRef.current?.dispose();
      trackerRef.current = null;
    };
  }, []);

  const handleCalibrate = () => {
    const ok = gestureCtrlRef.current.calibrateNow();
    if (ok) {
      showToast('Neutral hand center calibrated.');
    } else {
      showToast('Hold your hand clearly in front of the camera to calibrate.');
    }
  };

  const handleResetCalibration = () => {
    gestureCtrlRef.current.resetCalibration();
    showToast('Calibration reset. Hold hand steady to auto-center.');
  };

  const toggleMute = () => {
    soundFX.muted = !muted;
    setMuted(soundFX.muted);
  };

  // Next active unclaimed mission for subtle top-center HUD readout
  const activeMission =
    missions.find((m) => !profile.claimedMissions.includes(m.id)) || missions[0];

  const activeMissionCurrent = (() => {
    if (!activeMission) return 0;
    switch (activeMission.objectiveType) {
      case 'coins_collected':
        return profile.stats.totalCoinsCollected;
      case 'enemies_defeated':
        return profile.stats.totalEnemiesDefeated;
      case 'web_swings':
        return profile.stats.totalSwings;
      case 'rooftops_visited':
        return profile.stats.rooftopsReached;
      case 'pet_actions':
        return profile.stats.petCareCount;
    }
  })();

  const statusDisplay = getCameraStatusDisplay(cameraStatus);
  const videoIsLive =
    cameraStatus === 'camera-ready' ||
    cameraStatus === 'detecting-hand' ||
    cameraStatus === 'no-hand';

  const activeGestureLabel =
    handTelemetry?.prediction.gesture && handTelemetry.prediction.gesture !== 'neutral'
      ? GESTURE_META[handTelemetry.prediction.gesture].label
      : handTelemetry?.handDetected
        ? 'Neutral / Steering'
        : cameraStatus === 'camera-ready'
          ? 'Loading Hand Landmarker...'
          : 'Waiting for Hand';

  const axisX = handTelemetry?.smoothedX ?? 0;
  const axisZ = handTelemetry?.smoothedZ ?? 0;

  return (
    <section className="world-stage" aria-label="3D Open World Midtown">
      {/* Isolated WebGL canvas mount */}
      <div ref={canvasMountRef} className="world-canvas-mount" />

      {webglLost && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h2>WebGL Context Interrupted</h2>
            <p>Your browser paused the 3D renderer. Reload this view to continue swinging.</p>
            <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
              Restore 3D Scene
            </button>
          </div>
        </div>
      )}

      {/* Top-Left Vitals HUD */}
      <div className="hud-vitals">
        <div className="hud-vitals__header">
          <span className="hud-vitals__title">MIDTOWN PATROL</span>
          <span className="hud-vitals__coins mono">{profile.coins} COINS</span>
        </div>

        <div className="hud-meter">
          <div className="hud-meter__label">
            <span>Suit Integrity</span>
            <span className="mono">{hud.health} / {hud.maxHealth}</span>
          </div>
          <div className="hud-meter__track">
            <div
              className="hud-meter__fill hud-meter__fill--health"
              style={{ width: `${(hud.health / hud.maxHealth) * 100}%` }}
            />
          </div>
        </div>

        <div className="hud-meter">
          <div className="hud-meter__label">
            <span>Web Fluid &amp; Stamina</span>
            <span className="mono">{hud.stamina} / {hud.maxStamina}</span>
          </div>
          <div className="hud-meter__track">
            <div
              className="hud-meter__fill hud-meter__fill--stamina"
              style={{ width: `${(hud.stamina / hud.maxStamina) * 100}%` }}
            />
          </div>
        </div>

        <div className="hud-vitals__stats mono">
          <span>{hud.speed.toFixed(1)} m/s</span>
          <span aria-hidden="true">·</span>
          <span>ALT {hud.altitude.toFixed(0)}m</span>
          <span aria-hidden="true">·</span>
          <span className={hud.isWebAttached ? 'hud-mode-web' : ''}>{hud.mode.toUpperCase()}</span>
        </div>
      </div>

      {/* Top-Center Mission Objective & Live Event Notification */}
      <div className="hud-top-center">
        {activeMission && (
          <div className="hud-objective">
            <strong>{activeMission.title}</strong>
            <span className="mono">
              {Math.min(activeMissionCurrent, activeMission.target)} / {activeMission.target}
            </span>
          </div>
        )}
        {hud.notification && <div className="hud-event-banner">{hud.notification}</div>}
      </div>

      {/* Top-Right Local Hand Tracker Panel (Explicit Enable Camera — never auto-starts) */}
      {controlMode === 'webcam' && (
        <aside className="hud-webcam-pip" aria-label="Webcam hand tracking monitor">
          <div className="webcam-status-row">
            <strong>Local Hand Tracker</strong>
            <span className={`mono webcam-status-tag webcam-status-tag--${statusDisplay.tone}`}>
              {statusDisplay.label}
            </span>
          </div>

          {cameras.length > 0 && (
            <select
              className="camera-select"
              aria-label="Select webcam device"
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
          )}

          <div className="webcam-viewport">
            <video ref={videoRef} className="webcam-video" autoPlay muted playsInline />
            <canvas
              ref={overlayCanvasRef}
              width={256}
              height={192}
              className="webcam-overlay-canvas"
            />
            {!videoIsLive && (
              <div className="webcam-idle-overlay">
                {cameraStatus === 'initializing' ? (
                  <span className="mono">Requesting webcam permission...</span>
                ) : (
                  <>
                    <span>Camera is off. Keyboard remains active.</span>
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

          {cameraError ? (
            <CameraDiagnosticsCard
              error={cameraError}
              compact
              onRetry={() => handleEnableCamera()}
            />
          ) : videoIsLive ? (
            <>
              <div className="webcam-diag-mini mono">
                <span>{cameraDiag.width}×{cameraDiag.height}</span>
                <span>{cameraDiag.fps} FPS</span>
                <span>{cameraDiag.delegate || 'Loading ML'}</span>
              </div>

              {cameraDiag.trackMuted && (
                <div className="webcam-warn-strip">
                  Camera track is muted — check privacy shutter or switch webcam.
                </div>
              )}

              <div className="webcam-gesture-readout">
                <div className="webcam-gesture-line">
                  <strong>{activeGestureLabel}</strong>
                  <span className="mono" style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>
                    {handTelemetry ? `${Math.round(handTelemetry.prediction.confidence * 100)}%` : '0%'}
                  </span>
                </div>

                {/* Live X / Z Movement Axes */}
                <div className="hand-axis-grid mono">
                  <div className="hand-axis-row">
                    <span>L / R</span>
                    <div className="hand-axis-track">
                      <span className="hand-axis-center" />
                      <div
                        className="hand-axis-fill"
                        style={{
                          left: axisX >= 0 ? '50%' : `${50 + axisX * 50}%`,
                          width: `${Math.abs(axisX) * 50}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="hand-axis-row">
                    <span>B / F</span>
                    <div className="hand-axis-track">
                      <span className="hand-axis-center" />
                      <div
                        className="hand-axis-fill hand-axis-fill--z"
                        style={{
                          left: axisZ >= 0 ? '50%' : `${50 + axisZ * 50}%`,
                          width: `${Math.abs(axisZ) * 50}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="webcam-meta-sub">
                  <span>
                    Engine: {cnnReady ? 'Trained Temporal 1D CNN' : 'MediaPipe Rule Fallback'}
                  </span>
                  {handTelemetry?.lastTriggeredAction && (
                    <span className="webcam-last-action">{handTelemetry.lastTriggeredAction}</span>
                  )}
                </div>
              </div>

              {showTuning && (
                <div className="webcam-tuning-box">
                  <label className="tuning-row">
                    <span>Gesture Actions</span>
                    <input
                      type="checkbox"
                      checked={gesturesEnabled}
                      onChange={(e) => setGesturesEnabled(e.target.checked)}
                    />
                  </label>
                  <label className="tuning-slider-row">
                    <span>Sensitivity ({sensitivity.toFixed(1)}x)</span>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      value={sensitivity}
                      onChange={(e) => setSensitivity(Number(e.target.value))}
                    />
                  </label>
                  <label className="tuning-slider-row">
                    <span>Confidence ({Math.round(confidenceThreshold * 100)}%)</span>
                    <input
                      type="range"
                      min={0.45}
                      max={0.9}
                      step={0.05}
                      value={confidenceThreshold}
                      onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
                    />
                  </label>
                </div>
              )}

              <div className="webcam-pip-actions">
                <button
                  type="button"
                  className="btn btn--cobalt btn--sm"
                  style={{ flex: 1 }}
                  onClick={handleCalibrate}
                >
                  <Crosshair size={13} />
                  Calibrate
                </button>
                <button
                  type="button"
                  className={`btn btn--sm ${showTuning ? 'btn--secondary' : 'btn--ghost'}`}
                  onClick={() => setShowTuning((v) => !v)}
                  title="Sensitivity & Gesture Controls"
                >
                  <Sliders size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={handleResetCalibration}
                  title="Reset Neutral Center"
                >
                  <RotateCcw size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => handleEnableCamera()}
                  title="Retry Camera"
                >
                  <RefreshCw size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={stopWebcam}
                  title="Disable Camera"
                >
                  <CameraOff size={13} />
                </button>
              </div>
            </>
          ) : (
            <div className="webcam-idle-note">
              Hand tracking runs 100% locally in your browser. Click <strong>Enable Camera</strong> above to start.
            </div>
          )}
        </aside>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div className={`hud-dock-wrap ${dockCollapsed ? 'hud-dock-wrap--collapsed' : ''}`}>
        <button
          type="button"
          className="hud-dock-toggle"
          onClick={() => setDockCollapsed((v) => !v)}
        >
          {dockCollapsed ? (
            <>
              <ChevronUp size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
              Show Controls (H)
            </>
          ) : (
            <>
              <ChevronDown size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
              Hide Controls (H)
            </>
          )}
        </button>

        <div className="hud-dock">
          <div className="segmented" role="group" aria-label="Control Mode">
            <button
              type="button"
              className={`segmented__btn ${controlMode === 'keyboard' ? 'segmented__btn--active' : ''}`}
              onClick={() => handleSelectControlMode('keyboard')}
            >
              <Keyboard size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              Keyboard
            </button>
            <button
              type="button"
              className={`segmented__btn ${controlMode === 'webcam' ? 'segmented__btn--active' : ''}`}
              onClick={() => handleSelectControlMode('webcam')}
            >
              <Camera size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              Webcam Hands
            </button>
          </div>

          <span className="hud-dock__divider" aria-hidden="true" />

          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => engineRef.current?.triggerAction('web')}
          >
            Shoot Web (R)
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => engineRef.current?.triggerAction('jump')}
          >
            Jump (Space)
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => engineRef.current?.triggerAction('attack')}
          >
            Strike (F)
          </button>

          <span className="hud-dock__divider" aria-hidden="true" />

          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => engineRef.current?.respawnPlayer()}
            title="Return to Midtown Plaza"
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={toggleMute}
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => setShowControlsGuide(true)}
          >
            <HelpCircle size={14} />
            Controls
          </button>
        </div>
      </div>

      {/* Controls Guide Modal */}
      {showControlsGuide && (
        <div className="modal-backdrop" onClick={() => setShowControlsGuide(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Controls &amp; Motion Mapping</h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setShowControlsGuide(false)}
                aria-label="Close controls guide"
              >
                <X size={16} />
              </button>
            </div>

            <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>Keyboard &amp; Mouse (Always Active)</h3>
            <table className="controls-table" style={{ marginBottom: 20 }}>
              <thead>
                <tr>
                  <th>Input</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                <tr><td className="mono">W A S D / Arrows</td><td>Move &amp; Wall-Climb into buildings</td></tr>
                <tr><td className="mono">Space</td><td>Jump / Launch from Web Swing</td></tr>
                <tr><td className="mono">Hold R / Right-Click</td><td>Shoot Web &amp; Pendulum Swing</td></tr>
                <tr><td className="mono">Shift</td><td>Web Dash Burst</td></tr>
                <tr><td className="mono">F / J</td><td>2-Hit Melee Combat Combo</td></tr>
                <tr><td className="mono">C (Hold)</td><td>Defensive Combat Stance</td></tr>
                <tr><td className="mono">Drag Mouse / Q E</td><td>Orbit Third-Person Camera</td></tr>
              </tbody>
            </table>

            <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>Webcam Hand Controls (Local Browser Only)</h3>
            <table className="controls-table">
              <thead>
                <tr>
                  <th>Hand Movement</th>
                  <th>Spidey Action</th>
                </tr>
              </thead>
              <tbody>
                <tr><td>Move hand left / right</td><td>Move Spidey left / right</td></tr>
                <tr><td>Push hand forward / pull back</td><td>Move Spidey forward / backward</td></tr>
                <tr><td>Punch thrust toward camera</td><td>Jump</td></tr>
                <tr><td>Open palm</td><td>Stop movement</td></tr>
                <tr><td>Quick left / right swipe</td><td>Web dash left / right</td></tr>
                <tr><td>Raise hand upward</td><td>Shoot web &amp; swing</td></tr>
                <tr><td>Move hand briskly downward</td><td>Drop / web slam</td></tr>
                <tr><td>Closed fist</td><td>Combat stance &amp; strike</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
