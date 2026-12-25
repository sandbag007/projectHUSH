import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StoneButton } from './components/StoneButton';
import { HEIGHT, LEVELS, PAGES_PER_LEVEL, WIDTH } from './game/constants';
import { HushEngine } from './game/engine';
import type { EngineSnapshot } from './game/types';

const INITIAL_SNAPSHOT: EngineSnapshot = {
  screenMode: 'mainMenu',
  settingsReturnTo: 'mainMenu',
  endOutcome: 'lost',
  endHeading: 'It found you',
  endPrimaryLabel: 'Try Again',
  levelElapsed: 0,
  pagesFound: 0,
  saveState: {
    unlockedLevel: 0,
    volume: 0.85,
    muted: false,
    reduceJumpscares: false,
    brightness: 1.0,
  },
};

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
  const [curtainActive, setCurtainActive] = useState(false);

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
      }
    );
    engineRef.current = engine;

    const handleGlobalPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest('.stone-btn') as HTMLButtonElement | null;
      if (btn && !btn.disabled) {
        engine.playStoneClick();
      }
    };
    document.addEventListener('pointerdown', handleGlobalPointerDown);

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

  const { screenMode, settingsReturnTo, endOutcome, endHeading, endPrimaryLabel, levelElapsed, pagesFound, saveState } =
    snap;

  const isPlaying = screenMode === 'playing';
  const showStats = endOutcome === 'cleared' || endOutcome === 'won';

  return (
    <div className="hush-stage">
      <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} className="hush-canvas" />

      {/* In-game HUD buttons */}
      {isPlaying && (
        <div>
          <div className="absolute top-3 right-3.5 z-[4]">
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
            className="absolute left-3.5 bottom-3.5 flex items-center gap-2 py-1 pr-2.5 pl-1.5 rounded-lg border border-[#566c7c]/45 bg-[#0e151b]/84 z-[4]"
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
          </div>

          <div className="absolute right-3.5 bottom-3.5 z-[4]">
            <button
              ref={callBtnRef}
              type="button"
              aria-label="Call"
              className="stone-btn stone-btn-call"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.blur();
                engineRef.current?.triggerCall();
              }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.blur();
              }}
            >
              <span ref={cooldownFillRef} className="stone-cooldown-fill" style={{ transform: 'scaleX(0)' }} />
              <span className="relative z-[1]">Call</span>
            </button>
          </div>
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
                  <span className="text-[10px] font-sans tracking-[0.06em] text-[#b9cad6]/65 font-normal">
                    {locked ? 'Locked' : `${lvl.embers} Embers`}
                  </span>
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
                <strong>Escape:</strong> Collect glowing embers to fill the three door sockets, gather old pages, and
                exit.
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
            <div className="hush-stats-box">
              <span>Time: {formatTime(levelElapsed)}</span>
              <span>
                Pages found: {pagesFound} / {PAGES_PER_LEVEL}
              </span>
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
