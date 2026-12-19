import {
  type BodyProfileId,
  CHARACTER_TYPE_OPTIONS,
  CHARACTER_TYPE_SPECS,
  type CharacterTypeId,
  DEFAULT_CHARACTER_TYPE,
  sanitizeBodyProfile,
  sanitizeCharacterType,
} from './bodyProfile';
import type { AccessoryConfig } from './accessoriesEngine';
import type { ModularLibraryItem } from './modularLibraryModels';

// =============================================================================
// KIBOVERSE P2.2.0 — Advanced Permanent Clothing & Accessories Library Schema
// =============================================================================

export type ClothingLibraryCategory =
  | 'full_outfit'
  | 'tops'
  | 'bottoms'
  | 'outerwear'
  | 'dresses'
  | 'uniforms'
  | 'homewear'
  | 'footwear'
  | 'accessories'
  | 'saved_outfits';

export const CLOTHING_LIBRARY_CATEGORIES: Array<{
  id: ClothingLibraryCategory;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'full_outfit',
    label: 'Full Outfit',
    shortLabel: 'Full',
    description: 'Setelan lengkap berisi atasan, bawahan, outerwear, sepatu, dan aksesori.',
  },
  {
    id: 'tops',
    label: 'Tops',
    shortLabel: 'Tops',
    description: 'Kaos, kemeja, blus, sweater, dan atasan modular.',
  },
  {
    id: 'bottoms',
    label: 'Bottoms',
    shortLabel: 'Bottoms',
    description: 'Celana panjang, pendek, jeans, dan rok.',
  },
  {
    id: 'outerwear',
    label: 'Outerwear',
    shortLabel: 'Outer',
    description: 'Jaket, hoodie, cardigan, blazer, dan luaran berlapis.',
  },
  {
    id: 'dresses',
    label: 'Dresses',
    shortLabel: 'Dress',
    description: 'Dress dan terusan.',
  },
  {
    id: 'uniforms',
    label: 'Uniforms',
    shortLabel: 'Uniform',
    description: 'Seragam profesi dan sekolah.',
  },
  {
    id: 'homewear',
    label: 'Homewear',
    shortLabel: 'Home',
    description: 'Pakaian rumahan dan piyama.',
  },
  {
    id: 'footwear',
    label: 'Footwear',
    shortLabel: 'Shoes',
    description: 'Sepatu, sandal, dan boots.',
  },
  {
    id: 'accessories',
    label: 'Accessories',
    shortLabel: 'Aksesori',
    description: 'Topi, helm, tas, kacamata, jam tangan, dasi, dan aksesori kepala.',
  },
  {
    id: 'saved_outfits',
    label: 'Saved Outfits',
    shortLabel: 'Saved',
    description: 'Kombinasi Mix & Match tersimpan sebagai preset permanen.',
  },
];

export type ClothingComponentType =
  | 'full_outfit'
  | 'top'
  | 'bottom'
  | 'outerwear'
  | 'dress'
  | 'uniform'
  | 'homewear'
  | 'footwear'
  | 'accessory';

export type ClothingSlot =
  | 'full_outfit'
  | 'inner_top'
  | 'socks'
  | 'top'
  | 'outerwear'
  | 'bottom'
  | 'dress'
  | 'footwear'
  | 'head_accessory'
  | 'eye_accessory'
  | 'neck_accessory'
  | 'wrist_accessory'
  | 'bag_accessory';

export const MIX_MATCH_SLOT_META: Array<{
  slot: ClothingSlot;
  label: string;
  defaultPriority: number;
}> = [
  { slot: 'inner_top', label: 'Inner Top', defaultPriority: 10 },
  { slot: 'socks', label: 'Kaus Kaki', defaultPriority: 12 },
  { slot: 'footwear', label: 'Sepatu', defaultPriority: 15 },
  { slot: 'bottom', label: 'Bawahan', defaultPriority: 20 },
  { slot: 'top', label: 'Atasan', defaultPriority: 30 },
  { slot: 'dress', label: 'Dress / Terusan', defaultPriority: 35 },
  { slot: 'outerwear', label: 'Outerwear / Jaket', defaultPriority: 50 },
  { slot: 'neck_accessory', label: 'Leher / Dasi', defaultPriority: 60 },
  { slot: 'wrist_accessory', label: 'Tangan / Jam', defaultPriority: 65 },
  { slot: 'bag_accessory', label: 'Punggung / Tas', defaultPriority: 70 },
  { slot: 'eye_accessory', label: 'Wajah / Kacamata', defaultPriority: 75 },
  { slot: 'head_accessory', label: 'Aksesori Kepala', defaultPriority: 80 },
];

export const FULL_SLOT_LIST: Array<{
  slot: ClothingSlot;
  label: string;
  shortLabel: string;
  emptyHint: string;
  categoryHint: ClothingLibraryCategory;
}> = [
  { slot: 'full_outfit', label: 'Full Outfit', shortLabel: 'Full', emptyHint: 'Pilih setelan', categoryHint: 'full_outfit' },
  { slot: 'top', label: 'Atasan', shortLabel: 'Atasan', emptyHint: 'Pilih atasan', categoryHint: 'tops' },
  { slot: 'bottom', label: 'Bawahan', shortLabel: 'Bawahan', emptyHint: 'Pilih bawahan', categoryHint: 'bottoms' },
  { slot: 'outerwear', label: 'Outerwear', shortLabel: 'Outer', emptyHint: 'Tidak Ada', categoryHint: 'outerwear' },
  { slot: 'dress', label: 'Dress', shortLabel: 'Dress', emptyHint: 'Tidak Ada', categoryHint: 'dresses' },
  { slot: 'footwear', label: 'Sepatu', shortLabel: 'Sepatu', emptyHint: 'Tanpa Sepatu', categoryHint: 'footwear' },
  { slot: 'socks', label: 'Kaus Kaki', shortLabel: 'Kaus Kaki', emptyHint: 'Tidak Ada', categoryHint: 'accessories' },
  { slot: 'head_accessory', label: 'Aksesori Kepala', shortLabel: 'Kepala', emptyHint: 'Tidak Ada', categoryHint: 'accessories' },
  { slot: 'eye_accessory', label: 'Wajah', shortLabel: 'Wajah', emptyHint: 'Tidak Ada', categoryHint: 'accessories' },
  { slot: 'neck_accessory', label: 'Leher', shortLabel: 'Leher', emptyHint: 'Tidak Ada', categoryHint: 'accessories' },
  { slot: 'wrist_accessory', label: 'Tangan', shortLabel: 'Tangan', emptyHint: 'Tidak Ada', categoryHint: 'accessories' },
  { slot: 'bag_accessory', label: 'Punggung', shortLabel: 'Punggung', emptyHint: 'Tidak Ada', categoryHint: 'accessories' },
];

export const DEFAULT_SLOT_PRIORITY: Record<ClothingSlot, number> = {
  inner_top: 10,
  socks: 12,
  footwear: 15,
  bottom: 20,
  top: 30,
  dress: 35,
  full_outfit: 30,
  outerwear: 50,
  neck_accessory: 60,
  wrist_accessory: 65,
  bag_accessory: 70,
  eye_accessory: 75,
  head_accessory: 80,
};

export type GenderTag = 'male' | 'female' | 'neutral';
export type AgeGroupTag = 'child' | 'teen' | 'adult' | 'elder';
export type FitMode = 'regular' | 'loose' | 'oversized';

export type NpcRoleTag =
  | 'mayor'
  | 'director'
  | 'office_worker'
  | 'police'
  | 'doctor'
  | 'nurse'
  | 'teacher'
  | 'student'
  | 'security_guard'
  | 'chef'
  | 'hotel_staff'
  | 'driver'
  | 'construction_worker'
  | 'cleaner'
  | 'citizen';

export const NPC_ROLE_OPTIONS: Array<{ id: NpcRoleTag; label: string }> = [
  { id: 'mayor', label: 'Wali Kota' },
  { id: 'director', label: 'Direktur' },
  { id: 'office_worker', label: 'Pegawai Kantor' },
  { id: 'police', label: 'Polisi' },
  { id: 'doctor', label: 'Dokter' },
  { id: 'nurse', label: 'Perawat' },
  { id: 'teacher', label: 'Guru' },
  { id: 'student', label: 'Siswa' },
  { id: 'security_guard', label: 'Satpam' },
  { id: 'chef', label: 'Koki' },
  { id: 'hotel_staff', label: 'Petugas Hotel' },
  { id: 'driver', label: 'Sopir' },
  { id: 'construction_worker', label: 'Pekerja Konstruksi' },
  { id: 'cleaner', label: 'Petugas Kebersihan' },
  { id: 'citizen', label: 'Warga Biasa' },
];

export type FormalityTag =
  | 'formal'
  | 'semi_formal'
  | 'casual'
  | 'workwear'
  | 'homewear'
  | 'sportswear'
  | 'uniform';

export type PositionLevelTag =
  | 'government_official'
  | 'executive'
  | 'professional'
  | 'staff'
  | 'worker'
  | 'student'
  | 'citizen';

export type OutfitContextTag =
  | 'formal_event'
  | 'office'
  | 'workplace'
  | 'school'
  | 'hospital'
  | 'outdoor'
  | 'casual'
  | 'home'
  | 'sleepwear'
  | 'sports';

export const OUTFIT_CONTEXT_OPTIONS: Array<{ id: OutfitContextTag; label: string }> = [
  { id: 'formal_event', label: 'Acara Formal' },
  { id: 'office', label: 'Kantor' },
  { id: 'workplace', label: 'Tempat Kerja' },
  { id: 'school', label: 'Sekolah' },
  { id: 'hospital', label: 'Rumah Sakit' },
  { id: 'outdoor', label: 'Outdoor' },
  { id: 'casual', label: 'Kasual' },
  { id: 'home', label: 'Rumah' },
  { id: 'sleepwear', label: 'Tidur / Piyama' },
  { id: 'sports', label: 'Olahraga' },
];

export const ALL_BODY_TYPES: CharacterTypeId[] = CHARACTER_TYPE_OPTIONS.map((spec) => spec.id);

export const GENDER_LABELS: Record<GenderTag, string> = {
  male: 'Laki-laki',
  female: 'Perempuan',
  neutral: 'Netral / Unisex',
};

export const AGE_GROUP_LABELS: Record<AgeGroupTag, string> = {
  child: 'Anak',
  teen: 'Remaja',
  adult: 'Dewasa',
  elder: 'Lansia',
};

export const BODY_TYPE_TO_GENDER: Record<CharacterTypeId, GenderTag> = {
  male_standard: 'male',
  female_standard: 'female',
  male_adult: 'male',
  female_adult: 'female',
  boy_child: 'male',
  girl_child: 'female',
  neutral_adult: 'neutral',
  elder_male: 'male',
  elder_female: 'female',
};

export const BODY_TYPE_TO_AGE: Record<CharacterTypeId, AgeGroupTag> = {
  male_standard: 'teen',
  female_standard: 'teen',
  male_adult: 'adult',
  female_adult: 'adult',
  boy_child: 'child',
  girl_child: 'child',
  neutral_adult: 'adult',
  elder_male: 'elder',
  elder_female: 'elder',
};

// =============================================================================
// Smart Auto Outfit Fit V2 Configuration (independent per assetId + bodyType)
// =============================================================================

export interface SmartFitV2Config {
  positionX: number;
  positionY: number;
  positionZ: number;
  rotationX: number; // degrees
  rotationY: number; // degrees
  rotationZ: number; // degrees
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  sleeveLength: number;
  torsoLength: number;
  waistFit: number;
  legLength: number;
  clearance: number;
  fitMode: FitMode;
  layeringPriority: number;
  preserveSilhouette: boolean;
  autoFitted: boolean;
  approved: boolean;
  fittedBodyType: CharacterTypeId;
  updatedAt?: number;
}

export const DEFAULT_SMART_FIT_V2: SmartFitV2Config = {
  positionX: 0,
  positionY: 0,
  positionZ: 0,
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  sleeveLength: 1,
  torsoLength: 1,
  waistFit: 1,
  legLength: 1,
  clearance: 0.012,
  fitMode: 'regular',
  layeringPriority: 30,
  preserveSilhouette: true,
  autoFitted: false,
  approved: false,
  fittedBodyType: DEFAULT_CHARACTER_TYPE,
};

export const FIT_MODE_OFFSETS: Record<FitMode, { ease: number; clearanceBonus: number; label: string }> = {
  regular: { ease: 1.0, clearanceBonus: 0.0, label: 'Regular Fit' },
  loose: { ease: 1.055, clearanceBonus: 0.004, label: 'Loose Fit' },
  oversized: { ease: 1.11, clearanceBonus: 0.008, label: 'Oversized' },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function sanitizeFitMode(raw: unknown, fallback: FitMode = 'regular'): FitMode {
  if (raw === 'regular' || raw === 'loose' || raw === 'oversized') return raw;
  return fallback;
}

export function sanitizeSmartFitV2(
  raw?: Partial<SmartFitV2Config> | null,
  fallback: SmartFitV2Config = DEFAULT_SMART_FIT_V2
): SmartFitV2Config {
  const r = raw ?? {};
  return {
    positionX: clamp(finiteOr(r.positionX, fallback.positionX), -0.3, 0.3),
    positionY: clamp(finiteOr(r.positionY, fallback.positionY), -0.35, 0.35),
    positionZ: clamp(finiteOr(r.positionZ, fallback.positionZ), -0.25, 0.25),
    rotationX: clamp(finiteOr(r.rotationX, fallback.rotationX), -45, 45),
    rotationY: clamp(finiteOr(r.rotationY, fallback.rotationY), -45, 45),
    rotationZ: clamp(finiteOr(r.rotationZ, fallback.rotationZ), -45, 45),
    scaleX: clamp(finiteOr(r.scaleX, fallback.scaleX), 0.72, 1.45),
    scaleY: clamp(finiteOr(r.scaleY, fallback.scaleY), 0.72, 1.45),
    scaleZ: clamp(finiteOr(r.scaleZ, fallback.scaleZ), 0.72, 1.45),
    sleeveLength: clamp(finiteOr(r.sleeveLength, fallback.sleeveLength), 0.85, 1.2),
    torsoLength: clamp(finiteOr(r.torsoLength, fallback.torsoLength), 0.85, 1.18),
    waistFit: clamp(finiteOr(r.waistFit, fallback.waistFit), 0.88, 1.22),
    legLength: clamp(finiteOr(r.legLength, fallback.legLength), 0.85, 1.16),
    clearance: clamp(finiteOr(r.clearance, fallback.clearance), 0.006, 0.045),
    fitMode: sanitizeFitMode(r.fitMode, fallback.fitMode),
    layeringPriority: clamp(Math.round(finiteOr(r.layeringPriority, fallback.layeringPriority)), 1, 100),
    preserveSilhouette:
      typeof r.preserveSilhouette === 'boolean' ? r.preserveSilhouette : fallback.preserveSilhouette,
    autoFitted: typeof r.autoFitted === 'boolean' ? r.autoFitted : fallback.autoFitted,
    approved: typeof r.approved === 'boolean' ? r.approved : fallback.approved,
    fittedBodyType: sanitizeCharacterType(r.fittedBodyType ?? fallback.fittedBodyType),
    ...(typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? { updatedAt: r.updatedAt } : {}),
  };
}

export type SmartFitV2Key = string; // `${assetId}::${bodyType}`

export function makeSmartFitV2Key(assetId: string, bodyType: CharacterTypeId): SmartFitV2Key {
  return `${assetId}::${sanitizeCharacterType(bodyType)}`;
}

export function sanitizeSmartFitV2Map(raw: unknown): Record<SmartFitV2Key, SmartFitV2Config> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<SmartFitV2Key, SmartFitV2Config> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k || !v || typeof v !== 'object') continue;
    out[k] = sanitizeSmartFitV2(v as Partial<SmartFitV2Config>);
  }
  return out;
}

/**
 * Returns the saved fitting for a specific (assetId, bodyType), falling back to the
 * asset default without mutating or re-Auto-Fitting an approved configuration.
 */
export function resolveSmartFitV2ForBodyType(
  assetId: string,
  bodyType: CharacterTypeId,
  fitMap: Record<SmartFitV2Key, SmartFitV2Config>,
  assetDefault?: Partial<SmartFitV2Config>
): SmartFitV2Config {
  const key = makeSmartFitV2Key(assetId, bodyType);
  const existing = fitMap[key];
  if (existing) {
    return sanitizeSmartFitV2(existing);
  }
  return sanitizeSmartFitV2({
    ...DEFAULT_SMART_FIT_V2,
    ...assetDefault,
    fittedBodyType: bodyType,
    autoFitted: false,
    approved: false,
  });
}

export function shouldAutoFitAssetForBodyType(
  assetId: string,
  bodyType: CharacterTypeId,
  fitMap: Record<SmartFitV2Key, SmartFitV2Config>
): boolean {
  const existing = fitMap[makeSmartFitV2Key(assetId, bodyType)];
  if (!existing) return true;
  if (existing.approved) return false;
  if (existing.autoFitted) return false;
  return true;
}

export function computeBodyAdaptiveSmartFitV2(
  asset: ClothingAssetMetadata,
  bodyType: CharacterTypeId
): SmartFitV2Config {
  const safeType = sanitizeCharacterType(bodyType);
  const spec = CHARACTER_TYPE_SPECS[safeType];
  // Never alter body proportions; compute non-destructive garment clearance & ease matched to body profile
  const isChild = BODY_TYPE_TO_AGE[safeType] === 'child';
  const isElder = BODY_TYPE_TO_AGE[safeType] === 'elder';
  const isMaleBlocky = spec.defaultBodyProfile === 'male_r15_blocky';
  const modeInfo = FIT_MODE_OFFSETS[asset.fitMode];

  const baseClearance = clamp(
    (asset.defaultFitting.clearance || 0.012) +
      modeInfo.clearanceBonus +
      (asset.clothingSlot === 'outerwear' ? 0.008 : 0) +
      (isChild ? 0.002 : 0),
    0.008,
    0.042
  );

  return sanitizeSmartFitV2({
    ...asset.defaultFitting,
    fittedBodyType: safeType,
    clearance: baseClearance,
    layeringPriority: asset.layeringPriority,
    waistFit: isElder ? 1.03 : isMaleBlocky ? 1.01 : 1.0,
    autoFitted: true,
    approved: false,
    updatedAt: Date.now(),
  });
}

// =============================================================================
// Non-Destructive Color & Material Override Controls
// =============================================================================

export interface ClothingMaterialOverride {
  enabled: boolean;
  primaryColor: string | null; // null = preserve original color
  secondaryColor: string | null;
  accentColor: string | null;
  roughness: number | null; // 0..1, null = preserve original
  metalness: number | null; // 0..1, null = preserve original
  textureVisibility: number; // 0 (solid color) .. 1 (full original texture & motif)
}

export const DEFAULT_MATERIAL_OVERRIDE: ClothingMaterialOverride = {
  enabled: false,
  primaryColor: null,
  secondaryColor: null,
  accentColor: null,
  roughness: null,
  metalness: null,
  textureVisibility: 1,
};

function sanitizeNullableHex(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(trimmed) ? trimmed : null;
}

export function sanitizeMaterialOverride(
  raw?: Partial<ClothingMaterialOverride> | null
): ClothingMaterialOverride {
  const r = raw ?? {};
  const primaryColor = sanitizeNullableHex(r.primaryColor);
  const secondaryColor = sanitizeNullableHex(r.secondaryColor);
  const accentColor = sanitizeNullableHex(r.accentColor);
  const roughness =
    typeof r.roughness === 'number' && Number.isFinite(r.roughness)
      ? clamp(r.roughness, 0, 1)
      : null;
  const metalness =
    typeof r.metalness === 'number' && Number.isFinite(r.metalness)
      ? clamp(r.metalness, 0, 1)
      : null;
  const textureVisibility = clamp(finiteOr(r.textureVisibility, 1), 0, 1);
  const enabled = Boolean(
    r.enabled ||
      primaryColor ||
      secondaryColor ||
      accentColor ||
      roughness !== null ||
      metalness !== null ||
      textureVisibility < 0.999
  );
  return {
    enabled,
    primaryColor,
    secondaryColor,
    accentColor,
    roughness,
    metalness,
    textureVisibility,
  };
}

export function sanitizeMaterialOverrideMap(
  raw: unknown
): Record<string, ClothingMaterialOverride> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, ClothingMaterialOverride> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k || !v || typeof v !== 'object') continue;
    out[k] = sanitizeMaterialOverride(v as Partial<ClothingMaterialOverride>);
  }
  return out;
}

export function isMaterialOverrideModified(o?: ClothingMaterialOverride | null): boolean {
  if (!o) return false;
  return Boolean(
    o.primaryColor ||
      o.secondaryColor ||
      o.accentColor ||
      o.roughness !== null ||
      o.metalness !== null ||
      o.textureVisibility < 0.999
  );
}

// =============================================================================
// Permanent Asset Metadata (PDF §7 & §8)
// =============================================================================

export interface ClothingAssetMetadata {
  id: string; // unique & stable even if renamed
  name: string;
  subtitle?: string;
  description?: string;
  category: ClothingLibraryCategory;
  subcategory: string;
  componentType: ClothingComponentType;
  compatibleGenders: GenderTag[];
  compatibleAgeGroups: AgeGroupTag[];
  compatibleBodyTypes: CharacterTypeId[];
  roles: NpcRoleTag[];
  positionLevel: PositionLevelTag;
  formality: FormalityTag;
  contexts: OutfitContextTag[];
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  material: string;
  motif: string;
  cut: string;
  clothingSlot: ClothingSlot;
  layeringPriority: number;
  fitMode: FitMode;
  defaultFitting: SmartFitV2Config;
  geometryPath: string | null;
  texturePaths: string[];
  thumbnailPath: string | null;
  version: string;
  source: 'builtin' | 'user' | 'imported' | 'saved_preset';
  locked: boolean;
  isPermanentSource: boolean;
  tags: string[];
  /** Optional link to parent built-in procedural outfit for Mix & Match components */
  originOutfitId?: string;
  /** Optional part selector inside a procedural outfit */
  proceduralPart?:
    | 'full'
    | 'inner_top'
    | 'top'
    | 'outerwear'
    | 'bottom'
    | 'footwear'
    | 'socks'
    | 'neck_accessory'
    | 'head_accessory';
  /** Optional head accessory key for built-in accessoriesEngine toggles */
  builtinAccessoryKey?: keyof AccessoryConfig;
  /** Optional saved composition for saved_outfits entries */
  savedComposition?: ActiveOutfitComposition;
  /** Optional base64 thumbnail cached after 3D render */
  thumbnailDataUrl?: string;
  createdAt?: number;
  updatedAt?: number;
}

// =============================================================================
// Mix & Match & Full Outfit Composition
// =============================================================================

export type OutfitMode = 'full_outfit' | 'mix_match';

export interface ActiveOutfitComposition {
  mode: OutfitMode;
  baseOutfitId: string;
  slots: Partial<Record<Exclude<ClothingSlot, 'full_outfit'>, string>>;
  /** Head accessory keys synced with existing accessoriesEngine */
  headAccessories: Partial<Record<keyof AccessoryConfig, boolean>>;
  materialOverrides: Record<string, ClothingMaterialOverride>;
  /** Slots locked by the user so Smart Mix & Match never overwrites them */
  lockedSlots?: Partial<Record<ClothingSlot, boolean>>;
  /** Explicit "Tanpa Sepatu" barefoot state */
  barefoot?: boolean;
  /** Keeps base full outfit visible (e.g. Lumi pastel dress) while swapping shoes/socks/accessories */
  keepBaseOutfit?: boolean;
}

export function createEmptyComposition(baseOutfitId = 'lumi_pastel_default'): ActiveOutfitComposition {
  return {
    mode: 'full_outfit',
    baseOutfitId,
    slots: {},
    headAccessories: {},
    materialOverrides: {},
    lockedSlots: {},
    barefoot: false,
    keepBaseOutfit: false,
  };
}

export function sanitizeComposition(raw: unknown, fallbackOutfitId = 'lumi_pastel_default'): ActiveOutfitComposition {
  if (!raw || typeof raw !== 'object') {
    return createEmptyComposition(fallbackOutfitId);
  }
  const r = raw as Partial<ActiveOutfitComposition>;
  const mode: OutfitMode = r.mode === 'mix_match' ? 'mix_match' : 'full_outfit';
  const baseOutfitId =
    typeof r.baseOutfitId === 'string' && r.baseOutfitId.trim()
      ? r.baseOutfitId.trim()
      : fallbackOutfitId;
  const slots: Partial<Record<Exclude<ClothingSlot, 'full_outfit'>, string>> = {};
  if (r.slots && typeof r.slots === 'object') {
    for (const meta of MIX_MATCH_SLOT_META) {
      const slotKey = meta.slot as Exclude<ClothingSlot, 'full_outfit'>;
      const val = (r.slots as Record<string, unknown>)[slotKey];
      if (typeof val === 'string' && val.trim()) {
        slots[slotKey] = val.trim();
      }
    }
  }
  const headAccessories: Partial<Record<keyof AccessoryConfig, boolean>> = {};
  if (r.headAccessories && typeof r.headAccessories === 'object') {
    for (const key of ['clips', 'bows', 'flowers', 'headband', 'bonnet', 'hat', 'headphones'] as const) {
      if (typeof (r.headAccessories as Record<string, unknown>)[key] === 'boolean') {
        headAccessories[key] = Boolean((r.headAccessories as Record<string, unknown>)[key]);
      }
    }
  }
  const lockedSlots: Partial<Record<ClothingSlot, boolean>> = {};
  if (r.lockedSlots && typeof r.lockedSlots === 'object') {
    for (const item of FULL_SLOT_LIST) {
      if ((r.lockedSlots as Record<string, unknown>)[item.slot] === true) {
        lockedSlots[item.slot] = true;
      }
    }
  }
  return {
    mode,
    baseOutfitId,
    slots,
    headAccessories,
    materialOverrides: sanitizeMaterialOverrideMap(r.materialOverrides),
    lockedSlots,
    barefoot: r.barefoot === true,
    keepBaseOutfit: r.keepBaseOutfit === true,
  };
}

export function isAssetCompatibleWithBodyType(
  asset: Pick<ClothingAssetMetadata, 'compatibleBodyTypes'>,
  bodyType: CharacterTypeId
): boolean {
  if (!asset.compatibleBodyTypes || asset.compatibleBodyTypes.length === 0) return false;
  return asset.compatibleBodyTypes.includes(sanitizeCharacterType(bodyType));
}

export interface ApplyCompositionResult {
  ok: boolean;
  composition: ActiveOutfitComposition;
  replacedSlots: string[];
  clearedConflicts: string[];
  error?: string;
}

/**
 * Applies a clothing or accessory asset into an ActiveOutfitComposition while enforcing:
 * - body-type compatibility (never forcing incompatible assets)
 * - slot exclusivity (no duplicate item in same slot)
 * - layering conflict resolution (dress clears top/bottom; top swaps independently of bottom/footwear/outerwear)
 */
export function applyAssetToComposition(
  current: ActiveOutfitComposition,
  asset: ClothingAssetMetadata,
  bodyType: CharacterTypeId
): ApplyCompositionResult {
  if (!isAssetCompatibleWithBodyType(asset, bodyType)) {
    return {
      ok: false,
      composition: current,
      replacedSlots: [],
      clearedConflicts: [],
      error: `Aset "${asset.name}" tidak kompatibel dengan tipe tubuh ${CHARACTER_TYPE_SPECS[bodyType].label}.`,
    };
  }

  const next: ActiveOutfitComposition = {
    mode: current.mode,
    baseOutfitId: current.baseOutfitId,
    slots: { ...current.slots },
    headAccessories: { ...current.headAccessories },
    materialOverrides: { ...current.materialOverrides },
    lockedSlots: { ...(current.lockedSlots ?? {}) },
    barefoot: current.barefoot === true,
    keepBaseOutfit: current.keepBaseOutfit === true,
  };
  const replacedSlots: string[] = [];
  const clearedConflicts: string[] = [];

  if (asset.category === 'saved_outfits' && asset.savedComposition) {
    const saved = sanitizeComposition(asset.savedComposition, asset.savedComposition.baseOutfitId);
    return {
      ok: true,
      composition: {
        ...saved,
        lockedSlots: { ...(current.lockedSlots ?? {}), ...(saved.lockedSlots ?? {}) },
      },
      replacedSlots: ['full_outfit'],
      clearedConflicts: [],
    };
  }

  if (asset.clothingSlot === 'full_outfit' || asset.componentType === 'full_outfit') {
    next.mode = 'full_outfit';
    next.baseOutfitId = asset.originOutfitId || asset.id;
    next.slots = {};
    next.barefoot = false;
    next.keepBaseOutfit = false;
    replacedSlots.push('full_outfit');
    return { ok: true, composition: next, replacedSlots, clearedConflicts };
  }

  // Mix & Match component assignment — preserve base full outfit layers when transitioning
  const slot = asset.clothingSlot as Exclude<ClothingSlot, 'full_outfit'>;
  const wasFullOutfit = current.mode === 'full_outfit';
  next.mode = 'mix_match';

  if (wasFullOutfit) {
    const baseId = current.baseOutfitId;
    const isLumiBase = baseId === 'lumi_pastel_default';
    if (isLumiBase && (slot === 'footwear' || slot === 'socks' || slot === 'head_accessory' || slot === 'eye_accessory' || slot === 'neck_accessory' || slot === 'wrist_accessory' || slot === 'bag_accessory' || slot === 'outerwear')) {
      // Keep Lumi's pastel dress & socks intact while swapping ONLY shoes/socks/accessories
      next.keepBaseOutfit = true;
    } else if (!isLumiBase && BUILTIN_FULL_OUTFIT_METADATA.some((o) => o.id === baseId)) {
      // Decompose procedural full outfit into its separable Mix & Match parts so nothing disappears!
      const sepInner = BUILTIN_MIX_MATCH_COMPONENTS.find((c) => c.originOutfitId === baseId && c.clothingSlot === 'inner_top');
      const sepTop = BUILTIN_MIX_MATCH_COMPONENTS.find((c) => c.originOutfitId === baseId && c.clothingSlot === 'top');
      const sepOuter = BUILTIN_MIX_MATCH_COMPONENTS.find((c) => c.originOutfitId === baseId && c.clothingSlot === 'outerwear');
      const sepBottom = BUILTIN_MIX_MATCH_COMPONENTS.find((c) => c.originOutfitId === baseId && c.clothingSlot === 'bottom');
      const sepShoe = BUILTIN_MIX_MATCH_COMPONENTS.find((c) => c.originOutfitId === baseId && c.clothingSlot === 'footwear');
      const sepNeck = BUILTIN_MIX_MATCH_COMPONENTS.find((c) => c.originOutfitId === baseId && c.clothingSlot === 'neck_accessory');
      const sepHead = BUILTIN_MIX_MATCH_COMPONENTS.find((c) => c.originOutfitId === baseId && c.clothingSlot === 'head_accessory');
      if (sepInner && slot !== 'inner_top' && slot !== 'dress') next.slots.inner_top = sepInner.id;
      if (sepTop && slot !== 'top' && slot !== 'dress') next.slots.top = sepTop.id;
      if (sepOuter && slot !== 'outerwear' && slot !== 'dress' && (!sepTop || baseId.startsWith('male_'))) {
        next.slots.outerwear = sepOuter.id;
      }
      if (sepBottom && slot !== 'bottom' && slot !== 'dress') next.slots.bottom = sepBottom.id;
      if (sepShoe && slot !== 'footwear' && !next.barefoot) next.slots.footwear = sepShoe.id;
      if (sepNeck && slot !== 'neck_accessory') next.slots.neck_accessory = sepNeck.id;
      if (sepHead && slot !== 'head_accessory') next.slots.head_accessory = sepHead.id;
      next.keepBaseOutfit = false;
    } else if (isLumiBase && (slot === 'top' || slot === 'bottom' || slot === 'dress')) {
      next.keepBaseOutfit = false;
    }
  }

  if (asset.builtinAccessoryKey) {
    const prev = Boolean(next.headAccessories[asset.builtinAccessoryKey]);
    next.headAccessories[asset.builtinAccessoryKey] = !prev;
    if (next.headAccessories[asset.builtinAccessoryKey]) {
      next.slots[slot] = asset.id;
    } else if (next.slots[slot] === asset.id) {
      delete next.slots[slot];
    }
    replacedSlots.push(slot);
    return { ok: true, composition: next, replacedSlots, clearedConflicts };
  }

  if (slot === 'footwear') {
    next.barefoot = false;
  }

  if (slot === 'dress') {
    next.keepBaseOutfit = false;
    if (next.slots.top) {
      delete next.slots.top;
      clearedConflicts.push('top');
    }
    if (next.slots.inner_top) {
      delete next.slots.inner_top;
      clearedConflicts.push('inner_top');
    }
    if (next.slots.bottom) {
      delete next.slots.bottom;
      clearedConflicts.push('bottom');
    }
  } else if (slot === 'top' || slot === 'bottom' || slot === 'inner_top') {
    if (next.keepBaseOutfit) next.keepBaseOutfit = false;
    if (next.slots.dress) {
      delete next.slots.dress;
      clearedConflicts.push('dress');
    }
  }

  next.slots[slot] = asset.id;
  replacedSlots.push(slot);

  return { ok: true, composition: next, replacedSlots, clearedConflicts };
}

export function setBarefootInComposition(
  current: ActiveOutfitComposition
): ActiveOutfitComposition {
  const nextSlots = { ...current.slots };
  delete nextSlots.footwear;
  return {
    ...current,
    mode: current.mode === 'full_outfit' ? 'mix_match' : current.mode,
    keepBaseOutfit: current.mode === 'full_outfit' && current.baseOutfitId === 'lumi_pastel_default' ? true : current.keepBaseOutfit,
    slots: nextSlots,
    barefoot: true,
  };
}

export function toggleSlotLockInComposition(
  current: ActiveOutfitComposition,
  slot: ClothingSlot
): ActiveOutfitComposition {
  const nextLocks = { ...(current.lockedSlots ?? {}) };
  if (nextLocks[slot]) delete nextLocks[slot];
  else nextLocks[slot] = true;
  return { ...current, lockedSlots: nextLocks };
}

export function removeSlotFromComposition(
  current: ActiveOutfitComposition,
  slot: Exclude<ClothingSlot, 'full_outfit'>
): ActiveOutfitComposition {
  const nextSlots = { ...current.slots };
  delete nextSlots[slot];
  const nextHead = { ...current.headAccessories };
  if (slot === 'head_accessory') {
    for (const k of ['clips', 'bows', 'flowers', 'headband', 'bonnet', 'hat', 'headphones'] as const) {
      nextHead[k] = false;
    }
  }
  return {
    ...current,
    slots: nextSlots,
    headAccessories: nextHead,
    ...(slot === 'footwear' ? { barefoot: true } : {}),
  };
}

export function resolveLayeredSlots(
  comp: ActiveOutfitComposition,
  catalogById: Map<string, ClothingAssetMetadata>
): Array<{ slot: Exclude<ClothingSlot, 'full_outfit'>; asset: ClothingAssetMetadata; priority: number }> {
  const rows: Array<{
    slot: Exclude<ClothingSlot, 'full_outfit'>;
    asset: ClothingAssetMetadata;
    priority: number;
  }> = [];
  for (const [slotKey, assetId] of Object.entries(comp.slots)) {
    if (!assetId) continue;
    const asset = catalogById.get(assetId);
    if (!asset) continue;
    const slot = slotKey as Exclude<ClothingSlot, 'full_outfit'>;
    rows.push({
      slot,
      asset,
      priority: asset.layeringPriority || DEFAULT_SLOT_PRIORITY[slot] || 30,
    });
  }
  rows.sort((a, b) => a.priority - b.priority);
  return rows;
}

// =============================================================================
// Built-in Catalog Metadata (wraps EXISTING outfits & accessories only — NO mass creation!)
// =============================================================================

function makeFit(partial: Partial<SmartFitV2Config>): SmartFitV2Config {
  return sanitizeSmartFitV2({
    ...DEFAULT_SMART_FIT_V2,
    ...partial,
  });
}

export const BUILTIN_FULL_OUTFIT_METADATA: ClothingAssetMetadata[] = [
  {
    id: 'lumi_pastel_default',
    name: 'Lumi Pastel Original',
    subtitle: 'Setelan Overall Stroberi',
    description:
      'Setelan karakter permanen Lumi: overall stroberi pastel polkadot, blus renda putih, rok lipit, kaus kaki tinggi, dan sepatu pink.',
    category: 'full_outfit',
    subcategory: 'Default Lumi',
    componentType: 'full_outfit',
    compatibleGenders: ['female', 'neutral'],
    compatibleAgeGroups: ['child', 'teen', 'adult'],
    compatibleBodyTypes: ['female_standard', 'female_adult', 'girl_child', 'neutral_adult', 'elder_female'],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'home', 'outdoor'],
    primaryColor: '#f6bfd2',
    secondaryColor: '#fdfcfe',
    accentColor: '#f08aa8',
    material: 'cotton_lace',
    motif: 'polka_dot',
    cut: 'pleated',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'regular',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'regular', clearance: 0.01 }),
    geometryPath: 'procedural://lumi_pastel_default',
    texturePaths: [],
    thumbnailPath: null,
    version: '1.0.0',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['Default', 'Pastel', 'R15', 'Lumi'],
    originOutfitId: 'lumi_pastel_default',
    proceduralPart: 'full',
  },
  {
    id: 'vintage_plaid_streetwear',
    name: 'Vintage Plaid Streetwear',
    subtitle: 'Kemeja Kotak-Kotak Oversized & Baggy Denim',
    description:
      'Kemeja oversized lengan pendek motif kotak-kotak cokelat gelap & abu-abu dengan kerah, kancing depan, grafis tulisan putih di dada, inner lengan panjang putih tulang, celana jeans baggy biru denim washed, serta sepatu hitam sol cokelat gelap.',
    category: 'full_outfit',
    subcategory: 'Streetwear Oversized',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'female', 'neutral'],
    compatibleAgeGroups: ['child', 'teen', 'adult', 'elder'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'outdoor', 'school'],
    primaryColor: '#332724',
    secondaryColor: '#2b4355',
    accentColor: '#e7e1d7',
    material: 'flannel_denim',
    motif: 'plaid',
    cut: 'oversized',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'oversized',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'oversized', clearance: 0.012 }),
    geometryPath: 'procedural://vintage_plaid_streetwear',
    texturePaths: [],
    thumbnailPath: null,
    version: '1.0.0',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['Oversized', 'Plaid', 'Baggy Jeans', 'R15'],
    originOutfitId: 'vintage_plaid_streetwear',
    proceduralPart: 'full',
  },
  {
    id: 'black_ny_layered_streetwear',
    name: 'Black NY Layered Streetwear',
    subtitle: 'Kaos Hitam NY Biru, Inner Putih & Jeans Indigo',
    description:
      'Kaos hitam arang dengan logo NY biru di dada dan aksen ikat pinggang eyelet, inner putih lengan panjang sejajar 1:1, celana jeans indigo balloon baggy, serta boots suede tan mustard.',
    category: 'full_outfit',
    subcategory: 'Streetwear Layered',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'female', 'neutral'],
    compatibleAgeGroups: ['child', 'teen', 'adult', 'elder'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'outdoor'],
    primaryColor: '#232020',
    secondaryColor: '#283d58',
    accentColor: '#668ad0',
    material: 'cotton_denim',
    motif: 'graphic',
    cut: 'loose',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'loose',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'loose', clearance: 0.012 }),
    geometryPath: 'procedural://black_ny_layered_streetwear',
    texturePaths: [],
    thumbnailPath: null,
    version: '1.0.0',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['Layered', 'NY Logo', 'Indigo', 'R15'],
    originOutfitId: 'black_ny_layered_streetwear',
    proceduralPart: 'full',
  },
  {
    id: 'pink_sweater_baggy_denim',
    name: 'Pink Sweater Baggy Denim',
    subtitle: 'Sweater Rajut Dusty Pink & Jeans Washed Charcoal',
    description:
      'Sweater rajut warna dusty pink dengan motif oval putih berkesan rajut di dada, celana jeans washed charcoal wide baggy, dan sneakers putih abu-abu.',
    category: 'full_outfit',
    subcategory: 'Knitwear Casual',
    componentType: 'full_outfit',
    compatibleGenders: ['female', 'neutral', 'male'],
    compatibleAgeGroups: ['child', 'teen', 'adult', 'elder'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'outdoor', 'home'],
    primaryColor: '#c892a3',
    secondaryColor: '#3f4147',
    accentColor: '#f8f5f6',
    material: 'knit_denim',
    motif: 'knit_oval',
    cut: 'loose',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'loose',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'loose', clearance: 0.012 }),
    geometryPath: 'procedural://pink_sweater_baggy_denim',
    texturePaths: [],
    thumbnailPath: null,
    version: '1.0.0',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['Sweater', 'Dusty Pink', 'Charcoal', 'R15'],
    originOutfitId: 'pink_sweater_baggy_denim',
    proceduralPart: 'full',
  },
  {
    id: 'navy_hoodie_soft_wide_pants',
    name: 'Navy Hoodie Soft Wide Pants',
    subtitle: 'Hoodie Pullover Navy & Celana Wide Sage',
    description:
      'Hoodie pullover navy dengan logo kecil kuning, kantong kanguru, celana panjang wide pants sage, dan sneakers off-white.',
    category: 'full_outfit',
    subcategory: 'Hoodie Minimalis',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'female', 'neutral'],
    compatibleAgeGroups: ['child', 'teen', 'adult', 'elder'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'outdoor', 'home', 'sports'],
    primaryColor: '#1f2b42',
    secondaryColor: '#7b8779',
    accentColor: '#f3c332',
    material: 'fleece_cotton',
    motif: 'solid',
    cut: 'oversized',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'oversized',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'oversized', clearance: 0.014 }),
    geometryPath: 'procedural://navy_hoodie_soft_wide_pants',
    texturePaths: [],
    thumbnailPath: null,
    version: '1.0.0',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['Hoodie', 'Navy', 'Sage', 'R15'],
    originOutfitId: 'navy_hoodie_soft_wide_pants',
    proceduralPart: 'full',
  },
  {
    id: 'yellow_blue_raglan_88',
    name: 'Yellow Blue Raglan 88',
    subtitle: 'Raglan Kuning-Biru 88 & Jeans Abu Extra Wide',
    description:
      'Baju raglan lengan panjang badan kuning pastel dan lengan biru slate, motif angka 88 vintage, jeans abu extra wide carpenter, serta sepatu off-white sol gum tan.',
    category: 'full_outfit',
    subcategory: 'Vintage Retro',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'female', 'neutral'],
    compatibleAgeGroups: ['child', 'teen', 'adult'],
    compatibleBodyTypes: ['male_standard', 'female_standard', 'male_adult', 'female_adult', 'boy_child', 'girl_child', 'neutral_adult'],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'sportswear',
    contexts: ['casual', 'outdoor', 'sports'],
    primaryColor: '#e4cf83',
    secondaryColor: '#4a5a70',
    accentColor: '#666b73',
    material: 'cotton_denim',
    motif: 'graphic',
    cut: 'wide_baggy',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'loose',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'loose', clearance: 0.012 }),
    geometryPath: 'procedural://yellow_blue_raglan_88',
    texturePaths: [],
    thumbnailPath: null,
    version: '1.0.0',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['Raglan', '88', 'Extra Wide', 'R15'],
    originOutfitId: 'yellow_blue_raglan_88',
    proceduralPart: 'full',
  },
  {
    id: 'peanuts_varsity_casual',
    name: 'Peanuts Varsity Casual',
    subtitle: 'Varsity Krem-Mustard Peanuts & Washed Blue Denim',
    description:
      'Atasan varsity V-neck krem lengan mustard dengan trim rib hijau tua-mustard, motif PEANUTS 1950, celana denim washed blue, dan sepatu hitam.',
    category: 'full_outfit',
    subcategory: 'Varsity Retro',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'female', 'neutral'],
    compatibleAgeGroups: ['child', 'teen', 'adult'],
    compatibleBodyTypes: ['male_standard', 'female_standard', 'male_adult', 'female_adult', 'boy_child', 'girl_child', 'neutral_adult'],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'school', 'outdoor'],
    primaryColor: '#dfd6c4',
    secondaryColor: '#cf8b27',
    accentColor: '#1b4733',
    material: 'fleece_denim',
    motif: 'varsity',
    cut: 'regular',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'regular',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'regular', clearance: 0.012 }),
    geometryPath: 'procedural://peanuts_varsity_casual',
    texturePaths: [],
    thumbnailPath: null,
    version: '1.0.0',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['Varsity', 'Peanuts', 'Denim', 'R15'],
    originOutfitId: 'peanuts_varsity_casual',
    proceduralPart: 'full',
  },
  {
    id: 'black_flame_hoodie',
    name: 'Black Flame Hoodie',
    subtitle: 'Hoodie Hitam Garis Api Putih & Washed Black Jeans',
    description:
      'Hoodie pullover hitam pekat dengan motif garis api line-art putih murni, celana jeans washed black, dan sneakers putih.',
    category: 'full_outfit',
    subcategory: 'Streetwear Monokrom',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'female', 'neutral'],
    compatibleAgeGroups: ['child', 'teen', 'adult', 'elder'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'outdoor', 'sports'],
    primaryColor: '#131315',
    secondaryColor: '#2d2e33',
    accentColor: '#f8f8fa',
    material: 'fleece_denim',
    motif: 'flame_lineart',
    cut: 'oversized',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'oversized',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'oversized', clearance: 0.014 }),
    geometryPath: 'procedural://black_flame_hoodie',
    texturePaths: [],
    thumbnailPath: null,
    version: '1.0.0',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['Hoodie', 'Flame', 'Monokrom', 'R15'],
    originOutfitId: 'black_flame_hoodie',
    proceduralPart: 'full',
  },
  // --- P2.2.1 Adult Male Clothing Collection (M01–M13) ---
  {
    id: 'male_m01',
    name: 'M01 · Black Tee / Wide Sweatpants',
    subtitle: 'Kaos Hitam Longgar & Sweatpants Abu Lebar',
    description:
      'Kaos hitam #19191B crew neck lengan pendek longgar (jersey katun matte), sweatpants #B9B9BD pinggang elastis berkaki sangat lebar dengan lipatan jatuh vertikal (fleece matte), dan sneaker gelap netral tanpa logo.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Streetwear',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'home', 'outdoor', 'school'],
    primaryColor: '#19191b',
    secondaryColor: '#b9b9bd',
    accentColor: '#1f2024',
    material: 'cotton_fleece',
    motif: 'solid',
    cut: 'oversized',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'oversized',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'oversized', clearance: 0.014 }),
    geometryPath: 'procedural://male_m01',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m01/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m01/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M01', 'Adult Male', 'Casual', 'Streetwear', 'Sweatpants', 'R15'],
    originOutfitId: 'male_m01',
    proceduralPart: 'full',
  },
  {
    id: 'male_m02',
    name: 'M02 · Beige Jacket / Shirt & Tie',
    subtitle: 'Jaket Beige, Kemeja Krem, Dasi Cokelat & Jeans Biru',
    description:
      'Jaket beige #B5A28A berkerah lipat bukaan depan, kemeja krem #E9DFCD terpisah, dasi cokelat #665044 terpisah, jeans biru #526B83 wide straight faded, dan sneaker off-white sesuai foto referensi.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Smart Casual',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'office_worker'],
    positionLevel: 'staff',
    formality: 'semi_formal',
    contexts: ['casual', 'office', 'outdoor'],
    primaryColor: '#b5a28a',
    secondaryColor: '#526b83',
    accentColor: '#665044',
    material: 'twill_cotton_denim',
    motif: 'solid',
    cut: 'loose',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'loose',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'loose', clearance: 0.016 }),
    geometryPath: 'procedural://male_m02',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m02/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m02/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M02', 'Adult Male', 'Smart Casual', 'Layered', 'Tie', 'Korean Style', 'R15'],
    originOutfitId: 'male_m02',
    proceduralPart: 'full',
  },
  {
    id: 'male_m03',
    name: 'M03 · Cream Number 7 Knit',
    subtitle: 'Sweater Rajut Krem Angka 7 & Jeans Abu Olive',
    description:
      'Sweater rajut krem #E5DCC7 dengan angka 7 hitam #242424 besar di dada dan rib kerah/manset/hem, jeans abu olive #696B58 lebar washed, serta sneaker suede taupe/beige bersol gelap sesuai foto.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Korean Style',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'school', 'outdoor'],
    primaryColor: '#e5dcc7',
    secondaryColor: '#696b58',
    accentColor: '#242424',
    material: 'knit_denim',
    motif: 'number_7_knit',
    cut: 'loose',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'loose',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'loose', clearance: 0.013 }),
    geometryPath: 'procedural://male_m03',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m03/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m03/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M03', 'Adult Male', 'Korean Style', 'Knit', 'Cream', 'R15'],
    originOutfitId: 'male_m03',
    proceduralPart: 'full',
  },
  {
    id: 'male_m04',
    name: 'M04 · Dark Plaid Shirt',
    subtitle: 'Kemeja Kotak Cokelat-Navy & Jeans Biru Muda',
    description:
      'Kemeja kotak cokelat #493A35 dan navy #29323E dengan garis plaid tipis, kerah lipat, kancing depan, jeans biru muda #91A8B8 wide leg faded, dan sepatu terang netral.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Casual',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'outdoor'],
    primaryColor: '#493a35',
    secondaryColor: '#91a8b8',
    accentColor: '#29323e',
    material: 'cotton_plaid_denim',
    motif: 'plaid',
    cut: 'loose',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'loose',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'loose', clearance: 0.013 }),
    geometryPath: 'procedural://male_m04',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m04/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m04/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M04', 'Adult Male', 'Plaid', 'Streetwear', 'Casual', 'R15'],
    originOutfitId: 'male_m04',
    proceduralPart: 'full',
  },
  {
    id: 'male_m05',
    name: 'M05 · Grey Raglan Sweatshirt',
    subtitle: 'Sweatshirt Raglan Abu-Hitam & Jeans Washed Biru',
    description:
      'Sweatshirt abu #BFC0C2 panel samping gelap #28292C sambungan raglan diagonal dengan teks dada original KIBO/UNLIMITED, jeans biru #66839B longgar washed, dan sneaker putih #E5E5E2.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Sporty',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'sportswear',
    contexts: ['casual', 'sports', 'school', 'outdoor'],
    primaryColor: '#bfc0c2',
    secondaryColor: '#66839b',
    accentColor: '#28292c',
    material: 'fleece_denim',
    motif: 'raglan_colorblock',
    cut: 'loose',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'loose',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'loose', clearance: 0.013 }),
    geometryPath: 'procedural://male_m05',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m05/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m05/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M05', 'Adult Male', 'Raglan', 'Sporty', 'Casual', 'R15'],
    originOutfitId: 'male_m05',
    proceduralPart: 'full',
  },
  {
    id: 'male_m06',
    name: 'M06 · Grey Hoodie',
    subtitle: 'Hoodie Abu Pullover & Jeans Washed Abu',
    description:
      'Hoodie abu #999B9E dengan tudung 3D di belakang, tali serut, saku kanguru, rib manset/hem, jeans washed abu #77797D wide straight, dan sneaker abu/putih.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Streetwear',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'outdoor', 'sports'],
    primaryColor: '#999b9e',
    secondaryColor: '#77797d',
    accentColor: '#dddedb',
    material: 'fleece_denim',
    motif: 'heather_solid',
    cut: 'oversized',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'oversized',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'oversized', clearance: 0.016 }),
    geometryPath: 'procedural://male_m06',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m06/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m06/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M06', 'Adult Male', 'Hoodie', 'Streetwear', 'Casual', 'R15'],
    originOutfitId: 'male_m06',
    proceduralPart: 'full',
  },
  {
    id: 'male_m07',
    name: 'M07 · Red Spider Graphic Tee',
    subtitle: 'Kaos Hitam Laba-Laba Merah & Jeans Gelap Wide Leg',
    description:
      'Kaos hitam #202023 grafis laba-laba merah #A62B32 original dengan jaring tipis di dada, jeans gelap #35363A wide leg fading halus, dan sneaker putih tiga garis gelap bersol gum gelap.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Streetwear',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'outdoor'],
    primaryColor: '#202023',
    secondaryColor: '#35363a',
    accentColor: '#a62b32',
    material: 'cotton_denim',
    motif: 'spider_graphic',
    cut: 'oversized',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'oversized',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'oversized', clearance: 0.013 }),
    geometryPath: 'procedural://male_m07',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m07/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m07/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M07', 'Adult Male', 'Streetwear', 'Graphic Tee', 'Spider', 'R15'],
    originOutfitId: 'male_m07',
    proceduralPart: 'full',
  },
  {
    id: 'male_m08',
    name: 'M08 · Blue Layered Graphic Tee',
    subtitle: 'Kaos Biru Skyline, Inner Putih, Jeans Biru & Topi Terbalik',
    description:
      'Kaos biru #294B83 grafis skyline terang original, inner putih #E8E8E5 lengan panjang terpisah, jeans biru #7894AE longgar washed, sneaker putih aksen biru royal, serta topi biru polos terbalik opsional.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Streetwear Layered',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'outdoor'],
    primaryColor: '#294b83',
    secondaryColor: '#7894ae',
    accentColor: '#e8e8e5',
    material: 'cotton_denim',
    motif: 'skyline_graphic',
    cut: 'oversized',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'oversized',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'oversized', clearance: 0.015 }),
    geometryPath: 'procedural://male_m08',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m08/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m08/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M08', 'Adult Male', 'Streetwear', 'Layered', 'Cap', 'R15'],
    originOutfitId: 'male_m08',
    proceduralPart: 'full',
  },
  {
    id: 'male_m09',
    name: 'M09 · Brown Suede Jacket',
    subtitle: 'Jaket Suede Cokelat, Kaos Hitam & Jeans Fade Vertikal',
    description:
      'Jaket suede cokelat #76513A berkerah lipat bukaan depan ritsleting, inner kaos hitam #202022 terpisah, jeans washed gelap #444348 fading vertikal tan hangat, dan sneaker retro krem/beige sesuai foto.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Smart Casual',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'office_worker'],
    positionLevel: 'staff',
    formality: 'semi_formal',
    contexts: ['casual', 'outdoor'],
    primaryColor: '#76513a',
    secondaryColor: '#444348',
    accentColor: '#202022',
    material: 'suede_denim',
    motif: 'vertical_fade',
    cut: 'loose',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'loose',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'loose', clearance: 0.016 }),
    geometryPath: 'procedural://male_m09',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m09/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m09/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M09', 'Adult Male', 'Smart Casual', 'Streetwear', 'Suede', 'R15'],
    originOutfitId: 'male_m09',
    proceduralPart: 'full',
  },
  {
    id: 'male_m10',
    name: 'M10 · Denim Jacket',
    subtitle: 'Jaket Denim Jahitan Kontras, Kaos Putih & Wide Jeans',
    description:
      'Jaket denim #486477 berkerah dengan kancing, saku dada, jahitan kontras, inner kaos putih #E8E6E0 terpisah, jeans biru #648397 wide leg faded, dan sneaker kanvas arang berujung krem tanpa logo.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Streetwear',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'school', 'outdoor'],
    primaryColor: '#486477',
    secondaryColor: '#648397',
    accentColor: '#e8e6e0',
    material: 'denim_cotton',
    motif: 'contrast_stitch',
    cut: 'loose',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'loose',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'loose', clearance: 0.016 }),
    geometryPath: 'procedural://male_m10',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m10/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m10/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M10', 'Adult Male', 'Denim', 'Streetwear', 'Layered', 'R15'],
    originOutfitId: 'male_m10',
    proceduralPart: 'full',
  },
  {
    id: 'male_m11',
    name: 'M11 · Beige Linen Shirt',
    subtitle: 'Kemeja Linen Beige Longgar & Celana Hitam Wide Straight',
    description:
      'Kemeja linen beige #B8A997 kerah lipat berkancing depan lengan panjang dengan tekstur serat halus jatuh longgar, celana hitam #242427 wide straight matte, dan sepatu putih #E8E7E3.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Smart Casual',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'office_worker'],
    positionLevel: 'staff',
    formality: 'semi_formal',
    contexts: ['casual', 'office', 'outdoor'],
    primaryColor: '#b8a997',
    secondaryColor: '#242427',
    accentColor: '#e8e7e3',
    material: 'linen_cotton',
    motif: 'slub_linen',
    cut: 'loose',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'loose',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'loose', clearance: 0.013 }),
    geometryPath: 'procedural://male_m11',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m11/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m11/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M11', 'Adult Male', 'Smart Casual', 'Korean Style', 'Linen', 'Minimal', 'R15'],
    originOutfitId: 'male_m11',
    proceduralPart: 'full',
  },
  {
    id: 'male_m12',
    name: 'M12 · Cream Navy Red Jersey 23',
    subtitle: 'Jersey Krem-Navy-Merah 23 & Jeans Biru Muda',
    description:
      'Jersey krem #E6DCC6 panel navy #26364E aksen merah #A84239 dengan angka 23 besar dan grafis original KB/1963/CALIFORNIA, jeans biru muda #9AAFC0 wide leg washed, dan sneaker atletik putih/navy netral opsional.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Sporty',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen', 'student'],
    positionLevel: 'citizen',
    formality: 'sportswear',
    contexts: ['sports', 'casual', 'outdoor'],
    primaryColor: '#e6dcc6',
    secondaryColor: '#9aafc0',
    accentColor: '#a84239',
    material: 'mesh_jersey_denim',
    motif: 'jersey_23',
    cut: 'oversized',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'oversized',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'oversized', clearance: 0.013 }),
    geometryPath: 'procedural://male_m12',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m12/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m12/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M12', 'Adult Male', 'Jersey', 'Sporty', 'Streetwear', 'Cream', 'R15'],
    originOutfitId: 'male_m12',
    proceduralPart: 'full',
  },
  {
    id: 'male_m13',
    name: 'M13 · Navy Plaid Homewear',
    subtitle: 'Atasan Navy Santai, Piyama Plaid & Slide Hitam',
    description:
      'Atasan navy #202E48 lengan panjang crew neck jersey lembut, celana piyama plaid navy #28364C bergaris abu #78808A pinggang elastis kaki longgar, dan sandal slide hitam #252525 strap/sol terpisah.',
    category: 'full_outfit',
    subcategory: 'Adult Male · Homewear',
    componentType: 'full_outfit',
    compatibleGenders: ['male', 'neutral'],
    compatibleAgeGroups: ['adult', 'teen', 'elder', 'child'],
    compatibleBodyTypes: [...ALL_BODY_TYPES],
    roles: ['citizen'],
    positionLevel: 'citizen',
    formality: 'homewear',
    contexts: ['home', 'sleepwear', 'casual'],
    primaryColor: '#202e48',
    secondaryColor: '#28364c',
    accentColor: '#78808a',
    material: 'soft_jersey_cotton',
    motif: 'plaid',
    cut: 'loose',
    clothingSlot: 'full_outfit',
    layeringPriority: 30,
    fitMode: 'loose',
    defaultFitting: makeFit({ layeringPriority: 30, fitMode: 'loose', clearance: 0.013 }),
    geometryPath: 'procedural://male_m13',
    texturePaths: ['/assets/catalog/clothing/adult_male/male_m13/material.json'],
    thumbnailPath: '/assets/catalog/clothing/adult_male/male_m13/thumbnail.png',
    version: '2.2.1',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['P2.2.1', 'M13', 'Adult Male', 'Homewear', 'Piyama', 'Plaid', 'Slide', 'R15'],
    originOutfitId: 'male_m13',
    proceduralPart: 'full',
  },
];

const ADULT_MALE_BASE_BY_ID = new Map(
  BUILTIN_FULL_OUTFIT_METADATA.filter((o) => o.id.startsWith('male_m')).map((o) => [o.id, o])
);

function malePart(
  originId: string,
  suffix: string,
  overrides: Partial<ClothingAssetMetadata> &
    Pick<
      ClothingAssetMetadata,
      'name' | 'subtitle' | 'category' | 'subcategory' | 'componentType' | 'clothingSlot' | 'layeringPriority' | 'proceduralPart'
    >
): ClothingAssetMetadata {
  const base = ADULT_MALE_BASE_BY_ID.get(originId)!;
  return {
    ...base,
    ...overrides,
    id: `${originId}_${suffix}`,
    originOutfitId: originId,
    geometryPath: `procedural://${originId}/${suffix}`,
    thumbnailPath: null,
    defaultFitting: makeFit({
      ...base.defaultFitting,
      ...(overrides.defaultFitting ?? {}),
      layeringPriority: overrides.layeringPriority,
    }),
  };
}

const ADULT_MALE_MIX_MATCH_COMPONENTS: ClothingAssetMetadata[] = [
  // M01
  malePart('male_m01', 'top', {
    name: 'M01 Kaos Hitam Longgar',
    subtitle: 'Kaos crew neck jersey katun matte hitam',
    category: 'tops',
    subcategory: 'Kaos',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#19191b',
    secondaryColor: '#19191b',
    accentColor: '#2c2c30',
    material: 'cotton_jersey',
    motif: 'solid',
    cut: 'oversized',
  }),
  malePart('male_m01', 'bottom', {
    name: 'M01 Sweatpants Abu Lebar',
    subtitle: 'Sweatpants fleece matte pinggang elastis',
    category: 'bottoms',
    subcategory: 'Sweatpants',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#b9b9bd',
    secondaryColor: '#a2a2a8',
    accentColor: '#8d8d92',
    material: 'fleece_matte',
    motif: 'solid',
    cut: 'wide_baggy',
  }),
  malePart('male_m01', 'shoe', {
    name: 'M01 Sneaker Gelap Sederhana',
    subtitle: 'Sneaker rendah hitam netral tanpa logo',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#1f2024',
    secondaryColor: '#eae8e4',
    accentColor: '#3a3b40',
    material: 'canvas_rubber',
    motif: 'solid',
    cut: 'low_top',
  }),
  // M02
  malePart('male_m02', 'outer', {
    name: 'M02 Jaket Beige',
    subtitle: 'Jaket twill beige kerah lipat bukaan depan',
    category: 'outerwear',
    subcategory: 'Jaket',
    componentType: 'outerwear',
    clothingSlot: 'outerwear',
    layeringPriority: 52,
    proceduralPart: 'outerwear',
    primaryColor: '#b5a28a',
    secondaryColor: '#9c8a74',
    accentColor: '#7a6b58',
    material: 'cotton_twill',
    motif: 'solid',
    cut: 'loose',
    defaultFitting: makeFit({ layeringPriority: 52, clearance: 0.022 }),
  }),
  malePart('male_m02', 'inner', {
    name: 'M02 Kemeja Krem',
    subtitle: 'Kemeja dalam krem lengan panjang berkancing',
    category: 'tops',
    subcategory: 'Kemeja',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#e9dfcd',
    secondaryColor: '#d9ceb8',
    accentColor: '#c2b59e',
    material: 'cotton_poplin',
    motif: 'solid',
    cut: 'regular',
  }),
  malePart('male_m02', 'accessory', {
    name: 'M02 Dasi Cokelat',
    subtitle: 'Dasi satin matte cokelat terpisah',
    category: 'accessories',
    subcategory: 'Dasi',
    componentType: 'accessory',
    clothingSlot: 'neck_accessory',
    layeringPriority: 60,
    proceduralPart: 'neck_accessory',
    primaryColor: '#665044',
    secondaryColor: '#523e34',
    accentColor: '#d6c8b8',
    material: 'woven_twill',
    motif: 'micro_pin',
    cut: 'fitted',
  }),
  malePart('male_m02', 'bottom', {
    name: 'M02 Jeans Biru Wide Straight',
    subtitle: 'Jeans biru fading tengah paha',
    category: 'bottoms',
    subcategory: 'Jeans',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#526b83',
    secondaryColor: '#7e96aa',
    accentColor: '#c8b698',
    material: 'denim',
    motif: 'washed_fade',
    cut: 'wide_straight',
  }),
  malePart('male_m02', 'shoe', {
    name: 'M02 Sneaker Off-White',
    subtitle: 'Sneaker krem netral sesuai foto referensi',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#eae6df',
    secondaryColor: '#d8cfc2',
    accentColor: '#cfc5b6',
    material: 'leather_rubber',
    motif: 'panel_tone',
    cut: 'low_top',
  }),
  // M03
  malePart('male_m03', 'top', {
    name: 'M03 Sweater Rajut Krem 7',
    subtitle: 'Sweater rajut krem motif angka 7 hitam besar',
    category: 'tops',
    subcategory: 'Sweater',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#e5dcc7',
    secondaryColor: '#242424',
    accentColor: '#cfc3aa',
    material: 'ribbed_knit',
    motif: 'number_7_knit',
    cut: 'loose',
  }),
  malePart('male_m03', 'bottom', {
    name: 'M03 Jeans Abu Olive Lebar',
    subtitle: 'Jeans washed abu olive lipatan lembut',
    category: 'bottoms',
    subcategory: 'Jeans',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#696b58',
    secondaryColor: '#8d8b74',
    accentColor: '#525444',
    material: 'denim',
    motif: 'washed_fade',
    cut: 'wide_baggy',
  }),
  malePart('male_m03', 'shoe', {
    name: 'M03 Sneaker Suede Taupe',
    subtitle: 'Sneaker suede beige/taupe sol gelap sesuai foto',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#a79a88',
    secondaryColor: '#2a2825',
    accentColor: '#cfc4b2',
    material: 'suede_rubber',
    motif: 'solid',
    cut: 'low_top',
  }),
  // M04
  malePart('male_m04', 'top', {
    name: 'M04 Kemeja Kotak Cokelat-Navy',
    subtitle: 'Kemeja lengan panjang motif plaid tipis',
    category: 'tops',
    subcategory: 'Kemeja',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#493a35',
    secondaryColor: '#29323e',
    accentColor: '#766155',
    material: 'cotton_plaid',
    motif: 'plaid',
    cut: 'loose',
  }),
  malePart('male_m04', 'bottom', {
    name: 'M04 Jeans Biru Muda Wide Leg',
    subtitle: 'Jeans biru muda fading dan saku denim',
    category: 'bottoms',
    subcategory: 'Jeans',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#91a8b8',
    secondaryColor: '#b5c7d2',
    accentColor: '#c9b899',
    material: 'denim',
    motif: 'washed_fade',
    cut: 'wide_baggy',
  }),
  malePart('male_m04', 'shoe', {
    name: 'M04 Sepatu Terang Netral',
    subtitle: 'Sepatu krem terang sol gum sesuai foto',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#d8d6cf',
    secondaryColor: '#b49b7e',
    accentColor: '#f0eee9',
    material: 'canvas_rubber',
    motif: 'solid',
    cut: 'low_top',
  }),
  // M05
  malePart('male_m05', 'top', {
    name: 'M05 Sweatshirt Raglan Abu',
    subtitle: 'Sweatshirt raglan panel gelap & teks original',
    category: 'tops',
    subcategory: 'Sweatshirt',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#bfc0c2',
    secondaryColor: '#28292c',
    accentColor: '#3a3c42',
    material: 'cotton_fleece',
    motif: 'raglan_colorblock',
    cut: 'loose',
  }),
  malePart('male_m05', 'bottom', {
    name: 'M05 Jeans Biru Washed',
    subtitle: 'Jeans longgar biru washed saku depan/belakang',
    category: 'bottoms',
    subcategory: 'Jeans',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#66839b',
    secondaryColor: '#8ba4b8',
    accentColor: '#c6b497',
    material: 'denim',
    motif: 'washed_fade',
    cut: 'wide_baggy',
  }),
  malePart('male_m05', 'shoe', {
    name: 'M05 Sneaker Putih',
    subtitle: 'Sneaker putih #E5E5E2 sol gelap terpisah',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#e5e5e2',
    secondaryColor: '#222429',
    accentColor: '#c7c8cb',
    material: 'leather_rubber',
    motif: 'solid',
    cut: 'low_top',
  }),
  // M06
  malePart('male_m06', 'outer', {
    name: 'M06 Hoodie Abu',
    subtitle: 'Hoodie pullover tudung belakang & saku kanguru',
    category: 'outerwear',
    subcategory: 'Hoodie',
    componentType: 'outerwear',
    clothingSlot: 'outerwear',
    layeringPriority: 52,
    proceduralPart: 'outerwear',
    primaryColor: '#999b9e',
    secondaryColor: '#808286',
    accentColor: '#c9cbce',
    material: 'heavy_fleece',
    motif: 'heather_solid',
    cut: 'oversized',
    defaultFitting: makeFit({ layeringPriority: 52, clearance: 0.022 }),
  }),
  malePart('male_m06', 'bottom', {
    name: 'M06 Jeans Washed Abu',
    subtitle: 'Jeans abu wide straight lipatan & fading',
    category: 'bottoms',
    subcategory: 'Jeans',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#77797d',
    secondaryColor: '#a2a4a8',
    accentColor: '#595b5f',
    material: 'denim',
    motif: 'acid_wash',
    cut: 'wide_straight',
  }),
  malePart('male_m06', 'shoe', {
    name: 'M06 Sneaker Abu-Putih',
    subtitle: 'Sneaker runner abu/putih sesuai foto',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#dddedb',
    secondaryColor: '#77797e',
    accentColor: '#242529',
    material: 'mesh_rubber',
    motif: 'panel_tone',
    cut: 'low_top',
  }),
  // M07
  malePart('male_m07', 'top', {
    name: 'M07 Kaos Laba-Laba Merah',
    subtitle: 'Kaos hitam grafis laba-laba merah original',
    category: 'tops',
    subcategory: 'Kaos',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#202023',
    secondaryColor: '#a62b32',
    accentColor: '#2c2c30',
    material: 'washed_cotton',
    motif: 'spider_graphic',
    cut: 'oversized',
  }),
  malePart('male_m07', 'bottom', {
    name: 'M07 Jeans Gelap Wide Leg',
    subtitle: 'Jeans arang gelap fading halus',
    category: 'bottoms',
    subcategory: 'Jeans',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#35363a',
    secondaryColor: '#5a5c62',
    accentColor: '#4b4c52',
    material: 'denim',
    motif: 'washed_fade',
    cut: 'wide_baggy',
  }),
  malePart('male_m07', 'shoe', {
    name: 'M07 Sneaker Putih Garis Gelap',
    subtitle: 'Sneaker rendah putih tiga garis gelap & sol gum',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#ecece8',
    secondaryColor: '#1e1f22',
    accentColor: '#453528',
    material: 'leather_suede_gum',
    motif: 'side_stripes',
    cut: 'low_top',
  }),
  // M08
  malePart('male_m08', 'inner', {
    name: 'M08 Inner Putih Lengan Panjang',
    subtitle: 'Kaos dalam putih #E8E8E5 layered clearance',
    category: 'tops',
    subcategory: 'Inner Long Sleeve',
    componentType: 'top',
    clothingSlot: 'inner_top',
    layeringPriority: 10,
    proceduralPart: 'inner_top',
    primaryColor: '#e8e8e5',
    secondaryColor: '#d5d5d0',
    accentColor: '#c7c7c2',
    material: 'cotton_jersey',
    motif: 'solid',
    cut: 'regular',
    defaultFitting: makeFit({ layeringPriority: 10, clearance: 0.008 }),
  }),
  malePart('male_m08', 'top', {
    name: 'M08 Kaos Biru Skyline',
    subtitle: 'Kaos biru #294B83 grafis skyline terang original',
    category: 'tops',
    subcategory: 'Kaos',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#294b83',
    secondaryColor: '#dfe9fb',
    accentColor: '#1c3560',
    material: 'cotton_jersey',
    motif: 'skyline_graphic',
    cut: 'oversized',
  }),
  malePart('male_m08', 'bottom', {
    name: 'M08 Jeans Biru Washed Longgar',
    subtitle: 'Jeans biru #7894AE longgar vintage wash',
    category: 'bottoms',
    subcategory: 'Jeans',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#7894ae',
    secondaryColor: '#9eb6ca',
    accentColor: '#c8b698',
    material: 'denim',
    motif: 'washed_fade',
    cut: 'wide_baggy',
  }),
  malePart('male_m08', 'shoe', {
    name: 'M08 Sneaker Putih Aksen Biru',
    subtitle: 'Sneaker putih aksen gelombang biru tanpa logo',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#ecece8',
    secondaryColor: '#294b83',
    accentColor: '#222630',
    material: 'leather_rubber',
    motif: 'wave_accent',
    cut: 'low_top',
  }),
  malePart('male_m08', 'accessory', {
    name: 'M08 Topi Biru Polos (Terbalik)',
    subtitle: 'Topi baseball biru royal polos tanpa logo',
    category: 'accessories',
    subcategory: 'Topi',
    componentType: 'accessory',
    clothingSlot: 'head_accessory',
    layeringPriority: 80,
    proceduralPart: 'head_accessory',
    primaryColor: '#264a94',
    secondaryColor: '#1d3975',
    accentColor: '#dce3f0',
    material: 'cotton_twill',
    motif: 'solid',
    cut: 'fitted',
  }),
  // M09
  malePart('male_m09', 'outer', {
    name: 'M09 Jaket Suede Cokelat',
    subtitle: 'Jaket suede #76513A kerah lipat ritsleting depan',
    category: 'outerwear',
    subcategory: 'Jaket',
    componentType: 'outerwear',
    clothingSlot: 'outerwear',
    layeringPriority: 52,
    proceduralPart: 'outerwear',
    primaryColor: '#76513a',
    secondaryColor: '#5c3e2b',
    accentColor: '#98a0a8',
    material: 'suede',
    motif: 'solid',
    cut: 'loose',
    defaultFitting: makeFit({ layeringPriority: 52, clearance: 0.022 }),
  }),
  malePart('male_m09', 'inner', {
    name: 'M09 Kaos Inner Hitam',
    subtitle: 'Kaos dalam hitam #202022 terpisah',
    category: 'tops',
    subcategory: 'Kaos',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#202022',
    secondaryColor: '#151517',
    accentColor: '#d9d9dc',
    material: 'cotton_jersey',
    motif: 'solid',
    cut: 'regular',
  }),
  malePart('male_m09', 'bottom', {
    name: 'M09 Jeans Gelap Fade Vertikal',
    subtitle: 'Jeans washed gelap fading vertikal tan hangat',
    category: 'bottoms',
    subcategory: 'Jeans',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#444348',
    secondaryColor: '#9f825e',
    accentColor: '#2a2b30',
    material: 'denim',
    motif: 'vertical_fade',
    cut: 'wide_baggy',
  }),
  malePart('male_m09', 'shoe', {
    name: 'M09 Sneaker Retro Krem-Beige',
    subtitle: 'Sneaker rendah krem/beige sesuai foto referensi',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#e5e2db',
    secondaryColor: '#bfa98e',
    accentColor: '#8d7d69',
    material: 'suede_leather',
    motif: 'panel_tone',
    cut: 'low_top',
  }),
  // M10
  malePart('male_m10', 'outer', {
    name: 'M10 Jaket Denim',
    subtitle: 'Jaket denim #486477 kancing, saku dada & jahitan kontras',
    category: 'outerwear',
    subcategory: 'Jaket Denim',
    componentType: 'outerwear',
    clothingSlot: 'outerwear',
    layeringPriority: 52,
    proceduralPart: 'outerwear',
    primaryColor: '#486477',
    secondaryColor: '#364d5c',
    accentColor: '#cfb07a',
    material: 'denim',
    motif: 'contrast_stitch',
    cut: 'loose',
    defaultFitting: makeFit({ layeringPriority: 52, clearance: 0.022 }),
  }),
  malePart('male_m10', 'inner', {
    name: 'M10 Kaos Inner Putih',
    subtitle: 'Kaos dalam putih #E8E6E0 terpisah',
    category: 'tops',
    subcategory: 'Kaos',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#e8e6e0',
    secondaryColor: '#d5d2ca',
    accentColor: '#bfbcb4',
    material: 'cotton_jersey',
    motif: 'solid',
    cut: 'regular',
  }),
  malePart('male_m10', 'bottom', {
    name: 'M10 Jeans Biru Wide Leg',
    subtitle: 'Jeans biru #648397 fading, saku & jahitan',
    category: 'bottoms',
    subcategory: 'Jeans',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#648397',
    secondaryColor: '#8aa5b7',
    accentColor: '#c9b186',
    material: 'denim',
    motif: 'washed_fade',
    cut: 'wide_baggy',
  }),
  malePart('male_m10', 'shoe', {
    name: 'M10 Sneaker Kanvas Arang',
    subtitle: 'Sneaker kanvas arang toe cap krem tanpa logo',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#3a3d42',
    secondaryColor: '#e7e3d8',
    accentColor: '#25272b',
    material: 'canvas_rubber',
    motif: 'toe_cap',
    cut: 'low_top',
  }),
  // M11
  malePart('male_m11', 'top', {
    name: 'M11 Kemeja Linen Beige',
    subtitle: 'Kemeja linen lengan panjang serat halus longgar',
    category: 'tops',
    subcategory: 'Kemeja',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#b8a997',
    secondaryColor: '#a3927e',
    accentColor: '#867563',
    material: 'linen',
    motif: 'slub_linen',
    cut: 'loose',
  }),
  malePart('male_m11', 'bottom', {
    name: 'M11 Celana Hitam Wide Straight',
    subtitle: 'Celana bahan hitam matte lipatan vertikal',
    category: 'bottoms',
    subcategory: 'Celana Panjang',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#242427',
    secondaryColor: '#35353a',
    accentColor: '#1a1a1d',
    material: 'matte_trouser',
    motif: 'solid',
    cut: 'wide_straight',
  }),
  malePart('male_m11', 'shoe', {
    name: 'M11 Sepatu Putih Minimalis',
    subtitle: 'Sepatu putih #E8E7E3 sesuai foto referensi',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#e8e7e3',
    secondaryColor: '#d0cfc9',
    accentColor: '#bdbbb5',
    material: 'leather_rubber',
    motif: 'solid',
    cut: 'low_top',
  }),
  // M12
  malePart('male_m12', 'top', {
    name: 'M12 Jersey Krem-Navy-Merah 23',
    subtitle: 'Jersey angka 23 besar grafis original KB/1963',
    category: 'tops',
    subcategory: 'Jersey',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#e6dcc6',
    secondaryColor: '#26364e',
    accentColor: '#a84239',
    material: 'mesh_jersey',
    motif: 'jersey_23',
    cut: 'oversized',
  }),
  malePart('male_m12', 'bottom', {
    name: 'M12 Jeans Biru Muda Washed',
    subtitle: 'Jeans biru muda #9AAFC0 wide leg',
    category: 'bottoms',
    subcategory: 'Jeans',
    componentType: 'bottom',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#9aafc0',
    secondaryColor: '#becfd9',
    accentColor: '#c9b898',
    material: 'denim',
    motif: 'washed_fade',
    cut: 'wide_baggy',
  }),
  malePart('male_m12', 'shoe', {
    name: 'M12 Sneaker Putih-Navy (Opsional)',
    subtitle: 'Pilihan netral opsional — sepatu tidak terlihat di foto',
    category: 'footwear',
    subcategory: 'Sneaker',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#ecece9',
    secondaryColor: '#26364e',
    accentColor: '#a84239',
    material: 'mesh_rubber',
    motif: 'panel_tone',
    cut: 'low_top',
  }),
  // M13
  malePart('male_m13', 'top', {
    name: 'M13 Atasan Navy Santai',
    subtitle: 'Atasan rumah lengan panjang jersey lembut navy',
    category: 'homewear',
    subcategory: 'Atasan Rumah',
    componentType: 'homewear',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    primaryColor: '#202e48',
    secondaryColor: '#1a263b',
    accentColor: '#364663',
    material: 'soft_jersey',
    motif: 'solid',
    cut: 'loose',
  }),
  malePart('male_m13', 'bottom', {
    name: 'M13 Celana Piyama Plaid Navy',
    subtitle: 'Celana piyama kotak navy bergaris abu elastis',
    category: 'homewear',
    subcategory: 'Celana Piyama',
    componentType: 'homewear',
    clothingSlot: 'bottom',
    layeringPriority: 20,
    proceduralPart: 'bottom',
    primaryColor: '#28364c',
    secondaryColor: '#78808a',
    accentColor: '#1d2738',
    material: 'soft_cotton_plaid',
    motif: 'plaid',
    cut: 'wide_straight',
  }),
  malePart('male_m13', 'shoe', {
    name: 'M13 Sandal Slide Hitam',
    subtitle: 'Sandal slide matte hitam strap & sol terpisah',
    category: 'footwear',
    subcategory: 'Sandal Slide',
    componentType: 'footwear',
    clothingSlot: 'footwear',
    layeringPriority: 15,
    proceduralPart: 'footwear',
    primaryColor: '#252525',
    secondaryColor: '#19191a',
    accentColor: '#3a3a3d',
    material: 'eva_rubber',
    motif: 'solid',
    cut: 'slide',
  }),
];

// Mix & Match component descriptors derived strictly from built-in procedural outfits
export const BUILTIN_MIX_MATCH_COMPONENTS: ClothingAssetMetadata[] = [
  // --- Tops ---
  ...BUILTIN_FULL_OUTFIT_METADATA.filter(
    (o) =>
      o.id !== 'lumi_pastel_default' &&
      o.id !== 'navy_hoodie_soft_wide_pants' &&
      o.id !== 'black_flame_hoodie' &&
      !o.id.startsWith('male_m')
  ).map((o): ClothingAssetMetadata => ({
    ...o,
    id: `part_top_${o.id}`,
    name: `Atasan · ${o.name.replace(/ Streetwear| Baggy Denim| Casual/g, '')}`,
    subtitle: `Komponen atasan modular dari ${o.name}`,
    category: 'tops',
    subcategory: o.id === 'pink_sweater_baggy_denim' ? 'Sweater' : o.id === 'vintage_plaid_streetwear' ? 'Kemeja' : 'Kaos / Raglan',
    componentType: 'top',
    clothingSlot: 'top',
    layeringPriority: 30,
    proceduralPart: 'top',
    originOutfitId: o.id,
    defaultFitting: makeFit({ ...o.defaultFitting, layeringPriority: 30 }),
  })),
  // --- Outerwear (existing hoodies/varsity usable as top layer over shirts!) ---
  ...BUILTIN_FULL_OUTFIT_METADATA.filter(
    (o) =>
      o.id === 'navy_hoodie_soft_wide_pants' ||
      o.id === 'black_flame_hoodie' ||
      o.id === 'peanuts_varsity_casual' ||
      o.id === 'vintage_plaid_streetwear'
  ).map((o): ClothingAssetMetadata => ({
    ...o,
    id: `part_outer_${o.id}`,
    name: `Outer · ${o.name.replace(/ Soft Wide Pants| Casual| Streetwear/g, '')}`,
    subtitle: `Lapisan luar modular dari ${o.name}`,
    category: 'outerwear',
    subcategory: o.id.includes('hoodie') ? 'Hoodie' : o.id.includes('varsity') ? 'Jaket Varsity' : 'Overshirt',
    componentType: 'outerwear',
    clothingSlot: 'outerwear',
    layeringPriority: 52,
    proceduralPart: 'outerwear',
    originOutfitId: o.id,
    defaultFitting: makeFit({ ...o.defaultFitting, layeringPriority: 52, clearance: 0.022 }),
  })),
  // --- Bottoms ---
  ...BUILTIN_FULL_OUTFIT_METADATA.filter((o) => o.id !== 'lumi_pastel_default' && !o.id.startsWith('male_m')).map(
    (o): ClothingAssetMetadata => ({
      ...o,
      id: `part_bottom_${o.id}`,
      name: `Celana · ${o.name.replace(/ Streetwear| Casual| Hoodie| Baggy Denim/g, '')}`,
      subtitle: `Komponen bawahan modular dari ${o.name}`,
      category: 'bottoms',
      subcategory: o.id === 'navy_hoodie_soft_wide_pants' ? 'Celana Panjang' : 'Jeans',
      componentType: 'bottom',
      clothingSlot: 'bottom',
      layeringPriority: 20,
      proceduralPart: 'bottom',
      originOutfitId: o.id,
      defaultFitting: makeFit({ ...o.defaultFitting, layeringPriority: 20 }),
    })
  ),
  // --- Footwear ---
  ...BUILTIN_FULL_OUTFIT_METADATA.filter((o) => o.id !== 'lumi_pastel_default' && !o.id.startsWith('male_m')).map(
    (o): ClothingAssetMetadata => ({
      ...o,
      id: `part_shoe_${o.id}`,
      name: `Sepatu · ${o.name.replace(/ Streetwear| Casual| Hoodie| Baggy Denim/g, '')}`,
      subtitle: `Komponen sepatu independen dari ${o.name}`,
      category: 'footwear',
      subcategory: o.id === 'black_ny_layered_streetwear' ? 'Boots' : 'Sepatu',
      componentType: 'footwear',
      clothingSlot: 'footwear',
      layeringPriority: 15,
      proceduralPart: 'footwear',
      originOutfitId: o.id,
      defaultFitting: makeFit({ ...o.defaultFitting, layeringPriority: 15 }),
    })
  ),
  // --- P2.2.1 Adult Male reusable components (45 items) ---
  ...ADULT_MALE_MIX_MATCH_COMPONENTS,
];

export const BUILTIN_ACCESSORY_METADATA: ClothingAssetMetadata[] = (
  [
    { key: 'clips', name: 'Jepit Rambut', sub: 'Aksesori Rambut', pri: '#eb9b8e', sec: '#f4db82', acc: '#f8b9ce' },
    { key: 'bows', name: 'Pita Kepala', sub: 'Aksesori Rambut', pri: '#f4b6cc', sec: '#e99cb7', acc: '#feeff5' },
    { key: 'flowers', name: 'Bunga Daisy', sub: 'Aksesori Rambut', pri: '#fdfcfe', sec: '#f6d358', acc: '#e8d5c0' },
    { key: 'headband', name: 'Bando Pita', sub: 'Topi / Kepala', pri: '#f4b6cc', sec: '#f29ebc', acc: '#e480a6' },
    { key: 'bonnet', name: 'Bonnet Pink', sub: 'Topi', pri: '#f8c8da', sec: '#feeff5', acc: '#f4db82' },
    { key: 'hat', name: 'Topi Cap Pastel', sub: 'Topi', pri: '#f2b5cb', sec: '#fdeaf2', acc: '#fdfcfe' },
    { key: 'headphones', name: 'Headphone Studio', sub: 'Headphone', pri: '#262830', sec: '#383b46', acc: '#4b4f5e' },
  ] as const
).map((entry) => ({
  id: `builtin_acc_${entry.key}`,
  name: entry.name,
  subtitle: `${entry.sub} · Aksesori Bawaan`,
  description: `Aksesori kepala modular (${entry.name}) yang dapat dipasang atau dilepas tanpa mengubah outfit aktif.`,
  category: 'accessories',
  subcategory: entry.sub,
  componentType: 'accessory',
  compatibleGenders: ['male', 'female', 'neutral'],
  compatibleAgeGroups: ['child', 'teen', 'adult', 'elder'],
  compatibleBodyTypes: [...ALL_BODY_TYPES],
  roles: ['citizen', 'student'],
  positionLevel: 'citizen',
  formality: 'casual',
  contexts: ['casual', 'outdoor', 'home'],
  primaryColor: entry.pri,
  secondaryColor: entry.sec,
  accentColor: entry.acc,
  material: entry.key === 'headphones' ? 'metal_polymer' : 'fabric',
  motif: 'solid',
  cut: 'fitted',
  clothingSlot: 'head_accessory',
  layeringPriority: 80,
  fitMode: 'regular',
  defaultFitting: makeFit({ layeringPriority: 80, clearance: 0.01 }),
  geometryPath: `procedural://accessory/${entry.key}`,
  texturePaths: [],
  thumbnailPath: null,
  version: '1.0.0',
  source: 'builtin',
  locked: true,
  isPermanentSource: true,
  tags: ['Aksesori', entry.sub, 'Modular'],
  builtinAccessoryKey: entry.key,
}));

export const BUILTIN_SOCK_METADATA: ClothingAssetMetadata[] = [
  {
    id: 'builtin_sock_lumi_daisy',
    name: 'Kaus Kaki Daisy Putih',
    subtitle: 'Kaus Kaki Tinggi Pita Pink & Bunga Daisy (Bawaan Lumi)',
    description: 'Kaus kaki putih renda pita pink dengan bunga daisy asli bawaan Lumi.',
    category: 'accessories',
    subcategory: 'Kaus Kaki',
    componentType: 'accessory',
    compatibleGenders: ['female', 'neutral'],
    compatibleAgeGroups: ['child', 'teen', 'adult'],
    compatibleBodyTypes: ['female_standard', 'female_adult', 'girl_child', 'neutral_adult'],
    roles: ['student', 'citizen'],
    positionLevel: 'citizen',
    formality: 'casual',
    contexts: ['casual', 'home', 'school'],
    primaryColor: '#fdfcfe',
    secondaryColor: '#f4b6cc',
    accentColor: '#f6d358',
    material: 'cotton_knit',
    motif: 'floral_lace',
    cut: 'fitted',
    clothingSlot: 'socks',
    layeringPriority: 12,
    fitMode: 'regular',
    defaultFitting: makeFit({ layeringPriority: 12, clearance: 0.004 }),
    geometryPath: 'procedural://sock/lumi_daisy',
    texturePaths: [],
    thumbnailPath: null,
    version: '1.0.0',
    source: 'builtin',
    locked: true,
    isPermanentSource: true,
    tags: ['Kaus Kaki', 'Daisy', 'Putih', 'Lumi'],
    originOutfitId: 'lumi_pastel_default',
    proceduralPart: 'socks',
  },
];

// =============================================================================
// Unified Catalog Builder (Single integrated catalog — NO duplicate library!)
// =============================================================================

export function inferCategoryFromModularItem(item: ModularLibraryItem): ClothingLibraryCategory {
  const meta = item.payload?.metadata as Partial<ClothingAssetMetadata> | undefined;
  if (meta?.category && CLOTHING_LIBRARY_CATEGORIES.some((c) => c.id === meta.category)) {
    return meta.category;
  }
  if (item.payload?.isSavedOutfitPreset || item.payload?.savedComposition) {
    return 'saved_outfits';
  }
  if (item.category === 'accessory') return 'accessories';
  const scope = typeof item.payload?.garmentScope === 'string' ? item.payload.garmentScope : 'full_outfit';
  if (scope === 'top') return 'tops';
  if (scope === 'bottom') return 'bottoms';
  if (scope === 'shoe') return 'footwear';
  return 'full_outfit';
}

export function inferSlotFromCategoryAndScope(
  category: ClothingLibraryCategory,
  scope?: string
): ClothingSlot {
  if (category === 'tops') return 'top';
  if (category === 'bottoms') return 'bottom';
  if (category === 'outerwear') return 'outerwear';
  if (category === 'dresses') return 'dress';
  if (category === 'footwear') return 'footwear';
  if (category === 'accessories') return 'head_accessory';
  if (scope === 'top') return 'top';
  if (scope === 'bottom') return 'bottom';
  if (scope === 'shoe') return 'footwear';
  return 'full_outfit';
}

export function modularItemToClothingMetadata(item: ModularLibraryItem): ClothingAssetMetadata {
  const rawMeta = (item.payload?.metadata ?? {}) as Partial<ClothingAssetMetadata>;
  const category = inferCategoryFromModularItem(item);
  const scope = typeof item.payload?.garmentScope === 'string' ? item.payload.garmentScope : undefined;
  const slot = rawMeta.clothingSlot ?? inferSlotFromCategoryAndScope(category, scope);
  const compType: ClothingComponentType =
    rawMeta.componentType ??
    (category === 'tops'
      ? 'top'
      : category === 'bottoms'
      ? 'bottom'
      : category === 'outerwear'
      ? 'outerwear'
      : category === 'dresses'
      ? 'dress'
      : category === 'uniforms'
      ? 'uniform'
      : category === 'homewear'
      ? 'homewear'
      : category === 'footwear'
      ? 'footwear'
      : category === 'accessories'
      ? 'accessory'
      : 'full_outfit');

  const firstRef = item.assetRefs?.[0];
  const mappedUrl = firstRef && item.assetUrlMap?.[firstRef]?.url ? item.assetUrlMap[firstRef].url : null;

  return {
    id: item.id,
    name: item.name,
    subtitle: item.subtitle ?? (category === 'saved_outfits' ? 'Kombinasi Tersimpan' : 'Aset 3D Impor'),
    description:
      typeof rawMeta.description === 'string'
        ? rawMeta.description
        : category === 'saved_outfits'
        ? 'Preset kombinasi Mix & Match tersimpan secara permanen.'
        : 'Aset pakaian/aksesori 3D terintegrasi dengan katalog permanen.',
    category,
    subcategory: typeof rawMeta.subcategory === 'string' ? rawMeta.subcategory : category === 'saved_outfits' ? 'Preset' : 'Impor GLB',
    componentType: compType,
    compatibleGenders:
      Array.isArray(rawMeta.compatibleGenders) && rawMeta.compatibleGenders.length > 0
        ? rawMeta.compatibleGenders
        : ['male', 'female', 'neutral'],
    compatibleAgeGroups:
      Array.isArray(rawMeta.compatibleAgeGroups) && rawMeta.compatibleAgeGroups.length > 0
        ? rawMeta.compatibleAgeGroups
        : ['child', 'teen', 'adult', 'elder'],
    compatibleBodyTypes:
      Array.isArray(rawMeta.compatibleBodyTypes) && rawMeta.compatibleBodyTypes.length > 0
        ? rawMeta.compatibleBodyTypes.filter((b): b is CharacterTypeId => b in CHARACTER_TYPE_SPECS)
        : [...ALL_BODY_TYPES],
    roles: Array.isArray(rawMeta.roles) ? rawMeta.roles : ['citizen'],
    positionLevel: rawMeta.positionLevel ?? 'citizen',
    formality: rawMeta.formality ?? 'casual',
    contexts: Array.isArray(rawMeta.contexts) ? rawMeta.contexts : ['casual'],
    primaryColor: sanitizeNullableHex(rawMeta.primaryColor) ?? '#8c8b86',
    secondaryColor: sanitizeNullableHex(rawMeta.secondaryColor) ?? '#26262e',
    accentColor: sanitizeNullableHex(rawMeta.accentColor) ?? '#e5b454',
    material: typeof rawMeta.material === 'string' ? rawMeta.material : 'mixed',
    motif: typeof rawMeta.motif === 'string' ? rawMeta.motif : 'solid',
    cut: typeof rawMeta.cut === 'string' ? rawMeta.cut : 'regular',
    clothingSlot: slot,
    layeringPriority:
      typeof rawMeta.layeringPriority === 'number' && Number.isFinite(rawMeta.layeringPriority)
        ? rawMeta.layeringPriority
        : DEFAULT_SLOT_PRIORITY[slot],
    fitMode: sanitizeFitMode(rawMeta.fitMode, 'regular'),
    defaultFitting: sanitizeSmartFitV2(rawMeta.defaultFitting, {
      ...DEFAULT_SMART_FIT_V2,
      layeringPriority: DEFAULT_SLOT_PRIORITY[slot],
    }),
    geometryPath: rawMeta.geometryPath ?? mappedUrl,
    texturePaths: Array.isArray(rawMeta.texturePaths) ? rawMeta.texturePaths : [],
    thumbnailPath: rawMeta.thumbnailPath ?? null,
    version: typeof rawMeta.version === 'string' ? rawMeta.version : '1.0.0',
    source:
      category === 'saved_outfits'
        ? 'saved_preset'
        : item.source === 'imported'
        ? 'imported'
        : item.source === 'builtin'
        ? 'builtin'
        : 'user',
    locked: Boolean(item.locked),
    isPermanentSource: Boolean(item.isPermanentSource && item.assetIntegrity?.verified !== false),
    tags: Array.isArray(rawMeta.tags) ? rawMeta.tags : [category],
    ...(item.payload?.savedComposition
      ? { savedComposition: sanitizeComposition(item.payload.savedComposition) }
      : {}),
    thumbnailDataUrl: item.thumbnail,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export function buildUnifiedClothingCatalog(
  modularItems: ModularLibraryItem[]
): ClothingAssetMetadata[] {
  const byId = new Map<string, ClothingAssetMetadata>();

  for (const item of BUILTIN_FULL_OUTFIT_METADATA) byId.set(item.id, item);
  for (const item of BUILTIN_MIX_MATCH_COMPONENTS) byId.set(item.id, item);
  for (const item of BUILTIN_ACCESSORY_METADATA) byId.set(item.id, item);
  for (const item of BUILTIN_SOCK_METADATA) byId.set(item.id, item);

  // Merge user/imported/saved items from existing modularLibraryStorage (single source of truth)
  for (const mod of modularItems) {
    if (mod.category !== 'clothing' && mod.category !== 'accessory') continue;
    // Skip duplicate wrappers of builtin procedural entries
    if (mod.source === 'builtin' && (mod.id.startsWith('builtin_clothing_') || mod.id.startsWith('builtin_acc_'))) {
      continue;
    }
    const meta = modularItemToClothingMetadata(mod);
    if (byId.has(meta.id) && byId.get(meta.id)?.source === 'builtin') {
      continue;
    }
    byId.set(meta.id, meta);
  }

  return Array.from(byId.values());
}

// =============================================================================
// Search & Multi-Facet Filter
// =============================================================================

export interface ClothingFilterQuery {
  search?: string;
  category?: ClothingLibraryCategory | 'all';
  gender?: GenderTag | 'all';
  ageGroup?: AgeGroupTag | 'all';
  bodyType?: CharacterTypeId | 'all';
  role?: NpcRoleTag | 'all';
  context?: OutfitContextTag | 'all';
  formality?: FormalityTag | 'all';
  favoritesOnly?: boolean;
  favoriteIds?: Set<string>;
}

export function filterClothingCatalog(
  catalog: ClothingAssetMetadata[],
  query: ClothingFilterQuery
): ClothingAssetMetadata[] {
  const q = (query.search ?? '').trim().toLowerCase();
  return catalog.filter((item) => {
    if (query.category && query.category !== 'all') {
      const matchesHomewearFull =
        query.category === 'homewear' &&
        item.category === 'full_outfit' &&
        item.formality === 'homewear';
      if (item.category !== query.category && !matchesHomewearFull) return false;
    }
    if (query.gender && query.gender !== 'all' && !item.compatibleGenders.includes(query.gender)) return false;
    if (query.ageGroup && query.ageGroup !== 'all' && !item.compatibleAgeGroups.includes(query.ageGroup)) return false;
    if (query.bodyType && query.bodyType !== 'all' && !isAssetCompatibleWithBodyType(item, query.bodyType)) return false;
    if (query.role && query.role !== 'all' && !item.roles.includes(query.role)) return false;
    if (query.context && query.context !== 'all' && !item.contexts.includes(query.context)) return false;
    if (query.formality && query.formality !== 'all' && item.formality !== query.formality) return false;
    if (query.favoritesOnly && (!query.favoriteIds || !query.favoriteIds.has(item.id))) return false;
    if (q) {
      const hay = [
        item.id,
        item.name,
        item.subtitle ?? '',
        item.description ?? '',
        item.category,
        item.subcategory,
        item.material,
        item.motif,
        item.cut,
        item.formality,
        ...item.roles,
        ...item.contexts,
        ...item.tags,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

// =============================================================================
// Role & Context Metadata Resolver (P2.4 Automatic NPC Role & Outfit Foundation)
// NEVER uses NPC name alone. Returns explicit `missing_asset` if no match exists.
// =============================================================================

export interface RoleOutfitQuery {
  role: NpcRoleTag;
  context?: OutfitContextTag;
  bodyType?: CharacterTypeId;
  formality?: FormalityTag;
  category?: ClothingLibraryCategory;
}

export interface RoleOutfitResolution {
  status: 'matched' | 'missing_asset';
  query: RoleOutfitQuery;
  assets: ClothingAssetMetadata[];
  missingReason?: string;
}

export function resolveClothingByRoleAndContext(
  query: RoleOutfitQuery,
  catalog: ClothingAssetMetadata[]
): RoleOutfitResolution {
  const candidates = catalog.filter((asset) => {
    if (query.category && asset.category !== query.category) return false;
    if (!asset.roles.includes(query.role)) return false;
    if (query.context && !asset.contexts.includes(query.context)) return false;
    if (query.formality && asset.formality !== query.formality) return false;
    if (query.bodyType && !isAssetCompatibleWithBodyType(asset, query.bodyType)) return false;
    return true;
  });

  if (candidates.length === 0) {
    const roleLabel = NPC_ROLE_OPTIONS.find((r) => r.id === query.role)?.label ?? query.role;
    const ctxLabel = query.context
      ? OUTFIT_CONTEXT_OPTIONS.find((c) => c.id === query.context)?.label ?? query.context
      : 'semua konteks';
    return {
      status: 'missing_asset',
      query,
      assets: [],
      missingReason: `missing_asset: Tidak ditemukan aset pakaian untuk role "${roleLabel}" pada konteks "${ctxLabel}".`,
    };
  }

  return {
    status: 'matched',
    query,
    assets: candidates,
  };
}

/**
 * Helper to derive a legacy BodyProfileId from a 9-type CharacterTypeId.
 */
export function bodyProfileForCharacterType(bodyType: CharacterTypeId): BodyProfileId {
  return sanitizeBodyProfile(CHARACTER_TYPE_SPECS[sanitizeCharacterType(bodyType)]?.defaultBodyProfile);
}

/**
 * Translates a SmartFitV2Config into the legacy OutfitFittingConfig sliders used by existing procedural outfits.
 */
export function smartFitV2ToLegacyOutfitFitting(fit: SmartFitV2Config) {
  const modeEase = FIT_MODE_OFFSETS[fit.fitMode].ease;
  return {
    shirtOversize: clamp(fit.scaleX * modeEase, 0.92, 1.18),
    shirtLength: clamp(fit.torsoLength * fit.scaleY, 0.94, 1.12),
    sleeveSpread: clamp(fit.sleeveLength * modeEase, 0.94, 1.16),
    jeansBaggy: clamp(fit.waistFit * modeEase, 0.92, 1.2),
    hemStack: clamp((fit.legLength - 1) * 0.2, -0.035, 0.035),
    shoeScale: clamp((fit.scaleX + fit.scaleZ) * 0.5, 0.92, 1.12),
  };
}

// =============================================================================
// Direct Slot Picker Helper (PDF §01)
// =============================================================================

export function getAssetsForSlot(
  slot: ClothingSlot,
  catalog: ClothingAssetMetadata[],
  bodyType: CharacterTypeId
): ClothingAssetMetadata[] {
  return catalog.filter((asset) => {
    if (!isAssetCompatibleWithBodyType(asset, bodyType)) return false;
    if (slot === 'full_outfit') {
      return (
        asset.clothingSlot === 'full_outfit' ||
        asset.componentType === 'full_outfit' ||
        asset.category === 'full_outfit' ||
        asset.category === 'saved_outfits'
      );
    }
    return asset.clothingSlot === slot;
  });
}

// =============================================================================
// Local Smart Mix & Match Engine (PDF §03 & §06 — ZERO external AI APIs!)
// =============================================================================

export type SmartMixMatchStyle =
  | 'auto'
  | 'casual'
  | 'streetwear'
  | 'korean_style'
  | 'formal'
  | 'sporty'
  | 'homewear'
  | 'workwear'
  | 'school'
  | 'party';

export const SMART_MIX_MATCH_STYLES: Array<{ id: SmartMixMatchStyle; label: string }> = [
  { id: 'auto', label: 'Otomatis' },
  { id: 'casual', label: 'Casual' },
  { id: 'streetwear', label: 'Streetwear' },
  { id: 'korean_style', label: 'Korean Style' },
  { id: 'formal', label: 'Formal' },
  { id: 'sporty', label: 'Sporty' },
  { id: 'homewear', label: 'Homewear' },
  { id: 'workwear', label: 'Pakaian Kerja' },
  { id: 'school', label: 'Sekolah' },
  { id: 'party', label: 'Pesta' },
];

export type SmartColorHarmony = 'auto' | 'neutral' | 'dark' | 'bright';

export const SMART_COLOR_HARMONIES: Array<{ id: SmartColorHarmony; label: string }> = [
  { id: 'auto', label: 'Otomatis & Serasi' },
  { id: 'neutral', label: 'Netral' },
  { id: 'dark', label: 'Gelap' },
  { id: 'bright', label: 'Cerah' },
];

export interface SmartMixMatchRequest {
  bodyType: CharacterTypeId;
  style: SmartMixMatchStyle;
  colorHarmony: SmartColorHarmony;
  role?: NpcRoleTag | 'any';
  context?: OutfitContextTag | 'any';
  lockedSlots?: Partial<Record<ClothingSlot, boolean>>;
  currentComposition: ActiveOutfitComposition;
  seed?: number;
}

export interface SmartMixMatchResult {
  ok: boolean;
  status: 'matched' | 'partial' | 'missing_asset';
  composition: ActiveOutfitComposition;
  chosenSlots: string[];
  missingSlots: string[];
  reason?: string;
}

function hexLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0.5;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function hexSaturation(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function matchesColorHarmony(asset: ClothingAssetMetadata, harmony: SmartColorHarmony): boolean {
  if (harmony === 'auto') return true;
  const lum = hexLuminance(asset.primaryColor);
  const sat = hexSaturation(asset.primaryColor);
  if (harmony === 'dark') return lum < 0.38;
  if (harmony === 'bright') return lum >= 0.45 && (sat >= 0.2 || lum >= 0.72);
  if (harmony === 'neutral') return sat < 0.32 || (lum >= 0.22 && lum <= 0.78 && sat < 0.42);
  return true;
}

function matchesSmartStyle(asset: ClothingAssetMetadata, style: SmartMixMatchStyle): boolean {
  if (style === 'auto') return true;
  const hay = [
    asset.name,
    asset.subcategory,
    asset.category,
    asset.formality,
    asset.cut,
    ...asset.contexts,
    ...asset.tags,
  ]
    .join(' ')
    .toLowerCase();

  switch (style) {
    case 'formal':
      return asset.formality === 'formal' || asset.contexts.includes('formal_event') || hay.includes('formal') || hay.includes('jas') || hay.includes('blazer');
    case 'workwear':
      return asset.formality === 'workwear' || asset.formality === 'uniform' || asset.contexts.includes('office') || asset.contexts.includes('workplace') || hay.includes('kerja') || hay.includes('kantor');
    case 'school':
      return asset.contexts.includes('school') || hay.includes('sekolah') || hay.includes('varsity') || hay.includes('seragam');
    case 'sporty':
      return asset.formality === 'sportswear' || asset.contexts.includes('sports') || hay.includes('raglan') || hay.includes('sport') || hay.includes('jersey');
    case 'homewear':
      return asset.category === 'homewear' || asset.formality === 'homewear' || asset.contexts.includes('home') || asset.contexts.includes('sleepwear') || hay.includes('piyama') || hay.includes('rumah');
    case 'party':
      return asset.formality === 'formal' || asset.formality === 'semi_formal' || hay.includes('pesta') || hay.includes('party') || hay.includes('dress');
    case 'korean_style':
      return hay.includes('pastel') || hay.includes('knit') || hay.includes('sweater') || hay.includes('wide') || hay.includes('minimal') || hay.includes('cream') || hay.includes('korean') || hay.includes('krem') || hay.includes('linen') || hay.includes('beige');
    case 'streetwear':
      return hay.includes('streetwear') || hay.includes('hoodie') || hay.includes('baggy') || hay.includes('oversized') || hay.includes('flame') || hay.includes('plaid') || hay.includes('ny') || hay.includes('spider') || hay.includes('skyline') || hay.includes('denim jacket') || hay.includes('jaket denim');
    case 'casual':
      return asset.formality === 'casual' || asset.contexts.includes('casual');
    default:
      return true;
  }
}

function seededPick<T>(list: T[], seed: number): T {
  const idx = Math.abs(Math.floor(seed)) % list.length;
  return list[idx];
}

function scorePairColorHarmony(a: ClothingAssetMetadata, b: ClothingAssetMetadata): number {
  const lumDiff = Math.abs(hexLuminance(a.primaryColor) - hexLuminance(b.primaryColor));
  const satA = hexSaturation(a.primaryColor);
  const satB = hexSaturation(b.primaryColor);
  // Reward pleasant contrast or neutral pairing
  let score = lumDiff * 1.6;
  if (satA < 0.25 || satB < 0.25) score += 0.8;
  if (satA > 0.6 && satB > 0.6) score -= 0.4;
  return score;
}

export function generateSmartMixMatchOutfit(
  req: SmartMixMatchRequest,
  catalog: ClothingAssetMetadata[]
): SmartMixMatchResult {
  const { bodyType, style, colorHarmony, role = 'any', context = 'any', currentComposition } = req;
  const locked = req.lockedSlots ?? currentComposition.lockedSlots ?? {};
  const seed = req.seed ?? Date.now();
  const targetAge = BODY_TYPE_TO_AGE[bodyType];

  const baseFilter = (asset: ClothingAssetMetadata, strictStyle: boolean, strictColor: boolean) => {
    if (!isAssetCompatibleWithBodyType(asset, bodyType)) return false;
    if (!asset.compatibleAgeGroups.includes(targetAge)) return false;
    if (role !== 'any' && !asset.roles.includes(role)) return false;
    if (context !== 'any' && !asset.contexts.includes(context)) return false;
    if (strictStyle && !matchesSmartStyle(asset, style)) return false;
    if (strictColor && !matchesColorHarmony(asset, colorHarmony)) return false;
    return true;
  };

  const nextSlots: Partial<Record<Exclude<ClothingSlot, 'full_outfit'>, string>> = {
    ...currentComposition.slots,
  };
  const nextHead: Partial<Record<keyof AccessoryConfig, boolean>> = {
    ...currentComposition.headAccessories,
  };
  const chosenSlots: string[] = [];
  const missingSlots: string[] = [];

  // Core candidate lookup (NEVER fabricates fake assets — explicit missing_asset if empty!)
  const pickForSlot = (
    slot: Exclude<ClothingSlot, 'full_outfit'>,
    anchor?: ClothingAssetMetadata | null,
    salt = 0
  ): ClothingAssetMetadata | null => {
    if (locked[slot]) {
      const existingId = nextSlots[slot];
      return existingId ? catalog.find((c) => c.id === existingId) ?? null : null;
    }
    const allSlot = catalog.filter((c) => c.clothingSlot === slot);
    let pool = allSlot.filter((c) => baseFilter(c, true, true));
    if (pool.length === 0 && style !== 'formal' && style !== 'workwear' && style !== 'party') {
      // Relax color harmony gently for non-strict styles when a role/context match exists
      pool = allSlot.filter((c) => baseFilter(c, true, false));
    }
    if (pool.length === 0 && role === 'any' && context === 'any' && style === 'auto') {
      pool = allSlot.filter((c) => baseFilter(c, false, false));
    }
    if (pool.length === 0) return null;

    if (anchor) {
      pool = [...pool].sort((a, b) => scorePairColorHarmony(anchor, b) - scorePairColorHarmony(anchor, a));
      const topHalf = pool.slice(0, Math.max(2, Math.ceil(pool.length / 2)));
      return seededPick(topHalf, seed + salt);
    }
    return seededPick(pool, seed + salt);
  };

  // Explicit strict check when role/context/style has zero assets at all (PDF §03!)
  const anyMatchingAssets = catalog.filter((c) => baseFilter(c, true, false));
  if (anyMatchingAssets.length === 0 && (role !== 'any' || context !== 'any' || (style !== 'auto' && style !== 'casual'))) {
    const roleLabel = role !== 'any' ? NPC_ROLE_OPTIONS.find((r) => r.id === role)?.label ?? role : 'semua peran';
    const ctxLabel = context !== 'any' ? OUTFIT_CONTEXT_OPTIONS.find((c) => c.id === context)?.label ?? context : 'semua konteks';
    const styleLabel = SMART_MIX_MATCH_STYLES.find((s) => s.id === style)?.label ?? style;
    return {
      ok: false,
      status: 'missing_asset',
      composition: currentComposition,
      chosenSlots: [],
      missingSlots: ['top', 'bottom', 'footwear'],
      reason: `missing_asset: Tidak ditemukan aset kompatibel untuk gaya "${styleLabel}", role "${roleLabel}", dan konteks "${ctxLabel}".`,
    };
  }

  const pickedTop = pickForSlot('top', null, 1);
  if (!locked.top) {
    if (pickedTop) {
      nextSlots.top = pickedTop.id;
      delete nextSlots.dress;
      chosenSlots.push('top');
    } else if (!nextSlots.dress) {
      missingSlots.push('top');
    }
  }

  const pickedBottom = pickForSlot('bottom', pickedTop, 7);
  if (!locked.bottom) {
    if (pickedBottom) {
      nextSlots.bottom = pickedBottom.id;
      delete nextSlots.dress;
      chosenSlots.push('bottom');
    } else if (!nextSlots.dress) {
      missingSlots.push('bottom');
    }
  }

  const pickedShoe = pickForSlot('footwear', pickedBottom ?? pickedTop, 13);
  if (!locked.footwear) {
    if (pickedShoe) {
      nextSlots.footwear = pickedShoe.id;
      chosenSlots.push('footwear');
    } else {
      missingSlots.push('footwear');
    }
  }

  // Optional outerwear layer (for streetwear / korean / formal / school / auto ~50% chance)
  if (!locked.outerwear) {
    const wantOuter =
      style === 'streetwear' ||
      style === 'korean_style' ||
      style === 'formal' ||
      (style === 'auto' && Math.abs(seed) % 2 === 0);
    if (wantOuter) {
      const pickedOuter = pickForSlot('outerwear', pickedTop, 19);
      if (pickedOuter) {
        nextSlots.outerwear = pickedOuter.id;
        chosenSlots.push('outerwear');
      }
    } else {
      delete nextSlots.outerwear;
    }
  }

  if (chosenSlots.length === 0 && Object.keys(locked).length === 0) {
    return {
      ok: false,
      status: 'missing_asset',
      composition: currentComposition,
      chosenSlots: [],
      missingSlots,
      reason: 'missing_asset: Koleksi tidak memiliki aset yang memenuhi kombinasi filter warna, gaya, dan tipe tubuh aktif.',
    };
  }

  return {
    ok: true,
    status: missingSlots.length > 0 ? 'partial' : 'matched',
    composition: {
      mode: 'mix_match',
      baseOutfitId: currentComposition.baseOutfitId,
      slots: nextSlots,
      headAccessories: nextHead,
      materialOverrides: { ...currentComposition.materialOverrides },
      lockedSlots: { ...locked },
      barefoot: locked.footwear ? currentComposition.barefoot : false,
      keepBaseOutfit: false,
    },
    chosenSlots,
    missingSlots,
    ...(missingSlots.length > 0
      ? { reason: `Kombinasi parsial — slot belum memiliki aset sesuai: ${missingSlots.join(', ')}.` }
      : {}),
  };
}
