import { GameConfig } from './config';
import { buildWorldDataSync } from './WorldGenerator';

self.onmessage = (event: MessageEvent) => {
  const { type, config } = event.data as { type: string; config: GameConfig };
  if (type === 'generate') {
    const world = buildWorldDataSync(config, (pct, label) => {
      self.postMessage({ type: 'progress', pct, label });
    });
    self.postMessage(
      { type: 'done', world },
      {
        transfer: [
          world.heights.buffer,
          world.temperatures.buffer,
          world.moistures.buffer,
          world.freshwater.buffer,
          world.biomeIndices.buffer,
        ],
      }
    );
  }
};
