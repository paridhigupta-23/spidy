export interface SuitPalette {
  primary: string;
  secondary: string;
  accent: string;
  lens: string;
}

export interface BuildingBox {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PlayerInputState {
  moveX: number; // -1 (left) to +1 (right)
  moveZ: number; // -1 (backward) to +1 (forward)
  jumpPressed: boolean;
  webHeld: boolean;
  webTrigger: boolean;
  dashLeft: boolean;
  dashRight: boolean;
  dashForward: boolean;
  attackTrigger: boolean;
  combatStance: boolean;
  stopAll: boolean;
  cameraYawDelta: number;
}

export type PlayerActionMode =
  | 'idle'
  | 'run'
  | 'jump'
  | 'swing'
  | 'climb'
  | 'dash'
  | 'combat';

export interface GameHudSnapshot {
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  speed: number;
  altitude: number;
  mode: PlayerActionMode;
  isWebAttached: boolean;
  isCombatStance: boolean;
  sessionCoins: number;
  sessionSwings: number;
  sessionEnemiesDefeated: number;
  sessionRooftopsVisited: number;
  activeEnemiesCount: number;
  nearbyCoinsCount: number;
  notification: string | null;
}

export interface GameplayRewardDelta {
  coinsDelta: number;
  swingsDelta: number;
  enemiesDelta: number;
  rooftopsDelta: number;
}
