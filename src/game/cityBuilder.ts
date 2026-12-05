import * as THREE from 'three';
import {
  createBuildingFacadeTexture,
  createRoadTexture,
  createSkyGradientTexture,
} from './textures.ts';
import type { BuildingBox } from './types.ts';

export interface CityBuildResult {
  group: THREE.Group;
  buildings: BuildingBox[];
  rooftopBeacons: THREE.Mesh[];
  dispose: () => void;
}

interface BuildingSpec {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  style: 0 | 1 | 2;
  hasWaterTower?: boolean;
  hasSpire?: boolean;
  hasHelipad?: boolean;
  hasSetback?: boolean;
  hasSign?: boolean;
}

const CITY_BUILDINGS: BuildingSpec[] = [
  // Inner Midtown Ring (wide unobstructed avenues along X=0 and Z=0)
  { id: 'midtown-nw-1', x: -24, z: -24, w: 15, d: 15, h: 30, style: 0, hasWaterTower: true, hasSign: true },
  { id: 'midtown-ne-1', x: 24, z: -24, w: 16, d: 15, h: 38, style: 1, hasSpire: true, hasSetback: true },
  { id: 'midtown-sw-1', x: -24, z: 24, w: 15, d: 16, h: 26, style: 2, hasWaterTower: true },
  { id: 'midtown-se-1', x: 24, z: 24, w: 15, d: 15, h: 34, style: 0, hasHelipad: true },

  // North Avenue Towers (framing dramatic skyline vista right ahead of player spawn)
  { id: 'north-w', x: -54, z: -26, w: 18, d: 16, h: 44, style: 1, hasSpire: true, hasSetback: true },
  { id: 'north-c', x: 0, z: -52, w: 22, d: 16, h: 54, style: 0, hasSpire: true, hasSetback: true, hasSign: true },
  { id: 'north-e', x: 54, z: -26, w: 16, d: 18, h: 36, style: 2, hasWaterTower: true },

  // South Avenue Towers
  { id: 'south-w', x: -54, z: 26, w: 16, d: 18, h: 32, style: 2 },
  { id: 'south-c', x: 0, z: 52, w: 22, d: 16, h: 40, style: 1, hasHelipad: true },
  { id: 'south-e', x: 54, z: 26, w: 18, d: 16, h: 46, style: 0, hasWaterTower: true, hasSetback: true },

  // East & West Skyscrapers
  { id: 'west-mid', x: -52, z: 0, w: 16, d: 16, h: 37, style: 0, hasWaterTower: true, hasSign: true },
  { id: 'east-mid', x: 52, z: 0, w: 16, d: 18, h: 42, style: 1, hasSpire: true },

  // Outer Corner High-Rises
  { id: 'corner-nw', x: -56, z: -56, w: 20, d: 20, h: 56, style: 1, hasSpire: true, hasSetback: true },
  { id: 'corner-ne', x: 56, z: -56, w: 18, d: 20, h: 48, style: 0, hasHelipad: true },
  { id: 'corner-sw', x: -56, z: 56, w: 20, d: 18, h: 40, style: 2, hasWaterTower: true },
  { id: 'corner-se', x: 56, z: 56, w: 20, d: 20, h: 58, style: 1, hasSpire: true, hasSetback: true },
];

export function buildMidtownCity(maxAnisotropy: number): CityBuildResult {
  const group = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const buildings: BuildingBox[] = [];
  const rooftopBeacons: THREE.Mesh[] = [];

  // 1. Cinematic Twilight-Night Sky Dome
  const skyTex = createSkyGradientTexture();
  textures.push(skyTex);
  const skyGeo = new THREE.SphereGeometry(235, 24, 16);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  geometries.push(skyGeo);
  materials.push(skyMat);
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // Subtle high-altitude starfield points
  const starCount = 260;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = ((i * 73.13) % 360) * (Math.PI / 180);
    const phi = 0.15 + ((i * 31.7) % 100) / 100 * 0.95;
    const r = 210;
    starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPos[i * 3 + 1] = Math.cos(phi) * r + 25;
    starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xcbd5e1,
    size: 1.15,
    transparent: true,
    opacity: 0.65,
    fog: false,
  });
  geometries.push(starGeo);
  materials.push(starMat);
  group.add(new THREE.Points(starGeo, starMat));

  // 2. Damp Asphalt City Streets Ground
  const roadTex = createRoadTexture(maxAnisotropy);
  textures.push(roadTex);
  const groundGeo = new THREE.PlaneGeometry(440, 440);
  const groundMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    roughness: 0.72,
    metalness: 0.16,
  });
  geometries.push(groundGeo);
  materials.push(groundMat);

  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // 3. Clean Central Midtown Plaza (open sightlines, low curb profile)
  const plazaGeo = new THREE.CylinderGeometry(11.2, 11.8, 0.12, 32);
  const plazaMat = new THREE.MeshStandardMaterial({
    color: 0x1a2438,
    roughness: 0.76,
    metalness: 0.14,
  });
  geometries.push(plazaGeo);
  materials.push(plazaMat);
  const plaza = new THREE.Mesh(plazaGeo, plazaMat);
  plaza.position.set(0, 0.06, 0);
  plaza.receiveShadow = true;
  group.add(plaza);

  const plazaRingGeo = new THREE.RingGeometry(8.8, 9.25, 40);
  const plazaRingMat = new THREE.MeshStandardMaterial({
    color: 0xdc2638,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.35,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  geometries.push(plazaRingGeo);
  materials.push(plazaRingMat);
  const plazaRing = new THREE.Mesh(plazaRingGeo, plazaRingMat);
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.y = 0.135;
  group.add(plazaRing);

  // 4. Architectural Facade PBR Materials (dark moody glass, steel & stone)
  const facadeSpecs = [
    { base: '#141d2e', warm: '#f59e0b', cool: '#60a5fa', mullion: '#0d1424' },
    { base: '#111827', warm: '#fbbf24', cool: '#38bdf8', mullion: '#1f2937' },
    { base: '#1d2230', warm: '#f97316', cool: '#94a3b8', mullion: '#141824' },
  ];
  const facadeMats = facadeSpecs.map((s) => {
    const tex = createBuildingFacadeTexture(s.base, s.warm, s.cool, s.mullion, maxAnisotropy);
    textures.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      metalness: 0.38,
    });
    materials.push(mat);
    return mat;
  });

  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1d2638, roughness: 0.88, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.62 });
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x243044, roughness: 0.84, metalness: 0.06 });
  const woodTankMat = new THREE.MeshStandardMaterial({ color: 0x5c4230, roughness: 0.9, metalness: 0.04 });
  const aviationRedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.6,
  });
  const signTrimMat = new THREE.MeshStandardMaterial({
    color: 0xdc2638,
    emissive: 0x991b1b,
    emissiveIntensity: 0.65,
    roughness: 0.35,
  });
  const helipadMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0x78350f,
    emissiveIntensity: 0.3,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.4,
    side: THREE.DoubleSide,
  });
  materials.push(
    roofMat,
    trimMat,
    sidewalkMat,
    woodTankMat,
    aviationRedMat,
    signTrimMat,
    helipadMat,
    beaconMat
  );

  const hvacGeo = new THREE.BoxGeometry(2.8, 1.35, 2.3);
  const waterTankGeo = new THREE.CylinderGeometry(1.15, 1.25, 2.6, 12);
  const waterRoofGeo = new THREE.ConeGeometry(1.38, 0.95, 12);
  const spireGeo = new THREE.CylinderGeometry(0.1, 0.38, 9.0, 8);
  const spireTipGeo = new THREE.SphereGeometry(0.32, 8, 8);
  const beaconGeo = new THREE.RingGeometry(1.2, 1.75, 24);
  const heliRingGeo = new THREE.RingGeometry(2.6, 3.1, 28);
  geometries.push(hvacGeo, waterTankGeo, waterRoofGeo, spireGeo, spireTipGeo, beaconGeo, heliRingGeo);

  // 5. Build Each Multi-Part Midtown Skyscraper
  for (const spec of CITY_BUILDINGS) {
    const bGroup = new THREE.Group();
    bGroup.position.set(spec.x, 0, spec.z);

    // Sidewalk apron around base
    const walkGeo = new THREE.BoxGeometry(spec.w + 3.4, 0.16, spec.d + 3.4);
    geometries.push(walkGeo);
    const walk = new THREE.Mesh(walkGeo, sidewalkMat);
    walk.position.y = 0.08;
    walk.receiveShadow = true;
    bGroup.add(walk);

    // Ground stone podium
    const podiumGeo = new THREE.BoxGeometry(spec.w + 0.7, 3.8, spec.d + 0.7);
    geometries.push(podiumGeo);
    const podium = new THREE.Mesh(podiumGeo, trimMat);
    podium.position.y = 1.9;
    podium.receiveShadow = true;
    bGroup.add(podium);

    // Main shaft
    const shaftGeo = new THREE.BoxGeometry(spec.w, spec.h, spec.d);
    geometries.push(shaftGeo);
    const shaft = new THREE.Mesh(shaftGeo, facadeMats[spec.style]);
    shaft.position.y = spec.h * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    bGroup.add(shaft);

    // Architectural rooftop parapet & crown
    const deckGeo = new THREE.BoxGeometry(spec.w - 0.5, 0.3, spec.d - 0.5);
    geometries.push(deckGeo);
    const deck = new THREE.Mesh(deckGeo, roofMat);
    deck.position.y = spec.h + 0.15;
    deck.receiveShadow = true;
    bGroup.add(deck);

    const crownGeo = new THREE.BoxGeometry(spec.w + 0.45, 0.75, spec.d + 0.45);
    geometries.push(crownGeo);
    const crown = new THREE.Mesh(crownGeo, trimMat);
    crown.position.y = spec.h - 0.1;
    bGroup.add(crown);

    // Optional Art Deco setback penthouse
    if (spec.hasSetback) {
      const pentGeo = new THREE.BoxGeometry(spec.w * 0.54, 4.2, spec.d * 0.54);
      geometries.push(pentGeo);
      const pent = new THREE.Mesh(pentGeo, trimMat);
      pent.position.set(0, spec.h + 2.1, -spec.d * 0.12);
      pent.castShadow = true;
      bGroup.add(pent);
    }

    // Restrained crimson architectural accent bar on select landmark towers
    if (spec.hasSign) {
      const barGeo = new THREE.BoxGeometry(spec.w * 0.65, 0.36, 0.4);
      geometries.push(barGeo);
      const bar = new THREE.Mesh(barGeo, signTrimMat);
      bar.position.set(0, spec.h - 1.2, spec.d * 0.5 + 0.25);
      bGroup.add(bar);
    }

    // Mechanical HVAC box
    const hvac = new THREE.Mesh(hvacGeo, trimMat);
    hvac.position.set(-spec.w * 0.26, spec.h + 0.88, -spec.d * 0.24);
    hvac.castShadow = true;
    bGroup.add(hvac);

    if (spec.hasWaterTower) {
      const tank = new THREE.Mesh(waterTankGeo, woodTankMat);
      tank.position.set(spec.w * 0.26, spec.h + 2.5, spec.d * 0.24);
      const cone = new THREE.Mesh(waterRoofGeo, trimMat);
      cone.position.set(spec.w * 0.26, spec.h + 4.25, spec.d * 0.24);
      bGroup.add(tank, cone);
    }

    if (spec.hasSpire) {
      const spireY = spec.hasSetback ? spec.h + 8.6 : spec.h + 4.5;
      const spire = new THREE.Mesh(spireGeo, trimMat);
      spire.position.set(0, spireY, spec.hasSetback ? -spec.d * 0.12 : 0);
      const tip = new THREE.Mesh(spireTipGeo, aviationRedMat);
      tip.position.set(0, spireY + 4.7, spec.hasSetback ? -spec.d * 0.12 : 0);
      bGroup.add(spire, tip);
    }

    if (spec.hasHelipad) {
      const heli = new THREE.Mesh(heliRingGeo, helipadMat);
      heli.rotation.x = -Math.PI / 2;
      heli.position.set(0, spec.h + 0.33, 0);
      bGroup.add(heli);
    }

    // Rooftop recon beacon pad
    const beacon = new THREE.Mesh(beaconGeo, beaconMat.clone());
    beacon.rotation.x = -Math.PI / 2;
    beacon.position.set(0, spec.h + 0.35, spec.d * 0.22);
    beacon.userData = { buildingId: spec.id, visited: false };
    materials.push(beacon.material);
    bGroup.add(beacon);
    rooftopBeacons.push(beacon);

    group.add(bGroup);

    buildings.push({
      id: spec.id,
      x: spec.x,
      z: spec.z,
      width: spec.w,
      depth: spec.d,
      height: spec.h + 0.3,
      minX: spec.x - spec.w * 0.5,
      maxX: spec.x + spec.w * 0.5,
      minZ: spec.z - spec.d * 0.5,
      maxZ: spec.z + spec.d * 0.5,
    });
  }

  // 6. Avenue Streetlamps placed strictly at outer curbs (14.5m off-center -> wide unobstructed streets!)
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.13, 6.0, 8);
  const lampHeadGeo = new THREE.BoxGeometry(0.55, 0.18, 0.32);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.72 });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
  });
  geometries.push(poleGeo, lampHeadGeo);
  materials.push(poleMat, lampGlowMat);

  const lampCoords: Array<[number, number]> = [];
  for (let d = -68; d <= 68; d += 22) {
    if (Math.abs(d) < 16) continue;
    lampCoords.push([-14.6, d], [14.6, d], [d, -14.6], [d, 14.6]);
  }
  const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCoords.length);
  const headsInst = new THREE.InstancedMesh(lampHeadGeo, lampGlowMat, lampCoords.length);
  const dummy = new THREE.Object3D();
  lampCoords.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 3.0, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    polesInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 6.05, lz);
    dummy.updateMatrix();
    headsInst.setMatrixAt(i, dummy.matrix);
  });
  polesInst.computeBoundingSphere();
  headsInst.computeBoundingSphere();
  group.add(polesInst, headsInst);

  // 7. Curb-Parked City Cars (adds authentic urban scale without blocking the center lanes)
  const carBodyGeo = new THREE.BoxGeometry(1.9, 0.75, 4.1);
  const carCabinGeo = new THREE.BoxGeometry(1.55, 0.58, 2.0);
  const carMat = new THREE.MeshStandardMaterial({ color: 0x263248, roughness: 0.32, metalness: 0.65 });
  const carCabinMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.8 });
  geometries.push(carBodyGeo, carCabinGeo);
  materials.push(carMat, carCabinMat);

  const parkedCars: Array<[number, number, number]> = [
    [-11.8, -22, 0],
    [11.8, -28, Math.PI],
    [-11.8, 26, 0],
    [11.8, 22, Math.PI],
    [-26, -11.8, Math.PI / 2],
    [28, 11.8, -Math.PI / 2],
  ];
  const carBodies = new THREE.InstancedMesh(carBodyGeo, carMat, parkedCars.length);
  const carCabins = new THREE.InstancedMesh(carCabinGeo, carCabinMat, parkedCars.length);
  parkedCars.forEach(([cx, cz, ry], i) => {
    dummy.position.set(cx, 0.45, cz);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    carBodies.setMatrixAt(i, dummy.matrix);

    dummy.position.set(cx, 1.02, cz);
    dummy.updateMatrix();
    carCabins.setMatrixAt(i, dummy.matrix);
  });
  carBodies.computeBoundingSphere();
  carCabins.computeBoundingSphere();
  group.add(carBodies, carCabins);

  // 8. Distant Manhattan Horizon Skyline Silhouettes
  const skylineGeo = new THREE.BoxGeometry(1, 1, 1);
  const skylineMat = new THREE.MeshStandardMaterial({
    color: 0x0e172a,
    roughness: 0.72,
    metalness: 0.28,
  });
  geometries.push(skylineGeo);
  materials.push(skylineMat);
  const skylineCount = 52;
  const skylineInst = new THREE.InstancedMesh(skylineGeo, skylineMat, skylineCount);
  for (let i = 0; i < skylineCount; i++) {
    const angle = (i / skylineCount) * Math.PI * 2;
    const radius = 108 + (i % 4) * 18;
    const h = 34 + ((i * 23) % 58);
    const w = 14 + ((i * 7) % 14);
    dummy.position.set(Math.cos(angle) * radius, h * 0.5, Math.sin(angle) * radius);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    skylineInst.setMatrixAt(i, dummy.matrix);
  }
  skylineInst.computeBoundingSphere();
  group.add(skylineInst);

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return { group, buildings, rooftopBeacons, dispose };
}
