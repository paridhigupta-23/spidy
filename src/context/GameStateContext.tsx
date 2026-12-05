import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ACHIEVEMENTS,
  MISSIONS,
  SHOP_CATALOG,
  type AchievementDefinition,
  type CatalogItem,
  type MissionDefinition,
  type RoomTheme,
} from '../../server/data/catalog.ts';
import type { PlayerProfile } from '../../server/models/User.ts';
import type { GameplayRewardDelta, SuitPalette } from '../game/types.ts';
import { apiClient } from '../services/api.ts';

const GUEST_STORAGE_KEY = 'spideyLittleWorld_v2';

function createGuestProfile(): PlayerProfile {
  const now = new Date().toISOString();
  return {
    id: 'guest-local',
    username: 'guest',
    displayName: 'Guest Web-Slinger',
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

function loadGuestProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return createGuestProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const base = createGuestProfile();
    return {
      ...base,
      ...parsed,
      pet: { ...base.pet, ...(parsed.pet || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) },
    };
  } catch {
    return createGuestProfile();
  }
}

function clamp(n: number) {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function computeLevel(xp: number) {
  return Math.max(1, Math.floor(xp / 250) + 1);
}

interface GameStateContextValue {
  profile: PlayerProfile;
  isAuthenticated: boolean;
  catalog: CatalogItem[];
  missions: MissionDefinition[];
  achievements: AchievementDefinition[];
  activeSuitPalette: SuitPalette;
  hasWebUpgrade: boolean;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string, displayName: string) => Promise<void>;
  logout: () => void;
  performPetAction: (action: 'feed' | 'rest' | 'play' | 'compliment') => Promise<boolean>;
  purchaseItem: (itemId: string) => Promise<boolean>;
  equipItem: (payload: { roomTheme?: RoomTheme; suitId?: string }) => Promise<void>;
  recordGameplayDelta: (delta: GameplayRewardDelta) => void;
  claimMission: (missionId: string) => Promise<boolean>;
  claimAchievement: (achievementId: string) => Promise<boolean>;
  resetWorld: () => Promise<void>;
}

const GameStateContext = createContext<GameStateContextValue | null>(null);

export function GameStateProvider({ children }: { children: React.ReactNode }) {
  // Auth Bearer token kept strictly in React memory (never persisted to localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<PlayerProfile>(() => loadGuestProfile());
  const [catalog, setCatalog] = useState<CatalogItem[]>(SHOP_CATALOG);
  const [missions, setMissions] = useState<MissionDefinition[]>(MISSIONS);
  const [achievements, setAchievements] = useState<AchievementDefinition[]>(ACHIEVEMENTS);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const pendingDeltaRef = useRef<GameplayRewardDelta>({
    coinsDelta: 0,
    swingsDelta: 0,
    enemiesDelta: 0,
    rooftopsDelta: 0,
  });
  const syncTimeoutRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2600);
  }, []);

  // Load authoritative catalog from Express backend
  useEffect(() => {
    apiClient
      .getCatalog()
      .then((res) => {
        if (res.items?.length) setCatalog(res.items);
        if (res.missions?.length) setMissions(res.missions);
        if (res.achievements?.length) setAchievements(res.achievements);
      })
      .catch(() => {});
  }, []);

  // Persist guest progress locally when not signed in
  useEffect(() => {
    if (!authToken) {
      try {
        localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(profile));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [profile, authToken]);

  // Gentle pet stat decay over time (matching original repo's gentle decay)
  useEffect(() => {
    const id = window.setInterval(() => {
      setProfile((prev) => ({
        ...prev,
        pet: {
          ...prev.pet,
          hunger: clamp(prev.pet.hunger - 1),
          energy: clamp(prev.pet.energy - 1),
          happiness:
            prev.pet.hunger < 25 || prev.pet.energy < 25
              ? clamp(prev.pet.happiness - 1)
              : prev.pet.happiness,
        },
      }));
    }, 90000);
    return () => window.clearInterval(id);
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await apiClient.login(username, password);
      setAuthToken(res.token);
      setProfile(res.profile);
      showToast(`Welcome back, ${res.profile.displayName}!`);
    },
    [showToast]
  );

  const register = useCallback(
    async (username: string, password: string, displayName: string) => {
      const res = await apiClient.register(username, password, displayName);
      setAuthToken(res.token);
      setProfile(res.profile);
      showToast(`Hero profile created for ${res.profile.displayName}!`);
    },
    [showToast]
  );

  const logout = useCallback(() => {
    setAuthToken(null);
    setProfile(loadGuestProfile());
    showToast('Signed out. Switched to local guest profile.');
  }, [showToast]);

  const performPetAction = useCallback(
    async (action: 'feed' | 'rest' | 'play' | 'compliment'): Promise<boolean> => {
      if (authToken) {
        try {
          const res = await apiClient.petAction(authToken, action);
          setProfile(res.profile);
          return true;
        } catch (err) {
          showToast((err as Error).message);
          return false;
        }
      }

      let ok = true;
      setProfile((prev) => {
        const next = structuredClone(prev);
        if (action === 'feed') {
          if (next.pet.hunger >= 100) {
            ok = false;
            return prev;
          }
          next.pet.hunger = clamp(next.pet.hunger + 22);
          next.pet.happiness = clamp(next.pet.happiness + 5);
          next.pet.affection = clamp(next.pet.affection + 3);
        } else if (action === 'rest') {
          next.pet.energy = clamp(next.pet.energy + 25);
          next.pet.happiness = clamp(next.pet.happiness + 3);
          next.pet.affection = clamp(next.pet.affection + 2);
        } else if (action === 'play') {
          if (next.pet.energy < 12) {
            ok = false;
            return prev;
          }
          next.pet.energy = clamp(next.pet.energy - 12);
          next.pet.happiness = clamp(next.pet.happiness + 17);
          next.pet.hunger = clamp(next.pet.hunger - 5);
          next.pet.affection = clamp(next.pet.affection + 5);
        } else if (action === 'compliment') {
          next.pet.happiness = clamp(next.pet.happiness + 10);
          next.pet.affection = clamp(next.pet.affection + 4);
        }
        next.pet.lastInteraction = Date.now();
        next.stats.petCareCount += 1;
        next.stats.xp += 15;
        next.stats.level = computeLevel(next.stats.xp);
        return next;
      });
      return ok;
    },
    [authToken, showToast]
  );

  const purchaseItem = useCallback(
    async (itemId: string): Promise<boolean> => {
      if (authToken) {
        try {
          const res = await apiClient.purchaseItem(authToken, itemId);
          setProfile(res.profile);
          showToast(`${res.purchasedItem.name} unlocked!`);
          return true;
        } catch (err) {
          showToast((err as Error).message);
          return false;
        }
      }

      const item = catalog.find((i) => i.id === itemId);
      if (!item) return false;
      if (profile.ownedItems.includes(itemId)) return false;
      if (profile.coins < item.cost) {
        showToast('Not enough Web Coins yet! Explore Midtown to earn more.');
        return false;
      }

      setProfile((prev) => ({
        ...prev,
        coins: prev.coins - item.cost,
        ownedItems: [...prev.ownedItems, item.id],
        activeRoom: item.roomTheme || prev.activeRoom,
        activeSuit: item.category === 'suit' ? item.id : prev.activeSuit,
      }));
      showToast(`${item.name} unlocked!`);
      return true;
    },
    [authToken, catalog, profile.coins, profile.ownedItems, showToast]
  );

  const equipItem = useCallback(
    async (payload: { roomTheme?: RoomTheme; suitId?: string }) => {
      if (authToken) {
        try {
          const res = await apiClient.equipInventory(authToken, payload);
          setProfile(res.profile);
          showToast('Loadout updated.');
          return;
        } catch (err) {
          showToast((err as Error).message);
          return;
        }
      }

      setProfile((prev) => ({
        ...prev,
        activeRoom: payload.roomTheme || prev.activeRoom,
        activeSuit: payload.suitId || prev.activeSuit,
      }));
      showToast('Loadout updated.');
    },
    [authToken, showToast]
  );

  const flushRewards = useCallback(async () => {
    const batch = { ...pendingDeltaRef.current };
    pendingDeltaRef.current = { coinsDelta: 0, swingsDelta: 0, enemiesDelta: 0, rooftopsDelta: 0 };
    if (!authToken) return;
    if (
      batch.coinsDelta === 0 &&
      batch.swingsDelta === 0 &&
      batch.enemiesDelta === 0 &&
      batch.rooftopsDelta === 0
    ) {
      return;
    }
    try {
      const res = await apiClient.syncRewards(authToken, batch);
      setProfile(res.profile);
    } catch {
      // Keep local optimistic update intact
    }
  }, [authToken]);

  const recordGameplayDelta = useCallback(
    (delta: GameplayRewardDelta) => {
      // Optimistic local update for immediate HUD feedback
      const coinGain = delta.coinsDelta * 5 + delta.enemiesDelta * 12 + delta.rooftopsDelta * 8;
      const xpGain =
        delta.coinsDelta * 10 +
        delta.swingsDelta * 4 +
        delta.enemiesDelta * 35 +
        delta.rooftopsDelta * 20;

      setProfile((prev) => {
        const nextXp = prev.stats.xp + xpGain;
        return {
          ...prev,
          coins: prev.coins + coinGain,
          stats: {
            ...prev.stats,
            xp: nextXp,
            level: computeLevel(nextXp),
            totalCoinsCollected: prev.stats.totalCoinsCollected + delta.coinsDelta,
            totalSwings: prev.stats.totalSwings + delta.swingsDelta,
            totalEnemiesDefeated: prev.stats.totalEnemiesDefeated + delta.enemiesDelta,
            rooftopsReached: prev.stats.rooftopsReached + delta.rooftopsDelta,
          },
          pet: {
            ...prev.pet,
            happiness: clamp(prev.pet.happiness + Math.min(4, delta.enemiesDelta + delta.coinsDelta)),
          },
        };
      });

      if (authToken) {
        pendingDeltaRef.current.coinsDelta += delta.coinsDelta;
        pendingDeltaRef.current.swingsDelta += delta.swingsDelta;
        pendingDeltaRef.current.enemiesDelta += delta.enemiesDelta;
        pendingDeltaRef.current.rooftopsDelta += delta.rooftopsDelta;
        if (syncTimeoutRef.current) window.clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = window.setTimeout(() => {
          flushRewards();
        }, 1200);
      }
    },
    [authToken, flushRewards]
  );

  const claimMission = useCallback(
    async (missionId: string): Promise<boolean> => {
      if (authToken) {
        try {
          const res = await apiClient.claimMission(authToken, missionId);
          setProfile(res.profile);
          showToast(`Mission reward claimed! +${res.rewardCoins} Web Coins`);
          return true;
        } catch (err) {
          showToast((err as Error).message);
          return false;
        }
      }

      const mission = missions.find((m) => m.id === missionId);
      if (!mission || profile.claimedMissions.includes(missionId)) return false;
      setProfile((prev) => {
        const nextXp = prev.stats.xp + mission.rewardXp;
        return {
          ...prev,
          coins: prev.coins + mission.rewardCoins,
          claimedMissions: [...prev.claimedMissions, mission.id],
          stats: { ...prev.stats, xp: nextXp, level: computeLevel(nextXp) },
        };
      });
      showToast(`Mission reward claimed! +${mission.rewardCoins} Web Coins`);
      return true;
    },
    [authToken, missions, profile.claimedMissions, showToast]
  );

  const claimAchievement = useCallback(
    async (achievementId: string): Promise<boolean> => {
      if (authToken) {
        try {
          const res = await apiClient.claimAchievement(authToken, achievementId);
          setProfile(res.profile);
          showToast(`Achievement unlocked! +${res.rewardCoins} Web Coins`);
          return true;
        } catch (err) {
          showToast((err as Error).message);
          return false;
        }
      }

      const ach = achievements.find((a) => a.id === achievementId);
      if (!ach || profile.claimedAchievements.includes(achievementId)) return false;
      setProfile((prev) => {
        const nextXp = prev.stats.xp + 60;
        return {
          ...prev,
          coins: prev.coins + ach.rewardCoins,
          claimedAchievements: [...prev.claimedAchievements, ach.id],
          stats: { ...prev.stats, xp: nextXp, level: computeLevel(nextXp) },
        };
      });
      showToast(`Achievement unlocked! +${ach.rewardCoins} Web Coins`);
      return true;
    },
    [achievements, authToken, profile.claimedAchievements, showToast]
  );

  const resetWorld = useCallback(async () => {
    if (authToken) {
      const res = await apiClient.resetProfile(authToken);
      setProfile(res.profile);
      showToast('World reset. A fresh start for your friendly neighbourhood pet.');
      return;
    }
    const fresh = createGuestProfile();
    setProfile(fresh);
    showToast('World reset. A fresh start for your friendly neighbourhood pet.');
  }, [authToken, showToast]);

  const activeSuitPalette = useMemo<SuitPalette>(() => {
    const suit = catalog.find((i) => i.id === profile.activeSuit && i.suitColors);
    return (
      suit?.suitColors || {
        primary: '#d92638',
        secondary: '#1d4ed8',
        accent: '#0f172a',
        lens: '#f8fafc',
      }
    );
  }, [catalog, profile.activeSuit]);

  const hasWebUpgrade = profile.ownedItems.includes('upgrade-web-fluid');

  const value = useMemo<GameStateContextValue>(
    () => ({
      profile,
      isAuthenticated: Boolean(authToken),
      catalog,
      missions,
      achievements,
      activeSuitPalette,
      hasWebUpgrade,
      toastMessage,
      showToast,
      login,
      register,
      logout,
      performPetAction,
      purchaseItem,
      equipItem,
      recordGameplayDelta,
      claimMission,
      claimAchievement,
      resetWorld,
    }),
    [
      profile,
      authToken,
      catalog,
      missions,
      achievements,
      activeSuitPalette,
      hasWebUpgrade,
      toastMessage,
      showToast,
      login,
      register,
      logout,
      performPetAction,
      purchaseItem,
      equipItem,
      recordGameplayDelta,
      claimMission,
      claimAchievement,
      resetWorld,
    ]
  );

  return <GameStateContext.Provider value={value}>{children}</GameStateContext.Provider>;
}

export function useGameState() {
  const ctx = useContext(GameStateContext);
  if (!ctx) throw new Error('useGameState must be used inside GameStateProvider');
  return ctx;
}
