import * as THREE from 'three';
import type { BuildingBox } from './types.ts';

const _desiredPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _camDir = new THREE.Vector3();

export class ThirdPersonCameraController {
  public yaw = 0; // 0 looks toward -Z down Midtown North Avenue
  public pitch = 0.2;
  private currentPos = new THREE.Vector3(0.55, 3.6, 12.2);
  private currentTarget = new THREE.Vector3(0, 1.85, 6);

  public rotate(deltaYaw: number, deltaPitch = 0) {
    this.yaw -= deltaYaw;
    this.pitch = THREE.MathUtils.clamp(this.pitch + deltaPitch, 0.04, 0.68);
  }

  public update(
    camera: THREE.PerspectiveCamera,
    playerPos: THREE.Vector3,
    playerSpeed: number,
    isSwinging: boolean,
    buildings: BuildingBox[],
    dt: number
  ) {
    // Closer heroic framing on ground; pulls back dramatically during high-speed swings
    const followDist = isSwinging ? 8.6 : 6.1;
    const followHeight = isSwinging ? 3.3 : 2.5;
    const shoulderOffset = 0.55;

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const cosP = Math.cos(this.pitch);

    // Right vector for slight cinematic over-the-shoulder offset
    const rightX = cosY;
    const rightZ = -sinY;

    let dist = followDist;
    const baseOffsetX = sinY * cosP;
    const baseOffsetZ = cosY * cosP;
    const baseOffsetY = Math.sin(this.pitch);

    // Building collision pullback so skyscrapers never block the view of Spidey
    _lookTarget.set(
      playerPos.x + rightX * shoulderOffset * 0.45,
      playerPos.y + 1.85,
      playerPos.z + rightZ * shoulderOffset * 0.45
    );

    const sampleSteps = 5;
    for (let s = 1; s <= sampleSteps; s++) {
      const testDist = (s / sampleSteps) * followDist;
      const tx = _lookTarget.x + baseOffsetX * testDist + rightX * shoulderOffset;
      const ty = Math.max(1.15, _lookTarget.y + baseOffsetY * testDist + followHeight * 0.35);
      const tz = _lookTarget.z + baseOffsetZ * testDist + rightZ * shoulderOffset;

      let blocked = false;
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        if (
          ty < b.height + 0.4 &&
          tx > b.minX - 0.6 &&
          tx < b.maxX + 0.6 &&
          tz > b.minZ - 0.6 &&
          tz < b.maxZ + 0.6
        ) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        dist = Math.max(2.6, ((s - 1) / sampleSteps) * followDist);
        break;
      }
    }

    _desiredPos.set(
      _lookTarget.x + baseOffsetX * dist + rightX * shoulderOffset * (dist / followDist),
      Math.max(1.25, _lookTarget.y + baseOffsetY * dist + followHeight * 0.35),
      _lookTarget.z + baseOffsetZ * dist + rightZ * shoulderOffset * (dist / followDist)
    );

    const posAlpha = 1 - Math.exp(-(isSwinging ? 8.5 : 11.5) * dt);
    const targetAlpha = 1 - Math.exp(-15 * dt);

    this.currentPos.lerp(_desiredPos, posAlpha);
    this.currentTarget.lerp(_lookTarget, targetAlpha);

    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentTarget);

    // Smooth dynamic FOV surge during high-speed swings and web dashes
    const targetFov = THREE.MathUtils.clamp(58 + Math.max(0, playerSpeed - 9) * 0.78, 58, 75);
    if (Math.abs(camera.fov - targetFov) > 0.04) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5.5, dt);
      camera.updateProjectionMatrix();
    }

    // Keep _camDir warm in case needed
    _camDir.subVectors(this.currentTarget, this.currentPos);
  }
}
