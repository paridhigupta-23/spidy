import * as THREE from 'three';
import type { BuildingBox } from './types.ts';

export interface CollectibleCoin {
  id: number;
  mesh: THREE.Group;
  baseY: number;
  collected: boolean;
  respawnTimer: number;
}

export interface EnemyDrone {
  id: number;
  mesh: THREE.Group;
  homePos: THREE.Vector3;
  position: THREE.Vector3;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  patrolPhase: number;
  hitFlashTimer: number;
  attackCooldown: number;
  coreMat: THREE.MeshStandardMaterial;
}

export interface WorldEntities {
  group: THREE.Group;
  coins: CollectibleCoin[];
  drones: EnemyDrone[];
  update: (
    elapsed: number,
    dt: number,
    playerPos: THREE.Vector3,
    isAttacking: boolean,
    isCombatStance: boolean,
    onCollectCoin: () => void,
    onDefeatEnemy: () => void,
    onPlayerHit: (damage: number) => void
  ) => void;
  dispose: () => void;
}

export function createWorldEntities(buildings: BuildingBox[]): WorldEntities {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Web Coins (avenue trails, mid-air swing arcs, and skyscraper rooftops)
  const coinRimGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.14, 16);
  coinRimGeo.rotateX(Math.PI / 2);
  const coinCoreGeo = new THREE.OctahedronGeometry(0.26, 0);
  const coinMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.85,
  });
  const coinAccentMat = new THREE.MeshStandardMaterial({
    color: 0xdc2638,
    emissive: 0x991b1b,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.4,
  });
  geometries.push(coinRimGeo, coinCoreGeo);
  materials.push(coinMat, coinAccentMat);

  const coinPositions: Array<[number, number, number]> = [
    // Avenue & plaza starter coins
    [0, 1.5, -10],
    [0, 1.5, -24],
    [0, 1.5, 22],
    [-16, 1.5, 0],
    [16, 1.5, 0],
    [-34, 1.5, 0],
    [34, 1.5, 0],
    // Mid-air web-swing arc coins
    [-10, 12, -16],
    [10, 14, -16],
    [0, 16, -34],
    [-12, 11, 16],
    [12, 13, 16],
  ];

  // Add rooftop coins on 6 inner towers
  buildings.slice(0, 6).forEach((b) => {
    coinPositions.push([b.x, b.height + 1.5, b.z]);
  });

  const coins: CollectibleCoin[] = coinPositions.map(([x, y, z], idx) => {
    const cGroup = new THREE.Group();
    cGroup.position.set(x, y, z);
    const rim = new THREE.Mesh(coinRimGeo, coinMat);
    const core = new THREE.Mesh(coinCoreGeo, coinAccentMat);
    cGroup.add(rim, core);
    group.add(cGroup);
    return { id: idx, mesh: cGroup, baseY: y, collected: false, respawnTimer: 0 };
  });

  // 2. Rogue Security Patrol Drones (composite 6-part mechanical 3D enemies)
  const hullGeo = new THREE.OctahedronGeometry(0.85, 1);
  const ringGeo = new THREE.TorusGeometry(1.12, 0.11, 8, 20);
  const thrusterGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.42, 8);
  const eyeGeo = new THREE.SphereGeometry(0.32, 12, 12);
  geometries.push(hullGeo, ringGeo, thrusterGeo, eyeGeo);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.3,
    metalness: 0.78,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.4,
    metalness: 0.65,
  });
  materials.push(hullMat, ringMat);

  const droneHomes: Array<[number, number, number]> = [
    [0, 2.4, -18],
    [-20, 2.4, 2],
    [20, 2.4, -2],
    [2, 2.4, 26],
    [-24, 29.8, -24], // Rooftop drone
  ];

  const drones: EnemyDrone[] = droneHomes.map(([x, y, z], idx) => {
    const dGroup = new THREE.Group();
    dGroup.position.set(x, y, z);

    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 1.4,
      roughness: 0.15,
      metalness: 0.2,
    });
    materials.push(coreMat);

    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.scale.set(1.0, 0.72, 1.0);
    hull.castShadow = true;

    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;

    const eye = new THREE.Mesh(eyeGeo, coreMat);
    eye.position.set(0, 0, 0.68);

    const tLeft = new THREE.Mesh(thrusterGeo, ringMat);
    tLeft.position.set(-1.1, 0.05, 0);
    const tRight = new THREE.Mesh(thrusterGeo, ringMat);
    tRight.position.set(1.1, 0.05, 0);

    dGroup.add(hull, ring, eye, tLeft, tRight);
    group.add(dGroup);

    return {
      id: idx,
      mesh: dGroup,
      homePos: new THREE.Vector3(x, y, z),
      position: new THREE.Vector3(x, y, z),
      hp: 2,
      maxHp: 2,
      alive: true,
      respawnTimer: 0,
      patrolPhase: idx * 1.4,
      hitFlashTimer: 0,
      attackCooldown: 1.2,
      coreMat,
    };
  });

  const update = (
    elapsed: number,
    dt: number,
    playerPos: THREE.Vector3,
    isAttacking: boolean,
    isCombatStance: boolean,
    onCollectCoin: () => void,
    onDefeatEnemy: () => void,
    onPlayerHit: (damage: number) => void
  ) => {
    // Update Web Coins
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      if (c.collected) {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) {
          c.collected = false;
          c.mesh.visible = true;
        }
        continue;
      }
      c.mesh.rotation.y = elapsed * 2.4 + c.id * 0.5;
      c.mesh.position.y = c.baseY + Math.sin(elapsed * 3.1 + c.id) * 0.28;

      const dx = playerPos.x - c.mesh.position.x;
      const dy = playerPos.y + 1.0 - c.mesh.position.y;
      const dz = playerPos.z - c.mesh.position.z;
      if (dx * dx + dy * dy + dz * dz < 2.3 * 2.3) {
        c.collected = true;
        c.mesh.visible = false;
        c.respawnTimer = 28;
        onCollectCoin();
      }
    }

    // Update Patrol Drones
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      if (!d.alive) {
        d.respawnTimer -= dt;
        if (d.respawnTimer <= 0) {
          d.alive = true;
          d.hp = d.maxHp;
          d.position.copy(d.homePos);
          d.mesh.position.copy(d.position);
          d.mesh.visible = true;
          d.coreMat.emissive.setHex(0xdc2626);
        }
        continue;
      }

      if (d.hitFlashTimer > 0) {
        d.hitFlashTimer -= dt;
        d.coreMat.emissive.setHex(d.hitFlashTimer > 0 ? 0xfbbf24 : 0xdc2626);
      }
      if (d.attackCooldown > 0) {
        d.attackCooldown -= dt;
      }

      const distToPlayer = d.position.distanceTo(playerPos);
      if (distToPlayer < 18 && Math.abs(playerPos.y - d.homePos.y) < 10) {
        // Track toward player while holding hover altitude
        const chaseSpeed = 4.6;
        const dirX = playerPos.x - d.position.x;
        const dirZ = playerPos.z - d.position.z;
        const horiz = Math.hypot(dirX, dirZ) || 1;
        if (horiz > 2.3) {
          d.position.x += (dirX / horiz) * chaseSpeed * dt;
          d.position.z += (dirZ / horiz) * chaseSpeed * dt;
        }
        d.mesh.lookAt(playerPos.x, d.position.y, playerPos.z);
      } else {
        // Orbit around patrol post
        const angle = elapsed * 0.75 + d.patrolPhase;
        d.position.x = d.homePos.x + Math.cos(angle) * 5.2;
        d.position.z = d.homePos.z + Math.sin(angle) * 5.2;
        d.mesh.rotation.y = -angle;
      }

      d.position.y = d.homePos.y + Math.sin(elapsed * 2.8 + d.patrolPhase) * 0.35;
      d.mesh.position.copy(d.position);

      // Combat hit detection (player striking nearby drone)
      const combatRange = 4.4;
      if (isAttacking && d.hitFlashTimer <= 0 && distToPlayer < combatRange) {
        d.hp -= 1;
        d.hitFlashTimer = 0.36;
        // Knock drone back
        const pushX = d.position.x - playerPos.x;
        const pushZ = d.position.z - playerPos.z;
        const len = Math.hypot(pushX, pushZ) || 1;
        d.position.x += (pushX / len) * 2.8;
        d.position.z += (pushZ / len) * 2.8;

        if (d.hp <= 0) {
          d.alive = false;
          d.mesh.visible = false;
          d.respawnTimer = 22;
          onDefeatEnemy();
        }
      }

      // Drone shock pulse against player if very close
      if (distToPlayer < 2.25 && d.attackCooldown <= 0) {
        d.attackCooldown = 2.0;
        const dmg = isCombatStance ? 4 : 10; // Combat stance blocks 60% damage
        onPlayerHit(dmg);
      }
    }
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return { group, coins, drones, update, dispose };
}
