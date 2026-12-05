import type {
  AchievementDefinition,
  CatalogItem,
  MissionDefinition,
  RoomTheme,
} from '../../server/data/catalog.ts';
import type { PlayerProfile } from '../../server/models/User.ts';
import type { GameplayRewardDelta } from '../game/types.ts';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface CatalogResponse {
  items: CatalogItem[];
  missions: MissionDefinition[];
  achievements: AchievementDefinition[];
}

export const apiClient = {
  getCatalog: () => requestJson<CatalogResponse>('/api/catalog'),

  getHealth: () =>
    requestJson<{ ok: boolean; database: string; secretConfigured: boolean }>('/api/health'),

  register: (username: string, password: string, displayName: string) =>
    requestJson<{ token: string; profile: PlayerProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, displayName }),
    }),

  login: (username: string, password: string) =>
    requestJson<{ token: string; profile: PlayerProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  getProfile: (token: string) =>
    requestJson<{ profile: PlayerProfile }>('/api/profile', { method: 'GET' }, token),

  petAction: (token: string, action: 'feed' | 'rest' | 'play' | 'compliment') =>
    requestJson<{ profile: PlayerProfile }>(
      '/api/pet/action',
      { method: 'POST', body: JSON.stringify({ action }) },
      token
    ),

  purchaseItem: (token: string, itemId: string) =>
    requestJson<{ profile: PlayerProfile; purchasedItem: CatalogItem }>(
      '/api/shop/purchase',
      { method: 'POST', body: JSON.stringify({ itemId }) },
      token
    ),

  equipInventory: (token: string, payload: { roomTheme?: RoomTheme; suitId?: string }) =>
    requestJson<{ profile: PlayerProfile }>(
      '/api/inventory/equip',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  syncRewards: (token: string, delta: GameplayRewardDelta) =>
    requestJson<{ profile: PlayerProfile; awardedCoins: number; awardedXp: number }>(
      '/api/rewards/sync',
      { method: 'POST', body: JSON.stringify(delta) },
      token
    ),

  claimMission: (token: string, missionId: string) =>
    requestJson<{ profile: PlayerProfile; rewardCoins: number }>(
      '/api/missions/claim',
      { method: 'POST', body: JSON.stringify({ missionId }) },
      token
    ),

  claimAchievement: (token: string, achievementId: string) =>
    requestJson<{ profile: PlayerProfile; rewardCoins: number }>(
      '/api/achievements/claim',
      { method: 'POST', body: JSON.stringify({ achievementId }) },
      token
    ),

  resetProfile: (token: string) =>
    requestJson<{ profile: PlayerProfile }>('/api/profile/reset', { method: 'POST' }, token),

  // Preserved original POST /api/unlock-message contract
  unlockSecretMessages: async (code: string): Promise<{ messages: string[] }> => {
    const res = await fetch('/api/unlock-message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "That code didn't work. Try again!");
    }
    return data as { messages: string[] };
  },
};
