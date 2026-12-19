import {
  type ExternalHairConfig,
  type LoadedExternalHairAsset,
  DEFAULT_EXTERNAL_HAIR_CONFIG,
  loadExternalHairFromBuffer,
  sanitizeExternalHairConfig,
} from './gltfHairLoader';
import { type StoredGlbHairRecord, cleanGlbDisplayName } from './externalHairStorage';
import {
  type ExternalAccessoryConfig,
  type LoadedExternalAccessoryAsset,
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
  loadGltfAccessoryFromBuffer,
  sanitizeExternalAccessoryConfig,
} from './gltfAccessoryLoader';
import {
  type StoredGlbAccessoryRecord,
  cleanAccessoryDisplayName,
} from './externalAccessoryStorage';
import { isValidGltfOrGlbBuffer } from './gltfAssetUtils';
import {
  type StudioSessionSnapshot,
  createDefaultStudioSession,
  sanitizeLockedSnapshot,
  sanitizeSessionSnapshot,
} from './sessionStorage';
import {
  type BundledGlbHairManifest,
  LEGACY_BUNDLED_HAIR_ID,
  LEGACY_KIBO_CHARACTER_ID_SET,
  LUMI_DEFAULT_HAIR_ASSET,
  STANDARD_MAIN_PRESET_ID,
  STANDARD_MAIN_PRESET_NAME,
  STANDARD_PRESET_SCHEMA_VERSION,
  getDeletedCharacterIdsSync,
} from './permanentCharacter';
import {
  type CharacterTypeId,
  BODY_PROFILE_SPECS,
  CHARACTER_TYPE_SPECS,
  inferCharacterType,
  sanitizeBodyProfile,
  sanitizeBodyScale,
  sanitizeSkinColor,
} from './bodyProfile';
import {
  CLOTHING_LIBRARY,
  isCustomClothingId,
  sanitizeOutfitFitting,
  sanitizeOutfitFittingMap,
  sanitizeOutfitId,
} from './clothingEngine';
import {
  type CustomClothingFitConfig,
  type LoadedExternalClothingAsset,
  loadExternalClothingFromBuffer,
  sanitizeCustomClothingFit,
  sanitizeCustomClothingFitMap,
} from './gltfClothingLoader';
import { getHeadMetrics, sanitizeHeadConfig } from './headEngine';
import { sanitizeAccessoryConfig } from './accessoriesEngine';
import { sanitizeEyeCustomConfig, sanitizeFaceStyle } from './faceEngine';
import { exportCharacter3DAssets } from './characterPackageExporter';
import type { ModularBinaryAsset } from './modularLibraryModels';
import type {
  CharacterAssetIntegrity,
  CharacterLockedSnapshot,
  CharacterPreset,
} from '../components/HairCustomizerPanel';

export interface SerializedGlbBundleAsset {
  id: string;
  name: string;
  fileName: string;
  mimeType: string;
  headBoneBinding?: string;
  assetUrl?: string;
  thumbnail: string;
  config: ExternalHairConfig;
  bufferBase64: string;
}

export interface SerializedClothingBundleAsset {
  id: string;
  name: string;
  fileName: string;
  mimeType: string;
  assetUrl?: string;
  fit?: CustomClothingFitConfig;
  bufferBase64: string;
}

export interface SerializedAccessoryBundleAsset {
  id: string;
  name: string;
  fileName: string;
  mimeType: string;
  assetUrl?: string;
  thumbnail?: string;
  config: ExternalAccessoryConfig;
  bufferBase64: string;
}

export interface CharacterProfileBundleV1 {
  format: 'lumi-character-profile';
  version: 1 | 2;
  exportedAt: number;
  profileName: string;
  characterType?: CharacterTypeId;
  thumbnail?: string;
  character: {
    head: StudioSessionSnapshot['head'];
    accessories: StudioSessionSnapshot['accessories'];
    faceStyle: StudioSessionSnapshot['faceStyle'];
    eyeConfig: StudioSessionSnapshot['eyeConfig'];
    gaze: StudioSessionSnapshot['gaze'];
    autoBlink: StudioSessionSnapshot['autoBlink'];
    expression: StudioSessionSnapshot['expression'];
    expressionIntensity?: StudioSessionSnapshot['expressionIntensity'];
    externalConfig: StudioSessionSnapshot['externalConfig'];
    externalAccessoryConfig?: StudioSessionSnapshot['externalAccessoryConfig'];
    skinColor: StudioSessionSnapshot['skinColor'];
    outfitStyle: StudioSessionSnapshot['outfitStyle'];
    outfitFitting?: StudioSessionSnapshot['outfitFitting'];
    outfitFittingMap?: StudioSessionSnapshot['outfitFittingMap'];
    customOutfitFitMap?: StudioSessionSnapshot['customOutfitFitMap'];
    bodyProfile?: StudioSessionSnapshot['bodyProfile'];
    characterType?: CharacterTypeId;
    bodyScale: StudioSessionSnapshot['bodyScale'];
    motionMode?: StudioSessionSnapshot['motionMode'];
    camera: StudioSessionSnapshot['camera'];
  };
  glbAsset: SerializedGlbBundleAsset | null;
  clothingGlbAsset?: SerializedClothingBundleAsset | null;
  accessoryGlbAsset?: SerializedAccessoryBundleAsset | null;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function buildCharacterProfileBundle(
  snapshot: StudioSessionSnapshot,
  glbRecord: StoredGlbHairRecord | null,
  profileName = 'Lumi Permanent Character',
  extraAssets?: {
    clothingRecord?: ModularBinaryAsset | null;
    accessoryRecord?: StoredGlbAccessoryRecord | null;
  }
): CharacterProfileBundleV1 {
  const cleanSnap = sanitizeSessionSnapshot(snapshot);
  let glbAsset: SerializedGlbBundleAsset | null = null;

  if (
    cleanSnap.externalConfig.enabled &&
    glbRecord &&
    glbRecord.buffer.byteLength > 0 &&
    isValidGltfOrGlbBuffer(glbRecord.buffer)
  ) {
    const resolvedHairName =
      glbRecord.name?.trim() ||
      (glbRecord.id === LUMI_DEFAULT_HAIR_ASSET.id
        ? LUMI_DEFAULT_HAIR_ASSET.name
        : cleanGlbDisplayName(glbRecord.fileName));
    glbAsset = {
      id: glbRecord.id,
      name: resolvedHairName,
      fileName: glbRecord.fileName,
      mimeType: glbRecord.mimeType || 'model/gltf-binary',
      headBoneBinding: 'head',
      ...(glbRecord.assetUrl && !glbRecord.assetUrl.startsWith('blob:')
        ? { assetUrl: glbRecord.assetUrl }
        : glbRecord.id === LUMI_DEFAULT_HAIR_ASSET.id
        ? { assetUrl: LUMI_DEFAULT_HAIR_ASSET.assetUrl }
        : {}),
      thumbnail: glbRecord.thumbnail || '',
      config: sanitizeExternalHairConfig({
        ...cleanSnap.externalConfig,
        enabled: true,
        activeId: glbRecord.id,
        fileName: glbRecord.fileName,
      }),
      bufferBase64: arrayBufferToBase64(glbRecord.buffer),
    };
  }

  let clothingGlbAsset: SerializedClothingBundleAsset | null = null;
  const clothRec = extraAssets?.clothingRecord ?? null;
  if (
    isCustomClothingId(cleanSnap.outfitStyle) &&
    clothRec &&
    clothRec.buffer.byteLength > 0 &&
    isValidGltfOrGlbBuffer(clothRec.buffer)
  ) {
    clothingGlbAsset = {
      id: cleanSnap.outfitStyle,
      name: cleanGlbDisplayName(clothRec.fileName),
      fileName: clothRec.fileName,
      mimeType: clothRec.mimeType || 'model/gltf-binary',
      ...(cleanSnap.customOutfitFitMap?.[cleanSnap.outfitStyle]
        ? { fit: sanitizeCustomClothingFit(cleanSnap.customOutfitFitMap[cleanSnap.outfitStyle]) }
        : {}),
      bufferBase64: arrayBufferToBase64(clothRec.buffer),
    };
  }

  let accessoryGlbAsset: SerializedAccessoryBundleAsset | null = null;
  const accRec = extraAssets?.accessoryRecord ?? null;
  const cleanAccCfg = sanitizeExternalAccessoryConfig(cleanSnap.externalAccessoryConfig);
  if (
    cleanAccCfg.enabled &&
    accRec &&
    accRec.buffer.byteLength > 0 &&
    isValidGltfOrGlbBuffer(accRec.buffer)
  ) {
    accessoryGlbAsset = {
      id: accRec.id,
      name: accRec.name || cleanAccessoryDisplayName(accRec.fileName),
      fileName: accRec.fileName,
      mimeType: accRec.mimeType || 'model/gltf-binary',
      ...(accRec.assetUrl && !accRec.assetUrl.startsWith('blob:') ? { assetUrl: accRec.assetUrl } : {}),
      thumbnail: accRec.thumbnail || '',
      config: sanitizeExternalAccessoryConfig({
        ...cleanAccCfg,
        enabled: true,
        activeId: accRec.id,
        fileName: accRec.fileName,
      }),
      bufferBase64: arrayBufferToBase64(accRec.buffer),
    };
  }

  const bodyProfile = sanitizeBodyProfile(cleanSnap.bodyProfile);
  const characterType = inferCharacterType(cleanSnap.characterType, bodyProfile);

  return {
    format: 'lumi-character-profile',
    version: 2,
    exportedAt: Date.now(),
    profileName: profileName.trim() || 'Lumi Character Profile',
    characterType,
    character: {
      head: cleanSnap.head,
      accessories: cleanSnap.accessories,
      faceStyle: cleanSnap.faceStyle,
      eyeConfig: cleanSnap.eyeConfig,
      gaze: cleanSnap.gaze,
      autoBlink: cleanSnap.autoBlink,
      expression: cleanSnap.expression,
      expressionIntensity: cleanSnap.expressionIntensity ?? 1,
      externalConfig: cleanSnap.externalConfig,
      externalAccessoryConfig: cleanAccCfg,
      skinColor: cleanSnap.skinColor,
      outfitStyle: cleanSnap.outfitStyle,
      outfitFitting: cleanSnap.outfitFitting,
      outfitFittingMap: cleanSnap.outfitFittingMap,
      customOutfitFitMap: cleanSnap.customOutfitFitMap,
      bodyProfile,
      characterType,
      bodyScale: cleanSnap.bodyScale,
      motionMode: cleanSnap.motionMode,
      camera: cleanSnap.camera,
    },
    glbAsset,
    ...(clothingGlbAsset ? { clothingGlbAsset } : {}),
    ...(accessoryGlbAsset ? { accessoryGlbAsset } : {}),
  };
}

export async function parseAndValidateCharacterProfileBundle(rawText: string): Promise<{
  snapshot: StudioSessionSnapshot;
  glbRecord: StoredGlbHairRecord | null;
  loadedAsset: LoadedExternalHairAsset | null;
  clothingRecord: ModularBinaryAsset | null;
  accessoryRecord: StoredGlbAccessoryRecord | null;
  loadedAccessoryAsset: LoadedExternalAccessoryAsset | null;
  profileName: string;
  characterType: CharacterTypeId;
  thumbnail: string;
}> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File profil karakter bukan format JSON yang valid.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Struktur file profil karakter tidak valid.');
  }

  const bundle = parsed as Partial<CharacterProfileBundleV1>;
  if (bundle.format !== 'lumi-character-profile' || !bundle.character) {
    throw new Error('File bukan paket Character Profile Studio yang valid.');
  }

  const base = createDefaultStudioSession();
  const sanitized = sanitizeSessionSnapshot({
    ...base,
    ...bundle.character,
    version: 3,
    updatedAt: Date.now(),
  });

  let glbRecord: StoredGlbHairRecord | null = null;
  let loadedAsset: LoadedExternalHairAsset | null = null;

  if (bundle.glbAsset && typeof bundle.glbAsset === 'object') {
    const rawGlb = bundle.glbAsset;
    if (typeof rawGlb.bufferBase64 !== 'string' || rawGlb.bufferBase64.length === 0) {
      throw new Error('Data biner GLB di dalam profil karakter kosong.');
    }

    let buffer: ArrayBuffer;
    try {
      buffer = base64ToArrayBuffer(rawGlb.bufferBase64);
    } catch {
      throw new Error('Gagal mendekode aset rambut GLB dari file profil.');
    }
    if (buffer.byteLength === 0 || !isValidGltfOrGlbBuffer(buffer)) {
      throw new Error('Buffer file GLB rambut tidak valid.');
    }

    const fileName =
      typeof rawGlb.fileName === 'string' && rawGlb.fileName.trim()
        ? rawGlb.fileName.trim()
        : 'imported-profile-hair.glb';

    loadedAsset = await loadExternalHairFromBuffer(buffer.slice(0), fileName);

    const assignedId =
      typeof rawGlb.id === 'string' && rawGlb.id.trim()
        ? rawGlb.id.trim()
        : `glb-profile-${Date.now()}`;

    const mergedExtCfg = sanitizeExternalHairConfig({
      ...DEFAULT_EXTERNAL_HAIR_CONFIG,
      ...sanitized.externalConfig,
      ...rawGlb.config,
      enabled: true,
      activeId: assignedId,
      fileName,
    });

    const now = Date.now();
    glbRecord = {
      id: assignedId,
      name:
        typeof rawGlb.name === 'string' && rawGlb.name.trim()
          ? rawGlb.name.trim()
          : cleanGlbDisplayName(fileName),
      fileName,
      mimeType:
        typeof rawGlb.mimeType === 'string' && rawGlb.mimeType
          ? rawGlb.mimeType
          : 'model/gltf-binary',
      buffer,
      config: mergedExtCfg,
      thumbnail: typeof rawGlb.thumbnail === 'string' ? rawGlb.thumbnail : '',
      isPermanentSource: false,
      createdAt: now,
      updatedAt: now,
    };

    sanitized.externalConfig = mergedExtCfg;
  } else {
    sanitized.externalConfig = {
      ...DEFAULT_EXTERNAL_HAIR_CONFIG,
      enabled: false,
      activeId: null,
      fileName: null,
    };
  }

  let clothingRecord: ModularBinaryAsset | null = null;
  if (bundle.clothingGlbAsset && typeof bundle.clothingGlbAsset === 'object') {
    const rawCloth = bundle.clothingGlbAsset;
    if (typeof rawCloth.bufferBase64 === 'string' && rawCloth.bufferBase64.length > 0) {
      const clothBuf = base64ToArrayBuffer(rawCloth.bufferBase64);
      if (isValidGltfOrGlbBuffer(clothBuf)) {
        const clothId =
          typeof rawCloth.id === 'string' && isCustomClothingId(rawCloth.id)
            ? rawCloth.id
            : isCustomClothingId(sanitized.outfitStyle)
            ? sanitized.outfitStyle
            : `custom_cloth_${Date.now()}`;
        const clothFile =
          typeof rawCloth.fileName === 'string' && rawCloth.fileName.trim()
            ? rawCloth.fileName.trim()
            : 'custom-clothing.glb';
        clothingRecord = {
          assetId: clothId,
          fileName: clothFile,
          mimeType:
            typeof rawCloth.mimeType === 'string' && rawCloth.mimeType
              ? rawCloth.mimeType
              : 'model/gltf-binary',
          buffer: clothBuf,
        };
        sanitized.outfitStyle = clothId;
        if (rawCloth.fit) {
          sanitized.customOutfitFitMap = {
            ...(sanitized.customOutfitFitMap ?? {}),
            [clothId]: sanitizeCustomClothingFit(rawCloth.fit),
          };
        }
      }
    }
  }

  let accessoryRecord: StoredGlbAccessoryRecord | null = null;
  let loadedAccessoryAsset: LoadedExternalAccessoryAsset | null = null;
  if (bundle.accessoryGlbAsset && typeof bundle.accessoryGlbAsset === 'object') {
    const rawAcc = bundle.accessoryGlbAsset;
    if (typeof rawAcc.bufferBase64 === 'string' && rawAcc.bufferBase64.length > 0) {
      const accBuf = base64ToArrayBuffer(rawAcc.bufferBase64);
      if (isValidGltfOrGlbBuffer(accBuf)) {
        const accFile =
          typeof rawAcc.fileName === 'string' && rawAcc.fileName.trim()
            ? rawAcc.fileName.trim()
            : 'accessory.glb';
        loadedAccessoryAsset = await loadGltfAccessoryFromBuffer(accBuf.slice(0), accFile);
        const accId =
          typeof rawAcc.id === 'string' && rawAcc.id.trim()
            ? rawAcc.id.trim()
            : `acc-profile-${Date.now()}`;
        const mergedAccCfg = sanitizeExternalAccessoryConfig({
          ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
          ...(sanitized.externalAccessoryConfig ?? {}),
          ...(rawAcc.config ?? {}),
          enabled: true,
          activeId: accId,
          fileName: accFile,
        });
        const now = Date.now();
        accessoryRecord = {
          id: accId,
          name:
            typeof rawAcc.name === 'string' && rawAcc.name.trim()
              ? rawAcc.name.trim()
              : cleanAccessoryDisplayName(accFile),
          fileName: accFile,
          mimeType:
            typeof rawAcc.mimeType === 'string' && rawAcc.mimeType
              ? rawAcc.mimeType
              : 'model/gltf-binary',
          buffer: accBuf,
          config: mergedAccCfg,
          thumbnail: typeof rawAcc.thumbnail === 'string' ? rawAcc.thumbnail : '',
          isPermanentSource: false,
          createdAt: now,
          updatedAt: now,
        };
        sanitized.externalAccessoryConfig = mergedAccCfg;
      }
    }
  }

  return {
    snapshot: sanitized,
    glbRecord,
    loadedAsset,
    clothingRecord,
    accessoryRecord,
    loadedAccessoryAsset,
    profileName:
      typeof bundle.profileName === 'string' && bundle.profileName.trim()
        ? bundle.profileName.trim()
        : 'Profil Karakter Impor',
    characterType: inferCharacterType(
      bundle.characterType ?? bundle.character.characterType,
      sanitized.bodyProfile
    ),
    thumbnail: typeof bundle.thumbnail === 'string' ? bundle.thumbnail : '',
  };
}

export function triggerFileDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.style.display = 'none';
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipArchiveEntry {
  path: string;
  data: Uint8Array;
}

export function createZipBytes(entries: ZipArchiveEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path.replace(/^\/+/, ''));
    const data = entry.data;
    const checksum = crc32(data);

    // Local file header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // compression method: 0 (STORE)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true); // compressed size
    lv.setUint32(22, data.length, true); // uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central directory header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // method: STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra length
    cv.setUint16(32, 0, true); // comment length
    cv.setUint16(34, 0, true); // disk number
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true); // local header offset
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // End of central directory signature
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

export function generatePermanentCharacterConfigJson(
  snapshot: StudioSessionSnapshot,
  glbRecord: StoredGlbHairRecord | null
): string {
  const clean = sanitizeSessionSnapshot(snapshot);
  const hasGlb = Boolean(clean.externalConfig.enabled && glbRecord && glbRecord.buffer.byteLength > 0);
  const resolvedHairId =
    hasGlb && glbRecord
      ? glbRecord.id && glbRecord.id !== LEGACY_BUNDLED_HAIR_ID
        ? glbRecord.id
        : 'glb-lumi-permanent-hair'
      : null;
  const resolvedFileName =
    hasGlb && glbRecord ? glbRecord.fileName || 'permanent-hair.glb' : null;

  const payload = {
    id: STANDARD_MAIN_PRESET_ID,
    name: STANDARD_MAIN_PRESET_NAME,
    characterType: clean.characterType,
    bodyProfile: clean.bodyProfile,
    schemaVersion: STANDARD_PRESET_SCHEMA_VERSION + 1,
    head: clean.head,
    faceStyle: clean.faceStyle,
    eyeConfig: clean.eyeConfig,
    gaze: clean.gaze,
    autoBlink: clean.autoBlink,
    expression: clean.expression,
    expressionIntensity: clean.expressionIntensity ?? 1,
    skinColor: clean.skinColor,
    outfitStyle: clean.outfitStyle,
    outfitFitting: clean.outfitFitting,
    bodyScale: clean.bodyScale,
    accessories: clean.accessories,
    externalConfig: hasGlb
      ? sanitizeExternalHairConfig({
          ...clean.externalConfig,
          enabled: true,
          activeId: resolvedHairId,
          fileName: resolvedFileName,
        })
      : { ...DEFAULT_EXTERNAL_HAIR_CONFIG },
    motionMode: clean.motionMode,
    outlineOn: clean.outlineOn,
    showReference: clean.showReference,
    camera: clean.camera,
  };
  return JSON.stringify(payload, null, 2);
}

export function generateBundledHairManifestJson(
  snapshot: StudioSessionSnapshot,
  glbRecord: StoredGlbHairRecord | null
): string {
  const clean = sanitizeSessionSnapshot(snapshot);
  const hasGlb = Boolean(clean.externalConfig.enabled && glbRecord && glbRecord.buffer.byteLength > 0);
  const resolvedHairId =
    hasGlb && glbRecord
      ? glbRecord.id && glbRecord.id !== LEGACY_BUNDLED_HAIR_ID
        ? glbRecord.id
        : 'glb-lumi-permanent-hair'
      : null;
  const resolvedFileName =
    hasGlb && glbRecord ? glbRecord.fileName || 'permanent-hair.glb' : 'permanent-hair.glb';

  const manifest: BundledGlbHairManifest =
    hasGlb && glbRecord && resolvedHairId
      ? {
          defaultHairId: resolvedHairId,
          hairs: [
            {
              id: resolvedHairId,
              name: glbRecord.name,
              fileName: resolvedFileName,
              assetUrl: '/assets/hair/permanent-hair.glb',
              mimeType: glbRecord.mimeType || 'model/gltf-binary',
              thumbnail: glbRecord.thumbnail || '',
              config: sanitizeExternalHairConfig({
                ...clean.externalConfig,
                enabled: true,
                activeId: resolvedHairId,
                fileName: resolvedFileName,
              }),
            },
          ],
        }
      : {
          defaultHairId: null,
          hairs: [],
        };

  return JSON.stringify(manifest, null, 2);
}

export function buildPermanentCharacterSourceZip(
  snapshot: StudioSessionSnapshot,
  glbRecord: StoredGlbHairRecord | null
): Blob {
  const encoder = new TextEncoder();
  const clean = sanitizeSessionSnapshot(snapshot);
  const hasGlb = Boolean(clean.externalConfig.enabled && glbRecord && glbRecord.buffer.byteLength > 0);

  const configJson = generatePermanentCharacterConfigJson(clean, glbRecord);
  const manifestJson = generateBundledHairManifestJson(clean, glbRecord);
  const readmeText = [
    'LUMI - STANDAR UTAMA (PERMANENT CHARACTER SOURCE PACKAGE)',
    '==========================================================',
    '',
    'Ekstrak seluruh isi arsip ZIP ini ke folder root proyek agar konfigurasi',
    'dan aset permanen tersimpan langsung di source code (ikut terbawa di ZIP & GitHub):',
    '',
    '1. src/studio/permanentCharacterConfig.json',
    '   Konfigurasi permanen preset terkunci "Lumi - Standar Utama".',
    '2. public/assets/hair/manifest.json',
    '   Daftar rambut GLB permanen bawaan aplikasi.',
    hasGlb
      ? '3. public/assets/hair/permanent-hair.glb\n   File model 3D rambut GLB permanen.'
      : '3. (Tidak ada file GLB aktif - mode tanpa rambut).',
    '',
    'Setelah diekstrak ke proyek, jalankan build atau buka kembali aplikasi.',
  ].join('\n');

  const entries: ZipArchiveEntry[] = [
    {
      path: 'src/studio/permanentCharacterConfig.json',
      data: encoder.encode(configJson + '\n'),
    },
    {
      path: 'public/assets/hair/manifest.json',
      data: encoder.encode(manifestJson + '\n'),
    },
    {
      path: 'README-PERMANENT-CHARACTER.txt',
      data: encoder.encode(readmeText + '\n'),
    },
  ];

  if (hasGlb && glbRecord) {
    entries.push({
      path: 'public/assets/hair/permanent-hair.glb',
      data: new Uint8Array(glbRecord.buffer),
    });
  }

  const zipBytes = createZipBytes(entries);
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  return new Blob([copy.buffer], { type: 'application/zip' });
}

export interface CommitPermanentSourceResult {
  ok: boolean;
  persistedToSource: boolean;
  schemaVersion?: number;
  error?: string;
}

export async function commitPermanentCharacterToSource(
  snapshot: StudioSessionSnapshot,
  glbRecord: StoredGlbHairRecord | null
): Promise<CommitPermanentSourceResult> {
  const clean = sanitizeSessionSnapshot(snapshot);
  const hasGlb = Boolean(
    clean.externalConfig.enabled && glbRecord && glbRecord.buffer.byteLength > 0
  );
  const configJson = generatePermanentCharacterConfigJson(clean, glbRecord);
  const manifestJson = generateBundledHairManifestJson(clean, glbRecord);
  const glbBase64 =
    hasGlb && glbRecord ? arrayBufferToBase64(glbRecord.buffer) : null;

  try {
    const res = await fetch('/api/permanent-character/commit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        configJson,
        manifestJson,
        glbBase64,
        hasGlb,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        persistedToSource: false,
        error: errText || `HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as Partial<CommitPermanentSourceResult>;
    return {
      ok: Boolean(data.ok),
      persistedToSource: Boolean(data.persistedToSource),
      ...(typeof data.schemaVersion === 'number' ? { schemaVersion: data.schemaVersion } : {}),
    };
  } catch (err) {
    return {
      ok: false,
      persistedToSource: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi server.',
    };
  }
}

function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  const idx = dataUrl.indexOf(',');
  if (idx < 0 || !dataUrl.startsWith('data:image/')) return null;
  try {
    const b64 = dataUrl.slice(idx + 1);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function slugifyCharacterFileName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'character'
  );
}

/**
 * Exports a self-contained Character Package (.zip) containing profile JSON,
 * full R15 character rig GLB, standalone head GLB, active clothing outfit GLB,
 * optional head accessories GLB, original hair GLB, baked PNG textures (face + outfit),
 * material/rig specs, and thumbnail.
 * Compatible with both Roblox Animation Studio and Lumi Multi-Character Master.
 */
export async function buildCharacterPackageZip(
  preset: CharacterPreset,
  glbRecord: StoredGlbHairRecord | null,
  thumbnailDataUrl?: string,
  extraAssets?: {
    clothingRecord?: ModularBinaryAsset | null;
    accessoryRecord?: StoredGlbAccessoryRecord | null;
  }
): Promise<{ blob: Blob; fileName: string }> {
  const encoder = new TextEncoder();
  const bodyProfile = sanitizeBodyProfile(preset.bodyProfile);
  const characterType = inferCharacterType(preset.characterType, bodyProfile);
  const outfitId = sanitizeOutfitId(preset.outfitStyle);
  const outfitFitting = sanitizeOutfitFitting(preset.outfitFitting);
  const skinColor = sanitizeSkinColor(preset.skinColor, '#ecc0a3');
  const bodyScale = sanitizeBodyScale(preset.bodyScale);
  const head = sanitizeHeadConfig(preset.head);
  const headMetrics = getHeadMetrics(head);
  const bodyDimensions = BODY_PROFILE_SPECS[bodyProfile];
  const accessories = sanitizeAccessoryConfig(preset.accessories);
  const faceStyle = sanitizeFaceStyle(preset.faceStyle);
  const eyeConfig = sanitizeEyeCustomConfig(preset.eyeConfig);
  const extCfg = sanitizeExternalHairConfig(preset.externalConfig);
  const extAccCfg = sanitizeExternalAccessoryConfig(preset.externalAccessoryConfig);

  const hasGlb = Boolean(
    extCfg.enabled &&
      glbRecord &&
      glbRecord.buffer.byteLength > 0 &&
      isValidGltfOrGlbBuffer(glbRecord.buffer)
  );
  const resolvedHairName =
    hasGlb && glbRecord
      ? glbRecord.name?.trim() ||
        (glbRecord.id === LUMI_DEFAULT_HAIR_ASSET.id
          ? LUMI_DEFAULT_HAIR_ASSET.name
          : cleanGlbDisplayName(glbRecord.fileName))
      : null;
  const safeGlbFileName = hasGlb && glbRecord
    ? (glbRecord.fileName || 'hair.glb').replace(/[^a-zA-Z0-9._-]/g, '_')
    : null;
  const hairGlbZipPath = safeGlbFileName ? `assets/hair/${safeGlbFileName}` : null;

  const clothRec = extraAssets?.clothingRecord ?? preset.clothingRecord ?? null;
  const hasCustomClothingGlb = Boolean(
    isCustomClothingId(outfitId) &&
      clothRec &&
      clothRec.buffer.byteLength > 0 &&
      isValidGltfOrGlbBuffer(clothRec.buffer)
  );
  const safeClothFileName =
    hasCustomClothingGlb && clothRec
      ? (clothRec.fileName || 'custom-clothing.glb').replace(/[^a-zA-Z0-9._-]/g, '_')
      : null;
  const rawClothingGlbZipPath = safeClothFileName ? `assets/clothing/${safeClothFileName}` : null;

  const accRec = extraAssets?.accessoryRecord ?? preset.accessoryRecord ?? null;
  const hasExtAccGlb = Boolean(
    extAccCfg.enabled &&
      accRec &&
      accRec.buffer.byteLength > 0 &&
      isValidGltfOrGlbBuffer(accRec.buffer)
  );
  const safeAccFileName =
    hasExtAccGlb && accRec
      ? (accRec.fileName || 'accessory.glb').replace(/[^a-zA-Z0-9._-]/g, '_')
      : null;
  const rawExtAccGlbZipPath = safeAccFileName ? `assets/accessories/${safeAccFileName}` : null;

  const resolvedThumb = thumbnailDataUrl || preset.thumbnail || '';
  const thumbBytes = resolvedThumb ? dataUrlToBytes(resolvedThumb) : null;
  const thumbZipPath = thumbBytes ? 'assets/thumbnail.png' : null;

  const outfitSpec = CLOTHING_LIBRARY.find((c) => c.id === outfitId) ?? CLOTHING_LIBRARY[0];
  const typeSpec = CHARACTER_TYPE_SPECS[characterType];

  let loadedCustomClothing: LoadedExternalClothingAsset | null = null;
  let loadedExtAccessory: LoadedExternalAccessoryAsset | null = null;
  let exported3d: Awaited<ReturnType<typeof exportCharacter3DAssets>>;

  try {
    if (hasCustomClothingGlb && clothRec) {
      try {
        loadedCustomClothing = await loadExternalClothingFromBuffer(
          clothRec.buffer.slice(0),
          clothRec.fileName || 'custom-clothing.glb'
        );
      } catch {
        loadedCustomClothing = null;
      }
    }
    if (hasExtAccGlb && accRec) {
      try {
        loadedExtAccessory = await loadGltfAccessoryFromBuffer(
          accRec.buffer.slice(0),
          accRec.fileName || 'accessory.glb'
        );
      } catch {
        loadedExtAccessory = null;
      }
    }

    const customFit =
      isCustomClothingId(outfitId) && preset.customOutfitFitMap?.[outfitId]
        ? sanitizeCustomClothingFit(preset.customOutfitFitMap[outfitId])
        : undefined;

    // Build actual 3D GLB assets (full rig, standalone head, clothing outfit, optional accessories) + baked PNG textures
    exported3d = await exportCharacter3DAssets(preset, glbRecord, {
      customClothing: loadedCustomClothing
        ? { asset: loadedCustomClothing, ...(customFit ? { fit: customFit } : {}) }
        : null,
      externalAccessory:
        loadedExtAccessory && extAccCfg.enabled
          ? { asset: loadedExtAccessory, config: extAccCfg }
          : null,
    });
  } finally {
    loadedCustomClothing?.dispose();
    loadedExtAccessory?.dispose();
  }

  const characterRigGlbPath = exported3d.characterRigGlb ? 'assets/model/character-rig.glb' : null;
  const headGlbPath = exported3d.headGlb ? 'assets/head/head.glb' : null;
  const outfitGlbPath = exported3d.outfitGlb ? 'assets/clothing/outfit.glb' : null;
  const accessoriesGlbPath = exported3d.accessoriesGlb ? 'assets/accessories/accessories.glb' : null;
  const externalAccessoryExportPath = exported3d.externalAccessoryGlb
    ? 'assets/accessories/external-accessory-rigged.glb'
    : null;
  const faceTextureEntry =
    exported3d.textures.find((t) => t.name === 'face-front') ?? null;

  const customFitForActive =
    isCustomClothingId(outfitId) && preset.customOutfitFitMap?.[outfitId]
      ? sanitizeCustomClothingFit(preset.customOutfitFitMap[outfitId])
      : null;

  const clothingSpec = {
    schema: 'lumi-clothing-spec-v2',
    outfitId,
    outfitName:
      hasCustomClothingGlb && clothRec
        ? cleanGlbDisplayName(clothRec.fileName)
        : outfitSpec.name,
    subtitle: hasCustomClothingGlb ? 'Custom GLB Clothing' : outfitSpec.subtitle,
    category: outfitSpec.category,
    description: outfitSpec.description,
    tags: outfitSpec.tags,
    fitting: outfitFitting,
    customFit: customFitForActive,
    bodyProfile,
    bodyDimensions,
    outfitGlbPath,
    rawClothingGlbPath: rawClothingGlbZipPath,
    clothingAssetId: hasCustomClothingGlb ? outfitId : null,
    clothingFileName: hasCustomClothingGlb && clothRec ? clothRec.fileName : null,
    clothingMimeType:
      hasCustomClothingGlb && clothRec ? clothRec.mimeType || 'model/gltf-binary' : null,
    textures: exported3d.textures
      .filter((t) => t.name !== 'face-front')
      .map((t) => ({
        name: t.name,
        path: t.zipPath,
        width: t.width,
        height: t.height,
      })),
  };

  const accessorySpec = {
    schema: 'lumi-accessory-spec-v1',
    proceduralAccessories: accessories,
    accessoriesGlbPath,
    externalAccessoryGlbPath: rawExtAccGlbZipPath,
    externalAccessoryRiggedGlbPath: externalAccessoryExportPath,
    externalAccessoryAssetId: hasExtAccGlb && accRec ? accRec.id : null,
    externalAccessoryName:
      hasExtAccGlb && accRec ? accRec.name || cleanAccessoryDisplayName(accRec.fileName) : null,
    externalAccessoryFileName: hasExtAccGlb && accRec ? accRec.fileName : null,
    externalAccessoryMimeType:
      hasExtAccGlb && accRec ? accRec.mimeType || 'model/gltf-binary' : null,
    externalAccessoryConfig: hasExtAccGlb && accRec
      ? sanitizeExternalAccessoryConfig({
          ...extAccCfg,
          enabled: true,
          activeId: accRec.id,
          fileName: accRec.fileName,
        })
      : { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG },
  };

  const characterPayload = {
    format: 'lumi-multi-character-package',
    version: 3,
    exportedAt: Date.now(),
    id: preset.id,
    name: preset.name,
    characterType,
    characterTypeLabel: typeSpec.label,
    locked: Boolean(preset.locked),
    lockedVersion: preset.lockedVersion ?? 0,
    storageVersion: preset.storageVersion ?? 1,
    lastLockedSnapshot: preset.lastLockedSnapshot ?? null,
    head,
    headMetrics,
    accessories,
    faceStyle,
    eyeConfig,
    gaze: preset.gaze ?? { x: 0, y: 0 },
    autoBlink: preset.autoBlink ?? true,
    expression: preset.expression ?? 'netral',
    expressionIntensity:
      typeof preset.expressionIntensity === 'number' && Number.isFinite(preset.expressionIntensity)
        ? Math.max(0, Math.min(1, preset.expressionIntensity))
        : 1,
    skinColor,
    bodyProfile,
    bodyGeometry: bodyDimensions,
    bodyScale,
    outfitStyle: outfitId,
    outfitName: clothingSpec.outfitName,
    outfitFitting,
    ...(preset.outfitFittingMap ? { outfitFittingMap: sanitizeOutfitFittingMap(preset.outfitFittingMap) } : {}),
    ...(preset.customOutfitFitMap ? { customOutfitFitMap: sanitizeCustomClothingFitMap(preset.customOutfitFitMap) } : {}),
    externalConfig: hasGlb && glbRecord
      ? sanitizeExternalHairConfig({
          ...extCfg,
          enabled: true,
          activeId: glbRecord.id,
          fileName: glbRecord.fileName,
        })
      : { ...DEFAULT_EXTERNAL_HAIR_CONFIG },
    externalAccessoryConfig: accessorySpec.externalAccessoryConfig,
    motionMode: preset.motionMode ?? 'idle',
    camera: preset.camera ?? createDefaultStudioSession().camera,
    assets: {
      characterRigGlbPath,
      headGlbPath,
      outfitGlbPath,
      clothingGlbPath: rawClothingGlbZipPath,
      clothingAssetId: clothingSpec.clothingAssetId,
      clothingFileName: clothingSpec.clothingFileName,
      clothingMimeType: clothingSpec.clothingMimeType,
      accessoriesGlbPath,
      externalAccessoryGlbPath: rawExtAccGlbZipPath,
      externalAccessoryAssetId: accessorySpec.externalAccessoryAssetId,
      externalAccessoryName: accessorySpec.externalAccessoryName,
      externalAccessoryFileName: accessorySpec.externalAccessoryFileName,
      externalAccessoryMimeType: accessorySpec.externalAccessoryMimeType,
      hairGlbPath: hairGlbZipPath,
      hairAssetId: hasGlb && glbRecord ? glbRecord.id : null,
      hairAssetName: resolvedHairName,
      hairFileName: hasGlb && glbRecord ? glbRecord.fileName : null,
      hairMimeType: hasGlb && glbRecord ? glbRecord.mimeType || 'model/gltf-binary' : null,
      headBoneBinding: hasGlb ? 'head' : null,
      faceTexturePath: faceTextureEntry?.zipPath ?? null,
      texturePaths: exported3d.textures.map((t) => t.zipPath),
      r15RigSpecPath: 'assets/body/r15-rig-spec.json',
      clothingSpecPath: 'assets/clothing/clothing-spec.json',
      accessorySpecPath: 'assets/accessories/accessory-spec.json',
      materialConfigPath: 'assets/materials/material-config.json',
      thumbnailPath: thumbZipPath,
    },
  };

  const materialConfig = {
    schema: 'lumi-character-materials-v3',
    compatibleApps: ['Roblox Animation Studio', 'Lumi Multi-Character Master'],
    characterId: preset.id,
    characterName: preset.name,
    characterType,
    skin: {
      hex: skinColor,
      roughness: 0.72,
      metalness: 0.02,
    },
    head: {
      config: head,
      metrics: headMetrics,
      headGlbPath,
    },
    face: {
      faceStyle,
      eyeConfig,
      expression: preset.expression ?? 'netral',
      expressionIntensity:
        typeof preset.expressionIntensity === 'number' && Number.isFinite(preset.expressionIntensity)
          ? Math.max(0, Math.min(1, preset.expressionIntensity))
          : 1,
      gaze: preset.gaze ?? { x: 0, y: 0 },
      autoBlink: preset.autoBlink ?? true,
      faceTexturePath: faceTextureEntry?.zipPath ?? null,
    },
    hair: hasGlb
      ? {
          enabled: true,
          assetId: glbRecord?.id ?? null,
          name: resolvedHairName,
          file: hairGlbZipPath,
          headBoneBinding: 'head',
          materialMode: extCfg.materialMode,
          color: extCfg.color,
          roughness: extCfg.roughness,
          metalness: extCfg.metalness,
          transform: {
            pos: [extCfg.posX, extCfg.posY, extCfg.posZ],
            rotDeg: [extCfg.rotXDeg, extCfg.rotYDeg, extCfg.rotZDeg],
            scale: [extCfg.scale, extCfg.scaleX, extCfg.scaleY, extCfg.scaleZ],
          },
        }
      : { enabled: false },
    clothing: {
      outfitId,
      outfitName: clothingSpec.outfitName,
      outfitGlbPath,
      rawClothingGlbPath: rawClothingGlbZipPath,
      clothingSpecPath: 'assets/clothing/clothing-spec.json',
      fitting: outfitFitting,
      customFit: customFitForActive,
      bodyProfile,
      bodyScale,
    },
    accessories: {
      config: accessories,
      accessoriesGlbPath,
      accessorySpecPath: 'assets/accessories/accessory-spec.json',
      externalAccessoryGlbPath: rawExtAccGlbZipPath,
      externalAccessoryConfig: accessorySpec.externalAccessoryConfig,
    },
    textures: exported3d.textures.map((t) => ({
      name: t.name,
      path: t.zipPath,
      width: t.width,
      height: t.height,
    })),
  };

  const manifestPayload = {
    format: 'lumi-multi-character-package',
    version: 3,
    targetCompatibleApp: 'Lumi Multi-Character Master',
    exportedAt: characterPayload.exportedAt,
    characterId: preset.id,
    characterName: preset.name,
    characterType,
    bodyProfile,
    headShape: head.shape,
    outfitStyle: outfitId,
    characterJsonPath: 'character.json',
    materialConfigPath: 'assets/materials/material-config.json',
    r15RigSpecPath: 'assets/body/r15-rig-spec.json',
    clothingSpecPath: 'assets/clothing/clothing-spec.json',
    accessorySpecPath: 'assets/accessories/accessory-spec.json',
    characterRigGlbPath,
    headGlbPath,
    outfitGlbPath,
    clothingGlbPath: rawClothingGlbZipPath,
    accessoriesGlbPath,
    externalAccessoryGlbPath: rawExtAccGlbZipPath,
    hairGlbPath: hairGlbZipPath,
    hairAssetName: resolvedHairName,
    headBoneBinding: hasGlb ? 'head' : null,
    faceTexturePath: faceTextureEntry?.zipPath ?? null,
    textures: exported3d.textures.map((t) => t.zipPath),
    thumbnailPath: thumbZipPath,
  };

  const readmeText = [
    `CHARACTER PACKAGE: ${preset.name}`,
    '==========================================',
    `ID Karakter   : ${preset.id}`,
    `Tipe Karakter : ${typeSpec.label} (${characterType})`,
    `Rig Proporsi  : ${bodyProfile}`,
    `Skala Tubuh   : X=${bodyScale.x.toFixed(2)} Y=${bodyScale.y.toFixed(2)} Z=${bodyScale.z.toFixed(2)}`,
    `Bentuk Kepala : ${head.shape} (W=${head.width.toFixed(2)} H=${head.height.toFixed(2)} D=${head.depth.toFixed(2)})`,
    `Outfit        : ${clothingSpec.outfitName} (${outfitId})`,
    `Rambut GLB    : ${hasGlb && glbRecord ? `${resolvedHairName} (${glbRecord.fileName})` : 'Tanpa Rambut GLB'}`,
    `Aksesori GLB  : ${hasExtAccGlb && accRec ? `${accessorySpec.externalAccessoryName} (${accRec.fileName})` : 'Tanpa Aksesori GLB'}`,
    '',
    'Struktur Aset 3D & Tekstur Mandiri:',
    `- ${characterRigGlbPath ?? '(tidak ada)'} : Model rig R15 lengkap terpasang`,
    `- ${headGlbPath ?? '(tidak ada)'} : Geometri kepala & tekstur wajah aktif`,
    `- ${outfitGlbPath ?? '(tidak ada)'} : Mesh pakaian 3D aktif sesuai rig & fitting`,
    rawClothingGlbZipPath ? `- ${rawClothingGlbZipPath} : Model pakaian GLB asli + fitting XYZ` : null,
    accessoriesGlbPath ? `- ${accessoriesGlbPath} : Mesh aksesori prosedural aktif` : null,
    rawExtAccGlbZipPath ? `- ${rawExtAccGlbZipPath} : Model aksesori GLB asli + transform XYZ` : null,
    hairGlbZipPath ? `- ${hairGlbZipPath} : Model rambut GLB asli` : null,
    `- assets/textures/*.png (${exported3d.textures.length} file) : Tekstur wajah, kain, & pakaian`,
    '- assets/body/r15-rig-spec.json, assets/clothing/clothing-spec.json, assets/accessories/accessory-spec.json',
    '- character.json, manifest.json, assets/materials/material-config.json',
  ]
    .filter(Boolean)
    .join('\n');

  const entries: ZipArchiveEntry[] = [
    { path: 'manifest.json', data: encoder.encode(JSON.stringify(manifestPayload, null, 2) + '\n') },
    { path: 'character.json', data: encoder.encode(JSON.stringify(characterPayload, null, 2) + '\n') },
    {
      path: 'assets/materials/material-config.json',
      data: encoder.encode(JSON.stringify(materialConfig, null, 2) + '\n'),
    },
    {
      path: 'assets/body/r15-rig-spec.json',
      data: encoder.encode(JSON.stringify(exported3d.r15RigSpec, null, 2) + '\n'),
    },
    {
      path: 'assets/clothing/clothing-spec.json',
      data: encoder.encode(JSON.stringify(clothingSpec, null, 2) + '\n'),
    },
    {
      path: 'assets/accessories/accessory-spec.json',
      data: encoder.encode(JSON.stringify(accessorySpec, null, 2) + '\n'),
    },
    { path: 'README.txt', data: encoder.encode(readmeText + '\n') },
  ];

  if (exported3d.characterRigGlb && characterRigGlbPath) {
    entries.push({ path: characterRigGlbPath, data: exported3d.characterRigGlb });
  }
  if (exported3d.headGlb && headGlbPath) {
    entries.push({ path: headGlbPath, data: exported3d.headGlb });
  }
  if (exported3d.outfitGlb && outfitGlbPath) {
    entries.push({ path: outfitGlbPath, data: exported3d.outfitGlb });
  }
  if (hasCustomClothingGlb && clothRec && rawClothingGlbZipPath) {
    entries.push({ path: rawClothingGlbZipPath, data: new Uint8Array(clothRec.buffer) });
  }
  if (exported3d.accessoriesGlb && accessoriesGlbPath) {
    entries.push({ path: accessoriesGlbPath, data: exported3d.accessoriesGlb });
  }
  if (exported3d.externalAccessoryGlb && externalAccessoryExportPath) {
    entries.push({ path: externalAccessoryExportPath, data: exported3d.externalAccessoryGlb });
  }
  if (hasExtAccGlb && accRec && rawExtAccGlbZipPath) {
    entries.push({ path: rawExtAccGlbZipPath, data: new Uint8Array(accRec.buffer) });
  }
  for (const tex of exported3d.textures) {
    entries.push({ path: tex.zipPath, data: tex.bytes });
  }
  if (hasGlb && glbRecord && hairGlbZipPath) {
    entries.push({
      path: hairGlbZipPath,
      data: new Uint8Array(glbRecord.buffer),
    });
  }
  if (thumbBytes && thumbZipPath) {
    entries.push({
      path: thumbZipPath,
      data: thumbBytes,
    });
  }

  const zipBytes = createZipBytes(entries);
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  return {
    blob: new Blob([copy.buffer], { type: 'application/zip' }),
    fileName: `${slugifyCharacterFileName(preset.name)}-character-package.zip`,
  };
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser tidak mendukung ekstraksi ZIP DEFLATE.');
  }
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([copy.buffer]).stream().pipeThrough(ds);
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

export async function parseZipArchive(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder();

  // Locate End of Central Directory (0x06054b50) scanning backwards from tail
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('File ZIP tidak valid atau rusak (EOCD tidak ditemukan).');
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const files = new Map<string, Uint8Array>();

  let cursor = cdOffset;
  for (let idx = 0; idx < entryCount && cursor + 46 <= bytes.length; idx++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break;
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const fileNameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const fileName = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + fileNameLen));
    cursor += 46 + fileNameLen + extraLen + commentLen;

    if (fileName.endsWith('/') || localHeaderOffset + 30 > bytes.length) continue;
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) continue;

    const rawSlice = bytes.subarray(dataStart, dataEnd);
    let content: Uint8Array;
    if (method === 0) {
      content = rawSlice.slice();
    } else if (method === 8) {
      content = await inflateRawBytes(rawSlice);
    } else {
      throw new Error(`Metode kompresi ZIP (${method}) belum didukung.`);
    }
    files.set(fileName.replace(/^\.\//, ''), content);
  }

  return files;
}

export interface ImportedCharacterPackageResult {
  snapshot: StudioSessionSnapshot;
  glbRecord: StoredGlbHairRecord | null;
  loadedAsset: LoadedExternalHairAsset | null;
  clothingRecord: ModularBinaryAsset | null;
  accessoryRecord: StoredGlbAccessoryRecord | null;
  loadedAccessoryAsset: LoadedExternalAccessoryAsset | null;
  profileName: string;
  characterType: CharacterTypeId;
  thumbnail: string;
  locked?: boolean;
  lockedVersion?: number;
  storageVersion?: number;
  lastLockedSnapshot?: CharacterLockedSnapshot | null;
}

function uint8ToDataUrl(bytes: Uint8Array, mime = 'image/png'): string {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return `data:${mime};base64,${arrayBufferToBase64(copy.buffer)}`;
}

export async function importCharacterPackageFile(
  file: File
): Promise<ImportedCharacterPackageResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.json')) {
    const text = await file.text();
    const res = await parseAndValidateCharacterProfileBundle(text);
    return {
      snapshot: res.snapshot,
      glbRecord: res.glbRecord,
      loadedAsset: res.loadedAsset,
      clothingRecord: res.clothingRecord,
      accessoryRecord: res.accessoryRecord,
      loadedAccessoryAsset: res.loadedAccessoryAsset,
      profileName: res.profileName,
      characterType: res.characterType,
      thumbnail: res.thumbnail,
    };
  }

  if (!lower.endsWith('.zip')) {
    throw new Error('Format file impor harus .zip (Character Package) atau .json (Profil Karakter).');
  }

  const buffer = await file.arrayBuffer();
  const entries = await parseZipArchive(buffer);
  const decoder = new TextDecoder();

  const manifestBytes = entries.get('manifest.json');
  const manifest = manifestBytes
    ? (JSON.parse(decoder.decode(manifestBytes)) as Record<string, unknown>)
    : null;

  const charJsonPath =
    typeof manifest?.characterJsonPath === 'string' && entries.has(manifest.characterJsonPath)
      ? manifest.characterJsonPath
      : entries.has('character.json')
      ? 'character.json'
      : null;

  if (!charJsonPath) {
    // Also support permanent source zip export (src/studio/permanentCharacterConfig.json)
    const permCfgBytes = entries.get('src/studio/permanentCharacterConfig.json');
    if (!permCfgBytes) {
      throw new Error('File ZIP tidak berisi character.json atau profil karakter yang valid.');
    }
    const permCfg = JSON.parse(decoder.decode(permCfgBytes)) as Record<string, unknown>;
    const base = createDefaultStudioSession();
    const snap = sanitizeSessionSnapshot({
      ...base,
      ...permCfg,
      version: 3,
      updatedAt: Date.now(),
    });
    let glbRecord: StoredGlbHairRecord | null = null;
    let loadedAsset: LoadedExternalHairAsset | null = null;
    const permGlb = entries.get('public/assets/hair/permanent-hair.glb');
    if (permGlb && permGlb.byteLength > 0 && isValidGltfOrGlbBuffer(permGlb)) {
      const ab = permGlb.slice().buffer;
      const permHairMeta =
        permCfg.hairAsset && typeof permCfg.hairAsset === 'object'
          ? (permCfg.hairAsset as { name?: string; fileName?: string })
          : null;
      const fn = permHairMeta?.fileName || snap.externalConfig.fileName || 'permanent-hair.glb';
      const hairName = permHairMeta?.name || cleanGlbDisplayName(fn);
      loadedAsset = await loadExternalHairFromBuffer(ab.slice(0), fn);
      const id = `glb-zip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const cfg = sanitizeExternalHairConfig({
        ...snap.externalConfig,
        enabled: true,
        activeId: id,
        fileName: fn,
      });
      glbRecord = {
        id,
        name: hairName,
        fileName: fn,
        mimeType: 'model/gltf-binary',
        buffer: ab,
        config: cfg,
        thumbnail: '',
        isPermanentSource: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      snap.externalConfig = cfg;
    } else {
      snap.externalConfig = { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
    }
    return {
      snapshot: snap,
      glbRecord,
      loadedAsset,
      clothingRecord: null,
      accessoryRecord: null,
      loadedAccessoryAsset: null,
      profileName: typeof permCfg.name === 'string' ? permCfg.name : 'Karakter Impor ZIP',
      characterType: inferCharacterType(permCfg.characterType, snap.bodyProfile),
      thumbnail: '',
    };
  }

  const charRaw = JSON.parse(decoder.decode(entries.get(charJsonPath)!)) as Record<string, unknown>;
  const base = createDefaultStudioSession();
  const snap = sanitizeSessionSnapshot({
    ...base,
    ...charRaw,
    version: 3,
    updatedAt: Date.now(),
  });

  const assetsObj =
    charRaw.assets && typeof charRaw.assets === 'object'
      ? (charRaw.assets as Record<string, unknown>)
      : {};

  const hasExplicitHairFlag =
    'hairGlbPath' in assetsObj || 'hairGlbPath' in (manifest ?? {});
  const explicitHairPath =
    (typeof assetsObj.hairGlbPath === 'string' && assetsObj.hairGlbPath) ||
    (typeof manifest?.hairGlbPath === 'string' && manifest.hairGlbPath) ||
    null;

  const glbPath =
    explicitHairPath ||
    (hasExplicitHairFlag
      ? null
      : Array.from(entries.keys()).find((k) => {
          const low = k.toLowerCase();
          return (
            low.endsWith('.glb') &&
            (low.startsWith('assets/hair/') ||
              (!low.startsWith('assets/model/') &&
                !low.startsWith('assets/head/') &&
                !low.startsWith('assets/clothing/') &&
                !low.startsWith('assets/accessories/')))
          );
        }) || null);

  let glbRecord: StoredGlbHairRecord | null = null;
  let loadedAsset: LoadedExternalHairAsset | null = null;

  if (glbPath && entries.has(glbPath)) {
    const glbBytes = entries.get(glbPath)!;
    if (glbBytes.byteLength > 0 && isValidGltfOrGlbBuffer(glbBytes)) {
      const ab = glbBytes.slice().buffer;
      const fileName =
        (typeof assetsObj.hairFileName === 'string' && assetsObj.hairFileName) ||
        snap.externalConfig.fileName ||
        glbPath.split('/').pop() ||
        'imported-hair.glb';
      loadedAsset = await loadExternalHairFromBuffer(ab.slice(0), fileName);
      const assignedId = `glb-zip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const mergedCfg = sanitizeExternalHairConfig({
        ...snap.externalConfig,
        enabled: true,
        activeId: assignedId,
        fileName,
      });
      glbRecord = {
        id: assignedId,
        name:
          (typeof assetsObj.hairAssetName === 'string' && assetsObj.hairAssetName) ||
          cleanGlbDisplayName(fileName),
        fileName,
        mimeType:
          (typeof assetsObj.hairMimeType === 'string' && assetsObj.hairMimeType) ||
          'model/gltf-binary',
        buffer: ab,
        config: mergedCfg,
        thumbnail: '',
        isPermanentSource: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      snap.externalConfig = mergedCfg;
    } else {
      snap.externalConfig = { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
    }
  } else {
    snap.externalConfig = { ...DEFAULT_EXTERNAL_HAIR_CONFIG };
  }

  // Extract raw Custom Clothing GLB if present (preserve exact saved XYZ fit without re-running Auto-Fit!)
  const clothingSpecBytes = entries.get('assets/clothing/clothing-spec.json');
  const clothingSpecRaw = clothingSpecBytes
    ? (JSON.parse(decoder.decode(clothingSpecBytes)) as Record<string, unknown>)
    : null;
  const rawClothZipPath =
    (typeof assetsObj.clothingGlbPath === 'string' && assetsObj.clothingGlbPath) ||
    (typeof manifest?.clothingGlbPath === 'string' && manifest.clothingGlbPath) ||
    (typeof clothingSpecRaw?.rawClothingGlbPath === 'string' && clothingSpecRaw.rawClothingGlbPath) ||
    null;

  let clothingRecord: ModularBinaryAsset | null = null;
  if (rawClothZipPath && entries.has(rawClothZipPath)) {
    const clothBytes = entries.get(rawClothZipPath)!;
    if (clothBytes.byteLength > 0 && isValidGltfOrGlbBuffer(clothBytes)) {
      const clothIdRaw =
        (typeof assetsObj.clothingAssetId === 'string' && assetsObj.clothingAssetId) ||
        (typeof clothingSpecRaw?.clothingAssetId === 'string' && clothingSpecRaw.clothingAssetId) ||
        snap.outfitStyle;
      const clothId = isCustomClothingId(clothIdRaw)
        ? clothIdRaw
        : `custom_cloth_zip_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const clothFileName =
        (typeof assetsObj.clothingFileName === 'string' && assetsObj.clothingFileName) ||
        (typeof clothingSpecRaw?.clothingFileName === 'string' && clothingSpecRaw.clothingFileName) ||
        rawClothZipPath.split('/').pop() ||
        'imported-clothing.glb';
      clothingRecord = {
        assetId: clothId,
        fileName: clothFileName,
        mimeType:
          (typeof assetsObj.clothingMimeType === 'string' && assetsObj.clothingMimeType) ||
          'model/gltf-binary',
        buffer: clothBytes.slice().buffer,
      };
      snap.outfitStyle = clothId;
      const importedFit =
        clothingSpecRaw?.customFit && typeof clothingSpecRaw.customFit === 'object'
          ? sanitizeCustomClothingFit(clothingSpecRaw.customFit as Partial<CustomClothingFitConfig>)
          : snap.customOutfitFitMap?.[clothIdRaw];
      if (importedFit) {
        snap.customOutfitFitMap = {
          ...(snap.customOutfitFitMap ?? {}),
          [clothId]: sanitizeCustomClothingFit(importedFit),
        };
      }
    }
  }

  // Extract raw External GLB Accessory if present (preserve exact XYZ transform without re-running Auto-Fit!)
  const accSpecBytes = entries.get('assets/accessories/accessory-spec.json');
  const accSpecRaw = accSpecBytes
    ? (JSON.parse(decoder.decode(accSpecBytes)) as Record<string, unknown>)
    : null;
  const rawAccZipPath =
    (typeof assetsObj.externalAccessoryGlbPath === 'string' && assetsObj.externalAccessoryGlbPath) ||
    (typeof manifest?.externalAccessoryGlbPath === 'string' && manifest.externalAccessoryGlbPath) ||
    (typeof accSpecRaw?.externalAccessoryGlbPath === 'string' && accSpecRaw.externalAccessoryGlbPath) ||
    null;

  let accessoryRecord: StoredGlbAccessoryRecord | null = null;
  let loadedAccessoryAsset: LoadedExternalAccessoryAsset | null = null;
  if (rawAccZipPath && entries.has(rawAccZipPath)) {
    const accBytes = entries.get(rawAccZipPath)!;
    if (accBytes.byteLength > 0 && isValidGltfOrGlbBuffer(accBytes)) {
      const ab = accBytes.slice().buffer;
      const fileName =
        (typeof assetsObj.externalAccessoryFileName === 'string' && assetsObj.externalAccessoryFileName) ||
        (typeof accSpecRaw?.externalAccessoryFileName === 'string' && accSpecRaw.externalAccessoryFileName) ||
        snap.externalAccessoryConfig?.fileName ||
        rawAccZipPath.split('/').pop() ||
        'imported-accessory.glb';
      loadedAccessoryAsset = await loadGltfAccessoryFromBuffer(ab.slice(0), fileName);
      const assignedAccId = `acc-zip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const mergedAccCfg = sanitizeExternalAccessoryConfig({
        ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
        ...(snap.externalAccessoryConfig ?? {}),
        ...((accSpecRaw?.externalAccessoryConfig as Record<string, unknown> | undefined) ?? {}),
        enabled: true,
        activeId: assignedAccId,
        fileName,
      });
      accessoryRecord = {
        id: assignedAccId,
        name:
          (typeof assetsObj.externalAccessoryName === 'string' && assetsObj.externalAccessoryName) ||
          (typeof accSpecRaw?.externalAccessoryName === 'string' && accSpecRaw.externalAccessoryName) ||
          cleanAccessoryDisplayName(fileName),
        fileName,
        mimeType:
          (typeof assetsObj.externalAccessoryMimeType === 'string' && assetsObj.externalAccessoryMimeType) ||
          'model/gltf-binary',
        buffer: ab,
        config: mergedAccCfg,
        thumbnail: '',
        isPermanentSource: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      snap.externalAccessoryConfig = mergedAccCfg;
    }
  }

  const thumbPath =
    (typeof assetsObj.thumbnailPath === 'string' && assetsObj.thumbnailPath) ||
    (typeof manifest?.thumbnailPath === 'string' && manifest.thumbnailPath) ||
    (entries.has('assets/thumbnail.png') ? 'assets/thumbnail.png' : null);

  let thumbnail = '';
  if (thumbPath && entries.has(thumbPath)) {
    thumbnail = uint8ToDataUrl(entries.get(thumbPath)!, 'image/png');
  }

  const importedLocked = Boolean(charRaw.locked);
  const importedLockedVer =
    typeof charRaw.lockedVersion === 'number' && Number.isFinite(charRaw.lockedVersion)
      ? charRaw.lockedVersion
      : importedLocked
      ? 1
      : 0;
  const importedStorageVer =
    typeof charRaw.storageVersion === 'number' && Number.isFinite(charRaw.storageVersion)
      ? charRaw.storageVersion
      : 1;
  const importedLockedSnap = sanitizeLockedSnapshot(charRaw.lastLockedSnapshot);

  return {
    snapshot: snap,
    glbRecord,
    loadedAsset,
    clothingRecord,
    accessoryRecord,
    loadedAccessoryAsset,
    profileName:
      (typeof charRaw.name === 'string' && charRaw.name.trim()) ||
      (typeof manifest?.characterName === 'string' && manifest.characterName.trim()) ||
      file.name.replace(/\.zip$/i, ''),
    characterType: inferCharacterType(
      charRaw.characterType ?? manifest?.characterType,
      snap.bodyProfile
    ),
    thumbnail,
    locked: importedLocked,
    lockedVersion: importedLockedVer,
    storageVersion: importedStorageVer,
    lastLockedSnapshot: importedLockedSnap,
  };
}

export interface CommitPermanentSourceOptions {
  commitLock?: boolean;
  lockToggleOnly?: boolean;
  skipUnchangedAssets?: boolean;
  expectedStorageVersion?: number;
  allowRecreate?: boolean;
  clothingRecord?: ModularBinaryAsset | null;
  accessoryRecord?: StoredGlbAccessoryRecord | null;
}

const uploadedCharacterAssetShaCache = new Map<string, string>();
const characterCommitQueues = new Map<string, Promise<unknown>>();

function enqueueCharacterCommit<T>(id: string, task: () => Promise<T>): Promise<T> {
  const prev = characterCommitQueues.get(id) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(task);
  const cleanup = next.finally(() => {
    if (characterCommitQueues.get(id) === cleanup) {
      characterCommitQueues.delete(id);
    }
  });
  characterCommitQueues.set(id, cleanup);
  return next;
}

export function clearCharacterAssetUploadCache(charId?: string): void {
  if (!charId) {
    uploadedCharacterAssetShaCache.clear();
    return;
  }
  for (const key of Array.from(uploadedCharacterAssetShaCache.keys())) {
    if (key.startsWith(`${charId}::`)) {
      uploadedCharacterAssetShaCache.delete(key);
    }
  }
}

async function computeBufferFingerprint(buffer: ArrayBuffer): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      const bytes = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
      }
      return hex;
    }
  } catch {
    // fallback below
  }
  const bytes = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = bytes.length >>> 0;
  const step = Math.max(1, Math.floor(bytes.length / 4096));
  for (let i = 0; i < bytes.length; i += step) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 31) + bytes[i]) >>> 0;
  }
  return `fb-${bytes.length}-${h1.toString(16)}-${h2.toString(16)}`;
}

async function computeTextFingerprint(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  return computeBufferFingerprint(encoded.buffer);
}

export async function commitPermanentSourceCharacter(
  preset: CharacterPreset,
  glbRecord: StoredGlbHairRecord | null,
  options: CommitPermanentSourceOptions = {}
): Promise<{
  ok: boolean;
  persistedToSource: boolean;
  filePersistenceSupported?: boolean;
  isPermanentSource?: boolean;
  assetIntegrity?: CharacterAssetIntegrity;
  storageVersion?: number;
  lockedVersion?: number;
  glbAssetUrl?: string | null;
  clothingGlbAssetUrl?: string | null;
  accessoryGlbAssetUrl?: string | null;
  error?: string;
}> {
  if (!preset.id) {
    return {
      ok: false,
      persistedToSource: false,
      error: 'ID karakter tidak valid.',
    };
  }
  if (LEGACY_KIBO_CHARACTER_ID_SET.has(preset.id)) {
    return {
      ok: false,
      persistedToSource: false,
      error: 'ID karakter lama sudah digantikan oleh profil permanen terbaru.',
    };
  }
  if (!options.allowRecreate && getDeletedCharacterIdsSync().has(preset.id)) {
    return {
      ok: false,
      persistedToSource: false,
      error: 'Karakter sudah dihapus secara permanen.',
    };
  }
  if (preset.locked && !options.commitLock && !options.lockToggleOnly) {
    return {
      ok: false,
      persistedToSource: false,
      error: 'Karakter sedang terkunci. Buka kunci terlebih dahulu sebelum mengubah data permanen.',
    };
  }

  return enqueueCharacterCommit(preset.id, async () => {
    if (!options.allowRecreate && getDeletedCharacterIdsSync().has(preset.id)) {
      return {
        ok: false,
        persistedToSource: false,
        error: 'Karakter sudah dihapus secara permanen.',
      };
    }
    const bodyProfile = sanitizeBodyProfile(preset.bodyProfile);
    const characterType = inferCharacterType(preset.characterType, bodyProfile);
    const outfitId = sanitizeOutfitId(preset.outfitStyle);
    const extCfg = sanitizeExternalHairConfig(preset.externalConfig);
    const extAccCfg = sanitizeExternalAccessoryConfig(preset.externalAccessoryConfig);

    const hasGlb = Boolean(
      extCfg.enabled &&
        glbRecord &&
        glbRecord.buffer.byteLength > 0 &&
        isValidGltfOrGlbBuffer(glbRecord.buffer)
    );
    const hairSourceAssetUrl =
      (glbRecord?.assetUrl && !glbRecord.assetUrl.startsWith('blob:') ? glbRecord.assetUrl : null) ??
      (preset.glbAssetUrl && !preset.glbAssetUrl.startsWith('blob:') ? preset.glbAssetUrl : null);

    const clothRec = options.clothingRecord ?? preset.clothingRecord ?? null;
    const hasClothGlb = Boolean(
      isCustomClothingId(outfitId) &&
        clothRec &&
        clothRec.buffer.byteLength > 0 &&
        isValidGltfOrGlbBuffer(clothRec.buffer)
    );
    const clothingSourceAssetUrl =
      preset.clothingGlbAssetUrl && !preset.clothingGlbAssetUrl.startsWith('blob:')
        ? preset.clothingGlbAssetUrl
        : null;

    const accRec = options.accessoryRecord ?? preset.accessoryRecord ?? null;
    const hasAccGlb = Boolean(
      extAccCfg.enabled &&
        accRec &&
        accRec.buffer.byteLength > 0 &&
        isValidGltfOrGlbBuffer(accRec.buffer)
    );
    const accessorySourceAssetUrl =
      (accRec?.assetUrl && !accRec.assetUrl.startsWith('blob:') ? accRec.assetUrl : null) ??
      (preset.accessoryGlbAssetUrl && !preset.accessoryGlbAssetUrl.startsWith('blob:')
        ? preset.accessoryGlbAssetUrl
        : null);

    const {
      glbRecord: _omitGlb,
      clothingRecord: _omitCloth,
      accessoryRecord: _omitAcc,
      thumbnail: thumbDataUrl,
      ...meta
    } = preset;

    const hasThumb = Boolean(
      !options.lockToggleOnly && thumbDataUrl && thumbDataUrl.startsWith('data:image/')
    );

    const [hairSha, clothSha, accSha, thumbSha] = await Promise.all([
      hasGlb && glbRecord ? computeBufferFingerprint(glbRecord.buffer) : Promise.resolve(null),
      hasClothGlb && clothRec ? computeBufferFingerprint(clothRec.buffer) : Promise.resolve(null),
      hasAccGlb && accRec ? computeBufferFingerprint(accRec.buffer) : Promise.resolve(null),
      hasThumb && thumbDataUrl ? computeTextFingerprint(thumbDataUrl) : Promise.resolve(null),
    ]);

    const hairCacheKey = `${preset.id}::hair::${glbRecord?.id ?? 'none'}`;
    const clothCacheKey = `${preset.id}::clothing::${outfitId}`;
    const accCacheKey = `${preset.id}::accessory::${accRec?.id ?? 'none'}`;
    const thumbCacheKey = `${preset.id}::thumb`;

    const characterPayload = {
      ...meta,
      id: preset.id,
      name: preset.name,
      characterType,
      bodyProfile,
      bodyScale: sanitizeBodyScale(preset.bodyScale),
      skinColor: sanitizeSkinColor(preset.skinColor, '#ecc0a3'),
      outfitStyle: outfitId,
      outfitFitting: sanitizeOutfitFitting(preset.outfitFitting),
      ...(preset.outfitFittingMap ? { outfitFittingMap: sanitizeOutfitFittingMap(preset.outfitFittingMap) } : {}),
      ...(preset.customOutfitFitMap ? { customOutfitFitMap: sanitizeCustomClothingFitMap(preset.customOutfitFitMap) } : {}),
      externalConfig: hasGlb && glbRecord
        ? sanitizeExternalHairConfig({
            ...extCfg,
            enabled: true,
            activeId: glbRecord.id,
            fileName: glbRecord.fileName,
          })
        : extCfg.enabled
        ? extCfg
        : { ...DEFAULT_EXTERNAL_HAIR_CONFIG },
      externalAccessoryConfig: hasAccGlb && accRec
        ? sanitizeExternalAccessoryConfig({
            ...extAccCfg,
            enabled: true,
            activeId: accRec.id,
            fileName: accRec.fileName,
          })
        : extAccCfg.enabled
        ? extAccCfg
        : { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG },
      createdAt: preset.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };

    const sendSaveRequest = async (forceFullBinaries: boolean) => {
      const canSkipHair =
        !forceFullBinaries &&
        Boolean(hairSha) &&
        uploadedCharacterAssetShaCache.get(hairCacheKey) === hairSha &&
        Boolean(hairSourceAssetUrl && hairSourceAssetUrl.includes(`/assets/characters/${preset.id}/`));
      const canSkipCloth =
        !forceFullBinaries &&
        Boolean(clothSha) &&
        uploadedCharacterAssetShaCache.get(clothCacheKey) === clothSha &&
        Boolean(clothingSourceAssetUrl && clothingSourceAssetUrl.includes(`/assets/characters/${preset.id}/`));
      const canSkipAcc =
        !forceFullBinaries &&
        Boolean(accSha) &&
        uploadedCharacterAssetShaCache.get(accCacheKey) === accSha &&
        Boolean(accessorySourceAssetUrl && accessorySourceAssetUrl.includes(`/assets/characters/${preset.id}/`));
      const canSkipThumb =
        !forceFullBinaries &&
        Boolean(thumbSha) &&
        uploadedCharacterAssetShaCache.get(thumbCacheKey) === thumbSha;

      const glbBase64 =
        hasGlb && glbRecord && !options.lockToggleOnly && !canSkipHair
          ? arrayBufferToBase64(glbRecord.buffer)
          : null;
      const clothingGlbBase64 =
        hasClothGlb && clothRec && !options.lockToggleOnly && !canSkipCloth
          ? arrayBufferToBase64(clothRec.buffer)
          : null;
      const accessoryGlbBase64 =
        hasAccGlb && accRec && !options.lockToggleOnly && !canSkipAcc
          ? arrayBufferToBase64(accRec.buffer)
          : null;
      const thumbnailPngBase64 =
        hasThumb && !canSkipThumb ? thumbDataUrl : null;

      const res = await fetch('/api/permanent-characters/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          character: characterPayload,
          glbBase64,
          glbFileName: hasGlb && glbRecord ? glbRecord.fileName : extCfg.fileName ?? null,
          hairSha256: hairSha,
          hairSourceAssetUrl,
          clothingGlbBase64,
          clothingGlbFileName:
            hasClothGlb && clothRec
              ? clothRec.fileName
              : preset.lastLockedSnapshot?.clothingAssetMeta?.fileName ?? null,
          clothingSha256: clothSha,
          clothingSourceAssetUrl,
          accessoryGlbBase64,
          accessoryGlbFileName:
            hasAccGlb && accRec
              ? accRec.fileName
              : extAccCfg.fileName ??
                preset.lastLockedSnapshot?.accessoryAssetMeta?.fileName ??
                null,
          accessorySha256: accSha,
          accessorySourceAssetUrl,
          thumbnailPngBase64,
          thumbnailSha256: thumbSha,
          expectExistingFiles: Boolean(
            !options.lockToggleOnly && (canSkipHair || canSkipCloth || canSkipAcc)
          ),
          commitLock: Boolean(options.commitLock),
          lockToggleOnly: Boolean(options.lockToggleOnly),
          ...(options.allowRecreate ? { allowRecreate: true } : {}),
          ...(typeof options.expectedStorageVersion === 'number'
            ? { expectedStorageVersion: options.expectedStorageVersion }
            : {}),
        }),
      });
      const text = await res.text().catch(() => '');
      let data: {
        ok?: boolean;
        persistedToSource?: boolean;
        filePersistenceSupported?: boolean;
        needsBinaryReupload?: boolean;
        isPermanentSource?: boolean;
        assetIntegrity?: CharacterAssetIntegrity;
        storageVersion?: number;
        lockedVersion?: number;
        glbAssetUrl?: string | null;
        clothingGlbAssetUrl?: string | null;
        accessoryGlbAssetUrl?: string | null;
        error?: string;
      } = {};
      try {
        data = text ? (JSON.parse(text) as typeof data) : {};
      } catch {
        data = { error: text };
      }
      return { res, text, data };
    };

    try {
      let attempt = await sendSaveRequest(!options.skipUnchangedAssets && !options.lockToggleOnly);
      if (attempt.res.status === 422 && attempt.data.needsBinaryReupload) {
        clearCharacterAssetUploadCache(preset.id);
        attempt = await sendSaveRequest(true);
      }

      const { res, text, data } = attempt;
      if (!res.ok) {
        return {
          ok: false,
          persistedToSource: false,
          error: data.error || text || `HTTP ${res.status}`,
        };
      }

      if (data.persistedToSource) {
        if (hairSha && data.glbAssetUrl) {
          uploadedCharacterAssetShaCache.set(hairCacheKey, hairSha);
        }
        if (clothSha && data.clothingGlbAssetUrl) {
          uploadedCharacterAssetShaCache.set(clothCacheKey, clothSha);
        }
        if (accSha && data.accessoryGlbAssetUrl) {
          uploadedCharacterAssetShaCache.set(accCacheKey, accSha);
        }
        if (thumbSha) {
          uploadedCharacterAssetShaCache.set(thumbCacheKey, thumbSha);
        }
      }

      return {
        ok: Boolean(data.ok),
        persistedToSource: Boolean(data.persistedToSource),
        ...(typeof data.filePersistenceSupported === 'boolean'
          ? { filePersistenceSupported: data.filePersistenceSupported }
          : {}),
        ...(typeof data.isPermanentSource === 'boolean'
          ? { isPermanentSource: data.isPermanentSource }
          : {}),
        ...(data.assetIntegrity ? { assetIntegrity: data.assetIntegrity } : {}),
        ...(typeof data.storageVersion === 'number' ? { storageVersion: data.storageVersion } : {}),
        ...(typeof data.lockedVersion === 'number' ? { lockedVersion: data.lockedVersion } : {}),
        ...(data.glbAssetUrl !== undefined ? { glbAssetUrl: data.glbAssetUrl } : {}),
        ...(data.clothingGlbAssetUrl !== undefined
          ? { clothingGlbAssetUrl: data.clothingGlbAssetUrl }
          : {}),
        ...(data.accessoryGlbAssetUrl !== undefined
          ? { accessoryGlbAssetUrl: data.accessoryGlbAssetUrl }
          : {}),
        ...(data.error ? { error: data.error } : {}),
      };
    } catch (err) {
      return {
        ok: false,
        persistedToSource: false,
        error: err instanceof Error ? err.message : 'Gagal menghubungi server.',
      };
    }
  });
}

export async function removePermanentSourceCharacter(
  id: string
): Promise<{
  ok: boolean;
  status?: number;
  persistedToSource?: boolean;
  deletedCharacterIds?: string[];
  error?: string;
}> {
  try {
    const res = await fetch(`/api/permanent-characters/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const text = await res.text().catch(() => '');
    type DeleteCharacterResponse = {
      ok?: boolean;
      persistedToSource?: boolean;
      deletedCharacterIds?: unknown[];
      error?: string;
    };
    let parsed: DeleteCharacterResponse | null = null;
    try {
      parsed = text ? (JSON.parse(text) as DeleteCharacterResponse) : null;
    } catch {
      parsed = null;
    }
    if (res.ok || res.status === 404 || res.status === 410) {
      clearCharacterAssetUploadCache(id);
      const deletedCharacterIds = Array.isArray(parsed?.deletedCharacterIds)
        ? parsed.deletedCharacterIds.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        : undefined;
      return {
        ok: true,
        status: res.status,
        persistedToSource: Boolean(parsed?.persistedToSource),
        ...(deletedCharacterIds ? { deletedCharacterIds } : {}),
      };
    }
    return {
      ok: false,
      status: res.status,
      error: parsed?.error || text || `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi server.',
    };
  }
}


