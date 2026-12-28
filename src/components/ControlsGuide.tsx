import React, { useEffect, useRef, useState } from 'react';
import type { ActiveKeysState, TutorialHighlight } from '../game/types';

interface ControlsGuideProps {
  activeKeys: ActiveKeysState;
  hidden: boolean;
  stonesLeft: number;
  callBtnRef: React.RefObject<HTMLButtonElement | null>;
  cooldownFillRef: React.RefObject<HTMLSpanElement | null>;
  callTimerRef: React.RefObject<HTMLSpanElement | null>;
  hideBtnRef: React.RefObject<HTMLButtonElement | null>;
  hideLabelRef: React.RefObject<HTMLSpanElement | null>;
  hideTimerRef: React.RefObject<HTMLSpanElement | null>;
  isTouch: boolean;
  mobileButtonSize: number;
  mobileOpacity: number;
  leftHanded: boolean;
  tutorialHighlight?: TutorialHighlight;
  onToggleHidden: () => void;
  onTouchMove: (dx: number, dy: number) => void;
  onTouchHide: (active: boolean) => void;
  onTouchStone: () => void;
  onCall: () => void;
}

const JOY_RADIUS = 50;
const KNOB_MAX = 36;
const DEAD_ZONE = 0.14;
const CREEP_THRESHOLD = 0.62;

const CallIcon: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="3" fill="currentColor" />
    <circle cx="12" cy="12" r="6.5" stroke="currentColor" strokeWidth="1.6" strokeOpacity="0.9" />
    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.55" />
  </svg>
);

const StoneIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M7.5 16.5L5 12.2L8.2 6.8L14.8 5.5L19 10.2L17.6 16.2L12.4 18.6L7.5 16.5Z"
      fill="currentColor"
      fillOpacity="0.28"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path d="M9.5 10.5L13.5 9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeOpacity="0.7" />
  </svg>
);

const HideIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M4.5 19V11.5C4.5 7.36 7.86 4 12 4C16.14 4 19.5 7.36 19.5 11.5V19"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <path d="M3 19H21" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <circle cx="12" cy="12.5" r="2.6" fill="currentColor" fillOpacity="0.8" />
    <path d="M8.5 17C9.6 15.6 10.7 15 12 15C13.3 15 14.4 15.6 15.5 17" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const FloatingJoystickZone: React.FC<{
  leftHanded: boolean;
  opacity: number;
  highlighted: boolean;
  onMove: (dx: number, dy: number) => void;
}> = ({ leftHanded, opacity, highlighted, onMove }) => {
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const baseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const originXRef = useRef(0);
  const originYRef = useRef(0);
  const zoneLeftRef = useRef(0);
  const zoneTopRef = useRef(0);
  const lastModeRef = useRef<'idle' | 'creep' | 'walk'>('idle');
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  const setModeStyle = (mode: 'idle' | 'creep' | 'walk') => {
    if (mode === lastModeRef.current) return;
    lastModeRef.current = mode;
    const base = baseRef.current;
    const label = labelRef.current;
    if (base) {
      base.classList.toggle('hush-joystick-creep', mode === 'creep');
      base.classList.toggle('hush-joystick-walk', mode === 'walk');
    }
    if (label) {
      label.textContent = mode === 'creep' ? 'Creep' : mode === 'walk' ? 'Walk' : '';
    }
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    const base = baseRef.current;
    const knob = knobRef.current;
    if (base) {
      base.classList.remove('hush-floating-joystick-active', 'hush-joystick-creep', 'hush-joystick-walk');
    }
    if (knob) {
      knob.style.transform = 'translate3d(0px, 0px, 0px)';
    }
    if (labelRef.current) {
      labelRef.current.textContent = '';
    }
    lastModeRef.current = 'idle';
    onMoveRef.current(0, 0);
  };

  const updateStick = (clientX: number, clientY: number) => {
    let dx = clientX - originXRef.current;
    let dy = clientY - originYRef.current;
    const dist = Math.hypot(dx, dy);

    if (dist > KNOB_MAX) {
      const inv = KNOB_MAX / dist;
      dx *= inv;
      dy *= inv;
    }

    const norm = dist >= KNOB_MAX ? 1 : dist / KNOB_MAX;
    const knob = knobRef.current;
    if (norm < DEAD_ZONE) {
      if (knob) {
        knob.style.transform = `translate3d(${(dx * 0.35).toFixed(1)}px, ${(dy * 0.35).toFixed(1)}px, 0px)`;
      }
      setModeStyle('idle');
      onMoveRef.current(0, 0);
      return;
    }

    if (knob) {
      knob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px)`;
    }
    const mode = norm < CREEP_THRESHOLD ? 'creep' : 'walk';
    setModeStyle(mode);
    onMoveRef.current(dx / KNOB_MAX, dy / KNOB_MAX);
  };

  useEffect(() => {
    const onGlobalReset = () => resetStick();
    const onVis = () => {
      if (document.hidden) resetStick();
    };
    window.addEventListener('blur', onGlobalReset);
    window.addEventListener('orientationchange', onGlobalReset);
    window.addEventListener('pointercancel', onGlobalReset);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('blur', onGlobalReset);
      window.removeEventListener('orientationchange', onGlobalReset);
      window.removeEventListener('pointercancel', onGlobalReset);
      document.removeEventListener('visibilitychange', onVis);
      resetStick();
    };
  }, []);

  return (
    <div
      ref={zoneRef}
      className={`hush-joystick-zone${leftHanded ? ' hush-joystick-zone-left-handed' : ''}${
        highlighted ? ' hush-joystick-zone-hl' : ''
      }`}
      style={{ '--hush-btn-opacity': opacity } as React.CSSProperties}
      aria-label="Floating movement joystick area"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        const zone = zoneRef.current;
        if (!zone) return;
        const rect = zone.getBoundingClientRect();
        zoneLeftRef.current = rect.left;
        zoneTopRef.current = rect.top;
        // Clamp visual anchor slightly inside the zone edges so the ring stays visible
        const minX = rect.left + JOY_RADIUS;
        const maxX = rect.right - JOY_RADIUS;
        const minY = rect.top + JOY_RADIUS;
        const maxY = rect.bottom - JOY_RADIUS;
        originXRef.current = Math.max(minX, Math.min(maxX, e.clientX));
        originYRef.current = Math.max(minY, Math.min(maxY, e.clientY));
        pointerIdRef.current = e.pointerId;

        if (typeof zone.setPointerCapture === 'function') {
          try {
            zone.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors
          }
        }

        const base = baseRef.current;
        if (base) {
          const bx = originXRef.current - rect.left - JOY_RADIUS;
          const by = originYRef.current - rect.top - JOY_RADIUS;
          base.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0px)`;
          base.classList.add('hush-floating-joystick-active');
        }
        updateStick(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        updateStick(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        resetStick();
      }}
      onPointerCancel={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        e.preventDefault();
        resetStick();
      }}
      onLostPointerCapture={() => {
        resetStick();
      }}
    >
      {highlighted && (
        <span className="hush-joystick-hint" aria-hidden="true">
          Drag to move
        </span>
      )}
      <div
        ref={baseRef}
        className="hush-joystick hush-floating-joystick"
        style={{ width: JOY_RADIUS * 2, height: JOY_RADIUS * 2 }}
      >
        <div className="hush-joystick-ring" />
        <div ref={knobRef} className="hush-joystick-knob" />
        <span ref={labelRef} className="hush-joystick-label" />
      </div>
    </div>
  );
};

export const ControlsGuide: React.FC<ControlsGuideProps> = ({
  activeKeys,
  hidden,
  stonesLeft,
  callBtnRef,
  cooldownFillRef,
  callTimerRef,
  hideBtnRef,
  hideLabelRef,
  hideTimerRef,
  isTouch,
  mobileButtonSize,
  mobileOpacity,
  leftHanded,
  tutorialHighlight = null,
  onToggleHidden,
  onTouchMove,
  onTouchHide,
  onTouchStone,
  onCall,
}) => {
  const [hideActive, setHideActive] = useState(false);
  const callPointerIdRef = useRef<number | null>(null);
  const throwPointerIdRef = useRef<number | null>(null);
  const hidePointerIdRef = useRef<number | null>(null);
  const onTouchHideRef = useRef(onTouchHide);
  onTouchHideRef.current = onTouchHide;

  useEffect(() => {
    const resetAllTouch = () => {
      callPointerIdRef.current = null;
      throwPointerIdRef.current = null;
      hidePointerIdRef.current = null;
      setHideActive(false);
      onTouchHideRef.current(false);
    };
    const onVis = () => {
      if (document.hidden) resetAllTouch();
    };
    window.addEventListener('blur', resetAllTouch);
    window.addEventListener('orientationchange', resetAllTouch);
    window.addEventListener('pointercancel', resetAllTouch);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('blur', resetAllTouch);
      window.removeEventListener('orientationchange', resetAllTouch);
      window.removeEventListener('pointercancel', resetAllTouch);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  if (isTouch) {
    const cssVars = {
      '--hush-btn-scale': mobileButtonSize,
      '--hush-btn-opacity': mobileOpacity,
    } as React.CSSProperties;

    return (
      <>
        <FloatingJoystickZone
          leftHanded={leftHanded}
          opacity={mobileOpacity}
          highlighted={tutorialHighlight === 'move'}
          onMove={onTouchMove}
        />

        <div
          className={`hush-arc-actions${leftHanded ? ' hush-arc-actions-left-handed' : ''}`}
          style={cssVars}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Throw button (arc upper position) */}
          <button
            type="button"
            disabled={stonesLeft <= 0}
            aria-label={`Throw stone (${stonesLeft} left)`}
            className={`stone-btn hush-arc-btn hush-arc-throw${activeKeys.throwStone ? ' hush-mobile-btn-active' : ''}${
              tutorialHighlight === 'throwStone' ? ' hush-tutorial-hl' : ''
            }`}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (throwPointerIdRef.current !== null) return;
              throwPointerIdRef.current = e.pointerId;
              e.currentTarget.setAttribute('data-pressed', 'true');
              onTouchStone();
            }}
            onPointerUp={(e) => {
              if (e.pointerId !== throwPointerIdRef.current) return;
              throwPointerIdRef.current = null;
              e.currentTarget.removeAttribute('data-pressed');
            }}
            onPointerCancel={(e) => {
              if (e.pointerId !== throwPointerIdRef.current) return;
              throwPointerIdRef.current = null;
              e.currentTarget.removeAttribute('data-pressed');
            }}
            onLostPointerCapture={(e) => {
              throwPointerIdRef.current = null;
              e.currentTarget.removeAttribute('data-pressed');
            }}
          >
            <span className="hush-arc-badge" aria-hidden="true">
              {stonesLeft}
            </span>
            <StoneIcon />
            <span className="hush-arc-label">Throw</span>
          </button>

          {/* Hide / Creep toggle button (arc inner position) */}
          <button
            ref={hideBtnRef}
            type="button"
            aria-pressed={hideActive}
            aria-label="Toggle creeping and hiding"
            className={`stone-btn hush-arc-btn hush-arc-hide${hideActive ? ' hush-mobile-btn-active' : ''}${
              tutorialHighlight === 'creep' ? ' hush-tutorial-hl' : ''
            }`}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (hidePointerIdRef.current !== null) return;
              hidePointerIdRef.current = e.pointerId;
              e.currentTarget.setAttribute('data-pressed', 'true');
              const next = !hideActive;
              setHideActive(next);
              onTouchHide(next);
            }}
            onPointerUp={(e) => {
              if (e.pointerId !== hidePointerIdRef.current) return;
              hidePointerIdRef.current = null;
              e.currentTarget.removeAttribute('data-pressed');
            }}
            onPointerCancel={(e) => {
              if (e.pointerId !== hidePointerIdRef.current) return;
              hidePointerIdRef.current = null;
              e.currentTarget.removeAttribute('data-pressed');
            }}
            onLostPointerCapture={(e) => {
              hidePointerIdRef.current = null;
              e.currentTarget.removeAttribute('data-pressed');
            }}
          >
            <span ref={hideTimerRef} className="hush-arc-timer" style={{ opacity: 0 }} aria-hidden="true" />
            <HideIcon />
            <span ref={hideLabelRef} className="hush-arc-label">
              {hideActive ? 'Creep' : 'Hide'}
            </span>
          </button>

          {/* Call button (largest, thumb apex) */}
          <button
            ref={callBtnRef}
            type="button"
            aria-label="Call"
            className={`stone-btn hush-arc-btn hush-arc-call${
              tutorialHighlight === 'call' ? ' hush-tutorial-hl' : ''
            }`}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (callPointerIdRef.current !== null) return;
              callPointerIdRef.current = e.pointerId;
              e.currentTarget.setAttribute('data-pressed', 'true');
              onCall();
            }}
            onPointerUp={(e) => {
              if (e.pointerId !== callPointerIdRef.current) return;
              callPointerIdRef.current = null;
              e.currentTarget.removeAttribute('data-pressed');
            }}
            onPointerCancel={(e) => {
              if (e.pointerId !== callPointerIdRef.current) return;
              callPointerIdRef.current = null;
              e.currentTarget.removeAttribute('data-pressed');
            }}
            onLostPointerCapture={(e) => {
              callPointerIdRef.current = null;
              e.currentTarget.removeAttribute('data-pressed');
            }}
          >
            <span ref={cooldownFillRef} className="stone-cooldown-fill" style={{ transform: 'scaleX(0)' }} />
            <span ref={callTimerRef} className="hush-arc-timer" style={{ opacity: 0 }} aria-hidden="true" />
            <span className="relative z-[1] flex flex-col items-center gap-[2px]">
              <CallIcon />
              <span className="hush-arc-label">Call</span>
            </span>
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {hidden ? (
        <div className="hush-safe-guide z-[4]" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="hush-guide-toggle"
            aria-label="Show controls guide"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.blur();
              onToggleHidden();
            }}
          >
            H · Controls
          </button>
        </div>
      ) : (
        <aside
          className="hush-safe-guide z-[4] hush-controls-panel"
          aria-label="Controls guide"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-[#566c7c]/30">
            <span className="text-[10px] tracking-[0.1em] uppercase text-[#c7d7e2]/70">Controls</span>
            <button
              type="button"
              className="hush-guide-hide-btn"
              aria-label="Hide controls guide (H)"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.blur();
                onToggleHidden();
              }}
            >
              H · Hide
            </button>
          </div>
          <div className="flex flex-col gap-[3px]">
            <div className={`hush-key-row${activeKeys.move || tutorialHighlight === 'move' ? ' hush-key-row-active' : ''}`}>
              <span>Move:</span>
              <span
                className={`hush-key-cap${activeKeys.move ? ' hush-key-cap-active' : ''}${
                  tutorialHighlight === 'move' ? ' hush-tutorial-hl' : ''
                }`}
              >
                WASD / Arrows
              </span>
            </div>
            <div className={`hush-key-row${activeKeys.creep || tutorialHighlight === 'creep' ? ' hush-key-row-active' : ''}`}>
              <span>Creep:</span>
              <span
                className={`hush-key-cap${activeKeys.creep ? ' hush-key-cap-active' : ''}${
                  tutorialHighlight === 'creep' ? ' hush-tutorial-hl' : ''
                }`}
              >
                Shift
              </span>
            </div>
            <div className={`hush-key-row${activeKeys.call || tutorialHighlight === 'call' ? ' hush-key-row-active' : ''}`}>
              <span>Call:</span>
              <span
                className={`hush-key-cap${activeKeys.call ? ' hush-key-cap-active' : ''}${
                  tutorialHighlight === 'call' ? ' hush-tutorial-hl' : ''
                }`}
              >
                Space
              </span>
            </div>
            <div
              className={`hush-key-row${
                activeKeys.throwStone || tutorialHighlight === 'throwStone' ? ' hush-key-row-active' : ''
              }`}
            >
              <span>Throw:</span>
              <span
                className={`hush-key-cap${activeKeys.throwStone ? ' hush-key-cap-active' : ''}${
                  tutorialHighlight === 'throwStone' ? ' hush-tutorial-hl' : ''
                }`}
              >
                Right-click / F
              </span>
            </div>
            <div className={`hush-key-row${activeKeys.pause ? ' hush-key-row-active' : ''}`}>
              <span>Pause:</span>
              <span className={`hush-key-cap${activeKeys.pause ? ' hush-key-cap-active' : ''}`}>Esc</span>
            </div>
          </div>
        </aside>
      )}

      <div className="hush-safe-call z-[4]">
        <button
          ref={callBtnRef}
          type="button"
          aria-label="Call"
          className={`stone-btn stone-btn-call${tutorialHighlight === 'call' ? ' hush-tutorial-hl' : ''}`}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.blur();
            onCall();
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
    </>
  );
};
