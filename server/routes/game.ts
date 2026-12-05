import { Router } from 'express';
import { updateUserProfile } from '../config/db.ts';
import {
  ACHIEVEMENTS,
  MISSIONS,
  ROOM_THEMES,
  SHOP_CATALOG,
  type RoomTheme,
} from '../data/catalog.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { createDefaultProfile, type PlayerProfile } from '../models/User.ts';

const gameRouter = Router();

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function computeLevel(xp: number): number {
  return Math.max(1, Math.floor(xp / 250) + 1);
}

function derivePersonality(pet: PlayerProfile['pet']): PlayerProfile['pet']['personality'] {
  if (pet.affection >= 75 && pet.happiness >= 80) return 'Heroic';
  if (pet.energy >= 80 && pet.happiness >= 75) return 'Playful';
  if (pet.energy < 40) return 'Chill';
  return 'Focused';
}

function getMissionProgress(profile: PlayerProfile, objectiveType: (typeof MISSIONS)[number]['objectiveType']): number {
  switch (objectiveType) {
    case 'coins_collected':
      return profile.stats.totalCoinsCollected;
    case 'enemies_defeated':
      return profile.stats.totalEnemiesDefeated;
    case 'web_swings':
      return profile.stats.totalSwings;
    case 'rooftops_visited':
      return profile.stats.rooftopsReached;
    case 'pet_actions':
      return profile.stats.petCareCount;
  }
}

function getAchievementProgress(profile: PlayerProfile, metric: (typeof ACHIEVEMENTS)[number]['metric']): number {
  if (metric === 'itemsOwned') return profile.ownedItems.length;
  return profile.stats[metric];
}

// Public catalog endpoint so client always matches authoritative server prices & missions
gameRouter.get('/catalog', (_req, res) => {
  return res.status(200).json({
    items: SHOP_CATALOG,
    missions: MISSIONS,
    achievements: ACHIEVEMENTS,
  });
});

gameRouter.get('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  return res.status(200).json({ profile: req.user!.profile });
});

gameRouter.post('/pet/action', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { action } = req.body || {};
  if (typeof action !== 'string') {
    return res.status(400).json({ error: 'Action is required.' });
  }
  const profile = structuredClone(req.user!.profile);

  if (action === 'feed') {
    if (profile.pet.hunger >= 100) {
      return res.status(400).json({ error: "Spidey's snack level is already full!", profile });
    }
    profile.pet.hunger = clamp(profile.pet.hunger + 22);
    profile.pet.happiness = clamp(profile.pet.happiness + 5);
    profile.pet.affection = clamp(profile.pet.affection + 3);
  } else if (action === 'rest') {
    profile.pet.energy = clamp(profile.pet.energy + 25);
    profile.pet.happiness = clamp(profile.pet.happiness + 3);
    profile.pet.affection = clamp(profile.pet.affection + 2);
  } else if (action === 'play') {
    if (profile.pet.energy < 12) {
      return res.status(400).json({ error: 'Spidey needs a little rest before playing.', profile });
    }
    profile.pet.energy = clamp(profile.pet.energy - 12);
    profile.pet.happiness = clamp(profile.pet.happiness + 17);
    profile.pet.hunger = clamp(profile.pet.hunger - 5);
    profile.pet.affection = clamp(profile.pet.affection + 5);
  } else if (action === 'compliment') {
    profile.pet.happiness = clamp(profile.pet.happiness + 10);
    profile.pet.affection = clamp(profile.pet.affection + 4);
  } else {
    return res.status(400).json({ error: 'Unsupported pet action.' });
  }

  profile.pet.lastInteraction = Date.now();
  profile.pet.personality = derivePersonality(profile.pet);
  profile.stats.petCareCount += 1;
  profile.stats.xp += 15;
  profile.stats.level = computeLevel(profile.stats.xp);

  const saved = await updateUserProfile(req.user!.id, profile);
  return res.status(200).json({ profile: saved });
});

gameRouter.post('/shop/purchase', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { itemId } = req.body || {};
  if (typeof itemId !== 'string') {
    return res.status(400).json({ error: 'Item ID is required.' });
  }
  const item = SHOP_CATALOG.find((x) => x.id === itemId);
  if (!item) {
    return res.status(404).json({ error: 'Shop item not found.' });
  }

  const profile = structuredClone(req.user!.profile);
  if (profile.ownedItems.includes(item.id)) {
    return res.status(409).json({ error: 'You already own this item.' });
  }
  if (profile.coins < item.cost) {
    return res.status(400).json({ error: 'Not enough Web Coins yet! Swing through Midtown to earn more.' });
  }

  profile.coins -= item.cost;
  profile.ownedItems.push(item.id);
  if (item.roomTheme) {
    profile.activeRoom = item.roomTheme;
  }
  if (item.category === 'suit') {
    profile.activeSuit = item.id;
  }

  const saved = await updateUserProfile(req.user!.id, profile);
  return res.status(200).json({ profile: saved, purchasedItem: item });
});

gameRouter.post('/inventory/equip', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { roomTheme, suitId } = req.body || {};
  const profile = structuredClone(req.user!.profile);

  if (typeof roomTheme === 'string') {
    if (!ROOM_THEMES.includes(roomTheme as RoomTheme)) {
      return res.status(400).json({ error: 'Invalid room theme.' });
    }
    const matchingItem = SHOP_CATALOG.find((i) => i.roomTheme === roomTheme);
    if (matchingItem && !profile.ownedItems.includes(matchingItem.id)) {
      return res.status(403).json({ error: 'Unlock that room theme in the shop first.' });
    }
    profile.activeRoom = roomTheme as RoomTheme;
  }

  if (typeof suitId === 'string') {
    const suit = SHOP_CATALOG.find((i) => i.id === suitId && i.category === 'suit');
    if (!suit) {
      return res.status(400).json({ error: 'Invalid suit selection.' });
    }
    if (!profile.ownedItems.includes(suit.id)) {
      return res.status(403).json({ error: 'Unlock that suit in the shop first.' });
    }
    profile.activeSuit = suit.id;
  }

  const saved = await updateUserProfile(req.user!.id, profile);
  return res.status(200).json({ profile: saved });
});

// Server-validated gameplay reward submission with reasonable per-event bounds
gameRouter.post('/rewards/sync', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { coinsDelta, swingsDelta, enemiesDelta, rooftopsDelta } = req.body || {};
  const safeCoins = typeof coinsDelta === 'number' && Number.isFinite(coinsDelta) ? Math.max(0, Math.min(50, Math.floor(coinsDelta))) : 0;
  const safeSwings = typeof swingsDelta === 'number' && Number.isFinite(swingsDelta) ? Math.max(0, Math.min(25, Math.floor(swingsDelta))) : 0;
  const safeEnemies = typeof enemiesDelta === 'number' && Number.isFinite(enemiesDelta) ? Math.max(0, Math.min(10, Math.floor(enemiesDelta))) : 0;
  const safeRooftops = typeof rooftopsDelta === 'number' && Number.isFinite(rooftopsDelta) ? Math.max(0, Math.min(10, Math.floor(rooftopsDelta))) : 0;

  if (safeCoins === 0 && safeSwings === 0 && safeEnemies === 0 && safeRooftops === 0) {
    return res.status(200).json({ profile: req.user!.profile });
  }

  const profile = structuredClone(req.user!.profile);
  const coinPayout = safeCoins * 5 + safeEnemies * 12 + safeRooftops * 8;
  const xpGain = safeCoins * 10 + safeSwings * 4 + safeEnemies * 35 + safeRooftops * 20;

  profile.coins += coinPayout;
  profile.stats.totalCoinsCollected += safeCoins;
  profile.stats.totalSwings += safeSwings;
  profile.stats.totalEnemiesDefeated += safeEnemies;
  profile.stats.rooftopsReached += safeRooftops;
  profile.stats.xp += xpGain;
  profile.stats.level = computeLevel(profile.stats.xp);
  profile.pet.happiness = clamp(profile.pet.happiness + Math.min(6, safeEnemies * 2 + safeCoins));

  const saved = await updateUserProfile(req.user!.id, profile);
  return res.status(200).json({ profile: saved, awardedCoins: coinPayout, awardedXp: xpGain });
});

gameRouter.post('/missions/claim', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { missionId } = req.body || {};
  if (typeof missionId !== 'string') {
    return res.status(400).json({ error: 'Mission ID is required.' });
  }
  const mission = MISSIONS.find((m) => m.id === missionId);
  if (!mission) {
    return res.status(404).json({ error: 'Mission not found.' });
  }

  const profile = structuredClone(req.user!.profile);
  if (profile.claimedMissions.includes(mission.id)) {
    return res.status(409).json({ error: 'Mission reward already claimed.' });
  }
  const progress = getMissionProgress(profile, mission.objectiveType);
  if (progress < mission.target) {
    return res.status(400).json({
      error: `Mission not yet complete (${progress}/${mission.target}).`,
    });
  }

  profile.claimedMissions.push(mission.id);
  profile.coins += mission.rewardCoins;
  profile.stats.xp += mission.rewardXp;
  profile.stats.level = computeLevel(profile.stats.xp);

  const saved = await updateUserProfile(req.user!.id, profile);
  return res.status(200).json({ profile: saved, rewardCoins: mission.rewardCoins });
});

gameRouter.post('/achievements/claim', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { achievementId } = req.body || {};
  if (typeof achievementId !== 'string') {
    return res.status(400).json({ error: 'Achievement ID is required.' });
  }
  const achievement = ACHIEVEMENTS.find((a) => a.id === achievementId);
  if (!achievement) {
    return res.status(404).json({ error: 'Achievement not found.' });
  }

  const profile = structuredClone(req.user!.profile);
  if (profile.claimedAchievements.includes(achievement.id)) {
    return res.status(409).json({ error: 'Achievement already claimed.' });
  }
  const progress = getAchievementProgress(profile, achievement.metric);
  if (progress < achievement.threshold) {
    return res.status(400).json({ error: 'Achievement milestone not reached yet.' });
  }

  profile.claimedAchievements.push(achievement.id);
  profile.coins += achievement.rewardCoins;
  profile.stats.xp += 60;
  profile.stats.level = computeLevel(profile.stats.xp);

  const saved = await updateUserProfile(req.user!.id, profile);
  return res.status(200).json({ profile: saved, rewardCoins: achievement.rewardCoins });
});

gameRouter.post('/profile/reset', requireAuth, async (req: AuthenticatedRequest, res) => {
  const fresh = createDefaultProfile(req.user!.id, req.user!.username, req.user!.displayName);
  const saved = await updateUserProfile(req.user!.id, fresh);
  return res.status(200).json({ profile: saved });
});

export default gameRouter;
