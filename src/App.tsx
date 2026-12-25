import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ControlsGuide } from './components/ControlsGuide';
import { StoneButton } from './components/StoneButton';
import { LEVELS, PAGES_PER_LEVEL, STONES_PER_LEVEL } from './game/constants';
import { HushEngine } from './game/engine';
import type { ActiveKeysState, EngineSnapshot } from './game/types';

const INITIAL_KEYS: ActiveKeysState = {
  move: false,
  creep: false,
  call: false,
  throwStone: false,
  pause: false,
};

const INITIAL_SNAPSHOT: EngineSnapshot = {
  screenMode: 'mainMenu',
  settingsReturnTo: 'mainMenu',
  endOutcome: 'lost',
  endHeading: 'It found you',
  endPrimaryLabel: 'Try Again',
  currentLevel: 0,
  levelElapsed: 0,
  pagesFound: 0,
  stonesLeft: STONES_PER_LEVEL,
  goldenFound: false,
  toastText: null,
  toastKind: null,
  toastId: 0,
  scoreSummary: null,
  saveState: {
    unlockedLevel: 0,
    volume: 0.85,
    muted: false,
    reduceJumpscares: false,
    brightness: 1.0,
    bestScores: LEVELS.map(() => 0),
    bestStars: LEVELS.map(() => 0),
    hideControlsGuide: false,
  },
};

const StarIcon: React.FC<{ filled: boolean; size?: number }> = ({ filled, size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M12 2.4l2.92 5.91 6.53.95-4.72 4.6 1.11 6.5L12 17.28 6.16 20.36l1.11-6.5-4.72-4.6 6.53-.95L12 2.4z"
      fill={filled ? '#f5ca56' : 'rgba(20, 28, 36, 0.7)'}
      stroke={filled ? '#ffe6a4' : 'rgba(116, 138, 152, 0.5)'}
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
  </svg>
);

function formatTime(sec: number): string {
  const whole = Math.max(0, Math.floor(sec));
  const mins = Math.floor(whole / 60);
  const rem = whole % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<HushEngine | null>(null);
  const cooldownFillRef = useRef<HTMLSpanElement | null>(null);
  const callBtnRef = useRef<HTMLButtonElement | null>(null);
  const transitioningRef = useRef(false);

  const [snap, setSnap] = useState<EngineSnapshot>(INITIAL_SNAPSHOT);
  const [activeKeys, setActiveKeys] = useState<ActiveKeysState>(INITIAL_KEYS);
  const [curtainActive, setCurtainActive] = useState(false);
  const [isTouch, setIsTouch] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [rotateDismissed, setRotateDismissed] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const current = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
    try {
      if (current) {
        if (typeof doc.exitFullscreen === 'function') {
          void doc.exitFullscreen().catch(() => {});
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          void doc.webkitExitFullscreen();
        }
      } else if (typeof rootEl.requestFullscreen === 'function') {
        void rootEl.requestFullscreen().catch(() => {});
      } else if (typeof rootEl.webkitRequestFullscreen === 'function') {
        void rootEl.webkitRequestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial or unsupported state
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const doc = document as Document & {
      webkitFullscreenEnabled?: boolean;
      webkitFullscreenElement?: Element | null;
    };
    const rootEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const supported = Boolean(
      (doc.fullscreenEnabled && typeof rootEl.requestFullscreen === 'function') ||
        (doc.webkitFullscreenEnabled && typeof rootEl.webkitRequestFullscreen === 'function')
    );
    setFullscreenSupported(supported);
    const syncFs = () => setIsFullscreen(Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement));
    syncFs();
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs as EventListener);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyG' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (!supported) return;
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs as EventListener);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toggleFullscreen]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mqTouch = window.matchMedia('(pointer: coarse)');
    const mqPortrait = window.matchMedia('(max-aspect-ratio: 1/1)');
    const updateMedia = () => {
      setIsTouch(mqTouch.matches);
      setIsPortrait(mqPortrait.matches);
    };
    updateMedia();
    if (typeof mqTouch.addEventListener === 'function') {
      mqTouch.addEventListener('change', updateMedia);
      mqPortrait.addEventListener('change', updateMedia);
      return () => {
        mqTouch.removeEventListener('change', updateMedia);
        mqPortrait.removeEventListener('change', updateMedia);
      };
    }
    mqTouch.addListener(updateMedia);
    mqPortrait.addListener(updateMedia);
    return () => {
      mqTouch.removeListener(updateMedia);
      mqPortrait.removeListener(updateMedia);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new HushEngine(
      canvas,
      (nextSnapshot) => setSnap(nextSnapshot),
      (progress) => {
        if (cooldownFillRef.current) {
          cooldownFillRef.current.style.transform = `scaleX(${progress.toFixed(3)})`;
        }
        if (callBtnRef.current) {
          callBtnRef.current.classList.toggle('stone-btn-cooldown', progress > 0);
        }
      },
      (keys) => setActiveKeys(keys)
    );
    engineRef.current = engine;

    const handleGlobalPointerDown = (e: PointerEvent) => {
      // Unlock Web Audio on the very first tap/click anywhere
      engine.unlockAudio();
      const target = e.target as HTMLElement | null;
      const btn = target?.closest('.stone-btn') as HTMLButtonElement | null;
      if (btn && !btn.disabled) {
        engine.playStoneClick();
      }
    };
    document.addEventListener('pointerdown', handleGlobalPointerDown, { passive: true });

    return () => {
      document.removeEventListener('pointerdown', handleGlobalPointerDown);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const transitionTo = useCallback((fn: () => void) => {
    if (transitioningRef.current) return;
    transitioningRef.current = true;
    setCurtainActive(true);
    window.setTimeout(() => {
      fn();
      requestAnimationFrame(() => {
        setCurtainActive(false);
        window.setTimeout(() => {
          transitioningRef.current = false;
        }, 300);
      });
    }, 300);
  }, []);

  const {
    screenMode,
    settingsReturnTo,
    endOutcome,
    endHeading,
    endPrimaryLabel,
    levelElapsed,
    pagesFound,
    stonesLeft,
    toastText,
    toastKind,
    toastId,
    scoreSummary,
    saveState,
  } = snap;

  const isPlaying = screenMode === 'playing';
  const showStats = endOutcome === 'cleared' || endOutcome === 'won';

  return (
    <div className="hush-stage">
      <canvas ref={canvasRef} className="hush-canvas" />

      {/* Suggest rotating phone on portrait mobile (non-blocking) */}
      {isTouch && isPortrait && !rotateDismissed && (
        <div className="hush-rotate-hint" role="status">
          <span>Rotate phone for a wider view</span>
          <button
            type="button"
            className="hush-rotate-dismiss"
            aria-label="Dismiss rotate hint"
            onClick={(e) => {
              e.stopPropagation();
              setRotateDismissed(true);
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* In-game HUD buttons */}
      {isPlaying && (
        <div>
          <div className="hush-safe-top-right z-[4]">
            <StoneButton
              variant="sm"
              aria-label="Pause"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.blur();
                engineRef.current?.showScreen('paused');
              }}
            >
              Pause
            </StoneButton>
          </div>

          <div
            className="hush-safe-bottom-left flex items-center gap-2 py-1 pr-2.5 pl-1.5 rounded-lg border border-[#566c7c]/45 bg-[#0e151b]/84 z-[4]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <StoneButton
              variant="xs"
              isMuted={saveState.muted}
              aria-label="Mute or unmute sound"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.blur();
                engineRef.current?.toggleMute();
              }}
            >
              {saveState.muted ? 'Muted' : 'Sound'}
            </StoneButton>
            {!isTouch && (
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={saveState.volume}
                aria-label="Volume"
                className="stone-range w-[82px]"
                onChange={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setVolume(parseFloat(e.target.value));
                }}
                onPointerUp={(e) => e.currentTarget.blur()}
              />
            )}
          </div>

          <ControlsGuide
            activeKeys={activeKeys}
            hidden={saveState.hideControlsGuide}
            stonesLeft={stonesLeft}
            callBtnRef={callBtnRef}
            cooldownFillRef={cooldownFillRef}
            isTouch={isTouch}
            onToggleHidden={() => engineRef.current?.toggleControlsGuide()}
            onTouchMove={(dx, dy) => engineRef.current?.setTouchMove(dx, dy)}
            onTouchHide={(active) => engineRef.current?.setTouchCreep(active)}
            onTouchStone={() => engineRef.current?.triggerStoneThrow()}
            onCall={() => engineRef.current?.triggerCall()}
          />

          {toastText && (
            <div
              key={toastId}
              className={`absolute left-1/2 -translate-x-1/2 ${
                isTouch ? 'top-[calc(max(12px,env(safe-area-inset-top,0px))+56px)]' : 'bottom-4'
              } z-[4] flex justify-center w-full pointer-events-none`}
              aria-live="polite"
            >
              <div
                className={`hush-toast${
                  toastKind === 'note' ? ' hush-toast-note' : toastKind === 'pickup' ? ' hush-toast-pickup' : ''
                }`}
              >
                {toastText}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Menu */}
      {screenMode === 'mainMenu' && (
        <div className="hush-overlay">
          <h1 className="hush-title">HUSH</h1>
          <p className="hush-notice">Warning: contains sudden loud sounds.</p>
          <div className="flex flex-col gap-2.5 items-center w-full max-w-[240px]">
            <StoneButton
              className="w-full"
              onClick={(e) => {
                e.currentTarget.blur();
                transitionTo(() => engineRef.current?.startUnlockedLevel());
              }}
            >
              Start
            </StoneButton>
            <StoneButton
              className="w-full"
              onClick={(e) => {
                e.currentTarget.blur();
                transitionTo(() => engineRef.current?.showScreen('levels'));
              }}
            >
              Levels
            </StoneButton>
            <StoneButton
              className="w-full"
              onClick={(e) => {
                e.currentTarget.blur();
                transitionTo(() => engineRef.current?.showScreen('howto'));
              }}
            >
              How to Play
            </StoneButton>
            <StoneButton
              className="w-full"
              onClick={(e) => {
                e.currentTarget.blur();
                transitionTo(() => engineRef.current?.openSettings('mainMenu'));
              }}
            >
              Settings
            </StoneButton>
            {fullscreenSupported && (
              <StoneButton
                className="w-full"
                onClick={(e) => {
                  e.currentTarget.blur();
                  toggleFullscreen();
                }}
              >
                {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              </StoneButton>
            )}
          </div>
        </div>
      )}

      {/* Levels Screen */}
      {screenMode === 'levels' && (
        <div className="hush-overlay hush-overlay-solid">
          <h2 className="hush-heading">Levels</h2>
          <div className="hush-levels-grid">
            {LEVELS.map((lvl, idx) => {
              const locked = idx > saveState.unlockedLevel;
              const bestScore = saveState.bestScores[idx] ?? 0;
              const bestStars = saveState.bestStars[idx] ?? 0;
              return (
                <StoneButton
                  key={idx}
                  variant="level"
                  disabled={locked}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.blur();
                    transitionTo(() => engineRef.current?.startLevel(idx));
                  }}
                >
                  <span>Level {idx + 1}</span>
                  {lvl.title && (
                    <span className="text-[10.5px] font-sans tracking-[0.04em] text-[#dce8f0]/82 font-normal leading-tight text-center">
                      {lvl.title}
                    </span>
                  )}
                  <span className="text-[10px] font-sans tracking-[0.06em] text-[#b9cad6]/65 font-normal">
                    {locked ? 'Locked' : `${lvl.embers} Embers`}
                  </span>
                  {!locked && bestScore > 0 && (
                    <span className="flex flex-col items-center gap-0.5 mt-0.5">
                      <span className="flex items-center gap-0.5">
                        {[0, 1, 2].map((s) => (
                          <StarIcon key={s} filled={s < bestStars} size={11} />
                        ))}
                      </span>
                      <span className="text-[9.5px] font-sans text-[#f5d88e]/85 font-normal tabular-nums">
                        Best {bestScore}
                      </span>
                    </span>
                  )}
                </StoneButton>
              );
            })}
          </div>
          <StoneButton
            variant="sm"
            onClick={(e) => {
              e.currentTarget.blur();
              transitionTo(() => engineRef.current?.showScreen('mainMenu'));
            }}
          >
            Back
          </StoneButton>
        </div>
      )}

      {/* How to Play Screen */}
      {screenMode === 'howto' && (
        <div className="hush-overlay hush-overlay-solid">
          <h2 className="hush-heading">How to Play</h2>
          <div className="hush-howto-grid">
            <div className="hush-howto-card">
              <svg viewBox="0 0 42 42" fill="none" className="w-[42px] h-[42px] shrink-0">
                <rect x="15" y="4" width="12" height="11" rx="2" stroke="#8ab5ba" strokeWidth="1.5" />
                <path d="M21 7v5M19 9l2-2 2 2" stroke="#d9e4ec" strokeWidth="1.4" strokeLinecap="round" />
                <rect x="3" y="17" width="11" height="11" rx="2" stroke="#8ab5ba" strokeWidth="1.5" />
                <rect x="15.5" y="17" width="11" height="11" rx="2" stroke="#8ab5ba" strokeWidth="1.5" />
                <rect x="28" y="17" width="11" height="11" rx="2" stroke="#8ab5ba" strokeWidth="1.5" />
                <circle cx="21" cy="35" r="3" fill="#ffbe55" />
              </svg>
              <div>
                <strong>Move:</strong> Arrows, WASD, or hold mouse / finger where you want to go.
              </div>
            </div>
            <div className="hush-howto-card">
              <svg viewBox="0 0 42 42" fill="none" className="w-[42px] h-[42px] shrink-0">
                <rect x="4" y="24" width="34" height="12" rx="3" stroke="#8ab5ba" strokeWidth="1.5" />
                <text x="21" y="33" textAnchor="middle" fill="#d9e4ec" fontSize="8" fontFamily="sans-serif">
                  SHIFT
                </text>
                <circle cx="21" cy="12" r="5" fill="#58626b" stroke="#9eb0be" strokeWidth="1.2" />
                <path d="M16 17c2-2 8-2 10 0" stroke="#c4b09d" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <div>
                <strong>Creep &amp; Silence:</strong> Hold Shift to walk quietly and cover your mouth when you spot a
                creature.
              </div>
            </div>
            <div className="hush-howto-card">
              <svg viewBox="0 0 42 42" fill="none" className="w-[42px] h-[42px] shrink-0">
                <circle cx="21" cy="21" r="4" fill="#d9e4ec" />
                <circle cx="21" cy="21" r="10" stroke="#78c8c4" strokeWidth="1.4" strokeOpacity="0.85" />
                <circle cx="21" cy="21" r="17" stroke="#78c8c4" strokeWidth="1.2" strokeOpacity="0.45" />
              </svg>
              <div>
                <strong>Call:</strong> Press Space or tap Call to send a ring that reveals obstacles and creatures—but
                draws them.
              </div>
            </div>
            <div className="hush-howto-card">
              <svg viewBox="0 0 42 42" fill="none" className="w-[42px] h-[42px] shrink-0">
                <path d="M11 35V13a10 10 0 0 1 20 0v22" stroke="#627888" strokeWidth="2" />
                <rect x="14" y="15" width="14" height="20" fill="#3c2a1d" stroke="#5c3424" strokeWidth="1.5" />
                <circle cx="15" cy="9" r="2.2" fill="#ffc25c" />
                <circle cx="21" cy="8" r="2.2" fill="#ffc25c" />
                <circle cx="27" cy="9" r="2.2" fill="#ffc25c" />
              </svg>
              <div>
                <strong>Tools &amp; Escape:</strong> Right-click or press F to toss a stone lure (3 per level), hold
                left mouse to move, refill with oil flasks, hide in wall alcoves, and watch for rare golden embers.
              </div>
            </div>
          </div>
          <StoneButton
            variant="sm"
            onClick={(e) => {
              e.currentTarget.blur();
              transitionTo(() => engineRef.current?.showScreen('mainMenu'));
            }}
          >
            Back
          </StoneButton>
        </div>
      )}

      {/* Settings Screen */}
      {screenMode === 'settings' && (
        <div className="hush-overlay hush-overlay-solid">
          <h2 className="hush-heading">Settings</h2>
          <div className="hush-panel flex flex-col gap-3 w-[min(92%,340px)] px-[18px] py-4">
            <div className="flex items-center justify-between gap-3 text-[13px] text-[#dce6ee]/90">
              <label htmlFor="settings-volume">Volume</label>
              <input
                id="settings-volume"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={saveState.volume}
                className="stone-range w-[135px]"
                onChange={(e) => engineRef.current?.setVolume(parseFloat(e.target.value))}
              />
            </div>
            <div className="flex items-center justify-between gap-3 text-[13px] text-[#dce6ee]/90">
              <span>Mute</span>
              <StoneButton
                variant="sm"
                className="!min-w-[96px] !min-h-[40px] !py-[7px] !px-3.5"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.toggleMute();
                }}
              >
                {saveState.muted ? 'On' : 'Off'}
              </StoneButton>
            </div>
            <div className="flex items-center justify-between gap-3 text-[13px] text-[#dce6ee]/90">
              <span>Reduce Jumpscares</span>
              <StoneButton
                variant="sm"
                className="!min-w-[96px] !min-h-[40px] !py-[7px] !px-3.5"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.toggleReduceJumpscares();
                }}
              >
                {saveState.reduceJumpscares ? 'On' : 'Off'}
              </StoneButton>
            </div>
            <div className="flex items-center justify-between gap-3 text-[13px] text-[#dce6ee]/90">
              <label htmlFor="settings-brightness">Brightness</label>
              <input
                id="settings-brightness"
                type="range"
                min={0.7}
                max={1.65}
                step={0.05}
                value={saveState.brightness}
                className="stone-range w-[135px]"
                onChange={(e) => engineRef.current?.setBrightness(parseFloat(e.target.value))}
              />
            </div>
          </div>
          <StoneButton
            variant="sm"
            onClick={(e) => {
              e.currentTarget.blur();
              transitionTo(() => engineRef.current?.showScreen(settingsReturnTo));
            }}
          >
            Back
          </StoneButton>
        </div>
      )}

      {/* Pause Screen */}
      {screenMode === 'paused' && (
        <div className="hush-overlay hush-overlay-solid">
          <h2 className="hush-heading">Paused</h2>
          <div className="flex flex-col gap-2.5 items-center w-full max-w-[240px]">
            <StoneButton
              className="w-full"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.showScreen('playing');
              }}
            >
              Resume
            </StoneButton>
            <StoneButton
              className="w-full"
              onClick={(e) => {
                e.currentTarget.blur();
                transitionTo(() => engineRef.current?.restartLevel());
              }}
            >
              Restart Level
            </StoneButton>
            <StoneButton
              className="w-full"
              onClick={(e) => {
                e.currentTarget.blur();
                transitionTo(() => engineRef.current?.openSettings('paused'));
              }}
            >
              Settings
            </StoneButton>
            {fullscreenSupported && (
              <StoneButton
                className="w-full"
                onClick={(e) => {
                  e.currentTarget.blur();
                  toggleFullscreen();
                }}
              >
                {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              </StoneButton>
            )}
            <StoneButton
              className="w-full"
              onClick={(e) => {
                e.currentTarget.blur();
                transitionTo(() => engineRef.current?.showScreen('mainMenu'));
              }}
            >
              Main Menu
            </StoneButton>
          </div>
        </div>
      )}

      {/* End Screen */}
      {screenMode === 'ended' && (
        <div className="hush-overlay hush-overlay-solid" aria-live="polite">
          <h2 className="hush-heading">{endHeading}</h2>
          {showStats && (
            <div className="hush-stats-box flex-col items-center gap-2 min-w-[270px]">
              {scoreSummary && (
                <>
                  <div className="flex items-center gap-2">
                    {[0, 1, 2].map((s) => (
                      <StarIcon key={s} filled={s < scoreSummary.stars} size={22} />
                    ))}
                  </div>
                  <div className="flex items-baseline gap-2.5 text-[15px] text-[#f6e4b6]">
                    <span>Score: {scoreSummary.score}</span>
                    {scoreSummary.isNewBest && (
                      <span className="text-[10px] uppercase tracking-[0.08em] text-[#ffd978]">New best</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#b9cad6]/72">Best: {scoreSummary.bestScore}</div>
                  <div className="flex flex-col gap-1 w-full text-[12px] pt-1 border-t border-[#566c7c]/30">
                    <div className="flex items-center justify-between gap-4">
                      <span>
                        Time: {formatTime(levelElapsed)} / {formatTime(scoreSummary.parTime)}
                      </span>
                      <StarIcon filled={scoreSummary.timeStar} size={13} />
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span>
                        Calls used: {scoreSummary.callsUsed} (max {scoreSummary.callLimit})
                      </span>
                      <StarIcon filled={scoreSummary.callsStar} size={13} />
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span>
                        Pages found: {pagesFound} / {PAGES_PER_LEVEL}
                      </span>
                      <StarIcon filled={scoreSummary.pagesStar} size={13} />
                    </div>
                    {scoreSummary.goldenFound && (
                      <div className="text-[11px] text-[#f7da7c] text-center pt-0.5">Golden ember bonus +500</div>
                    )}
                  </div>
                </>
              )}
              {!scoreSummary && (
                <>
                  <span>Time: {formatTime(levelElapsed)}</span>
                  <span>
                    Pages found: {pagesFound} / {PAGES_PER_LEVEL}
                  </span>
                </>
              )}
            </div>
          )}
          <div className="flex flex-col gap-2.5 items-center w-full max-w-[240px]">
            <StoneButton
              className="w-full"
              onClick={(e) => {
                e.currentTarget.blur();
                transitionTo(() => engineRef.current?.continueFromEnd());
              }}
            >
              {endPrimaryLabel}
            </StoneButton>
            <StoneButton
              className="w-full"
              onClick={(e) => {
                e.currentTarget.blur();
                transitionTo(() => engineRef.current?.showScreen('mainMenu'));
              }}
            >
              Main Menu
            </StoneButton>
          </div>
        </div>
      )}

      <div className={`hush-curtain${curtainActive ? ' hush-curtain-active' : ''}`} />
    </div>
  );
}
