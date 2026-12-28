export type ScreenMode =
  | 'mainMenu'
  | 'story'
  | 'levels'
  | 'howto'
  | 'settings'
  | 'playing'
  | 'paused'
  | 'caught'
  | 'ended';

export type TutorialHighlight = 'move' | 'creep' | 'call' | 'throwStone' | 'ember' | 'door' | null;

export type EndOutcome = 'lost' | 'cleared' | 'won';

export type ObstacleType = 'boulder' | 'stalagmite' | 'pillar' | 'beam' | 'bones';

export type SurfaceType = 'stone' | 'gravel' | 'water';

export interface LevelConfig {
  hunters: number;
  embers: number;
  rocks: number;
  hunterSpeed: number;
  fadeDuration: number;
  title?: string;
  mechanic?: 'flooded' | 'boneNest' | 'collapse';
}

export interface SaveState {
  unlockedLevel: number;
  volume: number;
  muted: boolean;
  reduceJumpscares: boolean;
  brightness: number;
  bestScores: number[];
  bestStars: number[];
  hideControlsGuide: boolean;
  mobileButtonSize: number;
  mobileOpacity: number;
  leftHanded: boolean;
  vibration: boolean;
  tutorialCompleted: boolean;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface PlayerState {
  x: number;
  y: number;
  radius: number;
  speed: number;
  creepSpeed: number;
  walkPhase: number;
  strideActive: number;
  facingAngle: number;
  crouch: number;
  breathPhase: number;
  lanternOil: number;
  nearness: number;
  lanternWorldX: number;
  lanternWorldY: number;
  screamCooldown: number;
  spotCooldown: number;
  pendingGaspTimer: number;
  coveringMouth: number;
  nextRapidBreath: number;
  nextWhimper: number;
  wasNearCreature: boolean;
}

export interface ExitDoor {
  x: number;
  y: number;
  width: number;
  height: number;
  open: boolean;
  openProgress: number;
}

export interface CaveLayer {
  canvas: HTMLCanvasElement;
  padX: number;
  padY: number;
  factor: number;
  baseAlpha: number;
  litAlpha: number;
}

export interface FungusSite {
  x: number;
  y: number;
  phase: number;
}

export interface CaveScene {
  layers: CaveLayer[];
  stalactiteDrops: Point2D[];
  fungusSites: FungusSite[];
}

export interface BlackPool {
  x: number;
  y: number;
  rx: number;
  ry: number;
  pts: Point2D[];
  mossSpots: Array<{ x: number; y: number; r: number }>;
  litTimer: number;
}

export interface WaterDrop {
  x: number;
  y: number;
  vy: number;
  targetY: number;
  inPool: boolean;
  delay: number;
}

export interface WaterRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  age: number;
  duration: number;
  inPool: boolean;
}

export interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
}

export interface EmberSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color?: string;
}

export interface DoorDustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
}

export interface WetPrint {
  x: number;
  y: number;
  angle: number;
  age: number;
  maxAge: number;
  isArm: boolean;
}

export interface MistBand {
  x: number;
  y: number;
  rx: number;
  ry: number;
  speed: number;
  phase: number;
}

export interface ObstacleDetails {
  cracks: Point2D[][];
  moss: Array<{ x: number; y: number; rx: number; ry: number }>;
  wetSpots: Array<{ x: number; y: number; r: number }>;
  spires: Array<{ x: number; y: number; baseR: number; tipX: number; tipY: number }>;
  boneParts: Array<{ x: number; y: number; angle: number; len: number }>;
  axisCos?: number;
  axisSin?: number;
  halfLen?: number;
  halfW?: number;
}

export interface Obstacle {
  type: ObstacleType;
  x: number;
  y: number;
  r: number;
  boundR: number;
  localPoly: Point2D[];
  worldPoly: Point2D[];
  details: ObstacleDetails;
  litTimer: number;
}

export interface GravelPatch {
  x: number;
  y: number;
  rx: number;
  ry: number;
  pebbles: Array<{ x: number; y: number; r: number }>;
  litTimer: number;
}

export interface LooseBeam {
  x: number;
  y: number;
  angle: number;
  len: number;
  width: number;
  litTimer: number;
  creakCool: number;
}

export interface BoneCluster {
  x: number;
  y: number;
  r: number;
  bones: Array<{ x: number; y: number; angle: number; len: number }>;
  cracked: boolean;
  stepCool: number;
  litTimer: number;
}

export interface CollapsingRock {
  x: number;
  y: number;
  r: number;
  timer: number;
  maxTimer: number;
  dust: Array<{ x: number; y: number; vy: number; size: number }>;
}

export interface Ember {
  x: number;
  y: number;
  radius: number;
  collected: boolean;
  phase: number;
  sparkTimer: number;
}

export interface GoldenEmber {
  x: number;
  y: number;
  radius: number;
  collected: boolean;
  phase: number;
  sparkTimer: number;
  litTimer: number;
}

export interface OilFlask {
  x: number;
  y: number;
  radius: number;
  collected: boolean;
  phase: number;
  litTimer: number;
}

export interface Alcove {
  side: 'left' | 'right';
  x: number;
  y: number;
  width: number;
  height: number;
  litTimer: number;
}

export interface ThrownStone {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  age: number;
  duration: number;
  landed: boolean;
  fadeTimer: number;
}

export interface PageItem {
  x: number;
  y: number;
  angle: number;
  collected: boolean;
  litTimer: number;
  noteText: string;
}

export interface HunterLimb {
  key: string;
  isArm: boolean;
  side: number;
  rootForward: number;
  rootSide: number;
  idealForward: number;
  idealSide: number;
  len1: number;
  len2: number;
  bend: number;
  wx: number;
  wy: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  stepping: boolean;
  stepT: number;
  grippedObstacle: Obstacle | null;
}

export interface HunterMottle {
  x: number;
  y: number;
  rx: number;
  ry: number;
  dark: boolean;
}

export interface Hunter {
  x: number;
  y: number;
  radius: number;
  angle: number;
  headAngle: number;
  headTilt: number;
  wanderAngle: number;
  wanderTimer: number;
  burstActive: boolean;
  burstTimer: number;
  listenTimer: number;
  target: Point2D | null;
  investigateTimer: number;
  litTimer: number;
  breathPhase: number;
  nextBreathAudio: number;
  nextClickAudio: number;
  nextGrowlAudio: number;
  fingerTapPhase: number;
  earPhase: number;
  jawOpen: number;
  moveAmount: number;
  mottles: HunterMottle[];
  limbs: HunterLimb[];
  sleeping?: boolean;
}

export interface Ring {
  x: number;
  y: number;
  radius: number;
  isMimic?: boolean;
  isLure?: boolean;
  hitObstacles: Set<Obstacle>;
  hitHunters: Set<Hunter>;
  hitPools: Set<BlackPool>;
  hitPatches: Set<PageItem | GravelPatch | LooseBeam | OilFlask | GoldenEmber | Alcove | BoneCluster>;
}

export interface CaveWave {
  x: number;
  y: number;
  radius: number;
  age: number;
}

export interface ActiveKeysState {
  move: boolean;
  creep: boolean;
  call: boolean;
  throwStone: boolean;
  pause: boolean;
}

export interface ScoreSummary {
  score: number;
  bestScore: number;
  isNewBest: boolean;
  stars: number;
  timeStar: boolean;
  callsStar: boolean;
  pagesStar: boolean;
  callsUsed: number;
  callLimit: number;
  parTime: number;
  goldenFound: boolean;
}

export interface EngineSnapshot {
  screenMode: ScreenMode;
  settingsReturnTo: ScreenMode;
  endOutcome: EndOutcome;
  endHeading: string;
  endPrimaryLabel: string;
  currentLevel: number;
  levelElapsed: number;
  pagesFound: number;
  stonesLeft: number;
  goldenFound: boolean;
  toastText: string | null;
  toastKind: 'intro' | 'note' | 'pickup' | null;
  toastId: number;
  scoreSummary: ScoreSummary | null;
  isTutorial: boolean;
  tutorialStep: number;
  tutorialEmberCollected: boolean;
  tutorialHighlight: TutorialHighlight;
  tutorialFeedback: string | null;
  storySlide: number;
  storyFromMenu: boolean;
  saveState: SaveState;
}
