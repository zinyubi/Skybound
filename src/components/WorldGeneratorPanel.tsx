import React, { useRef, useState } from 'react';
import {
  Download,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Shuffle,
  Upload,
  X,
} from 'lucide-react';
import { BIOME_ORDER } from '../game/BiomeManager';
import {
  applyGraphicsPreset,
  BiomeId,
  createDefaultConfig,
  GameConfig,
  GraphicsPreset,
  SettingsManager,
} from '../game/config';

export type ConfigTab =
  | 'GENERAL'
  | 'TERRAIN'
  | 'BIOMES'
  | 'VEGETATION'
  | 'AIRCRAFT'
  | 'CAMERA'
  | 'COMBAT'
  | 'GRAPHICS';

const TABS: ConfigTab[] = [
  'GENERAL',
  'TERRAIN',
  'BIOMES',
  'VEGETATION',
  'AIRCRAFT',
  'CAMERA',
  'COMBAT',
  'GRAPHICS',
];

interface WorldGeneratorPanelProps {
  config: GameConfig;
  initialTab: ConfigTab;
  onChangeConfig: (next: GameConfig) => void;
  onGenerateWorld: (next: GameConfig, skipCache: boolean) => Promise<void>;
  onStartFlight: (next: GameConfig) => void;
  onClose: () => void;
}

export function WorldGeneratorPanel({
  config,
  initialTab,
  onChangeConfig,
  onGenerateWorld,
  onStartFlight,
  onClose,
}: WorldGeneratorPanelProps) {
  const [draft, setDraft] = useState<GameConfig>(() => structuredClone(config));
  const [activeTab, setActiveTab] = useState<ConfigTab>(initialTab);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 2600);
  };

  const update = (mutator: (c: GameConfig) => void) => {
    setDraft((prev) => {
      const copy = structuredClone(prev);
      mutator(copy);
      return copy;
    });
  };

  const handleSaveConfig = () => {
    SettingsManager.save(draft);
    onChangeConfig(draft);
    flash('Configuration saved to browser storage.');
  };

  const handleLoadConfig = () => {
    const loaded = SettingsManager.load();
    setDraft(loaded);
    onChangeConfig(loaded);
    flash('Saved configuration loaded.');
  };

  const handleExport = () => {
    const blob = new Blob([SettingsManager.exportJSON(draft)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `skybound-${draft.general.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flash('Exported configuration JSON.');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = SettingsManager.importJSON(String(reader.result));
        setDraft(imported);
        onChangeConfig(imported);
        flash('Imported configuration JSON.');
      } catch {
        flash('Invalid JSON configuration file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleReset = () => {
    const def = createDefaultConfig();
    setDraft(def);
    onChangeConfig(def);
    flash('Reset all parameters to defaults.');
  };

  const SliderRow = ({
    label,
    value,
    min,
    max,
    step,
    suffix = '',
    onChange,
  }: {
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    suffix?: string;
    onChange: (v: number) => void;
  }) => (
    <label className="flex flex-col gap-1.5 border border-white/10 bg-[#091c2b]/75 px-3 py-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#c5e8da] tracking-wide">{label}</span>
        <span className="font-hud font-semibold text-[#78FFAB]">
          {Number.isInteger(step) ? Math.round(value) : value.toFixed(step < 0.05 ? 3 : 2)}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-[#78FFAB] cursor-pointer"
      />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040f19]/85 p-3 sm:p-6">
      <div className="flex h-full max-h-[860px] w-full max-w-5xl flex-col border border-[#78FFAB]/45 bg-[#061522] text-[#e6fff2] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#78FFAB]/25 bg-[#04101a] px-5 py-3.5">
          <div>
            <h2 className="text-lg font-bold tracking-[0.2em] text-[#78FFAB]">
              WORLD GENERATOR & FLIGHT CONFIGURATOR
            </h2>
            <p className="font-hud text-[11px] text-[#42D98B]">
              {draft.general.worldName} · SEED {draft.general.seed}
              {statusMsg ? ` · ${statusMsg}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-white/20 p-1.5 text-white/75 hover:border-[#78FFAB] hover:text-[#78FFAB] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="flex flex-wrap border-b border-[#78FFAB]/20 bg-[#05121d] px-3 pt-2 gap-1 font-hud">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-3 py-2 text-[11px] font-bold tracking-widest transition-colors cursor-pointer ${
                activeTab === tab
                  ? 'border-b-2 border-[#78FFAB] bg-[#0a2635] text-[#78FFAB]'
                  : 'text-[#8db9a7] hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="sky-scroll flex-1 overflow-y-auto p-5">
          {activeTab === 'GENERAL' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 border border-white/10 bg-[#091c2b]/75 px-3 py-2.5">
                <span className="text-xs text-[#c5e8da]">World Name</span>
                <input
                  type="text"
                  value={draft.general.worldName}
                  onChange={(e) => update((c) => (c.general.worldName = e.target.value))}
                  className="border border-[#78FFAB]/35 bg-[#04101a] px-2.5 py-1.5 font-hud text-sm text-white focus:border-[#78FFAB] focus:outline-none"
                />
              </label>

              <div className="flex flex-col gap-1.5 border border-white/10 bg-[#091c2b]/75 px-3 py-2.5">
                <span className="text-xs text-[#c5e8da]">World Seed</span>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={draft.general.seed}
                    onChange={(e) =>
                      update((c) => (c.general.seed = Math.max(1, parseInt(e.target.value || '1', 10))))
                    }
                    className="flex-1 border border-[#78FFAB]/35 bg-[#04101a] px-2.5 py-1.5 font-hud text-sm text-white focus:border-[#78FFAB] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      update((c) => (c.general.seed = Math.floor(10000 + Math.random() * 89999)))
                    }
                    className="flex items-center gap-1.5 border border-[#78FFAB]/50 bg-[#082c21] px-3 py-1.5 font-hud text-xs text-[#78FFAB] hover:bg-[#78FFAB]/20 cursor-pointer"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    RANDOM
                  </button>
                </div>
              </div>

              <SliderRow
                label="World Width"
                value={draft.general.worldWidth}
                min={8000}
                max={24000}
                step={1000}
                suffix=" m"
                onChange={(v) => update((c) => (c.general.worldWidth = v))}
              />
              <SliderRow
                label="World Length"
                value={draft.general.worldLength}
                min={8000}
                max={24000}
                step={1000}
                suffix=" m"
                onChange={(v) => update((c) => (c.general.worldLength = v))}
              />
              <SliderRow
                label="World Feature Scale"
                value={draft.general.worldScale}
                min={0.5}
                max={2.0}
                step={0.05}
                suffix="×"
                onChange={(v) => update((c) => (c.general.worldScale = v))}
              />
            </div>
          )}

          {activeTab === 'TERRAIN' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SliderRow
                label="Max Mountain Height"
                value={draft.terrain.maxMountainHeight}
                min={400}
                max={2000}
                step={50}
                suffix=" m"
                onChange={(v) => update((c) => (c.terrain.maxMountainHeight = v))}
              />
              <SliderRow
                label="Terrain Grid Resolution"
                value={draft.terrain.resolution}
                min={128}
                max={512}
                step={64}
                onChange={(v) => update((c) => (c.terrain.resolution = v))}
              />
              <SliderRow
                label="Noise Frequency"
                value={draft.terrain.noiseFrequency}
                min={0.5}
                max={2.0}
                step={0.05}
                onChange={(v) => update((c) => (c.terrain.noiseFrequency = v))}
              />
              <SliderRow
                label="Noise Amplitude"
                value={draft.terrain.noiseAmplitude}
                min={0.5}
                max={1.6}
                step={0.05}
                onChange={(v) => update((c) => (c.terrain.noiseAmplitude = v))}
              />
              <SliderRow
                label="Mountain Density"
                value={draft.terrain.mountainDensity}
                min={0.15}
                max={0.95}
                step={0.05}
                onChange={(v) => update((c) => (c.terrain.mountainDensity = v))}
              />
              <SliderRow
                label="Island Land Coverage"
                value={draft.terrain.islandCoverage}
                min={0.25}
                max={0.8}
                step={0.02}
                onChange={(v) => update((c) => (c.terrain.islandCoverage = v))}
              />
              <SliderRow
                label="Beach Width"
                value={draft.terrain.beachWidth}
                min={6}
                max={36}
                step={1}
                suffix=" m"
                onChange={(v) => update((c) => (c.terrain.beachWidth = v))}
              />
              <SliderRow
                label="Sea Level"
                value={draft.terrain.seaLevel}
                min={-40}
                max={80}
                step={2}
                suffix=" m"
                onChange={(v) => update((c) => (c.terrain.seaLevel = v))}
              />
            </div>
          )}

          {activeTab === 'BIOMES' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <SliderRow
                  label="Global Temperature Shift"
                  value={draft.biomes.temperatureOffset}
                  min={-0.35}
                  max={0.35}
                  step={0.02}
                  onChange={(v) => update((c) => (c.biomes.temperatureOffset = v))}
                />
                <SliderRow
                  label="Global Moisture Shift"
                  value={draft.biomes.moistureOffset}
                  min={-0.35}
                  max={0.35}
                  step={0.02}
                  onChange={(v) => update((c) => (c.biomes.moistureOffset = v))}
                />
                <SliderRow
                  label="Biome Region Scale"
                  value={draft.biomes.biomeScale}
                  min={0.4}
                  max={2.2}
                  step={0.05}
                  onChange={(v) => update((c) => (c.biomes.biomeScale = v))}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {BIOME_ORDER.map((id: BiomeId) => {
                  const b = draft.biomes.biomes[id];
                  return (
                    <div
                      key={id}
                      className="flex flex-col gap-2 border border-white/10 bg-[#091c2b]/75 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold tracking-wider text-white">
                          {b.name}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={b.primaryColor}
                            title="Primary Color"
                            onChange={(e) =>
                              update((c) => (c.biomes.biomes[id].primaryColor = e.target.value))
                            }
                            className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                          />
                          <input
                            type="color"
                            value={b.secondaryColor}
                            title="Secondary Color"
                            onChange={(e) =>
                              update((c) => (c.biomes.biomes[id].secondaryColor = e.target.value))
                            }
                            className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                          />
                        </div>
                      </div>
                      <div className="font-hud text-[10px] text-[#8db9a7]">
                        Tree Density: {Math.round(b.treeDensity * 100)}% · Rock: {Math.round(b.rockDensity * 100)}%
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={b.treeDensity}
                        onChange={(e) =>
                          update((c) => (c.biomes.biomes[id].treeDensity = parseFloat(e.target.value)))
                        }
                        className="w-full accent-[#78FFAB]"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'VEGETATION' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SliderRow
                label="Tree Density"
                value={draft.vegetation.treeDensity}
                min={0.15}
                max={1.5}
                step={0.05}
                onChange={(v) => update((c) => (c.vegetation.treeDensity = v))}
              />
              <SliderRow
                label="Tree Scale"
                value={draft.vegetation.treeScale}
                min={0.6}
                max={1.6}
                step={0.05}
                suffix="×"
                onChange={(v) => update((c) => (c.vegetation.treeScale = v))}
              />
              <SliderRow
                label="Forest Coverage"
                value={draft.vegetation.forestCoverage}
                min={0.2}
                max={0.95}
                step={0.05}
                onChange={(v) => update((c) => (c.vegetation.forestCoverage = v))}
              />
              <SliderRow
                label="Rock & Boulder Density"
                value={draft.vegetation.rockDensity}
                min={0.1}
                max={1.5}
                step={0.05}
                onChange={(v) => update((c) => (c.vegetation.rockDensity = v))}
              />
            </div>
          )}

          {activeTab === 'AIRCRAFT' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SliderRow
                label="Aircraft Mass"
                value={draft.aircraft.mass}
                min={700}
                max={2200}
                step={50}
                suffix=" kg"
                onChange={(v) => update((c) => (c.aircraft.mass = v))}
              />
              <SliderRow
                label="Engine Power"
                value={draft.aircraft.enginePower}
                min={0.6}
                max={1.8}
                step={0.05}
                suffix="×"
                onChange={(v) => update((c) => (c.aircraft.enginePower = v))}
              />
              <SliderRow
                label="Max Thrust"
                value={draft.aircraft.maxThrust}
                min={30000}
                max={90000}
                step={2000}
                suffix=" N"
                onChange={(v) => update((c) => (c.aircraft.maxThrust = v))}
              />
              <SliderRow
                label="Lift Coefficient"
                value={draft.aircraft.liftCoefficient}
                min={0.3}
                max={1.1}
                step={0.02}
                onChange={(v) => update((c) => (c.aircraft.liftCoefficient = v))}
              />
              <SliderRow
                label="Drag Coefficient"
                value={draft.aircraft.dragCoefficient}
                min={0.01}
                max={0.06}
                step={0.002}
                onChange={(v) => update((c) => (c.aircraft.dragCoefficient = v))}
              />
              <SliderRow
                label="Pitch Sensitivity"
                value={draft.aircraft.pitchSensitivity}
                min={0.8}
                max={3.2}
                step={0.05}
                onChange={(v) => update((c) => (c.aircraft.pitchSensitivity = v))}
              />
              <SliderRow
                label="Roll Sensitivity"
                value={draft.aircraft.rollSensitivity}
                min={1.0}
                max={4.5}
                step={0.05}
                onChange={(v) => update((c) => (c.aircraft.rollSensitivity = v))}
              />
              <SliderRow
                label="Yaw Sensitivity"
                value={draft.aircraft.yawSensitivity}
                min={0.4}
                max={2.4}
                step={0.05}
                onChange={(v) => update((c) => (c.aircraft.yawSensitivity = v))}
              />
              <SliderRow
                label="Rotation Damping"
                value={draft.aircraft.rotationDamping}
                min={2.0}
                max={10.0}
                step={0.25}
                onChange={(v) => update((c) => (c.aircraft.rotationDamping = v))}
              />
              <SliderRow
                label="Stall Speed"
                value={draft.aircraft.stallSpeed}
                min={15}
                max={55}
                step={1}
                suffix=" m/s"
                onChange={(v) => update((c) => (c.aircraft.stallSpeed = v))}
              />
              <SliderRow
                label="Boost Multiplier"
                value={draft.aircraft.boostMultiplier}
                min={1.2}
                max={2.5}
                step={0.05}
                suffix="×"
                onChange={(v) => update((c) => (c.aircraft.boostMultiplier = v))}
              />
              <SliderRow
                label="Starting Speed"
                value={draft.aircraft.startingSpeed}
                min={45}
                max={110}
                step={5}
                suffix=" m/s"
                onChange={(v) => update((c) => (c.aircraft.startingSpeed = v))}
              />
              <SliderRow
                label="Starting Altitude (AGL)"
                value={draft.aircraft.startingAltitude}
                min={50}
                max={400}
                step={10}
                suffix=" m"
                onChange={(v) => update((c) => (c.aircraft.startingAltitude = v))}
              />
              <SliderRow
                label="Fuel Consumption"
                value={draft.aircraft.fuelConsumption}
                min={0.1}
                max={2.0}
                step={0.05}
                onChange={(v) => update((c) => (c.aircraft.fuelConsumption = v))}
              />
              <label className="flex items-center justify-between border border-white/10 bg-[#091c2b]/75 px-3 py-2.5 cursor-pointer">
                <span className="text-xs text-[#c5e8da]">Infinite Fuel (Dev Mode)</span>
                <input
                  type="checkbox"
                  checked={draft.aircraft.infiniteFuel}
                  onChange={(e) => update((c) => (c.aircraft.infiniteFuel = e.target.checked))}
                  className="h-4 w-4 accent-[#78FFAB]"
                />
              </label>
            </div>
          )}

          {activeTab === 'CAMERA' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SliderRow
                label="Chase Distance"
                value={draft.camera.distance}
                min={12}
                max={34}
                step={1}
                suffix=" m"
                onChange={(v) => update((c) => (c.camera.distance = v))}
              />
              <SliderRow
                label="Camera Height"
                value={draft.camera.height}
                min={2}
                max={14}
                step={0.5}
                suffix=" m"
                onChange={(v) => update((c) => (c.camera.height = v))}
              />
              <SliderRow
                label="Field of View"
                value={draft.camera.fov}
                min={45}
                max={85}
                step={1}
                suffix="°"
                onChange={(v) => update((c) => (c.camera.fov = v))}
              />
              <SliderRow
                label="Camera Damping"
                value={draft.camera.damping}
                min={4}
                max={22}
                step={1}
                onChange={(v) => update((c) => (c.camera.damping = v))}
              />
              <SliderRow
                label="Pitch Follow Factor"
                value={draft.camera.pitchFollow}
                min={0.1}
                max={0.9}
                step={0.05}
                onChange={(v) => update((c) => (c.camera.pitchFollow = v))}
              />
              <SliderRow
                label="Max Camera Bank"
                value={draft.camera.bankLimitDeg}
                min={0}
                max={35}
                step={1}
                suffix="°"
                onChange={(v) => update((c) => (c.camera.bankLimitDeg = v))}
              />
            </div>
          )}

          {activeTab === 'COMBAT' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between border border-white/10 bg-[#091c2b]/75 px-3 py-2.5 cursor-pointer">
                <span className="text-xs text-[#c5e8da]">Enable Enemy Encounters</span>
                <input
                  type="checkbox"
                  checked={draft.combat.enabled}
                  onChange={(e) => update((c) => (c.combat.enabled = e.target.checked))}
                  className="h-4 w-4 accent-[#78FFAB]"
                />
              </label>
              <SliderRow
                label="Max Simultaneous Enemies"
                value={draft.combat.maxEnemies}
                min={1}
                max={12}
                step={1}
                onChange={(v) => update((c) => (c.combat.maxEnemies = v))}
              />
              <SliderRow
                label="Player Health"
                value={draft.combat.playerHealth}
                min={40}
                max={250}
                step={10}
                onChange={(v) => update((c) => (c.combat.playerHealth = v))}
              />
              <SliderRow
                label="Enemy Health"
                value={draft.combat.enemyHealth}
                min={20}
                max={200}
                step={10}
                onChange={(v) => update((c) => (c.combat.enemyHealth = v))}
              />
              <SliderRow
                label="Player Damage per Hit"
                value={draft.combat.playerDamage}
                min={5}
                max={60}
                step={5}
                onChange={(v) => update((c) => (c.combat.playerDamage = v))}
              />
              <SliderRow
                label="Enemy Damage per Hit"
                value={draft.combat.enemyDamage}
                min={2}
                max={30}
                step={2}
                onChange={(v) => update((c) => (c.combat.enemyDamage = v))}
              />
              <SliderRow
                label="Delay Between Waves"
                value={draft.combat.waveDelay}
                min={1}
                max={10}
                step={0.5}
                suffix=" s"
                onChange={(v) => update((c) => (c.combat.waveDelay = v))}
              />
              <SliderRow
                label="Arcade Projectile Speed"
                value={draft.combat.projectileSpeed}
                min={220}
                max={700}
                step={20}
                suffix=" m/s"
                onChange={(v) => update((c) => (c.combat.projectileSpeed = v))}
              />
              <SliderRow
                label="Radar Range"
                value={draft.combat.radarRange}
                min={500}
                max={3000}
                step={100}
                suffix=" m"
                onChange={(v) => update((c) => (c.combat.radarRange = v))}
              />
            </div>
          )}

          {activeTab === 'GRAPHICS' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2 font-hud">
                {(['low', 'medium', 'high', 'custom'] as GraphicsPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setDraft((prev) =>
                        preset === 'custom'
                          ? { ...prev, graphics: { ...prev.graphics, preset: 'custom' } }
                          : applyGraphicsPreset(prev, preset)
                      )
                    }
                    className={`border px-4 py-2 text-xs font-bold uppercase tracking-widest cursor-pointer ${
                      draft.graphics.preset === preset
                        ? 'border-[#78FFAB] bg-[#0d3a2c] text-[#78FFAB]'
                        : 'border-white/20 bg-[#091c2b] text-[#b4d6c8] hover:border-[#78FFAB]/50'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5 border border-white/10 bg-[#091c2b]/75 px-3 py-2.5">
                  <span className="text-xs text-[#c5e8da]">Shadow Quality</span>
                  <select
                    value={draft.graphics.shadowQuality}
                    onChange={(e) =>
                      update((c) => {
                        c.graphics.preset = 'custom';
                        c.graphics.shadowQuality = e.target.value as GameConfig['graphics']['shadowQuality'];
                      })
                    }
                    className="border border-[#78FFAB]/35 bg-[#04101a] px-2.5 py-1.5 font-hud text-xs text-white"
                  >
                    <option value="off">Off</option>
                    <option value="low">Low (512)</option>
                    <option value="medium">Medium (1024)</option>
                    <option value="high">High (2048)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 border border-white/10 bg-[#091c2b]/75 px-3 py-2.5">
                  <span className="text-xs text-[#c5e8da]">Water Quality</span>
                  <select
                    value={draft.graphics.waterQuality}
                    onChange={(e) =>
                      update((c) => {
                        c.graphics.preset = 'custom';
                        c.graphics.waterQuality = e.target.value as GameConfig['graphics']['waterQuality'];
                      })
                    }
                    className="border border-[#78FFAB]/35 bg-[#04101a] px-2.5 py-1.5 font-hud text-xs text-white"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </label>

                <SliderRow
                  label="Terrain Render Distance"
                  value={draft.graphics.renderDistance}
                  min={5000}
                  max={22000}
                  step={500}
                  suffix=" m"
                  onChange={(v) =>
                    update((c) => {
                      c.graphics.preset = 'custom';
                      c.graphics.renderDistance = v;
                    })
                  }
                />
                <SliderRow
                  label="Vegetation Distance"
                  value={draft.graphics.vegetationDistance}
                  min={800}
                  max={5000}
                  step={100}
                  suffix=" m"
                  onChange={(v) =>
                    update((c) => {
                      c.graphics.preset = 'custom';
                      c.graphics.vegetationDistance = v;
                    })
                  }
                />
                <label className="flex items-center justify-between border border-white/10 bg-[#091c2b]/75 px-3 py-2.5 cursor-pointer">
                  <span className="text-xs text-[#c5e8da]">Procedural Clouds</span>
                  <input
                    type="checkbox"
                    checked={draft.graphics.clouds}
                    onChange={(e) =>
                      update((c) => {
                        c.graphics.preset = 'custom';
                        c.graphics.clouds = e.target.checked;
                      })
                    }
                    className="h-4 w-4 accent-[#78FFAB]"
                  />
                </label>
                <label className="flex items-center justify-between border border-white/10 bg-[#091c2b]/75 px-3 py-2.5 cursor-pointer">
                  <span className="text-xs text-[#c5e8da]">Atmospheric Blue Haze (Fog)</span>
                  <input
                    type="checkbox"
                    checked={draft.graphics.fog}
                    onChange={(e) =>
                      update((c) => {
                        c.graphics.preset = 'custom';
                        c.graphics.fog = e.target.checked;
                      })
                    }
                    className="h-4 w-4 accent-[#78FFAB]"
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#78FFAB]/25 bg-[#04101a] px-4 py-3 font-hud">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleSaveConfig}
              className="flex items-center gap-1.5 border border-white/20 bg-[#091c2b] px-2.5 py-1.5 text-[11px] text-[#e6fff2] hover:border-[#78FFAB] cursor-pointer"
            >
              <Save className="h-3.5 w-3.5 text-[#78FFAB]" /> Save Config
            </button>
            <button
              type="button"
              onClick={handleLoadConfig}
              className="border border-white/20 bg-[#091c2b] px-2.5 py-1.5 text-[11px] text-[#e6fff2] hover:border-[#78FFAB] cursor-pointer"
            >
              Load Config
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="flex items-center gap-1 border border-white/20 bg-[#091c2b] px-2.5 py-1.5 text-[11px] text-[#e6fff2] hover:border-[#78FFAB] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 border border-white/20 bg-[#091c2b] px-2.5 py-1.5 text-[11px] text-[#e6fff2] hover:border-[#78FFAB] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" /> Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleReset}
              className="flex items-center gap-1 border border-white/20 bg-[#091c2b] px-2.5 py-1.5 text-[11px] text-[#FFB347] hover:border-[#FFB347] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                onChangeConfig(draft);
                await onGenerateWorld(draft, false);
                flash('World generated & cached.');
              }}
              className="border border-[#78FFAB]/60 bg-[#0a2c22] px-3 py-1.5 text-[11px] font-bold text-[#78FFAB] hover:bg-[#78FFAB]/20 cursor-pointer"
            >
              Generate World
            </button>
            <button
              type="button"
              onClick={async () => {
                onChangeConfig(draft);
                await onGenerateWorld(draft, true);
                flash('World regenerated fresh.');
              }}
              className="flex items-center gap-1 border border-[#78FFAB]/45 bg-[#091c2b] px-3 py-1.5 text-[11px] text-[#78FFAB] hover:bg-[#78FFAB]/20 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" /> Regenerate
            </button>
            <button
              type="button"
              onClick={async () => {
                onChangeConfig(draft);
                await onGenerateWorld(draft, false);
                onClose();
              }}
              className="border border-[#42D98B]/55 bg-[#091c2b] px-3 py-1.5 text-[11px] text-[#42D98B] hover:bg-[#42D98B]/20 cursor-pointer"
            >
              Preview World
            </button>
            <button
              type="button"
              onClick={() => onStartFlight(draft)}
              className="flex items-center gap-1.5 border border-[#78FFAB] bg-[#78FFAB] px-4 py-1.5 text-xs font-bold tracking-wider text-[#041812] hover:bg-[#9effc3] cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" /> START FLIGHT
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
