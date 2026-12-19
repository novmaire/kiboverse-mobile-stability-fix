import { type HeadConfig, sanitizeHeadConfig } from './headEngine';
import { type AccessoryConfig, sanitizeAccessoryConfig } from './accessoriesEngine';
import { type MotionTestMode } from './engine';
import {
  type ExternalHairConfig,
  DEFAULT_EXTERNAL_HAIR_CONFIG,
  sanitizeExternalHairConfig,
} from './gltfHairLoader';
import {
  type ExpressionKey,
  type EyeCustomConfig,
  type FaceStyleId,
  EXPRESSION_PRESETS,
  sanitizeEyeCustomConfig,
  sanitizeFaceStyle,
} from './faceEngine';
import {
  type StoredGlbHairRecord,
  SESSION_STORE_NAME,
  cleanGlbDisplayName,
  getSharedHairDb,
  resetSharedHairDbCache,
} from './externalHairStorage';
import permanentCharacterConfigRaw from './permanentCharacterConfig.json';
import permanentCharactersRegistryRaw from './permanentCharacters.json';
import deletedCharactersRegistryRaw from './deletedCharacters.json';
import {
  type BodyProfileId,
  type CharacterTypeId,
  inferCharacterType,
  sanitizeBodyProfile,
  sanitizeBodyScale,
  sanitizeSkinColor,
} from './bodyProfile';
import {
  type OutfitFittingConfig,
  sanitizeOutfitFitting,
  sanitizeOutfitFittingMap,
  sanitizeOutfitId,
} from './clothingEngine';
import {
  type CustomClothingFitConfig,
  sanitizeCustomClothingFitMap,
} from './gltfClothingLoader';
import {
  type AccessoryAttachTarget,
  type ExternalAccessoryConfig,
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
  sanitizeExternalAccessoryConfig,
} from './gltfAccessoryLoader';
import {
  type StoredGlbAccessoryRecord,
  cleanAccessoryDisplayName,
} from './externalAccessoryStorage';
import { isCustomClothingId } from './clothingEngine';
import { fetchVerifiedGlbBuffer, isValidGltfOrGlbBuffer } from './gltfAssetUtils';
import type { ModularBinaryAsset } from './modularLibraryModels';
import { sanitizeHeadConfig as sanitizeHead } from './headEngine';
import { sanitizeAccessoryConfig as sanitizeAcc } from './accessoriesEngine';
import type { CharacterLockedSnapshot } from '../components/HairCustomizerPanel';

export interface PermanentCharacterBaseConfig {
  id: string;
  name: string;
  schemaVersion: number;
  head: HeadConfig;
  faceStyle: FaceStyleId;
  eyeConfig: EyeCustomConfig;
  gaze: { x: number; y: number };
  autoBlink: boolean;
  expression: ExpressionKey;
  skinColor: string;
  outfitStyle: string;
  outfitFitting: OutfitFittingConfig;
  bodyScale: { x: number; y: number; z: number };
  accessories: AccessoryConfig;
  externalConfig: ExternalHairConfig;
  motionMode: MotionTestMode;
  outlineOn: boolean;
  showReference: boolean;
  camera: {
    pos: [number, number, number];
    target: [number, number, number];
    activeView: 'depan' | 'samping_kiri' | 'belakang' | 'samping_kanan' | 'closeup_wajah' | 'closeup_outfit' | null;
  };
}

export interface BundledGlbHairEntry {
  id: string;
  name?: string;
  fileName: string;
  assetUrl: string;
  mimeType?: string;
  thumbnail?: string;
  config?: Partial<ExternalHairConfig>;
}

export interface BundledGlbHairManifest {
  defaultHairId: string | null;
  hairs: BundledGlbHairEntry[];
}

export const BUNDLED_HAIR_MANIFEST_URL = '/assets/hair/manifest.json';
export const BUNDLED_LUMI_PROFILE_FALLBACK_URL = '/assets/hair/lumi-character-profile.json';
export const STANDARD_MAIN_PRESET_ID =
  permanentCharacterConfigRaw.id || 'builtin-lumi-standar-utama';
export const STANDARD_MAIN_PRESET_NAME =
  permanentCharacterConfigRaw.name || 'Lumi - Standar Utama';
export const STANDARD_PRESET_SCHEMA_VERSION =
  typeof permanentCharacterConfigRaw.schemaVersion === 'number'
    ? permanentCharacterConfigRaw.schemaVersion
    : 8;
export const LEGACY_BUNDLED_HAIR_ID = 'bundled-permanent-hair';
export const LEGACY_KIBO_CHARACTER_ID = 'char-kibo-permanent';
export const KIBO_PERMANENT_CHARACTER_ID = 'char-1797480322252-b4imh';
export const LEGACY_KIBO_CHARACTER_IDS = [
  'char-kibo-permanent',
  'char-1797459411552-70rus',
  'char-1797464214688-jmcfa',
  'char-1797409686101-yhmxs',
] as const;
export const LEGACY_KIBO_CHARACTER_ID_SET = new Set<string>(LEGACY_KIBO_CHARACTER_IDS);

export const KIBO_DEFAULT_HAIR_ASSET = {
  id: 'glb-zip-1797480322061-qhja',
  name: 'Rambut Perak',
  fileName: 'Rambut_Perak.glb',
  assetUrl: '/assets/hair/Rambut_Perak.glb',
  characterAssetUrl: `/assets/characters/${KIBO_PERMANENT_CHARACTER_ID}/hair.glb`,
  mimeType: 'model/gltf-binary',
  headBoneBinding: 'head',
} as const;

export const KIBO_DEFAULT_EXTERNAL_HAIR_CONFIG: ExternalHairConfig = sanitizeExternalHairConfig({
  enabled: true,
  activeId: KIBO_DEFAULT_HAIR_ASSET.id,
  fileName: KIBO_DEFAULT_HAIR_ASSET.fileName,
  combineWithHairCap: false,
  fitVersion: 2,
  posX: 0,
  posY: 0.07,
  posZ: 0,
  rotXDeg: 0,
  rotYDeg: -10,
  rotZDeg: 0,
  scale: 1,
  scaleX: 0.88,
  scaleY: 0.78,
  scaleZ: 1,
  lockAspectRatio: false,
  materialMode: 'original',
  color: '#8d6553',
  roughness: 0.58,
  metalness: 0.04,
});

const DELETED_CHARACTERS_LOCAL_KEY = 'lumi_deleted_character_ids_v1';
const DELETED_CHARACTERS_IDB_RECORD_ID = 'deleted_character_ids_v1';

export const STATIC_DELETED_CHARACTER_IDS: string[] = Array.isArray(deletedCharactersRegistryRaw)
  ? (deletedCharactersRegistryRaw as unknown[])
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim())
      .filter((v) => v !== STANDARD_MAIN_PRESET_ID)
  : [];

function readLocalDeletedCharacterIds(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(DELETED_CHARACTERS_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim())
      .filter((v) => v !== STANDARD_MAIN_PRESET_ID);
  } catch {
    return [];
  }
}

function writeLocalDeletedCharacterIds(ids: Set<string>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const list = Array.from(ids)
      .filter((id) => id && id !== STANDARD_MAIN_PRESET_ID && !LEGACY_KIBO_CHARACTER_ID_SET.has(id))
      .sort();
    window.localStorage.setItem(DELETED_CHARACTERS_LOCAL_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

async function readIdbDeletedCharacterIds(): Promise<string[]> {
  const readOnDb = (db: IDBDatabase) =>
    new Promise<string[]>((resolve) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readonly');
      const req = tx.objectStore(SESSION_STORE_NAME).get(DELETED_CHARACTERS_IDB_RECORD_ID);
      req.onsuccess = () => {
        const res = req.result as { id: string; data?: unknown } | undefined;
        if (!Array.isArray(res?.data)) {
          resolve([]);
          return;
        }
        resolve(
          res.data
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .map((v) => v.trim())
            .filter((v) => v !== STANDARD_MAIN_PRESET_ID)
        );
      };
      req.onerror = () => resolve([]);
      tx.onabort = () => resolve([]);
    });
  try {
    const db = await getSharedHairDb();
    return await readOnDb(db);
  } catch {
    try {
      resetSharedHairDbCache();
      const db = await getSharedHairDb();
      return await readOnDb(db);
    } catch {
      return [];
    }
  }
}

async function writeIdbDeletedCharacterIds(ids: Set<string>): Promise<void> {
  const list = Array.from(ids)
    .filter((id) => id && id !== STANDARD_MAIN_PRESET_ID && !LEGACY_KIBO_CHARACTER_ID_SET.has(id))
    .sort();
  const writeOnDb = (db: IDBDatabase) =>
    new Promise<void>((resolve) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readwrite');
      tx.objectStore(SESSION_STORE_NAME).put({ id: DELETED_CHARACTERS_IDB_RECORD_ID, data: list });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  try {
    const db = await getSharedHairDb();
    await writeOnDb(db);
  } catch {
    try {
      resetSharedHairDbCache();
      const db = await getSharedHairDb();
      await writeOnDb(db);
    } catch {
      // ignore
    }
  }
}

export function getDeletedCharacterIdsSync(): Set<string> {
  const set = new Set<string>(LEGACY_KIBO_CHARACTER_ID_SET);
  for (const id of STATIC_DELETED_CHARACTER_IDS) set.add(id);
  for (const id of readLocalDeletedCharacterIds()) set.add(id);
  set.delete(STANDARD_MAIN_PRESET_ID);
  return set;
}

export async function loadDeletedCharacterIds(
  serverDeletedIds: string[] = []
): Promise<Set<string>> {
  const set = getDeletedCharacterIdsSync();
  const idbIds = await readIdbDeletedCharacterIds();
  for (const id of idbIds) set.add(id);
  for (const raw of serverDeletedIds) {
    if (typeof raw === 'string' && raw.trim() && raw.trim() !== STANDARD_MAIN_PRESET_ID) {
      set.add(raw.trim());
    }
  }
  set.delete(STANDARD_MAIN_PRESET_ID);
  writeLocalDeletedCharacterIds(set);
  await writeIdbDeletedCharacterIds(set);
  return set;
}

export async function recordDeletedCharacterId(id: string): Promise<Set<string>> {
  const trimmed = id.trim();
  const set = await loadDeletedCharacterIds();
  if (trimmed && trimmed !== STANDARD_MAIN_PRESET_ID) {
    set.add(trimmed);
    writeLocalDeletedCharacterIds(set);
    await writeIdbDeletedCharacterIds(set);
  }
  return set;
}

const rawHairAsset = (
  permanentCharacterConfigRaw as {
    hairAsset?: {
      id?: string;
      name?: string;
      fileName?: string;
      assetUrl?: string;
      mimeType?: string;
      headBoneBinding?: string;
    };
  }
).hairAsset;

export const LUMI_DEFAULT_HAIR_ASSET = {
  id:
    rawHairAsset?.id ||
    permanentCharacterConfigRaw.externalConfig?.activeId ||
    'glb-1797205760610-y9qq4',
  name: rawHairAsset?.name || 'ponytail pink',
  fileName:
    rawHairAsset?.fileName ||
    permanentCharacterConfigRaw.externalConfig?.fileName ||
    'ponytail_pink.glb',
  assetUrl: rawHairAsset?.assetUrl || '/assets/hair/permanent-hair.glb',
  mimeType: rawHairAsset?.mimeType || 'model/gltf-binary',
  headBoneBinding: rawHairAsset?.headBoneBinding || 'head',
} as const;

const rawCam = permanentCharacterConfigRaw.camera;
export const BUNDLED_CAMERA_SESSION = {
  pos: (Array.isArray(rawCam?.pos) && rawCam.pos.length === 3
    ? [Number(rawCam.pos[0]), Number(rawCam.pos[1]), Number(rawCam.pos[2])]
    : [0, 1.64, 5.85]) as [number, number, number],
  target: (Array.isArray(rawCam?.target) && rawCam.target.length === 3
    ? [Number(rawCam.target[0]), Number(rawCam.target[1]), Number(rawCam.target[2])]
    : [0, 1.56, 0]) as [number, number, number],
  activeView: (rawCam && 'activeView' in rawCam ? rawCam.activeView : 'depan') as PermanentCharacterBaseConfig['camera']['activeView'],
};

const validExpressions = new Set<string>(EXPRESSION_PRESETS.map((e) => e.key));
const validMotions = new Set<MotionTestMode>(['idle', 'turn_head', 'walk', 'run', 'jump']);

export const BUNDLED_PERMANENT_CHARACTER: PermanentCharacterBaseConfig = {
  id: STANDARD_MAIN_PRESET_ID,
  name: STANDARD_MAIN_PRESET_NAME,
  schemaVersion: STANDARD_PRESET_SCHEMA_VERSION,
  head: sanitizeHeadConfig(permanentCharacterConfigRaw.head as Partial<HeadConfig>),
  faceStyle: sanitizeFaceStyle(permanentCharacterConfigRaw.faceStyle),
  eyeConfig: sanitizeEyeCustomConfig(permanentCharacterConfigRaw.eyeConfig as Partial<EyeCustomConfig>),
  gaze: {
    x: typeof permanentCharacterConfigRaw.gaze?.x === 'number' ? permanentCharacterConfigRaw.gaze.x : 0,
    y: typeof permanentCharacterConfigRaw.gaze?.y === 'number' ? permanentCharacterConfigRaw.gaze.y : 0,
  },
  autoBlink:
    typeof permanentCharacterConfigRaw.autoBlink === 'boolean'
      ? permanentCharacterConfigRaw.autoBlink
      : true,
  expression: validExpressions.has(permanentCharacterConfigRaw.expression)
    ? (permanentCharacterConfigRaw.expression as ExpressionKey)
    : 'netral',
  skinColor:
    typeof permanentCharacterConfigRaw.skinColor === 'string' &&
    /^#[0-9a-fA-F]{6}$/.test(permanentCharacterConfigRaw.skinColor)
      ? permanentCharacterConfigRaw.skinColor
      : '#ecc0a3',
  outfitStyle: permanentCharacterConfigRaw.outfitStyle || 'lumi_pastel_default',
  outfitFitting: sanitizeOutfitFitting(
    (permanentCharacterConfigRaw as { outfitFitting?: Partial<OutfitFittingConfig> }).outfitFitting
  ),
  bodyScale: {
    x: typeof permanentCharacterConfigRaw.bodyScale?.x === 'number' ? permanentCharacterConfigRaw.bodyScale.x : 1,
    y: typeof permanentCharacterConfigRaw.bodyScale?.y === 'number' ? permanentCharacterConfigRaw.bodyScale.y : 1,
    z: typeof permanentCharacterConfigRaw.bodyScale?.z === 'number' ? permanentCharacterConfigRaw.bodyScale.z : 1,
  },
  accessories: sanitizeAccessoryConfig(
    permanentCharacterConfigRaw.accessories as Partial<AccessoryConfig>
  ),
  externalConfig: sanitizeExternalHairConfig({
    ...(permanentCharacterConfigRaw.externalConfig as Partial<ExternalHairConfig>),
    enabled: true,
    activeId: LUMI_DEFAULT_HAIR_ASSET.id,
    fileName: LUMI_DEFAULT_HAIR_ASSET.fileName,
  }),
  motionMode: validMotions.has(permanentCharacterConfigRaw.motionMode as MotionTestMode)
    ? (permanentCharacterConfigRaw.motionMode as MotionTestMode)
    : 'idle',
  outlineOn: Boolean(permanentCharacterConfigRaw.outlineOn),
  showReference: Boolean(permanentCharacterConfigRaw.showReference),
  camera: {
    pos: [...BUNDLED_CAMERA_SESSION.pos],
    target: [...BUNDLED_CAMERA_SESSION.target],
    activeView: BUNDLED_CAMERA_SESSION.activeView,
  },
};

function buildFallbackLumiManifest(): BundledGlbHairManifest {
  return {
    defaultHairId: LUMI_DEFAULT_HAIR_ASSET.id,
    hairs: [
      {
        id: LUMI_DEFAULT_HAIR_ASSET.id,
        name: LUMI_DEFAULT_HAIR_ASSET.name,
        fileName: LUMI_DEFAULT_HAIR_ASSET.fileName,
        assetUrl: LUMI_DEFAULT_HAIR_ASSET.assetUrl,
        mimeType: LUMI_DEFAULT_HAIR_ASSET.mimeType,
        config: { ...BUNDLED_PERMANENT_CHARACTER.externalConfig },
      },
      {
        id: KIBO_DEFAULT_HAIR_ASSET.id,
        name: KIBO_DEFAULT_HAIR_ASSET.name,
        fileName: KIBO_DEFAULT_HAIR_ASSET.fileName,
        assetUrl: KIBO_DEFAULT_HAIR_ASSET.assetUrl,
        mimeType: KIBO_DEFAULT_HAIR_ASSET.mimeType,
        config: { ...KIBO_DEFAULT_EXTERNAL_HAIR_CONFIG },
      },
    ],
  };
}

function decodeBase64ToArrayBuffer(b64: string): ArrayBuffer | null {
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}

async function fetchGlbBufferWithFallback(entry: BundledGlbHairEntry): Promise<ArrayBuffer | null> {
  const verified = await fetchVerifiedGlbBuffer(entry.assetUrl, entry.fileName);
  if (verified.ok) return verified.buffer;

  if (entry.id === LUMI_DEFAULT_HAIR_ASSET.id) {
    try {
      const res = await fetch(BUNDLED_LUMI_PROFILE_FALLBACK_URL, { cache: 'default' });
      if (res.ok) {
        const json = (await res.json()) as { glbAsset?: { bufferBase64?: string } } | null;
        const b64 = json?.glbAsset?.bufferBase64;
        if (typeof b64 === 'string' && b64.length > 0) {
          const decoded = decodeBase64ToArrayBuffer(b64);
          if (decoded && isValidGltfOrGlbBuffer(decoded, entry.fileName)) return decoded;
        }
      }
    } catch {
      // ignore fallback error
    }
  }

  if (entry.id === KIBO_DEFAULT_HAIR_ASSET.id) {
    const kiboUrls = [KIBO_DEFAULT_HAIR_ASSET.assetUrl, KIBO_DEFAULT_HAIR_ASSET.characterAssetUrl];
    for (const url of kiboUrls) {
      if (url === entry.assetUrl) continue;
      const fallback = await fetchVerifiedGlbBuffer(url, KIBO_DEFAULT_HAIR_ASSET.fileName);
      if (fallback.ok) return fallback.buffer;
    }
  }

  return null;
}

export async function loadBundledGlbHairManifest(): Promise<BundledGlbHairManifest> {
  try {
    const res = await fetch(BUNDLED_HAIR_MANIFEST_URL, { cache: 'no-cache' });
    if (!res.ok) return buildFallbackLumiManifest();
    const raw = (await res.json()) as Partial<BundledGlbHairManifest> | null;
    if (!raw || typeof raw !== 'object') return buildFallbackLumiManifest();
    const hairs = Array.isArray(raw.hairs)
      ? raw.hairs.filter(
          (item): item is BundledGlbHairEntry =>
            Boolean(
              item &&
                typeof item === 'object' &&
                typeof item.id === 'string' &&
                item.id.length > 0 &&
                typeof item.assetUrl === 'string' &&
                item.assetUrl.length > 0
            )
        )
      : [];
    if (hairs.length === 0) return buildFallbackLumiManifest();
    const defaultHairId =
      typeof raw.defaultHairId === 'string' && hairs.some((h) => h.id === raw.defaultHairId)
        ? raw.defaultHairId
        : hairs[0]?.id ?? LUMI_DEFAULT_HAIR_ASSET.id;
    return { defaultHairId, hairs };
  } catch {
    return buildFallbackLumiManifest();
  }
}

export async function loadBundledGlbHairRecords(): Promise<{
  defaultHairId: string | null;
  records: StoredGlbHairRecord[];
}> {
  const manifest = await loadBundledGlbHairManifest();
  if (manifest.hairs.length === 0) {
    return { defaultHairId: null, records: [] };
  }

  const settled = await Promise.all(
    manifest.hairs.map(async (entry, idx): Promise<StoredGlbHairRecord | null> => {
      const buffer = await fetchGlbBufferWithFallback(entry);
      if (!buffer || !isValidGltfOrGlbBuffer(buffer, entry.fileName)) return null;
      const fileName = entry.fileName || `${entry.id}.glb`;
      const baseConfig =
        entry.id === LUMI_DEFAULT_HAIR_ASSET.id
          ? BUNDLED_PERMANENT_CHARACTER.externalConfig
          : entry.id === KIBO_DEFAULT_HAIR_ASSET.id
          ? KIBO_DEFAULT_EXTERNAL_HAIR_CONFIG
          : DEFAULT_EXTERNAL_HAIR_CONFIG;
      return {
        id: entry.id,
        name:
          entry.name?.trim() ||
          (entry.id === LUMI_DEFAULT_HAIR_ASSET.id
            ? LUMI_DEFAULT_HAIR_ASSET.name
            : entry.id === KIBO_DEFAULT_HAIR_ASSET.id
            ? KIBO_DEFAULT_HAIR_ASSET.name
            : cleanGlbDisplayName(fileName)),
        fileName,
        mimeType: entry.mimeType || 'model/gltf-binary',
        buffer,
        config: sanitizeExternalHairConfig({
          ...baseConfig,
          ...entry.config,
          enabled: true,
          activeId: entry.id,
          fileName,
        }),
        thumbnail: typeof entry.thumbnail === 'string' ? entry.thumbnail : '',
        createdAt: idx + 1,
        updatedAt: idx + 1,
        isBundled: true,
        isPermanentSource: true,
        assetUrl: entry.assetUrl,
      };
    })
  );

  const records = settled.filter((r): r is StoredGlbHairRecord => r !== null);
  const validDefaultId =
    manifest.defaultHairId && records.some((r) => r.id === manifest.defaultHairId)
      ? manifest.defaultHairId
      : records[0]?.id ?? null;

  return { defaultHairId: validDefaultId, records };
}

export async function ensureLumiGlbRecord(
  existingRecords: StoredGlbHairRecord[]
): Promise<StoredGlbHairRecord | null> {
  const existing = existingRecords.find(
    (r) => r.id === LUMI_DEFAULT_HAIR_ASSET.id && r.buffer && r.buffer.byteLength > 0
  );
  if (existing) {
    return {
      ...existing,
      name: existing.name || LUMI_DEFAULT_HAIR_ASSET.name,
      fileName: existing.fileName || LUMI_DEFAULT_HAIR_ASSET.fileName,
      config: sanitizeExternalHairConfig({
        ...BUNDLED_PERMANENT_CHARACTER.externalConfig,
        enabled: true,
        activeId: LUMI_DEFAULT_HAIR_ASSET.id,
        fileName: existing.fileName || LUMI_DEFAULT_HAIR_ASSET.fileName,
      }),
      isBundled: true,
    };
  }
  const bundled = await loadBundledGlbHairRecords();
  return (
    bundled.records.find((r) => r.id === LUMI_DEFAULT_HAIR_ASSET.id) ??
    bundled.records[0] ??
    null
  );
}

export async function ensureKiboGlbRecord(
  existingRecords: StoredGlbHairRecord[]
): Promise<StoredGlbHairRecord | null> {
  const existing = existingRecords.find(
    (r) => r.id === KIBO_DEFAULT_HAIR_ASSET.id && r.buffer && r.buffer.byteLength > 0
  );
  if (existing) {
    return {
      ...existing,
      name: existing.name || KIBO_DEFAULT_HAIR_ASSET.name,
      fileName: existing.fileName || KIBO_DEFAULT_HAIR_ASSET.fileName,
      config: sanitizeExternalHairConfig({
        ...KIBO_DEFAULT_EXTERNAL_HAIR_CONFIG,
        enabled: true,
        activeId: KIBO_DEFAULT_HAIR_ASSET.id,
        fileName: existing.fileName || KIBO_DEFAULT_HAIR_ASSET.fileName,
      }),
      isBundled: true,
    };
  }
  const bundled = await loadBundledGlbHairRecords();
  const fromManifest = bundled.records.find((r) => r.id === KIBO_DEFAULT_HAIR_ASSET.id);
  if (fromManifest) return fromManifest;

  const fallbackBuf = await fetchGlbBufferWithFallback({
    id: KIBO_DEFAULT_HAIR_ASSET.id,
    name: KIBO_DEFAULT_HAIR_ASSET.name,
    fileName: KIBO_DEFAULT_HAIR_ASSET.fileName,
    assetUrl: KIBO_DEFAULT_HAIR_ASSET.assetUrl,
    mimeType: KIBO_DEFAULT_HAIR_ASSET.mimeType,
    config: { ...KIBO_DEFAULT_EXTERNAL_HAIR_CONFIG },
  });
  if (!fallbackBuf) return null;
  return {
    id: KIBO_DEFAULT_HAIR_ASSET.id,
    name: KIBO_DEFAULT_HAIR_ASSET.name,
    fileName: KIBO_DEFAULT_HAIR_ASSET.fileName,
    mimeType: KIBO_DEFAULT_HAIR_ASSET.mimeType,
    buffer: fallbackBuf,
    config: { ...KIBO_DEFAULT_EXTERNAL_HAIR_CONFIG },
    thumbnail: '',
    createdAt: 2,
    updatedAt: 2,
    isBundled: true,
    isPermanentSource: true,
    assetUrl: KIBO_DEFAULT_HAIR_ASSET.assetUrl,
  };
}

const VALID_SNAPSHOT_MOTIONS = new Set<MotionTestMode>(['idle', 'turn_head', 'walk', 'run', 'jump']);
const VALID_SNAPSHOT_VIEWS = new Set([
  'depan',
  'samping_kiri',
  'belakang',
  'samping_kanan',
  'closeup_wajah',
  'closeup_outfit',
]);
const VALID_SNAPSHOT_EXPRESSIONS = new Set<string>(EXPRESSION_PRESETS.map((e) => e.key));

export function sanitizeLockedSnapshot(raw: unknown): CharacterLockedSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<CharacterLockedSnapshot>;
  if (typeof s.id !== 'string' || !s.id.trim()) return null;

  const gazeRaw = s.gaze && typeof s.gaze === 'object' ? s.gaze : { x: 0, y: 0 };
  const bodyRaw = s.bodyScale && typeof s.bodyScale === 'object' ? s.bodyScale : { x: 1, y: 1, z: 1 };
  const camRaw = s.camera && typeof s.camera === 'object' ? s.camera : null;
  const activeViewRaw = camRaw?.activeView;
  const sanitizedView: CharacterLockedSnapshot['camera']['activeView'] =
    activeViewRaw === null
      ? null
      : typeof activeViewRaw === 'string' && VALID_SNAPSHOT_VIEWS.has(activeViewRaw)
      ? (activeViewRaw as CharacterLockedSnapshot['camera']['activeView'])
      : BUNDLED_CAMERA_SESSION.activeView;

  const resolvedBodyProfile = sanitizeBodyProfile(s.bodyProfile);
  const resolvedCharacterType = inferCharacterType(s.characterType, resolvedBodyProfile);
  const hairMetaRaw = s.hairAssetMeta && typeof s.hairAssetMeta === 'object' ? s.hairAssetMeta : null;
  const hairUrl =
    hairMetaRaw && typeof hairMetaRaw.assetUrl === 'string' && !hairMetaRaw.assetUrl.startsWith('blob:')
      ? hairMetaRaw.assetUrl
      : null;
  const clothMetaRaw =
    s.clothingAssetMeta && typeof s.clothingAssetMeta === 'object' ? s.clothingAssetMeta : null;
  const clothUrl =
    clothMetaRaw &&
    typeof clothMetaRaw.assetUrl === 'string' &&
    !clothMetaRaw.assetUrl.startsWith('blob:')
      ? clothMetaRaw.assetUrl
      : null;
  const accMetaRaw =
    s.accessoryAssetMeta && typeof s.accessoryAssetMeta === 'object' ? s.accessoryAssetMeta : null;
  const accUrl =
    accMetaRaw && typeof accMetaRaw.assetUrl === 'string' && !accMetaRaw.assetUrl.startsWith('blob:')
      ? accMetaRaw.assetUrl
      : null;

  const clampNum = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const vec3Or = (v: unknown, fb: [number, number, number]): [number, number, number] =>
    Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n))
      ? [v[0], v[1], v[2]]
      : [...fb];

  return {
    id: s.id.trim(),
    name: typeof s.name === 'string' && s.name.trim() ? s.name.trim() : s.id.trim(),
    characterType: resolvedCharacterType,
    bodyProfile: resolvedBodyProfile,
    bodyScale: sanitizeBodyScale(bodyRaw),
    head: sanitizeHeadConfig(s.head),
    faceStyle: sanitizeFaceStyle(s.faceStyle),
    eyeConfig: sanitizeEyeCustomConfig(s.eyeConfig),
    gaze: {
      x: clampNum(typeof gazeRaw.x === 'number' && Number.isFinite(gazeRaw.x) ? gazeRaw.x : 0, -1, 1),
      y: clampNum(typeof gazeRaw.y === 'number' && Number.isFinite(gazeRaw.y) ? gazeRaw.y : 0, -1, 1),
    },
    autoBlink: typeof s.autoBlink === 'boolean' ? s.autoBlink : true,
    expression:
      typeof s.expression === 'string' && VALID_SNAPSHOT_EXPRESSIONS.has(s.expression)
        ? (s.expression as ExpressionKey)
        : 'netral',
    ...(typeof s.expressionIntensity === 'number' && Number.isFinite(s.expressionIntensity)
      ? { expressionIntensity: clampNum(s.expressionIntensity, 0, 1) }
      : {}),
    skinColor: sanitizeSkinColor(s.skinColor, BUNDLED_PERMANENT_CHARACTER.skinColor),
    outfitStyle:
      typeof s.outfitStyle === 'string' && s.outfitStyle.length > 0
        ? s.outfitStyle
        : BUNDLED_PERMANENT_CHARACTER.outfitStyle,
    outfitFitting: sanitizeOutfitFitting(s.outfitFitting),
    ...(s.outfitFittingMap && typeof s.outfitFittingMap === 'object'
      ? { outfitFittingMap: sanitizeOutfitFittingMap(s.outfitFittingMap) }
      : {}),
    ...(s.customOutfitFitMap && typeof s.customOutfitFitMap === 'object'
      ? { customOutfitFitMap: sanitizeCustomClothingFitMap(s.customOutfitFitMap) }
      : {}),
    ...(clothMetaRaw
      ? {
          clothingAssetMeta: {
            id: typeof clothMetaRaw.id === 'string' ? clothMetaRaw.id : '',
            name: typeof clothMetaRaw.name === 'string' ? clothMetaRaw.name : 'Clothing',
            fileName:
              typeof clothMetaRaw.fileName === 'string' ? clothMetaRaw.fileName : 'clothing.glb',
            mimeType:
              typeof clothMetaRaw.mimeType === 'string'
                ? clothMetaRaw.mimeType
                : 'model/gltf-binary',
            ...(clothUrl ? { assetUrl: clothUrl } : {}),
          },
        }
      : {}),
    accessories: sanitizeAccessoryConfig(s.accessories),
    ...(s.externalAccessoryConfig && typeof s.externalAccessoryConfig === 'object'
      ? { externalAccessoryConfig: sanitizeExternalAccessoryConfig(s.externalAccessoryConfig) }
      : {}),
    ...(accMetaRaw
      ? {
          accessoryAssetMeta: {
            id: typeof accMetaRaw.id === 'string' ? accMetaRaw.id : '',
            name: typeof accMetaRaw.name === 'string' ? accMetaRaw.name : 'Accessory',
            fileName:
              typeof accMetaRaw.fileName === 'string' ? accMetaRaw.fileName : 'accessory.glb',
            mimeType:
              typeof accMetaRaw.mimeType === 'string'
                ? accMetaRaw.mimeType
                : 'model/gltf-binary',
            ...(accMetaRaw.attachTarget === 'head' || accMetaRaw.attachTarget === 'torso'
              ? { attachTarget: accMetaRaw.attachTarget as AccessoryAttachTarget }
              : {}),
            ...(accUrl ? { assetUrl: accUrl } : {}),
          },
        }
      : {}),
    externalConfig: sanitizeExternalHairConfig(s.externalConfig),
    hairAssetMeta: hairMetaRaw
      ? {
          id: typeof hairMetaRaw.id === 'string' ? hairMetaRaw.id : '',
          name: typeof hairMetaRaw.name === 'string' ? hairMetaRaw.name : 'Hair',
          fileName: typeof hairMetaRaw.fileName === 'string' ? hairMetaRaw.fileName : 'hair.glb',
          mimeType:
            typeof hairMetaRaw.mimeType === 'string' ? hairMetaRaw.mimeType : 'model/gltf-binary',
          ...(hairUrl ? { assetUrl: hairUrl } : {}),
        }
      : null,
    motionMode:
      typeof s.motionMode === 'string' && VALID_SNAPSHOT_MOTIONS.has(s.motionMode as MotionTestMode)
        ? (s.motionMode as MotionTestMode)
        : 'idle',
    outlineOn: Boolean(s.outlineOn),
    showReference: Boolean(s.showReference),
    camera: camRaw
      ? {
          pos: vec3Or(camRaw.pos, BUNDLED_CAMERA_SESSION.pos),
          target: vec3Or(camRaw.target, BUNDLED_CAMERA_SESSION.target),
          activeView: sanitizedView,
        }
      : {
          pos: [...BUNDLED_CAMERA_SESSION.pos],
          target: [...BUNDLED_CAMERA_SESSION.target],
          activeView: BUNDLED_CAMERA_SESSION.activeView,
        },
    ...(typeof s.thumbnail === 'string' && s.thumbnail.startsWith('data:image/')
      ? { thumbnail: s.thumbnail }
      : {}),
    lockedVersion:
      typeof s.lockedVersion === 'number' && Number.isFinite(s.lockedVersion)
        ? s.lockedVersion
        : 1,
    lockedAt:
      typeof s.lockedAt === 'number' && Number.isFinite(s.lockedAt) ? s.lockedAt : Date.now(),
    storageVersion:
      typeof s.storageVersion === 'number' && Number.isFinite(s.storageVersion)
        ? s.storageVersion
        : 1,
  };
}

export interface PermanentSourceCharacterBundle {
  id: string;
  name: string;
  characterType: CharacterTypeId;
  locked: boolean;
  lockedVersion: number;
  storageVersion: number;
  lastLockedSnapshot: CharacterLockedSnapshot | null;
  glbAssetUrl: string | null;
  clothingGlbAssetUrl?: string | null;
  accessoryGlbAssetUrl?: string | null;
  isPermanentSource: boolean;
  assetIntegrity?: {
    verified: boolean;
    missingFiles?: string[];
  };
  createdAt: number;
  updatedAt: number;
  head: HeadConfig;
  accessories: AccessoryConfig;
  externalAccessoryConfig: ExternalAccessoryConfig;
  accessoryRecord: StoredGlbAccessoryRecord | null;
  faceStyle: FaceStyleId;
  eyeConfig: EyeCustomConfig;
  gaze: { x: number; y: number };
  autoBlink: boolean;
  expression: ExpressionKey;
  skinColor: string;
  outfitStyle: string;
  outfitFitting: OutfitFittingConfig;
  outfitFittingMap?: Record<string, OutfitFittingConfig>;
  customOutfitFitMap?: Record<string, CustomClothingFitConfig>;
  clothingRecord: ModularBinaryAsset | null;
  bodyProfile: BodyProfileId;
  bodyScale: { x: number; y: number; z: number };
  externalConfig: ExternalHairConfig;
  glbRecord: StoredGlbHairRecord | null;
  thumbnail: string;
  motionMode: MotionTestMode;
  camera: PermanentCharacterBaseConfig['camera'];
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });
}

export async function loadPermanentSourceCharacters(): Promise<{
  characters: PermanentSourceCharacterBundle[];
  standardLumiOverride: PermanentSourceCharacterBundle | null;
  filePersistenceSupported: boolean | null;
  deletedCharacterIds: string[];
}> {
  let rawEntries: unknown[] = Array.isArray(permanentCharactersRegistryRaw)
    ? [...permanentCharactersRegistryRaw]
    : [];
  let filePersistenceSupported: boolean | null = null;
  let serverDeletedIds: string[] = [...STATIC_DELETED_CHARACTER_IDS];

  try {
    const res = await fetch('/api/permanent-characters/list', { cache: 'no-cache' });
    if (res.ok) {
      const data = (await res.json()) as {
        characters?: unknown[];
        filePersistenceSupported?: boolean;
        deletedCharacterIds?: unknown[];
      };
      if (typeof data.filePersistenceSupported === 'boolean') {
        filePersistenceSupported = data.filePersistenceSupported;
      }
      if (Array.isArray(data.deletedCharacterIds)) {
        serverDeletedIds = data.deletedCharacterIds
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .map((v) => v.trim());
      }
      if (Array.isArray(data.characters)) {
        rawEntries = data.characters;
      }
    }
  } catch {
    // Fallback to static bundle in pure offline/static preview
  }

  const deletedSet = await loadDeletedCharacterIds(serverDeletedIds);

  if (rawEntries.length === 0) {
    return {
      characters: [],
      standardLumiOverride: null,
      filePersistenceSupported,
      deletedCharacterIds: Array.from(deletedSet),
    };
  }

  const results = await Promise.all(
    rawEntries.map(async (rawItem): Promise<PermanentSourceCharacterBundle | null> => {
      if (!rawItem || typeof rawItem !== 'object') return null;
      const r = rawItem as Record<string, unknown>;
      const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : '';
      if (!id) return null;
      if (id !== STANDARD_MAIN_PRESET_ID && deletedSet.has(id)) return null;

      const bodyProfile = sanitizeBodyProfile(r.bodyProfile);
      const characterType = inferCharacterType(r.characterType, bodyProfile);
      const head = sanitizeHead(r.head as Partial<HeadConfig>);
      const accessories = sanitizeAcc(r.accessories as Partial<AccessoryConfig>);
      const faceStyle = sanitizeFaceStyle(r.faceStyle);
      const eyeConfig = sanitizeEyeCustomConfig(r.eyeConfig as Partial<EyeCustomConfig>);
      const gazeRaw = (r.gaze && typeof r.gaze === 'object' ? r.gaze : {}) as { x?: number; y?: number };
      const bodyRaw = (r.bodyScale && typeof r.bodyScale === 'object' ? r.bodyScale : {}) as {
        x?: number;
        y?: number;
        z?: number;
      };
      const extCfg = sanitizeExternalHairConfig(r.externalConfig as Partial<ExternalHairConfig>);
      const extAccCfg = sanitizeExternalAccessoryConfig(
        r.externalAccessoryConfig as Partial<ExternalAccessoryConfig>
      );
      const safeOutfitId = sanitizeOutfitId(r.outfitStyle);

      let glbRecord: StoredGlbHairRecord | null = null;
      const glbAssetUrl =
        typeof r.glbAssetUrl === 'string' && r.glbAssetUrl && !r.glbAssetUrl.startsWith('blob:')
          ? r.glbAssetUrl
          : null;
      const glbFileName =
        (typeof r.glbFileName === 'string' && r.glbFileName) ||
        extCfg.fileName ||
        `${extCfg.activeId || 'hair'}.glb`;

      if (extCfg.enabled && extCfg.activeId) {
        const isKiboHair =
          id === KIBO_PERMANENT_CHARACTER_ID || extCfg.activeId === KIBO_DEFAULT_HAIR_ASSET.id;
        const primaryUrl = glbAssetUrl ?? (isKiboHair ? KIBO_DEFAULT_HAIR_ASSET.assetUrl : null);
        let verifiedHair = primaryUrl
          ? await fetchVerifiedGlbBuffer(primaryUrl, glbFileName)
          : ({ ok: false } as const);
        let resolvedHairUrl = primaryUrl;
        if (!verifiedHair.ok && isKiboHair) {
          for (const fbUrl of [
            KIBO_DEFAULT_HAIR_ASSET.assetUrl,
            KIBO_DEFAULT_HAIR_ASSET.characterAssetUrl,
          ]) {
            if (fbUrl === primaryUrl) continue;
            const fb = await fetchVerifiedGlbBuffer(fbUrl, KIBO_DEFAULT_HAIR_ASSET.fileName);
            if (fb.ok) {
              verifiedHair = fb;
              resolvedHairUrl = fbUrl;
              break;
            }
          }
        }
        if (verifiedHair.ok && resolvedHairUrl) {
          glbRecord = {
            id: extCfg.activeId,
            name:
              extCfg.activeId === KIBO_DEFAULT_HAIR_ASSET.id
                ? KIBO_DEFAULT_HAIR_ASSET.name
                : cleanGlbDisplayName(glbFileName),
            fileName: glbFileName,
            mimeType: 'model/gltf-binary',
            buffer: verifiedHair.buffer,
            config: sanitizeExternalHairConfig({
              ...extCfg,
              enabled: true,
              activeId: extCfg.activeId,
              fileName: glbFileName,
            }),
            thumbnail: '',
            createdAt: typeof r.createdAt === 'number' ? r.createdAt : Date.now(),
            updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : Date.now(),
            isBundled: id === STANDARD_MAIN_PRESET_ID || id === KIBO_PERMANENT_CHARACTER_ID,
            isPermanentSource: Boolean(r.isPermanentSource),
            assetUrl: resolvedHairUrl,
          };
        }
      }

      let clothingRecord: ModularBinaryAsset | null = null;
      const clothingGlbAssetUrl =
        typeof r.clothingGlbAssetUrl === 'string' &&
        r.clothingGlbAssetUrl &&
        !r.clothingGlbAssetUrl.startsWith('blob:')
          ? r.clothingGlbAssetUrl
          : null;
      const clothingFileName =
        (typeof r.clothingGlbFileName === 'string' && r.clothingGlbFileName) ||
        `${safeOutfitId}.glb`;
      if (isCustomClothingId(safeOutfitId) && clothingGlbAssetUrl) {
        const verifiedCloth = await fetchVerifiedGlbBuffer(clothingGlbAssetUrl, clothingFileName);
        if (verifiedCloth.ok) {
          clothingRecord = {
            assetId: `cloth_glb_${safeOutfitId}`,
            fileName: clothingFileName,
            mimeType: 'model/gltf-binary',
            buffer: verifiedCloth.buffer,
          };
        }
      }

      let accessoryRecord: StoredGlbAccessoryRecord | null = null;
      const accessoryGlbAssetUrl =
        typeof r.accessoryGlbAssetUrl === 'string' &&
        r.accessoryGlbAssetUrl &&
        !r.accessoryGlbAssetUrl.startsWith('blob:')
          ? r.accessoryGlbAssetUrl
          : null;
      const accFileName =
        (typeof r.accessoryGlbFileName === 'string' && r.accessoryGlbFileName) ||
        extAccCfg.fileName ||
        `${extAccCfg.activeId || 'accessory'}.glb`;
      if (extAccCfg.enabled && extAccCfg.activeId && accessoryGlbAssetUrl) {
        const verifiedAcc = await fetchVerifiedGlbBuffer(accessoryGlbAssetUrl, accFileName);
        if (verifiedAcc.ok) {
          accessoryRecord = {
            id: extAccCfg.activeId,
            name: cleanAccessoryDisplayName(accFileName),
            fileName: accFileName,
            mimeType: 'model/gltf-binary',
            buffer: verifiedAcc.buffer,
            config: sanitizeExternalAccessoryConfig({
              ...extAccCfg,
              enabled: true,
              activeId: extAccCfg.activeId,
              fileName: accFileName,
            }),
            thumbnail: '',
            createdAt: typeof r.createdAt === 'number' ? r.createdAt : Date.now(),
            updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : Date.now(),
            isPermanentSource: Boolean(r.isPermanentSource),
            assetUrl: accessoryGlbAssetUrl,
          };
        }
      }

      let thumbnail = typeof r.thumbnail === 'string' ? r.thumbnail : '';
      const thumbnailUrl =
        typeof r.thumbnailUrl === 'string' && r.thumbnailUrl && !r.thumbnailUrl.startsWith('blob:')
          ? r.thumbnailUrl
          : null;
      if (!thumbnail && thumbnailUrl) {
        try {
          const tres = await fetch(thumbnailUrl, { cache: 'no-cache' });
          if (tres.ok) {
            const ctype = (tres.headers.get('content-type') || '').toLowerCase();
            if (ctype.startsWith('image/')) {
              thumbnail = await blobToDataUrl(await tres.blob());
            }
          }
        } catch {
          // ignore
        }
      }

      const rawIntegrity =
        r.assetIntegrity && typeof r.assetIntegrity === 'object'
          ? (r.assetIntegrity as { verified?: boolean; missingFiles?: string[] })
          : null;

      const missingClientFiles = Array.isArray(rawIntegrity?.missingFiles)
        ? [...rawIntegrity.missingFiles]
        : [];
      if (extCfg.enabled && extCfg.activeId && !glbRecord) {
        missingClientFiles.push('hair.glb');
      }
      if (isCustomClothingId(safeOutfitId) && !clothingRecord) {
        missingClientFiles.push('clothing.glb');
      }
      if (extAccCfg.enabled && extAccCfg.activeId && !accessoryRecord) {
        missingClientFiles.push('accessory.glb');
      }

      const serverMarkedPermanent = r.isPermanentSource === true;
      const verifiedPermanent =
        serverMarkedPermanent &&
        rawIntegrity?.verified !== false &&
        missingClientFiles.length === 0;

      if (glbRecord) {
        glbRecord = { ...glbRecord, isPermanentSource: verifiedPermanent };
      }
      if (accessoryRecord) {
        accessoryRecord = { ...accessoryRecord, isPermanentSource: verifiedPermanent };
      }

      const camRaw = (r.camera && typeof r.camera === 'object' ? r.camera : {}) as Partial<
        PermanentCharacterBaseConfig['camera']
      >;

      return {
        id,
        name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : id,
        characterType,
        locked:
          typeof r.locked === 'boolean'
            ? r.locked
            : id === STANDARD_MAIN_PRESET_ID || id === KIBO_PERMANENT_CHARACTER_ID,
        lockedVersion: typeof r.lockedVersion === 'number' && Number.isFinite(r.lockedVersion) ? r.lockedVersion : 0,
        storageVersion: typeof r.storageVersion === 'number' && Number.isFinite(r.storageVersion) ? r.storageVersion : 1,
        lastLockedSnapshot: sanitizeLockedSnapshot(r.lastLockedSnapshot),
        glbAssetUrl: glbRecord ? glbRecord.assetUrl ?? glbAssetUrl : null,
        clothingGlbAssetUrl: clothingRecord ? clothingGlbAssetUrl : null,
        accessoryGlbAssetUrl: accessoryRecord ? accessoryGlbAssetUrl : null,
        isPermanentSource: verifiedPermanent,
        assetIntegrity: {
          verified: verifiedPermanent,
          ...(missingClientFiles.length > 0 ? { missingFiles: Array.from(new Set(missingClientFiles)) } : {}),
        },
        createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : Date.now(),
        updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : Date.now(),
        head,
        accessories,
        externalAccessoryConfig: accessoryRecord
          ? extAccCfg
          : { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG },
        accessoryRecord,
        faceStyle,
        eyeConfig,
        gaze: {
          x: typeof gazeRaw.x === 'number' && Number.isFinite(gazeRaw.x) ? gazeRaw.x : 0,
          y: typeof gazeRaw.y === 'number' && Number.isFinite(gazeRaw.y) ? gazeRaw.y : 0,
        },
        autoBlink: typeof r.autoBlink === 'boolean' ? r.autoBlink : true,
        expression: validExpressions.has(String(r.expression))
          ? (r.expression as ExpressionKey)
          : 'netral',
        skinColor: sanitizeSkinColor(r.skinColor, '#ecc0a3'),
        outfitStyle: safeOutfitId,
        outfitFitting: sanitizeOutfitFitting(r.outfitFitting as Partial<OutfitFittingConfig>),
        ...(r.outfitFittingMap && typeof r.outfitFittingMap === 'object'
          ? { outfitFittingMap: sanitizeOutfitFittingMap(r.outfitFittingMap) }
          : {}),
        ...(r.customOutfitFitMap && typeof r.customOutfitFitMap === 'object'
          ? { customOutfitFitMap: sanitizeCustomClothingFitMap(r.customOutfitFitMap) }
          : {}),
        clothingRecord,
        bodyProfile,
        bodyScale: sanitizeBodyScale(bodyRaw),
        externalConfig: glbRecord ? extCfg : { ...DEFAULT_EXTERNAL_HAIR_CONFIG },
        glbRecord,
        thumbnail,
        motionMode: validMotions.has(r.motionMode as MotionTestMode)
          ? (r.motionMode as MotionTestMode)
          : 'idle',
        camera: {
          pos:
            Array.isArray(camRaw.pos) && camRaw.pos.length === 3
              ? [Number(camRaw.pos[0]), Number(camRaw.pos[1]), Number(camRaw.pos[2])]
              : [...BUNDLED_CAMERA_SESSION.pos],
          target:
            Array.isArray(camRaw.target) && camRaw.target.length === 3
              ? [Number(camRaw.target[0]), Number(camRaw.target[1]), Number(camRaw.target[2])]
              : [...BUNDLED_CAMERA_SESSION.target],
          activeView: camRaw.activeView ?? BUNDLED_CAMERA_SESSION.activeView,
        },
      };
    })
  );

  const validList = results.filter((item): item is PermanentSourceCharacterBundle => item !== null);
  const standardLumiOverride = validList.find((c) => c.id === STANDARD_MAIN_PRESET_ID) ?? null;
  const characters = validList.filter((c) => c.id !== STANDARD_MAIN_PRESET_ID);
  return {
    characters,
    standardLumiOverride,
    filePersistenceSupported,
    deletedCharacterIds: Array.from(deletedSet),
  };
}

