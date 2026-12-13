import React, { useState } from 'react';
import {
  X,
  Copy,
  ClipboardPaste,
  Check,
  Trash2,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  LightConfig,
  LightRoomSettings,
  PlacedLight,
} from '../../shared/types';
import {
  LIGHT_COLOR_PRESETS,
  LIGHT_HOTBAR_BY_KIND,
  extractLightConfig,
} from '../utils/lightPresets';
import { ScrubNumberInput } from './ScrubNumberInput';

interface SliderScrubRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  unit?: string;
  onChange: (next: number) => void;
}

const SliderScrubRow: React.FC<SliderScrubRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  decimals = 2,
  unit = '',
  onChange,
}) => {
  const sliderVal = Math.max(min, Math.min(max, value));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-zinc-400">{label}</span>
        <ScrubNumberInput
          value={value}
          unit={unit}
          min={min}
          max={max}
          step={step}
          decimals={decimals}
          className="w-24 py-0.5 px-2"
          onChange={(v) => {
            if (v !== null) onChange(v);
          }}
        />
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={sliderVal}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-sky-400"
      />
    </div>
  );
};

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, checked, onChange }) => (
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between py-1 text-xs text-zinc-300 cursor-pointer group"
  >
    <span className="text-[11px] text-zinc-400 group-hover:text-zinc-200 transition-colors">
      {label}
    </span>
    <span
      className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
        checked ? 'bg-sky-500 justify-end' : 'bg-zinc-800 justify-start'
      }`}
    >
      <span className="w-3.5 h-3.5 rounded-full bg-white shadow-sm" />
    </span>
  </button>
);

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

interface LightInspectorPanelProps {
  light: PlacedLight;
  copiedConfig: LightConfig | null;
  copiedLabel: string | null;
  onChange: (updated: PlacedLight) => void;
  onApply: () => void;
  onRevertAndClose: () => void;
  onCopyConfig: (config: LightConfig, sourceName: string) => void;
  onPasteConfig: () => void;
  onDelete: () => void;
}

export const LightInspectorPanel: React.FC<LightInspectorPanelProps> = ({
  light,
  copiedConfig,
  copiedLabel,
  onChange,
  onApply,
  onRevertAndClose,
  onCopyConfig,
  onPasteConfig,
  onDelete,
}) => {
  const [justCopied, setJustCopied] = useState(false);
  const spec = LIGHT_HOTBAR_BY_KIND[light.kind];

  const patch = (partial: Partial<PlacedLight>) => {
    onChange({ ...light, ...partial });
  };

  const handleCopy = () => {
    onCopyConfig(extractLightConfig(light), light.name);
    setJustCopied(true);
    window.setTimeout(() => setJustCopied(false), 1400);
  };

  const hasRange =
    light.kind === 'point' || light.kind === 'spot' || light.kind === 'orb';
  const hasSpotCone = light.kind === 'spot';
  const hasAreaSize = light.kind === 'area' || light.kind === 'tube';
  const hasOrbRadius = light.kind === 'orb';
  const hasEmissive =
    light.kind === 'area' || light.kind === 'tube' || light.kind === 'orb';
  const hasShadow =
    light.kind === 'point' ||
    light.kind === 'spot' ||
    light.kind === 'orb' ||
    light.kind === 'directional';
  const hasGroundColor = light.kind === 'hemisphere';
  const intensityMax =
    light.kind === 'directional' || light.kind === 'hemisphere' ? 12 : 120;
  const intensityStep =
    light.kind === 'directional' || light.kind === 'hemisphere' ? 0.1 : 0.5;

  return (
    <aside
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="absolute top-0 right-0 bottom-0 w-88 z-30 bg-zinc-900/95 backdrop-blur-md border-l border-zinc-800 flex flex-col shadow-2xl"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: light.color }}
          />
          <input
            type="text"
            value={light.name}
            onChange={(e) => patch({ name: e.target.value })}
            className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-white focus:outline-none border-b border-transparent focus:border-sky-500 pb-0.5"
          />
          <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[10px] font-medium text-zinc-300 shrink-0">
            {spec.shortLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={onRevertAndClose}
          title="Close"
          className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Copy / Paste Config Bar */}
      <div className="px-4 py-2 border-b border-zinc-800/80 flex items-center gap-2 shrink-0 bg-zinc-950/50">
        <button
          type="button"
          onClick={handleCopy}
          className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-zinc-100 text-[11px] font-medium cursor-pointer transition-colors"
        >
          {justCopied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-zinc-400" />
              Copy Config
            </>
          )}
        </button>
        <button
          type="button"
          disabled={!copiedConfig}
          onClick={onPasteConfig}
          title={
            copiedLabel ? `Apply config from ${copiedLabel}` : 'Copy a light config first'
          }
          className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-35 disabled:cursor-not-allowed border border-sky-500/30 text-sky-300 text-[11px] font-medium cursor-pointer transition-colors"
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
          Apply Copied
        </button>
      </div>

      {/* Scrollable Controls */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        {/* Enable & Fixture Toggles */}
        <div className="space-y-1">
          <ToggleRow
            label="Enabled"
            checked={light.enabled}
            onChange={(enabled) => patch({ enabled })}
          />
          <ToggleRow
            label="Show Fixture"
            checked={light.showFixture}
            onChange={(showFixture) => patch({ showFixture })}
          />
        </div>

        {/* Color */}
        <div className="space-y-2 pt-2 border-t border-zinc-800/80">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-400">
              {hasGroundColor ? 'Sky Color' : 'Color'}
            </span>
            <div className="inline-flex items-center gap-1.5">
              <input
                type="color"
                value={light.color}
                onChange={(e) => patch({ color: e.target.value })}
                className="w-6 h-6 rounded border border-zinc-700 bg-transparent cursor-pointer"
              />
              <input
                type="text"
                value={light.color}
                onChange={(e) => {
                  const v = e.target.value;
                  if (/^#[0-9a-fA-F]{0,6}$/.test(v)) patch({ color: v });
                }}
                className="w-20 bg-zinc-950 border border-zinc-800 rounded-md px-2 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-8 gap-1">
            {LIGHT_COLOR_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                title={preset.label}
                onClick={() => patch({ color: preset.hex })}
                className={`h-5 rounded border cursor-pointer transition-transform hover:scale-105 ${
                  light.color.toLowerCase() === preset.hex.toLowerCase()
                    ? 'border-white ring-1 ring-sky-400'
                    : 'border-zinc-700'
                }`}
                style={{ backgroundColor: preset.hex }}
              />
            ))}
          </div>

          {hasGroundColor && (
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-zinc-400">Ground Color</span>
              <div className="inline-flex items-center gap-1.5">
                <input
                  type="color"
                  value={light.groundColor}
                  onChange={(e) => patch({ groundColor: e.target.value })}
                  className="w-6 h-6 rounded border border-zinc-700 bg-transparent cursor-pointer"
                />
                <input
                  type="text"
                  value={light.groundColor}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (/^#[0-9a-fA-F]{0,6}$/.test(v))
                      patch({ groundColor: v });
                  }}
                  className="w-20 bg-zinc-950 border border-zinc-800 rounded-md px-2 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* Emission & Falloff */}
        <div className="space-y-3 pt-2 border-t border-zinc-800/80">
          <SliderScrubRow
            label="Intensity"
            value={light.intensity}
            min={0}
            max={intensityMax}
            step={intensityStep}
            decimals={2}
            onChange={(intensity) => patch({ intensity })}
          />

          {hasRange && (
            <>
              <SliderScrubRow
                label="Range"
                value={light.distance}
                min={0}
                max={40}
                step={0.5}
                decimals={1}
                unit="m"
                onChange={(distance) => patch({ distance })}
              />
              <SliderScrubRow
                label="Decay"
                value={light.decay}
                min={0}
                max={4}
                step={0.1}
                decimals={2}
                onChange={(decay) => patch({ decay })}
              />
            </>
          )}

          {hasSpotCone && (
            <>
              <SliderScrubRow
                label="Cone Angle"
                value={light.angle}
                min={4}
                max={85}
                step={1}
                decimals={0}
                unit="°"
                onChange={(angle) => patch({ angle })}
              />
              <SliderScrubRow
                label="Penumbra"
                value={light.penumbra}
                min={0}
                max={1}
                step={0.02}
                decimals={2}
                onChange={(penumbra) => patch({ penumbra })}
              />
            </>
          )}

          {hasAreaSize && (
            <>
              <SliderScrubRow
                label={light.kind === 'tube' ? 'Length' : 'Width'}
                value={light.width}
                min={0.2}
                max={8}
                step={0.1}
                decimals={2}
                unit="m"
                onChange={(width) => patch({ width })}
              />
              <SliderScrubRow
                label={light.kind === 'tube' ? 'Diameter' : 'Height'}
                value={light.height}
                min={0.05}
                max={6}
                step={0.05}
                decimals={2}
                unit="m"
                onChange={(height) => patch({ height })}
              />
            </>
          )}

          {hasOrbRadius && (
            <SliderScrubRow
              label="Orb Radius"
              value={light.radius}
              min={0.06}
              max={1.5}
              step={0.02}
              decimals={2}
              unit="m"
              onChange={(radius) => patch({ radius })}
            />
          )}

          {hasEmissive && (
            <SliderScrubRow
              label="Emissive Glow"
              value={light.emissiveIntensity}
              min={0}
              max={10}
              step={0.1}
              decimals={1}
              onChange={(emissiveIntensity) => patch({ emissiveIntensity })}
            />
          )}
        </div>

        {/* Shadows */}
        {hasShadow && (
          <div className="space-y-3 pt-2 border-t border-zinc-800/80">
            <ToggleRow
              label="Cast Shadows"
              checked={light.castShadow}
              onChange={(castShadow) => patch({ castShadow })}
            />
            {light.castShadow && (
              <>
                <SliderScrubRow
                  label="Shadow Softness"
                  value={light.shadowRadius}
                  min={0}
                  max={10}
                  step={0.25}
                  decimals={2}
                  onChange={(shadowRadius) => patch({ shadowRadius })}
                />
                <SliderScrubRow
                  label="Shadow Bias"
                  value={light.shadowBias}
                  min={-0.005}
                  max={0.002}
                  step={0.0001}
                  decimals={4}
                  onChange={(shadowBias) => patch({ shadowBias })}
                />
              </>
            )}
          </div>
        )}

        {/* Transform */}
        <div className="space-y-2.5 pt-2 border-t border-zinc-800/80">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Position
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
              <div key={axis} className="space-y-1">
                <span className="text-[10px] text-zinc-500 font-mono">
                  {axis}
                </span>
                <ScrubNumberInput
                  value={light.position[idx]}
                  unit="m"
                  min={idx === 1 ? 0.1 : -60}
                  max={idx === 1 ? 30 : 60}
                  step={0.1}
                  decimals={2}
                  className="w-full py-1 px-2"
                  onChange={(v) => {
                    if (v === null) return;
                    const pos: [number, number, number] = [...light.position];
                    pos[idx] = v;
                    patch({ position: pos });
                  }}
                />
              </div>
            ))}
          </div>

          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 pt-1">
            Rotation
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['Pitch', 'Yaw', 'Roll'] as const).map((axis, idx) => (
              <div key={axis} className="space-y-1">
                <span className="text-[10px] text-zinc-500 font-mono">
                  {axis}
                </span>
                <ScrubNumberInput
                  value={light.rotation[idx] * RAD_TO_DEG}
                  unit="°"
                  min={-360}
                  max={360}
                  step={1}
                  decimals={0}
                  className="w-full py-1 px-2"
                  onChange={(v) => {
                    if (v === null) return;
                    const rot: [number, number, number] = [...light.rotation];
                    rot[idx] = v * DEG_TO_RAD;
                    patch({ rotation: rot });
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="px-4 py-3 border-t border-zinc-800 flex items-center justify-between gap-2 shrink-0 bg-zinc-950/60">
        <button
          type="button"
          onClick={onDelete}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-medium cursor-pointer transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRevertAndClose}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium cursor-pointer transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onApply}
            className="px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-semibold cursor-pointer transition-colors"
          >
            Apply
          </button>
        </div>
      </div>
    </aside>
  );
};

interface RoomSettingsPanelProps {
  room: LightRoomSettings;
  hasLevelBackdrop: boolean;
  onChange: (next: LightRoomSettings) => void;
  onClose: () => void;
}

const BACKDROP_PRESETS = [
  { label: 'Dark Matte', hex: '#2a2a2e' },
  { label: 'Mid Neutral', hex: '#7a7a7e' },
  { label: 'Studio Gray', hex: '#9a9a9e' },
  { label: 'Bright Cyclorama', hex: '#d4d4d8' },
];

export const RoomSettingsPanel: React.FC<RoomSettingsPanelProps> = ({
  room,
  hasLevelBackdrop,
  onChange,
  onClose,
}) => {
  const patch = (partial: Partial<LightRoomSettings>) =>
    onChange({ ...room, ...partial });

  return (
    <aside
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="absolute top-14 right-4 w-76 z-30 bg-zinc-900/95 backdrop-blur-md border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden"
    >
      <div className="px-4 py-2.5 border-b border-zinc-800 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
          <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
          Studio Room
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-4 space-y-3.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-400">Backdrop Tone</span>
            <input
              type="color"
              value={room.backdropColor}
              onChange={(e) => patch({ backdropColor: e.target.value })}
              className="w-6 h-6 rounded border border-zinc-700 bg-transparent cursor-pointer"
            />
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {BACKDROP_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                title={p.label}
                onClick={() => patch({ backdropColor: p.hex })}
                className={`h-5 rounded border cursor-pointer ${
                  room.backdropColor.toLowerCase() === p.hex.toLowerCase()
                    ? 'border-sky-400 ring-1 ring-sky-400'
                    : 'border-zinc-700'
                }`}
                style={{ backgroundColor: p.hex }}
              />
            ))}
          </div>
        </div>

        <SliderScrubRow
          label="Ambient Fill"
          value={room.ambientIntensity}
          min={0}
          max={1.5}
          step={0.02}
          decimals={2}
          onChange={(ambientIntensity) => patch({ ambientIntensity })}
        />

        <SliderScrubRow
          label="Exposure"
          value={room.exposure}
          min={0.2}
          max={2.5}
          step={0.05}
          decimals={2}
          onChange={(exposure) => patch({ exposure })}
        />

        {hasLevelBackdrop && (
          <ToggleRow
            label="Neutral Ceiling"
            checked={room.showCeiling !== false}
            onChange={(showCeiling) => patch({ showCeiling })}
          />
        )}

        <ToggleRow
          label="Look-Dev Reference Props"
          checked={room.showReferenceProps}
          onChange={(showReferenceProps) => patch({ showReferenceProps })}
        />
      </div>
    </aside>
  );
};
