import { isNpcFace } from './npcFace';
import {
  ACCESSORY_OPTIONS,
  type AccessoryConfig,
  EMPTY_ACCESSORY_CONFIG,
  sanitizeAccessoryConfig,
} from './accessoriesEngine';
import {
  BODY_PROFILE_OPTIONS,
  BODY_PROFILE_SPECS,
  type BodyProfileId,
  type BodyScaleVec,
  CHARACTER_TYPE_OPTIONS,
  CHARACTER_TYPE_SPECS,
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
  isCustomClothingId,
  type OutfitFittingConfig,
  type OutfitId,
  sanitizeOutfitFitting,
  sanitizeOutfitFittingMap,
  sanitizeOutfitId,
} from './clothingEngine';
import {
  sanitizeCustomClothingFit,
  sanitizeCustomClothingFitMap,
  type CustomClothingFitConfig,
} from './gltfClothingLoader';
import {
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
  type ExternalAccessoryConfig,
  sanitizeExternalAccessoryConfig,
} from './gltfAccessoryLoader';
import {
  cleanAccessoryDisplayName,
  type StoredGlbAccessoryRecord,
} from './externalAccessoryStorage';
import { cleanGlbDisplayName, type StoredGlbHairRecord } from './externalHairStorage';
import { isValidGltfOrGlbBuffer } from './gltfAssetUtils';
import {
  DEFAULT_EYE_CUSTOM_CONFIG,
  EYE_DESIGN_OPTIONS,
  type ExpressionKey,
  type EyeCustomConfig,
  type FaceStyleId,
  sanitizeEyeCustomConfig,
  sanitizeFaceStyle,
} from './faceEngine';
import {
  DEFAULT_EXTERNAL_HAIR_CONFIG,
  type ExternalHairConfig,
  sanitizeExternalHairConfig,
} from './gltfHairLoader';
import {
  HEAD_SHAPE_PRESETS,
  type HeadConfig,
  type HeadShapeId,
  sanitizeHeadConfig,
} from './headEngine';
import { STANDARD_MAIN_PRESET_ID } from './permanentCharacter';
import type { CharacterPreset } from '../components/HairCustomizerPanel';

export type ModularCategory =
  | 'face'
  | 'head'
  | 'hair'
  | 'clothing'
  | 'accessory'
  | 'body'
  | 'character';

export const MODULAR_CATEGORIES: ModularCategory[] = [
  'face',
  'head',
  'hair',
  'clothing',
  'accessory',
  'body',
  'character',
];

export interface ModularBinaryAsset {
  assetId: string;
  fileName: string;
  mimeType: string;
  buffer: ArrayBuffer;
}

export interface ModularLibraryItem {
  id: string;
  category: ModularCategory;
  name: string;
  subtitle?: string;
  source: 'builtin' | 'user' | 'imported';
  locked: boolean;
  isPermanentSource?: boolean;
  assetIntegrity?: {
    verified: boolean;
    missingFiles?: string[];
  };
  manifestUrl?: string;
  materialConfigUrl?: string;
  schemaVersion: number;
  createdAt: number;
  updatedAt: number;
  thumbnail?: string;
  payload: Record<string, unknown>;
  assetRefs?: string[];
  assetUrlMap?: Record<string, { url: string; fileName: string; mimeType: string }>;
}

export const MODULAR_CATEGORY_META: Record<
  ModularCategory,
  {
    id: ModularCategory;
    label: string;
    singularLabel: string;
    filePrefix: string;
  }
> = {
  face: {
    id: 'face',
    label: 'Library Wajah',
    singularLabel: 'Wajah',
    filePrefix: 'face',
  },
  head: {
    id: 'head',
    label: 'Library Kepala',
    singularLabel: 'Kepala',
    filePrefix: 'head',
  },
  hair: {
    id: 'hair',
    label: 'Library Rambut',
    singularLabel: 'Rambut',
    filePrefix: 'hair',
  },
  clothing: {
    id: 'clothing',
    label: 'Library Pakaian',
    singularLabel: 'Pakaian',
    filePrefix: 'clothing',
  },
  accessory: {
    id: 'accessory',
    label: 'Library Aksesori',
    singularLabel: 'Aksesori',
    filePrefix: 'accessory',
  },
  body: {
    id: 'body',
    label: 'Library Tipe Tubuh',
    singularLabel: 'Tipe Tubuh',
    filePrefix: 'body',
  },
  character: {
    id: 'character',
    label: 'Library Karakter',
    singularLabel: 'Karakter',
    filePrefix: 'character',
  },
};

export function makeSafeModularId(prefix: string, seed?: string): string {
  const raw = (seed || `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
    .toLowerCase()
    .replace(/[^a-z0-9_\-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (raw || `${prefix}_${Date.now()}`).slice(0, 118);
}

export interface FaceItemPayload {
  faceStyle: FaceStyleId;
  eyeConfig: EyeCustomConfig;
  expression?: ExpressionKey;
  expressionIntensity?: number;
  gaze?: { x: number; y: number };
  autoBlink?: boolean;
}

export interface HeadItemPayload {
  head: HeadConfig;
}

export interface HairItemPayload {
  externalConfig: ExternalHairConfig;
  fileName: string;
  mimeType: string;
  headBoneBinding: string;
  hairAssetId?: string;
}

export interface ClothingItemPayload {
  outfitStyle: OutfitId | string;
  outfitFitting: OutfitFittingConfig;
  skinColor?: string;
}

export interface AccessoryItemPayload {
  accessories: AccessoryConfig;
}

export interface BodyItemPayload {
  characterType: CharacterTypeId;
  bodyProfile: BodyProfileId;
  bodyScale: BodyScaleVec;
  skinColor?: string;
}

export function getBuiltinModularItemsForCategory(
  category: ModularCategory,
  options?: {
    storedHairs?: StoredGlbHairRecord[];
    characterPresets?: CharacterPreset[];
  }
): ModularLibraryItem[] {
  const now = 1;
  switch (category) {
    case 'face':
      return EYE_DESIGN_OPTIONS.map((opt) => ({
        id: `builtin_face_${opt.id}`,
        ...(isNpcFace(opt.id) ? {thumbnail: `/assets/catalog/face/${opt.id}/thumbnail.png`} : {}),
        category: 'face',
        name: opt.label,
        subtitle: opt.subtitle,
        source: 'builtin',
        locked: false,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        payload: {
          faceStyle: opt.id,
          eyeConfig: { ...DEFAULT_EYE_CUSTOM_CONFIG },
          expression: 'netral',
          expressionIntensity: 1,
          gaze: { x: 0, y: 0 },
          autoBlink: true,
        } satisfies Record<string, unknown>,
      }));

    case 'head':
      return HEAD_SHAPE_PRESETS.map((preset) => ({
        id: `builtin_head_${preset.id}`,
        category: 'head',
        name: preset.label,
        subtitle: preset.description,
        source: 'builtin',
        locked: false,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        payload: {
          head: { ...preset.config },
        } satisfies Record<string, unknown>,
      }));

    case 'hair': {
      const hairs = options?.storedHairs ?? [];
      return hairs.map((h) => {
        const assetId = makeSafeModularId('hair_glb', h.id);
        const safeUrl =
          typeof h.assetUrl === 'string' && h.assetUrl && !h.assetUrl.startsWith('blob:')
            ? h.assetUrl
            : undefined;
        return {
          id: h.id,
          category: 'hair',
          name: h.name,
          subtitle: h.fileName,
          source: h.isBundled ? 'builtin' : 'user',
          locked: false,
          isPermanentSource: Boolean(h.isPermanentSource && (safeUrl || h.isBundled)),
          schemaVersion: 1,
          createdAt: h.createdAt || now,
          updatedAt: h.updatedAt || now,
          thumbnail: h.thumbnail || undefined,
          assetRefs: [assetId],
          ...(safeUrl
            ? {
                assetUrlMap: {
                  [assetId]: {
                    url: safeUrl,
                    fileName: h.fileName,
                    mimeType: h.mimeType || 'model/gltf-binary',
                  },
                },
              }
            : {}),
          payload: {
            externalConfig: sanitizeExternalHairConfig({
              ...h.config,
              enabled: true,
              activeId: h.id,
              fileName: h.fileName,
            }),
            fileName: h.fileName,
            mimeType: h.mimeType || 'model/gltf-binary',
            headBoneBinding: 'head',
            hairAssetId: assetId,
          } satisfies Record<string, unknown>,
        };
      });
    }

    case 'clothing':
      return CLOTHING_LIBRARY.map((cloth) => ({
        id: `builtin_clothing_${cloth.id}`,
        category: 'clothing',
        name: cloth.name,
        subtitle: cloth.subtitle,
        source: 'builtin',
        locked: false,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        payload: {
          outfitStyle: cloth.id,
          outfitFitting: sanitizeOutfitFitting(cloth.defaultFitting),
        } satisfies Record<string, unknown>,
      }));

    case 'accessory': {
      const items: ModularLibraryItem[] = [
        {
          id: 'builtin_acc_none',
          category: 'accessory',
          name: 'Tanpa Aksesori',
          subtitle: 'Semua aksesori kepala nonaktif',
          source: 'builtin',
          locked: false,
          schemaVersion: 1,
          createdAt: now,
          updatedAt: now,
          payload: {
            accessories: { ...EMPTY_ACCESSORY_CONFIG },
          },
        },
      ];
      for (const opt of ACCESSORY_OPTIONS) {
        items.push({
          id: `builtin_acc_${opt.key}`,
          category: 'accessory',
          name: opt.label,
          subtitle: 'Preset aksesori bawaan studio',
          source: 'builtin',
          locked: false,
          schemaVersion: 1,
          createdAt: now,
          updatedAt: now,
          payload: {
            accessories: {
              ...EMPTY_ACCESSORY_CONFIG,
              [opt.key]: true,
            },
          },
        });
      }
      return items;
    }

    case 'body': {
      const fromTypes: ModularLibraryItem[] = CHARACTER_TYPE_OPTIONS.map((spec) => ({
        id: `builtin_body_${spec.id}`,
        category: 'body',
        name: spec.label,
        subtitle: spec.description,
        source: 'builtin',
        locked: false,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        payload: {
          characterType: spec.id,
          bodyProfile: spec.defaultBodyProfile,
          bodyScale: { ...spec.defaultBodyScale },
          skinColor: spec.defaultSkinColor,
        },
      }));
      const fromProfiles: ModularLibraryItem[] = BODY_PROFILE_OPTIONS.map((bp) => ({
        id: `builtin_body_profile_${bp.id}`,
        category: 'body',
        name: bp.label,
        subtitle: bp.subtitle,
        source: 'builtin',
        locked: false,
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
        payload: {
          characterType: bp.id === 'male_r15_blocky' ? 'male_standard' : 'female_standard',
          bodyProfile: bp.id,
          bodyScale: { x: 1, y: 1, z: 1 },
        },
      }));
      return [...fromTypes, ...fromProfiles];
    }

    case 'character': {
      const presets = options?.characterPresets ?? [];
      return presets.map((preset) => characterPresetToModularItem(preset));
    }
  }
}

export function characterPresetToModularItem(preset: CharacterPreset): ModularLibraryItem {
  const hairAssetId =
    preset.glbRecord && isValidGltfOrGlbBuffer(preset.glbRecord.buffer, preset.glbRecord.fileName)
      ? makeSafeModularId('char_hair', `${preset.id}_${preset.glbRecord.id}`)
      : undefined;

  const clothingAssetId =
    preset.clothingRecord &&
    isValidGltfOrGlbBuffer(preset.clothingRecord.buffer, preset.clothingRecord.fileName)
      ? makeSafeModularId('char_cloth', `${preset.id}_${preset.clothingRecord.assetId}`)
      : undefined;

  const accessoryAssetId =
    preset.accessoryRecord &&
    isValidGltfOrGlbBuffer(preset.accessoryRecord.buffer, preset.accessoryRecord.fileName)
      ? makeSafeModularId('char_acc', `${preset.id}_${preset.accessoryRecord.id}`)
      : undefined;

  const assetRefs: string[] = [];
  if (hairAssetId) assetRefs.push(hairAssetId);
  if (clothingAssetId) assetRefs.push(clothingAssetId);
  if (accessoryAssetId) assetRefs.push(accessoryAssetId);

  const {
    glbRecord: _omitBin,
    clothingRecord: _omitClothBin,
    accessoryRecord: _omitAccBin,
    thumbnail,
    ...metaPreset
  } = preset;
  return {
    id: preset.id,
    category: 'character',
    name: preset.name,
    subtitle: CHARACTER_TYPE_SPECS[preset.characterType ?? 'female_standard']?.label ?? 'Karakter R15',
    source:
      preset.id === STANDARD_MAIN_PRESET_ID || preset.isPermanentSource ? 'builtin' : 'user',
    locked: Boolean(preset.locked),
    isPermanentSource: Boolean(
      preset.isPermanentSource && preset.assetIntegrity?.verified !== false
    ),
    ...(preset.assetIntegrity ? { assetIntegrity: preset.assetIntegrity } : {}),
    schemaVersion: preset.schemaVersion ?? 7,
    createdAt: preset.createdAt ?? preset.updatedAt ?? Date.now(),
    updatedAt: preset.updatedAt ?? Date.now(),
    thumbnail: thumbnail || undefined,
    assetRefs,
    payload: {
      character: metaPreset,
      hairAssetId: hairAssetId ?? null,
      hairMeta: preset.glbRecord
        ? {
            id: preset.glbRecord.id,
            name: preset.glbRecord.name,
            fileName: preset.glbRecord.fileName,
            mimeType: preset.glbRecord.mimeType,
            config: sanitizeExternalHairConfig(preset.glbRecord.config),
          }
        : null,
      clothingAssetId: clothingAssetId ?? null,
      clothingMeta: preset.clothingRecord
        ? {
            id: preset.outfitStyle || preset.clothingRecord.assetId,
            fileName: preset.clothingRecord.fileName,
            mimeType: preset.clothingRecord.mimeType,
          }
        : null,
      accessoryAssetId: accessoryAssetId ?? null,
      accessoryMeta: preset.accessoryRecord
        ? {
            id: preset.accessoryRecord.id,
            name: preset.accessoryRecord.name,
            fileName: preset.accessoryRecord.fileName,
            mimeType: preset.accessoryRecord.mimeType,
            config: sanitizeExternalAccessoryConfig(preset.accessoryRecord.config),
          }
        : null,
    },
  };
}

export function modularItemToCharacterPreset(
  item: ModularLibraryItem,
  binaries: Map<string, ModularBinaryAsset>
): CharacterPreset | null {
  if (item.category !== 'character') return null;
  const rawChar = (item.payload.character ?? item.payload) as Partial<CharacterPreset>;
  const hairAssetId =
    typeof item.payload.hairAssetId === 'string' && item.payload.hairAssetId
      ? item.payload.hairAssetId
      : item.assetRefs?.find((r) => r.startsWith('char_hair') || r.startsWith('hair')) ??
        item.assetRefs?.[0] ??
        null;
  const hairMeta = (item.payload.hairMeta ?? null) as {
    id?: string;
    name?: string;
    fileName?: string;
    mimeType?: string;
    config?: Partial<ExternalHairConfig>;
  } | null;

  let glbRecord: StoredGlbHairRecord | null = null;
  if (hairAssetId) {
    const bin = binaries.get(hairAssetId);
    if (bin && isValidGltfOrGlbBuffer(bin.buffer, bin.fileName)) {
      const hairId =
        hairMeta?.id || rawChar.externalConfig?.activeId || makeSafeModularId('hair', item.id);
      const fileName = hairMeta?.fileName || bin.fileName || 'hair.glb';
      glbRecord = {
        id: hairId,
        name: hairMeta?.name || cleanGlbDisplayName(fileName),
        fileName,
        mimeType: hairMeta?.mimeType || bin.mimeType || 'model/gltf-binary',
        buffer: bin.buffer.slice(0),
        config: sanitizeExternalHairConfig({
          ...DEFAULT_EXTERNAL_HAIR_CONFIG,
          ...rawChar.externalConfig,
          ...hairMeta?.config,
          enabled: true,
          activeId: hairId,
          fileName,
        }),
        thumbnail: '',
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
    }
  }

  const clothingAssetId =
    typeof item.payload.clothingAssetId === 'string' && item.payload.clothingAssetId
      ? item.payload.clothingAssetId
      : item.assetRefs?.find((r) => r.startsWith('char_cloth')) ?? null;
  const clothingMeta = (item.payload.clothingMeta ?? null) as {
    id?: string;
    fileName?: string;
    mimeType?: string;
  } | null;
  let clothingRecord: ModularBinaryAsset | null = null;
  if (clothingAssetId) {
    const bin = binaries.get(clothingAssetId);
    if (bin && isValidGltfOrGlbBuffer(bin.buffer, bin.fileName)) {
      clothingRecord = {
        assetId: clothingMeta?.id || clothingAssetId,
        fileName: clothingMeta?.fileName || bin.fileName || 'clothing.glb',
        mimeType: clothingMeta?.mimeType || bin.mimeType || 'model/gltf-binary',
        buffer: bin.buffer.slice(0),
      };
    }
  }

  const accessoryAssetId =
    typeof item.payload.accessoryAssetId === 'string' && item.payload.accessoryAssetId
      ? item.payload.accessoryAssetId
      : item.assetRefs?.find((r) => r.startsWith('char_acc')) ?? null;
  const accessoryMeta = (item.payload.accessoryMeta ?? null) as {
    id?: string;
    name?: string;
    fileName?: string;
    mimeType?: string;
    config?: Partial<ExternalAccessoryConfig>;
  } | null;
  let accessoryRecord: StoredGlbAccessoryRecord | null = null;
  if (accessoryAssetId) {
    const bin = binaries.get(accessoryAssetId);
    if (bin && isValidGltfOrGlbBuffer(bin.buffer, bin.fileName)) {
      const accId =
        accessoryMeta?.id ||
        rawChar.externalAccessoryConfig?.activeId ||
        makeSafeModularId('acc', item.id);
      const fileName = accessoryMeta?.fileName || bin.fileName || 'accessory.glb';
      accessoryRecord = {
        id: accId,
        name: accessoryMeta?.name || cleanAccessoryDisplayName(fileName),
        fileName,
        mimeType: accessoryMeta?.mimeType || bin.mimeType || 'model/gltf-binary',
        buffer: bin.buffer.slice(0),
        config: sanitizeExternalAccessoryConfig({
          ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
          ...rawChar.externalAccessoryConfig,
          ...accessoryMeta?.config,
          enabled: true,
          activeId: accId,
          fileName,
        }),
        thumbnail: '',
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
    }
  }

  const bodyProfile = sanitizeBodyProfile(rawChar.bodyProfile);
  const characterType = inferCharacterType(rawChar.characterType, bodyProfile);
  const safeOutfit = sanitizeOutfitId(rawChar.outfitStyle);

  const hasValidPermFlag =
    Boolean(item.isPermanentSource) &&
    Boolean(rawChar.isPermanentSource ?? item.isPermanentSource) &&
    item.assetIntegrity?.verified !== false &&
    (!rawChar.externalConfig?.enabled || Boolean(glbRecord)) &&
    (!isCustomClothingId(safeOutfit) || Boolean(clothingRecord)) &&
    (!rawChar.externalAccessoryConfig?.enabled || Boolean(accessoryRecord));

  return {
    id: item.id,
    name: item.name || rawChar.name || 'Karakter',
    characterType,
    locked: Boolean(item.locked),
    ...(typeof rawChar.lockedVersion === 'number' ? { lockedVersion: rawChar.lockedVersion } : {}),
    ...(typeof rawChar.storageVersion === 'number' ? { storageVersion: rawChar.storageVersion } : {}),
    ...(rawChar.lastLockedSnapshot ? { lastLockedSnapshot: rawChar.lastLockedSnapshot } : {}),
    ...(typeof rawChar.glbAssetUrl === 'string' && !rawChar.glbAssetUrl.startsWith('blob:')
      ? { glbAssetUrl: rawChar.glbAssetUrl }
      : {}),
    ...(typeof rawChar.clothingGlbAssetUrl === 'string' &&
    !rawChar.clothingGlbAssetUrl.startsWith('blob:')
      ? { clothingGlbAssetUrl: rawChar.clothingGlbAssetUrl }
      : {}),
    ...(typeof rawChar.accessoryGlbAssetUrl === 'string' &&
    !rawChar.accessoryGlbAssetUrl.startsWith('blob:')
      ? { accessoryGlbAssetUrl: rawChar.accessoryGlbAssetUrl }
      : {}),
    isPermanentSource: hasValidPermFlag,
    ...(item.assetIntegrity ? { assetIntegrity: item.assetIntegrity } : {}),
    schemaVersion: item.schemaVersion,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    thumbnail: item.thumbnail,
    head: sanitizeHeadConfig(rawChar.head),
    accessories: sanitizeAccessoryConfig(rawChar.accessories),
    externalAccessoryConfig: accessoryRecord
      ? sanitizeExternalAccessoryConfig({
          ...rawChar.externalAccessoryConfig,
          enabled: true,
          activeId: accessoryRecord.id,
          fileName: accessoryRecord.fileName,
        })
      : sanitizeExternalAccessoryConfig(
          rawChar.externalAccessoryConfig ?? DEFAULT_EXTERNAL_ACCESSORY_CONFIG
        ),
    accessoryRecord,
    faceStyle: sanitizeFaceStyle(rawChar.faceStyle),
    eyeConfig: sanitizeEyeCustomConfig(rawChar.eyeConfig),
    gaze: rawChar.gaze ?? { x: 0, y: 0 },
    autoBlink: typeof rawChar.autoBlink === 'boolean' ? rawChar.autoBlink : true,
    expression: rawChar.expression ?? 'netral',
    ...(typeof rawChar.expressionIntensity === 'number' && Number.isFinite(rawChar.expressionIntensity)
      ? { expressionIntensity: Math.max(0, Math.min(1, rawChar.expressionIntensity)) }
      : {}),
    skinColor: sanitizeSkinColor(rawChar.skinColor, '#ecc0a3'),
    outfitStyle: safeOutfit,
    outfitFitting: sanitizeOutfitFitting(rawChar.outfitFitting),
    ...(rawChar.outfitFittingMap && typeof rawChar.outfitFittingMap === 'object'
      ? { outfitFittingMap: sanitizeOutfitFittingMap(rawChar.outfitFittingMap) }
      : {}),
    ...(rawChar.customOutfitFitMap && typeof rawChar.customOutfitFitMap === 'object'
      ? { customOutfitFitMap: sanitizeCustomClothingFitMap(rawChar.customOutfitFitMap) }
      : {}),
    clothingRecord,
    bodyProfile,
    bodyScale: sanitizeBodyScale(rawChar.bodyScale),
    externalConfig: glbRecord
      ? sanitizeExternalHairConfig({
          ...rawChar.externalConfig,
          enabled: true,
          activeId: glbRecord.id,
          fileName: glbRecord.fileName,
        })
      : sanitizeExternalHairConfig(rawChar.externalConfig ?? DEFAULT_EXTERNAL_HAIR_CONFIG),
    glbRecord,
    motionMode: rawChar.motionMode ?? 'idle',
    outlineOn: Boolean(rawChar.outlineOn),
    showReference: Boolean(rawChar.showReference),
    camera: rawChar.camera,
  };
}

export function sanitizeModularItem(raw: unknown): ModularLibraryItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<ModularLibraryItem>;
  if (
    typeof r.id !== 'string' ||
    !r.id.trim() ||
    typeof r.category !== 'string' ||
    !(r.category in MODULAR_CATEGORY_META)
  ) {
    return null;
  }
  const cat = r.category as ModularCategory;
  const payload = r.payload && typeof r.payload === 'object' ? { ...r.payload } : {};

  // Category-level payload normalization
  if (cat === 'head' && payload.head) {
    payload.head = sanitizeHeadConfig(payload.head as Partial<HeadConfig>);
  } else if (cat === 'face') {
    payload.faceStyle = sanitizeFaceStyle(payload.faceStyle);
    payload.eyeConfig = sanitizeEyeCustomConfig(payload.eyeConfig as Partial<EyeCustomConfig>);
    if (typeof payload.expressionIntensity === 'number' && Number.isFinite(payload.expressionIntensity)) {
      payload.expressionIntensity = Math.max(0, Math.min(1, payload.expressionIntensity));
    }
  } else if (cat === 'clothing') {
    payload.outfitStyle = sanitizeOutfitId(payload.outfitStyle);
    payload.outfitFitting = sanitizeOutfitFitting(
      (payload.outfitFitting as Partial<OutfitFittingConfig>) ?? DEFAULT_OUTFIT_FITTING
    );
    if (payload.customFit && typeof payload.customFit === 'object') {
      payload.customFit = sanitizeCustomClothingFit(
        payload.customFit as Partial<CustomClothingFitConfig>
      );
    }
  } else if (cat === 'accessory') {
    if (payload.accessories) {
      payload.accessories = sanitizeAccessoryConfig(payload.accessories as Partial<AccessoryConfig>);
    }
    if (payload.externalAccessoryConfig && typeof payload.externalAccessoryConfig === 'object') {
      payload.externalAccessoryConfig = sanitizeExternalAccessoryConfig(
        payload.externalAccessoryConfig as Partial<ExternalAccessoryConfig>
      );
    }
  } else if (cat === 'body') {
    const bp = sanitizeBodyProfile(payload.bodyProfile);
    payload.bodyProfile = bp;
    payload.characterType = sanitizeCharacterType(payload.characterType);
    payload.bodyScale = sanitizeBodyScale(payload.bodyScale as Partial<BodyScaleVec>);
    if (payload.skinColor) {
      payload.skinColor = sanitizeSkinColor(payload.skinColor);
    }
  } else if (cat === 'hair') {
    payload.externalConfig = sanitizeExternalHairConfig(
      payload.externalConfig as Partial<ExternalHairConfig>
    );
  }

  let safeAssetUrlMap:
    | Record<string, { url: string; fileName: string; mimeType: string }>
    | undefined;
  if (r.assetUrlMap && typeof r.assetUrlMap === 'object') {
    const cleanedMap: Record<string, { url: string; fileName: string; mimeType: string }> = {};
    for (const [k, v] of Object.entries(r.assetUrlMap)) {
      if (v && typeof v === 'object' && typeof v.url === 'string' && !v.url.startsWith('blob:')) {
        cleanedMap[k] = {
          url: v.url,
          fileName: typeof v.fileName === 'string' ? v.fileName : `${k}.bin`,
          mimeType: typeof v.mimeType === 'string' ? v.mimeType : 'application/octet-stream',
        };
      }
    }
    if (Object.keys(cleanedMap).length > 0) {
      safeAssetUrlMap = cleanedMap;
    }
  }

  const rawIntegrity =
    r.assetIntegrity && typeof r.assetIntegrity === 'object'
      ? (r.assetIntegrity as { verified?: boolean; missingFiles?: string[] })
      : undefined;

  return {
    id: r.id.trim(),
    category: cat,
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : r.id.trim(),
    subtitle: typeof r.subtitle === 'string' ? r.subtitle : undefined,
    source: r.source === 'builtin' || r.source === 'imported' ? r.source : 'user',
    locked: Boolean(r.locked),
    isPermanentSource: Boolean(r.isPermanentSource) && rawIntegrity?.verified !== false,
    ...(rawIntegrity ? { assetIntegrity: { verified: Boolean(rawIntegrity.verified), ...(Array.isArray(rawIntegrity.missingFiles) ? { missingFiles: rawIntegrity.missingFiles } : {}) } } : {}),
    ...(typeof r.manifestUrl === 'string' && !r.manifestUrl.startsWith('blob:')
      ? { manifestUrl: r.manifestUrl }
      : {}),
    ...(typeof r.materialConfigUrl === 'string' && !r.materialConfigUrl.startsWith('blob:')
      ? { materialConfigUrl: r.materialConfigUrl }
      : {}),
    schemaVersion: typeof r.schemaVersion === 'number' ? r.schemaVersion : 1,
    createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : Date.now(),
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : Date.now(),
    thumbnail:
      typeof r.thumbnail === 'string' && !r.thumbnail.startsWith('blob:') ? r.thumbnail : undefined,
    payload,
    assetRefs: Array.isArray(r.assetRefs)
      ? r.assetRefs.filter((a): a is string => typeof a === 'string' && a.length > 0)
      : undefined,
    assetUrlMap: safeAssetUrlMap,
  };
}

export function getHeadPresetLabel(shape: HeadShapeId): string {
  return HEAD_SHAPE_PRESETS.find((p) => p.id === shape)?.label ?? shape;
}

export function getBodyProfileLabel(id: BodyProfileId): string {
  return BODY_PROFILE_SPECS[id]?.label ?? id;
}
