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

export const STONES_PER_LEVEL = 3;
export const STONE_MAX_THROW_DIST = 235;
export const STONE_LURE_RADIUS = 360;
export const STONE_LURE_RING_MAX = 220;

export const OIL_FLASK_REFILL = 0.56;
export const OIL_FLASK_RADIUS = 8;

export const ALCOVE_BREATH_MAX = 6.5;
export const ALCOVE_COOLDOWN = 2.4;

export const GOLDEN_EMBER_RADIUS = 7.5;
export const GOLDEN_EMBER_BONUS = 500;

export const CALL_STAR_LIMIT = 3;
export const LEVEL_PAR_TIMES = [55, 67, 79, 91, 103] as const;

// Bottom-right controls guide + Call button safe zone so spawns never land beneath UI
export const HUD_BOTTOM_RIGHT_GUARD_X = 204;
export const HUD_BOTTOM_RIGHT_GUARD_Y = 204;

export const LEVEL_INTRO_LINES: readonly string[] = [
  'New: Stones — click to toss a lure (3 per level).',
  'New: Oil flask — walk over one to refill the lantern.',
  'New: Alcove — step into the wall recess to hold your breath.',
  'New: Golden ember — a rare bonus burns near the hunt.',
  'Deepest chamber — every tool is yours. Listen before moving.',
];

export const JOURNAL_NOTES: readonly (readonly string[])[] = [
  [
    'Day 2 — The silt keeps my bootprints longer than I thought.',
    'Day 3 — It turned when my pebble struck the far wall.',
    'Day 4 — My voice brings it closer, yet I still forget.',
  ],
  [
    'Day 5 — Three oil flasks sat beside the cold spring.',
    'Day 6 — The flame steadied once the wick drank deep.',
    'Day 7 — Something scraped the pillar while I knelt.',
  ],
  [
    'Day 8 — The narrow cut in the rock kept me out of sight.',
    'Day 9 — Holding still works until my chest aches for air.',
    'Day 10 — It paused outside the recess, waiting for a breath.',
  ],
  [
    'Day 11 — A pale gold ember burns where the air grows cold.',
    'Day 12 — Two sets of prints crossed my trail before dawn.',
    'Day 13 — I left the gold spark behind once. Not again.',
  ],
  [
    'Day 14 — The door sockets take the orange stone. Nothing else.',
    'Day 15 — Three shapes move behind the far mist now.',
    'Day 16 — If you read this, keep the lantern low and climb.',
  ],
];
