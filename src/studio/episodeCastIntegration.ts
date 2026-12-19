import type { CharacterPreset } from '../components/HairCustomizerPanel';
import {
  DEFAULT_ISOLATED_DRAFT_ID,
  DEFAULT_ISOLATED_EPISODE_ID,
  INITIAL_STORYBOARD_DRAFT,
  PERMANENT_SUBTITLE_STANDARD,
  type CastAssetReferences,
  type CastCharacterSnapshotConfig,
  type CastValidationStatus,
  type EpisodeCastBaseline,
  type EpisodeCastMember,
  type EpisodeCastShotRef,
  type EpisodeCueItem,
  type EpisodeDependencyManifest,
  type EpisodeWorldState,
  type ExpressionCueItem,
  type MotionCueItem,
  type MotionTargetRef,
  type ShotCameraSpec3D,
  type ShotCastPlacement3D,
  type ShotLightingSpec3D,
  type ShotPlanningReference,
  type StoryboardDraftState,
  type StoryboardSceneSkeleton,
  type StoryboardShotSkeleton,
  type CoverDraftState,
  type EpisodeAudioStudioState,
  type SocialCaptionsState,
  type SubtitleStyleConfig,
  type VisualProductionConfig,
  type WorldPropSpec3D,
} from '../types/productionLayout';
import { normalizeShotCameraSpec } from './cameraEngine';
import { sanitizeLightingSpec, sanitizeVisualSpec } from './visualPresetEngine';
import { sanitizeEpisodeWorldState } from './worldEngine';
import {
  type AccessoryConfig,
  EMPTY_ACCESSORY_CONFIG,
  sanitizeAccessoryConfig,
} from './accessoriesEngine';
import {
  CHARACTER_TYPE_OPTIONS,
  CHARACTER_TYPE_SPECS,
  DEFAULT_SKIN_COLOR,
  type BodyProfileId,
  type CharacterTypeId,
  inferCharacterType,
  sanitizeBodyProfile,
  sanitizeBodyScale,
  sanitizeCharacterType,
  sanitizeSkinColor,
} from './bodyProfile';
import {
  CLOTHING_LIBRARY,
  DEFAULT_OUTFIT_FITTING,
  DEFAULT_OUTFIT_ID,
  isCustomClothingId,
  sanitizeOutfitFitting,
  sanitizeOutfitFittingMap,
  sanitizeOutfitId,
} from './clothingEngine';
import type { StoredGlbAccessoryRecord } from './externalAccessoryStorage';
import {
  SESSION_STORE_NAME,
  getCachedHairDbSync,
  getSharedHairDb,
  type StoredGlbHairRecord,
} from './externalHairStorage';
import {
  DEFAULT_EYE_CUSTOM_CONFIG,
  DEFAULT_FACE_STYLE,
  EXPRESSION_PRESETS,
  EYE_DESIGN_OPTIONS, LEGACY_EYES,
  type ExpressionKey,
  sanitizeEyeCustomConfig,
  sanitizeFaceStyle,
} from './faceEngine';
import {
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
  sanitizeExternalAccessoryConfig,
} from './gltfAccessoryLoader';
import { sanitizeCustomClothingFitMap } from './gltfClothingLoader';
import {
  DEFAULT_EXTERNAL_HAIR_CONFIG,
  sanitizeExternalHairConfig,
} from './gltfHairLoader';
import {
  DEFAULT_HEAD_CONFIG,
  HEAD_SHAPE_PRESETS,
  sanitizeHeadConfig,
} from './headEngine';
import type { ModularBinaryAsset, ModularLibraryItem } from './modularLibraryModels';
import {
  BUNDLED_PERMANENT_CHARACTER,
  KIBO_DEFAULT_HAIR_ASSET,
  KIBO_PERMANENT_CHARACTER_ID,
  LEGACY_KIBO_CHARACTER_ID_SET,
  LUMI_DEFAULT_HAIR_ASSET,
  STANDARD_MAIN_PRESET_ID,
} from './permanentCharacter';

export const EPISODE_DRAFT_STORAGE_KEY = 'kiboverse_episode_draft_p1_3_v1';
const EPISODE_DRAFT_IDB_RECORD_ID = 'kiboverse_episode_draft_p1_3_v1';

export interface StructuredCastInput {
  castId?: string;
  name: string;
  role?: string;
  age?: string;
  gender?: string;
  heightCm?: number;
  shoeStyle?: string;
  kind?: 'library' | 'npc';
  sourceCharacterId?: string | null;
  characterType?: CharacterTypeId;
  bodyProfile?: BodyProfileId;
  bodyScale?: { x?: number; y?: number; z?: number };
  headShape?: string;
  faceStyle?: string;
  eyeColor?: string;
  browShape?: string;
  outfitStyle?: string;
  skinColor?: string;
  hairId?: string | null;
  hairFileName?: string | null;
  hairColor?: string;
  accessories?: Partial<AccessoryConfig>;
  expression?: ExpressionKey;
  motionId?: string;
}

export interface StructuredShotInput {
  id?: string;
  title: string;
  framing?: string;
  action?: string;
  dialogueCue?: string;
  durationSec?: number;
  startSec?: number;
  endSec?: number;
  startTimecode?: string;
  castRefs?: string[];
  castPlacements?: ShotCastPlacement3D[];
  motionCues?: MotionCueItem[];
  expressionCues?: ExpressionCueItem[];
  cameraSpec?: ShotCameraSpec3D;
  lightingSpec?: ShotLightingSpec3D;
  planning?: ShotPlanningReference;
}

export interface StructuredSceneInput {
  id?: string;
  order?: number;
  title: string;
  location?: string;
  locationId?: string;
  timeOfDay?: string;
  mood?: string;
  summary?: string;
  worldUnit?: 'cm';
  world3DRef?: string;
  worldFloorplanNote?: string;
  doorDimensionsCm?: string;
  furnitureDimensionsCm?: string;
  audioNote?: string;
  lightingSpec?: ShotLightingSpec3D;
  castIds?: string[];
  props?: WorldPropSpec3D[];
  durationSec?: number;
  startTimecode?: string;
  shots: StructuredShotInput[];
}

export interface StructuredStoryboardInput {
  schema?: string;
  schemaVersion?: number;
  episodeId?: string;
  draftId?: string;
  episodeTitle: string;
  slug?: string;
  genre?: string;
  language?: string;
  premise?: string;
  hook?: string;
  targetDurationSec?: number;
  scriptText: string;
  cast: StructuredCastInput[];
  scenes: StructuredSceneInput[];
  cues?: EpisodeCueItem[];
  motionCues?: MotionCueItem[];
  expressionCues?: ExpressionCueItem[];
  world?: EpisodeWorldState;
  visualSpec?: VisualProductionConfig;
  audioStudio?: Partial<EpisodeAudioStudioState> & {
    narratorGender?: 'male' | 'female' | 'neutral';
    narratorVoiceLabel?: string;
    voTracks?: unknown[];
  };
  subtitleConfig?: Partial<SubtitleStyleConfig>;
  coverConfig?: Partial<CoverDraftState>;
  socialCaptions?: Partial<SocialCaptionsState>;
}

export interface StoryboardResolutionContext {
  presets: CharacterPreset[];
  storedHairs: StoredGlbHairRecord[];
  bundledHairs: StoredGlbHairRecord[];
  storedAccessories: StoredGlbAccessoryRecord[];
  modularItems: ModularLibraryItem[];
  modularBinaries: Map<string, ModularBinaryAsset>;
}

/**
 * Deterministic test fixture for P1.3 acceptance testing ("Dunia Aneh - contoh").
 * Never injected automatically into an empty project; only loaded when user runs the test action
 * or imports it explicitly.
 */
export const DUNIA_ANEH_TEST_STORYBOARD: StructuredStoryboardInput = {
  schema: 'kiboverse-structured-storyboard-v1',
  episodeId: 'ep_dunia_aneh_contoh',
  draftId: DEFAULT_ISOLATED_DRAFT_ID,
  episodeTitle: 'Dunia Aneh - contoh',
  scriptText:
    'DI DUNIA INI ADA ATURAN ANEH. Kibo dan Lumi melangkah memasuki pasar tua dan bernegosiasi dengan Penjaga Toko sementara seorang Pembeli mengamati aturan transaksi.',
  cast: [
    {
      castId: 'cast_kibo',
      name: 'Kibo',
      role: 'Pemeran utama',
      kind: 'library',
      sourceCharacterId: KIBO_PERMANENT_CHARACTER_ID,
    },
    {
      castId: 'cast_lumi',
      name: 'Lumi',
      role: 'Pendukung',
      kind: 'library',
      sourceCharacterId: STANDARD_MAIN_PRESET_ID,
    },
    {
      castId: 'cast_npc_penjaga_toko',
      name: 'Penjaga Toko',
      role: 'NPC',
      kind: 'npc',
      characterType: 'elder_male',
      headShape: 'rounded_boxy',
      faceStyle: 'stoic_slit',
      outfitStyle: 'vintage_plaid_streetwear',
      skinColor: '#ECC0A3',
    },
    {
      castId: 'cast_npc_pembeli',
      name: 'Pembeli',
      role: 'NPC',
      kind: 'npc',
      characterType: 'female_adult',
      headShape: 'soft_oval',
      faceStyle: 'dreamy_eyes',
      outfitStyle: 'black_ny_layered_streetwear',
      skinColor: '#ECC0A3',
    },
  ],
  scenes: [
    {
      id: 'scene_1',
      order: 1,
      title: 'Adegan 1 · Gerbang Pasar Tua',
      durationSec: 6.5,
      startTimecode: '00:00.000',
      shots: [
        {
          id: 'shot_1_1',
          title: 'Shot 1 · Kibo & Lumi tiba di depan kios',
          durationSec: 3.5,
          startTimecode: '00:00.000',
          castRefs: ['cast_kibo', 'cast_lumi'],
          planning: {
            position: 'Kibo di kiri depan (-0.8, 0, 0.4), Lumi di kanan (+0.8, 0, 0.2)',
            motion: 'Berjalan pelan lalu berhenti menghadap kios',
            expression: 'curiga & berpikir',
            gesture: 'Menoleh ke papan aturan toko',
            camera: 'Medium Two-Shot · eye level · orbit 12°',
            interaction: 'Kibo memberi isyarat kepada Lumi agar memperhatikan aturan',
            continuity: 'Outfit awal terkunci penuh · posisi tetap di depan etalase',
          },
        },
        {
          id: 'shot_1_2',
          title: 'Shot 2 · Tatapan Pembeli di samping kios',
          durationSec: 3.0,
          startTimecode: '00:03.500',
          castRefs: ['cast_npc_pembeli', 'cast_kibo'],
          planning: {
            position: 'Pembeli di latar belakang kanan (+1.4, 0, -0.9)',
            motion: 'Berbalik setengah badan dan berbisik singkat',
            expression: 'waspada / netral',
            gesture: 'Mengangkat tangan ke dagu',
            camera: 'Over-the-shoulder dari sisi Kibo menuju Pembeli',
            interaction: 'Pembeli memperingatkan Kibo tentang aturan aneh',
            continuity: 'Sambung langsung dari langkah berhenti Shot 1',
          },
        },
      ],
    },
    {
      id: 'scene_2',
      order: 2,
      title: 'Adegan 2 · Meja Transaksi Penjaga Toko',
      durationSec: 7.0,
      startTimecode: '00:06.500',
      shots: [
        {
          id: 'shot_2_1',
          title: 'Shot 3 · Penjaga Toko menjelaskan syarat transaksi',
          durationSec: 4.0,
          startTimecode: '00:06.500',
          castRefs: ['cast_npc_penjaga_toko', 'cast_kibo', 'cast_lumi'],
          planning: {
            position: 'Penjaga Toko di balik meja (0, 0, -1.2), Kibo & Lumi di depan',
            motion: 'Mencondongkan badan ke meja kasir',
            expression: 'berbicara / stoik',
            gesture: 'Menunjuk papan peraturan dengan satu tangan',
            camera: 'Close-to-Medium 9:16 portrait framing',
            interaction: 'Penjaga Toko menatap bergantian Kibo lalu Lumi',
            continuity: 'Menjaga tinggi relatif karakter & fitting pakaian tanpa reset',
          },
        },
        {
          id: 'shot_2_2',
          title: 'Shot 4 · Reaksi Lumi & Pembeli menutup adegan',
          durationSec: 3.0,
          startTimecode: '00:10.500',
          castRefs: ['cast_lumi', 'cast_npc_penjaga_toko', 'cast_npc_pembeli'],
          planning: {
            position: 'Lumi di tengah-kiri, Pembeli di tepi kanan bingkai',
            motion: 'Mengangguk mantap',
            expression: 'terkejut lalu fokus',
            gesture: 'Kedua tangan siap melangkah',
            camera: 'Medium Group Shot 9:16 · sudut sedikit rendah',
            interaction: 'Lumi merespons syarat Penjaga Toko disaksikan Pembeli',
            continuity: 'Siap dieksekusi oleh mesin animasi multi-karakter P2',
          },
        },
      ],
    },
  ],
};

function fnv1aHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function slugifyCastId(raw: string, fallback = 'cast_member'): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (clean || fallback).slice(0, 64);
}

export function canonicalizeRequestedSourceId(rawId: string | null | undefined): string | null {
  if (!rawId || typeof rawId !== 'string') return null;
  const trimmed = rawId.trim();
  if (!trimmed) return null;
  if (LEGACY_KIBO_CHARACTER_ID_SET.has(trimmed)) {
    return KIBO_PERMANENT_CHARACTER_ID;
  }
  return trimmed;
}

function buildAssetRefsFromSnapshot(
  snapshot: CastCharacterSnapshotConfig,
  hairRecord: StoredGlbHairRecord | null,
  accRecord: StoredGlbAccessoryRecord | null,
  urls?: {
    hairAssetUrl?: string | null;
    clothingAssetUrl?: string | null;
    accessoryAssetUrl?: string | null;
  }
): CastAssetReferences {
  const hasHair = Boolean(snapshot.externalConfig.enabled && snapshot.externalConfig.activeId);
  const hasExtAcc = Boolean(
    snapshot.externalAccessoryConfig.enabled && snapshot.externalAccessoryConfig.activeId
  );
  const hasCustomCloth = isCustomClothingId(snapshot.outfitStyle);

  return {
    hairAssetId: hasHair ? snapshot.externalConfig.activeId ?? null : null,
    hairName: hasHair ? hairRecord?.name ?? snapshot.externalConfig.fileName ?? null : null,
    hairFileName: hasHair ? hairRecord?.fileName ?? snapshot.externalConfig.fileName ?? null : null,
    hairAssetUrl: hasHair ? urls?.hairAssetUrl ?? hairRecord?.assetUrl ?? null : null,
    clothingAssetId: hasCustomCloth ? snapshot.outfitStyle : null,
    clothingFileName: hasCustomCloth ? snapshot.outfitStyle : null,
    clothingAssetUrl: hasCustomCloth ? urls?.clothingAssetUrl ?? null : null,
    accessoryAssetId: hasExtAcc ? snapshot.externalAccessoryConfig.activeId ?? null : null,
    accessoryFileName: hasExtAcc
      ? accRecord?.fileName ?? snapshot.externalAccessoryConfig.fileName ?? null
      : null,
    accessoryAssetUrl: hasExtAcc ? urls?.accessoryAssetUrl ?? accRecord?.assetUrl ?? null : null,
  };
}

export function presetToCastSnapshotConfig(preset: CharacterPreset): CastCharacterSnapshotConfig {
  const bodyProfile = sanitizeBodyProfile(preset.bodyProfile);
  const characterType = inferCharacterType(preset.characterType, bodyProfile);
  const outfitStyle = sanitizeOutfitId(preset.outfitStyle);
  const outfitFitting = sanitizeOutfitFitting(preset.outfitFitting);

  return {
    characterType,
    bodyProfile,
    bodyScale: sanitizeBodyScale(preset.bodyScale ?? CHARACTER_TYPE_SPECS[characterType].defaultBodyScale),
    skinColor: sanitizeSkinColor(preset.skinColor, DEFAULT_SKIN_COLOR),
    head: sanitizeHeadConfig(preset.head),
    faceStyle: sanitizeFaceStyle(preset.faceStyle ?? DEFAULT_FACE_STYLE),
    eyeConfig: sanitizeEyeCustomConfig(preset.eyeConfig ?? DEFAULT_EYE_CUSTOM_CONFIG),
    gaze:
      preset.gaze && typeof preset.gaze.x === 'number' && typeof preset.gaze.y === 'number'
        ? { x: preset.gaze.x, y: preset.gaze.y }
        : { x: 0, y: 0 },
    autoBlink: preset.autoBlink ?? true,
    expression: preset.expression ?? 'netral',
    expressionIntensity:
      typeof preset.expressionIntensity === 'number' && Number.isFinite(preset.expressionIntensity)
        ? Math.max(0, Math.min(1, preset.expressionIntensity))
        : 1,
    outfitStyle,
    outfitFitting,
    outfitFittingMap: sanitizeOutfitFittingMap(preset.outfitFittingMap ?? { [outfitStyle]: outfitFitting }),
    customOutfitFitMap: sanitizeCustomClothingFitMap(preset.customOutfitFitMap ?? {}),
    accessories: sanitizeAccessoryConfig(preset.accessories ?? EMPTY_ACCESSORY_CONFIG),
    externalConfig: sanitizeExternalHairConfig(
      preset.externalConfig ?? { ...DEFAULT_EXTERNAL_HAIR_CONFIG }
    ),
    externalAccessoryConfig: sanitizeExternalAccessoryConfig(
      preset.externalAccessoryConfig ?? { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG }
    ),
    motionMode: preset.motionMode ?? 'idle',
  };
}

function findMatchingHairRecord(
  hairId: string | null | undefined,
  ctx: StoryboardResolutionContext
): StoredGlbHairRecord | null {
  if (!hairId) return null;
  return (
    ctx.storedHairs.find((r) => r.id === hairId) ??
    ctx.bundledHairs.find((r) => r.id === hairId) ??
    null
  );
}

function hasValidAssetRecordForPreset(
  preset: CharacterPreset,
  snap: CastCharacterSnapshotConfig,
  ctx: StoryboardResolutionContext
): { ok: boolean; missingReason: string | null } {
  if (snap.externalConfig.enabled && snap.externalConfig.activeId) {
    const hairId = snap.externalConfig.activeId;
    const matched =
      (preset.glbRecord && preset.glbRecord.id === hairId && preset.glbRecord.buffer?.byteLength > 0
        ? preset.glbRecord
        : null) ?? findMatchingHairRecord(hairId, ctx);
    const knownStaticUrl =
      preset.glbAssetUrl ||
      (hairId === LUMI_DEFAULT_HAIR_ASSET.id ? LUMI_DEFAULT_HAIR_ASSET.assetUrl : null) ||
      (hairId === KIBO_DEFAULT_HAIR_ASSET.id ? KIBO_DEFAULT_HAIR_ASSET.assetUrl : null);
    if (!matched && !knownStaticUrl) {
      return {
        ok: false,
        missingReason: `Aset rambut GLB "${snap.externalConfig.fileName || hairId}" tidak ditemukan di koleksi proyek.`,
      };
    }
  }

  if (isCustomClothingId(snap.outfitStyle)) {
    const hasBinary =
      Boolean(preset.clothingRecord && preset.clothingRecord.buffer?.byteLength > 0) ||
      Boolean(preset.clothingGlbAssetUrl) ||
      ctx.modularItems.some(
        (m) =>
          m.category === 'clothing' &&
          (m.id === snap.outfitStyle || m.payload?.outfitStyle === snap.outfitStyle) &&
          (Boolean(m.assetUrlMap && Object.keys(m.assetUrlMap).length > 0) ||
            Boolean(m.assetRefs?.some((ref) => ctx.modularBinaries.has(ref))))
      );
    if (!hasBinary) {
      return {
        ok: false,
        missingReason: `Aset pakaian kustom "${snap.outfitStyle}" tidak ditemukan di Library Pakaian.`,
      };
    }
  }

  if (snap.externalAccessoryConfig.enabled && snap.externalAccessoryConfig.activeId) {
    const accId = snap.externalAccessoryConfig.activeId;
    const hasAcc =
      Boolean(preset.accessoryRecord && preset.accessoryRecord.buffer?.byteLength > 0) ||
      Boolean(preset.accessoryGlbAssetUrl) ||
      ctx.storedAccessories.some((a) => a.id === accId);
    if (!hasAcc) {
      return {
        ok: false,
        missingReason: `Aset aksesori GLB "${snap.externalAccessoryConfig.fileName || accId}" tidak ditemukan.`,
      };
    }
  }

  return { ok: true, missingReason: null };
}

export function buildDeterministicNpcConfig(
  input: StructuredCastInput,
  seedKey: string,
  ctx: StoryboardResolutionContext
): {
  snapshotConfig: CastCharacterSnapshotConfig;
  assetRefs: CastAssetReferences;
  validationStatus: CastValidationStatus;
  validationMessage: string | null;
} {
  const hash = fnv1aHash(seedKey);

  // Deterministic Character Type (9 P0 types)
  const requestedType = input.characterType
    ? sanitizeCharacterType(input.characterType)
    : CHARACTER_TYPE_OPTIONS[hash % CHARACTER_TYPE_OPTIONS.length].id;
  const typeSpec = CHARACTER_TYPE_SPECS[requestedType];
  const bodyProfile = input.bodyProfile
    ? sanitizeBodyProfile(input.bodyProfile)
    : typeSpec.defaultBodyProfile;
  const bodyScale = sanitizeBodyScale(input.bodyScale ?? typeSpec.defaultBodyScale);

  // Default #ECC0A3 skin color when unspecified
  const skinColor = sanitizeSkinColor(input.skinColor, DEFAULT_SKIN_COLOR);

  // Deterministic Head Shape
  const headPreset =
    (input.headShape
      ? HEAD_SHAPE_PRESETS.find((h) => h.id === input.headShape)
      : undefined) ?? HEAD_SHAPE_PRESETS[(hash >>> 3) % HEAD_SHAPE_PRESETS.length];
  const head = sanitizeHeadConfig({ ...DEFAULT_HEAD_CONFIG, ...headPreset.config });

  // Deterministic Eye/Face Design (15 P0 options)
  const faceOpt =
    (input.faceStyle
      ? EYE_DESIGN_OPTIONS.find((e) => e.id === input.faceStyle)
      : undefined) ?? LEGACY_EYES[(hash >>> 6) % LEGACY_EYES.length];
  const faceStyle = sanitizeFaceStyle(faceOpt.id);
  const validBrowShapes = new Set(['default', 'natural', 'arched', 'straight', 'soft']);
  const reqBrow =
    typeof input.browShape === 'string' && validBrowShapes.has(input.browShape.trim())
      ? (input.browShape.trim() as 'default' | 'natural' | 'arched' | 'straight' | 'soft')
      : undefined;
  const eyeConfig = sanitizeEyeCustomConfig({
    ...DEFAULT_EYE_CUSTOM_CONFIG,
    ...(input.eyeColor && /^#[0-9a-fA-F]{6}$/.test(input.eyeColor.trim())
      ? { irisColor: input.eyeColor.trim() }
      : {}),
    ...(reqBrow ? { browShape: reqBrow } : {}),
  });

  // Clothing resolution from P0 library
  let validationStatus: CastValidationStatus = 'valid';
  let validationMessage: string | null = null;
  let resolvedOutfitStyle = DEFAULT_OUTFIT_ID;
  let missingOutfitId: string | null = null;

  if (input.outfitStyle && input.outfitStyle.trim()) {
    const reqOutfit = input.outfitStyle.trim();
    const matchedBuiltin = CLOTHING_LIBRARY.find((c) => c.id === reqOutfit);
    const matchedModular = ctx.modularItems.find(
      (m) => m.category === 'clothing' && (m.id === reqOutfit || m.payload?.outfitStyle === reqOutfit)
    );
    if (matchedBuiltin) {
      resolvedOutfitStyle = matchedBuiltin.id;
    } else if (matchedModular) {
      resolvedOutfitStyle = sanitizeOutfitId(
        typeof matchedModular.payload?.outfitStyle === 'string'
          ? matchedModular.payload.outfitStyle
          : matchedModular.id
      );
    } else {
      missingOutfitId = reqOutfit;
      resolvedOutfitStyle =
        CLOTHING_LIBRARY[(hash >>> 9) % CLOTHING_LIBRARY.length]?.id ?? DEFAULT_OUTFIT_ID;
      validationStatus = 'missing_asset';
      validationMessage = `Pakaian "${reqOutfit}" untuk NPC "${input.name}" tidak ditemukan. Pilih pengganti atau gunakan pakaian sementara.`;
    }
  } else {
    resolvedOutfitStyle =
      CLOTHING_LIBRARY[(hash >>> 9) % CLOTHING_LIBRARY.length]?.id ?? DEFAULT_OUTFIT_ID;
  }

  const outfitFitting = sanitizeOutfitFitting(
    CLOTHING_LIBRARY.find((c) => c.id === resolvedOutfitStyle)?.defaultFitting ??
      DEFAULT_OUTFIT_FITTING
  );

  // Hair GLB resolution (explicit hairId/fileName if specified; never invent missing custom hair)
  let externalConfig = { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
  let resolvedHairRecord: StoredGlbHairRecord | null = null;
  let missingHairId: string | null = null;
  let missingHairFileName: string | null = null;
  if (input.hairId || input.hairFileName) {
    const matchedHair =
      ctx.storedHairs.find(
        (h) =>
          (input.hairId && h.id === input.hairId) ||
          (input.hairFileName && h.fileName.toLowerCase() === input.hairFileName.toLowerCase())
      ) ??
      ctx.bundledHairs.find(
        (h) =>
          (input.hairId && h.id === input.hairId) ||
          (input.hairFileName && h.fileName.toLowerCase() === input.hairFileName.toLowerCase())
      ) ??
      null;
    if (matchedHair) {
      resolvedHairRecord = matchedHair;
      const validHairColor =
        typeof input.hairColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.hairColor.trim())
          ? input.hairColor.trim()
          : null;
      externalConfig = sanitizeExternalHairConfig({
        ...matchedHair.config,
        enabled: true,
        activeId: matchedHair.id,
        fileName: matchedHair.fileName,
        ...(validHairColor ? { materialMode: 'tint' as const, color: validHairColor } : {}),
      });
    } else {
      missingHairId = input.hairId?.trim() || input.hairFileName?.trim() || null;
      missingHairFileName = input.hairFileName?.trim() || null;
      validationStatus = 'missing_asset';
      const hairErr = `Aset rambut GLB "${input.hairFileName || input.hairId}" untuk NPC "${input.name}" belum tersedia. Pilih rambut pengganti di panel resolusi.`;
      validationMessage = validationMessage ? `${validationMessage} ${hairErr}` : hairErr;
    }
  }

  const snapshotConfig: CastCharacterSnapshotConfig = {
    characterType: requestedType,
    bodyProfile,
    bodyScale,
    skinColor,
    head,
    faceStyle,
    eyeConfig,
    gaze: { x: 0, y: 0 },
    autoBlink: true,
    expression:
      input.expression && EXPRESSION_PRESETS.some((e) => e.key === input.expression)
        ? input.expression
        : 'netral',
    expressionIntensity: 1,
    outfitStyle: resolvedOutfitStyle,
    outfitFitting,
    outfitFittingMap: { [resolvedOutfitStyle]: outfitFitting },
    customOutfitFitMap: {},
    accessories: sanitizeAccessoryConfig(input.accessories ?? EMPTY_ACCESSORY_CONFIG),
    externalConfig,
    externalAccessoryConfig: { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG },
    motionMode: 'idle',
  };

  const assetRefs = buildAssetRefsFromSnapshot(snapshotConfig, resolvedHairRecord, null);
  if (missingHairId && !assetRefs.hairAssetId) {
    assetRefs.hairAssetId = missingHairId;
    assetRefs.hairFileName = missingHairFileName;
    assetRefs.hairAssetUrl = null;
  }
  if (missingOutfitId && !assetRefs.clothingAssetId) {
    assetRefs.clothingAssetId = missingOutfitId;
    assetRefs.clothingAssetUrl = null;
  }

  return {
    snapshotConfig,
    assetRefs,
    validationStatus,
    validationMessage,
  };
}

export function resolveLibraryCastInput(
  input: StructuredCastInput,
  episodeId: string,
  draftId: string,
  ctx: StoryboardResolutionContext
): EpisodeCastMember {
  const canonicalId = canonicalizeRequestedSourceId(input.sourceCharacterId);
  const castId = input.castId?.trim() || (canonicalId ? `cast_${slugifyCastId(canonicalId)}` : `cast_${slugifyCastId(input.name)}`);
  const role = input.role?.trim() || 'Pemeran';

  const matchedPreset = canonicalId
    ? ctx.presets.find((p) => p.id === canonicalId) ?? null
    : null;

  if (!matchedPreset) {
    // Missing ID: DO NOT silently replace Kibo/Lumi or strip hair; mark missing_source with fallback display geometry
    const fallbackSnap = presetToCastSnapshotConfig({
      id: canonicalId || castId,
      name: input.name,
      head: { ...BUNDLED_PERMANENT_CHARACTER.head },
      accessories: { ...EMPTY_ACCESSORY_CONFIG },
      skinColor: DEFAULT_SKIN_COLOR,
      outfitStyle: DEFAULT_OUTFIT_ID,
      outfitFitting: { ...DEFAULT_OUTFIT_FITTING },
      bodyProfile: 'lumi_default',
      bodyScale: { x: 1, y: 1, z: 1 },
      externalConfig: { ...DEFAULT_EXTERNAL_HAIR_CONFIG },
    });
    const emptyRefs = buildAssetRefsFromSnapshot(fallbackSnap, null, null);
    const baseline: EpisodeCastBaseline = {
      name: input.name,
      role,
      kind: 'library',
      sourceCharacterId: canonicalId,
      snapshotConfig: fallbackSnap,
      assetRefs: emptyRefs,
    };
    return {
      episodeId,
      draftId,
      castId,
      name: input.name,
      role,
      kind: 'library',
      sourceCharacterId: canonicalId,
      sourceCharacterName: null,
      sourceLocked: false,
      sourceVersion: 0,
      snapshotConfig: fallbackSnap,
      assetRefs: emptyRefs,
      baselineSnapshot: structuredCloneSafe(baseline),
      localOverride: false,
      validationStatus: 'missing_source',
      validationMessage: canonicalId
        ? `Karakter sumber dengan ID "${canonicalId}" tidak ditemukan di Character Library. Pilih karakter pengganti secara manual.`
        : `Karakter library "${input.name}" tidak mencantumkan ID sumber yang valid.`,
      conflictDetails: null,
      thumbnail: '',
      shotRefs: [],
    };
  }

  const snap = presetToCastSnapshotConfig(matchedPreset);

  // Episode-scoped outfit/accessory/expression overrides requested by storyboard:
  // applied ONLY on the isolated episode snapshot copy without ever modifying matchedPreset or global library.
  let overrideMissingAssetReason: string | null = null;
  let requestedMissingOutfitId: string | null = null;

  if (input.outfitStyle && input.outfitStyle.trim()) {
    const reqOutfit = input.outfitStyle.trim();
    const matchedBuiltin = CLOTHING_LIBRARY.find((c) => c.id === reqOutfit);
    const matchedModular = ctx.modularItems.find(
      (m) => m.category === 'clothing' && (m.id === reqOutfit || m.payload?.outfitStyle === reqOutfit)
    );
    if (matchedBuiltin) {
      snap.outfitStyle = matchedBuiltin.id;
      const defaultFit = sanitizeOutfitFitting(
        snap.outfitFittingMap[matchedBuiltin.id] ?? matchedBuiltin.defaultFitting ?? DEFAULT_OUTFIT_FITTING
      );
      snap.outfitFitting = defaultFit;
      snap.outfitFittingMap = { ...snap.outfitFittingMap, [matchedBuiltin.id]: defaultFit };
    } else if (matchedModular) {
      const modOutfitId = sanitizeOutfitId(
        typeof matchedModular.payload?.outfitStyle === 'string'
          ? matchedModular.payload.outfitStyle
          : matchedModular.id
      );
      snap.outfitStyle = modOutfitId;
      const defaultFit = sanitizeOutfitFitting(
        snap.outfitFittingMap[modOutfitId] ?? DEFAULT_OUTFIT_FITTING
      );
      snap.outfitFitting = defaultFit;
      snap.outfitFittingMap = { ...snap.outfitFittingMap, [modOutfitId]: defaultFit };
    } else {
      requestedMissingOutfitId = reqOutfit;
      overrideMissingAssetReason = `Pakaian override "${reqOutfit}" untuk "${matchedPreset.name}" belum tersedia di katalog/library.`;
    }
  }

  if (input.accessories && typeof input.accessories === 'object') {
    snap.accessories = sanitizeAccessoryConfig({
      ...snap.accessories,
      ...input.accessories,
    });
  }

  if (input.expression && EXPRESSION_PRESETS.some((e) => e.key === input.expression)) {
    snap.expression = input.expression;
  }

  const assetCheck = hasValidAssetRecordForPreset(matchedPreset, snap, ctx);
  const matchedHair = findMatchingHairRecord(snap.externalConfig.activeId, ctx);
  const matchedAcc = snap.externalAccessoryConfig.activeId
    ? ctx.storedAccessories.find((a) => a.id === snap.externalAccessoryConfig.activeId) ?? null
    : null;

  const assetRefs = buildAssetRefsFromSnapshot(snap, matchedHair, matchedAcc, {
    hairAssetUrl: matchedPreset.glbAssetUrl ?? matchedHair?.assetUrl ?? null,
    clothingAssetUrl: matchedPreset.clothingGlbAssetUrl ?? null,
    accessoryAssetUrl: matchedPreset.accessoryGlbAssetUrl ?? matchedAcc?.assetUrl ?? null,
  });
  if (requestedMissingOutfitId) {
    assetRefs.clothingAssetId = requestedMissingOutfitId;
    assetRefs.clothingAssetUrl = null;
  }

  const finalAssetOk = assetCheck.ok && !overrideMissingAssetReason;
  const finalAssetMsg = [assetCheck.ok ? null : assetCheck.missingReason, overrideMissingAssetReason]
    .filter((v): v is string => Boolean(v))
    .join(' ');

  const baseline: EpisodeCastBaseline = {
    name: input.name.trim() || matchedPreset.name,
    role,
    kind: 'library',
    sourceCharacterId: matchedPreset.id,
    snapshotConfig: snap,
    assetRefs,
  };

  return {
    episodeId,
    draftId,
    castId,
    name: baseline.name,
    role,
    ...(input.age ? { age: input.age } : {}),
    ...(input.gender ? { gender: input.gender } : {}),
    ...(typeof input.heightCm === 'number' && Number.isFinite(input.heightCm)
      ? { heightCm: input.heightCm }
      : {}),
    ...(input.shoeStyle ? { shoeStyle: input.shoeStyle } : {}),
    kind: 'library',
    sourceCharacterId: matchedPreset.id,
    sourceCharacterName: matchedPreset.name,
    sourceLocked: Boolean(matchedPreset.locked),
    sourceVersion: matchedPreset.lockedVersion ?? matchedPreset.storageVersion ?? 1,
    snapshotConfig: structuredCloneSafe(snap),
    assetRefs: structuredCloneSafe(assetRefs),
    baselineSnapshot: structuredCloneSafe(baseline),
    localOverride: false,
    validationStatus: finalAssetOk ? 'valid' : 'missing_asset',
    validationMessage: finalAssetOk ? null : finalAssetMsg || null,
    conflictDetails: null,
    thumbnail: matchedPreset.thumbnail || '',
    shotRefs: [],
  };
}

export function resolveNpcCastInput(
  input: StructuredCastInput,
  episodeId: string,
  draftId: string,
  ctx: StoryboardResolutionContext
): EpisodeCastMember {
  const castId = input.castId?.trim() || `cast_npc_${slugifyCastId(input.name)}`;
  const role = input.role?.trim() || 'NPC';
  const built = buildDeterministicNpcConfig(input, `${castId}::${input.name}`, ctx);

  const baseline: EpisodeCastBaseline = {
    name: input.name.trim(),
    role,
    ...(input.age ? { age: input.age } : {}),
    ...(input.gender ? { gender: input.gender } : {}),
    kind: 'npc',
    sourceCharacterId: null,
    snapshotConfig: built.snapshotConfig,
    assetRefs: built.assetRefs,
  };

  return {
    episodeId,
    draftId,
    castId,
    name: baseline.name,
    role,
    ...(input.age ? { age: input.age } : {}),
    ...(input.gender ? { gender: input.gender } : {}),
    ...(typeof input.heightCm === 'number' && Number.isFinite(input.heightCm)
      ? { heightCm: input.heightCm }
      : {}),
    ...(input.shoeStyle ? { shoeStyle: input.shoeStyle } : {}),
    kind: 'npc',
    sourceCharacterId: null,
    sourceCharacterName: null,
    sourceLocked: false,
    sourceVersion: 1,
    promotedLibraryId: null,
    snapshotConfig: structuredCloneSafe(built.snapshotConfig),
    assetRefs: structuredCloneSafe(built.assetRefs),
    baselineSnapshot: structuredCloneSafe(baseline),
    localOverride: false,
    validationStatus: built.validationStatus,
    validationMessage: built.validationMessage,
    conflictDetails: null,
    thumbnail: '',
    shotRefs: [],
  };
}

function structuredCloneSafe<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

export function rebuildDependencyManifest(
  episodeId: string,
  draftId: string,
  cast: EpisodeCastMember[]
): EpisodeDependencyManifest {
  const assetRefs: EpisodeDependencyManifest['assetRefs'] = [];
  let unresolvedCount = 0;
  let conflictCount = 0;

  const sourceCharacters = cast.map((member) => {
    if (member.validationStatus === 'missing_source' || member.validationStatus === 'missing_asset') {
      unresolvedCount += 1;
    }
    if (member.validationStatus === 'id_conflict') {
      conflictCount += 1;
    }
    const baseAssetStatus: 'ready' | 'missing' | 'conflict' =
      member.validationStatus === 'id_conflict'
        ? 'conflict'
        : member.validationStatus === 'missing_source'
        ? 'missing'
        : 'ready';
    if (member.assetRefs.hairAssetId) {
      const hairMissing =
        member.validationStatus === 'missing_asset' &&
        !member.snapshotConfig.externalConfig.enabled &&
        !member.assetRefs.hairAssetUrl;
      assetRefs.push({
        castId: member.castId,
        assetKind: 'hair',
        assetId: member.assetRefs.hairAssetId,
        fileName: member.assetRefs.hairFileName,
        url: member.assetRefs.hairAssetUrl,
        version: member.snapshotConfig.externalConfig.fitVersion ?? member.sourceVersion ?? 1,
        fittingSnapshot: {
          posX: member.snapshotConfig.externalConfig.posX,
          posY: member.snapshotConfig.externalConfig.posY,
          posZ: member.snapshotConfig.externalConfig.posZ,
          rotXDeg: member.snapshotConfig.externalConfig.rotXDeg,
          rotYDeg: member.snapshotConfig.externalConfig.rotYDeg,
          rotZDeg: member.snapshotConfig.externalConfig.rotZDeg,
          scale: member.snapshotConfig.externalConfig.scale,
          scaleX: member.snapshotConfig.externalConfig.scaleX,
          scaleY: member.snapshotConfig.externalConfig.scaleY,
          scaleZ: member.snapshotConfig.externalConfig.scaleZ,
        },
        status: hairMissing ? 'missing' : baseAssetStatus,
      });
    }
    if (member.assetRefs.clothingAssetId) {
      const clothMissing =
        member.validationStatus === 'missing_asset' &&
        member.assetRefs.clothingAssetId !== member.snapshotConfig.outfitStyle &&
        !member.assetRefs.clothingAssetUrl;
      assetRefs.push({
        castId: member.castId,
        assetKind: 'clothing',
        assetId: member.assetRefs.clothingAssetId,
        fileName: member.assetRefs.clothingFileName,
        url: member.assetRefs.clothingAssetUrl,
        version: member.sourceVersion ?? 1,
        fittingSnapshot: member.snapshotConfig.customOutfitFitMap?.[member.assetRefs.clothingAssetId]
          ? { ...member.snapshotConfig.customOutfitFitMap[member.assetRefs.clothingAssetId] }
          : { ...member.snapshotConfig.outfitFitting },
        status: clothMissing ? 'missing' : baseAssetStatus,
      });
    }
    if (member.assetRefs.accessoryAssetId) {
      assetRefs.push({
        castId: member.castId,
        assetKind: 'accessory',
        assetId: member.assetRefs.accessoryAssetId,
        fileName: member.assetRefs.accessoryFileName,
        url: member.assetRefs.accessoryAssetUrl,
        version: member.sourceVersion ?? 1,
        fittingSnapshot: { ...member.snapshotConfig.externalAccessoryConfig },
        status: baseAssetStatus,
      });
    }
    return {
      castId: member.castId,
      name: member.name,
      kind: member.kind,
      sourceCharacterId: member.sourceCharacterId,
      locked: Boolean(member.sourceLocked),
      sourceVersion: member.sourceVersion,
      validationStatus: member.validationStatus,
    };
  });

  return {
    schema: 'kiboverse-episode-dependency-manifest-v1',
    episodeId,
    draftId,
    updatedAt: Date.now(),
    subtitleStandard: { ...PERMANENT_SUBTITLE_STANDARD },
    sourceCharacters,
    assetRefs,
    unresolvedCount,
    conflictCount,
  };
}

export function attachShotReferencesToCast(
  cast: EpisodeCastMember[],
  scenes: StoryboardSceneSkeleton[]
): { cast: EpisodeCastMember[]; scenes: StoryboardSceneSkeleton[] } {
  const validCastIdSet = new Set(cast.map((c) => c.castId));
  const refsByCast = new Map<string, EpisodeCastShotRef[]>();
  for (const c of cast) refsByCast.set(c.castId, []);

  const updatedScenes = scenes.map((scene) => ({
    ...scene,
    shots: scene.shots.map((shot) => {
      const refs = shot.castRefs ?? [];
      const placementCastIds = (shot.castPlacements ?? [])
        .map((p) => p?.castId)
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
      const uniqueReferencedIds = Array.from(new Set([...refs, ...placementCastIds]));
      const missingCastIds = uniqueReferencedIds.filter((id) => !validCastIdSet.has(id));
      for (const cid of uniqueReferencedIds) {
        const list = refsByCast.get(cid);
        if (list) {
          list.push({
            sceneId: scene.id,
            sceneOrder: scene.order,
            shotId: shot.id,
            shotTitle: shot.title,
            ...(shot.planning ? { planning: shot.planning } : {}),
          });
        }
      }
      return {
        ...shot,
        missingCastIds,
        referencesNeedFix: missingCastIds.length > 0,
      };
    }),
  }));

  const updatedCast = cast.map((member) => ({
    ...member,
    shotRefs: refsByCast.get(member.castId) ?? [],
  }));

  return { cast: updatedCast, scenes: updatedScenes };
}

function parseVec3Cm(raw: unknown): { x: number; y: number; z: number } | undefined {
  if (Array.isArray(raw) && raw.length >= 3) {
    const x = Number(raw[0]);
    const y = Number(raw[1]);
    const z = Number(raw[2]);
    if (Number.isFinite(x) || Number.isFinite(y) || Number.isFinite(z)) {
      return {
        x: Number.isFinite(x) ? x : 0,
        y: Number.isFinite(y) ? y : 0,
        z: Number.isFinite(z) ? z : 0,
      };
    }
    return undefined;
  }
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const x = Number(o.x);
    const y = Number(o.y);
    const z = Number(o.z);
    if (Number.isFinite(x) || Number.isFinite(y) || Number.isFinite(z)) {
      return {
        x: Number.isFinite(x) ? x : 0,
        y: Number.isFinite(y) ? y : 0,
        z: Number.isFinite(z) ? z : 0,
      };
    }
  }
  return undefined;
}

export function normalizeRawPlacement3D(raw: unknown): ShotCastPlacement3D | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const castId =
    typeof o.castId === 'string' && o.castId.trim()
      ? o.castId.trim()
      : typeof o.castMemberId === 'string' && o.castMemberId.trim()
      ? o.castMemberId.trim()
      : '';
  if (!castId) return null;
  const pos = parseVec3Cm(o.positionCm);
  const lookAtTarget = parseVec3Cm(o.lookAtTargetCm ?? o.targetCm);
  const yawRaw = typeof o.yawDeg === 'number' ? o.yawDeg : typeof o.facingDeg === 'number' ? o.facingDeg : undefined;
  const visFromRaw = o.visibleFromSec ?? o.visibleFrom;
  const visToRaw = o.visibleToSec ?? o.visibleTo;

  const out: ShotCastPlacement3D = {
    castId,
    ...(typeof o.actorId === 'string' && o.actorId.trim() ? { actorId: o.actorId.trim() } : {}),
    ...(pos ? { positionCm: pos } : {}),
    ...(typeof yawRaw === 'number' && Number.isFinite(yawRaw) ? { yawDeg: yawRaw, facingDeg: yawRaw } : {}),
    ...(typeof o.visible === 'boolean' ? { visible: o.visible } : {}),
    ...(typeof visFromRaw === 'number' && Number.isFinite(visFromRaw) ? { visibleFromSec: Math.max(0, visFromRaw) } : {}),
    ...(typeof visToRaw === 'number' && Number.isFinite(visToRaw) ? { visibleToSec: Math.max(0, visToRaw) } : {}),
    ...(typeof o.initialPose === 'string' && o.initialPose.trim() ? { initialPose: o.initialPose.trim() } : {}),
    ...(typeof o.pose === 'string' && o.pose.trim() ? { pose: o.pose.trim() } : {}),
    ...(typeof o.motionId === 'string' && o.motionId.trim() ? { motionId: o.motionId.trim() } : {}),
    ...(o.rootMode === 'root_motion' || o.rootMode === 'in_place' ? { rootMode: o.rootMode } : {}),
    ...(typeof o.gesture === 'string' ? { gesture: o.gesture } : {}),
    ...(typeof o.expression === 'string' && o.expression.trim() ? { expression: o.expression.trim() } : {}),
    ...(typeof o.expressionIntensity === 'number' && Number.isFinite(o.expressionIntensity)
      ? { expressionIntensity: o.expressionIntensity }
      : {}),
    ...(typeof o.lookAtActorId === 'string' ? { lookAtActorId: o.lookAtActorId.trim() || null } : {}),
    ...(lookAtTarget ? { lookAtTargetCm: lookAtTarget } : {}),
    ...(typeof o.carriedPropRef === 'string' ? { carriedPropRef: o.carriedPropRef.trim() || null } : {}),
    ...(typeof o.preserveContinuity === 'boolean' ? { preserveContinuity: o.preserveContinuity } : {}),
    ...(typeof o.keyframeCount === 'number' && Number.isFinite(o.keyframeCount) ? { keyframeCount: o.keyframeCount } : {}),
    ...(typeof o.ikContactNotes === 'string' ? { ikContactNotes: o.ikContactNotes } : {}),
    ...(typeof o.collisionNotes === 'string' ? { collisionNotes: o.collisionNotes } : {}),
    ...(Array.isArray(o.pathWaypointsCm)
      ? {
          pathWaypointsCm: o.pathWaypointsCm
            .filter((wp): wp is Record<string, unknown> => Boolean(wp && typeof wp === 'object'))
            .map((wp) => {
              const x = typeof wp.x === 'number' && Number.isFinite(wp.x) ? wp.x : 0;
              const z = typeof wp.z === 'number' && Number.isFinite(wp.z) ? wp.z : 0;
              return {
                x,
                ...(typeof wp.y === 'number' && Number.isFinite(wp.y) ? { y: wp.y } : {}),
                z,
                ...(typeof wp.timeSec === 'number' && Number.isFinite(wp.timeSec) ? { timeSec: Math.max(0, wp.timeSec) } : {}),
                ...(typeof wp.yawDeg === 'number' && Number.isFinite(wp.yawDeg) ? { yawDeg: wp.yawDeg } : {}),
              };
            }),
        }
      : {}),
    ...(typeof o.targetPropInstanceId === 'string' ? { targetPropInstanceId: o.targetPropInstanceId.trim() || null } : {}),
    ...(typeof o.targetAnchorId === 'string' ? { targetAnchorId: o.targetAnchorId.trim() || null } : {}),
    ...(typeof o.outfitStyleOverride === 'string' && o.outfitStyleOverride.trim()
      ? { outfitStyleOverride: o.outfitStyleOverride.trim() }
      : {}),
    ...(o.accessoriesOverride && typeof o.accessoriesOverride === 'object'
      ? { accessoriesOverride: o.accessoriesOverride as Partial<AccessoryConfig> }
      : {}),
  };
  return out;
}

export function normalizeRawMotionCue(
  raw: unknown,
  idx: number,
  defaultTimeBase: 'shot' | 'episode',
  shotId?: string | null
): MotionCueItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const actorId =
    typeof o.actorId === 'string' && o.actorId.trim()
      ? o.actorId.trim()
      : typeof o.castId === 'string' && o.castId.trim()
      ? o.castId.trim()
      : '';
  const motionId = typeof o.motionId === 'string' ? o.motionId.trim() : '';
  if (!actorId || !motionId) return null;
  const cueId =
    typeof o.cueId === 'string' && o.cueId.trim()
      ? o.cueId.trim()
      : typeof o.id === 'string' && o.id.trim()
      ? o.id.trim()
      : `mc_${idx + 1}`;
  const startRaw = o.startSec ?? o.start;
  const endRaw = o.endSec ?? o.end;
  const startSec = typeof startRaw === 'number' && Number.isFinite(startRaw) ? Math.max(0, startRaw) : 0;
  const endSec =
    typeof endRaw === 'number' && Number.isFinite(endRaw) ? endRaw : startSec + 1.5;
  const blendInRaw = o.blendInSec ?? o.blendIn;
  const blendOutRaw = o.blendOutSec ?? o.blendOut;

  let targetRef: MotionTargetRef | null = null;
  if (o.targetRef && typeof o.targetRef === 'object') {
    const tr = o.targetRef as Record<string, unknown>;
    const tCm = parseVec3Cm(tr.targetCm);
    targetRef = {
      ...(typeof tr.actorId === 'string' ? { actorId: tr.actorId.trim() || null } : {}),
      ...(tCm ? { targetCm: tCm } : {}),
      ...(tr.hand === 'left' || tr.hand === 'right' || tr.hand === 'both' ? { hand: tr.hand } : {}),
      ...(typeof tr.anchor === 'string' && tr.anchor.trim() ? { anchor: tr.anchor.trim() } : {}),
      ...(typeof tr.propInstanceId === 'string' ? { propInstanceId: tr.propInstanceId.trim() || null } : {}),
      ...(typeof tr.anchorId === 'string' ? { anchorId: tr.anchorId.trim() || null } : {}),
      ...(typeof tr.ikEnabled === 'boolean' ? { ikEnabled: tr.ikEnabled } : {}),
    };
  }

  return {
    cueId,
    actorId,
    motionId, // Preserve raw string even if invalid so validation surfaces it honestly
    startSec,
    endSec,
    ...(typeof o.speed === 'number' && Number.isFinite(o.speed) ? { speed: Math.max(0.1, Math.min(3, o.speed)) } : {}),
    ...(typeof o.intensity === 'number' && Number.isFinite(o.intensity) ? { intensity: Math.max(0, Math.min(1.5, o.intensity)) } : {}),
    ...(typeof o.loop === 'boolean' ? { loop: o.loop } : {}),
    ...(typeof blendInRaw === 'number' && Number.isFinite(blendInRaw) ? { blendInSec: Math.max(0, blendInRaw) } : {}),
    ...(typeof blendOutRaw === 'number' && Number.isFinite(blendOutRaw) ? { blendOutSec: Math.max(0, blendOutRaw) } : {}),
    ...(o.rootMode === 'root_motion' || o.rootMode === 'in_place' ? { rootMode: o.rootMode } : {}),
    ...(o.layer === 'base' || o.layer === 'upper_body' || o.layer === 'head_only' ? { layer: o.layer } : {}),
    ...(targetRef ? { targetRef } : {}),
    timeBase: o.timeBase === 'episode' || o.timeBase === 'shot' ? o.timeBase : defaultTimeBase,
    shotId: typeof o.shotId === 'string' ? o.shotId : shotId ?? null,
  };
}

export function normalizeRawExpressionCue(
  raw: unknown,
  idx: number,
  defaultTimeBase: 'shot' | 'episode',
  shotId?: string | null
): ExpressionCueItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const actorId =
    typeof o.actorId === 'string' && o.actorId.trim()
      ? o.actorId.trim()
      : typeof o.castId === 'string' && o.castId.trim()
      ? o.castId.trim()
      : '';
  const expressionId =
    typeof o.expressionId === 'string' && o.expressionId.trim()
      ? o.expressionId.trim()
      : typeof o.expression === 'string' && o.expression.trim()
      ? o.expression.trim()
      : '';
  if (!actorId || !expressionId) return null;
  const cueId =
    typeof o.cueId === 'string' && o.cueId.trim()
      ? o.cueId.trim()
      : typeof o.id === 'string' && o.id.trim()
      ? o.id.trim()
      : `ec_${idx + 1}`;
  const startRaw = o.startSec ?? o.start;
  const endRaw = o.endSec ?? o.end;
  const startSec = typeof startRaw === 'number' && Number.isFinite(startRaw) ? Math.max(0, startRaw) : 0;
  const endSec =
    typeof endRaw === 'number' && Number.isFinite(endRaw) ? endRaw : startSec + 1.5;
  const blendInRaw = o.blendInSec ?? o.blendIn;
  const blendOutRaw = o.blendOutSec ?? o.blendOut;
  const lookTarget = parseVec3Cm(o.lookAtTargetCm ?? o.targetCm);
  const gazeObj =
    o.gaze && typeof o.gaze === 'object'
      ? {
          x: Number.isFinite(Number((o.gaze as Record<string, unknown>).x))
            ? Number((o.gaze as Record<string, unknown>).x)
            : 0,
          y: Number.isFinite(Number((o.gaze as Record<string, unknown>).y))
            ? Number((o.gaze as Record<string, unknown>).y)
            : 0,
        }
      : null;

  return {
    cueId,
    actorId,
    expressionId,
    ...(typeof o.intensity === 'number' && Number.isFinite(o.intensity) ? { intensity: o.intensity } : {}),
    startSec,
    endSec,
    ...(typeof blendInRaw === 'number' && Number.isFinite(blendInRaw) ? { blendInSec: Math.max(0, blendInRaw) } : {}),
    ...(typeof blendOutRaw === 'number' && Number.isFinite(blendOutRaw) ? { blendOutSec: Math.max(0, blendOutRaw) } : {}),
    ...(typeof o.lookAtActorId === 'string' ? { lookAtActorId: o.lookAtActorId.trim() || null } : {}),
    ...(lookTarget ? { lookAtTargetCm: lookTarget } : {}),
    ...(gazeObj ? { gaze: gazeObj } : {}),
    ...(typeof o.headYawDeg === 'number' && Number.isFinite(o.headYawDeg) ? { headYawDeg: o.headYawDeg } : {}),
    ...(typeof o.headPitchDeg === 'number' && Number.isFinite(o.headPitchDeg) ? { headPitchDeg: o.headPitchDeg } : {}),
    timeBase: o.timeBase === 'episode' || o.timeBase === 'shot' ? o.timeBase : defaultTimeBase,
    shotId: typeof o.shotId === 'string' ? o.shotId : shotId ?? null,
  };
}

export function parseStructuredStoryboardJson(rawText: string): {
  ok: true;
  data: StructuredStoryboardInput;
} | {
  ok: false;
  error: string;
} {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: 'File storyboard kosong.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      error:
        'Format file bukan JSON storyboard terstruktur. Parser PDF bebas belum tersedia; AI Studio dapat menerjemahkan PDF menjadi JSON kontrak ini.',
    };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Data storyboard terstruktur tidak valid.' };
  }

  const rootObj = parsed as Record<string, unknown>;
  const obj = (
    rootObj.schema === 'kiboverse-episode-json-v2' &&
    rootObj.episode &&
    typeof rootObj.episode === 'object'
      ? rootObj.episode
      : rootObj
  ) as Partial<StructuredStoryboardInput> & { title?: string };

  if (!Array.isArray(obj.cast) || !Array.isArray(obj.scenes)) {
    return {
      ok: false,
      error: 'Struktur JSON wajib memuat daftar "cast" dan "scenes" terstruktur.',
    };
  }
  const validCast = obj.cast.filter(
    (c): c is StructuredCastInput =>
      Boolean(c && typeof c === 'object' && typeof c.name === 'string' && c.name.trim().length > 0)
  );
  if (validCast.length === 0 && obj.scenes.length === 0) {
    return {
      ok: false,
      error: 'Daftar pemeran ("cast") dan adegan ("scenes") pada storyboard kosong.',
    };
  }
  const episodeTitle =
    typeof obj.episodeTitle === 'string'
      ? obj.episodeTitle
      : typeof obj.title === 'string'
      ? obj.title
      : '';

  return {
    ok: true,
    data: {
      schema: typeof obj.schema === 'string' ? obj.schema : 'kiboverse-structured-storyboard-v2',
      ...(typeof (obj as { schemaVersion?: unknown }).schemaVersion === 'number'
        ? { schemaVersion: (obj as { schemaVersion: number }).schemaVersion }
        : typeof rootObj.schemaVersion === 'number'
        ? { schemaVersion: rootObj.schemaVersion }
        : {}),
      episodeId: typeof obj.episodeId === 'string' && obj.episodeId.trim() ? obj.episodeId.trim() : DEFAULT_ISOLATED_EPISODE_ID,
      draftId: typeof obj.draftId === 'string' && obj.draftId.trim() ? obj.draftId.trim() : DEFAULT_ISOLATED_DRAFT_ID,
      episodeTitle,
      ...(typeof obj.slug === 'string' ? { slug: obj.slug } : {}),
      ...(typeof obj.genre === 'string' ? { genre: obj.genre } : {}),
      ...(typeof obj.language === 'string' ? { language: obj.language } : {}),
      ...(typeof obj.premise === 'string' ? { premise: obj.premise } : {}),
      ...(typeof obj.hook === 'string' ? { hook: obj.hook } : {}),
      ...(typeof obj.targetDurationSec === 'number' && Number.isFinite(obj.targetDurationSec)
        ? { targetDurationSec: Math.max(0, obj.targetDurationSec) }
        : {}),
      scriptText: typeof obj.scriptText === 'string' ? obj.scriptText : '',
      cast: validCast,
      scenes: obj.scenes.map((sc, idx) => ({
        id: typeof sc?.id === 'string' && sc.id.trim() ? sc.id.trim() : `scene_${idx + 1}`,
        order: typeof sc?.order === 'number' && Number.isFinite(sc.order) ? sc.order : idx + 1,
        title: typeof sc?.title === 'string' && sc.title.trim() ? sc.title.trim() : `Adegan ${idx + 1}`,
        ...(typeof sc?.location === 'string' ? { location: sc.location } : {}),
        ...(typeof (sc as { locationId?: unknown })?.locationId === 'string' && (sc as { locationId: string }).locationId.trim()
          ? { locationId: (sc as { locationId: string }).locationId.trim() }
          : {}),
        ...(typeof sc?.timeOfDay === 'string' ? { timeOfDay: sc.timeOfDay } : {}),
        ...(typeof sc?.mood === 'string' ? { mood: sc.mood } : {}),
        ...(typeof sc?.summary === 'string' ? { summary: sc.summary } : {}),
        worldUnit: 'cm',
        ...(typeof sc?.world3DRef === 'string' ? { world3DRef: sc.world3DRef } : {}),
        ...(typeof sc?.worldFloorplanNote === 'string' ? { worldFloorplanNote: sc.worldFloorplanNote } : {}),
        ...(typeof sc?.doorDimensionsCm === 'string' ? { doorDimensionsCm: sc.doorDimensionsCm } : {}),
        ...(typeof sc?.furnitureDimensionsCm === 'string' ? { furnitureDimensionsCm: sc.furnitureDimensionsCm } : {}),
        ...(typeof sc?.audioNote === 'string' ? { audioNote: sc.audioNote } : {}),
        ...(sc?.lightingSpec && typeof sc.lightingSpec === 'object'
          ? (() => {
              const ls = sanitizeLightingSpec(sc.lightingSpec);
              return ls ? { lightingSpec: ls } : {};
            })()
          : {}),
        ...(Array.isArray(sc?.castIds) ? { castIds: sc.castIds.filter((c): c is string => typeof c === 'string') } : {}),
        ...(Array.isArray(sc?.props) ? { props: sc.props } : {}),
        durationSec: typeof sc?.durationSec === 'number' && Number.isFinite(sc.durationSec) ? Math.max(0, sc.durationSec) : 0,
        startTimecode: typeof sc?.startTimecode === 'string' ? sc.startTimecode : '00:00.000',
        shots: Array.isArray(sc?.shots)
          ? sc.shots.map((sh, sIdx) => {
              const shotId =
                typeof sh?.id === 'string' && sh.id.trim() ? sh.id.trim() : `shot_${idx + 1}_${sIdx + 1}`;
              const placements = Array.isArray(sh?.castPlacements)
                ? sh.castPlacements
                    .map((p) => normalizeRawPlacement3D(p))
                    .filter((p): p is ShotCastPlacement3D => p !== null)
                : undefined;
              const rawSh = sh as unknown as Record<string, unknown> | undefined;
              const shotMotionCues = Array.isArray(rawSh?.motionCues)
                ? rawSh.motionCues
                    .map((mc, mIdx) => normalizeRawMotionCue(mc, mIdx, 'shot', shotId))
                    .filter((mc): mc is MotionCueItem => mc !== null)
                : undefined;
              const shotExprCues = Array.isArray(rawSh?.expressionCues)
                ? rawSh.expressionCues
                    .map((ec, eIdx) => normalizeRawExpressionCue(ec, eIdx, 'shot', shotId))
                    .filter((ec): ec is ExpressionCueItem => ec !== null)
                : undefined;
              const normalizedCam =
                sh?.cameraSpec && typeof sh.cameraSpec === 'object'
                  ? normalizeShotCameraSpec(sh.cameraSpec)
                  : undefined;
              return {
                id: shotId,
                title: typeof sh?.title === 'string' && sh.title.trim() ? sh.title.trim() : `Shot ${sIdx + 1}`,
                ...(typeof sh?.framing === 'string' ? { framing: sh.framing } : {}),
                ...(typeof sh?.action === 'string' ? { action: sh.action } : {}),
                ...(typeof sh?.dialogueCue === 'string' ? { dialogueCue: sh.dialogueCue } : {}),
                durationSec: typeof sh?.durationSec === 'number' && Number.isFinite(sh.durationSec) ? Math.max(0, sh.durationSec) : 0,
                ...(typeof (sh as { startSec?: unknown })?.startSec === 'number' && Number.isFinite((sh as { startSec: number }).startSec)
                  ? { startSec: Math.max(0, (sh as { startSec: number }).startSec) }
                  : {}),
                ...(typeof (sh as { endSec?: unknown })?.endSec === 'number' && Number.isFinite((sh as { endSec: number }).endSec)
                  ? { endSec: Math.max(0, (sh as { endSec: number }).endSec) }
                  : {}),
                startTimecode: typeof sh?.startTimecode === 'string' ? sh.startTimecode : '00:00.000',
                castRefs: Array.isArray(sh?.castRefs)
                  ? sh.castRefs.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
                  : [],
                ...(placements ? { castPlacements: placements } : {}),
                ...(shotMotionCues ? { motionCues: shotMotionCues } : {}),
                ...(shotExprCues ? { expressionCues: shotExprCues } : {}),
                ...(normalizedCam ? { cameraSpec: normalizedCam } : {}),
                ...(sh?.lightingSpec && typeof sh.lightingSpec === 'object'
                  ? (() => {
                      const ls = sanitizeLightingSpec(sh.lightingSpec);
                      return ls ? { lightingSpec: ls } : {};
                    })()
                  : {}),
                ...(sh?.planning && typeof sh.planning === 'object' ? { planning: sh.planning } : {}),
              };
            })
          : [],
      })),
      ...(Array.isArray(obj.cues)
        ? {
            cues: obj.cues
              .filter((c): c is EpisodeCueItem => Boolean(c && typeof c === 'object' && typeof c.text === 'string'))
              .map((c, idx) => ({
                id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `cue_${idx + 1}`,
                kind: c.kind === 'dialogue' ? ('dialogue' as const) : ('narration' as const),
                speakerId: typeof c.speakerId === 'string' && c.speakerId.trim() ? c.speakerId.trim() : 'narrator',
                speakerName: typeof c.speakerName === 'string' && c.speakerName.trim() ? c.speakerName.trim() : 'Narator',
                text: c.text,
                startSec: typeof c.startSec === 'number' && Number.isFinite(c.startSec) ? Math.max(0, c.startSec) : idx * 2,
                endSec: typeof c.endSec === 'number' && Number.isFinite(c.endSec) ? Math.max(0.2, c.endSec) : idx * 2 + 2,
                shotId: typeof c.shotId === 'string' ? c.shotId : null,
                sceneId: typeof c.sceneId === 'string' ? c.sceneId : null,
                ...(typeof c.voAssetId === 'string' ? { voAssetId: c.voAssetId } : {}),
                ...(c.voStatus === 'waiting_vo' || c.voStatus === 'ready' || c.voStatus === 'missing_audio'
                  ? { voStatus: c.voStatus }
                  : {}),
                ...(typeof c.bgmTrackId === 'string' ? { bgmTrackId: c.bgmTrackId } : {}),
                ...(Array.isArray(c.sfxCueIds) ? { sfxCueIds: c.sfxCueIds } : {}),
                ...(Array.isArray(c.subtitleChunks) ? { subtitleChunks: c.subtitleChunks } : {}),
              })),
          }
        : {}),
      ...(Array.isArray((obj as Record<string, unknown>).motionCues)
        ? {
            motionCues: ((obj as Record<string, unknown>).motionCues as unknown[])
              .map((mc, mIdx) => normalizeRawMotionCue(mc, mIdx, 'episode', null))
              .filter((mc): mc is MotionCueItem => mc !== null),
          }
        : {}),
      ...(Array.isArray((obj as Record<string, unknown>).expressionCues)
        ? {
            expressionCues: ((obj as Record<string, unknown>).expressionCues as unknown[])
              .map((ec, eIdx) => normalizeRawExpressionCue(ec, eIdx, 'episode', null))
              .filter((ec): ec is ExpressionCueItem => ec !== null),
          }
        : {}),
      ...((obj as Record<string, unknown>).world && typeof (obj as Record<string, unknown>).world === 'object'
        ? { world: sanitizeEpisodeWorldState((obj as Record<string, unknown>).world) }
        : {}),
      ...((obj as Record<string, unknown>).visualSpec && typeof (obj as Record<string, unknown>).visualSpec === 'object'
        ? { visualSpec: sanitizeVisualSpec((obj as Record<string, unknown>).visualSpec) }
        : {}),
      ...((obj as Record<string, unknown>).audioStudio && typeof (obj as Record<string, unknown>).audioStudio === 'object'
        ? { audioStudio: (obj as Record<string, unknown>).audioStudio as StructuredStoryboardInput['audioStudio'] }
        : {}),
      ...((obj as Record<string, unknown>).subtitleConfig && typeof (obj as Record<string, unknown>).subtitleConfig === 'object'
        ? { subtitleConfig: (obj as Record<string, unknown>).subtitleConfig as Partial<SubtitleStyleConfig> }
        : {}),
      ...((obj as Record<string, unknown>).coverConfig && typeof (obj as Record<string, unknown>).coverConfig === 'object'
        ? { coverConfig: (obj as Record<string, unknown>).coverConfig as Partial<CoverDraftState> }
        : {}),
      ...((obj as Record<string, unknown>).socialCaptions && typeof (obj as Record<string, unknown>).socialCaptions === 'object'
        ? { socialCaptions: (obj as Record<string, unknown>).socialCaptions as Partial<SocialCaptionsState> }
        : {}),
    },
  };
}

/**
 * Runs the P1.3 structured storyboard workflow idempotently:
 * Storyboard terstruktur -> validasi pemeran -> resolusi karakter permanen & aset ->
 * konfigurasi NPC deterministik -> snapshot episode terisolasi.
 */
export function ingestStructuredStoryboard(
  currentDraft: StoryboardDraftState,
  input: StructuredStoryboardInput,
  ctx: StoryboardResolutionContext
): {
  nextDraft: StoryboardDraftState;
  resolvedCount: number;
  conflictCount: number;
  missingCount: number;
  dedupedCount: number;
} {
  const episodeId = input.episodeId?.trim() || currentDraft.episodeId || DEFAULT_ISOLATED_EPISODE_ID;
  const draftId = input.draftId?.trim() || currentDraft.draftId || DEFAULT_ISOLATED_DRAFT_ID;

  // Deduplicate incoming cast cleanly by castId or canonical sourceCharacterId
  const seenIncomingKeys = new Set<string>();
  const uniqueIncoming: StructuredCastInput[] = [];
  let dedupedCount = 0;

  for (const raw of input.cast) {
    const kind: 'library' | 'npc' =
      raw.kind === 'library' || raw.kind === 'npc'
        ? raw.kind
        : raw.sourceCharacterId
        ? 'library'
        : 'npc';
    const canonicalSource = kind === 'library' ? canonicalizeRequestedSourceId(raw.sourceCharacterId) : null;
    const castId =
      raw.castId?.trim() ||
      (canonicalSource ? `cast_${slugifyCastId(canonicalSource)}` : `cast_npc_${slugifyCastId(raw.name)}`);
    const dedupKey = canonicalSource ? `src::${canonicalSource}` : `id::${castId}`;
    if (seenIncomingKeys.has(dedupKey)) {
      dedupedCount += 1;
      continue;
    }
    seenIncomingKeys.add(dedupKey);
    uniqueIncoming.push({
      ...raw,
      kind,
      castId,
      ...(canonicalSource ? { sourceCharacterId: canonicalSource } : {}),
    });
  }

  const existingByCastId = new Map(currentDraft.cast.map((m) => [m.castId, m]));
  const existingBySourceId = new Map(
    currentDraft.cast
      .filter((m) => m.kind === 'library' && m.sourceCharacterId)
      .map((m) => [m.sourceCharacterId as string, m])
  );

  const nextCast: EpisodeCastMember[] = [];
  const consumedExistingCastIds = new Set<string>();

  for (const item of uniqueIncoming) {
    const resolved =
      item.kind === 'library'
        ? resolveLibraryCastInput(item, episodeId, draftId, ctx)
        : resolveNpcCastInput(item, episodeId, draftId, ctx);

    const existing =
      existingByCastId.get(resolved.castId) ??
      (resolved.kind === 'library' && resolved.sourceCharacterId
        ? existingBySourceId.get(resolved.sourceCharacterId)
        : undefined);

    if (existing) {
      consumedExistingCastIds.add(existing.castId);
      if (existing.localOverride) {
        // Preserve local episode override and mark conflict if incoming baseline/name differs
        const sameBaseline =
          JSON.stringify(existing.baselineSnapshot) === JSON.stringify(resolved.baselineSnapshot);
        nextCast.push({
          ...existing,
          episodeId,
          draftId,
          ...(sameBaseline
            ? {
                conflictDetails: null,
              }
            : {
                validationStatus: 'id_conflict',
                validationMessage: `Konflik impor ulang untuk "${existing.name}" (ID: ${existing.castId}): pemeran memiliki edit lokal. Pilih Pertahankan Edit Lokal atau Timpa dari Storyboard.`,
                conflictDetails: {
                  incomingName: resolved.name,
                  incomingRole: resolved.role,
                  incomingKind: resolved.kind,
                  incomingSourceCharacterId: resolved.sourceCharacterId,
                  incomingBaseline: resolved.baselineSnapshot,
                  incomingThumbnail: resolved.thumbnail,
                  incomingValidationStatus: resolved.validationStatus,
                  incomingValidationMessage: resolved.validationMessage ?? null,
                },
              }),
        });
      } else {
        nextCast.push({
          ...resolved,
          ...(existing.promotedLibraryId ? { promotedLibraryId: existing.promotedLibraryId } : {}),
          ...(existing.thumbnail && !resolved.thumbnail ? { thumbnail: existing.thumbnail } : {}),
        });
      }
    } else {
      nextCast.push(resolved);
    }
  }

  // Keep manually added episode-only cast members that are not part of the re-imported storyboard cast
  for (const prevMember of currentDraft.cast) {
    if (!consumedExistingCastIds.has(prevMember.castId)) {
      nextCast.push({ ...prevMember, episodeId, draftId });
    }
  }

  const normalizedScenes: StoryboardSceneSkeleton[] = input.scenes.map((sc, idx) => ({
    id: sc.id?.trim() || `scene_${idx + 1}`,
    order: sc.order ?? idx + 1,
    title: sc.title,
    ...(sc.location ? { location: sc.location } : {}),
    ...(sc.locationId ? { locationId: sc.locationId } : {}),
    ...(sc.timeOfDay ? { timeOfDay: sc.timeOfDay } : {}),
    ...(sc.mood ? { mood: sc.mood } : {}),
    ...(sc.summary ? { summary: sc.summary } : {}),
    worldUnit: 'cm',
    ...(sc.world3DRef ? { world3DRef: sc.world3DRef } : {}),
    ...(sc.worldFloorplanNote ? { worldFloorplanNote: sc.worldFloorplanNote } : {}),
    ...(sc.doorDimensionsCm ? { doorDimensionsCm: sc.doorDimensionsCm } : {}),
    ...(sc.furnitureDimensionsCm ? { furnitureDimensionsCm: sc.furnitureDimensionsCm } : {}),
    ...(sc.audioNote ? { audioNote: sc.audioNote } : {}),
    ...(sc.lightingSpec
      ? (() => {
          const ls = sanitizeLightingSpec(sc.lightingSpec);
          return ls ? { lightingSpec: ls } : {};
        })()
      : {}),
    ...(sc.castIds ? { castIds: sc.castIds } : {}),
    ...(sc.props ? { props: sc.props } : {}),
    durationSec: sc.durationSec ?? sc.shots.reduce((s, sh) => s + (sh.durationSec ?? 0), 0),
    startTimecode: sc.startTimecode || '00:00.000',
    shots: sc.shots.map((sh, sIdx) => ({
      id: sh.id?.trim() || `shot_${idx + 1}_${sIdx + 1}`,
      sceneId: sc.id?.trim() || `scene_${idx + 1}`,
      order: sIdx + 1,
      title: sh.title,
      ...(sh.framing ? { framing: sh.framing } : {}),
      ...(sh.action ? { action: sh.action } : {}),
      ...(sh.dialogueCue ? { dialogueCue: sh.dialogueCue } : {}),
      durationSec: sh.durationSec ?? 0,
      ...(typeof sh.startSec === 'number' && Number.isFinite(sh.startSec) ? { startSec: sh.startSec } : {}),
      ...(typeof sh.endSec === 'number' && Number.isFinite(sh.endSec) ? { endSec: sh.endSec } : {}),
      startTimecode: sh.startTimecode || '00:00.000',
      castRefs: sh.castRefs ?? [],
      ...(sh.castPlacements ? { castPlacements: sh.castPlacements } : {}),
      ...(sh.motionCues ? { motionCues: sh.motionCues } : {}),
      ...(sh.expressionCues ? { expressionCues: sh.expressionCues } : {}),
      ...(sh.cameraSpec ? { cameraSpec: normalizeShotCameraSpec(sh.cameraSpec) ?? sh.cameraSpec } : {}),
      ...(sh.lightingSpec
        ? (() => {
            const ls = sanitizeLightingSpec(sh.lightingSpec);
            return ls ? { lightingSpec: ls } : {};
          })()
        : {}),
      ...(sh.planning ? { planning: sh.planning } : {}),
      referencesNeedFix: false,
      missingCastIds: [],
    })),
  }));

  const linked = attachShotReferencesToCast(nextCast, normalizedScenes);
  const dependencyManifest = rebuildDependencyManifest(episodeId, draftId, linked.cast);

  const nextDraft: StoryboardDraftState = {
    episodeId,
    draftId,
    updatedAt: Date.now(),
    episodeTitle: input.episodeTitle,
    ...(input.slug !== undefined ? { slug: input.slug } : {}),
    ...(input.genre !== undefined ? { genre: input.genre } : {}),
    ...(input.language !== undefined ? { language: input.language } : {}),
    ...(input.premise !== undefined ? { premise: input.premise } : {}),
    ...(input.hook !== undefined ? { hook: input.hook } : {}),
    ...(input.targetDurationSec !== undefined ? { targetDurationSec: input.targetDurationSec } : {}),
    scriptText: input.scriptText,
    cast: linked.cast,
    scenes: linked.scenes,
    cues: Array.isArray(input.cues) ? input.cues : currentDraft.cues ?? [],
    motionCues: Array.isArray(input.motionCues) ? input.motionCues : currentDraft.motionCues ?? [],
    expressionCues: Array.isArray(input.expressionCues)
      ? input.expressionCues
      : currentDraft.expressionCues ?? [],
    ...(input.world ? { world: sanitizeEpisodeWorldState(input.world) } : currentDraft.world ? { world: currentDraft.world } : {}),
    ...(input.visualSpec
      ? { visualSpec: sanitizeVisualSpec(input.visualSpec) }
      : currentDraft.visualSpec
      ? { visualSpec: sanitizeVisualSpec(currentDraft.visualSpec) }
      : {}),
    subtitleStyle: { ...PERMANENT_SUBTITLE_STANDARD },
    dependencyManifest,
  };

  return {
    nextDraft,
    resolvedCount: linked.cast.length,
    conflictCount: dependencyManifest.conflictCount,
    missingCount: dependencyManifest.unresolvedCount,
    dedupedCount,
  };
}

export function resetCastMemberToBaseline(
  draft: StoryboardDraftState,
  castId: string,
  ctx: StoryboardResolutionContext
): StoryboardDraftState {
  const nextCast = draft.cast.map((member) => {
    if (member.castId !== castId) return member;
    const base = member.baselineSnapshot;
    let validationStatus: CastValidationStatus = 'valid';
    let validationMessage: string | null = null;
    if (base.kind === 'library') {
      const matched = base.sourceCharacterId
        ? ctx.presets.find((p) => p.id === base.sourceCharacterId) ?? null
        : null;
      if (!matched) {
        validationStatus = 'missing_source';
        validationMessage = `Karakter sumber "${base.sourceCharacterId}" tidak ditemukan di Character Library.`;
      }
    }
    return {
      ...member,
      name: base.name,
      role: base.role,
      snapshotConfig: structuredCloneSafe(base.snapshotConfig),
      assetRefs: structuredCloneSafe(base.assetRefs),
      localOverride: false,
      localOverrideAt: undefined,
      validationStatus,
      validationMessage,
      conflictDetails: null,
    };
  });

  return {
    ...draft,
    updatedAt: Date.now(),
    cast: nextCast,
    dependencyManifest: rebuildDependencyManifest(draft.episodeId, draft.draftId, nextCast),
  };
}

export function removeCastMemberFromDraft(
  draft: StoryboardDraftState,
  castId: string
): StoryboardDraftState {
  const remainingCast = draft.cast.filter((m) => m.castId !== castId);
  const linked = attachShotReferencesToCast(remainingCast, draft.scenes);
  return {
    ...draft,
    updatedAt: Date.now(),
    cast: linked.cast,
    scenes: linked.scenes,
    dependencyManifest: rebuildDependencyManifest(draft.episodeId, draft.draftId, linked.cast),
  };
}

export function resolveCastConflictAction(
  draft: StoryboardDraftState,
  castId: string,
  choice: 'keep_local' | 'overwrite_from_storyboard'
): StoryboardDraftState {
  const nextCast = draft.cast.map((member) => {
    if (member.castId !== castId) return member;
    if (choice === 'keep_local' || !member.conflictDetails) {
      return {
        ...member,
        validationStatus: 'valid' as CastValidationStatus,
        validationMessage: null,
        conflictDetails: null,
      };
    }
    const incoming = member.conflictDetails;
    return {
      ...member,
      name: incoming.incomingName,
      role: incoming.incomingRole,
      kind: incoming.incomingKind,
      sourceCharacterId: incoming.incomingSourceCharacterId,
      snapshotConfig: structuredCloneSafe(incoming.incomingBaseline.snapshotConfig),
      assetRefs: structuredCloneSafe(incoming.incomingBaseline.assetRefs),
      baselineSnapshot: structuredCloneSafe(incoming.incomingBaseline),
      localOverride: false,
      localOverrideAt: undefined,
      validationStatus: incoming.incomingValidationStatus,
      validationMessage: incoming.incomingValidationMessage,
      conflictDetails: null,
      ...(incoming.incomingThumbnail ? { thumbnail: incoming.incomingThumbnail } : {}),
    };
  });

  return {
    ...draft,
    updatedAt: Date.now(),
    cast: nextCast,
    dependencyManifest: rebuildDependencyManifest(draft.episodeId, draft.draftId, nextCast),
  };
}

export function replaceCastWithLibraryPreset(
  draft: StoryboardDraftState,
  castId: string,
  preset: CharacterPreset,
  ctx: StoryboardResolutionContext
): StoryboardDraftState {
  const snap = presetToCastSnapshotConfig(preset);
  const assetCheck = hasValidAssetRecordForPreset(preset, snap, ctx);
  const matchedHair = findMatchingHairRecord(snap.externalConfig.activeId, ctx);
  const matchedAcc = snap.externalAccessoryConfig.activeId
    ? ctx.storedAccessories.find((a) => a.id === snap.externalAccessoryConfig.activeId) ?? null
    : null;
  const assetRefs = buildAssetRefsFromSnapshot(snap, matchedHair, matchedAcc, {
    hairAssetUrl: preset.glbAssetUrl ?? matchedHair?.assetUrl ?? null,
    clothingAssetUrl: preset.clothingGlbAssetUrl ?? null,
    accessoryAssetUrl: preset.accessoryGlbAssetUrl ?? matchedAcc?.assetUrl ?? null,
  });

  const nextCast = draft.cast.map((member) => {
    if (member.castId !== castId) return member;
    return {
      ...member,
      kind: 'library' as const,
      sourceCharacterId: preset.id,
      sourceCharacterName: preset.name,
      sourceLocked: Boolean(preset.locked),
      sourceVersion: preset.lockedVersion ?? preset.storageVersion ?? 1,
      snapshotConfig: structuredCloneSafe(snap),
      assetRefs: structuredCloneSafe(assetRefs),
      localOverride: true,
      localOverrideAt: Date.now(),
      validationStatus: (assetCheck.ok ? 'valid' : 'missing_asset') as CastValidationStatus,
      validationMessage: assetCheck.ok ? null : assetCheck.missingReason,
      conflictDetails: null,
      thumbnail: preset.thumbnail || member.thumbnail,
    };
  });

  return {
    ...draft,
    updatedAt: Date.now(),
    cast: nextCast,
    dependencyManifest: rebuildDependencyManifest(draft.episodeId, draft.draftId, nextCast),
  };
}

export function sanitizeStoryboardDraftState(raw: unknown): StoryboardDraftState {
  if (!raw || typeof raw !== 'object') {
    return { ...INITIAL_STORYBOARD_DRAFT, cast: [], scenes: [], cues: [] };
  }
  const r = raw as Partial<StoryboardDraftState>;
  const episodeId =
    typeof r.episodeId === 'string' && r.episodeId.trim()
      ? r.episodeId.trim()
      : DEFAULT_ISOLATED_EPISODE_ID;
  const draftId =
    typeof r.draftId === 'string' && r.draftId.trim()
      ? r.draftId.trim()
      : DEFAULT_ISOLATED_DRAFT_ID;
  const cast = Array.isArray(r.cast) ? (r.cast as EpisodeCastMember[]) : [];
  const scenes = Array.isArray(r.scenes) ? (r.scenes as StoryboardSceneSkeleton[]) : [];
  const cues = Array.isArray(r.cues) ? r.cues : [];
  const linked = attachShotReferencesToCast(cast, scenes);
  const rawSub =
    r.subtitleStyle && typeof r.subtitleStyle === 'object' ? r.subtitleStyle : {};

  return {
    episodeId,
    draftId,
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : 0,
    episodeTitle: typeof r.episodeTitle === 'string' ? r.episodeTitle : '',
    slug: typeof r.slug === 'string' ? r.slug : '',
    genre: typeof r.genre === 'string' ? r.genre : '',
    language: typeof r.language === 'string' && r.language.trim() ? r.language.trim() : 'id',
    premise: typeof r.premise === 'string' ? r.premise : '',
    hook: typeof r.hook === 'string' ? r.hook : '',
    targetDurationSec:
      typeof r.targetDurationSec === 'number' && Number.isFinite(r.targetDurationSec)
        ? Math.max(0, r.targetDurationSec)
        : 0,
    scriptText: typeof r.scriptText === 'string' ? r.scriptText : '',
    cast: linked.cast,
    scenes: linked.scenes,
    cues,
    motionCues: Array.isArray(r.motionCues) ? r.motionCues : [],
    expressionCues: Array.isArray(r.expressionCues) ? r.expressionCues : [],
    ...(r.world ? { world: sanitizeEpisodeWorldState(r.world) } : {}),
    ...(r.visualSpec ? { visualSpec: sanitizeVisualSpec(r.visualSpec) } : {}),
    subtitleStyle: { ...PERMANENT_SUBTITLE_STANDARD, ...rawSub },
    dependencyManifest: rebuildDependencyManifest(episodeId, draftId, linked.cast),
  };
}

export function saveEpisodeDraftLocalSync(draft: StoryboardDraftState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(EPISODE_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // ignore storage quota errors; IndexedDB still attempted
  }
}

export async function saveEpisodeDraftToStorage(draft: StoryboardDraftState): Promise<void> {
  saveEpisodeDraftLocalSync(draft);
  try {
    const db = await getSharedHairDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Penyimpanan draft episode dibatalkan.'));
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan draft episode ke IndexedDB.'));
      tx.objectStore(SESSION_STORE_NAME).put({ id: EPISODE_DRAFT_IDB_RECORD_ID, draft });
    });
  } catch {
    // fallback already saved in localStorage if available
  }
}

export function flushEpisodeDraftToIdbSync(draft: StoryboardDraftState): void {
  saveEpisodeDraftLocalSync(draft);
  const db = getCachedHairDbSync();
  if (!db) return;
  try {
    const tx = db.transaction(SESSION_STORE_NAME, 'readwrite');
    tx.objectStore(SESSION_STORE_NAME).put({ id: EPISODE_DRAFT_IDB_RECORD_ID, draft });
  } catch {
    // ignore sync flush failure
  }
}

export async function loadEpisodeDraftFromStorage(): Promise<StoryboardDraftState> {
  try {
    const db = await getSharedHairDb();
    const fromIdb = await new Promise<StoryboardDraftState | null>((resolve) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readonly');
      const req = tx.objectStore(SESSION_STORE_NAME).get(EPISODE_DRAFT_IDB_RECORD_ID);
      req.onsuccess = () => {
        const res = req.result as { id: string; draft?: unknown } | undefined;
        if (res && res.draft) {
          resolve(sanitizeStoryboardDraftState(res.draft));
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
    if (fromIdb) return fromIdb;
  } catch {
    // fall back to localStorage below
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(EPISODE_DRAFT_STORAGE_KEY);
      if (raw) {
        return sanitizeStoryboardDraftState(JSON.parse(raw));
      }
    }
  } catch {
    // ignore corrupt JSON
  }

  return sanitizeStoryboardDraftState(INITIAL_STORYBOARD_DRAFT);
}
