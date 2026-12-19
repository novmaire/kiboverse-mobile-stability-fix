import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Sun } from 'lucide-react';
import type {
  KiboverseEpisodeRecord,
  LightingMoodProfileId,
  PreviewQualitySpec,
  PreviewRenderScaleOption,
  PreviewShadowQualityOption,
  ShotLightingSpec3D,
  StoryboardSceneSkeleton,
  StoryboardShotSkeleton,
  WorldLocationDef,
} from '../types/productionLayout';
import {
  DEFAULT_PREVIEW_QUALITY,
  KIBOVERSE_VISUAL_PRESET_LABEL,
  LIGHTING_MOOD_PROFILES,
  LIGHTING_MOOD_PROFILE_LIST,
  VISUAL_PARAM_RANGES,
  resolveEffectiveVisualState,
  sanitizePreviewQuality,
  type VisualEditScope,
} from '../studio/visualPresetEngine';
import type { ProductionSceneStatus } from './ProductionSceneViewport';

export interface VisualSettingsPanelProps {
  episode: KiboverseEpisodeRecord | null;
  activeScene: StoryboardSceneSkeleton | null;
  activeShot: StoryboardShotSkeleton | null;
  activeLocation: WorldLocationDef | null;
  playheadSec: number;
  sceneStatus: ProductionSceneStatus | null;
  onPatchLighting: (scope: VisualEditScope, patch: Partial<ShotLightingSpec3D>) => void;
  onChangePreviewQuality: (next: PreviewQualitySpec) => void;
  onResetVisualScope: (scope: VisualEditScope) => void;
}

interface SliderControlProps {
  label: string;
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  overridden?: boolean;
  suffix?: string;
  decimals?: number;
  disabled?: boolean;
  onChange: (nextVal: number) => void;
}

function VisualSlider({
  label,
  ariaLabel,
  value,
  min,
  max,
  step,
  overridden,
  suffix = '',
  decimals = 2,
  disabled,
  onChange,
}: SliderControlProps) {
  const safeVal = Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : min;
  return (
    <label className="block min-w-0">
      <div className="flex items-center justify-between gap-1 text-[10px] mb-1">
        <span className={`truncate ${overridden ? 'text-[#E5B454] font-medium' : 'text-[#A8A6A0]'}`}>
          {label}
          {overridden ? ' •' : ''}
        </span>
        <span className="font-mono text-[#F4F3EF] shrink-0">
          {decimals === 0 ? Math.round(safeVal) : safeVal.toFixed(decimals)}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        value={safeVal}
        disabled={disabled}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
        className="w-full h-1.5 rounded-lg appearance-none bg-[#26262E] accent-[#E5B454] cursor-pointer disabled:opacity-40"
      />
    </label>
  );
}

const ANCHOR_LABELS: Record<'window' | 'light_anchor' | 'explicit' | 'floorplan', string> = {
  window: 'Jendela denah (cm)',
  light_anchor: 'Titik lampu denah (cm)',
  explicit: 'Koordinat eksplisit (cm)',
  floorplan: 'Orientasi denah (cm)',
};

export function VisualSettingsPanel({
  episode,
  activeScene,
  activeShot,
  activeLocation,
  playheadSec,
  sceneStatus,
  onPatchLighting,
  onChangePreviewQuality,
  onResetVisualScope,
}: VisualSettingsPanelProps) {
  // Always collapsed by default so the 9:16 mobile stage stays immediately visible
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<VisualEditScope>('episode');

  // Keep selected scope valid when switching to an empty episode/scene
  useEffect(() => {
    if (scope === 'shot' && !activeShot) {
      setScope(activeScene ? 'scene' : 'episode');
    } else if (scope === 'scene' && !activeScene) {
      setScope('episode');
    }
  }, [scope, activeScene, activeShot]);

  const previewQuality = useMemo(
    () => sanitizePreviewQuality(episode?.visualSpec?.previewQuality ?? DEFAULT_PREVIEW_QUALITY),
    [episode?.visualSpec?.previewQuality]
  );

  const evaluated = useMemo(
    () =>
      resolveEffectiveVisualState({
        episode,
        scene: activeScene,
        shot: activeShot,
        location: activeLocation,
        timeSec: playheadSec,
        previewQualityOverride: previewQuality,
      }),
    [episode, activeScene, activeShot, activeLocation, playheadSec, previewQuality]
  );

  const scopeSpec: ShotLightingSpec3D | undefined = useMemo(() => {
    if (scope === 'shot') return activeShot?.lightingSpec;
    if (scope === 'scene') return activeScene?.lightingSpec;
    return episode?.visualSpec?.lighting;
  }, [scope, activeShot, activeScene, episode]);

  const activeProfileDef = LIGHTING_MOOD_PROFILES[evaluated.profileId];
  const caps = sceneStatus?.visualCapabilities ?? null;
  const perf = sceneStatus?.visualPerf ?? null;
  const controlsDisabled = !episode || (scope === 'scene' && !activeScene) || (scope === 'shot' && !activeShot);

  const statusBadgeText = caps
    ? caps.isFallback
      ? `Fallback · ${caps.effectiveShadowSize > 0 ? caps.effectiveShadowSize : 'No Shd'}`
      : `HD · ${caps.effectiveShadowSize > 0 ? caps.effectiveShadowSize : 'Off'}`
    : evaluated.profileShortLabel;

  const statusBadgeColor = caps
    ? caps.isFallback
      ? 'text-[#F2BA59]'
      : 'text-[#4ADE80]'
    : 'text-[#E5B454]';

  const scopeTargetLabel =
    scope === 'shot' && activeShot
      ? `Shot: ${activeShot.title}`
      : scope === 'scene' && activeScene
      ? `Adegan: ${activeScene.title}`
      : episode
      ? `Episode: ${episode.title}`
      : 'Belum ada episode aktif';

  const handleRenderScaleChange = (raw: string) => {
    let nextScale: PreviewRenderScaleOption = 'auto';
    if (raw === '1') nextScale = 1;
    else if (raw === '0.75') nextScale = 0.75;
    else if (raw === '0.5') nextScale = 0.5;
    onChangePreviewQuality({ ...previewQuality, renderScale: nextScale });
  };

  const handleShadowQualityChange = (raw: string) => {
    const allowed: PreviewShadowQualityOption[] = ['auto', '4096', '2048', '1024', 'off'];
    const nextShadow = allowed.includes(raw as PreviewShadowQualityOption)
      ? (raw as PreviewShadowQualityOption)
      : 'auto';
    onChangePreviewQuality({ ...previewQuality, shadowQuality: nextShadow });
  };

  return (
    <div
      data-visual-settings-panel="true"
      className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden min-w-0"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#1A1A22] transition-colors cursor-pointer min-w-0"
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Sun className="w-4 h-4 text-[#E5B454] shrink-0" aria-hidden="true" />
          <span className="text-xs sm:text-sm font-semibold text-[#F8F7F4] truncate">
            Pengaturan Visual
          </span>
        </span>
        <span className="inline-flex items-center gap-2 shrink-0">
          <span className={`font-mono text-[10px] sm:text-[11px] ${statusBadgeColor}`}>
            {statusBadgeText}
          </span>
          {open ? (
            <ChevronUp className="w-4 h-4 text-[#8C8B86]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#8C8B86]" />
          )}
        </span>
      </button>

      {open && (
        <div className="px-3 pb-3 pt-1 border-t border-[#26262E] space-y-3 text-xs min-w-0">
          {/* Permanent preset header */}
          <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] px-2.5 py-2 space-y-1 min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-semibold text-[#E5B454] truncate">
                {KIBOVERSE_VISUAL_PRESET_LABEL}
              </span>
              <span className="font-mono text-[10px] text-[#8C8B86] shrink-0">v{evaluated.presetVersion}</span>
            </div>
            <p className="text-[10px] text-[#8C8B86] leading-snug">
              ACES Filmic (1×) · sRGB · Bloom &amp; Motion Blur OFF · Jangkar: {ANCHOR_LABELS[evaluated.keyAnchoredTo]}
            </p>
            {evaluated.activeCueId && (
              <p className="text-[10px] font-mono text-[#F2BA59]">
                Cue lighting aktif: {evaluated.activeCueId}
              </p>
            )}
          </div>

          {/* Scope selector */}
          <div className="space-y-1.5 min-w-0">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'episode', label: 'Episode', disabled: !episode, hasOverride: evaluated.hasEpisodeOverride },
                  { id: 'scene', label: 'Adegan', disabled: !activeScene, hasOverride: evaluated.hasSceneOverride },
                  { id: 'shot', label: 'Shot', disabled: !activeShot, hasOverride: evaluated.hasShotOverride },
                ] as const
              ).map((item) => {
                const active = scope === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-visual-scope={item.id}
                    disabled={item.disabled}
                    onClick={() => setScope(item.id)}
                    className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-w-0 ${
                      active
                        ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454] font-semibold'
                        : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E] hover:border-[#3E3E4A]'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {item.hasOverride && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          active ? 'bg-[#0B0B0D]' : 'bg-[#E5B454]'
                        }`}
                        aria-label="Memiliki override"
                      />
                    )}
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-[#8C8B86] truncate">{scopeTargetLabel}</p>
          </div>

          {/* Mood profile selector */}
          <div className="space-y-1 min-w-0">
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <label htmlFor="visual-mood-profile" className="text-[#A8A6A0] font-medium">
                Profil Suasana
              </label>
              <span className="font-mono text-[#E5B454] truncate">
                Aktif: {evaluated.profileLabel}
              </span>
            </div>
            <select
              id="visual-mood-profile"
              aria-label="Profil suasana visual"
              disabled={controlsDisabled}
              value={scopeSpec?.profileId ?? 'auto'}
              onChange={(e) => {
                const val = e.target.value as LightingMoodProfileId;
                onPatchLighting(scope, {
                  profileId: val === 'auto' ? undefined : val,
                });
              }}
              className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[11px] text-[#F4F3EF] disabled:opacity-40"
            >
              <option value="auto">
                {scope === 'episode'
                  ? 'Otomatis (Ikuti Lokasi & Cerita)'
                  : 'Ikuti Induk / Otomatis'}
              </option>
              {LIGHTING_MOOD_PROFILE_LIST.map((prof) => (
                <option key={prof.id} value={prof.id}>
                  {prof.label}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-[#8C8B86] leading-snug">
              {activeProfileDef.description}
            </p>
          </div>

          {/* Lighting & subtle linear PBR grading sliders */}
          <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] p-2.5 space-y-2.5 min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[#A8A6A0]">
              Cahaya &amp; Warna (Denah · cm)
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
              <VisualSlider
                label="Exposure"
                ariaLabel="Exposure visual"
                value={evaluated.raw.exposure}
                min={VISUAL_PARAM_RANGES.exposure.min}
                max={VISUAL_PARAM_RANGES.exposure.max}
                step={VISUAL_PARAM_RANGES.exposure.step}
                overridden={scopeSpec?.exposure !== undefined}
                disabled={controlsDisabled}
                onChange={(v) => onPatchLighting(scope, { exposure: v })}
              />
              <VisualSlider
                label="Key Light"
                ariaLabel="Key light visual"
                value={evaluated.raw.keyIntensity}
                min={VISUAL_PARAM_RANGES.keyIntensity.min}
                max={VISUAL_PARAM_RANGES.keyIntensity.max}
                step={VISUAL_PARAM_RANGES.keyIntensity.step}
                overridden={scopeSpec?.keyIntensity !== undefined}
                disabled={controlsDisabled}
                onChange={(v) => onPatchLighting(scope, { keyIntensity: v })}
              />
              <VisualSlider
                label="Fill Light"
                ariaLabel="Fill light visual"
                value={evaluated.raw.fillIntensity}
                min={VISUAL_PARAM_RANGES.fillIntensity.min}
                max={VISUAL_PARAM_RANGES.fillIntensity.max}
                step={VISUAL_PARAM_RANGES.fillIntensity.step}
                overridden={scopeSpec?.fillIntensity !== undefined}
                disabled={controlsDisabled}
                onChange={(v) => onPatchLighting(scope, { fillIntensity: v })}
              />
              <VisualSlider
                label="Hemisphere"
                ariaLabel="Hemisphere light visual"
                value={evaluated.raw.hemiIntensity}
                min={VISUAL_PARAM_RANGES.hemiIntensity.min}
                max={VISUAL_PARAM_RANGES.hemiIntensity.max}
                step={VISUAL_PARAM_RANGES.hemiIntensity.step}
                overridden={scopeSpec?.hemiIntensity !== undefined}
                disabled={controlsDisabled}
                onChange={(v) => onPatchLighting(scope, { hemiIntensity: v })}
              />
              <VisualSlider
                label="Ambient"
                ariaLabel="Ambient light visual"
                value={evaluated.raw.ambientIntensity}
                min={VISUAL_PARAM_RANGES.ambientIntensity.min}
                max={VISUAL_PARAM_RANGES.ambientIntensity.max}
                step={VISUAL_PARAM_RANGES.ambientIntensity.step}
                overridden={scopeSpec?.ambientIntensity !== undefined}
                disabled={controlsDisabled}
                onChange={(v) => onPatchLighting(scope, { ambientIntensity: v })}
              />
              <VisualSlider
                label="Intensitas AO"
                ariaLabel="Intensitas AO visual"
                value={evaluated.raw.aoIntensity}
                min={VISUAL_PARAM_RANGES.aoIntensity.min}
                max={VISUAL_PARAM_RANGES.aoIntensity.max}
                step={VISUAL_PARAM_RANGES.aoIntensity.step}
                overridden={scopeSpec?.aoIntensity !== undefined}
                disabled={controlsDisabled}
                onChange={(v) => onPatchLighting(scope, { aoIntensity: v })}
              />
              <VisualSlider
                label="Arah Key"
                ariaLabel="Arah key visual"
                value={evaluated.raw.keyAzimuthDeg}
                min={VISUAL_PARAM_RANGES.keyAzimuthDeg.min}
                max={VISUAL_PARAM_RANGES.keyAzimuthDeg.max}
                step={VISUAL_PARAM_RANGES.keyAzimuthDeg.step}
                overridden={scopeSpec?.keyAzimuthDeg !== undefined}
                decimals={0}
                suffix="°"
                disabled={controlsDisabled}
                onChange={(v) => onPatchLighting(scope, { keyAzimuthDeg: v })}
              />
              <VisualSlider
                label="Elevasi Key"
                ariaLabel="Elevasi key visual"
                value={evaluated.raw.keyElevationDeg}
                min={VISUAL_PARAM_RANGES.keyElevationDeg.min}
                max={VISUAL_PARAM_RANGES.keyElevationDeg.max}
                step={VISUAL_PARAM_RANGES.keyElevationDeg.step}
                overridden={scopeSpec?.keyElevationDeg !== undefined}
                decimals={0}
                suffix="°"
                disabled={controlsDisabled}
                onChange={(v) => onPatchLighting(scope, { keyElevationDeg: v })}
              />
              <VisualSlider
                label="Kontras"
                ariaLabel="Kontras visual"
                value={evaluated.raw.contrast}
                min={VISUAL_PARAM_RANGES.contrast.min}
                max={VISUAL_PARAM_RANGES.contrast.max}
                step={VISUAL_PARAM_RANGES.contrast.step}
                overridden={scopeSpec?.contrast !== undefined}
                disabled={controlsDisabled}
                onChange={(v) => onPatchLighting(scope, { contrast: v })}
              />
              <VisualSlider
                label="Saturasi"
                ariaLabel="Saturasi visual"
                value={evaluated.raw.saturation}
                min={VISUAL_PARAM_RANGES.saturation.min}
                max={VISUAL_PARAM_RANGES.saturation.max}
                step={VISUAL_PARAM_RANGES.saturation.step}
                overridden={scopeSpec?.saturation !== undefined}
                disabled={controlsDisabled}
                onChange={(v) => onPatchLighting(scope, { saturation: v })}
              />
            </div>

            {/* Key color & shadow/practical lamp toggles */}
            <div className="grid grid-cols-3 gap-2 pt-1 border-t border-[#1D1D25]">
              <label className="block min-w-0">
                <span className="block text-[10px] text-[#A8A6A0] mb-1 truncate">Warna Key</span>
                <div className="flex items-center gap-1.5 min-h-[32px] px-1.5 rounded border border-[#26262E] bg-[#131318]">
                  <input
                    type="color"
                    aria-label="Warna key visual"
                    disabled={controlsDisabled}
                    value={evaluated.raw.keyColorHex}
                    onChange={(e) => onPatchLighting(scope, { keyColorHex: e.target.value.toUpperCase() })}
                    className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer shrink-0 disabled:opacity-40"
                  />
                  <span className="font-mono text-[9px] text-[#F4F3EF] truncate">
                    {evaluated.raw.keyColorHex}
                  </span>
                </div>
              </label>

              <div className="min-w-0">
                <span className="block text-[10px] text-[#A8A6A0] mb-1 truncate">Bayangan</span>
                <button
                  type="button"
                  aria-label="Toggle bayangan visual"
                  disabled={controlsDisabled}
                  onClick={() => onPatchLighting(scope, { shadows: !evaluated.raw.shadows })}
                  className={`w-full min-h-[32px] px-1.5 rounded border text-[10px] font-semibold cursor-pointer disabled:opacity-40 truncate ${
                    evaluated.raw.shadows
                      ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                      : 'bg-[#131318] text-[#8C8B86] border-[#26262E]'
                  }`}
                >
                  {evaluated.raw.shadows ? 'Aktif' : 'Nonaktif'}
                </button>
              </div>

              <div className="min-w-0">
                <span className="block text-[10px] text-[#A8A6A0] mb-1 truncate">Lampu Praktis</span>
                <button
                  type="button"
                  aria-label="Toggle lampu praktis visual"
                  disabled={controlsDisabled}
                  onClick={() =>
                    onPatchLighting(scope, {
                      lampEnabled: !evaluated.raw.lampEnabled,
                      ...(!evaluated.raw.lampEnabled && evaluated.raw.lampIntensity <= 0.05
                        ? { lampIntensity: 1.6 }
                        : {}),
                    })
                  }
                  className={`w-full min-h-[32px] px-1.5 rounded border text-[10px] font-semibold cursor-pointer disabled:opacity-40 truncate ${
                    evaluated.raw.lampEnabled
                      ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                      : 'bg-[#131318] text-[#8C8B86] border-[#26262E]'
                  }`}
                >
                  {evaluated.raw.lampEnabled ? 'Nyala' : 'Mati'}
                </button>
              </div>
            </div>

            {evaluated.raw.lampEnabled && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <VisualSlider
                  label="Intensitas Lampu"
                  ariaLabel="Intensitas lampu visual"
                  value={evaluated.raw.lampIntensity}
                  min={VISUAL_PARAM_RANGES.lampIntensity.min}
                  max={VISUAL_PARAM_RANGES.lampIntensity.max}
                  step={VISUAL_PARAM_RANGES.lampIntensity.step}
                  overridden={scopeSpec?.lampIntensity !== undefined}
                  disabled={controlsDisabled}
                  onChange={(v) => onPatchLighting(scope, { lampIntensity: v })}
                />
                <label className="block min-w-0">
                  <span className="block text-[10px] text-[#A8A6A0] mb-1 truncate">Warna Lampu</span>
                  <div className="flex items-center gap-1.5 min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#131318]">
                    <input
                      type="color"
                      aria-label="Warna lampu visual"
                      disabled={controlsDisabled}
                      value={evaluated.raw.lampColorHex}
                      onChange={(e) => onPatchLighting(scope, { lampColorHex: e.target.value.toUpperCase() })}
                      className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer shrink-0 disabled:opacity-40"
                    />
                    <span className="font-mono text-[10px] text-[#F4F3EF] truncate">
                      {evaluated.raw.lampColorHex}
                    </span>
                  </div>
                </label>
              </div>
            )}
          </div>

          {/* Preview Quality & Honest Actual Status */}
          <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] p-2.5 space-y-2 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#A8A6A0]">
                Kualitas Preview
              </span>
              <span className="font-mono text-[9px] text-[#8C8B86] text-right">
                Master 1080×1920 · 30 FPS
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block min-w-0">
                <span className="block text-[10px] text-[#A8A6A0] mb-1">Render Scale</span>
                <select
                  aria-label="Render scale preview"
                  disabled={!episode}
                  value={String(previewQuality.renderScale)}
                  onChange={(e) => handleRenderScaleChange(e.target.value)}
                  className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] text-[11px] text-[#F4F3EF] disabled:opacity-40"
                >
                  <option value="auto">Otomatis</option>
                  <option value="1">100% (Tinggi)</option>
                  <option value="0.75">75% (Seimbang)</option>
                  <option value="0.5">50% (Ringan)</option>
                </select>
              </label>

              <label className="block min-w-0">
                <span className="block text-[10px] text-[#A8A6A0] mb-1">Shadow Map</span>
                <select
                  aria-label="Kualitas shadow map"
                  disabled={!episode}
                  value={previewQuality.shadowQuality}
                  onChange={(e) => handleShadowQualityChange(e.target.value)}
                  className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] text-[11px] text-[#F4F3EF] disabled:opacity-40"
                >
                  <option value="auto">Otomatis</option>
                  <option value="4096" disabled={Boolean(caps && !caps.supports4096Shadow)}>
                    4096 px{caps && !caps.supports4096Shadow ? ' (N/A)' : ''}
                  </option>
                  <option value="2048">2048 px (Default)</option>
                  <option value="1024">1024 px</option>
                  <option value="off">Nonaktif</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-label="Toggle contact shadow dan AO"
                disabled={!episode}
                onClick={() =>
                  onChangePreviewQuality({
                    ...previewQuality,
                    contactShadowAo: !previewQuality.contactShadowAo,
                  })
                }
                className={`min-h-[32px] px-2 rounded border text-[10px] font-semibold cursor-pointer disabled:opacity-40 truncate ${
                  previewQuality.contactShadowAo
                    ? 'bg-[#1D1D25] text-[#4ADE80] border-[#4ADE80]/40'
                    : 'bg-[#131318] text-[#8C8B86] border-[#26262E]'
                }`}
              >
                Contact/AO: {previewQuality.contactShadowAo ? 'ON' : 'OFF'}
              </button>

              <button
                type="button"
                aria-label="Toggle DOF opsional"
                disabled={!episode}
                onClick={() =>
                  onChangePreviewQuality({
                    ...previewQuality,
                    dofEnabled: !previewQuality.dofEnabled,
                  })
                }
                className={`min-h-[32px] px-2 rounded border text-[10px] font-semibold cursor-pointer disabled:opacity-40 truncate ${
                  previewQuality.dofEnabled
                    ? 'bg-[#1D1D25] text-[#F2BA59] border-[#F2BA59]/40'
                    : 'bg-[#131318] text-[#8C8B86] border-[#26262E]'
                }`}
              >
                DOF (Opsional): {previewQuality.dofEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {(previewQuality.dofEnabled || evaluated.raw.dofEnabled) && (
              <p className="text-[10px] text-[#F2BA59] leading-snug">
                DOF tersimpan di kontrak; nonaktif pada preview single-pass (tidak memakai blur CSS palsu).
              </p>
            )}

            {/* Honest actual device capabilities */}
            <div className="rounded border border-[#1D1D25] bg-[#131318] px-2.5 py-2 space-y-1 text-[10px] font-mono min-w-0">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="text-[#8C8B86] truncate">
                  {caps ? caps.rendererName : 'Menunggu viewport 3D...'}
                </span>
                {caps?.isSoftwareGl && (
                  <span className="text-[#F2BA59] shrink-0">SW GL</span>
                )}
              </div>
              {caps && (
                <div className="text-[#D4D2CC] leading-relaxed break-words">
                  Scale {Math.round(caps.effectiveRenderScale * 100)}% (DPR {caps.effectivePixelRatio}×) ·
                  Shadow {caps.effectiveShadowSize > 0 ? `${caps.effectiveShadowSize} px` : 'Off'} ·
                  AA {caps.effectiveAntialias ? 'ON' : 'OFF'} ·
                  AO {caps.effectiveAoMode === 'lightweight_strips' ? 'ON' : 'OFF'} ·
                  Aniso {caps.effectiveAnisotropy}×
                  {perf && perf.lastFrameMs > 0
                    ? ` · ${perf.lastFrameMs} ms (avg ${perf.avgFrameMs} ms)`
                    : ''}
                </div>
              )}
              {perf && (perf.geometries > 0 || perf.textures > 0) && (
                <div className="text-[#8C8B86]">
                  Memori GPU: {perf.geometries} geo · {perf.textures} tex
                </div>
              )}
              {caps && caps.fallbackReasons.length > 0 && (
                <ul className="space-y-0.5 text-[#F2BA59] font-sans text-[10px] leading-snug pt-0.5">
                  {caps.fallbackReasons.map((reason, idx) => (
                    <li key={idx}>• {reason}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Footer: autosave note + Reset Visual */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[10px] text-[#8C8B86] leading-tight min-w-0 truncate">
              Tersimpan otomatis · kamera &amp; waktu tetap
            </span>
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={() => onResetVisualScope(scope)}
              className="min-h-[34px] px-2.5 rounded-lg border border-[#3A3122] bg-[#1A1610] hover:bg-[#241E15] text-[#E5B454] text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Visual</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
