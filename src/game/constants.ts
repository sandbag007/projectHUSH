import type { LevelConfig } from './types';

export const WIDTH = 800;
export const HEIGHT = 600;
export const BG_COLOR = '#04070a';
export const SAVE_KEY = 'hush_save_v1';

export const LEVELS: LevelConfig[] = [
  { hunters: 1, embers: 3, rocks: 18, hunterSpeed: 80, fadeDuration: 2.2 },
  { hunters: 1, embers: 4, rocks: 22, hunterSpeed: 90, fadeDuration: 1.9 },
  { hunters: 2, embers: 4, rocks: 24, hunterSpeed: 98, fadeDuration: 1.65 },
  { hunters: 2, embers: 5, rocks: 26, hunterSpeed: 108, fadeDuration: 1.4 },
  { hunters: 3, embers: 5, rocks: 28, hunterSpeed: 118, fadeDuration: 1.2 },
];

export const PAGES_PER_LEVEL = 3;

export const CALL_COOLDOWN = 1.5;
export const RING_SPEED = 340;
export const RING_MAX_RADIUS = 540;

export const CREATURE_PROXIMITY_FULL = 46;
export const CREATURE_PROXIMITY_MAX = 98;
export const CREATURE_EDGE_LIGHT_MAX = 178;
export const CREATURE_HEAR_WALK_RADIUS = 140;

export const EMBER_RADIUS = 6;
export const EMBER_GLOW_RADIUS = 34;

export const NEARNESS_FAR = 380;
export const NEARNESS_CLOSE = 32;

export const CAUGHT_LUNGE_DURATION = 0.42;
export const CAUGHT_FADE_DURATION = 0.44;
export const CAUGHT_TOTAL_DURATION = CAUGHT_LUNGE_DURATION + CAUGHT_FADE_DURATION;
export const EDGE_SHOW_DURATION = 0.85;

export const OBSTACLE_TYPES = ['boulder', 'stalagmite', 'pillar', 'beam', 'bones'] as const;
