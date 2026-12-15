import { FlightInput } from './FlightPhysics';

export interface MobileTouchState {
  pitch: number; // -1..1
  roll: number; // -1..1
  yaw: number; // -1..1
  throttleDelta: number; // -1..1
  boost: boolean;
  fire: boolean;
}

export interface ActionCallbacks {
  onTogglePause?: () => void;
  onCycleCamera?: () => void;
  onToggleMap?: () => void;
  onToggleDebug?: () => void;
  onAnyInteraction?: () => void;
}

export class InputManager {
  private keys = new Set<string>();
  private callbacks: ActionCallbacks = {};
  readonly mobile: MobileTouchState = {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttleDelta: 0,
    boost: false,
    fire: false,
  };

  private handleKeyDownBound: (e: KeyboardEvent) => void;
  private handleKeyUpBound: (e: KeyboardEvent) => void;
  private handleBlurBound: () => void;

  constructor(callbacks: ActionCallbacks) {
    this.callbacks = callbacks;
    this.handleKeyDownBound = this.onKeyDown.bind(this);
    this.handleKeyUpBound = this.onKeyUp.bind(this);
    this.handleBlurBound = this.onBlur.bind(this);

    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
    window.addEventListener('blur', this.handleBlurBound);
  }

  private isTypingInField(target: EventTarget | null): boolean {
    if (!target || !(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  private onKeyDown(e: KeyboardEvent): void {
    this.callbacks.onAnyInteraction?.();
    if (this.isTypingInField(e.target)) return;

    const code = e.code;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'F3'
    ) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (code === 'Escape') this.callbacks.onTogglePause?.();
      else if (code === 'KeyC') this.callbacks.onCycleCamera?.();
      else if (code === 'KeyM') this.callbacks.onToggleMap?.();
      else if (code === 'F3') this.callbacks.onToggleDebug?.();
    }

    this.keys.add(code);
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private onBlur(): void {
    this.clearAll();
  }

  clearAll(): void {
    this.keys.clear();
    this.mobile.pitch = 0;
    this.mobile.roll = 0;
    this.mobile.yaw = 0;
    this.mobile.throttleDelta = 0;
    this.mobile.boost = false;
    this.mobile.fire = false;
  }

  getFlightInput(): FlightInput {
    // W = pitch down (-1), S = pitch up (+1) per spec ("W/S Pitch down and up")
    let pitch = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) pitch -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) pitch += 1;

    // A = roll left (+1), D = roll right (-1)
    let roll = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) roll += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) roll -= 1;

    // Z = yaw left (+1), X = yaw right (-1)
    let yaw = 0;
    if (this.keys.has('KeyZ')) yaw += 1;
    if (this.keys.has('KeyX')) yaw -= 1;

    // Q = decrease throttle (-1), E = increase throttle (+1)
    let throttleDelta = 0;
    if (this.keys.has('KeyQ')) throttleDelta -= 1;
    if (this.keys.has('KeyE')) throttleDelta += 1;

    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.mobile.boost;

    return {
      pitch: Math.max(-1, Math.min(1, pitch + this.mobile.pitch)),
      roll: Math.max(-1, Math.min(1, roll + this.mobile.roll)),
      yaw: Math.max(-1, Math.min(1, yaw + this.mobile.yaw)),
      throttleDelta: Math.max(-1, Math.min(1, throttleDelta + this.mobile.throttleDelta)),
      boost,
    };
  }

  isFiring(): boolean {
    return this.keys.has('Space') || this.mobile.fire;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    window.removeEventListener('blur', this.handleBlurBound);
  }
}
