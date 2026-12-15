import { GameMode, GameState } from './config';

export class GameStateManager {
  state: GameState = 'MENU';
  mode: GameMode = 'combat';

  setState(next: GameState): void {
    this.state = next;
  }

  setMode(mode: GameMode): void {
    this.mode = mode;
  }

  isPlaying(): boolean {
    return this.state === 'PLAYING';
  }
}
