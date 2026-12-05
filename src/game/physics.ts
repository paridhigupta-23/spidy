import * as THREE from 'three';
import type { BuildingBox, PlayerActionMode, PlayerInputState } from './types.ts';

export interface PhysicsState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  turnBank: number;
  grounded: boolean;
  standingBuildingId: string | null;
  wallClimbing: boolean;
  wallNormal: THREE.Vector3;
  isSwinging: boolean;
  webAnchor: THREE.Vector3;
  webRopeLength: number;
  previewAnchor: THREE.Vector3;
  hasPreviewAnchor: boolean;
  dashTimer: number;
  attackTimer: number;
  comboStep: number;
  landTimer: number;
  stamina: number;
  maxStamina: number;
  health: number;
  maxHealth: number;
  mode: PlayerActionMode;
  altitudeAboveSurface: number;
  justStartedSwing: boolean;
  justJumped: boolean;
  justDashed: boolean;
  justLanded: boolean;
}

const GRAVITY = -28;
const RUN_SPEED = 14.2;
const AIR_ACCEL = 19;
const JUMP_VELOCITY = 15.0;
const PLAYER_RADIUS = 0.58;
const CITY_LIMIT = 82;

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _toPlayer = new THREE.Vector3();
const _candidate = new THREE.Vector3();
const _tangent = new THREE.Vector3();

export function createInitialPhysicsState(hasWebUpgrade = false): PhysicsState {
  const maxStamina = hasWebUpgrade ? 125 : 100;
  return {
    position: new THREE.Vector3(0, 0.14, 6),
    velocity: new THREE.Vector3(),
    yaw: Math.PI, // Facing -Z straight down Midtown North Avenue
    turnBank: 0,
    grounded: true,
    standingBuildingId: null,
    wallClimbing: false,
    wallNormal: new THREE.Vector3(),
    isSwinging: false,
    webAnchor: new THREE.Vector3(),
    webRopeLength: 14,
    previewAnchor: new THREE.Vector3(),
    hasPreviewAnchor: false,
    dashTimer: 0,
    attackTimer: 0,
    comboStep: 0,
    landTimer: 0,
    stamina: maxStamina,
    maxStamina,
    health: 100,
    maxHealth: 100,
    mode: 'idle',
    altitudeAboveSurface: 0,
    justStartedSwing: false,
    justJumped: false,
    justDashed: false,
    justLanded: false,
  };
}

export function findWebAnchorPoint(
  position: THREE.Vector3,
  cameraYaw: number,
  buildings: BuildingBox[],
  outAnchor: THREE.Vector3
): boolean {
  _forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw)).normalize();
  let bestScore = -Infinity;
  let found = false;

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const cx = THREE.MathUtils.clamp(position.x + _forward.x * 11, b.minX, b.maxX);
    const cz = THREE.MathUtils.clamp(position.z + _forward.z * 11, b.minZ, b.maxZ);
    const cy = Math.min(b.height - 0.5, Math.max(position.y + 13, 18));

    _candidate.set(cx, cy, cz);
    const dx = _candidate.x - position.x;
    const dy = _candidate.y - position.y;
    const dz = _candidate.z - position.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (dist < 6 || dist > 56 || dy < 3.5) continue;

    const dirDot = (dx * _forward.x + dz * _forward.z) / Math.max(dist, 0.01);
    if (dirDot < -0.15) continue;

    const score = dirDot * 36 - Math.abs(dist - 23) * 0.72 + Math.min(dy, 24) * 0.42;
    if (score > bestScore) {
      bestScore = score;
      outAnchor.copy(_candidate);
      found = true;
    }
  }

  return found;
}

export function stepPlayerPhysics(
  state: PhysicsState,
  input: PlayerInputState,
  cameraYaw: number,
  buildings: BuildingBox[],
  dt: number
) {
  const wasGrounded = state.grounded;
  const prevVy = state.velocity.y;
  const prevYaw = state.yaw;

  state.justStartedSwing = false;
  state.justJumped = false;
  state.justDashed = false;
  state.justLanded = false;

  if (state.dashTimer > 0) state.dashTimer = Math.max(0, state.dashTimer - dt);
  if (state.attackTimer > 0) state.attackTimer = Math.max(0, state.attackTimer - dt);
  if (state.landTimer > 0) state.landTimer = Math.max(0, state.landTimer - dt);

  const regenRate = state.isSwinging ? 6 : 20;
  state.stamina = Math.min(state.maxStamina, state.stamina + regenRate * dt);

  _forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw)).normalize();
  _right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw)).normalize();

  const rawX = input.stopAll ? 0 : input.moveX;
  const rawZ = input.stopAll ? 0 : input.moveZ;

  _moveDir.set(0, 0, 0);
  _moveDir.addScaledVector(_right, rawX);
  _moveDir.addScaledVector(_forward, rawZ);
  const moveMag = Math.min(1, _moveDir.length());
  if (moveMag > 0.01) {
    _moveDir.normalize();
  }

  // Update preview anchor for HUD/world reticle
  state.hasPreviewAnchor = !state.isSwinging && findWebAnchorPoint(
    state.position,
    cameraYaw,
    buildings,
    state.previewAnchor
  );

  // Open palm emergency brake
  if (input.stopAll) {
    state.isSwinging = false;
    state.wallClimbing = false;
    state.velocity.x *= Math.exp(-11 * dt);
    state.velocity.z *= Math.exp(-11 * dt);
  }

  // Web-Dash impulses
  if ((input.dashLeft || input.dashRight || input.dashForward) && state.dashTimer <= 0 && state.stamina >= 15) {
    state.stamina -= 15;
    state.dashTimer = 0.28;
    state.justDashed = true;
    state.wallClimbing = false;

    if (input.dashLeft) {
      state.velocity.addScaledVector(_right, -23);
    } else if (input.dashRight) {
      state.velocity.addScaledVector(_right, 23);
    } else if (moveMag > 0.1) {
      state.velocity.x = _moveDir.x * 25;
      state.velocity.z = _moveDir.z * 25;
    } else {
      state.velocity.x = _forward.x * 25;
      state.velocity.z = _forward.z * 25;
    }
    if (!state.grounded) {
      state.velocity.y = Math.max(state.velocity.y, 4.8);
    }
  }

  // Web-shoot / attach / release
  const wantsWeb = input.webHeld || input.webTrigger;
  if (wantsWeb && !state.isSwinging && state.stamina >= 10) {
    const attached = findWebAnchorPoint(state.position, cameraYaw, buildings, state.webAnchor);
    if (attached) {
      state.isSwinging = true;
      state.wallClimbing = false;
      state.grounded = false;
      state.stamina -= 10;
      state.justStartedSwing = true;

      if (state.position.y < 2.5) {
        state.position.y += 1.05;
        state.velocity.y = Math.max(state.velocity.y, 10.2);
      }

      const currentDist = state.position.distanceTo(state.webAnchor);
      state.webRopeLength = THREE.MathUtils.clamp(currentDist * 0.9, 6, 38);
      state.velocity.addScaledVector(_forward, 8.2);
    }
  } else if (!input.webHeld && state.isSwinging && !input.webTrigger) {
    // Vault release burst
    state.isSwinging = false;
    if (state.velocity.y > -2.5) {
      state.velocity.y = Math.min(21, state.velocity.y + 7.0);
    }
    state.velocity.addScaledVector(_forward, 4.2);
  }

  // Jump (Space or webcam Punch!)
  if (input.jumpPressed) {
    if (state.isSwinging) {
      state.isSwinging = false;
      state.velocity.y = Math.max(state.velocity.y + 9.0, 17.5);
      state.velocity.addScaledVector(_forward, 6.8);
      state.justJumped = true;
    } else if (state.wallClimbing) {
      state.wallClimbing = false;
      state.velocity.copy(state.wallNormal).multiplyScalar(12.5);
      state.velocity.y = 14.5;
      state.justJumped = true;
    } else if (state.grounded) {
      state.grounded = false;
      state.standingBuildingId = null;
      state.velocity.y = JUMP_VELOCITY;
      state.justJumped = true;
    }
  }

  // Attack combo trigger
  if (input.attackTrigger && state.attackTimer <= 0) {
    state.attackTimer = 0.34;
    state.comboStep = (state.comboStep + 1) % 2;
  }

  // Apply forces
  if (state.isSwinging) {
    state.velocity.y += GRAVITY * 0.92 * dt;
    state.velocity.addScaledVector(_forward, 14.5 * dt);
    if (moveMag > 0.05) {
      state.velocity.addScaledVector(_moveDir, 11.5 * dt);
    }

    if (state.position.y < 5.0 && state.webRopeLength > 7.5) {
      state.webRopeLength -= 8.5 * dt;
    }

    state.position.addScaledVector(state.velocity, dt);

    _toPlayer.subVectors(state.position, state.webAnchor);
    const dist = _toPlayer.length();
    if (dist > state.webRopeLength && dist > 0.001) {
      const normal = _toPlayer.divideScalar(dist);
      state.position.copy(state.webAnchor).addScaledVector(normal, state.webRopeLength);

      const radialVel = state.velocity.dot(normal);
      if (radialVel > 0) {
        state.velocity.addScaledVector(normal, -radialVel);
      }

      _tangent.set(state.velocity.x, 0, state.velocity.z);
      if (_tangent.lengthSq() > 0.1) {
        _tangent.normalize();
        state.velocity.addScaledVector(_tangent, 5.2 * dt);
      }
    }

    const maxSpeed = 38;
    if (state.velocity.length() > maxSpeed) {
      state.velocity.setLength(maxSpeed);
    }
  } else if (state.wallClimbing) {
    const climbSpeed = 11.0;
    state.velocity.set(0, rawZ * climbSpeed, 0);
    if (Math.abs(rawX) > 0.08) {
      _tangent.set(-state.wallNormal.z, 0, state.wallNormal.x).normalize();
      state.velocity.addScaledVector(_tangent, rawX * 7.8);
    }
    state.position.addScaledVector(state.velocity, dt);

    if (rawZ < -0.5 || state.position.y <= 0.15) {
      state.wallClimbing = false;
    }
  } else {
    if (state.grounded) {
      const targetVx = _moveDir.x * RUN_SPEED * moveMag;
      const targetVz = _moveDir.z * RUN_SPEED * moveMag;
      if (state.dashTimer <= 0) {
        state.velocity.x = THREE.MathUtils.damp(state.velocity.x, targetVx, 11.5, dt);
        state.velocity.z = THREE.MathUtils.damp(state.velocity.z, targetVz, 11.5, dt);
      }
    } else {
      if (moveMag > 0.05) {
        state.velocity.x += _moveDir.x * AIR_ACCEL * dt;
        state.velocity.z += _moveDir.z * AIR_ACCEL * dt;
      }
      state.velocity.x *= Math.exp(-0.5 * dt);
      state.velocity.z *= Math.exp(-0.5 * dt);
      state.velocity.y += GRAVITY * dt;
    }

    state.position.addScaledVector(state.velocity, dt);
  }

  // Collisions & rooftop landing
  let surfaceHeight = 0.0;
  let onBuildingId: string | null = null;
  let touchingWall = false;

  const distFromCenter = Math.hypot(state.position.x, state.position.z);
  if (distFromCenter < 11.3) {
    surfaceHeight = 0.12;
  }

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const inX = state.position.x > b.minX - PLAYER_RADIUS && state.position.x < b.maxX + PLAYER_RADIUS;
    const inZ = state.position.z > b.minZ - PLAYER_RADIUS && state.position.z < b.maxZ + PLAYER_RADIUS;
    if (!inX || !inZ) continue;

    if (state.position.y >= b.height - 1.2 && state.velocity.y <= 1.8) {
      if (b.height > surfaceHeight) {
        surfaceHeight = b.height;
        onBuildingId = b.id;
      }
      if (state.wallClimbing && state.position.y >= b.height - 0.6) {
        state.wallClimbing = false;
        state.position.y = b.height;
        state.position.x = THREE.MathUtils.clamp(state.position.x, b.minX + 0.9, b.maxX - 0.9);
        state.position.z = THREE.MathUtils.clamp(state.position.z, b.minZ + 0.9, b.maxZ - 0.9);
        state.velocity.set(0, 0, 0);
        state.grounded = true;
        onBuildingId = b.id;
      }
      continue;
    }

    if (state.position.y < b.height - 0.4) {
      const penLeft = Math.abs(state.position.x - (b.minX - PLAYER_RADIUS));
      const penRight = Math.abs(b.maxX + PLAYER_RADIUS - state.position.x);
      const penFront = Math.abs(state.position.z - (b.minZ - PLAYER_RADIUS));
      const penBack = Math.abs(b.maxZ + PLAYER_RADIUS - state.position.z);
      const minPen = Math.min(penLeft, penRight, penFront, penBack);

      if (minPen === penLeft) {
        state.position.x = b.minX - PLAYER_RADIUS;
        state.wallNormal.set(-1, 0, 0);
        if (state.velocity.x > 0) state.velocity.x = 0;
      } else if (minPen === penRight) {
        state.position.x = b.maxX + PLAYER_RADIUS;
        state.wallNormal.set(1, 0, 0);
        if (state.velocity.x < 0) state.velocity.x = 0;
      } else if (minPen === penFront) {
        state.position.z = b.minZ - PLAYER_RADIUS;
        state.wallNormal.set(0, 0, -1);
        if (state.velocity.z > 0) state.velocity.z = 0;
      } else {
        state.position.z = b.maxZ + PLAYER_RADIUS;
        state.wallNormal.set(0, 0, 1);
        if (state.velocity.z < 0) state.velocity.z = 0;
      }

      if (!state.isSwinging && rawZ > 0.35 && moveMag > 0.2) {
        if (_moveDir.dot(state.wallNormal) < -0.25) {
          touchingWall = true;
          state.wallClimbing = true;
          state.grounded = false;
        }
      }
    }
  }

  if (state.wallClimbing && !touchingWall) {
    let stillNearWall = false;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (state.position.y < b.height + 0.2) {
        const dx = Math.max(b.minX - state.position.x, 0, state.position.x - b.maxX);
        const dz = Math.max(b.minZ - state.position.z, 0, state.position.z - b.maxZ);
        if (dx * dx + dz * dz <= (PLAYER_RADIUS + 0.35) ** 2) {
          stillNearWall = true;
          break;
        }
      }
    }
    if (!stillNearWall) state.wallClimbing = false;
  }

  state.position.x = THREE.MathUtils.clamp(state.position.x, -CITY_LIMIT, CITY_LIMIT);
  state.position.z = THREE.MathUtils.clamp(state.position.z, -CITY_LIMIT, CITY_LIMIT);

  if (!state.wallClimbing && state.position.y <= surfaceHeight) {
    state.position.y = surfaceHeight;
    if (state.velocity.y < 0) state.velocity.y = 0;
    state.grounded = true;
    state.isSwinging = false;
    state.standingBuildingId = onBuildingId;

    if (!wasGrounded && prevVy < -6.5) {
      state.justLanded = true;
      state.landTimer = 0.24;
    }
  } else if (!state.wallClimbing && state.position.y > surfaceHeight + 0.14) {
    state.grounded = false;
    state.standingBuildingId = null;
  }

  state.altitudeAboveSurface = Math.max(0, state.position.y - surfaceHeight);

  const horizSpeed = Math.hypot(state.velocity.x, state.velocity.z);
  if (state.wallClimbing) {
    const wallYaw = Math.atan2(-state.wallNormal.x, -state.wallNormal.z);
    state.yaw = lerpAngle(state.yaw, wallYaw, 1 - Math.exp(-14 * dt));
  } else if (horizSpeed > 0.75) {
    const targetYaw = Math.atan2(state.velocity.x, state.velocity.z);
    state.yaw = lerpAngle(state.yaw, targetYaw, 1 - Math.exp(-13 * dt));
  }

  // Smooth aerodynamic banking based on angular turn rate
  let yawDelta = state.yaw - prevYaw;
  if (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
  if (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
  const targetBank = THREE.MathUtils.clamp(-yawDelta * 2.6, -0.34, 0.34);
  state.turnBank = THREE.MathUtils.damp(state.turnBank, targetBank, 9, dt);

  if (state.isSwinging) {
    state.mode = 'swing';
  } else if (state.wallClimbing) {
    state.mode = 'climb';
  } else if (state.dashTimer > 0) {
    state.mode = 'dash';
  } else if (state.attackTimer > 0 || input.combatStance) {
    state.mode = 'combat';
  } else if (!state.grounded) {
    state.mode = 'jump';
  } else if (horizSpeed > 1.0) {
    state.mode = 'run';
  } else {
    state.mode = 'idle';
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
