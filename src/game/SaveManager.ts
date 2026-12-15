import { GameConfig, GameMode } from './config';

export interface SavedGameSnapshot {
  savedAt: number;
  worldName: string;
  seed: number;
  mode: GameMode;
  wave: number;
  score: number;
  enemiesDefeated: number;
  flightTime: number;
  health: number;
  fuel: number;
  throttle: number;
  position: [number, number, number];
  velocity: [number, number, number];
  quaternion: [number, number, number, number];
  config: GameConfig;
}

const SAVE_KEY = 'skybound_savegame_v1';

export class SaveManager {
  static hasSave(): boolean {
    try {
      return localStorage.getItem(SAVE_KEY) !== null;
    } catch {
      return false;
    }
  }

  static save(snapshot: SavedGameSnapshot): boolean {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot));
      return true;
    } catch {
      return false;
    }
  }

  static load(): SavedGameSnapshot | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as SavedGameSnapshot;
    } catch {
      return null;
    }
  }

  static clear(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // Ignore
    }
  }
}
