import mongoose, { Schema } from 'mongoose';
import type { RoomTheme } from '../data/catalog.ts';

export interface PetProfileState {
  hunger: number; // Maps to original "food" stat (0-100)
  energy: number;
  happiness: number; // Maps to original "mood" stat (0-100)
  affection: number;
  personality: 'Playful' | 'Heroic' | 'Chill' | 'Focused';
  lastInteraction: number;
}

export interface PlayerProgressStats {
  xp: number;
  level: number;
  totalSwings: number;
  totalEnemiesDefeated: number;
  totalCoinsCollected: number;
  rooftopsReached: number;
  petCareCount: number;
  runsCompleted: number;
}

export interface PlayerProfile {
  id: string;
  username: string;
  displayName: string;
  coins: number;
  ownedItems: string[];
  activeRoom: RoomTheme;
  activeSuit: string;
  pet: PetProfileState;
  stats: PlayerProgressStats;
  claimedMissions: string[];
  claimedAchievements: string[];
  createdAt: string;
  updatedAt: string;
}

export interface StoredUserRecord {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  profile: PlayerProfile;
}

export function createDefaultProfile(id: string, username: string, displayName?: string): PlayerProfile {
  const now = new Date().toISOString();
  return {
    id,
    username,
    displayName: displayName || username,
    coins: 120,
    ownedItems: ['poster', 'suit-classic'],
    activeRoom: 'classic',
    activeSuit: 'suit-classic',
    pet: {
      hunger: 78,
      energy: 86,
      happiness: 92,
      affection: 35,
      personality: 'Heroic',
      lastInteraction: Date.now(),
    },
    stats: {
      xp: 0,
      level: 1,
      totalSwings: 0,
      totalEnemiesDefeated: 0,
      totalCoinsCollected: 0,
      rooftopsReached: 0,
      petCareCount: 0,
      runsCompleted: 0,
    },
    claimedMissions: [],
    claimedAchievements: [],
    createdAt: now,
    updatedAt: now,
  };
}

const UserSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayName: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    profile: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

export const UserModel = mongoose.models.SpidyUser || mongoose.model('SpidyUser', UserSchema);
