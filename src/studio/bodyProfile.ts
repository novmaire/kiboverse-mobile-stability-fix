import { type HeadConfig, DEFAULT_HEAD_CONFIG } from './headEngine';

export type BodyProfileId = 'lumi_default' | 'male_r15_blocky';

export const DEFAULT_BODY_PROFILE: BodyProfileId = 'lumi_default';

export interface BodyDimensionsSpec {
  id: BodyProfileId;
  label: string;
  subtitle: string;
  description: string;
  hipsY: number;
  headY: number;
  torso: { w: number; h: number; d: number; r: number };
  armPivotX: number;
  restArmZ: number;
  upperArm: { w: number; h: number; d: number; r: number; y: number };
  forearm: { w: number; h: number; d: number; r: number; y: number };
  hand: { w: number; h: number; d: number; r: number; y: number };
  thumb: { w: number; h: number; d: number; r: number; xOffset: number; y: number; z: number };
  legPivotX: number;
  thigh: { w: number; h: number; d: number; r: number; y: number };
  shin: { w: number; h: number; d: number; r: number; y: number };
  footSoleBottomY: number;
  defaultShoe: {
    upperW: number;
    upperH: number;
    upperD: number;
    upperR: number;
    soleW: number;
    soleH: number;
    soleD: number;
    soleR: number;
  };
}

export const BODY_PROFILE_SPECS: Record<BodyProfileId, BodyDimensionsSpec> = {
  lumi_default: {
    id: 'lumi_default',
    label: 'Default Lumi',
    subtitle: 'Proporsi Standar Lumi',
    description: 'Proporsi tubuh standar asli karakter permanen Lumi dengan pinggul & bahu lembut.',
    hipsY: 1.16,
    headY: 1.005,
    torso: { w: 1.0, h: 1.04, d: 0.5, r: 0.055 },
    armPivotX: 0.715,
    restArmZ: 0.075,
    upperArm: { w: 0.37, h: 0.48, d: 0.39, r: 0.036, y: -0.26 },
    forearm: { w: 0.365, h: 0.42, d: 0.385, r: 0.036, y: -0.21 },
    hand: { w: 0.355, h: 0.23, d: 0.375, r: 0.042, y: -0.11 },
    thumb: { w: 0.105, h: 0.135, d: 0.125, r: 0.028, xOffset: 0.135, y: -0.068, z: 0.135 },
    legPivotX: 0.245,
    thigh: { w: 0.455, h: 0.56, d: 0.475, r: 0.036, y: -0.28 },
    shin: { w: 0.455, h: 0.43, d: 0.475, r: 0.036, y: -0.215 },
    footSoleBottomY: -0.1595,
    defaultShoe: {
      upperW: 0.46,
      upperH: 0.11,
      upperD: 0.495,
      upperR: 0.035,
      soleW: 0.48,
      soleH: 0.075,
      soleD: 0.525,
      soleR: 0.032,
    },
  },
  male_r15_blocky: {
    id: 'male_r15_blocky',
    label: 'Male R15 Blocky Body',
    subtitle: 'Proporsi Laki-Laki R15 Blocky',
    description:
      'Bahu sedikit lebih lebar, torso persegi panjang lurus tanpa lekukan feminin, lengan & kaki blocky proporsional, serta tangan & kaki sedikit lebih besar dengan tinggi setara Lumi.',
    hipsY: 1.16,
    headY: 1.005,
    // Rectangular & straight torso: slightly wider (1.08), crisp blocky bevel (0.024), identical height (1.04)
    torso: { w: 1.08, h: 1.04, d: 0.52, r: 0.024 },
    // Slightly wider shoulders (0.765) keeping crisp gap (0.565 vs 0.54 torso half-width)
    armPivotX: 0.765,
    restArmZ: 0.052,
    // Blocky male arms: clean straight 0.40/0.395 width with crisp 0.020 bevel (not bulky/muscular)
    upperArm: { w: 0.4, h: 0.49, d: 0.41, r: 0.02, y: -0.255 },
    forearm: { w: 0.395, h: 0.425, d: 0.405, r: 0.02, y: -0.21 },
    // Slightly larger blocky male hands
    hand: { w: 0.395, h: 0.24, d: 0.415, r: 0.024, y: -0.115 },
    thumb: { w: 0.115, h: 0.142, d: 0.135, r: 0.018, xOffset: 0.152, y: -0.07, z: 0.15 },
    // Proportional waist & hips without feminine curve: 0.265*2 = 0.53 center-to-center, 0.485 leg width -> 1.015 outer span
    legPivotX: 0.265,
    thigh: { w: 0.485, h: 0.56, d: 0.505, r: 0.02, y: -0.28 },
    shin: { w: 0.485, h: 0.43, d: 0.505, r: 0.02, y: -0.215 },
    footSoleBottomY: -0.1595,
    defaultShoe: {
      upperW: 0.495,
      upperH: 0.115,
      upperD: 0.535,
      upperR: 0.026,
      soleW: 0.515,
      soleH: 0.075,
      soleD: 0.565,
      soleR: 0.024,
    },
  },
};

export const BODY_PROFILE_OPTIONS: BodyDimensionsSpec[] = [
  BODY_PROFILE_SPECS.lumi_default,
  BODY_PROFILE_SPECS.male_r15_blocky,
];

export function sanitizeBodyProfile(raw: unknown): BodyProfileId {
  if (raw === 'male_r15_blocky' || raw === 'lumi_default') {
    return raw;
  }
  return DEFAULT_BODY_PROFILE;
}

export type CharacterTypeId =
  | 'male_standard'
  | 'female_standard'
  | 'male_adult'
  | 'female_adult'
  | 'boy_child'
  | 'girl_child'
  | 'neutral_adult'
  | 'elder_male'
  | 'elder_female';

export const DEFAULT_CHARACTER_TYPE: CharacterTypeId = 'female_standard';
export const DEFAULT_SKIN_COLOR = '#ecc0a3';

export interface BodyScaleVec {
  x: number;
  y: number;
  z: number;
}

export interface CharacterTypeSpec {
  id: CharacterTypeId;
  label: string;
  shortLabel: string;
  category: string;
  description: string;
  defaultBodyProfile: BodyProfileId;
  defaultBodyScale: BodyScaleVec;
  defaultSkinColor: string;
  defaultHead: HeadConfig;
}

export const CHARACTER_TYPE_SPECS: Record<CharacterTypeId, CharacterTypeSpec> = {
  male_standard: {
    id: 'male_standard',
    label: 'Laki-laki Standar',
    shortLabel: 'Laki-laki',
    category: 'Standar R15',
    description: 'Proporsi Male R15 Blocky standar dengan bahu sedikit lebih lebar dan torso lurus.',
    defaultBodyProfile: 'male_r15_blocky',
    defaultBodyScale: { x: 1.0, y: 1.0, z: 1.0 },
    defaultSkinColor: DEFAULT_SKIN_COLOR,
    defaultHead: { ...DEFAULT_HEAD_CONFIG },
  },
  female_standard: {
    id: 'female_standard',
    label: 'Perempuan Standar',
    shortLabel: 'Perempuan',
    category: 'Standar R15',
    description: 'Proporsi R15 standar lembut setara Lumi asli dengan keseimbangan tubuh klasik.',
    defaultBodyProfile: 'lumi_default',
    defaultBodyScale: { x: 1.0, y: 1.0, z: 1.0 },
    defaultSkinColor: DEFAULT_SKIN_COLOR,
    defaultHead: { ...DEFAULT_HEAD_CONFIG },
  },
  male_adult: {
    id: 'male_adult',
    label: 'Laki-laki Dewasa',
    shortLabel: 'Pria Dewasa',
    category: 'Dewasa',
    description: 'Postur laki-laki dewasa sedikit lebih tinggi dan bidang bahu lebih tegap.',
    defaultBodyProfile: 'male_r15_blocky',
    defaultBodyScale: { x: 1.04, y: 1.08, z: 1.03 },
    defaultSkinColor: DEFAULT_SKIN_COLOR,
    defaultHead: { ...DEFAULT_HEAD_CONFIG },
  },
  female_adult: {
    id: 'female_adult',
    label: 'Perempuan Dewasa',
    shortLabel: 'Wanita Dewasa',
    category: 'Dewasa',
    description: 'Postur perempuan dewasa lebih jenjang dengan proporsi elegan dan rapi.',
    defaultBodyProfile: 'lumi_default',
    defaultBodyScale: { x: 1.0, y: 1.06, z: 1.0 },
    defaultSkinColor: DEFAULT_SKIN_COLOR,
    defaultHead: { ...DEFAULT_HEAD_CONFIG },
  },
  boy_child: {
    id: 'boy_child',
    label: 'Anak Laki-laki',
    shortLabel: 'Anak Lk',
    category: 'Anak',
    description: 'Postur anak laki-laki lebih ringkas dan lebih pendek dengan gaya blocky R15.',
    defaultBodyProfile: 'male_r15_blocky',
    defaultBodyScale: { x: 0.89, y: 0.8, z: 0.89 },
    defaultSkinColor: DEFAULT_SKIN_COLOR,
    defaultHead: { ...DEFAULT_HEAD_CONFIG },
  },
  girl_child: {
    id: 'girl_child',
    label: 'Anak Perempuan',
    shortLabel: 'Anak Pr',
    category: 'Anak',
    description: 'Postur anak perempuan mungil, ringan, dan proporsional untuk animasi R15.',
    defaultBodyProfile: 'lumi_default',
    defaultBodyScale: { x: 0.87, y: 0.78, z: 0.87 },
    defaultSkinColor: DEFAULT_SKIN_COLOR,
    defaultHead: { ...DEFAULT_HEAD_CONFIG },
  },
  neutral_adult: {
    id: 'neutral_adult',
    label: 'Dewasa Netral',
    shortLabel: 'Netral',
    category: 'Netral',
    description: 'Postur dewasa netral yang seimbang untuk karakter unisex modern.',
    defaultBodyProfile: 'lumi_default',
    defaultBodyScale: { x: 1.02, y: 1.04, z: 1.01 },
    defaultSkinColor: DEFAULT_SKIN_COLOR,
    defaultHead: { ...DEFAULT_HEAD_CONFIG },
  },
  elder_male: {
    id: 'elder_male',
    label: 'Lansia Laki-laki',
    shortLabel: 'Lansia Lk',
    category: 'Lansia',
    description: 'Postur lansia laki-laki berwibawa dengan bahu sedikit membungkuk alami.',
    defaultBodyProfile: 'male_r15_blocky',
    defaultBodyScale: { x: 1.01, y: 0.98, z: 1.02 },
    defaultSkinColor: DEFAULT_SKIN_COLOR,
    defaultHead: { ...DEFAULT_HEAD_CONFIG },
  },
  elder_female: {
    id: 'elder_female',
    label: 'Lansia Perempuan',
    shortLabel: 'Lansia Pr',
    category: 'Lansia',
    description: 'Postur lansia perempuan hangat dan sedikit lebih pendek dari standar dewasa.',
    defaultBodyProfile: 'lumi_default',
    defaultBodyScale: { x: 0.98, y: 0.96, z: 0.99 },
    defaultSkinColor: DEFAULT_SKIN_COLOR,
    defaultHead: { ...DEFAULT_HEAD_CONFIG },
  },
};

export const CHARACTER_TYPE_OPTIONS: CharacterTypeSpec[] = [
  CHARACTER_TYPE_SPECS.male_standard,
  CHARACTER_TYPE_SPECS.female_standard,
  CHARACTER_TYPE_SPECS.male_adult,
  CHARACTER_TYPE_SPECS.female_adult,
  CHARACTER_TYPE_SPECS.boy_child,
  CHARACTER_TYPE_SPECS.girl_child,
  CHARACTER_TYPE_SPECS.neutral_adult,
  CHARACTER_TYPE_SPECS.elder_male,
  CHARACTER_TYPE_SPECS.elder_female,
];

export const SKIN_COLOR_SWATCHES: Array<{ label: string; hex: string }> = [
  { label: 'Lumi Peach', hex: '#f4cab1' },
  { label: 'Ivory Fair', hex: '#fae0cf' },
  { label: 'Soft Warm', hex: '#ecc0a3' },
  { label: 'Golden Tan', hex: '#dda683' },
  { label: 'Honey Bronze', hex: '#c68963' },
  { label: 'Chestnut', hex: '#9e6747' },
  { label: 'Deep Cocoa', hex: '#6f4631' },
  { label: 'Cool Pale', hex: '#f1dbd2' },
];

export function sanitizeCharacterType(raw: unknown): CharacterTypeId {
  if (typeof raw === 'string' && raw in CHARACTER_TYPE_SPECS) {
    return raw as CharacterTypeId;
  }
  return DEFAULT_CHARACTER_TYPE;
}

export function inferCharacterType(
  rawType: unknown,
  bodyProfile?: BodyProfileId
): CharacterTypeId {
  if (typeof rawType === 'string' && rawType in CHARACTER_TYPE_SPECS) {
    return rawType as CharacterTypeId;
  }
  return bodyProfile === 'male_r15_blocky' ? 'male_standard' : 'female_standard';
}

export function sanitizeBodyScale(
  raw?: Partial<BodyScaleVec> | null,
  fallback: BodyScaleVec = { x: 1, y: 1, z: 1 }
): BodyScaleVec {
  const clampScale = (v: unknown, fb: number) =>
    typeof v === 'number' && Number.isFinite(v)
      ? Math.max(0.68, Math.min(1.25, v))
      : fb;
  return {
    x: clampScale(raw?.x, fallback.x),
    y: clampScale(raw?.y, fallback.y),
    z: clampScale(raw?.z, fallback.z),
  };
}

export function sanitizeSkinColor(raw: unknown, fallback = DEFAULT_SKIN_COLOR): string {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw)) {
    return raw.toLowerCase();
  }
  return fallback;
}

