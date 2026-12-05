export interface CatalogItem {
  id: string;
  name: string;
  desc: string;
  category: 'room' | 'decoration' | 'suit' | 'upgrade';
  cost: number;
  roomTheme?: 'classic' | 'neon' | 'comfy' | 'comic';
  suitColors?: {
    primary: string;
    secondary: string;
    accent: string;
    lens: string;
  };
  iconKey: string;
}

export interface MissionDefinition {
  id: string;
  title: string;
  description: string;
  objectiveType: 'coins_collected' | 'enemies_defeated' | 'web_swings' | 'rooftops_visited' | 'pet_actions';
  target: number;
  rewardCoins: number;
  rewardXp: number;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  metric: 'totalSwings' | 'totalEnemiesDefeated' | 'totalCoinsCollected' | 'rooftopsReached' | 'petCareCount' | 'itemsOwned';
  threshold: number;
  rewardCoins: number;
}

export const SHOP_CATALOG: CatalogItem[] = [
  // Original 6 items preserved from paridhigupta-23/spidy
  {
    id: 'poster',
    name: 'Classic Spidey Poster',
    desc: 'A hero deserves wall art.',
    category: 'room',
    cost: 0,
    roomTheme: 'classic',
    iconKey: 'poster',
  },
  {
    id: 'neon',
    name: 'Neon City Lights',
    desc: 'Make the room glow with skyline ambience.',
    category: 'room',
    cost: 35,
    roomTheme: 'neon',
    iconKey: 'neon',
  },
  {
    id: 'comfy',
    name: 'Comfy Hero Blanket',
    desc: 'Even heroes need a warm nap.',
    category: 'room',
    cost: 45,
    roomTheme: 'comfy',
    iconKey: 'comfy',
  },
  {
    id: 'comic',
    name: 'Comic Collector Set',
    desc: 'Peak web-head studio shelf energy.',
    category: 'room',
    cost: 60,
    roomTheme: 'comic',
    iconKey: 'comic',
  },
  {
    id: 'plant',
    name: 'Tiny Desk Plant',
    desc: 'A little green sidekick for Spidey.',
    category: 'decoration',
    cost: 25,
    iconKey: 'plant',
  },
  {
    id: 'headphones',
    name: 'Hero Headphones',
    desc: 'Soundtrack to saving the city.',
    category: 'decoration',
    cost: 50,
    iconKey: 'headphones',
  },
  // New 3D Open World Suits & Upgrades
  {
    id: 'suit-classic',
    name: 'Classic Red & Cobalt Suit',
    desc: 'Signature agile web-slinger weave.',
    category: 'suit',
    cost: 0,
    suitColors: { primary: '#d92638', secondary: '#1d4ed8', accent: '#0f172a', lens: '#f8fafc' },
    iconKey: 'suit',
  },
  {
    id: 'suit-stealth',
    name: 'Night Ops Stealth Suit',
    desc: 'Matte obsidian weave with electric blue webbing.',
    category: 'suit',
    cost: 90,
    suitColors: { primary: '#1e293b', secondary: '#0b1222', accent: '#38bdf8', lens: '#38bdf8' },
    iconKey: 'suit',
  },
  {
    id: 'suit-iron',
    name: 'Crimson Alloy Armor',
    desc: 'Reinforced crimson plating with gold optical lenses.',
    category: 'suit',
    cost: 140,
    suitColors: { primary: '#b91c1c', secondary: '#1e3a8a', accent: '#f59e0b', lens: '#fde68a' },
    iconKey: 'suit',
  },
  {
    id: 'suit-symbiote',
    name: 'Midnight Carbon Suit',
    desc: 'Sleek charcoal silhouette with high-contrast white lenses.',
    category: 'suit',
    cost: 120,
    suitColors: { primary: '#111827', secondary: '#030712', accent: '#e2e8f0', lens: '#ffffff' },
    iconKey: 'suit',
  },
  {
    id: 'upgrade-web-fluid',
    name: 'Pressurized Web Cartridges',
    desc: '+25% max stamina and faster web recovery in Open World.',
    category: 'upgrade',
    cost: 80,
    iconKey: 'upgrade',
  },
];

export const MISSIONS: MissionDefinition[] = [
  {
    id: 'mission-web-rookie',
    title: 'Skyline Swing Trial',
    description: 'Attach and swing from buildings 5 times across Midtown.',
    objectiveType: 'web_swings',
    target: 5,
    rewardCoins: 40,
    rewardXp: 100,
  },
  {
    id: 'mission-coin-sweep',
    title: 'Midtown Coin Sweep',
    description: 'Collect 8 Web Coins scattered across avenues and rooftops.',
    objectiveType: 'coins_collected',
    target: 8,
    rewardCoins: 55,
    rewardXp: 140,
  },
  {
    id: 'mission-rooftop-scout',
    title: 'Rooftop Recon',
    description: 'Reach 4 distinct skyscraper rooftops by swinging or wall-climbing.',
    objectiveType: 'rooftops_visited',
    target: 4,
    rewardCoins: 60,
    rewardXp: 150,
  },
  {
    id: 'mission-drone-patrol',
    title: 'Rogue Drone Takedown',
    description: 'Neutralize 3 rogue patrol drones threatening the plaza.',
    objectiveType: 'enemies_defeated',
    target: 3,
    rewardCoins: 75,
    rewardXp: 200,
  },
  {
    id: 'mission-bestie-bond',
    title: 'Hero Care Routine',
    description: 'Feed, rest, play, or compliment Spidey 4 times in his Pet Room.',
    objectiveType: 'pet_actions',
    target: 4,
    rewardCoins: 45,
    rewardXp: 120,
  },
];

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'ach-first-swing',
    title: 'Friendly Neighborhood Flyer',
    description: 'Execute your first 3D building web-swing.',
    metric: 'totalSwings',
    threshold: 1,
    rewardCoins: 20,
  },
  {
    id: 'ach-sky-master',
    title: 'Acrobatic Momentum',
    description: 'Complete 20 web-swings across the skyline.',
    metric: 'totalSwings',
    threshold: 20,
    rewardCoins: 65,
  },
  {
    id: 'ach-drone-buster',
    title: 'Plaza Protector',
    description: 'Defeat 5 rogue patrol drones in combat.',
    metric: 'totalEnemiesDefeated',
    threshold: 5,
    rewardCoins: 60,
  },
  {
    id: 'ach-rooftop-king',
    title: 'King of the Skyline',
    description: 'Land on 6 skyscraper rooftops.',
    metric: 'rooftopsReached',
    threshold: 6,
    rewardCoins: 50,
  },
  {
    id: 'ach-pet-caretaker',
    title: 'Best Sidekick Ever',
    description: 'Interact with Spidey 10 times in the Pet Room.',
    metric: 'petCareCount',
    threshold: 10,
    rewardCoins: 50,
  },
  {
    id: 'ach-collector',
    title: 'Studio Collector',
    description: 'Own at least 5 items across room decor and suits.',
    metric: 'itemsOwned',
    threshold: 5,
    rewardCoins: 70,
  },
];

export const ROOM_THEMES = ['classic', 'neon', 'comfy', 'comic'] as const;
export type RoomTheme = (typeof ROOM_THEMES)[number];
