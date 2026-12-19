import * as THREE from 'three';
import type {
  ConcreteLightingMoodProfileId,
  KiboverseEpisodeRecord,
  LightKind3D,
  LightingCue3D,
  LightingMoodProfileId,
  PreviewQualitySpec,
  PreviewRenderScaleOption,
  PreviewShadowQualityOption,
  ShotLightingSpec3D,
  StoryboardSceneSkeleton,
  StoryboardShotSkeleton,
  Vec3Cm,
  VisualPresetId,
  VisualProductionConfig,
  WorldLocationDef,
  WorldOpeningDef,
} from '../types/productionLayout';
import { applyWorldEasing, clampNum, isFiniteNum, lerpNum, sanitizeHexColor } from './worldEngine';

export const KIBOVERSE_VISUAL_PRESET_ID: VisualPresetId = 'kiboverse_cinematic_natural_hd_v1';
export const KIBOVERSE_VISUAL_PRESET_VERSION = 1;
export const KIBOVERSE_VISUAL_PRESET_LABEL = 'Kiboverse Cinematic Natural HD V1';

export type VisualEditScope = 'episode' | 'scene' | 'shot';

/**
 * Exact safe finite numeric ranges shared by sanitizer, preset evaluator, and UI sliders.
 */
export const VISUAL_PARAM_RANGES = {
  exposure: { min: 0.45, max: 1.75, step: 0.02 },
  ambientIntensity: { min: 0.0, max: 1.0, step: 0.02 },
  hemiIntensity: { min: 0.0, max: 1.6, step: 0.02 },
  keyIntensity: { min: 0.0, max: 3.0, step: 0.05 },
  fillIntensity: { min: 0.0, max: 1.5, step: 0.02 },
  rimIntensity: { min: 0.0, max: 1.2, step: 0.02 },
  envIntensity: { min: 0.0, max: 1.0, step: 0.02 },
  keyAzimuthDeg: { min: -180, max: 180, step: 1 },
  keyElevationDeg: { min: 8, max: 85, step: 1 },
  lampIntensity: { min: 0.0, max: 4.0, step: 0.05 },
  lampDistanceCm: { min: 80, max: 2000, step: 10 },
  aoIntensity: { min: 0.0, max: 1.0, step: 0.05 },
  shadowRadius: { min: 0.0, max: 6.0, step: 0.25 },
  contrast: { min: 0.85, max: 1.18, step: 0.01 },
  saturation: { min: 0.75, max: 1.25, step: 0.01 },
} as const;

/**
 * Base PDF P2.5 starting values for Kiboverse Cinematic Natural HD V1.
 * Individual mood profiles derive from and calibrate around these exact starting numbers.
 */
export const NATURAL_HD_V1_BASE = {
  presetId: KIBOVERSE_VISUAL_PRESET_ID,
  presetVersion: KIBOVERSE_VISUAL_PRESET_VERSION,
  toneMapping: 'aces_filmic' as const,
  exposure: 1.0,
  ambientIntensity: 0.3,
  hemiIntensity: 0.5,
  keyIntensity: 1.5,
  fillIntensity: 0.25,
  rimIntensity: 0.16,
  envIntensity: 0.3,
  shadowMapDefault: 2048 as const,
  shadowMapHigh: 4096 as const,
  contactShadow: true,
  aoEnabled: true,
  aoIntensity: 0.55,
  antialias: true,
  bloom: false as const,
  motionBlur: false as const,
  dofEnabled: false,
  renderScale: 1.0 as const,
  masterWidth: 1080 as const,
  masterHeight: 1920 as const,
  masterFps: 30 as const,
  contrast: 1.0,
  saturation: 1.0,
  shadowRadius: 2.0,
};

export interface LightingMoodProfileDefinition {
  id: ConcreteLightingMoodProfileId;
  label: string;
  shortLabel: string;
  description: string;
  exposure: number;
  ambientIntensity: number;
  ambientColorHex: string;
  hemiIntensity: number;
  hemiSkyColorHex: string;
  hemiGroundColorHex: string;
  keyIntensity: number;
  keyColorHex: string;
  keyAzimuthDeg: number;
  keyElevationDeg: number;
  fillIntensity: number;
  fillColorHex: string;
  rimIntensity: number;
  rimColorHex: string;
  envIntensity: number;
  lampEnabled: boolean;
  /** Logical 0..4 multiplier converted to physical PointLight candela inside the viewport */
  lampIntensity: number;
  lampColorHex: string;
  lampDistanceCm: number;
  skyHex: string;
  fogHex: string;
  fogNearCm: number;
  fogFarCm: number;
  windowSkyHex: string;
  windowGlowIntensity: number;
  aoIntensity: number;
  contactShadowOpacity: number;
  shadowRadius: number;
  contrast: number;
  saturation: number;
  /** When true on an interior with a window opening, default key direction follows the primary window */
  preferWindowDirection: boolean;
  /** When true and a lightAnchor exists, orient key/practical bounce from the floorplan light anchor */
  preferLightAnchor: boolean;
}

/**
 * Six ready-to-use mood profiles from P2.5 PDF p. 3.
 * Calibrated for Three.js r187 physical lighting + ACES Filmic + RoomEnvironment IBL
 * so whites, silver/pink hair, and #ECC0A3 skin stay rich, crisp, and never clip.
 *
 * Azimuth convention (world cm, +X right, +Y up, +Z north):
 *   0°   = key placed at +Z (north), shining toward -Z (south)
 *   90°  = key placed at +X (east),  shining toward -X (west)
 *   180° = key placed at -Z (south), shining toward +Z (north)
 */
export const LIGHTING_MOOD_PROFILES: Record<
  ConcreteLightingMoodProfileId,
  LightingMoodProfileDefinition
> = {
  siang_outdoor: {
    id: 'siang_outdoor',
    label: 'Siang Outdoor',
    shortLabel: 'Siang',
    description: 'Matahari terarah cerah, fill langit lembut, pantulan tanah natural tanpa clipping.',
    exposure: 1.01,
    ambientIntensity: 0.21,
    ambientColorHex: '#F3F6FB',
    hemiIntensity: 0.63,
    hemiSkyColorHex: '#CBE2FF',
    hemiGroundColorHex: '#8E8B78',
    keyIntensity: 1.86,
    keyColorHex: '#FFF6E8',
    keyAzimuthDeg: 128,
    keyElevationDeg: 50,
    fillIntensity: 0.28,
    fillColorHex: '#C7DDFB',
    rimIntensity: 0.32,
    rimColorHex: '#FFF7EE',
    envIntensity: 0.3,
    lampEnabled: false,
    lampIntensity: 0,
    lampColorHex: '#FFE2B0',
    lampDistanceCm: 500,
    skyHex: '#8EC5F0',
    fogHex: '#C9E1F5',
    fogNearCm: 4800,
    fogFarCm: 22000,
    windowSkyHex: '#A7D3F5',
    windowGlowIntensity: 1.0,
    aoIntensity: 0.5,
    contactShadowOpacity: 0.49,
    shadowRadius: 3.1,
    contrast: 1.06,
    saturation: 1.04,
    preferWindowDirection: false,
    preferLightAnchor: false,
  },
  interior_siang: {
    id: 'interior_siang',
    label: 'Interior Siang',
    shortLabel: 'Interior',
    description: 'Cahaya utama masuk dari arah jendela; pantulan dinding & lantai mengangkat sisi gelap.',
    exposure: 0.98,
    ambientIntensity: 0.22,
    ambientColorHex: '#F5F2EC',
    hemiIntensity: 0.56,
    hemiSkyColorHex: '#EEF4FC',
    hemiGroundColorHex: '#C9AB8B',
    keyIntensity: 1.82,
    keyColorHex: '#FFF7EC',
    keyAzimuthDeg: 48,
    keyElevationDeg: 40,
    fillIntensity: 0.38,
    fillColorHex: '#F2EFEA',
    rimIntensity: 0.29,
    rimColorHex: '#FFF5E8',
    envIntensity: 0.29,
    lampEnabled: false,
    lampIntensity: 0,
    lampColorHex: '#FFE2B0',
    lampDistanceCm: 500,
    skyHex: '#C2DDF4',
    fogHex: '#D7E4F0',
    fogNearCm: 6000,
    fogFarCm: 24000,
    windowSkyHex: '#B6D9F5',
    windowGlowIntensity: 1.0,
    aoIntensity: 0.62,
    contactShadowOpacity: 0.52,
    shadowRadius: 3.6,
    contrast: 1.08,
    saturation: 1.02,
    preferWindowDirection: true,
    preferLightAnchor: false,
  },
  pagi_sore: {
    id: 'pagi_sore',
    label: 'Pagi / Sore',
    shortLabel: 'Pagi/Sore',
    description: 'Cahaya hangat rendah secukupnya dengan bayangan sedikit sejuk; warna kulit tetap natural.',
    exposure: 1.04,
    ambientIntensity: 0.28,
    ambientColorHex: '#EAE5F2',
    hemiIntensity: 0.48,
    hemiSkyColorHex: '#A6C6EE',
    hemiGroundColorHex: '#BA9172',
    keyIntensity: 1.5,
    keyColorHex: '#FFD8AC',
    keyAzimuthDeg: 112,
    keyElevationDeg: 26,
    fillIntensity: 0.36,
    fillColorHex: '#B0CCF0',
    rimIntensity: 0.26,
    rimColorHex: '#FFE0B8',
    envIntensity: 0.26,
    lampEnabled: false,
    lampIntensity: 0,
    lampColorHex: '#FFD49B',
    lampDistanceCm: 520,
    skyHex: '#E8B88E',
    fogHex: '#EBC8A6',
    fogNearCm: 4200,
    fogFarCm: 20000,
    windowSkyHex: '#F0C59B',
    windowGlowIntensity: 1.0,
    aoIntensity: 0.56,
    contactShadowOpacity: 0.4,
    shadowRadius: 2.5,
    contrast: 1.05,
    saturation: 1.05,
    preferWindowDirection: true,
    preferLightAnchor: false,
  },
  indoor_lampu: {
    id: 'indoor_lampu',
    label: 'Indoor Lampu',
    shortLabel: 'Lampu',
    description: 'Sumber lampu ruangan hangat jelas dengan falloff wajar; area jauh lebih gelap & outfit terbaca.',
    exposure: 1.02,
    ambientIntensity: 0.24,
    ambientColorHex: '#A6B5CC',
    hemiIntensity: 0.38,
    hemiSkyColorHex: '#B6C5DC',
    hemiGroundColorHex: '#826A54',
    keyIntensity: 0.68,
    keyColorHex: '#FFE4BD',
    keyAzimuthDeg: 68,
    keyElevationDeg: 44,
    fillIntensity: 0.48,
    fillColorHex: '#CBD7EA',
    rimIntensity: 0.14,
    rimColorHex: '#FFE2BA',
    envIntensity: 0.18,
    lampEnabled: true,
    lampIntensity: 1.25,
    lampColorHex: '#FFE0B0',
    lampDistanceCm: 780,
    skyHex: '#131D33',
    fogHex: '#18233A',
    fogNearCm: 4500,
    fogFarCm: 19000,
    windowSkyHex: '#142038',
    windowGlowIntensity: 0.9,
    aoIntensity: 0.66,
    contactShadowOpacity: 0.44,
    shadowRadius: 3.0,
    contrast: 1.06,
    saturation: 1.0,
    preferWindowDirection: false,
    preferLightAnchor: true,
  },
  malam_misteri: {
    id: 'malam_misteri',
    label: 'Malam / Misteri',
    shortLabel: 'Malam',
    description: 'Lingkungan malam dingin & kontras terkendali; wajah dan informasi utama tetap terbaca.',
    exposure: 0.98,
    ambientIntensity: 0.2,
    ambientColorHex: '#7B94B8',
    hemiIntensity: 0.34,
    hemiSkyColorHex: '#8EADD8',
    hemiGroundColorHex: '#424A5E',
    keyIntensity: 0.85,
    keyColorHex: '#B4D0F5',
    keyAzimuthDeg: 24,
    keyElevationDeg: 38,
    fillIntensity: 0.44,
    fillColorHex: '#9EB8DE',
    rimIntensity: 0.24,
    rimColorHex: '#C2DCFA',
    envIntensity: 0.15,
    lampEnabled: true,
    lampIntensity: 0.55,
    lampColorHex: '#FFD096',
    lampDistanceCm: 540,
    skyHex: '#0B1324',
    fogHex: '#101B30',
    fogNearCm: 3600,
    fogFarCm: 17000,
    windowSkyHex: '#0D182E',
    windowGlowIntensity: 0.85,
    aoIntensity: 0.7,
    contactShadowOpacity: 0.44,
    shadowRadius: 3.0,
    contrast: 1.07,
    saturation: 1.0,
    preferWindowDirection: true,
    preferLightAnchor: false,
  },
  mendung: {
    id: 'mendung',
    label: 'Mendung',
    shortLabel: 'Mendung',
    description: 'Cahaya menyebar lembut dengan kontras moderat; tetap berdimensi dan tidak kelabu datar.',
    exposure: 1.06,
    ambientIntensity: 0.36,
    ambientColorHex: '#DCE4EE',
    hemiIntensity: 0.76,
    hemiSkyColorHex: '#C6D4E4',
    hemiGroundColorHex: '#80837B',
    keyIntensity: 0.92,
    keyColorHex: '#EEF3FA',
    keyAzimuthDeg: 146,
    keyElevationDeg: 58,
    fillIntensity: 0.34,
    fillColorHex: '#C8D6E6',
    rimIntensity: 0.14,
    rimColorHex: '#E8EFF8',
    envIntensity: 0.26,
    lampEnabled: false,
    lampIntensity: 0,
    lampColorHex: '#FFE2B0',
    lampDistanceCm: 500,
    skyHex: '#AEBECE',
    fogHex: '#BFCBD8',
    fogNearCm: 4200,
    fogFarCm: 19500,
    windowSkyHex: '#B5C5D6',
    windowGlowIntensity: 0.95,
    aoIntensity: 0.58,
    contactShadowOpacity: 0.32,
    shadowRadius: 4.0,
    contrast: 0.98,
    saturation: 0.94,
    preferWindowDirection: true,
    preferLightAnchor: false,
  },
};

export const LIGHTING_MOOD_PROFILE_LIST: readonly LightingMoodProfileDefinition[] = [
  LIGHTING_MOOD_PROFILES.siang_outdoor,
  LIGHTING_MOOD_PROFILES.interior_siang,
  LIGHTING_MOOD_PROFILES.pagi_sore,
  LIGHTING_MOOD_PROFILES.indoor_lampu,
  LIGHTING_MOOD_PROFILES.malam_misteri,
  LIGHTING_MOOD_PROFILES.mendung,
];

export const DEFAULT_PREVIEW_QUALITY: PreviewQualitySpec = {
  renderScale: 'auto',
  shadowQuality: 'auto',
  antialias: true,
  contactShadowAo: true,
  dofEnabled: false,
};

const VALID_PROFILE_IDS = new Set<LightingMoodProfileId>([
  'auto',
  'siang_outdoor',
  'interior_siang',
  'pagi_sore',
  'indoor_lampu',
  'malam_misteri',
  'mendung',
]);

const VALID_LIGHT_KINDS = new Set<LightKind3D>(['directional', 'point', 'spot']);
const VALID_SHADOW_OPTIONS = new Set<PreviewShadowQualityOption>(['auto', '4096', '2048', '1024', 'off']);
const VALID_EASINGS = new Set(['linear', 'ease_in', 'ease_out', 'ease_in_out', 'step']);

export function createDefaultVisualSpec(): VisualProductionConfig {
  return {
    presetId: KIBOVERSE_VISUAL_PRESET_ID,
    presetVersion: KIBOVERSE_VISUAL_PRESET_VERSION,
    previewQuality: { ...DEFAULT_PREVIEW_QUALITY },
  };
}

function sanitizeVec3Cm(raw: unknown): Vec3Cm | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const v = raw as Record<string, unknown>;
  if (!isFiniteNum(v.x) || !isFiniteNum(v.y) || !isFiniteNum(v.z)) return undefined;
  return {
    x: clampNum(v.x, -100000, 100000),
    y: clampNum(v.y, -10000, 100000),
    z: clampNum(v.z, -100000, 100000),
  };
}

function optClamped(raw: unknown, range: { min: number; max: number }): number | undefined {
  if (!isFiniteNum(raw)) return undefined;
  return Number(clampNum(raw, range.min, range.max).toFixed(4));
}

function optHex(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const clean = sanitizeHexColor(raw, '');
  return clean || undefined;
}

export function sanitizeLightingCue(raw: unknown, idx = 0): LightingCue3D | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const startSec = isFiniteNum(r.startSec) ? Math.max(0, r.startSec) : 0;
  const endSec = isFiniteNum(r.endSec) ? Math.max(startSec, r.endSec) : undefined;
  const profileId =
    typeof r.profileId === 'string' && VALID_PROFILE_IDS.has(r.profileId as LightingMoodProfileId)
      ? (r.profileId as LightingMoodProfileId)
      : undefined;
  const easing =
    typeof r.easing === 'string' && VALID_EASINGS.has(r.easing)
      ? (r.easing as LightingCue3D['easing'])
      : undefined;
  const cue: LightingCue3D = {
    cueId: typeof r.cueId === 'string' && r.cueId.trim() ? r.cueId.trim() : `lcue_${idx + 1}`,
    startSec,
  };
  if (typeof r.label === 'string' && r.label.trim()) cue.label = r.label.trim();
  if (endSec !== undefined) cue.endSec = endSec;
  if (profileId) cue.profileId = profileId;
  const exp = optClamped(r.exposure, VISUAL_PARAM_RANGES.exposure);
  if (exp !== undefined) cue.exposure = exp;
  const ki = optClamped(r.keyIntensity, VISUAL_PARAM_RANGES.keyIntensity);
  if (ki !== undefined) cue.keyIntensity = ki;
  const kc = optHex(r.keyColorHex);
  if (kc) cue.keyColorHex = kc;
  const kaz = optClamped(r.keyAzimuthDeg, VISUAL_PARAM_RANGES.keyAzimuthDeg);
  if (kaz !== undefined) cue.keyAzimuthDeg = kaz;
  const kel = optClamped(r.keyElevationDeg, VISUAL_PARAM_RANGES.keyElevationDeg);
  if (kel !== undefined) cue.keyElevationDeg = kel;
  if (typeof r.lampEnabled === 'boolean') cue.lampEnabled = r.lampEnabled;
  const li = optClamped(r.lampIntensity, VISUAL_PARAM_RANGES.lampIntensity);
  if (li !== undefined) cue.lampIntensity = li;
  const lc = optHex(r.lampColorHex);
  if (lc) cue.lampColorHex = lc;
  if (easing) cue.easing = easing;
  return cue;
}

export function sanitizePreviewQuality(raw: unknown): PreviewQualitySpec {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREVIEW_QUALITY };
  const r = raw as Record<string, unknown>;
  let renderScale: PreviewRenderScaleOption = 'auto';
  if (r.renderScale === 0.5 || r.renderScale === 0.75 || r.renderScale === 1) {
    renderScale = r.renderScale;
  } else if (r.renderScale === 'auto') {
    renderScale = 'auto';
  }
  const shadowQuality: PreviewShadowQualityOption =
    typeof r.shadowQuality === 'string' &&
    VALID_SHADOW_OPTIONS.has(r.shadowQuality as PreviewShadowQualityOption)
      ? (r.shadowQuality as PreviewShadowQualityOption)
      : 'auto';
  const out: PreviewQualitySpec = {
    renderScale,
    shadowQuality,
    antialias: typeof r.antialias === 'boolean' ? r.antialias : true,
    contactShadowAo: typeof r.contactShadowAo === 'boolean' ? r.contactShadowAo : true,
    dofEnabled: typeof r.dofEnabled === 'boolean' ? r.dofEnabled : false,
  };
  const aoInt = optClamped(r.aoIntensity, VISUAL_PARAM_RANGES.aoIntensity);
  if (aoInt !== undefined) out.aoIntensity = aoInt;
  return out;
}

export function sanitizeLightingSpec(raw: unknown): ShotLightingSpec3D | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: ShotLightingSpec3D = {};

  if (typeof r.source === 'string') out.source = r.source.trim();
  if (isFiniteNum(r.intensity)) out.intensity = Number(clampNum(r.intensity, 0, 5).toFixed(4));
  const legacyHex = optHex(r.colorHex);
  if (legacyHex) out.colorHex = legacyHex;
  if (typeof r.shadows === 'boolean') out.shadows = r.shadows;

  if (r.presetId === KIBOVERSE_VISUAL_PRESET_ID) out.presetId = KIBOVERSE_VISUAL_PRESET_ID;
  if (isFiniteNum(r.presetVersion)) out.presetVersion = Math.max(1, Math.round(r.presetVersion));
  if (typeof r.profileId === 'string' && VALID_PROFILE_IDS.has(r.profileId as LightingMoodProfileId)) {
    out.profileId = r.profileId as LightingMoodProfileId;
  }
  if (r.toneMapping === 'aces_filmic') out.toneMapping = 'aces_filmic';

  const exp = optClamped(r.exposure, VISUAL_PARAM_RANGES.exposure);
  if (exp !== undefined) out.exposure = exp;
  const amb = optClamped(r.ambientIntensity, VISUAL_PARAM_RANGES.ambientIntensity);
  if (amb !== undefined) out.ambientIntensity = amb;
  const ambC = optHex(r.ambientColorHex);
  if (ambC) out.ambientColorHex = ambC;
  const hemi = optClamped(r.hemiIntensity, VISUAL_PARAM_RANGES.hemiIntensity);
  if (hemi !== undefined) out.hemiIntensity = hemi;
  const hemiSky = optHex(r.hemiSkyColorHex);
  if (hemiSky) out.hemiSkyColorHex = hemiSky;
  const hemiGnd = optHex(r.hemiGroundColorHex);
  if (hemiGnd) out.hemiGroundColorHex = hemiGnd;

  if (typeof r.keyType === 'string' && VALID_LIGHT_KINDS.has(r.keyType as LightKind3D)) {
    out.keyType = r.keyType as LightKind3D;
  }
  const keyI = optClamped(r.keyIntensity, VISUAL_PARAM_RANGES.keyIntensity);
  if (keyI !== undefined) out.keyIntensity = keyI;
  const keyC = optHex(r.keyColorHex);
  if (keyC) out.keyColorHex = keyC;
  const keyAz = optClamped(r.keyAzimuthDeg, VISUAL_PARAM_RANGES.keyAzimuthDeg);
  if (keyAz !== undefined) out.keyAzimuthDeg = keyAz;
  const keyEl = optClamped(r.keyElevationDeg, VISUAL_PARAM_RANGES.keyElevationDeg);
  if (keyEl !== undefined) out.keyElevationDeg = keyEl;
  const keyPos = sanitizeVec3Cm(r.keyPositionCm);
  if (keyPos) out.keyPositionCm = keyPos;
  const keyTgt = sanitizeVec3Cm(r.keyTargetCm);
  if (keyTgt) out.keyTargetCm = keyTgt;

  const fillI = optClamped(r.fillIntensity, VISUAL_PARAM_RANGES.fillIntensity);
  if (fillI !== undefined) out.fillIntensity = fillI;
  const fillC = optHex(r.fillColorHex);
  if (fillC) out.fillColorHex = fillC;
  const rimI = optClamped(r.rimIntensity, VISUAL_PARAM_RANGES.rimIntensity);
  if (rimI !== undefined) out.rimIntensity = rimI;
  const rimC = optHex(r.rimColorHex);
  if (rimC) out.rimColorHex = rimC;
  const envI = optClamped(r.envIntensity, VISUAL_PARAM_RANGES.envIntensity);
  if (envI !== undefined) out.envIntensity = envI;

  if (typeof r.lampEnabled === 'boolean') out.lampEnabled = r.lampEnabled;
  const lampI = optClamped(r.lampIntensity, VISUAL_PARAM_RANGES.lampIntensity);
  if (lampI !== undefined) out.lampIntensity = lampI;
  const lampC = optHex(r.lampColorHex);
  if (lampC) out.lampColorHex = lampC;
  const lampPos = sanitizeVec3Cm(r.lampPositionCm);
  if (lampPos) out.lampPositionCm = lampPos;
  const lampDist = optClamped(r.lampDistanceCm, VISUAL_PARAM_RANGES.lampDistanceCm);
  if (lampDist !== undefined) out.lampDistanceCm = lampDist;

  if (typeof r.contactShadow === 'boolean') out.contactShadow = r.contactShadow;
  if (typeof r.aoEnabled === 'boolean') out.aoEnabled = r.aoEnabled;
  const aoI = optClamped(r.aoIntensity, VISUAL_PARAM_RANGES.aoIntensity);
  if (aoI !== undefined) out.aoIntensity = aoI;
  const shR = optClamped(r.shadowRadius, VISUAL_PARAM_RANGES.shadowRadius);
  if (shR !== undefined) out.shadowRadius = shR;
  if (typeof r.dofEnabled === 'boolean') out.dofEnabled = r.dofEnabled;

  const con = optClamped(r.contrast, VISUAL_PARAM_RANGES.contrast);
  if (con !== undefined) out.contrast = con;
  const sat = optClamped(r.saturation, VISUAL_PARAM_RANGES.saturation);
  if (sat !== undefined) out.saturation = sat;

  if (Array.isArray(r.cues)) {
    const cues = r.cues
      .map((c, idx) => sanitizeLightingCue(c, idx))
      .filter((c): c is LightingCue3D => c !== null)
      .sort((a, b) => a.startSec - b.startSec);
    if (cues.length > 0) out.cues = cues;
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

export function sanitizeVisualSpec(raw: unknown): VisualProductionConfig {
  const base = createDefaultVisualSpec();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const lighting = sanitizeLightingSpec(r.lighting);
  const previewQuality = sanitizePreviewQuality(r.previewQuality);
  const cues = Array.isArray(r.cues)
    ? r.cues
        .map((c, idx) => sanitizeLightingCue(c, idx))
        .filter((c): c is LightingCue3D => c !== null)
        .sort((a, b) => a.startSec - b.startSec)
    : undefined;
  return {
    presetId: KIBOVERSE_VISUAL_PRESET_ID,
    presetVersion: KIBOVERSE_VISUAL_PRESET_VERSION,
    ...(lighting ? { lighting } : {}),
    previewQuality,
    ...(cues && cues.length > 0 ? { cues } : {}),
  };
}

export function patchLightingSpecClean(
  prev: ShotLightingSpec3D | undefined,
  patch: Partial<ShotLightingSpec3D>
): ShotLightingSpec3D | undefined {
  const next: Record<string, unknown> = { ...(prev ?? {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete next[k];
    else next[k] = v;
  }
  return sanitizeLightingSpec(next);
}

/**
 * Infers a concrete mood profile from location kind, scene metadata (timeOfDay/mood),
 * and explicit/legacy lighting source text cues when profileId is omitted or 'auto'.
 */
export function inferMoodProfileFromContext(params: {
  location: WorldLocationDef | null;
  scene?: StoryboardSceneSkeleton | null;
  episodeLighting?: ShotLightingSpec3D;
  sceneLighting?: ShotLightingSpec3D;
  shotLighting?: ShotLightingSpec3D;
}): ConcreteLightingMoodProfileId {
  const { location, scene, episodeLighting, sceneLighting, shotLighting } = params;
  const explicitOrder: Array<LightingMoodProfileId | undefined> = [
    shotLighting?.profileId,
    sceneLighting?.profileId,
    episodeLighting?.profileId,
    location?.lightingSpec?.profileId,
    location?.defaultLightingProfileId,
  ];
  for (const pid of explicitOrder) {
    if (pid && pid !== 'auto' && pid in LIGHTING_MOOD_PROFILES) {
      return pid;
    }
  }

  const isInterior = location?.kind === 'interior';
  const hints = [
    shotLighting?.source,
    sceneLighting?.source,
    episodeLighting?.source,
    scene?.timeOfDay,
    scene?.mood,
    location?.name,
  ]
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .join(' ')
    .toLowerCase();

  if (/\b(misteri|mystery|horor|horror|gelap|bulan|moonlight|tengah malam)\b/.test(hints)) {
    return 'malam_misteri';
  }
  if (/\b(lampu|lamp|neon|indoor lampu|meja malam|kamar malam|warm lamp|nightstand)\b/.test(hints)) {
    return 'indoor_lampu';
  }
  if (/\b(malam|night|midnight)\b/.test(hints)) {
    return isInterior ? 'indoor_lampu' : 'malam_misteri';
  }
  if (/\b(mendung|overcast|cloudy|hujan|rain|berawan)\b/.test(hints)) {
    return 'mendung';
  }
  if (/\b(pagi|sore|senja|fajar|sunrise|sunset|golden|morning|afternoon|evening|dusk|dawn)\b/.test(hints)) {
    return 'pagi_sore';
  }

  if (isInterior) return 'interior_siang';
  return 'siang_outdoor';
}

function isLegacyDefaultScaffold(spec: ShotLightingSpec3D | undefined): {
  isDefaultIntensity: boolean;
  isDefaultColor: boolean;
  isDefaultSource: boolean;
} {
  if (!spec) return { isDefaultIntensity: true, isDefaultColor: true, isDefaultSource: true };
  const src = (spec.source ?? '').trim().toLowerCase();
  const isDefaultSource = !src || src === 'key light natural';
  const isDefaultIntensity = spec.intensity === undefined || Math.abs(spec.intensity - 1) < 1e-4;
  const isDefaultColor = !spec.colorHex || spec.colorHex.toUpperCase() === '#FFF6E8';
  return { isDefaultIntensity, isDefaultColor, isDefaultSource };
}

function pickPrimaryWindow(loc: WorldLocationDef): WorldOpeningDef | null {
  const wins = (loc.openings ?? []).filter(
    (o) => o.kind === 'window' && Array.isArray(o.rangeCm) && o.rangeCm.length >= 2 && isFiniteNum(o.rangeCm[0]) && isFiniteNum(o.rangeCm[1])
  );
  if (wins.length === 0) return null;
  let best = wins[0];
  let bestArea = 0;
  for (const w of wins) {
    const span = Math.abs(w.rangeCm[1] - w.rangeCm[0]);
    const area = span * Math.max(10, isFiniteNum(w.heightCm) ? w.heightCm : 100);
    if (area > bestArea) {
      bestArea = area;
      best = w;
    }
  }
  return best;
}

function getWindowWorldCenterCm(loc: WorldLocationDef, op: WorldOpeningDef): Vec3Cm {
  const ox = loc.originCm.x;
  const oz = loc.originCm.z;
  const y0 = loc.floorLevelCm;
  const W = loc.sizeCm.x;
  const D = loc.sizeCm.z;
  const uMid = (op.rangeCm[0] + op.rangeCm[1]) * 0.5;
  const vMid = y0 + op.sillCm + op.heightCm * 0.55;
  if (op.wall === 'north') return { x: ox + uMid, y: vMid, z: oz + D };
  if (op.wall === 'south') return { x: ox + uMid, y: vMid, z: oz };
  if (op.wall === 'east') return { x: ox + W, y: vMid, z: oz + uMid };
  return { x: ox, y: vMid, z: oz + uMid };
}

function getWindowOutwardAzimuthDeg(op: WorldOpeningDef): number {
  if (op.wall === 'north') return 12;
  if (op.wall === 'south') return 168;
  if (op.wall === 'east') return 82;
  return -82;
}

function scaleHexChroma(hex: string, satMult: number): string {
  if (Math.abs(satMult - 1) < 0.002) return hex;
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  hsl.s = clampNum(hsl.s * satMult, 0, 0.92);
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return `#${c.getHexString().toUpperCase()}`;
}

function lerpHex(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  ca.lerp(cb, clampNum(t, 0, 1));
  return `#${ca.getHexString().toUpperCase()}`;
}

export interface EvaluatedVisualState {
  presetId: VisualPresetId;
  presetVersion: number;
  presetLabel: string;
  toneMapping: 'aces_filmic';
  requestedProfileId: LightingMoodProfileId;
  profileId: ConcreteLightingMoodProfileId;
  profileLabel: string;
  profileShortLabel: string;
  isStudioFallback: boolean;
  /** Raw un-graded slider/effective values (shown in UI controls) */
  raw: {
    exposure: number;
    ambientIntensity: number;
    hemiIntensity: number;
    keyIntensity: number;
    fillIntensity: number;
    rimIntensity: number;
    envIntensity: number;
    keyAzimuthDeg: number;
    keyElevationDeg: number;
    keyColorHex: string;
    fillColorHex: string;
    ambientColorHex: string;
    hemiSkyColorHex: string;
    hemiGroundColorHex: string;
    rimColorHex: string;
    lampEnabled: boolean;
    lampIntensity: number;
    lampColorHex: string;
    lampDistanceCm: number;
    shadows: boolean;
    contactShadow: boolean;
    aoEnabled: boolean;
    aoIntensity: number;
    shadowRadius: number;
    dofEnabled: boolean;
    contrast: number;
    saturation: number;
    sourceLabel: string;
    keyType: LightKind3D;
  };
  /** Final physical PBR lighting inputs after contrast/saturation linear modulation */
  exposure: number;
  ambientIntensity: number;
  ambientColorHex: string;
  hemiIntensity: number;
  hemiSkyColorHex: string;
  hemiGroundColorHex: string;
  keyType: LightKind3D;
  keyIntensity: number;
  keyColorHex: string;
  keyPositionCm: Vec3Cm;
  keyTargetCm: Vec3Cm;
  keyAzimuthDeg: number;
  keyElevationDeg: number;
  keyAnchoredTo: 'window' | 'light_anchor' | 'explicit' | 'floorplan';
  fillIntensity: number;
  fillColorHex: string;
  fillPositionCm: Vec3Cm;
  rimIntensity: number;
  rimColorHex: string;
  rimPositionCm: Vec3Cm;
  envIntensity: number;
  lampEnabled: boolean;
  /** Logical intensity 0..4 */
  lampIntensity: number;
  lampColorHex: string;
  lampPositionCm: Vec3Cm;
  lampDistanceCm: number;
  hasLightAnchor: boolean;
  shadows: boolean;
  contactShadow: boolean;
  contactShadowOpacity: number;
  aoEnabled: boolean;
  aoIntensity: number;
  shadowRadius: number;
  shadowHalfExtentCm: number;
  shadowNearCm: number;
  shadowFarCm: number;
  dofEnabled: boolean;
  bloomEnabled: false;
  motionBlurEnabled: false;
  skyHex: string;
  fogHex: string;
  fogNearCm: number;
  fogFarCm: number;
  useFog: boolean;
  windowSkyHex: string;
  windowGlowIntensity: number;
  activeCueId: string | null;
  previewQuality: PreviewQualitySpec;
  hasEpisodeOverride: boolean;
  hasSceneOverride: boolean;
  hasShotOverride: boolean;
}

function hasMeaningfulVisualOverride(spec: ShotLightingSpec3D | undefined): boolean {
  if (!spec) return false;
  const legacy = isLegacyDefaultScaffold(spec);
  if (!legacy.isDefaultColor || !legacy.isDefaultIntensity || !legacy.isDefaultSource) return true;
  if (spec.shadows === false) return true;
  const p25Keys: Array<keyof ShotLightingSpec3D> = [
    'profileId',
    'exposure',
    'ambientIntensity',
    'ambientColorHex',
    'hemiIntensity',
    'hemiSkyColorHex',
    'hemiGroundColorHex',
    'keyType',
    'keyIntensity',
    'keyColorHex',
    'keyAzimuthDeg',
    'keyElevationDeg',
    'keyPositionCm',
    'keyTargetCm',
    'fillIntensity',
    'fillColorHex',
    'rimIntensity',
    'rimColorHex',
    'envIntensity',
    'lampEnabled',
    'lampIntensity',
    'lampColorHex',
    'lampPositionCm',
    'lampDistanceCm',
    'contactShadow',
    'aoEnabled',
    'aoIntensity',
    'shadowRadius',
    'dofEnabled',
    'contrast',
    'saturation',
  ];
  return p25Keys.some((k) => {
    const v = spec[k];
    if (k === 'profileId' && v === 'auto') return false;
    return v !== undefined;
  });
}

function applyLayer(
  acc: EvaluatedVisualState['raw'],
  layer: ShotLightingSpec3D | undefined,
  flags: {
    hasExplicitAzimuth: boolean;
    hasExplicitElevation: boolean;
    explicitKeyPos: Vec3Cm | undefined;
    explicitKeyTarget: Vec3Cm | undefined;
    explicitLampPos: Vec3Cm | undefined;
  }
): void {
  if (!layer) return;
  const legacy = isLegacyDefaultScaffold(layer);
  if (layer.source !== undefined && !legacy.isDefaultSource) acc.sourceLabel = layer.source;
  if (layer.shadows !== undefined) acc.shadows = layer.shadows;
  if (layer.keyType !== undefined) acc.keyType = layer.keyType;

  if (layer.exposure !== undefined) acc.exposure = layer.exposure;
  if (layer.ambientIntensity !== undefined) acc.ambientIntensity = layer.ambientIntensity;
  if (layer.ambientColorHex !== undefined) acc.ambientColorHex = layer.ambientColorHex;
  if (layer.hemiIntensity !== undefined) acc.hemiIntensity = layer.hemiIntensity;
  if (layer.hemiSkyColorHex !== undefined) acc.hemiSkyColorHex = layer.hemiSkyColorHex;
  if (layer.hemiGroundColorHex !== undefined) acc.hemiGroundColorHex = layer.hemiGroundColorHex;

  if (layer.keyIntensity !== undefined) acc.keyIntensity = layer.keyIntensity;
  else if (layer.intensity !== undefined && !legacy.isDefaultIntensity) {
    acc.keyIntensity = clampNum(layer.intensity, 0, 3);
  }
  if (layer.keyColorHex !== undefined) acc.keyColorHex = layer.keyColorHex;
  else if (layer.colorHex !== undefined && !legacy.isDefaultColor) {
    acc.keyColorHex = layer.colorHex;
  }

  if (layer.keyAzimuthDeg !== undefined) {
    acc.keyAzimuthDeg = layer.keyAzimuthDeg;
    flags.hasExplicitAzimuth = true;
  }
  if (layer.keyElevationDeg !== undefined) {
    acc.keyElevationDeg = layer.keyElevationDeg;
    flags.hasExplicitElevation = true;
  }
  if (layer.keyPositionCm) flags.explicitKeyPos = layer.keyPositionCm;
  if (layer.keyTargetCm) flags.explicitKeyTarget = layer.keyTargetCm;

  if (layer.fillIntensity !== undefined) acc.fillIntensity = layer.fillIntensity;
  if (layer.fillColorHex !== undefined) acc.fillColorHex = layer.fillColorHex;
  if (layer.rimIntensity !== undefined) acc.rimIntensity = layer.rimIntensity;
  if (layer.rimColorHex !== undefined) acc.rimColorHex = layer.rimColorHex;
  if (layer.envIntensity !== undefined) acc.envIntensity = layer.envIntensity;

  if (layer.lampEnabled !== undefined) acc.lampEnabled = layer.lampEnabled;
  if (layer.lampIntensity !== undefined) acc.lampIntensity = layer.lampIntensity;
  if (layer.lampColorHex !== undefined) acc.lampColorHex = layer.lampColorHex;
  if (layer.lampDistanceCm !== undefined) acc.lampDistanceCm = layer.lampDistanceCm;
  if (layer.lampPositionCm) flags.explicitLampPos = layer.lampPositionCm;

  if (layer.contactShadow !== undefined) acc.contactShadow = layer.contactShadow;
  if (layer.aoEnabled !== undefined) acc.aoEnabled = layer.aoEnabled;
  if (layer.aoIntensity !== undefined) acc.aoIntensity = layer.aoIntensity;
  if (layer.shadowRadius !== undefined) acc.shadowRadius = layer.shadowRadius;
  if (layer.dofEnabled !== undefined) acc.dofEnabled = layer.dofEnabled;
  if (layer.contrast !== undefined) acc.contrast = layer.contrast;
  if (layer.saturation !== undefined) acc.saturation = layer.saturation;
}

/**
 * Deterministically evaluates the effective P2.5 visual state for a frame.
 * Hierarchy: Preset (Cinematic Natural HD V1) + Mood Profile -> Location -> Episode -> Scene -> Shot -> Active Cue.
 * Strictly anchored to world floorplan coordinates (cm); NEVER depends on camera position/rotation.
 */
export function resolveEffectiveVisualState(params: {
  episode: KiboverseEpisodeRecord | null;
  scene: StoryboardSceneSkeleton | null;
  shot: StoryboardShotSkeleton | null;
  location: WorldLocationDef | null;
  timeSec: number;
  previewQualityOverride?: PreviewQualitySpec | null;
}): EvaluatedVisualState {
  const { episode, scene, shot, location, timeSec, previewQualityOverride } = params;
  const visualSpec = sanitizeVisualSpec(episode?.visualSpec);
  const previewQuality = sanitizePreviewQuality(
    previewQualityOverride ?? visualSpec.previewQuality
  );

  const epLighting = sanitizeLightingSpec(visualSpec.lighting);
  const locLighting = sanitizeLightingSpec(location?.lightingSpec);
  const scLighting = sanitizeLightingSpec(scene?.lightingSpec);
  const shLighting = sanitizeLightingSpec(shot?.lightingSpec);

  const requestedProfileId: LightingMoodProfileId =
    shLighting?.profileId ??
    scLighting?.profileId ??
    epLighting?.profileId ??
    locLighting?.profileId ??
    location?.defaultLightingProfileId ??
    'auto';

  const profileId = inferMoodProfileFromContext({
    location,
    scene,
    episodeLighting: epLighting,
    sceneLighting: scLighting,
    shotLighting: shLighting,
  });

  const profile = LIGHTING_MOOD_PROFILES[profileId];
  const isStudioFallback = !location;

  const raw: EvaluatedVisualState['raw'] = {
    exposure: profile.exposure,
    ambientIntensity: profile.ambientIntensity,
    ambientColorHex: profile.ambientColorHex,
    hemiIntensity: profile.hemiIntensity,
    hemiSkyColorHex: profile.hemiSkyColorHex,
    hemiGroundColorHex: profile.hemiGroundColorHex,
    keyIntensity: profile.keyIntensity,
    keyColorHex: profile.keyColorHex,
    keyAzimuthDeg: isStudioFallback ? 148 : profile.keyAzimuthDeg,
    keyElevationDeg: isStudioFallback ? 48 : profile.keyElevationDeg,
    fillIntensity: profile.fillIntensity,
    fillColorHex: profile.fillColorHex,
    rimIntensity: profile.rimIntensity,
    rimColorHex: profile.rimColorHex,
    envIntensity: profile.envIntensity,
    lampEnabled: profile.lampEnabled,
    lampIntensity: profile.lampIntensity,
    lampColorHex: profile.lampColorHex,
    lampDistanceCm: profile.lampDistanceCm,
    shadows: true,
    contactShadow: previewQuality.contactShadowAo,
    aoEnabled: previewQuality.contactShadowAo,
    aoIntensity: previewQuality.aoIntensity ?? profile.aoIntensity,
    shadowRadius: profile.shadowRadius,
    dofEnabled: Boolean(previewQuality.dofEnabled),
    contrast: profile.contrast,
    saturation: profile.saturation,
    sourceLabel: profile.label,
    keyType: 'directional',
  };

  // Floorplan default key orientation (window opening or light anchor) before explicit overrides
  const flags: {
    hasExplicitAzimuth: boolean;
    hasExplicitElevation: boolean;
    explicitKeyPos: Vec3Cm | undefined;
    explicitKeyTarget: Vec3Cm | undefined;
    explicitLampPos: Vec3Cm | undefined;
  } = {
    hasExplicitAzimuth: false,
    hasExplicitElevation: false,
    explicitKeyPos: undefined,
    explicitKeyTarget: undefined,
    explicitLampPos: undefined,
  };

  const primaryWindow = location && location.kind === 'interior' ? pickPrimaryWindow(location) : null;
  const primaryAnchor =
    location && Array.isArray(location.lightAnchors) && location.lightAnchors.length > 0
      ? location.lightAnchors[0]
      : null;

  if (location && location.kind === 'interior') {
    if (profile.preferWindowDirection && primaryWindow) {
      raw.keyAzimuthDeg = getWindowOutwardAzimuthDeg(primaryWindow);
      raw.keyElevationDeg = profileId === 'pagi_sore' ? 28 : 40;
    } else if (profile.preferLightAnchor && primaryAnchor) {
      const cx = location.originCm.x + location.sizeCm.x * 0.5;
      const cz = location.originCm.z + location.sizeCm.z * 0.5;
      const dx = primaryAnchor.positionCm.x - cx;
      const dz = primaryAnchor.positionCm.z - cz;
      if (Math.hypot(dx, dz) > 8) {
        raw.keyAzimuthDeg = THREE.MathUtils.radToDeg(Math.atan2(dx, dz));
      }
      raw.keyElevationDeg = 42;
      if (primaryAnchor.colorHex) raw.lampColorHex = primaryAnchor.colorHex;
      if (isFiniteNum(primaryAnchor.intensity) && primaryAnchor.intensity > 0) {
        raw.lampIntensity = clampNum(
          primaryAnchor.intensity,
          VISUAL_PARAM_RANGES.lampIntensity.min,
          VISUAL_PARAM_RANGES.lampIntensity.max
        );
      }
    }
  }

  // Layer overrides in strict order: location -> episode -> scene -> shot
  applyLayer(raw, locLighting, flags);
  applyLayer(raw, epLighting, flags);
  applyLayer(raw, scLighting, flags);
  applyLayer(raw, shLighting, flags);

  // Preview quality toggle always gates contactShadow/AO cleanly when disabled
  if (!previewQuality.contactShadowAo) {
    raw.contactShadow = false;
    raw.aoEnabled = false;
  }

  // Apply deterministic lighting cues (episode -> scene -> shot), ordered by startSec
  const allCues: LightingCue3D[] = [
    ...(visualSpec.cues ?? []),
    ...(scLighting?.cues ?? []),
    ...(shLighting?.cues ?? []),
  ].sort((a, b) => a.startSec - b.startSec);

  let activeCueId: string | null = null;
  const safeT = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  for (const cue of allCues) {
    if (safeT < cue.startSec) continue;
    const end = cue.endSec !== undefined ? Math.max(cue.startSec, cue.endSec) : cue.startSec;
    let u = 1;
    if (end > cue.startSec) {
      const linear = clampNum((safeT - cue.startSec) / (end - cue.startSec), 0, 1);
      u = applyWorldEasing(linear, cue.easing ?? 'ease_in_out');
    }
    if (u <= 0) continue;
    activeCueId = cue.cueId;
    if (cue.profileId && cue.profileId !== 'auto' && cue.profileId in LIGHTING_MOOD_PROFILES) {
      const tp = LIGHTING_MOOD_PROFILES[cue.profileId];
      raw.exposure = lerpNum(raw.exposure, tp.exposure, u);
      raw.ambientIntensity = lerpNum(raw.ambientIntensity, tp.ambientIntensity, u);
      raw.hemiIntensity = lerpNum(raw.hemiIntensity, tp.hemiIntensity, u);
      raw.keyIntensity = lerpNum(raw.keyIntensity, tp.keyIntensity, u);
      raw.fillIntensity = lerpNum(raw.fillIntensity, tp.fillIntensity, u);
      raw.envIntensity = lerpNum(raw.envIntensity, tp.envIntensity, u);
      raw.keyColorHex = lerpHex(raw.keyColorHex, tp.keyColorHex, u);
      raw.hemiSkyColorHex = lerpHex(raw.hemiSkyColorHex, tp.hemiSkyColorHex, u);
      raw.hemiGroundColorHex = lerpHex(raw.hemiGroundColorHex, tp.hemiGroundColorHex, u);
      if (u >= 0.5) raw.lampEnabled = tp.lampEnabled;
      raw.lampIntensity = lerpNum(raw.lampIntensity, tp.lampIntensity, u);
      raw.lampColorHex = lerpHex(raw.lampColorHex, tp.lampColorHex, u);
    }
    if (cue.exposure !== undefined) raw.exposure = lerpNum(raw.exposure, cue.exposure, u);
    if (cue.keyIntensity !== undefined) raw.keyIntensity = lerpNum(raw.keyIntensity, cue.keyIntensity, u);
    if (cue.keyColorHex !== undefined) raw.keyColorHex = lerpHex(raw.keyColorHex, cue.keyColorHex, u);
    if (cue.keyAzimuthDeg !== undefined) {
      raw.keyAzimuthDeg = lerpNum(raw.keyAzimuthDeg, cue.keyAzimuthDeg, u);
      flags.hasExplicitAzimuth = true;
    }
    if (cue.keyElevationDeg !== undefined) {
      raw.keyElevationDeg = lerpNum(raw.keyElevationDeg, cue.keyElevationDeg, u);
      flags.hasExplicitElevation = true;
    }
    if (cue.lampEnabled !== undefined && u >= 0.5) raw.lampEnabled = cue.lampEnabled;
    if (cue.lampIntensity !== undefined) raw.lampIntensity = lerpNum(raw.lampIntensity, cue.lampIntensity, u);
    if (cue.lampColorHex !== undefined) raw.lampColorHex = lerpHex(raw.lampColorHex, cue.lampColorHex, u);
  }

  // Clamp raw values safely
  raw.exposure = clampNum(raw.exposure, VISUAL_PARAM_RANGES.exposure.min, VISUAL_PARAM_RANGES.exposure.max);
  raw.ambientIntensity = clampNum(raw.ambientIntensity, VISUAL_PARAM_RANGES.ambientIntensity.min, VISUAL_PARAM_RANGES.ambientIntensity.max);
  raw.hemiIntensity = clampNum(raw.hemiIntensity, VISUAL_PARAM_RANGES.hemiIntensity.min, VISUAL_PARAM_RANGES.hemiIntensity.max);
  raw.keyIntensity = clampNum(raw.keyIntensity, VISUAL_PARAM_RANGES.keyIntensity.min, VISUAL_PARAM_RANGES.keyIntensity.max);
  raw.fillIntensity = clampNum(raw.fillIntensity, VISUAL_PARAM_RANGES.fillIntensity.min, VISUAL_PARAM_RANGES.fillIntensity.max);
  raw.rimIntensity = clampNum(raw.rimIntensity, VISUAL_PARAM_RANGES.rimIntensity.min, VISUAL_PARAM_RANGES.rimIntensity.max);
  raw.envIntensity = clampNum(raw.envIntensity, VISUAL_PARAM_RANGES.envIntensity.min, VISUAL_PARAM_RANGES.envIntensity.max);
  raw.keyAzimuthDeg = clampNum(raw.keyAzimuthDeg, -180, 180);
  raw.keyElevationDeg = clampNum(raw.keyElevationDeg, VISUAL_PARAM_RANGES.keyElevationDeg.min, VISUAL_PARAM_RANGES.keyElevationDeg.max);
  raw.lampIntensity = clampNum(raw.lampIntensity, VISUAL_PARAM_RANGES.lampIntensity.min, VISUAL_PARAM_RANGES.lampIntensity.max);
  raw.lampDistanceCm = clampNum(raw.lampDistanceCm, VISUAL_PARAM_RANGES.lampDistanceCm.min, VISUAL_PARAM_RANGES.lampDistanceCm.max);
  raw.aoIntensity = clampNum(raw.aoIntensity, 0, 1);
  raw.shadowRadius = clampNum(raw.shadowRadius, VISUAL_PARAM_RANGES.shadowRadius.min, VISUAL_PARAM_RANGES.shadowRadius.max);
  raw.contrast = clampNum(raw.contrast, VISUAL_PARAM_RANGES.contrast.min, VISUAL_PARAM_RANGES.contrast.max);
  raw.saturation = clampNum(raw.saturation, VISUAL_PARAM_RANGES.saturation.min, VISUAL_PARAM_RANGES.saturation.max);

  // Subtle linear PBR contrast & saturation modulation (NO CSS filters, NO double tone mapping)
  const cDelta = raw.contrast - 1.0;
  const keyIntensity = clampNum(raw.keyIntensity * (1 + cDelta * 0.9), 0, 3.6);
  const ambientIntensity = clampNum(raw.ambientIntensity * (1 - cDelta * 0.65), 0, 1.3);
  const fillIntensity = clampNum(raw.fillIntensity * (1 - cDelta * 0.55), 0, 1.8);
  const hemiIntensity = clampNum(raw.hemiIntensity * (1 - cDelta * 0.35), 0, 1.9);
  const envIntensity = clampNum(raw.envIntensity * (1 - cDelta * 0.35), 0, 1.2);
  const rimIntensity = clampNum(raw.rimIntensity * (1 + cDelta * 0.4), 0, 1.5);
  const aoIntensity = clampNum(raw.aoIntensity * (1 + cDelta * 0.65), 0, 1);

  const sat = raw.saturation;
  const keyColorHex = scaleHexChroma(raw.keyColorHex, sat);
  const fillColorHex = scaleHexChroma(raw.fillColorHex, sat);
  const ambientColorHex = scaleHexChroma(raw.ambientColorHex, sat);
  const hemiSkyColorHex = scaleHexChroma(raw.hemiSkyColorHex, sat);
  const hemiGroundColorHex = scaleHexChroma(raw.hemiGroundColorHex, sat);
  const rimColorHex = scaleHexChroma(raw.rimColorHex, sat);
  const lampColorHex = scaleHexChroma(raw.lampColorHex, sat);

  // Compute world-space cm positions strictly from floorplan (never camera)
  const targetCm: Vec3Cm = location
    ? {
        x: location.originCm.x + location.sizeCm.x * 0.5,
        y: location.floorLevelCm + (location.kind === 'interior' ? 88 : 90),
        z: location.originCm.z + location.sizeCm.z * 0.5,
      }
    : { x: 0, y: 88, z: 0 };

  const spanCm = location
    ? Math.max(location.sizeCm.x, location.sizeCm.z, 360)
    : 700;
  const isInterior = location?.kind === 'interior';
  const keyDistCm = isInterior ? Math.max(spanCm * 1.15, 520) : Math.max(spanCm * 1.1, 2200);

  const azRad = THREE.MathUtils.degToRad(raw.keyAzimuthDeg);
  const elRad = THREE.MathUtils.degToRad(raw.keyElevationDeg);
  const dirX = Math.sin(azRad) * Math.cos(elRad);
  const dirY = Math.sin(elRad);
  const dirZ = Math.cos(azRad) * Math.cos(elRad);

  let keyTargetCm: Vec3Cm = flags.explicitKeyTarget ? { ...flags.explicitKeyTarget } : { ...targetCm };
  let keyPositionCm: Vec3Cm;
  let keyAnchoredTo: EvaluatedVisualState['keyAnchoredTo'] = 'floorplan';

  if (flags.explicitKeyPos) {
    keyPositionCm = { ...flags.explicitKeyPos };
    keyAnchoredTo = 'explicit';
  } else if (
    isInterior &&
    profile.preferWindowDirection &&
    primaryWindow &&
    !flags.hasExplicitAzimuth &&
    !flags.hasExplicitElevation &&
    location
  ) {
    const wc = getWindowWorldCenterCm(location, primaryWindow);
    keyPositionCm = {
      x: wc.x + dirX * keyDistCm * 0.65,
      y: wc.y + dirY * keyDistCm * 0.65,
      z: wc.z + dirZ * keyDistCm * 0.65,
    };
    keyTargetCm = { x: targetCm.x, y: location.floorLevelCm + 72, z: targetCm.z };
    keyAnchoredTo = 'window';
  } else {
    keyPositionCm = {
      x: keyTargetCm.x + dirX * keyDistCm,
      y: keyTargetCm.y + dirY * keyDistCm,
      z: keyTargetCm.z + dirZ * keyDistCm,
    };
    if (isInterior && profile.preferLightAnchor && primaryAnchor && !flags.hasExplicitAzimuth) {
      keyAnchoredTo = 'light_anchor';
    }
  }

  // Opposite-side bounce fill (anchored to room/world opposite the key, never the camera)
  const fillAzRad = azRad + Math.PI * 0.85;
  const fillElRad = THREE.MathUtils.degToRad(isInterior ? 28 : 34);
  const fillDistCm = isInterior ? spanCm * 0.85 : spanCm * 0.9;
  const fillPositionCm: Vec3Cm = {
    x: keyTargetCm.x + Math.sin(fillAzRad) * Math.cos(fillElRad) * fillDistCm,
    y: keyTargetCm.y + Math.sin(fillElRad) * fillDistCm,
    z: keyTargetCm.z + Math.cos(fillAzRad) * Math.cos(fillElRad) * fillDistCm,
  };

  // Subtle rim positioned diagonally across from key
  const rimAzRad = azRad - Math.PI * 0.68;
  const rimElRad = THREE.MathUtils.degToRad(36);
  const rimPositionCm: Vec3Cm = {
    x: keyTargetCm.x + Math.sin(rimAzRad) * Math.cos(rimElRad) * fillDistCm,
    y: keyTargetCm.y + Math.sin(rimElRad) * fillDistCm,
    z: keyTargetCm.z + Math.cos(rimAzRad) * Math.cos(rimElRad) * fillDistCm,
  };

  // Practical PointLight anchor (lamp prop / lightAnchor / room ceiling center fallback)
  let lampPositionCm: Vec3Cm;
  if (flags.explicitLampPos) {
    lampPositionCm = { ...flags.explicitLampPos };
  } else if (primaryAnchor) {
    lampPositionCm = { ...primaryAnchor.positionCm };
  } else if (location && isInterior) {
    const H = location.ceilingHeightCm ?? location.sizeCm.y;
    lampPositionCm = {
      x: location.originCm.x + location.sizeCm.x * 0.5,
      y: location.floorLevelCm + Math.max(120, H - 28),
      z: location.originCm.z + location.sizeCm.z * 0.5,
    };
  } else {
    lampPositionCm = { x: targetCm.x, y: targetCm.y + 180, z: targetCm.z };
  }

  // Tight proportional shadow frustum in cm
  const shadowHalfExtentCm = isInterior
    ? Math.max(260, spanCm * 0.72)
    : location
    ? clampNum(spanCm * 0.42, 650, 1800)
    : 460;
  const shadowNearCm = isInterior ? 40 : 120;
  const shadowFarCm = keyDistCm + shadowHalfExtentCm * 2.2;

  // Sky / fog / window backing card colors respect mood profile
  const skyHex = isStudioFallback
    ? scaleHexChroma(
        profileId === 'malam_misteri'
          ? '#10192B'
          : profileId === 'indoor_lampu'
          ? '#1A202C'
          : '#DCE2EB',
        sat
      )
    : scaleHexChroma(profile.skyHex, sat);
  const fogHex = isStudioFallback ? skyHex : scaleHexChroma(profile.fogHex, sat);
  const windowSkyHex = scaleHexChroma(profile.windowSkyHex, sat);
  const useFog = isStudioFallback || !isInterior;

  const contactShadowOpacity = raw.contactShadow
    ? clampNum(profile.contactShadowOpacity * (0.6 + aoIntensity * 0.7), 0.08, 0.56)
    : 0;

  return {
    presetId: KIBOVERSE_VISUAL_PRESET_ID,
    presetVersion: KIBOVERSE_VISUAL_PRESET_VERSION,
    presetLabel: KIBOVERSE_VISUAL_PRESET_LABEL,
    toneMapping: 'aces_filmic',
    requestedProfileId,
    profileId,
    profileLabel: profile.label,
    profileShortLabel: profile.shortLabel,
    isStudioFallback,
    raw,
    exposure: raw.exposure,
    ambientIntensity,
    ambientColorHex,
    hemiIntensity,
    hemiSkyColorHex,
    hemiGroundColorHex,
    keyType: raw.keyType,
    keyIntensity,
    keyColorHex,
    keyPositionCm,
    keyTargetCm,
    keyAzimuthDeg: raw.keyAzimuthDeg,
    keyElevationDeg: raw.keyElevationDeg,
    keyAnchoredTo,
    fillIntensity,
    fillColorHex,
    fillPositionCm,
    rimIntensity,
    rimColorHex,
    rimPositionCm,
    envIntensity,
    lampEnabled: raw.lampEnabled && raw.lampIntensity > 0.005,
    lampIntensity: raw.lampIntensity,
    lampColorHex,
    lampPositionCm,
    lampDistanceCm: raw.lampDistanceCm,
    hasLightAnchor: Boolean(primaryAnchor),
    shadows: raw.shadows,
    contactShadow: raw.contactShadow,
    contactShadowOpacity,
    aoEnabled: raw.aoEnabled,
    aoIntensity,
    shadowRadius: raw.shadowRadius,
    shadowHalfExtentCm,
    shadowNearCm,
    shadowFarCm,
    dofEnabled: raw.dofEnabled,
    bloomEnabled: false,
    motionBlurEnabled: false,
    skyHex,
    fogHex,
    fogNearCm: isStudioFallback ? 1200 : profile.fogNearCm,
    fogFarCm: isStudioFallback ? 3600 : profile.fogFarCm,
    useFog,
    windowSkyHex,
    windowGlowIntensity: profile.windowGlowIntensity,
    activeCueId,
    previewQuality,
    hasEpisodeOverride: hasMeaningfulVisualOverride(epLighting),
    hasSceneOverride: hasMeaningfulVisualOverride(scLighting),
    hasShotOverride: hasMeaningfulVisualOverride(shLighting),
  };
}

export interface GpuCapabilityInfo {
  isSoftwareGl: boolean;
  rendererName: string;
  maxTextureSize: number;
  maxAnisotropy: number;
  devicePixelRatio: number;
  hasWebGL2: boolean;
  contextAntialias: boolean;
}

export interface ActualRenderCapabilities {
  isSoftwareGl: boolean;
  rendererName: string;
  effectiveRenderScale: 0.5 | 0.75 | 1;
  effectivePixelRatio: number;
  effectiveShadowSize: 0 | 1024 | 2048 | 4096;
  effectiveShadowsEnabled: boolean;
  effectiveAntialias: boolean;
  effectiveContactShadow: boolean;
  effectiveAoMode: 'lightweight_strips' | 'off';
  effectiveAnisotropy: number;
  effectiveDofActive: false;
  supports4096Shadow: boolean;
  isFallback: boolean;
  fallbackReasons: string[];
}

/**
 * Resolves the honest actual rendering quality given user request and actual WebGL hardware caps.
 * Never claims full quality when a fallback tier is active.
 */
export function resolveActualPreviewCapabilities(
  requested: PreviewQualitySpec,
  sceneShadowsEnabled: boolean,
  gpu: GpuCapabilityInfo
): ActualRenderCapabilities {
  const reasons: string[] = [];
  const supports4096Shadow = !gpu.isSoftwareGl && gpu.maxTextureSize >= 4096;

  // Render scale & pixel ratio
  const rawDpr = Math.max(1, isFiniteNum(gpu.devicePixelRatio) ? gpu.devicePixelRatio : 1);
  let effectiveRenderScale: 0.5 | 0.75 | 1 =
    requested.renderScale === 'auto' ? 1 : requested.renderScale;
  // Bound high-DPI preview memory on smaller GPUs. Export always uses DPR 1.
  const maxDprCap = gpu.isSoftwareGl ? 1 : gpu.maxTextureSize <= 4096 ? 1.5 : 1.75;
  const baseDpr = Math.min(rawDpr, maxDprCap);
  if (gpu.isSoftwareGl) {
    reasons.push('Software GL aktif (DPR pratinjau dibatasi 1×)');
  }
  const effectivePixelRatio = Number(Math.max(0.5, baseDpr * effectiveRenderScale).toFixed(2));

  // Shadow map tier
  let effectiveShadowSize: 0 | 1024 | 2048 | 4096 = 2048;
  if (!sceneShadowsEnabled || requested.shadowQuality === 'off') {
    effectiveShadowSize = 0;
  } else if (gpu.isSoftwareGl) {
    if (requested.shadowQuality === 'auto') {
      effectiveShadowSize = 0;
      reasons.push('Shadow map real-time nonaktif otomatis pada Software GL (contact shadow & AO tetap aktif)');
    } else {
      effectiveShadowSize = 1024;
      if (requested.shadowQuality === '2048' || requested.shadowQuality === '4096') {
        reasons.push(`Shadow map ${requested.shadowQuality} dibatasi ke 1024 px pada Software GL`);
      }
    }
  } else if (requested.shadowQuality === '4096') {
    if (supports4096Shadow) {
      effectiveShadowSize = 4096;
    } else {
      effectiveShadowSize = 2048;
      reasons.push('GPU tidak mendukung shadow map 4096; diturunkan ke 2048 px');
    }
  } else if (requested.shadowQuality === '1024') {
    effectiveShadowSize = 1024;
  } else {
    effectiveShadowSize = gpu.maxTextureSize >= 2048 ? 2048 : 1024;
    if (effectiveShadowSize === 1024) {
      reasons.push('Batas tekstur GPU < 2048; shadow map diturunkan ke 1024 px');
    }
  }

  // Antialias (determined honestly by actual WebGL context attribute)
  const effectiveAntialias = Boolean(gpu.contextAntialias);
  if (requested.antialias && !effectiveAntialias) {
    reasons.push('Anti-aliasing MSAA tidak aktif pada konteks WebGL saat ini');
  }

  const effectiveContactShadow = Boolean(requested.contactShadowAo);
  const effectiveAoMode = requested.contactShadowAo ? 'lightweight_strips' : 'off';
  const effectiveAnisotropy = Math.max(1, Math.min(8, Math.floor(gpu.maxAnisotropy || 1)));

  return {
    isSoftwareGl: gpu.isSoftwareGl,
    rendererName: gpu.rendererName,
    effectiveRenderScale,
    effectivePixelRatio,
    effectiveShadowSize,
    effectiveShadowsEnabled: effectiveShadowSize > 0,
    effectiveAntialias,
    effectiveContactShadow,
    effectiveAoMode,
    effectiveAnisotropy,
    effectiveDofActive: false,
    supports4096Shadow,
    isFallback: reasons.length > 0,
    fallbackReasons: reasons,
  };
}

export interface MaterialAuditStats {
  materialsAudited: number;
  texturesUpdated: number;
  clampedSpecularCount: number;
  fixedDepthWriteCount: number;
}

/**
 * Runtime material audit for loaded GLBs, hair, characters, and world props (P2.5 PDF p. 4).
 * Enforces correct sRGB/linear texture colorSpace, mipmap/anisotropic filtering,
 * single tone-mapping, and opaque depthWrite while strictly preserving locked colors,
 * vertexColors, textures, alpha cutouts, and fitting.
 */
export function auditAndEnhanceObjectMaterials(
  root: THREE.Object3D,
  options: {
    maxAnisotropy: number;
    kind: 'character' | 'hair' | 'world' | 'glb_prop' | 'accessory';
  }
): MaterialAuditStats {
  const stats: MaterialAuditStats = {
    materialsAudited: 0,
    texturesUpdated: 0,
    clampedSpecularCount: 0,
    fixedDepthWriteCount: 0,
  };
  const targetAniso = Math.max(1, Math.min(8, Math.floor(options.maxAnisotropy || 1)));
  const seenMats = new Set<string>();
  const seenTex = new Set<string>();

  const updateTex = (tex: THREE.Texture | null | undefined, isColor: boolean) => {
    if (!tex || seenTex.has(tex.uuid)) return;
    seenTex.add(tex.uuid);
    let dirty = false;
    const expectedCs = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (tex.colorSpace !== expectedCs) {
      tex.colorSpace = expectedCs;
      dirty = true;
    }
    if (tex.anisotropy < targetAniso) {
      tex.anisotropy = targetAniso;
      dirty = true;
    }
    if (tex.generateMipmaps && tex.minFilter === THREE.LinearFilter) {
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      dirty = true;
    }
    if (dirty) {
      tex.needsUpdate = true;
      stats.texturesUpdated += 1;
    }
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (mesh.userData?.isAoStrip || mesh.userData?.isContactShadow || mesh.userData?.isWindowSky) {
      return;
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || seenMats.has(mat.uuid)) continue;
      seenMats.add(mat.uuid);
      stats.materialsAudited += 1;

      const std = mat as THREE.MeshStandardMaterial;
      if (std.isMeshStandardMaterial || (mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
        updateTex(std.map, true);
        updateTex(std.emissiveMap, true);
        updateTex(std.normalMap, false);
        updateTex(std.roughnessMap, false);
        updateTex(std.metalnessMap, false);
        updateTex(std.aoMap, false);
        updateTex(std.bumpMap, false);

        // Ensure scene result is tone-mapped once (never bypass ACES)
        if (std.toneMapped !== true) {
          std.toneMapped = true;
        }

        // Prevent solid opaque surfaces from accidentally disabling depthWrite
        const isTrueTransparent = std.transparent && std.opacity < 0.99 && std.alphaTest <= 0;
        if (!isTrueTransparent && std.depthWrite === false) {
          std.depthWrite = true;
          stats.fixedDepthWriteCount += 1;
        }

        // Balanced IBL environment intensity & anti-plastic roughness guard
        if (options.kind === 'hair') {
          if (std.envMapIntensity === undefined || std.envMapIntensity > 0.65) {
            std.envMapIntensity = 0.55;
          }
          if (!std.roughnessMap && std.roughness < 0.42) {
            std.roughness = 0.52;
            stats.clampedSpecularCount += 1;
          }
          if (!std.metalnessMap && std.metalness > 0.18) {
            std.metalness = 0.04;
            stats.clampedSpecularCount += 1;
          }
        } else if (options.kind === 'character') {
          if (std.envMapIntensity === undefined || std.envMapIntensity > 0.7) {
            std.envMapIntensity = 0.52;
          }
        } else if (options.kind === 'glb_prop' || options.kind === 'accessory') {
          if (std.envMapIntensity === undefined || std.envMapIntensity > 0.8) {
            std.envMapIntensity = 0.62;
          }
          if (!std.roughnessMap && !isTrueTransparent && std.roughness < 0.25 && std.metalness < 0.4) {
            std.roughness = 0.45;
            stats.clampedSpecularCount += 1;
          }
        } else if (options.kind === 'world') {
          if (std.envMapIntensity === undefined || std.envMapIntensity > 0.75) {
            std.envMapIntensity = isTrueTransparent ? 0.85 : 0.48;
          }
        }
      }
    }
  });

  return stats;
}

/**
 * Returns the visual baseline to restore when user clicks "Reset Visual" on a given scope.
 */
export function getBaselineLightingForScope(
  episode: KiboverseEpisodeRecord,
  scope: VisualEditScope,
  sceneId: string | null,
  shotId: string | null
): ShotLightingSpec3D | undefined {
  const snap = episode.resetBaselineSnapshot;
  if (!snap) return undefined;
  if (scope === 'episode') {
    return snap.visualSpec?.lighting ? { ...snap.visualSpec.lighting } : undefined;
  }
  if (scope === 'scene' && sceneId) {
    const sc = snap.scenes.find((s) => s.id === sceneId);
    return sc?.lightingSpec ? { ...sc.lightingSpec } : undefined;
  }
  if (scope === 'shot' && sceneId && shotId) {
    const sc = snap.scenes.find((s) => s.id === sceneId);
    const sh = sc?.shots.find((s) => s.id === shotId);
    return sh?.lightingSpec ? { ...sh.lightingSpec } : undefined;
  }
  return undefined;
}
