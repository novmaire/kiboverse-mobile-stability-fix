import { type MotionTestMode } from './engine';
import { type HeadConfig, sanitizeHeadConfig } from './headEngine';
import {
  type AccessoryConfig,
  sanitizeAccessoryConfig,
} from './accessoriesEngine';
import {
  type ExternalHairConfig,
  DEFAULT_EXTERNAL_HAIR_CONFIG,
  sanitizeExternalHairConfig,
} from './gltfHairLoader';
import {
  type ExternalAccessoryConfig,
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
  sanitizeExternalAccessoryConfig,
} from './gltfAccessoryLoader';
import { isValidGltfOrGlbBuffer } from './gltfAssetUtils';
import {
  type ExpressionKey,
  type EyeCustomConfig,
  type FaceStyleId,
  EXPRESSION_PRESETS,
  sanitizeEyeCustomConfig,
  sanitizeFaceStyle,
} from './faceEngine';
import {
  type OutfitFittingConfig,
  DEFAULT_OUTFIT_FITTING,
  sanitizeOutfitFitting,
  sanitizeOutfitFittingMap,
} from './clothingEngine';
import {
  type CustomClothingFitConfig,
  sanitizeCustomClothingFitMap,
} from './gltfClothingLoader';
import {
  type BodyProfileId,
  type CharacterTypeId,
  DEFAULT_BODY_PROFILE,
  DEFAULT_CHARACTER_TYPE,
  inferCharacterType,
  sanitizeBodyProfile,
  sanitizeBodyScale,
} from './bodyProfile';
import {
  type StoredGlbHairRecord,
  SESSION_STORE_NAME,
  cleanGlbDisplayName,
  getCachedHairDbSync,
  getSharedHairDb,
  resetSharedHairDbCache,
} from './externalHairStorage';
import {
  BUNDLED_CAMERA_SESSION,
  BUNDLED_PERMANENT_CHARACTER,
  LEGACY_BUNDLED_HAIR_ID,
  STANDARD_MAIN_PRESET_ID,
  STANDARD_MAIN_PRESET_NAME,
  STANDARD_PRESET_SCHEMA_VERSION,
  getDeletedCharacterIdsSync,
  sanitizeLockedSnapshot,
} from './permanentCharacter';

export { sanitizeLockedSnapshot };
import type {
  CharacterLockedSnapshot,
  CharacterPreset,
  CustomizerTab,
} from '../components/HairCustomizerPanel';

export type StudioViewKey =
  | 'depan'
  | 'samping_kiri'
  | 'belakang'
  | 'samping_kanan'
  | 'closeup_wajah'
  | 'closeup_outfit';

export interface CameraSessionState {
  pos: [number, number, number];
  target: [number, number, number];
  activeView: StudioViewKey | null;
}

export interface StudioSessionSnapshot {
  version: 3;
  sourceSchemaVersion?: number;
  updatedAt: number;
  head: HeadConfig;
  accessories: AccessoryConfig;
  externalAccessoryConfig?: ExternalAccessoryConfig;
  faceStyle: FaceStyleId;
  eyeConfig: EyeCustomConfig;
  gaze: { x: number; y: number };
  autoBlink: boolean;
  expression: ExpressionKey;
  expressionIntensity?: number;
  externalConfig: ExternalHairConfig;
  skinColor: string;
  outfitStyle: string;
  outfitFitting?: OutfitFittingConfig;
  outfitFittingMap?: Record<string, OutfitFittingConfig>;
  customOutfitFitMap?: Record<string, CustomClothingFitConfig>;
  bodyProfile?: BodyProfileId;
  characterType?: CharacterTypeId;
  bodyScale: { x: number; y: number; z: number };
  motionMode: MotionTestMode;
  outlineOn: boolean;
  showReference: boolean;
  dockCollapsed: boolean;
  hairPanelOpen: boolean;
  customizerTab: CustomizerTab;
  editingImportedId: string | null;
  activePresetId: string | null;
  camera: CameraSessionState;
}

export const SESSION_LOCAL_STORAGE_KEY = 'lumi_studio_last_session_v3';
export const DEFAULT_EXTERNAL_LOCAL_KEY = 'lumi_studio_default_external_v1';
export const STANDARD_MAIN_PRESET_LOCAL_KEY = 'lumi_studio_standard_main_v1';
export const LEGACY_ACTIVE_STORAGE_KEY = 'lumi_character_active_v2';
export const MIGRATION_BACKUP_LOCAL_KEY = 'lumi_studio_male_backup_v1';
const SESSION_RECORD_ID = 'last_session';
const PRESETS_RECORD_ID = 'custom_presets_v3';
const STANDARD_MAIN_PRESET_RECORD_ID = 'preset_lumi_standar_utama_v1';
const DEFAULT_EXTERNAL_RECORD_ID = 'default_external_character';
const MIGRATION_BACKUP_RECORD_ID = 'migration_male_backup_v1';

export interface DefaultExternalProfile {
  updatedAt: number;
  snapshot: StudioSessionSnapshot;
  glbRecord: StoredGlbHairRecord | null;
}

const VALID_EXPRESSIONS = new Set<string>(EXPRESSION_PRESETS.map((e) => e.key));
const VALID_MOTION_MODES = new Set<MotionTestMode>(['idle', 'turn_head', 'walk', 'run', 'jump']);
const VALID_TABS = new Set<CustomizerTab>([
  'face',
  'head',
  'hair',
  'clothing',
  'accessories',
  'presets',
]);
const VALID_VIEWS = new Set<StudioViewKey>([
  'depan',
  'samping_kiri',
  'belakang',
  'samping_kanan',
  'closeup_wajah',
  'closeup_outfit',
]);

export const DEFAULT_CAMERA_SESSION: CameraSessionState = {
  pos: [...BUNDLED_CAMERA_SESSION.pos],
  target: [...BUNDLED_CAMERA_SESSION.target],
  activeView: BUNDLED_CAMERA_SESSION.activeView,
};

export function createDefaultStudioSession(): StudioSessionSnapshot {
  return {
    version: 3,
    sourceSchemaVersion: STANDARD_PRESET_SCHEMA_VERSION,
    updatedAt: 0,
    head: { ...BUNDLED_PERMANENT_CHARACTER.head },
    accessories: { ...BUNDLED_PERMANENT_CHARACTER.accessories },
    externalAccessoryConfig: { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG },
    faceStyle: BUNDLED_PERMANENT_CHARACTER.faceStyle,
    eyeConfig: { ...BUNDLED_PERMANENT_CHARACTER.eyeConfig },
    gaze: { ...BUNDLED_PERMANENT_CHARACTER.gaze },
    autoBlink: BUNDLED_PERMANENT_CHARACTER.autoBlink,
    expression: BUNDLED_PERMANENT_CHARACTER.expression,
    expressionIntensity: 1,
    externalConfig: { ...BUNDLED_PERMANENT_CHARACTER.externalConfig },
    skinColor: BUNDLED_PERMANENT_CHARACTER.skinColor,
    outfitStyle: BUNDLED_PERMANENT_CHARACTER.outfitStyle,
    outfitFitting: { ...BUNDLED_PERMANENT_CHARACTER.outfitFitting },
    outfitFittingMap: {},
    customOutfitFitMap: {},
    bodyProfile: DEFAULT_BODY_PROFILE,
    characterType: DEFAULT_CHARACTER_TYPE,
    bodyScale: { ...BUNDLED_PERMANENT_CHARACTER.bodyScale },
    motionMode: BUNDLED_PERMANENT_CHARACTER.motionMode,
    outlineOn: BUNDLED_PERMANENT_CHARACTER.outlineOn,
    showReference: BUNDLED_PERMANENT_CHARACTER.showReference,
    dockCollapsed: false,
    hairPanelOpen: false,
    customizerTab: 'face',
    editingImportedId: null,
    activePresetId: STANDARD_MAIN_PRESET_ID,
    camera: {
      pos: [...BUNDLED_PERMANENT_CHARACTER.camera.pos],
      target: [...BUNDLED_PERMANENT_CHARACTER.camera.target],
      activeView: BUNDLED_PERMANENT_CHARACTER.camera.activeView,
    },
  };
}

function sanitizeVec3Tuple(
  val: unknown,
  fallback: [number, number, number]
): [number, number, number] {
  if (
    Array.isArray(val) &&
    val.length === 3 &&
    val.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    return [val[0], val[1], val[2]];
  }
  return [...fallback];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function sanitizeSessionSnapshot(raw: unknown): StudioSessionSnapshot {
  const def = createDefaultStudioSession();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Partial<StudioSessionSnapshot> & {
    activeExternalHairId?: unknown;
  };

  const extRaw: Partial<ExternalHairConfig> =
    r.externalConfig && typeof r.externalConfig === 'object'
      ? { ...r.externalConfig }
      : {};
  if (
    !extRaw.activeId &&
    typeof r.activeExternalHairId === 'string' &&
    r.activeExternalHairId.length > 0
  ) {
    extRaw.activeId = r.activeExternalHairId;
    extRaw.enabled = true;
  }

  const camRaw: Partial<CameraSessionState> =
    r.camera && typeof r.camera === 'object' ? r.camera : {};

  const gazeRaw = r.gaze && typeof r.gaze === 'object' ? r.gaze : { x: 0, y: 0 };
  const bodyRaw =
    r.bodyScale && typeof r.bodyScale === 'object' ? r.bodyScale : { x: 1, y: 1, z: 1 };

  const activeViewRaw = camRaw.activeView;
  const activeView: StudioViewKey | null =
    activeViewRaw === null
      ? null
      : typeof activeViewRaw === 'string' && VALID_VIEWS.has(activeViewRaw as StudioViewKey)
      ? (activeViewRaw as StudioViewKey)
      : def.camera.activeView;

  return {
    version: 3,
    ...(typeof r.sourceSchemaVersion === 'number' && Number.isFinite(r.sourceSchemaVersion)
      ? { sourceSchemaVersion: r.sourceSchemaVersion }
      : {}),
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : 0,
    head: sanitizeHeadConfig(r.head),
    accessories: sanitizeAccessoryConfig(r.accessories),
    externalAccessoryConfig: sanitizeExternalAccessoryConfig(r.externalAccessoryConfig),
    faceStyle: sanitizeFaceStyle(r.faceStyle),
    eyeConfig: sanitizeEyeCustomConfig(r.eyeConfig),
    gaze: {
      x: clamp(typeof gazeRaw.x === 'number' && Number.isFinite(gazeRaw.x) ? gazeRaw.x : 0, -1, 1),
      y: clamp(typeof gazeRaw.y === 'number' && Number.isFinite(gazeRaw.y) ? gazeRaw.y : 0, -1, 1),
    },
    autoBlink: typeof r.autoBlink === 'boolean' ? r.autoBlink : true,
    expression:
      typeof r.expression === 'string' && VALID_EXPRESSIONS.has(r.expression)
        ? (r.expression as ExpressionKey)
        : 'netral',
    expressionIntensity: clamp(
      typeof r.expressionIntensity === 'number' && Number.isFinite(r.expressionIntensity)
        ? r.expressionIntensity
        : 1,
      0,
      1
    ),
    externalConfig: sanitizeExternalHairConfig(extRaw),
    skinColor:
      typeof r.skinColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.skinColor)
        ? r.skinColor
        : def.skinColor,
    outfitStyle:
      typeof r.outfitStyle === 'string' && r.outfitStyle.length > 0
        ? r.outfitStyle
        : def.outfitStyle,
    outfitFitting: sanitizeOutfitFitting(r.outfitFitting),
    outfitFittingMap: sanitizeOutfitFittingMap(r.outfitFittingMap),
    customOutfitFitMap: sanitizeCustomClothingFitMap(r.customOutfitFitMap),
    bodyProfile: sanitizeBodyProfile(r.bodyProfile),
    characterType: inferCharacterType(r.characterType, sanitizeBodyProfile(r.bodyProfile)),
    bodyScale: sanitizeBodyScale(bodyRaw),
    motionMode:
      typeof r.motionMode === 'string' && VALID_MOTION_MODES.has(r.motionMode as MotionTestMode)
        ? (r.motionMode as MotionTestMode)
        : 'idle',
    outlineOn: Boolean(r.outlineOn),
    showReference: Boolean(r.showReference),
    dockCollapsed: Boolean(r.dockCollapsed),
    hairPanelOpen: Boolean(r.hairPanelOpen),
    customizerTab:
      typeof r.customizerTab === 'string' && VALID_TABS.has(r.customizerTab as CustomizerTab)
        ? (r.customizerTab as CustomizerTab)
        : 'face',
    editingImportedId:
      typeof r.editingImportedId === 'string' && r.editingImportedId.length > 0
        ? r.editingImportedId
        : null,
    activePresetId:
      typeof r.activePresetId === 'string' && r.activePresetId.length > 0
        ? r.activePresetId
        : null,
    camera: {
      pos: sanitizeVec3Tuple(camRaw.pos, DEFAULT_CAMERA_SESSION.pos),
      target: sanitizeVec3Tuple(camRaw.target, DEFAULT_CAMERA_SESSION.target),
      activeView,
    },
  };
}

export function saveStudioSessionToLocalSync(snapshot: StudioSessionSnapshot): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(SESSION_LOCAL_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

function hasRawBodyProfile(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const bp = (raw as { bodyProfile?: unknown }).bodyProfile;
  return bp === 'lumi_default' || bp === 'male_r15_blocky';
}

interface SessionCandidateResult {
  snapshot: StudioSessionSnapshot;
  hasExplicitBodyProfile: boolean;
}

function readLocalSessionCandidate(): SessionCandidateResult | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const rawV3 = window.localStorage.getItem(SESSION_LOCAL_STORAGE_KEY);
    if (rawV3) {
      const parsed = JSON.parse(rawV3);
      return {
        snapshot: sanitizeSessionSnapshot(parsed),
        hasExplicitBodyProfile: hasRawBodyProfile(parsed),
      };
    }
    const rawLegacy = window.localStorage.getItem(LEGACY_ACTIVE_STORAGE_KEY);
    if (rawLegacy) {
      const parsed = JSON.parse(rawLegacy);
      return {
        snapshot: sanitizeSessionSnapshot(parsed),
        hasExplicitBodyProfile: hasRawBodyProfile(parsed),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function getSessionOnDb(db: IDBDatabase): Promise<SessionCandidateResult | null> {
  return new Promise<SessionCandidateResult | null>((resolve, reject) => {
    const tx = db.transaction(SESSION_STORE_NAME, 'readonly');
    const store = tx.objectStore(SESSION_STORE_NAME);
    const req = store.get(SESSION_RECORD_ID);
    req.onsuccess = () => {
      const res = req.result as { id: string; data?: unknown } | undefined;
      resolve(
        res?.data
          ? {
              snapshot: sanitizeSessionSnapshot(res.data),
              hasExplicitBodyProfile: hasRawBodyProfile(res.data),
            }
          : null
      );
    };
    req.onerror = () => reject(req.error ?? new Error('Gagal membaca sesi dari IndexedDB.'));
    tx.onabort = () => reject(tx.error ?? new Error('Pembacaan sesi dibatalkan.'));
  });
}

async function readIdbSessionCandidate(): Promise<SessionCandidateResult | null> {
  try {
    const db = await getSharedHairDb();
    return await getSessionOnDb(db);
  } catch {
    try {
      resetSharedHairDbCache();
      const db = await getSharedHairDb();
      return await getSessionOnDb(db);
    } catch {
      return null;
    }
  }
}

function putSessionOnDb(db: IDBDatabase, snapshot: StudioSessionSnapshot): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SESSION_STORE_NAME, 'readwrite');
    const store = tx.objectStore(SESSION_STORE_NAME);
    store.put({ id: SESSION_RECORD_ID, data: snapshot });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan sesi ke IndexedDB.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaksi penyimpanan sesi dibatalkan.'));
  });
}

let lastWrittenTimestamp = 0;

export async function saveStudioSessionToIdb(snapshot: StudioSessionSnapshot): Promise<void> {
  const safeSnap: StudioSessionSnapshot = {
    ...snapshot,
    updatedAt: Math.max(snapshot.updatedAt, lastWrittenTimestamp + 1),
  };
  lastWrittenTimestamp = safeSnap.updatedAt;
  try {
    const db = await getSharedHairDb();
    await putSessionOnDb(db, safeSnap);
  } catch {
    resetSharedHairDbCache();
    const db = await getSharedHairDb();
    await putSessionOnDb(db, safeSnap);
  }
}

/**
 * Synchronously queues an IndexedDB write using the cached DB connection so
 * pagehide/beforeunload/visibilitychange flushes commit reliably before teardown.
 */
export function flushStudioSessionToIdbSync(snapshot: StudioSessionSnapshot): Promise<void> {
  const safeSnap: StudioSessionSnapshot = {
    ...snapshot,
    updatedAt: Math.max(snapshot.updatedAt, lastWrittenTimestamp + 1),
  };
  lastWrittenTimestamp = safeSnap.updatedAt;

  const db = getCachedHairDbSync();
  if (db) {
    try {
      return putSessionOnDb(db, safeSnap).catch(() => saveStudioSessionToIdb(safeSnap));
    } catch {
      resetSharedHairDbCache();
    }
  }
  return saveStudioSessionToIdb(safeSnap);
}

function sanitizePresetRecord(raw: unknown, forceLockedStandard = false): CharacterPreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<CharacterPreset>;
  if (!forceLockedStandard && (typeof p.id !== 'string' || !p.id || p.id === STANDARD_MAIN_PRESET_ID)) {
    return null;
  }

  const gazeRaw = p.gaze && typeof p.gaze === 'object' ? p.gaze : null;
  const bodyRaw = p.bodyScale && typeof p.bodyScale === 'object' ? p.bodyScale : null;
  const extCfg = p.externalConfig ? sanitizeExternalHairConfig(p.externalConfig) : undefined;
  const extAccCfg = p.externalAccessoryConfig
    ? sanitizeExternalAccessoryConfig(p.externalAccessoryConfig)
    : undefined;
  const glbRec = normalizeDefaultGlbRecord(p.glbRecord);
  const camRaw = p.camera && typeof p.camera === 'object' ? p.camera : null;

  const activeViewRaw = camRaw?.activeView;
  const sanitizedView: StudioViewKey | null =
    activeViewRaw === null
      ? null
      : typeof activeViewRaw === 'string' && VALID_VIEWS.has(activeViewRaw as StudioViewKey)
      ? (activeViewRaw as StudioViewKey)
      : DEFAULT_CAMERA_SESSION.activeView;

  const resolvedBodyProfile = sanitizeBodyProfile(p.bodyProfile);
  const resolvedCharacterType = inferCharacterType(p.characterType, resolvedBodyProfile);
  const lastLockedSnapshot = sanitizeLockedSnapshot(p.lastLockedSnapshot);

  return {
    id: forceLockedStandard ? STANDARD_MAIN_PRESET_ID : String(p.id),
    name: forceLockedStandard
      ? typeof p.name === 'string' && p.name.trim()
        ? p.name.trim()
        : STANDARD_MAIN_PRESET_NAME
      : String(p.name || 'Karakter'),
    characterType: resolvedCharacterType,
    ...(forceLockedStandard
      ? {
          locked: typeof p.locked === 'boolean' ? p.locked : true,
          isPermanentSource: typeof p.isPermanentSource === 'boolean' ? p.isPermanentSource : false,
        }
      : {
          locked: typeof p.locked === 'boolean' ? p.locked : false,
        }),
    ...(typeof p.lockedVersion === 'number' && Number.isFinite(p.lockedVersion)
      ? { lockedVersion: p.lockedVersion }
      : {}),
    ...(typeof p.storageVersion === 'number' && Number.isFinite(p.storageVersion)
      ? { storageVersion: p.storageVersion }
      : {}),
    ...(lastLockedSnapshot ? { lastLockedSnapshot } : {}),
    ...(typeof p.glbAssetUrl === 'string' && p.glbAssetUrl && !p.glbAssetUrl.startsWith('blob:')
      ? { glbAssetUrl: p.glbAssetUrl }
      : {}),
    ...(typeof p.clothingGlbAssetUrl === 'string' &&
    p.clothingGlbAssetUrl &&
    !p.clothingGlbAssetUrl.startsWith('blob:')
      ? { clothingGlbAssetUrl: p.clothingGlbAssetUrl }
      : {}),
    ...(typeof p.accessoryGlbAssetUrl === 'string' &&
    p.accessoryGlbAssetUrl &&
    !p.accessoryGlbAssetUrl.startsWith('blob:')
      ? { accessoryGlbAssetUrl: p.accessoryGlbAssetUrl }
      : {}),
    ...(!forceLockedStandard && typeof p.isPermanentSource === 'boolean'
      ? { isPermanentSource: p.isPermanentSource }
      : {}),
    ...(typeof p.thumbnail === 'string' && p.thumbnail.startsWith('data:image/')
      ? { thumbnail: p.thumbnail }
      : {}),
    ...(typeof p.createdAt === 'number' && Number.isFinite(p.createdAt)
      ? { createdAt: p.createdAt }
      : {}),
    ...(typeof p.schemaVersion === 'number' ? { schemaVersion: p.schemaVersion } : {}),
    updatedAt: typeof p.updatedAt === 'number' && Number.isFinite(p.updatedAt) ? p.updatedAt : Date.now(),
    head: sanitizeHeadConfig(p.head),
    accessories: sanitizeAccessoryConfig(p.accessories),
    ...(extAccCfg ? { externalAccessoryConfig: extAccCfg } : {}),
    faceStyle: sanitizeFaceStyle(p.faceStyle),
    eyeConfig: sanitizeEyeCustomConfig(p.eyeConfig),
    ...(gazeRaw
      ? {
          gaze: {
            x: clamp(typeof gazeRaw.x === 'number' && Number.isFinite(gazeRaw.x) ? gazeRaw.x : 0, -1, 1),
            y: clamp(typeof gazeRaw.y === 'number' && Number.isFinite(gazeRaw.y) ? gazeRaw.y : 0, -1, 1),
          },
        }
      : {}),
    ...(typeof p.autoBlink === 'boolean' ? { autoBlink: p.autoBlink } : {}),
    ...(typeof p.expression === 'string' && VALID_EXPRESSIONS.has(p.expression)
      ? { expression: p.expression as ExpressionKey }
      : {}),
    ...(typeof p.skinColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.skinColor)
      ? { skinColor: p.skinColor }
      : {}),
    ...(typeof p.outfitStyle === 'string' && p.outfitStyle.length > 0
      ? { outfitStyle: p.outfitStyle }
      : {}),
    ...(p.outfitFitting ? { outfitFitting: sanitizeOutfitFitting(p.outfitFitting) } : {}),
    ...(p.outfitFittingMap && typeof p.outfitFittingMap === 'object'
      ? { outfitFittingMap: sanitizeOutfitFittingMap(p.outfitFittingMap) }
      : {}),
    ...(p.customOutfitFitMap && typeof p.customOutfitFitMap === 'object'
      ? { customOutfitFitMap: sanitizeCustomClothingFitMap(p.customOutfitFitMap) }
      : {}),
    ...(p.bodyProfile ? { bodyProfile: resolvedBodyProfile } : {}),
    ...(bodyRaw
      ? {
          bodyScale: sanitizeBodyScale(bodyRaw),
        }
      : {}),
    ...(extCfg ? { externalConfig: extCfg } : {}),
    ...(glbRec ? { glbRecord: glbRec } : {}),
    ...(typeof p.motionMode === 'string' && VALID_MOTION_MODES.has(p.motionMode as MotionTestMode)
      ? { motionMode: p.motionMode as MotionTestMode }
      : {}),
    ...(typeof p.outlineOn === 'boolean' ? { outlineOn: p.outlineOn } : {}),
    ...(typeof p.showReference === 'boolean' ? { showReference: p.showReference } : {}),
    ...(camRaw
      ? {
          camera: {
            pos: sanitizeVec3Tuple(camRaw.pos, DEFAULT_CAMERA_SESSION.pos),
            target: sanitizeVec3Tuple(camRaw.target, DEFAULT_CAMERA_SESSION.target),
            activeView: sanitizedView,
          },
        }
      : {}),
  };
}

function sanitizeCustomPresetsList(raw: unknown): CharacterPreset[] {
  if (!Array.isArray(raw)) return [];
  const deletedIds = getDeletedCharacterIdsSync();
  const out: CharacterPreset[] = [];
  for (const item of raw) {
    const clean = sanitizePresetRecord(item, false);
    if (clean && !deletedIds.has(clean.id)) out.push(clean);
  }
  return out;
}

export async function loadStandardMainPresetFromStorage(): Promise<CharacterPreset | null> {
  let localCandidate: CharacterPreset | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STANDARD_MAIN_PRESET_LOCAL_KEY);
      if (raw) {
        localCandidate = sanitizePresetRecord(JSON.parse(raw), true);
      }
    }
  } catch {
    localCandidate = null;
  }

  const readFromDb = (db: IDBDatabase) =>
    new Promise<CharacterPreset | null>((resolve) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readonly');
      const req = tx.objectStore(SESSION_STORE_NAME).get(STANDARD_MAIN_PRESET_RECORD_ID);
      req.onsuccess = () => {
        const res = req.result as { id: string; data?: unknown } | undefined;
        resolve(res?.data ? sanitizePresetRecord(res.data, true) : null);
      };
      req.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    });

  try {
    const db = await getSharedHairDb();
    const idbRes = await readFromDb(db);
    return idbRes ?? localCandidate;
  } catch {
    try {
      resetSharedHairDbCache();
      const db = await getSharedHairDb();
      const idbRes = await readFromDb(db);
      return idbRes ?? localCandidate;
    } catch {
      return localCandidate;
    }
  }
}

export async function saveStandardMainPresetToStorage(preset: CharacterPreset): Promise<void> {
  const clean = sanitizePresetRecord(preset, true);
  if (!clean) return;
  const payload: CharacterPreset = {
    ...clean,
    glbRecord: preset.glbRecord
      ? {
          ...preset.glbRecord,
          buffer: preset.glbRecord.buffer.slice(0),
          config: sanitizeExternalHairConfig({
            ...preset.glbRecord.config,
            enabled: true,
            activeId: preset.glbRecord.id,
            fileName: preset.glbRecord.fileName,
          }),
        }
      : null,
  };

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const { glbRecord: _omitBinary, ...metaOnly } = payload;
      window.localStorage.setItem(STANDARD_MAIN_PRESET_LOCAL_KEY, JSON.stringify(metaOnly));
    }
  } catch {
    // ignore localStorage quota errors
  }

  const writeToDb = (db: IDBDatabase) =>
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readwrite');
      tx.objectStore(SESSION_STORE_NAME).put({
        id: STANDARD_MAIN_PRESET_RECORD_ID,
        data: payload,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Gagal menyimpan Preset Lumi - Standar Utama.'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('Penyimpanan Preset Lumi - Standar Utama dibatalkan.'));
    });

  try {
    const db = await getSharedHairDb();
    await writeToDb(db);
  } catch {
    resetSharedHairDbCache();
    const db = await getSharedHairDb();
    await writeToDb(db);
  }
}

export async function loadCustomPresetsFromIdb(): Promise<CharacterPreset[]> {
  try {
    const db = await getSharedHairDb();
    return await new Promise<CharacterPreset[]>((resolve) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readonly');
      const store = tx.objectStore(SESSION_STORE_NAME);
      const req = store.get(PRESETS_RECORD_ID);
      req.onsuccess = () => {
        const res = req.result as { id: string; data?: unknown } | undefined;
        resolve(res?.data ? sanitizeCustomPresetsList(res.data) : []);
      };
      req.onerror = () => resolve([]);
      tx.onabort = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveCustomPresetsToIdb(customPresets: CharacterPreset[]): Promise<void> {
  const clean = sanitizeCustomPresetsList(customPresets);
  const putPresets = (db: IDBDatabase) =>
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readwrite');
      tx.objectStore(SESSION_STORE_NAME).put({ id: PRESETS_RECORD_ID, data: clean });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan preset ke IndexedDB.'));
      tx.onabort = () => reject(tx.error ?? new Error('Penyimpanan preset dibatalkan.'));
    });

  try {
    const db = await getSharedHairDb();
    await putPresets(db);
  } catch {
    resetSharedHairDbCache();
    const db = await getSharedHairDb();
    await putPresets(db);
  }
}

function purgeLegacyBundledHairFromSnapshot(snap: StudioSessionSnapshot): StudioSessionSnapshot {
  if (
    snap.externalConfig.activeId === LEGACY_BUNDLED_HAIR_ID ||
    snap.editingImportedId === LEGACY_BUNDLED_HAIR_ID
  ) {
    return {
      ...snap,
      externalConfig:
        snap.externalConfig.activeId === LEGACY_BUNDLED_HAIR_ID
          ? { ...DEFAULT_EXTERNAL_HAIR_CONFIG }
          : snap.externalConfig,
      editingImportedId:
        snap.editingImportedId === LEGACY_BUNDLED_HAIR_ID ? null : snap.editingImportedId,
      accessories:
        snap.externalConfig.activeId === LEGACY_BUNDLED_HAIR_ID
          ? BUNDLED_PERMANENT_CHARACTER.accessories
          : snap.accessories,
    };
  }
  return snap;
}

/**
 * Loads the most recent persisted studio session across IndexedDB and localStorage
 * before the 3D scene mounts so default values never overwrite user progress.
 */
export async function loadLastStudioSession(): Promise<{
  snapshot: StudioSessionSnapshot;
  hasPersistedSession: boolean;
  hasExplicitBodyProfile: boolean;
}> {
  const [idbCand, localCand] = await Promise.all([
    readIdbSessionCandidate(),
    Promise.resolve(readLocalSessionCandidate()),
  ]);

  if (idbCand && localCand) {
    const pick =
      idbCand.snapshot.updatedAt >= localCand.snapshot.updatedAt ? idbCand : localCand;
    const chosen = purgeLegacyBundledHairFromSnapshot(pick.snapshot);
    lastWrittenTimestamp = Math.max(lastWrittenTimestamp, chosen.updatedAt);
    return {
      snapshot: chosen,
      hasPersistedSession: true,
      hasExplicitBodyProfile: pick.hasExplicitBodyProfile,
    };
  }
  if (idbCand) {
    const chosen = purgeLegacyBundledHairFromSnapshot(idbCand.snapshot);
    lastWrittenTimestamp = Math.max(lastWrittenTimestamp, chosen.updatedAt);
    return {
      snapshot: chosen,
      hasPersistedSession: true,
      hasExplicitBodyProfile: idbCand.hasExplicitBodyProfile,
    };
  }
  if (localCand) {
    const chosen = purgeLegacyBundledHairFromSnapshot(localCand.snapshot);
    lastWrittenTimestamp = Math.max(lastWrittenTimestamp, chosen.updatedAt);
    return {
      snapshot: chosen,
      hasPersistedSession: true,
      hasExplicitBodyProfile: localCand.hasExplicitBodyProfile,
    };
  }
  return {
    snapshot: createDefaultStudioSession(),
    hasPersistedSession: false,
    hasExplicitBodyProfile: false,
  };
}

function normalizeDefaultGlbRecord(raw: unknown): StoredGlbHairRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<StoredGlbHairRecord>;
  if (typeof r.id !== 'string' || !r.id) return null;
  let buf: ArrayBuffer | null = null;
  const rawBuf: unknown = r.buffer;
  if (rawBuf instanceof ArrayBuffer) {
    buf = rawBuf;
  } else if (ArrayBuffer.isView(rawBuf)) {
    const v = new Uint8Array(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength);
    buf = v.slice().buffer;
  }
  const fileName = typeof r.fileName === 'string' && r.fileName ? r.fileName : 'hair.glb';
  if (!buf || !isValidGltfOrGlbBuffer(buf, fileName)) return null;
  return {
    id: r.id,
    name: typeof r.name === 'string' && r.name ? r.name : cleanGlbDisplayName(fileName),
    fileName,
    mimeType: typeof r.mimeType === 'string' && r.mimeType ? r.mimeType : 'model/gltf-binary',
    buffer: buf,
    config: sanitizeExternalHairConfig({
      ...DEFAULT_EXTERNAL_HAIR_CONFIG,
      ...r.config,
      activeId: r.id,
      fileName,
    }),
    thumbnail: typeof r.thumbnail === 'string' ? r.thumbnail : '',
    createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : 0,
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : 0,
    isPermanentSource: Boolean(r.isPermanentSource),
    ...(typeof r.assetUrl === 'string' && !r.assetUrl.startsWith('blob:')
      ? { assetUrl: r.assetUrl }
      : {}),
  };
}

export async function saveDefaultExternalProfile(profile: DefaultExternalProfile): Promise<void> {
  const cleanSnapshot = sanitizeSessionSnapshot({
    ...profile.snapshot,
    updatedAt: profile.updatedAt,
  });
  const cleanGlb = profile.glbRecord
    ? {
        ...profile.glbRecord,
        buffer: profile.glbRecord.buffer.slice(0),
        config: sanitizeExternalHairConfig({
          ...profile.glbRecord.config,
          enabled: true,
          activeId: profile.glbRecord.id,
          fileName: profile.glbRecord.fileName,
        }),
      }
    : null;

  const idbPayload: DefaultExternalProfile = {
    updatedAt: profile.updatedAt,
    snapshot: cleanSnapshot,
    glbRecord: cleanGlb,
  };

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        DEFAULT_EXTERNAL_LOCAL_KEY,
        JSON.stringify({
          updatedAt: profile.updatedAt,
          snapshot: cleanSnapshot,
        })
      );
    }
  } catch {
    // ignore localStorage quota error
  }

  const writeToDb = (db: IDBDatabase) =>
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readwrite');
      tx.objectStore(SESSION_STORE_NAME).put({
        id: DEFAULT_EXTERNAL_RECORD_ID,
        data: idbPayload,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Gagal menyimpan Default Eksternal ke IndexedDB.'));
      tx.onabort = () =>
        reject(tx.error ?? new Error('Penyimpanan Default Eksternal dibatalkan.'));
    });

  try {
    const db = await getSharedHairDb();
    await writeToDb(db);
  } catch {
    resetSharedHairDbCache();
    const db = await getSharedHairDb();
    await writeToDb(db);
  }
}

export async function loadDefaultExternalProfile(): Promise<DefaultExternalProfile | null> {
  let localCandidate: { updatedAt: number; snapshot: StudioSessionSnapshot } | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DEFAULT_EXTERNAL_LOCAL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { updatedAt?: number; snapshot?: unknown };
        if (parsed?.snapshot) {
          localCandidate = {
            updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
            snapshot: sanitizeSessionSnapshot(parsed.snapshot),
          };
        }
      }
    }
  } catch {
    localCandidate = null;
  }

  let idbCandidate: DefaultExternalProfile | null = null;
  const readFromDb = (db: IDBDatabase) =>
    new Promise<DefaultExternalProfile | null>((resolve, reject) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readonly');
      const req = tx.objectStore(SESSION_STORE_NAME).get(DEFAULT_EXTERNAL_RECORD_ID);
      req.onsuccess = () => {
        const res = req.result as { id: string; data?: unknown } | undefined;
        const d = res?.data as Partial<DefaultExternalProfile> | undefined;
        if (!d?.snapshot) {
          resolve(null);
          return;
        }
        resolve({
          updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0,
          snapshot: sanitizeSessionSnapshot(d.snapshot),
          glbRecord: normalizeDefaultGlbRecord(d.glbRecord),
        });
      };
      req.onerror = () => reject(req.error ?? new Error('Gagal membaca Default Eksternal.'));
      tx.onabort = () => reject(tx.error ?? new Error('Pembacaan Default Eksternal dibatalkan.'));
    });

  try {
    const db = await getSharedHairDb();
    idbCandidate = await readFromDb(db);
  } catch {
    try {
      resetSharedHairDbCache();
      const db = await getSharedHairDb();
      idbCandidate = await readFromDb(db);
    } catch {
      idbCandidate = null;
    }
  }

  if (idbCandidate && localCandidate) {
    return idbCandidate.updatedAt >= localCandidate.updatedAt
      ? idbCandidate
      : {
          updatedAt: localCandidate.updatedAt,
          snapshot: localCandidate.snapshot,
          glbRecord: idbCandidate.glbRecord,
        };
  }
  if (idbCandidate) return idbCandidate;
  if (localCandidate) {
    return {
      updatedAt: localCandidate.updatedAt,
      snapshot: localCandidate.snapshot,
      glbRecord: null,
    };
  }
  return null;
}

export async function deleteDefaultExternalProfile(): Promise<void> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(DEFAULT_EXTERNAL_LOCAL_KEY);
    }
  } catch {
    // ignore
  }

  const removeFromDb = (db: IDBDatabase) =>
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readwrite');
      tx.objectStore(SESSION_STORE_NAME).delete(DEFAULT_EXTERNAL_RECORD_ID);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menghapus Default Eksternal.'));
      tx.onabort = () => reject(tx.error ?? new Error('Penghapusan Default Eksternal dibatalkan.'));
    });

  try {
    const db = await getSharedHairDb();
    await removeFromDb(db);
  } catch {
    resetSharedHairDbCache();
    const db = await getSharedHairDb();
    await removeFromDb(db);
  }
}

export interface MigrationCharacterBackupPayload {
  backedUpAt: number;
  sessionSnapshot: StudioSessionSnapshot | null;
  pollutedStandardPreset: CharacterPreset | null;
  glbRecord: StoredGlbHairRecord | null;
}

export async function saveMigrationBackupIfNeeded(
  payload: Omit<MigrationCharacterBackupPayload, 'backedUpAt'>
): Promise<void> {
  const full: MigrationCharacterBackupPayload = {
    backedUpAt: Date.now(),
    sessionSnapshot: payload.sessionSnapshot,
    pollutedStandardPreset: payload.pollutedStandardPreset,
    glbRecord: payload.glbRecord
      ? {
          ...payload.glbRecord,
          buffer: payload.glbRecord.buffer.slice(0),
        }
      : null,
  };

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = window.localStorage.getItem(MIGRATION_BACKUP_LOCAL_KEY);
      if (!existing) {
        const { glbRecord: _omitBin, ...metaOnly } = full;
        window.localStorage.setItem(MIGRATION_BACKUP_LOCAL_KEY, JSON.stringify(metaOnly));
      }
    }
  } catch {
    // ignore localStorage quota errors
  }

  const writeIfAbsent = (db: IDBDatabase) =>
    new Promise<void>((resolve) => {
      const readTx = db.transaction(SESSION_STORE_NAME, 'readonly');
      const getReq = readTx.objectStore(SESSION_STORE_NAME).get(MIGRATION_BACKUP_RECORD_ID);
      getReq.onsuccess = () => {
        if (getReq.result) {
          resolve();
          return;
        }
        const writeTx = db.transaction(SESSION_STORE_NAME, 'readwrite');
        writeTx.objectStore(SESSION_STORE_NAME).put({
          id: MIGRATION_BACKUP_RECORD_ID,
          data: full,
        });
        writeTx.oncomplete = () => resolve();
        writeTx.onerror = () => resolve();
        writeTx.onabort = () => resolve();
      };
      getReq.onerror = () => resolve();
      readTx.onabort = () => resolve();
    });

  try {
    const db = await getSharedHairDb();
    await writeIfAbsent(db);
  } catch {
    // non-fatal backup best effort
  }
}

