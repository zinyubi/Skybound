import React, { useRef, useState } from 'react';
import { MobileTouchState } from '../game/InputManager';

interface MobileControlsProps {
  mobileInput: MobileTouchState;
  onUnlockAudio: () => void;
}

export function MobileControls({ mobileInput, onUnlockAudio }: MobileControlsProps) {
  const joyRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [firing, setFiring] = useState(false);
  const [boosting, setBoosting] = useState(false);

  const maxRadius = 46;

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnob({ x: dx, y: dy });
    // Dragging left rolls left (+1), dragging right rolls right (-1)
    mobileInput.roll = -(dx / maxRadius);
    // Dragging up pitches nose down (-1), dragging down pulls nose up (+1)
    mobileInput.pitch = dy / maxRadius;
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    onUnlockAudio();
    if (joyPointerId.current !== null) return;
    joyPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPointerId.current) return;
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPointerId.current) return;
    joyPointerId.current = null;
    setKnob({ x: 0, y: 0 });
    mobileInput.pitch = 0;
    mobileInput.roll = 0;
  };

  const bindHold = (
    onStart: () => void,
    onEnd: () => void
  ): React.HTMLAttributes<HTMLButtonElement> => ({
    onPointerDown: (e) => {
      e.stopPropagation();
      onUnlockAudio();
      e.currentTarget.setPointerCapture(e.pointerId);
      onStart();
    },
    onPointerUp: (e) => {
      e.stopPropagation();
      onEnd();
    },
    onPointerCancel: () => onEnd(),
    onLostPointerCapture: () => onEnd(),
  });

  return (
    <div className="pointer-events-none fixed inset-0 z-30 select-none font-hud">
      {/* LOWER LEFT: Transparent Multi-Touch Virtual Joystick + Yaw Bar */}
      <div className="pointer-events-auto fixed bottom-4 left-4 flex flex-col items-center gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="h-9 w-14 border border-[#78FFAB]/45 bg-[#041812]/50 text-[11px] font-bold text-[#78FFAB] active:bg-[#78FFAB]/30"
            {...bindHold(
              () => {
                mobileInput.yaw = 1;
              },
              () => {
                if (mobileInput.yaw > 0) mobileInput.yaw = 0;
              }
            )}
          >
            YAW L
          </button>
          <button
            type="button"
            className="h-9 w-14 border border-[#78FFAB]/45 bg-[#041812]/50 text-[11px] font-bold text-[#78FFAB] active:bg-[#78FFAB]/30"
            {...bindHold(
              () => {
                mobileInput.yaw = -1;
              },
              () => {
                if (mobileInput.yaw < 0) mobileInput.yaw = 0;
              }
            )}
          >
            YAW R
          </button>
        </div>

        <div
          ref={joyRef}
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyUp}
          onPointerCancel={handleJoyUp}
          className="relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-[#78FFAB]/55 bg-[#041812]/40"
        >
          <div className="h-10 w-10 rounded-full border border-[#78FFAB]/25" />
          <div
            className="absolute h-12 w-12 rounded-full border-2 border-[#78FFAB] bg-[#78FFAB]/35"
            style={{
              transform: `translate(${knob.x}px, ${knob.y}px)`,
            }}
          />
        </div>
      </div>

      {/* LOWER RIGHT: Throttle +/-, Boost, and Large Circular FIRE Button */}
      <div className="pointer-events-auto fixed bottom-4 right-4 flex items-end gap-3">
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className="h-10 w-14 border border-[#78FFAB]/45 bg-[#041812]/55 text-xs font-bold text-[#78FFAB] active:bg-[#78FFAB]/30"
            {...bindHold(
              () => {
                mobileInput.throttleDelta = 1;
              },
              () => {
                if (mobileInput.throttleDelta > 0) mobileInput.throttleDelta = 0;
              }
            )}
          >
            THR +
          </button>
          <button
            type="button"
            className="h-10 w-14 border border-[#78FFAB]/45 bg-[#041812]/55 text-xs font-bold text-[#78FFAB] active:bg-[#78FFAB]/30"
            {...bindHold(
              () => {
                mobileInput.throttleDelta = -1;
              },
              () => {
                if (mobileInput.throttleDelta < 0) mobileInput.throttleDelta = 0;
              }
            )}
          >
            THR -
          </button>
        </div>

        <div className="flex flex-col items-center gap-2.5">
          <button
            type="button"
            className={`flex h-12 w-20 items-center justify-center rounded-full border-2 text-xs font-bold tracking-wider ${
              boosting
                ? 'border-[#78FFAB] bg-[#78FFAB]/40 text-white'
                : 'border-[#42D98B]/70 bg-[#041812]/55 text-[#78FFAB]'
            }`}
            {...bindHold(
              () => {
                mobileInput.boost = true;
                setBoosting(true);
              },
              () => {
                mobileInput.boost = false;
                setBoosting(false);
              }
            )}
          >
            BOOST
          </button>

          <button
            type="button"
            className={`flex h-20 w-20 items-center justify-center rounded-full border-2 text-sm font-bold tracking-widest ${
              firing
                ? 'border-[#78FFAB] bg-[#78FFAB]/45 text-white'
                : 'border-[#78FFAB]/85 bg-[#062418]/65 text-[#78FFAB]'
            }`}
            {...bindHold(
              () => {
                mobileInput.fire = true;
                setFiring(true);
              },
              () => {
                mobileInput.fire = false;
                setFiring(false);
              }
            )}
          >
            FIRE
          </button>
        </div>
      </div>
    </div>
  );
}
