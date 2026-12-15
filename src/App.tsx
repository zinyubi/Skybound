import { useCallback, useEffect, useRef, useState } from 'react';
import { FlightHUD } from './components/FlightHUD';
import { MainMenu } from './components/MainMenu';
import { MobileControls } from './components/MobileControls';
import {
  ControlsModal,
  DebugOverlay,
  GameOverModal,
  GeneratingOverlay,
  PauseMenu,
} from './components/Overlays';
import { ConfigTab, WorldGeneratorPanel } from './components/WorldGeneratorPanel';
import { WorldMapModal } from './components/WorldMapModal';
import { computeWorldConfigHash } from './game/WorldGenerator';
import { GameConfig, GameMode, SettingsManager } from './game/config';
import { GameEngine } from './game/GameEngine';
import { HUDSnapshot } from './game/HUDManager';
import { SaveManager } from './game/SaveManager';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [config, setConfig] = useState<GameConfig>(() => SettingsManager.load());
  const [hud, setHud] = useState<HUDSnapshot | null>(null);
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [configTab, setConfigTab] = useState<ConfigTab>('GENERAL');
  const [showControls, setShowControls] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [hasSave, setHasSave] = useState<boolean>(() => SaveManager.hasSave());

  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 820
      : false
  );

  useEffect(() => {
    const onResize = () => {
      setIsTouchDevice(
        'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 820
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Mount Three.js GameEngine once in an isolated container so React UI never tears down WebGL
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const initialConfig = SettingsManager.load();
    const engine = new GameEngine(mount, initialConfig, {
      onHUDUpdate: (snapshot) => setHud(snapshot),
      onToggleMap: () => setShowMap((v) => !v),
      onToggleDebug: () => setShowDebug((v) => !v),
    });
    engineRef.current = engine;

    // Generate default procedural island immediately for live animated menu backdrop
    void engine.generateWorld(false);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStartFlight = useCallback((mode: GameMode) => {
    setShowConfigPanel(false);
    setShowControls(false);
    setShowMap(false);
    engineRef.current?.startFlight(mode);
  }, []);

  const handleApplyConfig = useCallback((next: GameConfig) => {
    setConfig(next);
    engineRef.current?.applyConfig(next);
  }, []);

  const handleGenerateWorld = useCallback(async (next: GameConfig, skipCache: boolean) => {
    setConfig(next);
    const eng = engineRef.current;
    if (!eng) return;
    eng.applyConfig(next);
    await eng.generateWorld(skipCache);
  }, []);

  const handleStartFromConfig = useCallback(
    async (next: GameConfig) => {
      setConfig(next);
      setShowConfigPanel(false);
      const eng = engineRef.current;
      if (!eng) return;
      const curWorld = eng.worldGenerator.getWorldData();
      const targetHash = computeWorldConfigHash(next);
      eng.applyConfig(next);
      if (!curWorld || curWorld.configHash !== targetHash) {
        await eng.generateWorld(false);
      }
      eng.startFlight(next.combat.enabled ? 'combat' : 'freeflight');
    },
    []
  );

  const handleLoadGame = useCallback(async () => {
    const eng = engineRef.current;
    if (!eng) return;
    const ok = await eng.loadSavedGame();
    if (ok) {
      setConfig(structuredClone(eng.config));
      setShowConfigPanel(false);
      setShowMap(false);
    }
  }, []);

  const state = hud?.state ?? 'GENERATING';
  const engine = engineRef.current;
  const worldData = engine?.worldGenerator.getWorldData() ?? null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0b1622]">
      {/* Isolated WebGL Viewport Container */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0 h-full w-full" />

      {/* Generating Progress Overlay */}
      {state === 'GENERATING' && (
        <GeneratingOverlay
          progress={hud?.generationProgress ?? 0.1}
          label={hud?.generationLabel ?? 'Initializing world generator...'}
        />
      )}

      {/* Main Menu over live sweeping island backdrop */}
      {state === 'MENU' && !showConfigPanel && !showControls && (
        <MainMenu
          config={config}
          hasSave={hasSave}
          onStartFlight={handleStartFlight}
          onOpenConfigTab={(tab) => {
            setConfigTab(tab);
            setShowConfigPanel(true);
          }}
          onOpenControls={() => setShowControls(true)}
          onLoadGame={handleLoadGame}
        />
      )}

      {/* Active Gameplay Flight HUD */}
      {hud && (state === 'PLAYING' || state === 'PAUSED') && (
        <FlightHUD
          hud={hud}
          isTouchDevice={isTouchDevice}
          onPause={() => engine?.pauseGame()}
          onCycleCamera={() => engine?.cycleCameraMode()}
          onOpenMap={() => setShowMap(true)}
          onToggleMute={() => engine?.toggleMute()}
        />
      )}

      {/* Multi-touch Mobile Controls during active flight */}
      {state === 'PLAYING' && isTouchDevice && engine && !showMap && !showConfigPanel && (
        <MobileControls
          mobileInput={engine.inputManager.mobile}
          onUnlockAudio={() => engine.audioManager.unlock()}
        />
      )}

      {/* Pause Menu */}
      {state === 'PAUSED' && !showConfigPanel && !showMap && (
        <PauseMenu
          onResume={() => engine?.resumeGame()}
          onRestart={() => engine?.restartFlight()}
          onSaveGame={() => {
            const ok = engine?.saveCurrentGame() ?? false;
            if (ok) setHasSave(true);
            return ok;
          }}
          onOpenSettings={() => {
            setConfigTab('AIRCRAFT');
            setShowConfigPanel(true);
          }}
          onMainMenu={() => {
            setShowMap(false);
            engine?.returnToMenu();
          }}
        />
      )}

      {/* Game Over Summary */}
      {state === 'GAME_OVER' && hud && (
        <GameOverModal
          hud={hud}
          onRestart={() => engine?.restartFlight()}
          onMainMenu={() => engine?.returnToMenu()}
        />
      )}

      {/* Full-Screen Interactive Tactical Island Map */}
      {showMap && worldData && hud && engine && (
        <WorldMapModal
          world={worldData}
          config={config}
          playerPos={hud.playerWorldPos}
          headingDeg={hud.headingDeg}
          enemies={engine.enemyManager.enemies}
          onClose={() => setShowMap(false)}
        />
      )}

      {/* World Generator & Developer Configurator Panel */}
      {showConfigPanel && (
        <WorldGeneratorPanel
          config={config}
          initialTab={configTab}
          onChangeConfig={handleApplyConfig}
          onGenerateWorld={handleGenerateWorld}
          onStartFlight={handleStartFromConfig}
          onClose={() => setShowConfigPanel(false)}
        />
      )}

      {/* Controls Manual Modal */}
      {showControls && <ControlsModal onClose={() => setShowControls(false)} />}

      {/* F3 Developer Performance & Flight Telemetry Overlay */}
      {showDebug && hud && <DebugOverlay debug={hud.debug} />}
    </div>
  );
}
