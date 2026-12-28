import { HushAudio } from './audio';
import {
  ALCOVE_BREATH_MAX,
  ALCOVE_COOLDOWN,
  BG_COLOR,
  CALL_COOLDOWN,
  CALL_STAR_LIMIT,
  CREATURE_HEAR_WALK_RADIUS,
  CREATURE_PROXIMITY_FULL,
  CREATURE_PROXIMITY_MAX,
  EDGE_SHOW_DURATION,
  EMBER_GLOW_RADIUS,
  EMBER_RADIUS,
  GOLDEN_EMBER_BONUS,
  GOLDEN_EMBER_RADIUS,
  HEIGHT,
  HUD_BOTTOM_RIGHT_GUARD_X,
  HUD_BOTTOM_RIGHT_GUARD_Y,
  JOURNAL_NOTES,
  LEVEL_INTRO_LINES,
  LEVEL_PAR_TIMES,
  LEVELS,
  OIL_FLASK_RADIUS,
  OIL_FLASK_REFILL,
  PAGES_PER_LEVEL,
  RING_MAX_RADIUS,
  RING_SPEED,
  SAVE_KEY,
  STONE_LURE_RADIUS,
  STONE_LURE_RING_MAX,
  STONE_MAX_THROW_DIST,
  STONES_PER_LEVEL,
  STORY_SLIDES,
  WIDTH,
} from './constants';
import {
  drawHookedFingersDetailed,
  renderCreatureFaceDetailed,
  renderHunterDetailed,
  renderHunterLongShadowDetailed,
} from './creature';
import { CaveEnvironmentRenderer } from './environment';
import {
  closestPointOnPolygon,
  createBlackWaterPools,
  createFallingBoulder,
  createFloorPatches,
  createObstaclesForLevel,
  drawRoundedRect,
  normalizeAngleDiff,
  pointInPolygon,
} from './geometry';
import { renderAlcoves, renderGoldenEmber, renderOilFlasks, renderThrownStones } from './props';
import type {
  ActiveKeysState,
  Alcove,
  BlackPool,
  BoneCluster,
  CaveScene,
  CaveWave,
  CollapsingRock,
  DoorDustParticle,
  DustMote,
  Ember,
  EmberSpark,
  EndOutcome,
  EngineSnapshot,
  ExitDoor,
  GoldenEmber,
  GravelPatch,
  Hunter,
  HunterLimb,
  HunterMottle,
  LevelConfig,
  LooseBeam,
  MistBand,
  Obstacle,
  OilFlask,
  PageItem,
  PlayerState,
  Ring,
  SaveState,
  ScoreSummary,
  ScreenMode,
  SurfaceType,
  ThrownStone,
  TutorialHighlight,
  WaterDrop,
  WaterRipple,
  WetPrint,
} from './types';

function loadSaveState(): SaveState {
  const zeroScores = LEVELS.map(() => 0);
  const zeroStars = LEVELS.map(() => 0);
  const defaults: SaveState = {
    unlockedLevel: 0,
    volume: 0.85,
    muted: false,
    reduceJumpscares: false,
    brightness: 1.0,
    bestScores: zeroScores,
    bestStars: zeroStars,
    hideControlsGuide: false,
    mobileButtonSize: 1.0,
    mobileOpacity: 0.88,
    leftHanded: false,
    vibration: true,
    tutorialCompleted: false,
  };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveState>;
      if (typeof parsed.unlockedLevel === 'number') {
        defaults.unlockedLevel = Math.max(0, Math.min(LEVELS.length - 1, parsed.unlockedLevel));
      }
      if (typeof parsed.volume === 'number') {
        defaults.volume = Math.max(0, Math.min(1, parsed.volume));
      }
      if (typeof parsed.muted === 'boolean') defaults.muted = parsed.muted;
      if (typeof parsed.reduceJumpscares === 'boolean') defaults.reduceJumpscares = parsed.reduceJumpscares;
      if (typeof parsed.brightness === 'number') {
        defaults.brightness = Math.max(0.7, Math.min(1.65, parsed.brightness));
      }
      if (Array.isArray(parsed.bestScores)) {
        defaults.bestScores = LEVELS.map((_, i) => {
          const val = parsed.bestScores?.[i];
          return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.round(val) : 0;
        });
      }
      if (Array.isArray(parsed.bestStars)) {
        defaults.bestStars = LEVELS.map((_, i) => {
          const val = parsed.bestStars?.[i];
          return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(3, Math.round(val))) : 0;
        });
      }
      if (typeof parsed.hideControlsGuide === 'boolean') {
        defaults.hideControlsGuide = parsed.hideControlsGuide;
      }
      if (typeof parsed.mobileButtonSize === 'number' && Number.isFinite(parsed.mobileButtonSize)) {
        defaults.mobileButtonSize = Math.max(0.85, Math.min(1.35, parsed.mobileButtonSize));
      }
      if (typeof parsed.mobileOpacity === 'number' && Number.isFinite(parsed.mobileOpacity)) {
        defaults.mobileOpacity = Math.max(0.45, Math.min(1.0, parsed.mobileOpacity));
      }
      if (typeof parsed.leftHanded === 'boolean') {
        defaults.leftHanded = parsed.leftHanded;
      }
      if (typeof parsed.vibration === 'boolean') {
        defaults.vibration = parsed.vibration;
      }
      if (typeof parsed.tutorialCompleted === 'boolean') {
        defaults.tutorialCompleted = parsed.tutorialCompleted;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return defaults;
}

export class HushEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onStateChange: (snapshot: EngineSnapshot) => void;
  private onCooldownChange: (progress: number) => void;
  private onKeysChange: ((keys: ActiveKeysState) => void) | null;
  private onHudTimersChange:
    | ((callTenths: number, hideTenths: number, isHiding: boolean, alcoveOnCooldown: boolean) => void)
    | null;

  private audio = new HushAudio();
  private environment: CaveEnvironmentRenderer;
  private caveScene: CaveScene;

  private saveState: SaveState;
  private screenMode: ScreenMode = 'mainMenu';
  private settingsReturnTo: ScreenMode = 'mainMenu';
  private endOutcome: EndOutcome = 'lost';
  private endHeading = 'It found you';
  private endPrimaryLabel = 'Try Again';

  private currentLevel = 0;
  private levelConfig: LevelConfig = LEVELS[0];
  private levelElapsed = 0;
  private visualTime = 0;
  private lastTime = 0;
  private rafId: number | null = null;
  private destroyed = false;

  private player: PlayerState;
  private exitDoor: ExitDoor;
  private blackPools: BlackPool[];
  private waterDrops: WaterDrop[] = [];
  private waterRipples: WaterRipple[] = [];
  private dustMotes: DustMote[] = [];
  private emberSparks: EmberSpark[] = [];
  private doorDustParticles: DoorDustParticle[] = [];
  private wetPrints: WetPrint[] = [];
  private mistBands: MistBand[] = [
    { x: 180, y: 150, rx: 220, ry: 54, speed: 6, phase: 0.4 },
    { x: 560, y: 270, rx: 250, ry: 62, speed: -5, phase: 2.1 },
    { x: 340, y: 420, rx: 260, ry: 58, speed: 4.5, phase: 4.0 },
  ];

  private obstacles: Obstacle[] = [];
  private gravelPatches: GravelPatch[] = [];
  private looseBeams: LooseBeam[] = [];
  private boneClusters: BoneCluster[] = [];
  private collapsingRocks: CollapsingRock[] = [];
  private collapseCooldown = 4.2;
  private collapsedRockCount = 0;
  private breathPuffs: Array<{ x: number; y: number; vx: number; vy: number; age: number; life: number; size: number }> = [];
  private breathPuffTimer = 0.8;
  private fallingPebbles: Array<{ x: number; y: number; vy: number; targetY: number; size: number }> = [];
  private playerWetTimer = 0;
  private limpTimer = 0;
  private wasVeryCloseToHunter = false;
  private hunters: Hunter[] = [];
  private embers: Ember[] = [];
  private goldenEmber: GoldenEmber | null = null;
  private oilFlasks: OilFlask[] = [];
  private alcoves: Alcove[] = [];
  private thrownStones: ThrownStone[] = [];
  private pages: PageItem[] = [];
  private rings: Ring[] = [];
  private caveWaves: CaveWave[] = [];

  private embersCollected = 0;
  private pagesFound = 0;
  private stonesLeft = STONES_PER_LEVEL;
  private callsUsed = 0;
  private goldenFound = false;
  private activeAlcove: Alcove | null = null;
  private alcoveBreath = ALCOVE_BREATH_MAX;
  private alcoveCooldown = 0;
  private alcoveLowPulse = 0;
  private toastText: string | null = null;
  private toastKind: 'intro' | 'note' | 'pickup' | null = null;
  private toastTimer = 0;
  private toastId = 0;
  private scoreSummary: ScoreSummary | null = null;
  private callCooldown = 0;
  private lastReportedCooldown = -1;
  private lastCallTenths = -1;
  private lastHideTenths = -1;
  private lastIsHiding = false;
  private lastAlcoveOnCd = false;
  private callPulseTimer = 0;
  private throwPulseTimer = 0;
  private pausePulseTimer = 0;
  private lastKeySignature = '';

  private isTutorial = false;
  private tutorialStep = 0;
  private tutorialPathRevealed = false;
  private tutorialStoneTimer = 0;
  private tutorialWakeResetTimer = 0;
  private tutorialFeedback: string | null = null;
  private tutorialFeedbackTimer = 0;
  private storySlide = 0;
  private storyFromMenu = false;

  private nextCreakCooldown = 1.6;
  private nextEmberCrackle = 0.3;
  private nextRockfallTimer = 11;
  private nextWindTimer = 5;
  private ambientSilenceDuck = 1;
  private lanternDim = 0;

  private shakeTimer = 0;
  private shakeIntensity = 0;
  private stumbleVelX = 0;
  private stumbleVelY = 0;
  private stumbleTimer = 0;

  private levelEventCount = 0;
  private eventCooldown = 11;
  private lastEventPos = { x: -999, y: -999 };

  private ceilingDrop: {
    phase: 'idle' | 'warn' | 'hit' | 'fade';
    timer: number;
    x: number;
    y: number;
    dropTimer: number;
    dust: Array<{ x: number; y: number; vy: number; size: number; age: number; life: number }>;
  } = {
    phase: 'idle',
    timer: 0,
    x: 0,
    y: 0,
    dropTimer: 0,
    dust: [],
  };

  private boulderHand: {
    phase: 'idle' | 'quiet' | 'reach' | 'retract';
    timer: number;
    ox: number;
    oy: number;
    baseX: number;
    baseY: number;
    angle: number;
    reach: number;
  } = {
    phase: 'idle',
    timer: 0,
    ox: 0,
    oy: 0,
    baseX: 0,
    baseY: 0,
    angle: 0,
    reach: 0,
  };

  private ringFace: {
    phase: 'idle' | 'pending' | 'show' | 'fade';
    timer: number;
    x: number;
    y: number;
    angle: number;
  } = {
    phase: 'idle',
    timer: 0,
    x: 0,
    y: 0,
    angle: 0,
  };

  private longSilence = { timer: 0, cooldown: 14 };
  private phantomSteps = { active: false, timer: 0, cooldown: 12, stepTimer: 0, side: 1 };
  private mimicCall: { pending: boolean; timer: number; cooldown: number; hunterRef: Hunter | null } = {
    pending: false,
    timer: 0,
    cooldown: 4,
    hunterRef: null,
  };

  private menuPhantom = {
    timer: 2.5,
    active: false,
    age: 0,
    duration: 2.8,
    posA: { x: 145, y: 185, angle: 0.4 },
    posB: { x: 645, y: 390, angle: 2.7 },
  };

  private caughtSequence = {
    timer: 0,
    startX: WIDTH / 2,
    startY: HEIGHT / 2,
    breathedLeft: false,
    breathedRight: false,
    screeched: false,
    lanternOut: 0,
    swingAngle: 0,
  };

  private edgeEvent = {
    triggerAt: 10,
    triggered: false,
    active: false,
    timer: 0,
    edge: 'left' as 'left' | 'right' | 'top' | 'bottom',
    pos: HEIGHT / 2,
  };

  private keys = new Set<string>();
  private shiftHeld = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchCreep = false;
  private cursorX = WIDTH / 2;
  private cursorY = HEIGHT / 2;
  private hasCursorPos = false;
  private lowDetailMode = false;
  private slowFrameCount = 0;
  private pointer: {
    active: boolean;
    id: number | null;
    x: number;
    y: number;
  } = {
    active: false,
    id: null,
    x: WIDTH / 2,
    y: HEIGHT / 2,
  };

  private view = {
    cssW: WIDTH,
    cssH: HEIGHT,
    dpr: 1,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    minX: 0,
    minY: 0,
    maxX: WIDTH,
    maxY: HEIGHT,
    w: WIDTH,
    h: HEIGHT,
  };
  private safeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    onStateChange: (snapshot: EngineSnapshot) => void,
    onCooldownChange: (progress: number) => void,
    onKeysChange?: (keys: ActiveKeysState) => void,
    onHudTimersChange?: (callTenths: number, hideTenths: number, isHiding: boolean, alcoveOnCooldown: boolean) => void
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.onStateChange = onStateChange;
    this.onCooldownChange = onCooldownChange;
    this.onKeysChange = onKeysChange ?? null;
    this.onHudTimersChange = onHudTimersChange ?? null;
    this.lowDetailMode = this.detectInitialLowDetail();

    this.saveState = loadSaveState();
    this.environment = new CaveEnvironmentRenderer();
    this.caveScene = this.environment.getCaveScene();
    this.blackPools = createBlackWaterPools();

    this.player = {
      x: WIDTH / 2,
      y: HEIGHT / 2,
      radius: 5,
      speed: 170,
      creepSpeed: 55,
      walkPhase: 0,
      strideActive: 0,
      facingAngle: -Math.PI / 2,
      crouch: 0,
      breathPhase: 0,
      lanternOil: 1.0,
      nearness: 0,
      lanternWorldX: WIDTH / 2,
      lanternWorldY: HEIGHT / 2,
      screamCooldown: 0,
      spotCooldown: 0,
      pendingGaspTimer: 0,
      coveringMouth: 0,
      nextRapidBreath: 0.7,
      nextWhimper: 1.4,
      wasNearCreature: false,
    };

    this.exitDoor = {
      x: WIDTH / 2,
      y: 8,
      width: 48,
      height: 14,
      open: false,
      openProgress: 0,
    };

    this.audio.setOcclusionResolver((px, py, sx, sy) => this.computeSoundOcclusion(px, py, sx, sy));
    this.applyBrightnessFilter();
    this.resizeCanvas();
    this.initAmbientParticles();
    this.bindEvents();
    this.emitState();
    this.emitCooldown(0);

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private persistSave(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.saveState));
    } catch {
      // Ignore storage errors
    }
  }

  private applyBrightnessFilter(): void {
    this.canvas.style.filter = `brightness(${this.saveState.brightness})`;
  }

  private getTutorialHighlight(): TutorialHighlight {
    if (!this.isTutorial) return null;
    if (this.tutorialStep === 1) return 'move';
    if (this.tutorialStep === 2) return 'creep';
    if (this.tutorialStep === 3) return 'call';
    if (this.tutorialStep === 4) return 'throwStone';
    if (this.tutorialStep === 5) return this.embersCollected >= 1 ? 'door' : 'ember';
    return null;
  }

  private emitState(): void {
    this.onStateChange({
      screenMode: this.screenMode,
      settingsReturnTo: this.settingsReturnTo,
      endOutcome: this.endOutcome,
      endHeading: this.endHeading,
      endPrimaryLabel: this.endPrimaryLabel,
      currentLevel: this.currentLevel,
      levelElapsed: this.levelElapsed,
      pagesFound: this.pagesFound,
      stonesLeft: this.stonesLeft,
      goldenFound: this.goldenFound,
      toastText: this.toastText,
      toastKind: this.toastKind,
      toastId: this.toastId,
      scoreSummary: this.scoreSummary,
      isTutorial: this.isTutorial,
      tutorialStep: this.tutorialStep,
      tutorialEmberCollected: this.isTutorial && this.embersCollected >= 1,
      tutorialHighlight: this.getTutorialHighlight(),
      tutorialFeedback: this.tutorialFeedback,
      storySlide: this.storySlide,
      storyFromMenu: this.storyFromMenu,
      saveState: {
        ...this.saveState,
        bestScores: [...this.saveState.bestScores],
        bestStars: [...this.saveState.bestStars],
      },
    });
  }

  private emitKeysIfChanged(): void {
    if (!this.onKeysChange) return;
    const move =
      this.keys.has('ArrowLeft') ||
      this.keys.has('ArrowRight') ||
      this.keys.has('ArrowUp') ||
      this.keys.has('ArrowDown') ||
      this.keys.has('KeyA') ||
      this.keys.has('KeyD') ||
      this.keys.has('KeyW') ||
      this.keys.has('KeyS') ||
      this.touchMoveX !== 0 ||
      this.touchMoveY !== 0;
    const creep = this.shiftHeld || this.touchCreep;
    const call = this.keys.has('Space') || this.callPulseTimer > 0;
    const throwStone = this.throwPulseTimer > 0;
    const pause = this.pausePulseTimer > 0;
    const sig = `${move ? 1 : 0}${creep ? 1 : 0}${call ? 1 : 0}${throwStone ? 1 : 0}${pause ? 1 : 0}`;
    if (sig !== this.lastKeySignature) {
      this.lastKeySignature = sig;
      this.onKeysChange({ move, creep, call, throwStone, pause });
    }
  }

  private showToast(text: string, kind: 'intro' | 'note' | 'pickup', duration: number): void {
    this.toastText = text;
    this.toastKind = kind;
    this.toastTimer = duration;
    this.toastId += 1;
    this.emitState();
  }

  private isOutsideHudCorner(x: number, y: number): boolean {
    return !(x > WIDTH - HUD_BOTTOM_RIGHT_GUARD_X && y > HEIGHT - HUD_BOTTOM_RIGHT_GUARD_Y);
  }

  private emitCooldown(progress: number): void {
    const rounded = Math.round(progress * 1000) / 1000;
    if (rounded !== this.lastReportedCooldown) {
      this.lastReportedCooldown = rounded;
      this.onCooldownChange(rounded);
    }
  }

  private emitHudTimers(): void {
    if (!this.onHudTimersChange) return;
    const callTenths = this.callCooldown > 0 ? Math.ceil(this.callCooldown * 10) : 0;
    const isHiding = this.activeAlcove !== null;
    const alcoveOnCd = this.alcoveCooldown > 0;
    const hideTenths = isHiding
      ? Math.max(0, Math.ceil(this.alcoveBreath * 10))
      : alcoveOnCd
        ? Math.max(0, Math.ceil(this.alcoveCooldown * 10))
        : 0;
    if (
      callTenths !== this.lastCallTenths ||
      hideTenths !== this.lastHideTenths ||
      isHiding !== this.lastIsHiding ||
      alcoveOnCd !== this.lastAlcoveOnCd
    ) {
      this.lastCallTenths = callTenths;
      this.lastHideTenths = hideTenths;
      this.lastIsHiding = isHiding;
      this.lastAlcoveOnCd = alcoveOnCd;
      this.onHudTimersChange(callTenths, hideTenths, isHiding, alcoveOnCd);
    }
  }

  private vibrate(pattern: number | number[]): void {
    if (!this.saveState.vibration) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore unsupported vibration calls
      }
    }
  }

  playStoneClick(): void {
    this.audio.playStoneClick(this.saveState, this.screenMode);
  }

  toggleControlsGuide(): void {
    this.saveState.hideControlsGuide = !this.saveState.hideControlsGuide;
    this.persistSave();
    this.emitState();
  }

  setTouchMove(dx: number, dy: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, dx));
    this.touchMoveY = Math.max(-1, Math.min(1, dy));
    this.emitKeysIfChanged();
  }

  setTouchCreep(active: boolean): void {
    this.touchCreep = active;
    this.emitKeysIfChanged();
  }

  private detectInitialLowDetail(): boolean {
    if (typeof window === 'undefined') return false;
    const isCoarse =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const nav = navigator as Navigator & { deviceMemory?: number };
    const lowCores = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4;
    const lowMem = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4;
    return isCoarse && (lowCores || lowMem);
  }

  unlockAudio(): void {
    this.audio.init(this.saveState, this.screenMode);
  }

  private releaseAllInputs(): void {
    this.keys.clear();
    this.shiftHeld = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchCreep = false;
    this.pointer.active = false;
    this.pointer.id = null;
    this.emitKeysIfChanged();
  }

  private setupTutorialChamber(): void {
    this.currentLevel = 0;
    this.levelConfig = {
      hunters: 1,
      embers: 1,
      rocks: 0,
      hunterSpeed: 54,
      fadeDuration: 3.4,
      title: 'Tutorial',
    };

    this.player.x = 400;
    this.player.y = 468;
    this.player.walkPhase = 0;
    this.player.strideActive = 0;
    this.player.facingAngle = -Math.PI / 2;
    this.player.crouch = 0;
    this.player.breathPhase = 0;
    this.player.lanternOil = 1.0;
    this.player.nearness = 0;
    this.player.screamCooldown = 0;
    this.player.spotCooldown = 0;
    this.player.pendingGaspTimer = 0;
    this.player.coveringMouth = 0;
    this.player.nextRapidBreath = 1.2;
    this.player.nextWhimper = 2.0;
    this.player.wasNearCreature = false;
    this.updateLanternWorldPos();

    this.exitDoor.x = 400;
    this.exitDoor.y = 48;
    this.exitDoor.open = false;
    this.exitDoor.openProgress = 0;

    // Safe small cave framed by soft natural boulders around a guided corridor
    const wallSpecs: Array<[number, number, number, number]> = [
      // Left wall
      [182, 470, 56, 701],
      [172, 385, 58, 702],
      [168, 295, 58, 703],
      [172, 205, 56, 704],
      [182, 118, 56, 705],
      // Right wall
      [618, 470, 56, 711],
      [628, 385, 58, 712],
      [632, 295, 58, 713],
      [628, 205, 56, 714],
      [618, 118, 56, 715],
      // Narrow archway boulders hinting at the hidden path ahead
      [278, 198, 44, 721],
      [522, 198, 44, 722],
      // Small side rocks for depth
      [268, 360, 28, 731],
      [536, 392, 30, 732],
    ];
    this.obstacles = wallSpecs.map(([x, y, r, seed]) => createFallingBoulder(x, y, r, seed));
    this.environment.precacheObstacles(this.obstacles);

    this.gravelPatches = [];
    this.looseBeams = [];
    this.boneClusters = [];
    this.collapsingRocks = [];
    this.oilFlasks = [];
    this.alcoves = [];
    this.goldenEmber = null;
    this.pages = [];
    this.blackPools = [];

    this.embers = [
      {
        x: 400,
        y: 122,
        radius: EMBER_RADIUS,
        collected: false,
        phase: 0.4,
        sparkTimer: 0.2,
      },
    ];

    const mottles: HunterMottle[] = [];
    for (let m = 0; m < 6; m++) {
      mottles.push({
        x: -9 + Math.random() * 16,
        y: (Math.random() - 0.5) * 6,
        rx: 1.4 + Math.random() * 1.8,
        ry: 0.9 + Math.random() * 1.3,
        dark: Math.random() > 0.35,
      });
    }
    const tutHunter: Hunter = {
      x: 356,
      y: 282,
      radius: 10,
      angle: 0.15,
      headAngle: 0.15,
      headTilt: 0.34,
      wanderAngle: 0.15,
      wanderTimer: 3,
      burstActive: false,
      burstTimer: 0.8,
      listenTimer: 0,
      target: null,
      investigateTimer: 0,
      litTimer: 0.8,
      breathPhase: 0,
      nextBreathAudio: 1.8,
      nextClickAudio: 1.5,
      nextGrowlAudio: 5.0,
      fingerTapPhase: 0,
      earPhase: 0,
      jawOpen: 0.06,
      moveAmount: 0,
      mottles,
      limbs: [],
      sleeping: true,
    };
    tutHunter.limbs = this.createHunterLimbs(tutHunter);
    this.hunters = [tutHunter];

    this.initAmbientParticles();

    this.embersCollected = 0;
    this.pagesFound = 0;
    this.stonesLeft = STONES_PER_LEVEL;
    this.callsUsed = 0;
    this.goldenFound = false;
    this.activeAlcove = null;
    this.alcoveBreath = ALCOVE_BREATH_MAX;
    this.alcoveCooldown = 0;
    this.alcoveLowPulse = 0;
    this.scoreSummary = null;
    this.thrownStones.length = 0;
    this.breathPuffs.length = 0;
    this.breathPuffTimer = 0.65;
    this.fallingPebbles.length = 0;
    this.playerWetTimer = 0;
    this.limpTimer = 0;
    this.wasVeryCloseToHunter = false;
    this.rings.length = 0;
    this.caveWaves.length = 0;
    this.wetPrints.length = 0;
    this.callCooldown = 0;
    this.callPulseTimer = 0;
    this.throwPulseTimer = 0;
    this.pausePulseTimer = 0;
    this.ambientSilenceDuck = 1;
    this.lanternDim = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.stumbleVelX = 0;
    this.stumbleVelY = 0;
    this.stumbleTimer = 0;
    this.levelEventCount = 0;
    this.eventCooldown = 999;
    this.ceilingDrop = { phase: 'idle', timer: 0, x: 0, y: 0, dropTimer: 0, dust: [] };
    this.boulderHand = { phase: 'idle', timer: 0, ox: 0, oy: 0, baseX: 0, baseY: 0, angle: 0, reach: 0 };
    this.ringFace = { phase: 'idle', timer: 0, x: 0, y: 0, angle: 0 };
    this.longSilence = { timer: 0, cooldown: 999 };
    this.phantomSteps = { active: false, timer: 0, cooldown: 999, stepTimer: 0, side: 1 };
    this.mimicCall = { pending: false, timer: 0, cooldown: 999, hunterRef: null };
    this.edgeEvent.triggered = true;
    this.edgeEvent.active = false;
    this.toastText = null;
    this.toastKind = null;
    this.toastTimer = 0;
    this.levelElapsed = 0;
    this.emitCooldown(0);
    this.emitHudTimers();
    this.releaseAllInputs();
  }

  triggerStoneThrow(targetX?: number, targetY?: number): void {
    if (this.screenMode !== 'playing' || this.stonesLeft <= 0) return;

    let tx = targetX;
    let ty = targetY;
    if (tx === undefined || ty === undefined) {
      if (this.hasCursorPos && !(typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)) {
        tx = this.cursorX;
        ty = this.cursorY;
      } else {
        tx = this.player.x + Math.cos(this.player.facingAngle) * 165;
        ty = this.player.y + Math.sin(this.player.facingAngle) * 165;
      }
    }

    const rawDx = tx - this.player.x;
    const rawDy = ty - this.player.y;
    const rawDist = Math.hypot(rawDx, rawDy);
    const dirAngle = rawDist > 2 ? Math.atan2(rawDy, rawDx) : this.player.facingAngle;
    const clampedDist = Math.max(48, Math.min(STONE_MAX_THROW_DIST, rawDist > 2 ? rawDist : 165));

    const landX = Math.max(24, Math.min(WIDTH - 24, this.player.x + Math.cos(dirAngle) * clampedDist));
    const landY = Math.max(24, Math.min(HEIGHT - 24, this.player.y + Math.sin(dirAngle) * clampedDist));

    // In tutorial Step 4, steer any throw cleanly toward the open right lure spot so the creature always moves off the ember
    let finalLandX = landX;
    let finalLandY = landY;
    if (this.isTutorial && this.tutorialStep === 4) {
      const h = this.hunters[0];
      if (!h || Math.hypot(finalLandX - h.x, finalLandY - h.y) < 70 || finalLandX < 430) {
        finalLandX = 524;
        finalLandY = 148;
      }
    }

    // If hiding in an alcove, tossing a stone slips it right past the lip
    if (this.activeAlcove) {
      this.activeAlcove = null;
    }

    this.stonesLeft -= 1;
    this.throwPulseTimer = 0.28;
    const duration = 0.24 + (clampedDist / STONE_MAX_THROW_DIST) * 0.28;
    this.thrownStones.push({
      startX: this.player.x,
      startY: this.player.y,
      targetX: finalLandX,
      targetY: finalLandY,
      x: this.player.x,
      y: this.player.y,
      age: 0,
      duration,
      landed: false,
      fadeTimer: 2.6,
    });
    // Only turn toward throw when standing still so moving direction is never interrupted
    if (
      !this.pointer.active &&
      this.touchMoveX === 0 &&
      this.touchMoveY === 0 &&
      !this.keys.has('ArrowLeft') &&
      !this.keys.has('ArrowRight') &&
      !this.keys.has('ArrowUp') &&
      !this.keys.has('ArrowDown') &&
      !this.keys.has('KeyA') &&
      !this.keys.has('KeyD') &&
      !this.keys.has('KeyW') &&
      !this.keys.has('KeyS')
    ) {
      this.player.facingAngle = dirAngle;
    }
    this.audio.playStoneThrowWhoosh();
    this.emitKeysIfChanged();
    this.emitState();
  }

  showScreen(mode: ScreenMode): void {
    // Keep the level menu locked until the compulsory tutorial is finished
    if (mode === 'levels' && !this.saveState.tutorialCompleted) {
      return;
    }
    this.screenMode = mode;
    if (mode === 'mainMenu') {
      this.isTutorial = false;
      this.tutorialStep = 0;
      this.tutorialFeedback = null;
      this.tutorialFeedbackTimer = 0;
    }
    this.releaseAllInputs();
    this.audio.applyVolume(this.saveState, this.screenMode);
    this.emitState();
  }

  openSettings(returnTo: ScreenMode): void {
    this.settingsReturnTo = returnTo;
    this.showScreen('settings');
  }

  startFromMenu(): void {
    this.audio.init(this.saveState, 'story');
    if (!this.saveState.tutorialCompleted) {
      this.startStory(false);
    } else {
      this.startUnlockedLevel();
    }
  }

  startStory(fromMenu: boolean): void {
    this.storySlide = 0;
    this.storyFromMenu = fromMenu;
    this.isTutorial = false;
    this.tutorialStep = 0;
    this.audio.init(this.saveState, 'story');
    this.showScreen('story');
    this.audio.playStorySlideTurn(false);
  }

  advanceStory(): void {
    if (this.screenMode !== 'story') return;
    if (this.storySlide < STORY_SLIDES.length - 1) {
      this.storySlide += 1;
      this.audio.playStorySlideTurn(Boolean(STORY_SLIDES[this.storySlide]?.isJournal));
      this.emitState();
    } else {
      this.finishStory();
    }
  }

  skipStory(): void {
    if (this.screenMode !== 'story') return;
    this.finishStory();
  }

  private finishStory(): void {
    if (this.storyFromMenu && this.saveState.tutorialCompleted) {
      this.showScreen('mainMenu');
    } else {
      this.startTutorial();
    }
  }

  startTutorial(): void {
    this.isTutorial = true;
    this.tutorialStep = 1;
    this.tutorialPathRevealed = false;
    this.tutorialStoneTimer = 0;
    this.tutorialWakeResetTimer = 0;
    this.tutorialFeedback = null;
    this.tutorialFeedbackTimer = 0;
    this.audio.init(this.saveState, 'playing');
    this.setupTutorialChamber();
    this.showScreen('playing');
    this.audio.resetBeatTimer();
  }

  startLevel(levelIndex: number): void {
    if (!this.saveState.tutorialCompleted) {
      this.startTutorial();
      return;
    }
    this.isTutorial = false;
    this.tutorialStep = 0;
    this.audio.init(this.saveState, 'playing');
    this.setupLevel(levelIndex);
    this.showScreen('playing');
    this.audio.resetBeatTimer();
  }

  startUnlockedLevel(): void {
    this.startLevel(this.saveState.unlockedLevel);
  }

  restartLevel(): void {
    if (this.isTutorial) {
      this.startTutorial();
    } else {
      this.startLevel(this.currentLevel);
    }
  }

  continueFromEnd(): void {
    if (this.endOutcome === 'lost') {
      this.startLevel(this.currentLevel);
    } else if (this.endOutcome === 'cleared') {
      this.startLevel(this.currentLevel + 1);
    } else {
      this.startLevel(0);
    }
  }

  setVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    this.saveState.volume = clamped;
    if (clamped > 0 && this.saveState.muted) {
      this.saveState.muted = false;
    }
    this.persistSave();
    this.audio.applyVolume(this.saveState, this.screenMode);
    this.emitState();
  }

  toggleMute(): void {
    this.saveState.muted = !this.saveState.muted;
    this.persistSave();
    this.audio.applyVolume(this.saveState, this.screenMode);
    this.emitState();
  }

  toggleReduceJumpscares(): void {
    this.saveState.reduceJumpscares = !this.saveState.reduceJumpscares;
    this.persistSave();
    this.emitState();
  }

  setBrightness(brightness: number): void {
    this.saveState.brightness = Math.max(0.7, Math.min(1.65, brightness));
    this.applyBrightnessFilter();
    this.persistSave();
    this.emitState();
  }

  setMobileButtonSize(size: number): void {
    this.saveState.mobileButtonSize = Math.max(0.85, Math.min(1.35, Math.round(size * 20) / 20));
    this.persistSave();
    this.emitState();
  }

  setMobileOpacity(opacity: number): void {
    this.saveState.mobileOpacity = Math.max(0.45, Math.min(1.0, Math.round(opacity * 20) / 20));
    this.persistSave();
    this.emitState();
  }

  toggleLeftHanded(): void {
    this.saveState.leftHanded = !this.saveState.leftHanded;
    this.persistSave();
    this.emitState();
  }

  toggleVibration(): void {
    this.saveState.vibration = !this.saveState.vibration;
    this.persistSave();
    if (this.saveState.vibration) {
      this.vibrate(20);
    }
    this.emitState();
  }

  triggerCall(): void {
    if (this.screenMode !== 'playing' || this.callCooldown > 0) return;

    this.activeAlcove = null;
    this.callsUsed += 1;
    this.callPulseTimer = 0.28;
    this.callCooldown = CALL_COOLDOWN;
    this.rings.push({
      x: this.player.x,
      y: this.player.y,
      radius: this.player.radius,
      hitObstacles: new Set(),
      hitHunters: new Set(),
      hitPools: new Set(),
      hitPatches: new Set(),
    });
    this.caveWaves.push({
      x: this.player.x,
      y: this.player.y,
      radius: this.player.radius,
      age: 0,
    });
    this.audio.playCallTone();
    this.vibrate(18);
    this.emitCooldown(1);
    this.emitHudTimers();
    this.emitKeysIfChanged();

    if (this.isTutorial && this.tutorialStep === 3) {
      this.tutorialPathRevealed = true;
      this.tutorialStep = 4;
      this.tutorialFeedback = null;
      this.tutorialFeedbackTimer = 0;
      const h = this.hunters[0];
      if (h) {
        h.sleeping = false;
        h.x = 398;
        h.y = 148;
        h.litTimer = 3.2;
        h.target = null;
        h.investigateTimer = 0;
        h.wanderAngle = Math.PI * 0.5;
        h.angle = Math.PI * 0.5;
      }
      for (const ob of this.obstacles) {
        ob.litTimer = Math.max(ob.litTimer, 3.0);
      }
      this.emitState();
    }

    // Occasional close face revealed by the returning call ring (shares the 2-per-level cap)
    if (
      this.canTriggerLevelEvent(this.player.x, this.player.y) &&
      this.levelElapsed > 5 &&
      Math.random() < 0.48
    ) {
      const dist = 56 + Math.random() * 16;
      const fx = Math.max(28, Math.min(WIDTH - 28, this.player.x + Math.cos(this.player.facingAngle) * dist));
      const fy = Math.max(28, Math.min(HEIGHT - 28, this.player.y + Math.sin(this.player.facingAngle) * dist));
      this.ringFace = {
        phase: 'pending',
        timer: 0.46 + Math.random() * 0.24,
        x: fx,
        y: fy,
        angle: this.player.facingAngle + Math.PI * 0.5,
      };
      this.registerLevelEvent(fx, fy);
    } else if (this.mimicCall.cooldown <= 0 && this.hunters.length > 0 && Math.random() < 0.7) {
      let chosen: Hunter | null = null;
      for (const h of this.hunters) {
        if (Math.hypot(h.x - this.player.x, h.y - this.player.y) > 105) {
          chosen = h;
          break;
        }
      }
      if (chosen) {
        this.mimicCall.pending = true;
        this.mimicCall.timer = 1.45 + Math.random() * 1.35;
        this.mimicCall.cooldown = 5.5;
        this.mimicCall.hunterRef = chosen;
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
    this.audio.destroy();
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      if (this.screenMode === 'playing') {
        e.preventDefault();
        this.pausePulseTimer = 0.22;
        this.emitKeysIfChanged();
        this.showScreen('paused');
        return;
      } else if (this.screenMode === 'paused') {
        e.preventDefault();
        this.showScreen('playing');
        return;
      }
    }

    if (this.screenMode === 'story') {
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        this.advanceStory();
      }
      return;
    }

    if (this.screenMode !== 'playing') return;

    if (e.code === 'KeyH' && !e.repeat) {
      e.preventDefault();
      this.toggleControlsGuide();
      return;
    }

    if (e.code === 'KeyF' && !e.repeat) {
      e.preventDefault();
      this.triggerStoneThrow();
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key) || e.code === 'Space') {
      e.preventDefault();
    }
    if (e.code === 'Space') {
      this.triggerCall();
    }
    this.keys.add(e.code);
    this.shiftHeld = e.shiftKey || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    this.emitKeysIfChanged();
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    this.shiftHeld = e.shiftKey || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    this.emitKeysIfChanged();
  };

  private handleBlur = (): void => {
    this.releaseAllInputs();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.releaseAllInputs();
    }
  };

  private readSafeAreaInsets(): { top: number; right: number; bottom: number; left: number } {
    if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) {
      return { top: 0, right: 0, bottom: 0, left: 0 };
    }
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;inset:0;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);visibility:hidden;pointer-events:none;';
    document.body.appendChild(probe);
    const cs = window.getComputedStyle(probe);
    const top = parseFloat(cs.paddingTop) || 0;
    const right = parseFloat(cs.paddingRight) || 0;
    const bottom = parseFloat(cs.paddingBottom) || 0;
    const left = parseFloat(cs.paddingLeft) || 0;
    document.body.removeChild(probe);
    return { top, right, bottom, left };
  }

  private resizeCanvas = (): void => {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width || window.innerWidth || WIDTH);
    const cssH = Math.max(1, rect.height || window.innerHeight || HEIGHT);
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const targetW = Math.max(1, Math.round(cssW * dpr));
    const targetH = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== targetW) this.canvas.width = targetW;
    if (this.canvas.height !== targetH) this.canvas.height = targetH;

    // Single uniform scale for both X and Y so the entire 800x600 play chamber fits cleanly
    const scale = Math.min(cssW / WIDTH, cssH / HEIGHT);
    const offsetX = (cssW - WIDTH * scale) * 0.5;
    const offsetY = (cssH - HEIGHT * scale) * 0.5;
    const minX = -offsetX / scale;
    const minY = -offsetY / scale;
    const maxX = (cssW - offsetX) / scale;
    const maxY = (cssH - offsetY) / scale;

    this.view = {
      cssW,
      cssH,
      dpr,
      scale,
      offsetX,
      offsetY,
      minX,
      minY,
      maxX,
      maxY,
      w: maxX - minX,
      h: maxY - minY,
    };
    this.safeInsets = this.readSafeAreaInsets();
  };

  private getCanvasPoint(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    return {
      x: (localX - this.view.offsetX) / this.view.scale,
      y: (localY - this.view.offsetY) / this.view.scale,
    };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.unlockAudio();
    if (this.screenMode !== 'playing') return;

    const pt = this.getCanvasPoint(e);
    this.cursorX = pt.x;
    this.cursorY = pt.y;
    this.hasCursorPos = true;

    // Right click throws a stone toward the cursor without touching movement pointer state
    if (e.button === 2) {
      e.preventDefault();
      this.triggerStoneThrow(pt.x, pt.y);
      return;
    }

    // Left hold / canvas touch moves smoothly toward the pointer clamped to the play chamber
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    this.pointer.active = true;
    this.pointer.id = e.pointerId;
    this.pointer.x = Math.max(this.player.radius, Math.min(WIDTH - this.player.radius, pt.x));
    this.pointer.y = Math.max(this.player.radius, Math.min(HEIGHT - this.player.radius, pt.y));
    this.shiftHeld = e.shiftKey || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    this.emitKeysIfChanged();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const pt = this.getCanvasPoint(e);
    if (e.pointerType === 'mouse') {
      this.cursorX = pt.x;
      this.cursorY = pt.y;
      this.hasCursorPos = true;
    }
    if (this.screenMode !== 'playing' || !this.pointer.active || e.pointerId !== this.pointer.id) return;
    this.shiftHeld = e.shiftKey || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    this.pointer.x = Math.max(this.player.radius, Math.min(WIDTH - this.player.radius, pt.x));
    this.pointer.y = Math.max(this.player.radius, Math.min(HEIGHT - this.player.radius, pt.y));
  };

  private handleOrientationChange = (): void => {
    this.releaseAllInputs();
    this.resizeCanvas();
  };

  private handlePointerEnd = (e: PointerEvent): void => {
    if (e.type === 'pointercancel') {
      this.releaseAllInputs();
      return;
    }
    if (e.pointerId === this.pointer.id || e.type === 'lostpointercapture') {
      this.pointer.active = false;
      this.pointer.id = null;
      this.emitKeysIfChanged();
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('resize', this.resizeCanvas);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    document.addEventListener('fullscreenchange', this.resizeCanvas);
    document.addEventListener('webkitfullscreenchange', this.resizeCanvas as EventListener);
    window.visualViewport?.addEventListener('resize', this.resizeCanvas);
    window.addEventListener('pointerup', this.handlePointerEnd);
    window.addEventListener('pointercancel', this.handlePointerEnd);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerEnd);
    this.canvas.addEventListener('pointercancel', this.handlePointerEnd);
    this.canvas.addEventListener('lostpointercapture', this.handlePointerEnd);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
      this.resizeObserver.observe(this.canvas);
    }
  }

  private unbindEvents(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('resize', this.resizeCanvas);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    document.removeEventListener('fullscreenchange', this.resizeCanvas);
    document.removeEventListener('webkitfullscreenchange', this.resizeCanvas as EventListener);
    window.visualViewport?.removeEventListener('resize', this.resizeCanvas);
    window.removeEventListener('pointerup', this.handlePointerEnd);
    window.removeEventListener('pointercancel', this.handlePointerEnd);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerEnd);
    this.canvas.removeEventListener('pointercancel', this.handlePointerEnd);
    this.canvas.removeEventListener('lostpointercapture', this.handlePointerEnd);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }

  private initAmbientParticles(): void {
    this.waterDrops.length = 0;
    this.waterRipples.length = 0;
    this.dustMotes.length = 0;
    this.emberSparks.length = 0;
    this.doorDustParticles.length = 0;

    const dropCount = this.lowDetailMode ? 3 : 6;
    for (let i = 0; i < dropCount; i++) {
      this.spawnWaterDrop(true);
    }

    const dustCount = this.lowDetailMode ? 14 : 34;
    for (let i = 0; i < dustCount; i++) {
      this.dustMotes.push({
        x: Math.random() * WIDTH,
        y: Math.random() * HEIGHT,
        vx: (Math.random() - 0.5) * 7,
        vy: -2 - Math.random() * 4.5,
        radius: 0.7 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private spawnWaterDrop(initial: boolean): void {
    const usePool = Math.random() < 0.65 && this.blackPools.length > 0;
    let x: number;
    let startY: number;
    let targetY: number;
    let inPool = false;

    if (usePool) {
      const pool = this.blackPools[Math.floor(Math.random() * this.blackPools.length)];
      x = pool.x + (Math.random() - 0.5) * pool.rx * 1.05;
      startY = 26 + Math.random() * 20;
      targetY = pool.y + (Math.random() - 0.5) * pool.ry * 0.85;
      inPool = true;
    } else {
      const sources = this.caveScene.stalactiteDrops;
      const src = sources[Math.floor(Math.random() * sources.length)];
      x = src ? src.x : 60 + Math.random() * (WIDTH - 120);
      startY = src ? src.y : 32;
      targetY = 180 + Math.random() * (HEIGHT - 240);
    }

    this.waterDrops.push({
      x,
      y: initial ? startY + Math.random() * (targetY - startY) : startY,
      vy: 20 + Math.random() * 25,
      targetY,
      inPool,
      delay: initial ? Math.random() * 1.4 : 0.5 + Math.random() * 2.2,
    });
  }

  private spawnDoorDust(): void {
    for (let i = 0; i < 22; i++) {
      this.doorDustParticles.push({
        x: this.exitDoor.x + (Math.random() - 0.5) * (this.exitDoor.width + 14),
        y: 4 + Math.random() * 12,
        vx: (Math.random() - 0.5) * 16,
        vy: 14 + Math.random() * 24,
        size: 1 + Math.random() * 1.6,
        age: 0,
        life: 0.9 + Math.random() * 0.8,
      });
    }
  }

  private isSpotClear(x: number, y: number, radius: number, extraPadding = 12): boolean {
    if (
      x < radius + extraPadding ||
      x > WIDTH - radius - extraPadding ||
      y < radius + extraPadding ||
      y > HEIGHT - radius - extraPadding
    ) {
      return false;
    }
    for (const ob of this.obstacles) {
      if (Math.hypot(x - ob.x, y - ob.y) > ob.boundR + radius + extraPadding) continue;
      if (pointInPolygon(x, y, ob.worldPoly)) return false;
      const cp = closestPointOnPolygon(x, y, ob.worldPoly);
      if (cp.dist < radius + extraPadding) return false;
    }
    return true;
  }

  private createEmbers(count: number): void {
    this.embers.length = 0;

    for (let i = 0; i < count; i++) {
      let placed = false;

      for (let attempt = 0; attempt < 350; attempt++) {
        const x = 44 + Math.random() * (WIDTH - 88);
        const y = 44 + Math.random() * (HEIGHT - 88);

        if (!this.isSpotClear(x, y, EMBER_RADIUS, 16)) continue;
        if (!this.isOutsideHudCorner(x, y)) continue;
        if (Math.hypot(x - this.player.x, y - this.player.y) < 120) continue;
        if (Math.hypot(x - this.exitDoor.x, y - this.exitDoor.y) < 85) continue;

        let tooClose = false;
        for (const other of this.embers) {
          if (Math.hypot(x - other.x, y - other.y) < 145) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        this.embers.push({
          x,
          y,
          radius: EMBER_RADIUS,
          collected: false,
          phase: Math.random() * Math.PI * 2,
          sparkTimer: Math.random() * 0.25,
        });
        placed = true;
        break;
      }

      if (!placed) {
        const fallbacks: Array<[number, number]> = [
          [130, 480],
          [670, 150],
          [140, 150],
          [400, 500],
          [520, 470],
        ];
        const [fx, fy] = fallbacks[i % fallbacks.length];
        this.embers.push({
          x: fx,
          y: fy,
          radius: EMBER_RADIUS,
          collected: false,
          phase: i * 1.4,
          sparkTimer: 0.1,
        });
      }
    }
  }

  private createPages(count: number): void {
    this.pages.length = 0;
    const notes = JOURNAL_NOTES[this.currentLevel] ?? JOURNAL_NOTES[0];
    for (let i = 0; i < count; i++) {
      let placed = false;
      for (let attempt = 0; attempt < 250; attempt++) {
        const x = 52 + Math.random() * (WIDTH - 104);
        const y = 52 + Math.random() * (HEIGHT - 104);
        if (!this.isSpotClear(x, y, 7, 14)) continue;
        if (!this.isOutsideHudCorner(x, y)) continue;
        if (Math.hypot(x - this.player.x, y - this.player.y) < 95) continue;

        let tooClose = false;
        for (const p of this.pages) {
          if (Math.hypot(x - p.x, y - p.y) < 150) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        this.pages.push({
          x,
          y,
          angle: (Math.random() - 0.5) * 1.2,
          collected: false,
          litTimer: 0,
          noteText: notes[i % notes.length],
        });
        placed = true;
        break;
      }
      if (!placed) {
        this.pages.push({
          x: 110 + i * 210,
          y: 440,
          angle: 0.2 * i,
          collected: false,
          litTimer: 0,
          noteText: notes[i % notes.length],
        });
      }
    }
  }

  private createOilFlasks(count: number): void {
    this.oilFlasks.length = 0;
    for (let i = 0; i < count; i++) {
      let placed = false;
      for (let attempt = 0; attempt < 220; attempt++) {
        const x = 58 + Math.random() * (WIDTH - 116);
        const y = 58 + Math.random() * (HEIGHT - 116);
        if (!this.isSpotClear(x, y, OIL_FLASK_RADIUS, 16)) continue;
        if (!this.isOutsideHudCorner(x, y)) continue;
        if (Math.hypot(x - this.player.x, y - this.player.y) < 110) continue;
        if (this.oilFlasks.some((f) => Math.hypot(x - f.x, y - f.y) < 190)) continue;
        if (this.embers.some((e) => Math.hypot(x - e.x, y - e.y) < 42)) continue;
        this.oilFlasks.push({
          x,
          y,
          radius: OIL_FLASK_RADIUS,
          collected: false,
          phase: Math.random() * Math.PI * 2,
          litTimer: 0,
        });
        placed = true;
        break;
      }
      if (!placed) {
        this.oilFlasks.push({
          x: i === 0 ? 155 : 590,
          y: i === 0 ? 290 : 190,
          radius: OIL_FLASK_RADIUS,
          collected: false,
          phase: i * 1.9,
          litTimer: 0,
        });
      }
    }
  }

  private createAlcoves(count: number): void {
    this.alcoves.length = 0;
    if (count <= 0) return;

    const candidates: Array<{ side: 'left' | 'right'; x: number; y: number }> = [
      { side: 'left', x: 18, y: 245 + Math.random() * 110 },
      { side: 'right', x: WIDTH - 18, y: 175 + Math.random() * 115 },
    ];
    for (let i = 0; i < Math.min(count, candidates.length); i++) {
      const c = candidates[i];
      this.alcoves.push({
        side: c.side,
        x: c.x,
        y: c.y,
        width: 28,
        height: 46,
        litTimer: 0,
      });
    }
  }

  private createGoldenEmber(enabled: boolean): void {
    this.goldenEmber = null;
    if (!enabled) return;

    // Place near the first hunter's patrol region for a risky reward
    const anchor = this.hunters[0] ?? { x: WIDTH * 0.72, y: HEIGHT * 0.3 };
    for (let attempt = 0; attempt < 260; attempt++) {
      const dist = 54 + Math.random() * 95;
      const ang = Math.random() * Math.PI * 2;
      const x = Math.max(54, Math.min(WIDTH - 54, anchor.x + Math.cos(ang) * dist));
      const y = Math.max(54, Math.min(HEIGHT - 54, anchor.y + Math.sin(ang) * dist));
      if (!this.isSpotClear(x, y, GOLDEN_EMBER_RADIUS, 16)) continue;
      if (!this.isOutsideHudCorner(x, y)) continue;
      if (Math.hypot(x - this.player.x, y - this.player.y) < 165) continue;
      if (this.embers.some((e) => Math.hypot(x - e.x, y - e.y) < 55)) continue;
      this.goldenEmber = {
        x,
        y,
        radius: GOLDEN_EMBER_RADIUS,
        collected: false,
        phase: Math.random() * Math.PI * 2,
        sparkTimer: 0.12,
        litTimer: 0,
      };
      return;
    }

    // Safe risky fallback away from player spawn and HUD corner
    this.goldenEmber = {
      x: 680,
      y: 130,
      radius: GOLDEN_EMBER_RADIUS,
      collected: false,
      phase: 0.6,
      sparkTimer: 0.12,
      litTimer: 0,
    };
  }

  private getLimbIdealPos(hunter: Hunter, limb: HunterLimb): { x: number; y: number } {
    const cos = Math.cos(hunter.angle);
    const sin = Math.sin(hunter.angle);
    return {
      x: hunter.x + limb.idealForward * cos - limb.idealSide * sin,
      y: hunter.y + limb.idealForward * sin + limb.idealSide * cos,
    };
  }

  private computeSoundOcclusion(px: number, py: number, sx: number, sy: number): number {
    const abx = sx - px;
    const aby = sy - py;
    const abLenSq = abx * abx + aby * aby;
    if (abLenSq < 1) return 0;

    let occlusion = 0;
    for (const ob of this.obstacles) {
      if (ob.boundR < 22) continue;
      const t = Math.max(0, Math.min(1, ((ob.x - px) * abx + (ob.y - py) * aby) / abLenSq));
      if (t <= 0.05 || t >= 0.95) continue;
      const cx = px + abx * t;
      const cy = py + aby * t;
      const d = Math.hypot(ob.x - cx, ob.y - cy);
      const effR = ob.boundR * 0.82;
      if (d < effR) {
        const hitStrength = Math.min(1, (effR - d) / Math.max(10, effR * 0.55));
        occlusion = Math.max(occlusion, 0.35 + hitStrength * 0.65);
      }
    }
    return Math.min(1, occlusion);
  }

  private hasActiveLevelEvent(): boolean {
    return (
      this.edgeEvent.active ||
      this.ceilingDrop.phase !== 'idle' ||
      this.boulderHand.phase !== 'idle' ||
      this.ringFace.phase !== 'idle'
    );
  }

  private canTriggerLevelEvent(x: number, y: number): boolean {
    if (this.levelEventCount >= 2) return false;
    if (this.eventCooldown > 0) return false;
    if (this.hasActiveLevelEvent()) return false;
    if (Math.hypot(x - this.lastEventPos.x, y - this.lastEventPos.y) < 150) return false;
    return true;
  }

  private registerLevelEvent(x: number, y: number): void {
    this.levelEventCount += 1;
    this.eventCooldown = 18 + Math.random() * 12;
    this.lastEventPos = { x, y };
  }

  private applyImpact(sourceX: number, sourceY: number, strength: number): void {
    const reduce = this.saveState.reduceJumpscares;
    const scale = reduce ? 0.38 : 1;
    this.shakeTimer = Math.max(this.shakeTimer, reduce ? 0.24 : 0.42);
    this.shakeIntensity = Math.max(this.shakeIntensity, strength * 5.2 * scale);

    const dx = this.player.x - sourceX;
    const dy = this.player.y - sourceY;
    const len = Math.max(1, Math.hypot(dx, dy));
    const push = (reduce ? 62 : 128) * strength;
    this.stumbleVelX = (dx / len) * push;
    this.stumbleVelY = (dy / len) * push;
    this.stumbleTimer = reduce ? 0.2 : 0.34;
    this.audio.playCharacterGasp();
  }

  private findNearestGrip(
    x: number,
    y: number,
    maxDist: number
  ): { obstacle: Obstacle | null; x: number; y: number; isWall: boolean } | null {
    let bestOb: Obstacle | null = null;
    let bestDist = maxDist;
    let gx = x;
    let gy = y;
    let isWall = false;

    for (const ob of this.obstacles) {
      if (Math.hypot(x - ob.x, y - ob.y) > ob.boundR + maxDist) continue;
      const cp = closestPointOnPolygon(x, y, ob.worldPoly);
      if (cp.dist < bestDist) {
        bestDist = cp.dist;
        bestOb = ob;
        gx = cp.x;
        gy = cp.y;
        isWall = false;
      }
    }

    const wallPad = 14;
    const wallReach = Math.min(maxDist, 24);
    const wallChecks: Array<[number, number, number]> = [
      [x, wallPad, Math.abs(y - wallPad)],
      [x, HEIGHT - wallPad, Math.abs(y - (HEIGHT - wallPad))],
      [wallPad, y, Math.abs(x - wallPad)],
      [WIDTH - wallPad, y, Math.abs(x - (WIDTH - wallPad))],
    ];
    for (const [wx, wy, d] of wallChecks) {
      if (d <= wallReach && d < bestDist) {
        bestDist = d;
        bestOb = null;
        gx = Math.max(wallPad, Math.min(WIDTH - wallPad, wx));
        gy = Math.max(wallPad, Math.min(HEIGHT - wallPad, wy));
        isWall = true;
      }
    }

    if (bestOb || isWall) {
      return { obstacle: bestOb, x: gx, y: gy, isWall };
    }
    return null;
  }

  private createHunterLimbs(hunter: Hunter): HunterLimb[] {
    const defs = [
      { key: 'armL', isArm: true, side: -1, rootForward: 6, rootSide: -3.6, idealForward: 16, idealSide: -10.5, len1: 9.5, len2: 10.5, bend: -1 },
      { key: 'armR', isArm: true, side: 1, rootForward: 6, rootSide: 3.6, idealForward: 16, idealSide: 10.5, len1: 9.5, len2: 10.5, bend: 1 },
      { key: 'legL', isArm: false, side: -1, rootForward: -10, rootSide: -2.8, idealForward: -13, idealSide: -8.5, len1: 7.5, len2: 8.5, bend: -1 },
      { key: 'legR', isArm: false, side: 1, rootForward: -10, rootSide: 2.8, idealForward: -13, idealSide: 8.5, len1: 7.5, len2: 8.5, bend: 1 },
    ];

    return defs.map((d) => {
      const ideal = this.getLimbIdealPos(hunter, d as HunterLimb);
      const grip = d.isArm ? this.findNearestGrip(ideal.x, ideal.y, 13) : null;
      return {
        ...d,
        wx: grip ? grip.x : ideal.x,
        wy: grip ? grip.y : ideal.y,
        fromX: ideal.x,
        fromY: ideal.y,
        toX: grip ? grip.x : ideal.x,
        toY: grip ? grip.y : ideal.y,
        stepping: false,
        stepT: 1,
        grippedObstacle: grip ? grip.obstacle : null,
      };
    });
  }

  private createHunters(count: number): void {
    this.hunters.length = 0;
    const corners: Array<[number, number]> = [
      [75, 75],
      [WIDTH - 75, HEIGHT - 75],
      [WIDTH - 75, 75],
      [75, HEIGHT - 75],
    ];

    for (let i = 0; i < count; i++) {
      const [cx, cy] = corners[i % corners.length];
      let spawnX = cx;
      let spawnY = cy;
      let found = false;

      for (let r = 0; r <= 140 && !found; r += 16) {
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
          const x = cx + Math.cos(a) * r;
          const y = cy + Math.sin(a) * r;
          if (Math.hypot(x - this.player.x, y - this.player.y) <= 220) continue;
          if (!this.isSpotClear(x, y, 10, 12)) continue;

          let nearHunter = false;
          for (const other of this.hunters) {
            if (Math.hypot(x - other.x, y - other.y) < 110) {
              nearHunter = true;
              break;
            }
          }
          if (nearHunter) continue;

          spawnX = x;
          spawnY = y;
          found = true;
          break;
        }
      }

      const wanderAngle = Math.random() * Math.PI * 2;
      const mottles: HunterMottle[] = [];
      for (let m = 0; m < 6; m++) {
        mottles.push({
          x: -9 + Math.random() * 16,
          y: (Math.random() - 0.5) * 6,
          rx: 1.4 + Math.random() * 1.8,
          ry: 0.9 + Math.random() * 1.3,
          dark: Math.random() > 0.35,
        });
      }

      const hunter: Hunter = {
        x: spawnX,
        y: spawnY,
        radius: 10,
        angle: wanderAngle,
        headAngle: wanderAngle,
        headTilt: 0,
        wanderAngle,
        wanderTimer: 2 + Math.random() * 2,
        burstActive: true,
        burstTimer: 0.5 + Math.random() * 0.4,
        listenTimer: 0,
        target: null,
        investigateTimer: 0,
        litTimer: 0,
        breathPhase: Math.random() * Math.PI * 2,
        nextBreathAudio: 1.2 + Math.random() * 1.5,
        nextClickAudio: 0.4 + Math.random() * 0.8,
        nextGrowlAudio: 3.0 + Math.random() * 4.5,
        fingerTapPhase: Math.random() * Math.PI * 2,
        earPhase: Math.random() * Math.PI * 2,
        jawOpen: 0.14,
        moveAmount: 0,
        mottles,
        limbs: [],
        sleeping: this.levelConfig.mechanic === 'boneNest' && i >= 1,
      };
      hunter.limbs = this.createHunterLimbs(hunter);
      this.hunters.push(hunter);
    }
  }

  private createBoneClusters(): void {
    this.boneClusters.length = 0;
    if (this.levelConfig.mechanic !== 'boneNest') return;

    const makeCluster = (x: number, y: number, r: number): BoneCluster => {
      const count = 6 + Math.floor(Math.random() * 4);
      const bones: Array<{ x: number; y: number; angle: number; len: number }> = [];
      for (let b = 0; b < count; b++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.random() * r * 0.65;
        bones.push({
          x: Math.cos(a) * d,
          y: Math.sin(a) * d,
          angle: Math.random() * Math.PI,
          len: 6 + Math.random() * 9,
        });
      }
      return { x, y, r, bones, cracked: false, stepCool: 0, litTimer: 0 };
    };

    // Ring loose bone piles around each sleeping hunter's nest
    for (const h of this.hunters) {
      if (!h.sleeping) continue;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + Math.random() * 0.4;
        const dist = 36 + Math.random() * 20;
        const bx = Math.max(36, Math.min(WIDTH - 36, h.x + Math.cos(a) * dist));
        const by = Math.max(36, Math.min(HEIGHT - 36, h.y + Math.sin(a) * dist));
        this.boneClusters.push(makeCluster(bx, by, 15 + Math.random() * 5));
      }
    }

    // Extra dry bone clusters scattered along cave paths
    for (let i = 0; i < 9; i++) {
      for (let attempt = 0; attempt < 80; attempt++) {
        const bx = 46 + Math.random() * (WIDTH - 92);
        const by = 46 + Math.random() * (HEIGHT - 92);
        if (Math.hypot(bx - WIDTH / 2, by - HEIGHT / 2) < 62) continue;
        if (this.obstacles.some((ob) => Math.hypot(bx - ob.x, by - ob.y) < ob.boundR + 18)) continue;
        if (this.boneClusters.some((c) => Math.hypot(bx - c.x, by - c.y) < 52)) continue;
        this.boneClusters.push(makeCluster(bx, by, 14 + Math.random() * 6));
        break;
      }
    }
  }

  private setupLevel(levelIndex: number): void {
    this.currentLevel = levelIndex;
    this.levelConfig = LEVELS[this.currentLevel];

    this.player.x = WIDTH / 2;
    this.player.y = HEIGHT / 2;
    this.player.walkPhase = 0;
    this.player.strideActive = 0;
    this.player.facingAngle = -Math.PI / 2;
    this.player.crouch = 0;
    this.player.breathPhase = 0;
    this.player.lanternOil = 1.0;
    this.player.nearness = 0;
    this.player.screamCooldown = 0;
    this.player.spotCooldown = 0;
    this.player.pendingGaspTimer = 0;
    this.player.coveringMouth = 0;
    this.player.nextRapidBreath = 0.7;
    this.player.nextWhimper = 1.4;
    this.player.wasNearCreature = false;
    this.updateLanternWorldPos();

    this.obstacles = createObstaclesForLevel(this.currentLevel, this.levelConfig.rocks, this.player.radius, this.exitDoor);
    this.environment.precacheObstacles(this.obstacles);
    const patches = createFloorPatches(this.currentLevel, this.obstacles);
    this.gravelPatches = patches.gravelPatches;
    this.looseBeams = patches.looseBeams;

    this.createEmbers(this.levelConfig.embers);
    this.createPages(PAGES_PER_LEVEL);
    this.createHunters(this.levelConfig.hunters);
    this.createBoneClusters();
    this.createOilFlasks(this.currentLevel === 0 ? 0 : this.currentLevel === 1 ? 1 : 2);
    this.createAlcoves(this.currentLevel < 2 ? 0 : this.currentLevel === 2 ? 1 : 2);
    this.createGoldenEmber(this.currentLevel >= 3);

    this.blackPools = createBlackWaterPools(this.levelConfig.mechanic === 'flooded');
    for (const p of this.blackPools) {
      p.litTimer = 0;
    }
    this.initAmbientParticles();

    this.embersCollected = 0;
    this.pagesFound = 0;
    this.stonesLeft = STONES_PER_LEVEL;
    this.callsUsed = 0;
    this.goldenFound = false;
    this.activeAlcove = null;
    this.alcoveBreath = ALCOVE_BREATH_MAX;
    this.alcoveCooldown = 0;
    this.alcoveLowPulse = 0;
    this.scoreSummary = null;
    this.thrownStones.length = 0;
    this.collapsingRocks.length = 0;
    this.collapseCooldown = 3.8;
    this.collapsedRockCount = 0;
    this.breathPuffs.length = 0;
    this.breathPuffTimer = 0.65;
    this.fallingPebbles.length = 0;
    this.playerWetTimer = 0;
    this.limpTimer = 0;
    this.wasVeryCloseToHunter = false;
    this.exitDoor.open = false;
    this.exitDoor.openProgress = 0;

    this.rings.length = 0;
    this.caveWaves.length = 0;
    this.wetPrints.length = 0;
    this.callCooldown = 0;
    this.callPulseTimer = 0;
    this.throwPulseTimer = 0;
    this.pausePulseTimer = 0;
    this.nextCreakCooldown = 1.6;
    this.nextEmberCrackle = 0.3;
    this.nextRockfallTimer = 10 + Math.random() * 12;
    this.nextWindTimer = 4 + Math.random() * 5;
    this.ambientSilenceDuck = 1;
    this.lanternDim = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.stumbleVelX = 0;
    this.stumbleVelY = 0;
    this.stumbleTimer = 0;
    this.levelEventCount = 0;
    this.eventCooldown = 9 + Math.random() * 9;
    this.lastEventPos = { x: -999, y: -999 };
    this.ceilingDrop = { phase: 'idle', timer: 0, x: 0, y: 0, dropTimer: 0, dust: [] };
    this.boulderHand = { phase: 'idle', timer: 0, ox: 0, oy: 0, baseX: 0, baseY: 0, angle: 0, reach: 0 };
    this.ringFace = { phase: 'idle', timer: 0, x: 0, y: 0, angle: 0 };
    this.longSilence = { timer: 0, cooldown: 14 + Math.random() * 8 };
    this.phantomSteps = { active: false, timer: 0, cooldown: 12 + Math.random() * 10, stepTimer: 0, side: 1 };
    this.mimicCall = { pending: false, timer: 0, cooldown: 4, hunterRef: null };
    this.emitCooldown(0);
    this.emitHudTimers();

    this.levelElapsed = 0;
    this.edgeEvent.triggerAt = 12 + Math.random() * 16;
    this.edgeEvent.triggered = false;
    this.edgeEvent.active = false;
    this.edgeEvent.timer = 0;

    this.toastText = LEVEL_INTRO_LINES[this.currentLevel] ?? null;
    this.toastKind = this.toastText ? 'intro' : null;
    this.toastTimer = this.toastText ? 5.2 : 0;
    this.toastId += 1;

    this.keys.clear();
    this.shiftHeld = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchCreep = false;
    this.pointer.active = false;
    this.pointer.id = null;
    this.emitKeysIfChanged();
  }

  private triggerCaught(hunter: Hunter): void {
    this.screenMode = 'caught';
    this.edgeEvent.active = false;
    this.ceilingDrop.phase = 'idle';
    this.boulderHand.phase = 'idle';
    this.ringFace.phase = 'idle';
    this.ambientSilenceDuck = 0;
    this.lanternDim = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.caughtSequence = {
      timer: 0,
      startX: hunter.x,
      startY: hunter.y,
      breathedLeft: false,
      breathedRight: false,
      screeched: false,
      lanternOut: 0,
      swingAngle: 0,
    };
    this.pointer.active = false;
    this.keys.clear();
    this.vibrate(this.saveState.reduceJumpscares ? 60 : [90, 40, 140]);
    this.audio.playCaughtSequence(this.saveState.reduceJumpscares);
    this.emitHudTimers();
    this.emitState();
  }

  private showEndScreen(outcome: EndOutcome, heading: string, primaryLabel: string): void {
    this.endOutcome = outcome;
    this.endHeading = heading;
    this.endPrimaryLabel = primaryLabel;
    this.ambientSilenceDuck = 1;
    this.lanternDim = 0;
    this.showScreen('ended');
  }

  private resolveEntityObstacleCollisions(entity: { x: number; y: number; radius: number }, steerTangent: number): boolean {
    let hitObstacle = false;

    for (let iter = 0; iter < 3; iter++) {
      for (const ob of this.obstacles) {
        const dxBound = entity.x - ob.x;
        const dyBound = entity.y - ob.y;
        const maxD = ob.boundR + entity.radius;
        if (dxBound * dxBound + dyBound * dyBound > maxD * maxD) continue;

        const poly = ob.worldPoly;
        const inside = pointInPolygon(entity.x, entity.y, poly);
        const cp = closestPointOnPolygon(entity.x, entity.y, poly);

        if (inside) {
          hitObstacle = true;
          const outDx = cp.x - entity.x;
          const outDy = cp.y - entity.y;
          const outD = Math.hypot(outDx, outDy);
          if (outD > 0.0001) {
            entity.x = cp.x + (outDx / outD) * entity.radius;
            entity.y = cp.y + (outDy / outD) * entity.radius;
          } else {
            entity.x += entity.radius;
          }
        } else if (cp.dist < entity.radius) {
          hitObstacle = true;
          if (cp.dist > 0.0001) {
            const nx = (entity.x - cp.x) / cp.dist;
            const ny = (entity.y - cp.y) / cp.dist;
            const overlap = entity.radius - cp.dist;
            entity.x += nx * overlap;
            entity.y += ny * overlap;

            if (steerTangent) {
              entity.x += -ny * steerTangent;
              entity.y += nx * steerTangent;
            }
          } else {
            const dC = Math.max(0.001, Math.hypot(dxBound, dyBound));
            entity.x += (dxBound / dC) * entity.radius;
            entity.y += (dyBound / dC) * entity.radius;
          }
        }
      }

      entity.x = Math.max(entity.radius, Math.min(WIDTH - entity.radius, entity.x));
      entity.y = Math.max(entity.radius, Math.min(HEIGHT - entity.radius, entity.y));
    }

    return hitObstacle;
  }

  private isPointInWater(x: number, y: number): boolean {
    for (const p of this.blackPools) {
      const dx = (x - p.x) / p.rx;
      const dy = (y - p.y) / p.ry;
      if (dx * dx + dy * dy <= 0.94) return true;
    }
    return false;
  }

  private spawnWaterRipple(x: number, y: number, maxRadius: number, duration = 0.78, inPool = true): void {
    const cap = this.lowDetailMode ? 24 : 58;
    if (this.waterRipples.length >= cap) {
      this.waterRipples.shift();
    }
    this.waterRipples.push({
      x,
      y,
      radius: 2,
      maxRadius,
      age: 0,
      duration,
      inPool,
    });
  }

  private getPlayerSurfaceType(): SurfaceType {
    if (this.isPointInWater(this.player.x, this.player.y)) return 'water';
    for (const g of this.gravelPatches) {
      const dx = (this.player.x - g.x) / g.rx;
      const dy = (this.player.y - g.y) / g.ry;
      if (dx * dx + dy * dy <= 1.0) return 'gravel';
    }
    return 'stone';
  }

  private checkLooseBeamStep(): void {
    for (const b of this.looseBeams) {
      if (b.creakCool > 0) continue;
      const dx = this.player.x - b.x;
      const dy = this.player.y - b.y;
      const cos = Math.cos(-b.angle);
      const sin = Math.sin(-b.angle);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      if (Math.abs(lx) <= b.len * 0.5 + 3 && Math.abs(ly) <= b.width * 0.5 + 3) {
        b.creakCool = 0.65;
        this.audio.playLooseBeamCreak(this.player, b.x, b.y);
      }
    }
  }

  private triggerBoneCrunch(bx: number, by: number): void {
    this.audio.playBoneCrunch(this.player, bx, by);
    this.rings.push({
      x: bx,
      y: by,
      radius: 4,
      isLure: true,
      hitObstacles: new Set(),
      hitHunters: new Set(),
      hitPools: new Set(),
      hitPatches: new Set(),
    });
    for (const h of this.hunters) {
      const wakeDist = h.sleeping ? 480 : 320;
      if (Math.hypot(h.x - bx, h.y - by) <= wakeDist) {
        this.alertHunterToSound(h, bx, by, true);
      }
    }
  }

  private checkBoneStep(): void {
    for (const c of this.boneClusters) {
      if (c.stepCool > 0) continue;
      if (Math.hypot(this.player.x - c.x, this.player.y - c.y) <= c.r + this.player.radius * 0.7) {
        c.cracked = true;
        c.stepCool = 2.6;
        c.litTimer = Math.max(c.litTimer, this.levelConfig.fadeDuration);
        this.triggerBoneCrunch(c.x, c.y);
        return;
      }
    }
    if (this.levelConfig.mechanic === 'boneNest') {
      for (const ob of this.obstacles) {
        if (ob.type !== 'bones') continue;
        if (Math.hypot(this.player.x - ob.x, this.player.y - ob.y) <= ob.boundR + this.player.radius + 7) {
          if (Math.random() < 0.55) {
            this.triggerBoneCrunch(ob.x, ob.y);
          }
          return;
        }
      }
    }
  }

  private alertHunterToSound(hunter: Hunter, sx: number, sy: number, isFreshAlert: boolean): void {
    if (hunter.sleeping) {
      hunter.sleeping = false;
      hunter.listenTimer = 0.65;
      hunter.burstActive = true;
      hunter.target = { x: sx, y: sy };
      hunter.investigateTimer = 8.5;
      this.audio.playWetClick(this.player, hunter.x, hunter.y);
      return;
    }
    const wasIdle = !hunter.target;
    hunter.target = { x: sx, y: sy };
    hunter.investigateTimer = isFreshAlert ? 7.0 : 5.5;

    if ((wasIdle || isFreshAlert) && hunter.listenTimer <= 0) {
      hunter.listenTimer = 0.72;
      this.audio.playWetClick(this.player, hunter.x, hunter.y);
    }
  }

  private updateHunterLimbs(hunter: Hunter, dt: number, speed: number): void {
    const cos = Math.cos(hunter.angle);
    const sin = Math.sin(hunter.angle);
    const stepDur = speed > 60 ? 0.115 : 0.165;

    for (const limb of hunter.limbs) {
      if (limb.stepping) {
        limb.stepT = Math.min(1, limb.stepT + dt / stepDur);
        const raw = limb.stepT;
        const eased = raw * raw * (3 - 2 * raw);
        limb.wx = limb.fromX + (limb.toX - limb.fromX) * eased;
        limb.wy = limb.fromY + (limb.toY - limb.fromY) * eased;
        if (limb.stepT >= 1) {
          limb.stepping = false;
          const grip = limb.isArm ? this.findNearestGrip(limb.toX, limb.toY, 14) : null;
          limb.grippedObstacle = grip ? grip.obstacle : null;
          if (grip) {
            limb.wx = grip.x;
            limb.wy = grip.y;
          }
          const maxPrints = this.lowDetailMode ? 32 : 90;
          if (this.wetPrints.length >= maxPrints) {
            this.wetPrints.shift();
          }
          this.wetPrints.push({
            x: limb.wx,
            y: limb.wy,
            angle: hunter.angle,
            age: 0,
            maxAge: 14,
            isArm: limb.isArm,
          });
          if (this.isPointInWater(limb.wx, limb.wy)) {
            this.spawnWaterRipple(limb.wx, limb.wy, limb.isArm ? 16 : 20, 0.78, true);
          }
          // Small stones falling when the creature climbs/grips a rock nearby
          if (grip && Math.hypot(limb.wx - this.player.x, limb.wy - this.player.y) < 280 && Math.random() < 0.45) {
            const count = this.lowDetailMode ? 1 : 1 + Math.floor(Math.random() * 2);
            for (let p = 0; p < count; p++) {
              const px = limb.wx + (Math.random() - 0.5) * 14;
              const py = limb.wy - 12 - Math.random() * 14;
              this.fallingPebbles.push({
                x: px,
                y: py,
                vy: 38 + Math.random() * 28,
                targetY: limb.wy + 4 + Math.random() * 10,
                size: 1.1 + Math.random() * 1.1,
              });
            }
          }
          this.audio.playScrapingClaw(this.player, limb.wx, limb.wy, Boolean(grip));
        }
      }
    }

    const leadDist = hunter.moveAmount > 2 ? 5.5 : 0;
    const armL = hunter.limbs[0];
    const armR = hunter.limbs[1];
    const legL = hunter.limbs[2];
    const legR = hunter.limbs[3];

    const diagA = armL.stepping || legR.stepping;
    const diagB = armR.stepping || legL.stepping;

    for (let i = 0; i < hunter.limbs.length; i++) {
      const limb = hunter.limbs[i];
      if (limb.stepping) continue;

      const otherDiagBusy = i === 0 || i === 3 ? diagB : diagA;
      const ideal = this.getLimbIdealPos(hunter, limb);
      const dist = Math.hypot(ideal.x - limb.wx, ideal.y - limb.wy);
      const threshold = limb.isArm ? 9.5 : 8.2;

      if (dist > 18 || (dist > threshold && !otherDiagBusy)) {
        const targetBaseX = ideal.x + cos * leadDist;
        const targetBaseY = ideal.y + sin * leadDist;
        const grip = limb.isArm ? this.findNearestGrip(targetBaseX, targetBaseY, 14) : null;

        limb.stepping = true;
        limb.stepT = 0;
        limb.fromX = limb.wx;
        limb.fromY = limb.wy;
        limb.toX = grip ? grip.x : targetBaseX;
        limb.toY = grip ? grip.y : targetBaseY;
        limb.grippedObstacle = null;
      }
    }
  }

  private updateHunter(hunter: Hunter, dt: number, playerMovedFast: boolean): void {
    hunter.breathPhase += dt * (hunter.sleeping ? 1.05 : 2.2);
    hunter.earPhase += dt * (hunter.sleeping ? 1.8 : 6.5);

    if (hunter.litTimer > 0) {
      hunter.litTimer = Math.max(0, hunter.litTimer - dt);
    }

    if (hunter.sleeping) {
      const distToPlayer = Math.hypot(this.player.x - hunter.x, this.player.y - hunter.y);
      if (playerMovedFast && !this.activeAlcove && distToPlayer <= 66) {
        this.alertHunterToSound(hunter, this.player.x, this.player.y, true);
      } else {
        hunter.moveAmount = 0;
        hunter.headAngle = hunter.angle + Math.sin(hunter.breathPhase * 0.5) * 0.14;
        hunter.headTilt = 0.34;
        hunter.jawOpen = 0.06;
        hunter.nextBreathAudio -= dt;
        if (hunter.nextBreathAudio <= 0) {
          this.audio.playRattlingBreath(this.player, hunter.x, hunter.y);
          hunter.nextBreathAudio = 3.2 + Math.random() * 1.4;
        }
        return;
      }
    }

    if (playerMovedFast && !this.activeAlcove) {
      const distToPlayer = Math.hypot(this.player.x - hunter.x, this.player.y - hunter.y);
      if (distToPlayer <= CREATURE_HEAR_WALK_RADIUS) {
        this.alertHunterToSound(hunter, this.player.x, this.player.y, false);
      }
    }

    const baseInvestigate = this.levelConfig.hunterSpeed;
    const baseWander = baseInvestigate * 0.46;
    const currentWanderSpeed = baseWander + this.embersCollected * 5;
    const currentInvestigateSpeed = baseInvestigate + this.embersCollected * 10;

    let moveAngle = hunter.wanderAngle;
    let speed = 0;
    let isListening = false;

    if (hunter.listenTimer > 0) {
      hunter.listenTimer = Math.max(0, hunter.listenTimer - dt);
      isListening = true;
      speed = 0;
      if (hunter.listenTimer === 0 && hunter.target) {
        this.audio.playCreatureChargeShriek(this.player, hunter.x, hunter.y);
      }
    } else if (hunter.target) {
      const dx = hunter.target.x - hunter.x;
      const dy = hunter.target.y - hunter.y;
      const dist = Math.hypot(dx, dy);

      hunter.investigateTimer -= dt;
      if (dist <= 10 || hunter.investigateTimer <= 0) {
        hunter.target = null;
        hunter.burstActive = false;
        hunter.burstTimer = 0.55 + Math.random() * 0.4;
        hunter.wanderTimer = 1.5 + Math.random() * 2;
      } else {
        moveAngle = Math.atan2(dy, dx);
        hunter.burstTimer -= dt;
        if (hunter.burstTimer <= 0) {
          hunter.burstActive = !hunter.burstActive;
          hunter.burstTimer = hunter.burstActive
            ? 0.48 + Math.random() * 0.35
            : 0.1 + Math.random() * 0.08;
        }
        speed = hunter.burstActive ? currentInvestigateSpeed * 1.12 : currentInvestigateSpeed * 0.45;
      }
    }

    if (!hunter.target && !isListening) {
      hunter.wanderTimer -= dt;
      if (hunter.wanderTimer <= 0) {
        hunter.wanderAngle += (Math.random() - 0.5) * 1.8;
        hunter.wanderTimer = 2 + Math.random() * 2.8;
      }

      hunter.burstTimer -= dt;
      if (hunter.burstTimer <= 0) {
        hunter.burstActive = !hunter.burstActive;
        hunter.burstTimer = hunter.burstActive
          ? 0.45 + Math.random() * 0.35
          : 0.4 + Math.random() * 0.45;
      }

      moveAngle = hunter.wanderAngle;
      speed = hunter.burstActive ? currentWanderSpeed * 1.7 : 0;
    }

    const prevX = hunter.x;
    const prevY = hunter.y;

    if (speed > 0) {
      hunter.x += Math.cos(moveAngle) * speed * dt;
      hunter.y += Math.sin(moveAngle) * speed * dt;
    }

    let bouncedWall = false;
    if (hunter.x <= hunter.radius || hunter.x >= WIDTH - hunter.radius) bouncedWall = true;
    if (hunter.y <= hunter.radius || hunter.y >= HEIGHT - hunter.radius) bouncedWall = true;

    const hitObstacle = this.resolveEntityObstacleCollisions(
      hunter,
      hunter.target && speed > 0 ? 18 * dt : 0
    );

    if (!hunter.target && (hitObstacle || bouncedWall)) {
      hunter.wanderAngle += Math.PI * (0.45 + Math.random() * 0.5);
      hunter.wanderTimer = 1.2 + Math.random() * 1.6;
    }

    const actualDx = hunter.x - prevX;
    const actualDy = hunter.y - prevY;
    const actualMove = Math.hypot(actualDx, actualDy);
    hunter.moveAmount = actualMove / Math.max(dt, 0.001);

    if (actualMove > 0.05) {
      const desiredAngle = Math.atan2(actualDy, actualDx);
      hunter.angle += normalizeAngleDiff(desiredAngle, hunter.angle) * Math.min(1, dt * 8);
    }

    let targetHeadAngle = hunter.angle;
    let targetTilt = 0;
    if (hunter.target) {
      targetHeadAngle = Math.atan2(hunter.target.y - hunter.y, hunter.target.x - hunter.x);
      targetTilt = isListening ? 0.28 : 0.1;
    } else if (speed === 0) {
      targetHeadAngle = hunter.angle + Math.sin(this.visualTime * 1.1 + hunter.earPhase * 0.15) * 0.35;
      targetTilt = Math.sin(this.visualTime * 0.9) * 0.18;
    }

    hunter.headAngle += normalizeAngleDiff(targetHeadAngle, hunter.headAngle) * Math.min(1, dt * (isListening ? 9.5 : 4.5));
    hunter.headTilt += (targetTilt - hunter.headTilt) * Math.min(1, dt * 5);

    const targetJaw = hunter.target && !isListening ? 0.42 : isListening ? 0.24 : 0.12;
    hunter.jawOpen += (targetJaw - hunter.jawOpen) * Math.min(1, dt * 6);

    if (speed === 0 || isListening) {
      hunter.fingerTapPhase += dt * (isListening ? 11 : 5.5);
    }

    this.updateHunterLimbs(hunter, dt, speed);

    hunter.nextBreathAudio -= dt;
    if (hunter.nextBreathAudio <= 0) {
      this.audio.playRattlingBreath(this.player, hunter.x, hunter.y);
      hunter.nextBreathAudio = hunter.target ? 1.55 + Math.random() * 0.5 : 2.3 + Math.random() * 0.9;
    }

    if (speed === 0 || isListening) {
      hunter.nextClickAudio -= dt;
      if (hunter.nextClickAudio <= 0) {
        this.audio.playWetClick(this.player, hunter.x, hunter.y);
        hunter.nextClickAudio = isListening ? 0.28 + Math.random() * 0.2 : 0.9 + Math.random() * 1.2;
      }
    }

    hunter.nextGrowlAudio -= dt;
    if (hunter.nextGrowlAudio <= 0) {
      this.audio.playCreatureGrowl(this.player, hunter.x, hunter.y);
      hunter.nextGrowlAudio = hunter.target ? 2.5 + Math.random() * 2.5 : 4.5 + Math.random() * 4.5;
    }
  }

  private updateAtmosphereEvents(dt: number, playerMoved: boolean): void {
    // 1. Mimic call: distant hunter answers with an off-pitch echo and faint ring
    if (this.mimicCall.cooldown > 0) {
      this.mimicCall.cooldown = Math.max(0, this.mimicCall.cooldown - dt);
    }
    if (this.mimicCall.pending) {
      this.mimicCall.timer -= dt;
      if (this.mimicCall.timer <= 0) {
        this.mimicCall.pending = false;
        const h = this.mimicCall.hunterRef;
        if (h) {
          this.audio.playMimicCall(this.player, h.x, h.y);
          this.rings.push({
            x: h.x,
            y: h.y,
            radius: 10,
            isMimic: true,
            hitObstacles: new Set(),
            hitHunters: new Set([h]),
            hitPools: new Set(),
            hitPatches: new Set(),
          });
        }
        this.mimicCall.hunterRef = null;
      }
    }

    // 2. Trailing footsteps behind the player that stop when the player stops
    if (this.phantomSteps.active) {
      if (playerMoved) {
        this.phantomSteps.timer -= dt;
        this.phantomSteps.stepTimer -= dt;
        if (this.phantomSteps.stepTimer <= 0) {
          this.phantomSteps.side *= -1;
          const backAngle = this.player.facingAngle + Math.PI + this.phantomSteps.side * 0.35;
          const stepDist = 34 + Math.max(0, this.phantomSteps.timer) * 10;
          const px = this.player.x + Math.cos(backAngle) * stepDist;
          const py = this.player.y + Math.sin(backAngle) * stepDist;
          this.audio.playPhantomFootstep(this.player, px, py);
          this.phantomSteps.stepTimer = 0.42 + Math.random() * 0.14;
        }
      } else {
        // Stop immediately when player stops; keep a short wait before resuming on movement
        this.phantomSteps.stepTimer = Math.max(this.phantomSteps.stepTimer, 0.24);
      }
      if (this.phantomSteps.timer <= 0) {
        this.phantomSteps.active = false;
        this.phantomSteps.cooldown = 16 + Math.random() * 14;
      }
    } else if (playerMoved) {
      this.phantomSteps.cooldown -= dt;
      if (this.phantomSteps.cooldown <= 0 && this.player.nearness < 0.55) {
        this.phantomSteps.active = true;
        this.phantomSteps.timer = 1.8 + Math.random() * 0.9;
        this.phantomSteps.stepTimer = 0.12;
      }
    }

    // 3. Long silence just before a creature appears & slow lantern dim when close
    let minHunterDist = Infinity;
    for (const h of this.hunters) {
      const d = Math.hypot(h.x - this.player.x, h.y - this.player.y);
      if (d < minHunterDist) minHunterDist = d;
    }

    if (this.longSilence.timer > 0) {
      this.longSilence.timer = Math.max(0, this.longSilence.timer - dt);
      if (this.longSilence.timer === 0) {
        this.longSilence.cooldown = 18 + Math.random() * 14;
      }
    } else {
      this.longSilence.cooldown -= dt;
      const approaching = minHunterDist > 110 && minHunterDist < 245;
      if (this.longSilence.cooldown <= 0 && approaching && !this.edgeEvent.active && this.levelElapsed > 6) {
        this.longSilence.timer = 2.8 + Math.random() * 1.4;
      }
    }

    const silenceDim = this.longSilence.timer > 0 ? 0.34 : 0;
    const proximityDim = Math.max(0, (this.player.nearness - 0.12) * 0.58);
    const targetDim = Math.min(0.68, Math.max(silenceDim, proximityDim));
    const dimRate = targetDim > this.lanternDim ? 1.15 : 0.85;
    this.lanternDim += (targetDim - this.lanternDim) * Math.min(1, dt * dimRate);

    this.updateCloseEvents(dt, playerMoved);
  }

  private updateCloseEvents(dt: number, playerMoved: boolean): void {
    if (this.eventCooldown > 0 && !this.hasActiveLevelEvent()) {
      this.eventCooldown = Math.max(0, this.eventCooldown - dt);
    }

    // 1. Ceiling drop: warning drops and dust -> sudden drop from above -> smooth pull back
    if (this.ceilingDrop.phase !== 'idle') {
      this.ceilingDrop.timer -= dt;
      for (let i = this.ceilingDrop.dust.length - 1; i >= 0; i--) {
        const d = this.ceilingDrop.dust[i];
        d.age += dt;
        d.y += d.vy * dt;
        if (d.age >= d.life) this.ceilingDrop.dust.splice(i, 1);
      }

      if (this.ceilingDrop.phase === 'warn') {
        this.ceilingDrop.dropTimer -= dt;
        if (this.ceilingDrop.dropTimer <= 0) {
          this.ceilingDrop.dropTimer = 0.16 + Math.random() * 0.08;
          const ox = (Math.random() - 0.5) * 26;
          this.ceilingDrop.dust.push({
            x: this.ceilingDrop.x + ox,
            y: this.ceilingDrop.y - 44 - Math.random() * 14,
            vy: 96 + Math.random() * 52,
            size: 1 + Math.random() * 1.4,
            age: 0,
            life: 0.45,
          });
          if (Math.random() < 0.6) {
            this.audio.playWaterDrip(this.player, this.ceilingDrop.x + ox, this.ceilingDrop.y, false);
          }
        }
        if (this.ceilingDrop.timer <= 0) {
          this.ceilingDrop.phase = 'hit';
          this.ceilingDrop.timer = 0.72;
          this.audio.playCeilingThud(this.saveState.reduceJumpscares);
          this.applyImpact(this.ceilingDrop.x, this.ceilingDrop.y, 1.0);
        }
      } else if (this.ceilingDrop.phase === 'hit' && this.ceilingDrop.timer <= 0) {
        this.ceilingDrop.phase = 'fade';
        this.ceilingDrop.timer = 0.58;
      } else if (this.ceilingDrop.phase === 'fade' && this.ceilingDrop.timer <= 0) {
        this.ceilingDrop.phase = 'idle';
      }
    }

    // 2. Hand reaching out from behind a boulder as the player passes
    if (this.boulderHand.phase !== 'idle') {
      this.boulderHand.timer -= dt;
      if (this.boulderHand.phase === 'quiet') {
        if (this.boulderHand.timer <= 0) {
          this.boulderHand.phase = 'reach';
          this.boulderHand.timer = 0.42;
          this.audio.playBoulderGrab(
            this.player,
            this.boulderHand.baseX,
            this.boulderHand.baseY,
            this.saveState.reduceJumpscares
          );
          this.applyImpact(this.boulderHand.baseX, this.boulderHand.baseY, 0.85);
        }
      } else if (this.boulderHand.phase === 'reach') {
        this.boulderHand.reach = Math.min(1, this.boulderHand.reach + dt * 6.5);
        if (this.boulderHand.timer <= 0) {
          this.boulderHand.phase = 'retract';
          this.boulderHand.timer = 0.55;
        }
      } else if (this.boulderHand.phase === 'retract') {
        this.boulderHand.reach = Math.max(0, this.boulderHand.reach - dt * 2.6);
        if (this.boulderHand.timer <= 0) {
          this.boulderHand.phase = 'idle';
          this.boulderHand.reach = 0;
        }
      }
    }

    // 3. Returning sonar ring reveals a close face, then fades out
    if (this.ringFace.phase !== 'idle') {
      this.ringFace.timer -= dt;
      if (this.ringFace.phase === 'pending' && this.ringFace.timer <= 0) {
        this.ringFace.phase = 'show';
        this.ringFace.timer = 0.54;
        this.audio.playEdgeSting(this.saveState.reduceJumpscares);
        this.applyImpact(this.ringFace.x, this.ringFace.y, 0.78);
      } else if (this.ringFace.phase === 'show' && this.ringFace.timer <= 0) {
        this.ringFace.phase = 'fade';
        this.ringFace.timer = 0.48;
      } else if (this.ringFace.phase === 'fade' && this.ringFace.timer <= 0) {
        this.ringFace.phase = 'idle';
      }
    }

    // Random triggers while moving (respects 2-per-level cap, cooldown, and spacing)
    if (playerMoved && this.levelElapsed > 6 && this.canTriggerLevelEvent(this.player.x, this.player.y)) {
      if (Math.random() < dt * 0.24) {
        let nearRock: Obstacle | null = null;
        for (const ob of this.obstacles) {
          if (ob.boundR < 18) continue;
          const d = Math.hypot(this.player.x - ob.x, this.player.y - ob.y);
          if (d < ob.boundR + 42 && d > ob.boundR + 6) {
            nearRock = ob;
            break;
          }
        }

        if (nearRock && Math.random() < 0.65) {
          const angle = Math.atan2(this.player.y - nearRock.y, this.player.x - nearRock.x);
          const bx = nearRock.x + Math.cos(angle) * (nearRock.boundR - 4);
          const by = nearRock.y + Math.sin(angle) * (nearRock.boundR - 4);
          this.boulderHand = {
            phase: 'quiet',
            timer: 0.36,
            ox: nearRock.x,
            oy: nearRock.y,
            baseX: bx,
            baseY: by,
            angle,
            reach: 0,
          };
          this.registerLevelEvent(bx, by);
        } else {
          const ahead = 52 + Math.random() * 22;
          const tx = Math.max(46, Math.min(WIDTH - 46, this.player.x + Math.cos(this.player.facingAngle) * ahead));
          const ty = Math.max(46, Math.min(HEIGHT - 46, this.player.y + Math.sin(this.player.facingAngle) * ahead));
          if (this.isSpotClear(tx, ty, 12, 8)) {
            this.ceilingDrop = {
              phase: 'warn',
              timer: 1.15,
              x: tx,
              y: ty,
              dropTimer: 0.08,
              dust: [],
            };
            this.registerLevelEvent(tx, ty);
          }
        }
      }
    }
  }

  private updateCharacterReactions(dt: number): void {
    if (this.player.screamCooldown > 0) this.player.screamCooldown = Math.max(0, this.player.screamCooldown - dt);
    if (this.player.spotCooldown > 0) this.player.spotCooldown = Math.max(0, this.player.spotCooldown - dt);

    let spottedHunter: Hunter | null = null;
    for (const h of this.hunters) {
      const d = Math.hypot(h.x - this.player.x, h.y - this.player.y);
      const litVis = h.litTimer / this.levelConfig.fadeDuration;
      const proxVis =
        d <= CREATURE_PROXIMITY_MAX
          ? 1 - Math.max(0, d - CREATURE_PROXIMITY_FULL) / (CREATURE_PROXIMITY_MAX - CREATURE_PROXIMITY_FULL)
          : 0;
      if (Math.max(litVis, proxVis) >= 0.24 && d <= 340) {
        spottedHunter = h;
        break;
      }
    }

    if (
      spottedHunter &&
      !this.activeAlcove &&
      this.player.screamCooldown <= 0 &&
      this.player.spotCooldown <= 0 &&
      this.player.pendingGaspTimer <= 0
    ) {
      this.player.pendingGaspTimer = 0.26;
      this.audio.playCharacterGasp();
    }

    if (this.player.pendingGaspTimer > 0) {
      this.player.pendingGaspTimer -= dt;
      if (this.player.pendingGaspTimer <= 0) {
        this.player.pendingGaspTimer = 0;
        if (this.shiftHeld || this.touchCreep || this.activeAlcove) {
          this.player.spotCooldown = 4.5;
        } else {
          this.player.screamCooldown = 15.0;
          this.audio.playCharacterScream();
          for (const h of this.hunters) {
            if (Math.hypot(h.x - this.player.x, h.y - this.player.y) <= 390) {
              this.alertHunterToSound(h, this.player.x, this.player.y, true);
            }
          }
        }
      }
    }

    const wantCoverMouth =
      Boolean(this.activeAlcove) ||
      ((this.shiftHeld || this.touchCreep) && (this.player.nearness > 0.22 || this.player.pendingGaspTimer > 0));
    this.player.coveringMouth += ((wantCoverMouth ? 1 : 0) - this.player.coveringMouth) * Math.min(1, dt * 14);

    if (this.player.nearness > 0.45) {
      this.player.wasNearCreature = true;
    } else if (this.player.wasNearCreature && this.player.nearness < 0.16) {
      this.player.wasNearCreature = false;
      this.audio.playLongExhale();
    }

    if (this.player.nearness > 0.28) {
      if (this.shiftHeld) {
        this.player.nextWhimper -= dt;
        if (this.player.nextWhimper <= 0) {
          this.audio.playHidingWhimper();
          this.player.nextWhimper = 1.6 + Math.random() * 1.1;
        }
      } else {
        this.player.nextRapidBreath -= dt;
        if (this.player.nextRapidBreath <= 0) {
          this.audio.playRapidBreath(this.player.nearness);
          this.player.nextRapidBreath = 0.72 - this.player.nearness * 0.26;
        }
      }
    }
  }

  private updateAmbientParticles(dt: number, emitSounds: boolean): void {
    for (let i = this.waterDrops.length - 1; i >= 0; i--) {
      const d = this.waterDrops[i];
      if (d.delay > 0) {
        d.delay -= dt;
        continue;
      }
      d.vy += 260 * dt;
      d.y += d.vy * dt;
      if (d.y >= d.targetY) {
        this.waterRipples.push({
          x: d.x,
          y: d.targetY,
          radius: 1.5,
          maxRadius: d.inPool ? 16 : 9,
          age: 0,
          duration: d.inPool ? 0.95 : 0.65,
          inPool: d.inPool,
        });
        if (emitSounds && this.ambientSilenceDuck > 0.15) {
          this.audio.playWaterDrip(this.player, d.x, d.targetY, d.inPool);
        }
        this.waterDrops.splice(i, 1);
        this.spawnWaterDrop(false);
      }
    }

    for (let i = this.waterRipples.length - 1; i >= 0; i--) {
      const rip = this.waterRipples[i];
      rip.age += dt;
      rip.radius = 1.5 + (rip.age / rip.duration) * rip.maxRadius;
      if (rip.age >= rip.duration) this.waterRipples.splice(i, 1);
    }

    for (const m of this.dustMotes) {
      m.phase += dt * 0.9;
      m.x += (m.vx + Math.sin(m.phase) * 3.5) * dt;
      m.y += (m.vy + Math.cos(m.phase * 0.7) * 2) * dt;

      if (m.x < -8) m.x = WIDTH + 8;
      if (m.x > WIDTH + 8) m.x = -8;
      if (m.y < -8) m.y = HEIGHT + 8;
      if (m.y > HEIGHT + 8) m.y = -8;
    }

    if (!emitSounds) return;

    for (const ember of this.embers) {
      if (ember.collected) continue;
      ember.sparkTimer -= dt;
      if (ember.sparkTimer <= 0) {
        ember.sparkTimer = 0.14 + Math.random() * 0.24;
        this.emberSparks.push({
          x: ember.x + (Math.random() - 0.5) * 6,
          y: ember.y + (Math.random() - 0.5) * 4,
          vx: (Math.random() - 0.5) * 10,
          vy: -16 - Math.random() * 18,
          age: 0,
          life: 0.6 + Math.random() * 0.5,
          size: 0.6 + Math.random() * 0.8,
        });
      }
    }

    for (let i = this.emberSparks.length - 1; i >= 0; i--) {
      const s = this.emberSparks[i];
      s.age += dt;
      s.x += (s.vx + Math.sin(this.visualTime * 4 + i) * 4) * dt;
      s.y += s.vy * dt;
      if (s.age >= s.life) this.emberSparks.splice(i, 1);
    }

    for (let i = this.doorDustParticles.length - 1; i >= 0; i--) {
      const p = this.doorDustParticles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 12 * dt;
      if (p.age >= p.life) this.doorDustParticles.splice(i, 1);
    }

    if (this.ambientSilenceDuck > 0.4) {
      this.nextEmberCrackle -= dt;
      if (this.nextEmberCrackle <= 0) {
        this.nextEmberCrackle = 0.16 + Math.random() * 0.34;
        for (const ember of this.embers) {
          if (ember.collected) continue;
          if (Math.hypot(ember.x - this.player.x, ember.y - this.player.y) < 220 && Math.random() < 0.55) {
            this.audio.playEmberCrackle(this.player, ember.x, ember.y);
          }
        }
      }

      this.nextRockfallTimer -= dt;
      if (this.nextRockfallTimer <= 0) {
        this.audio.playDistantRockfall(this.player);
        this.nextRockfallTimer = 14 + Math.random() * 13;
      }

      this.nextWindTimer -= dt;
      if (this.nextWindTimer <= 0) {
        this.audio.playWindThroughCracks(this.player);
        this.nextWindTimer = 6.5 + Math.random() * 5.5;
      }
    }
  }

  private triggerEdgeFace(): void {
    const edges: Array<'left' | 'right' | 'top' | 'bottom'> = ['left', 'right', 'top', 'bottom'];
    this.edgeEvent.edge = edges[Math.floor(Math.random() * edges.length)];

    if (this.edgeEvent.edge === 'left' || this.edgeEvent.edge === 'right') {
      this.edgeEvent.pos = 120 + Math.random() * (HEIGHT - 240);
    } else if (this.edgeEvent.edge === 'top') {
      this.edgeEvent.pos =
        Math.random() < 0.5 ? 120 + Math.random() * 160 : WIDTH - (120 + Math.random() * 160);
    } else {
      this.edgeEvent.pos = 140 + Math.random() * (WIDTH - 280);
    }

    this.edgeEvent.triggered = true;
    this.edgeEvent.active = true;
    this.edgeEvent.timer = 0;
    this.audio.playEdgeSting(this.saveState.reduceJumpscares);
  }

  private updateLanternWorldPos(): void {
    const crouchFactor = this.player.crouch;
    const localHandX = 6.2 - crouchFactor * 1.1;
    const localHandY = 4.6 - crouchFactor * 0.6;
    const trembleAmt = this.player.nearness > 0.12 ? (this.player.nearness - 0.12) * 1.35 : 0;
    const trembleX = Math.sin(this.visualTime * 34) * trembleAmt;
    const trembleY = Math.cos(this.visualTime * 41 + 0.7) * trembleAmt;

    const cos = Math.cos(this.player.facingAngle);
    const sin = Math.sin(this.player.facingAngle);
    this.player.lanternWorldX = this.player.x + localHandX * cos - localHandY * sin + trembleX;
    this.player.lanternWorldY = this.player.y + localHandX * sin + localHandY * cos + trembleY;
  }

  private updateMenuBackdrop(dt: number): void {
    this.updateAmbientParticles(dt, false);

    if (!this.menuPhantom.active) {
      this.menuPhantom.timer -= dt;
      if (this.menuPhantom.timer <= 0) {
        this.menuPhantom.active = true;
        this.menuPhantom.age = 0;
        this.menuPhantom.posA = {
          x: 90 + Math.random() * 150,
          y: 120 + Math.random() * 340,
          angle: -0.4 + Math.random() * 0.8,
        };
        this.menuPhantom.posB = {
          x: WIDTH - (90 + Math.random() * 150),
          y: 120 + Math.random() * 340,
          angle: Math.PI - 0.4 + Math.random() * 0.8,
        };
      }
    } else {
      this.menuPhantom.age += dt;
      if (this.menuPhantom.age >= this.menuPhantom.duration) {
        this.menuPhantom.active = false;
        this.menuPhantom.timer = 4.5 + Math.random() * 4.5;
      }
    }
  }

  private update(dt: number): void {
    this.visualTime += dt;
    this.audio.update(this.screenMode, this.player, this.hunters, this.ambientSilenceDuck);

    if (
      this.screenMode === 'mainMenu' ||
      this.screenMode === 'story' ||
      this.screenMode === 'levels' ||
      this.screenMode === 'howto' ||
      (this.screenMode === 'settings' && this.settingsReturnTo === 'mainMenu')
    ) {
      this.updateMenuBackdrop(dt);
      return;
    }

    if (this.screenMode === 'caught') {
      this.caughtSequence.timer += dt;
      const t = this.caughtSequence.timer;
      const reduce = this.saveState.reduceJumpscares;

      // Stage 1 (0.00–0.50s): complete silence
      if (t >= 0.50 && t < 1.08) {
        // Stage 2 (0.50–1.08s): wet breath beside player, lantern swings loosely and dies out
        const p = (t - 0.50) / 0.58;
        this.caughtSequence.lanternOut = Math.min(1, p * 1.15);
        this.caughtSequence.swingAngle = Math.sin(p * Math.PI * 2.4) * (1 - p * 0.45) * 0.85;
      } else if (t >= 1.08) {
        this.caughtSequence.lanternOut = 1;
        this.caughtSequence.swingAngle *= Math.max(0, 1 - dt * 4);
      }

      // Stage 3 (1.08–2.02s): deep boom, layered screech + claws, cut-off scream
      if (t >= 1.08 && !this.caughtSequence.screeched) {
        this.caughtSequence.screeched = true;
        this.shakeTimer = reduce ? 0.34 : 0.72;
        this.shakeIntensity = reduce ? 2.1 : 4.5;
      }

      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      }

      // Stage 4 (1.90–4.25s): slowing heartbeat fades into low drone, then end screen
      if (t >= 4.25) {
        this.showEndScreen('lost', 'It found you', 'Try Again');
      }
      return;
    }

    if (this.screenMode !== 'playing') return;

    this.levelElapsed += dt;

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    for (let i = this.wetPrints.length - 1; i >= 0; i--) {
      this.wetPrints[i].age += dt;
      if (this.wetPrints[i].age >= this.wetPrints[i].maxAge) {
        this.wetPrints.splice(i, 1);
      }
    }

    const edgeDucking =
      !this.edgeEvent.triggered &&
      this.levelElapsed >= this.edgeEvent.triggerAt - 0.9 &&
      this.levelElapsed < this.edgeEvent.triggerAt &&
      this.canTriggerLevelEvent(this.player.x, this.player.y);
    const eventQuiet =
      this.ceilingDrop.phase === 'warn' ||
      this.boulderHand.phase === 'quiet' ||
      this.ringFace.phase === 'pending';
    if (edgeDucking || eventQuiet || this.longSilence.timer > 0) {
      this.ambientSilenceDuck = Math.max(0, this.ambientSilenceDuck - dt * 3.0);
    } else {
      this.ambientSilenceDuck = Math.min(1, this.ambientSilenceDuck + dt * 2.0);
    }

    this.updateAmbientParticles(dt, true);

    if (this.exitDoor.open && this.exitDoor.openProgress < 1) {
      this.exitDoor.openProgress = Math.min(1, this.exitDoor.openProgress + dt * 0.85);
    }

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0 && this.toastText !== null) {
        this.toastText = null;
        this.toastKind = null;
        this.emitState();
      }
    }

    if (this.callPulseTimer > 0 || this.throwPulseTimer > 0 || this.pausePulseTimer > 0) {
      this.callPulseTimer = Math.max(0, this.callPulseTimer - dt);
      this.throwPulseTimer = Math.max(0, this.throwPulseTimer - dt);
      this.pausePulseTimer = Math.max(0, this.pausePulseTimer - dt);
      this.emitKeysIfChanged();
    }

    const minOil = this.isTutorial ? 1.0 : this.currentLevel >= 1 ? 0.34 : 0.42;
    this.player.lanternOil = this.isTutorial ? 1.0 : Math.max(minOil, this.player.lanternOil - dt * 0.0095);
    this.player.breathPhase += dt * (2.2 + this.player.nearness * 5.2);

    if (this.isTutorial) {
      if (this.tutorialFeedbackTimer > 0) {
        this.tutorialFeedbackTimer = Math.max(0, this.tutorialFeedbackTimer - dt);
        if (this.tutorialFeedbackTimer === 0 && this.tutorialFeedback !== null) {
          this.tutorialFeedback = null;
          this.emitState();
        }
      }
      if (this.tutorialWakeResetTimer > 0) {
        this.tutorialWakeResetTimer = Math.max(0, this.tutorialWakeResetTimer - dt);
        if (this.tutorialWakeResetTimer === 0 && this.tutorialStep === 2 && this.hunters[0]) {
          this.hunters[0].sleeping = true;
          this.hunters[0].target = null;
          this.hunters[0].investigateTimer = 0;
          this.hunters[0].x = 356;
          this.hunters[0].y = 282;
        }
      }
      if (this.tutorialStoneTimer > 0) {
        this.tutorialStoneTimer = Math.max(0, this.tutorialStoneTimer - dt);
        if (this.tutorialStoneTimer === 0 && this.tutorialStep === 4) {
          this.tutorialStep = 5;
          this.tutorialFeedback = null;
          this.tutorialFeedbackTimer = 0;
          this.emitState();
        }
      }
      // Always keep at least 1 stone ready during tutorial Step 4
      if (this.tutorialStep === 4 && this.stonesLeft <= 0 && this.thrownStones.length === 0) {
        this.stonesLeft = 1;
        this.emitState();
      }
    }

    if (
      !this.isTutorial &&
      !this.edgeEvent.triggered &&
      this.levelElapsed >= this.edgeEvent.triggerAt &&
      this.canTriggerLevelEvent(this.player.x, this.player.y)
    ) {
      this.triggerEdgeFace();
      this.registerLevelEvent(this.player.x, this.player.y);
    }
    if (this.edgeEvent.active) {
      this.edgeEvent.timer += dt;
      if (this.edgeEvent.timer >= EDGE_SHOW_DURATION) {
        this.edgeEvent.active = false;
      }
    }

    if (this.callCooldown > 0) {
      this.callCooldown = Math.max(0, this.callCooldown - dt);
      this.emitCooldown(this.callCooldown / CALL_COOLDOWN);
    } else {
      this.emitCooldown(0);
    }

    const prevPlayerX = this.player.x;
    const prevPlayerY = this.player.y;

    let keyVx = 0;
    let keyVy = 0;

    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) keyVx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) keyVx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) keyVy -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) keyVy += 1;

    const usingJoystick = keyVx === 0 && keyVy === 0 && (this.touchMoveX !== 0 || this.touchMoveY !== 0);
    const joyMag = usingJoystick ? Math.min(1, Math.hypot(this.touchMoveX, this.touchMoveY)) : 0;
    // Small joystick push creeps quietly; full push walks
    const joyCreep = usingJoystick && joyMag < 0.62;
    const creeping = this.shiftHeld || this.touchCreep || joyCreep;
    const limpMult = this.limpTimer > 0 ? 0.82 : 1;
    const currentSpeed = (creeping ? this.player.creepSpeed : this.player.speed) * limpMult;

    if (keyVx !== 0 || keyVy !== 0) {
      const len = Math.hypot(keyVx, keyVy);
      this.player.x += (keyVx / len) * currentSpeed * dt;
      this.player.y += (keyVy / len) * currentSpeed * dt;
    } else if (usingJoystick && joyMag > 0.01) {
      const scale = joyCreep ? Math.max(0.45, joyMag / 0.62) : 1;
      this.player.x += (this.touchMoveX / joyMag) * currentSpeed * scale * dt;
      this.player.y += (this.touchMoveY / joyMag) * currentSpeed * scale * dt;
    } else if (this.pointer.active) {
      const dx = this.pointer.x - this.player.x;
      const dy = this.pointer.y - this.player.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 1) {
        const step = Math.min(dist, currentSpeed * dt);
        this.player.x += (dx / dist) * step;
        this.player.y += (dy / dist) * step;
      }
    }

    if (this.stumbleTimer > 0) {
      this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
      this.player.x += this.stumbleVelX * dt;
      this.player.y += this.stumbleVelY * dt;
      const damp = Math.exp(-8.5 * dt);
      this.stumbleVelX *= damp;
      this.stumbleVelY *= damp;
    }

    this.resolveEntityObstacleCollisions(this.player, 0);

    // Alcove hiding & breath-hold timer
    if (this.alcoveCooldown > 0) {
      this.alcoveCooldown = Math.max(0, this.alcoveCooldown - dt);
    }
    let insideAlcove: Alcove | null = null;
    for (const alcove of this.alcoves) {
      if (
        Math.abs(this.player.x - alcove.x) <= alcove.width * 0.55 + 4 &&
        Math.abs(this.player.y - alcove.y) <= alcove.height * 0.52
      ) {
        insideAlcove = alcove;
        break;
      }
    }
    if (insideAlcove && this.alcoveCooldown <= 0 && Math.hypot(this.player.x - prevPlayerX, this.player.y - prevPlayerY) < 0.85) {
      this.activeAlcove = insideAlcove;
      this.alcoveBreath = Math.max(0, this.alcoveBreath - dt);
      if (this.alcoveBreath < 1.8 && this.alcoveBreath > 0) {
        this.alcoveLowPulse -= dt;
        if (this.alcoveLowPulse <= 0) {
          this.alcoveLowPulse = 0.72;
          this.audio.playCharacterGasp();
        }
      }
      if (this.alcoveBreath <= 0) {
        // Out of breath — step out with a gasp that draws nearby hunters
        const dir = insideAlcove.side === 'left' ? 1 : -1;
        this.player.x = insideAlcove.x + dir * (insideAlcove.width * 0.5 + 14);
        this.activeAlcove = null;
        this.alcoveCooldown = ALCOVE_COOLDOWN;
        this.audio.playCharacterGasp();
        this.showToast('You gasped for air.', 'pickup', 2.4);
        for (const h of this.hunters) {
          if (Math.hypot(h.x - this.player.x, h.y - this.player.y) <= 185) {
            this.alertHunterToSound(h, this.player.x, this.player.y, true);
          }
        }
      }
    } else {
      this.activeAlcove = null;
      this.alcoveBreath = Math.min(ALCOVE_BREATH_MAX, this.alcoveBreath + dt * 1.8);
      this.alcoveLowPulse = 0;
    }
    this.emitHudTimers();

    const moveDx = this.player.x - prevPlayerX;
    const moveDy = this.player.y - prevPlayerY;
    const movedDist = Math.hypot(moveDx, moveDy);
    const playerMovedFast = !creeping && !this.activeAlcove && movedDist > this.player.creepSpeed * dt * 1.15;

    if (movedDist > 0.08) {
      const targetAngle = Math.atan2(moveDy, moveDx);
      this.player.facingAngle += normalizeAngleDiff(targetAngle, this.player.facingAngle) * Math.min(1, dt * 12);
    }

    const targetCrouch = creeping || this.activeAlcove ? 1 : 0;
    this.player.crouch += (targetCrouch - this.player.crouch) * Math.min(1, dt * 12);

    if (movedDist > 0.05) {
      const prevWalkPhase = this.player.walkPhase;
      const stepRate = creeping ? 5.8 : 10.8;
      this.player.walkPhase += dt * stepRate;
      this.player.strideActive += (1 - this.player.strideActive) * Math.min(1, dt * 10);

      if (Math.floor(this.player.walkPhase / Math.PI) !== Math.floor(prevWalkPhase / Math.PI)) {
        const surface = this.getPlayerSurfaceType();
        this.audio.playBootStep(creeping, surface);
        this.audio.playClothRustle(creeping);
        this.checkLooseBeamStep();
        this.checkBoneStep();
        if (surface === 'water') {
          this.playerWetTimer = 7.5;
          const isFlooded = this.levelConfig.mechanic === 'flooded';
          const loudSplash = !creeping;
          this.spawnWaterRipple(this.player.x, this.player.y + 3, loudSplash ? (isFlooded ? 34 : 22) : 11, loudSplash ? 0.95 : 0.65, true);
          if (loudSplash) {
            this.spawnWaterRipple(this.player.x, this.player.y + 3, isFlooded ? 21 : 14, 0.7, true);
            this.audio.playWaterSplash(this.player, this.player.x, this.player.y, isFlooded ? 1.0 : 0.68);
            const splashHearRadius = isFlooded ? 310 : 210;
            for (const h of this.hunters) {
              if (Math.hypot(h.x - this.player.x, h.y - this.player.y) <= splashHearRadius) {
                this.alertHunterToSound(h, this.player.x, this.player.y, isFlooded);
              }
            }
          }
        } else if (this.playerWetTimer > 0) {
          // Leave slowly drying wet bootprints after stepping out of water
          const maxPrints = this.lowDetailMode ? 32 : 90;
          if (this.wetPrints.length >= maxPrints) {
            this.wetPrints.shift();
          }
          const sideSign = Math.floor(this.player.walkPhase / Math.PI) % 2 === 0 ? 1 : -1;
          const px = this.player.x + Math.cos(this.player.facingAngle + Math.PI / 2) * sideSign * 2.8;
          const py = this.player.y + Math.sin(this.player.facingAngle + Math.PI / 2) * sideSign * 2.8;
          this.wetPrints.push({
            x: px,
            y: py,
            angle: this.player.facingAngle,
            age: 0,
            maxAge: 6.5 + this.playerWetTimer * 0.6,
            isArm: false,
          });
        }
      }

      this.nextCreakCooldown -= dt;
      if (this.nextCreakCooldown <= 0) {
        this.audio.playLanternCreak();
        this.nextCreakCooldown = 2.4 + Math.random() * 2.8;
      }
    } else {
      this.player.strideActive += (0 - this.player.strideActive) * Math.min(1, dt * 9);
    }

    this.updateLanternWorldPos();

    // Update thrown lure stones
    for (let i = this.thrownStones.length - 1; i >= 0; i--) {
      const stone = this.thrownStones[i];
      if (!stone.landed) {
        stone.age += dt;
        const t = Math.min(1, stone.age / stone.duration);
        const nextX = stone.startX + (stone.targetX - stone.startX) * t;
        const nextY = stone.startY + (stone.targetY - stone.startY) * t;

        // Bounce softly off solid boulders along the path
        let hitRock = false;
        for (const ob of this.obstacles) {
          if (pointInPolygon(nextX, nextY, ob.worldPoly)) {
            hitRock = true;
            break;
          }
        }
        if (!hitRock) {
          stone.x = nextX;
          stone.y = nextY;
        }
        if (t >= 1 || hitRock) {
          stone.landed = true;
          if (this.isPointInWater(stone.x, stone.y)) {
            this.spawnWaterRipple(stone.x, stone.y, 32, 0.92, true);
            this.spawnWaterRipple(stone.x, stone.y, 19, 0.65, true);
            this.audio.playWaterSplash(this.player, stone.x, stone.y, 0.92);
          } else {
            this.audio.playStoneLureImpact(this.player, stone.x, stone.y);
          }
          this.rings.push({
            x: stone.x,
            y: stone.y,
            radius: 6,
            isLure: true,
            hitObstacles: new Set(),
            hitHunters: new Set(),
            hitPools: new Set(),
            hitPatches: new Set(),
          });
          for (const hunter of this.hunters) {
            if (Math.hypot(hunter.x - stone.x, hunter.y - stone.y) <= STONE_LURE_RADIUS || this.isTutorial) {
              this.alertHunterToSound(hunter, stone.x, stone.y, true);
              hunter.investigateTimer = this.isTutorial ? 16.0 : 8.0;
            }
          }
          if (this.isTutorial && this.tutorialStep === 4 && this.tutorialStoneTimer <= 0) {
            this.tutorialStoneTimer = 0.65;
          }
        }
      } else {
        stone.fadeTimer -= dt;
        if (stone.fadeTimer <= 0) {
          this.thrownStones.splice(i, 1);
        }
      }
    }

    for (const ember of this.embers) {
      if (ember.collected) continue;
      if (Math.hypot(this.player.x - ember.x, this.player.y - ember.y) <= this.player.radius + ember.radius + 2) {
        ember.collected = true;
        this.embersCollected += 1;
        this.vibrate(22);
        if (this.embersCollected >= this.levelConfig.embers && !this.exitDoor.open) {
          this.exitDoor.open = true;
          this.exitDoor.openProgress = 0;
          this.spawnDoorDust();
          this.audio.playDoorGrind(this.player, this.exitDoor.x, this.exitDoor.y);
          if (this.isTutorial) {
            this.emitState();
          }
        }
      }
    }

    // Tutorial step progression (Steps 1 & 2)
    if (this.isTutorial) {
      if (this.tutorialStep === 1 && Math.hypot(this.player.x - 400, this.player.y - 368) <= 36) {
        this.tutorialStep = 2;
        this.tutorialFeedback = null;
        this.tutorialFeedbackTimer = 0;
        this.emitState();
      } else if (this.tutorialStep === 2) {
        const sleeper = this.hunters[0];
        if (
          sleeper &&
          !sleeper.sleeping &&
          this.tutorialWakeResetTimer <= 0
        ) {
          this.tutorialFeedback = 'Too loud — creep past slowly';
          this.tutorialFeedbackTimer = 2.6;
          this.tutorialWakeResetTimer = 1.2;
          this.player.x = 400;
          this.player.y = 356;
          this.updateLanternWorldPos();
          this.emitState();
        } else if (this.player.y <= 228 && (!sleeper || sleeper.sleeping)) {
          this.tutorialStep = 3;
          this.tutorialFeedback = null;
          this.tutorialFeedbackTimer = 0;
          this.emitState();
        }
      }
    }

    if (this.goldenEmber && !this.goldenEmber.collected) {
      if (this.goldenEmber.litTimer > 0) this.goldenEmber.litTimer = Math.max(0, this.goldenEmber.litTimer - dt);
      this.goldenEmber.sparkTimer -= dt;
      if (this.goldenEmber.sparkTimer <= 0) {
        this.goldenEmber.sparkTimer = 0.14 + Math.random() * 0.2;
        this.emberSparks.push({
          x: this.goldenEmber.x + (Math.random() - 0.5) * 8,
          y: this.goldenEmber.y + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 14,
          vy: -20 - Math.random() * 18,
          age: 0,
          life: 0.7 + Math.random() * 0.45,
          size: 0.8 + Math.random() * 0.9,
          color: 'rgba(255, 240, 152, ',
        });
      }
      if (
        Math.hypot(this.player.x - this.goldenEmber.x, this.player.y - this.goldenEmber.y) <=
        this.player.radius + this.goldenEmber.radius + 3
      ) {
        this.goldenEmber.collected = true;
        this.goldenFound = true;
        this.vibrate([25, 25, 45]);
        this.audio.playGoldenEmberPickup();
        for (let k = 0; k < 14; k++) {
          const ang = (k / 14) * Math.PI * 2;
          this.emberSparks.push({
            x: this.goldenEmber.x,
            y: this.goldenEmber.y,
            vx: Math.cos(ang) * (24 + Math.random() * 28),
            vy: Math.sin(ang) * (24 + Math.random() * 28),
            age: 0,
            life: 0.75 + Math.random() * 0.35,
            size: 1.0 + Math.random() * 1.1,
            color: 'rgba(255, 242, 168, ',
          });
        }
        this.showToast(`Golden ember found (+${GOLDEN_EMBER_BONUS}).`, 'pickup', 3.4);
      }
    }

    for (const flask of this.oilFlasks) {
      if (flask.collected) continue;
      if (flask.litTimer > 0) flask.litTimer = Math.max(0, flask.litTimer - dt);
      if (Math.hypot(this.player.x - flask.x, this.player.y - flask.y) <= this.player.radius + flask.radius + 3) {
        flask.collected = true;
        this.player.lanternOil = Math.min(1.0, this.player.lanternOil + OIL_FLASK_REFILL);
        this.vibrate(20);
        this.audio.playOilRefill();
        this.showToast('Lantern refilled.', 'pickup', 2.6);
      }
    }

    for (const alcove of this.alcoves) {
      if (alcove.litTimer > 0) alcove.litTimer = Math.max(0, alcove.litTimer - dt);
    }

    for (const p of this.pages) {
      if (p.collected) continue;
      if (Math.hypot(this.player.x - p.x, this.player.y - p.y) <= this.player.radius + 9) {
        p.collected = true;
        this.pagesFound += 1;
        this.vibrate(16);
        this.audio.playClothRustle(true);
        this.showToast(p.noteText, 'note', 5.2);
      }
      if (p.litTimer > 0) p.litTimer = Math.max(0, p.litTimer - dt);
    }

    if (
      this.exitDoor.open &&
      Math.abs(this.player.x - this.exitDoor.x) <= this.exitDoor.width / 2 + this.player.radius &&
      this.player.y <= this.exitDoor.y + this.exitDoor.height / 2 + this.player.radius
    ) {
      if (this.isTutorial) {
        this.saveState.tutorialCompleted = true;
        this.persistSave();
        this.isTutorial = false;
        this.tutorialStep = 0;
        this.tutorialFeedback = null;
        this.tutorialFeedbackTimer = 0;
        this.audio.playGoldenEmberPickup();
        this.startLevel(0);
        return;
      }
      this.edgeEvent.active = false;
      const parTime = LEVEL_PAR_TIMES[this.currentLevel] ?? 90;
      const timeStar = this.levelElapsed <= parTime;
      const callsStar = this.callsUsed <= CALL_STAR_LIMIT;
      const pagesStar = this.pagesFound >= PAGES_PER_LEVEL;
      const stars = (timeStar ? 1 : 0) + (callsStar ? 1 : 0) + (pagesStar ? 1 : 0);
      const score =
        1000 +
        Math.max(0, Math.round((parTime * 1.8 - this.levelElapsed) * 10)) +
        Math.max(0, (5 - this.callsUsed) * 120) +
        this.pagesFound * 250 +
        (this.goldenFound ? GOLDEN_EMBER_BONUS : 0);

      const prevBest = this.saveState.bestScores[this.currentLevel] ?? 0;
      const prevStars = this.saveState.bestStars[this.currentLevel] ?? 0;
      const isNewBest = score > prevBest;
      let changedSave = false;

      if (isNewBest) {
        this.saveState.bestScores[this.currentLevel] = score;
        changedSave = true;
      }
      if (stars > prevStars) {
        this.saveState.bestStars[this.currentLevel] = stars;
        changedSave = true;
      }
      if (this.currentLevel < LEVELS.length - 1 && this.saveState.unlockedLevel < this.currentLevel + 1) {
        this.saveState.unlockedLevel = this.currentLevel + 1;
        changedSave = true;
      }
      if (changedSave) {
        this.persistSave();
      }

      this.scoreSummary = {
        score,
        bestScore: Math.max(prevBest, score),
        isNewBest,
        stars,
        timeStar,
        callsStar,
        pagesStar,
        callsUsed: this.callsUsed,
        callLimit: CALL_STAR_LIMIT,
        parTime,
        goldenFound: this.goldenFound,
      };
      this.toastText = null;
      this.toastKind = null;
      this.toastTimer = 0;

      if (this.currentLevel < LEVELS.length - 1) {
        this.showEndScreen('cleared', `Level ${this.currentLevel + 1} complete`, 'Continue');
      } else {
        this.showEndScreen('won', 'You made it out', 'Continue');
      }
      return;
    }

    for (const ob of this.obstacles) {
      if (ob.litTimer > 0) ob.litTimer = Math.max(0, ob.litTimer - dt);
    }
    for (const p of this.blackPools) {
      if (p.litTimer > 0) p.litTimer = Math.max(0, p.litTimer - dt);
    }
    for (const g of this.gravelPatches) {
      if (g.litTimer > 0) g.litTimer = Math.max(0, g.litTimer - dt);
    }
    for (const b of this.looseBeams) {
      if (b.litTimer > 0) b.litTimer = Math.max(0, b.litTimer - dt);
      if (b.creakCool > 0) b.creakCool = Math.max(0, b.creakCool - dt);
    }
    if (this.playerWetTimer > 0) {
      this.playerWetTimer = Math.max(0, this.playerWetTimer - dt);
    }
    if (this.limpTimer > 0) {
      this.limpTimer = Math.max(0, this.limpTimer - dt);
    }

    // Track near miss to trigger brief limp when pulling away from a close creature
    let closestHunterDist = Infinity;
    for (const h of this.hunters) {
      if (h.sleeping) continue;
      const d = Math.hypot(this.player.x - h.x, this.player.y - h.y);
      if (d < closestHunterDist) closestHunterDist = d;
    }
    if (closestHunterDist < 48) {
      this.wasVeryCloseToHunter = true;
    } else if (this.wasVeryCloseToHunter && closestHunterDist > 74) {
      this.wasVeryCloseToHunter = false;
      this.limpTimer = 2.6;
    }

    // Cold breath mist puffs near explorer's face
    if (!this.activeAlcove) {
      this.breathPuffTimer -= dt;
      if (this.breathPuffTimer <= 0) {
        const fast = this.player.nearness > 0.25;
        this.breathPuffTimer = fast ? 0.55 + (1 - this.player.nearness) * 0.45 : 1.7 + Math.random() * 0.6;
        const fx = Math.cos(this.player.facingAngle);
        const fy = Math.sin(this.player.facingAngle);
        this.breathPuffs.push({
          x: this.player.x + fx * 5.2,
          y: this.player.y + fy * 5.2 - 1,
          vx: fx * (10 + Math.random() * 6) + (Math.random() - 0.5) * 4,
          vy: fy * (10 + Math.random() * 6) - 3.5,
          age: 0,
          life: 1.05 + this.player.nearness * 0.35,
          size: 2.2 + this.player.nearness * 1.4,
        });
      }
    }
    for (let i = this.breathPuffs.length - 1; i >= 0; i--) {
      const puff = this.breathPuffs[i];
      puff.age += dt;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      puff.vx *= Math.max(0, 1 - dt * 1.6);
      puff.vy *= Math.max(0, 1 - dt * 1.6);
      if (puff.age >= puff.life) this.breathPuffs.splice(i, 1);
    }

    // Small falling stones dislodged by climbing creatures
    for (let i = this.fallingPebbles.length - 1; i >= 0; i--) {
      const pb = this.fallingPebbles[i];
      pb.y += pb.vy * dt;
      pb.vy += 120 * dt;
      if (pb.y >= pb.targetY) {
        if (this.isPointInWater(pb.x, pb.targetY)) {
          this.spawnWaterRipple(pb.x, pb.targetY, 10, 0.55, true);
        }
        this.fallingPebbles.splice(i, 1);
      }
    }

    for (const c of this.boneClusters) {
      if (c.litTimer > 0) c.litTimer = Math.max(0, c.litTimer - dt);
      if (c.stepCool > 0) c.stepCool = Math.max(0, c.stepCool - dt);
    }

    // Level 8: falling rocks block corridors while being chased
    if (this.levelConfig.mechanic === 'collapse') {
      const beingChased = this.hunters.some((h) => h.target !== null);
      if (beingChased && this.collapsedRockCount + this.collapsingRocks.length < 6) {
        this.collapseCooldown -= dt;
        if (this.collapseCooldown <= 0) {
          this.collapseCooldown = 4.6 + Math.random() * 2.8;
          for (let attempt = 0; attempt < 40; attempt++) {
            const angle = this.player.facingAngle + (Math.random() - 0.5) * 1.9;
            const dist = 68 + Math.random() * 72;
            const rx = Math.max(48, Math.min(WIDTH - 48, this.player.x + Math.cos(angle) * dist));
            const ry = Math.max(48, Math.min(HEIGHT - 48, this.player.y + Math.sin(angle) * dist));
            const rad = 18 + Math.random() * 7;
            if (Math.hypot(rx - this.player.x, ry - this.player.y) < rad + 36) continue;
            if (Math.hypot(rx - this.exitDoor.x, ry - this.exitDoor.y) < rad + 60) continue;
            if (this.obstacles.some((ob) => Math.hypot(rx - ob.x, ry - ob.y) < ob.boundR + rad + 26)) continue;
            if (this.embers.some((em) => !em.collected && Math.hypot(rx - em.x, ry - em.y) < rad + 26)) continue;
            if (this.alcoves.some((al) => Math.hypot(rx - al.x, ry - al.y) < rad + 42)) continue;
            if (this.collapsingRocks.some((cr) => Math.hypot(rx - cr.x, ry - cr.y) < rad + cr.r + 32)) continue;

            const dust: Array<{ x: number; y: number; vy: number; size: number }> = [];
            for (let d = 0; d < 7; d++) {
              dust.push({
                x: (Math.random() - 0.5) * rad * 1.4,
                y: -36 - Math.random() * 44,
                vy: 56 + Math.random() * 38,
                size: 1.5 + Math.random() * 2.2,
              });
            }
            this.collapsingRocks.push({ x: rx, y: ry, r: rad, timer: 1.35, maxTimer: 1.35, dust });
            break;
          }
        }
      }

      for (let i = this.collapsingRocks.length - 1; i >= 0; i--) {
        const cr = this.collapsingRocks[i];
        cr.timer -= dt;
        for (const p of cr.dust) {
          p.y += p.vy * dt;
          if (p.y > 4) p.y = -32 - Math.random() * 24;
        }
        if (cr.timer <= 0) {
          this.collapsingRocks.splice(i, 1);
          const boulder = createFallingBoulder(cr.x, cr.y, cr.r, 91000 + this.collapsedRockCount * 173);
          // Push player safely out if standing right at the edge
          const dxp = this.player.x - boulder.x;
          const dyp = this.player.y - boulder.y;
          const dp = Math.hypot(dxp, dyp);
          const minSep = boulder.boundR + this.player.radius + 4;
          if (dp < minSep) {
            const nx = dp > 0.01 ? dxp / dp : 1;
            const ny = dp > 0.01 ? dyp / dp : 0;
            this.player.x = Math.max(this.player.radius, Math.min(WIDTH - this.player.radius, boulder.x + nx * minSep));
            this.player.y = Math.max(this.player.radius, Math.min(HEIGHT - this.player.radius, boulder.y + ny * minSep));
          }
          this.obstacles.push(boulder);
          this.environment.precacheObstacles([boulder], false);
          this.collapsedRockCount += 1;

          this.audio.playDistantRockfall(this.player);
          this.audio.playStoneLureImpact(this.player, cr.x, cr.y);
          if (this.isPointInWater(cr.x, cr.y)) {
            this.spawnWaterRipple(cr.x, cr.y, 44, 1.05, true);
            this.spawnWaterRipple(cr.x, cr.y, 26, 0.72, true);
            this.audio.playWaterSplash(this.player, cr.x, cr.y, 1.0);
          }
          this.shakeTimer = Math.max(this.shakeTimer, this.saveState.reduceJumpscares ? 0.16 : 0.32);
          this.shakeIntensity = Math.max(this.shakeIntensity, this.saveState.reduceJumpscares ? 1.6 : 3.4);
          this.rings.push({
            x: cr.x,
            y: cr.y,
            radius: 10,
            isLure: true,
            hitObstacles: new Set([boulder]),
            hitHunters: new Set(),
            hitPools: new Set(),
            hitPatches: new Set(),
          });
        }
      }
    }

    const fadeDur = this.levelConfig.fadeDuration;
    const maxWaveAge = RING_MAX_RADIUS / RING_SPEED + fadeDur;
    for (let i = this.caveWaves.length - 1; i >= 0; i--) {
      const wave = this.caveWaves[i];
      wave.age += dt;
      if (wave.radius < RING_MAX_RADIUS) {
        wave.radius = Math.min(RING_MAX_RADIUS, wave.radius + RING_SPEED * dt);
      }
      if (wave.age >= maxWaveAge) {
        this.caveWaves.splice(i, 1);
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.radius += RING_SPEED * dt;

      if (!ring.isMimic) {
        for (const ob of this.obstacles) {
          if (ring.hitObstacles.has(ob)) continue;
          const cp = closestPointOnPolygon(ring.x, ring.y, ob.worldPoly);
          if (ring.radius >= cp.dist) {
            ring.hitObstacles.add(ob);
            ob.litTimer = fadeDur;
          }
        }

        for (const p of this.pages) {
          if (p.collected || ring.hitPatches.has(p)) continue;
          if (ring.radius >= Math.max(0, Math.hypot(p.x - ring.x, p.y - ring.y) - 6)) {
            ring.hitPatches.add(p);
            p.litTimer = fadeDur;
          }
        }

        for (const f of this.oilFlasks) {
          if (f.collected || ring.hitPatches.has(f)) continue;
          if (ring.radius >= Math.max(0, Math.hypot(f.x - ring.x, f.y - ring.y) - 8)) {
            ring.hitPatches.add(f);
            f.litTimer = fadeDur;
          }
        }

        for (const a of this.alcoves) {
          if (ring.hitPatches.has(a)) continue;
          if (ring.radius >= Math.max(0, Math.hypot(a.x - ring.x, a.y - ring.y) - 18)) {
            ring.hitPatches.add(a);
            a.litTimer = fadeDur;
          }
        }

        if (this.goldenEmber && !this.goldenEmber.collected && !ring.hitPatches.has(this.goldenEmber)) {
          if (
            ring.radius >=
            Math.max(0, Math.hypot(this.goldenEmber.x - ring.x, this.goldenEmber.y - ring.y) - 8)
          ) {
            ring.hitPatches.add(this.goldenEmber);
            this.goldenEmber.litTimer = fadeDur;
          }
        }

        for (const pool of this.blackPools) {
          if (ring.hitPools.has(pool)) continue;
          const distToPool = Math.hypot(pool.x - ring.x, pool.y - ring.y);
          if (ring.radius >= Math.max(0, distToPool - pool.rx)) {
            ring.hitPools.add(pool);
            pool.litTimer = fadeDur;
          }
        }

        for (const g of this.gravelPatches) {
          if (ring.hitPatches.has(g)) continue;
          if (ring.radius >= Math.max(0, Math.hypot(g.x - ring.x, g.y - ring.y) - g.rx)) {
            ring.hitPatches.add(g);
            g.litTimer = fadeDur;
          }
        }

        for (const b of this.looseBeams) {
          if (ring.hitPatches.has(b)) continue;
          if (ring.radius >= Math.max(0, Math.hypot(b.x - ring.x, b.y - ring.y) - b.len * 0.5)) {
            ring.hitPatches.add(b);
            b.litTimer = fadeDur;
          }
        }

        for (const c of this.boneClusters) {
          if (ring.hitPatches.has(c)) continue;
          if (ring.radius >= Math.max(0, Math.hypot(c.x - ring.x, c.y - ring.y) - c.r)) {
            ring.hitPatches.add(c);
            c.litTimer = fadeDur;
          }
        }

        for (const hunter of this.hunters) {
          if (ring.hitHunters.has(hunter)) continue;
          const distToHunter = Math.hypot(hunter.x - ring.x, hunter.y - ring.y);
          const touchDist = Math.max(0, distToHunter - hunter.radius);
          if (ring.radius >= touchDist) {
            ring.hitHunters.add(hunter);
            hunter.litTimer = fadeDur;
            this.alertHunterToSound(hunter, ring.x, ring.y, true);
          }
        }
      }

      const maxRingR = ring.isMimic ? 240 : ring.isLure ? STONE_LURE_RING_MAX : RING_MAX_RADIUS;
      if (ring.radius >= maxRingR) {
        this.rings.splice(i, 1);
      }
    }

    for (const hunter of this.hunters) {
      this.updateHunter(hunter, dt, playerMovedFast);
      if (
        !this.activeAlcove &&
        Math.hypot(this.player.x - hunter.x, this.player.y - hunter.y) <= this.player.radius + hunter.radius
      ) {
        if (this.isTutorial) {
          // Player cannot be caught during the tutorial — gently nudge apart
          const dx = this.player.x - hunter.x;
          const dy = this.player.y - hunter.y;
          const d = Math.hypot(dx, dy) || 1;
          this.player.x = hunter.x + (dx / d) * (this.player.radius + hunter.radius + 10);
          this.player.y = hunter.y + (dy / d) * (this.player.radius + hunter.radius + 10);
          this.updateLanternWorldPos();
        } else {
          this.triggerCaught(hunter);
          return;
        }
      }
    }

    if (!this.isTutorial) {
      this.updateAtmosphereEvents(dt, movedDist > 0.05);
    }
    this.updateCharacterReactions(dt);
  }

  private getLanternFlicker(): number {
    const calm = 1 + Math.sin(this.visualTime * 3.4) * 0.032 + Math.sin(this.visualTime * 5.8 + 1.1) * 0.018;
    const sputterAmount = Math.max(0, (this.player.nearness - 0.15) * 0.24);
    const sputter =
      sputterAmount > 0
        ? (Math.sin(this.visualTime * 2.1) * 0.55 + Math.sin(this.visualTime * 0.9 + 0.8) * 0.45) * sputterAmount
        : 0;
    return Math.max(0.62, calm + sputter);
  }

  private getLanternLightScale(): number {
    return (0.32 + 0.44 * this.player.lanternOil) * (1 - this.lanternDim);
  }

  private drawParallaxLayers(
    targetCtx: CanvasRenderingContext2D,
    useLitAlpha: boolean,
    camXOverride?: number,
    camYOverride?: number,
    boostScale = 1,
    viewBounds?: { minX: number; minY: number; w: number; h: number }
  ): void {
    this.environment.drawParallaxLayers(
      targetCtx,
      useLitAlpha,
      this.player.x,
      this.player.y,
      camXOverride,
      camYOverride,
      boostScale,
      viewBounds
    );
  }

  private renderCaveBackground(lanternPos: { x: number; y: number }, oilScale: number): void {
    this.environment.renderCaveBackground(
      this.ctx,
      this.player.x,
      this.player.y,
      lanternPos,
      oilScale,
      this.visualTime,
      this.caveWaves,
      this.levelConfig.fadeDuration,
      this.lowDetailMode
    );
  }

  private renderDistantMist(): void {
    this.environment.renderDistantMist(this.ctx, this.mistBands, this.visualTime, this.view);
  }

  private renderBoneClusters(lanternPos: { x: number; y: number }, oilScale: number): void {
    if (this.boneClusters.length === 0) return;
    const ctx = this.ctx;
    for (const c of this.boneClusters) {
      const dist = Math.hypot(c.x - lanternPos.x, c.y - lanternPos.y);
      const lAlpha = Math.max(0, 1 - dist / (165 * oilScale)) * 0.85;
      const rAlpha = c.litTimer > 0 ? Math.min(0.75, c.litTimer / Math.max(0.4, this.levelConfig.fadeDuration)) : 0;
      const alpha = Math.max(lAlpha, rAlpha);
      if (alpha <= 0.02) continue;

      ctx.save();
      ctx.translate(c.x, c.y);
      // Soft bed of pale dust under the bones
      const bg = ctx.createRadialGradient(0, 0, 2, 0, 0, c.r + 3);
      bg.addColorStop(0, `rgba(128, 118, 96, ${(alpha * 0.24).toFixed(3)})`);
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(0, 0, c.r + 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineCap = 'round';
      for (const b of c.bones) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.angle + (c.cracked ? 0.35 : 0));
        const len = c.cracked ? b.len * 0.72 : b.len;
        ctx.strokeStyle = `rgba(210, 198, 174, ${(alpha * 0.72).toFixed(3)})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-len * 0.5, 0);
        ctx.lineTo(len * 0.5, 0);
        ctx.stroke();

        // Joint knobs
        ctx.fillStyle = `rgba(224, 214, 192, ${(alpha * 0.75).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(-len * 0.5, -0.5, 1.15, 0, Math.PI * 2);
        ctx.arc(len * 0.5, 0.5, 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  private renderFloorPatches(lanternPos: { x: number; y: number }, oilScale: number): void {
    this.environment.renderFloorPatches(
      this.ctx,
      this.gravelPatches,
      this.looseBeams,
      lanternPos,
      oilScale,
      this.levelConfig.fadeDuration
    );
  }

  private renderPages(lanternPos: { x: number; y: number }, oilScale: number): void {
    const ctx = this.ctx;
    const fadeDur = this.levelConfig.fadeDuration;
    const reach = 135 * oilScale;

    for (const p of this.pages) {
      if (p.collected) continue;
      const distL = Math.hypot(p.x - lanternPos.x, p.y - lanternPos.y);
      const nearA = Math.max(0, 1 - distL / reach) * 0.9;
      const alpha = Math.max(0.12, (p.litTimer / fadeDur) * 0.85, nearA);

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);

      ctx.fillStyle = `rgba(218, 212, 194, ${(0.88 * alpha).toFixed(4)})`;
      ctx.strokeStyle = `rgba(98, 92, 80, ${(0.7 * alpha).toFixed(4)})`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-4.5, -5.5);
      ctx.lineTo(2.5, -5.5);
      ctx.lineTo(4.5, -3.5);
      ctx.lineTo(4.5, 5.5);
      ctx.lineTo(-4.5, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = `rgba(74, 70, 62, ${(0.65 * alpha).toFixed(4)})`;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(-2.5, -2.5);
      ctx.lineTo(2.2, -2.5);
      ctx.moveTo(-2.5, 0);
      ctx.lineTo(2.5, 0);
      ctx.moveTo(-2.5, 2.5);
      ctx.lineTo(1.4, 2.5);
      ctx.stroke();

      ctx.restore();
    }
  }

  private renderBlackPools(lanternPos: { x: number; y: number }, flicker: number, oilScale: number): void {
    this.environment.renderBlackPools(
      this.ctx,
      this.blackPools,
      this.embers,
      lanternPos,
      flicker,
      oilScale,
      this.visualTime,
      this.levelConfig.fadeDuration
    );
  }

  private renderLanternGroundPool(lanternPos: { x: number; y: number }, flicker: number, oilScale: number): void {
    this.environment.renderLanternGroundPool(
      this.ctx,
      lanternPos,
      flicker,
      oilScale,
      this.player.lanternOil,
      this.lanternDim
    );
  }

  private renderObstacles(lanternPos: { x: number; y: number }, oilScale: number): void {
    this.environment.renderObstacles(
      this.ctx,
      this.obstacles,
      this.embers,
      lanternPos,
      oilScale,
      this.levelConfig.fadeDuration,
      this.lowDetailMode
    );
  }

  private renderWaterDropsAndRipples(lanternPos: { x: number; y: number }, oilScale: number): void {
    this.environment.renderWaterDropsAndRipples(this.ctx, this.waterDrops, this.waterRipples, lanternPos, oilScale);
  }

  private renderDriftingDust(lanternPos: { x: number; y: number }, oilScale: number): void {
    this.environment.renderDriftingDust(this.ctx, this.dustMotes, this.embers, lanternPos, oilScale);
  }

  private getFilledDoorSockets(): number {
    if (this.embersCollected <= 0) return 0;
    if (this.embersCollected >= this.levelConfig.embers) return 3;
    if (this.levelConfig.embers === 3) return this.embersCollected;
    return this.embersCollected >= Math.ceil(this.levelConfig.embers * 0.5) ? 2 : 1;
  }

  private renderExitDoor(lanternPos: { x: number; y: number }, oilScale: number): void {
    const ctx = this.ctx;
    const cx = this.exitDoor.x;
    const w = this.exitDoor.width;
    const h = this.exitDoor.height;
    const left = cx - w / 2;

    if (this.exitDoor.openProgress > 0.02) {
      const p = this.exitDoor.openProgress;
      const beamSpread = 32 + p * 44;
      const beamDepth = 30 + p * 84;

      const dayGrad = ctx.createLinearGradient(cx, 0, cx, beamDepth);
      dayGrad.addColorStop(0, `rgba(222, 234, 242, ${(0.42 * p).toFixed(4)})`);
      dayGrad.addColorStop(0.45, `rgba(186, 206, 220, ${(0.18 * p).toFixed(4)})`);
      dayGrad.addColorStop(1, 'rgba(186, 206, 220, 0)');

      ctx.fillStyle = dayGrad;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.42 * p, 4);
      ctx.lineTo(cx + w * 0.42 * p, 4);
      ctx.lineTo(cx + beamSpread, beamDepth);
      ctx.lineTo(cx - beamSpread, beamDepth);
      ctx.closePath();
      ctx.fill();
    }

    const distLantern = Math.hypot(cx - lanternPos.x, 10 - lanternPos.y);
    const lanternReach = 150 * oilScale;
    const nearVis = Math.max(0.28, 1 - distLantern / lanternReach);
    const vis = Math.max(nearVis, this.exitDoor.openProgress * 0.9);

    ctx.save();
    ctx.globalAlpha = vis;

    ctx.fillStyle = '#222b33';
    ctx.strokeStyle = '#415260';
    ctx.lineWidth = 1.2;
    ctx.fillRect(left - 7, 0, w + 14, h + 4);
    ctx.strokeRect(left - 7, 0.5, w + 14, h + 3.5);

    ctx.strokeStyle = '#12171d';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(left - 7, 7);
    ctx.lineTo(left, 7);
    ctx.moveTo(left + w, 7);
    ctx.lineTo(left + w + 7, 7);
    ctx.moveTo(cx - 11, 0);
    ctx.lineTo(cx - 11, 6);
    ctx.moveTo(cx + 11, 0);
    ctx.lineTo(cx + 11, 6);
    ctx.stroke();

    ctx.fillStyle = 'rgba(56, 98, 60, 0.85)';
    for (const [mx, my, mr] of [
      [left - 5, 11, 3.2],
      [left - 2, 14, 2.5],
      [left + w + 4, 9, 3.0],
      [left + w + 2, 14, 2.2],
    ]) {
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = this.exitDoor.open
      ? `rgba(218, 232, 240, ${(0.75 * this.exitDoor.openProgress + 0.1).toFixed(4)})`
      : '#0b0e12';
    ctx.fillRect(left, 5, w, h - 2);

    const slideOffset = this.exitDoor.openProgress * (w - 4);
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 5, w, h - 1);
    ctx.clip();

    const doorX = left - slideOffset;
    ctx.fillStyle = '#3c2a1d';
    ctx.fillRect(doorX, 5, w, h - 2);

    ctx.strokeStyle = '#24180f';
    ctx.lineWidth = 0.9;
    for (let px = 8; px < w; px += 8) {
      ctx.beginPath();
      ctx.moveTo(doorX + px, 5);
      ctx.lineTo(doorX + px, 5 + h - 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#5c3424';
    ctx.fillRect(doorX, 7.5, w, 2.2);
    ctx.fillRect(doorX, 13, w, 2.2);
    ctx.fillStyle = '#7a4a34';
    for (let rx = 5; rx < w; rx += 9) {
      ctx.fillRect(doorX + rx, 8.1, 1.1, 1.1);
      ctx.fillRect(doorX + rx, 13.6, 1.1, 1.1);
    }
    ctx.restore();
    ctx.restore();

    const filledCount = this.getFilledDoorSockets();
    for (let i = 0; i < 3; i++) {
      const sx = cx + (i - 1) * 12;
      const sy = 4;

      ctx.fillStyle = '#0a0d11';
      ctx.strokeStyle = 'rgba(110, 128, 142, 0.55)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (i < filledCount) {
        const sg = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, 7);
        sg.addColorStop(0, 'rgba(255, 200, 96, 0.85)');
        sg.addColorStop(1, 'rgba(255, 140, 35, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sx, sy, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffc25c';
        ctx.beginPath();
        ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const p of this.doorDustParticles) {
      const a = Math.max(0, 1 - p.age / p.life) * 0.55;
      ctx.fillStyle = `rgba(175, 184, 190, ${a.toFixed(4)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderEmbersAndHud(): void {
    const ctx = this.ctx;
    for (const ember of this.embers) {
      if (ember.collected) continue;

      const pulse = 0.88 + Math.sin(this.visualTime * 2.4 + ember.phase) * 0.12;
      const glowRadius = EMBER_GLOW_RADIUS * pulse;
      const glow = ctx.createRadialGradient(ember.x, ember.y, 1.5, ember.x, ember.y, glowRadius);
      glow.addColorStop(0, 'rgba(255, 178, 68, 0.52)');
      glow.addColorStop(0.45, 'rgba(232, 120, 28, 0.2)');
      glow.addColorStop(1, 'rgba(232, 120, 28, 0)');

      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ember.x, ember.y, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(ember.x, ember.y);

      ctx.fillStyle = '#261914';
      ctx.beginPath();
      ctx.moveTo(-5.2, -1.2);
      ctx.lineTo(-2.1, -4.4);
      ctx.lineTo(3.2, -3.6);
      ctx.lineTo(5.4, 0.8);
      ctx.lineTo(2.2, 4.3);
      ctx.lineTo(-3.4, 3.8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ff9a2e';
      ctx.beginPath();
      ctx.ellipse(0, 0.2, 2.8, 2.1, 0.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffd678';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(-3.2, -1.0);
      ctx.lineTo(0.2, 0.4);
      ctx.lineTo(3.4, -0.8);
      ctx.moveTo(0.2, 0.4);
      ctx.lineTo(-1.1, 2.9);
      ctx.stroke();

      ctx.fillStyle = '#fff0b5';
      ctx.beginPath();
      ctx.arc(0.1, 0.2, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const s of this.emberSparks) {
      const a = Math.max(0, 1 - s.age / s.life) * 0.88;
      ctx.fillStyle = `${s.color ?? 'rgba(255, 204, 102, '}${a.toFixed(4)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Screen-space safe HUD is rendered separately in renderHudOverlay()
  }

  private renderHudOverlay(): void {
    const ctx = this.ctx;
    const padL = Math.max(14, this.safeInsets.left + 8);
    const padT = Math.max(14, this.safeInsets.top + 8);
    const padR = Math.max(14, this.safeInsets.right + 8);
    const topY = padT + 6;

    for (let i = 0; i < this.levelConfig.embers; i++) {
      const px = padL + 6 + i * 14;
      ctx.beginPath();
      ctx.arc(px, topY, 3.4, 0, Math.PI * 2);
      if (i < this.embersCollected) {
        ctx.fillStyle = 'rgba(255, 186, 76, 0.9)';
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(255, 186, 76, 0.34)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }

    if (this.goldenEmber) {
      const gx = padL + 6 + this.levelConfig.embers * 14 + 6;
      ctx.save();
      ctx.translate(gx, topY);
      ctx.beginPath();
      ctx.moveTo(0, -4.5);
      ctx.lineTo(4, 0);
      ctx.lineTo(0, 4.5);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      if (this.goldenFound) {
        ctx.fillStyle = 'rgba(252, 224, 118, 0.94)';
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(252, 224, 118, 0.42)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(215, 226, 236, 0.62)';
    ctx.font = '12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    if (!this.isTutorial) {
      ctx.fillText(`Pages ${this.pagesFound}/${PAGES_PER_LEVEL}`, padL + 2, topY + 19);
    }

    const stoneRowOffset = this.isTutorial ? 19 : 33;
    // Compact stone pips
    for (let i = 0; i < STONES_PER_LEVEL; i++) {
      const sx = padL + 6 + i * 12;
      const sy = topY + stoneRowOffset;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 3.6, 2.5, 0.2, 0, Math.PI * 2);
      if (i < this.stonesLeft) {
        ctx.fillStyle = 'rgba(176, 192, 204, 0.85)';
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(140, 158, 172, 0.34)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(205, 218, 228, 0.56)';
    ctx.font = '11px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Stones ${this.stonesLeft}/${STONES_PER_LEVEL}`, padL + 42, topY + stoneRowOffset + 3);

    ctx.font = '12px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(215, 226, 236, 0.58)';
    ctx.textAlign = 'right';
    // Sit neatly to the left of the Pause button inside the safe top-right corner
    ctx.fillText(
      this.isTutorial ? `Tutorial ${this.tutorialStep}/5` : `Level ${this.currentLevel + 1}/${LEVELS.length}`,
      this.view.cssW - padR - 98,
      topY + 10
    );
  }

  private drawHookedFingers(
    hx: number,
    hy: number,
    dirAngle: number,
    tapAmount: number,
    alpha: number,
    isGrippingObstacle: boolean
  ): void {
    drawHookedFingersDetailed(this.ctx, hx, hy, dirAngle, tapAmount, alpha, isGrippingObstacle);
  }

  private renderHunter(hunter: Hunter, lanternPos: { x: number; y: number }, oilScale: number): void {
    renderHunterDetailed(
      this.ctx,
      hunter,
      { x: this.player.x, y: this.player.y },
      lanternPos,
      oilScale,
      this.levelConfig.fadeDuration,
      this.visualTime
    );
  }

  private renderCreatureFace(
    x: number,
    y: number,
    rotation: number,
    scale: number,
    alpha: number,
    jawOpenAmount: number
  ): void {
    renderCreatureFaceDetailed(this.ctx, x, y, rotation, scale, alpha, jawOpenAmount, this.visualTime);
  }

  private renderEdgeFace(): void {
    if (!this.edgeEvent.active) return;

    const t = this.edgeEvent.timer / EDGE_SHOW_DURATION;
    let slide = 1;
    let alpha = 1;
    if (t < 0.16) {
      slide = t / 0.16;
      alpha = slide;
    } else if (t > 0.58) {
      const outT = (t - 0.58) / 0.42;
      slide = 1 - outT;
      alpha = 1 - outT;
    }

    const scale = this.saveState.reduceJumpscares ? 3.2 : 4.2;
    const maxAlpha = this.saveState.reduceJumpscares ? 0.45 : 0.92;
    const inset = -28 + slide * 48;
    let x = 0;
    let y = 0;
    let rot = 0;

    if (this.edgeEvent.edge === 'left') {
      x = inset;
      y = this.edgeEvent.pos;
      rot = Math.PI * 0.5;
    } else if (this.edgeEvent.edge === 'right') {
      x = WIDTH - inset;
      y = this.edgeEvent.pos;
      rot = -Math.PI * 0.5;
    } else if (this.edgeEvent.edge === 'top') {
      x = this.edgeEvent.pos;
      y = inset;
      rot = Math.PI;
    } else {
      x = this.edgeEvent.pos;
      y = HEIGHT - inset;
      rot = 0;
    }

    this.renderCreatureFace(x, y, rot, scale, alpha * maxAlpha, 0.28);
  }

  private renderWetPrints(lanternPos: { x: number; y: number }, oilScale: number): void {
    this.environment.renderWetPrints(this.ctx, this.wetPrints, lanternPos, this.rings, oilScale);
  }

  private renderHunterLongShadow(hunter: Hunter, lanternPos: { x: number; y: number }, oilScale: number): void {
    renderHunterLongShadowDetailed(this.ctx, hunter, lanternPos, oilScale);
  }

  private renderCloseEvents(): void {
    const ctx = this.ctx;
    const reduce = this.saveState.reduceJumpscares;

    // 1. Ceiling drop warning particles and descending silhouette
    if (this.ceilingDrop.phase !== 'idle') {
      for (const d of this.ceilingDrop.dust) {
        const a = Math.max(0, 1 - d.age / d.life) * 0.6;
        ctx.fillStyle = `rgba(176, 188, 196, ${a.toFixed(4)})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        ctx.fill();
      }

      if (this.ceilingDrop.phase === 'hit' || this.ceilingDrop.phase === 'fade') {
        const hitProg =
          this.ceilingDrop.phase === 'hit'
            ? Math.min(1, (0.72 - this.ceilingDrop.timer) / 0.14)
            : 1 - Math.max(0, this.ceilingDrop.timer / 0.58);
        const dropY =
          this.ceilingDrop.phase === 'hit'
            ? this.ceilingDrop.y - (1 - hitProg) * 86
            : this.ceilingDrop.y - hitProg * 92;
        const alpha =
          (this.ceilingDrop.phase === 'hit' ? 0.94 : Math.max(0, this.ceilingDrop.timer / 0.58) * 0.9) *
          (reduce ? 0.56 : 1);
        const scale = reduce ? 1.85 : 2.75;

        const shadowGrad = ctx.createRadialGradient(
          this.ceilingDrop.x,
          this.ceilingDrop.y,
          2,
          this.ceilingDrop.x,
          this.ceilingDrop.y,
          28 * scale * 0.5
        );
        shadowGrad.addColorStop(0, `rgba(0, 0, 0, ${(0.58 * alpha).toFixed(4)})`);
        shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = shadowGrad;
        ctx.beginPath();
        ctx.arc(this.ceilingDrop.x, this.ceilingDrop.y, 28 * scale * 0.5, 0, Math.PI * 2);
        ctx.fill();

        this.renderCreatureFace(this.ceilingDrop.x, dropY, 0, scale, alpha, reduce ? 0.42 : 0.72);
      }
    }

    // 2. Reaching hand from behind a boulder
    if (this.boulderHand.phase === 'reach' || this.boulderHand.phase === 'retract') {
      const r = this.boulderHand.reach;
      const ext = (reduce ? 24 : 38) * r;
      const ex = this.boulderHand.baseX + Math.cos(this.boulderHand.angle) * ext;
      const ey = this.boulderHand.baseY + Math.sin(this.boulderHand.angle) * ext;
      const alpha = r * (reduce ? 0.65 : 0.95);

      ctx.strokeStyle = `rgba(38, 42, 48, ${(0.85 * alpha).toFixed(4)})`;
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.boulderHand.baseX, this.boulderHand.baseY);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.strokeStyle = `rgba(148, 156, 164, ${(0.95 * alpha).toFixed(4)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(this.boulderHand.baseX, this.boulderHand.baseY);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      this.drawHookedFingers(ex, ey, this.boulderHand.angle, this.visualTime * 9, alpha, false);
    }

    // 3. Returning ring face close to player
    if (this.ringFace.phase === 'show' || this.ringFace.phase === 'fade') {
      const alpha =
        (this.ringFace.phase === 'show' ? 0.92 : Math.max(0, this.ringFace.timer / 0.48) * 0.92) *
        (reduce ? 0.5 : 1);
      const scale = reduce ? 2.1 : 3.2;
      this.renderCreatureFace(this.ringFace.x, this.ringFace.y, this.ringFace.angle, scale, alpha, reduce ? 0.35 : 0.62);
    }
  }

  private renderCaughtLunge(): void {
    const ctx = this.ctx;
    const t = this.caughtSequence.timer;
    const reduce = this.saveState.reduceJumpscares;

    // Gradually deepen darkness while lantern dies and wet breathing plays (0.50–1.08s)
    if (t > 0.50) {
      const darkT = Math.min(1, (t - 0.50) / 0.58);
      ctx.fillStyle = `rgba(3, 5, 8, ${(darkT * 0.9).toFixed(4)})`;
      ctx.fillRect(this.view.minX, this.view.minY, this.view.w, this.view.h);
    }

    if (t < 1.08) return;

    const lungeT = Math.min(1, (t - 1.08) / 0.48);
    const eased = 1 - Math.pow(1 - lungeT, 2.4);
    const maxScale = reduce ? 5.8 : 19.2;
    const scale = 2.0 + eased * maxScale;
    const jawOpen = 0.3 + eased * (reduce ? 0.52 : 0.95);
    const faceFade = t > 1.85 ? Math.max(0, 1 - (t - 1.85) / 0.85) : 1;

    if (faceFade > 0.01) {
      this.renderCreatureFace(WIDTH / 2, HEIGHT / 2, 0, scale, 0.98 * faceFade, jawOpen);
    }

    if (t > 1.90) {
      const fadeT = Math.min(1, (t - 1.90) / 2.25);
      ctx.fillStyle = `rgba(4, 7, 10, ${fadeT.toFixed(4)})`;
      ctx.fillRect(this.view.minX, this.view.minY, this.view.w, this.view.h);
    }
  }

  private renderPlayer(flicker: number, oilScale: number): void {
    const ctx = this.ctx;
    const stride = Math.sin(this.player.walkPhase) * this.player.strideActive;
    const crouch = this.player.crouch;
    const breathExpand = Math.sin(this.player.breathPhase) * (0.28 + this.player.nearness * 0.45);
    const strideLen = (1 - crouch * 0.42) * 3.8;
    const cover = this.player.coveringMouth;

    const trembleAmt = this.player.nearness > 0.12 ? (this.player.nearness - 0.12) * 1.35 : 0;
    const trembleX = Math.sin(this.visualTime * 34) * trembleAmt;
    const trembleY = Math.cos(this.visualTime * 41 + 0.7) * trembleAmt;

    ctx.save();
    ctx.translate(this.player.x, this.player.y);

    const shadowGrad = ctx.createRadialGradient(0, 2.5, 1, 0, 2.5, 9.5);
    shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.ellipse(0, 2.5, 9.2, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(this.player.facingAngle + (this.limpTimer > 0 ? Math.sin(this.player.walkPhase) * 0.14 * Math.min(1, this.limpTimer) : 0));
    const limpDip = this.limpTimer > 0 ? Math.max(0, Math.sin(this.player.walkPhase)) * 0.08 * Math.min(1, this.limpTimer) : 0;
    ctx.scale(1 - crouch * 0.14 - limpDip, 1 + crouch * 0.06 + limpDip * 0.5);

    for (const side of [-1, 1]) {
      const stepX = side * stride * strideLen;
      const bootY = side * 2.5;
      ctx.strokeStyle = '#3a403a';
      ctx.lineWidth = 2.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, bootY);
      ctx.lineTo(stepX + 1.2, bootY);
      ctx.stroke();

      ctx.fillStyle = '#3a2b20';
      ctx.strokeStyle = '#221812';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.ellipse(stepX + 2.4, bootY, 2.2, 1.35, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#544030';
      ctx.beginPath();
      ctx.arc(stepX + 3.1, bootY - 0.2, 0.75, 0, Math.PI * 2);
      ctx.fill();
    }

    const walkLeftX = 1.5 - stride * 2.6;
    const walkLeftY = -4.6;
    const coverLeftX = 2.8 + crouch * 0.8;
    const coverLeftY = -0.3;
    const leftHandX = walkLeftX + (coverLeftX - walkLeftX) * cover;
    const leftHandY = walkLeftY + (coverLeftY - walkLeftY) * cover;

    ctx.strokeStyle = '#565d53';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0.4, -3.8);
    ctx.lineTo(leftHandX, leftHandY);
    ctx.stroke();
    ctx.fillStyle = '#c4b09d';
    ctx.beginPath();
    ctx.arc(leftHandX + 0.5, leftHandY, 1.15, 0, Math.PI * 2);
    ctx.fill();

    const handX = 5.4 - crouch * 0.9 + trembleX * 0.6;
    const handY = 4.2 - crouch * 0.5 + trembleY * 0.6;
    ctx.strokeStyle = '#5c6459';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0.8, 3.8);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    ctx.fillStyle = '#c4b09d';
    ctx.beginPath();
    ctx.arc(handX, handY, 1.15, 0, Math.PI * 2);
    ctx.fill();

    const torsoRx = 4.3 + breathExpand * 0.35;
    const torsoRy = 5.1 + breathExpand * 0.4;
    ctx.fillStyle = '#4c5349';
    ctx.strokeStyle = '#2b302a';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(0, 0, torsoRx, torsoRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#626a5e';
    ctx.beginPath();
    ctx.ellipse(0.6, 0, torsoRx * 0.72, torsoRy * 0.78, 0, -Math.PI * 0.65, Math.PI * 0.65);
    ctx.fill();

    ctx.fillStyle = '#313630';
    ctx.beginPath();
    ctx.ellipse(1.2, 0, 2.2, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();

    const packRock = -stride * 0.65;
    ctx.save();
    ctx.translate(-3.4, packRock);
    ctx.rotate(-stride * 0.08);

    ctx.strokeStyle = '#352b21';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(1.2, -2.8);
    ctx.lineTo(3.8, -3.2);
    ctx.moveTo(1.2, 2.8);
    ctx.lineTo(3.8, 3.2);
    ctx.stroke();

    ctx.fillStyle = '#5c5040';
    ctx.strokeStyle = '#2f271f';
    ctx.lineWidth = 0.8;
    drawRoundedRect(ctx, -2.5, -3.6, 3.8, 7.2, 1.3);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#9f8c6c';
    ctx.lineWidth = 0.85;
    for (let r = 0; r < 3; r++) {
      ctx.beginPath();
      ctx.ellipse(-0.9, -1.8 + r * 0.65, 1.4, 1.1, 0.25, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    const headX = 1.2 + crouch * 1.1;
    ctx.fillStyle = '#58626b';
    ctx.strokeStyle = '#2b3238';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(headX, 0, 3.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#707c86';
    ctx.beginPath();
    ctx.arc(headX - 0.3, -0.4, 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(210, 220, 228, 0.38)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(headX - 1.4, -1.6);
    ctx.lineTo(headX + 0.5, -2.2);
    ctx.moveTo(headX - 0.6, 1.5);
    ctx.lineTo(headX + 1.1, 1.8);
    ctx.stroke();

    ctx.fillStyle = '#8a7858';
    ctx.fillRect(headX + 2.7, -1.0, 1.0, 2.0);

    const lx = handX + 1.3;
    const ly = handY + 0.6;
    const lanternLife = this.screenMode === 'caught' ? Math.max(0, 1 - this.caughtSequence.lanternOut) : 1;
    ctx.save();
    ctx.translate(lx, ly);
    if (this.screenMode === 'caught') {
      ctx.rotate(this.caughtSequence.swingAngle);
    }

    const glassGlowR = 22 * flicker * oilScale * lanternLife;
    if (glassGlowR > 0.5) {
      const lg = ctx.createRadialGradient(0, 0, 0.6, 0, 0, glassGlowR);
      lg.addColorStop(0, `rgba(255, 228, 152, ${(0.58 * (0.65 + 0.35 * this.player.lanternOil) * lanternLife).toFixed(4)})`);
      lg.addColorStop(0.38, `rgba(246, 158, 48, ${(0.24 * (0.65 + 0.35 * this.player.lanternOil) * lanternLife).toFixed(4)})`);
      lg.addColorStop(1, 'rgba(246, 158, 48, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(0, 0, glassGlowR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(212, 232, 242, 0.32)';
    ctx.strokeStyle = '#262d34';
    ctx.lineWidth = 0.7;
    ctx.fillRect(-1.7, -1.9, 3.4, 3.8);
    ctx.strokeRect(-1.7, -1.9, 3.4, 3.8);

    // Lantern glass fogging when breathing hard
    const fogAmt = Math.min(0.68, Math.max(0, (this.player.nearness - 0.12) * 0.78) + (Math.sin(this.player.breathPhase) * 0.5 + 0.5) * this.player.nearness * 0.18);
    if (fogAmt > 0.03) {
      const fogGrad = ctx.createRadialGradient(0, 0, 0.4, 0, 0, 3.2);
      fogGrad.addColorStop(0, `rgba(222, 232, 236, ${(fogAmt * 0.68).toFixed(3)})`);
      fogGrad.addColorStop(1, `rgba(196, 212, 220, 0)`);
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-2.1, -2.3, 4.2, 4.6);
    }

    const flameOffsetX = Math.sin(this.visualTime * 6.5 + this.player.walkPhase) * 0.38;
    const flameScale = (0.72 + 0.28 * this.player.lanternOil) * flicker * (1 - this.lanternDim * 0.48) * lanternLife;
    if (flameScale > 0.04) {
      ctx.fillStyle = '#ff9d2e';
      ctx.beginPath();
      ctx.ellipse(flameOffsetX, 0.1, 1.0 * flameScale, 1.45 * flameScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff4c8';
      ctx.beginPath();
      ctx.arc(flameOffsetX, 0.2, 0.55 * flameScale, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#2c343c';
    ctx.fillRect(-2.0, -2.5, 4.0, 0.9);
    ctx.fillRect(-2.0, 1.6, 4.0, 0.9);

    ctx.strokeStyle = '#242a30';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(-1.0, -1.9);
    ctx.lineTo(-1.0, 1.9);
    ctx.moveTo(1.0, -1.9);
    ctx.lineTo(1.0, 1.9);
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  }

  private renderMenuBackdrop(): void {
    const ctx = this.ctx;
    const camX = Math.sin(this.visualTime * 0.16) * 180;
    const camY = Math.cos(this.visualTime * 0.12) * 110;
    this.drawParallaxLayers(ctx, false, camX, camY, 1.6, this.view);
    this.renderDistantMist();

    const lanPos = { x: 162, y: 458 };
    const flicker = this.getLanternFlicker();
    const poolR = 135 * flicker;
    const pool = ctx.createRadialGradient(lanPos.x, lanPos.y, 4, lanPos.x, lanPos.y, poolR);
    pool.addColorStop(0, 'rgba(255, 212, 128, 0.22)');
    pool.addColorStop(0.45, 'rgba(220, 128, 38, 0.08)');
    pool.addColorStop(1, 'rgba(80, 38, 12, 0)');
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(lanPos.x, lanPos.y, poolR, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(lanPos.x, lanPos.y);
    ctx.fillStyle = 'rgba(210, 230, 240, 0.35)';
    ctx.strokeStyle = '#2b353e';
    ctx.lineWidth = 1.0;
    ctx.fillRect(-3.5, -5, 7, 9);
    ctx.strokeRect(-3.5, -5, 7, 9);
    ctx.fillStyle = '#2c343c';
    ctx.fillRect(-4.5, -6.5, 9, 1.8);
    ctx.fillRect(-4.5, 4, 9, 1.8);
    const fx = Math.sin(this.visualTime * 9.5) * 0.7;
    ctx.fillStyle = '#ff9d2e';
    ctx.beginPath();
    ctx.ellipse(fx, -0.5, 1.7 * flicker, 2.7 * flicker, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff4c8';
    ctx.beginPath();
    ctx.arc(fx, 0, 0.9 * flicker, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this.renderDriftingDust(lanPos, 1.0);
    this.renderWaterDropsAndRipples(lanPos, 1.0);

    if (this.menuPhantom.active) {
      const pAlpha = Math.sin((this.menuPhantom.age / this.menuPhantom.duration) * Math.PI) * 0.34;
      for (const shape of [this.menuPhantom.posA, this.menuPhantom.posB]) {
        ctx.save();
        ctx.translate(shape.x, shape.y);
        ctx.rotate(shape.angle);
        ctx.fillStyle = `rgba(88, 96, 104, ${(pAlpha * 0.65).toFixed(4)})`;
        ctx.beginPath();
        ctx.ellipse(-2, 0, 14, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        this.renderCreatureFace(
          shape.x + Math.cos(shape.angle) * 10,
          shape.y + Math.sin(shape.angle) * 10,
          shape.angle + Math.PI * 0.5,
          0.75,
          pAlpha,
          0.18
        );
      }
    }
  }

  private renderStoryBackdrop(): void {
    const ctx = this.ctx;
    const t = this.visualTime;
    const slide = this.storySlide;
    const flicker = this.getLanternFlicker();

    // Slowly drifting dark cave depth layers tailored per slide
    const driftSpeed = slide === 2 ? 0.22 : 0.14;
    const camX = Math.sin(t * driftSpeed + slide * 1.4) * 140;
    const camY = slide === 2 ? (t * 26) % 240 : Math.cos(t * 0.1 + slide) * 85;
    this.drawParallaxLayers(ctx, false, camX, camY, slide === 3 ? 1.15 : 1.55, this.view);
    this.renderDistantMist();

    // Slide-specific dark atmospheric focal point
    if (slide === 0) {
      // Distant cavern entrance fading into cool slate mist
      const g = ctx.createRadialGradient(400, 230, 12, 400, 230, 310);
      g.addColorStop(0, 'rgba(130, 168, 186, 0.2)');
      g.addColorStop(0.55, 'rgba(42, 62, 74, 0.08)');
      g.addColorStop(1, 'rgba(4, 7, 10, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      this.renderDriftingDust({ x: 400, y: 230 }, 0.9);
      this.renderWaterDropsAndRipples({ x: 400, y: 230 }, 0.8);
    } else if (slide === 1) {
      // Explorer's warm lantern light drifting quietly across damp rock
      const lx = 260 + Math.sin(t * 0.32) * 115;
      const ly = 335 + Math.cos(t * 0.24) * 42;
      const poolR = 175 * flicker;
      const pool = ctx.createRadialGradient(lx, ly, 6, lx, ly, poolR);
      pool.addColorStop(0, 'rgba(255, 206, 122, 0.26)');
      pool.addColorStop(0.45, 'rgba(218, 126, 38, 0.1)');
      pool.addColorStop(1, 'rgba(60, 28, 10, 0)');
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.arc(lx, ly, poolR, 0, Math.PI * 2);
      ctx.fill();
      this.renderDriftingDust({ x: lx, y: ly }, 1.1);
      this.renderWaterDropsAndRipples({ x: lx, y: ly }, 0.85);
    } else if (slide === 2) {
      // Broken rope swaying softly from the ceiling into a deep shaft
      const sway = Math.sin(t * 0.85) * 16;
      const midX = 400 + sway * 0.45;
      const endX = 400 + sway;
      const endY = 235 + Math.sin(t * 1.1) * 4;
      const shaft = ctx.createLinearGradient(0, 0, 0, HEIGHT);
      shaft.addColorStop(0, 'rgba(110, 146, 168, 0.12)');
      shaft.addColorStop(0.5, 'rgba(10, 16, 22, 0.2)');
      shaft.addColorStop(1, 'rgba(4, 7, 10, 0.72)');
      ctx.fillStyle = shaft;
      ctx.fillRect(this.view.minX, this.view.minY, this.view.w, this.view.h);

      ctx.save();
      ctx.strokeStyle = 'rgba(164, 142, 112, 0.78)';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(400, this.view.minY - 10);
      ctx.quadraticCurveTo(midX, 115, endX, endY);
      ctx.stroke();

      // Frayed loose strands at the snapped tip
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = 'rgba(182, 158, 124, 0.62)';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(endX + i * 1.2, endY);
        ctx.quadraticCurveTo(endX + i * 6 + sway * 0.25, endY + 14, endX + i * 9 + sway * 0.4, endY + 26 + Math.abs(i) * 2);
        ctx.stroke();
      }
      ctx.restore();
      this.renderDriftingDust({ x: 400, y: 200 }, 0.9);
      this.renderWaterDropsAndRipples({ x: 400, y: 220 }, 0.75);
    } else {
      // Focused dim lantern beam falling over dark stone for the torn journal page
      const glow = ctx.createRadialGradient(400, 300, 18, 400, 300, 290 * flicker);
      glow.addColorStop(0, 'rgba(232, 214, 174, 0.2)');
      glow.addColorStop(0.5, 'rgba(92, 116, 128, 0.08)');
      glow.addColorStop(1, 'rgba(4, 7, 10, 0.45)');
      ctx.fillStyle = glow;
      ctx.fillRect(this.view.minX, this.view.minY, this.view.w, this.view.h);
      this.renderDriftingDust({ x: 400, y: 300 }, 0.75);
    }

    // Subtle dark vignette so story copy stays crisp and readable
    const vig = ctx.createRadialGradient(400, 300, 120, 400, 300, 560);
    vig.addColorStop(0, 'rgba(4, 7, 10, 0)');
    vig.addColorStop(1, 'rgba(2, 4, 6, 0.72)');
    ctx.fillStyle = vig;
    ctx.fillRect(this.view.minX, this.view.minY, this.view.w, this.view.h);
  }

  private renderTutorialGuides(): void {
    const ctx = this.ctx;
    const t = this.visualTime;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.6);

    ctx.save();
    if (this.tutorialStep === 1) {
      // Warm light beacon on the floor ahead
      const r = 46 + pulse * 10;
      const g = ctx.createRadialGradient(400, 368, 4, 400, 368, r);
      g.addColorStop(0, 'rgba(255, 224, 146, 0.52)');
      g.addColorStop(0.45, 'rgba(244, 168, 68, 0.22)');
      g.addColorStop(1, 'rgba(244, 168, 68, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(400, 368, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 222, 138, ${(0.38 + pulse * 0.3).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(400, 368, 22 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (this.tutorialStep === 2) {
      // Soft dashed safe arc curving around the right side of the sleeping shape
      ctx.strokeStyle = `rgba(128, 214, 206, ${(0.32 + pulse * 0.26).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 7]);
      ctx.beginPath();
      ctx.moveTo(400, 368);
      ctx.quadraticCurveTo(492, 288, 400, 216);
      ctx.stroke();
      ctx.setLineDash([]);

      // Quiet ring at the safe checkpoint behind the sleeping shape
      ctx.strokeStyle = `rgba(128, 214, 206, ${(0.4 + pulse * 0.28).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(400, 214, 16 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.tutorialStep === 3) {
      // Soft echo hint around the player showing Call will reveal the path
      const ringR = 24 + ((t * 36) % 72);
      const ringA = Math.max(0, 1 - (ringR - 24) / 72) * 0.45;
      ctx.strokeStyle = `rgba(126, 218, 212, ${ringA.toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(this.player.x, this.player.y, ringR, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.tutorialStep === 4) {
      // Soft lure target spot off to the right side of the creature
      ctx.strokeStyle = `rgba(255, 216, 134, ${(0.38 + pulse * 0.32).toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.arc(524, 148, 20 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = `rgba(255, 216, 134, ${(0.18 + pulse * 0.14).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(524, 148, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.tutorialStep === 5) {
      // Warm guide around the ember (or the open door once collected)
      const targetX = this.embersCollected >= 1 ? this.exitDoor.x : 400;
      const targetY = this.embersCollected >= 1 ? this.exitDoor.y + 18 : 122;
      const rg = ctx.createRadialGradient(targetX, targetY, 4, targetX, targetY, 40 + pulse * 8);
      rg.addColorStop(0, 'rgba(255, 204, 108, 0.38)');
      rg.addColorStop(1, 'rgba(255, 174, 72, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(targetX, targetY, 40 + pulse * 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Once the path has been revealed in Step 3, keep subtle pale stepping lines visible
    if (this.tutorialPathRevealed) {
      ctx.strokeStyle = 'rgba(136, 208, 204, 0.28)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(400, 214);
      ctx.lineTo(400, 128);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  private render(): void {
    const rect = this.canvas.getBoundingClientRect();
    const liveDpr = Math.min(2, window.devicePixelRatio || 1);
    if (
      rect.width > 0 &&
      rect.height > 0 &&
      (Math.abs(rect.width - this.view.cssW) > 0.5 ||
        Math.abs(rect.height - this.view.cssH) > 0.5 ||
        liveDpr !== this.view.dpr)
    ) {
      this.resizeCanvas();
    }

    const ctx = this.ctx;
    const v = this.view;

    // 1. Clear full sharp DPR viewport
    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    ctx.fillStyle = BG_COLOR;
    ctx.fillRect(0, 0, v.cssW, v.cssH);

    // 2. Apply single uniform scale + centering transform (no stretching, no black bars)
    ctx.setTransform(v.dpr * v.scale, 0, 0, v.dpr * v.scale, v.dpr * v.offsetX, v.dpr * v.offsetY);

    if (this.screenMode === 'story') {
      this.renderStoryBackdrop();
      return;
    }

    if (
      this.screenMode === 'mainMenu' ||
      this.screenMode === 'levels' ||
      this.screenMode === 'howto' ||
      (this.screenMode === 'settings' && this.settingsReturnTo === 'mainMenu')
    ) {
      this.renderMenuBackdrop();
      return;
    }

    if (this.screenMode === 'ended' && this.endOutcome === 'lost') {
      return;
    }

    const lanternPos = { x: this.player.lanternWorldX, y: this.player.lanternWorldY };
    const flicker = this.getLanternFlicker();
    const caughtDim = this.screenMode === 'caught' ? Math.max(0.04, 1 - this.caughtSequence.lanternOut) : 1;
    const oilScale = this.getLanternLightScale() * caughtDim;

    ctx.save();
    if (this.shakeTimer > 0 && this.shakeIntensity > 0.05) {
      const decay = Math.min(1, this.shakeTimer / 0.3);
      const sx = (Math.random() - 0.5) * 2 * this.shakeIntensity * decay;
      const sy = (Math.random() - 0.5) * 2 * this.shakeIntensity * decay;
      ctx.translate(sx, sy);
    }

    this.environment.renderOuterCaveSurround(ctx, v.minX, v.minY, v.w, v.h, lanternPos, oilScale);
    this.renderCaveBackground(lanternPos, oilScale);
    this.renderDistantMist();
    this.renderFloorPatches(lanternPos, oilScale);
    this.renderBoneClusters(lanternPos, oilScale);
    this.renderBlackPools(lanternPos, flicker, oilScale);
    this.renderWetPrints(lanternPos, oilScale);
    this.renderLanternGroundPool(lanternPos, flicker, oilScale);
    if (!this.lowDetailMode) {
      for (const hunter of this.hunters) {
        this.renderHunterLongShadow(hunter, lanternPos, oilScale);
      }
    }
    this.renderObstacles(lanternPos, oilScale);
    this.renderExitDoor(lanternPos, oilScale);
    renderAlcoves(
      ctx,
      this.alcoves,
      this.activeAlcove,
      this.alcoveBreath,
      this.alcoveCooldown,
      lanternPos,
      oilScale,
      this.visualTime,
      this.levelConfig.fadeDuration
    );
    this.renderPages(lanternPos, oilScale);
    renderOilFlasks(ctx, this.oilFlasks, lanternPos, oilScale, this.visualTime, this.levelConfig.fadeDuration);
    renderGoldenEmber(ctx, this.goldenEmber, lanternPos, oilScale, this.visualTime, this.levelConfig.fadeDuration);
    if (this.isTutorial) {
      this.renderTutorialGuides();
    }
    this.renderEmbersAndHud();

    for (const hunter of this.hunters) {
      this.renderHunter(hunter, lanternPos, oilScale);
    }

    for (const ring of this.rings) {
      const maxR = ring.isMimic ? 240 : ring.isLure ? STONE_LURE_RING_MAX : RING_MAX_RADIUS;
      const t = ring.radius / maxR;
      const alpha = Math.max(0, 1 - t) * (ring.isMimic ? 0.28 : ring.isLure ? 0.56 : 0.45);

      ctx.strokeStyle = ring.isMimic
        ? `rgba(176, 128, 128, ${alpha.toFixed(4)})`
        : ring.isLure
          ? `rgba(218, 208, 186, ${alpha.toFixed(4)})`
          : `rgba(145, 210, 210, ${alpha.toFixed(4)})`;
      ctx.lineWidth = ring.isMimic ? 1.15 : ring.isLure ? 1.8 : 1.5;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    renderThrownStones(ctx, this.thrownStones);
    if (this.collapsingRocks.length > 0) {
      for (const cr of this.collapsingRocks) {
        const p = 1 - Math.max(0, cr.timer / cr.maxTimer);
        ctx.save();
        ctx.translate(cr.x, cr.y);
        // Darkening shadow ellipse beneath falling stone
        ctx.fillStyle = `rgba(6, 9, 12, ${(0.22 + p * 0.56).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 2, cr.r * (0.45 + p * 0.62), cr.r * (0.34 + p * 0.45), 0, 0, Math.PI * 2);
        ctx.fill();
        // Warning dust ring
        ctx.strokeStyle = `rgba(196, 186, 162, ${(0.2 + p * 0.55).toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, cr.r * (1.28 - p * 0.28), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // Falling dust & pebbles
        for (const d of cr.dust) {
          ctx.fillStyle = `rgba(176, 168, 152, ${(0.35 + p * 0.4).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    this.renderWaterDropsAndRipples(lanternPos, oilScale);
    if (this.fallingPebbles.length > 0) {
      for (const pb of this.fallingPebbles) {
        const d = Math.hypot(pb.x - lanternPos.x, pb.y - lanternPos.y);
        const a = Math.max(0.18, 1 - d / (240 * oilScale)) * 0.78;
        ctx.fillStyle = `rgba(156, 148, 134, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pb.x, pb.y, pb.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.renderDriftingDust(lanternPos, oilScale);
    this.renderPlayer(flicker, oilScale);
    if (this.breathPuffs.length > 0) {
      for (const puff of this.breathPuffs) {
        const t = puff.age / puff.life;
        const alpha = Math.sin(Math.min(1, t) * Math.PI) * 0.32;
        const r = puff.size * (0.7 + t * 1.45);
        const pg = ctx.createRadialGradient(puff.x, puff.y, 0.3, puff.x, puff.y, r);
        pg.addColorStop(0, `rgba(210, 224, 232, ${alpha.toFixed(3)})`);
        pg.addColorStop(1, 'rgba(210, 224, 232, 0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(puff.x, puff.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.renderCloseEvents();
    this.environment.renderLanternVignette(ctx, lanternPos, oilScale, v);

    if (this.lanternDim > 0.02) {
      ctx.fillStyle = `rgba(2, 4, 8, ${(this.lanternDim * 0.48).toFixed(4)})`;
      ctx.fillRect(v.minX, v.minY, v.w, v.h);
    }

    this.renderEdgeFace();

    if (this.screenMode === 'caught') {
      this.renderCaughtLunge();
    }

    ctx.restore();

    // 3. Draw sharp screen-space HUD inside safe areas
    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    if (this.screenMode === 'playing' || this.screenMode === 'paused') {
      this.renderHudOverlay();
    }
  }

  private loop = (now: number): void => {
    if (this.destroyed) return;
    const rawDt = (now - this.lastTime) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.lastTime = now;

    // Auto-lower particle and shadow detail on slow phones
    if (!this.lowDetailMode && this.screenMode === 'playing' && rawDt > 0.032) {
      this.slowFrameCount += 1;
      if (this.slowFrameCount >= 24) {
        this.lowDetailMode = true;
        if (this.dustMotes.length > 14) this.dustMotes.length = 14;
        if (this.waterDrops.length > 3) this.waterDrops.length = 3;
        if (this.wetPrints.length > 24) this.wetPrints.length = 24;
      }
    } else if (this.slowFrameCount > 0 && rawDt < 0.022) {
      this.slowFrameCount -= 1;
    }

    this.update(dt);
    this.render();

    this.rafId = requestAnimationFrame(this.loop);
  };
}
