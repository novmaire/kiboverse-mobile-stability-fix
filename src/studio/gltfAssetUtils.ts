export interface ExtractedGltfMaterialMeta {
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

export interface ExtractedGltfTextureMeta {
  index: number;
  name: string;
  sourceImageIndex: number | null;
  mimeType: string;
  uri: string | null;
  embeddedInBinary: boolean;
  byteLength: number | null;
}

export interface ParsedGltfAssetMetadata {
  valid: boolean;
  format: 'glb' | 'gltf' | 'invalid';
  byteLength: number;
  fingerprint: string;
  generator: string | null;
  version: string | null;
  nodeCount: number;
  meshNames: string[];
  hasSkins: boolean;
  materials: ExtractedGltfMaterialMeta[];
  textures: ExtractedGltfTextureMeta[];
}

function toUint8Array(raw: ArrayBuffer | Uint8Array | null | undefined): Uint8Array | null {
  if (!raw) return null;
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  return null;
}

function looksLikeHtmlOrTextError(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.byteLength, 128);
  let head = '';
  for (let i = 0; i < sampleLen; i++) {
    head += String.fromCharCode(bytes[i]);
  }
  const trimmed = head.trimStart().toLowerCase();
  return (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<head') ||
    trimmed.startsWith('<script') ||
    trimmed.startsWith('not found')
  );
}

/**
 * Validates that a downloaded or uploaded ArrayBuffer is genuinely a binary GLB
 * ('glTF' magic 0x46546C67) or JSON glTF document with an `asset` block,
 * preventing Vite SPA fallback HTML pages from ever masquerading as 3D assets.
 */
export function isValidGltfOrGlbBuffer(
  raw: ArrayBuffer | Uint8Array | null | undefined,
  fileName?: string
): boolean {
  const bytes = toUint8Array(raw);
  if (!bytes || bytes.byteLength < 12) return false;
  if (looksLikeHtmlOrTextError(bytes)) return false;

  // GLB little-endian magic 'glTF' = 0x46546C67
  if (
    bytes[0] === 0x67 &&
    bytes[1] === 0x6c &&
    bytes[2] === 0x54 &&
    bytes[3] === 0x46
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const version = view.getUint32(4, true);
    const declaredLength = view.getUint32(8, true);
    if (version < 1 || version > 2) return false;
    if (declaredLength < 12 || declaredLength > bytes.byteLength + 64) return false;
    return true;
  }

  // Fallback for JSON .gltf
  const lowerName = (fileName || '').toLowerCase();
  if (lowerName.endsWith('.glb')) return false;

  try {
    const sample = new TextDecoder('utf-8', { fatal: false }).decode(
      bytes.subarray(0, Math.min(bytes.byteLength, 256))
    );
    if (!sample.trimStart().startsWith('{')) return false;
    const fullText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const parsed = JSON.parse(fullText) as { asset?: { version?: unknown } };
    return Boolean(parsed && typeof parsed === 'object' && parsed.asset && typeof parsed.asset === 'object');
  } catch {
    return false;
  }
}

export function computeFastBufferFingerprint(raw: ArrayBuffer | Uint8Array): string {
  const bytes = toUint8Array(raw);
  if (!bytes || bytes.byteLength === 0) return 'empty-0';
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(bytes.byteLength / 4096));
  for (let i = 0; i < bytes.byteLength; i += step) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  hash ^= bytes.byteLength;
  hash = Math.imul(hash, 16777619);
  return `fnv1a-${bytes.byteLength}-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export async function computeSha256Hex(raw: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = toUint8Array(raw);
  if (!bytes) return '';
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const copied = bytes.slice().buffer;
      const digest = await crypto.subtle.digest('SHA-256', copied);
      const out = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return out;
    } catch {
      // fall through
    }
  }
  return computeFastBufferFingerprint(bytes);
}

interface RawGltfJson {
  asset?: { generator?: string; version?: string };
  nodes?: unknown[];
  meshes?: Array<{ name?: string }>;
  skins?: unknown[];
  materials?: Array<{
    name?: string;
    alphaMode?: string;
    doubleSided?: boolean;
    emissiveFactor?: number[];
    normalTexture?: { index?: number };
    pbrMetallicRoughness?: {
      baseColorFactor?: number[];
      metallicFactor?: number;
      roughnessFactor?: number;
      baseColorTexture?: { index?: number };
      metallicRoughnessTexture?: { index?: number };
    };
  }>;
  textures?: Array<{ name?: string; source?: number }>;
  images?: Array<{ name?: string; mimeType?: string; uri?: string; bufferView?: number }>;
  bufferViews?: Array<{ byteLength?: number; byteOffset?: number }>;
}

export function extractGlbManifestMetadata(
  raw: ArrayBuffer | Uint8Array,
  fileName?: string
): ParsedGltfAssetMetadata {
  const bytes = toUint8Array(raw);
  const empty: ParsedGltfAssetMetadata = {
    valid: false,
    format: 'invalid',
    byteLength: bytes?.byteLength ?? 0,
    fingerprint: bytes ? computeFastBufferFingerprint(bytes) : 'empty-0',
    generator: null,
    version: null,
    nodeCount: 0,
    meshNames: [],
    hasSkins: false,
    materials: [],
    textures: [],
  };

  if (!bytes || !isValidGltfOrGlbBuffer(bytes, fileName)) {
    return empty;
  }

  let format: 'glb' | 'gltf' = 'gltf';
  let jsonDoc: RawGltfJson | null = null;

  if (bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46) {
    format = 'glb';
    if (bytes.byteLength >= 20) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const chunk0Len = view.getUint32(12, true);
      const chunk0Type = view.getUint32(16, true);
      // 0x4E4F534A === 'JSON'
      if (chunk0Type === 0x4e4f534a && 20 + chunk0Len <= bytes.byteLength) {
        try {
          const jsonText = new TextDecoder('utf-8').decode(bytes.subarray(20, 20 + chunk0Len));
          jsonDoc = JSON.parse(jsonText) as RawGltfJson;
        } catch {
          jsonDoc = null;
        }
      }
    }
  } else {
    try {
      const jsonText = new TextDecoder('utf-8').decode(bytes);
      jsonDoc = JSON.parse(jsonText) as RawGltfJson;
    } catch {
      jsonDoc = null;
    }
  }

  if (!jsonDoc || typeof jsonDoc !== 'object') {
    return {
      ...empty,
      valid: format === 'glb',
      format,
    };
  }

  const materials: ExtractedGltfMaterialMeta[] = Array.isArray(jsonDoc.materials)
    ? jsonDoc.materials.map((m, index) => ({
        index,
        name: typeof m?.name === 'string' && m.name ? m.name : `material_${index}`,
        baseColorFactor: Array.isArray(m?.pbrMetallicRoughness?.baseColorFactor)
          ? m.pbrMetallicRoughness!.baseColorFactor!
          : null,
        metallicFactor:
          typeof m?.pbrMetallicRoughness?.metallicFactor === 'number'
            ? m.pbrMetallicRoughness.metallicFactor
            : null,
        roughnessFactor:
          typeof m?.pbrMetallicRoughness?.roughnessFactor === 'number'
            ? m.pbrMetallicRoughness.roughnessFactor
            : null,
        alphaMode: typeof m?.alphaMode === 'string' ? m.alphaMode : 'OPAQUE',
        doubleSided: Boolean(m?.doubleSided),
        emissiveFactor: Array.isArray(m?.emissiveFactor) ? m.emissiveFactor : null,
        baseColorTextureIndex:
          typeof m?.pbrMetallicRoughness?.baseColorTexture?.index === 'number'
            ? m.pbrMetallicRoughness.baseColorTexture.index
            : null,
        normalTextureIndex:
          typeof m?.normalTexture?.index === 'number' ? m.normalTexture.index : null,
        metallicRoughnessTextureIndex:
          typeof m?.pbrMetallicRoughness?.metallicRoughnessTexture?.index === 'number'
            ? m.pbrMetallicRoughness.metallicRoughnessTexture.index
            : null,
      }))
    : [];

  const images = Array.isArray(jsonDoc.images) ? jsonDoc.images : [];
  const bufferViews = Array.isArray(jsonDoc.bufferViews) ? jsonDoc.bufferViews : [];

  const textures: ExtractedGltfTextureMeta[] = Array.isArray(jsonDoc.textures)
    ? jsonDoc.textures.map((t, index) => {
        const srcIdx = typeof t?.source === 'number' ? t.source : null;
        const img = srcIdx !== null && images[srcIdx] ? images[srcIdx] : null;
        const bvIdx = typeof img?.bufferView === 'number' ? img.bufferView : null;
        const bv = bvIdx !== null && bufferViews[bvIdx] ? bufferViews[bvIdx] : null;
        const uri = typeof img?.uri === 'string' ? img.uri : null;
        const mimeType =
          typeof img?.mimeType === 'string'
            ? img.mimeType
            : uri?.startsWith('data:image/png')
            ? 'image/png'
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
          uri: uri && !uri.startsWith('blob:') ? uri : null,
          embeddedInBinary: bvIdx !== null || Boolean(uri?.startsWith('data:')),
          byteLength: typeof bv?.byteLength === 'number' ? bv.byteLength : null,
        };
      })
    : [];

  return {
    valid: true,
    format,
    byteLength: bytes.byteLength,
    fingerprint: computeFastBufferFingerprint(bytes),
    generator: typeof jsonDoc.asset?.generator === 'string' ? jsonDoc.asset.generator : null,
    version: typeof jsonDoc.asset?.version === 'string' ? jsonDoc.asset.version : null,
    nodeCount: Array.isArray(jsonDoc.nodes) ? jsonDoc.nodes.length : 0,
    meshNames: Array.isArray(jsonDoc.meshes)
      ? jsonDoc.meshes.map((m, i) => (typeof m?.name === 'string' && m.name ? m.name : `mesh_${i}`))
      : [],
    hasSkins: Array.isArray(jsonDoc.skins) && jsonDoc.skins.length > 0,
    materials,
    textures,
  };
}

export async function fetchVerifiedGlbBuffer(
  url: string,
  fileName?: string
): Promise<{ ok: true; buffer: ArrayBuffer } | { ok: false; reason: string }> {
  if (!url || url.startsWith('blob:')) {
    return { ok: false, reason: 'URL aset tidak valid atau hanya Blob URL sementara.' };
  }
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) {
      return { ok: false, reason: `HTTP ${res.status} saat memuat ${url}` };
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      return { ok: false, reason: `Server mengembalikan HTML bukan file GLB untuk ${url}` };
    }
    const buf = await res.arrayBuffer();
    if (!isValidGltfOrGlbBuffer(buf, fileName || url)) {
      return { ok: false, reason: `Isi file bukan GLB/glTF yang valid untuk ${url}` };
    }
    return { ok: true, buffer: buf };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : `Gagal mengunduh ${url}`,
    };
  }
}

export function arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}
