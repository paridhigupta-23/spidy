import * as THREE from 'three';
import { createContactShadowTexture, createSuitWebTexture } from './textures.ts';
import type { PlayerActionMode, SuitPalette } from './types.ts';

export interface SpideyRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  rightHandTip: THREE.Object3D;
  shadowPlane: THREE.Mesh;
  applySuitPalette: (palette: SuitPalette) => void;
  dispose: () => void;
}

const DEFAULT_PALETTE: SuitPalette = {
  primary: '#dc2638',
  secondary: '#1d4ed8',
  accent: '#0b101d',
  lens: '#f8fafc',
};

export function createSpideyRig(initialPalette: SuitPalette = DEFAULT_PALETTE): SpideyRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  // Heroic scale (~2.15m tall) so Spidey reads crisply in third-person city canyons
  bodyPivot.scale.setScalar(1.22);
  root.add(bodyPivot);

  let webTexture = createSuitWebTexture(initialPalette.primary, initialPalette.accent);

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: webTexture,
    roughness: 0.42,
    metalness: 0.14,
    clearcoat: 0.25,
    clearcoatRoughness: 0.45,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialPalette.secondary),
    roughness: 0.68,
    metalness: 0.16,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialPalette.accent),
    roughness: 0.28,
    metalness: 0.6,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialPalette.lens),
    emissive: new THREE.Color(initialPalette.lens),
    emissiveIntensity: 0.42,
    roughness: 0.12,
    metalness: 0.2,
  });
  const backEmblemMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialPalette.primary),
    emissive: new THREE.Color(initialPalette.primary),
    emissiveIntensity: 0.18,
    roughness: 0.35,
    metalness: 0.25,
  });

  // Ground contact shadow plane
  const shadowTexture = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(2.0, 2.0);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    opacity: 0.62,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  // Athletic Pelvis & V-Belt (feet rest cleanly at y = 0)
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.21, 0.25), secondaryMat);
  pelvis.position.set(0, 0.96, 0);
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  const beltCenter = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.09, 0.27), primaryMat);
  beltCenter.position.set(0, 1.06, 0);
  beltCenter.castShadow = true;
  bodyPivot.add(beltCenter);

  // Torso group
  const torso = new THREE.Group();
  torso.position.set(0, 1.09, 0);
  bodyPivot.add(torso);

  // Lower abdomen taper
  const abs = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.19, 0.24, 10), primaryMat);
  abs.scale.set(1.04, 1, 0.68);
  abs.position.set(0, 0.12, 0);
  abs.castShadow = true;
  torso.add(abs);

  // Broad heroic V-taper upper chest
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.22, 0.36, 10), primaryMat);
  chest.scale.set(1.08, 1, 0.72);
  chest.position.set(0, 0.38, 0);
  chest.castShadow = true;
  torso.add(chest);

  // Side cobalt athletic rib panels + lower back panel
  const leftRib = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.38, 0.25), secondaryMat);
  leftRib.position.set(-0.24, 0.24, 0);
  torso.add(leftRib);
  const rightRib = leftRib.clone();
  rightRib.position.x = 0.24;
  torso.add(rightRib);

  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.06), secondaryMat);
  backPlate.position.set(0, 0.32, -0.18);
  torso.add(backPlate);

  // Sculpted Chest Spider Emblem (body + 4 angled legs)
  const chestSpider = new THREE.Group();
  chestSpider.position.set(0, 0.39, 0.225);
  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), accentMat);
  chestCore.scale.set(0.75, 1.25, 0.35);
  chestSpider.add(chestCore);
  for (const side of [-1, 1]) {
    const upperLeg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.015), accentMat);
    upperLeg.position.set(side * 0.065, 0.04, 0);
    upperLeg.rotation.z = side * 0.45;
    const lowerLeg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.015), accentMat);
    lowerLeg.position.set(side * 0.065, -0.04, 0);
    lowerLeg.rotation.z = -side * 0.45;
    chestSpider.add(upperLeg, lowerLeg);
  }
  torso.add(chestSpider);

  // Bold Iconic Back Spider Emblem (reads vividly in third-person chase view!)
  const backSpider = new THREE.Group();
  backSpider.position.set(0, 0.35, -0.215);
  const backCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), backEmblemMat);
  backCore.scale.set(0.95, 1.15, 0.3);
  backSpider.add(backCore);
  for (const side of [-1, 1]) {
    for (const row of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.02, 0.015), backEmblemMat);
      leg.position.set(side * 0.085, row * 0.045, 0);
      leg.rotation.z = side * row * 0.42;
      backSpider.add(leg);
    }
  }
  torso.add(backSpider);

  // Neck & Sculpted Mask Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.12, 10), primaryMat);
  neck.position.set(0, 0.59, 0);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.68, 0);
  torso.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.185, 18, 16), primaryMat);
  cranium.scale.set(0.92, 1.1, 1.0);
  cranium.position.set(0, 0.11, 0);
  cranium.castShadow = true;
  head.add(cranium);

  // Expressive wide-angled Spider-Man lenses with thick dark frames
  const makeEye = (side: -1 | 1) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.072, 0.125, 0.155);
    eyeGroup.rotation.y = side * 0.32;
    eyeGroup.rotation.z = side * 0.28;

    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.068, 0.022), accentMat);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.046, 0.028), lensMat);
    lens.position.z = 0.004;
    eyeGroup.add(rim, lens);
    return eyeGroup;
  };
  head.add(makeEye(-1), makeEye(1));

  // Articulated Arms with shoulder red stripes, cobalt biceps, red gloves & web-shooters
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.35, 0.48, 0);
    torso.add(shoulder);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.108, 12, 10), primaryMat);
    deltoid.castShadow = true;
    shoulder.add(deltoid);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.22, 6, 10), secondaryMat);
    upperArm.position.set(0, -0.17, 0);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const shoulderStripe = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.085), primaryMat);
    shoulderStripe.position.set(side * 0.048, -0.15, 0);
    shoulder.add(shoulderStripe);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.34, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.22, 6, 10), primaryMat);
    forearm.position.set(0, -0.15, 0);
    forearm.castShadow = true;
    elbow.add(forearm);

    const shooterCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.068, 0.065, 10), accentMat);
    shooterCuff.position.set(0, -0.24, 0);
    elbow.add(shooterCuff);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.11, 0.085), primaryMat);
    hand.position.set(0, -0.32, 0.01);
    elbow.add(hand);

    const handTip = new THREE.Object3D();
    handTip.position.set(0, -0.36, 0.05);
    elbow.add(handTip);

    return { shoulder, elbow, handTip };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Articulated Legs with defined thighs, shins, and classic red Spider-Man boots
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.135, 0.91, 0);
    bodyPivot.add(hip);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.102, 0.29, 6, 12), secondaryMat);
    thigh.position.set(0, -0.21, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.43, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.28, 6, 12), primaryMat);
    shin.position.set(0, -0.21, 0);
    shin.castShadow = true;
    knee.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.11, 0.28), primaryMat);
    boot.position.set(0, -0.42, 0.055);
    boot.castShadow = true;
    knee.add(boot);

    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  const applySuitPalette = (palette: SuitPalette) => {
    const nextTex = createSuitWebTexture(palette.primary, palette.accent);
    primaryMat.map = nextTex;
    primaryMat.needsUpdate = true;
    webTexture.dispose();
    webTexture = nextTex;

    secondaryMat.color.set(palette.secondary);
    accentMat.color.set(palette.accent);
    lensMat.color.set(palette.lens);
    lensMat.emissive.set(palette.lens);
    backEmblemMat.color.set(palette.primary);
    backEmblemMat.emissive.set(palette.primary);
  };

  const dispose = () => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    primaryMat.dispose();
    secondaryMat.dispose();
    accentMat.dispose();
    lensMat.dispose();
    backEmblemMat.dispose();
    shadowMat.dispose();
    webTexture.dispose();
    shadowTexture.dispose();
  };

  return {
    root,
    bodyPivot,
    torso,
    head,
    leftShoulder: leftArm.shoulder,
    rightShoulder: rightArm.shoulder,
    leftElbow: leftArm.elbow,
    rightElbow: rightArm.elbow,
    leftHip: leftLeg.hip,
    rightHip: rightLeg.hip,
    leftKnee: leftLeg.knee,
    rightKnee: rightLeg.knee,
    rightHandTip: rightArm.handTip,
    shadowPlane,
    applySuitPalette,
    dispose,
  };
}

export interface AnimationContext {
  mode: PlayerActionMode;
  elapsed: number;
  speedRatio: number;
  verticalVel: number;
  turnBank: number;
  attackTimer: number;
  comboStep: number;
  landTimer: number;
  altitudeAboveSurface: number;
  dt: number;
}

export function updateSpideyAnimation(rig: SpideyRig, ctx: AnimationContext) {
  const {
    mode,
    elapsed,
    speedRatio,
    verticalVel,
    turnBank,
    attackTimer,
    comboStep,
    landTimer,
    altitudeAboveSurface,
    dt,
  } = ctx;
  const damp = (curr: number, target: number, rate = 13) =>
    THREE.MathUtils.damp(curr, target, rate, dt);

  // Contact shadow grounding
  const shadowScale = THREE.MathUtils.clamp(1.1 - altitudeAboveSurface * 0.032, 0.35, 1.1);
  rig.shadowPlane.scale.setScalar(shadowScale);
  rig.shadowPlane.position.y = Math.max(-altitudeAboveSurface + 0.04, -22);
  (rig.shadowPlane.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(
    0.64 - altitudeAboveSurface * 0.04,
    0,
    0.64
  );

  // Dynamic banking into turns & swings
  rig.bodyPivot.rotation.z = damp(rig.bodyPivot.rotation.z, turnBank, 9);

  // Landing impact crouch compression
  const landCrouch = landTimer > 0 ? Math.sin((landTimer / 0.24) * Math.PI) : 0;

  if (mode === 'swing') {
    const pitchFromVel = THREE.MathUtils.clamp(0.45 - verticalVel * 0.025, 0.12, 0.85);
    const sway = Math.sin(elapsed * 5.2) * 0.12;
    rig.bodyPivot.position.y = damp(rig.bodyPivot.position.y, 0.05, 10);
    rig.bodyPivot.rotation.x = damp(rig.bodyPivot.rotation.x, pitchFromVel, 10);
    rig.torso.rotation.x = damp(rig.torso.rotation.x, 0.2, 10);
    rig.torso.rotation.y = damp(rig.torso.rotation.y, -0.18, 10);
    rig.head.rotation.x = damp(rig.head.rotation.x, -0.35, 12);

    // Web-shooting right arm locked skyward toward web line
    rig.rightShoulder.rotation.x = damp(rig.rightShoulder.rotation.x, -3.0, 18);
    rig.rightShoulder.rotation.z = damp(rig.rightShoulder.rotation.z, -0.12, 14);
    rig.rightElbow.rotation.x = damp(rig.rightElbow.rotation.x, -0.1, 14);

    // Trailing balance left arm
    rig.leftShoulder.rotation.x = damp(rig.leftShoulder.rotation.x, 0.72 + sway, 10);
    rig.leftShoulder.rotation.z = damp(rig.leftShoulder.rotation.z, 0.65, 10);
    rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, -0.75, 10);

    // Iconic tucked Spider-Man swing legs (one higher, one trailing)
    rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, -1.15, 11);
    rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, 1.75, 11);
    rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, -0.45, 11);
    rig.rightKnee.rotation.x = damp(rig.rightKnee.rotation.x, 1.2, 11);
    return;
  }

  rig.head.rotation.x = damp(rig.head.rotation.x, 0, 12);

  if (mode === 'climb') {
    const cycle = elapsed * 9.0;
    rig.bodyPivot.position.y = damp(rig.bodyPivot.position.y, 0, 12);
    rig.bodyPivot.rotation.x = damp(rig.bodyPivot.rotation.x, 0.14, 12);
    rig.torso.rotation.x = damp(rig.torso.rotation.x, 0.08, 12);
    rig.torso.rotation.y = damp(rig.torso.rotation.y, Math.sin(cycle) * 0.12, 14);
    rig.leftShoulder.rotation.x = damp(rig.leftShoulder.rotation.x, -2.15 + Math.sin(cycle) * 0.6, 15);
    rig.rightShoulder.rotation.x = damp(rig.rightShoulder.rotation.x, -2.15 - Math.sin(cycle) * 0.6, 15);
    rig.leftShoulder.rotation.z = damp(rig.leftShoulder.rotation.z, 0.4, 12);
    rig.rightShoulder.rotation.z = damp(rig.rightShoulder.rotation.z, -0.4, 12);
    rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, -0.85, 12);
    rig.rightElbow.rotation.x = damp(rig.rightElbow.rotation.x, -0.85, 12);
    rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, -0.65 - Math.sin(cycle) * 0.5, 15);
    rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, -0.65 + Math.sin(cycle) * 0.5, 15);
    rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, 1.2, 14);
    rig.rightKnee.rotation.x = damp(rig.rightKnee.rotation.x, 1.2, 14);
    return;
  }

  if (mode === 'dash') {
    rig.bodyPivot.position.y = damp(rig.bodyPivot.position.y, 0.12, 16);
    rig.bodyPivot.rotation.x = damp(rig.bodyPivot.rotation.x, 0.78, 18);
    rig.torso.rotation.x = damp(rig.torso.rotation.x, 0.25, 18);
    rig.torso.rotation.y = damp(rig.torso.rotation.y, 0, 14);
    rig.leftShoulder.rotation.x = damp(rig.leftShoulder.rotation.x, -2.7, 18);
    rig.rightShoulder.rotation.x = damp(rig.rightShoulder.rotation.x, -2.7, 18);
    rig.leftShoulder.rotation.z = damp(rig.leftShoulder.rotation.z, 0.14, 14);
    rig.rightShoulder.rotation.z = damp(rig.rightShoulder.rotation.z, -0.14, 14);
    rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, -0.2, 14);
    rig.rightElbow.rotation.x = damp(rig.rightElbow.rotation.x, -0.2, 14);
    rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, 0.55, 14);
    rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, -0.45, 14);
    rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, 0.5, 14);
    rig.rightKnee.rotation.x = damp(rig.rightKnee.rotation.x, 1.1, 14);
    return;
  }

  if (mode === 'combat') {
    const strike = attackTimer > 0 ? Math.sin((1 - attackTimer / 0.34) * Math.PI) : 0;
    const isKickCombo = comboStep % 2 === 1 && attackTimer > 0;
    rig.bodyPivot.position.y = damp(rig.bodyPivot.position.y, -0.06, 14);
    rig.bodyPivot.rotation.x = damp(rig.bodyPivot.rotation.x, isKickCombo ? -0.12 : 0.16, 16);
    rig.torso.rotation.x = damp(rig.torso.rotation.x, 0.12, 14);
    rig.torso.rotation.y = damp(
      rig.torso.rotation.y,
      isKickCombo ? strike * 0.75 : strike * -0.72 + 0.22,
      22
    );

    // Punch or guard arms
    rig.rightShoulder.rotation.x = damp(
      rig.rightShoulder.rotation.x,
      isKickCombo ? -0.9 : -1.25 - strike * 0.8,
      22
    );
    rig.rightShoulder.rotation.z = damp(rig.rightShoulder.rotation.z, -0.25, 14);
    rig.rightElbow.rotation.x = damp(
      rig.rightElbow.rotation.x,
      isKickCombo ? -1.4 : -1.45 + strike * 1.35,
      22
    );

    rig.leftShoulder.rotation.x = damp(rig.leftShoulder.rotation.x, -1.2, 16);
    rig.leftShoulder.rotation.z = damp(rig.leftShoulder.rotation.z, 0.36, 14);
    rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, -1.55, 16);

    // Kick leg vs fighting stance
    rig.rightHip.rotation.x = damp(
      rig.rightHip.rotation.x,
      isKickCombo ? -1.45 * strike + 0.15 : 0.28,
      22
    );
    rig.rightKnee.rotation.x = damp(
      rig.rightKnee.rotation.x,
      isKickCombo ? 0.25 : 0.55,
      22
    );
    rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, -0.45, 14);
    rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, 0.65, 14);
    return;
  }

  rig.torso.rotation.y = damp(rig.torso.rotation.y, 0, 12);

  if (mode === 'jump') {
    const rising = verticalVel > 1.5;
    rig.bodyPivot.position.y = damp(rig.bodyPivot.position.y, 0, 12);
    rig.bodyPivot.rotation.x = damp(rig.bodyPivot.rotation.x, rising ? 0.16 : 0.34, 10);
    rig.torso.rotation.x = damp(rig.torso.rotation.x, rising ? 0.12 : 0.2, 10);
    rig.leftShoulder.rotation.x = damp(rig.leftShoulder.rotation.x, rising ? -1.15 : -0.45, 10);
    rig.rightShoulder.rotation.x = damp(rig.rightShoulder.rotation.x, rising ? -1.55 : -0.55, 10);
    rig.leftShoulder.rotation.z = damp(rig.leftShoulder.rotation.z, rising ? 0.48 : 0.82, 10);
    rig.rightShoulder.rotation.z = damp(rig.rightShoulder.rotation.z, rising ? -0.48 : -0.82, 10);
    rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, -0.95, 10);
    rig.rightElbow.rotation.x = damp(rig.rightElbow.rotation.x, -0.85, 10);
    rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, rising ? -1.05 : -0.6, 10);
    rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, rising ? -0.4 : -0.2, 10);
    rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, rising ? 1.65 : 1.05, 10);
    rig.rightKnee.rotation.x = damp(rig.rightKnee.rotation.x, rising ? 1.15 : 0.75, 10);
    return;
  }

  if (mode === 'run') {
    const stride = elapsed * (9.5 + speedRatio * 5.8);
    const amp = 0.62 + speedRatio * 0.42;
    rig.bodyPivot.rotation.x = damp(rig.bodyPivot.rotation.x, 0.22 + speedRatio * 0.14 + landCrouch * 0.25, 14);
    rig.bodyPivot.position.y = damp(
      rig.bodyPivot.position.y,
      Math.abs(Math.sin(stride)) * 0.1 - landCrouch * 0.28,
      18
    );
    rig.torso.rotation.x = damp(rig.torso.rotation.x, 0.12, 14);
    rig.torso.rotation.y = Math.sin(stride) * 0.14;
    rig.leftHip.rotation.x = Math.sin(stride) * amp;
    rig.rightHip.rotation.x = -Math.sin(stride) * amp;
    rig.leftKnee.rotation.x = Math.max(0.12, -Math.cos(stride) * amp * 1.25);
    rig.rightKnee.rotation.x = Math.max(0.12, Math.cos(stride) * amp * 1.25);
    rig.leftShoulder.rotation.x = -Math.sin(stride) * amp * 1.05;
    rig.rightShoulder.rotation.x = Math.sin(stride) * amp * 1.05;
    rig.leftShoulder.rotation.z = damp(rig.leftShoulder.rotation.z, 0.18, 12);
    rig.rightShoulder.rotation.z = damp(rig.rightShoulder.rotation.z, -0.18, 12);
    rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, -1.2, 12);
    rig.rightElbow.rotation.x = damp(rig.rightElbow.rotation.x, -1.2, 12);
    return;
  }

  // Idle heroic crouched stance (with three-point landing recovery!)
  const breath = Math.sin(elapsed * 2.5) * 0.035;
  rig.bodyPivot.rotation.x = damp(rig.bodyPivot.rotation.x, 0.08 + landCrouch * 0.42, 12);
  rig.bodyPivot.position.y = damp(
    rig.bodyPivot.position.y,
    -0.04 + breath * 0.5 - landCrouch * 0.36,
    14
  );
  rig.torso.rotation.x = damp(rig.torso.rotation.x, 0.08 + breath + landCrouch * 0.25, 12);
  rig.head.rotation.y = Math.sin(elapsed * 0.85) * 0.12;
  rig.leftShoulder.rotation.x = damp(rig.leftShoulder.rotation.x, -0.22 - landCrouch * 0.5, 12);
  rig.rightShoulder.rotation.x = damp(rig.rightShoulder.rotation.x, -0.22 + landCrouch * 0.4, 12);
  rig.leftShoulder.rotation.z = damp(rig.leftShoulder.rotation.z, 0.22, 12);
  rig.rightShoulder.rotation.z = damp(rig.rightShoulder.rotation.z, -0.22, 12);
  rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, -0.58, 12);
  rig.rightElbow.rotation.x = damp(rig.rightElbow.rotation.x, -0.58, 12);
  rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, -0.18 - landCrouch * 0.75, 12);
  rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, 0.14 - landCrouch * 0.4, 12);
  rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, 0.34 + landCrouch * 1.1, 12);
  rig.rightKnee.rotation.x = damp(rig.rightKnee.rotation.x, 0.28 + landCrouch * 0.9, 12);
}
