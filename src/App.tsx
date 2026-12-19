import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw,
  Scissors,
  Settings,
  Shirt,
  Smile,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  ExportMp4Dialog,
  SettingsDialog,
} from './components/KiboverseDialogs';
import { MotionLibraryPanel } from './components/MotionLibraryPanel';
import { PemutarView } from './components/PemutarView';
import { SampulView } from './components/SampulView';
import { StoryboardView } from './components/StoryboardView';
import type { PendingEpisodeImport } from './components/EpisodeManagementPanel';
import {
  attachShotReferencesToCast,
  flushEpisodeDraftToIdbSync,
  ingestStructuredStoryboard,
  loadEpisodeDraftFromStorage,
  rebuildDependencyManifest,
  removeCastMemberFromDraft,
  replaceCastWithLibraryPreset,
  resetCastMemberToBaseline,
  resolveCastConflictAction,
  saveEpisodeDraftLocalSync,
  saveEpisodeDraftToStorage,
  type StoryboardResolutionContext,
  type StructuredStoryboardInput,
} from './studio/episodeCastIntegration';
import {
  buildEpisodeManifest,
  cloneEpisodeMediaBinariesForDuplicate,
  collectMediaIdsUsedInEpisode,
  createNewEpisodeRecord,
  deleteEpisodeFromIdb,
  deleteEpisodeOnServerSource,
  deleteUnusedEpisodeMediaBinaries,
  type EpisodeSaveSyncState,
  episodeToStoryboardDraft,
  exportEpisodeJsonDocument,
  flushEpisodeToIdbSync,
  listEpisodesFromIdb,
  listEpisodesFromServerSource,
  listEpisodeTombstonesFromIdb,
  loadActiveEpisodeIdLocalSync,
  migrateLegacyDraftToEpisodeRecord,
  parseImportedEpisodeJsonText,
  recomputeEpisodeTimeline,
  recordEpisodeTombstone,
  remapEpisodeIdentifiers,
  removeEpisodeTombstone,
  resetEpisodeToBaselineSnapshot,
  sanitizeEpisodeRecord,
  saveEpisodeIndexLocalSync,
  saveEpisodeToIdb,
  saveEpisodeToServerSource,
  slugifyEpisodeTitle,
} from './studio/episodeStorage';
import {
  commitStagedEpisodeZipBundle,
  exportEpisodeZipPackage,
  stageAndValidateEpisodeZipImport,
} from './studio/episodeZipBundle';
import {
  type CastAssetReferences,
  type CastCharacterSnapshotConfig,
  type CoverDraftState,
  type EpisodeCastMember,
  INITIAL_COVER_DRAFT,
  INITIAL_SOCIAL_CAPTIONS,
  INITIAL_STORYBOARD_DRAFT,
  type KiboverseEpisodeRecord,
  type MainStudioTab,
  type MotionCueItem,
  type StoryboardDraftState,
} from './types/productionLayout';
import { LumiViewport, type LumiViewportHandle } from './studio/LumiViewport';
import type { MotionTestMode } from './studio/engine';
import type { MotionPreviewConfig } from './studio/motionEngine';
import {
  type HeadConfig,
  type HeadShapeId,
  DEFAULT_HEAD_CONFIG,
  HEAD_SHAPE_PRESETS,
  isLegacySoftBoxyDefaultHead,
  sanitizeHeadConfig,
} from './studio/headEngine';
import {
  type AccessoryConfig,
  DEFAULT_ACCESSORY_CONFIG,
  EMPTY_ACCESSORY_CONFIG,
  sanitizeAccessoryConfig,
} from './studio/accessoriesEngine';
import {
  type ExternalHairConfig,
  type LoadedExternalHairAsset,
  DEFAULT_EXTERNAL_HAIR_CONFIG,
  createAutoFittedExternalConfig,
  loadExternalHairFromBuffer,
  sanitizeExternalHairConfig,
  validateExternalHairFit,
} from './studio/gltfHairLoader';
import {
  type StoredGlbHairRecord,
  cleanGlbDisplayName,
  deleteStoredGlbHair,
  flushStoredGlbHairSync,
  listStoredGlbHairs,
  saveStoredGlbHair,
} from './studio/externalHairStorage';
import {
  type ExternalAccessoryConfig,
  type LoadedExternalAccessoryAsset,
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
  computeAutoFittedExternalAccessoryConfig,
  loadGltfAccessoryFromBuffer,
  sanitizeExternalAccessoryConfig,
} from './studio/gltfAccessoryLoader';
import {
  type StoredGlbAccessoryRecord,
  cleanAccessoryDisplayName,
  deleteStoredGlbAccessory,
  flushStoredGlbAccessorySync,
  listStoredGlbAccessories,
  saveStoredGlbAccessory,
} from './studio/externalAccessoryStorage';
import {
  fetchVerifiedGlbBuffer,
  isValidGltfOrGlbBuffer,
} from './studio/gltfAssetUtils';
import {
  type ClothingGarmentScope,
  type CustomClothingFitConfig,
  type LoadedExternalClothingAsset,
  DEFAULT_CUSTOM_CLOTHING_FIT,
  computeSmartAutoClothingFit,
  loadExternalClothingFromBuffer,
  sanitizeCustomClothingFit,
  sanitizeCustomClothingFitMap,
} from './studio/gltfClothingLoader';
import {
  getExternalAccessoryThumbnail,
  getExternalClothingThumbnail,
  getExternalHairThumbnail,
  getMixMatchOutfitThumbnail,
} from './studio/thumbnailRenderer';
import {
  type ActiveOutfitComposition,
  type ClothingAssetMetadata,
  type ClothingMaterialOverride,
  type ClothingSlot,
  type FormalityTag,
  type NpcRoleTag,
  type OutfitContextTag,
  type SmartColorHarmony,
  type SmartFitV2Config,
  type SmartMixMatchStyle,
  DEFAULT_SMART_FIT_V2,
  applyAssetToComposition,
  buildUnifiedClothingCatalog,
  createEmptyComposition,
  generateSmartMixMatchOutfit,
  makeSmartFitV2Key,
  removeSlotFromComposition,
  sanitizeComposition,
  sanitizeMaterialOverride,
  sanitizeSmartFitV2,
  sanitizeSmartFitV2Map,
  setBarefootInComposition,
  toggleSlotLockInComposition,
} from './studio/clothingCatalog';
import {
  BUNDLED_PERMANENT_CHARACTER,
  KIBO_DEFAULT_HAIR_ASSET,
  KIBO_PERMANENT_CHARACTER_ID,
  LEGACY_BUNDLED_HAIR_ID,
  LEGACY_KIBO_CHARACTER_ID_SET,
  LUMI_DEFAULT_HAIR_ASSET,
  STANDARD_MAIN_PRESET_ID,
  STANDARD_MAIN_PRESET_NAME,
  STANDARD_PRESET_SCHEMA_VERSION,
  ensureKiboGlbRecord,
  ensureLumiGlbRecord,
  getDeletedCharacterIdsSync,
  loadBundledGlbHairRecords,
  loadDeletedCharacterIds,
  loadPermanentSourceCharacters,
  recordDeletedCharacterId,
} from './studio/permanentCharacter';
import {
  type ImportedCharacterPackageResult,
  buildCharacterPackageZip,
  buildCharacterProfileBundle,
  commitPermanentSourceCharacter,
  importCharacterPackageFile,
  removePermanentSourceCharacter,
  triggerFileDownload,
} from './studio/characterProfileBundle';
import {
  type StudioSessionSnapshot,
  type StudioViewKey,
  DEFAULT_CAMERA_SESSION,
  createDefaultStudioSession,
  flushStudioSessionToIdbSync,
  loadCustomPresetsFromIdb,
  loadLastStudioSession,
  loadStandardMainPresetFromStorage,
  saveCustomPresetsToIdb,
  saveMigrationBackupIfNeeded,
  saveStandardMainPresetToStorage,
  saveStudioSessionToIdb,
  saveStudioSessionToLocalSync,
  sanitizeLockedSnapshot,
} from './studio/sessionStorage';
import {
  type ExpressionKey,
  type EyeCustomConfig,
  type FaceStyleId,
  DEFAULT_EYE_CUSTOM_CONFIG,
  DEFAULT_FACE_STYLE,
  expressionsFor,
  sanitizeEyeCustomConfig,
  sanitizeFaceStyle,
} from './studio/faceEngine';
import {
  type OutfitFittingConfig,
  type OutfitId,
  DEFAULT_OUTFIT_FITTING,
  getDefaultOutfitFitting,
  isCustomClothingId,
  isProceduralOutfitId,
  sanitizeOutfitFitting,
  sanitizeOutfitFittingMap,
  sanitizeOutfitId,
} from './studio/clothingEngine';
import {
  type BodyProfileId,
  type BodyScaleVec,
  type CharacterTypeId,
  CHARACTER_TYPE_SPECS,
  DEFAULT_BODY_PROFILE,
  DEFAULT_CHARACTER_TYPE,
  DEFAULT_SKIN_COLOR,
  inferCharacterType,
  sanitizeBodyProfile,
  sanitizeBodyScale,
  sanitizeCharacterType,
  sanitizeSkinColor,
} from './studio/bodyProfile';
import {
  type ModularBinaryAsset,
  type ModularCategory,
  type ModularLibraryItem,
  MODULAR_CATEGORIES,
  MODULAR_CATEGORY_META,
  characterPresetToModularItem,
  getBuiltinModularItemsForCategory,
  makeSafeModularId,
  modularItemToCharacterPreset,
} from './studio/modularLibraryModels';
import {
  deleteModularLibraryItemUnified,
  hydrateAllModularLibraries,
  saveModularLibraryItemUnified,
  toggleModularItemLockUnified,
} from './studio/modularLibraryStorage';
import {
  exportClothingPackageV2Zip,
  exportFullLibraryBackupZip,
  exportModularCategoryCollectionZip,
  exportModularItemZip,
  importClothingPackageV2Zip,
  importFullLibraryRestoreZip,
  importModularCategoryZip,
} from './studio/modularZipBundle';
import {
  HairCustomizerPanel,
  type CharacterAssetIntegrity,
  type CharacterLockedSnapshot,
  type CharacterPreset,
  type CustomizerTab,
  type ImportedGlbAccessoryItem,
  type ImportedGlbHairItem,
} from './components/HairCustomizerPanel';

const PRESETS_STORAGE_KEY = 'lumi_character_presets_v3';
const LEGACY_PRESETS_STORAGE_KEY = 'lumi_character_presets_v2';
const LEGACY_INDEPENDENT_MALE_PRESET_ID = 'preset-male-r15-blocky-independent';

function generateUniqueCharacterId(existing?: CharacterPreset[]): string {
  const used = new Set((existing ?? []).map((p) => p.id));
  let candidate = `char-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  while (used.has(candidate)) {
    candidate = `char-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
  return candidate;
}

const DEFAULT_STANDARD_PRESET: CharacterPreset = {
  id: STANDARD_MAIN_PRESET_ID,
  name: STANDARD_MAIN_PRESET_NAME,
  characterType: DEFAULT_CHARACTER_TYPE,
  locked: true,
  isPermanentSource: true,
  assetIntegrity: { verified: true },
  schemaVersion: STANDARD_PRESET_SCHEMA_VERSION,
  updatedAt: 0,
  head: { ...BUNDLED_PERMANENT_CHARACTER.head },
  accessories: { ...BUNDLED_PERMANENT_CHARACTER.accessories },
  externalAccessoryConfig: { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG },
  accessoryRecord: null,
  faceStyle: BUNDLED_PERMANENT_CHARACTER.faceStyle,
  eyeConfig: { ...BUNDLED_PERMANENT_CHARACTER.eyeConfig },
  gaze: { ...BUNDLED_PERMANENT_CHARACTER.gaze },
  autoBlink: BUNDLED_PERMANENT_CHARACTER.autoBlink,
  expression: BUNDLED_PERMANENT_CHARACTER.expression,
  expressionIntensity: 1,
  skinColor: BUNDLED_PERMANENT_CHARACTER.skinColor,
  outfitStyle: BUNDLED_PERMANENT_CHARACTER.outfitStyle,
  outfitFitting: { ...BUNDLED_PERMANENT_CHARACTER.outfitFitting },
  clothingRecord: null,
  bodyProfile: DEFAULT_BODY_PROFILE,
  bodyScale: { ...BUNDLED_PERMANENT_CHARACTER.bodyScale },
  externalConfig: { ...BUNDLED_PERMANENT_CHARACTER.externalConfig },
  glbRecord: null,
  motionMode: BUNDLED_PERMANENT_CHARACTER.motionMode,
  outlineOn: BUNDLED_PERMANENT_CHARACTER.outlineOn,
  showReference: BUNDLED_PERMANENT_CHARACTER.showReference,
  camera: {
    pos: [...DEFAULT_CAMERA_SESSION.pos],
    target: [...DEFAULT_CAMERA_SESSION.target],
    activeView: DEFAULT_CAMERA_SESSION.activeView,
  },
};

const SKIN_DEFAULT_MIGRATION_KEY = 'lumi_skin_default_ecc0a3_migrated_v1';
const LEGACY_DEFAULT_SKIN_COLORS = new Set<string>([
  '#f4cab1',
  '#eec0a5',
  '#f5cfb8',
  '#f6d2be',
  '#f1c4aa',
  '#e8bca2',
  '#ecc3ab',
]);

function isLegacyDefaultSkinColor(hex: unknown): boolean {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex.trim())) return false;
  return LEGACY_DEFAULT_SKIN_COLORS.has(hex.trim().toLowerCase());
}

function isSnapshotMatchingCoreLumiWithoutHead(snap: StudioSessionSnapshot): boolean {
  const lumi = BUNDLED_PERMANENT_CHARACTER;
  const sameBody = sanitizeBodyProfile(snap.bodyProfile) === DEFAULT_BODY_PROFILE;
  const sameOutfit = sanitizeOutfitId(snap.outfitStyle) === lumi.outfitStyle;
  const sameFace = sanitizeFaceStyle(snap.faceStyle) === lumi.faceStyle;
  const sameSkin =
    sanitizeSkinColor(snap.skinColor, DEFAULT_SKIN_COLOR).toLowerCase() ===
    lumi.skinColor.toLowerCase();
  const sameBodyScale =
    Math.abs((snap.bodyScale?.x ?? 1) - lumi.bodyScale.x) < 0.01 &&
    Math.abs((snap.bodyScale?.y ?? 1) - lumi.bodyScale.y) < 0.01 &&
    Math.abs((snap.bodyScale?.z ?? 1) - lumi.bodyScale.z) < 0.01;
  const sameHair =
    Boolean(snap.externalConfig?.enabled) === Boolean(lumi.externalConfig.enabled) &&
    snap.externalConfig?.activeId === lumi.externalConfig.activeId;
  return sameBody && sameOutfit && sameFace && sameSkin && sameBodyScale && sameHair;
}

function isSnapshotMatchingOriginalLumi(snap: StudioSessionSnapshot): boolean {
  return (
    isSnapshotMatchingCoreLumiWithoutHead(snap) &&
    snap.head.shape === BUNDLED_PERMANENT_CHARACTER.head.shape
  );
}

function isSnapshotMatchingIdentityTarget(
  snap: StudioSessionSnapshot,
  target: {
    bodyProfile?: BodyProfileId;
    outfitStyle?: string;
    faceStyle?: FaceStyleId;
    head?: HeadConfig;
    skinColor?: string;
    externalConfig?: ExternalHairConfig;
  }
): boolean {
  const sameBody = sanitizeBodyProfile(snap.bodyProfile) === sanitizeBodyProfile(target.bodyProfile);
  const sameOutfit = sanitizeOutfitId(snap.outfitStyle) === sanitizeOutfitId(target.outfitStyle);
  const sameFace = sanitizeFaceStyle(snap.faceStyle) === sanitizeFaceStyle(target.faceStyle);
  const sameHead = snap.head.shape === sanitizeHeadConfig(target.head).shape;
  const sameSkin =
    sanitizeSkinColor(snap.skinColor, DEFAULT_SKIN_COLOR).toLowerCase() ===
    sanitizeSkinColor(target.skinColor, DEFAULT_SKIN_COLOR).toLowerCase();
  const sameHair =
    Boolean(snap.externalConfig.enabled) === Boolean(target.externalConfig?.enabled) &&
    (snap.externalConfig.activeId ?? null) === (target.externalConfig?.activeId ?? null);
  return sameBody && sameOutfit && sameFace && sameHead && sameSkin && sameHair;
}

function isSnapshotMatchingPresetOrLocked(
  snap: StudioSessionSnapshot,
  preset: CharacterPreset | null | undefined
): boolean {
  if (!preset) return isSnapshotMatchingOriginalLumi(snap);
  if (preset.locked && preset.lastLockedSnapshot) {
    return isSnapshotMatchingIdentityTarget(snap, preset.lastLockedSnapshot);
  }
  if (!preset.locked) {
    if (isSnapshotMatchingIdentityTarget(snap, preset)) return true;
    if (preset.lastLockedSnapshot && isSnapshotMatchingIdentityTarget(snap, preset.lastLockedSnapshot)) {
      return true;
    }
    return isSnapshotMatchingOriginalLumi(snap);
  }
  return isSnapshotMatchingOriginalLumi(snap);
}

function computePresetContentFingerprint(data: {
  name?: string;
  characterType?: CharacterTypeId;
  bodyProfile?: BodyProfileId;
  bodyScale?: BodyScaleVec;
  head?: HeadConfig;
  accessories?: AccessoryConfig;
  externalAccessoryConfig?: ExternalAccessoryConfig;
  faceStyle?: FaceStyleId;
  eyeConfig?: EyeCustomConfig;
  gaze?: { x: number; y: number };
  autoBlink?: boolean;
  expression?: ExpressionKey;
  expressionIntensity?: number;
  skinColor?: string;
  outfitStyle?: string;
  outfitFitting?: OutfitFittingConfig;
  outfitFittingMap?: Record<string, OutfitFittingConfig>;
  customOutfitFitMap?: Record<string, CustomClothingFitConfig>;
  externalConfig?: ExternalHairConfig;
  motionMode?: MotionTestMode;
}): string {
  const safeBody = sanitizeBodyProfile(data.bodyProfile);
  const safeOutfit = sanitizeOutfitId(data.outfitStyle);
  const safeExt = sanitizeExternalHairConfig(data.externalConfig);
  const safeExtAcc = sanitizeExternalAccessoryConfig(data.externalAccessoryConfig);
  return JSON.stringify({
    name: data.name ?? '',
    characterType: inferCharacterType(data.characterType, safeBody),
    bodyProfile: safeBody,
    bodyScale: sanitizeBodyScale(data.bodyScale),
    head: sanitizeHeadConfig(data.head),
    accessories: sanitizeAccessoryConfig(data.accessories),
    externalAccessoryConfig: safeExtAcc,
    faceStyle: sanitizeFaceStyle(data.faceStyle),
    eyeConfig: sanitizeEyeCustomConfig(data.eyeConfig),
    gaze: data.gaze ?? { x: 0, y: 0 },
    autoBlink: typeof data.autoBlink === 'boolean' ? data.autoBlink : true,
    expression: data.expression ?? 'netral',
    expressionIntensity:
      typeof data.expressionIntensity === 'number' && Number.isFinite(data.expressionIntensity)
        ? Math.round(data.expressionIntensity * 1000) / 1000
        : 1,
    skinColor: sanitizeSkinColor(data.skinColor, DEFAULT_SKIN_COLOR).toLowerCase(),
    outfitStyle: safeOutfit,
    outfitFitting: sanitizeOutfitFitting(data.outfitFitting),
    outfitFittingMap: sanitizeOutfitFittingMap(data.outfitFittingMap),
    customOutfitFitMap: sanitizeCustomClothingFitMap(data.customOutfitFitMap),
    externalConfig: safeExt,
    motionMode: data.motionMode ?? 'idle',
  });
}

function computeSessionContentFingerprint(snap: StudioSessionSnapshot): string {
  return JSON.stringify({
    char: computePresetContentFingerprint(snap),
    dockCollapsed: snap.dockCollapsed,
    hairPanelOpen: snap.hairPanelOpen,
    customizerTab: snap.customizerTab,
    editingImportedId: snap.editingImportedId,
    activePresetId: snap.activePresetId,
    camera: snap.camera,
  });
}

function isPresetMatchingOriginalLumi(preset: CharacterPreset | null | undefined): boolean {
  if (!preset) return false;
  const lumi = BUNDLED_PERMANENT_CHARACTER;
  const sameBody = sanitizeBodyProfile(preset.bodyProfile) === DEFAULT_BODY_PROFILE;
  const sameOutfit = sanitizeOutfitId(preset.outfitStyle) === lumi.outfitStyle;
  const sameFace = sanitizeFaceStyle(preset.faceStyle) === lumi.faceStyle;
  const sameHead = preset.head?.shape === lumi.head.shape;
  const sameSkin =
    sanitizeSkinColor(preset.skinColor, DEFAULT_SKIN_COLOR).toLowerCase() ===
    lumi.skinColor.toLowerCase();
  const sameBodyScale =
    Math.abs((preset.bodyScale?.x ?? 1) - lumi.bodyScale.x) < 0.01 &&
    Math.abs((preset.bodyScale?.y ?? 1) - lumi.bodyScale.y) < 0.01 &&
    Math.abs((preset.bodyScale?.z ?? 1) - lumi.bodyScale.z) < 0.01;
  const sameHair =
    Boolean(preset.externalConfig?.enabled) === Boolean(lumi.externalConfig.enabled) &&
    preset.externalConfig?.activeId === lumi.externalConfig.activeId;
  return (
    sameBody &&
    sameOutfit &&
    sameFace &&
    sameHead &&
    sameSkin &&
    sameBodyScale &&
    sameHair
  );
}

function createLockedSnapshotFromPreset(
  preset: CharacterPreset,
  lockedVersion: number,
  storageVersion: number
): CharacterLockedSnapshot {
  const cloned = clonePresetData(preset);
  const extCfg = cloned.externalConfig
    ? sanitizeExternalHairConfig(cloned.externalConfig)
    : { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
  const extAccCfg = cloned.externalAccessoryConfig
    ? sanitizeExternalAccessoryConfig(cloned.externalAccessoryConfig)
    : { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG };
  const rec = preset.glbRecord ?? null;
  const clothRec = preset.clothingRecord ?? null;
  const accRec = preset.accessoryRecord ?? null;
  const assetUrl =
    typeof preset.glbAssetUrl === 'string' && preset.glbAssetUrl && !preset.glbAssetUrl.startsWith('blob:')
      ? preset.glbAssetUrl
      : preset.id === STANDARD_MAIN_PRESET_ID
      ? LUMI_DEFAULT_HAIR_ASSET.assetUrl
      : null;
  const clothingAssetUrl =
    typeof preset.clothingGlbAssetUrl === 'string' &&
    preset.clothingGlbAssetUrl &&
    !preset.clothingGlbAssetUrl.startsWith('blob:')
      ? preset.clothingGlbAssetUrl
      : null;
  const accessoryAssetUrl =
    typeof preset.accessoryGlbAssetUrl === 'string' &&
    preset.accessoryGlbAssetUrl &&
    !preset.accessoryGlbAssetUrl.startsWith('blob:')
      ? preset.accessoryGlbAssetUrl
      : null;

  return {
    id: preset.id,
    name: preset.name,
    characterType: cloned.characterType,
    bodyProfile: cloned.bodyProfile,
    bodyScale: cloned.bodyScale,
    head: cloned.head,
    faceStyle: cloned.faceStyle,
    eyeConfig: cloned.eyeConfig,
    gaze: cloned.gaze,
    autoBlink: cloned.autoBlink,
    expression: cloned.expression,
    expressionIntensity: cloned.expressionIntensity,
    skinColor: cloned.skinColor,
    outfitStyle: cloned.outfitStyle,
    outfitFitting: cloned.outfitFitting,
    outfitFittingMap: cloned.outfitFittingMap,
    customOutfitFitMap: cloned.customOutfitFitMap,
    clothingAssetMeta:
      isCustomClothingId(cloned.outfitStyle) && (clothRec || clothingAssetUrl)
        ? {
            id: clothRec?.assetId || cloned.outfitStyle,
            name: cleanGlbDisplayName(clothRec?.fileName || cloned.outfitStyle),
            fileName: clothRec?.fileName || `${cloned.outfitStyle}.glb`,
            mimeType: clothRec?.mimeType || 'model/gltf-binary',
            ...(clothingAssetUrl ? { assetUrl: clothingAssetUrl } : {}),
          }
        : null,
    accessories: cloned.accessories,
    externalAccessoryConfig: extAccCfg,
    accessoryAssetMeta:
      extAccCfg.enabled && (accRec || extAccCfg.activeId)
        ? {
            id: accRec?.id || extAccCfg.activeId || '',
            name: accRec?.name || cleanAccessoryDisplayName(extAccCfg.fileName || 'accessory.glb'),
            fileName: accRec?.fileName || extAccCfg.fileName || 'accessory.glb',
            mimeType: accRec?.mimeType || 'model/gltf-binary',
            attachTarget: extAccCfg.attachTarget,
            ...(accessoryAssetUrl ? { assetUrl: accessoryAssetUrl } : {}),
          }
        : null,
    externalConfig: extCfg,
    hairAssetMeta:
      extCfg.enabled && (rec || extCfg.activeId)
        ? {
            id: rec?.id || extCfg.activeId || '',
            name: rec?.name || cleanGlbDisplayName(extCfg.fileName || 'hair.glb'),
            fileName: rec?.fileName || extCfg.fileName || 'hair.glb',
            mimeType: rec?.mimeType || 'model/gltf-binary',
            ...(assetUrl ? { assetUrl } : {}),
          }
        : null,
    motionMode: cloned.motionMode,
    outlineOn: cloned.outlineOn,
    showReference: cloned.showReference,
    camera: {
      pos: [...cloned.camera.pos],
      target: [...cloned.camera.target],
      activeView: cloned.camera.activeView,
    },
    ...(preset.thumbnail ? { thumbnail: preset.thumbnail } : {}),
    lockedVersion,
    lockedAt: Date.now(),
    storageVersion,
  };
}

function lockedSnapshotToPreset(
  basePreset: CharacterPreset,
  lockedSnap: CharacterLockedSnapshot,
  glbSource: StoredGlbHairRecord | null,
  extraSources?: {
    clothingRecord?: ModularBinaryAsset | null;
    accessoryRecord?: StoredGlbAccessoryRecord | null;
  }
): CharacterPreset {
  const hasGlb = Boolean(lockedSnap.externalConfig.enabled && lockedSnap.externalConfig.activeId);
  const resolvedGlb: StoredGlbHairRecord | null =
    hasGlb && glbSource && glbSource.buffer.byteLength > 0 && isValidGltfOrGlbBuffer(glbSource.buffer, glbSource.fileName)
      ? {
          ...glbSource,
          buffer: glbSource.buffer.slice(0),
          config: sanitizeExternalHairConfig({
            ...lockedSnap.externalConfig,
            enabled: true,
            activeId: glbSource.id,
            fileName: glbSource.fileName,
          }),
        }
      : null;

  const snapCloth = extraSources?.clothingRecord ?? basePreset.clothingRecord ?? null;
  const resolvedCloth: ModularBinaryAsset | null =
    isCustomClothingId(lockedSnap.outfitStyle) &&
    snapCloth &&
    snapCloth.buffer.byteLength > 0 &&
    isValidGltfOrGlbBuffer(snapCloth.buffer, snapCloth.fileName)
      ? {
          ...snapCloth,
          buffer: snapCloth.buffer.slice(0),
        }
      : null;

  const snapAccCfg = lockedSnap.externalAccessoryConfig
    ? sanitizeExternalAccessoryConfig(lockedSnap.externalAccessoryConfig)
    : { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG };
  const hasAccGlb = Boolean(snapAccCfg.enabled && snapAccCfg.activeId);
  const accSrc = extraSources?.accessoryRecord ?? basePreset.accessoryRecord ?? null;
  const resolvedAcc: StoredGlbAccessoryRecord | null =
    hasAccGlb && accSrc && accSrc.buffer.byteLength > 0 && isValidGltfOrGlbBuffer(accSrc.buffer, accSrc.fileName)
      ? {
          ...accSrc,
          buffer: accSrc.buffer.slice(0),
          config: sanitizeExternalAccessoryConfig({
            ...snapAccCfg,
            enabled: true,
            activeId: accSrc.id,
            fileName: accSrc.fileName,
          }),
        }
      : null;

  return {
    ...basePreset,
    name: lockedSnap.name || basePreset.name,
    characterType: inferCharacterType(lockedSnap.characterType, lockedSnap.bodyProfile),
    lockedVersion: lockedSnap.lockedVersion,
    lastLockedSnapshot: lockedSnap,
    thumbnail: lockedSnap.thumbnail ?? basePreset.thumbnail,
    updatedAt: Date.now(),
    head: sanitizeHeadConfig({ ...lockedSnap.head }),
    accessories: sanitizeAccessoryConfig({ ...lockedSnap.accessories }),
    externalAccessoryConfig: resolvedAcc
      ? sanitizeExternalAccessoryConfig({
          ...snapAccCfg,
          enabled: true,
          activeId: resolvedAcc.id,
          fileName: resolvedAcc.fileName,
        })
      : snapAccCfg,
    accessoryRecord: resolvedAcc,
    faceStyle: sanitizeFaceStyle(lockedSnap.faceStyle),
    eyeConfig: sanitizeEyeCustomConfig({ ...lockedSnap.eyeConfig }),
    gaze: { ...lockedSnap.gaze },
    autoBlink: lockedSnap.autoBlink,
    expression: lockedSnap.expression,
    expressionIntensity:
      typeof lockedSnap.expressionIntensity === 'number' && Number.isFinite(lockedSnap.expressionIntensity)
        ? Math.max(0, Math.min(1, lockedSnap.expressionIntensity))
        : 1,
    skinColor: sanitizeSkinColor(lockedSnap.skinColor, DEFAULT_SKIN_COLOR),
    outfitStyle: sanitizeOutfitId(lockedSnap.outfitStyle),
    outfitFitting: sanitizeOutfitFitting(lockedSnap.outfitFitting),
    ...(lockedSnap.outfitFittingMap
      ? { outfitFittingMap: sanitizeOutfitFittingMap(lockedSnap.outfitFittingMap) }
      : {}),
    ...(lockedSnap.customOutfitFitMap
      ? { customOutfitFitMap: sanitizeCustomClothingFitMap(lockedSnap.customOutfitFitMap) }
      : {}),
    clothingRecord: resolvedCloth,
    bodyProfile: sanitizeBodyProfile(lockedSnap.bodyProfile),
    bodyScale: sanitizeBodyScale(lockedSnap.bodyScale),
    externalConfig: resolvedGlb
      ? sanitizeExternalHairConfig({
          ...lockedSnap.externalConfig,
          enabled: true,
          activeId: resolvedGlb.id,
          fileName: resolvedGlb.fileName,
        })
      : sanitizeExternalHairConfig(lockedSnap.externalConfig),
    glbRecord: resolvedGlb,
    motionMode: lockedSnap.motionMode,
    outlineOn: lockedSnap.outlineOn,
    showReference: lockedSnap.showReference,
    camera: {
      pos: [...lockedSnap.camera.pos],
      target: [...lockedSnap.camera.target],
      activeView: lockedSnap.camera.activeView,
    },
  };
}

function buildPresetFromSnapshot(
  id: string,
  name: string,
  locked: boolean,
  snap: StudioSessionSnapshot,
  glbSource: StoredGlbHairRecord | null,
  extra?: {
    characterType?: CharacterTypeId;
    thumbnail?: string;
    isPermanentSource?: boolean;
    assetIntegrity?: CharacterAssetIntegrity;
    createdAt?: number;
    lockedVersion?: number;
    storageVersion?: number;
    lastLockedSnapshot?: CharacterLockedSnapshot | null;
    glbAssetUrl?: string | null;
    clothingRecord?: ModularBinaryAsset | null;
    clothingGlbAssetUrl?: string | null;
    accessoryRecord?: StoredGlbAccessoryRecord | null;
    accessoryGlbAssetUrl?: string | null;
  }
): CharacterPreset {
  const hasGlb = Boolean(snap.externalConfig.enabled && snap.externalConfig.activeId);
  const clonedGlb: StoredGlbHairRecord | null =
    hasGlb && glbSource && glbSource.buffer.byteLength > 0 && isValidGltfOrGlbBuffer(glbSource.buffer, glbSource.fileName)
      ? {
          ...glbSource,
          buffer: glbSource.buffer.slice(0),
          config: sanitizeExternalHairConfig({
            ...snap.externalConfig,
            enabled: true,
            activeId: glbSource.id,
            fileName: glbSource.fileName,
          }),
        }
      : null;

  const snapExtAcc = sanitizeExternalAccessoryConfig(snap.externalAccessoryConfig);
  const hasAccGlb = Boolean(snapExtAcc.enabled && snapExtAcc.activeId);
  const clonedAcc: StoredGlbAccessoryRecord | null =
    hasAccGlb &&
    extra?.accessoryRecord &&
    extra.accessoryRecord.buffer.byteLength > 0 &&
    isValidGltfOrGlbBuffer(extra.accessoryRecord.buffer, extra.accessoryRecord.fileName)
      ? {
          ...extra.accessoryRecord,
          buffer: extra.accessoryRecord.buffer.slice(0),
          config: sanitizeExternalAccessoryConfig({
            ...snapExtAcc,
            enabled: true,
            activeId: extra.accessoryRecord.id,
            fileName: extra.accessoryRecord.fileName,
          }),
        }
      : null;

  const safeOutfit = sanitizeOutfitId(snap.outfitStyle);
  const clonedCloth: ModularBinaryAsset | null =
    isCustomClothingId(safeOutfit) &&
    extra?.clothingRecord &&
    extra.clothingRecord.buffer.byteLength > 0 &&
    isValidGltfOrGlbBuffer(extra.clothingRecord.buffer, extra.clothingRecord.fileName)
      ? {
          ...extra.clothingRecord,
          buffer: extra.clothingRecord.buffer.slice(0),
        }
      : null;

  const bodyProfile = sanitizeBodyProfile(snap.bodyProfile);
  const resolvedType = inferCharacterType(extra?.characterType ?? snap.characterType, bodyProfile);
  const now = Date.now();
  const lockedVersion = extra?.lockedVersion ?? (locked ? 1 : 0);
  const storageVersion = extra?.storageVersion ?? 1;

  const verifiedPerm = Boolean(
    extra?.isPermanentSource && extra?.assetIntegrity?.verified !== false
  );

  const preset: CharacterPreset = {
    id,
    name,
    characterType: resolvedType,
    locked,
    lockedVersion,
    storageVersion,
    ...(extra?.glbAssetUrl && !extra.glbAssetUrl.startsWith('blob:')
      ? { glbAssetUrl: extra.glbAssetUrl }
      : {}),
    ...(extra?.clothingGlbAssetUrl && !extra.clothingGlbAssetUrl.startsWith('blob:')
      ? { clothingGlbAssetUrl: extra.clothingGlbAssetUrl }
      : {}),
    ...(extra?.accessoryGlbAssetUrl && !extra.accessoryGlbAssetUrl.startsWith('blob:')
      ? { accessoryGlbAssetUrl: extra.accessoryGlbAssetUrl }
      : {}),
    ...(verifiedPerm ? { isPermanentSource: true } : {}),
    ...(extra?.assetIntegrity ? { assetIntegrity: extra.assetIntegrity } : {}),
    ...(extra?.thumbnail ? { thumbnail: extra.thumbnail } : {}),
    createdAt: extra?.createdAt ?? now,
    schemaVersion: STANDARD_PRESET_SCHEMA_VERSION,
    updatedAt: now,
    head: sanitizeHeadConfig({ ...snap.head }),
    accessories: sanitizeAccessoryConfig({ ...snap.accessories }),
    externalAccessoryConfig: clonedAcc
      ? sanitizeExternalAccessoryConfig({
          ...snapExtAcc,
          enabled: true,
          activeId: clonedAcc.id,
          fileName: clonedAcc.fileName,
        })
      : hasAccGlb
      ? snapExtAcc
      : { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG },
    accessoryRecord: clonedAcc,
    faceStyle: sanitizeFaceStyle(snap.faceStyle),
    eyeConfig: sanitizeEyeCustomConfig({ ...snap.eyeConfig }),
    gaze: { ...snap.gaze },
    autoBlink: snap.autoBlink,
    expression: snap.expression,
    expressionIntensity:
      typeof snap.expressionIntensity === 'number' && Number.isFinite(snap.expressionIntensity)
        ? Math.max(0, Math.min(1, snap.expressionIntensity))
        : 1,
    skinColor: sanitizeSkinColor(snap.skinColor, DEFAULT_SKIN_COLOR),
    outfitStyle: safeOutfit,
    outfitFitting: sanitizeOutfitFitting(snap.outfitFitting),
    outfitFittingMap: sanitizeOutfitFittingMap(snap.outfitFittingMap),
    customOutfitFitMap: sanitizeCustomClothingFitMap(snap.customOutfitFitMap),
    clothingRecord: clonedCloth,
    bodyProfile,
    bodyScale: sanitizeBodyScale(snap.bodyScale),
    externalConfig: clonedGlb
      ? sanitizeExternalHairConfig({
          ...snap.externalConfig,
          enabled: true,
          activeId: clonedGlb.id,
          fileName: clonedGlb.fileName,
        })
      : hasGlb
      ? sanitizeExternalHairConfig({
          ...snap.externalConfig,
          enabled: true,
        })
      : { ...DEFAULT_EXTERNAL_HAIR_CONFIG },
    glbRecord: clonedGlb,
    motionMode: snap.motionMode,
    outlineOn: snap.outlineOn,
    showReference: snap.showReference,
    camera: {
      pos: [...snap.camera.pos],
      target: [...snap.camera.target],
      activeView: snap.camera.activeView,
    },
  };

  if (extra?.lastLockedSnapshot !== undefined) {
    preset.lastLockedSnapshot = extra.lastLockedSnapshot;
  } else if (locked) {
    preset.lastLockedSnapshot = createLockedSnapshotFromPreset(
      preset,
      lockedVersion || 1,
      storageVersion
    );
  }

  return preset;
}

function presetToSessionSnapshot(
  preset: CharacterPreset,
  base: StudioSessionSnapshot
): StudioSessionSnapshot {
  const cloned = clonePresetData(preset);
  return {
    ...base,
    updatedAt: preset.updatedAt ?? base.updatedAt,
    head: cloned.head,
    accessories: cloned.accessories,
    externalAccessoryConfig: cloned.externalAccessoryConfig
      ? sanitizeExternalAccessoryConfig(cloned.externalAccessoryConfig)
      : { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG },
    faceStyle: cloned.faceStyle,
    eyeConfig: cloned.eyeConfig,
    gaze: cloned.gaze,
    autoBlink: cloned.autoBlink,
    expression: cloned.expression,
    expressionIntensity: cloned.expressionIntensity,
    skinColor: cloned.skinColor,
    outfitStyle: cloned.outfitStyle,
    outfitFitting: cloned.outfitFitting,
    outfitFittingMap: cloned.outfitFittingMap,
    customOutfitFitMap: cloned.customOutfitFitMap,
    bodyProfile: cloned.bodyProfile,
    characterType: cloned.characterType,
    bodyScale: cloned.bodyScale,
    externalConfig: cloned.externalConfig
      ? sanitizeExternalHairConfig(cloned.externalConfig)
      : { ...DEFAULT_EXTERNAL_HAIR_CONFIG },
    motionMode: cloned.motionMode,
    outlineOn: cloned.outlineOn,
    showReference: cloned.showReference,
    editingImportedId: null,
    activePresetId: preset.id,
    camera: {
      pos: [...cloned.camera.pos],
      target: [...cloned.camera.target],
      activeView: cloned.camera.activeView,
    },
  };
}

function clonePresetData(p: CharacterPreset): {
  head: HeadConfig;
  accessories: AccessoryConfig;
  externalAccessoryConfig: ExternalAccessoryConfig;
  accessoryRecord: StoredGlbAccessoryRecord | null;
  faceStyle: FaceStyleId;
  eyeConfig: EyeCustomConfig;
  gaze: { x: number; y: number };
  autoBlink: boolean;
  expression: ExpressionKey;
  expressionIntensity: number;
  skinColor: string;
  outfitStyle: string;
  outfitFitting: OutfitFittingConfig;
  outfitFittingMap: Record<string, OutfitFittingConfig>;
  customOutfitFitMap: Record<string, CustomClothingFitConfig>;
  clothingRecord: ModularBinaryAsset | null;
  bodyProfile: BodyProfileId;
  characterType: CharacterTypeId;
  bodyScale: BodyScaleVec;
  externalConfig?: ExternalHairConfig;
  glbRecord: StoredGlbHairRecord | null;
  motionMode: MotionTestMode;
  outlineOn: boolean;
  showReference: boolean;
  camera: {
    pos: [number, number, number];
    target: [number, number, number];
    activeView: ViewKey | null;
  };
} {
  const bodyProfile = sanitizeBodyProfile(p.bodyProfile);
  return {
    head: sanitizeHeadConfig({ ...p.head }),
    accessories: sanitizeAccessoryConfig({ ...p.accessories }),
    externalAccessoryConfig: sanitizeExternalAccessoryConfig(p.externalAccessoryConfig),
    accessoryRecord: p.accessoryRecord
      ? {
          ...p.accessoryRecord,
          buffer: p.accessoryRecord.buffer.slice(0),
          config: sanitizeExternalAccessoryConfig({ ...p.accessoryRecord.config }),
        }
      : null,
    faceStyle: sanitizeFaceStyle(p.faceStyle),
    eyeConfig: sanitizeEyeCustomConfig(p.eyeConfig),
    gaze: p.gaze ? { ...p.gaze } : { x: 0, y: 0 },
    autoBlink: typeof p.autoBlink === 'boolean' ? p.autoBlink : true,
    expression: p.expression ?? 'netral',
    expressionIntensity:
      typeof p.expressionIntensity === 'number' && Number.isFinite(p.expressionIntensity)
        ? Math.max(0, Math.min(1, p.expressionIntensity))
        : 1,
    skinColor: sanitizeSkinColor(p.skinColor, DEFAULT_SKIN_COLOR),
    outfitStyle: p.outfitStyle ?? 'lumi_pastel_default',
    outfitFitting: sanitizeOutfitFitting(p.outfitFitting),
    outfitFittingMap: sanitizeOutfitFittingMap(p.outfitFittingMap),
    customOutfitFitMap: sanitizeCustomClothingFitMap(p.customOutfitFitMap),
    clothingRecord: p.clothingRecord
      ? {
          ...p.clothingRecord,
          buffer: p.clothingRecord.buffer.slice(0),
        }
      : null,
    bodyProfile,
    characterType: inferCharacterType(p.characterType, bodyProfile),
    bodyScale: sanitizeBodyScale(p.bodyScale),
    ...(p.externalConfig
      ? { externalConfig: sanitizeExternalHairConfig({ ...p.externalConfig }) }
      : {}),
    glbRecord: p.glbRecord
      ? {
          ...p.glbRecord,
          buffer: p.glbRecord.buffer.slice(0),
          config: sanitizeExternalHairConfig({ ...p.glbRecord.config }),
        }
      : null,
    motionMode: p.motionMode ?? 'idle',
    outlineOn: Boolean(p.outlineOn),
    showReference: Boolean(p.showReference),
    camera: p.camera
      ? {
          pos: [...p.camera.pos],
          target: [...p.camera.target],
          activeView: p.camera.activeView,
        }
      : {
          pos: [...DEFAULT_CAMERA_SESSION.pos],
          target: [...DEFAULT_CAMERA_SESSION.target],
          activeView: DEFAULT_CAMERA_SESSION.activeView,
        },
  };
}

function computeCameraHudMetrics(
  pos: [number, number, number],
  target: [number, number, number]
): { azimuthDeg: number; distance: number } {
  const dx = pos[0] - target[0];
  const dy = pos[1] - target[1];
  const dz = pos[2] - target[2];
  const distance = Number(Math.hypot(dx, dy, dz).toFixed(2));
  let az = (Math.atan2(dx, dz) * 180) / Math.PI;
  if (az < 0) az += 360;
  return { azimuthDeg: Math.round(az), distance };
}

function loadLocalCustomPresets(): CharacterPreset[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    window.localStorage.removeItem(LEGACY_PRESETS_STORAGE_KEY);
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    const deletedIds = getDeletedCharacterIdsSync();
    const custom: CharacterPreset[] = [];
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (
            item &&
            typeof item.id === 'string' &&
            item.id !== STANDARD_MAIN_PRESET_ID &&
            !deletedIds.has(item.id)
          ) {
            const bodyProfile = sanitizeBodyProfile(item.bodyProfile);
            const lastLockedSnapshot = sanitizeLockedSnapshot(item.lastLockedSnapshot);
            const rawIntegrity =
              item.assetIntegrity && typeof item.assetIntegrity === 'object'
                ? (item.assetIntegrity as CharacterAssetIntegrity)
                : undefined;
            const verifiedPerm = Boolean(
              item.isPermanentSource && rawIntegrity?.verified === true
            );
            custom.push({
              id: item.id,
              name: String(item.name || 'Karakter'),
              characterType: inferCharacterType(item.characterType, bodyProfile),
              locked: typeof item.locked === 'boolean' ? item.locked : false,
              ...(typeof item.lockedVersion === 'number' ? { lockedVersion: item.lockedVersion } : {}),
              ...(typeof item.storageVersion === 'number' ? { storageVersion: item.storageVersion } : {}),
              ...(lastLockedSnapshot ? { lastLockedSnapshot } : {}),
              ...(typeof item.glbAssetUrl === 'string' && !item.glbAssetUrl.startsWith('blob:')
                ? { glbAssetUrl: item.glbAssetUrl }
                : {}),
              ...(typeof item.clothingGlbAssetUrl === 'string' &&
              !item.clothingGlbAssetUrl.startsWith('blob:')
                ? { clothingGlbAssetUrl: item.clothingGlbAssetUrl }
                : {}),
              ...(typeof item.accessoryGlbAssetUrl === 'string' &&
              !item.accessoryGlbAssetUrl.startsWith('blob:')
                ? { accessoryGlbAssetUrl: item.accessoryGlbAssetUrl }
                : {}),
              ...(verifiedPerm ? { isPermanentSource: true } : {}),
              ...(rawIntegrity ? { assetIntegrity: rawIntegrity } : {}),
              ...(typeof item.thumbnail === 'string' && !item.thumbnail.startsWith('blob:')
                ? { thumbnail: item.thumbnail }
                : {}),
              ...(typeof item.createdAt === 'number' ? { createdAt: item.createdAt } : {}),
              ...(typeof item.updatedAt === 'number' ? { updatedAt: item.updatedAt } : {}),
              head: sanitizeHeadConfig(item.head),
              accessories: sanitizeAccessoryConfig(item.accessories),
              ...(item.externalAccessoryConfig
                ? {
                    externalAccessoryConfig: sanitizeExternalAccessoryConfig(
                      item.externalAccessoryConfig
                    ),
                  }
                : {}),
              faceStyle: sanitizeFaceStyle(item.faceStyle),
              eyeConfig: sanitizeEyeCustomConfig(item.eyeConfig),
              ...(item.gaze ? { gaze: item.gaze } : {}),
              ...(typeof item.autoBlink === 'boolean' ? { autoBlink: item.autoBlink } : {}),
              ...(item.expression ? { expression: item.expression } : {}),
              ...(typeof item.expressionIntensity === 'number' && Number.isFinite(item.expressionIntensity)
                ? { expressionIntensity: Math.max(0, Math.min(1, item.expressionIntensity)) }
                : {}),
              ...(item.skinColor ? { skinColor: sanitizeSkinColor(item.skinColor, DEFAULT_SKIN_COLOR) } : {}),
              ...(item.outfitStyle ? { outfitStyle: item.outfitStyle } : {}),
              ...(item.outfitFitting ? { outfitFitting: sanitizeOutfitFitting(item.outfitFitting) } : {}),
              ...(item.outfitFittingMap && typeof item.outfitFittingMap === 'object'
                ? { outfitFittingMap: sanitizeOutfitFittingMap(item.outfitFittingMap) }
                : {}),
              ...(item.customOutfitFitMap && typeof item.customOutfitFitMap === 'object'
                ? { customOutfitFitMap: sanitizeCustomClothingFitMap(item.customOutfitFitMap) }
                : {}),
              bodyProfile,
              ...(item.bodyScale ? { bodyScale: sanitizeBodyScale(item.bodyScale) } : {}),
              ...(item.externalConfig
                ? { externalConfig: sanitizeExternalHairConfig(item.externalConfig) }
                : {}),
              ...(item.motionMode ? { motionMode: item.motionMode } : {}),
              ...(typeof item.outlineOn === 'boolean' ? { outlineOn: item.outlineOn } : {}),
              ...(typeof item.showReference === 'boolean'
                ? { showReference: item.showReference }
                : {}),
              ...(item.camera ? { camera: item.camera } : {}),
            });
          }
        }
      }
    }
    return custom;
  } catch {
    return [];
  }
}

function loadSavedPresets(): CharacterPreset[] {
  return [DEFAULT_STANDARD_PRESET, ...loadLocalCustomPresets()];
}

function persistCustomPresetsLocal(allPresets: CharacterPreset[]) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const deletedIds = getDeletedCharacterIdsSync();
    const customOnly = allPresets
      .filter((p) => p.id !== STANDARD_MAIN_PRESET_ID && !deletedIds.has(p.id))
      .map(
        ({
          glbRecord: _omitHairBin,
          clothingRecord: _omitClothBin,
          accessoryRecord: _omitAccBin,
          ...rest
        }) => ({ ...rest, locked: Boolean(rest.locked) })
      );
    try {
      window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(customOnly));
    } catch {
      const compact = customOnly.map(({ thumbnail: _omitThumb, lastLockedSnapshot, ...rest }) => ({
        ...rest,
        ...(lastLockedSnapshot
          ? { lastLockedSnapshot: { ...lastLockedSnapshot, thumbnail: undefined } }
          : {}),
      }));
      window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(compact));
    }
  } catch {
    // ignore storage quota errors; IndexedDB remains primary persistence
  }
}

function resizeDataUrlThumbnail(dataUrl: string, size = 240): Promise<string> {
  return new Promise((resolve) => {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      resolve('');
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = Math.max(0, Math.floor((img.width - side) * 0.5));
        const sy = Math.max(0, Math.floor((img.height - side) * 0.28));
        ctx.fillStyle = '#f1f3f8';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

type ViewKey = StudioViewKey;

const MOTION_MODES: Array<{ key: MotionTestMode; label: string }> = [
  { key: 'idle', label: 'Diam' },
  { key: 'turn_head', label: 'Menoleh' },
  { key: 'walk', label: 'Jalan' },
  { key: 'run', label: 'Lari' },
  { key: 'jump', label: 'Lompat' },
];

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export default function App() {
  const viewportRef = useRef<LumiViewportHandle | null>(null);
  const [sessionRestored, setSessionRestored] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const [head, setHead] = useState<HeadConfig>(() => ({ ...BUNDLED_PERMANENT_CHARACTER.head }));
  const [accessories, setAccessories] = useState<AccessoryConfig>(() => ({
    ...BUNDLED_PERMANENT_CHARACTER.accessories,
  }));
  const [faceStyle, setFaceStyle] = useState<FaceStyleId>(
    BUNDLED_PERMANENT_CHARACTER.faceStyle ?? DEFAULT_FACE_STYLE
  );
  const [eyeConfig, setEyeConfig] = useState<EyeCustomConfig>(() => ({
    ...BUNDLED_PERMANENT_CHARACTER.eyeConfig,
  }));
  const [gaze, setGaze] = useState<{ x: number; y: number }>(() => ({
    ...BUNDLED_PERMANENT_CHARACTER.gaze,
  }));
  const [autoBlink, setAutoBlink] = useState(BUNDLED_PERMANENT_CHARACTER.autoBlink);
  const [skinColor, setSkinColor] = useState(BUNDLED_PERMANENT_CHARACTER.skinColor);
  const [outfitStyle, setOutfitStyle] = useState<OutfitId>(() =>
    sanitizeOutfitId(BUNDLED_PERMANENT_CHARACTER.outfitStyle)
  );
  const [outfitFitting, setOutfitFitting] = useState<OutfitFittingConfig>(() => ({
    ...BUNDLED_PERMANENT_CHARACTER.outfitFitting,
  }));
  const [outfitFittingMap, setOutfitFittingMap] = useState<Record<string, OutfitFittingConfig>>({});
  const outfitFittingMapRef = useRef(outfitFittingMap);
  outfitFittingMapRef.current = outfitFittingMap;
  const [customOutfitFitMap, setCustomOutfitFitMap] = useState<Record<string, CustomClothingFitConfig>>({});
  const customOutfitFitMapRef = useRef(customOutfitFitMap);
  customOutfitFitMapRef.current = customOutfitFitMap;
  const [externalClothingAsset, setExternalClothingAsset] =
    useState<LoadedExternalClothingAsset | null>(null);
  const externalClothingAssetRef = useRef(externalClothingAsset);
  externalClothingAssetRef.current = externalClothingAsset;
  const [clothingLoading, setClothingLoading] = useState(false);
  const [clothingError, setClothingError] = useState<string | null>(null);
  const [clothingNotice, setClothingNotice] = useState<string | null>(null);
  const clothingAssetCacheRef = useRef<Map<string, LoadedExternalClothingAsset>>(new Map());
  // P2.2.0 Advanced Clothing & Accessories Library V2 State (persisted draft + permanent library sync)
  const [outfitComposition, setOutfitComposition] = useState<ActiveOutfitComposition>(() => {
    try {
      const raw = window.localStorage.getItem('kiboverse_p220_composition_v1');
      if (raw) return sanitizeComposition(JSON.parse(raw), sanitizeOutfitId(BUNDLED_PERMANENT_CHARACTER.outfitStyle));
    } catch {
      // ignore
    }
    return createEmptyComposition(sanitizeOutfitId(BUNDLED_PERMANENT_CHARACTER.outfitStyle));
  });
  const outfitCompositionRef = useRef(outfitComposition);
  outfitCompositionRef.current = outfitComposition;
  const compositionHistoryRef = useRef<ActiveOutfitComposition[]>([]);
  const [canUndoComposition, setCanUndoComposition] = useState(false);
  const smartMixSeedRef = useRef(1);
  const [smartFitV2Map, setSmartFitV2Map] = useState<Record<string, SmartFitV2Config>>(() => {
    try {
      const raw = window.localStorage.getItem('kiboverse_p220_smartfit_v2');
      if (raw) return sanitizeSmartFitV2Map(JSON.parse(raw));
    } catch {
      // ignore
    }
    return {};
  });
  const smartFitV2MapRef = useRef(smartFitV2Map);
  smartFitV2MapRef.current = smartFitV2Map;
  const [favoriteClothingIds, setFavoriteClothingIds] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem('kiboverse_p220_favorites_v1');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr.filter((v): v is string => typeof v === 'string'));
      }
    } catch {
      // ignore
    }
    return new Set();
  });
  const [clothingV2Busy, setClothingV2Busy] = useState(false);
  const [clothingV2Notice, setClothingV2Notice] = useState<string | null>(null);
  const [clothingV2Error, setClothingV2Error] = useState<string | null>(null);
  const [bodyProfile, setBodyProfile] = useState<BodyProfileId>(DEFAULT_BODY_PROFILE);
  const [characterType, setCharacterType] = useState<CharacterTypeId>(DEFAULT_CHARACTER_TYPE);
  const [bodyScale, setBodyScale] = useState<BodyScaleVec>(() => ({
    ...BUNDLED_PERMANENT_CHARACTER.bodyScale,
  }));

  const [externalConfig, setExternalConfig] = useState<ExternalHairConfig>(() => ({
    ...BUNDLED_PERMANENT_CHARACTER.externalConfig,
  }));
  const [externalAsset, setExternalAsset] = useState<LoadedExternalHairAsset | null>(null);
  const [storedHairs, setStoredHairs] = useState<StoredGlbHairRecord[]>([]);
  const [editingImportedId, setEditingImportedId] = useState<string | null>(null);
  const [importedSavedNotice, setImportedSavedNotice] = useState(false);
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalError, setExternalError] = useState<string | null>(null);
  const assetCacheRef = useRef<Map<string, LoadedExternalHairAsset>>(new Map());
  const bundledRecordsRef = useRef<StoredGlbHairRecord[]>([]);

  const [externalAccessoryConfig, setExternalAccessoryConfig] = useState<ExternalAccessoryConfig>(
    () => ({ ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG })
  );
  const externalAccessoryConfigRef = useRef(externalAccessoryConfig);
  externalAccessoryConfigRef.current = externalAccessoryConfig;
  const [externalAccessoryAsset, setExternalAccessoryAsset] =
    useState<LoadedExternalAccessoryAsset | null>(null);
  const externalAccessoryAssetRef = useRef(externalAccessoryAsset);
  externalAccessoryAssetRef.current = externalAccessoryAsset;
  const [storedAccessories, setStoredAccessories] = useState<StoredGlbAccessoryRecord[]>([]);
  const storedAccessoriesRef = useRef<StoredGlbAccessoryRecord[]>([]);
  storedAccessoriesRef.current = storedAccessories;
  const [editingImportedAccId, setEditingImportedAccId] = useState<string | null>(null);
  const [accImportedSavedNotice, setAccImportedSavedNotice] = useState(false);
  const [externalAccLoading, setExternalAccLoading] = useState(false);
  const [externalAccError, setExternalAccError] = useState<string | null>(null);
  const accAssetCacheRef = useRef<Map<string, LoadedExternalAccessoryAsset>>(new Map());

const MAIN_TAB_STORAGE_KEY = 'kiboverse_active_main_tab_v1';
const MAIN_STUDIO_TABS: Array<{ id: MainStudioTab; label: string }> = [
  { id: 'pemutar', label: 'Pemutar' },
  { id: 'storyboard', label: 'Storyboard' },
  { id: 'karakter', label: 'Karakter' },
  { id: 'sampul', label: 'Sampul' },
];

function loadInitialMainTab(): MainStudioTab {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'karakter';
    const raw = window.localStorage.getItem(MAIN_TAB_STORAGE_KEY);
    if (raw === 'pemutar' || raw === 'storyboard' || raw === 'karakter' || raw === 'sampul') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'karakter';
}

  const [presets, setPresets] = useState<CharacterPreset[]>(loadSavedPresets);
  const [activePresetId, setActivePresetId] = useState<string | null>(STANDARD_MAIN_PRESET_ID);
  const [mainTab, setMainTab] = useState<MainStudioTab>(loadInitialMainTab);
  const [episodes, setEpisodes] = useState<KiboverseEpisodeRecord[]>([]);
  const episodesRef = useRef<KiboverseEpisodeRecord[]>([]);
  episodesRef.current = episodes;
  const [activeEpisodeId, setActiveEpisodeId] = useState<string | null>(null);
  const activeEpisodeIdRef = useRef<string | null>(null);
  activeEpisodeIdRef.current = activeEpisodeId;
  const [episodeSaveState, setEpisodeSaveState] = useState<EpisodeSaveSyncState>('idle');
  const [episodeSaveError, setEpisodeSaveError] = useState<string | null>(null);
  const [episodeBusy, setEpisodeBusy] = useState(false);
  const [episodeNotice, setEpisodeNotice] = useState<string | null>(null);
  const [episodeError, setEpisodeError] = useState<string | null>(null);
  const [pendingEpisodeImport, setPendingEpisodeImport] = useState<PendingEpisodeImport | null>(null);
  const stopAllAudioRef = useRef<() => void>(() => {});
  const [pemutarSeekRequest, setPemutarSeekRequest] = useState<{
    seq: number;
    sec: number;
  } | null>(null);
  const registerStopAllAudio = useCallback((stopFn: () => void) => {
    stopAllAudioRef.current = stopFn;
  }, []);
  const [storyboardDraft, setStoryboardDraft] = useState<StoryboardDraftState>(
    () => ({ ...INITIAL_STORYBOARD_DRAFT })
  );
  const storyboardDraftRef = useRef<StoryboardDraftState>(storyboardDraft);
  storyboardDraftRef.current = storyboardDraft;
  const episodeDraftHydratedRef = useRef(false);
  const [coverDraft, setCoverDraft] = useState<CoverDraftState>(
    () => ({ ...INITIAL_COVER_DRAFT })
  );
  const activeEpisode = useMemo(
    () => episodes.find((e) => e.episodeId === activeEpisodeId) ?? null,
    [episodes, activeEpisodeId]
  );
  const activeEpisodeRef = useRef<KiboverseEpisodeRecord | null>(null);
  activeEpisodeRef.current = activeEpisode;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportMp4Open, setExportMp4Open] = useState(false);
  const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const exportMp4TriggerRef = useRef<HTMLButtonElement | null>(null);
  const [hairPanelOpen, setHairPanelOpen] = useState(false);
  const [customizerTab, setCustomizerTab] = useState<CustomizerTab>('face');
  const [appliedNotice, setAppliedNotice] = useState(false);
  const [characterSavedNotice, setCharacterSavedNotice] = useState(false);
  const [permanentSavingId, setPermanentSavingId] = useState<string | null>(null);
  const [independentSavedNotice, setIndependentSavedNotice] = useState(false);
  const [profileTransferNotice, setProfileTransferNotice] = useState<string | null>(null);
  const [profileTransferError, setProfileTransferError] = useState<string | null>(null);
  const [profileImporting, setProfileImporting] = useState(false);
  const [exportingPackage, setExportingPackage] = useState(false);

  const [filePersistenceSupported, setFilePersistenceSupported] = useState<boolean | null>(null);
  const [modularUserItems, setModularUserItems] = useState<ModularLibraryItem[]>([]);
  const modularUserItemsRef = useRef<ModularLibraryItem[]>([]);
  modularUserItemsRef.current = modularUserItems;
  const modularBinariesRef = useRef<Map<string, ModularBinaryAsset>>(new Map());
  const [modularBusy, setModularBusy] = useState(false);
  const [modularNotice, setModularNotice] = useState<string | null>(null);
  const [modularError, setModularError] = useState<string | null>(null);

  const initialCamHud = computeCameraHudMetrics(
    DEFAULT_CAMERA_SESSION.pos,
    DEFAULT_CAMERA_SESSION.target
  );
  const [ready, setReady] = useState(false);
  const [azimuthDeg, setAzimuthDeg] = useState(initialCamHud.azimuthDeg);
  const [distance, setDistance] = useState(initialCamHud.distance);
  const [activeView, setActiveView] = useState<ViewKey | null>(DEFAULT_CAMERA_SESSION.activeView);
  const [cameraPose, setCameraPose] = useState<{
    pos: [number, number, number];
    target: [number, number, number];
  }>({
    pos: [...DEFAULT_CAMERA_SESSION.pos],
    target: [...DEFAULT_CAMERA_SESSION.target],
  });
  const [expression, setExpression] = useState<ExpressionKey>(
    BUNDLED_PERMANENT_CHARACTER.expression
  );
  const [expressionIntensity, setExpressionIntensity] = useState<number>(1);
  const [motionMode, setMotionMode] = useState<MotionTestMode>(
    BUNDLED_PERMANENT_CHARACTER.motionMode
  );
  const [motionLibraryOpen, setMotionLibraryOpen] = useState(false);
  const [motionPreview, setMotionPreview] = useState<MotionPreviewConfig | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const isMountedRef = useRef(true);
  const canAutoSaveRef = useRef(false);
  const skipFirstEffectSaveRef = useRef(true);
  const idbSaveTimerRef = useRef(0);
  const glbConfigSyncTimerRef = useRef(0);
  const accConfigSyncTimerRef = useRef(0);
  const characterAutoSaveTimerRef = useRef(0);
  const pendingSessionDebounceRef = useRef(false);
  const pendingGlbDebounceRef = useRef(false);
  const pendingAccGlbDebounceRef = useRef(false);
  const pendingCharacterDebounceRef = useRef(false);
  const pendingIdbTxCountRef = useRef(0);
  const pendingDiskTxCountRef = useRef(0);
  const lastTxFailedRef = useRef(false);
  const lastSaveErrorRef = useRef<string | null>(null);
  const lastSavedSessionFingerprintRef = useRef<string>('');
  const lastSavedHairGlbFpRef = useRef<string>('');
  const lastSavedAccGlbFpRef = useRef<string>('');
  const lastSavedPresetFingerprintRef = useRef<Map<string, string>>(new Map());
  const autoSaveChainByCharRef = useRef<Map<string, Promise<void>>>(new Map());
  const latestSnapshotRef = useRef<StudioSessionSnapshot>(createDefaultStudioSession());
  const storedHairsRef = useRef<StoredGlbHairRecord[]>([]);
  storedHairsRef.current = storedHairs;
  const presetsRef = useRef<CharacterPreset[]>(presets);
  presetsRef.current = presets;
  const lastSelectedPresetIdRef = useRef<string | null>(STANDARD_MAIN_PRESET_ID);
  const lockBusyRef = useRef<Set<string>>(new Set());
  const deletingPresetIdsRef = useRef<Set<string>>(new Set());
  const deletedIdsRef = useRef<Set<string>>(getDeletedCharacterIdsSync());
  const applyRequestSeqRef = useRef(0);
  const thumbCaptureTimerRef = useRef(0);

  const allModularItems = useMemo<ModularLibraryItem[]>(() => {
    const out = new Map<string, ModularLibraryItem>();
    for (const cat of MODULAR_CATEGORIES) {
      const builtins = getBuiltinModularItemsForCategory(cat, {
        storedHairs,
        characterPresets: presets,
      });
      for (const b of builtins) {
        out.set(`${cat}::${b.id}`, b);
      }
    }
    for (const item of modularUserItems) {
      if (item.category === 'character') continue;
      if (item.category === 'hair' && item.assetRefs?.[0]) {
        const bin = modularBinariesRef.current.get(item.assetRefs[0]);
        if (bin) {
          out.set(`${item.category}::${item.id}`, item);
          continue;
        }
      }
      out.set(`${item.category}::${item.id}`, item);
    }
    return Array.from(out.values());
  }, [modularUserItems, presets, storedHairs]);

  const refreshSaveStatus = useCallback(() => {
    if (!isMountedRef.current) return;
    if (lastTxFailedRef.current) {
      setSaveStatus('error');
      setSaveError(lastSaveErrorRef.current || 'Gagal menyimpan perubahan.');
      return;
    }
    setSaveError(null);
    if (
      pendingSessionDebounceRef.current ||
      pendingGlbDebounceRef.current ||
      pendingAccGlbDebounceRef.current ||
      pendingCharacterDebounceRef.current ||
      pendingIdbTxCountRef.current > 0 ||
      pendingDiskTxCountRef.current > 0
    ) {
      setSaveStatus('saving');
    } else {
      setSaveStatus('saved');
    }
  }, []);

  const trackIdbWrite = useCallback(
    async <T,>(op: () => Promise<T>): Promise<T> => {
      lastTxFailedRef.current = false;
      lastSaveErrorRef.current = null;
      pendingIdbTxCountRef.current += 1;
      refreshSaveStatus();
      try {
        return await op();
      } catch (err) {
        lastTxFailedRef.current = true;
        lastSaveErrorRef.current =
          err instanceof Error ? err.message : 'Gagal menyimpan ke IndexedDB.';
        throw err;
      } finally {
        pendingIdbTxCountRef.current = Math.max(0, pendingIdbTxCountRef.current - 1);
        refreshSaveStatus();
      }
    },
    [refreshSaveStatus]
  );

  const trackDiskWrite = useCallback(
    async <T,>(op: () => Promise<T>): Promise<T> => {
      lastTxFailedRef.current = false;
      lastSaveErrorRef.current = null;
      pendingDiskTxCountRef.current += 1;
      refreshSaveStatus();
      try {
        return await op();
      } catch (err) {
        lastTxFailedRef.current = true;
        lastSaveErrorRef.current =
          err instanceof Error ? err.message : 'Gagal menyimpan ke file proyek.';
        throw err;
      } finally {
        pendingDiskTxCountRef.current = Math.max(0, pendingDiskTxCountRef.current - 1);
        refreshSaveStatus();
      }
    },
    [refreshSaveStatus]
  );

  const flushActiveGlbRecordNow = useCallback(
    (cfg: ExternalHairConfig, syncImmediately = false) => {
      if (!cfg.enabled || !cfg.activeId) return;
      window.clearTimeout(glbConfigSyncTimerRef.current);
      pendingGlbDebounceRef.current = false;
      const rec = storedHairsRef.current.find((r) => r.id === cfg.activeId);
      if (!rec) {
        refreshSaveStatus();
        return;
      }
      if (rec.id === BUNDLED_PERMANENT_CHARACTER.externalConfig.activeId) {
        refreshSaveStatus();
        return;
      }
      const updatedRecord: StoredGlbHairRecord = {
        ...rec,
        config: sanitizeExternalHairConfig({
          ...cfg,
          enabled: true,
          activeId: rec.id,
          fileName: rec.fileName,
        }),
        updatedAt: Date.now(),
      };
      storedHairsRef.current = storedHairsRef.current.map((r) =>
        r.id === rec.id ? updatedRecord : r
      );
      setStoredHairs(storedHairsRef.current);
      void trackIdbWrite(() =>
        syncImmediately ? flushStoredGlbHairSync(updatedRecord) : saveStoredGlbHair(updatedRecord)
      ).catch(() => {});
    },
    [refreshSaveStatus, trackIdbWrite]
  );

  const flushActiveAccessoryRecordNow = useCallback(
    (cfg: ExternalAccessoryConfig, syncImmediately = false) => {
      if (!cfg.enabled || !cfg.activeId) return;
      window.clearTimeout(accConfigSyncTimerRef.current);
      pendingAccGlbDebounceRef.current = false;
      const rec = storedAccessoriesRef.current.find((r) => r.id === cfg.activeId);
      if (!rec) {
        refreshSaveStatus();
        return;
      }
      const updatedRecord: StoredGlbAccessoryRecord = {
        ...rec,
        config: sanitizeExternalAccessoryConfig({
          ...cfg,
          enabled: true,
          activeId: rec.id,
          fileName: rec.fileName,
        }),
        updatedAt: Date.now(),
      };
      storedAccessoriesRef.current = storedAccessoriesRef.current.map((r) =>
        r.id === rec.id ? updatedRecord : r
      );
      setStoredAccessories(storedAccessoriesRef.current);
      void trackIdbWrite(() =>
        syncImmediately
          ? flushStoredGlbAccessorySync(updatedRecord)
          : saveStoredGlbAccessory(updatedRecord)
      ).catch(() => {});
    },
    [refreshSaveStatus, trackIdbWrite]
  );

  const pushAppearance = useCallback(
    (
      nextHead: HeadConfig,
      nextAcc: AccessoryConfig,
      nextExtCfg: ExternalHairConfig,
      nextExtAsset: LoadedExternalHairAsset | null,
      nextExtAcc?: {
        asset: LoadedExternalAccessoryAsset | null;
        config: ExternalAccessoryConfig;
      } | null
    ) => {
      const resolvedExtAcc =
        nextExtAcc !== undefined
          ? nextExtAcc
          : {
              asset: externalAccessoryAssetRef.current,
              config: externalAccessoryConfigRef.current,
            };
      viewportRef.current?.setAppearance(
        nextHead,
        nextAcc,
        {
          asset: nextExtAsset,
          config: nextExtCfg,
        },
        resolvedExtAcc
      );
    },
    []
  );

  const getOrLoadCachedAsset = useCallback(
    async (record: StoredGlbHairRecord): Promise<LoadedExternalHairAsset> => {
      const existing = assetCacheRef.current.get(record.id);
      if (existing) return existing;
      if (!isValidGltfOrGlbBuffer(record.buffer, record.fileName)) {
        throw new Error(`File GLB rambut "${record.fileName}" tidak valid atau corrupt.`);
      }
      const loaded = await loadExternalHairFromBuffer(record.buffer.slice(0), record.fileName);
      assetCacheRef.current.set(record.id, loaded);
      return loaded;
    },
    []
  );

  const getOrLoadCachedAccessoryAsset = useCallback(
    async (record: StoredGlbAccessoryRecord): Promise<LoadedExternalAccessoryAsset> => {
      const existing = accAssetCacheRef.current.get(record.id);
      if (existing) return existing;
      if (!isValidGltfOrGlbBuffer(record.buffer, record.fileName)) {
        throw new Error(`File GLB aksesori "${record.fileName}" tidak valid atau corrupt.`);
      }
      const loaded = await loadGltfAccessoryFromBuffer(record.buffer.slice(0), record.fileName);
      accAssetCacheRef.current.set(record.id, loaded);
      return loaded;
    },
    []
  );

  const resolveOrLoadClothingAsset = useCallback(
    async (
      outfitId: string,
      presetHint?: {
        characterId?: string;
        clothingRecord?: ModularBinaryAsset | null;
        clothingGlbAssetUrl?: string | null;
      }
    ): Promise<LoadedExternalClothingAsset | null> => {
      if (!isCustomClothingId(outfitId)) return null;
      if (
        presetHint?.clothingRecord &&
        presetHint.clothingRecord.buffer.byteLength > 0 &&
        isValidGltfOrGlbBuffer(presetHint.clothingRecord.buffer, presetHint.clothingRecord.fileName)
      ) {
        const charCacheKey = presetHint.characterId
          ? `${presetHint.characterId}::${outfitId}`
          : outfitId;
        const cached = clothingAssetCacheRef.current.get(charCacheKey);
        if (cached) return cached;
        const loaded = await loadExternalClothingFromBuffer(
          presetHint.clothingRecord.buffer.slice(0),
          presetHint.clothingRecord.fileName
        );
        clothingAssetCacheRef.current.set(charCacheKey, loaded);
        return loaded;
      }

      if (
        presetHint?.clothingGlbAssetUrl &&
        !presetHint.clothingGlbAssetUrl.startsWith('blob:')
      ) {
        const charCacheKey = presetHint.characterId
          ? `${presetHint.characterId}::${outfitId}`
          : `${outfitId}::${presetHint.clothingGlbAssetUrl}`;
        const cached = clothingAssetCacheRef.current.get(charCacheKey);
        if (cached) return cached;
        const fileName =
          presetHint.clothingGlbAssetUrl.split('/').pop() || `${outfitId}.glb`;
        const verified = await fetchVerifiedGlbBuffer(presetHint.clothingGlbAssetUrl, fileName);
        if (verified.ok) {
          const loaded = await loadExternalClothingFromBuffer(verified.buffer.slice(0), fileName);
          clothingAssetCacheRef.current.set(charCacheKey, loaded);
          return loaded;
        }
      }

      const cached = clothingAssetCacheRef.current.get(outfitId);
      if (cached) return cached;
      const modItem = modularUserItemsRef.current.find(
        (i) =>
          i.category === 'clothing' &&
          (i.id === outfitId || i.payload?.outfitStyle === outfitId)
      );
      if (!modItem) return null;
      const assetRef =
        modItem.assetRefs?.[0] ??
        (typeof modItem.payload?.clothingAssetId === 'string'
          ? modItem.payload.clothingAssetId
          : null);
      if (!assetRef) return null;
      let bin = modularBinariesRef.current.get(assetRef);
      if (!bin && modItem.assetUrlMap?.[assetRef]?.url) {
        const fileName = modItem.assetUrlMap[assetRef].fileName || `${outfitId}.glb`;
        const verified = await fetchVerifiedGlbBuffer(modItem.assetUrlMap[assetRef].url, fileName);
        if (verified.ok) {
          const resolvedBin: ModularBinaryAsset = {
            assetId: assetRef,
            fileName,
            mimeType: modItem.assetUrlMap[assetRef].mimeType || 'model/gltf-binary',
            buffer: verified.buffer,
          };
          bin = resolvedBin;
          modularBinariesRef.current.set(assetRef, resolvedBin);
        }
      }
      if (!bin || bin.buffer.byteLength === 0 || !isValidGltfOrGlbBuffer(bin.buffer, bin.fileName)) {
        return null;
      }
      const loaded = await loadExternalClothingFromBuffer(bin.buffer.slice(0), bin.fileName);
      clothingAssetCacheRef.current.set(outfitId, loaded);
      return loaded;
    },
    []
  );

  // Dispose all cached Three.js GLB assets on app unmount
  useEffect(() => {
    const cache = assetCacheRef.current;
    const clothCache = clothingAssetCacheRef.current;
    const accCache = accAssetCacheRef.current;
    return () => {
      cache.forEach((asset) => asset.dispose());
      cache.clear();
      clothCache.forEach((asset) => asset.dispose());
      clothCache.clear();
      accCache.forEach((asset) => asset.dispose());
      accCache.clear();
      void import('./studio/thumbnailRenderer').then((m) => m.disposeThumbnailRenderer());
    };
  }, []);

  // Restore last session, presets & GLB assets BEFORE mounting LumiViewport
  useEffect(() => {
    let cancelled = false;
    isMountedRef.current = true;

    (async () => {
      const [
        { snapshot, hasPersistedSession, hasExplicitBodyProfile },
        initialRecords,
        initialAccRecords,
        idbCustomPresets,
        storedStandardPreset,
        bundledResult,
        permanentSourceResult,
        hydratedModular,
      ] = await Promise.all([
        loadLastStudioSession(),
        listStoredGlbHairs(),
        listStoredGlbAccessories(),
        loadCustomPresetsFromIdb(),
        loadStandardMainPresetFromStorage(),
        loadBundledGlbHairRecords(),
        loadPermanentSourceCharacters(),
        hydrateAllModularLibraries(),
      ]);
      if (cancelled) return;

      const {
        characters: permanentSourceChars,
        standardLumiOverride,
        filePersistenceSupported: serverFileSupport,
        deletedCharacterIds: serverCharDeletedIds,
      } = permanentSourceResult;
      const mergedDeletedIds = await loadDeletedCharacterIds([
        ...serverCharDeletedIds,
        ...hydratedModular.deletedCharacterIds,
      ]);
      if (cancelled) return;
      deletedIdsRef.current = mergedDeletedIds;
      setFilePersistenceSupported(serverFileSupport);

      for (const [k, v] of hydratedModular.binaries.entries()) {
        modularBinariesRef.current.set(k, v);
      }
      const nextModularNonChar = hydratedModular.items.filter((i) => i.category !== 'character');
      modularUserItemsRef.current = nextModularNonChar;
      setModularUserItems(nextModularNonChar);

      // Purge any leftover legacy synthetic bundled hair record if present
      const hadLegacyBundled = initialRecords.some((r) => r.id === LEGACY_BUNDLED_HAIR_ID);
      let records = initialRecords.filter((r) => r.id !== LEGACY_BUNDLED_HAIR_ID);
      if (hadLegacyBundled) {
        void deleteStoredGlbHair(LEGACY_BUNDLED_HAIR_ID).catch(() => {});
      }

      // Restore any modular binary hair items that exist in source/IDB library
      const postModularHairs = await listStoredGlbHairs();
      if (cancelled) return;
      for (const hr of postModularHairs) {
        if (hr.id !== LEGACY_BUNDLED_HAIR_ID && !records.some((r) => r.id === hr.id)) {
          records.push(hr);
        }
      }

      let accRecords = [...initialAccRecords];
      for (const modItem of hydratedModular.items) {
        if (modItem.category !== 'accessory') continue;
        const rawCfg = modItem.payload?.externalAccessoryConfig as
          | Partial<ExternalAccessoryConfig>
          | undefined;
        if (!rawCfg || !rawCfg.enabled) continue;
        const ref = modItem.assetRefs?.[0];
        if (!ref) continue;
        const bin = hydratedModular.binaries.get(ref);
        if (!bin || !isValidGltfOrGlbBuffer(bin.buffer, bin.fileName)) continue;
        const accId = rawCfg.activeId || modItem.id;
        if (!accRecords.some((a) => a.id === accId)) {
          const accUrl = modItem.assetUrlMap?.[ref]?.url;
          const accRec: StoredGlbAccessoryRecord = {
            id: accId,
            name: modItem.name || cleanAccessoryDisplayName(bin.fileName),
            fileName: bin.fileName,
            mimeType: bin.mimeType,
            buffer: bin.buffer.slice(0),
            config: sanitizeExternalAccessoryConfig({
              ...rawCfg,
              enabled: true,
              activeId: accId,
              fileName: bin.fileName,
            }),
            thumbnail: modItem.thumbnail || '',
            assetUrl: accUrl && !accUrl.startsWith('blob:') ? accUrl : undefined,
            isPermanentSource: Boolean(modItem.isPermanentSource && accUrl),
            createdAt: modItem.createdAt,
            updatedAt: modItem.updatedAt,
          };
          accRecords.push(accRec);
          void saveStoredGlbAccessory(accRec).catch(() => {});
        }
      }

      const storedHadLegacy =
        storedStandardPreset?.externalConfig?.activeId === LEGACY_BUNDLED_HAIR_ID ||
        storedStandardPreset?.glbRecord?.id === LEGACY_BUNDLED_HAIR_ID;
      const validStoredStandard =
        storedStandardPreset && !storedHadLegacy ? storedStandardPreset : null;
      const standardExplicitlyUnlocked = validStoredStandard?.locked === false;
      const isStaleUntouchedLegacyStandard = Boolean(
        validStoredStandard &&
          validStoredStandard.locked === true &&
          (validStoredStandard.schemaVersion ?? 1) < STANDARD_PRESET_SCHEMA_VERSION &&
          (validStoredStandard.lockedVersion ?? 1) <= 1 &&
          isLegacySoftBoxyDefaultHead(validStoredStandard.head) &&
          (!validStoredStandard.lastLockedSnapshot ||
            isLegacySoftBoxyDefaultHead(validStoredStandard.lastLockedSnapshot.head))
      );
      const standardCustomizedAndLocked = Boolean(
        validStoredStandard &&
          validStoredStandard.locked === true &&
          !isStaleUntouchedLegacyStandard &&
          ((validStoredStandard.lockedVersion ?? 0) > 1 ||
            Boolean(validStoredStandard.lastLockedSnapshot))
      );
      const standardMatchesOriginalSource = isPresetMatchingOriginalLumi(validStoredStandard);
      const standardMatchesLegacySkinLumi = Boolean(
        validStoredStandard &&
          isLegacyDefaultSkinColor(validStoredStandard.skinColor) &&
          isPresetMatchingOriginalLumi({
            ...validStoredStandard,
            skinColor: BUNDLED_PERMANENT_CHARACTER.skinColor,
          })
      );
      const pollutedStoredStandard =
        validStoredStandard &&
        !standardExplicitlyUnlocked &&
        !standardCustomizedAndLocked &&
        !isStaleUntouchedLegacyStandard &&
        !standardMatchesOriginalSource &&
        !standardMatchesLegacySkinLumi
          ? validStoredStandard
          : null;

      const needsSourceStandardUpgrade =
        !validStoredStandard ||
        (!standardExplicitlyUnlocked &&
          !standardCustomizedAndLocked &&
          !standardMatchesOriginalSource) ||
        (validStoredStandard.schemaVersion ?? 1) < STANDARD_PRESET_SCHEMA_VERSION ||
        (!standardExplicitlyUnlocked &&
          !standardCustomizedAndLocked &&
          Boolean(bundledResult.defaultHairId) &&
          !validStoredStandard.externalConfig?.enabled);

      bundledRecordsRef.current = bundledResult.records;

      // Always keep authoritative bundled Lumi hair records clean from source assets
      if (bundledResult.records.length > 0) {
        const byId = new Map<string, StoredGlbHairRecord>();
        for (const rec of records) byId.set(rec.id, rec);
        for (const bundledRec of bundledResult.records) {
          const existing = byId.get(bundledRec.id);
          if (
            !existing ||
            bundledRec.id === BUNDLED_PERMANENT_CHARACTER.externalConfig.activeId ||
            bundledRec.id === KIBO_DEFAULT_HAIR_ASSET.id ||
            needsSourceStandardUpgrade
          ) {
            const hydratedBundled =
              !bundledRec.thumbnail && existing?.thumbnail
                ? { ...bundledRec, thumbnail: existing.thumbnail }
                : bundledRec;
            byId.set(bundledRec.id, hydratedBundled);
            void saveStoredGlbHair(hydratedBundled).catch(() => {});
          }
        }
        records = Array.from(byId.values());
      }

      // Preserve any GLB record trapped inside a polluted standard preset
      if (
        pollutedStoredStandard?.glbRecord &&
        pollutedStoredStandard.glbRecord.id !== BUNDLED_PERMANENT_CHARACTER.externalConfig.activeId &&
        !records.some((r) => r.id === pollutedStoredStandard.glbRecord!.id)
      ) {
        records = [...records, pollutedStoredStandard.glbRecord];
        void saveStoredGlbHair(pollutedStoredStandard.glbRecord).catch(() => {});
      }

      // Priority:
      // 1. Auto-Saved last session (hasPersistedSession === true)
      // 2. Polluted standard fallback if no session (so customized character isn't lost before extraction)
      // 3. Authoritative Lumi defaults
      const usedStandardFallback = Boolean(
        !hasPersistedSession && validStoredStandard && !isStaleUntouchedLegacyStandard
      );
      let baseSnapshot =
        usedStandardFallback && validStoredStandard
          ? presetToSessionSnapshot(validStoredStandard, snapshot)
          : snapshot;

      if (!hasPersistedSession && !usedStandardFallback && bundledResult.defaultHairId) {
        const bundledDefault = records.find((r) => r.id === bundledResult.defaultHairId);
        if (bundledDefault) {
          const sourceExtCfg =
            BUNDLED_PERMANENT_CHARACTER.externalConfig.enabled &&
            BUNDLED_PERMANENT_CHARACTER.externalConfig.activeId === bundledDefault.id
              ? BUNDLED_PERMANENT_CHARACTER.externalConfig
              : bundledDefault.config;
          baseSnapshot = {
            ...baseSnapshot,
            externalConfig: sanitizeExternalHairConfig({
              ...sourceExtCfg,
              enabled: true,
              activeId: bundledDefault.id,
              fileName: bundledDefault.fileName,
            }),
          };
        }
      }

      let restoredAsset: LoadedExternalHairAsset | null = null;
      let restoredExtCfg: ExternalHairConfig = baseSnapshot.externalConfig;
      let restoredAcc: AccessoryConfig = sanitizeAccessoryConfig(baseSnapshot.accessories);
      let activeGlbRecord: StoredGlbHairRecord | null = null;

      if (
        baseSnapshot.externalConfig.enabled &&
        baseSnapshot.externalConfig.activeId &&
        baseSnapshot.externalConfig.activeId !== LEGACY_BUNDLED_HAIR_ID
      ) {
        let target = records.find((r) => r.id === baseSnapshot.externalConfig.activeId);
        if (
          !target &&
          validStoredStandard?.glbRecord &&
          validStoredStandard.glbRecord.id === baseSnapshot.externalConfig.activeId
        ) {
          target = validStoredStandard.glbRecord;
          records = [...records, target];
          void saveStoredGlbHair(target).catch(() => {});
        }
        if (
          !target &&
          baseSnapshot.externalConfig.activeId === LUMI_DEFAULT_HAIR_ASSET.id
        ) {
          target = (await ensureLumiGlbRecord(records)) ?? undefined;
          if (cancelled) return;
          if (target) {
            records = [...records, target];
            void saveStoredGlbHair(target).catch(() => {});
          }
        }
        if (
          !target &&
          (baseSnapshot.externalConfig.activeId === KIBO_DEFAULT_HAIR_ASSET.id ||
            baseSnapshot.activePresetId === KIBO_PERMANENT_CHARACTER_ID)
        ) {
          target = (await ensureKiboGlbRecord(records)) ?? undefined;
          if (cancelled) return;
          if (target) {
            records = [...records, target];
            void saveStoredGlbHair(target).catch(() => {});
          }
        }
        if (target) {
          try {
            restoredAsset = await getOrLoadCachedAsset(target);
            if (cancelled) return;
            const sessionOwnsThisHair =
              baseSnapshot.externalConfig.enabled &&
              baseSnapshot.externalConfig.activeId === target.id;
            const preferRecordConfig =
              !sessionOwnsThisHair &&
              target.updatedAt > baseSnapshot.updatedAt &&
              target.config.activeId === target.id;
            restoredExtCfg = sanitizeExternalHairConfig({
              ...(preferRecordConfig ? target.config : baseSnapshot.externalConfig),
              enabled: true,
              activeId: target.id,
              fileName: target.fileName,
            });
            if (!target.thumbnail) {
              const generatedThumb = getExternalHairThumbnail(
                baseSnapshot.head,
                restoredAsset,
                restoredExtCfg
              );
              if (generatedThumb) {
                const targetId = target.id;
                const thumbUpdated = { ...target, thumbnail: generatedThumb };
                records = records.map((r) => (r.id === targetId ? thumbUpdated : r));
                target = thumbUpdated;
              }
            }
            activeGlbRecord = target;
          } catch {
            restoredAsset = null;
            restoredExtCfg =
              baseSnapshot.externalConfig.activeId === LUMI_DEFAULT_HAIR_ASSET.id ||
              baseSnapshot.externalConfig.activeId === KIBO_DEFAULT_HAIR_ASSET.id
                ? baseSnapshot.externalConfig
                : { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
          }
        } else {
          restoredExtCfg =
            baseSnapshot.externalConfig.activeId === LUMI_DEFAULT_HAIR_ASSET.id ||
            baseSnapshot.externalConfig.activeId === KIBO_DEFAULT_HAIR_ASSET.id
              ? baseSnapshot.externalConfig
              : { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
        }
      } else if (baseSnapshot.externalConfig.activeId === LEGACY_BUNDLED_HAIR_ID) {
        restoredExtCfg = { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
        restoredAcc = { ...DEFAULT_ACCESSORY_CONFIG };
      }

      // Register any GLB hair & accessory records bundled with permanent source characters
      if (permanentSourceChars.length > 0 || standardLumiOverride) {
        const allPerm = [
          ...(standardLumiOverride ? [standardLumiOverride] : []),
          ...permanentSourceChars,
        ];
        const byId = new Map<string, StoredGlbHairRecord>();
        for (const rec of records) byId.set(rec.id, rec);
        const accById = new Map<string, StoredGlbAccessoryRecord>();
        for (const rec of accRecords) accById.set(rec.id, rec);
        for (const permChar of allPerm) {
          if (permChar.glbRecord && !byId.has(permChar.glbRecord.id)) {
            byId.set(permChar.glbRecord.id, permChar.glbRecord);
            void saveStoredGlbHair(permChar.glbRecord).catch(() => {});
          }
          if (permChar.accessoryRecord && !accById.has(permChar.accessoryRecord.id)) {
            accById.set(permChar.accessoryRecord.id, permChar.accessoryRecord);
            void saveStoredGlbAccessory(permChar.accessoryRecord).catch(() => {});
          }
        }
        records = Array.from(byId.values());
        accRecords = Array.from(accById.values());
      }

      storedHairsRef.current = records;
      setStoredHairs(records);
      storedAccessoriesRef.current = accRecords;
      setStoredAccessories(accRecords);

      const validEditingId =
        baseSnapshot.editingImportedId &&
        records.some((r) => r.id === baseSnapshot.editingImportedId)
          ? baseSnapshot.editingImportedId
          : null;

      let needsSkinDefaultMigration = false;
      try {
        needsSkinDefaultMigration =
          typeof window !== 'undefined' &&
          Boolean(window.localStorage) &&
          window.localStorage.getItem(SKIN_DEFAULT_MIGRATION_KEY) !== '1';
      } catch {
        needsSkinDefaultMigration = false;
      }
      let migratedDefaultSkinOnBoot = false;
      const shouldMigrateSessionSkin =
        needsSkinDefaultMigration &&
        hasPersistedSession &&
        isLegacyDefaultSkinColor(baseSnapshot.skinColor);
      if (shouldMigrateSessionSkin) {
        migratedDefaultSkinOnBoot = true;
      }

      const baseRestored: StudioSessionSnapshot = {
        ...baseSnapshot,
        ...(shouldMigrateSessionSkin ? { skinColor: DEFAULT_SKIN_COLOR } : {}),
        accessories: restoredAcc,
        externalConfig: restoredExtCfg,
        editingImportedId: validEditingId,
      };

      // Resolve source-code bundled GLB asset for Lumi permanently
      let sourceDefaultGlb =
        bundledResult.records.find((r) => r.id === LUMI_DEFAULT_HAIR_ASSET.id) ??
        (bundledResult.defaultHairId
          ? bundledResult.records.find((r) => r.id === bundledResult.defaultHairId) ??
            records.find((r) => r.id === bundledResult.defaultHairId)
          : null) ??
        records.find((r) => r.id === LUMI_DEFAULT_HAIR_ASSET.id) ??
        null;
      if (!sourceDefaultGlb) {
        sourceDefaultGlb = await ensureLumiGlbRecord(records);
        if (cancelled) return;
        if (sourceDefaultGlb) {
          bundledRecordsRef.current = [
            ...bundledRecordsRef.current.filter((r) => r.id !== sourceDefaultGlb!.id),
            sourceDefaultGlb,
          ];
          if (!records.some((r) => r.id === sourceDefaultGlb!.id)) {
            records = [...records, sourceDefaultGlb];
            storedHairsRef.current = records;
            setStoredHairs(records);
          }
          void saveStoredGlbHair(sourceDefaultGlb).catch(() => {});
        }
      }

      // Construct Lumi standard preset: preserve saved edits & lock flag if user unlocked Lumi,
      // otherwise restore authoritative original Lumi source profile & assets cleanly.
      const sourceStdBase = createDefaultStudioSession();
      const sourceStdExt = sanitizeExternalHairConfig({
        ...BUNDLED_PERMANENT_CHARACTER.externalConfig,
        enabled: true,
        activeId: sourceDefaultGlb?.id ?? LUMI_DEFAULT_HAIR_ASSET.id,
        fileName: sourceDefaultGlb?.fileName ?? LUMI_DEFAULT_HAIR_ASSET.fileName,
      });
      const sourceStdSnap: StudioSessionSnapshot = {
        ...sourceStdBase,
        bodyProfile: DEFAULT_BODY_PROFILE,
        characterType: DEFAULT_CHARACTER_TYPE,
        outfitFitting: { ...BUNDLED_PERMANENT_CHARACTER.outfitFitting },
        externalConfig: sourceStdExt,
      };
      const verifiedLumiThumb =
        (standardMatchesOriginalSource || standardExplicitlyUnlocked || standardCustomizedAndLocked) &&
        validStoredStandard?.thumbnail
          ? validStoredStandard.thumbnail
          : '';
      const rawStandardResolved =
        standardLumiOverride &&
        (!validStoredStandard ||
          (standardLumiOverride.storageVersion ?? 0) > (validStoredStandard.storageVersion ?? 0) ||
          ((standardLumiOverride.storageVersion ?? 0) === (validStoredStandard.storageVersion ?? 0) &&
            (standardLumiOverride.updatedAt ?? 0) >= (validStoredStandard.updatedAt ?? 0)))
          ? {
              ...standardLumiOverride,
              id: STANDARD_MAIN_PRESET_ID,
              isPermanentSource: Boolean(
                standardLumiOverride.isPermanentSource &&
                  standardLumiOverride.assetIntegrity?.verified !== false
              ),
              glbRecord:
                standardLumiOverride.glbRecord ??
                validStoredStandard?.glbRecord ??
                sourceDefaultGlb,
              thumbnail:
                standardLumiOverride.thumbnail || validStoredStandard?.thumbnail || '',
            }
          : null;

      let resolvedStandardPreset: CharacterPreset =
        rawStandardResolved
          ? rawStandardResolved
          : (standardExplicitlyUnlocked || standardCustomizedAndLocked) && validStoredStandard
          ? {
              ...validStoredStandard,
              id: STANDARD_MAIN_PRESET_ID,
              locked: Boolean(validStoredStandard.locked),
              isPermanentSource: Boolean(
                standardLumiOverride
                  ? standardLumiOverride.isPermanentSource &&
                      standardLumiOverride.assetIntegrity?.verified !== false
                  : sourceDefaultGlb
              ),
              ...(standardLumiOverride?.assetIntegrity
                ? { assetIntegrity: standardLumiOverride.assetIntegrity }
                : sourceDefaultGlb
                ? { assetIntegrity: { verified: true } }
                : {}),
              glbRecord:
                validStoredStandard.glbRecord ??
                (validStoredStandard.externalConfig?.enabled &&
                validStoredStandard.externalConfig.activeId
                  ? records.find((r) => r.id === validStoredStandard.externalConfig?.activeId) ??
                    sourceDefaultGlb
                  : null),
            }
          : buildPresetFromSnapshot(
              STANDARD_MAIN_PRESET_ID,
              validStoredStandard?.name || STANDARD_MAIN_PRESET_NAME,
              typeof validStoredStandard?.locked === 'boolean' ? validStoredStandard.locked : true,
              sourceStdSnap,
              sourceDefaultGlb,
              {
                characterType: DEFAULT_CHARACTER_TYPE,
                isPermanentSource: Boolean(
                  standardLumiOverride
                    ? standardLumiOverride.isPermanentSource &&
                        standardLumiOverride.assetIntegrity?.verified !== false
                    : sourceDefaultGlb
                ),
                assetIntegrity:
                  standardLumiOverride?.assetIntegrity ??
                  (sourceDefaultGlb ? { verified: true } : { verified: false, missingFiles: ['hair.glb'] }),
                thumbnail: verifiedLumiThumb,
                lockedVersion: validStoredStandard?.lockedVersion ?? 1,
                storageVersion: validStoredStandard?.storageVersion ?? 1,
                lastLockedSnapshot: isStaleUntouchedLegacyStandard
                  ? undefined
                  : validStoredStandard?.lastLockedSnapshot,
                glbAssetUrl: validStoredStandard?.glbAssetUrl ?? LUMI_DEFAULT_HAIR_ASSET.assetUrl,
              }
            );
      if (resolvedStandardPreset.locked && !resolvedStandardPreset.lastLockedSnapshot) {
        resolvedStandardPreset = {
          ...resolvedStandardPreset,
          lockedVersion: resolvedStandardPreset.lockedVersion ?? 1,
          storageVersion: resolvedStandardPreset.storageVersion ?? 1,
          lastLockedSnapshot: createLockedSnapshotFromPreset(
            resolvedStandardPreset,
            resolvedStandardPreset.lockedVersion ?? 1,
            resolvedStandardPreset.storageVersion ?? 1
          ),
        };
      }
      if (
        !rawStandardResolved &&
        !standardExplicitlyUnlocked &&
        (!standardCustomizedAndLocked || !validStoredStandard?.lastLockedSnapshot) &&
        (!standardMatchesOriginalSource || needsSourceStandardUpgrade)
      ) {
        void saveStandardMainPresetToStorage(resolvedStandardPreset).catch(() => {});
      } else if (rawStandardResolved) {
        void saveStandardMainPresetToStorage(resolvedStandardPreset).catch(() => {});
      }

      const sessionSourceVer =
        typeof baseSnapshot.sourceSchemaVersion === 'number' ? baseSnapshot.sourceSchemaVersion : 5;
      const authoritativeStandardHeadShape =
        resolvedStandardPreset.locked && resolvedStandardPreset.lastLockedSnapshot
          ? resolvedStandardPreset.lastLockedSnapshot.head.shape
          : resolvedStandardPreset.head.shape;
      const isLegacyDefaultSoftBoxyLumiSession = Boolean(
        hasPersistedSession &&
          sessionSourceVer < STANDARD_PRESET_SCHEMA_VERSION &&
          baseRestored.activePresetId === STANDARD_MAIN_PRESET_ID &&
          resolvedStandardPreset.locked === true &&
          authoritativeStandardHeadShape === DEFAULT_HEAD_CONFIG.shape &&
          isLegacySoftBoxyDefaultHead(baseRestored.head) &&
          isSnapshotMatchingCoreLumiWithoutHead(baseRestored)
      );
      const isEditingUnlockedStandard = Boolean(
        hasPersistedSession &&
          resolvedStandardPreset.locked === false &&
          baseRestored.activePresetId === STANDARD_MAIN_PRESET_ID
      );
      const isNonLumiPreview =
        !isLegacyDefaultSoftBoxyLumiSession &&
        !isEditingUnlockedStandard &&
        !isSnapshotMatchingPresetOrLocked(baseRestored, resolvedStandardPreset);
      const sessionNeedsBundledHairUpgrade =
        sessionSourceVer < STANDARD_PRESET_SCHEMA_VERSION &&
        (!baseSnapshot.externalConfig.enabled ||
          baseSnapshot.externalConfig.activeId === LEGACY_BUNDLED_HAIR_ID ||
          baseSnapshot.externalConfig.activeId === bundledResult.defaultHairId ||
          baseSnapshot.externalConfig.activeId === LUMI_DEFAULT_HAIR_ASSET.id);

      // Sync active preview to authoritative Lumi on fresh account/session, when upgrading an untouched
      // pre-v8 legacy Soft Boxy Lumi session while Lumi is locked to Classic Rounded, or when upgrading
      // legacy bundled Lumi hair without disturbing customized characters.
      const shouldSyncActiveToSourceStandard =
        !pollutedStoredStandard &&
        ((!hasPersistedSession &&
          Boolean(
            rawStandardResolved ||
              standardCustomizedAndLocked ||
              isStaleUntouchedLegacyStandard ||
              !validStoredStandard
          )) ||
          isLegacyDefaultSoftBoxyLumiSession ||
          (!rawStandardResolved &&
            !standardExplicitlyUnlocked &&
            !standardCustomizedAndLocked &&
            !isNonLumiPreview &&
            baseSnapshot.activePresetId === STANDARD_MAIN_PRESET_ID &&
            (!restoredAsset || sessionNeedsBundledHairUpgrade)));

      let finalRestored: StudioSessionSnapshot = {
        ...baseRestored,
        sourceSchemaVersion: STANDARD_PRESET_SCHEMA_VERSION,
        bodyProfile: sanitizeBodyProfile(baseRestored.bodyProfile),
        characterType: inferCharacterType(
          baseRestored.characterType,
          sanitizeBodyProfile(baseRestored.bodyProfile)
        ),
        activePresetId: baseRestored.activePresetId ?? STANDARD_MAIN_PRESET_ID,
      };

      if (shouldSyncActiveToSourceStandard) {
        const targetStandardForSync =
          resolvedStandardPreset.locked && resolvedStandardPreset.lastLockedSnapshot
            ? lockedSnapshotToPreset(
                resolvedStandardPreset,
                resolvedStandardPreset.lastLockedSnapshot,
                resolvedStandardPreset.glbRecord ?? sourceDefaultGlb ?? null,
                {
                  clothingRecord: resolvedStandardPreset.clothingRecord ?? null,
                  accessoryRecord: resolvedStandardPreset.accessoryRecord ?? null,
                }
              )
            : resolvedStandardPreset;
        const syncedSnap = presetToSessionSnapshot(targetStandardForSync, finalRestored);
        let syncedAsset: LoadedExternalHairAsset | null = null;
        let syncedExt = syncedSnap.externalConfig;
        if (syncedExt.enabled && syncedExt.activeId) {
          let targetRec =
            records.find((r) => r.id === syncedExt.activeId) ??
            targetStandardForSync.glbRecord ??
            resolvedStandardPreset.glbRecord ??
            sourceDefaultGlb ??
            null;
          if (!targetRec && syncedExt.activeId === LUMI_DEFAULT_HAIR_ASSET.id) {
            targetRec = await ensureLumiGlbRecord(records);
            if (cancelled) return;
          }
          if (targetRec) {
            try {
              syncedAsset = await getOrLoadCachedAsset(targetRec);
              activeGlbRecord = targetRec;
            } catch {
              syncedAsset = null;
              syncedExt =
                syncedExt.activeId === LUMI_DEFAULT_HAIR_ASSET.id
                  ? sourceStdExt
                  : syncedExt;
            }
          } else if (syncedExt.activeId === LUMI_DEFAULT_HAIR_ASSET.id) {
            syncedExt = sourceStdExt;
          }
        }
        restoredAsset = syncedAsset;
        finalRestored = {
          ...syncedSnap,
          sourceSchemaVersion: STANDARD_PRESET_SCHEMA_VERSION,
          externalConfig: syncedExt,
          activePresetId: STANDARD_MAIN_PRESET_ID,
        };
      }

      // Merge custom characters across localStorage, IndexedDB, modular library, and permanent project files.
      // Compare storageVersion first, then updatedAt, and preserve lock status + lastLockedSnapshot everywhere.
      const isIncomingPresetNewer = (incoming: CharacterPreset, prev: CharacterPreset | undefined): boolean => {
        if (!prev) return true;
        const incVer = incoming.storageVersion ?? 0;
        const prevVer = prev.storageVersion ?? 0;
        if (incVer !== prevVer) return incVer > prevVer;
        return (incoming.updatedAt ?? 0) >= (prev.updatedAt ?? 0);
      };

      const mergeTwoPresets = (
        prev: CharacterPreset | undefined,
        incoming: CharacterPreset
      ): CharacterPreset => {
        if (!prev) return incoming;
        const newer = isIncomingPresetNewer(incoming, prev) ? incoming : prev;
        const older = newer === incoming ? prev : incoming;
        const locked =
          typeof newer.locked === 'boolean' ? newer.locked : Boolean(older.locked);
        const lockedVersion = Math.max(newer.lockedVersion ?? 0, older.lockedVersion ?? 0);
        const storageVersion = Math.max(newer.storageVersion ?? 1, older.storageVersion ?? 1);
        const lastLockedSnapshot =
          newer.lastLockedSnapshot ?? older.lastLockedSnapshot ?? null;
        const resolvedIntegrity = incoming.assetIntegrity ?? prev.assetIntegrity;
        const verifiedPerm =
          resolvedIntegrity !== undefined
            ? Boolean(
                resolvedIntegrity.verified &&
                  (incoming.isPermanentSource ?? prev.isPermanentSource)
              )
            : Boolean(newer.isPermanentSource && newer.assetIntegrity?.verified === true);
        return {
          ...newer,
          locked,
          lockedVersion,
          storageVersion,
          ...(lastLockedSnapshot ? { lastLockedSnapshot } : {}),
          isPermanentSource: verifiedPerm,
          ...(resolvedIntegrity ? { assetIntegrity: resolvedIntegrity } : {}),
          glbAssetUrl: newer.glbAssetUrl ?? older.glbAssetUrl ?? null,
          clothingGlbAssetUrl: newer.clothingGlbAssetUrl ?? older.clothingGlbAssetUrl ?? null,
          accessoryGlbAssetUrl: newer.accessoryGlbAssetUrl ?? older.accessoryGlbAssetUrl ?? null,
          glbRecord: newer.glbRecord ?? older.glbRecord ?? null,
          clothingRecord: newer.clothingRecord ?? older.clothingRecord ?? null,
          accessoryRecord: newer.accessoryRecord ?? older.accessoryRecord ?? null,
          externalAccessoryConfig:
            newer.externalAccessoryConfig ??
            older.externalAccessoryConfig ??
            { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG },
          thumbnail: newer.thumbnail || older.thumbnail || '',
        };
      };

      const mergedCustomMap = new Map<string, CharacterPreset>();
      let hadDeletedOrLegacyPurged = false;
      const isExcludedBootCharId = (charId: string): boolean => {
        if (charId === STANDARD_MAIN_PRESET_ID) return false;
        if (mergedDeletedIds.has(charId) || LEGACY_KIBO_CHARACTER_ID_SET.has(charId)) {
          hadDeletedOrLegacyPurged = true;
          return true;
        }
        return false;
      };
      for (const p of loadLocalCustomPresets()) {
        if (p.id !== STANDARD_MAIN_PRESET_ID && !isExcludedBootCharId(p.id)) {
          mergedCustomMap.set(p.id, { ...p, locked: Boolean(p.locked) });
        }
      }
      for (const p of idbCustomPresets) {
        if (p.id !== STANDARD_MAIN_PRESET_ID && !isExcludedBootCharId(p.id)) {
          mergedCustomMap.set(p.id, mergeTwoPresets(mergedCustomMap.get(p.id), p));
        }
      }
      for (const modItem of hydratedModular.items) {
        if (
          modItem.category !== 'character' ||
          modItem.id === STANDARD_MAIN_PRESET_ID ||
          isExcludedBootCharId(modItem.id)
        ) {
          continue;
        }
        const converted = modularItemToCharacterPreset(modItem, hydratedModular.binaries);
        if (!converted) continue;
        mergedCustomMap.set(
          converted.id,
          mergeTwoPresets(mergedCustomMap.get(converted.id), converted)
        );
      }
      for (const permChar of permanentSourceChars) {
        if (permChar.id === STANDARD_MAIN_PRESET_ID || isExcludedBootCharId(permChar.id)) continue;
        const verifiedPerm = Boolean(
          permChar.isPermanentSource && permChar.assetIntegrity?.verified !== false
        );
        const asPreset: CharacterPreset = {
          id: permChar.id,
          name: permChar.name,
          characterType: permChar.characterType,
          locked: Boolean(permChar.locked),
          lockedVersion: permChar.lockedVersion ?? (permChar.locked ? 1 : 0),
          storageVersion: permChar.storageVersion ?? 1,
          lastLockedSnapshot: permChar.lastLockedSnapshot ?? null,
          glbAssetUrl: permChar.glbAssetUrl ?? null,
          clothingGlbAssetUrl: permChar.clothingGlbAssetUrl ?? null,
          accessoryGlbAssetUrl: permChar.accessoryGlbAssetUrl ?? null,
          isPermanentSource: verifiedPerm,
          assetIntegrity: permChar.assetIntegrity,
          thumbnail: permChar.thumbnail || '',
          createdAt: permChar.createdAt,
          updatedAt: permChar.updatedAt,
          schemaVersion: STANDARD_PRESET_SCHEMA_VERSION,
          head: permChar.head,
          accessories: permChar.accessories,
          externalAccessoryConfig: permChar.externalAccessoryConfig,
          accessoryRecord: permChar.accessoryRecord,
          faceStyle: permChar.faceStyle,
          eyeConfig: permChar.eyeConfig,
          gaze: permChar.gaze,
          autoBlink: permChar.autoBlink,
          expression: permChar.expression,
          ...(typeof permChar.lastLockedSnapshot?.expressionIntensity === 'number'
            ? { expressionIntensity: permChar.lastLockedSnapshot.expressionIntensity }
            : {}),
          skinColor: permChar.skinColor,
          outfitStyle: permChar.outfitStyle,
          outfitFitting: permChar.outfitFitting,
          ...(permChar.outfitFittingMap ? { outfitFittingMap: permChar.outfitFittingMap } : {}),
          ...(permChar.customOutfitFitMap ? { customOutfitFitMap: permChar.customOutfitFitMap } : {}),
          clothingRecord: permChar.clothingRecord,
          bodyProfile: permChar.bodyProfile,
          bodyScale: permChar.bodyScale,
          externalConfig: permChar.externalConfig,
          glbRecord: permChar.glbRecord,
          motionMode: permChar.motionMode,
          camera: permChar.camera,
        };
        const prev = mergedCustomMap.get(permChar.id);
        const forceAuthoritativeLockedKibo = Boolean(
          permChar.id === KIBO_PERMANENT_CHARACTER_ID &&
            permChar.isPermanentSource &&
            permChar.locked &&
            prev &&
            (prev.outfitStyle === 'vintage_plaid_streetwear' ||
              prev.externalConfig?.activeId === 'glb-1797412896135-izpaf')
        );
        mergedCustomMap.set(
          permChar.id,
          forceAuthoritativeLockedKibo ? asPreset : mergeTwoPresets(prev, asPreset)
        );
      }
      if (needsSkinDefaultMigration) {
        if (!rawStandardResolved && isLegacyDefaultSkinColor(resolvedStandardPreset.skinColor)) {
          resolvedStandardPreset = {
            ...resolvedStandardPreset,
            skinColor: DEFAULT_SKIN_COLOR,
            ...(resolvedStandardPreset.lastLockedSnapshot &&
            isLegacyDefaultSkinColor(resolvedStandardPreset.lastLockedSnapshot.skinColor)
              ? {
                  lastLockedSnapshot: {
                    ...resolvedStandardPreset.lastLockedSnapshot,
                    skinColor: DEFAULT_SKIN_COLOR,
                  },
                }
              : {}),
          };
          migratedDefaultSkinOnBoot = true;
          void saveStandardMainPresetToStorage(resolvedStandardPreset).catch(() => {});
        }
        for (const [charId, charPreset] of Array.from(mergedCustomMap.entries())) {
          const skinIsLegacy = isLegacyDefaultSkinColor(charPreset.skinColor);
          const snapIsLegacy = Boolean(
            charPreset.lastLockedSnapshot &&
              isLegacyDefaultSkinColor(charPreset.lastLockedSnapshot.skinColor)
          );
          if (skinIsLegacy || snapIsLegacy) {
            mergedCustomMap.set(charId, {
              ...charPreset,
              ...(skinIsLegacy ? { skinColor: DEFAULT_SKIN_COLOR } : {}),
              ...(snapIsLegacy && charPreset.lastLockedSnapshot
                ? {
                    lastLockedSnapshot: {
                      ...charPreset.lastLockedSnapshot,
                      skinColor: DEFAULT_SKIN_COLOR,
                    },
                  }
                : {}),
            });
            migratedDefaultSkinOnBoot = true;
          }
        }
      }

      for (const [charId, charPreset] of mergedCustomMap.entries()) {
        if (charPreset.locked && !charPreset.lastLockedSnapshot) {
          const lv = charPreset.lockedVersion || 1;
          const sv = charPreset.storageVersion || 1;
          mergedCustomMap.set(charId, {
            ...charPreset,
            lockedVersion: lv,
            storageVersion: sv,
            lastLockedSnapshot: createLockedSnapshotFromPreset(charPreset, lv, sv),
          });
        }
      }

      // Ensure only ONE canonical permanent Kibo exists when canonical Kibo is active (remove stale non-permanent duplicates)
      const canonicalKiboPreset = mergedCustomMap.get(KIBO_PERMANENT_CHARACTER_ID) ?? null;
      const collapsedDuplicateKiboIds = new Set<string>();
      if (canonicalKiboPreset && canonicalKiboPreset.isPermanentSource) {
        for (const [charId, charPreset] of Array.from(mergedCustomMap.entries())) {
          if (charId === KIBO_PERMANENT_CHARACTER_ID) continue;
          const isExactKiboName = charPreset.name.trim().toLowerCase() === 'kibo';
          const matchesKiboIdentity =
            LEGACY_KIBO_CHARACTER_ID_SET.has(charId) ||
            (isExactKiboName &&
              !charPreset.isPermanentSource &&
              (charPreset.externalConfig?.fileName === KIBO_DEFAULT_HAIR_ASSET.fileName ||
                charPreset.outfitStyle === 'vintage_plaid_streetwear'));
          if (matchesKiboIdentity) {
            mergedCustomMap.delete(charId);
            collapsedDuplicateKiboIds.add(charId);
            hadDeletedOrLegacyPurged = true;
          }
        }
      }

      // If persisted active character was a legacy/duplicate Kibo or a permanently deleted character,
      // resolve cleanly BEFORE legacy extraction so deleted characters never resurrect on boot.
      let wasActiveDeletedOnBoot = false;
      let wasLegacyKiboRemapped = false;
      const rawSessionActiveId = baseRestored.activePresetId ?? finalRestored.activePresetId;
      const needsKiboSessionMigration = Boolean(
        rawSessionActiveId &&
          canonicalKiboPreset &&
          (LEGACY_KIBO_CHARACTER_ID_SET.has(rawSessionActiveId) ||
            collapsedDuplicateKiboIds.has(rawSessionActiveId) ||
            (rawSessionActiveId === KIBO_PERMANENT_CHARACTER_ID &&
              canonicalKiboPreset.locked &&
              canonicalKiboPreset.lastLockedSnapshot &&
              (finalRestored.outfitStyle === 'vintage_plaid_streetwear' ||
                finalRestored.externalConfig?.activeId === 'glb-1797412896135-izpaf')))
      );
      if (needsKiboSessionMigration && canonicalKiboPreset) {
        const kiboSource =
          canonicalKiboPreset.locked && canonicalKiboPreset.lastLockedSnapshot
            ? lockedSnapshotToPreset(
                canonicalKiboPreset,
                canonicalKiboPreset.lastLockedSnapshot,
                canonicalKiboPreset.glbRecord ?? null,
                {
                  clothingRecord: canonicalKiboPreset.clothingRecord ?? null,
                  accessoryRecord: canonicalKiboPreset.accessoryRecord ?? null,
                }
              )
            : canonicalKiboPreset;
        finalRestored = {
          ...presetToSessionSnapshot(kiboSource, finalRestored),
          sourceSchemaVersion: STANDARD_PRESET_SCHEMA_VERSION,
          activePresetId: KIBO_PERMANENT_CHARACTER_ID,
        };
        const kiboHairRec =
          canonicalKiboPreset.glbRecord ??
          records.find((r) => r.id === KIBO_DEFAULT_HAIR_ASSET.id) ??
          (await ensureKiboGlbRecord(records));
        if (cancelled) return;
        if (kiboHairRec) {
          try {
            restoredAsset = await getOrLoadCachedAsset(kiboHairRec);
            activeGlbRecord = kiboHairRec;
          } catch {
            // keep existing
          }
        }
        wasLegacyKiboRemapped = true;
      } else if (
        rawSessionActiveId &&
        rawSessionActiveId !== STANDARD_MAIN_PRESET_ID &&
        mergedDeletedIds.has(rawSessionActiveId)
      ) {
        const lumiTarget =
          resolvedStandardPreset.locked && resolvedStandardPreset.lastLockedSnapshot
            ? lockedSnapshotToPreset(
                resolvedStandardPreset,
                resolvedStandardPreset.lastLockedSnapshot,
                resolvedStandardPreset.glbRecord ?? sourceDefaultGlb ?? null,
                {
                  clothingRecord: resolvedStandardPreset.clothingRecord ?? null,
                  accessoryRecord: resolvedStandardPreset.accessoryRecord ?? null,
                }
              )
            : resolvedStandardPreset;
        finalRestored = {
          ...presetToSessionSnapshot(lumiTarget, finalRestored),
          sourceSchemaVersion: STANDARD_PRESET_SCHEMA_VERSION,
          activePresetId: STANDARD_MAIN_PRESET_ID,
        };
        const lumiHairRec =
          lumiTarget.glbRecord ??
          resolvedStandardPreset.glbRecord ??
          sourceDefaultGlb ??
          (await ensureLumiGlbRecord(records));
        if (cancelled) return;
        if (lumiHairRec) {
          try {
            restoredAsset = await getOrLoadCachedAsset(lumiHairRec);
            activeGlbRecord = lumiHairRec;
          } catch {
            restoredAsset = null;
          }
        } else {
          restoredAsset = null;
        }
        wasActiveDeletedOnBoot = true;
      } else if (
        finalRestored.activePresetId === KIBO_PERMANENT_CHARACTER_ID &&
        canonicalKiboPreset &&
        !restoredAsset &&
        finalRestored.externalConfig.enabled
      ) {
        const kiboHairRec =
          canonicalKiboPreset.glbRecord ??
          records.find((r) => r.id === finalRestored.externalConfig.activeId) ??
          (await ensureKiboGlbRecord(records));
        if (cancelled) return;
        if (kiboHairRec) {
          try {
            restoredAsset = await getOrLoadCachedAsset(kiboHairRec);
            activeGlbRecord = kiboHairRec;
          } catch {
            // keep existing
          }
        }
      }

      // Step 1: Back up any non-Lumi / male character BEFORE repairing identity & storage
      if (
        !shouldSyncActiveToSourceStandard &&
        !wasActiveDeletedOnBoot &&
        !wasLegacyKiboRemapped &&
        (isNonLumiPreview || pollutedStoredStandard)
      ) {
        await saveMigrationBackupIfNeeded({
          sessionSnapshot: hasPersistedSession && isNonLumiPreview ? baseRestored : null,
          pollutedStandardPreset: pollutedStoredStandard,
          glbRecord: activeGlbRecord ?? pollutedStoredStandard?.glbRecord ?? null,
        });
      }

      // Step 2: Move non-Lumi / custom character out of STANDARD_MAIN_PRESET_ID into an independent,
      // unlocked, renameable character slot WITHOUT overwriting any existing user-renamed preset.
      let migratedCustomOnBoot = false;
      const activeCustomPreset =
        finalRestored.activePresetId && finalRestored.activePresetId !== STANDARD_MAIN_PRESET_ID
          ? mergedCustomMap.get(finalRestored.activePresetId) ?? null
          : null;

      if (mergedCustomMap.has(LEGACY_INDEPENDENT_MALE_PRESET_ID)) {
        const leg = mergedCustomMap.get(LEGACY_INDEPENDENT_MALE_PRESET_ID)!;
        const nextId = generateUniqueCharacterId(Array.from(mergedCustomMap.values()));
        const legBody = sanitizeBodyProfile(leg.bodyProfile);
        const legType = inferCharacterType(leg.characterType, legBody);
        const migratedPreset: CharacterPreset = {
          ...leg,
          id: nextId,
          name: leg.name?.trim() || CHARACTER_TYPE_SPECS[legType].label,
          characterType: legType,
          locked: false,
        };
        mergedCustomMap.delete(LEGACY_INDEPENDENT_MALE_PRESET_ID);
        mergedCustomMap.set(nextId, migratedPreset);
        if (finalRestored.activePresetId === LEGACY_INDEPENDENT_MALE_PRESET_ID) {
          finalRestored = { ...finalRestored, activePresetId: nextId };
        }
        migratedCustomOnBoot = true;
      }

      const needsIndependentExtraction =
        !shouldSyncActiveToSourceStandard &&
        !wasActiveDeletedOnBoot &&
        !wasLegacyKiboRemapped &&
        (isNonLumiPreview || Boolean(pollutedStoredStandard)) &&
        (!activeCustomPreset ||
          finalRestored.activePresetId === STANDARD_MAIN_PRESET_ID ||
          finalRestored.activePresetId === LEGACY_INDEPENDENT_MALE_PRESET_ID ||
          !finalRestored.activePresetId);

      if (needsIndependentExtraction && isNonLumiPreview) {
        const preservedBody =
          !hasExplicitBodyProfile && finalRestored.outfitStyle === 'vintage_plaid_streetwear'
            ? ('male_r15_blocky' as BodyProfileId)
            : sanitizeBodyProfile(finalRestored.bodyProfile);
        const preservedType = inferCharacterType(finalRestored.characterType, preservedBody);

        const matchingExisting =
          Array.from(mergedCustomMap.values()).find(
            (p) =>
              p.outfitStyle === finalRestored.outfitStyle &&
              p.faceStyle === finalRestored.faceStyle &&
              sanitizeBodyProfile(p.bodyProfile) === preservedBody &&
              (p.externalConfig?.activeId ?? null) === (finalRestored.externalConfig?.activeId ?? null)
          ) ?? null;

        if (matchingExisting) {
          finalRestored = {
            ...finalRestored,
            bodyProfile: preservedBody,
            characterType: preservedType,
            activePresetId: matchingExisting.id,
          };
        } else {
          const targetId = generateUniqueCharacterId(Array.from(mergedCustomMap.values()));
          const targetName = CHARACTER_TYPE_SPECS[preservedType].label;
          finalRestored = {
            ...finalRestored,
            bodyProfile: preservedBody,
            characterType: preservedType,
            activePresetId: targetId,
          };
          const extractedPreset = buildPresetFromSnapshot(
            targetId,
            targetName,
            false,
            finalRestored,
            activeGlbRecord,
            {
              characterType: preservedType,
              isPermanentSource: false,
              thumbnail: pollutedStoredStandard?.thumbnail || '',
            }
          );
          mergedCustomMap.set(targetId, extractedPreset);
        }
        migratedCustomOnBoot = true;
      } else if (pollutedStoredStandard) {
        const alreadyInLibrary = Array.from(mergedCustomMap.values()).some(
          (p) =>
            p.outfitStyle === pollutedStoredStandard.outfitStyle &&
            p.faceStyle === pollutedStoredStandard.faceStyle &&
            p.externalConfig?.activeId === pollutedStoredStandard.externalConfig?.activeId &&
            sanitizeBodyProfile(p.bodyProfile) === sanitizeBodyProfile(pollutedStoredStandard.bodyProfile)
        );
        if (!alreadyInLibrary) {
          const rescuedBody = sanitizeBodyProfile(pollutedStoredStandard.bodyProfile);
          const rescuedType = inferCharacterType(pollutedStoredStandard.characterType, rescuedBody);
          const targetId = generateUniqueCharacterId(Array.from(mergedCustomMap.values()));
          const rescuedGlb =
            pollutedStoredStandard.glbRecord ??
            (pollutedStoredStandard.externalConfig?.activeId
              ? records.find((r) => r.id === pollutedStoredStandard.externalConfig?.activeId) ?? null
              : null);
          const rescuedPreset: CharacterPreset = {
            ...pollutedStoredStandard,
            id: targetId,
            name: CHARACTER_TYPE_SPECS[rescuedType].label,
            characterType: rescuedType,
            locked: false,
            isPermanentSource: false,
            glbRecord: rescuedGlb,
          };
          mergedCustomMap.set(targetId, rescuedPreset);
          migratedCustomOnBoot = true;
          if (!hasPersistedSession || finalRestored.activePresetId === STANDARD_MAIN_PRESET_ID) {
            finalRestored = {
              ...presetToSessionSnapshot(rescuedPreset, finalRestored),
              activePresetId: targetId,
            };
            if (rescuedGlb) {
              try {
                restoredAsset = await getOrLoadCachedAsset(rescuedGlb);
                activeGlbRecord = rescuedGlb;
              } catch {
                restoredAsset = null;
              }
            }
          }
        }
      }

      // Never allow a non-matching live character to remain tagged as Lumi when Lumi is locked
      if (
        finalRestored.activePresetId === STANDARD_MAIN_PRESET_ID &&
        resolvedStandardPreset.locked &&
        !isSnapshotMatchingPresetOrLocked(finalRestored, resolvedStandardPreset)
      ) {
        finalRestored = { ...finalRestored, activePresetId: null };
      }

      const camHud = computeCameraHudMetrics(finalRestored.camera.pos, finalRestored.camera.target);

      latestSnapshotRef.current = finalRestored;
      lastSavedSessionFingerprintRef.current = computeSessionContentFingerprint(finalRestored);
      if (
        shouldSyncActiveToSourceStandard ||
        migratedCustomOnBoot ||
        migratedDefaultSkinOnBoot ||
        wasActiveDeletedOnBoot ||
        wasLegacyKiboRemapped ||
        (finalRestored.activePresetId !== baseRestored.activePresetId && hasPersistedSession)
      ) {
        saveStudioSessionToLocalSync(finalRestored);
        void saveStudioSessionToIdb(finalRestored).catch(() => {});
      }

      const nextPresetList = [
        resolvedStandardPreset,
        ...Array.from(mergedCustomMap.values()),
      ];
      lastSavedPresetFingerprintRef.current.clear();
      for (const p of nextPresetList) {
        lastSavedPresetFingerprintRef.current.set(p.id, computePresetContentFingerprint(p));
      }
      presetsRef.current = nextPresetList;
      setPresets(nextPresetList);
      persistCustomPresetsLocal(nextPresetList);
      if (
        migratedCustomOnBoot ||
        migratedDefaultSkinOnBoot ||
        hadDeletedOrLegacyPurged ||
        permanentSourceChars.length > 0 ||
        rawStandardResolved
      ) {
        void saveCustomPresetsToIdb(nextPresetList).catch(() => {});
      }
      if (needsSkinDefaultMigration) {
        try {
          window.localStorage.setItem(SKIN_DEFAULT_MIGRATION_KEY, '1');
        } catch {
          // ignore storage quota errors
        }
      }

      lastSelectedPresetIdRef.current = finalRestored.activePresetId ?? STANDARD_MAIN_PRESET_ID;

      const restoredOutfitId = sanitizeOutfitId(finalRestored.outfitStyle);
      const restoredFitMap = sanitizeOutfitFittingMap(finalRestored.outfitFittingMap);
      const restoredCustomFitMap = sanitizeCustomClothingFitMap(finalRestored.customOutfitFitMap);
      const activeTargetPreset =
        finalRestored.activePresetId === STANDARD_MAIN_PRESET_ID
          ? resolvedStandardPreset
          : finalRestored.activePresetId
          ? mergedCustomMap.get(finalRestored.activePresetId) ?? null
          : null;
      let restoredClothingAsset: LoadedExternalClothingAsset | null = null;
      if (isCustomClothingId(restoredOutfitId)) {
        try {
          restoredClothingAsset = await resolveOrLoadClothingAsset(restoredOutfitId, {
            characterId: activeTargetPreset?.id,
            clothingRecord: activeTargetPreset?.clothingRecord ?? null,
            clothingGlbAssetUrl: activeTargetPreset?.clothingGlbAssetUrl ?? null,
          });
        } catch {
          restoredClothingAsset = null;
        }
        if (cancelled) return;
      }

      let restoredExtAccCfg = sanitizeExternalAccessoryConfig(finalRestored.externalAccessoryConfig);
      let restoredAccAsset: LoadedExternalAccessoryAsset | null = null;
      if (restoredExtAccCfg.enabled && restoredExtAccCfg.activeId) {
        let accTarget =
          accRecords.find((r) => r.id === restoredExtAccCfg.activeId) ??
          (activeTargetPreset?.accessoryRecord &&
          activeTargetPreset.accessoryRecord.id === restoredExtAccCfg.activeId
            ? activeTargetPreset.accessoryRecord
            : null) ??
          null;
        if (
          !accTarget &&
          activeTargetPreset?.accessoryGlbAssetUrl &&
          !activeTargetPreset.accessoryGlbAssetUrl.startsWith('blob:')
        ) {
          const accFileName = restoredExtAccCfg.fileName || 'accessory.glb';
          const verifiedAcc = await fetchVerifiedGlbBuffer(
            activeTargetPreset.accessoryGlbAssetUrl,
            accFileName
          );
          if (cancelled) return;
          if (verifiedAcc.ok) {
            const fetchedAccTarget: StoredGlbAccessoryRecord = {
              id: restoredExtAccCfg.activeId,
              name: cleanAccessoryDisplayName(accFileName),
              fileName: accFileName,
              mimeType: 'model/gltf-binary',
              buffer: verifiedAcc.buffer,
              config: restoredExtAccCfg,
              thumbnail: '',
              assetUrl: activeTargetPreset.accessoryGlbAssetUrl,
              isPermanentSource: Boolean(activeTargetPreset.isPermanentSource),
              createdAt: activeTargetPreset.createdAt ?? Date.now(),
              updatedAt: activeTargetPreset.updatedAt ?? Date.now(),
            };
            accTarget = fetchedAccTarget;
            accRecords = [...accRecords, fetchedAccTarget];
            storedAccessoriesRef.current = accRecords;
            setStoredAccessories(accRecords);
            void saveStoredGlbAccessory(fetchedAccTarget).catch(() => {});
          }
        }
        if (accTarget) {
          try {
            restoredAccAsset = await getOrLoadCachedAccessoryAsset(accTarget);
            if (cancelled) return;
            restoredExtAccCfg = sanitizeExternalAccessoryConfig({
              ...restoredExtAccCfg,
              enabled: true,
              activeId: accTarget.id,
              fileName: accTarget.fileName,
            });
          } catch {
            restoredAccAsset = null;
            restoredExtAccCfg = { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG };
          }
        }
      }

      setHead(finalRestored.head);
      setAccessories(finalRestored.accessories);
      setExternalAccessoryConfig(restoredExtAccCfg);
      setExternalAccessoryAsset(restoredAccAsset);
      setFaceStyle(finalRestored.faceStyle);
      setEyeConfig(finalRestored.eyeConfig);
      setGaze(finalRestored.gaze);
      setAutoBlink(finalRestored.autoBlink);
      setSkinColor(finalRestored.skinColor);
      setOutfitStyle(restoredOutfitId);
      setOutfitFitting(sanitizeOutfitFitting(restoredFitMap[restoredOutfitId] ?? finalRestored.outfitFitting));
      outfitFittingMapRef.current = restoredFitMap;
      customOutfitFitMapRef.current = restoredCustomFitMap;
      setOutfitFittingMap(restoredFitMap);
      setCustomOutfitFitMap(restoredCustomFitMap);
      setExternalClothingAsset(restoredClothingAsset);
      const resolvedBody = sanitizeBodyProfile(finalRestored.bodyProfile);
      setBodyProfile(resolvedBody);
      setCharacterType(inferCharacterType(finalRestored.characterType, resolvedBody));
      setBodyScale(sanitizeBodyScale(finalRestored.bodyScale));
      setExternalConfig(finalRestored.externalConfig);
      setExternalAsset(restoredAsset);
      setEditingImportedId(finalRestored.editingImportedId);
      setActivePresetId(finalRestored.activePresetId);
      setMotionMode(finalRestored.motionMode);
      setDockCollapsed(finalRestored.dockCollapsed);
      setHairPanelOpen(finalRestored.hairPanelOpen);
      setCustomizerTab(finalRestored.customizerTab);
      setActiveView(finalRestored.camera.activeView);
      setCameraPose({
        pos: [...finalRestored.camera.pos],
        target: [...finalRestored.camera.target],
      });
      setAzimuthDeg(camHud.azimuthDeg);
      setDistance(camHud.distance);
      setExpression(finalRestored.expression);
      setExpressionIntensity(finalRestored.expressionIntensity ?? 1);

      if (hasPersistedSession || usedStandardFallback) {
        setSaveStatus('saved');
      }

      skipFirstEffectSaveRef.current = true;
      canAutoSaveRef.current = true;
      setSessionRestored(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [getOrLoadCachedAccessoryAsset, getOrLoadCachedAsset, resolveOrLoadClothingAsset]);



  const findActiveGlbRecord = useCallback(
    (cfg: ExternalHairConfig): StoredGlbHairRecord | null => {
      if (!cfg.enabled || !cfg.activeId) return null;
      return (
        storedHairsRef.current.find((r) => r.id === cfg.activeId) ??
        bundledRecordsRef.current.find((r) => r.id === cfg.activeId) ??
        null
      );
    },
    []
  );

  const findActiveAccessoryRecord = useCallback(
    (cfg: ExternalAccessoryConfig): StoredGlbAccessoryRecord | null => {
      if (!cfg.enabled || !cfg.activeId) return null;
      return storedAccessoriesRef.current.find((r) => r.id === cfg.activeId) ?? null;
    },
    []
  );

  const resolveClothingBinaryForOutfit = useCallback(
    async (
      outfitId: string,
      presetHint?: {
        clothingRecord?: ModularBinaryAsset | null;
        clothingGlbAssetUrl?: string | null;
      } | null
    ): Promise<ModularBinaryAsset | null> => {
      if (!isCustomClothingId(outfitId)) return null;
      if (
        presetHint?.clothingRecord &&
        presetHint.clothingRecord.buffer.byteLength > 0 &&
        isValidGltfOrGlbBuffer(
          presetHint.clothingRecord.buffer,
          presetHint.clothingRecord.fileName
        )
      ) {
        return {
          ...presetHint.clothingRecord,
          buffer: presetHint.clothingRecord.buffer.slice(0),
        };
      }
      const modItem = modularUserItemsRef.current.find(
        (i) =>
          i.category === 'clothing' &&
          (i.id === outfitId || i.payload?.outfitStyle === outfitId)
      );
      const assetRef =
        modItem?.assetRefs?.[0] ??
        (typeof modItem?.payload?.clothingAssetId === 'string'
          ? modItem.payload.clothingAssetId
          : null) ??
        makeSafeModularId('cloth_glb', outfitId);

      const memBin =
        modularBinariesRef.current.get(assetRef) ??
        modularBinariesRef.current.get(outfitId) ??
        null;
      if (memBin && memBin.buffer.byteLength > 0 && isValidGltfOrGlbBuffer(memBin.buffer, memBin.fileName)) {
        return { ...memBin, buffer: memBin.buffer.slice(0) };
      }

      const candidateUrl =
        modItem?.assetUrlMap?.[assetRef]?.url ?? presetHint?.clothingGlbAssetUrl ?? null;
      if (candidateUrl && !candidateUrl.startsWith('blob:')) {
        const fileName =
          modItem?.assetUrlMap?.[assetRef]?.fileName ||
          candidateUrl.split('/').pop() ||
          `${outfitId}.glb`;
        const verifiedCloth = await fetchVerifiedGlbBuffer(candidateUrl, fileName);
        if (verifiedCloth.ok) {
          const bin: ModularBinaryAsset = {
            assetId: assetRef,
            fileName,
            mimeType: modItem?.assetUrlMap?.[assetRef]?.mimeType || 'model/gltf-binary',
            buffer: verifiedCloth.buffer,
          };
          modularBinariesRef.current.set(assetRef, bin);
          return { ...bin, buffer: bin.buffer.slice(0) };
        }
      }
      return null;
    },
    []
  );

  const syncPresetToUnifiedLibrary = useCallback(
    async (preset: CharacterPreset, persistToSource = true) => {
      if (
        preset.id !== STANDARD_MAIN_PRESET_ID &&
        (deletingPresetIdsRef.current.has(preset.id) || deletedIdsRef.current.has(preset.id))
      ) {
        return { item: characterPresetToModularItem(preset), persistedToSource: false };
      }
      const modItem = characterPresetToModularItem(preset);
      const bins: ModularBinaryAsset[] = [];

      const hairRef =
        (typeof modItem.payload.hairAssetId === 'string' ? modItem.payload.hairAssetId : null) ??
        modItem.assetRefs?.find((r) => r.startsWith('char_hair') || r.startsWith('hair')) ??
        null;
      if (preset.glbRecord && preset.glbRecord.buffer.byteLength > 0 && hairRef) {
        const bin: ModularBinaryAsset = {
          assetId: hairRef,
          fileName: preset.glbRecord.fileName,
          mimeType: preset.glbRecord.mimeType || 'model/gltf-binary',
          buffer: preset.glbRecord.buffer.slice(0),
        };
        bins.push(bin);
        modularBinariesRef.current.set(bin.assetId, bin);
      }

      const clothRef =
        typeof modItem.payload.clothingAssetId === 'string'
          ? modItem.payload.clothingAssetId
          : null;
      if (preset.clothingRecord && preset.clothingRecord.buffer.byteLength > 0 && clothRef) {
        const clothBin: ModularBinaryAsset = {
          assetId: clothRef,
          fileName: preset.clothingRecord.fileName,
          mimeType: preset.clothingRecord.mimeType || 'model/gltf-binary',
          buffer: preset.clothingRecord.buffer.slice(0),
        };
        bins.push(clothBin);
        modularBinariesRef.current.set(clothBin.assetId, clothBin);
      }

      const accRef =
        typeof modItem.payload.accessoryAssetId === 'string'
          ? modItem.payload.accessoryAssetId
          : null;
      if (preset.accessoryRecord && preset.accessoryRecord.buffer.byteLength > 0 && accRef) {
        const accBin: ModularBinaryAsset = {
          assetId: accRef,
          fileName: preset.accessoryRecord.fileName,
          mimeType: preset.accessoryRecord.mimeType || 'model/gltf-binary',
          buffer: preset.accessoryRecord.buffer.slice(0),
        };
        bins.push(accBin);
        modularBinariesRef.current.set(accBin.assetId, accBin);
      }

      return saveModularLibraryItemUnified(modItem, bins, {
        persistToSource,
      });
    },
    []
  );

  const lastPersistedEpisodeSigRef = useRef<string>('');
  const getEpisodePersistSig = (ep: KiboverseEpisodeRecord) =>
    `${ep.episodeId}|${ep.timestamps?.updatedAt ?? 0}|${ep.title}|${ep.scenes.length}|${ep.cast.length}|${ep.cues.length}|${ep.world?.propInstances?.length ?? 0}`;

  const persistEpisodeRecordAsync = useCallback(
    async (episode: KiboverseEpisodeRecord, options?: { includeMediaBinaries?: boolean }) => {
      const targetSig = getEpisodePersistSig(episode);
      setEpisodeSaveState('saving');
      setEpisodeSaveError(null);
      try {
        await saveEpisodeToIdb(episode);
        const srv = await saveEpisodeToServerSource(episode, options);
        if (srv.ok && srv.persistedToSource && srv.verified) {
          lastPersistedEpisodeSigRef.current = targetSig;
          const nowSaved = Date.now();
          const verifiedEp: KiboverseEpisodeRecord = {
            ...episode,
            timestamps: {
              ...episode.timestamps,
              lastSavedAt: nowSaved,
              lastSourceSavedAt: nowSaved,
            },
            sourcePersistence: {
              persistedToSource: true,
              verified: true,
              lastError: null,
            },
          };
          await saveEpisodeToIdb(verifiedEp);
          const needsMetaUpdate =
            !episode.sourcePersistence?.persistedToSource ||
            !episode.sourcePersistence?.verified ||
            episode.sourcePersistence.lastError !== null;
          if (needsMetaUpdate) {
            setEpisodes((prev) =>
              prev.map((e) =>
                e.episodeId === verifiedEp.episodeId && getEpisodePersistSig(e) === targetSig
                  ? verifiedEp
                  : e
              )
            );
          }
          setEpisodeSaveState('saved_source');
        } else if (!srv.ok && srv.error && filePersistenceSupported === true) {
          setEpisodeSaveState('error');
          setEpisodeSaveError(srv.error);
        } else {
          lastPersistedEpisodeSigRef.current = targetSig;
          setEpisodeSaveState('saved_local');
        }
      } catch (err) {
        setEpisodeSaveState('error');
        setEpisodeSaveError(err instanceof Error ? err.message : 'Gagal menyimpan episode.');
      }
    },
    [filePersistenceSupported]
  );

  const commitActiveEpisodeUpdate = useCallback(
    (updater: (ep: KiboverseEpisodeRecord) => KiboverseEpisodeRecord) => {
      episodeDraftHydratedRef.current = true;
      const now = Date.now();
      let targetEp = activeEpisodeRef.current;
      let createdFresh = false;
      if (!targetEp) {
        targetEp = createNewEpisodeRecord('blank_episode', episodesRef.current);
        createdFresh = true;
      }

      const rawUpdated = updater(targetEp);
      const linked = attachShotReferencesToCast(rawUpdated.cast, rawUpdated.scenes);
      const timeline = recomputeEpisodeTimeline(
        linked.scenes,
        rawUpdated.cues,
        rawUpdated.audioStudio,
        rawUpdated.motionCues
      );
      const relinked = attachShotReferencesToCast(linked.cast, timeline.scenes);
      const dependencyManifest = buildEpisodeManifest(
        rawUpdated.episodeId,
        rawUpdated.draftId,
        relinked.cast,
        rawUpdated.subtitleConfig,
        rawUpdated.audioStudio,
        rawUpdated.coverConfig,
        relinked.scenes,
        rawUpdated.motionCues,
        rawUpdated.expressionCues,
        rawUpdated.world
      );

      const finalEp: KiboverseEpisodeRecord = {
        ...rawUpdated,
        slug:
          rawUpdated.slug.trim() ||
          slugifyEpisodeTitle(rawUpdated.title || rawUpdated.episodeId),
        cast: relinked.cast,
        scenes: relinked.scenes,
        cues: timeline.cues,
        durationSec: timeline.durationSec,
        dependencyManifest,
        timestamps: {
          ...rawUpdated.timestamps,
          updatedAt: Math.max(now, (rawUpdated.timestamps?.updatedAt ?? 0) + 1),
          lastSavedAt: now,
        },
      };

      const nextList = createdFresh
        ? [finalEp, ...episodesRef.current]
        : episodesRef.current.map((e) => (e.episodeId === finalEp.episodeId ? finalEp : e));

      episodesRef.current = nextList;
      activeEpisodeIdRef.current = finalEp.episodeId;
      activeEpisodeRef.current = finalEp;
      setEpisodes(nextList);
      setActiveEpisodeId(finalEp.episodeId);
      setStoryboardDraft(episodeToStoryboardDraft(finalEp));
      setCoverDraft(finalEp.coverConfig);
      saveEpisodeIndexLocalSync(nextList, finalEp.episodeId);
    },
    []
  );

  // P1.3 / P1.4: Hydrate multi-episode collection from IndexedDB + server source with tombstone safety
  useEffect(() => {
    if (!sessionRestored || episodeDraftHydratedRef.current) return;
    let cancelled = false;
    void (async () => {
      const [idbEpisodes, idbTombstones, srvRes, legacyDraft] = await Promise.all([
        listEpisodesFromIdb(),
        listEpisodeTombstonesFromIdb(),
        listEpisodesFromServerSource(),
        loadEpisodeDraftFromStorage(),
      ]);
      if (cancelled) return;
      episodeDraftHydratedRef.current = true;

      const tombstones = new Set<string>(idbTombstones.keys());
      for (const tid of srvRes.tombstones) tombstones.add(tid);

      const byId = new Map<string, KiboverseEpisodeRecord>();
      for (const ep of idbEpisodes) {
        if (!tombstones.has(ep.episodeId)) byId.set(ep.episodeId, ep);
      }
      for (const ep of srvRes.episodes) {
        if (tombstones.has(ep.episodeId)) continue;
        const prev = byId.get(ep.episodeId);
        if (!prev || ep.timestamps.updatedAt >= prev.timestamps.updatedAt) {
          byId.set(ep.episodeId, ep);
        }
      }

      // Non-destructive migration of non-empty P1.3 draft if P1.4 store is currently empty
      if (byId.size === 0) {
        const hasLegacyContent =
          Boolean(legacyDraft.episodeTitle.trim()) ||
          Boolean(legacyDraft.scriptText.trim()) ||
          legacyDraft.cast.length > 0 ||
          legacyDraft.scenes.length > 0;
        if (hasLegacyContent && !tombstones.has(legacyDraft.episodeId)) {
          const migrated = migrateLegacyDraftToEpisodeRecord(legacyDraft, INITIAL_COVER_DRAFT);
          byId.set(migrated.episodeId, migrated);
          await saveEpisodeToIdb(migrated).catch(() => {});
        }
      }

      const currentPresetIds = new Set(presetsRef.current.map((p) => p.id));
      const mergedList = Array.from(byId.values())
        .map((ep) => {
          const validatedCast = ep.cast.map((member) => {
            if (
              member.kind === 'library' &&
              member.sourceCharacterId &&
              !currentPresetIds.has(member.sourceCharacterId)
            ) {
              return {
                ...member,
                validationStatus: 'missing_source' as const,
                validationMessage: `Karakter sumber dengan ID "${member.sourceCharacterId}" tidak ditemukan di Character Library.`,
              };
            }
            return member;
          });
          const linked = attachShotReferencesToCast(validatedCast, ep.scenes);
          return sanitizeEpisodeRecord({
            ...ep,
            cast: linked.cast,
            scenes: linked.scenes,
          })!;
        })
        .sort((a, b) => b.timestamps.updatedAt - a.timestamps.updatedAt);

      const savedActiveId = loadActiveEpisodeIdLocalSync();
      const chosenActive =
        (savedActiveId && mergedList.find((e) => e.episodeId === savedActiveId)) ||
        mergedList[0] ||
        null;

      episodesRef.current = mergedList;
      activeEpisodeIdRef.current = chosenActive ? chosenActive.episodeId : null;
      activeEpisodeRef.current = chosenActive;
      setEpisodes(mergedList);
      setActiveEpisodeId(chosenActive ? chosenActive.episodeId : null);
      if (chosenActive) {
        setStoryboardDraft(episodeToStoryboardDraft(chosenActive));
        setCoverDraft(chosenActive.coverConfig);
        setEpisodeSaveState(
          chosenActive.sourcePersistence?.verified ? 'saved_source' : 'saved_local'
        );
      } else {
        setStoryboardDraft({ ...INITIAL_STORYBOARD_DRAFT });
        setCoverDraft({ ...INITIAL_COVER_DRAFT });
        setEpisodeSaveState('idle');
      }
      saveEpisodeIndexLocalSync(mergedList, chosenActive ? chosenActive.episodeId : null);
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionRestored]);

  // P1.4: Auto-save active episode changes to IndexedDB + light index + optional server source
  useEffect(() => {
    if (!episodeDraftHydratedRef.current) return;
    saveEpisodeIndexLocalSync(episodes, activeEpisodeId);
    if (!activeEpisode) return;
    saveEpisodeDraftLocalSync(storyboardDraft);
    const sig = getEpisodePersistSig(activeEpisode);
    if (
      sig === lastPersistedEpisodeSigRef.current &&
      activeEpisode.sourcePersistence?.persistedToSource &&
      activeEpisode.sourcePersistence?.verified
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void persistEpisodeRecordAsync(activeEpisode, { includeMediaBinaries: false });
      void saveEpisodeDraftToStorage(storyboardDraft);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [activeEpisode, episodes, activeEpisodeId, storyboardDraft, persistEpisodeRecordAsync]);

  // P1.4 Multi-Episode Handlers (CRUD, Duplicate, Rename, Reset, Delete, JSON, ZIP, Switch)
  const handleSelectEpisode = useCallback((nextEpisodeId: string) => {
    stopAllAudioRef.current();
    const outgoing = activeEpisodeRef.current;
    if (outgoing) {
      flushEpisodeToIdbSync(outgoing);
    }
    const target = episodesRef.current.find((e) => e.episodeId === nextEpisodeId) ?? null;
    if (!target) return;
    activeEpisodeIdRef.current = target.episodeId;
    activeEpisodeRef.current = target;
    setActiveEpisodeId(target.episodeId);
    setStoryboardDraft(episodeToStoryboardDraft(target));
    setCoverDraft(target.coverConfig);
    setEpisodeNotice(null);
    setEpisodeError(null);
    saveEpisodeIndexLocalSync(episodesRef.current, target.episodeId);
    setEpisodeSaveState(target.sourcePersistence?.verified ? 'saved_source' : 'saved_local');
  }, []);

  const handleCreateEpisode = useCallback(
    (mode: 'blank_episode' | 'empty_template') => {
      stopAllAudioRef.current();
      const outgoing = activeEpisodeRef.current;
      if (outgoing) {
        flushEpisodeToIdbSync(outgoing);
      }
      const created = createNewEpisodeRecord(mode, episodesRef.current);
      const nextList = [created, ...episodesRef.current];
      episodesRef.current = nextList;
      activeEpisodeIdRef.current = created.episodeId;
      activeEpisodeRef.current = created;
      episodeDraftHydratedRef.current = true;
      setEpisodes(nextList);
      setActiveEpisodeId(created.episodeId);
      setStoryboardDraft(episodeToStoryboardDraft(created));
      setCoverDraft(created.coverConfig);
      saveEpisodeIndexLocalSync(nextList, created.episodeId);
      setEpisodeError(null);
      setEpisodeNotice(
        mode === 'empty_template'
          ? `Template Kosong "${created.title}" dibuat (0 pemeran, 0 adegan, 0 media).`
          : `Episode baru "${created.title}" dibuat.`
      );
      void persistEpisodeRecordAsync(created);
    },
    [persistEpisodeRecordAsync]
  );

  const handleDuplicateEpisode = useCallback(
    async (includeMediaBinaries: boolean) => {
      const current = activeEpisodeRef.current;
      if (!current) return;
      stopAllAudioRef.current();
      setEpisodeBusy(true);
      setEpisodeError(null);
      setEpisodeNotice(null);
      try {
        const newId = `ep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const mediaIdRemap = includeMediaBinaries
          ? await cloneEpisodeMediaBinariesForDuplicate(current, newId)
          : new Map<string, string>();
        const duplicated = remapEpisodeIdentifiers(current, {
          targetEpisodeId: newId,
          targetTitle: `${current.title} (Salinan)`,
          copyAudioBinaries: includeMediaBinaries,
          mediaIdRemap,
        });
        const nextList = [duplicated, ...episodesRef.current];
        episodesRef.current = nextList;
        activeEpisodeIdRef.current = duplicated.episodeId;
        activeEpisodeRef.current = duplicated;
        setEpisodes(nextList);
        setActiveEpisodeId(duplicated.episodeId);
        setStoryboardDraft(episodeToStoryboardDraft(duplicated));
        setCoverDraft(duplicated.coverConfig);
        saveEpisodeIndexLocalSync(nextList, duplicated.episodeId);
        await persistEpisodeRecordAsync(duplicated, {
          includeMediaBinaries,
        });
        setEpisodeNotice(
          includeMediaBinaries
            ? `Episode "${duplicated.title}" diduplikat beserta file media.`
            : `Episode "${duplicated.title}" diduplikat. File media audio/gambar tidak disalin (cue media ditandai kosong).`
        );
      } catch (err) {
        setEpisodeError(err instanceof Error ? err.message : 'Gagal menduplikat episode.');
      } finally {
        setEpisodeBusy(false);
      }
    },
    [persistEpisodeRecordAsync]
  );

  const handleRenameEpisode = useCallback(
    (nextTitle: string, nextSlug: string) => {
      const current = activeEpisodeRef.current;
      if (!current) return;
      const cleanTitle = nextTitle.trim();
      if (!cleanTitle) return;
      const finalSlug = slugifyEpisodeTitle(nextSlug || cleanTitle);
      commitActiveEpisodeUpdate((ep) => ({
        ...ep,
        title: cleanTitle,
        slug: finalSlug,
      }));
      setEpisodeError(null);
      setEpisodeNotice(`Nama episode diperbarui menjadi "${cleanTitle}" (ID ${current.episodeId} tetap utuh).`);
    },
    [commitActiveEpisodeUpdate]
  );

  const handleResetActiveEpisode = useCallback(() => {
    const current = activeEpisodeRef.current;
    if (!current) return;
    stopAllAudioRef.current();
    const restored = resetEpisodeToBaselineSnapshot(current);
    const nextList = episodesRef.current.map((e) =>
      e.episodeId === restored.episodeId ? restored : e
    );
    episodesRef.current = nextList;
    activeEpisodeRef.current = restored;
    setEpisodes(nextList);
    setStoryboardDraft(episodeToStoryboardDraft(restored));
    setCoverDraft(restored.coverConfig);
    saveEpisodeIndexLocalSync(nextList, restored.episodeId);
    setEpisodeError(null);
    setEpisodeNotice(
      `Episode "${restored.title}" dipulihkan ke snapshot awal tanpa mengubah karakter permanen atau episode lain.`
    );
    void persistEpisodeRecordAsync(restored);
  }, [persistEpisodeRecordAsync]);

  const handleDeleteActiveEpisode = useCallback(async () => {
    const current = activeEpisodeRef.current;
    if (!current) return;
    stopAllAudioRef.current();
    setEpisodeBusy(true);
    setEpisodeError(null);
    setEpisodeNotice(null);
    try {
      const mediaIds = collectMediaIdsUsedInEpisode(current);
      const remaining = episodesRef.current.filter((e) => e.episodeId !== current.episodeId);
      await recordEpisodeTombstone(current.episodeId, current.title);
      await deleteEpisodeFromIdb(current.episodeId);
      await deleteUnusedEpisodeMediaBinaries(mediaIds, remaining);
      await deleteEpisodeOnServerSource(current.episodeId);

      const nextActive = remaining[0] ?? null;
      episodesRef.current = remaining;
      activeEpisodeIdRef.current = nextActive ? nextActive.episodeId : null;
      activeEpisodeRef.current = nextActive;
      setEpisodes(remaining);
      setActiveEpisodeId(nextActive ? nextActive.episodeId : null);
      if (nextActive) {
        setStoryboardDraft(episodeToStoryboardDraft(nextActive));
        setCoverDraft(nextActive.coverConfig);
        setEpisodeSaveState(
          nextActive.sourcePersistence?.verified ? 'saved_source' : 'saved_local'
        );
      } else {
        setStoryboardDraft({ ...INITIAL_STORYBOARD_DRAFT });
        setCoverDraft({ ...INITIAL_COVER_DRAFT });
        setEpisodeSaveState('idle');
      }
      saveEpisodeIndexLocalSync(remaining, nextActive ? nextActive.episodeId : null);
      setEpisodeNotice(`Episode "${current.title}" dihapus beserta snapshot-nya.`);
    } catch (err) {
      setEpisodeError(err instanceof Error ? err.message : 'Gagal menghapus episode.');
    } finally {
      setEpisodeBusy(false);
    }
  }, []);

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportActiveEpisodeJson = useCallback(() => {
    const current = activeEpisodeRef.current;
    if (!current) return;
    const { fileName, jsonText } = exportEpisodeJsonDocument(current);
    triggerBlobDownload(new Blob([jsonText], { type: 'application/json' }), fileName);
    setEpisodeError(null);
    setEpisodeNotice(
      `Data terstruktur "${current.title}" diekspor ke ${fileName} (tanpa file biner audio/gambar).`
    );
  }, []);

  const handleSelectEpisodeImportJson = useCallback(async (file: File) => {
    setEpisodeError(null);
    setEpisodeNotice(null);
    try {
      const text = await file.text();
      const parsed = parseImportedEpisodeJsonText(text, episodesRef.current);
      if (!parsed.ok) {
        setEpisodeError(parsed.error);
        return;
      }
      setPendingEpisodeImport({
        kind: 'json',
        episode: parsed.episode,
        preview: parsed.preview,
      });
    } catch (err) {
      setEpisodeError(err instanceof Error ? err.message : 'Gagal membaca file JSON episode.');
    }
  }, []);

  const handleSelectEpisodeImportZip = useCallback(async (file: File) => {
    setEpisodeBusy(true);
    setEpisodeError(null);
    setEpisodeNotice(null);
    try {
      const buf = await file.arrayBuffer();
      const validated = await stageAndValidateEpisodeZipImport(buf, episodesRef.current);
      if (!validated.ok) {
        setEpisodeError(validated.error);
        return;
      }
      setPendingEpisodeImport({
        kind: 'zip',
        staged: validated.staged,
      });
    } catch (err) {
      setEpisodeError(err instanceof Error ? err.message : 'Gagal memvalidasi arsip ZIP episode.');
    } finally {
      setEpisodeBusy(false);
    }
  }, []);

  const handleConfirmPendingEpisodeImport = useCallback(
    async (mode: 'create_new' | 'overwrite_existing') => {
      if (!pendingEpisodeImport) return;
      stopAllAudioRef.current();
      setEpisodeBusy(true);
      setEpisodeError(null);
      setEpisodeNotice(null);
      try {
        let importedEp: KiboverseEpisodeRecord;
        let restoredMedia = 0;

        if (pendingEpisodeImport.kind === 'json') {
          importedEp =
            mode === 'create_new'
              ? remapEpisodeIdentifiers(pendingEpisodeImport.episode, {
                  targetTitle: `${pendingEpisodeImport.episode.title} (Impor)`,
                  copyAudioBinaries: true,
                })
              : sanitizeEpisodeRecord(pendingEpisodeImport.episode)!;
        } else {
          const committed = await commitStagedEpisodeZipBundle(pendingEpisodeImport.staged, mode);
          importedEp = committed.episode;
          restoredMedia = committed.restoredMediaCount;
        }

        await removeEpisodeTombstone(importedEp.episodeId);
        const existed = episodesRef.current.some((e) => e.episodeId === importedEp.episodeId);
        const nextList = existed
          ? episodesRef.current.map((e) =>
              e.episodeId === importedEp.episodeId ? importedEp : e
            )
          : [importedEp, ...episodesRef.current];

        episodesRef.current = nextList;
        activeEpisodeIdRef.current = importedEp.episodeId;
        activeEpisodeRef.current = importedEp;
        episodeDraftHydratedRef.current = true;
        setEpisodes(nextList);
        setActiveEpisodeId(importedEp.episodeId);
        setStoryboardDraft(episodeToStoryboardDraft(importedEp));
        setCoverDraft(importedEp.coverConfig);
        saveEpisodeIndexLocalSync(nextList, importedEp.episodeId);
        setPendingEpisodeImport(null);
        await persistEpisodeRecordAsync(importedEp, { includeMediaBinaries: true });
        setEpisodeNotice(
          pendingEpisodeImport.kind === 'zip'
            ? `Episode "${importedEp.title}" dipulihkan dari ZIP (${restoredMedia} file media terverifikasi).`
            : `Episode "${importedEp.title}" diimpor dari JSON.`
        );
      } catch (err) {
        setEpisodeError(
          err instanceof Error
            ? err.message
            : 'Gagal mengimpor episode — data lama tetap dipertahankan.'
        );
      } finally {
        setEpisodeBusy(false);
      }
    },
    [pendingEpisodeImport, persistEpisodeRecordAsync]
  );

  const getEpisodeResolutionCtx = useCallback(
    (): StoryboardResolutionContext => ({
      presets: presetsRef.current,
      storedHairs: storedHairsRef.current,
      bundledHairs: bundledRecordsRef.current,
      storedAccessories: storedAccessoriesRef.current,
      modularItems: modularUserItemsRef.current,
      modularBinaries: modularBinariesRef.current,
    }),
    []
  );

  const episodeResolutionCtx = useMemo<StoryboardResolutionContext>(
    () => ({
      presets,
      storedHairs,
      bundledHairs: bundledRecordsRef.current,
      storedAccessories,
      modularItems: modularUserItems,
      modularBinaries: modularBinariesRef.current,
    }),
    [modularUserItems, presets, storedAccessories, storedHairs]
  );

  const availableEpisodeHairs = useMemo<StoredGlbHairRecord[]>(() => {
    const map = new Map<string, StoredGlbHairRecord>();
    for (const h of storedHairs) map.set(h.id, h);
    for (const b of bundledRecordsRef.current) {
      if (!map.has(b.id)) map.set(b.id, b);
    }
    return Array.from(map.values());
  }, [storedHairs]);

  const modularClothingItems = useMemo(
    () => modularUserItems.filter((m) => m.category === 'clothing'),
    [modularUserItems]
  );

  const resolveHairAssetForCast = useCallback(
    async (
      member: EpisodeCastMember,
      hairId: string | null | undefined
    ): Promise<{
      asset: LoadedExternalHairAsset | null;
      record: StoredGlbHairRecord | null;
      error?: string;
    }> => {
      if (!hairId) return { asset: null, record: null };

      let rec: StoredGlbHairRecord | null =
        storedHairsRef.current.find((r) => r.id === hairId) ??
        bundledRecordsRef.current.find((r) => r.id === hairId) ??
        null;

      if (!rec && member.sourceCharacterId) {
        const srcPreset = presetsRef.current.find((p) => p.id === member.sourceCharacterId);
        if (
          srcPreset?.glbRecord &&
          srcPreset.glbRecord.id === hairId &&
          srcPreset.glbRecord.buffer.byteLength > 0
        ) {
          rec = srcPreset.glbRecord;
        }
      }

      if (!rec && hairId === LUMI_DEFAULT_HAIR_ASSET.id) {
        rec = await ensureLumiGlbRecord(storedHairsRef.current);
      }
      if (!rec && hairId === KIBO_DEFAULT_HAIR_ASSET.id) {
        rec = await ensureKiboGlbRecord(storedHairsRef.current);
      }

      if (!rec && member.assetRefs.hairAssetUrl && !member.assetRefs.hairAssetUrl.startsWith('blob:')) {
        const fileName =
          member.assetRefs.hairFileName ||
          member.assetRefs.hairAssetUrl.split('/').pop() ||
          `${hairId}.glb`;
        const verified = await fetchVerifiedGlbBuffer(member.assetRefs.hairAssetUrl, fileName);
        if (verified.ok) {
          rec = {
            id: hairId,
            name: member.assetRefs.hairName || cleanGlbDisplayName(fileName),
            fileName,
            mimeType: 'model/gltf-binary',
            buffer: verified.buffer,
            thumbnail: '',
            createdAt: Date.now(),
            updatedAt: Date.now(),
            assetUrl: member.assetRefs.hairAssetUrl,
            config: { ...member.snapshotConfig.externalConfig },
          };
        }
      }

      if (!rec) {
        return {
          asset: null,
          record: null,
          error: `Aset rambut GLB "${member.assetRefs.hairFileName || hairId}" tidak ditemukan di koleksi proyek.`,
        };
      }

      try {
        const asset = await getOrLoadCachedAsset(rec);
        return { asset, record: rec };
      } catch (err) {
        return {
          asset: null,
          record: rec,
          error: err instanceof Error ? err.message : 'Gagal memuat mesh rambut GLB.',
        };
      }
    },
    [getOrLoadCachedAsset]
  );

  const resolveClothingAssetForCast = useCallback(
    async (
      member: EpisodeCastMember,
      outfitId: string
    ): Promise<LoadedExternalClothingAsset | null> => {
      const srcPreset = member.sourceCharacterId
        ? presetsRef.current.find((p) => p.id === member.sourceCharacterId) ?? null
        : null;
      return resolveOrLoadClothingAsset(outfitId, {
        characterId: member.castId,
        clothingRecord: srcPreset?.clothingRecord ?? null,
        clothingGlbAssetUrl:
          member.assetRefs.clothingAssetUrl ?? srcPreset?.clothingGlbAssetUrl ?? null,
      });
    },
    [resolveOrLoadClothingAsset]
  );

  const resolveAccessoryAssetForCast = useCallback(
    async (
      member: EpisodeCastMember,
      accId: string | null | undefined
    ): Promise<{
      asset: LoadedExternalAccessoryAsset | null;
      record: StoredGlbAccessoryRecord | null;
    }> => {
      if (!accId) return { asset: null, record: null };
      const srcPreset = member.sourceCharacterId
        ? presetsRef.current.find((p) => p.id === member.sourceCharacterId) ?? null
        : null;
      const rec =
        storedAccessoriesRef.current.find((a) => a.id === accId) ??
        (srcPreset?.accessoryRecord && srcPreset.accessoryRecord.id === accId
          ? srcPreset.accessoryRecord
          : null);
      if (!rec) return { asset: null, record: null };
      try {
        const asset = await getOrLoadCachedAccessoryAsset(rec);
        return { asset, record: rec };
      } catch {
        return { asset: null, record: rec };
      }
    },
    [getOrLoadCachedAccessoryAsset]
  );

  const exportAssetResolvers = useMemo(
    () => ({
      resolveHairAsset: resolveHairAssetForCast,
      resolveClothingAsset: resolveClothingAssetForCast,
      resolveAccessoryAsset: resolveAccessoryAssetForCast,
    }),
    [resolveHairAssetForCast, resolveClothingAssetForCast, resolveAccessoryAssetForCast]
  );

  const handleCommitBuiltStoryboardEpisode = useCallback(
    async (builtEpisode: KiboverseEpisodeRecord) => {
      stopAllAudioRef.current();
      await removeEpisodeTombstone(builtEpisode.episodeId);
      const existed = episodesRef.current.some(
        (e) => e.episodeId === builtEpisode.episodeId
      );
      const nextList = existed
        ? episodesRef.current.map((e) =>
            e.episodeId === builtEpisode.episodeId ? builtEpisode : e
          )
        : [builtEpisode, ...episodesRef.current];

      episodesRef.current = nextList;
      activeEpisodeIdRef.current = builtEpisode.episodeId;
      activeEpisodeRef.current = builtEpisode;
      episodeDraftHydratedRef.current = true;
      setEpisodes(nextList);
      setActiveEpisodeId(builtEpisode.episodeId);
      setStoryboardDraft(episodeToStoryboardDraft(builtEpisode));
      setCoverDraft(builtEpisode.coverConfig);
      saveEpisodeIndexLocalSync(nextList, builtEpisode.episodeId);
      await persistEpisodeRecordAsync(builtEpisode, { includeMediaBinaries: true });
      setPemutarSeekRequest({ seq: Date.now(), sec: 0 });
      setMainTab('pemutar');
      try {
        window.localStorage.setItem(MAIN_TAB_STORAGE_KEY, 'pemutar');
      } catch {
        // ignore storage errors
      }
    },
    [persistEpisodeRecordAsync]
  );

  const handleIngestStructuredStoryboard = useCallback(
    (input: StructuredStoryboardInput) => {
      const currentDraft = activeEpisodeRef.current
        ? episodeToStoryboardDraft(activeEpisodeRef.current)
        : storyboardDraftRef.current;
      const res = ingestStructuredStoryboard(
        currentDraft,
        input,
        getEpisodeResolutionCtx()
      );
      commitActiveEpisodeUpdate((ep) => ({
        ...ep,
        title: res.nextDraft.episodeTitle || ep.title,
        slug: slugifyEpisodeTitle(res.nextDraft.episodeTitle || ep.title),
        genre: res.nextDraft.genre ?? ep.genre,
        language: res.nextDraft.language ?? ep.language,
        premise: res.nextDraft.premise ?? ep.premise,
        hook: res.nextDraft.hook ?? ep.hook,
        targetDurationSec: res.nextDraft.targetDurationSec ?? ep.targetDurationSec,
        scriptText: res.nextDraft.scriptText,
        cast: res.nextDraft.cast,
        scenes: res.nextDraft.scenes,
        cues: res.nextDraft.cues ?? ep.cues,
        motionCues: res.nextDraft.motionCues ?? ep.motionCues,
        expressionCues: res.nextDraft.expressionCues ?? ep.expressionCues,
        world: res.nextDraft.world ?? ep.world,
        visualSpec: res.nextDraft.visualSpec ?? ep.visualSpec,
        subtitleConfig: {
          ...ep.subtitleConfig,
          ...res.nextDraft.subtitleStyle,
        },
      }));
      return {
        resolvedCount: res.resolvedCount,
        conflictCount: res.conflictCount,
        missingCount: res.missingCount,
        dedupedCount: res.dedupedCount,
      };
    },
    [commitActiveEpisodeUpdate, getEpisodeResolutionCtx]
  );

  const applyStoryboardDraftChange = useCallback(
    (nextOrUpdater: StoryboardDraftState | ((prev: StoryboardDraftState) => StoryboardDraftState)) => {
      commitActiveEpisodeUpdate((ep) => {
        const prevDraft = episodeToStoryboardDraft(ep);
        const nextDraft =
          typeof nextOrUpdater === 'function' ? nextOrUpdater(prevDraft) : nextOrUpdater;
        return {
          ...ep,
          title: nextDraft.episodeTitle,
          slug:
            nextDraft.slug !== undefined && nextDraft.slug !== prevDraft.slug
              ? slugifyEpisodeTitle(nextDraft.slug || nextDraft.episodeTitle)
              : ep.slug,
          genre: nextDraft.genre ?? ep.genre,
          language: nextDraft.language ?? ep.language,
          premise: nextDraft.premise ?? ep.premise,
          hook: nextDraft.hook ?? ep.hook,
          targetDurationSec: nextDraft.targetDurationSec ?? ep.targetDurationSec,
          scriptText: nextDraft.scriptText,
          cast: nextDraft.cast,
          scenes: nextDraft.scenes,
          cues: nextDraft.cues ?? ep.cues,
          motionCues: nextDraft.motionCues ?? ep.motionCues,
          expressionCues: nextDraft.expressionCues ?? ep.expressionCues,
          world: nextDraft.world,
          visualSpec: nextDraft.visualSpec ?? ep.visualSpec,
          subtitleConfig: {
            ...ep.subtitleConfig,
            ...nextDraft.subtitleStyle,
          },
        };
      });
    },
    [commitActiveEpisodeUpdate]
  );

  const handleSaveEpisodeCastChanges = useCallback(
    (payload: {
      castId: string;
      name: string;
      role: string;
      age?: string;
      gender?: string;
      heightCm?: number;
      shoeStyle?: string;
      snapshotConfig: CastCharacterSnapshotConfig;
      assetRefs: CastAssetReferences;
      thumbnail: string;
    }) => {
      applyStoryboardDraftChange((prev) => {
        const nextCast = prev.cast.map((m) =>
          m.castId === payload.castId
            ? {
                ...m,
                name: payload.name,
                role: payload.role,
                ...(payload.age !== undefined ? { age: payload.age } : {}),
                ...(payload.gender !== undefined ? { gender: payload.gender } : {}),
                ...(payload.heightCm !== undefined ? { heightCm: payload.heightCm } : {}),
                ...(payload.shoeStyle !== undefined ? { shoeStyle: payload.shoeStyle } : {}),
                snapshotConfig: payload.snapshotConfig,
                assetRefs: payload.assetRefs,
                thumbnail: payload.thumbnail || m.thumbnail,
                localOverride: true,
                localOverrideAt: Date.now(),
                validationStatus: 'valid' as const,
                validationMessage: null,
                conflictDetails: null,
              }
            : m
        );
        const linked = attachShotReferencesToCast(nextCast, prev.scenes);
        return {
          ...prev,
          updatedAt: Date.now(),
          cast: linked.cast,
          scenes: linked.scenes,
          dependencyManifest: rebuildDependencyManifest(prev.episodeId, prev.draftId, linked.cast),
        };
      });
    },
    [applyStoryboardDraftChange]
  );

  const handleResetEpisodeCastToBaseline = useCallback(
    (castId: string): EpisodeCastMember | null => {
      const currentDraft = activeEpisodeRef.current
        ? episodeToStoryboardDraft(activeEpisodeRef.current)
        : storyboardDraftRef.current;
      const next = resetCastMemberToBaseline(
        currentDraft,
        castId,
        getEpisodeResolutionCtx()
      );
      applyStoryboardDraftChange(next);
      return next.cast.find((m) => m.castId === castId) ?? null;
    },
    [applyStoryboardDraftChange, getEpisodeResolutionCtx]
  );

  const handleRemoveEpisodeCastMember = useCallback(
    (castId: string) => {
      applyStoryboardDraftChange((prev) => removeCastMemberFromDraft(prev, castId));
    },
    [applyStoryboardDraftChange]
  );

  const handleResolveEpisodeCastConflict = useCallback(
    (castId: string, choice: 'keep_local' | 'overwrite_from_storyboard') => {
      applyStoryboardDraftChange((prev) => resolveCastConflictAction(prev, castId, choice));
    },
    [applyStoryboardDraftChange]
  );

  const handleReplaceEpisodeCastWithPreset = useCallback(
    (castId: string, preset: CharacterPreset) => {
      applyStoryboardDraftChange((prev) =>
        replaceCastWithLibraryPreset(prev, castId, preset, getEpisodeResolutionCtx())
      );
    },
    [applyStoryboardDraftChange, getEpisodeResolutionCtx]
  );

  const handleApplyMissingCastAssetFix = useCallback(
    (
      castId: string,
      fix: { hairRecord?: StoredGlbHairRecord | null; outfitId?: string }
    ) => {
      applyStoryboardDraftChange((prev) => {
        const nextCast = prev.cast.map((m) => {
          if (m.castId !== castId) return m;
          const nextSnap = { ...m.snapshotConfig };
          const nextRefs = { ...m.assetRefs };
          if ('hairRecord' in fix) {
            if (fix.hairRecord) {
              nextSnap.externalConfig = {
                ...fix.hairRecord.config,
                enabled: true,
                activeId: fix.hairRecord.id,
                fileName: fix.hairRecord.fileName,
              };
              nextRefs.hairAssetId = fix.hairRecord.id;
              nextRefs.hairName = fix.hairRecord.name;
              nextRefs.hairFileName = fix.hairRecord.fileName;
              nextRefs.hairAssetUrl = fix.hairRecord.assetUrl ?? null;
            } else {
              nextSnap.externalConfig = {
                ...nextSnap.externalConfig,
                enabled: false,
                activeId: null,
                fileName: null,
              };
              nextRefs.hairAssetId = null;
              nextRefs.hairName = null;
              nextRefs.hairFileName = null;
              nextRefs.hairAssetUrl = null;
            }
          }
          if (fix.outfitId) {
            nextSnap.outfitStyle = sanitizeOutfitId(fix.outfitId);
            nextRefs.clothingAssetId = null;
            nextRefs.clothingFileName = null;
            nextRefs.clothingAssetUrl = null;
          }
          return {
            ...m,
            snapshotConfig: nextSnap,
            assetRefs: nextRefs,
            localOverride: true,
            localOverrideAt: Date.now(),
            validationStatus: 'valid' as const,
            validationMessage: null,
          };
        });
        return {
          ...prev,
          updatedAt: Date.now(),
          cast: nextCast,
          dependencyManifest: rebuildDependencyManifest(prev.episodeId, prev.draftId, nextCast),
        };
      });
    },
    [applyStoryboardDraftChange]
  );

  const handleAddEpisodeCastMember = useCallback(
    (member: EpisodeCastMember, importedBinaries?: ImportedCharacterPackageResult) => {
      if (importedBinaries?.glbRecord && importedBinaries.glbRecord.buffer.byteLength > 0) {
        const nextRec = importedBinaries.glbRecord;
        if (!storedHairsRef.current.some((h) => h.id === nextRec.id)) {
          storedHairsRef.current = [...storedHairsRef.current, nextRec];
          setStoredHairs(storedHairsRef.current);
          void saveStoredGlbHair(nextRec).catch(() => {});
        }
      }
      if (
        importedBinaries?.accessoryRecord &&
        importedBinaries.accessoryRecord.buffer.byteLength > 0
      ) {
        const nextAcc = importedBinaries.accessoryRecord;
        if (!storedAccessoriesRef.current.some((a) => a.id === nextAcc.id)) {
          storedAccessoriesRef.current = [...storedAccessoriesRef.current, nextAcc];
          setStoredAccessories(storedAccessoriesRef.current);
          void saveStoredGlbAccessory(nextAcc).catch(() => {});
        }
      }

      applyStoryboardDraftChange((prev) => {
        const nextCast = [...prev.cast, member];
        const linked = attachShotReferencesToCast(nextCast, prev.scenes);
        return {
          ...prev,
          updatedAt: Date.now(),
          cast: linked.cast,
          scenes: linked.scenes,
          dependencyManifest: rebuildDependencyManifest(prev.episodeId, prev.draftId, linked.cast),
        };
      });
    },
    [applyStoryboardDraftChange]
  );

  const handleExportActiveEpisodeZip = useCallback(async () => {
    const current = activeEpisodeRef.current;
    if (!current) return;
    setEpisodeBusy(true);
    setEpisodeError(null);
    setEpisodeNotice(null);
    try {
      const ctx = getEpisodeResolutionCtx();
      const packed = await exportEpisodeZipPackage(current, ctx);
      triggerBlobDownload(packed.blob, packed.fileName);
      setEpisodeNotice(
        `Backup ZIP "${packed.fileName}" selesai (${packed.assetCount} aset/media biner terpaket).`
      );
    } catch (err) {
      setEpisodeError(err instanceof Error ? err.message : 'Gagal membuat Backup ZIP episode.');
    } finally {
      setEpisodeBusy(false);
    }
  }, [getEpisodeResolutionCtx]);

  // Unified Auto-Save effect: saves Studio Session + GLB Hair/Accessory configs + active unlocked character (IDB & project files)
  useEffect(() => {
    if (!sessionRestored || !canAutoSaveRef.current) return;

    const snapshot: StudioSessionSnapshot = {
      version: 3,
      sourceSchemaVersion: STANDARD_PRESET_SCHEMA_VERSION,
      updatedAt: Date.now(),
      head,
      accessories,
      externalAccessoryConfig,
      faceStyle,
      eyeConfig,
      gaze,
      autoBlink,
      expression,
      expressionIntensity,
      externalConfig,
      skinColor,
      outfitStyle,
      outfitFitting,
      outfitFittingMap,
      customOutfitFitMap,
      bodyProfile,
      characterType,
      bodyScale,
      motionMode,
      outlineOn: false,
      showReference: false,
      dockCollapsed,
      hairPanelOpen,
      customizerTab,
      editingImportedId,
      activePresetId,
      camera: {
        pos: [...cameraPose.pos],
        target: [...cameraPose.target],
        activeView,
      },
    };
    latestSnapshotRef.current = snapshot;

    if (skipFirstEffectSaveRef.current) {
      skipFirstEffectSaveRef.current = false;
      lastSavedSessionFingerprintRef.current = computeSessionContentFingerprint(snapshot);
      lastSavedHairGlbFpRef.current = JSON.stringify(externalConfig);
      lastSavedAccGlbFpRef.current = JSON.stringify(externalAccessoryConfig);
      return;
    }

    const sessionFp = computeSessionContentFingerprint(snapshot);
    const activeTargetPreset = activePresetId
      ? presetsRef.current.find((p) => p.id === activePresetId) ?? null
      : null;
    const activePresetLocked = Boolean(activeTargetPreset?.locked);

    const charFp =
      activeTargetPreset && !activePresetLocked
        ? computePresetContentFingerprint({
            name: activeTargetPreset.name,
            ...snapshot,
          })
        : '';
    const charNeedsAutoSave = Boolean(
      activeTargetPreset &&
        !activePresetLocked &&
        !lockBusyRef.current.has(activeTargetPreset.id) &&
        lastSavedPresetFingerprintRef.current.get(activeTargetPreset.id) !== charFp
    );
    const sessionNeedsSave = sessionFp !== lastSavedSessionFingerprintRef.current;

    const hairGlbFp = JSON.stringify(externalConfig);
    const accGlbFp = JSON.stringify(externalAccessoryConfig);
    const canSyncHairGlb = Boolean(
      externalConfig.enabled &&
        externalConfig.activeId &&
        externalConfig.activeId !== BUNDLED_PERMANENT_CHARACTER.externalConfig.activeId &&
        !activePresetLocked &&
        hairGlbFp !== lastSavedHairGlbFpRef.current &&
        storedHairsRef.current.some((r) => r.id === externalConfig.activeId)
    );
    const canSyncAccGlb = Boolean(
      externalAccessoryConfig.enabled &&
        externalAccessoryConfig.activeId &&
        !activePresetLocked &&
        accGlbFp !== lastSavedAccGlbFpRef.current &&
        storedAccessoriesRef.current.some((r) => r.id === externalAccessoryConfig.activeId)
    );

    if (!sessionNeedsSave && !charNeedsAutoSave && !canSyncHairGlb && !canSyncAccGlb) {
      return;
    }

    if (sessionNeedsSave) {
      lastSavedSessionFingerprintRef.current = sessionFp;
      pendingSessionDebounceRef.current = true;
      window.clearTimeout(idbSaveTimerRef.current);
      idbSaveTimerRef.current = window.setTimeout(() => {
        pendingSessionDebounceRef.current = false;
        saveStudioSessionToLocalSync(snapshot);
        void trackIdbWrite(() => saveStudioSessionToIdb(snapshot)).catch(() => {});
      }, 260);
    }

    // Keep per-GLB record config synced automatically ONLY when config genuinely changed
    window.clearTimeout(glbConfigSyncTimerRef.current);
    if (canSyncHairGlb && externalConfig.activeId) {
      const activeId = externalConfig.activeId;
      lastSavedHairGlbFpRef.current = hairGlbFp;
      pendingGlbDebounceRef.current = true;
      glbConfigSyncTimerRef.current = window.setTimeout(() => {
        pendingGlbDebounceRef.current = false;
        const rec = storedHairsRef.current.find((r) => r.id === activeId);
        if (!rec || rec.id === BUNDLED_PERMANENT_CHARACTER.externalConfig.activeId) {
          refreshSaveStatus();
          return;
        }
        const updatedRec: StoredGlbHairRecord = {
          ...rec,
          config: sanitizeExternalHairConfig({
            ...externalConfig,
            enabled: true,
            activeId: rec.id,
            fileName: rec.fileName,
          }),
          updatedAt: Date.now(),
        };
        storedHairsRef.current = storedHairsRef.current.map((r) =>
          r.id === rec.id ? updatedRec : r
        );
        void trackIdbWrite(() => saveStoredGlbHair(updatedRec)).catch(() => {});
      }, 260);
    } else {
      pendingGlbDebounceRef.current = false;
    }

    // Keep per-GLB accessory config synced automatically ONLY when config genuinely changed
    window.clearTimeout(accConfigSyncTimerRef.current);
    if (canSyncAccGlb && externalAccessoryConfig.activeId) {
      const activeAccId = externalAccessoryConfig.activeId;
      lastSavedAccGlbFpRef.current = accGlbFp;
      pendingAccGlbDebounceRef.current = true;
      accConfigSyncTimerRef.current = window.setTimeout(() => {
        pendingAccGlbDebounceRef.current = false;
        const rec = storedAccessoriesRef.current.find((r) => r.id === activeAccId);
        if (!rec) {
          refreshSaveStatus();
          return;
        }
        const updatedRec: StoredGlbAccessoryRecord = {
          ...rec,
          config: sanitizeExternalAccessoryConfig({
            ...externalAccessoryConfig,
            enabled: true,
            activeId: rec.id,
            fileName: rec.fileName,
          }),
          updatedAt: Date.now(),
        };
        storedAccessoriesRef.current = storedAccessoriesRef.current.map((r) =>
          r.id === rec.id ? updatedRec : r
        );
        void trackIdbWrite(() => saveStoredGlbAccessory(updatedRec)).catch(() => {});
      }, 260);
    } else {
      pendingAccGlbDebounceRef.current = false;
    }

    // Auto-Save active unlocked character to IndexedDB + Project Source Files (without re-uploading unchanged GLBs)
    window.clearTimeout(characterAutoSaveTimerRef.current);
    if (charNeedsAutoSave && activeTargetPreset) {
      const targetCharId = activeTargetPreset.id;
      const targetCharFp = charFp;
      const liveSnapshotForChar = snapshot;
      pendingCharacterDebounceRef.current = true;
      characterAutoSaveTimerRef.current = window.setTimeout(() => {
        pendingCharacterDebounceRef.current = false;
        const prevQueue =
          autoSaveChainByCharRef.current.get(targetCharId) ?? Promise.resolve();
        const nextQueue = prevQueue
          .catch(() => {})
          .then(async () => {
            if (
              !isMountedRef.current ||
              lockBusyRef.current.has(targetCharId) ||
              deletingPresetIdsRef.current.has(targetCharId) ||
              deletedIdsRef.current.has(targetCharId)
            ) {
              refreshSaveStatus();
              return;
            }
            const currentPreset = presetsRef.current.find((p) => p.id === targetCharId);
            if (!currentPreset || currentPreset.locked) {
              refreshSaveStatus();
              return;
            }
            lastSavedPresetFingerprintRef.current.set(targetCharId, targetCharFp);

            const activeRec = findActiveGlbRecord(liveSnapshotForChar.externalConfig);
            const clothRec = await resolveClothingBinaryForOutfit(
              liveSnapshotForChar.outfitStyle,
              currentPreset
            );
            const accRec = liveSnapshotForChar.externalAccessoryConfig
              ? findActiveAccessoryRecord(liveSnapshotForChar.externalAccessoryConfig) ??
                currentPreset.accessoryRecord ??
                null
              : null;

            const nextStorageVersion = (currentPreset.storageVersion ?? 1) + 1;
            const updatedPreset = buildPresetFromSnapshot(
              currentPreset.id,
              currentPreset.name,
              false,
              liveSnapshotForChar,
              activeRec,
              {
                characterType: liveSnapshotForChar.characterType,
                thumbnail: currentPreset.thumbnail || '',
                isPermanentSource: currentPreset.isPermanentSource,
                assetIntegrity: currentPreset.assetIntegrity,
                createdAt: currentPreset.createdAt,
                lockedVersion: currentPreset.lockedVersion ?? 0,
                storageVersion: nextStorageVersion,
                lastLockedSnapshot: currentPreset.lastLockedSnapshot ?? null,
                glbAssetUrl: currentPreset.glbAssetUrl ?? null,
                clothingRecord: clothRec,
                clothingGlbAssetUrl: currentPreset.clothingGlbAssetUrl ?? null,
                accessoryRecord: accRec,
                accessoryGlbAssetUrl: currentPreset.accessoryGlbAssetUrl ?? null,
              }
            );

            await trackIdbWrite(async () => {
              const latestList = presetsRef.current.map((p) =>
                p.id === targetCharId ? updatedPreset : p
              );
              presetsRef.current = latestList;
              setPresets(latestList);
              persistCustomPresetsLocal(latestList);
              await saveCustomPresetsToIdb(latestList);
              if (updatedPreset.id === STANDARD_MAIN_PRESET_ID) {
                await saveStandardMainPresetToStorage(updatedPreset);
              }
              await syncPresetToUnifiedLibrary(updatedPreset, false);
            });

            if (updatedPreset.isPermanentSource || filePersistenceSupported !== false) {
              await trackDiskWrite(async () => {
                const res = await commitPermanentSourceCharacter(updatedPreset, activeRec, {
                  skipUnchangedAssets: true,
                  expectedStorageVersion: currentPreset.storageVersion,
                  clothingRecord: clothRec,
                  accessoryRecord: accRec,
                });
                if (!res.ok) {
                  throw new Error(
                    res.error || 'Gagal auto-save karakter ke file proyek.'
                  );
                }
                if (res.persistedToSource) {
                  const verifiedPerm = Boolean(
                    res.isPermanentSource && res.assetIntegrity?.verified !== false
                  );
                  const latestCurrent = presetsRef.current.find((p) => p.id === targetCharId);
                  if (latestCurrent && !latestCurrent.locked) {
                    const syncedPreset: CharacterPreset = {
                      ...latestCurrent,
                      storageVersion: res.storageVersion ?? latestCurrent.storageVersion,
                      glbAssetUrl: res.glbAssetUrl ?? latestCurrent.glbAssetUrl ?? null,
                      clothingGlbAssetUrl:
                        res.clothingGlbAssetUrl ?? latestCurrent.clothingGlbAssetUrl ?? null,
                      accessoryGlbAssetUrl:
                        res.accessoryGlbAssetUrl ?? latestCurrent.accessoryGlbAssetUrl ?? null,
                      isPermanentSource: verifiedPerm,
                      ...(res.assetIntegrity ? { assetIntegrity: res.assetIntegrity } : {}),
                    };
                    const syncedList = presetsRef.current.map((p) =>
                      p.id === targetCharId ? syncedPreset : p
                    );
                    presetsRef.current = syncedList;
                    setPresets(syncedList);
                    persistCustomPresetsLocal(syncedList);
                    await saveCustomPresetsToIdb(syncedList);
                    if (syncedPreset.id === STANDARD_MAIN_PRESET_ID) {
                      await saveStandardMainPresetToStorage(syncedPreset);
                    }
                  }
                } else if (res.filePersistenceSupported === false) {
                  setFilePersistenceSupported(false);
                }
              });
            }
          })
          .catch(() => {
            // Errors are surfaced via saveStatus='error' + saveError while preserving IDB & local state
          })
          .finally(() => {
            if (autoSaveChainByCharRef.current.get(targetCharId) === nextQueue) {
              autoSaveChainByCharRef.current.delete(targetCharId);
            }
            refreshSaveStatus();
          });
        autoSaveChainByCharRef.current.set(targetCharId, nextQueue);
      }, 420);
    } else {
      pendingCharacterDebounceRef.current = false;
    }

    refreshSaveStatus();
  }, [
    sessionRestored,
    head,
    accessories,
    externalAccessoryConfig,
    faceStyle,
    eyeConfig,
    gaze,
    autoBlink,
    expression,
    expressionIntensity,
    externalConfig,
    skinColor,
    outfitStyle,
    outfitFitting,
    outfitFittingMap,
    customOutfitFitMap,
    bodyProfile,
    characterType,
    bodyScale,
    motionMode,
    dockCollapsed,
    hairPanelOpen,
    customizerTab,
    editingImportedId,
    activePresetId,
    cameraPose,
    activeView,
    filePersistenceSupported,
    findActiveAccessoryRecord,
    findActiveGlbRecord,
    refreshSaveStatus,
    resolveClothingBinaryForOutfit,
    syncPresetToUnifiedLibrary,
    trackDiskWrite,
    trackIdbWrite,
  ]);

  const commitSessionSnapshotNow = useCallback(
    (patch: Partial<StudioSessionSnapshot>) => {
      if (!canAutoSaveRef.current) return;
      window.clearTimeout(idbSaveTimerRef.current);
      pendingSessionDebounceRef.current = false;
      const liveCam = viewportRef.current?.getCameraPose();
      const base = latestSnapshotRef.current;
      const nextSnap: StudioSessionSnapshot = {
        ...base,
        ...patch,
        updatedAt: Date.now(),
        camera: patch.camera ?? {
          ...base.camera,
          pos: liveCam ? liveCam.pos : base.camera.pos,
          target: liveCam ? liveCam.target : base.camera.target,
        },
      };
      latestSnapshotRef.current = nextSnap;
      lastSavedSessionFingerprintRef.current = computeSessionContentFingerprint(nextSnap);
      saveStudioSessionToLocalSync(nextSnap);
      void trackIdbWrite(() => saveStudioSessionToIdb(nextSnap)).catch(() => {});
    },
    [trackIdbWrite]
  );

  // Flush latest state synchronously on tab/preview switch, pagehide, beforeunload, or React unmount
  useEffect(() => {
    const flushNow = () => {
      if (!canAutoSaveRef.current) return;
      window.clearTimeout(idbSaveTimerRef.current);
      window.clearTimeout(glbConfigSyncTimerRef.current);
      window.clearTimeout(accConfigSyncTimerRef.current);
      window.clearTimeout(characterAutoSaveTimerRef.current);
      pendingSessionDebounceRef.current = false;
      pendingGlbDebounceRef.current = false;
      pendingAccGlbDebounceRef.current = false;
      pendingCharacterDebounceRef.current = false;

      const liveCam = viewportRef.current?.getCameraPose();
      const current = latestSnapshotRef.current;
      const flushed: StudioSessionSnapshot = {
        ...current,
        updatedAt: Date.now(),
        camera: {
          ...current.camera,
          pos: liveCam ? liveCam.pos : current.camera.pos,
          target: liveCam ? liveCam.target : current.camera.target,
        },
      };
      latestSnapshotRef.current = flushed;
      saveStudioSessionToLocalSync(flushed);
      void trackIdbWrite(() => flushStudioSessionToIdbSync(flushed)).catch(() => {});

      if (flushed.externalConfig.enabled && flushed.externalConfig.activeId) {
        flushActiveGlbRecordNow(flushed.externalConfig, true);
      }
      if (flushed.externalAccessoryConfig?.enabled && flushed.externalAccessoryConfig.activeId) {
        flushActiveAccessoryRecordNow(flushed.externalAccessoryConfig, true);
      }
      if (episodeDraftHydratedRef.current) {
        flushEpisodeDraftToIdbSync(storyboardDraftRef.current);
        if (activeEpisodeRef.current) {
          flushEpisodeToIdbSync(activeEpisodeRef.current);
        }
        saveEpisodeIndexLocalSync(episodesRef.current, activeEpisodeIdRef.current);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };

    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      flushNow();
      isMountedRef.current = false;
      window.clearTimeout(idbSaveTimerRef.current);
      window.clearTimeout(glbConfigSyncTimerRef.current);
      window.clearTimeout(accConfigSyncTimerRef.current);
      window.clearTimeout(characterAutoSaveTimerRef.current);
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [flushActiveAccessoryRecordNow, flushActiveGlbRecordNow, trackIdbWrite]);

  const handleCameraChange = useCallback((az: number, dist: number) => {
    setAzimuthDeg(az);
    setDistance(dist);
  }, []);

  const handleCameraPoseChange = useCallback(
    (
      pos: [number, number, number],
      target: [number, number, number],
      isUserAdjustment?: boolean
    ) => {
      setCameraPose((prev) => {
        if (
          prev.pos[0] === pos[0] &&
          prev.pos[1] === pos[1] &&
          prev.pos[2] === pos[2] &&
          prev.target[0] === target[0] &&
          prev.target[1] === target[1] &&
          prev.target[2] === target[2]
        ) {
          return prev;
        }
        return { pos, target };
      });
      if (isUserAdjustment) {
        setActiveView(null);
      }
    },
    []
  );

  // Protect ANY locked character preset from accidental overwrite when editing preview
  const isPresetLockedById = useCallback((id: string | null) => {
    if (!id) return false;
    return Boolean(presetsRef.current.find((p) => p.id === id)?.locked);
  }, []);

  const detachIfLockedPreset = useCallback(() => {
    setActivePresetId((prev) => (isPresetLockedById(prev) ? null : prev));
  }, [isPresetLockedById]);

  const captureCompactThumbnail = useCallback(async (): Promise<string> => {
    const raw = viewportRef.current?.captureSnapshot();
    if (!raw) return '';
    return resizeDataUrlThumbnail(raw, 240);
  }, []);

  const handleHeadChange = (next: HeadConfig) => {
    setHead(next);
    detachIfLockedPreset();
    pushAppearance(next, accessories, externalConfig, externalAsset);
  };

  const handleSelectHeadPreset = (shape: HeadShapeId) => {
    const found = HEAD_SHAPE_PRESETS.find((p) => p.id === shape);
    if (!found) return;
    const nextHead = { ...found.config };
    setHead(nextHead);
    detachIfLockedPreset();
    pushAppearance(nextHead, accessories, externalConfig, externalAsset);
  };

  const handleUnequipExternalHair = () => {
    if (externalConfig.enabled && externalConfig.activeId) {
      flushActiveGlbRecordNow(externalConfig, false);
    }
    const nextExt: ExternalHairConfig = { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
    setExternalAsset(null);
    setExternalConfig(nextExt);
    setEditingImportedId(null);
    const shouldDetach = isPresetLockedById(activePresetId);
    const nextActiveId = shouldDetach ? null : activePresetId;
    if (shouldDetach) setActivePresetId(null);
    pushAppearance(head, accessories, nextExt, null);
    commitSessionSnapshotNow({
      externalConfig: nextExt,
      editingImportedId: null,
      activePresetId: nextActiveId,
    });
  };

  const handleAccessoriesChange = (next: AccessoryConfig) => {
    setAccessories(next);
    detachIfLockedPreset();
    pushAppearance(head, next, externalConfig, externalAsset);
  };

  const handleExternalConfigChange = (next: ExternalHairConfig) => {
    const sanitized = sanitizeExternalHairConfig(next);
    setExternalConfig(sanitized);
    detachIfLockedPreset();
    if (
      sanitized.activeId &&
      sanitized.activeId !== BUNDLED_PERMANENT_CHARACTER.externalConfig.activeId
    ) {
      const updatedList = storedHairsRef.current.map((item) =>
        item.id === sanitized.activeId ? { ...item, config: sanitized } : item
      );
      storedHairsRef.current = updatedList;
      setStoredHairs(updatedList);
    }
    pushAppearance(head, accessories, sanitized, externalAsset);
  };

  const handleUploadExternalFile = async (file: File) => {
    if (externalConfig.enabled && externalConfig.activeId) {
      flushActiveGlbRecordNow(externalConfig, false);
    }
    setExternalLoading(true);
    setExternalError(null);
    try {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
        throw new Error('Format file harus .glb atau .gltf.');
      }
      const buffer = await file.arrayBuffer();
      if (!isValidGltfOrGlbBuffer(buffer, file.name)) {
        throw new Error('File GLB/GLTF rusak atau bukan format glTF biner yang valid.');
      }
      const loaded = await loadExternalHairFromBuffer(buffer.slice(0), file.name);
      const id = `glb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const autoCfg = createAutoFittedExternalConfig(
        {
          enabled: true,
          activeId: id,
          fileName: file.name,
        },
        loaded
      );
      const thumbnail = getExternalHairThumbnail(head, loaded, autoCfg);
      const now = Date.now();
      let record: StoredGlbHairRecord = {
        id,
        name: cleanGlbDisplayName(file.name),
        fileName: file.name,
        mimeType: file.type || 'model/gltf-binary',
        buffer,
        config: autoCfg,
        thumbnail,
        isPermanentSource: false,
        createdAt: now,
        updatedAt: now,
      };

      await trackIdbWrite(() => saveStoredGlbHair(record));
      assetCacheRef.current.set(id, loaded);

      // Persist GLB hair physically into project assets + Modular Library
      const hairAssetId = makeSafeModularId('hair_glb', id);
      const hairModItem: ModularLibraryItem = {
        id,
        category: 'hair',
        name: record.name,
        subtitle: record.fileName,
        source: 'user',
        locked: false,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        thumbnail: thumbnail || undefined,
        assetRefs: [hairAssetId],
        payload: {
          externalConfig: autoCfg,
          fileName: record.fileName,
          mimeType: record.mimeType,
          headBoneBinding: 'head',
          hairAssetId,
        },
      };
      const hairBin: ModularBinaryAsset = {
        assetId: hairAssetId,
        fileName: record.fileName,
        mimeType: record.mimeType,
        buffer: buffer.slice(0),
      };
      modularBinariesRef.current.set(hairAssetId, hairBin);

      const modRes = await saveModularLibraryItemUnified(hairModItem, [hairBin], {
        persistToSource: true,
      });
      const savedUrl = modRes.item.assetUrlMap?.[hairAssetId]?.url ?? null;
      const persistedOk = Boolean(
        modRes.persistedToSource &&
          modRes.item.isPermanentSource &&
          savedUrl &&
          !savedUrl.startsWith('blob:')
      );
      if (!modRes.persistedToSource) {
        setFilePersistenceSupported(false);
      }
      if (persistedOk && savedUrl) {
        record = {
          ...record,
          assetUrl: savedUrl,
          isPermanentSource: true,
        };
        await trackIdbWrite(() => saveStoredGlbHair(record)).catch(() => {});
      }
      const nextModList = [
        ...modularUserItemsRef.current.filter((i) => !(i.category === 'hair' && i.id === id)),
        modRes.item,
      ];
      modularUserItemsRef.current = nextModList;
      setModularUserItems(nextModList);

      // Automatically disable all previous procedural hair & accessories (zero stacking)
      const clearedAcc: AccessoryConfig = { ...EMPTY_ACCESSORY_CONFIG };
      const nextStored = [...storedHairsRef.current, record];
      storedHairsRef.current = nextStored;
      setAccessories(clearedAcc);
      setStoredHairs(nextStored);
      setExternalAsset(loaded);
      setExternalConfig(autoCfg);
      setEditingImportedId(null);
      const shouldDetach = isPresetLockedById(activePresetId);
      const nextActiveId = shouldDetach ? null : activePresetId;
      if (shouldDetach) setActivePresetId(null);
      pushAppearance(head, clearedAcc, autoCfg, loaded);
      commitSessionSnapshotNow({
        accessories: clearedAcc,
        externalConfig: autoCfg,
        editingImportedId: null,
        activePresetId: nextActiveId,
      });
    } catch (err) {
      setExternalError(err instanceof Error ? err.message : 'Gagal memuat aset rambut 3D.');
    } finally {
      setExternalLoading(false);
    }
  };

  const handleSelectImportedHair = async (id: string) => {
    if (externalConfig.enabled && externalConfig.activeId && externalConfig.activeId !== id) {
      flushActiveGlbRecordNow(externalConfig, false);
    }
    const record = storedHairsRef.current.find((item) => item.id === id);
    if (!record) return;
    setExternalLoading(true);
    setExternalError(null);
    try {
      const loaded = await getOrLoadCachedAsset(record);
      const clearedAcc: AccessoryConfig = { ...EMPTY_ACCESSORY_CONFIG };
      const nextCfg = sanitizeExternalHairConfig({
        ...record.config,
        enabled: true,
        activeId: record.id,
        fileName: record.fileName,
      });
      setAccessories(clearedAcc);
      setExternalAsset(loaded);
      setExternalConfig(nextCfg);
      const shouldDetach = isPresetLockedById(activePresetId);
      const nextActiveId = shouldDetach ? null : activePresetId;
      if (shouldDetach) setActivePresetId(null);
      pushAppearance(head, clearedAcc, nextCfg, loaded);
      commitSessionSnapshotNow({
        accessories: clearedAcc,
        externalConfig: nextCfg,
        activePresetId: nextActiveId,
      });
    } catch (err) {
      setExternalError(err instanceof Error ? err.message : 'Gagal memuat rambut tersimpan.');
    } finally {
      setExternalLoading(false);
    }
  };

  const handleStartEditImportedHair = async (id: string) => {
    if (!externalConfig.enabled || externalConfig.activeId !== id) {
      await handleSelectImportedHair(id);
    }
    setEditingImportedId(id);
  };

  const handleAutoFitExternalHair = () => {
    if (!externalAsset || !externalConfig.activeId) return;
    const fitted = createAutoFittedExternalConfig(
      {
        enabled: true,
        activeId: externalConfig.activeId,
        fileName: externalConfig.fileName,
        materialMode: externalConfig.materialMode,
        color: externalConfig.color,
        roughness: externalConfig.roughness,
        metalness: externalConfig.metalness,
      },
      externalAsset
    );
    const prevValidation = validateExternalHairFit(externalAsset, externalConfig, head);
    const nextValidation = validateExternalHairFit(externalAsset, fitted, head);
    if (prevValidation.score > nextValidation.score && prevValidation.score >= 85) {
      setExternalError('Pengaturan rambut saat ini dipertahankan karena sudah lebih pas.');
      return;
    }
    setExternalError(null);
    detachIfLockedPreset();
    handleExternalConfigChange(fitted);
  };

  const handleResetExternalTransform = () => {
    if (!externalConfig.activeId) return;
    const resetCfg = createAutoFittedExternalConfig(
      {
        enabled: true,
        activeId: externalConfig.activeId,
        fileName: externalConfig.fileName,
        materialMode: externalConfig.materialMode,
        color: externalConfig.color,
        roughness: externalConfig.roughness,
        metalness: externalConfig.metalness,
      },
      externalAsset
    );
    detachIfLockedPreset();
    handleExternalConfigChange(resetCfg);
  };

  const handleSaveExternalSettings = async () => {
    const targetId = editingImportedId ?? externalConfig.activeId;
    if (!targetId) return;
    const existing = storedHairsRef.current.find((r) => r.id === targetId);
    if (!existing) return;

    try {
      const asset = await getOrLoadCachedAsset(existing);
      const nextCfg = sanitizeExternalHairConfig({
        ...externalConfig,
        enabled: true,
        activeId: targetId,
        fileName: existing.fileName,
      });
      const updatedThumb = getExternalHairThumbnail(head, asset, nextCfg);
      const updatedRecord: StoredGlbHairRecord = {
        ...existing,
        config: nextCfg,
        thumbnail: updatedThumb,
        updatedAt: Date.now(),
      };
      window.clearTimeout(glbConfigSyncTimerRef.current);
      pendingGlbDebounceRef.current = false;
      await trackIdbWrite(() => saveStoredGlbHair(updatedRecord));
      commitSessionSnapshotNow({ externalConfig: nextCfg });

      const hairAssetId = makeSafeModularId('hair_glb', updatedRecord.id);
      const hairBin: ModularBinaryAsset = {
        assetId: hairAssetId,
        fileName: updatedRecord.fileName,
        mimeType: updatedRecord.mimeType,
        buffer: updatedRecord.buffer.slice(0),
      };
      const modHair: ModularLibraryItem = {
        id: updatedRecord.id,
        category: 'hair',
        name: updatedRecord.name,
        subtitle: updatedRecord.fileName,
        source: updatedRecord.isBundled ? 'builtin' : 'user',
        locked: false,
        schemaVersion: 1,
        createdAt: updatedRecord.createdAt || Date.now(),
        updatedAt: updatedRecord.updatedAt,
        thumbnail: updatedThumb || undefined,
        assetRefs: [hairAssetId],
        payload: {
          externalConfig: nextCfg,
          fileName: updatedRecord.fileName,
          mimeType: updatedRecord.mimeType,
          headBoneBinding: 'head',
          hairAssetId,
        },
      };
      modularBinariesRef.current.set(hairAssetId, hairBin);
      const modRes = await saveModularLibraryItemUnified(modHair, [hairBin], {
        persistToSource: true,
      });
      const savedUrl = modRes.item.assetUrlMap?.[hairAssetId]?.url ?? updatedRecord.assetUrl ?? null;
      const persistedOk = Boolean(
        modRes.persistedToSource &&
          modRes.item.isPermanentSource &&
          savedUrl &&
          !savedUrl.startsWith('blob:')
      );
      if (!modRes.persistedToSource) {
        setFilePersistenceSupported(false);
      }
      const finalRecord: StoredGlbHairRecord = {
        ...updatedRecord,
        ...(savedUrl ? { assetUrl: savedUrl } : {}),
        isPermanentSource: persistedOk,
      };
      await trackIdbWrite(() => saveStoredGlbHair(finalRecord)).catch(() => {});
      const updatedList = storedHairsRef.current.map((r) =>
        r.id === targetId ? finalRecord : r
      );
      storedHairsRef.current = updatedList;
      setStoredHairs(updatedList);
      const nextModList = [
        ...modularUserItemsRef.current.filter(
          (i) => !(i.category === 'hair' && i.id === modRes.item.id)
        ),
        modRes.item,
      ];
      modularUserItemsRef.current = nextModList;
      setModularUserItems(nextModList);

      setImportedSavedNotice(true);
      window.setTimeout(() => setImportedSavedNotice(false), 1600);
    } catch (err) {
      setExternalError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan rambut.');
    }
  };

  const handleRenameImportedHair = async (id: string, nextName: string) => {
    const existing = storedHairsRef.current.find((r) => r.id === id);
    if (!existing) return;
    const updatedRecord: StoredGlbHairRecord = {
      ...existing,
      name: nextName,
      updatedAt: Date.now(),
    };
    try {
      await trackIdbWrite(() => saveStoredGlbHair(updatedRecord));
      const updatedList = storedHairsRef.current.map((r) => (r.id === id ? updatedRecord : r));
      storedHairsRef.current = updatedList;
      setStoredHairs(updatedList);
    } catch (err) {
      setExternalError(err instanceof Error ? err.message : 'Gagal mengganti nama rambut.');
    }
  };

  const handleDeleteImportedHair = async (id: string) => {
    const usedByLocked = presetsRef.current.find(
      (p) =>
        p.locked &&
        (p.externalConfig?.activeId === id ||
          p.lastLockedSnapshot?.externalConfig?.activeId === id ||
          p.lastLockedSnapshot?.hairAssetMeta?.id === id)
    );
    if (usedByLocked) {
      setExternalError(
        `Rambut tidak dapat dihapus karena sedang digunakan oleh karakter terkunci "${usedByLocked.name}".`
      );
      return;
    }
    const usedByAnyChar = presetsRef.current.find(
      (p) =>
        p.externalConfig?.activeId === id ||
        p.lastLockedSnapshot?.externalConfig?.activeId === id ||
        p.lastLockedSnapshot?.hairAssetMeta?.id === id
    );
    if (usedByAnyChar) {
      setExternalError(
        `Rambut tidak dapat dihapus karena masih digunakan oleh karakter "${usedByAnyChar.name}".`
      );
      return;
    }
    const modMatch = modularUserItemsRef.current.find(
      (i) => i.category === 'hair' && i.id === id
    );
    if (modMatch?.locked) {
      setExternalError(`Rambut "${modMatch.name}" sedang dikunci.`);
      return;
    }

    if (externalConfig.activeId === id) {
      window.clearTimeout(glbConfigSyncTimerRef.current);
      pendingGlbDebounceRef.current = false;
    }
    try {
      await trackIdbWrite(() => deleteStoredGlbHair(id));
    } catch (err) {
      setExternalError(err instanceof Error ? err.message : 'Gagal menghapus rambut dari penyimpanan.');
      return;
    }

    if (modMatch && !modMatch.locked) {
      setModularUserItems((prev) =>
        prev.filter((i) => !(i.category === 'hair' && i.id === id))
      );
      void deleteModularLibraryItemUnified(modMatch).catch(() => {});
    }

    const cached = assetCacheRef.current.get(id);
    if (cached) {
      cached.dispose();
      assetCacheRef.current.delete(id);
    }

    const nextStored = storedHairsRef.current.filter((r) => r.id !== id);
    storedHairsRef.current = nextStored;
    setStoredHairs(nextStored);
    const nextEditId = editingImportedId === id ? null : editingImportedId;
    if (editingImportedId === id) {
      setEditingImportedId(null);
    }
    if (externalConfig.activeId === id) {
      const nextCfg: ExternalHairConfig = { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
      setExternalAsset(null);
      setExternalConfig(nextCfg);
      pushAppearance(head, accessories, nextCfg, null);
      commitSessionSnapshotNow({
        externalConfig: nextCfg,
        editingImportedId: nextEditId,
      });
    }
  };

  // ---------------------------------------------------------------------------
  // External GLB Accessory Handlers (Head / Torso — persistent without Auto-Fit)
  // ---------------------------------------------------------------------------
  const handleExternalAccessoryConfigChange = (next: ExternalAccessoryConfig) => {
    const sanitized = sanitizeExternalAccessoryConfig(next);
    setExternalAccessoryConfig(sanitized);
    detachIfLockedPreset();
    if (sanitized.activeId) {
      const updatedList = storedAccessoriesRef.current.map((item) =>
        item.id === sanitized.activeId ? { ...item, config: sanitized } : item
      );
      storedAccessoriesRef.current = updatedList;
      setStoredAccessories(updatedList);
    }
    pushAppearance(head, accessories, externalConfig, externalAsset, {
      asset: externalAccessoryAssetRef.current,
      config: sanitized,
    });
  };

  const handleUploadExternalAccessoryFile = async (file: File) => {
    if (externalAccessoryConfig.enabled && externalAccessoryConfig.activeId) {
      flushActiveAccessoryRecordNow(externalAccessoryConfig, false);
    }
    setExternalAccLoading(true);
    setExternalAccError(null);
    try {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
        throw new Error('Format file aksesori harus .glb atau .gltf.');
      }
      const buffer = await file.arrayBuffer();
      if (!isValidGltfOrGlbBuffer(buffer, file.name)) {
        throw new Error('File aksesori GLB/glTF rusak atau tidak valid.');
      }
      const loaded = await loadGltfAccessoryFromBuffer(buffer.slice(0), file.name);
      const id = `acc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const autoCfg = computeAutoFittedExternalAccessoryConfig(loaded, id, file.name, head);
      const thumbnail = getExternalAccessoryThumbnail(head, loaded, autoCfg);
      const now = Date.now();
      let record: StoredGlbAccessoryRecord = {
        id,
        name: cleanAccessoryDisplayName(file.name),
        fileName: file.name,
        mimeType: file.type || 'model/gltf-binary',
        buffer,
        config: autoCfg,
        thumbnail,
        isPermanentSource: false,
        createdAt: now,
        updatedAt: now,
      };

      await trackIdbWrite(() => saveStoredGlbAccessory(record));
      accAssetCacheRef.current.set(id, loaded);

      const accAssetId = makeSafeModularId('acc_glb', id);
      const accBin: ModularBinaryAsset = {
        assetId: accAssetId,
        fileName: record.fileName,
        mimeType: record.mimeType,
        buffer: buffer.slice(0),
      };
      const accModItem: ModularLibraryItem = {
        id,
        category: 'accessory',
        name: record.name,
        subtitle: record.fileName,
        source: 'user',
        locked: false,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        thumbnail: thumbnail || undefined,
        assetRefs: [accAssetId],
        payload: {
          externalAccessoryConfig: autoCfg,
          fileName: record.fileName,
          mimeType: record.mimeType,
          accessoryAssetId: accAssetId,
        },
      };
      modularBinariesRef.current.set(accAssetId, accBin);

      const modRes = await saveModularLibraryItemUnified(accModItem, [accBin], {
        persistToSource: true,
      });
      const savedUrl = modRes.item.assetUrlMap?.[accAssetId]?.url ?? null;
      const persistedOk = Boolean(
        modRes.persistedToSource &&
          modRes.item.isPermanentSource &&
          savedUrl &&
          !savedUrl.startsWith('blob:')
      );
      if (!modRes.persistedToSource) {
        setFilePersistenceSupported(false);
      }
      if (persistedOk && savedUrl) {
        record = {
          ...record,
          assetUrl: savedUrl,
          isPermanentSource: true,
        };
        await trackIdbWrite(() => saveStoredGlbAccessory(record)).catch(() => {});
      }

      const nextModList = [
        ...modularUserItemsRef.current.filter(
          (i) => !(i.category === 'accessory' && i.id === id)
        ),
        modRes.item,
      ];
      modularUserItemsRef.current = nextModList;
      setModularUserItems(nextModList);

      const nextStored = [...storedAccessoriesRef.current.filter((r) => r.id !== id), record];
      storedAccessoriesRef.current = nextStored;
      setStoredAccessories(nextStored);
      setExternalAccessoryAsset(loaded);
      setExternalAccessoryConfig(autoCfg);
      setEditingImportedAccId(null);

      const shouldDetach = isPresetLockedById(activePresetId);
      const nextActiveId = shouldDetach ? null : activePresetId;
      if (shouldDetach) setActivePresetId(null);

      pushAppearance(head, accessories, externalConfig, externalAsset, {
        asset: loaded,
        config: autoCfg,
      });
      commitSessionSnapshotNow({
        externalAccessoryConfig: autoCfg,
        activePresetId: nextActiveId,
      });
    } catch (err) {
      setExternalAccError(
        err instanceof Error ? err.message : 'Gagal memuat file aksesori 3D.'
      );
    } finally {
      setExternalAccLoading(false);
    }
  };

  const handleSelectImportedAccessory = async (id: string) => {
    if (
      externalAccessoryConfig.enabled &&
      externalAccessoryConfig.activeId &&
      externalAccessoryConfig.activeId !== id
    ) {
      flushActiveAccessoryRecordNow(externalAccessoryConfig, false);
    }
    const record = storedAccessoriesRef.current.find((item) => item.id === id);
    if (!record) return;
    setExternalAccLoading(true);
    setExternalAccError(null);
    try {
      const loaded = await getOrLoadCachedAccessoryAsset(record);
      const nextCfg = sanitizeExternalAccessoryConfig({
        ...record.config,
        enabled: true,
        activeId: record.id,
        fileName: record.fileName,
      });
      setExternalAccessoryAsset(loaded);
      setExternalAccessoryConfig(nextCfg);
      const shouldDetach = isPresetLockedById(activePresetId);
      const nextActiveId = shouldDetach ? null : activePresetId;
      if (shouldDetach) setActivePresetId(null);
      pushAppearance(head, accessories, externalConfig, externalAsset, {
        asset: loaded,
        config: nextCfg,
      });
      commitSessionSnapshotNow({
        externalAccessoryConfig: nextCfg,
        activePresetId: nextActiveId,
      });
    } catch (err) {
      setExternalAccError(
        err instanceof Error ? err.message : 'Gagal memuat aksesori 3D tersimpan.'
      );
    } finally {
      setExternalAccLoading(false);
    }
  };

  const handleUnequipExternalAccessory = () => {
    if (externalAccessoryConfig.enabled && externalAccessoryConfig.activeId) {
      flushActiveAccessoryRecordNow(externalAccessoryConfig, false);
    }
    const nextCfg: ExternalAccessoryConfig = { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG };
    setExternalAccessoryAsset(null);
    setExternalAccessoryConfig(nextCfg);
    setEditingImportedAccId(null);
    const shouldDetach = isPresetLockedById(activePresetId);
    const nextActiveId = shouldDetach ? null : activePresetId;
    if (shouldDetach) setActivePresetId(null);
    pushAppearance(head, accessories, externalConfig, externalAsset, {
      asset: null,
      config: nextCfg,
    });
    commitSessionSnapshotNow({
      externalAccessoryConfig: nextCfg,
      activePresetId: nextActiveId,
    });
  };

  const handleStartEditImportedAccessory = async (id: string) => {
    if (!externalAccessoryConfig.enabled || externalAccessoryConfig.activeId !== id) {
      await handleSelectImportedAccessory(id);
    }
    setEditingImportedAccId(id);
  };

  const handleAutoFitExternalAccessory = () => {
    if (!externalAccessoryAsset || !externalAccessoryConfig.activeId) return;
    const fitted = computeAutoFittedExternalAccessoryConfig(
      externalAccessoryAsset,
      externalAccessoryConfig.activeId,
      externalAccessoryConfig.fileName || 'accessory.glb',
      head,
      externalAccessoryConfig.attachTarget
    );
    const merged: ExternalAccessoryConfig = sanitizeExternalAccessoryConfig({
      ...fitted,
      materialMode: externalAccessoryConfig.materialMode,
      color: externalAccessoryConfig.color,
      roughness: externalAccessoryConfig.roughness,
      metalness: externalAccessoryConfig.metalness,
    });
    setExternalAccError(null);
    detachIfLockedPreset();
    handleExternalAccessoryConfigChange(merged);
  };

  const handleResetExternalAccessoryTransform = () => {
    if (!externalAccessoryAsset || !externalAccessoryConfig.activeId) return;
    const resetCfg = computeAutoFittedExternalAccessoryConfig(
      externalAccessoryAsset,
      externalAccessoryConfig.activeId,
      externalAccessoryConfig.fileName || 'accessory.glb',
      head,
      externalAccessoryConfig.attachTarget
    );
    detachIfLockedPreset();
    handleExternalAccessoryConfigChange(resetCfg);
  };

  const handleSaveExternalAccessorySettings = async () => {
    const targetId = editingImportedAccId ?? externalAccessoryConfig.activeId;
    if (!targetId) return;
    const existing = storedAccessoriesRef.current.find((r) => r.id === targetId);
    if (!existing) return;

    try {
      const asset = await getOrLoadCachedAccessoryAsset(existing);
      const nextCfg = sanitizeExternalAccessoryConfig({
        ...externalAccessoryConfig,
        enabled: true,
        activeId: targetId,
        fileName: existing.fileName,
      });
      const updatedThumb = getExternalAccessoryThumbnail(head, asset, nextCfg);
      const updatedRecord: StoredGlbAccessoryRecord = {
        ...existing,
        config: nextCfg,
        thumbnail: updatedThumb,
        updatedAt: Date.now(),
      };
      window.clearTimeout(accConfigSyncTimerRef.current);
      pendingAccGlbDebounceRef.current = false;
      await trackIdbWrite(() => saveStoredGlbAccessory(updatedRecord));
      commitSessionSnapshotNow({ externalAccessoryConfig: nextCfg });

      const accAssetId = makeSafeModularId('acc_glb', updatedRecord.id);
      const accBin: ModularBinaryAsset = {
        assetId: accAssetId,
        fileName: updatedRecord.fileName,
        mimeType: updatedRecord.mimeType,
        buffer: updatedRecord.buffer.slice(0),
      };
      const modAcc: ModularLibraryItem = {
        id: updatedRecord.id,
        category: 'accessory',
        name: updatedRecord.name,
        subtitle: updatedRecord.fileName,
        source: 'user',
        locked: false,
        schemaVersion: 1,
        createdAt: updatedRecord.createdAt || Date.now(),
        updatedAt: updatedRecord.updatedAt,
        thumbnail: updatedThumb || undefined,
        assetRefs: [accAssetId],
        payload: {
          externalAccessoryConfig: nextCfg,
          fileName: updatedRecord.fileName,
          mimeType: updatedRecord.mimeType,
          accessoryAssetId: accAssetId,
        },
      };
      modularBinariesRef.current.set(accAssetId, accBin);
      const modRes = await saveModularLibraryItemUnified(modAcc, [accBin], {
        persistToSource: true,
      });
      const savedUrl =
        modRes.item.assetUrlMap?.[accAssetId]?.url ?? updatedRecord.assetUrl ?? null;
      const persistedOk = Boolean(
        modRes.persistedToSource &&
          modRes.item.isPermanentSource &&
          savedUrl &&
          !savedUrl.startsWith('blob:')
      );
      if (!modRes.persistedToSource) {
        setFilePersistenceSupported(false);
      }
      const finalRecord: StoredGlbAccessoryRecord = {
        ...updatedRecord,
        ...(savedUrl ? { assetUrl: savedUrl } : {}),
        isPermanentSource: persistedOk,
      };
      await trackIdbWrite(() => saveStoredGlbAccessory(finalRecord)).catch(() => {});
      const updatedList = storedAccessoriesRef.current.map((r) =>
        r.id === targetId ? finalRecord : r
      );
      storedAccessoriesRef.current = updatedList;
      setStoredAccessories(updatedList);
      const nextModList = [
        ...modularUserItemsRef.current.filter(
          (i) => !(i.category === 'accessory' && i.id === modRes.item.id)
        ),
        modRes.item,
      ];
      modularUserItemsRef.current = nextModList;
      setModularUserItems(nextModList);

      setAccImportedSavedNotice(true);
      window.setTimeout(() => setAccImportedSavedNotice(false), 1600);
    } catch (err) {
      setExternalAccError(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan aksesori 3D.'
      );
    }
  };

  const handleRenameImportedAccessory = async (id: string, nextName: string) => {
    const existing = storedAccessoriesRef.current.find((r) => r.id === id);
    if (!existing) return;
    const trimmed = nextName.trim();
    if (!trimmed) return;
    const updatedRecord: StoredGlbAccessoryRecord = {
      ...existing,
      name: trimmed,
      updatedAt: Date.now(),
    };
    try {
      await trackIdbWrite(() => saveStoredGlbAccessory(updatedRecord));
      const updatedList = storedAccessoriesRef.current.map((r) =>
        r.id === id ? updatedRecord : r
      );
      storedAccessoriesRef.current = updatedList;
      setStoredAccessories(updatedList);
    } catch (err) {
      setExternalAccError(
        err instanceof Error ? err.message : 'Gagal mengganti nama aksesori.'
      );
    }
  };

  const handleDeleteImportedAccessory = async (id: string) => {
    const usedByLocked = presetsRef.current.find(
      (p) =>
        p.locked &&
        (p.externalAccessoryConfig?.activeId === id ||
          p.lastLockedSnapshot?.externalAccessoryConfig?.activeId === id ||
          p.lastLockedSnapshot?.accessoryAssetMeta?.id === id)
    );
    if (usedByLocked) {
      setExternalAccError(
        `Aksesori tidak dapat dihapus karena sedang digunakan oleh karakter terkunci "${usedByLocked.name}".`
      );
      return;
    }
    const usedByAnyChar = presetsRef.current.find(
      (p) =>
        p.externalAccessoryConfig?.activeId === id ||
        p.lastLockedSnapshot?.externalAccessoryConfig?.activeId === id ||
        p.lastLockedSnapshot?.accessoryAssetMeta?.id === id
    );
    if (usedByAnyChar) {
      setExternalAccError(
        `Aksesori tidak dapat dihapus karena masih digunakan oleh karakter "${usedByAnyChar.name}".`
      );
      return;
    }
    const modMatch = modularUserItemsRef.current.find(
      (i) => i.category === 'accessory' && i.id === id
    );
    if (modMatch?.locked) {
      setExternalAccError(`Aksesori "${modMatch.name}" sedang dikunci.`);
      return;
    }

    if (externalAccessoryConfig.activeId === id) {
      window.clearTimeout(accConfigSyncTimerRef.current);
      pendingAccGlbDebounceRef.current = false;
    }
    try {
      await trackIdbWrite(() => deleteStoredGlbAccessory(id));
    } catch (err) {
      setExternalAccError(
        err instanceof Error ? err.message : 'Gagal menghapus aksesori dari penyimpanan.'
      );
      return;
    }

    if (modMatch && !modMatch.locked) {
      setModularUserItems((prev) =>
        prev.filter((i) => !(i.category === 'accessory' && i.id === id))
      );
      void deleteModularLibraryItemUnified(modMatch).catch(() => {});
    }

    const cached = accAssetCacheRef.current.get(id);
    if (cached) {
      cached.dispose();
      accAssetCacheRef.current.delete(id);
    }

    const nextStored = storedAccessoriesRef.current.filter((r) => r.id !== id);
    storedAccessoriesRef.current = nextStored;
    setStoredAccessories(nextStored);
    if (editingImportedAccId === id) {
      setEditingImportedAccId(null);
    }
    if (externalAccessoryConfig.activeId === id) {
      const nextCfg: ExternalAccessoryConfig = { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG };
      setExternalAccessoryAsset(null);
      setExternalAccessoryConfig(nextCfg);
      pushAppearance(head, accessories, externalConfig, externalAsset, {
        asset: null,
        config: nextCfg,
      });
      commitSessionSnapshotNow({
        externalAccessoryConfig: nextCfg,
      });
    }
  };

  const handleFaceStyleChange = (next: FaceStyleId) => {
    setFaceStyle(next);
    detachIfLockedPreset();
    viewportRef.current?.setFaceConfig(next, eyeConfig);
  };

  const handleEyeConfigChange = (next: EyeCustomConfig) => {
    setEyeConfig(next);
    detachIfLockedPreset();
    viewportRef.current?.setFaceConfig(faceStyle, next);
  };

  const handleResetEyeConfig = () => {
    const next = { ...DEFAULT_EYE_CUSTOM_CONFIG };
    setEyeConfig(next);
    setGaze({ x: 0, y: 0 });
    detachIfLockedPreset();
    viewportRef.current?.setFaceConfig(faceStyle, next);
    viewportRef.current?.setGaze(0, 0);
  };

  const handleGazeChange = (gx: number, gy: number) => {
    setGaze({ x: gx, y: gy });
    viewportRef.current?.setGaze(gx, gy);
  };

  const handleTriggerBlink = () => {
    viewportRef.current?.triggerBlink();
  };

  const handleToggleAutoBlink = () => {
    const next = !autoBlink;
    setAutoBlink(next);
    viewportRef.current?.setAutoBlink(next);
  };

  const handleBodyProfileChange = (next: BodyProfileId) => {
    const safeNext = sanitizeBodyProfile(next);
    setBodyProfile(safeNext);
    detachIfLockedPreset();
    viewportRef.current?.setBodyProfile(safeNext);
    const activeCustomFit = isCustomClothingId(outfitStyle)
      ? customOutfitFitMapRef.current[outfitStyle]
      : undefined;
    viewportRef.current?.setOutfit(
      outfitStyle,
      outfitFitting,
      safeNext,
      isCustomClothingId(outfitStyle)
        ? { asset: externalClothingAssetRef.current, fit: activeCustomFit }
        : null
    );
  };

  const handleCharacterTypeChange = (type: CharacterTypeId, applyTypeDefaults = true) => {
    const safeType = sanitizeCharacterType(type);
    const spec = CHARACTER_TYPE_SPECS[safeType];
    setCharacterType(safeType);
    detachIfLockedPreset();
    if (applyTypeDefaults) {
      const nextBody = spec.defaultBodyProfile;
      const nextScale = { ...spec.defaultBodyScale };
      setBodyProfile(nextBody);
      setBodyScale(nextScale);
      viewportRef.current?.setBodyProfile(nextBody);
      viewportRef.current?.setBodyScale(nextScale);
      const activeCustomFit = isCustomClothingId(outfitStyle)
        ? customOutfitFitMapRef.current[outfitStyle]
        : undefined;
      viewportRef.current?.setOutfit(
        outfitStyle,
        outfitFitting,
        nextBody,
        isCustomClothingId(outfitStyle)
          ? { asset: externalClothingAssetRef.current, fit: activeCustomFit }
          : null
      );
    }
  };

  const handleBodyScaleChange = (next: BodyScaleVec) => {
    const safeScale = sanitizeBodyScale(next);
    setBodyScale(safeScale);
    detachIfLockedPreset();
    viewportRef.current?.setBodyScale(safeScale);
  };

  const handleResetBodyScaleToTypeDefault = () => {
    const spec = CHARACTER_TYPE_SPECS[characterType];
    const nextScale = { ...spec.defaultBodyScale };
    setBodyScale(nextScale);
    detachIfLockedPreset();
    viewportRef.current?.setBodyScale(nextScale);
  };

  const handleSkinColorChange = (hex: string) => {
    const safeHex = sanitizeSkinColor(hex, DEFAULT_SKIN_COLOR);
    setSkinColor(safeHex);
    detachIfLockedPreset();
    viewportRef.current?.setSkinColor(safeHex);
  };

  const handleUploadClothingFile = async (file: File) => {
    setClothingLoading(true);
    setClothingError(null);
    setClothingNotice(null);
    try {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
        throw new Error('Format file pakaian harus .glb atau .gltf.');
      }
      const buffer = await file.arrayBuffer();
      if (!isValidGltfOrGlbBuffer(buffer, file.name)) {
        throw new Error('File pakaian GLB/glTF rusak atau bukan format glTF yang valid.');
      }
      const loaded = await loadExternalClothingFromBuffer(buffer.slice(0), file.name);
      const now = Date.now();
      const displayName = cleanGlbDisplayName(file.name);
      const id = makeSafeModularId('custom_clothing', `custom_clothing_${now}_${displayName}`);
      const finalId = isCustomClothingId(id) ? id : `custom_clothing_${id}`;
      const clothAssetId = makeSafeModularId('cloth_glb', finalId);
      const previewFit = computeSmartAutoClothingFit(loaded, bodyProfile);
      const thumbnail = getExternalClothingThumbnail(loaded, bodyProfile, previewFit);

      // Save unmodified original asset to Clothing Library WITHOUT auto-equipping
      clothingAssetCacheRef.current.set(finalId, loaded);
      const bin: ModularBinaryAsset = {
        assetId: clothAssetId,
        fileName: file.name,
        mimeType: file.type || 'model/gltf-binary',
        buffer: buffer.slice(0),
      };
      modularBinariesRef.current.set(clothAssetId, bin);

      const modItem: ModularLibraryItem = {
        id: finalId,
        category: 'clothing',
        name: displayName,
        subtitle: file.name,
        source: 'user',
        locked: false,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        thumbnail: thumbnail || undefined,
        assetRefs: [clothAssetId],
        payload: {
          outfitStyle: finalId,
          outfitFitting: { ...DEFAULT_OUTFIT_FITTING },
          fileName: file.name,
          mimeType: bin.mimeType,
          clothingAssetId: clothAssetId,
          garmentScope: loaded.analysis.detectedScope as ClothingGarmentScope,
        },
      };

      const res = await saveModularLibraryItemUnified(modItem, [bin], {
        persistToSource: true,
      });
      if (!res.persistedToSource) {
        setFilePersistenceSupported(false);
      }
      const nextModList = [
        ...modularUserItemsRef.current.filter(
          (i) => !(i.category === 'clothing' && i.id === res.item.id)
        ),
        res.item,
      ];
      modularUserItemsRef.current = nextModList;
      setModularUserItems(nextModList);
      setClothingNotice(
        res.persistedToSource
          ? `Pakaian "${displayName}" disimpan permanen ke aset proyek (belum dipasang). Klik "Pasang Outfit" untuk Smart Auto-Fit pertama kali.`
          : `Pakaian "${displayName}" disimpan ke IndexedDB (belum dipasang). Klik "Pasang Outfit" untuk Smart Auto-Fit pertama kali.`
      );
      window.setTimeout(() => setClothingNotice(null), 4000);
    } catch (err) {
      setClothingError(err instanceof Error ? err.message : 'Gagal mengimpor file pakaian 3D.');
    } finally {
      setClothingLoading(false);
    }
  };

  const handleOutfitStyleChange = async (next: OutfitId) => {
    const safeId = sanitizeOutfitId(next);
    setClothingError(null);
    detachIfLockedPreset();

    if (!isCustomClothingId(safeId)) {
      const nextFit = sanitizeOutfitFitting(
        outfitFittingMapRef.current[safeId] ??
          (safeId === outfitStyle ? outfitFitting : getDefaultOutfitFitting(safeId))
      );
      setOutfitStyle(safeId);
      setOutfitFitting(nextFit);
      setExternalClothingAsset(null);
      setOutfitComposition((prev) => ({
        ...prev,
        mode: 'full_outfit',
        baseOutfitId: safeId,
        slots: {},
      }));
      viewportRef.current?.setOutfit(safeId, nextFit, bodyProfile, null);
      return;
    }

    setClothingLoading(true);
    try {
      const activePreset = activePresetId
        ? presetsRef.current.find((p) => p.id === activePresetId) ?? null
        : null;
      const loaded = await resolveOrLoadClothingAsset(
        safeId,
        activePreset
          ? {
              characterId: activePreset.id,
              clothingRecord: activePreset.clothingRecord ?? null,
              clothingGlbAssetUrl: activePreset.clothingGlbAssetUrl ?? null,
            }
          : undefined
      );
      if (!loaded) {
        throw new Error('Model pakaian 3D impor tidak ditemukan di penyimpanan.');
      }
      // Run Smart Auto Outfit Fit ONLY on first equip onto this character
      const existingFit = customOutfitFitMapRef.current[safeId];
      const resolvedCustomFit = existingFit
        ? sanitizeCustomClothingFit(existingFit)
        : computeSmartAutoClothingFit(loaded, bodyProfile);

      if (!existingFit) {
        const nextCustomMap = {
          ...customOutfitFitMapRef.current,
          [safeId]: resolvedCustomFit,
        };
        customOutfitFitMapRef.current = nextCustomMap;
        setCustomOutfitFitMap(nextCustomMap);
        setClothingNotice(
          `Smart Auto-Fit dijalankan untuk "${cleanGlbDisplayName(loaded.fileName)}" pada karakter ini.`
        );
        window.setTimeout(() => setClothingNotice(null), 3200);
      }

      setOutfitStyle(safeId);
      setExternalClothingAsset(loaded);
      viewportRef.current?.setOutfit(safeId, outfitFitting, bodyProfile, {
        asset: loaded,
        fit: resolvedCustomFit,
      });
    } catch (err) {
      setClothingError(err instanceof Error ? err.message : 'Gagal memasang pakaian impor 3D.');
    } finally {
      setClothingLoading(false);
    }
  };

  const handleOutfitFittingChange = (next: OutfitFittingConfig) => {
    const safeFit = sanitizeOutfitFitting(next);
    const nextMap = {
      ...outfitFittingMapRef.current,
      [outfitStyle]: safeFit,
    };
    outfitFittingMapRef.current = nextMap;
    setOutfitFitting(safeFit);
    setOutfitFittingMap(nextMap);
    detachIfLockedPreset();
    if (isProceduralOutfitId(outfitStyle)) {
      viewportRef.current?.setOutfit(outfitStyle, safeFit, bodyProfile);
    }
  };

  const handleResetOutfitFitting = () => {
    const resetFit = getDefaultOutfitFitting(outfitStyle);
    const nextMap = {
      ...outfitFittingMapRef.current,
      [outfitStyle]: resetFit,
    };
    outfitFittingMapRef.current = nextMap;
    setOutfitFitting(resetFit);
    setOutfitFittingMap(nextMap);
    detachIfLockedPreset();
    if (isProceduralOutfitId(outfitStyle)) {
      viewportRef.current?.setOutfit(outfitStyle, resetFit, bodyProfile);
    }
  };

  const handleCustomClothingFitChange = (next: CustomClothingFitConfig) => {
    if (!isCustomClothingId(outfitStyle)) return;
    const safeFit = sanitizeCustomClothingFit(next);
    const nextMap = {
      ...customOutfitFitMapRef.current,
      [outfitStyle]: safeFit,
    };
    customOutfitFitMapRef.current = nextMap;
    setCustomOutfitFitMap(nextMap);
    detachIfLockedPreset();
    if (externalClothingAssetRef.current) {
      viewportRef.current?.setOutfit(outfitStyle, outfitFitting, bodyProfile, {
        asset: externalClothingAssetRef.current,
        fit: safeFit,
      });
    }
  };

  const handleReAutoFitCustomClothing = () => {
    if (!isCustomClothingId(outfitStyle) || !externalClothingAssetRef.current) return;
    const fitted = computeSmartAutoClothingFit(externalClothingAssetRef.current, bodyProfile);
    handleCustomClothingFitChange(fitted);
    setClothingNotice('Smart Auto-Fit dijalankan ulang sesuai proporsi tubuh aktif.');
    window.setTimeout(() => setClothingNotice(null), 2600);
  };

  // ---------------- P2.2.0 Advanced Permanent Clothing Library V2 Handlers ----------------
  const unifiedClothingCatalog = useMemo(
    () => buildUnifiedClothingCatalog(allModularItems),
    [allModularItems]
  );
  const unifiedCatalogById = useMemo(() => {
    const m = new Map<string, ClothingAssetMetadata>();
    for (const item of unifiedClothingCatalog) m.set(item.id, item);
    return m;
  }, [unifiedClothingCatalog]);

  const p220CompJsonRef = useRef<string>('');
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const serialized = JSON.stringify(outfitComposition);
        if (serialized === p220CompJsonRef.current) return;
        p220CompJsonRef.current = serialized;
        window.localStorage.setItem('kiboverse_p220_composition_v1', serialized);
      } catch {
        // ignore storage quota errors
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [outfitComposition]);

  const p220SmartFitJsonRef = useRef<string>('');
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const serialized = JSON.stringify(smartFitV2Map);
        if (serialized === p220SmartFitJsonRef.current) return;
        p220SmartFitJsonRef.current = serialized;
        window.localStorage.setItem('kiboverse_p220_smartfit_v2', serialized);
      } catch {
        // ignore storage quota errors
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [smartFitV2Map]);

  const p220FavJsonRef = useRef<string>('');
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const serialized = JSON.stringify(Array.from(favoriteClothingIds));
        if (serialized === p220FavJsonRef.current) return;
        p220FavJsonRef.current = serialized;
        window.localStorage.setItem('kiboverse_p220_favorites_v1', serialized);
      } catch {
        // ignore storage quota errors
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [favoriteClothingIds]);

  const flashV2Notice = (msg: string, ms = 3600) => {
    setClothingV2Notice(msg);
    setClothingV2Error(null);
    window.setTimeout(() => setClothingV2Notice(null), ms);
  };

  const applyCompositionToViewport = async (
    nextComp: ActiveOutfitComposition,
    nextFitMap: Record<string, SmartFitV2Config> = smartFitV2MapRef.current
  ) => {
    // Sync head accessory toggles with existing accessoriesEngine
    if (Object.keys(nextComp.headAccessories).length > 0) {
      const nextHeadAcc = { ...accessories, ...nextComp.headAccessories };
      setAccessories(nextHeadAcc);
      viewportRef.current?.setAppearance(
        head,
        nextHeadAcc,
        { asset: externalAsset, config: externalConfig },
        { asset: externalAccessoryAsset, config: externalAccessoryConfig }
      );
    }
    // Load any custom GLB/glTF clothing assets referenced in active composition
    const extAssets = new Map<string, LoadedExternalClothingAsset>();
    const idsToLoad = new Set<string>([
      ...(nextComp.mode === 'full_outfit' ? [nextComp.baseOutfitId] : []),
      ...Object.values(nextComp.slots).filter((v): v is string => Boolean(v)),
    ]);
    for (const id of idsToLoad) {
      if (!isCustomClothingId(id)) continue;
      const loaded = await resolveOrLoadClothingAsset(id);
      if (loaded) extAssets.set(id, loaded);
    }
    viewportRef.current?.setOutfitComposition({
      composition: nextComp,
      catalogById: unifiedCatalogById,
      bodyType: characterType,
      bodyProfile,
      fitV2Map: nextFitMap,
      externalAssetsById: extAssets,
    });
  };

  const pushCompositionHistory = (snapshot: ActiveOutfitComposition) => {
    const hist = compositionHistoryRef.current;
    hist.push(snapshot);
    if (hist.length > 20) hist.shift();
    setCanUndoComposition(hist.length > 0);
  };

  const handleApplyClothingV2Asset = async (asset: ClothingAssetMetadata) => {
    setClothingV2Error(null);
    detachIfLockedPreset();
    const prev = outfitCompositionRef.current;
    const res = applyAssetToComposition(prev, asset, characterType);
    if (!res.ok) {
      setClothingV2Error(res.error ?? 'Aset tidak kompatibel dengan tipe tubuh aktif.');
      return;
    }
    pushCompositionHistory(prev);
    outfitCompositionRef.current = res.composition;
    setOutfitComposition(res.composition);
    if (res.composition.mode === 'full_outfit') {
      const safeId = sanitizeOutfitId(res.composition.baseOutfitId);
      setOutfitStyle(safeId);
    }
    try {
      await applyCompositionToViewport(res.composition);
      if (res.clearedConflicts.length > 0) {
        flashV2Notice(`"${asset.name}" dipasang (konflik dibersihkan: ${res.clearedConflicts.join(', ')}).`);
      } else {
        flashV2Notice(`"${asset.name}" diterapkan ke karakter aktif.`);
      }
    } catch (err) {
      setClothingV2Error(err instanceof Error ? err.message : 'Gagal menerapkan aset pakaian.');
    }
  };

  const handleRemoveClothingV2Slot = async (slot: Exclude<ClothingSlot, 'full_outfit'>) => {
    detachIfLockedPreset();
    const prev = outfitCompositionRef.current;
    pushCompositionHistory(prev);
    const nextComp = removeSlotFromComposition(prev, slot);
    outfitCompositionRef.current = nextComp;
    setOutfitComposition(nextComp);
    await applyCompositionToViewport(nextComp);
    flashV2Notice(`Slot ${slot} dilepas tanpa menghapus komponen lain.`);
  };

  const handleToggleClothingSlotLock = (slot: ClothingSlot) => {
    const nextComp = toggleSlotLockInComposition(outfitCompositionRef.current, slot);
    outfitCompositionRef.current = nextComp;
    setOutfitComposition(nextComp);
    const lockedNow = Boolean(nextComp.lockedSlots?.[slot]);
    flashV2Notice(lockedNow ? `Slot ${slot} dikunci.` : `Kunci slot ${slot} dibuka.`);
  };

  const handleSetBarefootClothing = async () => {
    detachIfLockedPreset();
    const prev = outfitCompositionRef.current;
    pushCompositionHistory(prev);
    const nextComp = setBarefootInComposition(prev);
    outfitCompositionRef.current = nextComp;
    setOutfitComposition(nextComp);
    await applyCompositionToViewport(nextComp);
    flashV2Notice('Sepatu dilepas (Tanpa Sepatu).');
  };

  const handleSmartMixMatch = (opts: {
    style: SmartMixMatchStyle;
    colorHarmony: SmartColorHarmony;
    role: NpcRoleTag | 'any';
    context: OutfitContextTag | 'any';
    reshuffle?: boolean;
  }) => {
    setClothingV2Error(null);
    const prev = outfitCompositionRef.current;
    smartMixSeedRef.current += opts.reshuffle ? 17 : 5;
    const res = generateSmartMixMatchOutfit(
      {
        bodyType: characterType,
        style: opts.style,
        colorHarmony: opts.colorHarmony,
        role: opts.role,
        context: opts.context,
        lockedSlots: prev.lockedSlots,
        currentComposition: prev,
        seed: smartMixSeedRef.current,
      },
      unifiedClothingCatalog
    );
    if (!res.ok || res.status === 'missing_asset') {
      setClothingV2Error(res.reason ?? 'missing_asset: Tidak ada aset sesuai.');
      return { ok: false, status: res.status, reason: res.reason };
    }
    detachIfLockedPreset();
    pushCompositionHistory(prev);
    outfitCompositionRef.current = res.composition;
    setOutfitComposition(res.composition);
    void applyCompositionToViewport(res.composition);
    flashV2Notice(
      res.reason ?? `Smart Mix & Match diterapkan (${res.chosenSlots.join(', ')}).`
    );
    return { ok: true, status: res.status, reason: res.reason };
  };

  const handleUndoClothingComposition = async () => {
    const prev = compositionHistoryRef.current.pop();
    setCanUndoComposition(compositionHistoryRef.current.length > 0);
    if (!prev) return;
    outfitCompositionRef.current = prev;
    setOutfitComposition(prev);
    if (prev.mode === 'full_outfit') {
      setOutfitStyle(sanitizeOutfitId(prev.baseOutfitId));
    }
    await applyCompositionToViewport(prev);
    flashV2Notice('Perubahan pakaian terakhir dibatalkan.');
  };

  const handleSwitchClothingV2Mode = async (mode: 'full_outfit' | 'mix_match') => {
    detachIfLockedPreset();
    const prev = outfitCompositionRef.current;
    if (prev.mode === mode) return;
    pushCompositionHistory(prev);
    const nextComp: ActiveOutfitComposition =
      mode === 'full_outfit'
        ? { ...prev, mode: 'full_outfit', slots: {}, keepBaseOutfit: false, barefoot: false }
        : { ...prev, mode: 'mix_match' };
    outfitCompositionRef.current = nextComp;
    setOutfitComposition(nextComp);
    await applyCompositionToViewport(nextComp);
  };

  const handleSaveClothingV2Preset = async (
    name: string,
    extraMeta?: { roles?: NpcRoleTag[]; contexts?: OutfitContextTag[]; formality?: FormalityTag }
  ) => {
    setClothingV2Busy(true);
    setClothingV2Error(null);
    try {
      const comp = outfitCompositionRef.current;
      const now = Date.now();
      const id = makeSafeModularId('clothing', `saved_outfit_${now}_${name}`);
      const thumb = getMixMatchOutfitThumbnail(
        comp,
        unifiedCatalogById,
        bodyProfile,
        clothingAssetCacheRef.current
      );
      const metadata: ClothingAssetMetadata = {
        id,
        name,
        subtitle: 'Kombinasi Mix & Match Tersimpan',
        description: `Preset pakaian permanen dari ${Object.keys(comp.slots).length || 1} komponen.`,
        category: 'saved_outfits',
        subcategory: 'Preset Kombinasi',
        componentType: 'full_outfit',
        compatibleGenders: ['male', 'female', 'neutral'],
        compatibleAgeGroups: ['child', 'teen', 'adult', 'elder'],
        compatibleBodyTypes: [characterType],
        roles: extraMeta?.roles ?? ['citizen'],
        positionLevel: 'citizen',
        formality: extraMeta?.formality ?? 'casual',
        contexts: extraMeta?.contexts ?? ['casual'],
        primaryColor: '#e5b454',
        secondaryColor: '#26262e',
        accentColor: '#f8f7f4',
        material: 'mixed',
        motif: 'combo',
        cut: 'custom',
        clothingSlot: 'full_outfit',
        layeringPriority: 30,
        fitMode: 'regular',
        defaultFitting: sanitizeSmartFitV2(DEFAULT_SMART_FIT_V2),
        geometryPath: null,
        texturePaths: [],
        thumbnailPath: null,
        version: '1.0.0',
        source: 'saved_preset',
        locked: false,
        isPermanentSource: false,
        tags: ['Saved Preset', 'Mix & Match'],
        savedComposition: comp,
      };

      const modItem: ModularLibraryItem = {
        id,
        category: 'clothing',
        name,
        subtitle: 'Saved Outfit Preset',
        source: 'user',
        locked: false,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        thumbnail: thumb || undefined,
        assetRefs: [],
        payload: {
          isSavedOutfitPreset: true,
          savedComposition: comp,
          metadata,
          materialOverrides: comp.materialOverrides,
        },
      };

      const saved = await saveModularLibraryItemUnified(modItem, [], { persistToSource: true });
      const nextList = [
        ...modularUserItemsRef.current.filter((i) => !(i.category === 'clothing' && i.id === saved.item.id)),
        saved.item,
      ];
      modularUserItemsRef.current = nextList;
      setModularUserItems(nextList);
      flashV2Notice(`Preset "${name}" disimpan permanen dengan thumbnail 3D aktual.`);
    } catch (err) {
      setClothingV2Error(err instanceof Error ? err.message : 'Gagal menyimpan preset outfit.');
    } finally {
      setClothingV2Busy(false);
    }
  };

  const handleChangeSmartFitV2 = (
    assetId: string,
    targetBodyType: CharacterTypeId,
    next: SmartFitV2Config
  ) => {
    detachIfLockedPreset();
    const safe = sanitizeSmartFitV2(next);
    const key = makeSmartFitV2Key(assetId, targetBodyType);
    const nextMap = { ...smartFitV2MapRef.current, [key]: safe };
    smartFitV2MapRef.current = nextMap;
    setSmartFitV2Map(nextMap);
    void applyCompositionToViewport(outfitCompositionRef.current, nextMap);
  };

  const handleResetSmartFitV2 = (assetId: string, targetBodyType: CharacterTypeId) => {
    const key = makeSmartFitV2Key(assetId, targetBodyType);
    const nextMap = { ...smartFitV2MapRef.current };
    delete nextMap[key];
    smartFitV2MapRef.current = nextMap;
    setSmartFitV2Map(nextMap);
    void applyCompositionToViewport(outfitCompositionRef.current, nextMap);
    flashV2Notice('Fitting direset ke nilai default.');
  };

  const handleChangeClothingMaterialOverride = (
    assetId: string,
    next: ClothingMaterialOverride
  ) => {
    detachIfLockedPreset();
    const safe = sanitizeMaterialOverride(next);
    const nextComp: ActiveOutfitComposition = {
      ...outfitCompositionRef.current,
      materialOverrides: {
        ...outfitCompositionRef.current.materialOverrides,
        [assetId]: safe,
      },
    };
    outfitCompositionRef.current = nextComp;
    setOutfitComposition(nextComp);
    void applyCompositionToViewport(nextComp);
  };

  const handleResetClothingMaterialOverride = (assetId: string) => {
    const nextOverrides = { ...outfitCompositionRef.current.materialOverrides };
    delete nextOverrides[assetId];
    const nextComp: ActiveOutfitComposition = {
      ...outfitCompositionRef.current,
      materialOverrides: nextOverrides,
    };
    outfitCompositionRef.current = nextComp;
    setOutfitComposition(nextComp);
    void applyCompositionToViewport(nextComp);
    flashV2Notice('Warna & material asli dipulihkan.');
  };

  const handleToggleClothingFavorite = (assetId: string) => {
    setFavoriteClothingIds((prev) => {
      const next = new Set(prev);
      if (next.has(assetId)) next.delete(assetId);
      else next.add(assetId);
      return next;
    });
  };

  const handleRenameClothingV2Asset = async (asset: ClothingAssetMetadata, nextName: string) => {
    if (asset.source === 'builtin' || asset.locked) {
      setClothingV2Error('Aset bawaan permanen tidak dapat diubah namanya.');
      return;
    }
    const target = modularUserItemsRef.current.find((i) => i.id === asset.id);
    if (!target) return;
    await handleRenameModularItem(target, nextName);
    flashV2Notice(`Nama aset diubah menjadi "${nextName}" (ID stabil tetap terjaga).`);
  };

  const handleDuplicateClothingV2Asset = async (asset: ClothingAssetMetadata) => {
    const existing = modularUserItemsRef.current.find((i) => i.id === asset.id);
    if (existing) {
      await handleDuplicateModularItem(existing);
      flashV2Notice(`Salinan "${asset.name}" dibuat.`);
      return;
    }
    // Duplicate builtin into editable user saved_preset copy without modifying original
    await handleSaveClothingV2Preset(`${asset.name} Salinan`);
  };

  const handleDeleteClothingV2Asset = async (asset: ClothingAssetMetadata) => {
    if (asset.source === 'builtin' || asset.locked) {
      setClothingV2Error('Aset bawaan permanen dilindungi dari penghapusan.');
      return;
    }
    const target = modularUserItemsRef.current.find((i) => i.id === asset.id);
    if (!target) return;
    await handleDeleteModularItem(target);
    flashV2Notice(`"${asset.name}" dihapus dari library.`);
  };

  const handleImportClothingV2Files = async (files: File[]) => {
    setClothingV2Busy(true);
    setClothingV2Error(null);
    try {
      const geomFile = files.find((f) => /\.(glb|gltf)$/i.test(f.name));
      if (!geomFile) {
        throw new Error('Pilih minimal satu file model .glb atau .gltf (beserta tekstur/.bin bila ada).');
      }
      const buffer = await geomFile.arrayBuffer();
      if (!isValidGltfOrGlbBuffer(buffer, geomFile.name)) {
        throw new Error('File pakaian GLB/glTF tidak valid atau rusak.');
      }
      const companions = new Map<string, ArrayBuffer>();
      const extraBins: ModularBinaryAsset[] = [];
      for (const f of files) {
        if (f === geomFile) continue;
        const ab = await f.arrayBuffer();
        companions.set(f.name, ab);
        extraBins.push({
          assetId: makeSafeModularId('tex', f.name),
          fileName: f.name,
          mimeType: f.type || 'application/octet-stream',
          buffer: ab.slice(0),
        });
      }
      const loaded = await loadExternalClothingFromBuffer(buffer.slice(0), geomFile.name, companions);
      const now = Date.now();
      const displayName = cleanGlbDisplayName(geomFile.name);
      const finalId = makeSafeModularId('custom_clothing', `custom_clothing_${now}_${displayName}`);
      const clothAssetId = makeSafeModularId('cloth_glb', finalId);
      const previewFit = computeSmartAutoClothingFit(loaded, bodyProfile);
      const thumbnail = getExternalClothingThumbnail(loaded, bodyProfile, previewFit);

      clothingAssetCacheRef.current.set(finalId, loaded);
      const primaryBin: ModularBinaryAsset = {
        assetId: clothAssetId,
        fileName: geomFile.name,
        mimeType: geomFile.type || (geomFile.name.toLowerCase().endsWith('.gltf') ? 'model/gltf+json' : 'model/gltf-binary'),
        buffer: buffer.slice(0),
      };
      modularBinariesRef.current.set(clothAssetId, primaryBin);
      for (const eb of extraBins) modularBinariesRef.current.set(eb.assetId, eb);

      const modItem: ModularLibraryItem = {
        id: finalId,
        category: 'clothing',
        name: displayName,
        subtitle: geomFile.name,
        source: 'imported',
        locked: false,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        thumbnail: thumbnail || undefined,
        assetRefs: [clothAssetId, ...extraBins.map((b) => b.assetId)],
        payload: {
          outfitStyle: finalId,
          fileName: geomFile.name,
          mimeType: primaryBin.mimeType,
          clothingAssetId: clothAssetId,
          garmentScope: loaded.analysis.detectedScope as ClothingGarmentScope,
          metadata: {
            id: finalId,
            name: displayName,
            category:
              loaded.analysis.detectedScope === 'top'
                ? 'tops'
                : loaded.analysis.detectedScope === 'bottom'
                ? 'bottoms'
                : loaded.analysis.detectedScope === 'shoe'
                ? 'footwear'
                : 'full_outfit',
            compatibleBodyTypes: [characterType],
            texturePaths: extraBins.map((b) => b.fileName),
          },
        },
      };

      const saved = await saveModularLibraryItemUnified(modItem, [primaryBin, ...extraBins], {
        persistToSource: true,
      });
      const nextList = [
        ...modularUserItemsRef.current.filter((i) => !(i.category === 'clothing' && i.id === saved.item.id)),
        saved.item,
      ];
      modularUserItemsRef.current = nextList;
      setModularUserItems(nextList);
      flashV2Notice(
        `Impor "${displayName}" berhasil (${extraBins.length} dependensi). Siap digunakan di library.`
      );
    } catch (err) {
      setClothingV2Error(err instanceof Error ? err.message : 'Gagal mengimpor file GLB/GLTF.');
    } finally {
      setClothingV2Busy(false);
    }
  };

  const handleImportClothingV2Zip = async (file: File) => {
    setClothingV2Busy(true);
    setClothingV2Error(null);
    try {
      const { importedItems, binaries } = await importClothingPackageV2Zip(
        file,
        modularUserItemsRef.current
      );
      for (const b of binaries) modularBinariesRef.current.set(b.assetId, b);
      let nextList = [...modularUserItemsRef.current];
      for (const item of importedItems) {
        const saved = await saveModularLibraryItemUnified(item, binaries, { persistToSource: true });
        nextList = [...nextList.filter((i) => !(i.category === item.category && i.id === saved.item.id)), saved.item];
      }
      modularUserItemsRef.current = nextList;
      setModularUserItems(nextList);
      flashV2Notice(`Paket ZIP "${file.name}" diimpor (${importedItems.length} item).`);
    } catch (err) {
      setClothingV2Error(err instanceof Error ? err.message : 'Gagal mengimpor paket ZIP pakaian.');
    } finally {
      setClothingV2Busy(false);
    }
  };

  const handleExportClothingV2Zip = async (asset: ClothingAssetMetadata) => {
    setClothingV2Busy(true);
    setClothingV2Error(null);
    try {
      const existingMod = modularUserItemsRef.current.find((i) => i.id === asset.id);
      const exportItem: ModularLibraryItem = existingMod ?? {
        id: asset.id,
        category: asset.category === 'accessories' ? 'accessory' : 'clothing',
        name: asset.name,
        subtitle: asset.subtitle,
        source: asset.source === 'saved_preset' ? 'user' : 'builtin',
        locked: asset.locked,
        schemaVersion: 1,
        createdAt: asset.createdAt ?? Date.now(),
        updatedAt: asset.updatedAt ?? Date.now(),
        thumbnail: asset.thumbnailDataUrl,
        assetRefs: [],
        payload: {
          metadata: asset,
          savedComposition: asset.savedComposition,
        },
      };
      const { blob, fileName } = await exportClothingPackageV2Zip(exportItem, modularBinariesRef.current, {
        metadata: asset as unknown as Record<string, unknown>,
        smartFitV2: smartFitV2MapRef.current[makeSmartFitV2Key(asset.id, characterType)] as unknown as Record<string, unknown>,
        materialOverrides: outfitCompositionRef.current.materialOverrides as unknown as Record<string, unknown>,
      });
      triggerBlobDownload(blob, fileName);
      flashV2Notice(`Paket ZIP V2 "${fileName}" berhasil diekspor.`);
    } catch (err) {
      setClothingV2Error(err instanceof Error ? err.message : 'Gagal mengekspor paket ZIP.');
    } finally {
      setClothingV2Busy(false);
    }
  };

  const handleExportActiveClothingGlb = async () => {
    setClothingV2Busy(true);
    setClothingV2Error(null);
    try {
      const res = await viewportRef.current?.exportActiveClothingGlb(`kiboverse-${outfitStyle}.glb`);
      if (!res) {
        throw new Error('Tidak ada geometri pakaian aktif yang kompatibel untuk diekspor.');
      }
      triggerBlobDownload(res.blob, res.fileName);
      flashV2Notice(`GLB pakaian aktif diekspor (${Math.round(res.byteLength / 1024)} KB).`);
    } catch (err) {
      setClothingV2Error(err instanceof Error ? err.message : 'Gagal mengekspor GLB pakaian.');
    } finally {
      setClothingV2Busy(false);
    }
  };

  const handleResetCustomClothingFit = () => {
    if (!isCustomClothingId(outfitStyle)) return;
    const prev = customOutfitFitMapRef.current[outfitStyle];
    handleCustomClothingFitChange({
      ...DEFAULT_CUSTOM_CLOTHING_FIT,
      autoFitted: true,
      fittedBodyProfile: bodyProfile,
      garmentScope:
        prev?.garmentScope ??
        externalClothingAssetRef.current?.analysis.detectedScope ??
        DEFAULT_CUSTOM_CLOTHING_FIT.garmentScope,
    });
  };

  const buildCurrentLiveSnapshot = useCallback(
    (overrides?: Partial<StudioSessionSnapshot>): StudioSessionSnapshot => {
      const liveCam = viewportRef.current?.getCameraPose();
      return {
        ...latestSnapshotRef.current,
        updatedAt: Date.now(),
        head,
        accessories,
        externalAccessoryConfig,
        faceStyle,
        eyeConfig,
        gaze,
        autoBlink,
        expression,
        expressionIntensity,
        externalConfig,
        skinColor,
        outfitStyle,
        outfitFitting,
        outfitFittingMap,
        customOutfitFitMap,
        bodyProfile,
        characterType,
        bodyScale,
        motionMode,
        outlineOn: false,
        showReference: false,
        camera: {
          pos: liveCam ? liveCam.pos : cameraPose.pos,
          target: liveCam ? liveCam.target : cameraPose.target,
          activeView,
        },
        ...overrides,
      };
    },
    [
      accessories,
      activeView,
      autoBlink,
      bodyProfile,
      bodyScale,
      cameraPose.pos,
      cameraPose.target,
      characterType,
      customOutfitFitMap,
      expression,
      expressionIntensity,
      externalAccessoryConfig,
      externalConfig,
      eyeConfig,
      faceStyle,
      gaze,
      head,
      motionMode,
      outfitFitting,
      outfitFittingMap,
      outfitStyle,
      skinColor,
    ]
  );

  const commitPresetsState = useCallback(
    async (next: CharacterPreset[]) => {
      presetsRef.current = next;
      setPresets(next);
      persistCustomPresetsLocal(next);
      await trackIdbWrite(() => saveCustomPresetsToIdb(next));
    },
    [trackIdbWrite]
  );

  const handleSaveNpcToLibrary = useCallback(
    async (payload: {
      member: EpisodeCastMember;
      targetName: string;
      lockAfterSave: boolean;
    }): Promise<{ ok: boolean; error?: string; savedId?: string; message?: string }> => {
      const { member, targetName, lockAfterSave } = payload;
      const cleanName = targetName.trim();
      if (!cleanName) {
        return { ok: false, error: 'Nama karakter tidak boleh kosong.' };
      }

      const conflict = presetsRef.current.find(
        (p) => p.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (conflict) {
        return {
          ok: false,
          error: `Nama "${cleanName}" sudah ada di Character Library (${conflict.id}).`,
        };
      }

      try {
        const newId = generateUniqueCharacterId(presetsRef.current);
        const sc = member.snapshotConfig;
        const baseSnap = createDefaultStudioSession();
        const safeExtAcc = sanitizeExternalAccessoryConfig(sc.externalAccessoryConfig);
        const safeBodyProfile = sanitizeBodyProfile(sc.bodyProfile);
        const safeCharacterType = sanitizeCharacterType(sc.characterType);
        const safeOutfitFit = sanitizeOutfitFitting(sc.outfitFitting);
        const safeFitMap = sanitizeOutfitFittingMap(sc.outfitFittingMap);
        const safeCustomFitMap = sanitizeCustomClothingFitMap(sc.customOutfitFitMap);
        const fullSnap: StudioSessionSnapshot = {
          ...baseSnap,
          updatedAt: Date.now(),
          head: sanitizeHeadConfig(sc.head),
          accessories: sanitizeAccessoryConfig(sc.accessories),
          externalAccessoryConfig: safeExtAcc,
          faceStyle: sanitizeFaceStyle(sc.faceStyle),
          eyeConfig: sanitizeEyeCustomConfig(sc.eyeConfig),
          gaze: { ...sc.gaze },
          autoBlink: sc.autoBlink,
          expression: sc.expression,
          expressionIntensity: sc.expressionIntensity,
          skinColor: sanitizeSkinColor(sc.skinColor, DEFAULT_SKIN_COLOR),
          outfitStyle: sanitizeOutfitId(sc.outfitStyle),
          outfitFitting: safeOutfitFit,
          outfitFittingMap: safeFitMap,
          customOutfitFitMap: safeCustomFitMap,
          bodyProfile: safeBodyProfile,
          characterType: safeCharacterType,
          bodyScale: sanitizeBodyScale(sc.bodyScale),
          externalConfig: sanitizeExternalHairConfig(sc.externalConfig),
          motionMode: sc.motionMode,
          activePresetId: newId,
        };

        let hairRec: StoredGlbHairRecord | null = null;
        if (fullSnap.externalConfig.enabled && fullSnap.externalConfig.activeId) {
          const hairRes = await resolveHairAssetForCast(
            member,
            fullSnap.externalConfig.activeId
          );
          if (!hairRes.record) {
            return {
              ok: false,
              error:
                hairRes.error ||
                'Aset rambut GLB pendukung NPC gagal diverifikasi sebelum disimpan ke Library.',
            };
          }
          hairRec = hairRes.record;
        }

        const clothRec = await resolveClothingBinaryForOutfit(fullSnap.outfitStyle, {
          clothingGlbAssetUrl: member.assetRefs.clothingAssetUrl ?? null,
        });

        let accRec: StoredGlbAccessoryRecord | null = null;
        if (safeExtAcc.enabled && safeExtAcc.activeId) {
          const accRes = await resolveAccessoryAssetForCast(member, safeExtAcc.activeId);
          accRec = accRes.record;
        }

        const lockedSnapPayload: CharacterLockedSnapshot | null = lockAfterSave
          ? {
              id: newId,
              name: cleanName,
              characterType: safeCharacterType,
              bodyProfile: safeBodyProfile,
              bodyScale: { ...fullSnap.bodyScale },
              head: { ...fullSnap.head },
              faceStyle: fullSnap.faceStyle,
              eyeConfig: { ...fullSnap.eyeConfig },
              gaze: { ...fullSnap.gaze },
              autoBlink: fullSnap.autoBlink,
              expression: fullSnap.expression,
              expressionIntensity: fullSnap.expressionIntensity,
              skinColor: fullSnap.skinColor,
              outfitStyle: fullSnap.outfitStyle,
              outfitFitting: { ...safeOutfitFit },
              outfitFittingMap: { ...safeFitMap },
              customOutfitFitMap: { ...safeCustomFitMap },
              accessories: { ...fullSnap.accessories },
              externalAccessoryConfig: { ...safeExtAcc },
              externalConfig: { ...fullSnap.externalConfig },
              motionMode: fullSnap.motionMode,
              outlineOn: fullSnap.outlineOn,
              showReference: fullSnap.showReference,
              camera: {
                pos: [...DEFAULT_CAMERA_SESSION.pos],
                target: [...DEFAULT_CAMERA_SESSION.target],
                activeView: DEFAULT_CAMERA_SESSION.activeView,
              },
              thumbnail: member.thumbnail || '',
              lockedVersion: 1,
              lockedAt: Date.now(),
              storageVersion: 1,
            }
          : null;

        const newPreset = buildPresetFromSnapshot(
          newId,
          cleanName,
          lockAfterSave,
          fullSnap,
          hairRec,
          {
            characterType: safeCharacterType,
            thumbnail: member.thumbnail || '',
            isPermanentSource: false,
            lockedVersion: lockAfterSave ? 1 : 0,
            storageVersion: 1,
            lastLockedSnapshot: lockedSnapPayload,
            glbAssetUrl: member.assetRefs.hairAssetUrl ?? null,
            clothingRecord: clothRec,
            clothingGlbAssetUrl: member.assetRefs.clothingAssetUrl ?? null,
            accessoryRecord: accRec,
            accessoryGlbAssetUrl: member.assetRefs.accessoryAssetUrl ?? null,
          }
        );

        const nextPresets = [...presetsRef.current, newPreset];
        await commitPresetsState(nextPresets);
        await syncPresetToUnifiedLibrary(newPreset, true);

        if (filePersistenceSupported !== false) {
          const diskRes = await commitPermanentSourceCharacter(newPreset, hairRec, {
            skipUnchangedAssets: false,
            clothingRecord: clothRec,
            accessoryRecord: accRec,
          });
          if (!diskRes.ok) {
            return {
              ok: false,
              error: diskRes.error || 'Gagal menulis karakter NPC baru ke penyimpanan permanen.',
            };
          }
        }

        // Tag only promotedLibraryId on the isolated NPC without mutating NPC snapshot or source presets
        setStoryboardDraft((prev) => ({
          ...prev,
          updatedAt: Date.now(),
          cast: prev.cast.map((m) =>
            m.castId === member.castId ? { ...m, promotedLibraryId: newId } : m
          ),
        }));

        return {
          ok: true,
          savedId: newId,
          message: `NPC "${cleanName}" berhasil disimpan ke Character Library (${newId}) dengan status ${
            lockAfterSave ? 'Terkunci' : 'Terbuka'
          }.`,
        };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Terjadi kesalahan saat menyimpan NPC ke Character Library.',
        };
      }
    },
    [
      commitPresetsState,
      filePersistenceSupported,
      resolveAccessoryAssetForCast,
      resolveClothingBinaryForOutfit,
      resolveHairAssetForCast,
      syncPresetToUnifiedLibrary,
    ]
  );

  const handleSaveIndependentMaleCharacter = async () => {
    setProfileTransferError(null);
    try {
      const existingActive = activePresetId
        ? presetsRef.current.find((p) => p.id === activePresetId && !p.locked)
        : null;

      if (existingActive) {
        await handleSaveActiveCharacter();
        setIndependentSavedNotice(true);
        window.setTimeout(() => setIndependentSavedNotice(false), 1800);
        return;
      }

      if (externalConfig.enabled && externalConfig.activeId) {
        flushActiveGlbRecordNow(externalConfig, false);
      }
      if (externalAccessoryConfig.enabled && externalAccessoryConfig.activeId) {
        flushActiveAccessoryRecordNow(externalAccessoryConfig, false);
      }
      const resolvedType = inferCharacterType(characterType, bodyProfile);
      const snap = buildCurrentLiveSnapshot({ characterType: resolvedType });
      const activeRec = findActiveGlbRecord(snap.externalConfig);
      const clothRec = await resolveClothingBinaryForOutfit(snap.outfitStyle);
      const accRec = snap.externalAccessoryConfig
        ? findActiveAccessoryRecord(snap.externalAccessoryConfig)
        : null;
      const thumb = await captureCompactThumbnail();
      const newId = generateUniqueCharacterId(presetsRef.current);
      const newPreset = buildPresetFromSnapshot(
        newId,
        CHARACTER_TYPE_SPECS[resolvedType].label,
        false,
        snap,
        activeRec,
        {
          characterType: resolvedType,
          thumbnail: thumb,
          clothingRecord: clothRec,
          accessoryRecord: accRec,
        }
      );

      const next = [...presetsRef.current, newPreset];
      await commitPresetsState(next);
      await syncPresetToUnifiedLibrary(newPreset, true).catch(() => {});
      lastSelectedPresetIdRef.current = newId;
      setActivePresetId(newId);
      commitSessionSnapshotNow({
        characterType: resolvedType,
        activePresetId: newId,
      });
      setIndependentSavedNotice(true);
      window.setTimeout(() => setIndependentSavedNotice(false), 1800);
    } catch (err) {
      setProfileTransferError(
        err instanceof Error ? err.message : 'Gagal menyimpan karakter independen ke penyimpanan.'
      );
    }
  };

  const applyPresetAppearance = useCallback(
    async (preset: CharacterPreset, options?: { skipFlush?: boolean }) => {
      const reqSeq = ++applyRequestSeqRef.current;
      window.clearTimeout(characterAutoSaveTimerRef.current);
      window.clearTimeout(thumbCaptureTimerRef.current);
      pendingCharacterDebounceRef.current = false;
      lastSelectedPresetIdRef.current = preset.id;
      if (!options?.skipFlush) {
        if (externalConfig.enabled && externalConfig.activeId) {
          flushActiveGlbRecordNow(externalConfig, false);
        }
        if (externalAccessoryConfigRef.current.enabled && externalAccessoryConfigRef.current.activeId) {
          flushActiveAccessoryRecordNow(externalAccessoryConfigRef.current, false);
        }
      }
      const cloned = clonePresetData(preset);

      let nextExt: ExternalHairConfig = { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
      let nextAsset: LoadedExternalHairAsset | null = null;
      const nextAcc: AccessoryConfig = cloned.accessories;

      const isLumiPreset = preset.id === STANDARD_MAIN_PRESET_ID;
      const effectiveExtCfg =
        isLumiPreset && (!cloned.externalConfig?.enabled || !cloned.externalConfig?.activeId)
          ? BUNDLED_PERMANENT_CHARACTER.externalConfig
          : cloned.externalConfig;

      if (effectiveExtCfg?.enabled && effectiveExtCfg.activeId) {
        const targetId = effectiveExtCfg.activeId;
        let rec =
          isLumiPreset
            ? bundledRecordsRef.current.find((r) => r.id === targetId) ??
              (cloned.glbRecord && cloned.glbRecord.id === targetId ? cloned.glbRecord : null) ??
              storedHairsRef.current.find((r) => r.id === targetId) ??
              null
            : storedHairsRef.current.find((r) => r.id === targetId) ??
              (cloned.glbRecord && cloned.glbRecord.id === targetId ? cloned.glbRecord : null) ??
              bundledRecordsRef.current.find((r) => r.id === targetId) ??
              null;
        if (!rec) {
          if (isLumiPreset || targetId === LUMI_DEFAULT_HAIR_ASSET.id) {
            rec = await ensureLumiGlbRecord(storedHairsRef.current);
            if (reqSeq !== applyRequestSeqRef.current) return;
            if (rec) {
              bundledRecordsRef.current = [
                ...bundledRecordsRef.current.filter((r) => r.id !== rec!.id),
                rec,
              ];
            }
          } else if (
            preset.id === KIBO_PERMANENT_CHARACTER_ID ||
            targetId === KIBO_DEFAULT_HAIR_ASSET.id
          ) {
            rec = await ensureKiboGlbRecord(storedHairsRef.current);
            if (reqSeq !== applyRequestSeqRef.current) return;
            if (rec) {
              bundledRecordsRef.current = [
                ...bundledRecordsRef.current.filter((r) => r.id !== rec!.id),
                rec,
              ];
            }
          } else {
            const bundled = await loadBundledGlbHairRecords();
            if (reqSeq !== applyRequestSeqRef.current) return;
            if (bundled.records.length > 0) {
              bundledRecordsRef.current = bundled.records;
              rec = bundled.records.find((r) => r.id === targetId) ?? null;
            }
            const portableAssetUrl =
              preset.glbAssetUrl ?? preset.lastLockedSnapshot?.hairAssetMeta?.assetUrl ?? null;
            if (!rec && portableAssetUrl && !portableAssetUrl.startsWith('blob:')) {
              const fileName = effectiveExtCfg.fileName || 'hair.glb';
              const verifiedHair = await fetchVerifiedGlbBuffer(portableAssetUrl, fileName);
              if (reqSeq !== applyRequestSeqRef.current) return;
              if (verifiedHair.ok) {
                rec = {
                  id: targetId,
                  name: cleanGlbDisplayName(fileName),
                  fileName,
                  mimeType: 'model/gltf-binary',
                  buffer: verifiedHair.buffer,
                  config: effectiveExtCfg,
                  thumbnail: '',
                  assetUrl: portableAssetUrl,
                  isPermanentSource: Boolean(preset.isPermanentSource),
                  createdAt: preset.createdAt ?? Date.now(),
                  updatedAt: preset.updatedAt ?? Date.now(),
                };
              }
            }
          }
        }
        if (rec && !storedHairsRef.current.some((r) => r.id === rec!.id)) {
          const nextStored = [...storedHairsRef.current, rec];
          storedHairsRef.current = nextStored;
          setStoredHairs(nextStored);
          void trackIdbWrite(() => saveStoredGlbHair(rec!)).catch(() => {});
        }
        if (rec) {
          try {
            nextAsset = await getOrLoadCachedAsset(rec);
            if (reqSeq !== applyRequestSeqRef.current) return;
            nextExt = sanitizeExternalHairConfig({
              ...effectiveExtCfg,
              enabled: true,
              activeId: rec.id,
              fileName: rec.fileName,
            });
            if (!rec.thumbnail) {
              const thumb = getExternalHairThumbnail(cloned.head, nextAsset, nextExt);
              if (thumb) {
                const updatedRec: StoredGlbHairRecord = { ...rec, thumbnail: thumb };
                const updatedList = storedHairsRef.current.map((r) =>
                  r.id === updatedRec.id ? updatedRec : r
                );
                storedHairsRef.current = updatedList;
                setStoredHairs(updatedList);
              }
            }
          } catch {
            nextAsset = null;
            nextExt =
              isLumiPreset || preset.id === KIBO_PERMANENT_CHARACTER_ID
                ? effectiveExtCfg
                : { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
          }
        } else if (isLumiPreset || preset.id === KIBO_PERMANENT_CHARACTER_ID) {
          nextExt = effectiveExtCfg;
        }
      }
      if (reqSeq !== applyRequestSeqRef.current) return;

      // Restore independent GLB clothing + saved XYZ customFit (NO Auto-Fit!)
      const nextOutfitId = sanitizeOutfitId(cloned.outfitStyle);
      let nextClothingAsset: LoadedExternalClothingAsset | null = null;
      if (isCustomClothingId(nextOutfitId)) {
        try {
          nextClothingAsset = await resolveOrLoadClothingAsset(nextOutfitId, {
            characterId: preset.id,
            clothingRecord: cloned.clothingRecord,
            clothingGlbAssetUrl:
              preset.clothingGlbAssetUrl ??
              preset.lastLockedSnapshot?.clothingAssetMeta?.assetUrl ??
              null,
          });
        } catch {
          nextClothingAsset = null;
        }
        if (reqSeq !== applyRequestSeqRef.current) return;
      }

      const nextCustomFit = isCustomClothingId(nextOutfitId)
        ? cloned.customOutfitFitMap[nextOutfitId]
          ? sanitizeCustomClothingFit(cloned.customOutfitFitMap[nextOutfitId])
          : sanitizeCustomClothingFit(DEFAULT_CUSTOM_CLOTHING_FIT)
        : undefined;

      // Restore independent GLB Accessory + saved XYZ transform (NO Auto-Fit!)
      let nextExtAcc: ExternalAccessoryConfig = sanitizeExternalAccessoryConfig(
        cloned.externalAccessoryConfig
      );
      let nextAccAsset: LoadedExternalAccessoryAsset | null = null;
      if (nextExtAcc.enabled && nextExtAcc.activeId) {
        const targetAccId = nextExtAcc.activeId;
        let accRec =
          (cloned.accessoryRecord && cloned.accessoryRecord.id === targetAccId
            ? cloned.accessoryRecord
            : null) ??
          storedAccessoriesRef.current.find((r) => r.id === targetAccId) ??
          null;
        const accUrl =
          preset.accessoryGlbAssetUrl ??
          preset.lastLockedSnapshot?.accessoryAssetMeta?.assetUrl ??
          null;
        if (!accRec && accUrl && !accUrl.startsWith('blob:')) {
          const accFileName = nextExtAcc.fileName || 'accessory.glb';
          const verifiedAcc = await fetchVerifiedGlbBuffer(accUrl, accFileName);
          if (reqSeq !== applyRequestSeqRef.current) return;
          if (verifiedAcc.ok) {
            accRec = {
              id: targetAccId,
              name: cleanAccessoryDisplayName(accFileName),
              fileName: accFileName,
              mimeType: 'model/gltf-binary',
              buffer: verifiedAcc.buffer,
              config: nextExtAcc,
              thumbnail: '',
              assetUrl: accUrl,
              isPermanentSource: Boolean(preset.isPermanentSource),
              createdAt: preset.createdAt ?? Date.now(),
              updatedAt: preset.updatedAt ?? Date.now(),
            };
          }
        }
        if (accRec && !storedAccessoriesRef.current.some((r) => r.id === accRec!.id)) {
          const nextAccList = [...storedAccessoriesRef.current, accRec];
          storedAccessoriesRef.current = nextAccList;
          setStoredAccessories(nextAccList);
          void trackIdbWrite(() => saveStoredGlbAccessory(accRec!)).catch(() => {});
        }
        if (accRec) {
          try {
            nextAccAsset = await getOrLoadCachedAccessoryAsset(accRec);
            if (reqSeq !== applyRequestSeqRef.current) return;
            nextExtAcc = sanitizeExternalAccessoryConfig({
              ...nextExtAcc,
              enabled: true,
              activeId: accRec.id,
              fileName: accRec.fileName,
            });
          } catch {
            nextAccAsset = null;
            nextExtAcc = { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG };
          }
        }
      }

      setHead(cloned.head);
      setAccessories(nextAcc);
      setExternalAccessoryConfig(nextExtAcc);
      setExternalAccessoryAsset(nextAccAsset);
      setFaceStyle(cloned.faceStyle);
      setEyeConfig(cloned.eyeConfig);
      setGaze(cloned.gaze);
      setAutoBlink(cloned.autoBlink);
      setExpression(cloned.expression);
      setExpressionIntensity(cloned.expressionIntensity);
      setSkinColor(cloned.skinColor);
      setOutfitStyle(nextOutfitId);
      setOutfitFitting(sanitizeOutfitFitting(cloned.outfitFittingMap[nextOutfitId] ?? cloned.outfitFitting));
      outfitFittingMapRef.current = cloned.outfitFittingMap;
      customOutfitFitMapRef.current = cloned.customOutfitFitMap;
      setOutfitFittingMap(cloned.outfitFittingMap);
      setCustomOutfitFitMap(cloned.customOutfitFitMap);
      setExternalClothingAsset(nextClothingAsset);
      setBodyProfile(cloned.bodyProfile);
      setCharacterType(cloned.characterType);
      setBodyScale(cloned.bodyScale);
      setExternalAsset(nextAsset);
      setExternalConfig(nextExt);
      setMotionMode(cloned.motionMode);
      setActiveView(cloned.camera.activeView);
      setCameraPose({
        pos: [...cloned.camera.pos],
        target: [...cloned.camera.target],
      });
      const camHud = computeCameraHudMetrics(cloned.camera.pos, cloned.camera.target);
      setAzimuthDeg(camHud.azimuthDeg);
      setDistance(camHud.distance);
      setEditingImportedId(null);
      setEditingImportedAccId(null);
      setActivePresetId(preset.id);

      pushAppearance(cloned.head, nextAcc, nextExt, nextAsset, {
        asset: nextAccAsset,
        config: nextExtAcc,
      });
      viewportRef.current?.setBodyProfile(cloned.bodyProfile);
      viewportRef.current?.setBodyScale(cloned.bodyScale);
      viewportRef.current?.setSkinColor(cloned.skinColor);
      viewportRef.current?.setOutfit(
        nextOutfitId,
        sanitizeOutfitFitting(cloned.outfitFittingMap[nextOutfitId] ?? cloned.outfitFitting),
        cloned.bodyProfile,
        isCustomClothingId(nextOutfitId)
          ? { asset: nextClothingAsset, fit: nextCustomFit }
          : null
      );
      viewportRef.current?.setFaceConfig(cloned.faceStyle, cloned.eyeConfig);
      viewportRef.current?.setGaze(cloned.gaze.x, cloned.gaze.y);
      viewportRef.current?.setAutoBlink(cloned.autoBlink);
      viewportRef.current?.setExpressionPreset(cloned.expression, cloned.expressionIntensity);
      viewportRef.current?.setMotionMode(cloned.motionMode);
      viewportRef.current?.setCameraPose(cloned.camera.pos, cloned.camera.target);

      lastSavedPresetFingerprintRef.current.set(
        preset.id,
        computePresetContentFingerprint({
          name: preset.name,
          ...cloned,
          externalConfig: nextExt,
          externalAccessoryConfig: nextExtAcc,
        })
      );

      commitSessionSnapshotNow({
        head: cloned.head,
        accessories: nextAcc,
        externalAccessoryConfig: nextExtAcc,
        faceStyle: cloned.faceStyle,
        eyeConfig: cloned.eyeConfig,
        gaze: cloned.gaze,
        autoBlink: cloned.autoBlink,
        expression: cloned.expression,
        expressionIntensity: cloned.expressionIntensity,
        skinColor: cloned.skinColor,
        outfitStyle: nextOutfitId,
        outfitFitting: sanitizeOutfitFitting(cloned.outfitFittingMap[nextOutfitId] ?? cloned.outfitFitting),
        outfitFittingMap: cloned.outfitFittingMap,
        customOutfitFitMap: cloned.customOutfitFitMap,
        bodyProfile: cloned.bodyProfile,
        characterType: cloned.characterType,
        bodyScale: cloned.bodyScale,
        externalConfig: nextExt,
        motionMode: cloned.motionMode,
        outlineOn: false,
        showReference: false,
        camera: {
          pos: [...cloned.camera.pos],
          target: [...cloned.camera.target],
          activeView: cloned.camera.activeView,
        },
        editingImportedId: null,
        activePresetId: preset.id,
      });

      // Auto-capture live thumbnail ONLY if unlocked & doesn't have one yet
      if (!preset.thumbnail && !preset.locked) {
        window.clearTimeout(thumbCaptureTimerRef.current);
        thumbCaptureTimerRef.current = window.setTimeout(() => {
          if (reqSeq !== applyRequestSeqRef.current) return;
          void captureCompactThumbnail().then((thumb) => {
            if (!thumb || !isMountedRef.current || reqSeq !== applyRequestSeqRef.current) return;
            setPresets((prev) => {
              const updated = prev.map((p) =>
                p.id === preset.id && !p.thumbnail && !p.locked
                  ? { ...p, thumbnail: thumb }
                  : p
              );
              presetsRef.current = updated;
              persistCustomPresetsLocal(updated);
              void saveCustomPresetsToIdb(updated).catch(() => {});
              if (preset.id === STANDARD_MAIN_PRESET_ID) {
                const updatedStd = updated.find((p) => p.id === STANDARD_MAIN_PRESET_ID);
                if (updatedStd && !updatedStd.locked) {
                  void saveStandardMainPresetToStorage(updatedStd).catch(() => {});
                }
              }
              return updated;
            });
          });
        }, 220);
      }
    },
    [
      captureCompactThumbnail,
      commitSessionSnapshotNow,
      externalConfig,
      flushActiveAccessoryRecordNow,
      flushActiveGlbRecordNow,
      getOrLoadCachedAccessoryAsset,
      getOrLoadCachedAsset,
      pushAppearance,
      resolveOrLoadClothingAsset,
      trackIdbWrite,
    ]
  );

  const handleResetAll = async () => {
    setProfileTransferError(null);
    window.clearTimeout(idbSaveTimerRef.current);
    window.clearTimeout(glbConfigSyncTimerRef.current);
    window.clearTimeout(accConfigSyncTimerRef.current);
    window.clearTimeout(characterAutoSaveTimerRef.current);
    window.clearTimeout(thumbCaptureTimerRef.current);
    pendingSessionDebounceRef.current = false;
    pendingGlbDebounceRef.current = false;
    pendingAccGlbDebounceRef.current = false;
    pendingCharacterDebounceRef.current = false;
    refreshSaveStatus();

    const targetId =
      activePresetId ?? lastSelectedPresetIdRef.current ?? STANDARD_MAIN_PRESET_ID;
    await (autoSaveChainByCharRef.current.get(targetId) ?? Promise.resolve()).catch(() => {});

    const targetPreset =
      presetsRef.current.find((p) => p.id === targetId) ??
      presetsRef.current.find((p) => p.id === STANDARD_MAIN_PRESET_ID) ??
      DEFAULT_STANDARD_PRESET;

    if (targetPreset.lastLockedSnapshot) {
      const snap = targetPreset.lastLockedSnapshot;
      const snapHairId =
        snap.externalConfig.enabled && snap.externalConfig.activeId
          ? snap.externalConfig.activeId
          : null;
      let resolvedGlb: StoredGlbHairRecord | null = null;
      if (snapHairId) {
        resolvedGlb =
          (targetPreset.glbRecord && targetPreset.glbRecord.id === snapHairId
            ? targetPreset.glbRecord
            : null) ??
          storedHairsRef.current.find((r) => r.id === snapHairId) ??
          bundledRecordsRef.current.find((r) => r.id === snapHairId) ??
          null;
        if (!resolvedGlb && snapHairId === LUMI_DEFAULT_HAIR_ASSET.id) {
          resolvedGlb = await ensureLumiGlbRecord(storedHairsRef.current);
        } else if (
          !resolvedGlb &&
          (targetPreset.id === KIBO_PERMANENT_CHARACTER_ID ||
            snapHairId === KIBO_DEFAULT_HAIR_ASSET.id)
        ) {
          resolvedGlb = await ensureKiboGlbRecord(storedHairsRef.current);
        }
        const metaUrl = snap.hairAssetMeta?.assetUrl ?? targetPreset.glbAssetUrl ?? null;
        if (!resolvedGlb && metaUrl && !metaUrl.startsWith('blob:')) {
          const hairFn =
            snap.hairAssetMeta?.fileName || snap.externalConfig.fileName || 'hair.glb';
          const verifiedHair = await fetchVerifiedGlbBuffer(metaUrl, hairFn);
          if (verifiedHair.ok) {
            resolvedGlb = {
              id: snapHairId,
              name: snap.hairAssetMeta?.name || cleanGlbDisplayName(hairFn),
              fileName: hairFn,
              mimeType: snap.hairAssetMeta?.mimeType || 'model/gltf-binary',
              buffer: verifiedHair.buffer,
              config: snap.externalConfig,
              thumbnail: '',
              assetUrl: metaUrl,
              isPermanentSource: Boolean(targetPreset.isPermanentSource),
              createdAt: snap.lockedAt,
              updatedAt: snap.lockedAt,
            };
          }
        }
        if (resolvedGlb) {
          const syncedHairRec: StoredGlbHairRecord = {
            ...resolvedGlb,
            config: sanitizeExternalHairConfig({
              ...snap.externalConfig,
              enabled: true,
              activeId: resolvedGlb.id,
              fileName: resolvedGlb.fileName,
            }),
            updatedAt: Date.now(),
          };
          resolvedGlb = syncedHairRec;
          if (syncedHairRec.id !== BUNDLED_PERMANENT_CHARACTER.externalConfig.activeId) {
            const existsInHairs = storedHairsRef.current.some((r) => r.id === syncedHairRec.id);
            const nextHairs = existsInHairs
              ? storedHairsRef.current.map((r) =>
                  r.id === syncedHairRec.id ? syncedHairRec : r
                )
              : [...storedHairsRef.current, syncedHairRec];
            storedHairsRef.current = nextHairs;
            setStoredHairs(nextHairs);
            await trackIdbWrite(() => saveStoredGlbHair(syncedHairRec)).catch(() => {});
          }
        }
      }

      const resolvedCloth = await resolveClothingBinaryForOutfit(snap.outfitStyle, {
        clothingRecord: targetPreset.clothingRecord ?? null,
        clothingGlbAssetUrl:
          snap.clothingAssetMeta?.assetUrl ?? targetPreset.clothingGlbAssetUrl ?? null,
      });

      let resolvedAcc: StoredGlbAccessoryRecord | null = null;
      const snapAccCfg = snap.externalAccessoryConfig
        ? sanitizeExternalAccessoryConfig(snap.externalAccessoryConfig)
        : null;
      if (snapAccCfg?.enabled && snapAccCfg.activeId) {
        resolvedAcc =
          (targetPreset.accessoryRecord && targetPreset.accessoryRecord.id === snapAccCfg.activeId
            ? targetPreset.accessoryRecord
            : null) ??
          storedAccessoriesRef.current.find((r) => r.id === snapAccCfg.activeId) ??
          null;
        const accMetaUrl =
          snap.accessoryAssetMeta?.assetUrl ?? targetPreset.accessoryGlbAssetUrl ?? null;
        if (!resolvedAcc && accMetaUrl && !accMetaUrl.startsWith('blob:')) {
          const accFn =
            snap.accessoryAssetMeta?.fileName || snapAccCfg.fileName || 'accessory.glb';
          const verifiedAcc = await fetchVerifiedGlbBuffer(accMetaUrl, accFn);
          if (verifiedAcc.ok) {
            resolvedAcc = {
              id: snapAccCfg.activeId,
              name: snap.accessoryAssetMeta?.name || cleanAccessoryDisplayName(accFn),
              fileName: accFn,
              mimeType: snap.accessoryAssetMeta?.mimeType || 'model/gltf-binary',
              buffer: verifiedAcc.buffer,
              config: snapAccCfg,
              thumbnail: '',
              assetUrl: accMetaUrl,
              isPermanentSource: Boolean(targetPreset.isPermanentSource),
              createdAt: snap.lockedAt,
              updatedAt: snap.lockedAt,
            };
          }
        }
        if (resolvedAcc) {
          const syncedAccRec: StoredGlbAccessoryRecord = {
            ...resolvedAcc,
            config: sanitizeExternalAccessoryConfig({
              ...snapAccCfg,
              enabled: true,
              activeId: resolvedAcc.id,
              fileName: resolvedAcc.fileName,
            }),
            updatedAt: Date.now(),
          };
          resolvedAcc = syncedAccRec;
          const existsInAcc = storedAccessoriesRef.current.some((r) => r.id === syncedAccRec.id);
          const nextAccList = existsInAcc
            ? storedAccessoriesRef.current.map((r) =>
                r.id === syncedAccRec.id ? syncedAccRec : r
              )
            : [...storedAccessoriesRef.current, syncedAccRec];
          storedAccessoriesRef.current = nextAccList;
          setStoredAccessories(nextAccList);
          await trackIdbWrite(() => saveStoredGlbAccessory(syncedAccRec)).catch(() => {});
        }
      }

      let restoredPreset = lockedSnapshotToPreset(targetPreset, snap, resolvedGlb, {
        clothingRecord: resolvedCloth,
        accessoryRecord: resolvedAcc,
      });
      if (!restoredPreset.locked) {
        restoredPreset = {
          ...restoredPreset,
          storageVersion: (targetPreset.storageVersion ?? 1) + 1,
        };
      }
      lastSavedPresetFingerprintRef.current.set(
        restoredPreset.id,
        computePresetContentFingerprint(restoredPreset)
      );

      const nextList = presetsRef.current.map((p) =>
        p.id === restoredPreset.id ? restoredPreset : p
      );
      await commitPresetsState(nextList);
      if (restoredPreset.id === STANDARD_MAIN_PRESET_ID) {
        await trackIdbWrite(() => saveStandardMainPresetToStorage(restoredPreset));
      }
      await syncPresetToUnifiedLibrary(restoredPreset, !restoredPreset.locked).catch(() => {});

      if (!restoredPreset.locked && (restoredPreset.isPermanentSource || filePersistenceSupported !== false)) {
        try {
          await trackDiskWrite(async () => {
            const srcRes = await commitPermanentSourceCharacter(restoredPreset, resolvedGlb, {
              skipUnchangedAssets: true,
              expectedStorageVersion: targetPreset.storageVersion,
              clothingRecord: resolvedCloth,
              accessoryRecord: resolvedAcc,
            });
            if (!srcRes.ok) {
              throw new Error(srcRes.error || 'Gagal menyinkronkan Reset ke file proyek.');
            }
            if (srcRes.persistedToSource) {
              const verifiedPerm = Boolean(
                srcRes.isPermanentSource && srcRes.assetIntegrity?.verified !== false
              );
              const syncedPreset: CharacterPreset = {
                ...restoredPreset,
                storageVersion: srcRes.storageVersion ?? restoredPreset.storageVersion,
                glbAssetUrl: srcRes.glbAssetUrl ?? restoredPreset.glbAssetUrl ?? null,
                clothingGlbAssetUrl:
                  srcRes.clothingGlbAssetUrl ?? restoredPreset.clothingGlbAssetUrl ?? null,
                accessoryGlbAssetUrl:
                  srcRes.accessoryGlbAssetUrl ?? restoredPreset.accessoryGlbAssetUrl ?? null,
                isPermanentSource: verifiedPerm,
                ...(srcRes.assetIntegrity ? { assetIntegrity: srcRes.assetIntegrity } : {}),
              };
              const syncedList = presetsRef.current.map((p) =>
                p.id === syncedPreset.id ? syncedPreset : p
              );
              await commitPresetsState(syncedList);
              if (syncedPreset.id === STANDARD_MAIN_PRESET_ID) {
                await trackIdbWrite(() => saveStandardMainPresetToStorage(syncedPreset));
              }
            } else if (srcRes.filePersistenceSupported === false) {
              setFilePersistenceSupported(false);
            }
          });
        } catch (err) {
          setProfileTransferError(
            err instanceof Error
              ? err.message
              : 'Reset diterapkan di memori lokal, tetapi gagal menyinkronkan ke file proyek.'
          );
        }
      }

      await applyPresetAppearance(restoredPreset, { skipFlush: true });
      setProfileTransferNotice(
        `Karakter "${restoredPreset.name}" dikembalikan ke hasil edit terakhir yang berhasil dikunci (tanpa Auto-Fit ulang).`
      );
      window.setTimeout(() => setProfileTransferNotice(null), 2800);
      return;
    }

    if (targetPreset.id === STANDARD_MAIN_PRESET_ID) {
      await applyPresetAppearance(DEFAULT_STANDARD_PRESET, { skipFlush: true });
      return;
    }

    await applyPresetAppearance(targetPreset, { skipFlush: true });
    setProfileTransferNotice(
      `Karakter "${targetPreset.name}" dikembalikan ke kondisi tersimpan terakhir.`
    );
    window.setTimeout(() => setProfileTransferNotice(null), 2600);
  };

  const handleExportActiveCharacterZip = async () => {
    if (exportingPackage) return;
    setExportingPackage(true);
    setProfileTransferError(null);
    try {
      if (externalConfig.enabled && externalConfig.activeId) {
        flushActiveGlbRecordNow(externalConfig, false);
      }
      if (externalAccessoryConfig.enabled && externalAccessoryConfig.activeId) {
        flushActiveAccessoryRecordNow(externalAccessoryConfig, false);
      }
      const activePreset = activePresetId
        ? presetsRef.current.find((p) => p.id === activePresetId) ?? null
        : null;
      const snap = buildCurrentLiveSnapshot();
      let activeRec = findActiveGlbRecord(snap.externalConfig);
      if (
        !activeRec &&
        (activePreset?.id === STANDARD_MAIN_PRESET_ID ||
          snap.externalConfig.activeId === LUMI_DEFAULT_HAIR_ASSET.id)
      ) {
        activeRec = await ensureLumiGlbRecord(storedHairsRef.current);
      } else if (
        !activeRec &&
        (activePreset?.id === KIBO_PERMANENT_CHARACTER_ID ||
          snap.externalConfig.activeId === KIBO_DEFAULT_HAIR_ASSET.id)
      ) {
        activeRec = await ensureKiboGlbRecord(storedHairsRef.current);
      } else if (
        !activeRec &&
        snap.externalConfig.enabled &&
        activePreset?.glbAssetUrl &&
        !activePreset.glbAssetUrl.startsWith('blob:')
      ) {
        const fileName =
          snap.externalConfig.fileName ||
          activePreset.glbAssetUrl.split('/').pop() ||
          'hair.glb';
        const verifiedHair = await fetchVerifiedGlbBuffer(activePreset.glbAssetUrl, fileName);
        if (verifiedHair.ok) {
          activeRec = {
            id: snap.externalConfig.activeId || activePreset.id,
            name: cleanGlbDisplayName(fileName),
            fileName,
            mimeType: 'model/gltf-binary',
            buffer: verifiedHair.buffer,
            config: snap.externalConfig,
            thumbnail: '',
            createdAt: activePreset.createdAt ?? Date.now(),
            updatedAt: Date.now(),
            isPermanentSource: activePreset.isPermanentSource,
            assetUrl: activePreset.glbAssetUrl,
          };
        }
      }
      const clothRec = await resolveClothingBinaryForOutfit(snap.outfitStyle, activePreset);
      const accRec = snap.externalAccessoryConfig
        ? findActiveAccessoryRecord(snap.externalAccessoryConfig) ??
          activePreset?.accessoryRecord ??
          null
        : null;
      const thumb = (await captureCompactThumbnail()) || activePreset?.thumbnail || '';
      const resolvedId = activePreset?.id ?? generateUniqueCharacterId(presetsRef.current);
      const resolvedName =
        activePreset?.name?.trim() || CHARACTER_TYPE_SPECS[characterType].label;
      const tempPreset = buildPresetFromSnapshot(
        resolvedId,
        resolvedName,
        activePreset?.id === STANDARD_MAIN_PRESET_ID,
        snap,
        activeRec,
        {
          characterType,
          thumbnail: thumb,
          isPermanentSource: activePreset?.isPermanentSource,
          assetIntegrity: activePreset?.assetIntegrity,
          createdAt: activePreset?.createdAt,
          clothingRecord: clothRec,
          clothingGlbAssetUrl: activePreset?.clothingGlbAssetUrl,
          accessoryRecord: accRec,
          accessoryGlbAssetUrl: activePreset?.accessoryGlbAssetUrl,
        }
      );
      const { blob, fileName } = await buildCharacterPackageZip(tempPreset, activeRec, thumb, {
        clothingRecord: clothRec,
        accessoryRecord: accRec,
      });
      triggerFileDownload(blob, fileName);
      setProfileTransferNotice(
        `Character Package "${tempPreset.name}" (.zip) lengkap aset 3D berhasil diekspor.`
      );
      window.setTimeout(() => setProfileTransferNotice(null), 3200);
    } catch (err) {
      setProfileTransferError(
        err instanceof Error ? err.message : 'Gagal membuat paket ZIP karakter.'
      );
    } finally {
      setExportingPackage(false);
    }
  };

  const handleExportCharacterZip = async (preset: CharacterPreset) => {
    if (exportingPackage) return;
    setExportingPackage(true);
    setProfileTransferError(null);
    try {
      const latestPreset = presetsRef.current.find((p) => p.id === preset.id) ?? preset;
      const isLumiStd = latestPreset.id === STANDARD_MAIN_PRESET_ID;
      const isLiveActiveCustom = activePresetId === latestPreset.id && !isLumiStd;

      let effectivePreset: CharacterPreset;
      let rec: StoredGlbHairRecord | null = null;
      let clothRec: ModularBinaryAsset | null = null;
      let accRec: StoredGlbAccessoryRecord | null = null;
      let thumb = latestPreset.thumbnail || '';

      if (isLiveActiveCustom) {
        const snap = buildCurrentLiveSnapshot();
        rec = findActiveGlbRecord(snap.externalConfig);
        if (!rec && snap.externalConfig.activeId === LUMI_DEFAULT_HAIR_ASSET.id) {
          rec = await ensureLumiGlbRecord(storedHairsRef.current);
        } else if (
          !rec &&
          (latestPreset.id === KIBO_PERMANENT_CHARACTER_ID ||
            snap.externalConfig.activeId === KIBO_DEFAULT_HAIR_ASSET.id)
        ) {
          rec = await ensureKiboGlbRecord(storedHairsRef.current);
        } else if (
          !rec &&
          snap.externalConfig.enabled &&
          latestPreset.glbAssetUrl &&
          !latestPreset.glbAssetUrl.startsWith('blob:')
        ) {
          const fileName =
            snap.externalConfig.fileName ||
            latestPreset.glbAssetUrl.split('/').pop() ||
            'hair.glb';
          const verifiedHair = await fetchVerifiedGlbBuffer(latestPreset.glbAssetUrl, fileName);
          if (verifiedHair.ok) {
            rec = {
              id: snap.externalConfig.activeId || latestPreset.id,
              name: cleanGlbDisplayName(fileName),
              fileName,
              mimeType: 'model/gltf-binary',
              buffer: verifiedHair.buffer,
              config: snap.externalConfig,
              thumbnail: '',
              createdAt: latestPreset.createdAt ?? Date.now(),
              updatedAt: Date.now(),
              isPermanentSource: latestPreset.isPermanentSource,
              assetUrl: latestPreset.glbAssetUrl,
            };
          }
        }
        clothRec = await resolveClothingBinaryForOutfit(snap.outfitStyle, latestPreset);
        accRec = snap.externalAccessoryConfig
          ? findActiveAccessoryRecord(snap.externalAccessoryConfig) ??
            latestPreset.accessoryRecord ??
            null
          : null;
        thumb = (await captureCompactThumbnail()) || thumb;
        effectivePreset = buildPresetFromSnapshot(
          latestPreset.id,
          latestPreset.name,
          false,
          snap,
          rec,
          {
            characterType: snap.characterType,
            thumbnail: thumb,
            isPermanentSource: latestPreset.isPermanentSource,
            assetIntegrity: latestPreset.assetIntegrity,
            createdAt: latestPreset.createdAt,
            clothingRecord: clothRec,
            clothingGlbAssetUrl: latestPreset.clothingGlbAssetUrl,
            accessoryRecord: accRec,
            accessoryGlbAssetUrl: latestPreset.accessoryGlbAssetUrl,
          }
        );
      } else {
        effectivePreset =
          isLumiStd && (!latestPreset.externalConfig?.enabled || !latestPreset.externalConfig?.activeId)
            ? {
                ...latestPreset,
                externalConfig: { ...BUNDLED_PERMANENT_CHARACTER.externalConfig },
              }
            : latestPreset;
        rec = effectivePreset.glbRecord ?? null;
        if (!rec && effectivePreset.externalConfig?.enabled && effectivePreset.externalConfig?.activeId) {
          rec =
            storedHairsRef.current.find((r) => r.id === effectivePreset.externalConfig?.activeId) ??
            bundledRecordsRef.current.find((r) => r.id === effectivePreset.externalConfig?.activeId) ??
            null;
        }
        if (!rec && (isLumiStd || effectivePreset.externalConfig?.activeId === LUMI_DEFAULT_HAIR_ASSET.id)) {
          rec = await ensureLumiGlbRecord(storedHairsRef.current);
        } else if (
          !rec &&
          (effectivePreset.id === KIBO_PERMANENT_CHARACTER_ID ||
            effectivePreset.externalConfig?.activeId === KIBO_DEFAULT_HAIR_ASSET.id)
        ) {
          rec = await ensureKiboGlbRecord(storedHairsRef.current);
        } else if (
          !rec &&
          effectivePreset.externalConfig?.enabled &&
          effectivePreset.glbAssetUrl &&
          !effectivePreset.glbAssetUrl.startsWith('blob:')
        ) {
          const fileName =
            effectivePreset.externalConfig.fileName ||
            effectivePreset.glbAssetUrl.split('/').pop() ||
            'hair.glb';
          const verifiedHair = await fetchVerifiedGlbBuffer(effectivePreset.glbAssetUrl, fileName);
          if (verifiedHair.ok) {
            rec = {
              id: effectivePreset.externalConfig.activeId || effectivePreset.id,
              name: cleanGlbDisplayName(fileName),
              fileName,
              mimeType: 'model/gltf-binary',
              buffer: verifiedHair.buffer,
              config: effectivePreset.externalConfig,
              thumbnail: '',
              createdAt: effectivePreset.createdAt ?? Date.now(),
              updatedAt: Date.now(),
              isPermanentSource: effectivePreset.isPermanentSource,
              assetUrl: effectivePreset.glbAssetUrl,
            };
          }
        }
        clothRec = await resolveClothingBinaryForOutfit(
          sanitizeOutfitId(effectivePreset.outfitStyle),
          effectivePreset
        );
        accRec =
          effectivePreset.accessoryRecord ??
          (effectivePreset.externalAccessoryConfig?.enabled &&
          effectivePreset.externalAccessoryConfig.activeId
            ? storedAccessoriesRef.current.find(
                (r) => r.id === effectivePreset.externalAccessoryConfig?.activeId
              ) ?? null
            : null);
        if (activePresetId === latestPreset.id) {
          thumb = (await captureCompactThumbnail()) || thumb;
        }
      }

      const { blob, fileName } = await buildCharacterPackageZip(
        effectivePreset,
        rec,
        thumb,
        {
          clothingRecord: clothRec,
          accessoryRecord: accRec,
        }
      );
      triggerFileDownload(blob, fileName);
      setProfileTransferNotice(
        `Character Package "${effectivePreset.name}" (.zip) lengkap aset 3D berhasil diekspor.`
      );
      window.setTimeout(() => setProfileTransferNotice(null), 3200);
    } catch (err) {
      setProfileTransferError(
        err instanceof Error ? err.message : 'Gagal membuat paket ZIP karakter.'
      );
    } finally {
      setExportingPackage(false);
    }
  };

  const handleExportCharacterProfile = async () => {
    setProfileTransferError(null);
    const activePreset = presetsRef.current.find((p) => p.id === activePresetId);
    const currentSnap = buildCurrentLiveSnapshot();
    let activeRec = findActiveGlbRecord(currentSnap.externalConfig);
    if (
      !activeRec &&
      (activePreset?.id === STANDARD_MAIN_PRESET_ID ||
        currentSnap.externalConfig.activeId === LUMI_DEFAULT_HAIR_ASSET.id)
    ) {
      activeRec = await ensureLumiGlbRecord(storedHairsRef.current);
    }
    const clothRec = await resolveClothingBinaryForOutfit(currentSnap.outfitStyle, activePreset);
    const accRec = currentSnap.externalAccessoryConfig
      ? findActiveAccessoryRecord(currentSnap.externalAccessoryConfig) ??
        activePreset?.accessoryRecord ??
        null
      : null;
    const bundle = buildCharacterProfileBundle(
      currentSnap,
      activeRec,
      activePreset?.name ?? (activeRec ? `Lumi - ${activeRec.name}` : 'Lumi Character Profile'),
      {
        clothingRecord: clothRec,
        accessoryRecord: accRec,
      }
    );
    const jsonBlob = new Blob([JSON.stringify(bundle)], { type: 'application/json' });
    triggerFileDownload(jsonBlob, 'lumi-character-profile.json');
    setProfileTransferNotice('Profil karakter & aset GLB (.json) berhasil diekspor.');
    window.setTimeout(() => setProfileTransferNotice(null), 2600);
  };

  const handleImportCharacterProfile = async (file: File) => {
    setProfileImporting(true);
    setProfileTransferError(null);
    setProfileTransferNotice(null);
    try {
      const imported = await importCharacterPackageFile(file);

      let nextAsset: LoadedExternalHairAsset | null = imported.loadedAsset;
      let nextExtCfg = imported.snapshot.externalConfig;
      let nextAcc = imported.snapshot.accessories;
      let savedGlbRec: StoredGlbHairRecord | null = null;

      if (imported.glbRecord && nextAsset) {
        const thumb =
          imported.glbRecord.thumbnail ||
          getExternalHairThumbnail(imported.snapshot.head, nextAsset, nextExtCfg);
        const fullRec: StoredGlbHairRecord = {
          ...imported.glbRecord,
          thumbnail: thumb,
          isPermanentSource: false,
        };
        savedGlbRec = fullRec;

        assetCacheRef.current.set(fullRec.id, nextAsset);
        await trackIdbWrite(() => saveStoredGlbHair(fullRec));

        const exists = storedHairsRef.current.some((r) => r.id === fullRec.id);
        const nextList = exists
          ? storedHairsRef.current.map((r) => (r.id === fullRec.id ? fullRec : r))
          : [...storedHairsRef.current, fullRec];
        storedHairsRef.current = nextList;
        setStoredHairs(nextList);

        const hairAssetId = makeSafeModularId('hair_glb', fullRec.id);
        const hairBin: ModularBinaryAsset = {
          assetId: hairAssetId,
          fileName: fullRec.fileName,
          mimeType: fullRec.mimeType,
          buffer: fullRec.buffer.slice(0),
        };
        const modHair: ModularLibraryItem = {
          id: fullRec.id,
          category: 'hair',
          name: fullRec.name,
          subtitle: fullRec.fileName,
          source: 'imported',
          locked: false,
          schemaVersion: 1,
          createdAt: fullRec.createdAt,
          updatedAt: fullRec.updatedAt,
          thumbnail: thumb || undefined,
          assetRefs: [hairAssetId],
          payload: {
            externalConfig: fullRec.config,
            fileName: fullRec.fileName,
            mimeType: fullRec.mimeType,
            headBoneBinding: 'head',
            hairAssetId,
          },
        };
        modularBinariesRef.current.set(hairAssetId, hairBin);
        setModularUserItems((prev) => [
          ...prev.filter((i) => !(i.category === 'hair' && i.id === modHair.id)),
          modHair,
        ]);
        void saveModularLibraryItemUnified(modHair, [hairBin], {
          persistToSource: true,
        }).catch(() => {});

        nextAcc = { ...EMPTY_ACCESSORY_CONFIG };
      } else {
        nextAsset = null;
        nextExtCfg = { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
      }

      let savedClothRec: ModularBinaryAsset | null = null;
      if (
        imported.clothingRecord &&
        imported.clothingRecord.buffer.byteLength > 0 &&
        isCustomClothingId(imported.snapshot.outfitStyle)
      ) {
        const clothId = imported.snapshot.outfitStyle;
        const clothAssetId = makeSafeModularId('cloth_glb', clothId);
        const clothBin: ModularBinaryAsset = {
          assetId: clothAssetId,
          fileName: imported.clothingRecord.fileName,
          mimeType: imported.clothingRecord.mimeType || 'model/gltf-binary',
          buffer: imported.clothingRecord.buffer.slice(0),
        };
        savedClothRec = clothBin;
        modularBinariesRef.current.set(clothAssetId, clothBin);
        const modCloth: ModularLibraryItem = {
          id: clothId,
          category: 'clothing',
          name: cleanGlbDisplayName(clothBin.fileName),
          subtitle: clothBin.fileName,
          source: 'imported',
          locked: false,
          schemaVersion: 1,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          assetRefs: [clothAssetId],
          payload: {
            outfitStyle: clothId,
            outfitFitting: imported.snapshot.outfitFitting,
            ...(imported.snapshot.customOutfitFitMap?.[clothId]
              ? { customFit: imported.snapshot.customOutfitFitMap[clothId] }
              : {}),
            fileName: clothBin.fileName,
            mimeType: clothBin.mimeType,
            clothingAssetId: clothAssetId,
          },
        };
        setModularUserItems((prev) => [
          ...prev.filter((i) => !(i.category === 'clothing' && i.id === modCloth.id)),
          modCloth,
        ]);
        void saveModularLibraryItemUnified(modCloth, [clothBin], {
          persistToSource: true,
        }).catch(() => {});
      }

      let savedAccRec: StoredGlbAccessoryRecord | null = null;
      let nextExtAccCfg: ExternalAccessoryConfig = sanitizeExternalAccessoryConfig(
        imported.snapshot.externalAccessoryConfig ?? DEFAULT_EXTERNAL_ACCESSORY_CONFIG
      );
      if (imported.accessoryRecord && imported.loadedAccessoryAsset) {
        const accThumb =
          imported.accessoryRecord.thumbnail ||
          getExternalAccessoryThumbnail(
            imported.snapshot.head,
            imported.loadedAccessoryAsset,
            nextExtAccCfg
          );
        const fullAccRec: StoredGlbAccessoryRecord = {
          ...imported.accessoryRecord,
          thumbnail: accThumb,
          isPermanentSource: false,
        };
        savedAccRec = fullAccRec;
        accAssetCacheRef.current.set(fullAccRec.id, imported.loadedAccessoryAsset);
        await trackIdbWrite(() => saveStoredGlbAccessory(fullAccRec));

        const existsAcc = storedAccessoriesRef.current.some((r) => r.id === fullAccRec.id);
        const nextAccList = existsAcc
          ? storedAccessoriesRef.current.map((r) => (r.id === fullAccRec.id ? fullAccRec : r))
          : [...storedAccessoriesRef.current, fullAccRec];
        storedAccessoriesRef.current = nextAccList;
        setStoredAccessories(nextAccList);

        const accAssetId = makeSafeModularId('acc_glb', fullAccRec.id);
        const accBin: ModularBinaryAsset = {
          assetId: accAssetId,
          fileName: fullAccRec.fileName,
          mimeType: fullAccRec.mimeType,
          buffer: fullAccRec.buffer.slice(0),
        };
        const modAcc: ModularLibraryItem = {
          id: fullAccRec.id,
          category: 'accessory',
          name: fullAccRec.name,
          subtitle: fullAccRec.fileName,
          source: 'imported',
          locked: false,
          schemaVersion: 1,
          createdAt: fullAccRec.createdAt,
          updatedAt: fullAccRec.updatedAt,
          thumbnail: accThumb || undefined,
          assetRefs: [accAssetId],
          payload: {
            externalAccessoryConfig: fullAccRec.config,
            fileName: fullAccRec.fileName,
            mimeType: fullAccRec.mimeType,
            accessoryAssetId: accAssetId,
          },
        };
        modularBinariesRef.current.set(accAssetId, accBin);
        setModularUserItems((prev) => [
          ...prev.filter((i) => !(i.category === 'accessory' && i.id === modAcc.id)),
          modAcc,
        ]);
        void saveModularLibraryItemUnified(modAcc, [accBin], {
          persistToSource: true,
        }).catch(() => {});
        nextExtAccCfg = fullAccRec.config;
      } else {
        nextExtAccCfg = { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG };
      }

      const importedBody = sanitizeBodyProfile(imported.snapshot.bodyProfile);
      const importedType = inferCharacterType(imported.characterType, importedBody);
      const importedScale = sanitizeBodyScale(imported.snapshot.bodyScale);
      const importedSkin = sanitizeSkinColor(imported.snapshot.skinColor, DEFAULT_SKIN_COLOR);
      const importedSnap: StudioSessionSnapshot = {
        ...imported.snapshot,
        accessories: nextAcc,
        externalAccessoryConfig: nextExtAccCfg,
        bodyProfile: importedBody,
        characterType: importedType,
        bodyScale: importedScale,
        skinColor: importedSkin,
        externalConfig: nextExtCfg,
      };

      const importedId = generateUniqueCharacterId(presetsRef.current);
      const remappedLockedSnap = imported.lastLockedSnapshot
        ? {
            ...imported.lastLockedSnapshot,
            id: importedId,
            hairAssetMeta:
              savedGlbRec && imported.lastLockedSnapshot.hairAssetMeta
                ? {
                    ...imported.lastLockedSnapshot.hairAssetMeta,
                    id: savedGlbRec.id,
                  }
                : imported.lastLockedSnapshot.hairAssetMeta,
            clothingAssetMeta:
              savedClothRec && imported.lastLockedSnapshot.clothingAssetMeta
                ? {
                    ...imported.lastLockedSnapshot.clothingAssetMeta,
                    id: importedSnap.outfitStyle,
                  }
                : imported.lastLockedSnapshot.clothingAssetMeta,
            accessoryAssetMeta:
              savedAccRec && imported.lastLockedSnapshot.accessoryAssetMeta
                ? {
                    ...imported.lastLockedSnapshot.accessoryAssetMeta,
                    id: savedAccRec.id,
                  }
                : imported.lastLockedSnapshot.accessoryAssetMeta,
          }
        : imported.locked
        ? undefined
        : null;

      let importedPreset = buildPresetFromSnapshot(
        importedId,
        imported.profileName,
        Boolean(imported.locked),
        importedSnap,
        savedGlbRec,
        {
          characterType: importedType,
          thumbnail: imported.thumbnail,
          isPermanentSource: false,
          lockedVersion: imported.lockedVersion ?? (imported.locked ? 1 : 0),
          storageVersion: imported.storageVersion ?? 1,
          lastLockedSnapshot: remappedLockedSnap,
          clothingRecord: savedClothRec,
          accessoryRecord: savedAccRec,
        }
      );

      if (filePersistenceSupported !== false) {
        const diskRes = await commitPermanentSourceCharacter(importedPreset, savedGlbRec, {
          commitLock: Boolean(importedPreset.locked),
          clothingRecord: savedClothRec,
          accessoryRecord: savedAccRec,
        });
        if (diskRes.ok && diskRes.persistedToSource) {
          importedPreset = {
            ...importedPreset,
            storageVersion: diskRes.storageVersion ?? importedPreset.storageVersion,
            glbAssetUrl: diskRes.glbAssetUrl ?? null,
            clothingGlbAssetUrl: diskRes.clothingGlbAssetUrl ?? null,
            accessoryGlbAssetUrl: diskRes.accessoryGlbAssetUrl ?? null,
            isPermanentSource: Boolean(
              diskRes.isPermanentSource && diskRes.assetIntegrity?.verified !== false
            ),
            ...(diskRes.assetIntegrity ? { assetIntegrity: diskRes.assetIntegrity } : {}),
          };
        }
      }

      lastSavedPresetFingerprintRef.current.set(
        importedPreset.id,
        computePresetContentFingerprint(importedPreset)
      );
      const nextPresets = [...presetsRef.current, importedPreset];
      await commitPresetsState(nextPresets);
      await syncPresetToUnifiedLibrary(importedPreset, true).catch(() => {});

      // Do NOT override the active character currently shown in viewport — only add to Character Library!
      setProfileTransferNotice(
        `Karakter "${imported.profileName}" berhasil ditambahkan ke Character Library tanpa mengubah karakter aktif.`
      );
      window.setTimeout(() => setProfileTransferNotice(null), 3400);
    } catch (err) {
      setProfileTransferError(
        err instanceof Error ? err.message : 'Gagal mengimpor paket karakter.'
      );
    } finally {
      setProfileImporting(false);
    }
  };

  const handleApplyAll = async () => {
    window.clearTimeout(idbSaveTimerRef.current);
    window.clearTimeout(glbConfigSyncTimerRef.current);
    window.clearTimeout(accConfigSyncTimerRef.current);
    pendingSessionDebounceRef.current = false;
    pendingGlbDebounceRef.current = false;
    pendingAccGlbDebounceRef.current = false;

    const liveCam = viewportRef.current?.getCameraPose();
    const current = latestSnapshotRef.current;
    const snapshot: StudioSessionSnapshot = {
      ...current,
      updatedAt: Date.now(),
      camera: {
        ...current.camera,
        pos: liveCam ? liveCam.pos : current.camera.pos,
        target: liveCam ? liveCam.target : current.camera.target,
      },
    };
    latestSnapshotRef.current = snapshot;
    saveStudioSessionToLocalSync(snapshot);
    try {
      await trackIdbWrite(async () => {
        await saveStudioSessionToIdb(snapshot);
        if (
          snapshot.externalConfig.enabled &&
          snapshot.externalConfig.activeId &&
          snapshot.externalConfig.activeId !== BUNDLED_PERMANENT_CHARACTER.externalConfig.activeId &&
          !isPresetLockedById(snapshot.activePresetId)
        ) {
          const rec = storedHairsRef.current.find(
            (r) => r.id === snapshot.externalConfig.activeId
          );
          if (rec) {
            const updatedRec: StoredGlbHairRecord = {
              ...rec,
              config: sanitizeExternalHairConfig({
                ...snapshot.externalConfig,
                enabled: true,
                activeId: rec.id,
                fileName: rec.fileName,
              }),
              updatedAt: Date.now(),
            };
            storedHairsRef.current = storedHairsRef.current.map((r) =>
              r.id === rec.id ? updatedRec : r
            );
            setStoredHairs(storedHairsRef.current);
            await saveStoredGlbHair(updatedRec);
          }
        }
        if (
          snapshot.externalAccessoryConfig?.enabled &&
          snapshot.externalAccessoryConfig.activeId &&
          !isPresetLockedById(snapshot.activePresetId)
        ) {
          const accRec = storedAccessoriesRef.current.find(
            (r) => r.id === snapshot.externalAccessoryConfig?.activeId
          );
          if (accRec) {
            const updatedAccRec: StoredGlbAccessoryRecord = {
              ...accRec,
              config: sanitizeExternalAccessoryConfig({
                ...snapshot.externalAccessoryConfig,
                enabled: true,
                activeId: accRec.id,
                fileName: accRec.fileName,
              }),
              updatedAt: Date.now(),
            };
            storedAccessoriesRef.current = storedAccessoriesRef.current.map((r) =>
              r.id === accRec.id ? updatedAccRec : r
            );
            setStoredAccessories(storedAccessoriesRef.current);
            await saveStoredGlbAccessory(updatedAccRec);
          }
        }
      });
      setAppliedNotice(true);
      window.setTimeout(() => setAppliedNotice(false), 1600);
    } catch {
      // saveStatus is already set to 'error' by trackIdbWrite
    }
  };

  const handleCreateNewCharacter = async (
    name: string,
    type: CharacterTypeId,
    mode: 'blank_type' | 'clone_active'
  ) => {
    const safeType = sanitizeCharacterType(type);
    const spec = CHARACTER_TYPE_SPECS[safeType];
    const newId = `char-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    let newPreset: CharacterPreset;

    if (mode === 'clone_active') {
      const snap = buildCurrentLiveSnapshot({
        bodyProfile: spec.defaultBodyProfile,
        characterType: safeType,
        bodyScale: { ...spec.defaultBodyScale },
      });
      const activeRec = findActiveGlbRecord(snap.externalConfig);
      const clothRec = await resolveClothingBinaryForOutfit(snap.outfitStyle);
      const accRec = snap.externalAccessoryConfig
        ? findActiveAccessoryRecord(snap.externalAccessoryConfig)
        : null;
      newPreset = buildPresetFromSnapshot(newId, name, false, snap, activeRec, {
        characterType: safeType,
        isPermanentSource: false,
        clothingRecord: clothRec,
        accessoryRecord: accRec,
      });
    } else {
      const isMaleFamily =
        safeType === 'male_standard' ||
        safeType === 'male_adult' ||
        safeType === 'boy_child' ||
        safeType === 'elder_male';
      const baseSnap = createDefaultStudioSession();
      const blankSnap: StudioSessionSnapshot = {
        ...baseSnap,
        updatedAt: Date.now(),
        head: { ...spec.defaultHead },
        accessories: { ...EMPTY_ACCESSORY_CONFIG },
        externalAccessoryConfig: { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG },
        faceStyle: isMaleFamily ? 'stoic_slit' : 'sweet_anime',
        eyeConfig: { ...DEFAULT_EYE_CUSTOM_CONFIG },
        gaze: { x: 0, y: 0 },
        autoBlink: true,
        expression: 'netral',
        expressionIntensity: 1,
        skinColor: spec.defaultSkinColor,
        outfitStyle: isMaleFamily ? 'vintage_plaid_streetwear' : 'lumi_pastel_default',
        outfitFitting: { ...DEFAULT_OUTFIT_FITTING },
        bodyProfile: spec.defaultBodyProfile,
        characterType: safeType,
        bodyScale: { ...spec.defaultBodyScale },
        externalConfig: { ...DEFAULT_EXTERNAL_HAIR_CONFIG },
        motionMode: 'idle',
      };
      newPreset = buildPresetFromSnapshot(newId, name, false, blankSnap, null, {
        characterType: safeType,
        isPermanentSource: false,
      });
    }

    const next = [...presetsRef.current, newPreset];
    await commitPresetsState(next);
    await syncPresetToUnifiedLibrary(newPreset, true).catch(() => {});
    await applyPresetAppearance(newPreset);
    window.clearTimeout(thumbCaptureTimerRef.current);
    thumbCaptureTimerRef.current = window.setTimeout(() => {
      void captureCompactThumbnail().then((thumb) => {
        if (!thumb || !isMountedRef.current) return;
        const updated = presetsRef.current.map((p) =>
          p.id === newId && !p.locked ? { ...p, thumbnail: thumb } : p
        );
        void commitPresetsState(updated).catch(() => {});
        const saved = updated.find((p) => p.id === newId && !p.locked);
        if (saved) void syncPresetToUnifiedLibrary(saved, true).catch(() => {});
      });
    }, 240);
  };

  const handleSaveActiveCharacter = async () => {
    setProfileTransferError(null);
    window.clearTimeout(characterAutoSaveTimerRef.current);
    window.clearTimeout(thumbCaptureTimerRef.current);
    pendingCharacterDebounceRef.current = false;
    const preCheckPreset = presetsRef.current.find((p) => p.id === activePresetId);
    if (!preCheckPreset || preCheckPreset.locked) {
      if (preCheckPreset?.locked) {
        setProfileTransferError(
          `Karakter "${preCheckPreset.name}" sedang dikunci. Buka kunci terlebih dahulu untuk mengedit.`
        );
      }
      return;
    }
    await (autoSaveChainByCharRef.current.get(preCheckPreset.id) ?? Promise.resolve()).catch(
      () => {}
    );
    const currentPreset = presetsRef.current.find((p) => p.id === preCheckPreset.id);
    if (!currentPreset || currentPreset.locked) return;

    try {
      if (externalConfig.enabled && externalConfig.activeId) {
        flushActiveGlbRecordNow(externalConfig, false);
      }
      if (externalAccessoryConfig.enabled && externalAccessoryConfig.activeId) {
        flushActiveAccessoryRecordNow(externalAccessoryConfig, false);
      }
      const snap = buildCurrentLiveSnapshot();
      const activeRec = findActiveGlbRecord(snap.externalConfig);
      const clothRec = await resolveClothingBinaryForOutfit(snap.outfitStyle, currentPreset);
      const accRec = snap.externalAccessoryConfig
        ? findActiveAccessoryRecord(snap.externalAccessoryConfig) ??
          currentPreset.accessoryRecord ??
          null
        : null;
      const thumb = (await captureCompactThumbnail()) || currentPreset.thumbnail || '';
      const nextStorageVersion = (currentPreset.storageVersion ?? 1) + 1;
      const updatedPreset = buildPresetFromSnapshot(
        currentPreset.id,
        currentPreset.name,
        false,
        snap,
        activeRec,
        {
          characterType: snap.characterType,
          thumbnail: thumb,
          isPermanentSource: currentPreset.isPermanentSource,
          assetIntegrity: currentPreset.assetIntegrity,
          createdAt: currentPreset.createdAt,
          lockedVersion: currentPreset.lockedVersion ?? 0,
          storageVersion: nextStorageVersion,
          lastLockedSnapshot: currentPreset.lastLockedSnapshot ?? null,
          glbAssetUrl: currentPreset.glbAssetUrl ?? null,
          clothingRecord: clothRec,
          clothingGlbAssetUrl: currentPreset.clothingGlbAssetUrl ?? null,
          accessoryRecord: accRec,
          accessoryGlbAssetUrl: currentPreset.accessoryGlbAssetUrl ?? null,
        }
      );

      lastSavedPresetFingerprintRef.current.set(
        updatedPreset.id,
        computePresetContentFingerprint(updatedPreset)
      );
      const next = presetsRef.current.map((p) =>
        p.id === currentPreset.id ? updatedPreset : p
      );
      await commitPresetsState(next);
      if (updatedPreset.id === STANDARD_MAIN_PRESET_ID) {
        await trackIdbWrite(() => saveStandardMainPresetToStorage(updatedPreset));
      }
      await syncPresetToUnifiedLibrary(updatedPreset, true);
      commitSessionSnapshotNow({ activePresetId: updatedPreset.id });

      if (updatedPreset.isPermanentSource || filePersistenceSupported !== false) {
        await trackDiskWrite(async () => {
          const res = await commitPermanentSourceCharacter(updatedPreset, activeRec, {
            skipUnchangedAssets: true,
            expectedStorageVersion: currentPreset.storageVersion,
            clothingRecord: clothRec,
            accessoryRecord: accRec,
          });
          if (!res.ok) {
            throw new Error(res.error || 'Gagal menyimpan perubahan ke file proyek.');
          }
          if (res.persistedToSource) {
            const verifiedPerm = Boolean(
              res.isPermanentSource && res.assetIntegrity?.verified !== false
            );
            const syncedPreset: CharacterPreset = {
              ...updatedPreset,
              storageVersion: res.storageVersion ?? updatedPreset.storageVersion,
              glbAssetUrl: res.glbAssetUrl ?? updatedPreset.glbAssetUrl ?? null,
              clothingGlbAssetUrl:
                res.clothingGlbAssetUrl ?? updatedPreset.clothingGlbAssetUrl ?? null,
              accessoryGlbAssetUrl:
                res.accessoryGlbAssetUrl ?? updatedPreset.accessoryGlbAssetUrl ?? null,
              isPermanentSource: verifiedPerm,
              ...(res.assetIntegrity ? { assetIntegrity: res.assetIntegrity } : {}),
            };
            const syncedNext = presetsRef.current.map((p) =>
              p.id === syncedPreset.id ? syncedPreset : p
            );
            await commitPresetsState(syncedNext);
            if (syncedPreset.id === STANDARD_MAIN_PRESET_ID) {
              await trackIdbWrite(() => saveStandardMainPresetToStorage(syncedPreset));
            }
            await syncPresetToUnifiedLibrary(syncedPreset, true).catch(() => {});
          } else if (res.filePersistenceSupported === false) {
            setFilePersistenceSupported(false);
          }
        });
      }

      setCharacterSavedNotice(true);
      window.setTimeout(() => setCharacterSavedNotice(false), 1800);
    } catch (err) {
      setProfileTransferError(
        err instanceof Error ? err.message : 'Gagal menyimpan perubahan karakter.'
      );
    }
  };

  const handleSavePreset = async (name: string) => {
    setProfileTransferError(null);
    try {
      if (externalConfig.enabled && externalConfig.activeId) {
        flushActiveGlbRecordNow(externalConfig, false);
      }
      if (externalAccessoryConfig.enabled && externalAccessoryConfig.activeId) {
        flushActiveAccessoryRecordNow(externalAccessoryConfig, false);
      }
      const trimmedName = name.trim() || CHARACTER_TYPE_SPECS[characterType].label;
      const snap = buildCurrentLiveSnapshot();
      const activeRec = findActiveGlbRecord(snap.externalConfig);
      const clothRec = await resolveClothingBinaryForOutfit(snap.outfitStyle);
      const accRec = snap.externalAccessoryConfig
        ? findActiveAccessoryRecord(snap.externalAccessoryConfig)
        : null;
      const thumb = await captureCompactThumbnail();
      const newId = generateUniqueCharacterId(presetsRef.current);
      const newPreset = buildPresetFromSnapshot(
        newId,
        trimmedName,
        false,
        snap,
        activeRec,
        {
          characterType,
          thumbnail: thumb,
          isPermanentSource: false,
          clothingRecord: clothRec,
          accessoryRecord: accRec,
        }
      );
      const next = [...presetsRef.current, newPreset];
      await commitPresetsState(next);
      await syncPresetToUnifiedLibrary(newPreset, true).catch(() => {});
      lastSelectedPresetIdRef.current = newPreset.id;
      setActivePresetId(newPreset.id);
      commitSessionSnapshotNow({ activePresetId: newPreset.id });
      setCharacterSavedNotice(true);
      window.setTimeout(() => setCharacterSavedNotice(false), 1800);
    } catch (err) {
      setProfileTransferError(
        err instanceof Error ? err.message : 'Gagal menyimpan karakter baru ke penyimpanan.'
      );
    }
  };

  const handleLoadPreset = async (preset: CharacterPreset) => {
    const target =
      preset.locked && preset.lastLockedSnapshot
        ? lockedSnapshotToPreset(preset, preset.lastLockedSnapshot, preset.glbRecord ?? null, {
            clothingRecord: preset.clothingRecord ?? null,
            accessoryRecord: preset.accessoryRecord ?? null,
          })
        : preset;
    await applyPresetAppearance(target);
  };

  const handleRenamePreset = async (id: string, nextName: string) => {
    const target = presetsRef.current.find((p) => p.id === id);
    const trimmed = nextName.trim();
    if (!target || target.locked || !trimmed) return;
    setProfileTransferError(null);
    const prevList = presetsRef.current;
    try {
      const updatedTarget: CharacterPreset = {
        ...target,
        name: trimmed,
        locked: false,
        storageVersion: (target.storageVersion ?? 1) + 1,
        updatedAt: Date.now(),
      };
      const next = prevList.map((p) => (p.id === id ? updatedTarget : p));
      await commitPresetsState(next);
      if (updatedTarget.id === STANDARD_MAIN_PRESET_ID) {
        await trackIdbWrite(() => saveStandardMainPresetToStorage(updatedTarget));
      }
      await syncPresetToUnifiedLibrary(updatedTarget, true);
      if (updatedTarget.isPermanentSource) {
        const rec =
          updatedTarget.glbRecord ??
          (updatedTarget.externalConfig?.enabled && updatedTarget.externalConfig.activeId
            ? storedHairsRef.current.find((r) => r.id === updatedTarget.externalConfig?.activeId) ??
              bundledRecordsRef.current.find((r) => r.id === updatedTarget.externalConfig?.activeId) ??
              null
            : null);
        const clothRec = await resolveClothingBinaryForOutfit(
          sanitizeOutfitId(updatedTarget.outfitStyle),
          updatedTarget
        );
        const accRec =
          updatedTarget.accessoryRecord ??
          (updatedTarget.externalAccessoryConfig?.enabled &&
          updatedTarget.externalAccessoryConfig.activeId
            ? storedAccessoriesRef.current.find(
                (r) => r.id === updatedTarget.externalAccessoryConfig?.activeId
              ) ?? null
            : null);
        const res = await commitPermanentSourceCharacter(updatedTarget, rec, {
          expectedStorageVersion: target.storageVersion,
          clothingRecord: clothRec,
          accessoryRecord: accRec,
        });
        if (!res.ok) {
          throw new Error(res.error || 'Gagal mengganti nama pada file proyek.');
        }
        const syncedTarget: CharacterPreset = {
          ...updatedTarget,
          storageVersion: res.storageVersion ?? updatedTarget.storageVersion,
          isPermanentSource: Boolean(
            res.persistedToSource &&
              res.isPermanentSource &&
              res.assetIntegrity?.verified !== false
          ),
          ...(res.assetIntegrity ? { assetIntegrity: res.assetIntegrity } : {}),
        };
        const syncedNext = presetsRef.current.map((p) => (p.id === id ? syncedTarget : p));
        await commitPresetsState(syncedNext);
        if (id === STANDARD_MAIN_PRESET_ID) {
          await trackIdbWrite(() => saveStandardMainPresetToStorage(syncedTarget));
        }
      }
    } catch (err) {
      presetsRef.current = prevList;
      setPresets(prevList);
      persistCustomPresetsLocal(prevList);
      setProfileTransferError(
        err instanceof Error ? err.message : 'Gagal mengganti nama karakter.'
      );
    }
  };

  const handleCommitPermanentSource = async (preset: CharacterPreset) => {
    if (preset.locked) return;
    setPermanentSavingId(preset.id);
    setProfileTransferError(null);
    const prevList = presetsRef.current;
    try {
      let targetPreset = preset;
      let clothRec: ModularBinaryAsset | null = null;
      let accRec: StoredGlbAccessoryRecord | null = null;

      if (activePresetId === preset.id) {
        if (externalConfig.enabled && externalConfig.activeId) {
          flushActiveGlbRecordNow(externalConfig, false);
        }
        if (externalAccessoryConfig.enabled && externalAccessoryConfig.activeId) {
          flushActiveAccessoryRecordNow(externalAccessoryConfig, false);
        }
        const snap = buildCurrentLiveSnapshot();
        const activeRec = findActiveGlbRecord(snap.externalConfig);
        clothRec = await resolveClothingBinaryForOutfit(snap.outfitStyle, preset);
        accRec = snap.externalAccessoryConfig
          ? findActiveAccessoryRecord(snap.externalAccessoryConfig) ??
            preset.accessoryRecord ??
            null
          : null;
        const thumb = (await captureCompactThumbnail()) || preset.thumbnail || '';
        targetPreset = buildPresetFromSnapshot(preset.id, preset.name, false, snap, activeRec, {
          characterType: snap.characterType,
          thumbnail: thumb,
          isPermanentSource: Boolean(preset.isPermanentSource),
          assetIntegrity: preset.assetIntegrity,
          createdAt: preset.createdAt,
          lockedVersion: preset.lockedVersion ?? 0,
          storageVersion: (preset.storageVersion ?? 1) + 1,
          lastLockedSnapshot: preset.lastLockedSnapshot ?? null,
          glbAssetUrl: preset.glbAssetUrl ?? null,
          clothingRecord: clothRec,
          clothingGlbAssetUrl: preset.clothingGlbAssetUrl ?? null,
          accessoryRecord: accRec,
          accessoryGlbAssetUrl: preset.accessoryGlbAssetUrl ?? null,
        });
      } else {
        clothRec = await resolveClothingBinaryForOutfit(
          sanitizeOutfitId(preset.outfitStyle),
          preset
        );
        accRec =
          preset.accessoryRecord ??
          (preset.externalAccessoryConfig?.enabled && preset.externalAccessoryConfig.activeId
            ? storedAccessoriesRef.current.find(
                (r) => r.id === preset.externalAccessoryConfig?.activeId
              ) ?? null
            : null);
        targetPreset = {
          ...preset,
          locked: false,
          clothingRecord: clothRec,
          accessoryRecord: accRec,
          storageVersion: (preset.storageVersion ?? 1) + 1,
          updatedAt: Date.now(),
        };
      }

      const glbRec =
        targetPreset.glbRecord ??
        (targetPreset.externalConfig?.enabled && targetPreset.externalConfig.activeId
          ? storedHairsRef.current.find((r) => r.id === targetPreset.externalConfig?.activeId) ??
            bundledRecordsRef.current.find((r) => r.id === targetPreset.externalConfig?.activeId) ??
            null
          : null);

      const res = await commitPermanentSourceCharacter(targetPreset, glbRec, {
        expectedStorageVersion: preset.storageVersion,
        clothingRecord: clothRec,
        accessoryRecord: accRec,
      });
      if (!res.ok) {
        throw new Error(res.error || 'Gagal menyimpan karakter ke file proyek.');
      }

      const verifiedPermanent = Boolean(
        res.persistedToSource &&
          res.isPermanentSource &&
          res.assetIntegrity?.verified !== false
      );
      const finalPreset: CharacterPreset = {
        ...targetPreset,
        storageVersion: res.storageVersion ?? targetPreset.storageVersion,
        glbAssetUrl: res.glbAssetUrl ?? targetPreset.glbAssetUrl ?? null,
        clothingGlbAssetUrl:
          res.clothingGlbAssetUrl ?? targetPreset.clothingGlbAssetUrl ?? null,
        accessoryGlbAssetUrl:
          res.accessoryGlbAssetUrl ?? targetPreset.accessoryGlbAssetUrl ?? null,
        isPermanentSource: verifiedPermanent,
        ...(res.assetIntegrity ? { assetIntegrity: res.assetIntegrity } : {}),
      };
      const next = prevList.map((p) => (p.id === targetPreset.id ? finalPreset : p));
      await commitPresetsState(next);
      if (finalPreset.id === STANDARD_MAIN_PRESET_ID) {
        await trackIdbWrite(() => saveStandardMainPresetToStorage(finalPreset));
      }
      await syncPresetToUnifiedLibrary(finalPreset, true);

      if (verifiedPermanent) {
        setProfileTransferNotice(
          `Karakter "${targetPreset.name}" berhasil ditulis permanen ke file proyek & terverifikasi.`
        );
        window.setTimeout(() => setProfileTransferNotice(null), 3200);
      } else if (!res.persistedToSource) {
        setFilePersistenceSupported(false);
        setProfileTransferNotice(
          `Karakter "${targetPreset.name}" tersimpan di IndexedDB. Server saat ini tidak mendukung penulisan file proyek — gunakan Export Backup ZIP untuk salinan permanen.`
        );
        window.setTimeout(() => setProfileTransferNotice(null), 4200);
      } else {
        const missing = res.assetIntegrity?.missingFiles?.join(', ') || 'file GLB pendukung';
        setProfileTransferError(
          `Konfigurasi "${targetPreset.name}" disimpan, tetapi label Permanen Source ditahan karena aset belum lengkap: ${missing}.`
        );
      }
    } catch (err) {
      presetsRef.current = prevList;
      setPresets(prevList);
      persistCustomPresetsLocal(prevList);
      setProfileTransferError(
        err instanceof Error ? err.message : 'Gagal menyimpan karakter permanen.'
      );
    } finally {
      setPermanentSavingId(null);
    }
  };

  const handleDuplicatePreset = (preset: CharacterPreset) => {
    const latest = presetsRef.current.find((p) => p.id === preset.id) ?? preset;
    const cloned = clonePresetData(latest);
    const dup: CharacterPreset = {
      id: generateUniqueCharacterId(presetsRef.current),
      name: `${latest.name} (Salinan)`,
      characterType: cloned.characterType,
      locked: false,
      lockedVersion: 0,
      storageVersion: 1,
      lastLockedSnapshot: null,
      isPermanentSource: false,
      glbAssetUrl: null,
      clothingGlbAssetUrl: null,
      accessoryGlbAssetUrl: null,
      ...(latest.thumbnail ? { thumbnail: latest.thumbnail } : {}),
      createdAt: Date.now(),
      schemaVersion: STANDARD_PRESET_SCHEMA_VERSION,
      updatedAt: Date.now(),
      head: cloned.head,
      accessories: cloned.accessories,
      externalAccessoryConfig: cloned.externalAccessoryConfig,
      ...(cloned.accessoryRecord ? { accessoryRecord: cloned.accessoryRecord } : {}),
      faceStyle: cloned.faceStyle,
      eyeConfig: cloned.eyeConfig,
      gaze: cloned.gaze,
      autoBlink: cloned.autoBlink,
      expression: cloned.expression,
      expressionIntensity: cloned.expressionIntensity,
      skinColor: cloned.skinColor,
      outfitStyle: cloned.outfitStyle,
      outfitFitting: cloned.outfitFitting,
      outfitFittingMap: cloned.outfitFittingMap,
      customOutfitFitMap: cloned.customOutfitFitMap,
      ...(cloned.clothingRecord ? { clothingRecord: cloned.clothingRecord } : {}),
      bodyProfile: cloned.bodyProfile,
      bodyScale: cloned.bodyScale,
      motionMode: cloned.motionMode,
      outlineOn: cloned.outlineOn,
      showReference: cloned.showReference,
      camera: cloned.camera,
      ...(cloned.externalConfig ? { externalConfig: cloned.externalConfig } : {}),
      ...(cloned.glbRecord ? { glbRecord: cloned.glbRecord } : {}),
    };
    const next = [...presetsRef.current, dup];
    void commitPresetsState(next)
      .then(() => syncPresetToUnifiedLibrary(dup, true))
      .catch((err) => {
        setProfileTransferError(
          err instanceof Error ? err.message : 'Gagal menduplikat karakter.'
        );
      });
  };

  const handleDeletePreset = async (id: string) => {
    if (deletingPresetIdsRef.current.has(id)) return;
    const target = presetsRef.current.find((p) => p.id === id);
    if (!target || target.id === STANDARD_MAIN_PRESET_ID) return;
    if (target.locked) {
      setProfileTransferError(
        `Karakter "${target.name}" sedang terkunci. Buka kunci terlebih dahulu sebelum menghapus.`
      );
      return;
    }
    deletingPresetIdsRef.current.add(id);
    setProfileTransferError(null);
    window.clearTimeout(characterAutoSaveTimerRef.current);
    window.clearTimeout(thumbCaptureTimerRef.current);
    window.clearTimeout(idbSaveTimerRef.current);
    pendingCharacterDebounceRef.current = false;
    pendingSessionDebounceRef.current = false;
    refreshSaveStatus();

    const prevList = presetsRef.current;
    try {
      await (autoSaveChainByCharRef.current.get(id) ?? Promise.resolve()).catch(() => {});

      let persistedServerDelete = false;
      if (filePersistenceSupported !== false) {
        const rmRes = await removePermanentSourceCharacter(id);
        if (!rmRes.ok) {
          throw new Error(rmRes.error || 'Gagal menghapus file permanen karakter.');
        }
        persistedServerDelete = Boolean(rmRes.persistedToSource);
        if (rmRes.deletedCharacterIds && rmRes.deletedCharacterIds.length > 0) {
          deletedIdsRef.current = await loadDeletedCharacterIds(rmRes.deletedCharacterIds);
        }
      }

      deletedIdsRef.current = await recordDeletedCharacterId(id);
      lastSavedPresetFingerprintRef.current.delete(id);

      const next = presetsRef.current.filter((p) => p.id !== id || p.id === STANDARD_MAIN_PRESET_ID);
      await commitPresetsState(next);

      const modItem = characterPresetToModularItem(target);
      await deleteModularLibraryItemUnified(modItem, { skipServerDelete: persistedServerDelete });
      setModularUserItems((prev) =>
        prev.filter((i) => !(i.category === 'character' && i.id === id))
      );

      const wasActive =
        activePresetId === id ||
        lastSelectedPresetIdRef.current === id ||
        latestSnapshotRef.current.activePresetId === id;
      if (wasActive) {
        const fallbackLumi =
          next.find((p) => p.id === STANDARD_MAIN_PRESET_ID) ?? DEFAULT_STANDARD_PRESET;
        await applyPresetAppearance(fallbackLumi, { skipFlush: true });
      } else {
        commitSessionSnapshotNow({
          activePresetId:
            activePresetId && activePresetId !== id ? activePresetId : STANDARD_MAIN_PRESET_ID,
        });
      }

      setProfileTransferNotice(`Karakter "${target.name}" berhasil dihapus secara permanen.`);
      window.setTimeout(() => setProfileTransferNotice(null), 2400);
    } catch (err) {
      if (!deletedIdsRef.current.has(id)) {
        presetsRef.current = prevList;
        setPresets(prevList);
        persistCustomPresetsLocal(prevList);
      }
      setProfileTransferError(
        err instanceof Error ? err.message : 'Gagal menghapus karakter secara permanen.'
      );
    } finally {
      deletingPresetIdsRef.current.delete(id);
    }
  };

  const handleTogglePresetLock = async (id: string) => {
    if (lockBusyRef.current.has(id)) return;
    const preTarget = presetsRef.current.find((p) => p.id === id);
    if (!preTarget) return;

    lockBusyRef.current.add(id);
    window.clearTimeout(idbSaveTimerRef.current);
    window.clearTimeout(characterAutoSaveTimerRef.current);
    window.clearTimeout(glbConfigSyncTimerRef.current);
    window.clearTimeout(accConfigSyncTimerRef.current);
    window.clearTimeout(thumbCaptureTimerRef.current);
    pendingSessionDebounceRef.current = false;
    pendingCharacterDebounceRef.current = false;
    pendingGlbDebounceRef.current = false;
    pendingAccGlbDebounceRef.current = false;
    refreshSaveStatus();

    await (autoSaveChainByCharRef.current.get(id) ?? Promise.resolve()).catch(() => {});
    const target = presetsRef.current.find((p) => p.id === id) ?? preTarget;

    setPermanentSavingId(id);
    setProfileTransferError(null);
    const prevList = presetsRef.current;

    try {
      const nextLocked = !target.locked;

      if (nextLocked) {
        // LOCK = Commit latest edits as permanent version WITHOUT running Auto-Fit
        const isLiveActive = activePresetId === id;
        if (isLiveActive && externalConfig.enabled && externalConfig.activeId) {
          flushActiveGlbRecordNow(externalConfig, false);
        }
        if (
          isLiveActive &&
          externalAccessoryConfig.enabled &&
          externalAccessoryConfig.activeId
        ) {
          flushActiveAccessoryRecordNow(externalAccessoryConfig, false);
        }

        let basePreset = target;
        let activeRec: StoredGlbHairRecord | null = null;
        let clothRec: ModularBinaryAsset | null = null;
        let accRec: StoredGlbAccessoryRecord | null = null;
        let liveSnapToPersist: StudioSessionSnapshot | null = null;

        if (isLiveActive) {
          const snap = buildCurrentLiveSnapshot();
          liveSnapToPersist = snap;
          activeRec = findActiveGlbRecord(snap.externalConfig);
          if (
            !activeRec &&
            (id === STANDARD_MAIN_PRESET_ID ||
              snap.externalConfig.activeId === LUMI_DEFAULT_HAIR_ASSET.id)
          ) {
            activeRec = await ensureLumiGlbRecord(storedHairsRef.current);
          } else if (
            !activeRec &&
            (id === KIBO_PERMANENT_CHARACTER_ID ||
              snap.externalConfig.activeId === KIBO_DEFAULT_HAIR_ASSET.id)
          ) {
            activeRec = await ensureKiboGlbRecord(storedHairsRef.current);
          }
          clothRec = await resolveClothingBinaryForOutfit(snap.outfitStyle, target);
          accRec = snap.externalAccessoryConfig
            ? findActiveAccessoryRecord(snap.externalAccessoryConfig) ??
              target.accessoryRecord ??
              null
            : null;
          const thumb = (await captureCompactThumbnail()) || target.thumbnail || '';
          basePreset = buildPresetFromSnapshot(target.id, target.name, false, snap, activeRec, {
            characterType: snap.characterType,
            thumbnail: thumb,
            isPermanentSource: target.isPermanentSource,
            assetIntegrity: target.assetIntegrity,
            createdAt: target.createdAt,
            lockedVersion: target.lockedVersion ?? 0,
            storageVersion: target.storageVersion ?? 1,
            lastLockedSnapshot: target.lastLockedSnapshot ?? null,
            glbAssetUrl: target.glbAssetUrl ?? null,
            clothingRecord: clothRec,
            clothingGlbAssetUrl: target.clothingGlbAssetUrl ?? null,
            accessoryRecord: accRec,
            accessoryGlbAssetUrl: target.accessoryGlbAssetUrl ?? null,
          });
        } else {
          const hairId =
            target.externalConfig?.enabled && target.externalConfig.activeId
              ? target.externalConfig.activeId
              : null;
          activeRec =
            target.glbRecord ??
            (hairId
              ? storedHairsRef.current.find((r) => r.id === hairId) ??
                bundledRecordsRef.current.find((r) => r.id === hairId) ??
                null
              : null);
          if (!activeRec && (id === STANDARD_MAIN_PRESET_ID || hairId === LUMI_DEFAULT_HAIR_ASSET.id)) {
            activeRec = await ensureLumiGlbRecord(storedHairsRef.current);
          } else if (
            !activeRec &&
            (id === KIBO_PERMANENT_CHARACTER_ID || hairId === KIBO_DEFAULT_HAIR_ASSET.id)
          ) {
            activeRec = await ensureKiboGlbRecord(storedHairsRef.current);
          }
          clothRec = await resolveClothingBinaryForOutfit(
            sanitizeOutfitId(target.outfitStyle),
            target
          );
          accRec =
            target.accessoryRecord ??
            (target.externalAccessoryConfig?.enabled && target.externalAccessoryConfig.activeId
              ? storedAccessoriesRef.current.find(
                  (r) => r.id === target.externalAccessoryConfig?.activeId
                ) ?? null
              : null);
          basePreset = {
            ...target,
            clothingRecord: clothRec,
            accessoryRecord: accRec,
          };
        }

        const nextLockedVersion = (target.lockedVersion ?? 0) + 1;
        const nextStorageVersion = (target.storageVersion ?? 0) + 1;
        let candidate: CharacterPreset = {
          ...basePreset,
          locked: true,
          lockedVersion: nextLockedVersion,
          storageVersion: nextStorageVersion,
          updatedAt: Date.now(),
        };
        const lockedSnap = createLockedSnapshotFromPreset(
          candidate,
          nextLockedVersion,
          nextStorageVersion
        );
        candidate = {
          ...candidate,
          lastLockedSnapshot: lockedSnap,
        };

        const nextList = prevList.map((p) => (p.id === id ? candidate : p));
        await commitPresetsState(nextList);
        if (id === STANDARD_MAIN_PRESET_ID) {
          await trackIdbWrite(() => saveStandardMainPresetToStorage(candidate));
        }
        if (isLiveActive) {
          const persistedSnap: StudioSessionSnapshot = {
            ...(liveSnapToPersist ?? buildCurrentLiveSnapshot()),
            updatedAt: candidate.updatedAt ?? Date.now(),
            activePresetId: id,
          };
          latestSnapshotRef.current = persistedSnap;
          lastSavedSessionFingerprintRef.current = computeSessionContentFingerprint(persistedSnap);
          saveStudioSessionToLocalSync(persistedSnap);
          await trackIdbWrite(() => saveStudioSessionToIdb(persistedSnap));
        }

        const srcRes = await trackDiskWrite(() =>
          commitPermanentSourceCharacter(candidate, activeRec, {
            commitLock: true,
            skipUnchangedAssets: true,
            expectedStorageVersion: target.storageVersion,
            clothingRecord: clothRec,
            accessoryRecord: accRec,
          })
        );

        if (!srcRes.ok) {
          throw new Error(
            srcRes.error ||
              'Gagal menulis penyimpanan permanen karakter. Kunci dibatalkan dan data dipertahankan.'
          );
        }

        const resolvedAssetUrl = srcRes.glbAssetUrl ?? candidate.glbAssetUrl ?? null;
        const resolvedClothUrl =
          srcRes.clothingGlbAssetUrl ?? candidate.clothingGlbAssetUrl ?? null;
        const resolvedAccUrl =
          srcRes.accessoryGlbAssetUrl ?? candidate.accessoryGlbAssetUrl ?? null;
        const verifiedPerm = Boolean(
          srcRes.persistedToSource &&
            srcRes.isPermanentSource &&
            srcRes.assetIntegrity?.verified !== false
        );

        const finalLockedSnap: CharacterLockedSnapshot = {
          ...lockedSnap,
          storageVersion: srcRes.storageVersion ?? nextStorageVersion,
          hairAssetMeta: lockedSnap.hairAssetMeta
            ? {
                ...lockedSnap.hairAssetMeta,
                ...(resolvedAssetUrl ? { assetUrl: resolvedAssetUrl } : {}),
              }
            : null,
          ...(lockedSnap.clothingAssetMeta
            ? {
                clothingAssetMeta: {
                  ...lockedSnap.clothingAssetMeta,
                  ...(resolvedClothUrl ? { assetUrl: resolvedClothUrl } : {}),
                },
              }
            : {}),
          ...(lockedSnap.accessoryAssetMeta
            ? {
                accessoryAssetMeta: {
                  ...lockedSnap.accessoryAssetMeta,
                  ...(resolvedAccUrl ? { assetUrl: resolvedAccUrl } : {}),
                },
              }
            : {}),
        };
        const finalPreset: CharacterPreset = {
          ...candidate,
          storageVersion: srcRes.storageVersion ?? nextStorageVersion,
          glbAssetUrl: resolvedAssetUrl,
          clothingGlbAssetUrl: resolvedClothUrl,
          accessoryGlbAssetUrl: resolvedAccUrl,
          lastLockedSnapshot: finalLockedSnap,
          isPermanentSource: verifiedPerm,
          ...(srcRes.assetIntegrity ? { assetIntegrity: srcRes.assetIntegrity } : {}),
        };

        lastSavedPresetFingerprintRef.current.set(
          id,
          computePresetContentFingerprint(finalPreset)
        );
        const finalList = presetsRef.current.map((p) => (p.id === id ? finalPreset : p));
        await commitPresetsState(finalList);
        if (id === STANDARD_MAIN_PRESET_ID) {
          await trackIdbWrite(() => saveStandardMainPresetToStorage(finalPreset));
        }
        await syncPresetToUnifiedLibrary(finalPreset, true).catch(() => {});

        if (verifiedPerm) {
          setProfileTransferNotice(
            `Karakter "${finalPreset.name}" berhasil dikunci (v${nextLockedVersion}) dan disimpan permanen ke IndexedDB + file proyek.`
          );
          window.setTimeout(() => setProfileTransferNotice(null), 3400);
        } else if (!srcRes.persistedToSource) {
          setFilePersistenceSupported(false);
          setProfileTransferNotice(
            `Karakter "${finalPreset.name}" dikunci (v${nextLockedVersion}) & disimpan di IndexedDB. Lingkungan server read-only (penulisan file proyek tidak didukung) — gunakan Export Backup ZIP sebagai cadangan.`
          );
          window.setTimeout(() => setProfileTransferNotice(null), 4800);
        } else {
          setProfileTransferNotice(
            `Karakter "${finalPreset.name}" dikunci (v${nextLockedVersion}), tetapi file GLB pendukung belum lengkap sehingga status Permanen Source belum aktif.`
          );
          window.setTimeout(() => setProfileTransferNotice(null), 4200);
        }
      } else {
        // UNLOCK = Allow editing while keeping lastLockedSnapshot for Reset
        const existingSnap =
          target.lastLockedSnapshot ??
          createLockedSnapshotFromPreset(
            target,
            target.lockedVersion || 1,
            target.storageVersion || 1
          );
        const nextStorageVersion = (target.storageVersion ?? 0) + 1;
        const unlockedPreset: CharacterPreset = {
          ...target,
          locked: false,
          lockedVersion: target.lockedVersion || existingSnap.lockedVersion || 1,
          storageVersion: nextStorageVersion,
          lastLockedSnapshot: existingSnap,
          updatedAt: Date.now(),
        };

        lastSavedPresetFingerprintRef.current.set(
          id,
          computePresetContentFingerprint(unlockedPreset)
        );
        const nextList = prevList.map((p) => (p.id === id ? unlockedPreset : p));
        await commitPresetsState(nextList);
        if (id === STANDARD_MAIN_PRESET_ID) {
          await trackIdbWrite(() => saveStandardMainPresetToStorage(unlockedPreset));
        }

        const modItem = characterPresetToModularItem(unlockedPreset);
        await toggleModularItemLockUnified(modItem, false).catch(() =>
          syncPresetToUnifiedLibrary(unlockedPreset, true)
        );

        const rec =
          unlockedPreset.glbRecord ??
          (unlockedPreset.externalConfig?.enabled && unlockedPreset.externalConfig.activeId
            ? storedHairsRef.current.find((r) => r.id === unlockedPreset.externalConfig?.activeId) ??
              bundledRecordsRef.current.find(
                (r) => r.id === unlockedPreset.externalConfig?.activeId
              ) ??
              null
            : null);
        const clothRec = await resolveClothingBinaryForOutfit(
          sanitizeOutfitId(unlockedPreset.outfitStyle),
          unlockedPreset
        );
        const accRec =
          unlockedPreset.accessoryRecord ??
          (unlockedPreset.externalAccessoryConfig?.enabled &&
          unlockedPreset.externalAccessoryConfig.activeId
            ? storedAccessoriesRef.current.find(
                (r) => r.id === unlockedPreset.externalAccessoryConfig?.activeId
              ) ?? null
            : null);

        if (unlockedPreset.isPermanentSource || filePersistenceSupported !== false) {
          const srcRes = await trackDiskWrite(() =>
            commitPermanentSourceCharacter(unlockedPreset, rec, {
              lockToggleOnly: true,
              expectedStorageVersion: target.storageVersion,
              clothingRecord: clothRec,
              accessoryRecord: accRec,
            })
          );
          if (!srcRes.ok) {
            throw new Error(
              srcRes.error || 'Gagal membuka kunci karakter pada penyimpanan proyek.'
            );
          }
          if (srcRes.storageVersion && srcRes.storageVersion !== unlockedPreset.storageVersion) {
            const synced = presetsRef.current.map((p) =>
              p.id === id ? { ...p, storageVersion: srcRes.storageVersion } : p
            );
            await commitPresetsState(synced);
            if (id === STANDARD_MAIN_PRESET_ID) {
              const syncedStd = synced.find((p) => p.id === id);
              if (syncedStd) await trackIdbWrite(() => saveStandardMainPresetToStorage(syncedStd));
            }
          }
        }

        setProfileTransferNotice(
          `Kunci karakter "${unlockedPreset.name}" dibuka — siap diedit. Klik Kunci lagi untuk mengganti versi permanen.`
        );
        window.setTimeout(() => setProfileTransferNotice(null), 3000);
      }
    } catch (err) {
      presetsRef.current = prevList;
      setPresets(prevList);
      persistCustomPresetsLocal(prevList);
      await saveCustomPresetsToIdb(prevList).catch(() => {});
      const stdPrev = prevList.find((p) => p.id === STANDARD_MAIN_PRESET_ID);
      if (id === STANDARD_MAIN_PRESET_ID && stdPrev) {
        await saveStandardMainPresetToStorage(stdPrev).catch(() => {});
      }
      setProfileTransferError(
        err instanceof Error
          ? err.message
          : 'Gagal mengubah status kunci karakter. Data karakter sebelumnya dipertahankan.'
      );
    } finally {
      setPermanentSavingId(null);
      lockBusyRef.current.delete(id);
      refreshSaveStatus();
    }
  };

  // ---------------------------------------------------------------------------
  // Modular 7-Category Library Handlers
  // ---------------------------------------------------------------------------
  const showModularNotice = (msg: string) => {
    setModularError(null);
    setModularNotice(msg);
    window.setTimeout(() => setModularNotice(null), 3200);
  };

  const handleSaveCurrentToModularLibrary = async (category: ModularCategory, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setModularBusy(true);
    setModularError(null);
    try {
      const now = Date.now();
      const id = makeSafeModularId(category, `${category}_${trimmed}_${now}`);
      let payload: Record<string, unknown> = {};
      const bins: ModularBinaryAsset[] = [];
      const assetRefs: string[] = [];

      if (category === 'face') {
        payload = {
          faceStyle,
          eyeConfig: { ...eyeConfig },
          expression,
          expressionIntensity,
          gaze: { ...gaze },
          autoBlink,
        };
      } else if (category === 'head') {
        payload = { head: { ...head } };
      } else if (category === 'clothing') {
        const activePreset = activePresetId
          ? presetsRef.current.find((p) => p.id === activePresetId) ?? null
          : null;
        const clothBin = await resolveClothingBinaryForOutfit(outfitStyle, activePreset);
        if (isCustomClothingId(outfitStyle) && clothBin) {
          const clothAssetId = makeSafeModularId('cloth_glb', `${id}_cloth`);
          const clonedClothBin: ModularBinaryAsset = {
            assetId: clothAssetId,
            fileName: clothBin.fileName,
            mimeType: clothBin.mimeType,
            buffer: clothBin.buffer.slice(0),
          };
          modularBinariesRef.current.set(clothAssetId, clonedClothBin);
          bins.push(clonedClothBin);
          assetRefs.push(clothAssetId);
          payload = {
            outfitStyle,
            outfitFitting: { ...outfitFitting },
            ...(customOutfitFitMapRef.current[outfitStyle]
              ? { customFit: customOutfitFitMapRef.current[outfitStyle] }
              : {}),
            fileName: clonedClothBin.fileName,
            mimeType: clonedClothBin.mimeType,
            clothingAssetId: clothAssetId,
            skinColor,
          };
        } else {
          payload = {
            outfitStyle,
            outfitFitting: { ...outfitFitting },
            ...(isCustomClothingId(outfitStyle) && customOutfitFitMapRef.current[outfitStyle]
              ? { customFit: customOutfitFitMapRef.current[outfitStyle] }
              : {}),
            skinColor,
          };
        }
      } else if (category === 'accessory') {
        const activeAccRec = findActiveAccessoryRecord(externalAccessoryConfig);
        if (externalAccessoryConfig.enabled && activeAccRec && activeAccRec.buffer.byteLength > 0) {
          const accAssetId = makeSafeModularId('acc_glb', id);
          const accBin: ModularBinaryAsset = {
            assetId: accAssetId,
            fileName: activeAccRec.fileName,
            mimeType: activeAccRec.mimeType || 'model/gltf-binary',
            buffer: activeAccRec.buffer.slice(0),
          };
          modularBinariesRef.current.set(accAssetId, accBin);
          bins.push(accBin);
          assetRefs.push(accAssetId);
          payload = {
            accessories: { ...accessories },
            externalAccessoryConfig: sanitizeExternalAccessoryConfig({
              ...externalAccessoryConfig,
              enabled: true,
              activeId: id,
              fileName: activeAccRec.fileName,
            }),
            fileName: activeAccRec.fileName,
            mimeType: activeAccRec.mimeType,
            accessoryAssetId: accAssetId,
          };
        } else {
          payload = { accessories: { ...accessories } };
        }
      } else if (category === 'body') {
        payload = {
          characterType,
          bodyProfile,
          bodyScale: { ...bodyScale },
          skinColor,
        };
      }

      const item: ModularLibraryItem = {
        id,
        category,
        name: trimmed,
        subtitle: MODULAR_CATEGORY_META[category].singularLabel,
        source: 'user',
        locked: false,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        ...(assetRefs.length > 0 ? { assetRefs } : {}),
        payload,
      };
      const res = await saveModularLibraryItemUnified(item, bins, {
        persistToSource: true,
      });
      if (!res.persistedToSource) {
        setFilePersistenceSupported(false);
      }
      setModularUserItems((prev) => [
        ...prev.filter((i) => !(i.category === category && i.id === res.item.id)),
        res.item,
      ]);
      showModularNotice(
        res.persistedToSource
          ? `"${trimmed}" tersimpan permanen ke ${MODULAR_CATEGORY_META[category].label}.`
          : `"${trimmed}" tersimpan di IndexedDB (${MODULAR_CATEGORY_META[category].label}).`
      );
    } catch (err) {
      setModularError(err instanceof Error ? err.message : 'Gagal menyimpan item library.');
    } finally {
      setModularBusy(false);
    }
  };

  const handleApplyModularItem = async (item: ModularLibraryItem) => {
    const p = item.payload;
    if (item.category === 'face') {
      const nextFace = sanitizeFaceStyle(p.faceStyle);
      const nextEye = sanitizeEyeCustomConfig(p.eyeConfig as Partial<EyeCustomConfig>);
      setFaceStyle(nextFace);
      setEyeConfig(nextEye);
      detachIfLockedPreset();
      viewportRef.current?.setFaceConfig(nextFace, nextEye);
      if (p.gaze && typeof p.gaze === 'object') {
        const gz = p.gaze as { x?: number; y?: number };
        handleGazeChange(Number(gz.x) || 0, Number(gz.y) || 0);
      }
      if (typeof p.expressionIntensity === 'number' && Number.isFinite(p.expressionIntensity)) {
        const nextIntensity = Math.max(0, Math.min(1, p.expressionIntensity));
        setExpressionIntensity(nextIntensity);
        viewportRef.current?.setExpressionIntensity(nextIntensity);
      }
      showModularNotice(`Wajah "${item.name}" diterapkan ke karakter aktif.`);
    } else if (item.category === 'head') {
      const nextHead = sanitizeHeadConfig(p.head as Partial<HeadConfig>);
      handleHeadChange(nextHead);
      showModularNotice(`Kepala "${item.name}" diterapkan ke karakter aktif.`);
    } else if (item.category === 'hair') {
      await handleSelectImportedHair(item.id);
      showModularNotice(`Rambut "${item.name}" dipasang ke head bone.`);
    } else if (item.category === 'clothing') {
      const nextOutfit = sanitizeOutfitId(p.outfitStyle || item.id);
      if (isCustomClothingId(nextOutfit)) {
        if (
          p.customFit &&
          typeof p.customFit === 'object' &&
          !customOutfitFitMapRef.current[nextOutfit]
        ) {
          const importedFit = sanitizeCustomClothingFit(
            p.customFit as Partial<CustomClothingFitConfig>
          );
          const nextMap = { ...customOutfitFitMapRef.current, [nextOutfit]: importedFit };
          customOutfitFitMapRef.current = nextMap;
          setCustomOutfitFitMap(nextMap);
        }
        await handleOutfitStyleChange(nextOutfit);
      } else {
        const nextFit = sanitizeOutfitFitting(
          outfitFittingMapRef.current[nextOutfit] ??
            (p.outfitFitting as Partial<OutfitFittingConfig>) ??
            getDefaultOutfitFitting(nextOutfit)
        );
        const nextMap = { ...outfitFittingMapRef.current, [nextOutfit]: nextFit };
        outfitFittingMapRef.current = nextMap;
        setOutfitStyle(nextOutfit);
        setOutfitFitting(nextFit);
        setOutfitFittingMap(nextMap);
        setExternalClothingAsset(null);
        detachIfLockedPreset();
        viewportRef.current?.setOutfit(nextOutfit, nextFit, bodyProfile, null);
      }
      showModularNotice(`Pakaian "${item.name}" diterapkan ke karakter aktif.`);
    } else if (item.category === 'accessory') {
      const rawExtAcc = p.externalAccessoryConfig as Partial<ExternalAccessoryConfig> | undefined;
      if (rawExtAcc && rawExtAcc.enabled && (rawExtAcc.activeId || item.assetRefs?.[0])) {
        const accId = rawExtAcc.activeId || item.id;
        let accRec = storedAccessoriesRef.current.find((r) => r.id === accId) ?? null;
        if (!accRec && item.assetRefs?.[0]) {
          const ref = item.assetRefs[0];
          let bin = modularBinariesRef.current.get(ref);
          if (!bin && item.assetUrlMap?.[ref]?.url) {
            const url = item.assetUrlMap[ref].url;
            const fn = item.assetUrlMap[ref].fileName || `${accId}.glb`;
            const verifiedAcc = await fetchVerifiedGlbBuffer(url, fn);
            if (verifiedAcc.ok) {
              const resolvedBin: ModularBinaryAsset = {
                assetId: ref,
                fileName: fn,
                mimeType: item.assetUrlMap[ref].mimeType || 'model/gltf-binary',
                buffer: verifiedAcc.buffer,
              };
              bin = resolvedBin;
              modularBinariesRef.current.set(ref, resolvedBin);
            }
          }
          if (bin && isValidGltfOrGlbBuffer(bin.buffer, bin.fileName)) {
            accRec = {
              id: accId,
              name: item.name,
              fileName: bin.fileName,
              mimeType: bin.mimeType,
              buffer: bin.buffer.slice(0),
              config: sanitizeExternalAccessoryConfig({
                ...rawExtAcc,
                enabled: true,
                activeId: accId,
                fileName: bin.fileName,
              }),
              thumbnail: item.thumbnail || '',
              assetUrl: item.assetUrlMap?.[ref]?.url,
              isPermanentSource: Boolean(item.isPermanentSource),
              createdAt: item.createdAt,
              updatedAt: item.updatedAt,
            };
            const nextAccList = [...storedAccessoriesRef.current, accRec];
            storedAccessoriesRef.current = nextAccList;
            setStoredAccessories(nextAccList);
            await trackIdbWrite(() => saveStoredGlbAccessory(accRec!)).catch(() => {});
          }
        }
        if (accRec) {
          await handleSelectImportedAccessory(accRec.id);
          showModularNotice(`Aksesori 3D "${item.name}" dipasang tanpa Auto-Fit ulang.`);
          return;
        }
      }
      const nextAcc = sanitizeAccessoryConfig(p.accessories as Partial<AccessoryConfig>);
      handleAccessoriesChange(nextAcc);
      showModularNotice(`Aksesori "${item.name}" diterapkan.`);
    } else if (item.category === 'body') {
      const nextBp = sanitizeBodyProfile(p.bodyProfile);
      const nextType = inferCharacterType(p.characterType, nextBp);
      const nextScale = sanitizeBodyScale(p.bodyScale as Partial<BodyScaleVec>);
      setCharacterType(nextType);
      setBodyProfile(nextBp);
      setBodyScale(nextScale);
      if (typeof p.skinColor === 'string') {
        const safeSkin = sanitizeSkinColor(p.skinColor, skinColor);
        setSkinColor(safeSkin);
        viewportRef.current?.setSkinColor(safeSkin);
      }
      detachIfLockedPreset();
      viewportRef.current?.setBodyProfile(nextBp);
      viewportRef.current?.setBodyScale(nextScale);
      const activeCustomFit = isCustomClothingId(outfitStyle)
        ? customOutfitFitMapRef.current[outfitStyle]
        : undefined;
      viewportRef.current?.setOutfit(
        outfitStyle,
        outfitFitting,
        nextBp,
        isCustomClothingId(outfitStyle)
          ? { asset: externalClothingAssetRef.current, fit: activeCustomFit }
          : null
      );
      showModularNotice(`Tipe tubuh "${item.name}" diterapkan ke karakter aktif.`);
    } else if (item.category === 'character') {
      const match = presetsRef.current.find((pr) => pr.id === item.id);
      if (match) await applyPresetAppearance(match);
    }
  };

  const handleExportModularItemZip = async (item: ModularLibraryItem) => {
    setModularBusy(true);
    setModularError(null);
    try {
      if (item.assetUrlMap) {
        for (const [assetId, meta] of Object.entries(item.assetUrlMap)) {
          if (!modularBinariesRef.current.has(assetId) && meta?.url && !meta.url.startsWith('blob:')) {
            const verified = await fetchVerifiedGlbBuffer(meta.url, meta.fileName || `${assetId}.glb`);
            if (verified.ok) {
              modularBinariesRef.current.set(assetId, {
                assetId,
                fileName: meta.fileName || `${assetId}.glb`,
                mimeType: meta.mimeType || 'model/gltf-binary',
                buffer: verified.buffer,
              });
            }
          }
        }
      }
      const { blob, fileName } = await exportModularItemZip(
        item,
        modularBinariesRef.current,
        item.thumbnail
      );
      triggerFileDownload(blob, fileName);
      showModularNotice(`Item "${item.name}" (.zip) berhasil diekspor.`);
    } catch (err) {
      setModularError(err instanceof Error ? err.message : 'Gagal mengekspor item ZIP.');
    } finally {
      setModularBusy(false);
    }
  };

  const handleExportCategoryCollectionZip = async (category: ModularCategory) => {
    setModularBusy(true);
    setModularError(null);
    try {
      const { blob, fileName } = await exportModularCategoryCollectionZip(
        category,
        allModularItems,
        modularBinariesRef.current
      );
      triggerFileDownload(blob, fileName);
      showModularNotice(
        `Koleksi ${MODULAR_CATEGORY_META[category].label} (.zip) berhasil diekspor.`
      );
    } catch (err) {
      setModularError(err instanceof Error ? err.message : 'Gagal mengekspor koleksi ZIP.');
    } finally {
      setModularBusy(false);
    }
  };

  const handleImportCategoryZip = async (category: ModularCategory, file: File) => {
    setModularBusy(true);
    setModularError(null);
    try {
      const { importedItems, binaries } = await importModularCategoryZip(
        file,
        category,
        allModularItems
      );
      const binById = new Map<string, ModularBinaryAsset>();
      for (const b of binaries) {
        binById.set(b.assetId, b);
        modularBinariesRef.current.set(b.assetId, b);
      }

      if (category === 'character') {
        const addedPresets: CharacterPreset[] = [];
        for (const item of importedItems) {
          const preset = modularItemToCharacterPreset(item, binById);
          if (!preset) continue;
          addedPresets.push(preset);
          if (preset.glbRecord) {
            await trackIdbWrite(() => saveStoredGlbHair(preset.glbRecord!));
            const nextHairs = [
              ...storedHairsRef.current.filter((r) => r.id !== preset.glbRecord!.id),
              preset.glbRecord,
            ];
            storedHairsRef.current = nextHairs;
            setStoredHairs(nextHairs);
          }
          if (preset.accessoryRecord) {
            await trackIdbWrite(() => saveStoredGlbAccessory(preset.accessoryRecord!));
            const nextAccs = [
              ...storedAccessoriesRef.current.filter((r) => r.id !== preset.accessoryRecord!.id),
              preset.accessoryRecord,
            ];
            storedAccessoriesRef.current = nextAccs;
            setStoredAccessories(nextAccs);
          }
          if (preset.clothingRecord && isCustomClothingId(preset.outfitStyle)) {
            const cRef = makeSafeModularId('cloth_glb', preset.outfitStyle);
            modularBinariesRef.current.set(cRef, preset.clothingRecord);
          }
          const neededBins = (item.assetRefs ?? [])
            .map((id) => binById.get(id))
            .filter((b): b is ModularBinaryAsset => Boolean(b));
          await saveModularLibraryItemUnified(item, neededBins, {
            persistToSource: true,
          });
        }
        if (addedPresets.length > 0) {
          const next = [...presetsRef.current, ...addedPresets];
          await commitPresetsState(next);
        }
        showModularNotice(
          `${addedPresets.length} karakter diimpor permanen ke Character Library tanpa mengubah karakter aktif.`
        );
      } else {
        for (const item of importedItems) {
          const neededBins = (item.assetRefs ?? [])
            .map((id) => binById.get(id))
            .filter((b): b is ModularBinaryAsset => Boolean(b));
          await saveModularLibraryItemUnified(item, neededBins, {
            persistToSource: true,
          });
        }
        if (category === 'hair') {
          const refreshedHairs = await listStoredGlbHairs();
          storedHairsRef.current = refreshedHairs.filter((r) => r.id !== LEGACY_BUNDLED_HAIR_ID);
          setStoredHairs(storedHairsRef.current);
        }
        if (category === 'accessory') {
          const refreshedAccs = await listStoredGlbAccessories();
          storedAccessoriesRef.current = refreshedAccs;
          setStoredAccessories(refreshedAccs);
        }
        const byKey = new Map<string, ModularLibraryItem>();
        for (const it of modularUserItemsRef.current) byKey.set(`${it.category}::${it.id}`, it);
        for (const it of importedItems) byKey.set(`${it.category}::${it.id}`, it);
        const mergedModItems = Array.from(byKey.values());
        modularUserItemsRef.current = mergedModItems;
        setModularUserItems(mergedModItems);
        showModularNotice(
          `${importedItems.length} item diimpor permanen ke ${MODULAR_CATEGORY_META[category].label} tanpa mengubah karakter aktif.`
        );
      }
    } catch (err) {
      setModularError(err instanceof Error ? err.message : 'Gagal mengimpor file ZIP.');
    } finally {
      setModularBusy(false);
    }
  };

  const handleRenameModularItem = async (item: ModularLibraryItem, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed || item.locked) return;
    const updated: ModularLibraryItem = {
      ...item,
      name: trimmed,
      updatedAt: Date.now(),
    };
    const neededBins = (updated.assetRefs ?? [])
      .map((id) => modularBinariesRef.current.get(id))
      .filter((b): b is ModularBinaryAsset => Boolean(b));
    setModularUserItems((prev) => [
      ...prev.filter((i) => !(i.category === updated.category && i.id === updated.id)),
      updated,
    ]);
    await saveModularLibraryItemUnified(updated, neededBins, {
      persistToSource: true,
    });
    if (updated.category === 'hair') {
      await handleRenameImportedHair(updated.id, trimmed);
    } else if (updated.category === 'accessory') {
      await handleRenameImportedAccessory(updated.id, trimmed);
    }
  };

  const handleDuplicateModularItem = async (item: ModularLibraryItem) => {
    const now = Date.now();
    const newId = makeSafeModularId(item.category, `${item.id}_copy_${now}`);
    const clonedBins: ModularBinaryAsset[] = [];
    const newRefs: string[] = [];
    (item.assetRefs ?? []).forEach((ref, idx) => {
      const src = modularBinariesRef.current.get(ref);
      if (!src) return;
      const newAssetId = makeSafeModularId('asset', `${newId}_a${idx}`);
      newRefs.push(newAssetId);
      const bin: ModularBinaryAsset = {
        assetId: newAssetId,
        fileName: src.fileName,
        mimeType: src.mimeType,
        buffer: src.buffer.slice(0),
      };
      modularBinariesRef.current.set(newAssetId, bin);
      clonedBins.push(bin);
    });
    const dup: ModularLibraryItem = {
      ...item,
      id: newId,
      name: `${item.name} (Salinan)`,
      source: 'user',
      locked: false,
      isPermanentSource: false,
      createdAt: now,
      updatedAt: now,
      assetRefs: newRefs,
    };
    setModularUserItems((prev) => [...prev, dup]);
    await saveModularLibraryItemUnified(dup, clonedBins, {
      persistToSource: true,
    });
    showModularNotice(`"${item.name}" berhasil diduplikat.`);
  };

  const handleDeleteModularItem = async (item: ModularLibraryItem) => {
    if (item.locked) {
      setModularError(
        `Item "${item.name}" sedang terkunci. Buka kunci terlebih dahulu sebelum menghapus.`
      );
      return;
    }
    if (item.category === 'character') {
      if (item.id === STANDARD_MAIN_PRESET_ID) return;
      const matchingPreset = presetsRef.current.find((p) => p.id === item.id);
      if (matchingPreset) {
        await handleDeletePreset(item.id);
        return;
      }
      try {
        await deleteModularLibraryItemUnified(item);
        deletedIdsRef.current = await recordDeletedCharacterId(item.id);
        setModularUserItems((prev) =>
          prev.filter((i) => !(i.category === 'character' && i.id === item.id))
        );
        showModularNotice(`Karakter "${item.name}" dihapus secara permanen.`);
      } catch (err) {
        setModularError(err instanceof Error ? err.message : 'Gagal menghapus karakter.');
      }
      return;
    }
    if (item.source === 'builtin') return;
    if (item.category === 'hair') {
      const usedBy = presetsRef.current.find(
        (p) =>
          p.externalConfig?.activeId === item.id ||
          p.lastLockedSnapshot?.externalConfig?.activeId === item.id ||
          p.lastLockedSnapshot?.hairAssetMeta?.id === item.id
      );
      if (usedBy) {
        setModularError(
          `Rambut "${item.name}" masih digunakan oleh karakter "${usedBy.name}" dan tidak dapat dihapus.`
        );
        return;
      }
    } else if (item.category === 'accessory') {
      const usedBy = presetsRef.current.find(
        (p) =>
          p.externalAccessoryConfig?.activeId === item.id ||
          p.lastLockedSnapshot?.externalAccessoryConfig?.activeId === item.id ||
          p.lastLockedSnapshot?.accessoryAssetMeta?.id === item.id
      );
      if (usedBy) {
        setModularError(
          `Aksesori "${item.name}" masih digunakan oleh karakter "${usedBy.name}" dan tidak dapat dihapus.`
        );
        return;
      }
    } else if (item.category === 'clothing') {
      const usedBy = presetsRef.current.find(
        (p) =>
          p.outfitStyle === item.id ||
          p.outfitStyle === `custom:${item.id}` ||
          p.lastLockedSnapshot?.outfitStyle === item.id ||
          p.lastLockedSnapshot?.outfitStyle === `custom:${item.id}`
      );
      if (usedBy) {
        setModularError(
          `Pakaian "${item.name}" masih digunakan oleh karakter "${usedBy.name}" dan tidak dapat dihapus.`
        );
        return;
      }
    }
    try {
      await deleteModularLibraryItemUnified(item);
      setModularUserItems((prev) =>
        prev.filter((i) => !(i.category === item.category && i.id === item.id))
      );
      if (item.category === 'hair') {
        await handleDeleteImportedHair(item.id);
      } else if (item.category === 'accessory') {
        await handleDeleteImportedAccessory(item.id);
      }
      showModularNotice(`Item "${item.name}" dihapus dari library.`);
    } catch (err) {
      setModularError(err instanceof Error ? err.message : 'Gagal menghapus item.');
    }
  };

  const handleToggleModularItemLock = async (item: ModularLibraryItem) => {
    const nextLocked = !item.locked;
    const updated = await toggleModularItemLockUnified(item, nextLocked);
    setModularUserItems((prev) => [
      ...prev.filter((i) => !(i.category === updated.category && i.id === updated.id)),
      updated,
    ]);
  };

  const handleCommitModularSource = async (item: ModularLibraryItem) => {
    if (item.locked) return;
    const neededBins = (item.assetRefs ?? [])
      .map((id) => modularBinariesRef.current.get(id))
      .filter((b): b is ModularBinaryAsset => Boolean(b));
    const res = await saveModularLibraryItemUnified(item, neededBins, {
      persistToSource: true,
    });
    setModularUserItems((prev) => [
      ...prev.filter((i) => !(i.category === res.item.category && i.id === res.item.id)),
      res.item,
    ]);
    showModularNotice(
      res.persistedToSource && res.item.isPermanentSource
        ? `"${item.name}" berhasil disimpan permanen ke file proyek.`
        : !res.persistedToSource
        ? `"${item.name}" tersimpan di IndexedDB (server tidak mendukung penulisan file proyek — gunakan Export Backup ZIP).`
        : `"${item.name}" tersimpan, tetapi file pendukung GLB belum lengkap.`
    );
  };

  const handleExportFullBackupZip = async () => {
    setModularBusy(true);
    setModularError(null);
    try {
      const { blob, fileName } = await exportFullLibraryBackupZip(
        allModularItems,
        modularBinariesRef.current,
        {
          activePresetId,
          exportedAt: Date.now(),
        }
      );
      triggerFileDownload(blob, fileName);
      showModularNotice(
        `Backup Seluruh Library (${allModularItems.length} item di 7 kategori) berhasil diekspor.`
      );
    } catch (err) {
      setModularError(err instanceof Error ? err.message : 'Gagal membuat backup ZIP.');
    } finally {
      setModularBusy(false);
    }
  };

  const handleImportFullRestoreZip = async (file: File) => {
    setModularBusy(true);
    setModularError(null);
    try {
      const result = await importFullLibraryRestoreZip(file, allModularItems);
      const binById = new Map<string, ModularBinaryAsset>();
      for (const b of result.binaries) {
        binById.set(b.assetId, b);
        modularBinariesRef.current.set(b.assetId, b);
      }

      const restoredChars: CharacterPreset[] = [];
      const nonCharRestored: ModularLibraryItem[] = [];

      for (const item of result.restoredItems) {
        if (item.category === 'character') {
          const isDeletedOrLegacy =
            item.id !== STANDARD_MAIN_PRESET_ID &&
            (deletedIdsRef.current.has(item.id) || LEGACY_KIBO_CHARACTER_ID_SET.has(item.id));
          const isDuplicateKibo =
            item.id !== KIBO_PERMANENT_CHARACTER_ID &&
            item.name.trim().toLowerCase() === 'kibo' &&
            presetsRef.current.some((p) => p.id === KIBO_PERMANENT_CHARACTER_ID);
          if (isDeletedOrLegacy || isDuplicateKibo) {
            continue;
          }
        }
        const neededBins = (item.assetRefs ?? [])
          .map((id) => binById.get(id))
          .filter((b): b is ModularBinaryAsset => Boolean(b));
        await saveModularLibraryItemUnified(item, neededBins, {
          persistToSource: true,
        });
        if (item.category === 'character') {
          const preset = modularItemToCharacterPreset(item, binById);
          if (preset) {
            restoredChars.push(preset);
            if (preset.glbRecord) {
              await trackIdbWrite(() => saveStoredGlbHair(preset.glbRecord!));
            }
            if (preset.accessoryRecord) {
              await trackIdbWrite(() => saveStoredGlbAccessory(preset.accessoryRecord!));
            }
          }
        } else {
          nonCharRestored.push(item);
        }
      }

      if (nonCharRestored.length > 0) {
        const byKey = new Map<string, ModularLibraryItem>();
        for (const it of modularUserItemsRef.current) byKey.set(`${it.category}::${it.id}`, it);
        for (const it of nonCharRestored) byKey.set(`${it.category}::${it.id}`, it);
        const mergedModItems = Array.from(byKey.values());
        modularUserItemsRef.current = mergedModItems;
        setModularUserItems(mergedModItems);
      }

      if (restoredChars.length > 0) {
        const byId = new Map<string, CharacterPreset>();
        for (const p of presetsRef.current) byId.set(p.id, p);
        for (const p of restoredChars) {
          const prev = byId.get(p.id);
          if (prev?.locked) continue;
          let restoredChar = p;
          if (filePersistenceSupported !== false) {
            const diskRes = await commitPermanentSourceCharacter(
              restoredChar,
              restoredChar.glbRecord ?? null,
              {
                commitLock: Boolean(restoredChar.locked),
                clothingRecord: restoredChar.clothingRecord ?? null,
                accessoryRecord: restoredChar.accessoryRecord ?? null,
              }
            );
            if (diskRes.ok && diskRes.persistedToSource) {
              restoredChar = {
                ...restoredChar,
                storageVersion: diskRes.storageVersion ?? restoredChar.storageVersion,
                glbAssetUrl: diskRes.glbAssetUrl ?? restoredChar.glbAssetUrl ?? null,
                clothingGlbAssetUrl:
                  diskRes.clothingGlbAssetUrl ?? restoredChar.clothingGlbAssetUrl ?? null,
                accessoryGlbAssetUrl:
                  diskRes.accessoryGlbAssetUrl ?? restoredChar.accessoryGlbAssetUrl ?? null,
                isPermanentSource: Boolean(
                  diskRes.isPermanentSource && diskRes.assetIntegrity?.verified !== false
                ),
                ...(diskRes.assetIntegrity ? { assetIntegrity: diskRes.assetIntegrity } : {}),
              };
            }
          }
          lastSavedPresetFingerprintRef.current.set(
            restoredChar.id,
            computePresetContentFingerprint(restoredChar)
          );
          byId.set(restoredChar.id, restoredChar);
          if (restoredChar.id === STANDARD_MAIN_PRESET_ID) {
            await saveStandardMainPresetToStorage(restoredChar).catch(() => {});
          }
        }
        await commitPresetsState(Array.from(byId.values()));
      }

      const refreshedHairs = await listStoredGlbHairs();
      storedHairsRef.current = refreshedHairs.filter((r) => r.id !== LEGACY_BUNDLED_HAIR_ID);
      setStoredHairs(storedHairsRef.current);

      const refreshedAccessories = await listStoredGlbAccessories();
      storedAccessoriesRef.current = refreshedAccessories;
      setStoredAccessories(refreshedAccessories);

      showModularNotice(
        `Pemulihan selesai: ${result.addedCount} baru, ${result.updatedCount} diperbarui, ${result.skippedLockedCount} terkunci dipertahankan.`
      );
    } catch (err) {
      setModularError(err instanceof Error ? err.message : 'Gagal memulihkan arsip backup ZIP.');
    } finally {
      setModularBusy(false);
    }
  };

  const handleResetCamera = () => {
    setActiveView('depan');
    viewportRef.current?.resetCamera();
  };

  const handleExpressionChange = (key: ExpressionKey) => {
    setExpression(key);
    viewportRef.current?.setExpressionPreset(key, expressionIntensity);
  };

  const handleExpressionIntensityChange = (intensity: number) => {
    const clamped = Math.max(0, Math.min(1, intensity));
    setExpressionIntensity(clamped);
    viewportRef.current?.setExpressionIntensity(clamped);
  };

  const handleMotionModeChange = (mode: MotionTestMode) => {
    setMotionPreview(null);
    setMotionMode(mode);
    viewportRef.current?.setMotionMode(mode);
  };

  const handleMotionPreviewChange = (next: MotionPreviewConfig | null) => {
    setMotionPreview(next);
    viewportRef.current?.setMotionPreview(next);
  };

  const handleResetMotionPose = () => {
    setMotionPreview(null);
    setMotionMode('idle');
    viewportRef.current?.resetPose();
  };

  const handleApplyMotionCueToEpisode = useCallback(
    ({ shotId, cue }: { shotId: string; cue: MotionCueItem }) => {
      commitActiveEpisodeUpdate((ep) => {
        const isKnownCastId = ep.cast.some((c) => c.castId === cue.actorId);
        return {
          ...ep,
          scenes: ep.scenes.map((sc) => ({
            ...sc,
            shots: sc.shots.map((sh) => {
              if (sh.id !== shotId) return sh;
              const hasActorInShot =
                (sh.castRefs ?? []).includes(cue.actorId) ||
                (sh.castPlacements ?? []).some(
                  (p) => (p.actorId?.trim() || p.castId) === cue.actorId
                );
              return {
                ...sh,
                castRefs:
                  isKnownCastId && !hasActorInShot
                    ? [...(sh.castRefs ?? []), cue.actorId]
                    : sh.castRefs,
                motionCues: [...(sh.motionCues ?? []), cue],
              };
            }),
          })),
        };
      });
    },
    [commitActiveEpisodeUpdate]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'r' || e.key === 'R') {
        setActiveView('depan');
        viewportRef.current?.resetCamera();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleMainTabChange = (nextTab: MainStudioTab) => {
    setMainTab(nextTab);
    try {
      window.localStorage.setItem(MAIN_TAB_STORAGE_KEY, nextTab);
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div className="min-h-svh w-full max-w-full flex flex-col bg-[#0B0B0D] text-[#F4F3EF] md:h-svh md:overflow-hidden overflow-x-hidden">
      {/* Sticky 56px Header + Safe Area Top */}
      <header className="sticky top-0 z-30 bg-[#0B0B0D] border-b border-[#26262E] pt-[env(safe-area-inset-top)] shrink-0">
        <div className="h-14 px-3 sm:px-6 flex items-center justify-between gap-2">
          <span className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#F8F7F4] whitespace-nowrap shrink-0">
            Kiboverse
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <button
              ref={exportMp4TriggerRef}
              type="button"
              onClick={() => setExportMp4Open(true)}
              className="min-h-[40px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 text-xs font-semibold text-[#0B0B0D] bg-[#E5B454] rounded-lg hover:bg-[#F2BA59] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Export MP4
            </button>
            <button
              ref={settingsTriggerRef}
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Pengaturan"
              title="Pengaturan"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] inline-flex items-center justify-center rounded-lg bg-[#131318] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] hover:text-[#E5B454] transition-colors shrink-0 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Four-Tab Primary Navigation */}
      <nav
        aria-label="Navigasi produksi Kiboverse"
        className="bg-[#0B0B0D] border-b border-[#26262E] px-2 sm:px-6 flex items-center justify-between sm:justify-start sm:gap-3 shrink-0"
      >
        {MAIN_STUDIO_TABS.map((t) => {
          const active = mainTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => handleMainTabChange(t.id)}
              className={`flex-1 sm:flex-initial min-h-[44px] px-1 min-[375px]:px-2 sm:px-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'text-[#E5B454] border-[#E5B454]'
                  : 'text-[#F4F3EF] border-transparent hover:text-[#F2BA59]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      {/* P1.2-P1.4 Modular Vertical Production Stage Views */}
      {mainTab === 'pemutar' && (
        <PemutarView
          activeEpisode={activeEpisode}
          episodes={episodes}
          saveState={episodeSaveState}
          saveError={episodeSaveError}
          filePersistenceSupported={filePersistenceSupported}
          episodeBusy={episodeBusy}
          episodeNotice={episodeNotice}
          episodeError={episodeError}
          pendingImport={pendingEpisodeImport}
          seekRequest={pemutarSeekRequest}
          registerStopAllAudio={registerStopAllAudio}
          onUpdateActiveEpisode={commitActiveEpisodeUpdate}
          onOpenStoryboard={() => setMainTab('storyboard')}
          onSelectEpisode={handleSelectEpisode}
          onRetrySave={() => {
            if (activeEpisodeRef.current) {
              void persistEpisodeRecordAsync(activeEpisodeRef.current);
            }
          }}
          onCreateEpisode={handleCreateEpisode}
          onDuplicateEpisode={handleDuplicateEpisode}
          onRenameEpisode={handleRenameEpisode}
          onResetEpisode={handleResetActiveEpisode}
          onDeleteEpisode={handleDeleteActiveEpisode}
          onExportEpisodeJson={handleExportActiveEpisodeJson}
          onSelectImportJsonFile={handleSelectEpisodeImportJson}
          onExportEpisodeZip={handleExportActiveEpisodeZip}
          onSelectImportZipFile={handleSelectEpisodeImportZip}
          onConfirmImport={handleConfirmPendingEpisodeImport}
          onCancelImport={() => setPendingEpisodeImport(null)}
          resolveHairAsset={resolveHairAssetForCast}
          resolveClothingAsset={resolveClothingAssetForCast}
          resolveAccessoryAsset={resolveAccessoryAssetForCast}
        />
      )}
      {mainTab === 'storyboard' && (
        <StoryboardView
          episodeId={activeEpisode?.episodeId ?? ''}
          episodes={episodes}
          draft={storyboardDraft}
          audioMediaAssets={activeEpisode?.audioStudio.mediaAssets ?? {}}
          hasActiveEpisode={Boolean(activeEpisode)}
          onChangeDraft={applyStoryboardDraftChange}
          onExportEpisodeJson={handleExportActiveEpisodeJson}
          onSeekToShotInPemutar={(sec) => {
            setPemutarSeekRequest({ seq: Date.now(), sec });
            setMainTab('pemutar');
          }}
          onCommitBuiltStoryboardEpisode={handleCommitBuiltStoryboardEpisode}
          presets={presets}
          availableHairs={availableEpisodeHairs}
          availableAccessories={storedAccessories}
          modularClothingItems={modularClothingItems}
          resolutionCtx={episodeResolutionCtx}
          onIngestStructuredStoryboard={handleIngestStructuredStoryboard}
          onSaveCastChanges={handleSaveEpisodeCastChanges}
          onResetCastToBaseline={handleResetEpisodeCastToBaseline}
          onRemoveCastMember={handleRemoveEpisodeCastMember}
          onResolveCastConflict={handleResolveEpisodeCastConflict}
          onReplaceCastWithPreset={handleReplaceEpisodeCastWithPreset}
          onApplyMissingAssetFix={handleApplyMissingCastAssetFix}
          onAddCastMember={handleAddEpisodeCastMember}
          onSaveNpcToLibrary={handleSaveNpcToLibrary}
          resolveHairAsset={resolveHairAssetForCast}
          resolveClothingAsset={resolveClothingAssetForCast}
          resolveAccessoryAsset={resolveAccessoryAssetForCast}
        />
      )}
      {mainTab === 'sampul' && (
        <SampulView
          activeEpisode={activeEpisode}
          draft={coverDraft}
          socialCaptions={activeEpisode?.socialCaptions ?? INITIAL_SOCIAL_CAPTIONS}
          resolvers={exportAssetResolvers}
          onChangeDraft={(nextCover) =>
            commitActiveEpisodeUpdate((ep) => ({ ...ep, coverConfig: nextCover }))
          }
          onChangeSocialCaptions={(nextCaptions) =>
            commitActiveEpisodeUpdate((ep) => ({ ...ep, socialCaptions: nextCaptions }))
          }
        />
      )}

      {/* Main 3D Studio Stage + Head & Hair Customizer (P0 Preserved in Karakter Tab) */}
      <main
        className={
          mainTab === 'karakter'
            ? 'relative flex-1 min-h-0 flex flex-col md:flex-row bg-[#0E0E13]'
            : 'hidden'
        }
      >
        <div className="relative w-full h-[56svh] min-h-[340px] max-h-[560px] md:h-full md:max-h-none md:flex-1 md:min-w-0 overflow-hidden bg-[#0E0E13]">
          {sessionRestored ? (
            <LumiViewport
              ref={viewportRef}
              active={mainTab === 'karakter'}
              initialHead={head}
              initialAccessories={accessories}
              initialFaceStyle={faceStyle}
              initialFaceConfig={eyeConfig}
              initialExpression={expression}
              initialExpressionIntensity={expressionIntensity}
              initialGaze={gaze}
              initialAutoBlink={autoBlink}
              initialBodyProfile={bodyProfile}
              initialBodyScale={bodyScale}
              initialSkinColor={skinColor}
              initialOutfitStyle={outfitStyle}
              initialOutfitFitting={outfitFitting}
              initialExternalClothing={
                isCustomClothingId(outfitStyle)
                  ? {
                      asset: externalClothingAsset,
                      fit: customOutfitFitMap[outfitStyle],
                    }
                  : null
              }
              initialMotionMode={motionMode}
              initialOutline={false}
              initialExternal={{ asset: externalAsset, config: externalConfig }}
              initialExternalAccessory={{
                asset: externalAccessoryAsset,
                config: externalAccessoryConfig,
              }}
              initialCamera={cameraPose}
              onReady={() => {
                setReady(true);
              }}
              onCameraChange={handleCameraChange}
              onCameraPoseChange={handleCameraPoseChange}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-[#0E0E13]">
              <p className="text-sm font-medium text-[#8C8B86]">Memulihkan sesi terakhir...</p>
            </div>
          )}

          {/* Minimal quiet spec readout (top-left, high-contrast Kiboverse chip) */}
          <div className="pointer-events-none absolute top-3 left-3 sm:top-4 sm:left-5 max-w-[calc(100%-1.5rem)] rounded-lg bg-[#131318]/90 border border-[#26262E] px-2.5 py-1 flex items-center gap-1.5 text-[11px] sm:text-xs text-[#8C8B86] truncate">
            <span className="font-semibold text-[#F8F7F4] truncate">
              {presets.find((p) => p.id === activePresetId)?.name ??
                CHARACTER_TYPE_SPECS[characterType].shortLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className="hidden sm:inline truncate">
              {CHARACTER_TYPE_SPECS[characterType].label}
            </span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#E5B454] shrink-0">{azimuthDeg}°</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums shrink-0">{distance.toFixed(1)}m</span>
          </div>

          {/* Save status indicator (top-right inside Karakter stage) */}
          {saveStatus !== 'idle' && (
            <div
              role="status"
              aria-live="polite"
              title={saveStatus === 'error' ? saveError ?? 'Gagal menyimpan' : undefined}
              className={`pointer-events-none absolute top-3 right-3 sm:top-4 sm:right-5 rounded-lg bg-[#131318]/92 border px-2.5 py-1 inline-flex items-center gap-1 text-[11px] font-medium max-w-[200px] truncate ${
                saveStatus === 'error'
                  ? 'border-[#F87171]/50 text-[#F87171]'
                  : saveStatus === 'saving'
                  ? 'border-[#26262E] text-[#8C8B86]'
                  : 'border-[#26262E] text-[#4ADE80]'
              }`}
            >
              {saveStatus === 'saving' && <Loader2 className="w-3 h-3 animate-spin shrink-0" />}
              {saveStatus === 'saved' && <Check className="w-3 h-3 shrink-0" />}
              {saveStatus === 'error' && <AlertCircle className="w-3 h-3 shrink-0" />}
              <span className="truncate">
                {saveStatus === 'saving'
                  ? 'Menyimpan…'
                  : saveStatus === 'error'
                  ? `Gagal${saveError ? `: ${saveError}` : ''}`
                  : 'Tersimpan'}
              </span>
            </div>
          )}

          {sessionRestored && !ready && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0E0E13]">
              <p className="text-sm font-medium text-[#8C8B86]">Memuat studio 3D...</p>
            </div>
          )}

          {/* Collapsible 40-Motion Library Overlay (never narrows the 3D preview) */}
          {motionLibraryOpen && (
            <div className="fixed inset-x-2 bottom-2 z-40 md:absolute md:inset-x-auto md:bottom-auto md:top-14 md:right-4 md:w-[440px]">
              <MotionLibraryPanel
                preview={motionPreview}
                activeEpisode={activeEpisode}
                onChangePreview={handleMotionPreviewChange}
                onResetPose={handleResetMotionPose}
                onApplyCueToEpisode={handleApplyMotionCueToEpisode}
                onClose={() => setMotionLibraryOpen(false)}
              />
            </div>
          )}

          {/* Collapsible Bottom Control Dock (solid dark surface, zero backdrop-blur over WebGL) */}
          <div
            className={`absolute left-1/2 -translate-x-1/2 max-w-[calc(100%-1rem)] sm:max-w-[calc(100%-1.5rem)] z-20 transition-transform duration-200 ease-out ${
              dockCollapsed ? 'translate-y-[calc(100%-10px)] bottom-2.5' : 'bottom-3 sm:bottom-4'
            }`}
          >
            <div className="flex flex-col items-center max-w-full">
              <button
                type="button"
                onClick={() => setDockCollapsed((v) => !v)}
                className="mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-t-lg bg-[#131318] border border-[#26262E] text-xs font-medium text-[#F4F3EF] hover:text-[#E5B454] shadow-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                {dockCollapsed ? 'Tampilkan Kontrol' : 'Sembunyikan Kontrol'}
              </button>

              <div className="max-w-full rounded-xl bg-[#131318] border border-[#26262E] shadow-xl px-3 py-2 sm:px-3.5 sm:py-2.5 flex flex-col gap-2">
                {/* Row 1: Wajah, Kepala, Rambut, Pakaian, Karakter + Motion Test + Reset Camera */}
                <div className="flex items-center justify-between gap-2.5 overflow-x-auto">
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (hairPanelOpen && customizerTab === 'face') {
                          setHairPanelOpen(false);
                        } else {
                          setCustomizerTab('face');
                          setHairPanelOpen(true);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        hairPanelOpen && customizerTab === 'face'
                          ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                          : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]/60'
                      }`}
                    >
                      <Smile className="w-3.5 h-3.5" />
                      Wajah
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (hairPanelOpen && customizerTab === 'head') {
                          setHairPanelOpen(false);
                        } else {
                          setCustomizerTab('head');
                          setHairPanelOpen(true);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        hairPanelOpen && customizerTab === 'head'
                          ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                          : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]/60'
                      }`}
                    >
                      <User className="w-3.5 h-3.5" />
                      Kepala
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (hairPanelOpen && customizerTab === 'hair') {
                          setHairPanelOpen(false);
                        } else {
                          setCustomizerTab('hair');
                          setHairPanelOpen(true);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        hairPanelOpen && customizerTab === 'hair'
                          ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                          : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]/60'
                      }`}
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      Rambut
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (hairPanelOpen && customizerTab === 'clothing') {
                          setHairPanelOpen(false);
                        } else {
                          setCustomizerTab('clothing');
                          setHairPanelOpen(true);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        hairPanelOpen && customizerTab === 'clothing'
                          ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                          : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]/60'
                      }`}
                    >
                      <Shirt className="w-3.5 h-3.5" />
                      Pakaian
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (hairPanelOpen && customizerTab === 'presets') {
                          setHairPanelOpen(false);
                        } else {
                          setCustomizerTab('presets');
                          setHairPanelOpen(true);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        hairPanelOpen && customizerTab === 'presets'
                          ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                          : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]/60'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      Karakter
                    </button>
                  </div>

                  <span className="h-4 w-px bg-[#26262E] shrink-0" aria-hidden="true" />

                  {/* Secondary motion & rig compatibility test (5 P0 motions preserved) */}
                  <div className="flex items-center gap-1 bg-[#0E0E13] border border-[#26262E] p-1 rounded-lg shrink-0">
                    {MOTION_MODES.map((m) => {
                      const active = !motionPreview && motionMode === m.key;
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => handleMotionModeChange(m.key)}
                          className={`px-2 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#E5B454] text-[#0B0B0D] font-semibold'
                              : 'text-[#8C8B86] hover:text-[#F4F3EF]'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    aria-expanded={motionLibraryOpen}
                    onClick={() => setMotionLibraryOpen((v) => !v)}
                    title="Buka Motion Library produksi (40 gerakan)"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      motionLibraryOpen || motionPreview
                        ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                        : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]/60'
                    }`}
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>Motion (40)</span>
                  </button>

                  <span className="h-4 w-px bg-[#26262E] shrink-0" aria-hidden="true" />

                  <button
                    type="button"
                    onClick={handleResetCamera}
                    title="Reset Camera (R)"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#0E0E13] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] hover:text-[#E5B454] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Camera</span>
                  </button>
                </div>

                {/* Row 2: 21 Facial Expressions + Intensity & Blink trigger */}
                <div className="flex items-center gap-1 bg-[#0E0E13] border border-[#26262E] p-1 rounded-lg overflow-x-auto">
                  {expressionsFor(faceStyle).map((exp) => {
                    const active = expression === exp.key;
                    return (
                      <button
                        key={exp.key}
                        type="button"
                        onClick={() => handleExpressionChange(exp.key)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#E5B454] text-[#0B0B0D] font-semibold'
                            : 'text-[#8C8B86] hover:text-[#F4F3EF]'
                        }`}
                      >
                        {exp.label}
                      </button>
                    );
                  })}
                  <span className="h-4 w-px bg-[#26262E] mx-0.5 shrink-0" aria-hidden="true" />
                  <label className="inline-flex items-center gap-1.5 px-2 py-0.5 shrink-0 text-[11px] font-medium text-[#F4F3EF]">
                    <span>Intensitas</span>
                    <input
                      type="range"
                      aria-label="Intensitas Ekspresi Dock"
                      min={0}
                      max={1}
                      step={0.05}
                      value={expressionIntensity}
                      onChange={(e) => handleExpressionIntensityChange(parseFloat(e.target.value))}
                      className="w-16 h-1.5 bg-[#26262E] rounded-lg appearance-none cursor-pointer accent-[#E5B454]"
                    />
                    <span className="font-mono tabular-nums text-[10px] text-[#8C8B86] w-8 text-right">
                      {Math.round(expressionIntensity * 100)}%
                    </span>
                  </label>
                  <span className="h-4 w-px bg-[#26262E] mx-0.5 shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={handleTriggerBlink}
                    className="px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 text-[#F4F3EF] hover:bg-[#1A1A22] hover:text-[#E5B454] transition-colors cursor-pointer"
                  >
                    Kedip
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {hairPanelOpen && (
          <HairCustomizerPanel
            head={head}
            accessories={accessories}
            faceStyle={faceStyle}
            eyeConfig={eyeConfig}
            gaze={gaze}
            autoBlink={autoBlink}
            expression={expression}
            expressionIntensity={expressionIntensity}
            bodyProfile={bodyProfile}
            characterType={characterType}
            bodyScale={bodyScale}
            skinColor={skinColor}
            outfitStyle={outfitStyle}
            outfitFitting={outfitFitting}
            customClothingFit={customOutfitFitMap[outfitStyle] ?? DEFAULT_CUSTOM_CLOTHING_FIT}
            clothingLoading={clothingLoading}
            clothingError={clothingError}
            clothingNotice={clothingNotice}
            activeTab={customizerTab}
            externalConfig={externalConfig}
            importedHairs={storedHairs.map((r): ImportedGlbHairItem => ({
              id: r.id,
              name: r.name,
              fileName: r.fileName,
              thumbnail: r.thumbnail,
              config: r.config,
              isPermanentSource: Boolean(r.isPermanentSource && r.assetUrl),
              ...(r.assetUrl ? { assetUrl: r.assetUrl } : {}),
            }))}
            editingImportedId={editingImportedId}
            importedSavedNotice={importedSavedNotice}
            externalLoading={externalLoading}
            externalError={externalError}
            externalAccessoryConfig={externalAccessoryConfig}
            importedAccessories={storedAccessories.map((r): ImportedGlbAccessoryItem => ({
              id: r.id,
              name: r.name,
              fileName: r.fileName,
              thumbnail: r.thumbnail,
              config: r.config,
              isPermanentSource: Boolean(r.isPermanentSource && r.assetUrl),
              ...(r.assetUrl ? { assetUrl: r.assetUrl } : {}),
            }))}
            editingImportedAccId={editingImportedAccId}
            accImportedSavedNotice={accImportedSavedNotice}
            externalAccLoading={externalAccLoading}
            externalAccError={externalAccError}
            presets={presets}
            activePresetId={activePresetId}
            permanentSavingId={permanentSavingId}
            exportingPackage={exportingPackage}
            appliedNotice={appliedNotice}
            characterSavedNotice={characterSavedNotice}
            independentSavedNotice={independentSavedNotice}
            profileTransferNotice={profileTransferNotice}
            profileTransferError={profileTransferError}
            profileImporting={profileImporting}
            onChangeTab={setCustomizerTab}
            onChangeFaceStyle={handleFaceStyleChange}
            onChangeEyeConfig={handleEyeConfigChange}
            onResetEyeConfig={handleResetEyeConfig}
            onChangeGaze={handleGazeChange}
            onTriggerBlink={handleTriggerBlink}
            onToggleAutoBlink={handleToggleAutoBlink}
            onChangeExpression={handleExpressionChange}
            onChangeExpressionIntensity={handleExpressionIntensityChange}
            onChangeHead={handleHeadChange}
            onSelectHeadPreset={handleSelectHeadPreset}
            onChangeAccessories={handleAccessoriesChange}
            onChangeBodyProfile={handleBodyProfileChange}
            onChangeCharacterType={handleCharacterTypeChange}
            onChangeBodyScale={handleBodyScaleChange}
            onResetBodyScaleToTypeDefault={handleResetBodyScaleToTypeDefault}
            onChangeSkinColor={handleSkinColorChange}
            onChangeOutfitStyle={(next) => void handleOutfitStyleChange(next)}
            onChangeOutfitFitting={handleOutfitFittingChange}
            onResetOutfitFitting={handleResetOutfitFitting}
            onUploadClothingFile={(file) => void handleUploadClothingFile(file)}
            onChangeCustomClothingFit={handleCustomClothingFitChange}
            onReAutoFitCustomClothing={handleReAutoFitCustomClothing}
            onResetCustomClothingFit={handleResetCustomClothingFit}
            onSaveIndependentMaleCharacter={() => void handleSaveIndependentMaleCharacter()}
            onChangeExternalConfig={handleExternalConfigChange}
            onUploadExternalFile={handleUploadExternalFile}
            onSelectImportedHair={handleSelectImportedHair}
            onUnequipExternalHair={handleUnequipExternalHair}
            onStartEditImportedHair={handleStartEditImportedHair}
            onCloseEditImportedHair={() => setEditingImportedId(null)}
            onRenameImportedHair={handleRenameImportedHair}
            onDeleteImportedHair={handleDeleteImportedHair}
            onAutoFitExternalHair={handleAutoFitExternalHair}
            onResetExternalTransform={handleResetExternalTransform}
            onSaveExternalSettings={handleSaveExternalSettings}
            onChangeExternalAccessoryConfig={handleExternalAccessoryConfigChange}
            onUploadExternalAccessoryFile={handleUploadExternalAccessoryFile}
            onSelectImportedAccessory={handleSelectImportedAccessory}
            onUnequipExternalAccessory={handleUnequipExternalAccessory}
            onStartEditImportedAccessory={handleStartEditImportedAccessory}
            onCloseEditImportedAccessory={() => setEditingImportedAccId(null)}
            onRenameImportedAccessory={handleRenameImportedAccessory}
            onDeleteImportedAccessory={handleDeleteImportedAccessory}
            onAutoFitExternalAccessory={handleAutoFitExternalAccessory}
            onResetExternalAccessoryTransform={handleResetExternalAccessoryTransform}
            onSaveExternalAccessorySettings={handleSaveExternalAccessorySettings}
            onReset={() => void handleResetAll()}
            onApply={handleApplyAll}
            onCreateNewCharacter={(name, type, mode) =>
              void handleCreateNewCharacter(name, type, mode)
            }
            onSaveActiveCharacter={() => void handleSaveActiveCharacter()}
            onRenamePreset={(id, nextName) => void handleRenamePreset(id, nextName)}
            onCommitPermanentSource={(preset) => void handleCommitPermanentSource(preset)}
            onExportCharacterZip={(preset) => void handleExportCharacterZip(preset)}
            onExportActiveCharacterZip={() => void handleExportActiveCharacterZip()}
            onExportCharacterProfile={() => void handleExportCharacterProfile()}
            onImportCharacterProfile={handleImportCharacterProfile}
            onSavePreset={(name) => void handleSavePreset(name)}
            onLoadPreset={handleLoadPreset}
            onDuplicatePreset={handleDuplicatePreset}
            onDeletePreset={(id) => void handleDeletePreset(id)}
            onTogglePresetLock={(id) => void handleTogglePresetLock(id)}
            filePersistenceSupported={filePersistenceSupported}
            modularItems={allModularItems}
            modularBusy={modularBusy}
            modularNotice={modularNotice}
            modularError={modularError}
            onSaveCurrentToModularLibrary={(cat, name) =>
              void handleSaveCurrentToModularLibrary(cat, name)
            }
            onApplyModularItem={(item) => void handleApplyModularItem(item)}
            onExportModularItemZip={(item) => void handleExportModularItemZip(item)}
            onExportCategoryCollectionZip={(cat) => void handleExportCategoryCollectionZip(cat)}
            onImportCategoryZip={(cat, file) => void handleImportCategoryZip(cat, file)}
            onRenameModularItem={(item, nextName) => void handleRenameModularItem(item, nextName)}
            onDuplicateModularItem={(item) => void handleDuplicateModularItem(item)}
            onDeleteModularItem={(item) => void handleDeleteModularItem(item)}
            onToggleModularItemLock={(item) => void handleToggleModularItemLock(item)}
            onCommitModularSource={(item) => void handleCommitModularSource(item)}
            onExportFullBackupZip={() => void handleExportFullBackupZip()}
            onImportFullRestoreZip={(file) => void handleImportFullRestoreZip(file)}
            clothingV2Props={{
              catalog: unifiedClothingCatalog,
              composition: outfitComposition,
              bodyType: characterType,
              bodyProfile,
              smartFitV2Map,
              favoriteIds: favoriteClothingIds,
              activeCharacterLocked: Boolean(
                activePresetId && presets.find((p) => p.id === activePresetId)?.locked
              ),
              activeCharacterName:
                (activePresetId && presets.find((p) => p.id === activePresetId)?.name) || 'Karakter Aktif',
              canUndo: canUndoComposition,
              busy: clothingV2Busy,
              notice: clothingV2Notice,
              error: clothingV2Error,
              onApplyAsset: (a) => void handleApplyClothingV2Asset(a),
              onRemoveSlot: (s) => void handleRemoveClothingV2Slot(s),
              onToggleSlotLock: handleToggleClothingSlotLock,
              onSetBarefoot: () => void handleSetBarefootClothing(),
              onSmartMixMatch: handleSmartMixMatch,
              onUndoComposition: () => void handleUndoClothingComposition(),
              onSwitchMode: (m) => void handleSwitchClothingV2Mode(m),
              onSavePreset: (n, meta) => void handleSaveClothingV2Preset(n, meta),
              onChangeSmartFitV2: handleChangeSmartFitV2,
              onResetSmartFitV2: handleResetSmartFitV2,
              onChangeMaterialOverride: handleChangeClothingMaterialOverride,
              onResetMaterialOverride: handleResetClothingMaterialOverride,
              onToggleFavorite: handleToggleClothingFavorite,
              onRenameAsset: (a, n) => void handleRenameClothingV2Asset(a, n),
              onDuplicateAsset: (a) => void handleDuplicateClothingV2Asset(a),
              onDeleteAsset: (a) => void handleDeleteClothingV2Asset(a),
              onImportFiles: (fs) => void handleImportClothingV2Files(fs),
              onImportZip: (f) => void handleImportClothingV2Zip(f),
              onExportAssetZip: (a) => void handleExportClothingV2Zip(a),
              onExportActiveGlb: () => void handleExportActiveClothingGlb(),
            }}
            onClose={() => setHairPanelOpen(false)}
          />
        )}
      </main>

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        restoreFocusTo={settingsTriggerRef.current}
        filePersistenceSupported={filePersistenceSupported}
        saveStatus={saveStatus}
        saveError={saveError}
        characterCount={presets.length}
        modularItemCount={allModularItems.length}
        episodeCount={episodes.length}
        modularBusy={modularBusy}
        modularNotice={modularNotice}
        modularError={modularError}
        profileImporting={profileImporting}
        profileTransferNotice={profileTransferNotice}
        profileTransferError={profileTransferError}
        onExportBackupZip={() => void handleExportFullBackupZip()}
        onImportRestoreZip={(file) => void handleImportFullRestoreZip(file)}
        onExportCharacterJson={() => void handleExportCharacterProfile()}
        onImportCharacterConfig={handleImportCharacterProfile}
      />

      <ExportMp4Dialog
        open={exportMp4Open}
        onClose={() => setExportMp4Open(false)}
        restoreFocusTo={exportMp4TriggerRef.current}
        activeEpisode={activeEpisode}
        resolvers={exportAssetResolvers}
        onOpenSettings={() => setSettingsOpen(true)}
        onNavigateToFix={(tab) => handleMainTabChange(tab)}
      />
    </div>
  );
}
