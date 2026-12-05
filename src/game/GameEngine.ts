import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ThirdPersonCameraController } from './cameraController.ts';
import { buildMidtownCity } from './cityBuilder.ts';
import { createWorldEntities } from './entities.ts';
import { createInitialPhysicsState, stepPlayerPhysics } from './physics.ts';
import { soundFX } from './soundEffects.ts';
import { createSpideyRig, updateSpideyAnimation } from './spideyModel.ts';
import type {
  GameHudSnapshot,
  GameplayRewardDelta,
  PlayerInputState,
  SuitPalette,
} from './types.ts';

export interface GameEngineCallbacks {
  onHudUpdate: (snapshot: GameHudSnapshot) => void;
  onRewardEvent: (delta: GameplayRewardDelta) => void;
  onContextLost?: () => void;
}

const _handWorldPos = new THREE.Vector3();
const _webDir = new THREE.Vector3();
const _webMid = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class SpidyGameEngine {
  private container: HTMLElement;
  private callbacks: GameEngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private cameraCtrl = new ThirdPersonCameraController();
  private clock = new THREE.Clock();

  private city: ReturnType<typeof buildMidtownCity>;
  private spidey: ReturnType<typeof createSpideyRig>;
  private entities: ReturnType<typeof createWorldEntities>;
  private physics: ReturnType<typeof createInitialPhysicsState>;

  // 3D cylindrical web strand + anchor splat + next-anchor target reticle
  private webStrandMesh: THREE.Mesh;
  private webSplatMesh: THREE.Mesh;
  private anchorReticle: THREE.Mesh;
  private heroRimLight: THREE.PointLight;
  private particles: BurstParticle[] = [];
  private particleGeo: THREE.OctahedronGeometry;
  private particleMatWhite: THREE.MeshBasicMaterial;
  private particleMatRed: THREE.MeshBasicMaterial;
  private particleMatGold: THREE.MeshBasicMaterial;

  private envTexture: THREE.Texture;

  private keys = new Set<string>();
  private externalInput: Partial<PlayerInputState> = {};
  private pendingJump = false;
  private pendingAttack = false;
  private pendingWebTrigger = false;
  private pendingDash: 'left' | 'right' | 'forward' | null = null;
  private mouseDragActive = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private visitedRooftops = new Set<string>();
  private sessionCoins = 0;
  private sessionSwings = 0;
  private sessionEnemiesDefeated = 0;
  private sessionRooftopsVisited = 0;
  private notification: string | null = null;
  private notificationTimer = 0;
  private lastHudEmit = 0;

  private frameId = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    callbacks: GameEngineCallbacks,
    initialSuit?: SuitPalette,
    hasWebUpgrade = false
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Dark cinematic dusk-night atmosphere with horizon fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b152c);
    this.scene.fog = new THREE.FogExp2(0x111d36, 0.0068);

    this.camera = new THREE.PerspectiveCamera(58, width / Math.max(height, 1), 0.1, 320);

    // Procedural studio reflections for glass skyscrapers & metallic lenses
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    // Cinematic 3-point urban twilight rig (warm city key + cool sky fill + crisp rim)
    const hemiLight = new THREE.HemisphereLight(0x7aa7e8, 0x1e293b, 0.85);
    hemiLight.position.set(0, 90, 0);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffeed4, 1.75);
    keyLight.position.set(44, 78, 38);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 200;
    const d = 72;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.72);
    rimLight.position.set(-50, 36, -54);
    this.scene.add(rimLight);

    // Subtle local hero fill light so Spidey's red & blue suit stays crisp even in building shadows
    this.heroRimLight = new THREE.PointLight(0xf1f5f9, 1.35, 11, 2);
    this.scene.add(this.heroRimLight);

    // Build city, hero, and entities
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.city = buildMidtownCity(maxAniso);
    this.scene.add(this.city.group);

    this.spidey = createSpideyRig(initialSuit);
    this.scene.add(this.spidey.root);

    this.entities = createWorldEntities(this.city.buildings);
    this.scene.add(this.entities.group);

    this.physics = createInitialPhysicsState(hasWebUpgrade);
    this.spidey.root.position.copy(this.physics.position);

    // 3D solid web-strand cylinder (thick enough to read unmistakably while swinging!)
    const strandGeo = new THREE.CylinderGeometry(0.036, 0.028, 1, 6);
    const strandMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xcbd5e1,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    this.webStrandMesh = new THREE.Mesh(strandGeo, strandMat);
    this.webStrandMesh.visible = false;
    this.scene.add(this.webStrandMesh);

    const splatGeo = new THREE.SphereGeometry(0.28, 8, 8);
    this.webSplatMesh = new THREE.Mesh(splatGeo, strandMat);
    this.webSplatMesh.visible = false;
    this.scene.add(this.webSplatMesh);

    // Subtle targetable web-anchor reticle ring on nearby building facades
    const reticleGeo = new THREE.RingGeometry(0.42, 0.58, 20);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    this.anchorReticle = new THREE.Mesh(reticleGeo, reticleMat);
    this.anchorReticle.visible = false;
    this.anchorReticle.renderOrder = 20;
    this.scene.add(this.anchorReticle);

    // Lightweight pooled particle burst FX (web thwip, landing impact, coin sparkle, combat sparks)
    this.particleGeo = new THREE.OctahedronGeometry(0.14, 0);
    this.particleMatWhite = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
    this.particleMatRed = new THREE.MeshBasicMaterial({ color: 0xdc2638 });
    this.particleMatGold = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(this.particleGeo, this.particleMatWhite);
      m.visible = false;
      this.scene.add(m);
      this.particles.push({ mesh: m, vel: new THREE.Vector3(), life: 0, maxLife: 0.4 });
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.attachEvents();
    this.clock.start();
    this.emitHud(true);
    this.tick();
  }

  private spawnBurst(origin: THREE.Vector3, kind: 'web' | 'hit' | 'coin' | 'land', count = 7) {
    const mat =
      kind === 'coin'
        ? this.particleMatGold
        : kind === 'hit'
          ? this.particleMatRed
          : this.particleMatWhite;

    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (p.life > 0) continue;
      p.mesh.material = mat;
      p.mesh.position.copy(origin);
      p.mesh.scale.setScalar(kind === 'land' ? 1.25 : 0.9);
      p.mesh.visible = true;
      const angle = (spawned / count) * Math.PI * 2 + Math.random() * 0.5;
      const speed = kind === 'land' ? 4.5 : 6.5;
      p.vel.set(
        Math.cos(angle) * speed,
        kind === 'land' ? 1.5 + Math.random() * 2.5 : (Math.random() - 0.1) * speed,
        Math.sin(angle) * speed
      );
      p.maxLife = kind === 'land' ? 0.35 : 0.42;
      p.life = p.maxLife;
      spawned += 1;
    }
  }

  private updateParticles(dt: number) {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.y -= 9.5 * dt;
      const ratio = p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.05, ratio));
    }
  }

  public setSuitPalette(palette: SuitPalette) {
    this.spidey.applySuitPalette(palette);
  }

  public setWebUpgrade(enabled: boolean) {
    this.physics.maxStamina = enabled ? 125 : 100;
  }

  public setExternalInput(input: Partial<PlayerInputState>) {
    this.externalInput = input;
    if (input.jumpPressed) this.pendingJump = true;
    if (input.attackTrigger) this.pendingAttack = true;
    if (input.webTrigger) this.pendingWebTrigger = true;
    if (input.dashLeft) this.pendingDash = 'left';
    if (input.dashRight) this.pendingDash = 'right';
    if (input.dashForward) this.pendingDash = 'forward';
  }

  public triggerAction(action: 'jump' | 'web' | 'attack' | 'dashLeft' | 'dashRight') {
    if (action === 'jump') this.pendingJump = true;
    if (action === 'web') this.pendingWebTrigger = true;
    if (action === 'attack') this.pendingAttack = true;
    if (action === 'dashLeft') this.pendingDash = 'left';
    if (action === 'dashRight') this.pendingDash = 'right';
  }

  public respawnPlayer() {
    this.physics.position.set(0, 0.2, 6);
    this.physics.velocity.set(0, 0, 0);
    this.physics.isSwinging = false;
    this.physics.wallClimbing = false;
    this.physics.health = this.physics.maxHealth;
    this.physics.stamina = this.physics.maxStamina;
    this.showNotification('Returned to Midtown Plaza');
  }

  private showNotification(text: string) {
    this.notification = text;
    this.notificationTimer = 2.6;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    if (!this.keys.has(code)) {
      if (code === 'Space') this.pendingJump = true;
      if (code === 'KeyF' || code === 'KeyJ') this.pendingAttack = true;
      if (code === 'ShiftLeft' || code === 'ShiftRight') this.pendingDash = 'forward';
    }
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.button === 0) {
      this.mouseDragActive = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (e.button === 2) {
      this.keys.add('MouseWeb');
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.mouseDragActive) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.cameraCtrl.rotate(dx * 0.0055, dy * 0.0035);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.button === 0) this.mouseDragActive = false;
    if (e.button === 2) this.keys.delete('MouseWeb');
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private attachEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);
  }

  private buildCombinedInput(dt: number): PlayerInputState {
    let kbX = 0;
    let kbZ = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kbX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kbX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kbZ += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kbZ -= 1;

    if (this.keys.has('KeyQ')) this.cameraCtrl.rotate(-1.8 * dt);
    if (this.keys.has('KeyE')) this.cameraCtrl.rotate(1.8 * dt);

    const ext = this.externalInput;
    const moveX = Math.abs(kbX) > 0.01 ? kbX : ext.moveX || 0;
    const moveZ = Math.abs(kbZ) > 0.01 ? kbZ : ext.moveZ || 0;

    const webHeld =
      this.keys.has('KeyR') ||
      this.keys.has('KeyK') ||
      this.keys.has('MouseWeb') ||
      Boolean(ext.webHeld);

    const input: PlayerInputState = {
      moveX: THREE.MathUtils.clamp(moveX, -1, 1),
      moveZ: THREE.MathUtils.clamp(moveZ, -1, 1),
      jumpPressed: this.pendingJump,
      webHeld,
      webTrigger: this.pendingWebTrigger,
      dashLeft: this.pendingDash === 'left',
      dashRight: this.pendingDash === 'right',
      dashForward: this.pendingDash === 'forward',
      attackTrigger: this.pendingAttack,
      combatStance: this.keys.has('KeyC') || Boolean(ext.combatStance),
      stopAll: Boolean(ext.stopAll),
      cameraYawDelta: 0,
    };

    this.pendingJump = false;
    this.pendingAttack = false;
    this.pendingWebTrigger = false;
    this.pendingDash = null;

    return input;
  }

  private emitHud(force = false) {
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 90) return;
    this.lastHudEmit = now;

    this.callbacks.onHudUpdate({
      health: Math.round(this.physics.health),
      maxHealth: this.physics.maxHealth,
      stamina: Math.round(this.physics.stamina),
      maxStamina: this.physics.maxStamina,
      speed: Number(this.physics.velocity.length().toFixed(1)),
      altitude: Number(this.physics.position.y.toFixed(1)),
      mode: this.physics.mode,
      isWebAttached: this.physics.isSwinging,
      isCombatStance: this.physics.mode === 'combat',
      sessionCoins: this.sessionCoins,
      sessionSwings: this.sessionSwings,
      sessionEnemiesDefeated: this.sessionEnemiesDefeated,
      sessionRooftopsVisited: this.sessionRooftopsVisited,
      activeEnemiesCount: this.entities.drones.filter((d) => d.alive).length,
      nearbyCoinsCount: this.entities.coins.filter((c) => !c.collected).length,
      notification: this.notification,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.getElapsedTime();

    if (this.notificationTimer > 0) {
      this.notificationTimer -= dt;
      if (this.notificationTimer <= 0) this.notification = null;
    }

    if (this.physics.health < this.physics.maxHealth) {
      this.physics.health = Math.min(this.physics.maxHealth, this.physics.health + 1.4 * dt);
    }

    const input = this.buildCombinedInput(dt);
    stepPlayerPhysics(this.physics, input, this.cameraCtrl.yaw, this.city.buildings, dt);

    if (this.physics.justStartedSwing) {
      soundFX.playWebShoot();
      this.spawnBurst(this.physics.webAnchor, 'web', 6);
      this.sessionSwings += 1;
      this.callbacks.onRewardEvent({ coinsDelta: 0, swingsDelta: 1, enemiesDelta: 0, rooftopsDelta: 0 });
    }
    if (this.physics.justJumped) soundFX.playJump();
    if (this.physics.justDashed) {
      soundFX.playDash();
      this.spawnBurst(this.physics.position, 'web', 5);
    }
    if (this.physics.justLanded) {
      this.spawnBurst(this.physics.position, 'land', 7);
    }

    // Rooftop discovery tracking
    if (this.physics.standingBuildingId && !this.visitedRooftops.has(this.physics.standingBuildingId)) {
      this.visitedRooftops.add(this.physics.standingBuildingId);
      this.sessionRooftopsVisited += 1;
      soundFX.playCoin();
      this.showNotification('Rooftop Recon Complete (+8 Web Coins)');
      this.callbacks.onRewardEvent({ coinsDelta: 0, swingsDelta: 0, enemiesDelta: 0, rooftopsDelta: 1 });

      for (const beacon of this.city.rooftopBeacons) {
        if (beacon.userData.buildingId === this.physics.standingBuildingId) {
          beacon.userData.visited = true;
          const mat = beacon.material as THREE.MeshStandardMaterial;
          mat.color.setHex(0x10b981);
          mat.emissive.setHex(0x059669);
        }
      }
    }

    // Hero transform, fill light, & procedural animation
    this.spidey.root.position.copy(this.physics.position);
    this.spidey.root.rotation.y = this.physics.yaw;
    this.heroRimLight.position.set(
      this.physics.position.x,
      this.physics.position.y + 2.8,
      this.physics.position.z + 1.8
    );

    const speedRatio = THREE.MathUtils.clamp(
      Math.hypot(this.physics.velocity.x, this.physics.velocity.z) / 14,
      0,
      1.35
    );
    updateSpideyAnimation(this.spidey, {
      mode: this.physics.mode,
      elapsed,
      speedRatio,
      verticalVel: this.physics.velocity.y,
      turnBank: this.physics.turnBank,
      attackTimer: this.physics.attackTimer,
      comboStep: this.physics.comboStep,
      landTimer: this.physics.landTimer,
      altitudeAboveSurface: this.physics.altitudeAboveSurface,
      dt,
    });

    // Solid 3D web strand + splat when swinging
    if (this.physics.isSwinging) {
      this.spidey.root.updateMatrixWorld(true);
      this.spidey.rightHandTip.getWorldPosition(_handWorldPos);
      _webDir.subVectors(this.physics.webAnchor, _handWorldPos);
      const len = _webDir.length();
      if (len > 0.2) {
        _webMid.addVectors(_handWorldPos, this.physics.webAnchor).multiplyScalar(0.5);
        this.webStrandMesh.position.copy(_webMid);
        this.webStrandMesh.scale.set(1, len, 1);
        this.webStrandMesh.quaternion.setFromUnitVectors(_upAxis, _webDir.normalize());
        this.webStrandMesh.visible = true;
        this.webSplatMesh.position.copy(this.physics.webAnchor);
        this.webSplatMesh.visible = true;
      }
    } else {
      this.webStrandMesh.visible = false;
      this.webSplatMesh.visible = false;
    }

    // Targetable web-anchor reticle ring on nearest building
    if (this.physics.hasPreviewAnchor) {
      this.anchorReticle.position.copy(this.physics.previewAnchor);
      this.anchorReticle.lookAt(this.camera.position);
      this.anchorReticle.visible = true;
    } else {
      this.anchorReticle.visible = false;
    }

    // Update collectibles & combat drones
    this.entities.update(
      elapsed,
      dt,
      this.physics.position,
      this.physics.attackTimer > 0.12,
      input.combatStance,
      () => {
        this.sessionCoins += 1;
        soundFX.playCoin();
        this.spawnBurst(this.physics.position, 'coin', 6);
        this.showNotification('Web Coin Collected (+5 Coins)');
        this.callbacks.onRewardEvent({ coinsDelta: 1, swingsDelta: 0, enemiesDelta: 0, rooftopsDelta: 0 });
      },
      () => {
        this.sessionEnemiesDefeated += 1;
        soundFX.playHit();
        this.spawnBurst(this.physics.position, 'hit', 9);
        this.showNotification('Rogue Drone Neutralized (+12 Coins)');
        this.callbacks.onRewardEvent({ coinsDelta: 0, swingsDelta: 0, enemiesDelta: 1, rooftopsDelta: 0 });
      },
      (dmg) => {
        this.physics.health = Math.max(0, this.physics.health - dmg);
        soundFX.playHit();
        if (this.physics.health <= 0) {
          this.respawnPlayer();
          this.showNotification('Shield Recharged at Midtown Plaza');
        }
      }
    );

    this.updateParticles(dt);

    this.cameraCtrl.update(
      this.camera,
      this.physics.position,
      this.physics.velocity.length(),
      this.physics.isSwinging,
      this.city.buildings,
      dt
    );

    this.renderer.render(this.scene, this.camera);
    this.emitHud();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);

    this.city.dispose();
    this.spidey.dispose();
    this.entities.dispose();
    this.webStrandMesh.geometry.dispose();
    (this.webStrandMesh.material as THREE.Material).dispose();
    this.webSplatMesh.geometry.dispose();
    this.anchorReticle.geometry.dispose();
    (this.anchorReticle.material as THREE.Material).dispose();
    this.particleGeo.dispose();
    this.particleMatWhite.dispose();
    this.particleMatRed.dispose();
    this.particleMatGold.dispose();
    this.envTexture.dispose();
    this.renderer.dispose();

    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
