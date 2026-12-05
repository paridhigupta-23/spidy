import type { PetProfileState, PlayerProfile } from '../../server/models/User.ts';

// Preserved original helloLines from paridhigupta-23/spidy
export const ORIGINAL_HELLO_LINES = [
  'Your friendly neighbourhood bestie.',
  'Fit, friendly, and definitely not skipping leg day.',
  'With great power comes great responsibility... and snack breaks.',
  'I could use a web-slinging partner. You in?',
  "Your favourite human says you're doing great. Just saying.",
  'Not to brag, but I can do pull-ups on buildings.',
];

// Preserved original compliment lines
export const ORIGINAL_COMPLIMENT_LINES = [
  'Aw, stop it... actually, keep going.',
  'Your compliments are more powerful than my spider-sense.',
  'I am blushing under this mask. Probably.',
  'You have excellent taste in superheroes.',
];

export type PetMoodState = 'Thriving' | 'Fired Up' | 'Content' | 'Hungry' | 'Sleepy' | 'Low Spirits';

export function evaluatePetMood(pet: PetProfileState): {
  mood: PetMoodState;
  summary: string;
} {
  if (pet.hunger < 30) {
    return {
      mood: 'Hungry',
      summary: 'Spidey keeps eyeing the pizza box. A quick snack will sharpen his focus.',
    };
  }
  if (pet.energy < 30) {
    return {
      mood: 'Sleepy',
      summary: 'Too many rooftop laps without a power nap. Rest will recharge his energy.',
    };
  }
  if (pet.happiness < 40) {
    return {
      mood: 'Low Spirits',
      summary: 'He misses hanging out. Play a bit or drop a compliment to lift his mood.',
    };
  }
  if (pet.happiness >= 85 && pet.energy >= 75 && pet.hunger >= 70) {
    return {
      mood: 'Thriving',
      summary: 'Peak web-head form — energized, well-fed, and ready to patrol Midtown.',
    };
  }
  if (pet.affection >= 65) {
    return {
      mood: 'Fired Up',
      summary: 'Strong bond! Spidey feels unstoppable knowing you are in his corner.',
    };
  }
  return {
    mood: 'Content',
    summary: 'Relaxed and ready for whatever the neighborhood throws next.',
  };
}

export function getContextualPetDialogue(profile: PlayerProfile): string {
  const { pet, stats } = profile;
  if (pet.hunger < 30) {
    return 'Spider-sense is tingling... nope, that is definitely my stomach. Pizza time?';
  }
  if (pet.energy < 30) {
    return 'Even friendly neighborhood heroes need a quick power nap between swings.';
  }
  if (stats.totalEnemiesDefeated >= 3 && Math.random() < 0.35) {
    return `We already knocked out ${stats.totalEnemiesDefeated} rogue drones in Midtown. Best team ever.`;
  }
  if (stats.totalSwings >= 5 && Math.random() < 0.35) {
    return `${stats.totalSwings} web-swings logged! My wrists are feeling aerodynamic today.`;
  }
  return ORIGINAL_HELLO_LINES[Math.floor(Math.random() * ORIGINAL_HELLO_LINES.length)];
}

export function getActionReaction(action: 'feed' | 'rest' | 'play' | 'compliment'): {
  speech: string;
  toast: string;
} {
  switch (action) {
    case 'feed':
      return {
        speech: "PIZZA TIME! You know the way to a hero's heart.",
        toast: 'Spidey enjoyed a pizza snack. +22 hunger level',
      };
    case 'rest':
      return {
        speech: 'Power nap complete. Back to being amazing.',
        toast: 'Energy restored. Even heroes need rest.',
      };
    case 'play':
      return {
        speech: "That was fun! Next time, let's swing across the whole city.",
        toast: 'Hangout complete! Mood & affection boosted.',
      };
    case 'compliment':
      return {
        speech:
          ORIGINAL_COMPLIMENT_LINES[
            Math.floor(Math.random() * ORIGINAL_COMPLIMENT_LINES.length)
          ],
        toast: 'Compliment received. Hero ego: gently boosted.',
      };
  }
}
