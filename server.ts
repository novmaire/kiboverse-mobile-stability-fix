import express from 'express';
import crypto from 'node:crypto';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || process.argv.includes('--production');

const PUBLIC_ASSETS_DIR_PATH = path.resolve(__dirname, 'public/assets');
const PERMANENT_CHARACTERS_JSON_PATH = path.resolve(__dirname, 'src/studio/permanentCharacters.json');
const DELETED_CHARACTERS_JSON_PATH = path.resolve(__dirname, 'src/studio/deletedCharacters.json');
const PERMANENT_CHARACTER_CONFIG_PATH = path.resolve(__dirname, 'src/studio/permanentCharacterConfig.json');
const PERMANENT_LIBRARY_JSON_PATH = path.resolve(__dirname, 'src/studio/permanentLibrary.json');
const DELETED_EPISODES_JSON_PATH = path.resolve(__dirname, 'src/studio/deletedEpisodes.json');
const HAIR_DIR_PATH = path.resolve(__dirname, 'public/assets/hair');
const CHARACTERS_DIR_PATH = path.resolve(__dirname, 'public/assets/characters');
const LIBRARY_DIR_PATH = path.resolve(__dirname, 'public/assets/library');
const CLOTHING_CATALOG_JSON_PATH = path.resolve(__dirname, 'public/assets/catalog/clothing/catalog.json');
const EPISODES_DIR_PATH = path.resolve(__dirname, 'public/assets/episodes');
const DIST_DIR_PATH = path.resolve(__dirname, 'dist');

const PROTECTED_BUILTIN_CLOTHING_IDS = new Set([
  'lumi_pastel_default',
  'vintage_plaid_streetwear',
  'black_ny_layered_streetwear',
  'pink_sweater_baggy_denim',
  'navy_hoodie_soft_wide_pants',
  'yellow_blue_raglan_88',
  'peanuts_varsity_casual',
  'black_flame_hoodie',
  'builtin_acc_clips',
  'builtin_acc_bows',
  'builtin_acc_flowers',
  'builtin_acc_headband',
  'builtin_acc_bonnet',
  'builtin_acc_hat',
  'builtin_acc_headphones',
]);

const ALLOWED_SIDECAR_EXTS = new Set(['.bin', '.png', '.jpg', '.jpeg', '.webp']);

const STANDARD_LUMI_ID = 'builtin-lumi-standar-utama';
const LUMI_HAIR_ASSET_ID = 'glb-1797205760610-y9qq4';
const KIBO_HAIR_ASSET_ID = 'glb-zip-1797480322061-qhja';
const LEGACY_KIBO_IDS = new Set([
  'char-kibo-permanent',
  'char-1797459411552-70rus',
  'char-1797464214688-jmcfa',
  'char-1797409686101-yhmxs',
]);
const CHARACTER_REGISTRY_QUEUE_KEY = '__character_registry__';
const LIBRARY_REGISTRY_QUEUE_KEY = '__library_registry__';

const VALID_LIBRARY_CATEGORIES = new Set([
  'face',
  'head',
  'hair',
  'clothing',
  'accessory',
  'body',
  'character',
]);

const STORAGE_SCHEMA_VERSION = 8;

interface SavePermanentCharacterPayload {
  character?: Record<string, unknown>;
  glbBase64?: string | null;
  glbFileName?: string | null;
  hairSha256?: string | null;
  hairSourceAssetUrl?: string | null;
  clothingGlbBase64?: string | null;
  clothingGlbFileName?: string | null;
  clothingSha256?: string | null;
  clothingSourceAssetUrl?: string | null;
  accessoryGlbBase64?: string | null;
  accessoryGlbFileName?: string | null;
  accessorySha256?: string | null;
  accessorySourceAssetUrl?: string | null;
  thumbnailPngBase64?: string | null;
  thumbnailSha256?: string | null;
  expectExistingFiles?: boolean;
  commitLock?: boolean;
  lockToggleOnly?: boolean;
  expectedStorageVersion?: number;
  allowRecreate?: boolean;
}

interface SaveLibraryItemPayload {
  item?: Record<string, unknown>;
  allowRecreate?: boolean;
  binaries?: Array<{
    assetId: string;
    fileName: string;
    mimeType: string;
    dataBase64?: string;
    sha256?: string | null;
    sourceAssetUrl?: string | null;
  }>;
}

interface ExtractedGltfMaterial {
  index: number;
  name: string;
  baseColorFactor: number[] | null;
  metallicFactor: number | null;
  roughnessFactor: number | null;
  alphaMode: string;
  doubleSided: boolean;
  emissiveFactor: number[] | null;
  baseColorTextureIndex: number | null;
  normalTextureIndex: number | null;
  metallicRoughnessTextureIndex: number | null;
}

interface ExtractedGltfTexture {
  index: number;
  name: string;
  sourceImageIndex: number | null;
  mimeType: string;
  uri: string | null;
  embeddedInBinary: boolean;
  byteLength: number | null;
  extractedFile?: string | null;
}

interface ExtractedTextureBlob {
  fileName: string;
  mimeType: string;
  bytes: Buffer;
}

interface InspectedGlbResult {
  valid: boolean;
  format: 'glb' | 'gltf' | 'invalid';
  byteLength: number;
  sha256: string;
  generator: string | null;
  version: string | null;
  meshNames: string[];
  hasSkins: boolean;
  materials: ExtractedGltfMaterial[];
  textures: ExtractedGltfTexture[];
  extractedTextureFiles: ExtractedTextureBlob[];
}

function sanitizeSafeSlug(rawId: unknown): string | null {
  if (typeof rawId !== 'string') return null;
  const trimmed = rawId.trim();
  if (!/^[a-z0-9][a-z0-9_.:-]{0,127}$/i.test(trimmed)) return null;
  if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) return null;
  return trimmed.replace(/[:]/g, '_');
}

function sanitizeSafeFileName(rawName: unknown, fallback: string): string {
  if (typeof rawName !== 'string') return fallback;
  const base = path.basename(rawName.trim()).replace(/[^a-zA-Z0-9._\-]/g, '_');
  return base || fallback;
}

function stripBlobUrls<T>(input: T): T {
  if (typeof input === 'string') {
    return (input.startsWith('blob:') ? '' : input) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => stripBlobUrls(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      out[k] = stripBlobUrls(v);
    }
    return out as T;
  }
  return input;
}

function looksLikeHtmlOrTextError(bytes: Buffer): boolean {
  const sample = bytes.subarray(0, Math.min(bytes.byteLength, 160)).toString('utf8').trimStart().toLowerCase();
  return (
    sample.startsWith('<!doctype') ||
    sample.startsWith('<html') ||
    sample.startsWith('<head') ||
    sample.startsWith('<script') ||
    sample.startsWith('not found')
  );
}

function isValidGltfOrGlbBuffer(bytes: Buffer | null | undefined, fileName?: string): boolean {
  if (!bytes || bytes.byteLength < 12) return false;
  if (looksLikeHtmlOrTextError(bytes)) return false;

  // Binary GLB magic 'glTF' = 0x46546C67
  if (
    bytes[0] === 0x67 &&
    bytes[1] === 0x6c &&
    bytes[2] === 0x54 &&
    bytes[3] === 0x46
  ) {
    const version = bytes.readUInt32LE(4);
    const declaredLength = bytes.readUInt32LE(8);
    if (version < 1 || version > 2) return false;
    if (declaredLength < 12 || declaredLength > bytes.byteLength + 64) return false;
    return true;
  }

  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.glb')) return false;

  try {
    const text = bytes.toString('utf8');
    if (!text.trimStart().startsWith('{')) return false;
    const parsed = JSON.parse(text) as { asset?: unknown };
    return Boolean(parsed && typeof parsed === 'object' && parsed.asset && typeof parsed.asset === 'object');
  } catch {
    return false;
  }
}

function mimeTypeToExt(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('ktx')) return 'ktx2';
  return 'bin';
}

function inspectGlbAndExtractTextures(bytes: Buffer, fileName?: string): InspectedGlbResult {
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  if (!isValidGltfOrGlbBuffer(bytes, fileName)) {
    return {
      valid: false,
      format: 'invalid',
      byteLength: bytes.byteLength,
      sha256,
      generator: null,
      version: null,
      meshNames: [],
      hasSkins: false,
      materials: [],
      textures: [],
      extractedTextureFiles: [],
    };
  }

  let format: 'glb' | 'gltf' = 'gltf';
  let jsonDoc: Record<string, unknown> | null = null;
  let binChunk: Buffer | null = null;

  if (bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46) {
    format = 'glb';
    let offset = 12;
    while (offset + 8 <= bytes.byteLength) {
      const chunkLen = bytes.readUInt32LE(offset);
      const chunkType = bytes.readUInt32LE(offset + 4);
      const dataStart = offset + 8;
      const dataEnd = Math.min(bytes.byteLength, dataStart + chunkLen);
      if (chunkType === 0x4e4f534a && !jsonDoc) {
        try {
          jsonDoc = JSON.parse(bytes.subarray(dataStart, dataEnd).toString('utf8')) as Record<string, unknown>;
        } catch {
          jsonDoc = null;
        }
      } else if (chunkType === 0x004e4942 && !binChunk) {
        binChunk = bytes.subarray(dataStart, dataEnd);
      }
      offset = dataStart + chunkLen;
      if (chunkLen === 0) break;
    }
  } else {
    try {
      jsonDoc = JSON.parse(bytes.toString('utf8')) as Record<string, unknown>;
    } catch {
      jsonDoc = null;
    }
  }

  if (!jsonDoc || typeof jsonDoc !== 'object') {
    return {
      valid: format === 'glb',
      format,
      byteLength: bytes.byteLength,
      sha256,
      generator: null,
      version: null,
      meshNames: [],
      hasSkins: false,
      materials: [],
      textures: [],
      extractedTextureFiles: [],
    };
  }

  const assetObj = (jsonDoc.asset && typeof jsonDoc.asset === 'object' ? jsonDoc.asset : {}) as Record<string, unknown>;
  const rawMeshes = Array.isArray(jsonDoc.meshes) ? (jsonDoc.meshes as Array<Record<string, unknown>>) : [];
  const rawMaterials = Array.isArray(jsonDoc.materials) ? (jsonDoc.materials as Array<Record<string, unknown>>) : [];
  const rawTextures = Array.isArray(jsonDoc.textures) ? (jsonDoc.textures as Array<Record<string, unknown>>) : [];
  const rawImages = Array.isArray(jsonDoc.images) ? (jsonDoc.images as Array<Record<string, unknown>>) : [];
  const rawBufferViews = Array.isArray(jsonDoc.bufferViews)
    ? (jsonDoc.bufferViews as Array<Record<string, unknown>>)
    : [];

  const materials: ExtractedGltfMaterial[] = rawMaterials.map((m, index) => {
    const pbr = (m?.pbrMetallicRoughness && typeof m.pbrMetallicRoughness === 'object'
      ? m.pbrMetallicRoughness
      : {}) as Record<string, unknown>;
    const normalTex = (m?.normalTexture && typeof m.normalTexture === 'object' ? m.normalTexture : null) as Record<
      string,
      unknown
    > | null;
    const baseColorTex = (pbr.baseColorTexture && typeof pbr.baseColorTexture === 'object'
      ? pbr.baseColorTexture
      : null) as Record<string, unknown> | null;
    const mrTex = (pbr.metallicRoughnessTexture && typeof pbr.metallicRoughnessTexture === 'object'
      ? pbr.metallicRoughnessTexture
      : null) as Record<string, unknown> | null;
    return {
      index,
      name: typeof m?.name === 'string' && m.name ? m.name : `material_${index}`,
      baseColorFactor: Array.isArray(pbr.baseColorFactor) ? (pbr.baseColorFactor as number[]) : null,
      metallicFactor: typeof pbr.metallicFactor === 'number' ? pbr.metallicFactor : null,
      roughnessFactor: typeof pbr.roughnessFactor === 'number' ? pbr.roughnessFactor : null,
      alphaMode: typeof m?.alphaMode === 'string' ? m.alphaMode : 'OPAQUE',
      doubleSided: Boolean(m?.doubleSided),
      emissiveFactor: Array.isArray(m?.emissiveFactor) ? (m.emissiveFactor as number[]) : null,
      baseColorTextureIndex: typeof baseColorTex?.index === 'number' ? baseColorTex.index : null,
      normalTextureIndex: typeof normalTex?.index === 'number' ? normalTex.index : null,
      metallicRoughnessTextureIndex: typeof mrTex?.index === 'number' ? mrTex.index : null,
    };
  });

  const extractedTextureFiles: ExtractedTextureBlob[] = [];
  const extractedNameByImageIdx = new Map<number, string>();

  rawImages.forEach((img, imgIdx) => {
    const bvIdx = typeof img?.bufferView === 'number' ? img.bufferView : null;
    const rawUri = typeof img?.uri === 'string' ? img.uri : null;
    const mime =
      typeof img?.mimeType === 'string'
        ? img.mimeType
        : rawUri?.startsWith('data:image/jpeg')
        ? 'image/jpeg'
        : rawUri?.startsWith('data:image/webp')
        ? 'image/webp'
        : 'image/png';
    const ext = mimeTypeToExt(mime);
    const baseName = sanitizeSafeFileName(img?.name || `texture_${imgIdx}`, `texture_${imgIdx}`);
    const outFileName = baseName.includes('.') ? baseName : `${baseName}.${ext}`;

    if (bvIdx !== null && binChunk && rawBufferViews[bvIdx]) {
      const bv = rawBufferViews[bvIdx];
      const bvOffset = typeof bv.byteOffset === 'number' ? bv.byteOffset : 0;
      const bvLen = typeof bv.byteLength === 'number' ? bv.byteLength : 0;
      if (bvOffset >= 0 && bvLen > 0 && bvOffset + bvLen <= binChunk.byteLength && bvLen <= 16 * 1024 * 1024) {
        extractedTextureFiles.push({
          fileName: outFileName,
          mimeType: mime,
          bytes: Buffer.from(binChunk.subarray(bvOffset, bvOffset + bvLen)),
        });
        extractedNameByImageIdx.set(imgIdx, outFileName);
      }
    } else if (rawUri && rawUri.startsWith('data:image/')) {
      const commaIdx = rawUri.indexOf(',');
      if (commaIdx > 0) {
        const imgBuf = Buffer.from(rawUri.slice(commaIdx + 1), 'base64');
        if (imgBuf.byteLength > 0 && imgBuf.byteLength <= 16 * 1024 * 1024) {
          extractedTextureFiles.push({
            fileName: outFileName,
            mimeType: mime,
            bytes: imgBuf,
          });
          extractedNameByImageIdx.set(imgIdx, outFileName);
        }
      }
    }
  });

  const textures: ExtractedGltfTexture[] = rawTextures.map((t, index) => {
    const srcIdx = typeof t?.source === 'number' ? t.source : null;
    const img = srcIdx !== null && rawImages[srcIdx] ? rawImages[srcIdx] : null;
    const bvIdx = typeof img?.bufferView === 'number' ? img.bufferView : null;
    const bv = bvIdx !== null && rawBufferViews[bvIdx] ? rawBufferViews[bvIdx] : null;
    const uri = typeof img?.uri === 'string' && !img.uri.startsWith('blob:') ? img.uri : null;
    const mimeType =
      typeof img?.mimeType === 'string'
        ? img.mimeType
        : uri?.startsWith('data:image/jpeg')
        ? 'image/jpeg'
        : 'image/png';
    return {
      index,
      name:
        (typeof t?.name === 'string' && t.name) ||
        (typeof img?.name === 'string' && img.name) ||
        `texture_${index}`,
      sourceImageIndex: srcIdx,
      mimeType,
      uri,
      embeddedInBinary: bvIdx !== null || Boolean(uri?.startsWith('data:')),
      byteLength: typeof bv?.byteLength === 'number' ? bv.byteLength : null,
      extractedFile: srcIdx !== null ? extractedNameByImageIdx.get(srcIdx) ?? null : null,
    };
  });

  return {
    valid: true,
    format,
    byteLength: bytes.byteLength,
    sha256,
    generator: typeof assetObj.generator === 'string' ? assetObj.generator : null,
    version: typeof assetObj.version === 'string' ? assetObj.version : null,
    meshNames: rawMeshes.map((m, i) => (typeof m?.name === 'string' && m.name ? m.name : `mesh_${i}`)),
    hasSkins: Array.isArray(jsonDoc.skins) && jsonDoc.skins.length > 0,
    materials,
    textures,
    extractedTextureFiles,
  };
}

function resolvePublicAssetDiskPath(assetUrl: unknown): string | null {
  if (typeof assetUrl !== 'string') return null;
  const trimmed = assetUrl.trim().split('?')[0];
  if (!trimmed.startsWith('/assets/') || trimmed.includes('..')) return null;
  const rel = trimmed.slice('/assets/'.length);
  const resolved = path.resolve(PUBLIC_ASSETS_DIR_PATH, rel);
  if (!resolved.startsWith(PUBLIC_ASSETS_DIR_PATH + path.sep)) return null;
  return resolved;
}

async function readValidGlbFromDiskUrl(assetUrl: unknown): Promise<Buffer | null> {
  const diskPath = resolvePublicAssetDiskPath(assetUrl);
  if (!diskPath || !existsSync(diskPath)) return null;
  try {
    const buf = await fs.readFile(diskPath);
    return isValidGltfOrGlbBuffer(buf, diskPath) ? buf : null;
  } catch {
    return null;
  }
}

async function verifyAssetUrlOnDisk(assetUrl: unknown, expectedKind: 'glb' | 'json' | 'any'): Promise<boolean> {
  const diskPath = resolvePublicAssetDiskPath(assetUrl);
  if (!diskPath || !existsSync(diskPath)) return false;
  try {
    const buf = await fs.readFile(diskPath);
    if (buf.byteLength === 0) return false;
    if (expectedKind === 'glb') {
      return isValidGltfOrGlbBuffer(buf, diskPath);
    }
    if (expectedKind === 'json') {
      const parsed = JSON.parse(buf.toString('utf8'));
      return Boolean(parsed && typeof parsed === 'object');
    }
    return true;
  } catch {
    return false;
  }
}

async function verifyCharacterDiskAssets(
  character: Record<string, unknown>
): Promise<{ ok: boolean; missingFiles: string[] }> {
  const missingFiles: string[] = [];
  const safeId = sanitizeSafeSlug(character.id);
  if (!safeId) {
    return { ok: false, missingFiles: ['invalid_character_id'] };
  }

  const charDir = path.resolve(CHARACTERS_DIR_PATH, safeId);
  const requiredJsonFiles = [
    path.join(charDir, 'character.json'),
    path.join(charDir, 'manifest.json'),
    path.join(charDir, 'materials', 'material-config.json'),
    path.join(charDir, 'clothing', 'clothing-spec.json'),
    path.join(charDir, 'accessories', 'accessory-spec.json'),
    path.join(charDir, 'r15', 'r15-rig-spec.json'),
  ];

  for (const file of requiredJsonFiles) {
    if (!existsSync(file)) {
      missingFiles.push(path.relative(PUBLIC_ASSETS_DIR_PATH, file));
    } else {
      try {
        const raw = await fs.readFile(file, 'utf8');
        JSON.parse(raw);
      } catch {
        missingFiles.push(path.relative(PUBLIC_ASSETS_DIR_PATH, file));
      }
    }
  }

  const extCfg = (character.externalConfig && typeof character.externalConfig === 'object'
    ? character.externalConfig
    : null) as Record<string, unknown> | null;
  const lastSnap = (character.lastLockedSnapshot && typeof character.lastLockedSnapshot === 'object'
    ? character.lastLockedSnapshot
    : null) as Record<string, unknown> | null;
  const snapExt = (lastSnap?.externalConfig && typeof lastSnap.externalConfig === 'object'
    ? lastSnap.externalConfig
    : null) as Record<string, unknown> | null;
  const needsHairGlb = Boolean(extCfg?.enabled || snapExt?.enabled);

  if (needsHairGlb) {
    const hairCandidates = [
      character.glbAssetUrl,
      (character.hairAssetMeta as Record<string, unknown> | undefined)?.assetUrl,
      (lastSnap?.hairAssetMeta as Record<string, unknown> | undefined)?.assetUrl,
      `/assets/characters/${safeId}/hair.glb`,
    ];
    let foundValidHair = false;
    for (const url of hairCandidates) {
      if (await verifyAssetUrlOnDisk(url, 'glb')) {
        foundValidHair = true;
        break;
      }
    }
    if (!foundValidHair) {
      missingFiles.push(`characters/${safeId}/hair.glb`);
    }
  }

  const outfitStyle =
    typeof character.outfitStyle === 'string'
      ? character.outfitStyle
      : typeof lastSnap?.outfitStyle === 'string'
      ? lastSnap.outfitStyle
      : '';
  if (outfitStyle.startsWith('custom:')) {
    const clothingCandidates = [
      (character.clothingAssetMeta as Record<string, unknown> | undefined)?.assetUrl,
      (lastSnap?.clothingAssetMeta as Record<string, unknown> | undefined)?.assetUrl,
      character.clothingGlbAssetUrl,
    ];
    let foundValidClothing = false;
    for (const url of clothingCandidates) {
      if (await verifyAssetUrlOnDisk(url, 'glb')) {
        foundValidClothing = true;
        break;
      }
    }
    if (!foundValidClothing) {
      missingFiles.push(`characters/${safeId}/clothing.glb`);
    }
  }

  const accExt = (character.externalAccessoryConfig && typeof character.externalAccessoryConfig === 'object'
    ? character.externalAccessoryConfig
    : null) as Record<string, unknown> | null;
  const snapAccExt = (lastSnap?.externalAccessoryConfig && typeof lastSnap.externalAccessoryConfig === 'object'
    ? lastSnap.externalAccessoryConfig
    : null) as Record<string, unknown> | null;
  if (Boolean(accExt?.enabled || snapAccExt?.enabled)) {
    const accCandidates = [
      (character.accessoryAssetMeta as Record<string, unknown> | undefined)?.assetUrl,
      (lastSnap?.accessoryAssetMeta as Record<string, unknown> | undefined)?.assetUrl,
      character.accessoryGlbAssetUrl,
    ];
    let foundValidAcc = false;
    for (const url of accCandidates) {
      if (await verifyAssetUrlOnDisk(url, 'glb')) {
        foundValidAcc = true;
        break;
      }
    }
    if (!foundValidAcc) {
      missingFiles.push(`characters/${safeId}/accessories.glb`);
    }
  }

  return { ok: missingFiles.length === 0, missingFiles };
}

async function verifyLibraryItemDiskAssets(
  item: Record<string, unknown>
): Promise<{ ok: boolean; missingFiles: string[] }> {
  const missingFiles: string[] = [];
  const safeId = sanitizeSafeSlug(item.id);
  const category = typeof item.category === 'string' ? item.category : '';
  if (!safeId || !VALID_LIBRARY_CATEGORIES.has(category)) {
    return { ok: false, missingFiles: ['invalid_library_id'] };
  }

  const itemDir = path.resolve(LIBRARY_DIR_PATH, category, safeId);
  const itemJsonPath = path.join(itemDir, 'item.json');
  if (!existsSync(itemJsonPath)) {
    missingFiles.push(path.relative(PUBLIC_ASSETS_DIR_PATH, itemJsonPath));
  }

  const assetRefs = Array.isArray(item.assetRefs)
    ? item.assetRefs.filter((r): r is string => typeof r === 'string' && r.length > 0)
    : [];
  const assetUrlMap =
    item.assetUrlMap && typeof item.assetUrlMap === 'object'
      ? (item.assetUrlMap as Record<string, { url?: string; fileName?: string }>)
      : {};

  if (assetRefs.length > 0) {
    const manifestPath = path.join(itemDir, 'manifest.json');
    if (!existsSync(manifestPath)) {
      missingFiles.push(path.relative(PUBLIC_ASSETS_DIR_PATH, manifestPath));
    }
    for (const refId of assetRefs) {
      const entry = assetUrlMap[refId];
      const url = entry?.url;
      const valid = await verifyAssetUrlOnDisk(url, 'glb');
      if (!valid) {
        missingFiles.push(`library/${category}/${safeId}/${refId}.glb`);
      }
    }
  } else if (category === 'hair' || category === 'clothing' || category === 'accessory') {
    const payload =
      item.payload && typeof item.payload === 'object'
        ? (item.payload as Record<string, unknown>)
        : {};
    const needsBinary =
      category === 'hair'
        ? Boolean((payload.externalConfig as Record<string, unknown> | undefined)?.enabled)
        : category === 'clothing'
        ? typeof payload.outfitStyle === 'string' && payload.outfitStyle.startsWith('custom:')
        : Boolean((payload.externalAccessoryConfig as Record<string, unknown> | undefined)?.enabled);
    if (needsBinary) {
      missingFiles.push(`library/${category}/${safeId}/binary.glb`);
    }
  }

  return { ok: missingFiles.length === 0, missingFiles };
}

const characterSaveQueues = new Map<string, Promise<unknown>>();
const librarySaveQueues = new Map<string, Promise<unknown>>();

function enqueueSerializedTask<T>(
  queues: Map<string, Promise<unknown>>,
  key: string,
  task: () => Promise<T>
): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(task);
  const cleanup = next.finally(() => {
    if (queues.get(key) === cleanup) {
      queues.delete(key);
    }
  });
  queues.set(key, cleanup);
  return next;
}

function computeBufferSha256(bytes: Buffer): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

async function readJsonSafe(filePath: string): Promise<Record<string, unknown> | null> {
  if (!existsSync(filePath)) return null;
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function readValidGlbFromPathIfExists(filePath: string): Promise<Buffer | null> {
  if (!existsSync(filePath)) return null;
  try {
    const buf = await fs.readFile(filePath);
    return isValidGltfOrGlbBuffer(buf, filePath) ? buf : null;
  } catch {
    return null;
  }
}

async function atomicWriteFile(targetPath: string, content: Buffer | string, encoding?: BufferEncoding): Promise<void> {
  const dir = path.dirname(targetPath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  try {
    if (typeof content === 'string') {
      await fs.writeFile(tmpPath, content, encoding ?? 'utf8');
    } else {
      await fs.writeFile(tmpPath, content);
    }
    await fs.rename(tmpPath, targetPath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
}

async function atomicWriteJson(targetPath: string, data: unknown): Promise<void> {
  await atomicWriteFile(targetPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function isFilePersistenceSupported(): boolean {
  return !IS_PRODUCTION && existsSync(path.dirname(PERMANENT_CHARACTERS_JSON_PATH));
}

async function readDeletedCharacterIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  if (!existsSync(DELETED_CHARACTERS_JSON_PATH)) return ids;
  try {
    const raw = await fs.readFile(DELETED_CHARACTERS_JSON_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        const safe = sanitizeSafeSlug(item);
        if (safe && safe !== STANDARD_LUMI_ID && !LEGACY_KIBO_IDS.has(safe)) {
          ids.add(safe);
        }
      }
    }
  } catch {
    // ignore corrupted tombstone file
  }
  return ids;
}

async function writeDeletedCharacterIds(ids: Set<string>): Promise<string[]> {
  const sorted = Array.from(ids)
    .map((id) => sanitizeSafeSlug(id))
    .filter((id): id is string => Boolean(id && id !== STANDARD_LUMI_ID && !LEGACY_KIBO_IDS.has(id)))
    .sort();
  await atomicWriteJson(DELETED_CHARACTERS_JSON_PATH, Array.from(new Set(sorted)));
  return Array.from(new Set(sorted));
}

function isExcludedCharacterId(id: string, deletedIds: Set<string>): boolean {
  if (!id || id === STANDARD_LUMI_ID) return false;
  return deletedIds.has(id) || LEGACY_KIBO_IDS.has(id);
}

function collectCharacterHairRefs(char: Record<string, unknown>, outIds: Set<string>, outUrls: Set<string>): void {
  const addId = (v: unknown) => {
    if (typeof v === 'string' && v.trim()) outIds.add(v.trim());
  };
  const addUrl = (v: unknown) => {
    if (typeof v === 'string' && v.trim()) outUrls.add(v.trim());
  };
  const ext = char.externalConfig as Record<string, unknown> | undefined;
  addId(ext?.activeId);
  const hairMeta = char.hairAssetMeta as Record<string, unknown> | undefined;
  addId(hairMeta?.id);
  addUrl(hairMeta?.assetUrl);
  addUrl(char.glbAssetUrl);
  const snap = char.lastLockedSnapshot as Record<string, unknown> | undefined;
  const snapExt = snap?.externalConfig as Record<string, unknown> | undefined;
  addId(snapExt?.activeId);
  const snapHairMeta = snap?.hairAssetMeta as Record<string, unknown> | undefined;
  addId(snapHairMeta?.id);
  addUrl(snapHairMeta?.assetUrl);
}

function isAssetReferencedByCharacters(
  category: string,
  safeId: string,
  characters: Array<Record<string, unknown>>
): Record<string, unknown> | null {
  for (const char of characters) {
    const snap = char.lastLockedSnapshot as Record<string, unknown> | undefined;
    if (category === 'hair') {
      const ids = new Set<string>();
      const urls = new Set<string>();
      collectCharacterHairRefs(char, ids, urls);
      if (ids.has(safeId)) return char;
    } else if (category === 'clothing') {
      const outfit = typeof char.outfitStyle === 'string' ? char.outfitStyle : '';
      const snapOutfit = typeof snap?.outfitStyle === 'string' ? snap.outfitStyle : '';
      if (
        outfit === safeId ||
        outfit === `custom:${safeId}` ||
        snapOutfit === safeId ||
        snapOutfit === `custom:${safeId}`
      ) {
        return char;
      }
    } else if (category === 'accessory') {
      const extAcc = char.externalAccessoryConfig as Record<string, unknown> | undefined;
      const snapAcc = snap?.externalAccessoryConfig as Record<string, unknown> | undefined;
      const accMeta = char.accessoryAssetMeta as Record<string, unknown> | undefined;
      const snapAccMeta = snap?.accessoryAssetMeta as Record<string, unknown> | undefined;
      if (
        extAcc?.activeId === safeId ||
        snapAcc?.activeId === safeId ||
        accMeta?.id === safeId ||
        snapAccMeta?.id === safeId
      ) {
        return char;
      }
    }
  }
  return null;
}

function hasAnyRemainingReferenceToCharDir(
  deletedCharId: string,
  remainingChars: Array<Record<string, unknown>>,
  remainingLibItems: Array<Record<string, unknown>>
): boolean {
  const prefix = `/assets/characters/${deletedCharId}/`;
  const checkStr = (v: unknown): boolean => typeof v === 'string' && v.startsWith(prefix);
  for (const char of remainingChars) {
    if (char.id === deletedCharId) continue;
    const snap = char.lastLockedSnapshot as Record<string, unknown> | undefined;
    if (
      checkStr(char.glbAssetUrl) ||
      checkStr(char.clothingGlbAssetUrl) ||
      checkStr(char.accessoryGlbAssetUrl) ||
      checkStr((char.hairAssetMeta as Record<string, unknown> | undefined)?.assetUrl) ||
      checkStr((char.clothingAssetMeta as Record<string, unknown> | undefined)?.assetUrl) ||
      checkStr((char.accessoryAssetMeta as Record<string, unknown> | undefined)?.assetUrl) ||
      checkStr((snap?.hairAssetMeta as Record<string, unknown> | undefined)?.assetUrl) ||
      checkStr((snap?.clothingAssetMeta as Record<string, unknown> | undefined)?.assetUrl) ||
      checkStr((snap?.accessoryAssetMeta as Record<string, unknown> | undefined)?.assetUrl)
    ) {
      return true;
    }
  }
  for (const item of remainingLibItems) {
    if (item.category === 'character' && item.id === deletedCharId) continue;
    const urlMap = item.assetUrlMap as Record<string, { url?: string }> | undefined;
    if (!urlMap) continue;
    for (const info of Object.values(urlMap)) {
      if (checkStr(info?.url)) return true;
    }
  }
  return false;
}

async function pruneHairManifestSafely(
  remainingChars: Array<Record<string, unknown>>,
  remainingLibItems: Array<Record<string, unknown>>,
  options: { deletedCharId?: string; deletedHairId?: string }
): Promise<void> {
  const manifestPath = path.join(HAIR_DIR_PATH, 'manifest.json');
  if (!existsSync(manifestPath)) return;
  try {
    const parsed = JSON.parse(await fs.readFile(manifestPath, 'utf8')) as {
      defaultHairId?: string;
      hairs?: Array<Record<string, unknown>>;
    };
    if (!parsed || !Array.isArray(parsed.hairs)) return;

    const usedIds = new Set<string>([LUMI_HAIR_ASSET_ID]);
    const usedUrls = new Set<string>();
    for (const char of remainingChars) {
      collectCharacterHairRefs(char, usedIds, usedUrls);
    }
    for (const item of remainingLibItems) {
      if (item.category === 'hair' && typeof item.id === 'string') {
        usedIds.add(item.id);
      }
      const urlMap = item.assetUrlMap as Record<string, { url?: string }> | undefined;
      if (urlMap) {
        for (const info of Object.values(urlMap)) {
          if (typeof info?.url === 'string' && info.url) usedUrls.add(info.url);
        }
      }
    }

    const charPrefix = options.deletedCharId ? `/assets/characters/${options.deletedCharId}/` : null;
    const nextHairs = parsed.hairs.filter((entry) => {
      if (!entry || typeof entry !== 'object') return false;
      const entryId = typeof entry.id === 'string' ? entry.id : '';
      const entryUrl = typeof entry.assetUrl === 'string' ? entry.assetUrl : '';
      if (entryId === LUMI_HAIR_ASSET_ID) return true;
      if (usedIds.has(entryId) || (entryUrl && usedUrls.has(entryUrl))) return true;
      if (charPrefix && entryUrl.startsWith(charPrefix)) return false;
      if (options.deletedHairId && entryId === options.deletedHairId) return false;
      return true;
    });

    if (nextHairs.length !== parsed.hairs.length) {
      await atomicWriteJson(manifestPath, {
        defaultHairId: parsed.defaultHairId || LUMI_HAIR_ASSET_ID,
        hairs: nextHairs,
      });
    }
  } catch {
    // non-fatal manifest cleanup
  }
}

async function readPermanentCharactersRegistry(): Promise<Array<Record<string, unknown>>> {
  const byId = new Map<string, Record<string, unknown>>();
  const deletedIds = await readDeletedCharacterIds();

  if (existsSync(PERMANENT_CHARACTERS_JSON_PATH)) {
    try {
      const raw = await fs.readFile(PERMANENT_CHARACTERS_JSON_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).id === 'string') {
            const clean = stripBlobUrls(item as Record<string, unknown>);
            const charId = String(clean.id);
            if (!isExcludedCharacterId(charId, deletedIds)) {
              byId.set(charId, clean);
            }
          }
        }
      }
    } catch {
      // ignore corrupted index and rebuild from per-character dirs below
    }
  }

  if (existsSync(CHARACTERS_DIR_PATH)) {
    try {
      const dirents = await fs.readdir(CHARACTERS_DIR_PATH, { withFileTypes: true });
      for (const d of dirents) {
        if (!d.isDirectory()) continue;
        const safeId = sanitizeSafeSlug(d.name);
        if (!safeId || isExcludedCharacterId(safeId, deletedIds)) continue;
        const charJsonPath = path.join(CHARACTERS_DIR_PATH, safeId, 'character.json');
        if (!existsSync(charJsonPath)) continue;
        try {
          const rawChar = JSON.parse(await fs.readFile(charJsonPath, 'utf8')) as Record<string, unknown>;
          if (!rawChar || typeof rawChar !== 'object') continue;
          const cleanChar = stripBlobUrls<Record<string, unknown>>({ ...rawChar, id: safeId });
          const prev = byId.get(safeId);
          const prevVer = typeof prev?.storageVersion === 'number' ? prev.storageVersion : 0;
          const nextVer = typeof cleanChar.storageVersion === 'number' ? cleanChar.storageVersion : 0;
          const prevUpd = typeof prev?.updatedAt === 'number' ? prev.updatedAt : 0;
          const nextUpd = typeof cleanChar.updatedAt === 'number' ? cleanChar.updatedAt : 0;
          if (!prev || nextVer > prevVer || (nextVer === prevVer && nextUpd >= prevUpd)) {
            byId.set(safeId, cleanChar);
          }
        } catch {
          // ignore unreadable character folder
        }
      }
    } catch {
      // ignore directory scan failure
    }
  }

  const out: Array<Record<string, unknown>> = [];
  for (const char of byId.values()) {
    const verification = await verifyCharacterDiskAssets(char);
    out.push({
      ...char,
      isPermanentSource: verification.ok,
      assetIntegrity: {
        verified: verification.ok,
        missingFiles: verification.missingFiles,
      },
    });
  }
  return out;
}

async function readPermanentLibraryRegistry(): Promise<Array<Record<string, unknown>>> {
  const byKey = new Map<string, Record<string, unknown>>();
  const deletedIds = await readDeletedCharacterIds();

  if (existsSync(PERMANENT_LIBRARY_JSON_PATH)) {
    try {
      const raw = await fs.readFile(PERMANENT_LIBRARY_JSON_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>).id === 'string') {
            const cat = String((entry as Record<string, unknown>).category || '');
            const id = String((entry as Record<string, unknown>).id);
            if (cat && VALID_LIBRARY_CATEGORIES.has(cat)) {
              if (cat === 'character' && isExcludedCharacterId(id, deletedIds)) continue;
              byKey.set(`${cat}::${id}`, stripBlobUrls(entry as Record<string, unknown>));
            }
          }
        }
      }
    } catch {
      // ignore corrupted library file
    }
  }

  if (existsSync(LIBRARY_DIR_PATH)) {
    try {
      const catDirs = await fs.readdir(LIBRARY_DIR_PATH, { withFileTypes: true });
      for (const catDir of catDirs) {
        if (!catDir.isDirectory() || !VALID_LIBRARY_CATEGORIES.has(catDir.name)) continue;
        const catPath = path.join(LIBRARY_DIR_PATH, catDir.name);
        const itemDirs = await fs.readdir(catPath, { withFileTypes: true });
        for (const itemDir of itemDirs) {
          if (!itemDir.isDirectory()) continue;
          if (catDir.name === 'character' && isExcludedCharacterId(itemDir.name, deletedIds)) continue;
          const itemJsonPath = path.join(catPath, itemDir.name, 'item.json');
          if (!existsSync(itemJsonPath)) continue;
          try {
            const parsedItem = JSON.parse(await fs.readFile(itemJsonPath, 'utf8')) as Record<string, unknown>;
            if (parsedItem && typeof parsedItem === 'object') {
              const clean = stripBlobUrls<Record<string, unknown>>({
                ...parsedItem,
                id: itemDir.name,
                category: catDir.name,
              });
              const key = `${catDir.name}::${itemDir.name}`;
              const prev = byKey.get(key);
              const prevUpd = typeof prev?.updatedAt === 'number' ? prev.updatedAt : 0;
              const nextUpd = typeof clean.updatedAt === 'number' ? clean.updatedAt : 0;
              if (!prev || nextUpd >= prevUpd) {
                byKey.set(key, clean);
              }
            }
          } catch {
            // ignore corrupted item.json
          }
        }
      }
    } catch {
      // ignore library dir scan error
    }
  }

  const verifiedItems: Array<Record<string, unknown>> = [];
  for (const item of byKey.values()) {
    const verification = await verifyLibraryItemDiskAssets(item);
    verifiedItems.push({
      ...item,
      isPermanentSource: verification.ok,
      assetIntegrity: {
        verified: verification.ok,
        missingFiles: verification.missingFiles,
      },
    });
  }
  return verifiedItems;
}

async function syncPermanentHairManifest(
  hairEntry: {
    id: string;
    name: string;
    fileName: string;
    assetUrl: string;
    mimeType: string;
    thumbnail?: string;
    config?: Record<string, unknown>;
    materials?: ExtractedGltfMaterial[];
    textures?: ExtractedGltfTexture[];
    sha256?: string;
    byteLength?: number;
  }
): Promise<void> {
  const manifestPath = path.join(HAIR_DIR_PATH, 'manifest.json');
  let manifest: { defaultHairId: string; hairs: Array<Record<string, unknown>> } = {
    defaultHairId: 'glb-1797205760610-y9qq4',
    hairs: [],
  };
  if (existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(await fs.readFile(manifestPath, 'utf8')) as {
        defaultHairId?: string;
        hairs?: Array<Record<string, unknown>>;
      };
      if (parsed && Array.isArray(parsed.hairs)) {
        manifest = {
          defaultHairId: parsed.defaultHairId || 'glb-1797205760610-y9qq4',
          hairs: parsed.hairs,
        };
      }
    } catch {
      // rebuild cleanly
    }
  }

  // Keep existing verified entries on disk, preserve Lumi's permanent-hair entry, upsert this entry
  const idx = manifest.hairs.findIndex((h) => h && h.id === hairEntry.id);
  const record: Record<string, unknown> = {
    id: hairEntry.id,
    name: hairEntry.name,
    fileName: hairEntry.fileName,
    assetUrl: hairEntry.assetUrl,
    mimeType: hairEntry.mimeType || 'model/gltf-binary',
    ...(hairEntry.thumbnail ? { thumbnail: hairEntry.thumbnail } : {}),
    ...(hairEntry.config ? { config: hairEntry.config } : {}),
    ...(hairEntry.sha256 ? { sha256: hairEntry.sha256 } : {}),
    ...(typeof hairEntry.byteLength === 'number' ? { byteLength: hairEntry.byteLength } : {}),
    ...(hairEntry.materials ? { materials: hairEntry.materials } : {}),
    ...(hairEntry.textures ? { textures: hairEntry.textures } : {}),
  };
  if (idx >= 0) {
    manifest.hairs[idx] = { ...manifest.hairs[idx], ...record };
  } else {
    manifest.hairs.push(record);
  }
  await atomicWriteJson(manifestPath, manifest);
}

async function resolveLibraryGlbByAssetId(assetId: unknown): Promise<Buffer | null> {
  const safeAssetId = sanitizeSafeSlug(assetId);
  if (!safeAssetId) return null;
  if (safeAssetId === LUMI_HAIR_ASSET_ID) {
    const lumiBuf = await readValidGlbFromDiskUrl('/assets/hair/permanent-hair.glb');
    if (lumiBuf) return lumiBuf;
  }
  if (safeAssetId === KIBO_HAIR_ASSET_ID || safeAssetId === 'glb-1797412896135-izpaf') {
    const kiboBuf = await readValidGlbFromDiskUrl('/assets/hair/Rambut_Perak.glb');
    if (kiboBuf) return kiboBuf;
  }
  const libraryItems = await readPermanentLibraryRegistry();
  for (const item of libraryItems) {
    const map = item.assetUrlMap as Record<string, { url?: string }> | undefined;
    if (!map) continue;
    for (const [k, v] of Object.entries(map)) {
      if ((k === safeAssetId || k.endsWith(`_${safeAssetId}`) || item.id === safeAssetId) && v?.url) {
        const buf = await readValidGlbFromDiskUrl(v.url);
        if (buf) return buf;
      }
    }
  }
  return null;
}

async function writeExtractedTexturesToDir(
  texturesDir: string,
  extractedFiles: ExtractedTextureBlob[],
  prefix: string
): Promise<Array<{ fileName: string; urlPrefixRelative: string; mimeType: string; byteLength: number }>> {
  const written: Array<{ fileName: string; urlPrefixRelative: string; mimeType: string; byteLength: number }> = [];
  if (extractedFiles.length === 0) return written;
  await fs.mkdir(texturesDir, { recursive: true });
  for (const tex of extractedFiles) {
    const outName = sanitizeSafeFileName(`${prefix}_${tex.fileName}`, `${prefix}_tex.bin`);
    await atomicWriteFile(path.join(texturesDir, outName), tex.bytes);
    written.push({
      fileName: outName,
      urlPrefixRelative: outName,
      mimeType: tex.mimeType,
      byteLength: tex.bytes.byteLength,
    });
  }
  return written;
}

async function startServer() {
  const app = express();

  let viteServer: {
    middlewares: express.RequestHandler;
    moduleGraph: {
      getModulesByFile: (file: string) => Set<unknown> | undefined;
      invalidateModule: (mod: never) => void;
    };
  } | null = null;

  const invalidateFile = (filePath: string) => {
    if (!viteServer) return;
    const mods = viteServer.moduleGraph.getModulesByFile(filePath);
    if (mods) {
      for (const mod of mods) {
        viteServer.moduleGraph.invalidateModule(mod as never);
      }
    }
  };

  app.get('/api/storage-capabilities', (_req, res) => {
    res.json({
      ok: true,
      filePersistenceSupported: isFilePersistenceSupported(),
      storageSchemaVersion: STORAGE_SCHEMA_VERSION,
    });
  });

  app.get('/api/permanent-characters/list', async (_req, res) => {
    try {
      const [characters, deletedIds] = await Promise.all([
        readPermanentCharactersRegistry(),
        readDeletedCharacterIds(),
      ]);
      res.json({
        ok: true,
        filePersistenceSupported: isFilePersistenceSupported(),
        storageSchemaVersion: STORAGE_SCHEMA_VERSION,
        characters,
        deletedCharacterIds: Array.from(deletedIds),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memuat karakter permanen.';
      res.status(500).json({
        ok: false,
        filePersistenceSupported: isFilePersistenceSupported(),
        error: message,
        characters: [],
      });
    }
  });

  app.post(
    '/api/permanent-character/commit',
    express.json({ limit: '64mb' }),
    async (_req, res) => {
      res.status(403).json({
        ok: false,
        persistedToSource: false,
        error: 'Gunakan /api/permanent-characters/save dengan alur Lock/Unlock resmi.',
      });
    }
  );

  // Save/update character & independent assets/JSON/manifest atomically on project disk
  app.post(
    '/api/permanent-characters/save',
    express.json({ limit: '96mb' }),
    async (req, res) => {
      try {
        const body = (req.body ?? {}) as SavePermanentCharacterPayload;
        const rawCharacter = body.character;
        if (!rawCharacter || typeof rawCharacter !== 'object') {
          res.status(400).json({ ok: false, error: 'Data karakter tidak valid.' });
          return;
        }
        const character = stripBlobUrls(rawCharacter);
        const safeId = sanitizeSafeSlug(character.id);
        if (!safeId) {
          res.status(400).json({ ok: false, error: 'ID karakter tidak valid.' });
          return;
        }

        if (!isFilePersistenceSupported()) {
          res.json({
            ok: true,
            persistedToSource: false,
            filePersistenceSupported: false,
            reason: 'production_readonly',
          });
          return;
        }

        const result = await enqueueSerializedTask(characterSaveQueues, CHARACTER_REGISTRY_QUEUE_KEY, async () => {
          if (LEGACY_KIBO_IDS.has(safeId)) {
            return {
              status: 410,
              payload: {
                ok: false,
                persistedToSource: false,
                error: 'Profil Kibo lama sudah digantikan oleh Kibo permanen terbaru.',
              },
            };
          }
          const deletedIds = await readDeletedCharacterIds();
          if (deletedIds.has(safeId) && body.allowRecreate !== true) {
            return {
              status: 410,
              payload: {
                ok: false,
                persistedToSource: false,
                error: 'Karakter ini sudah dihapus secara permanen dan tidak dapat dipulihkan otomatis.',
              },
            };
          }
          const registry = await readPermanentCharactersRegistry();
          const existsIdx = registry.findIndex((item) => item && item.id === safeId);
          const existing = existsIdx >= 0 ? registry[existsIdx] : null;

          const wasLocked = existing?.locked === true;
          const nextLocked = Boolean(character.locked);
          const isCommitLock = Boolean(body.commitLock);
          const isLockToggleOnly = Boolean(body.lockToggleOnly);

          if (wasLocked && !(isLockToggleOnly && !nextLocked)) {
            return {
              status: 403,
              payload: {
                ok: false,
                persistedToSource: false,
                error: 'Karakter masih terkunci. Buka kunci terlebih dahulu untuk mengubah data permanen.',
              },
            };
          }
          if (nextLocked && !isCommitLock && !isLockToggleOnly) {
            return {
              status: 403,
              payload: {
                ok: false,
                persistedToSource: false,
                error: 'Karakter terkunci tidak boleh ditimpa secara otomatis.',
              },
            };
          }

          const existingStorageVer =
            typeof existing?.storageVersion === 'number' ? existing.storageVersion : 0;
          const incomingStorageVer =
            typeof character.storageVersion === 'number' ? character.storageVersion : 0;
          const expectedVer =
            typeof body.expectedStorageVersion === 'number' ? body.expectedStorageVersion : null;

          if (expectedVer !== null && existingStorageVer > 0 && expectedVer < existingStorageVer) {
            return {
              status: 409,
              payload: {
                ok: false,
                persistedToSource: false,
                error: 'Versi karakter lebih lama dari penyimpanan permanen terbaru. Data baru dipertahankan.',
              },
            };
          }
          if (
            existing &&
            existingStorageVer > 0 &&
            incomingStorageVer <= existingStorageVer &&
            typeof existing.updatedAt === 'number' &&
            typeof character.updatedAt === 'number' &&
            character.updatedAt < existing.updatedAt - 5000 &&
            !isCommitLock &&
            !isLockToggleOnly
          ) {
            return {
              status: 409,
              payload: {
                ok: false,
                persistedToSource: false,
                error: 'Data yang dikirim lebih lama daripada versi permanen yang sudah tersimpan.',
              },
            };
          }

          const charAssetDir = path.resolve(CHARACTERS_DIR_PATH, safeId);
          if (!charAssetDir.startsWith(CHARACTERS_DIR_PATH + path.sep)) {
            return {
              status: 400,
              payload: { ok: false, error: 'Path aset tidak valid.' },
            };
          }

          await Promise.all([
            fs.mkdir(charAssetDir, { recursive: true }),
            fs.mkdir(path.join(charAssetDir, 'hair'), { recursive: true }),
            fs.mkdir(path.join(charAssetDir, 'clothing'), { recursive: true }),
            fs.mkdir(path.join(charAssetDir, 'accessories'), { recursive: true }),
            fs.mkdir(path.join(charAssetDir, 'materials'), { recursive: true }),
            fs.mkdir(path.join(charAssetDir, 'r15'), { recursive: true }),
            fs.mkdir(path.join(charAssetDir, 'textures'), { recursive: true }),
          ]);

          const effectiveChar =
            isLockToggleOnly && existing ? { ...existing, ...character } : character;

          const extCfg =
            effectiveChar.externalConfig && typeof effectiveChar.externalConfig === 'object'
              ? (effectiveChar.externalConfig as Record<string, unknown>)
              : null;
          const hairEnabled = Boolean(extCfg?.enabled);
          const hairIdSlug = sanitizeSafeSlug(extCfg?.activeId) || 'hair';

          const accExtCfg =
            effectiveChar.externalAccessoryConfig && typeof effectiveChar.externalAccessoryConfig === 'object'
              ? (effectiveChar.externalAccessoryConfig as Record<string, unknown>)
              : null;
          const accessoryGlbEnabled = Boolean(accExtCfg?.enabled);
          const accessoryIdSlug = sanitizeSafeSlug(accExtCfg?.activeId) || 'accessory';

          const outfitStyle =
            typeof effectiveChar.outfitStyle === 'string' ? effectiveChar.outfitStyle : 'lumi_pastel_default';
          const customClothingEnabled = outfitStyle.startsWith('custom:');
          const customClothingIdSlug = customClothingEnabled
            ? sanitizeSafeSlug(outfitStyle.slice('custom:'.length)) || 'clothing'
            : null;

          const texturesDir = path.join(charAssetDir, 'textures');
          const existingMaterialCfg = await readJsonSafe(path.join(charAssetDir, 'materials', 'material-config.json'));
          const existingTopManifest = await readJsonSafe(path.join(charAssetDir, 'manifest.json'));
          const prevExtractedTextures = Array.isArray(existingMaterialCfg?.extractedTextureFiles)
            ? (existingMaterialCfg.extractedTextureFiles as Array<{
                slot: string;
                fileName: string;
                url: string;
                mimeType: string;
                byteLength: number;
              }>)
            : [];
          const allExtractedTextures: Array<{
            slot: string;
            fileName: string;
            url: string;
            mimeType: string;
            byteLength: number;
          }> = [];

          // ---- 1. HAIR GLB PHYSICAL RESOLUTION & INDEPENDENT STORAGE ----
          let glbAssetUrl: string | null = null;
          let hairFileName: string | null =
            typeof body.glbFileName === 'string' && body.glbFileName.trim()
              ? sanitizeSafeFileName(body.glbFileName, 'hair.glb')
              : typeof effectiveChar.glbFileName === 'string' && effectiveChar.glbFileName.trim()
              ? sanitizeSafeFileName(effectiveChar.glbFileName, 'hair.glb')
              : typeof extCfg?.fileName === 'string' && extCfg.fileName.trim()
              ? sanitizeSafeFileName(extCfg.fileName, 'hair.glb')
              : 'hair.glb';
          let hairMetaSummary: {
            sha256: string | null;
            byteLength: number | null;
            materials: unknown[];
            textures: unknown[];
          } = { sha256: null, byteLength: null, materials: [], textures: [] };

          let hairBytes: Buffer | null = null;
          let hairResolvedFromExisting = false;
          if (typeof body.glbBase64 === 'string' && body.glbBase64.length > 0) {
            const decoded = Buffer.from(body.glbBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
            if (!isValidGltfOrGlbBuffer(decoded, hairFileName)) {
              return {
                status: 400,
                payload: { ok: false, persistedToSource: false, error: 'File GLB rambut tidak valid atau korup.' },
              };
            }
            hairBytes = decoded;
          } else if (hairEnabled) {
            const candidates = [
              `/assets/characters/${safeId}/hair/${hairIdSlug}_${hairFileName}`,
              `/assets/characters/${safeId}/hair.glb`,
              existing?.glbAssetUrl,
              body.hairSourceAssetUrl,
              effectiveChar.glbAssetUrl,
              (effectiveChar.hairAssetMeta as Record<string, unknown> | undefined)?.assetUrl,
            ];
            for (const cand of candidates) {
              const diskBuf = await readValidGlbFromDiskUrl(cand);
              if (diskBuf) {
                hairBytes = diskBuf;
                hairResolvedFromExisting = true;
                break;
              }
            }
            if (!hairBytes) {
              hairBytes = await resolveLibraryGlbByAssetId(extCfg?.activeId);
            }
            if (!hairBytes && body.expectExistingFiles) {
              return {
                status: 422,
                payload: {
                  ok: false,
                  persistedToSource: false,
                  needsBinaryReupload: true,
                  missingSlots: ['hair'],
                  error: 'File GLB rambut belum tersedia di disk proyek dan perlu diunggah ulang.',
                },
              };
            }
          }

          if (hairEnabled && hairBytes) {
            const scopedHairFile = `${hairIdSlug}_${hairFileName}`;
            const scopedHairPath = path.join(charAssetDir, 'hair', scopedHairFile);
            const rootHairPath = path.join(charAssetDir, 'hair.glb');
            const hairManifestPath = path.join(charAssetDir, 'hair', 'manifest.json');
            const incomingSha = computeBufferSha256(hairBytes);

            const [existingScopedBuf, existingRootBuf, existingHairManifest] = await Promise.all([
              readValidGlbFromPathIfExists(scopedHairPath),
              readValidGlbFromPathIfExists(rootHairPath),
              readJsonSafe(hairManifestPath),
            ]);
            const scopedMatches = existingScopedBuf ? computeBufferSha256(existingScopedBuf) === incomingSha : false;
            const rootMatches = existingRootBuf ? computeBufferSha256(existingRootBuf) === incomingSha : false;
            const manifestMatchesSha =
              existingHairManifest &&
              existingHairManifest.sha256 === incomingSha &&
              existingHairManifest.fileName === hairFileName;

            if (!scopedMatches) {
              await atomicWriteFile(scopedHairPath, hairBytes);
            }
            if (!rootMatches) {
              await atomicWriteFile(rootHairPath, hairBytes);
            }
            glbAssetUrl = `/assets/characters/${safeId}/hair.glb`;

            if (scopedMatches && rootMatches && manifestMatchesSha) {
              hairMetaSummary = {
                sha256: incomingSha,
                byteLength: hairBytes.byteLength,
                materials: Array.isArray(existingHairManifest.materials) ? existingHairManifest.materials : [],
                textures: Array.isArray(existingHairManifest.textures) ? existingHairManifest.textures : [],
              };
              for (const t of prevExtractedTextures) {
                if (t.slot === 'hair') allExtractedTextures.push(t);
              }
              if (JSON.stringify(existingHairManifest.fitting ?? null) !== JSON.stringify(extCfg ?? null)) {
                await atomicWriteJson(hairManifestPath, {
                  ...existingHairManifest,
                  characterId: safeId,
                  assetId: extCfg?.activeId ?? hairIdSlug,
                  fileName: hairFileName,
                  scopedFile: scopedHairFile,
                  assetUrl: glbAssetUrl,
                  independentAssetUrl: `/assets/characters/${safeId}/hair/${scopedHairFile}`,
                  fitting: extCfg,
                  updatedAt: Date.now(),
                });
              }
            } else {
              const hairInspection = inspectGlbAndExtractTextures(hairBytes, hairFileName);
              const writtenTex = await writeExtractedTexturesToDir(
                texturesDir,
                hairInspection.extractedTextureFiles,
                'hair'
              );
              for (const wt of writtenTex) {
                allExtractedTextures.push({
                  slot: 'hair',
                  fileName: wt.fileName,
                  url: `/assets/characters/${safeId}/textures/${wt.urlPrefixRelative}`,
                  mimeType: wt.mimeType,
                  byteLength: wt.byteLength,
                });
              }
              hairMetaSummary = {
                sha256: hairInspection.sha256,
                byteLength: hairInspection.byteLength,
                materials: hairInspection.materials,
                textures: hairInspection.textures,
              };
              await atomicWriteJson(hairManifestPath, {
                characterId: safeId,
                assetId: extCfg?.activeId ?? hairIdSlug,
                fileName: hairFileName,
                scopedFile: scopedHairFile,
                assetUrl: glbAssetUrl,
                independentAssetUrl: `/assets/characters/${safeId}/hair/${scopedHairFile}`,
                sha256: hairInspection.sha256,
                byteLength: hairInspection.byteLength,
                format: hairInspection.format,
                fitting: extCfg,
                materials: hairInspection.materials,
                textures: hairInspection.textures,
                updatedAt: Date.now(),
              });
            }
          } else if (!hairEnabled && !isLockToggleOnly) {
            await fs.rm(path.join(charAssetDir, 'hair.glb'), { force: true }).catch(() => {});
            glbAssetUrl = null;
            hairFileName = null;
          } else if (hairResolvedFromExisting && existing?.glbAssetUrl) {
            glbAssetUrl = String(existing.glbAssetUrl);
          }

          // ---- 2. CUSTOM CLOTHING GLB PHYSICAL STORAGE ----
          let clothingGlbAssetUrl: string | null = null;
          let clothingFileName: string | null =
            typeof body.clothingGlbFileName === 'string' && body.clothingGlbFileName.trim()
              ? sanitizeSafeFileName(body.clothingGlbFileName, 'clothing.glb')
              : typeof (effectiveChar.clothingAssetMeta as Record<string, unknown> | undefined)?.fileName === 'string'
              ? sanitizeSafeFileName(
                  (effectiveChar.clothingAssetMeta as Record<string, unknown>).fileName,
                  'clothing.glb'
                )
              : 'clothing.glb';
          let clothingMetaSummary: {
            sha256: string | null;
            byteLength: number | null;
            materials: unknown[];
            textures: unknown[];
          } = { sha256: null, byteLength: null, materials: [], textures: [] };
          let clothingBytes: Buffer | null = null;

          if (typeof body.clothingGlbBase64 === 'string' && body.clothingGlbBase64.length > 0) {
            const decoded = Buffer.from(body.clothingGlbBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
            if (!isValidGltfOrGlbBuffer(decoded, clothingFileName)) {
              return {
                status: 400,
                payload: { ok: false, persistedToSource: false, error: 'File GLB pakaian tidak valid atau korup.' },
              };
            }
            clothingBytes = decoded;
          } else if (customClothingEnabled && customClothingIdSlug) {
            const candidates = [
              `/assets/characters/${safeId}/clothing/${customClothingIdSlug}_${clothingFileName}`,
              existing?.clothingGlbAssetUrl,
              (existing?.clothingAssetMeta as Record<string, unknown> | undefined)?.assetUrl,
              body.clothingSourceAssetUrl,
              effectiveChar.clothingGlbAssetUrl,
              (effectiveChar.clothingAssetMeta as Record<string, unknown> | undefined)?.assetUrl,
            ];
            for (const cand of candidates) {
              const diskBuf = await readValidGlbFromDiskUrl(cand);
              if (diskBuf) {
                clothingBytes = diskBuf;
                break;
              }
            }
            if (!clothingBytes) {
              clothingBytes = await resolveLibraryGlbByAssetId(outfitStyle.slice('custom:'.length));
            }
            if (!clothingBytes && body.expectExistingFiles) {
              return {
                status: 422,
                payload: {
                  ok: false,
                  persistedToSource: false,
                  needsBinaryReupload: true,
                  missingSlots: ['clothing'],
                  error: 'File GLB pakaian belum tersedia di disk proyek dan perlu diunggah ulang.',
                },
              };
            }
          }

          if (customClothingEnabled && customClothingIdSlug && clothingBytes) {
            const scopedClothingFile = `${customClothingIdSlug}_${clothingFileName}`;
            const scopedClothingPath = path.join(charAssetDir, 'clothing', scopedClothingFile);
            const clothingManifestPath = path.join(charAssetDir, 'clothing', 'manifest.json');
            const incomingClothSha = computeBufferSha256(clothingBytes);
            const [existingClothBuf, existingClothManifest] = await Promise.all([
              readValidGlbFromPathIfExists(scopedClothingPath),
              readJsonSafe(clothingManifestPath),
            ]);
            const clothMatches = existingClothBuf ? computeBufferSha256(existingClothBuf) === incomingClothSha : false;
            const clothManifestMatches =
              existingClothManifest &&
              existingClothManifest.sha256 === incomingClothSha &&
              existingClothManifest.outfitId === outfitStyle;

            if (!clothMatches) {
              await atomicWriteFile(scopedClothingPath, clothingBytes);
            }
            clothingGlbAssetUrl = `/assets/characters/${safeId}/clothing/${scopedClothingFile}`;
            const customOutfitFitMap =
              effectiveChar.customOutfitFitMap && typeof effectiveChar.customOutfitFitMap === 'object'
                ? (effectiveChar.customOutfitFitMap as Record<string, unknown>)
                : {};
            const nextClothFit = customOutfitFitMap[outfitStyle] ?? null;

            if (clothMatches && clothManifestMatches) {
              clothingMetaSummary = {
                sha256: incomingClothSha,
                byteLength: clothingBytes.byteLength,
                materials: Array.isArray(existingClothManifest.materials) ? existingClothManifest.materials : [],
                textures: Array.isArray(existingClothManifest.textures) ? existingClothManifest.textures : [],
              };
              for (const t of prevExtractedTextures) {
                if (t.slot === 'clothing') allExtractedTextures.push(t);
              }
              if (JSON.stringify(existingClothManifest.fitting ?? null) !== JSON.stringify(nextClothFit)) {
                await atomicWriteJson(clothingManifestPath, {
                  ...existingClothManifest,
                  characterId: safeId,
                  outfitId: outfitStyle,
                  fileName: clothingFileName,
                  assetUrl: clothingGlbAssetUrl,
                  fitting: nextClothFit,
                  updatedAt: Date.now(),
                });
              }
            } else {
              const clothingInspection = inspectGlbAndExtractTextures(clothingBytes, clothingFileName);
              const writtenTex = await writeExtractedTexturesToDir(
                texturesDir,
                clothingInspection.extractedTextureFiles,
                'clothing'
              );
              for (const wt of writtenTex) {
                allExtractedTextures.push({
                  slot: 'clothing',
                  fileName: wt.fileName,
                  url: `/assets/characters/${safeId}/textures/${wt.urlPrefixRelative}`,
                  mimeType: wt.mimeType,
                  byteLength: wt.byteLength,
                });
              }
              clothingMetaSummary = {
                sha256: clothingInspection.sha256,
                byteLength: clothingInspection.byteLength,
                materials: clothingInspection.materials,
                textures: clothingInspection.textures,
              };
              await atomicWriteJson(clothingManifestPath, {
                characterId: safeId,
                outfitId: outfitStyle,
                fileName: clothingFileName,
                assetUrl: clothingGlbAssetUrl,
                sha256: clothingInspection.sha256,
                byteLength: clothingInspection.byteLength,
                format: clothingInspection.format,
                fitting: nextClothFit,
                materials: clothingInspection.materials,
                textures: clothingInspection.textures,
                updatedAt: Date.now(),
              });
            }
          } else if (!customClothingEnabled && !isLockToggleOnly) {
            clothingGlbAssetUrl = null;
            clothingFileName = null;
          } else if (isLockToggleOnly && customClothingEnabled && typeof existing?.clothingGlbAssetUrl === 'string') {
            clothingGlbAssetUrl = existing.clothingGlbAssetUrl;
          }

          // ---- 3. CUSTOM ACCESSORY GLB PHYSICAL STORAGE ----
          let accessoryGlbAssetUrl: string | null = null;
          let accessoryFileName: string | null =
            typeof body.accessoryGlbFileName === 'string' && body.accessoryGlbFileName.trim()
              ? sanitizeSafeFileName(body.accessoryGlbFileName, 'accessory.glb')
              : typeof accExtCfg?.fileName === 'string' && accExtCfg.fileName.trim()
              ? sanitizeSafeFileName(accExtCfg.fileName, 'accessory.glb')
              : 'accessory.glb';
          let accessoryMetaSummary: {
            sha256: string | null;
            byteLength: number | null;
            materials: unknown[];
            textures: unknown[];
          } = { sha256: null, byteLength: null, materials: [], textures: [] };
          let accessoryBytes: Buffer | null = null;

          if (typeof body.accessoryGlbBase64 === 'string' && body.accessoryGlbBase64.length > 0) {
            const decoded = Buffer.from(body.accessoryGlbBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
            if (!isValidGltfOrGlbBuffer(decoded, accessoryFileName)) {
              return {
                status: 400,
                payload: { ok: false, persistedToSource: false, error: 'File GLB aksesori tidak valid atau korup.' },
              };
            }
            accessoryBytes = decoded;
          } else if (accessoryGlbEnabled) {
            const candidates = [
              `/assets/characters/${safeId}/accessories/${accessoryIdSlug}_${accessoryFileName}`,
              existing?.accessoryGlbAssetUrl,
              (existing?.accessoryAssetMeta as Record<string, unknown> | undefined)?.assetUrl,
              body.accessorySourceAssetUrl,
              effectiveChar.accessoryGlbAssetUrl,
              (effectiveChar.accessoryAssetMeta as Record<string, unknown> | undefined)?.assetUrl,
            ];
            for (const cand of candidates) {
              const diskBuf = await readValidGlbFromDiskUrl(cand);
              if (diskBuf) {
                accessoryBytes = diskBuf;
                break;
              }
            }
            if (!accessoryBytes) {
              accessoryBytes = await resolveLibraryGlbByAssetId(accExtCfg?.activeId);
            }
            if (!accessoryBytes && body.expectExistingFiles) {
              return {
                status: 422,
                payload: {
                  ok: false,
                  persistedToSource: false,
                  needsBinaryReupload: true,
                  missingSlots: ['accessories'],
                  error: 'File GLB aksesori belum tersedia di disk proyek dan perlu diunggah ulang.',
                },
              };
            }
          }

          if (accessoryGlbEnabled && accessoryBytes) {
            const scopedAccFile = `${accessoryIdSlug}_${accessoryFileName}`;
            const scopedAccPath = path.join(charAssetDir, 'accessories', scopedAccFile);
            const accManifestPath = path.join(charAssetDir, 'accessories', 'manifest.json');
            const incomingAccSha = computeBufferSha256(accessoryBytes);
            const [existingAccBuf, existingAccManifest] = await Promise.all([
              readValidGlbFromPathIfExists(scopedAccPath),
              readJsonSafe(accManifestPath),
            ]);
            const accMatches = existingAccBuf ? computeBufferSha256(existingAccBuf) === incomingAccSha : false;
            const accManifestMatches =
              existingAccManifest &&
              existingAccManifest.sha256 === incomingAccSha &&
              existingAccManifest.fileName === accessoryFileName;

            if (!accMatches) {
              await atomicWriteFile(scopedAccPath, accessoryBytes);
            }
            accessoryGlbAssetUrl = `/assets/characters/${safeId}/accessories/${scopedAccFile}`;

            if (accMatches && accManifestMatches) {
              accessoryMetaSummary = {
                sha256: incomingAccSha,
                byteLength: accessoryBytes.byteLength,
                materials: Array.isArray(existingAccManifest.materials) ? existingAccManifest.materials : [],
                textures: Array.isArray(existingAccManifest.textures) ? existingAccManifest.textures : [],
              };
              for (const t of prevExtractedTextures) {
                if (t.slot === 'accessory') allExtractedTextures.push(t);
              }
              if (JSON.stringify(existingAccManifest.fitting ?? null) !== JSON.stringify(accExtCfg ?? null)) {
                await atomicWriteJson(accManifestPath, {
                  ...existingAccManifest,
                  characterId: safeId,
                  assetId: accExtCfg?.activeId ?? accessoryIdSlug,
                  fileName: accessoryFileName,
                  assetUrl: accessoryGlbAssetUrl,
                  fitting: accExtCfg,
                  updatedAt: Date.now(),
                });
              }
            } else {
              const accessoryInspection = inspectGlbAndExtractTextures(accessoryBytes, accessoryFileName);
              const writtenTex = await writeExtractedTexturesToDir(
                texturesDir,
                accessoryInspection.extractedTextureFiles,
                'accessory'
              );
              for (const wt of writtenTex) {
                allExtractedTextures.push({
                  slot: 'accessory',
                  fileName: wt.fileName,
                  url: `/assets/characters/${safeId}/textures/${wt.urlPrefixRelative}`,
                  mimeType: wt.mimeType,
                  byteLength: wt.byteLength,
                });
              }
              accessoryMetaSummary = {
                sha256: accessoryInspection.sha256,
                byteLength: accessoryInspection.byteLength,
                materials: accessoryInspection.materials,
                textures: accessoryInspection.textures,
              };
              await atomicWriteJson(accManifestPath, {
                characterId: safeId,
                assetId: accExtCfg?.activeId ?? accessoryIdSlug,
                fileName: accessoryFileName,
                assetUrl: accessoryGlbAssetUrl,
                sha256: accessoryInspection.sha256,
                byteLength: accessoryInspection.byteLength,
                format: accessoryInspection.format,
                fitting: accExtCfg,
                materials: accessoryInspection.materials,
                textures: accessoryInspection.textures,
                updatedAt: Date.now(),
              });
            }
          } else if (!accessoryGlbEnabled && !isLockToggleOnly) {
            accessoryGlbAssetUrl = null;
            accessoryFileName = null;
          } else if (isLockToggleOnly && accessoryGlbEnabled && typeof existing?.accessoryGlbAssetUrl === 'string') {
            accessoryGlbAssetUrl = existing.accessoryGlbAssetUrl;
          }

          // ---- 4. THUMBNAIL PNG (skip disk write if unchanged) ----
          const thumbDiskPath = path.join(charAssetDir, 'thumbnail.png');
          let thumbnailUrl: string | null =
            typeof existing?.thumbnailUrl === 'string' && existing.thumbnailUrl && !existing.thumbnailUrl.startsWith('blob:')
              ? existing.thumbnailUrl
              : null;

          if (typeof body.thumbnailPngBase64 === 'string' && body.thumbnailPngBase64.length > 0) {
            const cleanB64 = body.thumbnailPngBase64.replace(/^data:image\/\w+;base64,/, '');
            const imgBytes = Buffer.from(cleanB64, 'base64');
            if (imgBytes.byteLength > 0) {
              const incomingThumbSha = computeBufferSha256(imgBytes);
              let existingThumbMatches = false;
              if (existsSync(thumbDiskPath)) {
                try {
                  const prevThumb = await fs.readFile(thumbDiskPath);
                  existingThumbMatches = computeBufferSha256(prevThumb) === incomingThumbSha;
                } catch {
                  existingThumbMatches = false;
                }
              }
              if (!existingThumbMatches) {
                await atomicWriteFile(thumbDiskPath, imgBytes);
              }
              thumbnailUrl = `/assets/characters/${safeId}/thumbnail.png`;
            }
          } else if (existsSync(thumbDiskPath)) {
            thumbnailUrl = `/assets/characters/${safeId}/thumbnail.png`;
          }

          const existingLockedVer =
            typeof existing?.lockedVersion === 'number' ? existing.lockedVersion : 0;
          const incomingLockedVer =
            typeof character.lockedVersion === 'number' ? character.lockedVersion : 0;
          const nextStorageVersion = Math.max(existingStorageVer + 1, incomingStorageVer);
          const nextLockedVersion = isCommitLock
            ? Math.max(existingLockedVer + 1, incomingLockedVer)
            : typeof character.lockedVersion === 'number'
            ? character.lockedVersion
            : existingLockedVer;
          const now = Date.now();

          const hairAssetMeta = glbAssetUrl
            ? {
                id: typeof extCfg?.activeId === 'string' ? extCfg.activeId : hairIdSlug,
                name: typeof effectiveChar.name === 'string' ? `${effectiveChar.name} Hair` : hairFileName,
                fileName: hairFileName || 'hair.glb',
                mimeType: 'model/gltf-binary',
                assetUrl: glbAssetUrl,
              }
            : null;

          const clothingAssetMeta = clothingGlbAssetUrl
            ? {
                id: outfitStyle,
                fileName: clothingFileName || 'clothing.glb',
                mimeType: 'model/gltf-binary',
                assetUrl: clothingGlbAssetUrl,
              }
            : null;

          const accessoryAssetMeta = accessoryGlbAssetUrl
            ? {
                id: typeof accExtCfg?.activeId === 'string' ? accExtCfg.activeId : accessoryIdSlug,
                fileName: accessoryFileName || 'accessory.glb',
                mimeType: 'model/gltf-binary',
                assetUrl: accessoryGlbAssetUrl,
              }
            : null;

          let normalizedLastLocked: Record<string, unknown> | null = null;
          if (!isCommitLock && !isLockToggleOnly && existing?.lastLockedSnapshot && typeof existing.lastLockedSnapshot === 'object') {
            normalizedLastLocked = existing.lastLockedSnapshot as Record<string, unknown>;
          } else if (effectiveChar.lastLockedSnapshot && typeof effectiveChar.lastLockedSnapshot === 'object') {
            normalizedLastLocked = stripBlobUrls(effectiveChar.lastLockedSnapshot as Record<string, unknown>);
          } else if (isCommitLock) {
            const { lastLockedSnapshot: _omitSnap, ...restChar } = effectiveChar;
            normalizedLastLocked = stripBlobUrls(restChar);
          } else if (existing?.lastLockedSnapshot && typeof existing.lastLockedSnapshot === 'object') {
            normalizedLastLocked = existing.lastLockedSnapshot as Record<string, unknown>;
          }

          if (normalizedLastLocked && isCommitLock) {
            normalizedLastLocked = {
              ...normalizedLastLocked,
              locked: true,
              lockedVersion: nextLockedVersion,
              storageVersion: nextStorageVersion,
              hairAssetMeta: hairAssetMeta ?? null,
              ...(clothingAssetMeta ? { clothingAssetMeta } : { clothingAssetMeta: null }),
              ...(accessoryAssetMeta ? { accessoryAssetMeta } : { accessoryAssetMeta: null }),
            };
          } else if (normalizedLastLocked && (hairAssetMeta || clothingAssetMeta || accessoryAssetMeta)) {
            normalizedLastLocked = {
              ...normalizedLastLocked,
              ...(normalizedLastLocked.hairAssetMeta && hairAssetMeta ? { hairAssetMeta } : {}),
              ...(normalizedLastLocked.clothingAssetMeta && clothingAssetMeta ? { clothingAssetMeta } : {}),
              ...(normalizedLastLocked.accessoryAssetMeta && accessoryAssetMeta ? { accessoryAssetMeta } : {}),
            };
          }

          const characterJsonPath = `/assets/characters/${safeId}/character.json`;
          const manifestJsonPath = `/assets/characters/${safeId}/manifest.json`;
          const materialConfigPath = `/assets/characters/${safeId}/materials/material-config.json`;
          const clothingSpecPath = `/assets/characters/${safeId}/clothing/clothing-spec.json`;
          const accessorySpecPath = `/assets/characters/${safeId}/accessories/accessory-spec.json`;
          const r15RigSpecPath = `/assets/characters/${safeId}/r15/r15-rig-spec.json`;

          const prevClothManifestMeta =
            existingTopManifest?.clothingAsset && typeof existingTopManifest.clothingAsset === 'object'
              ? (existingTopManifest.clothingAsset as Record<string, unknown>)
              : null;
          const resolvedClothMaterials =
            clothingMetaSummary.materials.length > 0
              ? clothingMetaSummary.materials
              : Array.isArray(prevClothManifestMeta?.materials)
              ? prevClothManifestMeta.materials
              : [];
          const resolvedClothTextures =
            clothingMetaSummary.textures.length > 0
              ? clothingMetaSummary.textures
              : Array.isArray(prevClothManifestMeta?.textures)
              ? prevClothManifestMeta.textures
              : [];

          if (!isLockToggleOnly || !existsSync(path.join(charAssetDir, 'manifest.json'))) {
            await Promise.all([
              atomicWriteJson(path.join(charAssetDir, 'materials', 'material-config.json'), {
                characterId: safeId,
                skinColor: effectiveChar.skinColor ?? '#ecc0a3',
                eyeConfig: effectiveChar.eyeConfig ?? null,
                hairMaterial: extCfg
                  ? {
                      materialMode: extCfg.materialMode ?? 'original',
                      color: extCfg.color ?? '#ffffff',
                      roughness: extCfg.roughness ?? 0.5,
                      metalness: extCfg.metalness ?? 0.05,
                      extractedMaterials: hairMetaSummary.materials,
                      extractedTextures: hairMetaSummary.textures,
                    }
                  : null,
                clothingMaterial: customClothingEnabled
                  ? {
                      extractedMaterials: resolvedClothMaterials,
                      extractedTextures: resolvedClothTextures,
                    }
                  : null,
                accessoryMaterial: accExtCfg
                  ? {
                      materialMode: accExtCfg.materialMode ?? 'original',
                      color: accExtCfg.color ?? '#ffffff',
                      roughness: accExtCfg.roughness ?? 0.48,
                      metalness: accExtCfg.metalness ?? 0.08,
                      extractedMaterials: accessoryMetaSummary.materials,
                      extractedTextures: accessoryMetaSummary.textures,
                    }
                  : null,
                extractedTextureFiles: allExtractedTextures,
                updatedAt: now,
              }),
              atomicWriteJson(path.join(charAssetDir, 'clothing', 'clothing-spec.json'), {
                characterId: safeId,
                outfitStyle,
                outfitFitting: effectiveChar.outfitFitting ?? null,
                outfitFittingMap: effectiveChar.outfitFittingMap ?? {},
                customOutfitFitMap: effectiveChar.customOutfitFitMap ?? {},
                clothingAssetMeta,
                updatedAt: now,
              }),
              atomicWriteJson(path.join(charAssetDir, 'accessories', 'accessory-spec.json'), {
                characterId: safeId,
                proceduralAccessories: effectiveChar.accessories ?? null,
                externalAccessoryConfig: accExtCfg ?? null,
                accessoryAssetMeta,
                updatedAt: now,
              }),
              atomicWriteJson(path.join(charAssetDir, 'r15', 'r15-rig-spec.json'), {
                characterId: safeId,
                characterType: effectiveChar.characterType ?? 'female_standard',
                bodyProfile: effectiveChar.bodyProfile ?? 'lumi_default',
                bodyScale: effectiveChar.bodyScale ?? { x: 1, y: 1, z: 1 },
                head: effectiveChar.head ?? null,
                motionMode: effectiveChar.motionMode ?? 'idle',
                updatedAt: now,
              }),
              atomicWriteJson(path.join(charAssetDir, 'manifest.json'), {
                schemaVersion: STORAGE_SCHEMA_VERSION,
                characterId: safeId,
                characterName: effectiveChar.name ?? safeId,
                independentAssetScope: `/assets/characters/${safeId}/`,
                hairAsset: hairAssetMeta
                  ? {
                      ...hairAssetMeta,
                      sha256: hairMetaSummary.sha256,
                      byteLength: hairMetaSummary.byteLength,
                      fitting: extCfg,
                      materials: hairMetaSummary.materials,
                      textures: hairMetaSummary.textures,
                    }
                  : null,
                clothingAsset: clothingAssetMeta
                  ? {
                      ...clothingAssetMeta,
                      sha256: clothingMetaSummary.sha256,
                      byteLength: clothingMetaSummary.byteLength,
                      fitting:
                        (effectiveChar.customOutfitFitMap as Record<string, unknown> | undefined)?.[outfitStyle] ?? null,
                      materials: resolvedClothMaterials,
                      textures: resolvedClothTextures,
                    }
                  : null,
                accessoryAsset: accessoryAssetMeta
                  ? {
                      ...accessoryAssetMeta,
                      sha256: accessoryMetaSummary.sha256,
                      byteLength: accessoryMetaSummary.byteLength,
                      fitting: accExtCfg,
                      materials: accessoryMetaSummary.materials,
                      textures: accessoryMetaSummary.textures,
                    }
                  : null,
                extractedTextureFiles: allExtractedTextures,
                updatedAt: now,
              }),
            ]);
          }

          const draftEntry: Record<string, unknown> = {
            ...effectiveChar,
            id: safeId,
            locked: nextLocked,
            lockedVersion: nextLockedVersion,
            storageVersion: nextStorageVersion,
            storageSchemaVersion: STORAGE_SCHEMA_VERSION,
            glbAssetUrl,
            glbFileName: hairFileName,
            hairAssetMeta,
            clothingGlbAssetUrl,
            clothingAssetMeta,
            accessoryGlbAssetUrl,
            accessoryAssetMeta,
            thumbnailUrl,
            characterJsonPath,
            manifestJsonPath,
            materialConfigPath,
            clothingSpecPath,
            accessorySpecPath,
            r15RigSpecPath,
            lastLockedSnapshot: normalizedLastLocked,
            updatedAt: now,
          };

          await atomicWriteJson(path.join(charAssetDir, 'character.json'), draftEntry);

          // STRICT VERIFICATION BEFORE CLAIMING isPermanentSource: true
          const verification = await verifyCharacterDiskAssets(draftEntry);
          const storedEntry: Record<string, unknown> = {
            ...draftEntry,
            isPermanentSource: verification.ok,
            assetIntegrity: {
              verified: verification.ok,
              missingFiles: verification.missingFiles,
            },
          };
          await atomicWriteJson(path.join(charAssetDir, 'character.json'), storedEntry);

          if (existsIdx >= 0) {
            registry[existsIdx] = storedEntry;
          } else {
            registry.push(storedEntry);
          }
          await atomicWriteJson(PERMANENT_CHARACTERS_JSON_PATH, registry);
          if (body.allowRecreate === true && deletedIds.has(safeId)) {
            deletedIds.delete(safeId);
            await writeDeletedCharacterIds(deletedIds);
            invalidateFile(DELETED_CHARACTERS_JSON_PATH);
          }

          // Sync Lumi standard config only when committing/locking Lumi so unlocked edits stay isolated until locked
          if (
            safeId === 'builtin-lumi-standar-utama' &&
            (isCommitLock || nextLocked) &&
            existsSync(PERMANENT_CHARACTER_CONFIG_PATH)
          ) {
            try {
              const rawCfg = JSON.parse(await fs.readFile(PERMANENT_CHARACTER_CONFIG_PATH, 'utf8'));
              const prevHairAsset =
                rawCfg.hairAsset && typeof rawCfg.hairAsset === 'object' ? rawCfg.hairAsset : null;
              const nextHairAsset = hairAssetMeta
                ? {
                    id: hairAssetMeta.id,
                    name:
                      prevHairAsset?.id === hairAssetMeta.id && typeof prevHairAsset.name === 'string'
                        ? prevHairAsset.name
                        : hairAssetMeta.name,
                    fileName: hairAssetMeta.fileName,
                    assetUrl:
                      prevHairAsset?.id === hairAssetMeta.id && typeof prevHairAsset.assetUrl === 'string'
                        ? prevHairAsset.assetUrl
                        : hairAssetMeta.assetUrl,
                    mimeType: hairAssetMeta.mimeType,
                    headBoneBinding:
                      typeof prevHairAsset?.headBoneBinding === 'string'
                        ? prevHairAsset.headBoneBinding
                        : 'head',
                  }
                : prevHairAsset;
              const nextCfg = {
                ...rawCfg,
                schemaVersion: STORAGE_SCHEMA_VERSION,
                name: typeof effectiveChar.name === 'string' ? effectiveChar.name : rawCfg.name,
                characterType: effectiveChar.characterType ?? rawCfg.characterType,
                bodyProfile: effectiveChar.bodyProfile ?? rawCfg.bodyProfile,
                head: effectiveChar.head ?? rawCfg.head,
                faceStyle: effectiveChar.faceStyle ?? rawCfg.faceStyle,
                eyeConfig: effectiveChar.eyeConfig ?? rawCfg.eyeConfig,
                gaze: effectiveChar.gaze ?? rawCfg.gaze,
                autoBlink: typeof effectiveChar.autoBlink === 'boolean' ? effectiveChar.autoBlink : rawCfg.autoBlink,
                expression: effectiveChar.expression ?? rawCfg.expression,
                skinColor: effectiveChar.skinColor ?? rawCfg.skinColor,
                outfitStyle: effectiveChar.outfitStyle ?? rawCfg.outfitStyle,
                outfitFitting: effectiveChar.outfitFitting ?? rawCfg.outfitFitting,
                ...(effectiveChar.outfitFittingMap !== undefined
                  ? { outfitFittingMap: effectiveChar.outfitFittingMap }
                  : {}),
                ...(effectiveChar.customOutfitFitMap !== undefined
                  ? { customOutfitFitMap: effectiveChar.customOutfitFitMap }
                  : {}),
                bodyScale: effectiveChar.bodyScale ?? rawCfg.bodyScale,
                accessories: effectiveChar.accessories ?? rawCfg.accessories,
                ...(nextHairAsset ? { hairAsset: nextHairAsset } : {}),
                externalConfig: effectiveChar.externalConfig ?? rawCfg.externalConfig,
                ...(effectiveChar.externalAccessoryConfig !== undefined
                  ? { externalAccessoryConfig: effectiveChar.externalAccessoryConfig }
                  : {}),
                motionMode: effectiveChar.motionMode ?? rawCfg.motionMode,
                camera: effectiveChar.camera ?? rawCfg.camera,
              };
              await atomicWriteJson(PERMANENT_CHARACTER_CONFIG_PATH, nextCfg);
              invalidateFile(PERMANENT_CHARACTER_CONFIG_PATH);
            } catch {
              // non-fatal
            }
          }

          invalidateFile(PERMANENT_CHARACTERS_JSON_PATH);

          return {
            status: 200,
            payload: {
              ok: true,
              persistedToSource: verification.ok,
              isPermanentSource: verification.ok,
              assetIntegrity: {
                verified: verification.ok,
                missingFiles: verification.missingFiles,
              },
              filePersistenceSupported: true,
              id: safeId,
              locked: nextLocked,
              lockedVersion: nextLockedVersion,
              storageVersion: nextStorageVersion,
              glbAssetUrl,
              clothingGlbAssetUrl,
              accessoryGlbAssetUrl,
              thumbnailUrl,
              characterJsonPath,
              manifestJsonPath,
            },
          };
        });

        if (result.status !== 200) {
          res.status(result.status).json(result.payload);
          return;
        }
        res.json(result.payload);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal menyimpan karakter permanen.';
        res.status(500).json({ ok: false, persistedToSource: false, isPermanentSource: false, error: message });
      }
    }
  );

  const permanentlyDeleteCharacterOnDisk = async (
    safeId: string
  ): Promise<{ status: number; payload: Record<string, unknown> }> => {
    if (safeId === STANDARD_LUMI_ID) {
      return {
        status: 403,
        payload: { ok: false, error: 'Karakter standar utama tidak dapat dihapus.' },
      };
    }
    return enqueueSerializedTask(characterSaveQueues, CHARACTER_REGISTRY_QUEUE_KEY, async () =>
      enqueueSerializedTask(librarySaveQueues, LIBRARY_REGISTRY_QUEUE_KEY, async () => {
        const [registry, libRegistry, deletedIds] = await Promise.all([
          readPermanentCharactersRegistry(),
          readPermanentLibraryRegistry(),
          readDeletedCharacterIds(),
        ]);
        const target = registry.find((item) => item && item.id === safeId);
        const targetLib = libRegistry.find(
          (entry) => entry && entry.category === 'character' && entry.id === safeId
        );
        if (target?.locked === true || (!target && targetLib?.locked === true)) {
          return {
            status: 403,
            payload: {
              ok: false,
              error: 'Karakter terkunci harus dibuka kuncinya terlebih dahulu sebelum dapat dihapus.',
            },
          };
        }

        const nextChars = registry.filter((item) => item && item.id !== safeId);
        const nextLib = libRegistry.filter(
          (entry) => !(entry && entry.category === 'character' && entry.id === safeId)
        );

        await atomicWriteJson(PERMANENT_CHARACTERS_JSON_PATH, nextChars);
        await atomicWriteJson(PERMANENT_LIBRARY_JSON_PATH, nextLib);

        if (!LEGACY_KIBO_IDS.has(safeId)) {
          deletedIds.add(safeId);
        }
        const savedDeletedIds = await writeDeletedCharacterIds(deletedIds);

        const charAssetDir = path.resolve(CHARACTERS_DIR_PATH, safeId);
        if (
          charAssetDir.startsWith(CHARACTERS_DIR_PATH + path.sep) &&
          existsSync(charAssetDir) &&
          !hasAnyRemainingReferenceToCharDir(safeId, nextChars, nextLib)
        ) {
          await fs.rm(charAssetDir, { recursive: true, force: true });
        }

        const libCharDir = path.resolve(LIBRARY_DIR_PATH, 'character', safeId);
        if (libCharDir.startsWith(LIBRARY_DIR_PATH + path.sep) && existsSync(libCharDir)) {
          await fs.rm(libCharDir, { recursive: true, force: true });
        }

        await pruneHairManifestSafely(nextChars, nextLib, { deletedCharId: safeId });

        invalidateFile(PERMANENT_CHARACTERS_JSON_PATH);
        invalidateFile(PERMANENT_LIBRARY_JSON_PATH);
        invalidateFile(DELETED_CHARACTERS_JSON_PATH);
        return {
          status: 200,
          payload: {
            ok: true,
            persistedToSource: true,
            deletedId: safeId,
            deletedCharacterIds: savedDeletedIds,
          },
        };
      })
    );
  };

  app.delete('/api/permanent-characters/:id', async (req, res) => {
    try {
      const safeId = sanitizeSafeSlug(req.params.id);
      if (!safeId) {
        res.status(400).json({ ok: false, error: 'ID karakter tidak valid.' });
        return;
      }
      if (!isFilePersistenceSupported()) {
        res.json({ ok: true, persistedToSource: false, filePersistenceSupported: false });
        return;
      }
      const delResult = await permanentlyDeleteCharacterOnDisk(safeId);
      if (delResult.status !== 200) {
        res.status(delResult.status).json(delResult.payload);
        return;
      }
      res.json(delResult.payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menghapus karakter permanen.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // Modular 7-Category Permanent Source Library API
  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // P2.2.0 Permanent Clothing & Accessories Catalog Endpoint
  // ---------------------------------------------------------------------------
  app.get('/api/clothing-catalog', async (_req, res) => {
    try {
      const catalogPath = IS_PRODUCTION
        ? path.resolve(DIST_DIR_PATH, 'assets/catalog/clothing/catalog.json')
        : CLOTHING_CATALOG_JSON_PATH;
      const baseCatalog = (await readJsonSafe(catalogPath)) ?? {
        schemaVersion: 1,
        version: '2.2.0',
        builtinFullOutfits: [],
        builtinMixMatchComponents: [],
        builtinAccessories: [],
      };
      const allLibrary = await readPermanentLibraryRegistry();
      const clothingItems = allLibrary.filter(
        (entry) => entry && (entry.category === 'clothing' || entry.category === 'accessory')
      );
      res.json({
        ok: true,
        filePersistenceSupported: isFilePersistenceSupported(),
        catalog: baseCatalog,
        libraryItems: clothingItems,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memuat katalog pakaian permanen.';
      res.status(500).json({
        ok: false,
        filePersistenceSupported: isFilePersistenceSupported(),
        error: message,
      });
    }
  });

  app.get('/api/permanent-library/list', async (_req, res) => {
    try {
      const [items, deletedIds] = await Promise.all([
        readPermanentLibraryRegistry(),
        readDeletedCharacterIds(),
      ]);
      res.json({
        ok: true,
        filePersistenceSupported: isFilePersistenceSupported(),
        items,
        deletedCharacterIds: Array.from(deletedIds),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memuat library permanen.';
      res.status(500).json({
        ok: false,
        filePersistenceSupported: isFilePersistenceSupported(),
        error: message,
        items: [],
      });
    }
  });

  app.post(
    '/api/permanent-library/save',
    express.json({ limit: '96mb' }),
    async (req, res) => {
      try {
        const body = (req.body ?? {}) as SaveLibraryItemPayload;
        const item = body.item ? stripBlobUrls(body.item) : null;
        if (!item || typeof item !== 'object') {
          res.status(400).json({ ok: false, persistedToSource: false, error: 'Data item library tidak valid.' });
          return;
        }
        const safeId = sanitizeSafeSlug(item.id);
        const category = typeof item.category === 'string' ? item.category : '';
        if (!safeId || !VALID_LIBRARY_CATEGORIES.has(category)) {
          res.status(400).json({ ok: false, persistedToSource: false, error: 'ID atau kategori library tidak valid.' });
          return;
        }

        if (!isFilePersistenceSupported()) {
          res.json({
            ok: true,
            persistedToSource: false,
            isPermanentSource: false,
            filePersistenceSupported: false,
            reason: 'production_readonly',
          });
          return;
        }

        const libResult = await enqueueSerializedTask(librarySaveQueues, LIBRARY_REGISTRY_QUEUE_KEY, async () => {
          if (category === 'character') {
            if (LEGACY_KIBO_IDS.has(safeId)) {
              return {
                status: 410,
                payload: {
                  ok: false,
                  persistedToSource: false,
                  error: 'Profil Kibo lama sudah digantikan oleh Kibo permanen terbaru.',
                },
              };
            }
            const deletedIds = await readDeletedCharacterIds();
            if (deletedIds.has(safeId) && body.allowRecreate !== true) {
              return {
                status: 410,
                payload: {
                  ok: false,
                  persistedToSource: false,
                  error: 'Karakter ini sudah dihapus secara permanen.',
                },
              };
            }
          }
          const registry = await readPermanentLibraryRegistry();
          const existingIdx = registry.findIndex(
            (entry) => entry && entry.id === safeId && entry.category === category
          );
          const existingItem = existingIdx >= 0 ? registry[existingIdx] : null;
          const nextLocked = Boolean(item.locked);
          const wasLocked = Boolean(existingItem?.locked);
          const isOnlyLockChange =
            existingItem !== null &&
            wasLocked !== nextLocked &&
            body.binaries === undefined;

          if (wasLocked && !isOnlyLockChange) {
            return {
              status: 403,
              payload: {
                ok: false,
                persistedToSource: false,
                error: 'Item ini sedang terkunci. Buka kunci terlebih dahulu untuk mengubahnya.',
              },
            };
          }

          const itemAssetDir = path.resolve(LIBRARY_DIR_PATH, category, safeId);
          if (!itemAssetDir.startsWith(LIBRARY_DIR_PATH + path.sep)) {
            return {
              status: 400,
              payload: { ok: false, persistedToSource: false, error: 'Path aset library tidak valid.' },
            };
          }
          await fs.mkdir(itemAssetDir, { recursive: true });
          await fs.mkdir(path.join(itemAssetDir, 'textures'), { recursive: true });

          const assetUrlMap: Record<
            string,
            { url: string; fileName: string; mimeType: string; sha256?: string; byteLength?: number }
          > =
            existingItem && typeof existingItem.assetUrlMap === 'object' && existingItem.assetUrlMap
              ? {
                  ...(existingItem.assetUrlMap as Record<
                    string,
                    { url: string; fileName: string; mimeType: string; sha256?: string; byteLength?: number }
                  >),
                }
              : {};

          const existingLibManifest = await readJsonSafe(path.join(itemAssetDir, 'manifest.json'));
          const existingMaterialCfg = await readJsonSafe(path.join(itemAssetDir, 'material-config.json'));

          const binaryMetadataList: Array<Record<string, unknown>> = [];
          const extractedMaterialSummaries: Array<Record<string, unknown>> = [];
          const extractedTextureSummaries: Array<Record<string, unknown>> = [];

          if (Array.isArray(body.binaries) && body.binaries.length > 0) {
            for (const bin of body.binaries) {
              if (!bin) continue;
              const binId = sanitizeSafeSlug(bin.assetId);
              if (!binId) continue;
              const cleanName = sanitizeSafeFileName(bin.fileName, `${binId}.glb`);
              const lowerCleanExt = path.extname(cleanName).toLowerCase();
              const isSidecarAsset =
                (category === 'clothing' || category === 'accessory') &&
                ALLOWED_SIDECAR_EXTS.has(lowerCleanExt);
              const isTextureSidecar =
                isSidecarAsset && lowerCleanExt !== '.bin';
              const storedFile = `${binId}_${cleanName}`;
              const storedPath = isTextureSidecar
                ? path.join(itemAssetDir, 'textures', storedFile)
                : path.join(itemAssetDir, storedFile);
              const url = isTextureSidecar
                ? `/assets/library/${category}/${safeId}/textures/${storedFile}`
                : `/assets/library/${category}/${safeId}/${storedFile}`;

              let bytes: Buffer | null = null;
              if (typeof bin.dataBase64 === 'string' && bin.dataBase64.length > 0) {
                const rawB64 = bin.dataBase64.replace(/^data:[^;]+;base64,/, '');
                bytes = Buffer.from(rawB64, 'base64');
              } else {
                const diskExisting = isSidecarAsset
                  ? existsSync(storedPath)
                    ? await fs.readFile(storedPath).catch(() => null)
                    : null
                  : await readValidGlbFromPathIfExists(storedPath);
                if (diskExisting) {
                  bytes = diskExisting;
                } else if (bin.sourceAssetUrl) {
                  bytes = await readValidGlbFromDiskUrl(bin.sourceAssetUrl);
                } else if (assetUrlMap[binId]?.url) {
                  bytes = await readValidGlbFromDiskUrl(assetUrlMap[binId].url);
                }
                if (!bytes && bin.sha256) {
                  return {
                    status: 422,
                    payload: {
                      ok: false,
                      persistedToSource: false,
                      needsBinaryReupload: true,
                      isPermanentSource: false,
                      error: `Binary aset library untuk ${cleanName} belum ada di disk dan perlu diunggah ulang.`,
                    },
                  };
                }
              }

              if (isSidecarAsset) {
                if (!bytes || bytes.byteLength === 0) {
                  return {
                    status: 400,
                    payload: {
                      ok: false,
                      persistedToSource: false,
                      isPermanentSource: false,
                      error: `File dependensi ${cleanName} kosong atau tidak valid.`,
                    },
                  };
                }
                const incomingSidecarSha = computeBufferSha256(bytes);
                await atomicWriteFile(storedPath, bytes);
                assetUrlMap[binId] = {
                  url,
                  fileName: cleanName,
                  mimeType:
                    typeof bin.mimeType === 'string' && bin.mimeType
                      ? bin.mimeType
                      : lowerCleanExt === '.png'
                      ? 'image/png'
                      : lowerCleanExt === '.jpg' || lowerCleanExt === '.jpeg'
                      ? 'image/jpeg'
                      : lowerCleanExt === '.webp'
                      ? 'image/webp'
                      : 'application/octet-stream',
                  sha256: incomingSidecarSha,
                  byteLength: bytes.byteLength,
                };
                binaryMetadataList.push({
                  assetId: binId,
                  fileName: cleanName,
                  url,
                  mimeType: assetUrlMap[binId].mimeType,
                  sha256: incomingSidecarSha,
                  byteLength: bytes.byteLength,
                  format: lowerCleanExt.replace('.', ''),
                  isSidecar: true,
                });
                if (isTextureSidecar) {
                  extractedTextureSummaries.push({
                    index: extractedTextureSummaries.length,
                    name: cleanName,
                    sourceImageIndex: null,
                    mimeType: assetUrlMap[binId].mimeType,
                    uri: url,
                    embeddedInBinary: false,
                    byteLength: bytes.byteLength,
                    extractedFile: storedFile,
                  });
                }
                continue;
              }

              if (!bytes || !isValidGltfOrGlbBuffer(bytes, cleanName)) {
                return {
                  status: 400,
                  payload: {
                    ok: false,
                    persistedToSource: false,
                    isPermanentSource: false,
                    error: `Binary GLB untuk ${cleanName} kosong atau tidak valid.`,
                  },
                };
              }

              const incomingSha = computeBufferSha256(bytes);
              const existingDiskBuf = await readValidGlbFromPathIfExists(storedPath);
              const sameOnDisk =
                existingDiskBuf &&
                computeBufferSha256(existingDiskBuf) === incomingSha &&
                assetUrlMap[binId]?.sha256 === incomingSha;

              if (sameOnDisk && existingLibManifest && existingMaterialCfg) {
                const prevBinList = Array.isArray(existingLibManifest.binaries)
                  ? (existingLibManifest.binaries as Array<Record<string, unknown>>)
                  : [];
                const prevBinMeta = prevBinList.find((b) => b.assetId === binId);
                assetUrlMap[binId] = {
                  url,
                  fileName: cleanName,
                  mimeType:
                    typeof bin.mimeType === 'string' && bin.mimeType ? bin.mimeType : 'model/gltf-binary',
                  sha256: incomingSha,
                  byteLength: bytes.byteLength,
                };
                if (prevBinMeta) {
                  binaryMetadataList.push({ ...prevBinMeta, url, fileName: cleanName });
                } else {
                  binaryMetadataList.push({
                    assetId: binId,
                    fileName: cleanName,
                    url,
                    mimeType: assetUrlMap[binId].mimeType,
                    sha256: incomingSha,
                    byteLength: bytes.byteLength,
                  });
                }
                if (Array.isArray(existingMaterialCfg.extractedMaterials)) {
                  for (const em of existingMaterialCfg.extractedMaterials as Array<Record<string, unknown>>) {
                    extractedMaterialSummaries.push(em);
                  }
                }
                if (Array.isArray(existingMaterialCfg.extractedTextures)) {
                  for (const et of existingMaterialCfg.extractedTextures as Array<Record<string, unknown>>) {
                    extractedTextureSummaries.push(et);
                  }
                }
              } else {
                const inspected = inspectGlbAndExtractTextures(bytes, cleanName);
                if (!existingDiskBuf || computeBufferSha256(existingDiskBuf) !== incomingSha) {
                  await atomicWriteFile(storedPath, bytes);
                }
                const writtenTextures = await writeExtractedTexturesToDir(
                  path.join(itemAssetDir, 'textures'),
                  inspected.extractedTextureFiles,
                  binId
                );

                assetUrlMap[binId] = {
                  url,
                  fileName: cleanName,
                  mimeType:
                    typeof bin.mimeType === 'string' && bin.mimeType ? bin.mimeType : 'model/gltf-binary',
                  sha256: inspected.sha256,
                  byteLength: inspected.byteLength,
                };
                binaryMetadataList.push({
                  assetId: binId,
                  fileName: cleanName,
                  url,
                  mimeType: assetUrlMap[binId].mimeType,
                  sha256: inspected.sha256,
                  byteLength: inspected.byteLength,
                  format: inspected.format,
                  meshNames: inspected.meshNames,
                  hasSkins: inspected.hasSkins,
                  extractedTextures: writtenTextures,
                });
                extractedMaterialSummaries.push(
                  ...(inspected.materials as unknown as Array<Record<string, unknown>>)
                );
                extractedTextureSummaries.push(
                  ...(inspected.textures as unknown as Array<Record<string, unknown>>)
                );
              }
            }
          }

          // Write physical thumbnail PNG if provided (skip rewrite if SHA-256 unchanged)
          const libThumbPath = path.join(itemAssetDir, 'thumbnail.png');
          let thumbnailUrl: string | undefined =
            typeof item.thumbnailUrl === 'string' && item.thumbnailUrl && !item.thumbnailUrl.startsWith('blob:')
              ? item.thumbnailUrl
              : existsSync(libThumbPath)
              ? `/assets/library/${category}/${safeId}/thumbnail.png`
              : undefined;
          if (typeof item.thumbnail === 'string' && item.thumbnail.startsWith('data:image/')) {
            const cleanImgB64 = item.thumbnail.replace(/^data:image\/\w+;base64,/, '');
            const imgBuf = Buffer.from(cleanImgB64, 'base64');
            if (imgBuf.byteLength > 0) {
              const incomingSha = computeBufferSha256(imgBuf);
              let sameThumb = false;
              if (existsSync(libThumbPath)) {
                try {
                  sameThumb = computeBufferSha256(await fs.readFile(libThumbPath)) === incomingSha;
                } catch {
                  sameThumb = false;
                }
              }
              if (!sameThumb) {
                await atomicWriteFile(libThumbPath, imgBuf);
              }
              thumbnailUrl = `/assets/library/${category}/${safeId}/thumbnail.png`;
            }
          }

          const payloadObj =
            item.payload && typeof item.payload === 'object' ? (item.payload as Record<string, unknown>) : {};
          const now = Date.now();

          await Promise.all([
            atomicWriteJson(path.join(itemAssetDir, 'manifest.json'), {
              schemaVersion: STORAGE_SCHEMA_VERSION,
              id: safeId,
              category,
              name: item.name ?? safeId,
              assetRefs: Array.isArray(item.assetRefs) ? item.assetRefs : [],
              assetUrlMap,
              binaries: binaryMetadataList,
              metadata: payloadObj.metadata ?? null,
              fitting:
                payloadObj.smartFitV2 ??
                payloadObj.externalConfig ??
                payloadObj.customFit ??
                payloadObj.externalAccessoryConfig ??
                null,
              isSavedOutfitPreset: Boolean(payloadObj.isSavedOutfitPreset),
              savedComposition: payloadObj.savedComposition ?? null,
              updatedAt: now,
            }),
            atomicWriteJson(path.join(itemAssetDir, 'material-config.json'), {
              id: safeId,
              category,
              metadata: payloadObj.metadata ?? null,
              fitting:
                payloadObj.smartFitV2 ??
                payloadObj.externalConfig ??
                payloadObj.customFit ??
                payloadObj.externalAccessoryConfig ??
                null,
              materialOverrides: payloadObj.materialOverrides ?? null,
              extractedMaterials: extractedMaterialSummaries,
              extractedTextures: extractedTextureSummaries,
              updatedAt: now,
            }),
          ]);

          const draftEntry: Record<string, unknown> = {
            ...item,
            id: safeId,
            category,
            locked: nextLocked,
            assetUrlMap,
            ...(thumbnailUrl ? { thumbnailUrl } : {}),
            manifestUrl: `/assets/library/${category}/${safeId}/manifest.json`,
            materialConfigUrl: `/assets/library/${category}/${safeId}/material-config.json`,
            updatedAt: now,
          };

          await atomicWriteJson(path.join(itemAssetDir, 'item.json'), draftEntry);

          const verification = await verifyLibraryItemDiskAssets(draftEntry);
          const storedEntry: Record<string, unknown> = {
            ...draftEntry,
            isPermanentSource: verification.ok,
            assetIntegrity: {
              verified: verification.ok,
              missingFiles: verification.missingFiles,
            },
          };
          await atomicWriteJson(path.join(itemAssetDir, 'item.json'), storedEntry);

          if (existingIdx >= 0) {
            registry[existingIdx] = storedEntry;
          } else {
            registry.push(storedEntry);
          }

          await atomicWriteJson(PERMANENT_LIBRARY_JSON_PATH, registry);
          invalidateFile(PERMANENT_LIBRARY_JSON_PATH);

          // Keep /assets/hair/manifest.json synced for verified permanent GLB hairs
          if (category === 'hair' && verification.ok) {
            const primaryAssetRef = Array.isArray(item.assetRefs) ? item.assetRefs[0] : safeId;
            const mapped = primaryAssetRef ? assetUrlMap[String(primaryAssetRef)] : undefined;
            if (mapped?.url) {
              await syncPermanentHairManifest({
                id: safeId,
                name: String(item.name || mapped.fileName),
                fileName: mapped.fileName,
                assetUrl: mapped.url,
                mimeType: mapped.mimeType,
                thumbnail: typeof item.thumbnail === 'string' ? item.thumbnail : undefined,
                config: (payloadObj.externalConfig as Record<string, unknown> | undefined) ?? undefined,
                sha256: mapped.sha256,
                byteLength: mapped.byteLength,
                materials: extractedMaterialSummaries as unknown as ExtractedGltfMaterial[],
                textures: extractedTextureSummaries as unknown as ExtractedGltfTexture[],
              }).catch(() => {});
            }
          }

          return {
            status: 200,
            payload: {
              ok: true,
              persistedToSource: verification.ok,
              isPermanentSource: verification.ok,
              assetIntegrity: {
                verified: verification.ok,
                missingFiles: verification.missingFiles,
              },
              filePersistenceSupported: true,
              id: safeId,
              category,
              assetUrlMap,
              manifestUrl: draftEntry.manifestUrl,
              materialConfigUrl: draftEntry.materialConfigUrl,
            },
          };
        });

        if (libResult.status !== 200) {
          res.status(libResult.status).json(libResult.payload);
          return;
        }
        res.json(libResult.payload);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal menyimpan item library.';
        res.status(500).json({ ok: false, persistedToSource: false, isPermanentSource: false, error: message });
      }
    }
  );

  app.delete('/api/permanent-library/:category/:id', async (req, res) => {
    try {
      const category = req.params.category;
      const safeId = sanitizeSafeSlug(req.params.id);
      if (!safeId || !VALID_LIBRARY_CATEGORIES.has(category)) {
        res.status(400).json({ ok: false, error: 'Parameter kategori atau ID tidak valid.' });
        return;
      }
      if (!isFilePersistenceSupported()) {
        res.json({ ok: true, persistedToSource: false, filePersistenceSupported: false });
        return;
      }
      if (category === 'character') {
        const delCharRes = await permanentlyDeleteCharacterOnDisk(safeId);
        if (delCharRes.status !== 200) {
          res.status(delCharRes.status).json(delCharRes.payload);
          return;
        }
        res.json(delCharRes.payload);
        return;
      }
      const delLibResult = await enqueueSerializedTask(librarySaveQueues, LIBRARY_REGISTRY_QUEUE_KEY, async () => {
        const [registry, characters] = await Promise.all([
          readPermanentLibraryRegistry(),
          readPermanentCharactersRegistry(),
        ]);
        const target = registry.find((entry) => entry && entry.id === safeId && entry.category === category);
        if (target && target.locked === true) {
          return { status: 403, payload: { ok: false, error: 'Item terkunci harus dibuka kuncinya terlebih dahulu sebelum dapat dihapus.' } };
        }
        if (category === 'hair' && safeId === LUMI_HAIR_ASSET_ID) {
          return { status: 403, payload: { ok: false, error: 'Aset rambut standar utama tidak dapat dihapus.' } };
        }
        if (
          (category === 'clothing' || category === 'accessory') &&
          (PROTECTED_BUILTIN_CLOTHING_IDS.has(safeId) ||
            safeId.startsWith('builtin_clothing_') ||
            safeId.startsWith('builtin_acc_') ||
            safeId.startsWith('part_top_') ||
            safeId.startsWith('part_outer_') ||
            safeId.startsWith('part_bottom_') ||
            safeId.startsWith('part_shoe_'))
        ) {
          return {
            status: 403,
            payload: { ok: false, error: 'Aset pakaian/aksesori bawaan permanen dilindungi dan tidak dapat dihapus.' },
          };
        }
        const usingChar = isAssetReferencedByCharacters(category, safeId, characters);
        if (usingChar) {
          const charName = typeof usingChar.name === 'string' ? usingChar.name : String(usingChar.id ?? 'lain');
          return {
            status: 409,
            payload: {
              ok: false,
              error: `Aset ini masih digunakan oleh karakter "${charName}" dan tidak dapat dihapus.`,
            },
          };
        }
        const next = registry.filter(
          (entry) => !(entry && entry.id === safeId && entry.category === category)
        );
        await atomicWriteJson(PERMANENT_LIBRARY_JSON_PATH, next);
        const itemAssetDir = path.resolve(LIBRARY_DIR_PATH, category, safeId);
        if (itemAssetDir.startsWith(LIBRARY_DIR_PATH + path.sep) && existsSync(itemAssetDir)) {
          await fs.rm(itemAssetDir, { recursive: true, force: true });
        }
        if (category === 'hair') {
          await pruneHairManifestSafely(characters, next, { deletedHairId: safeId });
        }
        invalidateFile(PERMANENT_LIBRARY_JSON_PATH);
        return { status: 200, payload: { ok: true, persistedToSource: true } };
      });
      if (delLibResult.status !== 200) {
        res.status(delLibResult.status).json(delLibResult.payload);
        return;
      }
      res.json(delLibResult.payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menghapus item library.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.use(
    '/assets/hair',
    express.static(HAIR_DIR_PATH, {
      etag: false,
      lastModified: false,
      fallthrough: true,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-store');
      },
    })
  );

  app.use(
    '/assets/characters',
    express.static(CHARACTERS_DIR_PATH, {
      etag: false,
      lastModified: false,
      fallthrough: true,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-store');
      },
    })
  );

  app.use(
    '/assets/library',
    express.static(LIBRARY_DIR_PATH, {
      etag: false,
      lastModified: false,
      fallthrough: true,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-store');
      },
    })
  );

  const episodeSaveQueue = new Map<string, Promise<unknown>>();
  const EPISODE_QUEUE_KEY = '__episode_registry__';

  const readDeletedEpisodeIds = async (): Promise<Set<string>> => {
    const out = new Set<string>();
    if (!existsSync(DELETED_EPISODES_JSON_PATH)) return out;
    try {
      const parsed = JSON.parse(await fs.readFile(DELETED_EPISODES_JSON_PATH, 'utf8'));
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          const safe = sanitizeSafeSlug(id);
          if (safe) out.add(safe);
        }
      }
    } catch {
      // ignore corrupted tombstone file
    }
    return out;
  };

  const writeDeletedEpisodeIds = async (ids: Set<string>): Promise<void> => {
    const sorted = Array.from(ids)
      .map((id) => sanitizeSafeSlug(id))
      .filter((id): id is string => Boolean(id))
      .sort();
    await atomicWriteJson(DELETED_EPISODES_JSON_PATH, Array.from(new Set(sorted)));
  };

  app.get('/api/episodes/list', async (_req, res) => {
    try {
      const deleted = await readDeletedEpisodeIds();
      const episodes: Array<Record<string, unknown>> = [];
      if (existsSync(EPISODES_DIR_PATH)) {
        const dirs = await fs.readdir(EPISODES_DIR_PATH, { withFileTypes: true });
        for (const d of dirs) {
          if (!d.isDirectory()) continue;
          const safeId = sanitizeSafeSlug(d.name);
          if (!safeId || deleted.has(safeId)) continue;
          const epFile = path.join(EPISODES_DIR_PATH, safeId, 'episode.json');
          if (!existsSync(epFile)) continue;
          try {
            const parsed = JSON.parse(await fs.readFile(epFile, 'utf8')) as Record<string, unknown>;
            if (parsed && typeof parsed === 'object') {
              episodes.push(stripBlobUrls({ ...parsed, episodeId: safeId }));
            }
          } catch {
            // ignore corrupted episode file
          }
        }
      }
      res.json({
        ok: true,
        filePersistenceSupported: isFilePersistenceSupported(),
        episodes,
        tombstones: Array.from(deleted),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        filePersistenceSupported: isFilePersistenceSupported(),
        error: err instanceof Error ? err.message : 'Gagal membaca daftar episode.',
        episodes: [],
        tombstones: [],
      });
    }
  });

  app.post('/api/episodes/save', express.json({ limit: '96mb' }), async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        episode?: Record<string, unknown>;
        mediaBinaries?: Array<{
          mediaId?: string;
          role?: string;
          fileName?: string;
          mimeType?: string;
          sha256?: string;
          dataBase64?: string;
        }>;
      };
      if (!body.episode || typeof body.episode !== 'object') {
        res.status(400).json({ ok: false, persistedToSource: false, error: 'Payload episode tidak valid.' });
        return;
      }
      const cleanEp = stripBlobUrls(body.episode);
      const safeId = sanitizeSafeSlug(cleanEp.episodeId);
      if (!safeId) {
        res.status(400).json({ ok: false, persistedToSource: false, error: 'ID episode tidak valid.' });
        return;
      }
      if (!isFilePersistenceSupported()) {
        res.json({
          ok: true,
          persistedToSource: false,
          verified: false,
          filePersistenceSupported: false,
          reason: 'production_readonly',
        });
        return;
      }

      const saveRes = await enqueueSerializedTask(episodeSaveQueue, EPISODE_QUEUE_KEY, async () => {
        const deleted = await readDeletedEpisodeIds();
        if (deleted.has(safeId)) {
          deleted.delete(safeId);
          await writeDeletedEpisodeIds(deleted);
        }

        const epDir = path.resolve(EPISODES_DIR_PATH, safeId);
        if (!epDir.startsWith(EPISODES_DIR_PATH + path.sep)) {
          return { status: 400, payload: { ok: false, persistedToSource: false, error: 'Path episode tidak aman.' } };
        }
        const mediaDir = path.join(epDir, 'media');
        await fs.mkdir(mediaDir, { recursive: true });

        const writtenMediaFiles: Array<{ mediaId: string; fileName: string; sha256: string; byteLength: number }> = [];
        if (Array.isArray(body.mediaBinaries)) {
          for (const bin of body.mediaBinaries) {
            const safeMediaId = sanitizeSafeSlug(bin?.mediaId);
            if (!safeMediaId || typeof bin?.dataBase64 !== 'string' || !bin.dataBase64) continue;
            const rawBuf = Buffer.from(bin.dataBase64, 'base64');
            if (rawBuf.byteLength === 0 || rawBuf.byteLength > 32 * 1024 * 1024) continue;
            const safeFile = sanitizeSafeFileName(bin.fileName, `${safeMediaId}.bin`);
            const targetFile = path.join(mediaDir, `${safeMediaId}_${safeFile}`);
            await atomicWriteFile(targetFile, rawBuf);
            writtenMediaFiles.push({
              mediaId: safeMediaId,
              fileName: safeFile,
              sha256: computeBufferSha256(rawBuf),
              byteLength: rawBuf.byteLength,
            });
          }
        }

        const episodePath = path.join(epDir, 'episode.json');
        const manifestPath = path.join(epDir, 'manifest.json');
        await Promise.all([
          atomicWriteJson(episodePath, {
            ...cleanEp,
            episodeId: safeId,
            sourcePersistence: {
              persistedToSource: true,
              verified: true,
            },
          }),
          atomicWriteJson(manifestPath, {
            schema: 'kiboverse-episode-disk-manifest-v1',
            episodeId: safeId,
            updatedAt: Date.now(),
            mediaFiles: writtenMediaFiles,
            dependencyManifest: cleanEp.dependencyManifest ?? null,
          }),
        ]);

        const verified =
          (await verifyAssetUrlOnDisk(`/assets/episodes/${safeId}/episode.json`, 'json')) &&
          (await verifyAssetUrlOnDisk(`/assets/episodes/${safeId}/manifest.json`, 'json'));

        return {
          status: 200,
          payload: {
            ok: true,
            persistedToSource: verified,
            verified,
            filePersistenceSupported: true,
            episodeId: safeId,
            mediaCount: writtenMediaFiles.length,
          },
        };
      });

      res.status(saveRes.status).json(saveRes.payload);
    } catch (err) {
      res.status(500).json({
        ok: false,
        persistedToSource: false,
        verified: false,
        error: err instanceof Error ? err.message : 'Gagal menyimpan episode ke source.',
      });
    }
  });

  app.delete('/api/episodes/:id', async (req, res) => {
    try {
      const safeId = sanitizeSafeSlug(req.params.id);
      if (!safeId) {
        res.status(400).json({ ok: false, error: 'ID episode tidak valid.' });
        return;
      }
      if (!isFilePersistenceSupported()) {
        res.json({ ok: true, persistedToSource: false, filePersistenceSupported: false });
        return;
      }
      await enqueueSerializedTask(episodeSaveQueue, EPISODE_QUEUE_KEY, async () => {
        const deleted = await readDeletedEpisodeIds();
        deleted.add(safeId);
        await writeDeletedEpisodeIds(deleted);

        const epDir = path.resolve(EPISODES_DIR_PATH, safeId);
        if (epDir.startsWith(EPISODES_DIR_PATH + path.sep) && existsSync(epDir)) {
          await fs.rm(epDir, { recursive: true, force: true });
        }
      });
      res.json({ ok: true, persistedToSource: true, episodeId: safeId });
    } catch (err) {
      res.status(500).json({
        ok: false,
        persistedToSource: false,
        error: err instanceof Error ? err.message : 'Gagal menghapus episode.',
      });
    }
  });

  app.use(
    '/assets/episodes',
    express.static(EPISODES_DIR_PATH, {
      etag: false,
      lastModified: false,
      fallthrough: true,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-store');
      },
    })
  );

  // ===========================================================================
  // P3.2 DETERMINISTIC SERVER FFMPEG EXPORT MP4 (H.264 BT.709 + AAC 48kHz + FFPROBE)
  // ===========================================================================

  const MP4_JOBS_BASE_DIR = path.resolve(os.tmpdir(), 'kiboverse-mp4-jobs');
  const MAX_CONCURRENT_MP4_JOBS = 2;
  const JOB_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
  const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  interface TimeIntervalInput {
    startSec: number;
    endSec: number;
  }

  interface ServerMp4Job {
    jobId: string;
    episodeId: string;
    fileName: string;
    jobDir: string;
    audioPath: string;
    outputPath: string;
    width: number;
    height: number;
    fps: number;
    totalFrames: number;
    durationSec: number;
    bitrateMbps: number;
    expectedAudioActive: boolean;
    voIntervals: TimeIntervalInput[];
    bgmIntervals: TimeIntervalInput[];
    sfxIntervals: TimeIntervalInput[];
    audioUploaded: boolean;
    framesWritten: number;
    status: 'created' | 'encoding' | 'finalizing' | 'completed' | 'cancelled' | 'failed';
    error: string | null;
    ffmpegProc: ChildProcess | null;
    ffmpegExitPromise: Promise<number | null> | null;
    ffmpegStderrTail: string;
    createdAt: number;
    lastActivityAt: number;
    completedAt: number | null;
    fileSizeBytes: number;
  }

  const mp4Jobs = new Map<string, ServerMp4Job>();
  let cachedFfmpegCaps: {
    checkedAt: number;
    ffmpegAvailable: boolean;
    ffprobeAvailable: boolean;
    hasLibx264: boolean;
    hasAac: boolean;
    ffmpegVersion: string | null;
    error: string | null;
  } | null = null;

  const probeServerFfmpegCapabilities = async () => {
    const now = Date.now();
    if (cachedFfmpegCaps && now - cachedFfmpegCaps.checkedAt < 15000) {
      return cachedFfmpegCaps;
    }
    try {
      const [{ stdout: verOut }, { stdout: encOut }, { stdout: probeOut }] = await Promise.all([
        execFileAsync('ffmpeg', ['-version'], { timeout: 4000 }),
        execFileAsync('ffmpeg', ['-hide_banner', '-encoders'], { timeout: 4000 }),
        execFileAsync('ffprobe', ['-version'], { timeout: 4000 }),
      ]);
      const firstLine = verOut.split(/\r?\n/)[0]?.trim() || 'ffmpeg';
      const hasLibx264 = /\blibx264\b/.test(encOut);
      const hasAac = /\baac\b/.test(encOut);
      const ffprobeAvailable = probeOut.includes('ffprobe version');
      cachedFfmpegCaps = {
        checkedAt: now,
        ffmpegAvailable: hasLibx264 && hasAac,
        ffprobeAvailable,
        hasLibx264,
        hasAac,
        ffmpegVersion: firstLine,
        error:
          hasLibx264 && hasAac
            ? null
            : `Codec FFmpeg belum lengkap (libx264=${hasLibx264}, aac=${hasAac}).`,
      };
    } catch (err) {
      cachedFfmpegCaps = {
        checkedAt: now,
        ffmpegAvailable: false,
        ffprobeAvailable: false,
        hasLibx264: false,
        hasAac: false,
        ffmpegVersion: null,
        error: err instanceof Error ? err.message : 'FFmpeg/FFprobe tidak tersedia di server.',
      };
    }
    return cachedFfmpegCaps;
  };

  const cleanupMp4JobFiles = async (job: ServerMp4Job, keepOutputForCompleted = false) => {
    if (job.ffmpegProc && !job.ffmpegProc.killed) {
      try {
        job.ffmpegProc.kill('SIGKILL');
      } catch {
        // ignore kill failures
      }
      job.ffmpegProc = null;
    }
    if (existsSync(job.audioPath)) {
      await fs.rm(job.audioPath, { force: true }).catch(() => {});
    }
    if (!keepOutputForCompleted) {
      const resolved = path.resolve(job.jobDir);
      if (resolved.startsWith(MP4_JOBS_BASE_DIR + path.sep) && existsSync(resolved)) {
        await fs.rm(resolved, { recursive: true, force: true }).catch(() => {});
      }
    }
  };

  const sanitizeIntervals = (raw: unknown, maxSec: number): TimeIntervalInput[] => {
    if (!Array.isArray(raw)) return [];
    const out: TimeIntervalInput[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const r = item as { startSec?: unknown; endSec?: unknown };
      const s = typeof r.startSec === 'number' && Number.isFinite(r.startSec) ? Math.max(0, r.startSec) : -1;
      const e = typeof r.endSec === 'number' && Number.isFinite(r.endSec) ? Math.min(maxSec, r.endSec) : -1;
      if (s >= 0 && e > s) {
        out.push({ startSec: s, endSec: e });
      }
      if (out.length >= 256) break;
    }
    return out;
  };

  const measureDecodedMp4Audio = async (
    mp4Path: string,
    sampleRate: number,
    channels: number,
    voIntervals: TimeIntervalInput[],
    bgmIntervals: TimeIntervalInput[],
    sfxIntervals: TimeIntervalInput[]
  ): Promise<{
    totalSamplesPerChannel: number;
    decodedDurationSec: number;
    peakDbfs: number;
    rmsDbfs: number;
    clippedSamples: number;
    layerEnergy: {
      vo: { intervalCount: number; peakDbfs: number; rmsDbfs: number };
      bgm: { intervalCount: number; peakDbfs: number; rmsDbfs: number };
      sfx: { intervalCount: number; peakDbfs: number; rmsDbfs: number };
    };
  }> => {
    const pcmBuf = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      const proc = spawn(
        'ffmpeg',
        ['-v', 'error', '-i', mp4Path, '-vn', '-f', 'f32le', '-ac', String(channels), '-ar', String(sampleRate), 'pipe:1'],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      let errStr = '';
      proc.stdout?.on('data', (chunk: Buffer) => {
        totalBytes += chunk.byteLength;
        if (totalBytes <= 96 * 1024 * 1024) {
          chunks.push(chunk);
        }
      });
      proc.stderr?.on('data', (d: Buffer) => {
        errStr += d.toString('utf8');
      });
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`Gagal decode audio MP4 untuk verifikasi: ${errStr.trim() || code}`));
          return;
        }
        resolve(Buffer.concat(chunks, totalBytes));
      });
    });

    const totalFrames = Math.floor(pcmBuf.byteLength / (channels * 4));
    const floats = new Float32Array(
      pcmBuf.buffer,
      pcmBuf.byteOffset,
      Math.floor(pcmBuf.byteLength / 4)
    );
    const toDbfs = (v: number) => (v <= 1e-6 ? -120 : Number((20 * Math.log10(v)).toFixed(2)));

    let peakAll = 0;
    let sumSqAll = 0;
    let clippedAll = 0;
    for (let i = 0; i < totalFrames; i += 1) {
      const l = floats[i * channels];
      const r = channels > 1 ? floats[i * channels + 1] : l;
      const al = Math.abs(l);
      const ar = Math.abs(r);
      if (al > peakAll) peakAll = al;
      if (ar > peakAll) peakAll = ar;
      if (al >= 0.9999) clippedAll += 1;
      if (ar >= 0.9999) clippedAll += 1;
      sumSqAll += l * l + r * r;
    }
    const rmsAll = totalFrames > 0 ? Math.sqrt(sumSqAll / (totalFrames * channels)) : 0;

    const measureIntervals = (intervals: TimeIntervalInput[]) => {
      if (intervals.length === 0 || totalFrames === 0) {
        return { intervalCount: intervals.length, peakDbfs: -120, rmsDbfs: -120 };
      }
      let peak = 0;
      let sumSq = 0;
      let count = 0;
      for (const iv of intervals) {
        const sIdx = Math.max(0, Math.floor(iv.startSec * sampleRate));
        const eIdx = Math.min(totalFrames, Math.ceil(iv.endSec * sampleRate));
        for (let i = sIdx; i < eIdx; i += 1) {
          const l = floats[i * channels];
          const r = channels > 1 ? floats[i * channels + 1] : l;
          const al = Math.abs(l);
          const ar = Math.abs(r);
          if (al > peak) peak = al;
          if (ar > peak) peak = ar;
          sumSq += l * l + r * r;
          count += 1;
        }
      }
      const rms = count > 0 ? Math.sqrt(sumSq / (count * channels)) : 0;
      return {
        intervalCount: intervals.length,
        peakDbfs: toDbfs(peak),
        rmsDbfs: toDbfs(rms),
      };
    };

    return {
      totalSamplesPerChannel: totalFrames,
      decodedDurationSec: Number((totalFrames / sampleRate).toFixed(3)),
      peakDbfs: toDbfs(peakAll),
      rmsDbfs: toDbfs(rmsAll),
      clippedSamples: clippedAll,
      layerEnergy: {
        vo: measureIntervals(voIntervals),
        bgm: measureIntervals(bgmIntervals),
        sfx: measureIntervals(sfxIntervals),
      },
    };
  };

  const spotCheckMp4Frames = async (
    mp4Path: string,
    durationSec: number,
    width: number,
    height: number
  ): Promise<
    Array<{
      label: 'start' | 'middle' | 'end';
      timeSec: number;
      meanLuma: number;
      nonBlack: boolean;
    }>
  > => {
    const times: Array<{ label: 'start' | 'middle' | 'end'; timeSec: number }> = [
      { label: 'start', timeSec: Math.min(0.03, Math.max(0, durationSec * 0.05)) },
      { label: 'middle', timeSec: Math.max(0, Number((durationSec * 0.5).toFixed(3))) },
      { label: 'end', timeSec: Math.max(0, Number(Math.max(0, durationSec - 0.05).toFixed(3))) },
    ];
    const results: Array<{
      label: 'start' | 'middle' | 'end';
      timeSec: number;
      meanLuma: number;
      nonBlack: boolean;
    }> = [];
    for (const item of times) {
      const rgbBuf = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        const proc = spawn(
          'ffmpeg',
          [
            '-v',
            'error',
            '-ss',
            String(item.timeSec),
            '-i',
            mp4Path,
            '-frames:v',
            '1',
            '-vf',
            'scale=64:114',
            '-f',
            'rawvideo',
            '-pix_fmt',
            'rgb24',
            'pipe:1',
          ],
          { stdio: ['ignore', 'pipe', 'pipe'] }
        );
        let errTxt = '';
        proc.stdout?.on('data', (c: Buffer) => chunks.push(c));
        proc.stderr?.on('data', (d: Buffer) => {
          errTxt += d.toString('utf8');
        });
        proc.on('error', reject);
        proc.on('close', (code) => {
          if (code !== 0) {
            reject(new Error(`Spot-check frame gagal (${item.label}): ${errTxt.trim() || code}`));
            return;
          }
          resolve(Buffer.concat(chunks));
        });
      });
      void width;
      void height;
      const pixels = Math.floor(rgbBuf.byteLength / 3);
      let lumaSum = 0;
      for (let i = 0; i < pixels; i += 1) {
        const r = rgbBuf[i * 3];
        const g = rgbBuf[i * 3 + 1];
        const b = rgbBuf[i * 3 + 2];
        lumaSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      const meanLuma = pixels > 0 ? Number((lumaSum / pixels).toFixed(2)) : 0;
      results.push({
        label: item.label,
        timeSec: item.timeSec,
        meanLuma,
        nonBlack: pixels > 0 && meanLuma > 1.0,
      });
    }
    return results;
  };

  // Prune stale/expired MP4 export jobs periodically
  const mp4JanitorTimer = setInterval(() => {
    const now = Date.now();
    for (const [jid, job] of Array.from(mp4Jobs.entries())) {
      const idleTooLong =
        (job.status === 'created' || job.status === 'encoding') && now - job.lastActivityAt > 5 * 60 * 1000;
      const completedExpired =
        (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') &&
        now - job.lastActivityAt > 30 * 60 * 1000;
      if (idleTooLong || completedExpired) {
        mp4Jobs.delete(jid);
        void cleanupMp4JobFiles(job, false);
      }
    }
  }, 60 * 1000);
  mp4JanitorTimer.unref?.();

  app.get('/api/export-mp4/capabilities', async (_req, res) => {
    try {
      const caps = await probeServerFfmpegCapabilities();
      await fs.mkdir(MP4_JOBS_BASE_DIR, { recursive: true });
      let freeBytes: number | null = null;
      try {
        const st = await fs.statfs(MP4_JOBS_BASE_DIR);
        freeBytes = Number(st.bavail) * Number(st.bsize);
      } catch {
        freeBytes = null;
      }
      res.json({
        ok: true,
        ffmpegAvailable: caps.ffmpegAvailable,
        ffprobeAvailable: caps.ffprobeAvailable,
        hasLibx264: caps.hasLibx264,
        hasAac: caps.hasAac,
        ffmpegVersion: caps.ffmpegVersion,
        error: caps.error,
        freeDiskBytes: freeBytes,
        activeJobs: Array.from(mp4Jobs.values()).filter(
          (j) => j.status === 'created' || j.status === 'encoding' || j.status === 'finalizing'
        ).length,
        maxConcurrentJobs: MAX_CONCURRENT_MP4_JOBS,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        ffmpegAvailable: false,
        ffprobeAvailable: false,
        error: err instanceof Error ? err.message : 'Gagal memeriksa kemampuan encoder server.',
      });
    }
  });

  app.post('/api/export-mp4/jobs', express.json({ limit: '512kb' }), async (req, res) => {
    try {
      const caps = await probeServerFfmpegCapabilities();
      if (!caps.ffmpegAvailable || !caps.ffprobeAvailable) {
        res.status(503).json({
          ok: false,
          error: caps.error || 'FFmpeg (libx264 + aac) atau FFprobe tidak tersedia di server.',
        });
        return;
      }

      const activeCount = Array.from(mp4Jobs.values()).filter(
        (j) => j.status === 'created' || j.status === 'encoding' || j.status === 'finalizing'
      ).length;
      if (activeCount >= MAX_CONCURRENT_MP4_JOBS) {
        res.status(429).json({
          ok: false,
          error: 'Antrean render MP4 server penuh. Tunggu atau batalkan proses ekspor yang sedang berjalan.',
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const episodeId = sanitizeSafeSlug(body.episodeId) || 'episode';
      const slug = sanitizeSafeSlug(body.slug) || episodeId;
      const width = Number(body.width);
      const height = Number(body.height);
      const fps = Number(body.fps);
      const totalFrames = Number(body.totalFrames);
      const durationSec = Number(body.durationSec);
      const bitrateMbps = Number.isFinite(Number(body.bitrateMbps))
        ? Math.max(4, Math.min(22, Number(body.bitrateMbps)))
        : 16;

      if (width !== 1080 || height !== 1920 || fps !== 30) {
        res.status(400).json({
          ok: false,
          error: 'Target ekspor permanen harus 1080 × 1920 pada 30 FPS.',
        });
        return;
      }
      if (!Number.isInteger(totalFrames) || totalFrames < 1 || totalFrames > 2700) {
        res.status(400).json({
          ok: false,
          error: 'Jumlah frame harus bilangan bulat 1..2700 (maks 90 detik).',
        });
        return;
      }
      if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > 90.1) {
        res.status(400).json({
          ok: false,
          error: 'Durasi episode harus > 0 dan <= 90 detik.',
        });
        return;
      }

      const jobId = `mp4_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const jobDir = path.resolve(MP4_JOBS_BASE_DIR, jobId);
      if (!jobDir.startsWith(MP4_JOBS_BASE_DIR + path.sep)) {
        res.status(400).json({ ok: false, error: 'Path job ekspor tidak valid.' });
        return;
      }
      await fs.mkdir(jobDir, { recursive: true });

      const fileName = `${slug}-1080x1920-30fps.mp4`;
      const job: ServerMp4Job = {
        jobId,
        episodeId,
        fileName,
        jobDir,
        audioPath: path.join(jobDir, 'audio.wav'),
        outputPath: path.join(jobDir, 'output.mp4'),
        width,
        height,
        fps,
        totalFrames,
        durationSec: Number((totalFrames / fps).toFixed(6)),
        bitrateMbps,
        expectedAudioActive: Boolean(body.expectedAudioActive),
        voIntervals: sanitizeIntervals(body.voIntervals, durationSec + 0.1),
        bgmIntervals: sanitizeIntervals(body.bgmIntervals, durationSec + 0.1),
        sfxIntervals: sanitizeIntervals(body.sfxIntervals, durationSec + 0.1),
        audioUploaded: false,
        framesWritten: 0,
        status: 'created',
        error: null,
        ffmpegProc: null,
        ffmpegExitPromise: null,
        ffmpegStderrTail: '',
        createdAt: Date.now(),
        lastActivityAt: Date.now(),
        completedAt: null,
        fileSizeBytes: 0,
      };
      mp4Jobs.set(jobId, job);

      res.json({
        ok: true,
        jobId,
        fileName,
        quantizedDurationSec: job.durationSec,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal membuat sesi ekspor MP4.',
      });
    }
  });

  app.post(
    '/api/export-mp4/jobs/:jobId/audio',
    express.raw({ type: 'application/octet-stream', limit: '64mb' }),
    async (req, res) => {
      const jobId = String(req.params.jobId || '');
      if (!JOB_ID_RE.test(jobId)) {
        res.status(400).json({ ok: false, error: 'Job ID tidak valid.' });
        return;
      }
      const job = mp4Jobs.get(jobId);
      if (!job || job.status !== 'created') {
        res.status(404).json({ ok: false, error: 'Sesi ekspor tidak ditemukan atau sudah dimulai.' });
        return;
      }
      try {
        const buf = req.body as Buffer;
        if (!Buffer.isBuffer(buf) || buf.byteLength < 44) {
          res.status(400).json({ ok: false, error: 'Payload WAV audio master tidak valid.' });
          return;
        }
        const riff = buf.subarray(0, 4).toString('ascii');
        const wave = buf.subarray(8, 12).toString('ascii');
        if (riff !== 'RIFF' || wave !== 'WAVE') {
          res.status(400).json({ ok: false, error: 'Header audio harus berupa PCM WAV valid.' });
          return;
        }

        await fs.writeFile(job.audioPath, buf);
        job.audioUploaded = true;
        job.status = 'encoding';
        job.lastActivityAt = Date.now();

        const args = [
          '-y',
          '-f',
          'image2pipe',
          '-vcodec',
          'png',
          '-framerate',
          String(job.fps),
          '-i',
          'pipe:0',
          '-i',
          job.audioPath,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-vf',
          'scale=1080:1920:out_color_matrix=bt709:out_range=tv,format=yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-pix_fmt',
          'yuv420p',
          '-profile:v',
          'high',
          '-level',
          '4.1',
          '-b:v',
          `${job.bitrateMbps}M`,
          '-maxrate',
          '20M',
          '-bufsize',
          '32M',
          '-r',
          String(job.fps),
          '-vsync',
          'cfr',
          '-g',
          '60',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-colorspace',
          'bt709',
          '-color_range',
          'tv',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-ar',
          '48000',
          '-ac',
          '2',
          '-movflags',
          '+faststart',
          '-t',
          job.durationSec.toFixed(6),
          job.outputPath,
        ];

        const proc = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
        job.ffmpegProc = proc;
        proc.stderr?.on('data', (chunk: Buffer) => {
          job.ffmpegStderrTail = (job.ffmpegStderrTail + chunk.toString('utf8')).slice(-3000);
        });
        job.ffmpegExitPromise = new Promise<number | null>((resolve) => {
          proc.on('error', (err) => {
            job.error = err.message;
            resolve(-1);
          });
          proc.on('close', (code) => {
            resolve(code);
          });
        });

        res.json({ ok: true, audioBytes: buf.byteLength, ffmpegStarted: true });
      } catch (err) {
        job.status = 'failed';
        job.error = err instanceof Error ? err.message : 'Gagal memulai encoder FFmpeg.';
        await cleanupMp4JobFiles(job, false);
        res.status(500).json({ ok: false, error: job.error });
      }
    }
  );

  app.post(
    '/api/export-mp4/jobs/:jobId/frames',
    express.raw({ type: 'application/octet-stream', limit: '48mb' }),
    async (req, res) => {
      const jobId = String(req.params.jobId || '');
      if (!JOB_ID_RE.test(jobId)) {
        res.status(400).json({ ok: false, error: 'Job ID tidak valid.' });
        return;
      }
      const job = mp4Jobs.get(jobId);
      if (!job || job.status !== 'encoding' || !job.ffmpegProc || !job.ffmpegProc.stdin) {
        res.status(404).json({ ok: false, error: 'Sesi encoding tidak aktif atau sudah dibatalkan.' });
        return;
      }

      try {
        const packet = req.body as Buffer;
        if (!Buffer.isBuffer(packet) || packet.byteLength < 16) {
          res.status(400).json({ ok: false, error: 'Paket frame PNG tidak valid.' });
          return;
        }

        const stdin = job.ffmpegProc.stdin;
        let offset = 0;
        let batchCount = 0;
        while (offset + 8 <= packet.byteLength) {
          const frameIndex = packet.readUInt32LE(offset);
          const pngLen = packet.readUInt32LE(offset + 4);
          offset += 8;
          if (pngLen < 16 || offset + pngLen > packet.byteLength) {
            res.status(400).json({ ok: false, error: 'Ukuran frame PNG rusak dalam paket.' });
            return;
          }
          if (frameIndex !== job.framesWritten) {
            res.status(409).json({
              ok: false,
              error: `Urutan frame tidak sinkron (diterima ${frameIndex}, diharapkan ${job.framesWritten}).`,
            });
            return;
          }
          const pngSlice = packet.subarray(offset, offset + pngLen);
          offset += pngLen;

          if (!pngSlice.subarray(0, 8).equals(PNG_MAGIC)) {
            res.status(400).json({ ok: false, error: `Frame #${frameIndex} bukan gambar PNG valid.` });
            return;
          }
          if (job.status !== 'encoding' || !stdin.writable) {
            res.status(409).json({ ok: false, error: 'Encoder dihentikan sebelum frame selesai ditulis.' });
            return;
          }

          const canContinue = stdin.write(pngSlice);
          if (!canContinue) {
            await new Promise<void>((resolve, reject) => {
              const onDrain = () => {
                cleanupListeners();
                resolve();
              };
              const onErr = (e: Error) => {
                cleanupListeners();
                reject(e);
              };
              const onClose = () => {
                cleanupListeners();
                reject(new Error('Pipe encoder FFmpeg tertutup saat backpressure.'));
              };
              const cleanupListeners = () => {
                stdin.off('drain', onDrain);
                stdin.off('error', onErr);
                stdin.off('close', onClose);
              };
              stdin.on('drain', onDrain);
              stdin.on('error', onErr);
              stdin.on('close', onClose);
            });
          }

          job.framesWritten += 1;
          batchCount += 1;
          job.lastActivityAt = Date.now();
        }

        if (offset !== packet.byteLength) {
          res.status(400).json({ ok: false, error: 'Sisa byte paket frame tidak valid.' });
          return;
        }

        res.json({
          ok: true,
          acceptedFrames: batchCount,
          framesWritten: job.framesWritten,
          totalFrames: job.totalFrames,
        });
      } catch (err) {
        job.status = 'failed';
        job.error = err instanceof Error ? err.message : 'Gagal menulis frame ke FFmpeg.';
        await cleanupMp4JobFiles(job, false);
        res.status(500).json({ ok: false, error: job.error });
      }
    }
  );

  app.post('/api/export-mp4/jobs/:jobId/finalize', async (req, res) => {
    const jobId = String(req.params.jobId || '');
    if (!JOB_ID_RE.test(jobId)) {
      res.status(400).json({ ok: false, error: 'Job ID tidak valid.' });
      return;
    }
    const job = mp4Jobs.get(jobId);
    if (!job || (job.status !== 'encoding' && job.status !== 'finalizing')) {
      res.status(404).json({ ok: false, error: 'Sesi finalisasi MP4 tidak ditemukan atau sudah berakhir.' });
      return;
    }

    job.status = 'finalizing';
    job.lastActivityAt = Date.now();

    try {
      if (job.framesWritten !== job.totalFrames) {
        throw new Error(
          `Jumlah frame belum lengkap (${job.framesWritten}/${job.totalFrames}) — ekspor dibatalkan agar file tidak terpotong.`
        );
      }

      if (job.ffmpegProc?.stdin && job.ffmpegProc.stdin.writable) {
        job.ffmpegProc.stdin.end();
      }

      const exitCode = job.ffmpegExitPromise ? await job.ffmpegExitPromise : -1;
      job.ffmpegProc = null;
      if (exitCode !== 0 || !existsSync(job.outputPath)) {
        throw new Error(
          `FFmpeg gagal membuat MP4 (exit=${exitCode}): ${job.ffmpegStderrTail.split(/\r?\n/).slice(-4).join(' ')}`
        );
      }

      // Remove intermediate WAV immediately after mux succeeds
      if (existsSync(job.audioPath)) {
        await fs.rm(job.audioPath, { force: true }).catch(() => {});
      }

      // Verify real container & media streams via ffprobe
      const { stdout: probeJsonText } = await execFileAsync(
        'ffprobe',
        ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', job.outputPath],
        { timeout: 15000 }
      );
      const probe = JSON.parse(probeJsonText) as {
        format?: { format_name?: string; duration?: string; size?: string; bit_rate?: string };
        streams?: Array<{
          codec_type?: string;
          codec_name?: string;
          profile?: string;
          width?: number;
          height?: number;
          pix_fmt?: string;
          avg_frame_rate?: string;
          sample_rate?: string;
          channels?: number;
          nb_frames?: string;
          duration?: string;
          bit_rate?: string;
        }>;
      };

      const vStream = probe.streams?.find((s) => s.codec_type === 'video');
      const aStream = probe.streams?.find((s) => s.codec_type === 'audio');
      if (!vStream || vStream.codec_name !== 'h264') {
        throw new Error(`Track video bukan H.264 valid (${vStream?.codec_name ?? 'tidak ada'}).`);
      }
      if (vStream.width !== 1080 || vStream.height !== 1920 || vStream.pix_fmt !== 'yuv420p') {
        throw new Error(
          `Dimensi/pixel format video MP4 tidak sesuai target (${vStream.width}×${vStream.height} ${vStream.pix_fmt}).`
        );
      }
      if (!aStream || aStream.codec_name !== 'aac') {
        throw new Error(`Track audio bukan AAC valid (${aStream?.codec_name ?? 'tidak ada'}).`);
      }
      if (Number(aStream.sample_rate) !== 48000 || Number(aStream.channels) !== 2) {
        throw new Error(
          `Format audio MP4 harus 48 kHz stereo (aktual: ${aStream.sample_rate} Hz, ${aStream.channels} ch).`
        );
      }

      const actualDurationSec = Number(probe.format?.duration ?? vStream.duration ?? 0);
      const durationDeltaMs = Number((Math.abs(actualDurationSec - job.durationSec) * 1000).toFixed(1));
      if (durationDeltaMs > 120) {
        throw new Error(
          `Durasi MP4 (${actualDurationSec.toFixed(3)}s) menyimpang dari timeline (${job.durationSec.toFixed(3)}s).`
        );
      }

      const [stat, frameChecks, audioDecodeStats] = await Promise.all([
        fs.stat(job.outputPath),
        spotCheckMp4Frames(job.outputPath, actualDurationSec || job.durationSec, 1080, 1920),
        measureDecodedMp4Audio(
          job.outputPath,
          48000,
          2,
          job.voIntervals,
          job.bgmIntervals,
          job.sfxIntervals
        ),
      ]);

      if (stat.size < 4096) {
        throw new Error('Ukuran file MP4 tidak wajar / terlalu kecil.');
      }
      if (job.expectedAudioActive && audioDecodeStats.rmsDbfs <= -110) {
        throw new Error(
          'Audio master seharusnya aktif, tetapi track AAC pada MP4 hasil akhir terdeteksi bisu total.'
        );
      }

      job.status = 'completed';
      job.completedAt = Date.now();
      job.lastActivityAt = Date.now();
      job.fileSizeBytes = stat.size;

      const parsedFrames = Number(vStream.nb_frames ?? job.framesWritten);
      res.json({
        ok: true,
        jobId: job.jobId,
        fileName: job.fileName,
        fileSizeBytes: stat.size,
        previewUrl: `/api/export-mp4/jobs/${job.jobId}/file`,
        downloadUrl: `/api/export-mp4/jobs/${job.jobId}/file?download=1`,
        verification: {
          encoderPath: 'server_ffmpeg',
          containerFormat: probe.format?.format_name || 'mp4',
          videoCodec: `${vStream.codec_name} (${vStream.profile || 'High'})`,
          audioCodec: `${aStream.codec_name} (${aStream.profile || 'LC'})`,
          width: vStream.width,
          height: vStream.height,
          pixFmt: vStream.pix_fmt,
          fpsText: vStream.avg_frame_rate || '30/1',
          frameCount: Number.isFinite(parsedFrames) ? parsedFrames : job.framesWritten,
          durationSec: Number(actualDurationSec.toFixed(3)),
          durationDeltaMs,
          videoBitrateKbps: Math.round(Number(vStream.bit_rate ?? 0) / 1000),
          audioBitrateKbps: Math.round(Number(aStream.bit_rate ?? 0) / 1000),
          audioSampleRate: Number(aStream.sample_rate),
          audioChannels: Number(aStream.channels),
          audioPeakDbfs: audioDecodeStats.peakDbfs,
          audioRmsDbfs: audioDecodeStats.rmsDbfs,
          audioClippedSamples: audioDecodeStats.clippedSamples,
          layerEnergy: audioDecodeStats.layerEnergy,
          frameChecks,
        },
      });
    } catch (err) {
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : 'Gagal memfinalisasi dan memverifikasi MP4.';
      await cleanupMp4JobFiles(job, false);
      res.status(500).json({ ok: false, error: job.error });
    }
  });

  app.get('/api/export-mp4/jobs/:jobId/file', (req, res) => {
    const jobId = String(req.params.jobId || '');
    if (!JOB_ID_RE.test(jobId)) {
      res.status(400).json({ ok: false, error: 'Job ID tidak valid.' });
      return;
    }
    const job = mp4Jobs.get(jobId);
    if (!job || job.status !== 'completed' || !existsSync(job.outputPath)) {
      res.status(404).json({ ok: false, error: 'File MP4 tidak ditemukan atau sudah kedaluwarsa.' });
      return;
    }
    job.lastActivityAt = Date.now();
    const isDownload = req.query.download === '1';
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${job.fileName}"`
    );
    res.sendFile(job.outputPath);
  });

  const handleCancelOrDeleteMp4Job = async (req: express.Request, res: express.Response) => {
    const jobId = String(req.params.jobId || '');
    if (!JOB_ID_RE.test(jobId)) {
      res.status(400).json({ ok: false, error: 'Job ID tidak valid.' });
      return;
    }
    const job = mp4Jobs.get(jobId);
    if (!job) {
      res.json({ ok: true, cancelled: true, alreadyCleaned: true });
      return;
    }
    job.status = 'cancelled';
    mp4Jobs.delete(jobId);
    await cleanupMp4JobFiles(job, false);
    res.json({ ok: true, cancelled: true, jobId });
  };

  app.post('/api/export-mp4/jobs/:jobId/cancel', (req, res) => {
    void handleCancelOrDeleteMp4Job(req, res);
  });
  app.delete('/api/export-mp4/jobs/:jobId', (req, res) => {
    void handleCancelOrDeleteMp4Job(req, res);
  });

  // Vite emits the entry scripts, styles and fonts under /assets as well.
  const assetRoot = IS_PRODUCTION ? path.join(DIST_DIR_PATH, 'assets') : PUBLIC_ASSETS_DIR_PATH;
  app.use('/assets', express.static(assetRoot, { index: false, redirect: false }));

  // CRITICAL: Never let missing /assets/* or /api/* fall through into Vite SPA index.html (200 OK).
  app.use('/assets', (_req, res) => {
    res.status(404).json({ ok: false, error: 'Asset file not found on disk.' });
  });
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });

  if (!IS_PRODUCTION) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR_PATH));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR_PATH, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
