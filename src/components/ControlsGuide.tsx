import React, { useEffect, useRef, useState } from 'react';
import type { ActiveKeysState } from '../game/types';

interface ControlsGuideProps {
  activeKeys: ActiveKeysState;
  hidden: boolean;
  stonesLeft: number;
  callBtnRef: React.RefObject<HTMLButtonElement | null>;
  cooldownFillRef: React.RefObject<HTMLSpanElement | null>;
  isTouch: boolean;
  onToggleHidden: () => void;
  onTouchMove: (dx: number, dy: number) => void;
  onTouchHide: (active: boolean) => void;
  onTouchStone: () => void;
  onCall: () => void;
}

const JOY_RADIUS = 46;
const KNOB_MAX = 32;

const VirtualJoystick: React.FC<{ onMove: (dx: number, dy: number) => void }> = ({ onMove }) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, mode: 'idle' as 'idle' | 'creep' | 'walk' });

  const updateFromEvent = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist > KNOB_MAX) {
      dx = (dx / dist) * KNOB_MAX;
      dy = (dy / dist) * KNOB_MAX;
    }

    const norm = Math.min(1, dist / KNOB_MAX);
    if (norm < 0.14) {
      setKnob({ x: dx * 0.4, y: dy * 0.4, mode: 'idle' });
      onMove(0, 0);
      return;
    }

    const nx = dx / KNOB_MAX;
    const ny = dy / KNOB_MAX;
    setKnob({ x: dx, y: dy, mode: norm < 0.62 ? 'creep' : 'walk' });
    onMove(nx, ny);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, mode: 'idle' });
    onMove(0, 0);
  };

  useEffect(() => {
    const onWindowReset = () => resetStick();
    const onVis = () => {
      if (document.hidden) resetStick();
    };
    window.addEventListener('blur', onWindowReset);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('blur', onWindowReset);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return (
    <div
      ref={baseRef}
      className={`hush-joystick${
        knob.mode === 'creep'
          ? ' hush-joystick-creep'
          : knob.mode === 'walk'
            ? ' hush-joystick-walk'
            : ''
      }`}
      style={{ width: JOY_RADIUS * 2, height: JOY_RADIUS * 2 }}
      aria-label="Movement joystick"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        pointerIdRef.current = e.pointerId;
        if (typeof e.currentTarget.setPointerCapture === 'function') {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors
          }
        }
        updateFromEvent(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        updateFromEvent(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        resetStick();
      }}
      onPointerCancel={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        resetStick();
      }}
      onLostPointerCapture={() => {
        resetStick();
      }}
    >
      <div className="hush-joystick-ring" />
      <div
        className="hush-joystick-knob"
        style={{
          transform: `translate(${knob.x.toFixed(1)}px, ${knob.y.toFixed(1)}px)`,
        }}
      />
      <span className="hush-joystick-label">
        {knob.mode === 'creep' ? 'Creep' : knob.mode === 'walk' ? 'Walk' : ''}
      </span>
    </div>
  );
};

export const ControlsGuide: React.FC<ControlsGuideProps> = ({
  activeKeys,
  hidden,
  stonesLeft,
  callBtnRef,
  cooldownFillRef,
  isTouch,
  onToggleHidden,
  onTouchMove,
  onTouchHide,
  onTouchStone,
  onCall,
}) => {
  const [hideActive, setHideActive] = useState(false);

  useEffect(() => {
    const resetHide = () => {
      setHideActive(false);
      onTouchHide(false);
    };
    window.addEventListener('blur', resetHide);
    return () => window.removeEventListener('blur', resetHide);
  }, [onTouchHide]);

  if (isTouch) {
    return (
      <>
        {/* Virtual joystick on bottom left above safe area & Sound bar */}
        <div className="hush-safe-left-joystick z-[4]" onPointerDown={(e) => e.stopPropagation()}>
          <VirtualJoystick onMove={onTouchMove} />
        </div>

        {/* Large multi-touch Call, Throw, and Hide buttons on bottom right */}
        <div
          className="hush-safe-right-actions z-[4] flex flex-col items-end gap-2"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-pressed={hideActive}
              aria-label="Hide or crouch silently"
              className={`stone-btn hush-mobile-btn${hideActive ? ' hush-mobile-btn-active' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const next = !hideActive;
                setHideActive(next);
                onTouchHide(next);
              }}
            >
              <span>{hideActive ? 'Hiding' : 'Hide'}</span>
            </button>
            <button
              type="button"
              disabled={stonesLeft <= 0}
              aria-label={`Throw stone (${stonesLeft} left)`}
              className={`stone-btn hush-mobile-btn${activeKeys.throwStone ? ' hush-mobile-btn-active' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onTouchStone();
              }}
            >
              <span>Throw {stonesLeft}</span>
            </button>
          </div>

          <button
            ref={callBtnRef}
            type="button"
            aria-label="Call"
            className="stone-btn hush-mobile-call-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onCall();
            }}
          >
            <span ref={cooldownFillRef} className="stone-cooldown-fill" style={{ transform: 'scaleX(0)' }} />
            <span className="relative z-[1]">Call</span>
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
            <div className={`hush-key-row${activeKeys.move ? ' hush-key-row-active' : ''}`}>
              <span>Move:</span>
              <span className={`hush-key-cap${activeKeys.move ? ' hush-key-cap-active' : ''}`}>WASD / Arrows</span>
            </div>
            <div className={`hush-key-row${activeKeys.creep ? ' hush-key-row-active' : ''}`}>
              <span>Creep:</span>
              <span className={`hush-key-cap${activeKeys.creep ? ' hush-key-cap-active' : ''}`}>Shift</span>
            </div>
            <div className={`hush-key-row${activeKeys.call ? ' hush-key-row-active' : ''}`}>
              <span>Call:</span>
              <span className={`hush-key-cap${activeKeys.call ? ' hush-key-cap-active' : ''}`}>Space</span>
            </div>
            <div className={`hush-key-row${activeKeys.throwStone ? ' hush-key-row-active' : ''}`}>
              <span>Throw:</span>
              <span className={`hush-key-cap${activeKeys.throwStone ? ' hush-key-cap-active' : ''}`}>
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
          className="stone-btn stone-btn-call"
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
