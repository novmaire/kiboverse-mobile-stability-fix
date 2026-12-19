import { drawNpcLayer, isNpcFace, NPC_FACES, NPC_EXPRESSIONS, type NpcFace } from './npcFace';
import type { FaceAccent, FaceParams } from './engine';

export type EyeDesignId =
  | NpcFace
  | 'original_lumi'
  | 'doll_eyes'
  | 'kawaii_eyes'
  | 'sweet_anime'
  | 'dreamy_eyes'
  | 'intimidating_face'
  | 'stoic_slit'
  | 'fang_smirk'
  | 'uwu_chibi'
  | 'calm_lavender'
  | 'fierce_slit'
  | 'fox_stoic'
  | 'editorial_gloss'
  | 'lilac_cat'
  | 'xd_tongue';

// Keep FaceStyleId alias for compatibility with existing imports
export type FaceStyleId = EyeDesignId;

export type BrowShapeMode = 'default' | 'natural' | 'arched' | 'straight' | 'soft';
export type BrowSlitMode = 'default' | 'none' | 'single' | 'double';

export type ExpressionKey =
  | 'netral'
  | 'senyum'
  | 'senang'
  | 'tertawa'
  | 'sedih'
  | 'menangis'
  | 'marah'
  | 'kesal'
  | 'terkejut'
  | 'takut'
  | 'bingung'
  | 'malu'
  | 'panik'
  | 'curiga'
  | 'bosan'
  | 'jutek'
  | 'berbicara'
  | 'khawatir'
  | 'kecewa'
  | 'wink'
  | 'berpikir'
  | 'mengantuk'
  | 'berkedip';

export interface EyeCustomConfig {
  size: number;               // 0.78 .. 1.26 (default 1.0)
  width: number;              // 0.78 .. 1.26 (default 1.0)
  height: number;             // 0.75 .. 1.28 (default 1.0)
  spacing: number;            // 0.82 .. 1.22 (default 1.0)
  offsetX: number;            // -16 .. 16 (base 512 px units, default 0)
  offsetY: number;            // -18 .. 18 (base 512 px units, default 0)
  tiltDeg: number;            // -16 .. 16 (default 0)
  irisColor: string;          // 'default' or '#hex'
  irisSize: number;           // 0.76 .. 1.24 (default 1.0)
  pupilSize: number;          // 0.65 .. 1.35 (default 1.0)
  lashLength: number;         // 0.65 .. 1.45 (default 1.0)
  lashThickness: number;      // 0.65 .. 1.45 (default 1.0)
  highlightIntensity: number; // 0.0 .. 1.4 (default 1.0)
  browShape: BrowShapeMode;   // default | natural | arched | straight | soft
  browThickness: number;      // 0.50 .. 4.20 (default 1.0)
  browSpacing: number;        // 0.70 .. 1.35 (default 1.0)
  browSlit: BrowSlitMode;     // default | none | single | double
  blushIntensity: number;     // 0.0 .. 1.4 (default 1.0)
}

export const DEFAULT_EYE_CUSTOM_CONFIG: EyeCustomConfig = {
  size: 1.0,
  width: 1.0,
  height: 1.0,
  spacing: 1.0,
  offsetX: 0,
  offsetY: 0,
  tiltDeg: 0,
  irisColor: 'default',
  irisSize: 1.0,
  pupilSize: 1.0,
  lashLength: 1.0,
  lashThickness: 1.0,
  highlightIntensity: 1.0,
  browShape: 'default',
  browThickness: 1.0,
  browSpacing: 1.0,
  browSlit: 'default',
  blushIntensity: 1.0,
};

export interface EyeDesignOption {
  id: EyeDesignId;
  label: string;
  subtitle: string;
  defaultIrisHex: string;
}

export const LEGACY_EYES: EyeDesignOption[] = [
  {
    id: 'original_lumi',
    label: 'Original Lumi',
    subtitle: 'Mata bulat manis asli Lumi',
    defaultIrisHex: '#281e22',
  },
  {
    id: 'doll_eyes',
    label: 'Doll Eyes',
    subtitle: 'Almond besar, bulu mata lentik & elegan',
    defaultIrisHex: '#100e12',
  },
  {
    id: 'kawaii_eyes',
    label: 'Kawaii Eyes',
    subtitle: 'Bulat besar, cokelat hangat & kilau hati',
    defaultIrisHex: '#2f1c18',
  },
  {
    id: 'sweet_anime',
    label: 'Sweet Anime Eyes',
    subtitle: 'Almond runcing, gradasi abu & kilau bintang',
    defaultIrisHex: '#18161d',
  },
  {
    id: 'dreamy_eyes',
    label: 'Dreamy Eyes',
    subtitle: 'Sayu pink sakura, pupil V & bulu mata runcing',
    defaultIrisHex: '#d48fb0',
  },
  {
    id: 'intimidating_face',
    label: 'Intimidating Face',
    subtitle: 'Tatapan half-lid dingin, iris hitam & alis slit',
    defaultIrisHex: '#121116',
  },
  {
    id: 'stoic_slit',
    label: 'Stoic Slit',
    subtitle: 'Tatapan datar tajam, alis tebal berslit & mulut kalem',
    defaultIrisHex: '#16151a',
  },
  {
    id: 'fang_smirk',
    label: 'Fang Smirk',
    subtitle: 'Mata tajam pupil vertikal, alis 2 slit & seringai taring',
    defaultIrisHex: '#4f4d57',
  },
  {
    id: 'uwu_chibi',
    label: 'Cute UwU',
    subtitle: 'Mata bulat chibi besar, alis titik & senyum :3',
    defaultIrisHex: '#0b0a0e',
  },
  {
    id: 'calm_lavender',
    label: 'Calm Lavender',
    subtitle: 'Sklera lavender lembut, tatapan datar & alis cut dalam',
    defaultIrisHex: '#14131a',
  },
  {
    id: 'fierce_slit',
    label: 'Fierce Brow Slit',
    subtitle: 'Alis tebal 2 slit kanan-kiri, sorot tajam & cemberut',
    defaultIrisHex: '#0d0c11',
  },
  {
    id: 'fox_stoic',
    label: 'Fox Stoic',
    subtitle: 'Alis tebal penuh berslit, mata sipit tajam & kalem',
    defaultIrisHex: '#0d0c12',
  },
  {
    id: 'editorial_gloss',
    label: 'Editorial Gaze',
    subtitle: 'Iris abu berkilau bawah, eyeliner winged & alis penuh',
    defaultIrisHex: '#28272e',
  },
  {
    id: 'lilac_cat',
    label: 'Lilac Cat Slit',
    subtitle: 'Iris ungu lilac pupil vertikal, shading mata & titik hidung',
    defaultIrisHex: '#946ba8',
  },
  {
    id: 'xd_tongue',
    label: 'Playful XD :D',
    subtitle: 'Mata >< ceria, alis titik miring & senyum :D lidah',
    defaultIrisHex: '#200f0b',
  },
];

export const EYE_DESIGN_OPTIONS: EyeDesignOption[] = [...LEGACY_EYES, ...NPC_FACES];
// Alias for existing UI imports
export const FACE_STYLE_OPTIONS = EYE_DESIGN_OPTIONS;

export const IRIS_COLOR_SWATCHES: Array<{ label: string; value: string; swatch: string }> = [
  { label: 'Bawaan', value: 'default', swatch: 'linear-gradient(135deg, #2d2226 50%, #d482b6 50%)' },
  { label: 'Hitam Obsidian', value: '#121015', swatch: '#121015' },
  { label: 'Cokelat Mocha', value: '#3b241d', swatch: '#3b241d' },
  { label: 'Pink Sakura', value: '#d47cb2', swatch: '#d47cb2' },
  { label: 'Ungu Lavender', value: '#8d6cc4', swatch: '#8d6cc4' },
  { label: 'Biru Langit', value: '#4e84c4', swatch: '#4e84c4' },
  { label: 'Hijau Mint', value: '#4a9880', swatch: '#4a9880' },
  { label: 'Amber Madu', value: '#b87634', swatch: '#b87634' },
];

export const BROW_SHAPE_OPTIONS: Array<{ id: BrowShapeMode; label: string }> = [
  { id: 'default', label: 'Bawaan' },
  { id: 'natural', label: 'Natural' },
  { id: 'arched', label: 'Melengkung' },
  { id: 'straight', label: 'Lurus' },
  { id: 'soft', label: 'Lembut' },
];

export const BROW_SLIT_OPTIONS: Array<{ id: BrowSlitMode; label: string }> = [
  { id: 'default', label: 'Bawaan' },
  { id: 'none', label: 'Tanpa Slit' },
  { id: 'single', label: '1 Slit' },
  { id: 'double', label: '2 Slit' },
];

export const DEFAULT_FACE_STYLE: EyeDesignId = 'sweet_anime';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function sanitizeFaceStyle(style: unknown): EyeDesignId {
  if (typeof style !== 'string') return DEFAULT_FACE_STYLE;
  if (EYE_DESIGN_OPTIONS.some((f) => f.id === style)) {
    return style as EyeDesignId;
  }
  // Seamless upgrade from earlier style IDs
  const legacyMap: Record<string, EyeDesignId> = {
    lumi_classic: 'original_lumi',
    doe_lashes: 'doll_eyes',
    soft_uwu: 'kawaii_eyes',
    starlight_anime: 'sweet_anime',
    sakura_gaze: 'dreamy_eyes',
  };
  return legacyMap[style] ?? DEFAULT_FACE_STYLE;
}

export function sanitizeEyeCustomConfig(raw: Partial<EyeCustomConfig> | undefined): EyeCustomConfig {
  const validBrow: BrowShapeMode[] = ['default', 'natural', 'arched', 'straight', 'soft'];
  const validSlit: BrowSlitMode[] = ['default', 'none', 'single', 'double'];
  const irisRaw = typeof raw?.irisColor === 'string' ? raw.irisColor.trim() : 'default';
  const irisColor =
    irisRaw === 'default' || /^#[0-9a-fA-F]{6}$/.test(irisRaw) ? irisRaw : 'default';

  return {
    size: clamp(raw?.size ?? DEFAULT_EYE_CUSTOM_CONFIG.size, 0.78, 1.26),
    width: clamp(raw?.width ?? DEFAULT_EYE_CUSTOM_CONFIG.width, 0.78, 1.26),
    height: clamp(raw?.height ?? DEFAULT_EYE_CUSTOM_CONFIG.height, 0.75, 1.28),
    spacing: clamp(raw?.spacing ?? DEFAULT_EYE_CUSTOM_CONFIG.spacing, 0.82, 1.22),
    offsetX: clamp(raw?.offsetX ?? DEFAULT_EYE_CUSTOM_CONFIG.offsetX, -16, 16),
    offsetY: clamp(raw?.offsetY ?? DEFAULT_EYE_CUSTOM_CONFIG.offsetY, -18, 18),
    tiltDeg: clamp(raw?.tiltDeg ?? DEFAULT_EYE_CUSTOM_CONFIG.tiltDeg, -16, 16),
    irisColor,
    irisSize: clamp(raw?.irisSize ?? DEFAULT_EYE_CUSTOM_CONFIG.irisSize, 0.76, 1.24),
    pupilSize: clamp(raw?.pupilSize ?? DEFAULT_EYE_CUSTOM_CONFIG.pupilSize, 0.65, 1.35),
    lashLength: clamp(raw?.lashLength ?? DEFAULT_EYE_CUSTOM_CONFIG.lashLength, 0.65, 1.45),
    lashThickness: clamp(raw?.lashThickness ?? DEFAULT_EYE_CUSTOM_CONFIG.lashThickness, 0.65, 1.45),
    highlightIntensity: clamp(
      raw?.highlightIntensity ?? DEFAULT_EYE_CUSTOM_CONFIG.highlightIntensity,
      0,
      1.4
    ),
    browShape:
      raw?.browShape && validBrow.includes(raw.browShape)
        ? raw.browShape
        : DEFAULT_EYE_CUSTOM_CONFIG.browShape,
    browThickness: clamp(raw?.browThickness ?? DEFAULT_EYE_CUSTOM_CONFIG.browThickness, 0.5, 4.2),
    browSpacing: clamp(raw?.browSpacing ?? DEFAULT_EYE_CUSTOM_CONFIG.browSpacing, 0.70, 1.35),
    browSlit:
      raw?.browSlit && validSlit.includes(raw.browSlit)
        ? raw.browSlit
        : DEFAULT_EYE_CUSTOM_CONFIG.browSlit,
    blushIntensity: clamp(raw?.blushIntensity ?? DEFAULT_EYE_CUSTOM_CONFIG.blushIntensity, 0, 1.4),
  };
}

/**
 * Continuous parametric expression state — smoothly interpolated over time so every
 * expression, blink, gaze movement, and lip-sync frame transitions organically without snapping.
 */
export interface FaceAnimState {
  lidOpen: number;       // 0 (closed) .. 1 (normal) .. 1.22 (wide)
  closedCurve: number;   // 0 (blink/relaxed downward close) .. 1 (cheerful laugh ^ arc)
  upperDroop: number;    // -1 (sad droop) .. 0 (neutral) .. +1 (angry slant)
  lowerSquint: number;   // 0 .. 1 (cheek push / squint bottom lid)
  irisScale: number;     // 0.60 .. 1.08
  pupilScale: number;    // 0.55 .. 1.25
  tearAmount: number;    // 0 .. 1 (0.45 glassy sedih, 1.0 menangis stream)
  browHeight: number;    // -0.8 .. +1.0
  browTilt: number;      // -1 (sad/worried) .. +1 (angry)
  browAsym: number;      // 0 .. 1 (one brow up for bingung/curiga/jutek/wink/berpikir)
  blushLevel: number;    // 0.2 .. 0.9
  blushLines: number;    // 0 .. 1
  mouthSmile: number;    // -1 (frown) .. 0 (neutral) .. +1 (smile)
  mouthOpen: number;     // 0 .. 1
  mouthO: number;        // 0 .. 1
  mouthWavy: number;     // 0 .. 1
  mouthFlat: number;     // 0 .. 1
  mouthPinch: number;    // 0 .. 1 (sideways scrunched grumpy mouth for Kesal)
  mouthSmirk: number;    // 0 .. 1 (asymmetric playful smirk for Menggoda/Wink)
  winkAmount: number;    // 0 .. 1 (closes single eye smoothly while preserving other eye)
  paleFactor: number;    // 0 .. 1 (subtle cool pale skin tint for Takut)
  gazeX: number;         // -1 .. +1
  gazeY: number;         // -1 .. +1
}

export interface ExpressionPresetDef {
  key: ExpressionKey;
  label: string;
  accent: FaceAccent;
  speaking?: boolean;
  target: FaceAnimState;
}

export const EXPRESSION_PRESETS: ExpressionPresetDef[] = [
  {
    key: 'netral',
    label: 'Netral',
    accent: 'none',
    target: {
      lidOpen: 1.0, closedCurve: 0, upperDroop: 0, lowerSquint: 0,
      irisScale: 1.0, pupilScale: 1.0, tearAmount: 0,
      browHeight: 0, browTilt: 0, browAsym: 0,
      blushLevel: 0.44, blushLines: 0,
      mouthSmile: 0.42, mouthOpen: 0, mouthO: 0, mouthWavy: 0, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0, gazeY: 0,
    },
  },
  {
    key: 'senyum',
    label: 'Senyum',
    accent: 'none',
    target: {
      lidOpen: 0.94, closedCurve: 0.35, upperDroop: 0, lowerSquint: 0.30,
      irisScale: 1.03, pupilScale: 1.05, tearAmount: 0,
      browHeight: 0.25, browTilt: 0, browAsym: 0,
      blushLevel: 0.54, blushLines: 0,
      mouthSmile: 0.86, mouthOpen: 0, mouthO: 0, mouthWavy: 0, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0, gazeY: 0,
    },
  },
  {
    key: 'senang',
    label: 'Senang',
    accent: 'none',
    target: {
      lidOpen: 1.12, closedCurve: 0.25, upperDroop: 0, lowerSquint: 0.16,
      irisScale: 1.06, pupilScale: 1.12, tearAmount: 0,
      browHeight: 0.68, browTilt: 0, browAsym: 0,
      blushLevel: 0.62, blushLines: 0,
      mouthSmile: 1.0, mouthOpen: 0.72, mouthO: 0, mouthWavy: 0, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0, gazeY: -0.06,
    },
  },
  {
    key: 'tertawa',
    label: 'Tertawa',
    accent: 'none',
    target: {
      lidOpen: 0.0, closedCurve: 1.0, upperDroop: 0, lowerSquint: 0.5,
      irisScale: 1.0, pupilScale: 1.0, tearAmount: 0,
      browHeight: 0.65, browTilt: 0, browAsym: 0,
      blushLevel: 0.68, blushLines: 0,
      mouthSmile: 1.0, mouthOpen: 0.92, mouthO: 0, mouthWavy: 0, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0, gazeY: 0,
    },
  },
  {
    key: 'sedih',
    label: 'Sedih',
    accent: 'none',
    target: {
      lidOpen: 0.88, closedCurve: 0, upperDroop: -0.75, lowerSquint: 0.14,
      irisScale: 0.96, pupilScale: 1.05, tearAmount: 0.45,
      browHeight: 0.10, browTilt: -0.82, browAsym: 0,
      blushLevel: 0.36, blushLines: 0,
      mouthSmile: -0.76, mouthOpen: 0, mouthO: 0, mouthWavy: 0, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0, gazeY: 0.20,
    },
  },
  {
    key: 'menangis',
    label: 'Menangis',
    accent: 'none',
    target: {
      lidOpen: 0.50, closedCurve: 0, upperDroop: -0.95, lowerSquint: 0.44,
      irisScale: 0.92, pupilScale: 1.12, tearAmount: 1.0,
      browHeight: 0.25, browTilt: -1.0, browAsym: 0,
      blushLevel: 0.62, blushLines: 0,
      mouthSmile: -0.92, mouthOpen: 0.66, mouthO: 0, mouthWavy: 0.72, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0, gazeY: 0.16,
    },
  },
  {
    key: 'marah',
    label: 'Marah',
    accent: 'none',
    target: {
      lidOpen: 0.86, closedCurve: 0, upperDroop: 0.95, lowerSquint: 0.20,
      irisScale: 0.92, pupilScale: 0.82, tearAmount: 0,
      browHeight: -0.35, browTilt: 1.0, browAsym: 0,
      blushLevel: 0.46, blushLines: 0,
      mouthSmile: -0.82, mouthOpen: 0.16, mouthO: 0, mouthWavy: 0, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0, gazeY: 0,
    },
  },
  {
    key: 'kesal',
    label: 'Kesal',
    accent: 'none',
    target: {
      lidOpen: 0.66, closedCurve: 0, upperDroop: 0.68, lowerSquint: 0.34,
      irisScale: 0.94, pupilScale: 0.88, tearAmount: 0,
      browHeight: -0.22, browTilt: 0.78, browAsym: 0,
      blushLevel: 0.40, blushLines: 0,
      mouthSmile: -0.45, mouthOpen: 0, mouthO: 0, mouthWavy: 0, mouthFlat: 0,
      mouthPinch: 1.0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: -0.22, gazeY: -0.06,
    },
  },
  {
    key: 'terkejut',
    label: 'Terkejut',
    accent: 'none',
    target: {
      lidOpen: 1.20, closedCurve: 0, upperDroop: 0, lowerSquint: 0,
      irisScale: 0.84, pupilScale: 0.78, tearAmount: 0,
      browHeight: 0.92, browTilt: 0, browAsym: 0,
      blushLevel: 0.44, blushLines: 0,
      mouthSmile: 0, mouthOpen: 0, mouthO: 1.0, mouthWavy: 0, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0, gazeY: 0,
    },
  },
  {
    key: 'takut',
    label: 'Takut',
    accent: 'none',
    target: {
      lidOpen: 1.18, closedCurve: 0, upperDroop: -0.62, lowerSquint: 0.10,
      irisScale: 0.68, pupilScale: 0.60, tearAmount: 0.30,
      browHeight: 0.62, browTilt: -0.88, browAsym: 0,
      blushLevel: 0.18, blushLines: 0,
      mouthSmile: -0.35, mouthOpen: 0.34, mouthO: 0, mouthWavy: 0.92, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0.85,
      gazeX: 0, gazeY: 0.08,
    },
  },
  {
    key: 'bingung',
    label: 'Bingung',
    accent: 'none',
    target: {
      lidOpen: 0.96, closedCurve: 0, upperDroop: 0, lowerSquint: 0,
      irisScale: 0.98, pupilScale: 0.95, tearAmount: 0,
      browHeight: 0.18, browTilt: -0.20, browAsym: 0.95,
      blushLevel: 0.40, blushLines: 0,
      mouthSmile: 0, mouthOpen: 0, mouthO: 0, mouthWavy: 0.2, mouthFlat: 0.88,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0.36, gazeY: -0.18,
    },
  },
  {
    key: 'malu',
    label: 'Malu',
    accent: 'none',
    target: {
      lidOpen: 0.74, closedCurve: 0.32, upperDroop: -0.38, lowerSquint: 0.38,
      irisScale: 1.02, pupilScale: 1.08, tearAmount: 0.18,
      browHeight: 0.12, browTilt: -0.58, browAsym: 0,
      blushLevel: 0.84, blushLines: 1.0,
      mouthSmile: 0.15, mouthOpen: 0, mouthO: 0, mouthWavy: 0.95, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: -0.32, gazeY: 0.16,
    },
  },
  {
    key: 'khawatir',
    label: 'Khawatir',
    accent: 'none',
    target: {
      lidOpen: 0.92, closedCurve: 0, upperDroop: -0.52, lowerSquint: 0.12,
      irisScale: 0.88, pupilScale: 0.86, tearAmount: 0.16,
      browHeight: 0.46, browTilt: -0.84, browAsym: 0,
      blushLevel: 0.36, blushLines: 0,
      mouthSmile: -0.46, mouthOpen: 0.22, mouthO: 0, mouthWavy: 0.38, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0.18,
      gazeX: -0.24, gazeY: 0.10,
    },
  },
  {
    key: 'kecewa',
    label: 'Kecewa',
    accent: 'none',
    target: {
      lidOpen: 0.56, closedCurve: 0, upperDroop: -0.48, lowerSquint: 0.20,
      irisScale: 0.96, pupilScale: 0.96, tearAmount: 0.10,
      browHeight: -0.10, browTilt: -0.56, browAsym: 0,
      blushLevel: 0.34, blushLines: 0,
      mouthSmile: -0.58, mouthOpen: 0, mouthO: 0, mouthWavy: 0, mouthFlat: 0.72,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0, gazeY: 0.24,
    },
  },
  {
    key: 'wink',
    label: 'Menggoda',
    accent: 'none',
    target: {
      lidOpen: 0.96, closedCurve: 0.24, upperDroop: 0, lowerSquint: 0.24,
      irisScale: 1.04, pupilScale: 1.06, tearAmount: 0,
      browHeight: 0.22, browTilt: 0, browAsym: 0.48,
      blushLevel: 0.64, blushLines: 0,
      mouthSmile: 0.76, mouthOpen: 0, mouthO: 0, mouthWavy: 0, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0.92, winkAmount: 1.0, paleFactor: 0,
      gazeX: 0, gazeY: 0,
    },
  },
  {
    key: 'berpikir',
    label: 'Berpikir',
    accent: 'none',
    target: {
      lidOpen: 0.86, closedCurve: 0, upperDroop: 0.10, lowerSquint: 0.18,
      irisScale: 0.96, pupilScale: 0.94, tearAmount: 0,
      browHeight: -0.06, browTilt: 0.28, browAsym: 0.62,
      blushLevel: 0.34, blushLines: 0,
      mouthSmile: -0.06, mouthOpen: 0, mouthO: 0, mouthWavy: 0, mouthFlat: 0.92,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0.58, gazeY: -0.20,
    },
  },
  {
    key: 'panik',
    label: 'Panik',
    accent: 'none',
    target: {
      lidOpen: 1.18, closedCurve: 0, upperDroop: -0.52, lowerSquint: 0.06,
      irisScale: 0.64, pupilScale: 0.56, tearAmount: 0.30,
      browHeight: 0.62, browTilt: -0.95, browAsym: 0,
      blushLevel: 0.52, blushLines: 0,
      mouthSmile: -0.4, mouthOpen: 0.45, mouthO: 0.28, mouthWavy: 0.85, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0.45,
      gazeX: 0.22, gazeY: -0.05,
    },
  },
  {
    key: 'curiga',
    label: 'Curiga',
    accent: 'none',
    target: {
      lidOpen: 0.58, closedCurve: 0, upperDroop: 0.22, lowerSquint: 0.56,
      irisScale: 0.90, pupilScale: 0.85, tearAmount: 0,
      browHeight: -0.16, browTilt: 0.35, browAsym: 0.85,
      blushLevel: 0.32, blushLines: 0,
      mouthSmile: 0, mouthOpen: 0, mouthO: 0, mouthWavy: 0, mouthFlat: 0.95,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: -0.52, gazeY: 0,
    },
  },
  {
    key: 'bosan',
    label: 'Bosan',
    accent: 'none',
    target: {
      lidOpen: 0.54, closedCurve: 0, upperDroop: 0, lowerSquint: 0.14,
      irisScale: 0.96, pupilScale: 0.92, tearAmount: 0,
      browHeight: -0.18, browTilt: 0, browAsym: 0,
      blushLevel: 0.30, blushLines: 0,
      mouthSmile: -0.06, mouthOpen: 0, mouthO: 0, mouthWavy: 0, mouthFlat: 1.0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0.12, gazeY: 0.14,
    },
  },
  {
    key: 'jutek',
    label: 'Jutek',
    accent: 'none',
    target: {
      lidOpen: 0.64, closedCurve: 0, upperDroop: 0.58, lowerSquint: 0.38,
      irisScale: 0.92, pupilScale: 0.84, tearAmount: 0,
      browHeight: -0.12, browTilt: 0.62, browAsym: 0.72,
      blushLevel: 0.28, blushLines: 0,
      mouthSmile: -0.35, mouthOpen: 0, mouthO: 0, mouthWavy: 0, mouthFlat: 0.55,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0.50, gazeY: -0.10,
    },
  },
  {
    key: 'berbicara',
    label: 'Berbicara',
    accent: 'none',
    speaking: true,
    target: {
      lidOpen: 0.98, closedCurve: 0.18, upperDroop: 0, lowerSquint: 0.14,
      irisScale: 1.0, pupilScale: 1.0, tearAmount: 0,
      browHeight: 0.22, browTilt: 0, browAsym: 0,
      blushLevel: 0.48, blushLines: 0,
      mouthSmile: 0.45, mouthOpen: 0.45, mouthO: 0.15, mouthWavy: 0, mouthFlat: 0,
      mouthPinch: 0, mouthSmirk: 0, winkAmount: 0, paleFactor: 0,
      gazeX: 0, gazeY: 0,
    },
  },
];

const originalExpressions = EXPRESSION_PRESETS.slice();
EXPRESSION_PRESETS.push(
  { key: 'mengantuk', label: 'Mengantuk', accent: 'none',
    target: { ...originalExpressions[0].target, lidOpen: .32, mouthSmile: 0, gazeY: .45 } },
  { key: 'berkedip', label: 'Berkedip', accent: 'none',
    target: { ...originalExpressions[0].target, lidOpen: 0 } },
);
export function expressionsFor(style: EyeDesignId) {
  return isNpcFace(style) ? NPC_EXPRESSIONS.map(getExpressionPreset) : originalExpressions;
}

export function getExpressionPreset(key: ExpressionKey): ExpressionPresetDef {
  return EXPRESSION_PRESETS.find((e) => e.key === key) ?? EXPRESSION_PRESETS[0];
}

export function cloneAnimState(s: FaceAnimState): FaceAnimState {
  return { ...s };
}

export function blendExpressionAnimState(
  presetTarget: FaceAnimState,
  intensity = 1.0
): FaceAnimState {
  const t = clamp(Number.isFinite(intensity) ? intensity : 1.0, 0, 1);
  const neutral = EXPRESSION_PRESETS[0].target;
  if (t <= 0.001) return { ...neutral };
  if (t >= 0.999) return { ...presetTarget };
  return {
    lidOpen: neutral.lidOpen + (presetTarget.lidOpen - neutral.lidOpen) * t,
    closedCurve: neutral.closedCurve + (presetTarget.closedCurve - neutral.closedCurve) * t,
    upperDroop: neutral.upperDroop + (presetTarget.upperDroop - neutral.upperDroop) * t,
    lowerSquint: neutral.lowerSquint + (presetTarget.lowerSquint - neutral.lowerSquint) * t,
    irisScale: neutral.irisScale + (presetTarget.irisScale - neutral.irisScale) * t,
    pupilScale: neutral.pupilScale + (presetTarget.pupilScale - neutral.pupilScale) * t,
    tearAmount: neutral.tearAmount + (presetTarget.tearAmount - neutral.tearAmount) * t,
    browHeight: neutral.browHeight + (presetTarget.browHeight - neutral.browHeight) * t,
    browTilt: neutral.browTilt + (presetTarget.browTilt - neutral.browTilt) * t,
    browAsym: neutral.browAsym + (presetTarget.browAsym - neutral.browAsym) * t,
    blushLevel: neutral.blushLevel + (presetTarget.blushLevel - neutral.blushLevel) * t,
    blushLines: neutral.blushLines + (presetTarget.blushLines - neutral.blushLines) * t,
    mouthSmile: neutral.mouthSmile + (presetTarget.mouthSmile - neutral.mouthSmile) * t,
    mouthOpen: neutral.mouthOpen + (presetTarget.mouthOpen - neutral.mouthOpen) * t,
    mouthO: neutral.mouthO + (presetTarget.mouthO - neutral.mouthO) * t,
    mouthWavy: neutral.mouthWavy + (presetTarget.mouthWavy - neutral.mouthWavy) * t,
    mouthFlat: neutral.mouthFlat + (presetTarget.mouthFlat - neutral.mouthFlat) * t,
    mouthPinch: neutral.mouthPinch + (presetTarget.mouthPinch - neutral.mouthPinch) * t,
    mouthSmirk: neutral.mouthSmirk + (presetTarget.mouthSmirk - neutral.mouthSmirk) * t,
    winkAmount: neutral.winkAmount + (presetTarget.winkAmount - neutral.winkAmount) * t,
    paleFactor: neutral.paleFactor + (presetTarget.paleFactor - neutral.paleFactor) * t,
    gazeX: neutral.gazeX + (presetTarget.gazeX - neutral.gazeX) * t,
    gazeY: neutral.gazeY + (presetTarget.gazeY - neutral.gazeY) * t,
  };
}

/**
 * Converts legacy FaceParams (still supported by rig.face()) into a FaceAnimState.
 */
export function faceParamsToAnimState(opts: FaceParams = {}): FaceAnimState {
  const base = cloneAnimState(EXPRESSION_PRESETS[0].target);
  const eye = opts.eyes ?? 'normal';
  const mouth = opts.mouth ?? 'pout';
  const brow = opts.brow ?? 'neutral';

  if (eye === 'closed') {
    base.lidOpen = 0;
    base.closedCurve = 1.0;
  } else if (eye === 'wide') {
    base.lidOpen = 1.15;
    base.lowerSquint = 0.08;
  } else if (eye === 'panic') {
    base.lidOpen = 1.18;
    base.irisScale = 0.68;
    base.pupilScale = 0.60;
    base.upperDroop = -0.45;
  } else if (eye === 'half') {
    base.lidOpen = 0.58;
    base.lowerSquint = 0.25;
  } else if (eye === 'shy') {
    base.lidOpen = 0.74;
    base.closedCurve = 0.3;
    base.upperDroop = -0.35;
    base.lowerSquint = 0.35;
  } else if (eye === 'sad') {
    base.lidOpen = 0.88;
    base.upperDroop = -0.75;
    base.tearAmount = 0.45;
  } else if (eye === 'angry') {
    base.lidOpen = 0.86;
    base.upperDroop = 0.95;
  }

  if (brow === 'up') base.browHeight = 0.72;
  else if (brow === 'sad') base.browTilt = -0.82;
  else if (brow === 'worried') {
    base.browHeight = 0.45;
    base.browTilt = -0.92;
  } else if (brow === 'angry') {
    base.browHeight = -0.3;
    base.browTilt = 1.0;
  } else if (brow === 'confused') {
    base.browAsym = 0.95;
  }

  if (mouth === 'smile') {
    base.mouthSmile = 0.86;
    base.mouthOpen = 0;
  } else if (mouth === 'grin') {
    base.mouthSmile = 1.0;
    base.mouthOpen = 0.72;
  } else if (mouth === 'open') {
    base.mouthSmile = 1.0;
    base.mouthOpen = 0.92;
  } else if (mouth === 'o') {
    base.mouthO = 1.0;
  } else if (mouth === 'frown') {
    base.mouthSmile = -0.78;
  } else if (mouth === 'wavy') {
    base.mouthWavy = 0.92;
  } else if (mouth === 'flat') {
    base.mouthFlat = 0.95;
  } else if (mouth === 'talk') {
    base.mouthOpen = 0.45;
  }

  if (typeof opts.blush === 'number') base.blushLevel = opts.blush;
  if (opts.blushLines) base.blushLines = 1.0;
  if (typeof opts.lx === 'number') base.gazeX = opts.lx;
  if (typeof opts.ly === 'number') base.gazeY = opts.ly;

  return base;
}

const SKIN_HEX = '#ecc0a3';

// Color helper for iris gradient creation
function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [40, 30, 34];
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(hex: string, target: [number, number, number], t: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const nr = Math.round(r + (target[0] - r) * t);
  const ng = Math.round(g + (target[1] - g) * t);
  const nb = Math.round(b + (target[2] - b) * t);
  return `rgb(${nr}, ${ng}, ${nb})`;
}

function drawFourPointStar(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha = 1
) {
  if (alpha <= 0.01) return;
  g.save();
  g.globalAlpha *= clamp(alpha, 0, 1);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(x, y - ry);
  g.quadraticCurveTo(x + rx * 0.22, y - ry * 0.22, x + rx, y);
  g.quadraticCurveTo(x + rx * 0.22, y + ry * 0.22, x, y + ry);
  g.quadraticCurveTo(x - rx * 0.22, y + ry * 0.22, x - rx, y);
  g.quadraticCurveTo(x - rx * 0.22, y - ry * 0.22, x, y - ry);
  g.closePath();
  g.fill();
  g.restore();
}

function drawHeartHighlight(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  alpha = 1
) {
  if (alpha <= 0.01) return;
  g.save();
  g.globalAlpha *= clamp(alpha, 0, 1);
  g.translate(x, y);
  g.fillStyle = '#fff9fb';
  g.beginPath();
  g.moveTo(0, size * 0.65);
  g.bezierCurveTo(-size * 1.15, -size * 0.05, -size * 0.72, -size * 0.98, 0, -size * 0.34);
  g.bezierCurveTo(size * 0.72, -size * 0.98, size * 1.15, -size * 0.05, 0, size * 0.65);
  g.closePath();
  g.fill();
  g.restore();
}

// Shared design-aware skin base + blush on 1024x1024 face canvas
function drawSkinAndBlush(
  g: CanvasRenderingContext2D,
  design: EyeDesignId,
  anim: FaceAnimState,
  cfg: EyeCustomConfig,
  skinColor?: string
) {
  const w = 1024;
  const h = 1024;
  const rawSkin =
    typeof skinColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(skinColor.trim())
      ? skinColor.trim()
      : SKIN_HEX;
  const baseSkin =
    anim.paleFactor > 0.02
      ? mixHex(rawSkin, [242, 232, 238], clamp(anim.paleFactor * 0.24, 0, 0.28))
      : rawSkin;
  g.clearRect(0, 0, w, h);
  g.fillStyle = baseSkin;
  g.fillRect(0, 0, w, h);

  const isLowBlushRef =
    design === 'stoic_slit' ||
    design === 'fang_smirk' ||
    design === 'fierce_slit' ||
    design === 'fox_stoic' ||
    design === 'editorial_gloss' ||
    design === 'lilac_cat' ||
    design === 'xd_tongue';
  const rawBlushAlpha = clamp(
    anim.blushLevel * cfg.blushIntensity * (1 - clamp(anim.paleFactor, 0, 1) * 0.45),
    0,
    0.92
  );
  const blushAlpha =
    design === 'intimidating_face' && anim.blushLines < 0.05
      ? rawBlushAlpha * 0.58
      : design === 'calm_lavender' && anim.blushLines < 0.05
      ? rawBlushAlpha * (cfg.blushIntensity > 1.05 ? 0.56 : 0.34)
      : isLowBlushRef && anim.blushLines < 0.05
      ? rawBlushAlpha * (cfg.blushIntensity > 1.05 ? 0.52 : 0.10)
      : design === 'uwu_chibi'
      ? clamp(rawBlushAlpha * 1.28, 0, 0.90)
      : rawBlushAlpha;
  if (blushAlpha > 0.01) {
    const blushY =
      (design === 'original_lumi'
        ? 696
        : design === 'dreamy_eyes'
        ? 688
        : design === 'intimidating_face' || design === 'calm_lavender'
        ? 676
        : design === 'uwu_chibi'
        ? 694
        : 680) +
      cfg.offsetY * 1.1;
    const blushX =
      (design === 'original_lumi'
        ? 232
        : design === 'intimidating_face' || design === 'uwu_chibi' || design === 'calm_lavender'
        ? 248
        : 236) * cfg.spacing;
    const blushR =
      design === 'dreamy_eyes' || design === 'uwu_chibi'
        ? 148
        : design === 'intimidating_face' || design === 'calm_lavender'
        ? 142
        : 134;
    const blushRgb =
      design === 'dreamy_eyes'
        ? '234, 134, 168'
        : design === 'doll_eyes'
        ? '242, 128, 146'
        : design === 'intimidating_face' || design === 'calm_lavender' || design === 'fierce_slit'
        ? '214, 128, 92'
        : design === 'uwu_chibi'
        ? '226, 126, 128'
        : '238, 118, 132';

    for (const s of [-1, 1] as const) {
      const cx = 512 + cfg.offsetX * 2 + s * blushX;
      const bGrad = g.createRadialGradient(cx, blushY, 16, cx, blushY, blushR);
      bGrad.addColorStop(0, `rgba(${blushRgb}, ${blushAlpha})`);
      bGrad.addColorStop(0.60, `rgba(${blushRgb}, ${blushAlpha * 0.42})`);
      bGrad.addColorStop(1, `rgba(${blushRgb}, 0)`);
      g.fillStyle = bGrad;
      g.beginPath();
      g.ellipse(cx, blushY, blushR, 82, 0, 0, Math.PI * 2);
      g.fill();

      // Kawaii Eyes signature cute white // blush strokes
      if (design === 'kawaii_eyes' && cfg.blushIntensity > 0.15) {
        g.save();
        g.strokeStyle = `rgba(255, 250, 252, ${clamp(0.76 * cfg.blushIntensity, 0, 0.95)})`;
        g.lineWidth = 6.2;
        g.lineCap = 'round';
        for (const ox of [-18, 6]) {
          g.beginPath();
          g.moveTo(cx + ox - 8, blushY + 12);
          g.lineTo(cx + ox + 10, blushY - 12);
          g.stroke();
        }
        g.restore();
      }

      // Shy/Malu diagonal crimson blush lines
      if (anim.blushLines > 0.05) {
        g.save();
        g.strokeStyle = `rgba(222, 82, 98, ${0.85 * anim.blushLines})`;
        g.lineWidth = 8.5;
        g.lineCap = 'round';
        for (const ox of [-44, 0, 44]) {
          g.beginPath();
          g.moveTo(cx + ox - 12, blushY + 20);
          g.lineTo(cx + ox + 16, blushY - 20);
          g.stroke();
        }
        g.restore();
      }
    }
  }
}

/**
 * Preserves Lumi's authentic minimal nose & cute mouth across all expressions & lip-sync,
 * while rendering design-authentic mouths (stoic frown, fang smirk with teeth, :3 cat smile)
 * for the corresponding face styles!
 */
function drawLumiNoseAndMouth(
  g: CanvasRenderingContext2D,
  anim: FaceAnimState,
  design: EyeDesignId = DEFAULT_FACE_STYLE
) {
  const isCleanRefStyle =
    design === 'stoic_slit' ||
    design === 'fang_smirk' ||
    design === 'uwu_chibi' ||
    design === 'calm_lavender' ||
    design === 'fierce_slit' ||
    design === 'fox_stoic' ||
    design === 'editorial_gloss' ||
    design === 'lilac_cat' ||
    design === 'xd_tongue';

  if (design === 'lilac_cat') {
    // Subtle soft pale nose-bridge contour + signature tiny vertical dark nose-tip tick (IMG_2409)
    const nGrad = g.createRadialGradient(512, 668, 6, 512, 668, 52);
    nGrad.addColorStop(0, 'rgba(255, 248, 246, 0.38)');
    nGrad.addColorStop(1, 'rgba(255, 248, 246, 0)');
    g.fillStyle = nGrad;
    g.beginPath();
    g.moveTo(476, 650);
    g.quadraticCurveTo(512, 642, 548, 650);
    g.quadraticCurveTo(532, 692, 512, 696);
    g.quadraticCurveTo(492, 692, 476, 650);
    g.closePath();
    g.fill();

    g.fillStyle = '#18151d';
    g.beginPath();
    g.ellipse(512, 702, 3.6, 8.2, 0, 0, Math.PI * 2);
    g.fill();
  } else {
    // Subtle Lumi nose shadow (ultra-minimal on clean Roblox ref faces)
    g.fillStyle = isCleanRefStyle ? 'rgba(182, 120, 108, 0.06)' : 'rgba(192, 122, 108, 0.28)';
    g.beginPath();
    g.ellipse(512, 672, 14, 9, 0, 0, Math.PI * 2);
    g.fill();
  }

  const my = 768;
  g.save();
  g.strokeStyle = isCleanRefStyle ? '#151319' : '#3d2320';
  g.fillStyle = '#682a2e';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = isCleanRefStyle ? 9.5 : 12;

  if (anim.mouthO > 0.45) {
    // Round O mouth (Terkejut)
    const rx = 24 * (0.7 + anim.mouthO * 0.35);
    const ry = 30 * (0.7 + anim.mouthO * 0.35);
    g.beginPath();
    g.ellipse(512, my + 4, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#eb8490';
    g.beginPath();
    g.ellipse(512, my + 18, rx * 0.54, ry * 0.32, 0, 0, Math.PI * 2);
    g.fill();
  } else if (anim.mouthPinch > 0.38) {
    // Pinched sideways grumpy mouth (Kesal)
    const pinchW = 28 + anim.mouthPinch * 6;
    const midDip = 6 * anim.mouthPinch;
    g.beginPath();
    g.moveTo(512 - pinchW, my - 5);
    g.quadraticCurveTo(512 - pinchW * 0.35, my + 3 + midDip, 512, my + 4);
    g.quadraticCurveTo(512 + pinchW * 0.35, my + 3 + midDip, 512 + pinchW, my - 5);
    g.moveTo(512 - pinchW * 0.85, my + 11);
    g.quadraticCurveTo(512, my + 5, 512 + pinchW * 0.85, my + 11);
    g.stroke();
  } else if (anim.mouthSmirk > 0.35 && anim.mouthOpen < 0.25) {
    // Playful asymmetric tilted smirk (Menggoda / Wink)
    const smW = 36 + anim.mouthSmirk * 10;
    const tilt = 14 * anim.mouthSmirk;
    g.beginPath();
    g.moveTo(512 - smW * 0.82, my + 6);
    g.quadraticCurveTo(512 + smW * 0.12, my + 16 + anim.mouthSmile * 8, 512 + smW, my - tilt);
    g.stroke();
  } else if (anim.mouthWavy > 0.45 && anim.mouthOpen >= 0.16 && anim.mouthSmile > -0.55) {
    // Irregular trembling open mouth (Takut / Panik)
    const halfW = 36 + anim.mouthOpen * 18;
    const amp = 7.5 * anim.mouthWavy;
    const hHalf = 11 + anim.mouthOpen * 16;
    g.beginPath();
    g.moveTo(512 - halfW, my + 4);
    g.bezierCurveTo(
      512 - halfW * 0.45,
      my - hHalf + amp,
      512 - halfW * 0.12,
      my - hHalf * 0.4 - amp,
      512,
      my - hHalf * 0.55
    );
    g.bezierCurveTo(
      512 + halfW * 0.18,
      my - hHalf * 0.4 + amp,
      512 + halfW * 0.45,
      my - hHalf - amp,
      512 + halfW,
      my + 3
    );
    g.bezierCurveTo(
      512 + halfW * 0.55,
      my + hHalf + amp,
      512 + halfW * 0.15,
      my + hHalf * 0.6 - amp * 0.5,
      512,
      my + hHalf * 0.72
    );
    g.bezierCurveTo(
      512 - halfW * 0.15,
      my + hHalf * 0.6 + amp * 0.5,
      512 - halfW * 0.55,
      my + hHalf - amp,
      512 - halfW,
      my + 4
    );
    g.closePath();
    g.fillStyle = '#924045';
    g.fill();
    g.stroke();
  } else if (anim.mouthWavy > 0.45 && anim.mouthOpen < 0.16) {
    // Wavy cute mouth (Malu)
    const amp = 14 * anim.mouthWavy;
    g.beginPath();
    g.moveTo(468, my + 4);
    g.quadraticCurveTo(490, my + 4 + amp, 512, my + 2);
    g.quadraticCurveTo(534, my + 4 + amp, 556, my + 4);
    g.stroke();
  } else if (
    design === 'xd_tongue' &&
    anim.mouthSmile >= -0.05 &&
    anim.mouthFlat <= 0.45
  ) {
    // Signature Playful XD :D tilted open mouth with coral-salmon tongue (IMG_2414)
    const openBoost = anim.mouthOpen > 0.12 ? 0.88 + anim.mouthOpen * 0.24 : 1.0;
    const mScale = (1.0 + Math.max(0, anim.mouthSmile - 0.42) * 0.18) * openBoost;
    g.save();
    g.translate(510, my + 16);
    g.scale(mScale, mScale);

    const traceTongueMouth = () => {
      g.beginPath();
      g.moveTo(-48, -34);
      g.quadraticCurveTo(-8, -8, 42, -26);
      g.bezierCurveTo(22, 22, -4, 68, -42, 70);
      g.bezierCurveTo(-76, 68, -68, 12, -48, -34);
      g.closePath();
    };

    // Deep terracotta mouth interior
    g.save();
    traceTongueMouth();
    g.fillStyle = '#993026';
    g.fill();
    g.clip();

    // Bright coral-salmon rounded tongue in lower pouch
    g.fillStyle = '#dc685c';
    g.beginPath();
    g.ellipse(-28, 36, 46, 36, -0.32, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // Crisp espresso-black outline + playful outer smile wing
    g.strokeStyle = '#200f0b';
    g.lineWidth = 8.0;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    traceTongueMouth();
    g.stroke();

    // Small outer right cheek corner flick extending slightly from top curve
    g.beginPath();
    g.moveTo(42, -26);
    g.quadraticCurveTo(52, -30, 58, -34);
    g.stroke();

    g.restore();
  } else if (anim.mouthOpen > 0.12) {
    // Open expressive mouth (Senang, Tertawa, Menangis, Khawatir, Berbicara lip-sync)
    if (anim.mouthSmile < -0.35) {
      // Downward-arched crying / worried open mouth (NEVER smile!)
      const halfW = 34 + anim.mouthOpen * 22;
      const topArchY = my - 12 - anim.mouthOpen * 8;
      const cornerY = my + 14 + Math.abs(anim.mouthSmile) * 10;
      const botMidY = cornerY + 12 + anim.mouthOpen * 18;
      const tremble = anim.mouthWavy * 6;

      g.beginPath();
      g.moveTo(512 - halfW, cornerY);
      g.quadraticCurveTo(512, topArchY, 512 + halfW, cornerY);
      g.bezierCurveTo(
        512 + halfW * 0.55,
        botMidY + tremble,
        512 + halfW * 0.18,
        botMidY - tremble,
        512,
        botMidY + tremble * 0.4
      );
      g.bezierCurveTo(
        512 - halfW * 0.18,
        botMidY - tremble,
        512 - halfW * 0.55,
        botMidY + tremble,
        512 - halfW,
        cornerY
      );
      g.closePath();
      g.fillStyle = '#732d32';
      g.fill();
      g.stroke();

      if (anim.mouthOpen > 0.35) {
        g.fillStyle = '#e87e8a';
        g.beginPath();
        g.ellipse(512, botMidY - 7, halfW * 0.44, 9, 0, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      const halfW = 36 + anim.mouthOpen * 22 + Math.max(0, anim.mouthSmile) * 6;
      const depth = 16 + anim.mouthOpen * 36;
      const cornerY = my - 4 - anim.mouthSmile * 10;
      const topMidY = my - 10 + (anim.mouthSmile < 0 ? 12 : 0);

      g.beginPath();
      g.moveTo(512 - halfW, cornerY);
      g.quadraticCurveTo(512, topMidY, 512 + halfW, cornerY);
      g.quadraticCurveTo(512 + halfW * 0.82, my + depth, 512, my + depth);
      g.quadraticCurveTo(512 - halfW * 0.82, my + depth, 512 - halfW, cornerY);
      g.closePath();
      g.fill();
      g.stroke();

      if (anim.mouthSmile > 0.25 && anim.mouthOpen > 0.35) {
        g.fillStyle = '#ffffff';
        g.fillRect(512 - halfW * 0.65, topMidY + 3, halfW * 1.3, 12);

        if (design === 'fang_smirk') {
          const fx = 512 + halfW * 0.46;
          g.beginPath();
          g.moveTo(fx - 6, topMidY + 12);
          g.lineTo(fx, topMidY + 25);
          g.lineTo(fx + 6, topMidY + 12);
          g.closePath();
          g.fill();
        }
      }
      if (depth > 26) {
        g.fillStyle = '#ee8692';
        g.beginPath();
        g.ellipse(512, my + depth - 11, halfW * 0.46, 10, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  } else if (anim.mouthFlat > 0.45) {
    // Straight / slightly downturned flat mouth (Bingung, Curiga, Bosan, Jutek, Kecewa, Berpikir)
    const span = 30;
    const droop = Math.max(0, -anim.mouthSmile) * 14;
    const curve = anim.mouthSmile * 10;
    g.beginPath();
    g.moveTo(512 - span, my + 8 + droop);
    g.quadraticCurveTo(512, my + 4 - curve, 512 + span, my + 8 + droop);
    g.stroke();
  } else if (design === 'fang_smirk' && anim.mouthSmile >= -0.05) {
    // Signature Fang Smirk (Ref IMG_2392): clenched white teeth grin + sharp right fang
    const halfW = 64 + Math.max(0, anim.mouthSmile - 0.42) * 18;
    const leftX = 512 - halfW;
    const rightX = 512 + halfW;
    const leftY = my - 6 - Math.max(0, anim.mouthSmile - 0.42) * 4;
    const rightY = my - 10 - Math.max(0, anim.mouthSmile - 0.42) * 5;
    const topMidY = my + 1;
    const botMidY = my + 15 + Math.max(0, anim.mouthSmile - 0.42) * 4;

    // Subtle soft lower-lip chin shadow
    g.fillStyle = 'rgba(72, 62, 68, 0.24)';
    g.beginPath();
    g.ellipse(512, botMidY + 6, halfW * 0.62, 6, 0, 0, Math.PI * 2);
    g.fill();

    // Teeth interior gradient
    const teethGrad = g.createLinearGradient(512, topMidY - 4, 512, botMidY);
    teethGrad.addColorStop(0, '#c8c6d0');
    teethGrad.addColorStop(0.35, '#fbfbfc');
    teethGrad.addColorStop(1, '#dedde4');
    g.fillStyle = teethGrad;
    g.beginPath();
    g.moveTo(leftX, leftY);
    g.quadraticCurveTo(512, topMidY, rightX, rightY);
    g.bezierCurveTo(
      512 + halfW * 0.56,
      botMidY + 2,
      512 - halfW * 0.56,
      botMidY + 2,
      leftX,
      leftY
    );
    g.closePath();
    g.fill();

    // Crisp upper & lower lip contours
    g.strokeStyle = '#121116';
    g.lineWidth = 5.6;
    g.beginPath();
    g.moveTo(leftX - 3, leftY - 1);
    g.quadraticCurveTo(512, topMidY, rightX + 4, rightY - 2);
    g.stroke();

    g.strokeStyle = '#26232a';
    g.lineWidth = 4.2;
    g.beginPath();
    g.moveTo(leftX + 2, leftY + 1);
    g.bezierCurveTo(
      512 - halfW * 0.52,
      botMidY + 2,
      512 + halfW * 0.52,
      botMidY + 2,
      rightX - 2,
      rightY + 1
    );
    g.stroke();

    // Signature sharp white fang (taring) on the viewer's right side
    const fangX = 512 + halfW * 0.56;
    const fangTopY = my + 2;
    const fangTipY = botMidY + 9;
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#141318';
    g.lineWidth = 3.6;
    g.beginPath();
    g.moveTo(fangX - 7.5, fangTopY);
    g.lineTo(fangX - 1.0, fangTipY);
    g.lineTo(fangX + 6.5, fangTopY - 1);
    g.closePath();
    g.fill();
    g.stroke();
  } else if (design === 'uwu_chibi' && anim.mouthSmile >= -0.05) {
    // Signature Cute :3 / ω cat smile (Ref IMG_2398)
    const span = 52 + Math.max(0, anim.mouthSmile - 0.42) * 16;
    const dip = 16 + Math.max(0, anim.mouthSmile - 0.42) * 8;
    const topY = my - 4;
    g.strokeStyle = '#111015';
    g.lineWidth = 9.2;
    g.beginPath();
    g.moveTo(512 - span, topY - 1);
    g.bezierCurveTo(
      512 - span * 0.68,
      topY + dip,
      512 - span * 0.14,
      topY + dip,
      512,
      topY + 1
    );
    g.bezierCurveTo(
      512 + span * 0.14,
      topY + dip,
      512 + span * 0.68,
      topY + dip,
      512 + span,
      topY - 1
    );
    g.stroke();
  } else if (design === 'stoic_slit' && anim.mouthSmile >= 0 && anim.mouthSmile < 0.62) {
    // Signature stoic subtle downturn (Ref IMG_2391) at neutral expression
    const span = 34;
    g.strokeStyle = '#121116';
    g.lineWidth = 9.4;
    g.beginPath();
    g.moveTo(512 - span, my + 12);
    g.quadraticCurveTo(512, my + 2, 512 + span, my + 12);
    g.stroke();
  } else if (design === 'calm_lavender' && anim.mouthSmile >= 0 && anim.mouthSmile < 0.62) {
    // Minimalist straight calm line (Ref IMG_2404)
    const span = 28;
    g.strokeStyle = '#141318';
    g.lineWidth = 8.4;
    g.beginPath();
    g.moveTo(512 - span, my + 8);
    g.quadraticCurveTo(512, my + 7, 512 + span, my + 8);
    g.stroke();
  } else if (design === 'fierce_slit' && anim.mouthSmile >= 0 && anim.mouthSmile < 0.62) {
    // Crisp asymmetric slanted scowl/frown (Ref IMG_2405)
    g.strokeStyle = '#131217';
    g.lineWidth = 9.0;
    g.beginPath();
    g.moveTo(476, my + 14);
    g.quadraticCurveTo(506, my - 1, 536, my + 3);
    g.stroke();
  } else if (design === 'fox_stoic' && anim.mouthSmile >= 0 && anim.mouthSmile < 0.62) {
    // Slight slanted stoic downturn (Ref IMG_2406)
    g.strokeStyle = '#141318';
    g.lineWidth = 8.4;
    g.beginPath();
    g.moveTo(478, my + 11);
    g.quadraticCurveTo(510, my + 1, 542, my + 4);
    g.stroke();
  } else if (design === 'editorial_gloss' && anim.mouthSmile >= 0 && anim.mouthSmile < 0.62) {
    // Delicate calm downward curve (Ref IMG_2408)
    const span = 30;
    g.strokeStyle = '#1b181c';
    g.lineWidth = 7.4;
    g.beginPath();
    g.moveTo(512 - span, my + 10);
    g.quadraticCurveTo(512, my + 1, 512 + span, my + 10);
    g.stroke();
  } else if (design === 'lilac_cat' && anim.mouthSmile >= 0 && anim.mouthSmile < 0.62) {
    // Minimal aloof straight-curved mouth with subtle center break highlight (Ref IMG_2409)
    const span = 26;
    g.strokeStyle = '#17151c';
    g.lineWidth = 7.2;
    g.beginPath();
    g.moveTo(512 - span, my + 9);
    g.quadraticCurveTo(512 - 10, my + 6, 512 - 3, my + 6);
    g.moveTo(512 + 3, my + 6);
    g.quadraticCurveTo(512 + 10, my + 6, 512 + span, my + 9);
    g.stroke();
  } else {
    // Closed smile / neutral pout / frown seamlessly interpolated
    const span = 32 + Math.max(0, anim.mouthSmile) * 16;
    const dip = anim.mouthSmile * 22;
    g.beginPath();
    g.moveTo(512 - span, my - dip * 0.35);
    g.quadraticCurveTo(512, my + dip, 512 + span, my - dip * 0.35);
    g.stroke();
  }
  g.restore();
}

/**
 * Helper: applies an even-odd canvas clip that carves 1 or 2 crisp diagonal brow slits
 * without needing hardcoded skin color (works over any skin tone, blush, or brow thickness).
 */
function applyBrowSlitClip(
  g: CanvasRenderingContext2D,
  bx: number,
  by: number,
  side: -1 | 1,
  baseSpan: number,
  slitCount: 0 | 1 | 2,
  lineW: number,
  isInnerCut = false
) {
  if (slitCount === 0 && !isInnerCut) return;
  const slitW = isInnerCut
    ? clamp(4.2 + lineW * 0.05, 3.8, 7.5)
    : clamp(9.5 + lineW * 0.14, 8.5, 22);
  const slant = isInnerCut ? -16 : 12;
  const positions = isInnerCut
    ? [-0.84, -0.74]
    : slitCount === 1
    ? [0.58]
    : [0.47, 0.69];

  g.beginPath();
  // Outer rectangle covering full brow region even at max 4.2x thickness
  g.rect(bx - 300, by - 220, 600, 440);

  for (const frac of positions) {
    const sx = bx + side * (baseSpan * frac);
    g.moveTo(sx - side * (slitW * 0.5) + side * slant, by - 140);
    g.lineTo(sx + side * (slitW * 0.5) + side * slant, by - 140);
    g.lineTo(sx + side * (slitW * 0.5) - side * slant, by + 140);
    g.lineTo(sx - side * (slitW * 0.5) - side * slant, by + 140);
    g.closePath();
  }
  g.clip('evenodd');
}

/**
 * Draws brows tailored to each Eye Design's aesthetic + user's BrowShapeMode,
 * with upgraded solid filled geometry, bold darkness, and thick scaling up to 4.2x!
 */
function drawDesignBrows(
  g: CanvasRenderingContext2D,
  design: EyeDesignId,
  anim: FaceAnimState,
  cfg: EyeCustomConfig,
  ex: number,
  baseEyeY: number
) {
  const baseBrowHex =
    design === 'original_lumi'
      ? '#604236'
      : design === 'dreamy_eyes'
      ? '#3d3036'
      : design === 'kawaii_eyes'
      ? '#4b2d26'
      : design === 'doll_eyes'
      ? '#482d26'
      : design === 'intimidating_face' || design === 'calm_lavender'
      ? '#121115'
      : design === 'stoic_slit' ||
        design === 'uwu_chibi' ||
        design === 'fierce_slit' ||
        design === 'fox_stoic' ||
        design === 'editorial_gloss' ||
        design === 'lilac_cat'
      ? '#0d0c10'
      : design === 'fang_smirk'
      ? '#141010'
      : design === 'xd_tongue'
      ? '#1e0e0b'
      : '#3b2420';

  // Progressively deepen brow darkness when thickened above 1.15x so even soft browns become crisp & dark
  const browColor =
    cfg.browThickness > 1.15
      ? mixHex(baseBrowHex, [12, 10, 14], clamp((cfg.browThickness - 1.15) / 1.4, 0, 0.90))
      : baseBrowHex;

  const baseThickness =
    design === 'original_lumi'
      ? 13.0
      : design === 'doll_eyes'
      ? 11.2
      : design === 'kawaii_eyes'
      ? 11.6
      : design === 'sweet_anime'
      ? 11.0
      : design === 'intimidating_face'
      ? 17.5
      : design === 'stoic_slit'
      ? 22.0
      : design === 'fang_smirk'
      ? 18.5
      : design === 'uwu_chibi' || design === 'xd_tongue'
      ? 23.0
      : design === 'calm_lavender'
      ? 18.0
      : design === 'fierce_slit'
      ? 22.5
      : design === 'fox_stoic'
      ? 26.0
      : design === 'editorial_gloss'
      ? 18.5
      : design === 'lilac_cat'
      ? 7.0
      : 6.2;

  const thickMult =
    cfg.browThickness > 1
      ? 1 + (cfg.browThickness - 1) * 1.48
      : cfg.browThickness;
  const minFloorThick =
    cfg.browThickness > 1
      ? baseThickness + (cfg.browThickness - 1) * 19.5
      : baseThickness * cfg.browThickness;
  const lineW = clamp(
    Math.max(baseThickness * thickMult, minFloorThick),
    3.5,
    70
  );

  const baseSpan =
    design === 'original_lumi'
      ? 58
      : design === 'doll_eyes'
      ? 80
      : design === 'kawaii_eyes'
      ? 72
      : design === 'sweet_anime'
      ? 76
      : design === 'intimidating_face'
      ? 108
      : design === 'stoic_slit' || design === 'fox_stoic' || design === 'calm_lavender'
      ? 116
      : design === 'fang_smirk' || design === 'fierce_slit' || design === 'editorial_gloss'
      ? 114
      : design === 'lilac_cat'
      ? 104
      : design === 'uwu_chibi' || design === 'xd_tongue'
      ? 25
      : 48;

  const browYOffset =
    design === 'original_lumi'
      ? -154
      : design === 'kawaii_eyes'
      ? -162
      : design === 'dreamy_eyes'
      ? -174
      : design === 'intimidating_face'
      ? -112
      : design === 'stoic_slit' || design === 'calm_lavender' || design === 'fierce_slit'
      ? -114
      : design === 'fang_smirk' || design === 'fox_stoic'
      ? -116
      : design === 'editorial_gloss'
      ? -126
      : design === 'lilac_cat'
      ? -164
      : design === 'uwu_chibi'
      ? -172
      : design === 'xd_tongue'
      ? -154
      : -156;

  // Nudge thickened brows upward onto the forehead so ultra-thick brows never collide with eyelids
  const thickLift = Math.max(0, lineW - baseThickness) * 0.36;

  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';

  for (const side of [-1, 1] as const) {
    const baseBrowDist =
      design === 'dreamy_eyes'
        ? ex - 12
        : design === 'stoic_slit' || design === 'fox_stoic'
        ? ex - 10
        : design === 'fang_smirk' || design === 'fierce_slit'
        ? ex - 6
        : design === 'calm_lavender' || design === 'editorial_gloss' || design === 'lilac_cat'
        ? ex - 4
        : design === 'uwu_chibi'
        ? ex * 0.74
        : design === 'xd_tongue'
        ? ex * 0.72
        : ex;
    const bx = 512 + cfg.offsetX * 2 + side * (baseBrowDist * cfg.browSpacing);
    const asymBoost = side === -1 ? anim.browAsym * 26 : -anim.browAsym * 10;
    const by =
      baseEyeY +
      browYOffset * cfg.size * cfg.height -
      thickLift -
      anim.browHeight * 24 -
      asymBoost;

    // Determine outer slit count per side
    let slitCount: 0 | 1 | 2 = 0;
    if (cfg.browSlit === 'none') {
      slitCount = 0;
    } else if (cfg.browSlit === 'single') {
      slitCount = side === 1 ? 1 : 0;
    } else if (cfg.browSlit === 'double') {
      slitCount = side === 1 ? 2 : 0;
    } else {
      if (design === 'intimidating_face') slitCount = 1;
      else if (design === 'fox_stoic') slitCount = 1;
      else if (design === 'fierce_slit') slitCount = 2;
      else if (design === 'stoic_slit') slitCount = side === 1 ? 1 : 0;
      else if (design === 'fang_smirk') slitCount = side === 1 ? 2 : 0;
      else slitCount = 0;
    }

    const innerCuts = design === 'calm_lavender' && cfg.browSlit === 'default';

    // Dot / bean-pill brows for Cute UwU & Playful XD :D
    if ((design === 'uwu_chibi' || design === 'xd_tongue') && cfg.browShape === 'default') {
      g.save();
      applyBrowSlitClip(g, bx, by, side, baseSpan, slitCount, lineW);
      g.translate(bx, by);
      g.rotate(
        side *
          ((design === 'xd_tongue' ? -0.18 : -0.12) - anim.browTilt * 0.22)
      );
      g.fillStyle = browColor;
      const dotRx = Math.max(16, baseSpan * (0.90 + (cfg.browThickness - 1) * 0.24));
      const dotRy = Math.max(8, lineW * 0.56);
      g.beginPath();
      g.ellipse(0, 0, dotRx, dotRy, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      continue;
    }

    // Shape curvature based on user BrowShapeMode + design baseline
    const effectiveShape: BrowShapeMode =
      cfg.browShape === 'default'
        ? design === 'original_lumi' || design === 'dreamy_eyes' || design === 'lilac_cat'
          ? 'soft'
          : design === 'sweet_anime' ||
            design === 'kawaii_eyes' ||
            design === 'fang_smirk' ||
            design === 'editorial_gloss'
          ? 'arched'
          : design === 'stoic_slit' ||
            design === 'intimidating_face' ||
            design === 'calm_lavender' ||
            design === 'fox_stoic' ||
            design === 'fierce_slit'
          ? 'straight'
          : 'natural'
        : cfg.browShape;

    const archAmt =
      effectiveShape === 'straight'
        ? design === 'stoic_slit' || design === 'fox_stoic'
          ? 7
          : design === 'calm_lavender'
          ? 12
          : 5
        : effectiveShape === 'soft'
        ? design === 'dreamy_eyes' && cfg.browShape === 'default'
          ? 5
          : design === 'lilac_cat' && cfg.browShape === 'default'
          ? 8
          : 14
        : effectiveShape === 'natural'
        ? 22
        : (design === 'fang_smirk' || design === 'editorial_gloss') && cfg.browShape === 'default'
        ? 18
        : 30;

    // Expression tilt: inner corner moves down for angry (+tilt), up for sad (-tilt)
    const innerY =
      by +
      (design === 'stoic_slit'
        ? 5
        : design === 'fang_smirk'
        ? 7
        : design === 'fierce_slit'
        ? 18
        : design === 'calm_lavender'
        ? 10
        : design === 'fox_stoic'
        ? 12
        : 0) +
      anim.browTilt * 20;
    const outerY =
      by +
      (effectiveShape === 'straight'
        ? design === 'stoic_slit'
          ? 12
          : design === 'fierce_slit'
          ? -2
          : design === 'calm_lavender'
          ? 4
          : design === 'fox_stoic'
          ? 2
          : 4
        : design === 'dreamy_eyes' || design === 'lilac_cat'
        ? 4
        : design === 'fang_smirk' || design === 'editorial_gloss'
        ? 10
        : 10) -
      anim.browTilt * 14;
    const midY = (innerY + outerY) * 0.5 - archAmt - Math.max(0, anim.browHeight) * 10;

    const innerX = bx - side * baseSpan * 0.94;
    const outerX = bx + side * baseSpan * 1.06;
    const midX =
      bx +
      side *
        (design === 'stoic_slit' ||
        design === 'fang_smirk' ||
        design === 'fierce_slit' ||
        design === 'fox_stoic'
          ? 12
          : 4);

    g.save();
    applyBrowSlitClip(g, bx, by, side, baseSpan, slitCount, lineW, innerCuts);

    if (
      (design === 'stoic_slit' || design === 'calm_lavender' || design === 'fox_stoic') &&
      cfg.browShape === 'default'
    ) {
      // Thick, full, dark, crisp bar silhouette (IMG_2391 / IMG_2404 / IMG_2406)
      const halfInner = lineW * (design === 'fox_stoic' ? 0.54 : 0.44);
      const halfMid = lineW * (design === 'fox_stoic' ? 0.52 : 0.50);
      const halfOuter = lineW * (design === 'fox_stoic' ? 0.14 : 0.16);

      if (design === 'fox_stoic') {
        const foxGrad = g.createLinearGradient(innerX, innerY, outerX, outerY);
        foxGrad.addColorStop(0, mixHex(browColor, [72, 70, 76], 0.44));
        foxGrad.addColorStop(0.22, browColor);
        foxGrad.addColorStop(1, browColor);
        g.fillStyle = foxGrad;
      } else {
        g.fillStyle = browColor;
      }

      g.beginPath();
      g.moveTo(innerX, innerY - halfInner);
      g.quadraticCurveTo(midX, midY - halfMid, outerX, outerY - halfOuter * 0.4);
      g.lineTo(outerX + side * 4, outerY + halfOuter);
      g.quadraticCurveTo(midX, midY + halfMid * 0.88, innerX - side * 3, innerY + halfInner * 0.92);
      g.closePath();
      g.fill();
    } else if (design === 'fierce_slit' && cfg.browShape === 'default') {
      // Bold steeply furrowed brow + spiky inner hair tufts (Ref IMG_2405)
      const halfInner = lineW * 0.54;
      const halfMid = lineW * 0.50;
      const halfOuter = lineW * 0.08;
      const archX = bx + side * (baseSpan * 0.28);
      const archY = by - 14 - Math.max(0, anim.browHeight) * 10;

      g.fillStyle = browColor;
      g.beginPath();
      g.moveTo(innerX + side * 6, innerY - halfInner * 0.85);
      g.quadraticCurveTo(archX, archY - halfMid, outerX + side * 4, outerY - halfOuter);
      g.quadraticCurveTo(archX - side * 6, archY + halfMid * 0.88, innerX - side * 4, innerY + halfInner * 0.95);
      g.closePath();
      g.fill();

      // Spiky feathered inner hair wisps (Ref IMG_2405)
      g.strokeStyle = browColor;
      g.lineWidth = Math.max(2.6, lineW * 0.14);
      for (let k = 0; k < 4; k++) {
        const sy = innerY - halfInner * 0.65 + k * (halfInner * 0.45);
        g.beginPath();
        g.moveTo(innerX + side * 4, sy);
        g.lineTo(innerX - side * (11 + (k % 2) * 5), sy - halfInner * (0.55 - k * 0.08));
        g.stroke();
      }
    } else if ((design === 'fang_smirk' || design === 'editorial_gloss') && cfg.browShape === 'default') {
      // Sleek bold feathered-inner brow (Ref IMG_2392 / IMG_2408)
      const halfInner = lineW * 0.48;
      const halfMid = lineW * 0.52;
      const halfOuter = lineW * 0.08;

      const browGrad = g.createLinearGradient(innerX, innerY, outerX, outerY);
      browGrad.addColorStop(0, mixHex(browColor, [76, 68, 66], 0.45));
      browGrad.addColorStop(0.26, browColor);
      browGrad.addColorStop(1, browColor);
      g.fillStyle = browGrad;

      g.beginPath();
      g.moveTo(innerX + side * 12, innerY - halfInner * 0.9);
      g.quadraticCurveTo(midX, midY - halfMid, outerX, outerY - halfOuter);
      g.quadraticCurveTo(midX, midY + halfMid * 0.85, innerX + side * 10, innerY + halfInner * 0.95);
      g.closePath();
      g.fill();

      // Crisp feathered vertical hair strokes at inner edge
      g.strokeStyle = browColor;
      g.lineWidth = Math.max(2.6, lineW * 0.16);
      for (let k = 0; k < 5; k++) {
        const fx = innerX + side * (k * 5.2);
        const fyTop = innerY - halfInner * (0.72 + (k % 2) * 0.14);
        const fyBot = innerY + halfInner * (0.88 - (k % 2) * 0.10);
        g.beginPath();
        g.moveTo(fx, fyBot);
        g.lineTo(fx + side * 2.5, fyTop);
        g.stroke();
      }
    } else if (design === 'intimidating_face' && cfg.browShape === 'default') {
      const iInnerY = by + 11 + anim.browTilt * 18;
      const iPeakX = bx + side * (baseSpan * 0.16);
      const iPeakY = by - 9 - Math.max(0, anim.browHeight) * 10;
      const iOuterY = by + 6 - anim.browTilt * 14;
      const halfT = lineW * 0.56;

      g.fillStyle = browColor;
      g.beginPath();
      g.moveTo(innerX, iInnerY + halfT * 0.48);
      g.lineTo(innerX + side * 8, iInnerY - halfT * 0.68);
      g.quadraticCurveTo(iPeakX, iPeakY - halfT * 0.88, outerX, iOuterY);
      g.quadraticCurveTo(iPeakX - side * 8, iPeakY + halfT * 0.78, innerX, iInnerY + halfT * 0.48);
      g.closePath();
      g.fill();
    } else {
      // Full-bodied crisp tapered solid brow silhouette for ALL other modes & sliders
      // Guarantees genuinely thick, dark, filled brows up to 4.2x even on original_lumi / dreamy_eyes / lilac_cat!
      const halfInnerTop = lineW * 0.40;
      const halfInnerBot = lineW * 0.46;
      const halfMidTop = lineW * 0.58;
      const halfMidBot = lineW * 0.54;
      const halfOuter = lineW * (design === 'lilac_cat' || design === 'dreamy_eyes' ? 0.16 : 0.10);

      g.fillStyle = browColor;
      g.beginPath();
      g.moveTo(innerX, innerY - halfInnerTop);
      g.quadraticCurveTo(midX, midY - halfMidTop, outerX, outerY - halfOuter * 0.6);
      g.lineTo(outerX + side * 3, outerY + halfOuter);
      g.quadraticCurveTo(midX, midY + halfMidBot, innerX - side * 2, innerY + halfInnerBot);
      g.closePath();
      g.fill();

      // Subtle feathered brow wisps at inner edge when thick enough to accentuate full brows
      if (design !== 'original_lumi' && design !== 'lilac_cat' && lineW >= 10) {
        g.strokeStyle = browColor;
        g.lineWidth = Math.max(2.2, lineW * 0.18);
        g.globalAlpha = 0.55;
        for (let k = 0; k < 3; k++) {
          const fx = innerX + side * (k * 7);
          const fy = innerY + halfInnerBot * 0.55;
          g.beginPath();
          g.moveTo(fx, fy);
          g.lineTo(fx + side * 7, fy - lineW * 0.66);
          g.stroke();
        }
        g.globalAlpha = 1;
      }
    }

    g.restore(); // end brow slit clip
  }
  g.restore();
}

/**
 * Draws closed eyes (for Tertawa & Blinking) uniquely tailored to each of the 5 Eye Designs!
 */
function drawDesignClosedEye(
  g: CanvasRenderingContext2D,
  design: EyeDesignId,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  g.save();
  const lashLen = cfg.lashLength;
  const lashTh = cfg.lashThickness;
  const laugh = anim.closedCurve; // 1 = happy ^ laugh arc, 0 = soft downward blink

  if (
    design === 'intimidating_face' ||
    design === 'stoic_slit' ||
    design === 'fang_smirk' ||
    design === 'uwu_chibi' ||
    design === 'calm_lavender' ||
    design === 'fierce_slit' ||
    design === 'fox_stoic' ||
    design === 'editorial_gloss' ||
    design === 'lilac_cat'
  ) {
    g.strokeStyle = '#0e0d12';
    g.lineWidth =
      (design === 'stoic_slit' || design === 'fox_stoic' || design === 'calm_lavender'
        ? 16.5
        : 14.5) * lashTh;
    g.lineCap = 'round';
    const innerX = cx - side * (rx * 0.92);
    const outerX = cx + side * (rx * 1.04);
    const yBase = ey + (laugh > 0.35 ? 6 : 10);
    const midY = laugh > 0.35 ? ey - ry * (design === 'uwu_chibi' ? 0.55 : 0.44) : ey + ry * 0.36;
    g.beginPath();
    g.moveTo(innerX, yBase + 4);
    g.quadraticCurveTo(
      cx,
      midY,
      outerX,
      yBase - (design === 'fang_smirk' || design === 'fox_stoic' || design === 'editorial_gloss' ? 12 : 6)
    );
    g.stroke();

    if (
      design === 'fang_smirk' ||
      design === 'intimidating_face' ||
      design === 'fox_stoic' ||
      design === 'editorial_gloss'
    ) {
      g.lineWidth = 8.5 * lashTh;
      g.beginPath();
      g.moveTo(
        outerX - side * 4,
        yBase - (design === 'fang_smirk' || design === 'fox_stoic' || design === 'editorial_gloss' ? 11 : 6)
      );
      g.lineTo(
        outerX + side * (22 * lashLen),
        yBase - (design === 'fang_smirk' || design === 'fox_stoic' || design === 'editorial_gloss' ? 18 : 12) * lashLen
      );
      g.stroke();
    }
    g.restore();
    return;
  }

  if (design === 'original_lumi') {
    g.strokeStyle = '#25181a';
    g.lineWidth = 26 * lashTh;
    g.lineCap = 'round';
    const arcY = laugh > 0.4 ? ey + 40 : ey + 18;
    const rad = rx * 0.85;
    g.beginPath();
    if (laugh > 0.4) {
      g.arc(cx, arcY, rad, Math.PI * 1.14, Math.PI * 1.86);
    } else {
      g.arc(cx, arcY - 26, rad, Math.PI * 0.16, Math.PI * 0.84);
    }
    g.stroke();
    g.lineWidth = 15 * lashTh;
    g.beginPath();
    g.moveTo(cx + side * (rx * 0.77), ey + (laugh > 0.4 ? 8 : 16));
    g.lineTo(
      cx + side * (rx * 0.77 + 34 * lashLen),
      ey + (laugh > 0.4 ? -16 : 6)
    );
    g.stroke();
    g.restore();
    return;
  }

  // Soft dusty sakura eyeshadow for Dreamy Eyes even when closed
  if (design === 'dreamy_eyes') {
    const shGrad = g.createRadialGradient(cx, ey - 6, 20, cx, ey - 6, rx * 1.25);
    shGrad.addColorStop(0, 'rgba(224, 148, 178, 0.48)');
    shGrad.addColorStop(0.68, 'rgba(224, 148, 178, 0.20)');
    shGrad.addColorStop(1, 'rgba(224, 148, 178, 0)');
    g.fillStyle = shGrad;
    g.beginPath();
    g.ellipse(cx, ey - 6, rx * 1.24, ry * 1.25, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Curve direction: cheerful upward arch for Tertawa vs graceful downward lid for natural blink
  const innerX = cx - side * (rx * 0.90);
  const outerX = cx + side * (rx * 0.96);
  const endY = ey + (laugh > 0.35 ? 12 : 16);
  const archOffset =
    design === 'kawaii_eyes'
      ? -ry * (laugh > 0.35 ? 0.78 : -0.45)
      : design === 'dreamy_eyes'
      ? -ry * (laugh > 0.35 ? 0.44 : -0.42)
      : -ry * (laugh > 0.35 ? 0.58 : -0.42);
  const midY = ey + archOffset;

  // Double-eyelid crease above closed curve (Doll, Kawaii, Sweet Anime, Dreamy)
  g.strokeStyle =
    design === 'dreamy_eyes' ? 'rgba(168, 112, 134, 0.50)' : 'rgba(138, 92, 92, 0.52)';
  g.lineWidth = 4.0;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(innerX + side * 8, endY - 18);
  g.quadraticCurveTo(cx, midY - 22, outerX - side * 8, endY - 20);
  g.stroke();

  // Signature lash band per design
  const lashColor =
    design === 'kawaii_eyes'
      ? '#261412'
      : design === 'dreamy_eyes'
      ? '#24141e'
      : '#0d0b0e';
  g.strokeStyle = lashColor;
  g.fillStyle = lashColor;
  g.lineWidth =
    (design === 'doll_eyes'
      ? 15
      : design === 'kawaii_eyes'
      ? 17
      : design === 'sweet_anime'
      ? 14
      : 12.5) * lashTh;

  g.beginPath();
  g.moveTo(innerX, endY);
  g.quadraticCurveTo(cx, midY, outerX, endY - (design === 'sweet_anime' || design === 'dreamy_eyes' ? 12 : 4));
  g.stroke();

  // Design-specific outer lashes preserved on closed eye!
  const evalClosedPt = (t: number) => {
    const it = 1 - t;
    const ey2 = endY - (design === 'sweet_anime' || design === 'dreamy_eyes' ? 12 : 4);
    return {
      x: it * it * innerX + 2 * it * t * cx + t * t * outerX,
      y: it * it * endY + 2 * it * t * midY + t * t * ey2,
    };
  };

  if (design === 'doll_eyes') {
    // Lush, long feminine curled lashes sweeping along the closed lid (Ref 1)
    for (const [t, len, dx] of [
      [0.42, 24, 10],
      [0.58, 30, 20],
      [0.74, 34, 32],
      [0.88, 38, 44],
      [0.98, 34, 52],
    ]) {
      const p = evalClosedPt(t);
      g.beginPath();
      g.moveTo(p.x - side * 4.5, p.y);
      g.quadraticCurveTo(
        p.x + side * dx * 0.4 * lashLen,
        p.y - len * 0.35 * lashLen,
        p.x + side * dx * lashLen,
        p.y - len * 0.68 * lashLen
      );
      g.quadraticCurveTo(
        p.x + side * dx * 0.35 * lashLen + side * 4,
        p.y - len * 0.15 * lashLen,
        p.x + side * 4.5,
        p.y
      );
      g.closePath();
      g.fill();
    }
    // Fine lower lash wisps underneath
    g.lineWidth = 3.2 * lashTh;
    for (const t of [0.3, 0.5, 0.72]) {
      const p = evalClosedPt(t);
      g.beginPath();
      g.moveTo(p.x, p.y + 4);
      g.lineTo(p.x + side * (t - 0.3) * 14, p.y + 18 * lashLen);
      g.stroke();
    }
  } else if (design === 'kawaii_eyes') {
    // Cute thick curly outer Kawaii lashes (Ref 2)
    for (const [t, len, dx] of [
      [0.64, 22, 18],
      [0.80, 28, 32],
      [0.94, 32, 46],
    ]) {
      const p = evalClosedPt(t);
      g.beginPath();
      g.moveTo(p.x - side * 5, p.y - 2);
      g.quadraticCurveTo(
        p.x + side * dx * 0.55 * lashLen,
        p.y - len * 0.18 * lashLen,
        p.x + side * dx * lashLen,
        p.y - len * 0.75 * lashLen
      );
      g.quadraticCurveTo(
        p.x + side * dx * 0.42 * lashLen,
        p.y + 4,
        p.x + side * 5,
        p.y + 4
      );
      g.closePath();
      g.fill();
    }
  } else if (design === 'sweet_anime') {
    // Bold sharp layered wing + crisp upward lash spikes (Ref 3)
    const pOuter = evalClosedPt(0.98);
    g.beginPath();
    g.moveTo(pOuter.x - side * 18, pOuter.y + 5);
    g.lineTo(pOuter.x + side * 56 * lashLen, pOuter.y - 24 * lashLen);
    g.lineTo(pOuter.x + side * 18 * lashLen, pOuter.y + 8);
    g.closePath();
    g.fill();
    for (const [t, len, dx] of [
      [0.44, 30, 14],
      [0.72, 34, 34],
      [0.90, 28, 48],
    ]) {
      const p = evalClosedPt(t);
      g.beginPath();
      g.moveTo(p.x - 5.5, p.y);
      g.lineTo(p.x + side * dx * lashLen, p.y - len * lashLen);
      g.lineTo(p.x + 5.5, p.y);
      g.closePath();
      g.fill();
    }
  } else if (design === 'dreamy_eyes') {
    // Sleek forked sakura wing + tall curved upper spike + twin vertical beauty dots underneath
    const pOuter = evalClosedPt(0.98);
    g.beginPath();
    g.moveTo(pOuter.x - side * 18, pOuter.y + 4);
    g.lineTo(pOuter.x + side * 66 * lashLen, pOuter.y - 22 * lashLen);
    g.lineTo(pOuter.x + side * 42 * lashLen, pOuter.y - 8 * lashLen);
    g.lineTo(pOuter.x + side * 56 * lashLen, pOuter.y - 2 * lashLen);
    g.lineTo(pOuter.x + side * 16 * lashLen, pOuter.y + 10);
    g.closePath();
    g.fill();

    // Signature curved upper-outer spike + small secondary spike
    for (const [t, dx, len, halfB] of [
      [0.54, 34, 38, 6.2],
      [0.84, 24, 18, 4.2],
    ]) {
      const p = evalClosedPt(t);
      g.beginPath();
      g.moveTo(p.x - side * halfB * lashTh, p.y);
      g.quadraticCurveTo(
        p.x + side * dx * 0.45 * lashLen,
        p.y - len * 0.42 * lashLen,
        p.x + side * dx * lashLen,
        p.y - len * lashLen
      );
      g.quadraticCurveTo(
        p.x + side * dx * 0.40 * lashLen + side * 3,
        p.y - len * 0.25 * lashLen,
        p.x + side * halfB * lashTh,
        p.y
      );
      g.closePath();
      g.fill();
    }

    // Signature twin vertical beauty dots beneath center
    const dotX = cx - side * (rx * 0.06);
    const dotY = ey + (laugh > 0.35 ? 38 : 44);
    g.beginPath();
    g.arc(dotX, dotY, 3.0, 0, Math.PI * 2);
    g.arc(dotX, dotY + 10, 3.2, 0, Math.PI * 2);
    g.fill();
  }

  g.restore();
}

/**
 * Draws Original Lumi eyes identically to her signature aesthetic, while supporting
 * live parametric blink/lid/gaze/tears/sliders without altering her look!
 */
function drawOriginalLumiEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'original_lumi', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.25, 1.24);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.65 : lidScale);

  const pad = Math.max(rx, effRy) + 40;
  const offW = Math.ceil(pad * 2);
  const offH = Math.ceil(pad * 2);
  const offCanvas = document.createElement('canvas');
  offCanvas.width = offW;
  offCanvas.height = offH;
  const eg = offCanvas.getContext('2d');
  if (eg) {
    const ocx = pad;
    const oey = pad;

    // Sclera contour
    eg.fillStyle = '#fcfafc';
    eg.beginPath();
    eg.ellipse(ocx, oey, rx, effRy, 0, 0, Math.PI * 2);
    eg.fill();

    eg.save();
    eg.beginPath();
    eg.ellipse(ocx, oey, rx, effRy, 0, 0, Math.PI * 2);
    eg.clip();

    // Top lid shadow
    eg.fillStyle = 'rgba(162, 146, 158, 0.34)';
    eg.fillRect(ocx - rx - 8, oey - effRy - 8, rx * 2 + 16, effRy * 0.42);

    // Safe clamped gaze inside eye boundary
    const irX = rx * 0.82 * cfg.irisSize * anim.irisScale;
    const irY = ry * 0.88 * cfg.irisSize * anim.irisScale;
    const maxGx = Math.max(4, rx - irX * 0.42);
    const maxGy = Math.max(4, effRy - irY * 0.36);
    const ix = ocx + clamp(anim.gazeX * 18, -maxGx, maxGx);
    const iy = oey + 8 + clamp(anim.gazeY * 18, -maxGy, maxGy);

    const irisBase = cfg.irisColor === 'default' ? '#281e22' : cfg.irisColor;
    const irisGrad = eg.createLinearGradient(ix, iy - irY, ix, iy + irY);
    irisGrad.addColorStop(0, mixHex(irisBase, [12, 8, 12], 0.45));
    irisGrad.addColorStop(0.55, irisBase);
    irisGrad.addColorStop(0.84, mixHex(irisBase, [130, 110, 120], 0.35));
    irisGrad.addColorStop(1, mixHex(irisBase, [185, 165, 175], 0.55));
    eg.fillStyle = irisGrad;
    eg.beginPath();
    eg.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
    eg.fill();

    eg.strokeStyle = '#181115';
    eg.lineWidth = 7;
    eg.stroke();

    const pScale = 0.46 * cfg.pupilSize * anim.pupilScale;
    eg.fillStyle = '#140e12';
    eg.beginPath();
    eg.ellipse(ix, iy - 2, irX * pScale, irY * pScale, 0, 0, Math.PI * 2);
    eg.fill();

    eg.fillStyle = anim.tearAmount > 0.2 ? 'rgba(224, 238, 252, 0.58)' : 'rgba(232, 212, 224, 0.38)';
    eg.beginPath();
    eg.ellipse(ix, iy + irY * 0.56, irX * 0.56, irY * 0.23, 0, 0, Math.PI * 2);
    eg.fill();

    // Original Lumi specular catchlights
    const hi = clamp(cfg.highlightIntensity, 0, 1.4);
    if (hi > 0.02) {
      eg.save();
      eg.globalAlpha *= Math.min(1, hi);
      eg.fillStyle = '#ffffff';
      eg.beginPath();
      eg.ellipse(ix - 30, iy - 38, 25 * Math.min(1.25, hi), 22 * Math.min(1.25, hi), -0.2, 0, Math.PI * 2);
      eg.fill();
      eg.beginPath();
      eg.arc(ix + 34, iy + 30, 12.4, 0, Math.PI * 2);
      eg.fill();
      eg.fillStyle = 'rgba(255, 255, 255, 0.78)';
      eg.beginPath();
      eg.arc(ix + 32, iy - 34, 8.4, 0, Math.PI * 2);
      eg.fill();
      eg.restore();
    }

    // Angry / Sad upper lid occlusion using destination-out (transparent over any skin color)
    if (anim.upperDroop > 0.25) {
      eg.globalCompositeOperation = 'destination-out';
      eg.fillStyle = '#000000';
      eg.beginPath();
      eg.moveTo(ocx - side * (rx + 18), oey - effRy - 18);
      eg.lineTo(ocx + side * (rx + 18), oey - effRy - 18);
      eg.lineTo(ocx + side * (rx + 18), oey - effRy * 0.22);
      eg.lineTo(ocx - side * (rx + 18), oey - effRy * (0.55 - anim.upperDroop * 0.2));
      eg.closePath();
      eg.fill();
      eg.globalCompositeOperation = 'source-over';
    }

    eg.restore(); // end sclera clip

    // Lower squint mask (transparent cutout over underlying skin color)
    if (anim.lowerSquint > 0.35) {
      eg.globalCompositeOperation = 'destination-out';
      eg.fillStyle = '#000000';
      eg.beginPath();
      eg.ellipse(ocx, oey + effRy * (1.28 - anim.lowerSquint * 0.36), rx * 1.15, effRy * 0.42, 0, 0, Math.PI * 2);
      eg.fill();
      eg.globalCompositeOperation = 'source-over';
    }

    g.drawImage(offCanvas, cx - pad, ey - pad);
  }

  // Tears for Sedih / Menangis
  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);

  // Upper lash rim & cute flicks
  g.strokeStyle = '#25181a';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 25 * cfg.lashThickness;
  const droopShift = anim.upperDroop * 18;
  g.beginPath();
  g.moveTo(cx - side * (rx - 8), ey - 16 + droopShift * 0.7);
  g.quadraticCurveTo(cx, ey - effRy - 28 + Math.abs(anim.upperDroop) * 14, cx + side * (rx + 4), ey - 12 - droopShift * 0.5);
  g.stroke();

  g.lineWidth = 14.5 * cfg.lashThickness;
  g.beginPath();
  g.moveTo(cx + side * (rx - 4), ey - 16 - droopShift * 0.4);
  g.quadraticCurveTo(
    cx + side * (rx + 30 * cfg.lashLength),
    ey - 30 * cfg.lashLength,
    cx + side * (rx + 42 * cfg.lashLength),
    ey - 46 * cfg.lashLength
  );
  g.stroke();

  g.lineWidth = 10 * cfg.lashThickness;
  g.beginPath();
  g.moveTo(cx + side * (rx + 4), ey + 4);
  g.lineTo(cx + side * (rx + 34 * cfg.lashLength), ey - 4);
  g.stroke();

  g.strokeStyle = 'rgba(42, 28, 30, 0.72)';
  g.lineWidth = 8;
  g.beginPath();
  g.arc(cx, ey + 4, rx * 0.85, Math.PI * 0.25, Math.PI * 0.75);
  g.stroke();
  g.restore();
}

/**
 * Shared tear shimmer & streams for Sedih & Menangis across all 5 eye designs
 */
function drawTearsOverlay(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  tearAmount: number
) {
  if (tearAmount <= 0.12) return;
  g.save();
  // Pooling glossy tear along lower eyelid corner
  g.fillStyle = `rgba(164, 220, 255, ${clamp(0.56 + tearAmount * 0.40, 0, 0.96)})`;
  g.beginPath();
  g.ellipse(cx + side * (rx * 0.40), ey + ry * 0.78, 28 + tearAmount * 12, 15 + tearAmount * 5, side * -0.15, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = `rgba(255, 255, 255, ${clamp(tearAmount * 0.94, 0, 0.96)})`;
  g.beginPath();
  g.arc(cx + side * (rx * 0.35), ey + ry * 0.72, 6.8, 0, Math.PI * 2);
  g.fill();

  // Prominent flowing cheek tear cascades when Menangis (> 0.60)
  if (tearAmount > 0.60) {
    const streamAlpha = clamp((tearAmount - 0.60) / 0.40, 0, 1);
    const sx = cx + side * (rx * 0.34);
    const sy = ey + ry * 0.80;
    const streamLen = 104 + streamAlpha * 72;
    const halfTop = 16 + streamAlpha * 8;
    const halfBot = 24 + streamAlpha * 11;
    const tGrad = g.createLinearGradient(sx, sy, sx + side * 12, sy + streamLen);
    tGrad.addColorStop(0, `rgba(148, 212, 255, ${0.95 * streamAlpha})`);
    tGrad.addColorStop(0.58, `rgba(130, 200, 252, ${0.88 * streamAlpha})`);
    tGrad.addColorStop(1, `rgba(148, 212, 255, ${0.26 * streamAlpha})`);
    g.fillStyle = tGrad;
    g.beginPath();
    g.moveTo(sx - halfTop, sy);
    g.bezierCurveTo(
      sx - halfTop * 1.15,
      sy + streamLen * 0.45,
      sx - halfBot + side * 6,
      sy + streamLen * 0.88,
      sx + side * 8,
      sy + streamLen
    );
    g.bezierCurveTo(
      sx + halfBot + side * 10,
      sy + streamLen * 0.88,
      sx + halfTop * 1.2,
      sy + streamLen * 0.45,
      sx + halfTop,
      sy
    );
    g.closePath();
    g.fill();

    // Soft glossy reflection streaks on flowing tear
    g.fillStyle = `rgba(245, 252, 255, ${0.90 * streamAlpha})`;
    g.beginPath();
    g.ellipse(sx - side * 4, sy + streamLen * 0.40, 5.6, streamLen * 0.22, side * 0.08, 0, Math.PI * 2);
    g.fill();

    g.beginPath();
    g.ellipse(sx + side * 7, sy + streamLen * 0.78, 10.5, 14.5, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/**
 * 2. DOLL EYES (Ref 1: 2E42F54D)
 * Large almond black iris, lush curved long upper lashes, fine lower lashes, star + oval highlights.
 */
function drawDollEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'doll_eyes', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.25, 1.24);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.65 : lidScale);
  const droop = anim.upperDroop * 18;

  const traceAlmond = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 0.96), ey + 14 + droop * 0.3);
    g.bezierCurveTo(
      cx - side * (rx * 0.45),
      ey - effRy * 1.10 + droop * 0.6,
      cx + side * (rx * 0.48),
      ey - effRy * 1.15 - droop * 0.4,
      cx + side * (rx * 1.04),
      ey - 6 - droop * 0.2
    );
    g.bezierCurveTo(
      cx + side * (rx * 0.64),
      ey + effRy * (0.98 - anim.lowerSquint * 0.35),
      cx - side * (rx * 0.48),
      ey + effRy * (1.06 - anim.lowerSquint * 0.30),
      cx - side * (rx * 0.96),
      ey + 14 + droop * 0.3
    );
    g.closePath();
  };

  // Delicate pink tear duct accent at inner corner
  g.fillStyle = 'rgba(228, 146, 152, 0.52)';
  g.beginPath();
  g.ellipse(cx - side * (rx * 0.90), ey + 14, 15, 8, side * 0.25, 0, Math.PI * 2);
  g.fill();

  g.save();
  traceAlmond();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy, cx, ey + effRy);
  scleraGrad.addColorStop(0, '#c6bec4');
  scleraGrad.addColorStop(0.26, '#ebe7ea');
  scleraGrad.addColorStop(0.70, '#fcfbfc');
  scleraGrad.addColorStop(1, '#ffffff');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // Safe clamped iris position
  const irR = Math.min(rx, ry) * 0.78 * cfg.irisSize * anim.irisScale;
  const maxGx = Math.max(6, rx - irR * 0.56);
  const maxGy = Math.max(4, effRy - irR * 0.45);
  const ix = cx + clamp(anim.gazeX * 20, -maxGx, maxGx);
  const iy = ey + 2 + clamp(anim.gazeY * 18, -maxGy, maxGy);

  // Glossy black Doll iris with soft charcoal-silver bottom crescent
  const irisBase = cfg.irisColor === 'default' ? '#0c0a0d' : cfg.irisColor;
  const irisGrad = g.createRadialGradient(ix, iy + irR * 0.25, irR * 0.15, ix, iy, irR);
  irisGrad.addColorStop(0, mixHex(irisBase, [4, 3, 6], 0.55));
  irisGrad.addColorStop(0.68, irisBase);
  irisGrad.addColorStop(0.92, mixHex(irisBase, [96, 90, 98], 0.46));
  irisGrad.addColorStop(1, mixHex(irisBase, [156, 148, 158], 0.58));
  g.fillStyle = irisGrad;
  g.beginPath();
  g.arc(ix, iy, irR, 0, Math.PI * 2);
  g.fill();

  // Bottom translucent crescent sheen
  g.fillStyle = 'rgba(205, 198, 210, 0.28)';
  g.beginPath();
  g.ellipse(ix, iy + irR * 0.64, irR * 0.56, irR * 0.20, 0, 0, Math.PI * 2);
  g.fill();

  // Subtle darker pupil inside iris (scaled by pupilSize)
  const pupR = irR * 0.46 * cfg.pupilSize * anim.pupilScale;
  g.fillStyle = 'rgba(4, 3, 5, 0.88)';
  g.beginPath();
  g.arc(ix, iy, pupR, 0, Math.PI * 2);
  g.fill();

  // Signature Doll Eyes highlights (Ref 1): bright tilted top oval + pinpoint + 4-pt star at bottom-outer
  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 0.02) {
    g.save();
    g.globalAlpha *= Math.min(1, hi);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(ix - side * (irR * 0.22), iy - irR * 0.44, 15, 10, side * -0.25, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(ix + side * (irR * 0.08), iy - irR * 0.18, 4.5, 0, Math.PI * 2);
    g.fill();
    g.restore();

    drawFourPointStar(
      g,
      ix + side * (irR * 0.66),
      iy + irR * 0.28,
      20 * Math.min(1.25, hi),
      22 * Math.min(1.25, hi),
      Math.min(1, hi)
    );
  }

  g.restore(); // end sclera clip

  // Soft double-eyelid crease line above eye
  g.strokeStyle = 'rgba(148, 100, 98, 0.62)';
  g.lineWidth = 4.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.88), ey - effRy * 0.44 + droop * 0.4);
  g.quadraticCurveTo(cx, ey - effRy * 1.42, cx + side * (rx * 0.90), ey - effRy * 0.56 - droop * 0.3);
  g.stroke();

  // Bold lush curled upper lash base
  g.fillStyle = '#0c090d';
  g.strokeStyle = '#0c090d';
  const th = cfg.lashThickness;
  const ln = cfg.lashLength;

  g.beginPath();
  g.moveTo(cx - side * (rx * 0.96), ey + 12 + droop * 0.3);
  g.bezierCurveTo(
    cx - side * (rx * 0.42),
    ey - effRy * 1.15 + droop * 0.6,
    cx + side * (rx * 0.46),
    ey - effRy * 1.22 - droop * 0.4,
    cx + side * (rx * 1.06),
    ey - 8 - droop * 0.2
  );
  // Sweeping lush outer lash wing
  g.quadraticCurveTo(
    cx + side * (rx + 46 * ln),
    ey - 20 * ln - droop * 0.2,
    cx + side * (rx + 66 * ln),
    ey - 44 * ln - droop * 0.2
  );
  g.quadraticCurveTo(
    cx + side * (rx + 28 * ln),
    ey + 2,
    cx + side * (rx * 0.98),
    ey + 2
  );
  g.bezierCurveTo(
    cx + side * (rx * 0.45),
    ey - effRy * 0.88 - droop * 0.3,
    cx - side * (rx * 0.42),
    ey - effRy * 0.88 + droop * 0.5,
    cx - side * (rx * 0.92),
    ey + 16
  );
  g.closePath();
  g.fill();

  // Feathered curled individual upper lashes along the entire upper lid (Ref 1)
  const upperLashes: Array<[number, number, number]> = [
    [-0.65, 22, -16],
    [-0.42, 26, -12],
    [-0.18, 30, -4],
    [0.08, 32, 6],
    [0.32, 36, 18],
    [0.54, 42, 30],
    [0.72, 46, 42],
    [0.88, 48, 52],
    [1.00, 44, 58],
  ];
  for (const [t, len, bend] of upperLashes) {
    const ax = cx + side * rx * (t * 0.94);
    const ay = ey - effRy * Math.max(0.18, 1 - t * t * 0.86) - 6;
    g.beginPath();
    g.moveTo(ax - 5.2 * th, ay + 4);
    g.quadraticCurveTo(
      ax + side * bend * 0.45 * ln,
      ay - len * 0.55 * ln,
      ax + side * bend * ln,
      ay - len * ln
    );
    g.quadraticCurveTo(
      ax + side * bend * 0.42 * ln + 4.2 * th,
      ay - len * 0.40 * ln,
      ax + 5.2 * th,
      ay + 4
    );
    g.closePath();
    g.fill();
  }

  // Fine lower lash rim + delicate curled lower eyelashes
  g.lineWidth = 4.6 * th;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.78), ey + effRy * 0.52);
  g.quadraticCurveTo(cx, ey + effRy * (1.06 - anim.lowerSquint * 0.32), cx + side * (rx * 0.88), ey + 10);
  g.stroke();

  for (const [t, len, dx] of [
    [-0.48, 18, -10],
    [-0.22, 21, -4],
    [0.05, 22, 4],
    [0.32, 22, 12],
    [0.58, 21, 20],
    [0.80, 19, 28],
  ]) {
    const lxBase = cx + side * rx * t;
    const lyBase = ey + effRy * (1 - t * t * 0.55) * (0.98 - anim.lowerSquint * 0.3);
    g.beginPath();
    g.moveTo(lxBase - 3.6 * th, lyBase - 2);
    g.quadraticCurveTo(
      lxBase + side * dx * 0.5 * ln,
      lyBase + len * 0.55 * ln,
      lxBase + side * dx * ln,
      lyBase + len * ln
    );
    g.quadraticCurveTo(
      lxBase + side * dx * 0.4 * ln + 3.2 * th,
      lyBase + len * 0.42 * ln,
      lxBase + 3.6 * th,
      lyBase - 2
    );
    g.closePath();
    g.fill();
  }

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 3. KAWAII EYES (Ref 2: F420BAED)
 * Tall big rounded eyes, rich warm brown gradient iris, HEART + big oval + pinpoint highlights.
 */
function drawKawaiiEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'kawaii_eyes', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.25, 1.24);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.65 : lidScale);
  const droop = anim.upperDroop * 16;

  // Tall cute rounded-top, flat-soft bottom anime silhouette
  const traceKawaii = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 0.92), ey + effRy * 0.42 + droop * 0.25);
    g.bezierCurveTo(
      cx - side * (rx * 0.92),
      ey - effRy * 1.15 + droop * 0.55,
      cx + side * (rx * 0.92),
      ey - effRy * 1.15 - droop * 0.35,
      cx + side * (rx * 0.98),
      ey + effRy * 0.24 - droop * 0.15
    );
    g.bezierCurveTo(
      cx + side * (rx * 0.80),
      ey + effRy * (0.98 - anim.lowerSquint * 0.34),
      cx - side * (rx * 0.72),
      ey + effRy * (0.98 - anim.lowerSquint * 0.34),
      cx - side * (rx * 0.92),
      ey + effRy * 0.42 + droop * 0.25
    );
    g.closePath();
  };

  g.save();
  traceKawaii();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy, cx, ey + effRy);
  scleraGrad.addColorStop(0, '#cfc2c4');
  scleraGrad.addColorStop(0.28, '#f0e9eb');
  scleraGrad.addColorStop(1, '#fcfafb');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // Safe clamped iris inside Kawaii cavity
  const irX = rx * 0.78 * cfg.irisSize * anim.irisScale;
  const irY = ry * 0.88 * cfg.irisSize * anim.irisScale;
  const maxGx = Math.max(6, rx - irX * 0.5);
  const maxGy = Math.max(4, effRy - irY * 0.4);
  const ix = cx + clamp(anim.gazeX * 18, -maxGx, maxGx);
  const iy = ey + 6 + clamp(anim.gazeY * 18, -maxGy, maxGy);

  // Rich warm dark-brown iris with mocha/cream gradient at bottom (Ref 2)
  const irisBase = cfg.irisColor === 'default' ? '#2f1c18' : cfg.irisColor;
  const irisGrad = g.createLinearGradient(ix, iy - irY, ix, iy + irY);
  irisGrad.addColorStop(0, mixHex(irisBase, [16, 8, 8], 0.55));
  irisGrad.addColorStop(0.54, irisBase);
  irisGrad.addColorStop(0.84, mixHex(irisBase, [145, 108, 98], 0.48));
  irisGrad.addColorStop(1, mixHex(irisBase, [198, 168, 162], 0.64));
  g.fillStyle = irisGrad;
  g.beginPath();
  g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
  g.fill();

  // Deep centered dark pupil
  const pupScale = 0.44 * cfg.pupilSize * anim.pupilScale;
  g.fillStyle = mixHex(irisBase, [12, 6, 6], 0.82);
  g.beginPath();
  g.ellipse(ix, iy - 4, irX * pupScale, irY * pupScale, 0, 0, Math.PI * 2);
  g.fill();

  // Signature Kawaii highlights (Ref 2): big top-inner oval + small outer dot + cute HEART bottom-outer + small bottom dot
  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 0.02) {
    g.save();
    g.globalAlpha *= Math.min(1, hi);
    g.fillStyle = '#ffffff';
    // Big oval highlight
    g.beginPath();
    g.ellipse(ix - side * (irX * 0.24), iy - irY * 0.46, 22, 14, side * -0.22, 0, Math.PI * 2);
    g.fill();
    // Tiny dot next to oval & outer upper
    g.beginPath();
    g.arc(ix - side * (irX * 0.04), iy - irY * 0.26, 4.5, 0, Math.PI * 2);
    g.arc(ix + side * (irX * 0.46), iy - irY * 0.20, 5.2, 0, Math.PI * 2);
    g.arc(ix - side * (irX * 0.40), iy + irY * 0.46, 5.4, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // Cute glowing white heart highlight
    drawHeartHighlight(
      g,
      ix + side * (irX * 0.46),
      iy + irY * 0.34,
      14 * Math.min(1.25, hi),
      Math.min(1, hi)
    );
  }

  g.restore(); // end sclera clip

  // Soft double-eyelid line above Kawaii eye
  g.strokeStyle = 'rgba(148, 102, 98, 0.56)';
  g.lineWidth = 4.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.86), ey - effRy * 0.48 + droop * 0.4);
  g.quadraticCurveTo(cx, ey - effRy * 1.42, cx + side * (rx * 0.86), ey - effRy * 0.52 - droop * 0.3);
  g.stroke();

  // Thick, plush curled brown-black upper lash band + 4 curly outer lashes
  const th = cfg.lashThickness;
  const ln = cfg.lashLength;
  g.fillStyle = '#241412';
  g.strokeStyle = '#241412';
  g.lineWidth = 18 * th;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.94), ey + effRy * 0.24 + droop * 0.3);
  g.bezierCurveTo(
    cx - side * (rx * 0.78),
    ey - effRy * 1.12 + droop * 0.55,
    cx + side * (rx * 0.78),
    ey - effRy * 1.12 - droop * 0.35,
    cx + side * (rx * 0.98),
    ey + effRy * 0.14 - droop * 0.15
  );
  g.stroke();

  // Curly upward outer Kawaii lashes (Ref 2)
  for (const [t, len, bend] of [
    [-0.55, 24, -18],
    [0.45, 28, 22],
    [0.72, 34, 34],
    [0.92, 36, 46],
    [1.04, 34, 52],
  ]) {
    const ax = cx + side * rx * (t * 0.92);
    const ay = ey - effRy * Math.max(0.08, 0.92 - t * t * 0.75);
    g.beginPath();
    g.moveTo(ax - 5.2 * th, ay);
    g.quadraticCurveTo(
      ax + side * bend * 0.5 * ln,
      ay - len * 0.32 * ln,
      ax + side * bend * ln,
      ay - len * 0.88 * ln
    );
    g.quadraticCurveTo(
      ax + side * bend * 0.42 * ln + 4.4 * th,
      ay - len * 0.14 * ln,
      ax + 5.2 * th,
      ay + 4
    );
    g.closePath();
    g.fill();
  }

  // Soft thin bottom rim + tiny outer lower lashes
  g.strokeStyle = '#4a312d';
  g.lineWidth = 4.6 * th;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.65), ey + effRy * (0.90 - anim.lowerSquint * 0.34));
  g.quadraticCurveTo(
    cx,
    ey + effRy * (0.98 - anim.lowerSquint * 0.34),
    cx + side * (rx * 0.76),
    ey + effRy * (0.86 - anim.lowerSquint * 0.34)
  );
  g.stroke();

  g.fillStyle = '#4a312d';
  for (const [t, dx, len] of [
    [0.54, 10, 14],
    [0.72, 16, 16],
    [0.88, 22, 15],
  ]) {
    const lxBase = cx + side * rx * t;
    const lyBase = ey + effRy * (0.88 - anim.lowerSquint * 0.32);
    g.beginPath();
    g.moveTo(lxBase - 3.2 * th, lyBase);
    g.lineTo(lxBase + side * dx * ln, lyBase + len * ln);
    g.lineTo(lxBase + 3.2 * th, lyBase);
    g.closePath();
    g.fill();
  }

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 4. SWEET ANIME EYES (Ref 3: 07E53087)
 * Wide sharp almond eyes with tapered inner/outer corners, charcoal-gray gradient iris,
 * crisp 4-point star & diamond highlights, bold layered spiky lashes.
 */
function drawSweetAnimeEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'sweet_anime', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.25, 1.24);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.65 : lidScale);
  const droop = anim.upperDroop * 18;

  // Wide sharp almond contour with delicate downward inner corner
  const traceSweetAlmond = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 1.02), ey + 24 + droop * 0.25);
    g.bezierCurveTo(
      cx - side * (rx * 0.56),
      ey - effRy * 1.10 + droop * 0.6,
      cx + side * (rx * 0.44),
      ey - effRy * 1.15 - droop * 0.4,
      cx + side * (rx * 1.08),
      ey - 10 - droop * 0.2
    );
    g.bezierCurveTo(
      cx + side * (rx * 0.68),
      ey + effRy * (0.98 - anim.lowerSquint * 0.34),
      cx - side * (rx * 0.42),
      ey + effRy * (1.06 - anim.lowerSquint * 0.32),
      cx - side * (rx * 1.02),
      ey + 24 + droop * 0.25
    );
    g.closePath();
  };

  g.save();
  traceSweetAlmond();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy, cx, ey + effRy);
  scleraGrad.addColorStop(0, '#c0b8c0');
  scleraGrad.addColorStop(0.28, '#e8e4e8');
  scleraGrad.addColorStop(1, '#fcfbfc');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // Safe clamped iris inside Sweet Anime contour
  const irX = rx * 0.72 * cfg.irisSize * anim.irisScale;
  const irY = ry * 0.86 * cfg.irisSize * anim.irisScale;
  const maxGx = Math.max(6, rx - irX * 0.54);
  const maxGy = Math.max(4, effRy - irY * 0.42);
  const ix = cx + clamp(anim.gazeX * 19, -maxGx, maxGx);
  const iy = ey + 2 + clamp(anim.gazeY * 17, -maxGy, maxGy);

  // Signature black -> dark slate-gray gradient iris (Ref 3)
  const irisBase = cfg.irisColor === 'default' ? '#141218' : cfg.irisColor;
  const irisGrad = g.createLinearGradient(ix, iy - irY, ix, iy + irY);
  irisGrad.addColorStop(0, mixHex(irisBase, [6, 5, 8], 0.58));
  irisGrad.addColorStop(0.55, irisBase);
  irisGrad.addColorStop(0.84, mixHex(irisBase, [104, 100, 114], 0.55));
  irisGrad.addColorStop(1, mixHex(irisBase, [156, 152, 166], 0.68));
  g.fillStyle = irisGrad;
  g.beginPath();
  g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
  g.fill();

  // Subtle curved bottom reflection arc
  g.fillStyle = 'rgba(225, 222, 236, 0.28)';
  g.beginPath();
  g.ellipse(ix, iy + irY * 0.66, irX * 0.58, irY * 0.20, 0, 0, Math.PI * 2);
  g.fill();

  // Sharp dark pupil
  const pupScale = 0.44 * cfg.pupilSize * anim.pupilScale;
  g.fillStyle = '#08070a';
  g.beginPath();
  g.ellipse(ix, iy - 4, irX * pupScale, irY * pupScale, 0, 0, Math.PI * 2);
  g.fill();

  // Signature Sweet Anime star & diamond sparkle highlights (Ref 3)
  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 0.02) {
    drawFourPointStar(
      g,
      ix - side * (irX * 0.22),
      iy - irY * 0.44,
      20 * Math.min(1.25, hi),
      23 * Math.min(1.25, hi),
      Math.min(1, hi)
    );
    drawFourPointStar(
      g,
      ix + side * (irX * 0.42),
      iy + irY * 0.38,
      13 * Math.min(1.25, hi),
      15 * Math.min(1.25, hi),
      Math.min(1, hi)
    );
    g.save();
    g.globalAlpha *= Math.min(1, hi);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(ix + side * (irX * 0.06), iy - irY * 0.30, 5.2, 0, Math.PI * 2);
    g.arc(ix - side * (irX * 0.14), iy - irY * 0.08, 3.0, 0, Math.PI * 2);
    g.arc(ix - side * (irX * 0.28), iy + irY * 0.18, 3.2, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  g.restore(); // end sclera clip

  // Double-lid crease above eye
  g.strokeStyle = 'rgba(138, 92, 90, 0.62)';
  g.lineWidth = 4.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.90), ey - effRy * 0.42 + droop * 0.4);
  g.quadraticCurveTo(cx, ey - effRy * 1.40, cx + side * (rx * 0.88), ey - effRy * 0.58 - droop * 0.3);
  g.stroke();

  // Bold, sharp layered upper lashes + dramatic winged outer points (Ref 3)
  const th = cfg.lashThickness;
  const ln = cfg.lashLength;
  g.fillStyle = '#0d0b0f';
  g.strokeStyle = '#0d0b0f';

  g.beginPath();
  g.moveTo(cx - side * (rx * 1.04), ey + 24 + droop * 0.25);
  g.bezierCurveTo(
    cx - side * (rx * 0.54),
    ey - effRy * 1.15 + droop * 0.6,
    cx + side * (rx * 0.48),
    ey - effRy * 1.24 - droop * 0.4,
    cx + side * (rx * 1.10),
    ey - 16 - droop * 0.2
  );
  // Crisp sharp upper wing sweep
  g.lineTo(cx + side * (rx + 68 * ln), ey - 42 * ln - droop * 0.2);
  g.lineTo(cx + side * (rx + 28 * ln), ey - 10);
  g.lineTo(cx + side * (rx + 56 * ln), ey - 14 * ln);
  g.quadraticCurveTo(cx + side * (rx + 18 * ln), ey + 4, cx + side * (rx * 0.98), ey + 4);
  g.bezierCurveTo(
    cx + side * (rx * 0.45),
    ey - effRy * 0.86 - droop * 0.3,
    cx - side * (rx * 0.50),
    ey - effRy * 0.84 + droop * 0.5,
    cx - side * (rx * 0.98),
    ey + 24
  );
  g.closePath();
  g.fill();

  // Sharp curved layered lash spikes on upper lid (Ref 3)
  for (const [axOff, ayOff, txOff, tyOff, halfB] of [
    [-0.18, 0.96, -0.34, 1.44, 11],
    [0.06, 0.98, -0.02, 1.38, 10],
    [0.34, 0.90, 0.48, 1.32, 11],
    [0.58, 0.72, 0.84, 1.16, 12],
    [0.78, 0.52, 1.14, 0.92, 11],
  ]) {
    const ax = cx + side * rx * axOff;
    const ay = ey - effRy * ayOff;
    const tx = cx + side * rx * (axOff + (txOff - axOff) * ln);
    const ty = ey - effRy * (ayOff + (tyOff - ayOff) * ln);
    g.beginPath();
    g.moveTo(ax - halfB * th, ay + 6);
    g.quadraticCurveTo(ax + side * 6, (ay + ty) * 0.55, tx, ty);
    g.quadraticCurveTo(ax + side * 8, (ay + ty) * 0.55, ax + halfB * th, ay + 6);
    g.closePath();
    g.fill();
  }

  // Lower lash rim + sharp curved downward lashes (Ref 3)
  g.lineWidth = 5.4 * th;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.82), ey + 22);
  g.quadraticCurveTo(cx, ey + effRy * (1.06 - anim.lowerSquint * 0.32), cx + side * (rx * 0.92), ey + 10);
  g.stroke();

  for (const [t, dx, len] of [
    [-0.45, -12, 16],
    [-0.12, -2, 19],
    [0.24, 14, 21],
    [0.56, 26, 23],
    [0.82, 34, 20],
  ]) {
    const lxBase = cx + side * rx * t;
    const lyBase = ey + effRy * (1 - t * t * 0.52) * (0.98 - anim.lowerSquint * 0.32);
    g.beginPath();
    g.moveTo(lxBase - 4.0 * th, lyBase - 2);
    g.lineTo(lxBase + side * dx * ln, lyBase + len * ln);
    g.lineTo(lxBase + 4.0 * th, lyBase - 2);
    g.closePath();
    g.fill();
  }

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 5. DREAMY EYES (Exact Reference Match: Unknown_3_d65783ad)
 * Sleek flat-lidded cat-eye aperture with diagonal outer corner cut, domed dusty-sakura
 * upper & lower eyeshadow, pastel pink iris with mauve side arcs and V-shaped cat pupil,
 * thick sleek plum-black winged upper lash with tall curved outer spike & forked wing,
 * flat lower rim with prominent center downward spike & twin vertical beauty dots.
 */
function drawDreamyEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'dreamy_eyes', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.24, 1.32);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.72 : lidScale);
  const droop = anim.upperDroop * 12;
  const ln = cfg.lashLength;
  const th = cfg.lashThickness;

  // 1. Domed dusty sakura-pink upper eyeshadow + sharp outer wing wash (per reference)
  const upperShGrad = g.createLinearGradient(cx, ey - effRy * 1.75, cx, ey - effRy * 0.2);
  upperShGrad.addColorStop(0, 'rgba(208, 138, 168, 0.56)');
  upperShGrad.addColorStop(0.55, 'rgba(222, 162, 186, 0.44)');
  upperShGrad.addColorStop(1, 'rgba(232, 188, 206, 0.18)');
  g.fillStyle = upperShGrad;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.84), ey + effRy * 0.10);
  g.quadraticCurveTo(
    cx - side * (rx * 0.05),
    ey - effRy * 1.98,
    cx + side * (rx * 0.96),
    ey - effRy * 0.92
  );
  g.lineTo(cx + side * (rx * (1.28 + 0.22 * ln)), ey - effRy * 0.78);
  g.lineTo(cx + side * (rx * 0.96), ey - effRy * 0.35);
  g.lineTo(cx - side * (rx * 0.65), ey + effRy * 0.25);
  g.closePath();
  g.fill();

  // Soft curved crease shading along top edge of domed upper eyeshadow
  g.strokeStyle = 'rgba(182, 114, 144, 0.42)';
  g.lineWidth = 7.5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.68), ey - effRy * 0.58 + droop * 0.2);
  g.quadraticCurveTo(
    cx - side * (rx * 0.04),
    ey - effRy * 1.66,
    cx + side * (rx * 0.80),
    ey - effRy * 0.94 - droop * 0.12
  );
  g.stroke();

  // Outer wing triangle pink shadow between wing & outer corner
  g.fillStyle = 'rgba(214, 152, 178, 0.38)';
  g.beginPath();
  g.moveTo(cx + side * (rx * 0.92), ey - effRy * 0.44);
  g.lineTo(cx + side * (rx * (1.24 + 0.18 * ln)), ey - effRy * 0.48);
  g.lineTo(cx + side * (rx * 0.72), ey + effRy * 0.74);
  g.closePath();
  g.fill();

  // Soft dusty-sakura under-eye shadow strip hugging lower lashes
  const lowerShGrad = g.createRadialGradient(
    cx + side * (rx * 0.02),
    ey + effRy * 0.96,
    10,
    cx + side * (rx * 0.02),
    ey + effRy * 0.96,
    rx * 0.92
  );
  lowerShGrad.addColorStop(0, 'rgba(214, 138, 170, 0.48)');
  lowerShGrad.addColorStop(0.62, 'rgba(218, 150, 178, 0.24)');
  lowerShGrad.addColorStop(1, 'rgba(218, 150, 178, 0)');
  g.fillStyle = lowerShGrad;
  g.beginPath();
  g.ellipse(cx + side * (rx * 0.02), ey + effRy * 1.02, rx * 0.88, effRy * 0.58, 0, 0, Math.PI * 2);
  g.fill();

  // 2. Crisp flat-lidded cat-eye sclera aperture with diagonal outer corner cut
  const lowerY = ey + effRy * (0.74 - anim.lowerSquint * 0.26);
  const traceSakuraAperture = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 0.88), ey + effRy * 0.52 + droop * 0.22);
    g.quadraticCurveTo(
      cx - side * (rx * 0.54),
      ey - effRy * 0.34 + droop * 0.35,
      cx + side * (rx * 0.12),
      ey - effRy * 0.48 + droop * 0.24
    );
    g.quadraticCurveTo(
      cx + side * (rx * 0.65),
      ey - effRy * 0.52,
      cx + side * (rx * 1.04),
      ey - effRy * 0.40 - droop * 0.14
    );
    // Sharp diagonal cut down-inward to outer corner of flat lower lid
    g.lineTo(cx + side * (rx * 0.68), lowerY);
    g.quadraticCurveTo(cx, lowerY + effRy * 0.06, cx - side * (rx * 0.64), lowerY + effRy * 0.02);
    g.closePath();
  };

  g.save();
  traceSakuraAperture();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy * 0.55, cx, lowerY);
  scleraGrad.addColorStop(0, '#afa0aa');
  scleraGrad.addColorStop(0.32, '#ece7eb');
  scleraGrad.addColorStop(1, '#faf8fa');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // 3. Large pastel sakura-pink iris (shifted slightly inward for crisp outer white sclera triangle)
  const irX = rx * 0.46 * cfg.irisSize * anim.irisScale;
  const irY = Math.max(ry * 1.18, effRy * 1.04) * cfg.irisSize * anim.irisScale;
  const baseIrisX = cx - side * (rx * 0.06);
  const maxGx = Math.max(6, rx - irX * 0.55);
  const maxGy = Math.max(3, effRy * 0.40);
  const ix = baseIrisX + clamp(anim.gazeX * 18, -maxGx, maxGx);
  const iy = ey + effRy * 0.12 + clamp(anim.gazeY * 10, -maxGy, maxGy);

  const irisBase = cfg.irisColor === 'default' ? '#d49cb4' : cfg.irisColor;
  const irisGrad = g.createLinearGradient(ix, ey - effRy * 0.52, ix, lowerY);
  irisGrad.addColorStop(0, mixHex(irisBase, [156, 102, 126], 0.36));
  irisGrad.addColorStop(0.24, mixHex(irisBase, [238, 206, 222], 0.34));
  irisGrad.addColorStop(0.62, irisBase);
  irisGrad.addColorStop(1, mixHex(irisBase, [236, 198, 216], 0.45));
  g.fillStyle = irisGrad;
  g.beginPath();
  g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
  g.fill();

  // Crisp thick berry-mauve vertical side borders on iris (signature reference trait)
  g.strokeStyle = mixHex(irisBase, [128, 56, 92], 0.46);
  g.lineWidth = 10.2;
  g.stroke();

  // 4. Dark plum-black V-shaped cat pupil descending from upper lid
  const pW = irX * 0.44 * cfg.pupilSize * anim.pupilScale;
  const pTop = ey - effRy * 0.56;
  const pTip = ey + effRy * (0.24 + 0.22 * clamp(cfg.pupilSize * anim.pupilScale, 0.65, 1.35));

  // Soft outer plum haze around V-pupil
  g.fillStyle = 'rgba(44, 24, 38, 0.30)';
  g.beginPath();
  g.moveTo(ix - pW * 1.24, pTop);
  g.quadraticCurveTo(ix - pW * 0.32, ey - effRy * 0.04, ix, pTip + 5);
  g.quadraticCurveTo(ix + pW * 0.32, ey - effRy * 0.04, ix + pW * 1.24, pTop);
  g.closePath();
  g.fill();

  const pupGrad = g.createLinearGradient(ix, pTop, ix, pTip);
  pupGrad.addColorStop(0, '#1e111b');
  pupGrad.addColorStop(0.7, '#2a1826');
  pupGrad.addColorStop(1, '#3b2434');
  g.fillStyle = pupGrad;
  g.beginPath();
  g.moveTo(ix - pW, pTop);
  g.quadraticCurveTo(ix - pW * 0.24, ey - effRy * 0.05, ix, pTip);
  g.quadraticCurveTo(ix + pW * 0.24, ey - effRy * 0.05, ix + pW, pTop);
  g.closePath();
  g.fill();

  // Subtle soft pastel bounce reflection (zero white star clutter at default)
  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 0.05) {
    g.fillStyle = `rgba(255, 238, 246, ${clamp(0.24 * hi, 0, 0.55)})`;
    g.beginPath();
    g.ellipse(ix, lowerY - effRy * 0.22, irX * 0.52, effRy * 0.20, 0, 0, Math.PI * 2);
    g.fill();
  }

  g.restore(); // end sclera clip

  // 5. Sleek thick plum-black upper lash band + forked outer wing + curved upper-outer spike
  g.fillStyle = '#24141f';
  g.strokeStyle = '#24141f';
  g.lineJoin = 'round';
  g.lineCap = 'round';

  g.beginPath();
  // Inner tapered whisker tip pointing inward-down
  g.moveTo(cx - side * (rx * 1.12), ey + effRy * 0.68 + droop * 0.22);
  // Climb smoothly along upper lash outer edge
  g.quadraticCurveTo(
    cx - side * (rx * 0.62),
    ey - effRy * 0.36 + droop * 0.32,
    cx + side * (rx * 0.08),
    ey - effRy * (0.76 + 0.08 * th) + droop * 0.24
  );
  g.quadraticCurveTo(
    cx + side * (rx * 0.68),
    ey - effRy * (0.78 + 0.08 * th),
    cx + side * (rx * 1.10),
    ey - effRy * 0.68 - droop * 0.14
  );
  // Forked double-tip outer wing (per reference!)
  g.lineTo(cx + side * (rx * (1.10 + 0.42 * ln)), ey - effRy * (0.66 + 0.10 * ln) - droop * 0.14);
  g.lineTo(cx + side * (rx * (1.10 + 0.20 * ln)), ey - effRy * 0.48);
  g.lineTo(cx + side * (rx * (1.10 + 0.34 * ln)), ey - effRy * 0.36);
  // Return along outer rim & underside of upper lash
  g.lineTo(cx + side * (rx * 1.04), ey - effRy * 0.34 - droop * 0.12);
  g.quadraticCurveTo(
    cx + side * (rx * 0.65),
    ey - effRy * 0.48,
    cx + side * (rx * 0.12),
    ey - effRy * 0.44 + droop * 0.24
  );
  g.quadraticCurveTo(
    cx - side * (rx * 0.54),
    ey - effRy * 0.30 + droop * 0.32,
    cx - side * (rx * 0.86),
    ey + effRy * 0.46 + droop * 0.22
  );
  g.closePath();
  g.fill();

  // Subtle lighter plum inner highlight stroke inside upper lash body (dimensional finish from ref)
  g.strokeStyle = 'rgba(72, 42, 62, 0.68)';
  g.lineWidth = 4.2 * th;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.58), ey - effRy * 0.20 + droop * 0.25);
  g.quadraticCurveTo(cx + side * (rx * 0.16), ey - effRy * 0.58, cx + side * (rx * 1.24), ey - effRy * 0.56);
  g.stroke();

  // Signature upper lash spikes (1 tall curved spike above center-outer iris + 1 outer-mid flick + 2 tiny inner wisps)
  g.fillStyle = '#24141f';
  // Tall curved main upper spike
  const s1x = cx - side * (rx * 0.02);
  const s1y = ey - effRy * 0.72 + droop * 0.2;
  g.beginPath();
  g.moveTo(s1x - side * 9 * th, s1y + 4);
  g.quadraticCurveTo(
    s1x + side * (rx * 0.22 * ln),
    s1y - effRy * (0.42 * ln),
    s1x + side * (rx * 0.36 * ln),
    s1y - effRy * (1.06 * ln)
  );
  g.quadraticCurveTo(
    s1x + side * (rx * 0.24 * ln),
    s1y - effRy * (0.28 * ln),
    s1x + side * 9 * th,
    s1y + 5
  );
  g.closePath();
  g.fill();

  // Secondary smaller sharp spike before outer wing
  const s2x = cx + side * (rx * 0.64);
  const s2y = ey - effRy * 0.72;
  g.beginPath();
  g.moveTo(s2x - side * 5.5 * th, s2y + 3);
  g.lineTo(s2x + side * (rx * 0.18 * ln), s2y - effRy * (0.44 * ln));
  g.lineTo(s2x + side * 6.5 * th, s2y + 4);
  g.closePath();
  g.fill();

  // Delicate inner-corner upward tuft & tiny inner slope wisp
  const s3x = cx - side * (rx * 0.54);
  const s3y = ey - effRy * 0.30 + droop * 0.25;
  g.beginPath();
  g.moveTo(s3x - side * 3.8 * th, s3y + 2);
  g.lineTo(s3x - side * (rx * 0.14 * ln), s3y - effRy * (0.34 * ln));
  g.lineTo(s3x + side * 4.2 * th, s3y + 1);
  g.closePath();
  g.fill();

  const s4x = cx - side * (rx * 0.78);
  const s4y = ey + effRy * 0.06 + droop * 0.24;
  g.beginPath();
  g.moveTo(s4x - side * 2.5 * th, s4y + 1);
  g.lineTo(s4x - side * (rx * 0.15 * ln), s4y + effRy * (0.04 * ln));
  g.lineTo(s4x + side * 2.5 * th, s4y - 2);
  g.closePath();
  g.fill();

  // 6. Bold diagonal outer-corner rim + flat horizontal lower lash line
  g.strokeStyle = '#24141f';
  g.lineWidth = 8.4 * th;
  g.beginPath();
  g.moveTo(cx + side * (rx * 1.14), ey - effRy * 0.36 - droop * 0.12);
  g.lineTo(cx + side * (rx * 0.68), lowerY);
  g.stroke();

  g.lineWidth = 6.8 * th;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.72), lowerY + effRy * 0.02);
  g.quadraticCurveTo(cx, lowerY + effRy * 0.06, cx + side * (rx * 0.68), lowerY);
  g.stroke();

  // Tiny sharp inner corner flick on lower rim
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.68), lowerY - 2);
  g.lineTo(cx - side * (rx * 0.84), lowerY + 6);
  g.lineTo(cx - side * (rx * 0.64), lowerY + 3);
  g.closePath();
  g.fill();

  // 7. Lower lashes: inner downward-inward spike, prominent center spike, outer downward-outward spike + wisps
  for (const [u, dx, len, halfB] of [
    [-0.54, -22, 23, 4.4],
    [-0.30, -7, 13, 2.6],
    [-0.06, 0, 35, 6.2],
    [0.26, 9, 14, 2.6],
    [0.56, 26, 24, 4.4],
  ]) {
    const lxBase = cx + side * rx * u;
    const lyBase = lowerY + effRy * 0.03 * (1 - u * u);
    g.beginPath();
    g.moveTo(lxBase - halfB * th, lyBase - 2);
    g.lineTo(lxBase + side * dx * ln, lyBase + len * ln);
    g.lineTo(lxBase + halfB * th, lyBase - 2);
    g.closePath();
    g.fill();
  }

  // Tiny outer corner horizontal flick right above lower corner bend
  g.beginPath();
  g.moveTo(cx + side * (rx * 0.76), lowerY - effRy * 0.18);
  g.lineTo(cx + side * (rx * (0.78 + 0.18 * ln)), lowerY - effRy * 0.14);
  g.lineTo(cx + side * (rx * 0.73), lowerY - effRy * 0.08);
  g.closePath();
  g.fill();

  // 8. Signature twin vertical beauty dots directly beneath the prominent center downward spike
  const dotX = cx - side * (rx * 0.06);
  const dotBaseY = lowerY + effRy * 0.03 + 36 * ln;
  g.beginPath();
  g.arc(dotX, dotBaseY + 15, 2.9, 0, Math.PI * 2);
  g.arc(dotX, dotBaseY + 25, 3.1, 0, Math.PI * 2);
  g.fill();

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 6. INTIMIDATING FACE (Exact Reference Match: Intimidating_Face_-_Light)
 * Sleek half-lidded cool almond eyes with flat bold upper eyeliner, cool lavender-slate
 * upper sclera shadow, solid deep obsidian black iris clipped cleanly under the upper lid,
 * thin crisp lower rim, and signature bold eyebrows with diagonal outer slit.
 */
function drawIntimidatingEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'intimidating_face', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.26, 1.32);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.72 : lidScale);
  const droop = anim.upperDroop * 14;
  const ln = cfg.lashLength;
  const th = cfg.lashThickness;

  const traceAperture = () => {
    g.beginPath();
    // Inner corner
    g.moveTo(cx - side * (rx * 0.94), ey + effRy * 0.06 + droop * 0.26);
    // Flat-gently-arched half-lidded upper rim
    g.bezierCurveTo(
      cx - side * (rx * 0.42),
      ey - effRy * 0.48 + droop * 0.34,
      cx + side * (rx * 0.46),
      ey - effRy * 0.56 - droop * 0.22,
      cx + side * (rx * 1.02),
      ey - effRy * 0.34 - droop * 0.16
    );
    // Smooth rounded lower lid contour
    g.bezierCurveTo(
      cx + side * (rx * 0.84),
      ey + effRy * (1.02 - anim.lowerSquint * 0.36),
      cx - side * (rx * 0.54),
      ey + effRy * (1.08 - anim.lowerSquint * 0.34),
      cx - side * (rx * 0.94),
      ey + effRy * 0.06 + droop * 0.26
    );
    g.closePath();
  };

  // 1. Sclera with signature cool lavender-grey upper shadow band
  g.save();
  traceAperture();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy * 0.56, cx, ey + effRy * 1.04);
  scleraGrad.addColorStop(0, '#c0bcd0');
  scleraGrad.addColorStop(0.26, '#d6d2e4');
  scleraGrad.addColorStop(0.42, '#f5f4f8');
  scleraGrad.addColorStop(0.68, '#ffffff');
  scleraGrad.addColorStop(1, '#fcfcfd');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // 2. Large bold iris clipped cleanly under the half-lidded upper rim
  const irX = rx * 0.52 * cfg.irisSize * anim.irisScale;
  const irY = Math.max(ry * 0.96, effRy * 0.96) * cfg.irisSize * anim.irisScale;
  const baseIrisX = cx - side * (rx * 0.02);
  const maxGx = Math.max(6, rx - irX * 0.55);
  const maxGy = Math.max(4, effRy * 0.44);
  const ix = baseIrisX + clamp(anim.gazeX * 18, -maxGx, maxGx);
  const iy = ey - effRy * 0.02 + clamp(anim.gazeY * 14, -maxGy, maxGy);

  const isDefaultColor = cfg.irisColor === 'default';
  const irisBase = isDefaultColor ? '#100f14' : cfg.irisColor;

  if (isDefaultColor) {
    // Sleek solid obsidian-black iris matching reference
    g.fillStyle = irisBase;
    g.beginPath();
    g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
    g.fill();

    // Subtle deep pupil core (scales cleanly with pupilSize / panic expressions)
    const pupScale = 0.56 * cfg.pupilSize * anim.pupilScale;
    g.fillStyle = '#070609';
    g.beginPath();
    g.ellipse(ix, iy, irX * pupScale, irY * pupScale, 0, 0, Math.PI * 2);
    g.fill();
  } else {
    const irisGrad = g.createLinearGradient(ix, iy - irY, ix, iy + irY);
    irisGrad.addColorStop(0, mixHex(irisBase, [10, 8, 12], 0.48));
    irisGrad.addColorStop(0.55, irisBase);
    irisGrad.addColorStop(1, mixHex(irisBase, [215, 210, 224], 0.38));
    g.fillStyle = irisGrad;
    g.beginPath();
    g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = mixHex(irisBase, [12, 10, 14], 0.65);
    g.lineWidth = 6;
    g.stroke();

    const pupScale = 0.46 * cfg.pupilSize * anim.pupilScale;
    g.fillStyle = '#0b0a0e';
    g.beginPath();
    g.ellipse(ix, iy, irX * pupScale, irY * pupScale, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Optional soft specular sheen only when user boosts Highlight Intensity above default
  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 1.04) {
    const sheenAlpha = clamp((hi - 1.04) * 0.9, 0, 0.45);
    g.fillStyle = `rgba(255, 255, 255, ${sheenAlpha})`;
    g.beginPath();
    g.ellipse(ix - side * (irX * 0.25), iy - irY * 0.16, 10, 7, 0, 0, Math.PI * 2);
    g.fill();
  }

  g.restore(); // end sclera clip

  // 3. Bold sleek upper eyeliner with short crisp outer point
  g.fillStyle = '#0d0c10';
  g.strokeStyle = '#0d0c10';
  g.lineCap = 'round';
  g.lineJoin = 'round';

  g.beginPath();
  g.moveTo(cx - side * (rx * 1.02), ey + effRy * 0.08 + droop * 0.26);
  g.bezierCurveTo(
    cx - side * (rx * 0.44),
    ey - effRy * 0.68 + droop * 0.34,
    cx + side * (rx * 0.48),
    ey - effRy * 0.76 - droop * 0.22,
    cx + side * (rx * (1.06 + 0.12 * ln)),
    ey - effRy * (0.44 + 0.06 * ln) - droop * 0.16
  );
  // Short clean outer corner bevel
  g.lineTo(cx + side * (rx * (1.02 + 0.04 * ln)), ey - effRy * 0.24 - droop * 0.16);
  g.bezierCurveTo(
    cx + side * (rx * 0.46),
    ey - effRy * (0.48 - 0.06 * th) - droop * 0.20,
    cx - side * (rx * 0.42),
    ey - effRy * (0.42 - 0.06 * th) + droop * 0.34,
    cx - side * (rx * 0.94),
    ey + effRy * 0.10 + droop * 0.26
  );
  g.closePath();
  g.fill();

  // 4. Clean thin dark lower eyelid rim
  g.strokeStyle = '#151319';
  g.lineWidth = 5.6 * th;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.84), ey + effRy * 0.24 + droop * 0.18);
  g.bezierCurveTo(
    cx - side * (rx * 0.48),
    ey + effRy * (1.04 - anim.lowerSquint * 0.34),
    cx + side * (rx * 0.74),
    ey + effRy * (1.00 - anim.lowerSquint * 0.36),
    cx + side * (rx * 0.96),
    ey - effRy * 0.18 - droop * 0.12
  );
  g.stroke();

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 7. STOIC SLIT (Exact Reference Match: IMG_2391)
 * Bold rectangular-rounded half-lidded anime eyes, thick solid black upper eyeliner
 * with angular outer corner, thin eyelid crease, soft slate-grey upper sclera shadow,
 * dark charcoal-to-black gradient iris, crisp bold lower rim.
 */
function drawStoicSlitEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'stoic_slit', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.28, 1.32);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.70 : lidScale);
  const droop = anim.upperDroop * 14;
  const th = cfg.lashThickness;

  const traceAperture = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 0.90), ey - effRy * 0.22 + droop * 0.28);
    g.quadraticCurveTo(
      cx + side * (rx * 0.06),
      ey - effRy * 0.42 + droop * 0.08,
      cx + side * (rx * 0.98),
      ey - effRy * 0.36 - droop * 0.16
    );
    // Angular drop down outer corner into deep rounded U-shaped lower lid
    g.bezierCurveTo(
      cx + side * (rx * 0.94),
      ey + effRy * (0.98 - anim.lowerSquint * 0.32),
      cx - side * (rx * 0.62),
      ey + effRy * (1.06 - anim.lowerSquint * 0.32),
      cx - side * (rx * 0.90),
      ey - effRy * 0.22 + droop * 0.28
    );
    g.closePath();
  };

  // 1. Sclera with cool grey upper shadow band
  g.save();
  traceAperture();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy * 0.42, cx, ey + effRy * 1.05);
  scleraGrad.addColorStop(0, '#aeacb6');
  scleraGrad.addColorStop(0.26, '#d6d5dd');
  scleraGrad.addColorStop(0.42, '#f5f5f7');
  scleraGrad.addColorStop(1, '#ffffff');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // 2. Large rounded dark iris with smooth charcoal-slate lower gradient
  const irX = rx * 0.56 * cfg.irisSize * anim.irisScale;
  const irY = Math.max(ry * 1.04, effRy * 1.02) * cfg.irisSize * anim.irisScale;
  const baseIrisX = cx - side * (rx * 0.04);
  const maxGx = Math.max(6, rx - irX * 0.55);
  const maxGy = Math.max(4, effRy * 0.42);
  const ix = baseIrisX + clamp(anim.gazeX * 18, -maxGx, maxGx);
  const iy = ey - effRy * 0.08 + clamp(anim.gazeY * 14, -maxGy, maxGy);

  const isDefaultColor = cfg.irisColor === 'default';
  const irisBase = isDefaultColor ? '#17161c' : cfg.irisColor;

  const irisGrad = g.createLinearGradient(ix, iy - irY * 0.5, ix, iy + irY);
  if (isDefaultColor) {
    irisGrad.addColorStop(0, '#070709');
    irisGrad.addColorStop(0.56, '#0d0c10');
    irisGrad.addColorStop(0.84, '#3d3b43');
    irisGrad.addColorStop(1, '#58565f');
  } else {
    irisGrad.addColorStop(0, mixHex(irisBase, [8, 8, 12], 0.58));
    irisGrad.addColorStop(0.58, irisBase);
    irisGrad.addColorStop(1, mixHex(irisBase, [215, 212, 224], 0.48));
  }
  g.fillStyle = irisGrad;
  g.beginPath();
  g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
  g.fill();

  // Crisp subtle lower crescent bounce & outer iris rim
  g.strokeStyle = isDefaultColor ? '#0b0a0d' : mixHex(irisBase, [10, 8, 12], 0.65);
  g.lineWidth = 5.5;
  g.stroke();

  g.fillStyle = 'rgba(225, 224, 232, 0.22)';
  g.beginPath();
  g.ellipse(ix, iy + irY * 0.68, irX * 0.62, irY * 0.16, 0, 0, Math.PI * 2);
  g.fill();

  // Deep black centered pupil
  const pupScale = 0.52 * cfg.pupilSize * anim.pupilScale;
  g.fillStyle = '#050507';
  g.beginPath();
  g.ellipse(ix, iy - 4, irX * pupScale, irY * pupScale, 0, 0, Math.PI * 2);
  g.fill();

  // Optional highlight if user increases highlightIntensity above default
  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 1.04) {
    g.fillStyle = `rgba(255, 255, 255, ${clamp((hi - 1.04) * 0.9, 0, 0.48)})`;
    g.beginPath();
    g.ellipse(ix - side * (irX * 0.26), iy - irY * 0.16, 11, 8, 0, 0, Math.PI * 2);
    g.fill();
  }

  g.restore(); // end sclera clip

  // 3. Soft curved double-eyelid crease line directly above upper lid (Ref IMG_2391)
  g.strokeStyle = 'rgba(78, 72, 78, 0.58)';
  g.lineWidth = 4.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.52), ey - effRy * 0.86 + droop * 0.25);
  g.quadraticCurveTo(
    cx + side * (rx * 0.04),
    ey - effRy * 0.96,
    cx + side * (rx * 0.62),
    ey - effRy * 0.88 - droop * 0.15
  );
  g.stroke();

  // 4. Bold thick black upper eyeliner bar with sharp angular outer corner
  g.fillStyle = '#0b0a0e';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.96), ey - effRy * 0.14 + droop * 0.28);
  g.lineTo(cx - side * (rx * 0.92), ey - effRy * (0.48 + 0.08 * th) + droop * 0.28);
  g.quadraticCurveTo(
    cx + side * (rx * 0.06),
    ey - effRy * (0.68 + 0.10 * th) + droop * 0.08,
    cx + side * (rx * 1.05),
    ey - effRy * (0.52 + 0.06 * th) - droop * 0.16
  );
  g.lineTo(cx + side * (rx * 0.98), ey - effRy * 0.14 - droop * 0.12);
  g.quadraticCurveTo(
    cx + side * (rx * 0.06),
    ey - effRy * 0.36 + droop * 0.08,
    cx - side * (rx * 0.88),
    ey - effRy * 0.16 + droop * 0.28
  );
  g.closePath();
  g.fill();

  // 5. Crisp dark lower rim wrapping bottom & outer corner
  g.strokeStyle = '#0d0c10';
  g.lineWidth = 9.2 * th;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.90), ey - effRy * 0.18 + droop * 0.28);
  g.bezierCurveTo(
    cx - side * (rx * 0.62),
    ey + effRy * (1.06 - anim.lowerSquint * 0.32),
    cx + side * (rx * 0.94),
    ey + effRy * (0.98 - anim.lowerSquint * 0.32),
    cx + side * (rx * 0.98),
    ey - effRy * 0.28 - droop * 0.14
  );
  g.stroke();

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 8. FANG SMIRK (Exact Reference Match: IMG_2392)
 * Sleek sharp fox/cat-eye almond contour, winged eyeliner with double eyelid crease,
 * smoky charcoal-silver iris with vertical slit pupil, top slit pinpoint + outer bottom dot highlight,
 * and subtle smoky under-eye rim.
 */
function drawFangSmirkEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'fang_smirk', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.26, 1.32);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.72 : lidScale);
  const droop = anim.upperDroop * 13;
  const ln = cfg.lashLength;
  const th = cfg.lashThickness;

  const traceFoxAperture = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 0.96), ey + effRy * 0.36 + droop * 0.22);
    g.bezierCurveTo(
      cx - side * (rx * 0.56),
      ey - effRy * 0.74 + droop * 0.38,
      cx + side * (rx * 0.36),
      ey - effRy * 0.84 - droop * 0.20,
      cx + side * (rx * 1.04),
      ey - effRy * 0.42 - droop * 0.16
    );
    g.lineTo(cx + side * (rx * 0.78), ey + effRy * (0.64 - anim.lowerSquint * 0.24));
    g.quadraticCurveTo(
      cx,
      ey + effRy * (0.82 - anim.lowerSquint * 0.28),
      cx - side * (rx * 0.72),
      ey + effRy * (0.72 - anim.lowerSquint * 0.24)
    );
    g.closePath();
  };

  // Subtle smoky under-eye shadow
  const underGrad = g.createRadialGradient(cx, ey + effRy * 0.65, 8, cx, ey + effRy * 0.65, rx * 0.92);
  underGrad.addColorStop(0, 'rgba(72, 58, 60, 0.34)');
  underGrad.addColorStop(1, 'rgba(72, 58, 60, 0)');
  g.fillStyle = underGrad;
  g.beginPath();
  g.ellipse(cx, ey + effRy * 0.70, rx * 0.90, effRy * 0.48, 0, 0, Math.PI * 2);
  g.fill();

  // 1. Sclera
  g.save();
  traceFoxAperture();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy * 0.80, cx, ey + effRy * 0.80);
  scleraGrad.addColorStop(0, '#9e9ca4');
  scleraGrad.addColorStop(0.28, '#e3e2e6');
  scleraGrad.addColorStop(1, '#fcfcfd');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // 2. Smoky charcoal-silver iris + narrow vertical slit pupil (Ref IMG_2392)
  const irX = rx * 0.49 * cfg.irisSize * anim.irisScale;
  const irY = Math.max(ry * 1.12, effRy * 1.04) * cfg.irisSize * anim.irisScale;
  const baseIrisX = cx - side * (rx * 0.04);
  const maxGx = Math.max(6, rx - irX * 0.55);
  const maxGy = Math.max(4, effRy * 0.38);
  const ix = baseIrisX + clamp(anim.gazeX * 18, -maxGx, maxGx);
  const iy = ey + effRy * 0.04 + clamp(anim.gazeY * 12, -maxGy, maxGy);

  const isDefaultColor = cfg.irisColor === 'default';
  const irisBase = isDefaultColor ? '#4f4d56' : cfg.irisColor;

  const irisGrad = g.createRadialGradient(ix, iy + irY * 0.12, irX * 0.14, ix, iy, irX * 1.05);
  irisGrad.addColorStop(0, mixHex(irisBase, [30, 29, 34], 0.35));
  irisGrad.addColorStop(0.55, irisBase);
  irisGrad.addColorStop(0.82, mixHex(irisBase, [152, 150, 160], 0.50));
  irisGrad.addColorStop(1, mixHex(irisBase, [14, 13, 16], 0.72));
  g.fillStyle = irisGrad;
  g.beginPath();
  g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = mixHex(irisBase, [12, 11, 14], 0.78);
  g.lineWidth = 7.5;
  g.stroke();

  // Soft silver bottom-outer crescent glow
  g.fillStyle = 'rgba(232, 232, 240, 0.38)';
  g.beginPath();
  g.ellipse(ix + side * (irX * 0.10), iy + irY * 0.54, irX * 0.56, irY * 0.22, 0, 0, Math.PI * 2);
  g.fill();

  // Sharp vertical slit / diamond cat pupil
  const pW = irX * 0.20 * cfg.pupilSize * anim.pupilScale;
  const pH = irY * 0.74 * clamp(cfg.pupilSize * anim.pupilScale, 0.72, 1.32);
  g.fillStyle = '#09080b';
  g.beginPath();
  g.moveTo(ix, iy - pH);
  g.quadraticCurveTo(ix + pW, iy - pH * 0.22, ix + pW * 0.76, iy + pH * 0.22);
  g.quadraticCurveTo(ix, iy + pH, ix, iy + pH);
  g.quadraticCurveTo(ix - pW * 0.76, iy + pH * 0.22, ix - pW, iy - pH * 0.22);
  g.closePath();
  g.fill();

  // Exact highlights (Ref IMG_2392): tiny vertical glint at upper slit + crisp dot at bottom-outer iris
  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 0.05) {
    g.save();
    g.globalAlpha *= Math.min(1, hi);
    g.fillStyle = '#ffffff';
    // Tiny vertical glint inside top of slit pupil
    g.beginPath();
    g.ellipse(ix, iy - effRy * 0.22, 2.6, 6.2, 0, 0, Math.PI * 2);
    g.fill();
    // Crisp bright white dot at bottom-outer edge of iris
    g.beginPath();
    g.arc(ix + side * (irX * 0.56), iy + effRy * 0.42, 6.2 * Math.min(1.25, hi), 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  g.restore(); // end sclera clip

  // 3. Crisp double eyelid crease closely hugging upper lid (Ref IMG_2392)
  g.strokeStyle = 'rgba(42, 34, 36, 0.68)';
  g.lineWidth = 3.8;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.76), ey - effRy * 0.22 + droop * 0.30);
  g.quadraticCurveTo(
    cx + side * (rx * 0.04),
    ey - effRy * 1.18,
    cx + side * (rx * 0.92),
    ey - effRy * 0.72 - droop * 0.14
  );
  g.stroke();

  // 4. Sleek sharp black winged upper eyeliner + subtle upper lash tufts
  g.fillStyle = '#0c0b0f';
  g.beginPath();
  g.moveTo(cx - side * (rx * 1.00), ey + effRy * 0.38 + droop * 0.22);
  g.bezierCurveTo(
    cx - side * (rx * 0.58),
    ey - effRy * 0.88 + droop * 0.38,
    cx + side * (rx * 0.38),
    ey - effRy * 1.00 - droop * 0.20,
    cx + side * (rx * (1.06 + 0.18 * ln)),
    ey - effRy * (0.58 + 0.08 * ln) - droop * 0.16
  );
  g.lineTo(cx + side * (rx * (1.00 + 0.05 * ln)), ey - effRy * 0.34 - droop * 0.16);
  g.bezierCurveTo(
    cx + side * (rx * 0.36),
    ey - effRy * (0.76 - 0.08 * th) - droop * 0.20,
    cx - side * (rx * 0.54),
    ey - effRy * (0.68 - 0.08 * th) + droop * 0.38,
    cx - side * (rx * 0.94),
    ey + effRy * 0.36 + droop * 0.22
  );
  g.closePath();
  g.fill();

  // Subtle layered upper-outer lash ticks
  for (const [u, dx, dy] of [
    [0.06, 0.12, 0.24],
    [0.36, 0.18, 0.26],
  ]) {
    const lx = cx + side * (rx * u);
    const ly = ey - effRy * 0.88;
    g.beginPath();
    g.moveTo(lx - 4.5 * th, ly + 2);
    g.lineTo(lx + side * (rx * dx * ln), ly - effRy * (dy * ln));
    g.lineTo(lx + 4.5 * th, ly + 2);
    g.closePath();
    g.fill();
  }

  // 5. Crisp dark lower rim meeting outer wing
  g.strokeStyle = '#1b181e';
  g.lineWidth = 5.4 * th;
  g.beginPath();
  g.moveTo(cx + side * (rx * 1.02), ey - effRy * 0.38 - droop * 0.15);
  g.lineTo(cx + side * (rx * 0.78), ey + effRy * (0.64 - anim.lowerSquint * 0.24));
  g.quadraticCurveTo(
    cx,
    ey + effRy * (0.82 - anim.lowerSquint * 0.28),
    cx - side * (rx * 0.74),
    ey + effRy * (0.72 - anim.lowerSquint * 0.24)
  );
  g.stroke();

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 9. CUTE UWU CHIBI (Exact Reference Match: IMG_2398)
 * Huge tall rounded-arch chibi eyes with flat horizontal bottom edge, bold black upper/outer
 * eyeliner, soft pale lavender upper sclera shadow, huge solid jet-black oval iris shifted slightly
 * inward, and a single crisp white upper-inner oval catchlight.
 */
function drawUwuChibiEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'uwu_chibi', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.28, 1.24);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.60 : lidScale);
  const droop = anim.upperDroop * 14;
  const th = cfg.lashThickness;
  const botY = ey + effRy * (0.78 - anim.lowerSquint * 0.30);

  const traceUwuContour = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 0.92), botY - effRy * 0.10);
    g.bezierCurveTo(
      cx - side * (rx * 0.98),
      ey - effRy * 1.12 + droop * 0.45,
      cx + side * (rx * 0.98),
      ey - effRy * 1.12 - droop * 0.28,
      cx + side * (rx * 0.96),
      botY - effRy * 0.14
    );
    // Noticeably flat-gently-curved horizontal bottom edge (Ref IMG_2398)
    g.quadraticCurveTo(cx + side * (rx * 0.90), botY + effRy * 0.06, cx + side * (rx * 0.56), botY + effRy * 0.05);
    g.quadraticCurveTo(cx, botY + effRy * 0.08, cx - side * (rx * 0.62), botY + effRy * 0.04);
    g.quadraticCurveTo(cx - side * (rx * 0.88), botY + effRy * 0.04, cx - side * (rx * 0.92), botY - effRy * 0.10);
    g.closePath();
  };

  // 1. Sclera with pale lavender-lilac top shadow (Ref IMG_2398)
  g.save();
  traceUwuContour();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy, cx, botY);
  scleraGrad.addColorStop(0, '#c8bfd8');
  scleraGrad.addColorStop(0.28, '#ddd7ea');
  scleraGrad.addColorStop(0.46, '#ffffff');
  scleraGrad.addColorStop(1, '#ffffff');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // 2. Huge tall solid jet-black oval iris positioned slightly inward
  const irX = rx * 0.68 * cfg.irisSize * anim.irisScale;
  const irY = Math.max(ry * 1.02, effRy * 0.98) * cfg.irisSize * anim.irisScale;
  const baseIrisX = cx - side * (rx * 0.14);
  const maxGx = Math.max(6, rx - irX * 0.50);
  const maxGy = Math.max(4, effRy * 0.36);
  const ix = baseIrisX + clamp(anim.gazeX * 18, -maxGx, maxGx);
  const iy = ey - effRy * 0.02 + clamp(anim.gazeY * 14, -maxGy, maxGy);

  const isDefaultColor = cfg.irisColor === 'default';
  const irisBase = isDefaultColor ? '#0a090d' : cfg.irisColor;

  if (isDefaultColor) {
    g.fillStyle = irisBase;
    g.beginPath();
    g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
    g.fill();
  } else {
    const irisGrad = g.createLinearGradient(ix, iy - irY, ix, iy + irY);
    irisGrad.addColorStop(0, mixHex(irisBase, [10, 8, 14], 0.50));
    irisGrad.addColorStop(0.60, irisBase);
    irisGrad.addColorStop(1, mixHex(irisBase, [225, 220, 235], 0.42));
    g.fillStyle = irisGrad;
    g.beginPath();
    g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
    g.fill();

    const pupScale = 0.50 * cfg.pupilSize * anim.pupilScale;
    g.fillStyle = '#08070b';
    g.beginPath();
    g.ellipse(ix, iy, irX * pupScale, irY * pupScale, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Single crisp bright white upper-inner catchlight (Ref IMG_2398)
  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 0.05) {
    g.save();
    g.globalAlpha *= Math.min(1, hi);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(
      ix - side * (irX * 0.24),
      iy - irY * 0.36,
      19 * Math.min(1.25, hi),
      15 * Math.min(1.25, hi),
      0,
      0,
      Math.PI * 2
    );
    g.fill();
    g.restore();
  }

  g.restore(); // end sclera clip

  // 3. Bold smooth black upper & side eyeliner arch (Ref IMG_2398)
  g.strokeStyle = '#0b0a0e';
  g.lineCap = 'round';
  g.lineWidth = 17.5 * th;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.92), botY - effRy * 0.08);
  g.bezierCurveTo(
    cx - side * (rx * 0.98),
    ey - effRy * 1.12 + droop * 0.45,
    cx + side * (rx * 0.98),
    ey - effRy * 1.12 - droop * 0.28,
    cx + side * (rx * 0.96),
    botY - effRy * 0.12
  );
  g.stroke();

  // Subtle soft thin bottom edge contour
  g.strokeStyle = 'rgba(32, 28, 36, 0.34)';
  g.lineWidth = 3.2 * th;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.84), botY + effRy * 0.04);
  g.quadraticCurveTo(cx, botY + effRy * 0.08, cx + side * (rx * 0.86), botY + effRy * 0.04);
  g.stroke();

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 10. CALM LAVENDER (Exact Reference Match: IMG_2404)
 * Half-lidded almond eyes with thick winged black upper liner, crisp lower rim,
 * subtle lavender/periwinkle sclera corner shadow, and large dark charcoal-to-slate iris.
 */
function drawCalmLavenderEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'calm_lavender', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.28, 1.32);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.72 : lidScale);
  const droop = anim.upperDroop * 14;
  const ln = cfg.lashLength;
  const th = cfg.lashThickness;

  const traceContour = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 0.94), ey - effRy * 0.14 + droop * 0.26);
    g.quadraticCurveTo(
      cx + side * (rx * 0.04),
      ey - effRy * 0.44 + droop * 0.06,
      cx + side * (rx * 1.00),
      ey - effRy * 0.34 - droop * 0.16
    );
    g.bezierCurveTo(
      cx + side * (rx * 0.94),
      ey + effRy * (0.94 - anim.lowerSquint * 0.30),
      cx - side * (rx * 0.62),
      ey + effRy * (1.02 - anim.lowerSquint * 0.30),
      cx - side * (rx * 0.94),
      ey - effRy * 0.14 + droop * 0.26
    );
    g.closePath();
  };

  // 1. Sclera with lavender/periwinkle top-corner shadow tint (IMG_2404)
  g.save();
  traceContour();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy * 0.45, cx, ey + effRy);
  scleraGrad.addColorStop(0, '#c2b9d6');
  scleraGrad.addColorStop(0.28, '#ddd7ec');
  scleraGrad.addColorStop(0.52, '#f7f7fb');
  scleraGrad.addColorStop(1, '#ffffff');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // 2. Large dark charcoal-black iris fading softly to slate grey at lower edge (no default sparkle)
  const irX = rx * 0.56 * cfg.irisSize * anim.irisScale;
  const irY = Math.max(ry * 1.08, effRy * 1.06) * cfg.irisSize * anim.irisScale;
  const baseIrisX = cx - side * (rx * 0.08);
  const maxGx = Math.max(6, rx - irX * 0.55);
  const maxGy = Math.max(4, effRy * 0.40);
  const ix = baseIrisX + clamp(anim.gazeX * 18, -maxGx, maxGx);
  const iy = ey + effRy * 0.04 + clamp(anim.gazeY * 12, -maxGy, maxGy);

  const isDefaultColor = cfg.irisColor === 'default';
  const irisBase = isDefaultColor ? '#15141c' : cfg.irisColor;
  const irisGrad = g.createLinearGradient(ix, iy - irY * 0.6, ix, iy + irY);
  if (isDefaultColor) {
    irisGrad.addColorStop(0, '#070709');
    irisGrad.addColorStop(0.62, '#100f15');
    irisGrad.addColorStop(0.88, '#2b2934');
    irisGrad.addColorStop(1, '#484552');
  } else {
    irisGrad.addColorStop(0, mixHex(irisBase, [8, 8, 12], 0.56));
    irisGrad.addColorStop(0.60, irisBase);
    irisGrad.addColorStop(1, mixHex(irisBase, [215, 210, 228], 0.45));
  }
  g.fillStyle = irisGrad;
  g.beginPath();
  g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
  g.fill();

  const pupScale = 0.50 * cfg.pupilSize * anim.pupilScale;
  g.fillStyle = '#060608';
  g.beginPath();
  g.ellipse(ix, iy - 4, irX * pupScale, irY * pupScale, 0, 0, Math.PI * 2);
  g.fill();

  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 1.04) {
    g.fillStyle = `rgba(255, 255, 255, ${clamp((hi - 1.04) * 0.9, 0, 0.50)})`;
    g.beginPath();
    g.ellipse(ix - side * (irX * 0.24), iy - irY * 0.20, 10, 7, 0, 0, Math.PI * 2);
    g.fill();
  }

  g.restore(); // end sclera clip

  // 3. Thick black upper eyeliner tapering subtly to outer wing tip (IMG_2404)
  g.fillStyle = '#0a090d';
  g.beginPath();
  g.moveTo(cx - side * (rx * 1.00), ey - effRy * 0.14 + droop * 0.26);
  g.lineTo(cx - side * (rx * 0.96), ey - effRy * (0.44 + 0.08 * th) + droop * 0.26);
  g.quadraticCurveTo(
    cx + side * (rx * 0.04),
    ey - effRy * (0.72 + 0.10 * th) + droop * 0.06,
    cx + side * (rx * (1.06 + 0.08 * ln)),
    ey - effRy * (0.52 + 0.06 * ln) - droop * 0.16
  );
  g.lineTo(cx + side * (rx * 0.96), ey - effRy * 0.20 - droop * 0.14);
  g.quadraticCurveTo(
    cx + side * (rx * 0.04),
    ey - effRy * 0.42 + droop * 0.06,
    cx - side * (rx * 0.92),
    ey - effRy * 0.14 + droop * 0.26
  );
  g.closePath();
  g.fill();

  // 4. Crisp dark lower rim meeting outer wing cleanly
  g.strokeStyle = '#121116';
  g.lineWidth = 5.4 * th;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.92), ey - effRy * 0.12 + droop * 0.26);
  g.bezierCurveTo(
    cx - side * (rx * 0.62),
    ey + effRy * (1.02 - anim.lowerSquint * 0.30),
    cx + side * (rx * 0.94),
    ey + effRy * (0.94 - anim.lowerSquint * 0.30),
    cx + side * (rx * 0.98),
    ey - effRy * 0.24 - droop * 0.14
  );
  g.stroke();

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 11. FIERCE BROW SLIT (Exact Reference Match: IMG_2405)
 * Sharp stern half-lidded gaze with crisp upper liner flick, solid black iris + 2 pinpoint white highlights,
 * cool grey upper sclera shadow, bold lower rim.
 */
function drawFierceSlitEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'fierce_slit', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.28, 1.32);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.72 : lidScale);
  const droop = anim.upperDroop * 14;
  const ln = cfg.lashLength;
  const th = cfg.lashThickness;

  const traceContour = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 0.92), ey - effRy * 0.16 + droop * 0.28);
    g.quadraticCurveTo(
      cx + side * (rx * 0.04),
      ey - effRy * 0.56 + droop * 0.08,
      cx + side * (rx * 0.98),
      ey - effRy * 0.42 - droop * 0.16
    );
    g.bezierCurveTo(
      cx + side * (rx * 0.92),
      ey + effRy * (0.96 - anim.lowerSquint * 0.32),
      cx - side * (rx * 0.62),
      ey + effRy * (1.04 - anim.lowerSquint * 0.32),
      cx - side * (rx * 0.92),
      ey - effRy * 0.16 + droop * 0.28
    );
    g.closePath();
  };

  // 1. Sclera with soft cool grey upper shadow
  g.save();
  traceContour();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy * 0.55, cx, ey + effRy);
  scleraGrad.addColorStop(0, '#c6c9d2');
  scleraGrad.addColorStop(0.24, '#e6e8ee');
  scleraGrad.addColorStop(0.45, '#ffffff');
  scleraGrad.addColorStop(1, '#ffffff');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // 2. Large deep solid black iris + 2 crisp white pinpoint highlights (IMG_2405)
  const irX = rx * 0.56 * cfg.irisSize * anim.irisScale;
  const irY = Math.max(ry * 1.04, effRy * 1.00) * cfg.irisSize * anim.irisScale;
  const baseIrisX = cx - side * (rx * 0.05);
  const maxGx = Math.max(6, rx - irX * 0.55);
  const maxGy = Math.max(4, effRy * 0.40);
  const ix = baseIrisX + clamp(anim.gazeX * 18, -maxGx, maxGx);
  const iy = ey - effRy * 0.10 + clamp(anim.gazeY * 12, -maxGy, maxGy);

  const isDefaultColor = cfg.irisColor === 'default';
  const irisBase = isDefaultColor ? '#0e0d12' : cfg.irisColor;
  if (isDefaultColor) {
    g.fillStyle = '#0e0d12';
  } else {
    const irisGrad = g.createLinearGradient(ix, iy - irY, ix, iy + irY);
    irisGrad.addColorStop(0, mixHex(irisBase, [6, 6, 10], 0.55));
    irisGrad.addColorStop(0.60, irisBase);
    irisGrad.addColorStop(1, mixHex(irisBase, [215, 215, 225], 0.40));
    g.fillStyle = irisGrad;
  }
  g.beginPath();
  g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
  g.fill();

  if (!isDefaultColor) {
    const pupScale = 0.50 * cfg.pupilSize * anim.pupilScale;
    g.fillStyle = '#08070b';
    g.beginPath();
    g.ellipse(ix, iy - 3, irX * pupScale, irY * pupScale, 0, 0, Math.PI * 2);
    g.fill();
  }

  // Exact highlights (IMG_2405): upper-inner pill + tiny outer lower rim dot
  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 0.05) {
    g.save();
    g.globalAlpha *= Math.min(1, hi);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(
      ix - side * (irX * 0.28),
      iy - effRy * 0.20,
      7.4 * Math.min(1.25, hi),
      4.8 * Math.min(1.25, hi),
      0,
      0,
      Math.PI * 2
    );
    g.fill();

    g.beginPath();
    g.arc(
      ix + side * (irX * 0.72),
      iy + effRy * 0.36,
      3.8 * Math.min(1.25, hi),
      0,
      Math.PI * 2
    );
    g.fill();
    g.restore();
  }

  g.restore(); // end sclera clip

  // 3. Crisp dark upper eyeliner & short corner flick
  g.fillStyle = '#0f0e13';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.95), ey - effRy * 0.12 + droop * 0.28);
  g.lineTo(cx - side * (rx * 0.92), ey - effRy * (0.38 + 0.06 * th) + droop * 0.28);
  g.quadraticCurveTo(
    cx + side * (rx * 0.04),
    ey - effRy * (0.76 + 0.08 * th) + droop * 0.08,
    cx + side * (rx * (1.06 + 0.06 * ln)),
    ey - effRy * (0.50 + 0.05 * ln) - droop * 0.16
  );
  g.lineTo(cx + side * (rx * 0.96), ey - effRy * 0.26 - droop * 0.14);
  g.quadraticCurveTo(
    cx + side * (rx * 0.04),
    ey - effRy * 0.52 + droop * 0.08,
    cx - side * (rx * 0.90),
    ey - effRy * 0.14 + droop * 0.28
  );
  g.closePath();
  g.fill();

  // 4. Clean lower rim contour
  g.strokeStyle = '#18161d';
  g.lineWidth = 4.6 * th;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.92), ey - effRy * 0.12 + droop * 0.28);
  g.bezierCurveTo(
    cx - side * (rx * 0.62),
    ey + effRy * (1.04 - anim.lowerSquint * 0.32),
    cx + side * (rx * 0.92),
    ey + effRy * (0.96 - anim.lowerSquint * 0.32),
    cx + side * (rx * 0.97),
    ey - effRy * 0.34 - droop * 0.14
  );
  g.stroke();

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 12. FOX STOIC (Exact Reference Match: IMG_2406)
 * Narrow sleek slanted fox/wolf almond eyes, crisp double eyelid crease directly above heavy pointed
 * winged eyeliner, cool grey top sclera shadow, centered solid dark oval iris (no highlights).
 */
function drawFoxStoicEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'fox_stoic', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.28, 1.32);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.72 : lidScale);
  const droop = anim.upperDroop * 12;
  const ln = cfg.lashLength;
  const th = cfg.lashThickness;

  const traceContour = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 0.94), ey + effRy * 0.20 + droop * 0.24);
    g.quadraticCurveTo(
      cx + side * (rx * 0.08),
      ey - effRy * 0.56 + droop * 0.08,
      cx + side * (rx * 1.02),
      ey - effRy * 0.42 - droop * 0.16
    );
    g.lineTo(cx + side * (rx * 0.78), ey + effRy * (0.70 - anim.lowerSquint * 0.26));
    g.quadraticCurveTo(
      cx,
      ey + effRy * (0.92 - anim.lowerSquint * 0.28),
      cx - side * (rx * 0.68),
      ey + effRy * (0.64 - anim.lowerSquint * 0.22)
    );
    g.closePath();
  };

  // 1. Sclera with crisp cool grey top shadow
  g.save();
  traceContour();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy * 0.55, cx, ey + effRy);
  scleraGrad.addColorStop(0, '#b2b2ba');
  scleraGrad.addColorStop(0.28, '#e3e3e8');
  scleraGrad.addColorStop(1, '#ffffff');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // 2. Centered solid dark oval iris (no highlights by default)
  const irX = rx * 0.45 * cfg.irisSize * anim.irisScale;
  const irY = Math.max(ry * 1.05, effRy * 1.02) * cfg.irisSize * anim.irisScale;
  const baseIrisX = cx + side * (rx * 0.02);
  const maxGx = Math.max(6, rx - irX * 0.55);
  const maxGy = Math.max(4, effRy * 0.38);
  const ix = baseIrisX + clamp(anim.gazeX * 18, -maxGx, maxGx);
  const iy = ey + effRy * 0.02 + clamp(anim.gazeY * 12, -maxGy, maxGy);

  const isDefaultColor = cfg.irisColor === 'default';
  const irisBase = isDefaultColor ? '#0c0b10' : cfg.irisColor;
  if (isDefaultColor) {
    g.fillStyle = '#0c0b10';
  } else {
    const irisGrad = g.createLinearGradient(ix, iy - irY, ix, iy + irY);
    irisGrad.addColorStop(0, mixHex(irisBase, [6, 6, 10], 0.56));
    irisGrad.addColorStop(0.60, irisBase);
    irisGrad.addColorStop(1, mixHex(irisBase, [215, 212, 224], 0.42));
    g.fillStyle = irisGrad;
  }
  g.beginPath();
  g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
  g.fill();

  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 1.04) {
    g.fillStyle = `rgba(255, 255, 255, ${clamp((hi - 1.04) * 0.85, 0, 0.48)})`;
    g.beginPath();
    g.arc(ix - side * (irX * 0.24), iy - irY * 0.20, 5.5, 0, Math.PI * 2);
    g.fill();
  }

  g.restore(); // end sclera clip

  // 3. Thin crisp double eyelid crease directly parallel above liner (IMG_2406)
  g.strokeStyle = 'rgba(42, 36, 40, 0.56)';
  g.lineWidth = 3.6;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.72), ey - effRy * 0.34 + droop * 0.22);
  g.quadraticCurveTo(
    cx + side * (rx * 0.08),
    ey - effRy * 1.10,
    cx + side * (rx * 0.94),
    ey - effRy * 0.88 - droop * 0.14
  );
  g.stroke();

  // 4. Heavy pointed black upper eyeliner bar with sharp outer wing
  g.fillStyle = '#0b0a0e';
  g.beginPath();
  g.moveTo(cx - side * (rx * 1.02), ey + effRy * 0.24 + droop * 0.24);
  g.quadraticCurveTo(
    cx + side * (rx * 0.08),
    ey - effRy * (0.86 + 0.08 * th) + droop * 0.08,
    cx + side * (rx * (1.16 + 0.12 * ln)),
    ey - effRy * (0.56 + 0.06 * ln) - droop * 0.16
  );
  g.lineTo(cx + side * (rx * 0.98), ey - effRy * 0.30 - droop * 0.14);
  g.quadraticCurveTo(
    cx + side * (rx * 0.08),
    ey - effRy * 0.52 + droop * 0.08,
    cx - side * (rx * 0.90),
    ey + effRy * 0.22 + droop * 0.24
  );
  g.closePath();
  g.fill();

  // 5. Crisp dark lower rim meeting outer & inner corners cleanly
  g.strokeStyle = '#121116';
  g.lineWidth = 5.0 * th;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(cx + side * (rx * 1.00), ey - effRy * 0.34 - droop * 0.14);
  g.lineTo(cx + side * (rx * 0.78), ey + effRy * (0.70 - anim.lowerSquint * 0.26));
  g.quadraticCurveTo(
    cx,
    ey + effRy * (0.92 - anim.lowerSquint * 0.28),
    cx - side * (rx * 0.68),
    ey + effRy * (0.64 - anim.lowerSquint * 0.22)
  );
  g.lineTo(cx - side * (rx * 0.96), ey + effRy * 0.20 + droop * 0.24);
  g.stroke();

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 13. EDITORIAL GLOSS (Exact Reference Match: IMG_2408)
 * Wide crease arc, soft dark espresso-charcoal winged liner, detailed charcoal-grey iris with pupil
 * & subtle slate sheen, upper pinpoint dot + bright glowing dot on bottom-outer rim.
 */
function drawEditorialGlossEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'editorial_gloss', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.28, 1.32);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.72 : lidScale);
  const droop = anim.upperDroop * 13;
  const ln = cfg.lashLength;
  const th = cfg.lashThickness;

  const traceContour = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 0.92), ey + effRy * 0.22 + droop * 0.22);
    g.bezierCurveTo(
      cx - side * (rx * 0.56),
      ey - effRy * 0.68 + droop * 0.34,
      cx + side * (rx * 0.38),
      ey - effRy * 0.76 - droop * 0.18,
      cx + side * (rx * 1.00),
      ey - effRy * 0.34 - droop * 0.16
    );
    g.lineTo(cx + side * (rx * 0.78), ey + effRy * (0.70 - anim.lowerSquint * 0.24));
    g.quadraticCurveTo(
      cx,
      ey + effRy * (0.88 - anim.lowerSquint * 0.28),
      cx - side * (rx * 0.68),
      ey + effRy * (0.76 - anim.lowerSquint * 0.24)
    );
    g.closePath();
  };

  // 1. Sclera with cool light grey top shadow band
  g.save();
  traceContour();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy * 0.74, cx, ey + effRy * 0.85);
  scleraGrad.addColorStop(0, '#aeadb5');
  scleraGrad.addColorStop(0.26, '#e4e3e8');
  scleraGrad.addColorStop(1, '#ffffff');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // 2. Detailed charcoal-grey iris + deeper centered pupil + lower sheen
  const irX = rx * 0.52 * cfg.irisSize * anim.irisScale;
  const irY = Math.max(ry * 1.08, effRy * 1.02) * cfg.irisSize * anim.irisScale;
  const baseIrisX = cx - side * (rx * 0.03);
  const maxGx = Math.max(6, rx - irX * 0.55);
  const maxGy = Math.max(4, effRy * 0.38);
  const ix = baseIrisX + clamp(anim.gazeX * 18, -maxGx, maxGx);
  const iy = ey + effRy * 0.02 + clamp(anim.gazeY * 12, -maxGy, maxGy);

  const isDefaultColor = cfg.irisColor === 'default';
  const irisBase = isDefaultColor ? '#2c2b32' : cfg.irisColor;

  const irisGrad = g.createRadialGradient(ix, iy + irY * 0.12, irX * 0.14, ix, iy, irX * 1.04);
  irisGrad.addColorStop(0, mixHex(irisBase, [18, 17, 22], 0.45));
  irisGrad.addColorStop(0.56, irisBase);
  irisGrad.addColorStop(0.84, mixHex(irisBase, [130, 128, 138], 0.48));
  irisGrad.addColorStop(1, mixHex(irisBase, [12, 11, 15], 0.72));
  g.fillStyle = irisGrad;
  g.beginPath();
  g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = mixHex(irisBase, [14, 13, 18], 0.76);
  g.lineWidth = 6.5;
  g.stroke();

  // Soft slate-grey bottom inner crescent bounce
  g.fillStyle = 'rgba(218, 218, 228, 0.34)';
  g.beginPath();
  g.ellipse(ix, iy + irY * 0.54, irX * 0.56, irY * 0.20, 0, 0, Math.PI * 2);
  g.fill();

  // Deep centered round pupil
  const pupScale = 0.50 * cfg.pupilSize * anim.pupilScale;
  g.fillStyle = '#09080c';
  g.beginPath();
  g.ellipse(ix, iy - 4, irX * pupScale, irY * pupScale, 0, 0, Math.PI * 2);
  g.fill();

  // Highlights (IMG_2408): small upper-inner iris dot + bright glowing dot on bottom-outer rim
  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 0.05) {
    g.save();
    g.globalAlpha *= Math.min(1, hi);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(ix - side * (irX * 0.22), iy - effRy * 0.24, 4.4 * Math.min(1.25, hi), 0, Math.PI * 2);
    g.fill();

    const rimX = ix + side * (irX * 0.74);
    const rimY = iy + effRy * 0.44;
    const glowGrad = g.createRadialGradient(rimX, rimY, 2, rimX, rimY, 12 * Math.min(1.25, hi));
    glowGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    glowGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.42)');
    glowGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = glowGrad;
    g.beginPath();
    g.arc(rimX, rimY, 12 * Math.min(1.25, hi), 0, Math.PI * 2);
    g.fill();

    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(rimX, rimY, 5.2 * Math.min(1.25, hi), 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  g.restore(); // end sclera clip

  // 3. Delicate wide double-eyelid crease arc (IMG_2408)
  g.strokeStyle = 'rgba(46, 36, 36, 0.48)';
  g.lineWidth = 3.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.78), ey - effRy * 0.26 + droop * 0.28);
  g.quadraticCurveTo(
    cx + side * (rx * 0.06),
    ey - effRy * 1.16,
    cx + side * (rx * 0.94),
    ey - effRy * 0.74 - droop * 0.14
  );
  g.stroke();

  // 4. Deep espresso-black soft-winged upper eyeliner
  const linerGrad = g.createLinearGradient(cx, ey - effRy, cx, ey);
  linerGrad.addColorStop(0, '#2c1e1a');
  linerGrad.addColorStop(0.5, '#120e0f');
  linerGrad.addColorStop(1, '#09080b');
  g.fillStyle = linerGrad;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.96), ey + effRy * 0.24 + droop * 0.22);
  g.bezierCurveTo(
    cx - side * (rx * 0.58),
    ey - effRy * 0.86 + droop * 0.34,
    cx + side * (rx * 0.38),
    ey - effRy * 0.98 - droop * 0.18,
    cx + side * (rx * (1.16 + 0.16 * ln)),
    ey - effRy * (0.58 + 0.06 * ln) - droop * 0.16
  );
  g.lineTo(cx + side * (rx * 1.00), ey - effRy * 0.28 - droop * 0.16);
  g.bezierCurveTo(
    cx + side * (rx * 0.36),
    ey - effRy * (0.72 - 0.08 * th) - droop * 0.18,
    cx - side * (rx * 0.54),
    ey - effRy * (0.64 - 0.08 * th) + droop * 0.34,
    cx - side * (rx * 0.90),
    ey + effRy * 0.22 + droop * 0.22
  );
  g.closePath();
  g.fill();

  // 5. Crisp dark-brown lower rim meeting outer wing
  g.strokeStyle = '#332220';
  g.lineWidth = 4.2 * th;
  g.beginPath();
  g.moveTo(cx + side * (rx * 1.02), ey - effRy * 0.32 - droop * 0.15);
  g.lineTo(cx + side * (rx * 0.78), ey + effRy * (0.70 - anim.lowerSquint * 0.24));
  g.quadraticCurveTo(
    cx,
    ey + effRy * (0.88 - anim.lowerSquint * 0.28),
    cx - side * (rx * 0.68),
    ey + effRy * (0.76 - anim.lowerSquint * 0.24)
  );
  g.stroke();

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 14. LILAC CAT SLIT (Exact Reference Match: IMG_2409)
 * Aloof half-lidded eyes with thick flared upper eyeliner, close crease line, soft under-eye
 * crescent shading, pastel lavender-violet gradient iris with vertical cat-slit pupil.
 */
function drawLilacCatEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  if (anim.lidOpen <= 0.10) {
    drawDesignClosedEye(g, 'lilac_cat', cx, ey, side, rx, ry, anim, cfg);
    return;
  }

  g.save();
  const lidScale = clamp(anim.lidOpen, 0.28, 1.32);
  const effRy = ry * (lidScale > 1 ? 1 + (lidScale - 1) * 0.72 : lidScale);
  const droop = anim.upperDroop * 14;
  const ln = cfg.lashLength;
  const th = cfg.lashThickness;

  const traceContour = () => {
    g.beginPath();
    g.moveTo(cx - side * (rx * 0.90), ey - effRy * 0.16 + droop * 0.26);
    g.quadraticCurveTo(
      cx + side * (rx * 0.04),
      ey - effRy * 0.42 + droop * 0.06,
      cx + side * (rx * 0.98),
      ey - effRy * 0.32 - droop * 0.16
    );
    g.bezierCurveTo(
      cx + side * (rx * 0.92),
      ey + effRy * (0.94 - anim.lowerSquint * 0.30),
      cx - side * (rx * 0.60),
      ey + effRy * (1.02 - anim.lowerSquint * 0.30),
      cx - side * (rx * 0.90),
      ey - effRy * 0.16 + droop * 0.26
    );
    g.closePath();
  };

  // Soft cool under-eye crescent shading underneath lower lid (IMG_2409)
  const underGrad = g.createRadialGradient(
    cx,
    ey + effRy * 0.96,
    12,
    cx,
    ey + effRy * 0.96,
    rx * 0.95
  );
  underGrad.addColorStop(0, 'rgba(110, 98, 108, 0.34)');
  underGrad.addColorStop(0.65, 'rgba(110, 98, 108, 0.14)');
  underGrad.addColorStop(1, 'rgba(110, 98, 108, 0)');
  g.fillStyle = underGrad;
  g.beginPath();
  g.ellipse(cx, ey + effRy * 1.05, rx * 0.92, effRy * 0.56, 0, 0, Math.PI * 2);
  g.fill();

  // 1. Sclera with cool slate top shadow
  g.save();
  traceContour();
  const scleraGrad = g.createLinearGradient(cx, ey - effRy * 0.44, cx, ey + effRy);
  scleraGrad.addColorStop(0, '#afaab8');
  scleraGrad.addColorStop(0.28, '#e0dde7');
  scleraGrad.addColorStop(0.52, '#f9f8fb');
  scleraGrad.addColorStop(1, '#ffffff');
  g.fillStyle = scleraGrad;
  g.fill();
  g.clip();

  // 2. Luminous lavender-violet gradient iris + vertical cat-slit pupil (IMG_2409)
  const irX = rx * 0.52 * cfg.irisSize * anim.irisScale;
  const irY = Math.max(ry * 1.04, effRy * 1.00) * cfg.irisSize * anim.irisScale;
  const baseIrisX = cx - side * (rx * 0.04);
  const maxGx = Math.max(6, rx - irX * 0.55);
  const maxGy = Math.max(4, effRy * 0.38);
  const ix = baseIrisX + clamp(anim.gazeX * 18, -maxGx, maxGx);
  const iy = ey + effRy * 0.04 + clamp(anim.gazeY * 12, -maxGy, maxGy);

  const isDefaultColor = cfg.irisColor === 'default';
  const irisBase = isDefaultColor ? '#966ca9' : cfg.irisColor;

  const irisGrad = g.createLinearGradient(ix, iy - irY * 0.7, ix, iy + irY);
  if (isDefaultColor) {
    irisGrad.addColorStop(0, '#4f355c');
    irisGrad.addColorStop(0.45, '#8c619f');
    irisGrad.addColorStop(0.78, '#b894c8');
    irisGrad.addColorStop(1, '#dec8ea');
  } else {
    irisGrad.addColorStop(0, mixHex(irisBase, [24, 16, 30], 0.54));
    irisGrad.addColorStop(0.50, irisBase);
    irisGrad.addColorStop(1, mixHex(irisBase, [242, 232, 248], 0.56));
  }
  g.fillStyle = irisGrad;
  g.beginPath();
  g.ellipse(ix, iy, irX, irY, 0, 0, Math.PI * 2);
  g.fill();

  // Rich dark plum limbal outer ring
  g.strokeStyle = isDefaultColor ? '#382242' : mixHex(irisBase, [16, 10, 22], 0.65);
  g.lineWidth = 6.2;
  g.stroke();

  // Vertical slit cat pupil dropping from top lid
  const pW = irX * 0.22 * cfg.pupilSize * anim.pupilScale;
  const pH = irY * 0.72 * clamp(cfg.pupilSize * anim.pupilScale, 0.72, 1.32);
  g.fillStyle = '#150d1c';
  g.beginPath();
  g.moveTo(ix, iy - pH);
  g.quadraticCurveTo(ix + pW, iy - pH * 0.25, ix + pW * 0.72, iy + pH * 0.22);
  g.quadraticCurveTo(ix, iy + pH * 0.88, ix, iy + pH * 0.88);
  g.quadraticCurveTo(ix - pW * 0.72, iy + pH * 0.22, ix - pW, iy - pH * 0.25);
  g.closePath();
  g.fill();

  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 1.04) {
    g.fillStyle = `rgba(255, 255, 255, ${clamp((hi - 1.04) * 0.85, 0, 0.48)})`;
    g.beginPath();
    g.arc(ix - side * (irX * 0.24), iy - irY * 0.22, 5.2, 0, Math.PI * 2);
    g.fill();
  }

  g.restore(); // end sclera clip

  // 3. Soft double-eyelid crease hugging close above the thick upper liner (IMG_2409)
  g.strokeStyle = 'rgba(34, 28, 38, 0.66)';
  g.lineWidth = 4.2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.66), ey - effRy * 0.78 + droop * 0.24);
  g.quadraticCurveTo(
    cx + side * (rx * 0.04),
    ey - effRy * 1.12,
    cx + side * (rx * 0.76),
    ey - effRy * 0.84 - droop * 0.14
  );
  g.stroke();

  // 4. Bold dark upper eyeliner with flared outer corner & smoky soft upper rim
  g.fillStyle = '#0d0c11';
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.94), ey - effRy * 0.14 + droop * 0.26);
  g.lineTo(cx - side * (rx * 0.88), ey - effRy * (0.48 + 0.08 * th) + droop * 0.26);
  g.quadraticCurveTo(
    cx + side * (rx * 0.04),
    ey - effRy * (0.76 + 0.10 * th) + droop * 0.06,
    cx + side * (rx * (1.06 + 0.08 * ln)),
    ey - effRy * (0.52 + 0.05 * ln) - droop * 0.16
  );
  g.lineTo(cx + side * (rx * 0.96), ey - effRy * 0.20 - droop * 0.14);
  g.quadraticCurveTo(
    cx + side * (rx * 0.04),
    ey - effRy * 0.36 + droop * 0.06,
    cx - side * (rx * 0.88),
    ey - effRy * 0.14 + droop * 0.26
  );
  g.closePath();
  g.fill();

  // 5. Crisp dark lower rim meeting outer corner
  g.strokeStyle = '#141219';
  g.lineWidth = 5.6 * th;
  g.beginPath();
  g.moveTo(cx - side * (rx * 0.84), ey - effRy * 0.06 + droop * 0.26);
  g.bezierCurveTo(
    cx - side * (rx * 0.58),
    ey + effRy * (1.02 - anim.lowerSquint * 0.30),
    cx + side * (rx * 0.90),
    ey + effRy * (0.94 - anim.lowerSquint * 0.30),
    cx + side * (rx * 0.94),
    ey - effRy * 0.18 - droop * 0.14
  );
  g.stroke();

  drawTearsOverlay(g, cx, ey, side, rx, effRy, anim.tearAmount);
  g.restore();
}

/**
 * 15. PLAYFUL XD :D (Exact Reference Match: IMG_2414)
 * Bold thick dark espresso >< chevron laughing squint eyes with subtle dark-red inner glint dots.
 * Smoothly falls back to wide surprised chibi eyes if user picks wide-eye shock/fear expressions!
 */
function drawXdTongueEye(
  g: CanvasRenderingContext2D,
  cx: number,
  ey: number,
  side: -1 | 1,
  rx: number,
  ry: number,
  anim: FaceAnimState,
  cfg: EyeCustomConfig
) {
  // If user selects wide surprised expressions (Terkejut / Takut / Panik), show surprised chibi eyes
  if (anim.lidOpen > 1.05) {
    drawUwuChibiEye(g, cx, ey, side, rx * 0.96, ry * 1.15, anim, cfg);
    return;
  }

  g.save();
  const th = cfg.lashThickness;
  const ln = cfg.lashLength;
  const eyeColor = cfg.irisColor !== 'default' ? mixHex(cfg.irisColor, [24, 12, 10], 0.45) : '#200f0b';

  // Subtle blink squeeze if lidOpen dips to 0 during auto-blink (preserving cheerful >< silhouette!)
  const blinkSquish = anim.lidOpen < 0.25 ? 0.42 : 1.0;
  const droop = anim.upperDroop * 10;

  const vx = cx - side * (rx * 0.90);
  const vy = ey + 14 + droop * 0.35;
  const topOutX = cx + side * (rx * (0.92 + 0.10 * (ln - 1)));
  const topOutY = ey - ry * 0.56 * blinkSquish - droop * 0.25;
  const botOutX = cx + side * (rx * (0.86 + 0.08 * (ln - 1)));
  const botOutY = ey + ry * 0.34 * blinkSquish;

  const armThickTop = 21 * th;
  const armThickBot = 24 * th;

  g.fillStyle = eyeColor;
  g.strokeStyle = eyeColor;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // Upper chevron arm (tapered thick bar angled upward outward)
  g.beginPath();
  g.moveTo(vx, vy + armThickTop * 0.34);
  g.quadraticCurveTo(vx - side * 8, vy - armThickTop * 0.35, vx + side * 8, vy - armThickTop * 0.65);
  g.lineTo(topOutX, topOutY - armThickTop * 0.52);
  g.lineTo(topOutX + side * 4, topOutY + armThickTop * 0.42);
  g.closePath();
  g.fill();

  // Lower chevron arm (slightly thicker rounded base angled gently outward)
  g.beginPath();
  g.moveTo(vx, vy - armThickBot * 0.20);
  g.lineTo(botOutX, botOutY - armThickBot * 0.44);
  g.lineTo(botOutX + side * 6, botOutY + armThickBot * 0.46);
  g.quadraticCurveTo(vx + side * 14, vy + armThickBot * 0.56, vx - side * 4, vy + armThickBot * 0.26);
  g.closePath();
  g.fill();

  // Subtle dark-red pinpoint glint dot inside the upper arm corner (exact detail in IMG_2414)
  const hi = clamp(cfg.highlightIntensity, 0, 1.4);
  if (hi > 0.05) {
    const dotX = vx + (topOutX - vx) * 0.40;
    const dotY = vy + (topOutY - vy) * 0.40 - armThickTop * 0.08;
    g.fillStyle = `rgba(128, 34, 34, ${clamp(0.88 * hi, 0, 1)})`;
    g.beginPath();
    g.arc(dotX, dotY, 4.4 * Math.min(1.25, hi), 0, Math.PI * 2);
    g.fill();
  }

  drawTearsOverlay(g, cx, ey, side, rx, ry * 0.72, anim.tearAmount);
  g.restore();
}

/**
 * Draws the complete 1024x1024 high-res Lumi face canvas from EyeDesignId + FaceAnimState + EyeCustomConfig.
 */
export function drawLumiFaceFromState(
  g: CanvasRenderingContext2D,
  design: EyeDesignId,
  anim: FaceAnimState,
  customCfg: EyeCustomConfig = DEFAULT_EYE_CUSTOM_CONFIG,
  skinColor?: string,
  aspect = 1
) {
  const safeDesign = sanitizeFaceStyle(design);
  if (isNpcFace(safeDesign)) {
    g.fillStyle = skinColor ?? SKIN_HEX;
    g.fillRect(0,0,1024,1024);
    drawNpcLayer(g, safeDesign, anim, aspect);
    return;
  }
  const cfg = sanitizeEyeCustomConfig(customCfg);

  drawSkinAndBlush(g, safeDesign, anim, cfg, skinColor);

  const baseEx =
    (safeDesign === 'original_lumi'
      ? 208
      : safeDesign === 'dreamy_eyes' ||
        safeDesign === 'fang_smirk' ||
        safeDesign === 'fierce_slit' ||
        safeDesign === 'editorial_gloss'
      ? 218
      : safeDesign === 'intimidating_face' ||
        safeDesign === 'calm_lavender' ||
        safeDesign === 'lilac_cat'
      ? 222
      : safeDesign === 'uwu_chibi' || safeDesign === 'xd_tongue'
      ? 226
      : 216) * cfg.spacing;
  const baseEy =
    (safeDesign === 'original_lumi'
      ? 588
      : safeDesign === 'kawaii_eyes'
      ? 572
      : safeDesign === 'dreamy_eyes' ||
        safeDesign === 'stoic_slit' ||
        safeDesign === 'calm_lavender' ||
        safeDesign === 'fox_stoic' ||
        safeDesign === 'lilac_cat'
      ? 584
      : safeDesign === 'intimidating_face' || safeDesign === 'editorial_gloss'
      ? 580
      : safeDesign === 'fang_smirk' || safeDesign === 'fierce_slit'
      ? 582
      : safeDesign === 'uwu_chibi' || safeDesign === 'xd_tongue'
      ? 590
      : 574) +
    cfg.offsetY * 2;

  const baseRx =
    (safeDesign === 'original_lumi'
      ? 104
      : safeDesign === 'doll_eyes'
      ? 114
      : safeDesign === 'kawaii_eyes'
      ? 108
      : safeDesign === 'sweet_anime'
      ? 116
      : safeDesign === 'intimidating_face' || safeDesign === 'fox_stoic' || safeDesign === 'editorial_gloss'
      ? 128
      : safeDesign === 'stoic_slit' ||
        safeDesign === 'fang_smirk' ||
        safeDesign === 'calm_lavender' ||
        safeDesign === 'fierce_slit' ||
        safeDesign === 'lilac_cat' ||
        safeDesign === 'xd_tongue'
      ? 132
      : safeDesign === 'uwu_chibi'
      ? 136
      : 126) *
    cfg.size *
    cfg.width;

  const baseRy =
    (safeDesign === 'original_lumi'
      ? 104
      : safeDesign === 'doll_eyes'
      ? 86
      : safeDesign === 'kawaii_eyes'
      ? 106
      : safeDesign === 'sweet_anime'
      ? 82
      : safeDesign === 'intimidating_face' || safeDesign === 'fierce_slit'
      ? 62
      : safeDesign === 'stoic_slit'
      ? 68
      : safeDesign === 'calm_lavender' || safeDesign === 'editorial_gloss' || safeDesign === 'lilac_cat'
      ? 58
      : safeDesign === 'fox_stoic'
      ? 52
      : safeDesign === 'fang_smirk'
      ? 56
      : safeDesign === 'xd_tongue'
      ? 72
      : safeDesign === 'uwu_chibi'
      ? 104
      : 54) *
    cfg.size *
    cfg.height;

  const tiltRad = (cfg.tiltDeg * Math.PI) / 180;

  for (const side of [-1, 1] as const) {
    const cx = 512 + cfg.offsetX * 2 + side * baseEx;
    // Per-eye animation supports asymmetric Wink cleanly across all 15 eye designs
    const sideAnim: FaceAnimState =
      anim.winkAmount > 0.02
        ? side === 1
          ? {
              ...anim,
              lidOpen: anim.lidOpen * (1 - anim.winkAmount),
              closedCurve: Math.max(anim.closedCurve, anim.winkAmount),
            }
          : {
              ...anim,
              lowerSquint: Math.max(anim.lowerSquint, 0.24 * anim.winkAmount),
            }
        : anim;

    g.save();
    if (Math.abs(tiltRad) > 0.001) {
      g.translate(cx, baseEy);
      g.rotate(side * -tiltRad);
      g.translate(-cx, -baseEy);
    }

    if (safeDesign === 'doll_eyes') {
      drawDollEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'kawaii_eyes') {
      drawKawaiiEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'sweet_anime') {
      drawSweetAnimeEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'dreamy_eyes') {
      drawDreamyEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'intimidating_face') {
      drawIntimidatingEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'stoic_slit') {
      drawStoicSlitEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'fang_smirk') {
      drawFangSmirkEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'uwu_chibi') {
      drawUwuChibiEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'calm_lavender') {
      drawCalmLavenderEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'fierce_slit') {
      drawFierceSlitEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'fox_stoic') {
      drawFoxStoicEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'editorial_gloss') {
      drawEditorialGlossEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'lilac_cat') {
      drawLilacCatEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    } else if (safeDesign === 'xd_tongue') {
      if (sideAnim.winkAmount > 0.45 && side === 1) {
        drawDesignClosedEye(g, 'uwu_chibi', cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
      } else {
        drawXdTongueEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
      }
    } else {
      drawOriginalLumiEye(g, cx, baseEy, side, baseRx, baseRy, sideAnim, cfg);
    }
    g.restore();
  }

  drawDesignBrows(g, safeDesign, anim, cfg, baseEx, baseEy);
  drawLumiNoseAndMouth(g, anim, safeDesign);
}

/**
 * Convenience entry point compatible with both static snapshots/thumbnails and FaceParams calls.
 */
export function drawLumiFace(
  g: CanvasRenderingContext2D,
  opts: FaceParams = {},
  faceStyle: EyeDesignId = DEFAULT_FACE_STYLE,
  eyeCustom: EyeCustomConfig = DEFAULT_EYE_CUSTOM_CONFIG,
  skinColor?: string
) {
  const anim = isNpcFace(faceStyle) ? getExpressionPreset('netral').target : faceParamsToAnimState(opts);
  drawLumiFaceFromState(g, faceStyle, anim, eyeCustom, skinColor);
}

/**
 * Draws cute comic expression cue sprite beside upper-right head (Terkejut, Bingung, Marah, Panik, Takut).
 */
export function drawExpressionAccent(g: CanvasRenderingContext2D, accent: FaceAccent) {
  g.clearRect(0, 0, 128, 128);
  if (accent === 'shock') {
    g.strokeStyle = '#df4f5c';
    g.lineWidth = 10;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(28, 92);
    g.lineTo(54, 42);
    g.moveTo(46, 98);
    g.lineTo(94, 62);
    g.moveTo(54, 108);
    g.lineTo(104, 96);
    g.stroke();
  } else if (accent === 'question') {
    g.fillStyle = '#db4856';
    g.font = 'bold 88px "Plus Jakarta Sans", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.save();
    g.translate(64, 68);
    g.rotate(0.18);
    g.fillText('?', 0, 0);
    g.restore();
  } else if (accent === 'anger') {
    g.strokeStyle = '#df3f4e';
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const [ox, oy, rot] of [
      [-12, -12, 0],
      [14, -10, Math.PI * 0.5],
      [12, 14, Math.PI],
      [-14, 12, -Math.PI * 0.5],
    ]) {
      g.save();
      g.translate(64 + ox, 64 + oy);
      g.rotate(rot);
      g.beginPath();
      g.moveTo(-14, -4);
      g.quadraticCurveTo(-2, -2, -2, -16);
      g.stroke();
      g.restore();
    }
  } else if (accent === 'sweat') {
    const drawDrop = (dx: number, dy: number, s: number) => {
      g.save();
      g.translate(dx, dy);
      g.scale(s, s);
      g.fillStyle = '#79c6f7';
      g.strokeStyle = '#4f9cd4';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(0, -24);
      g.bezierCurveTo(18, 2, 18, 24, 0, 24);
      g.bezierCurveTo(-18, 24, -18, 2, 0, -24);
      g.fill();
      g.stroke();
      g.fillStyle = '#e7f7ff';
      g.beginPath();
      g.ellipse(-5, 8, 3.5, 6, 0.2, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };
    drawDrop(44, 54, 1.0);
    drawDrop(84, 82, 0.78);
  }
}
