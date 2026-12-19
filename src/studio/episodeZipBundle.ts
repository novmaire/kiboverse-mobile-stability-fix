import type { CharacterPreset } from '../components/HairCustomizerPanel';
import {
  type EpisodeCastMember,
  type KiboverseEpisodeRecord,
} from '../types/productionLayout';
import { createZipBytes, parseZipArchive } from './characterProfileBundle';
import type { StoredGlbAccessoryRecord } from './externalAccessoryStorage';
import type { StoredGlbHairRecord } from './externalHairStorage';
import type { ModularBinaryAsset } from './modularLibraryModels';
import {
  cloneJsonSafe,
  collectMediaIdsUsedInEpisode,
  computeArrayBufferSha256,
  deleteEpisodeMediaBinary,
  type EpisodeImportPreviewSummary,
  generateUniqueEntityId,
  getEpisodeMediaBinary,
  remapEpisodeIdentifiers,
  sanitizeEpisodeRecord,
  saveEpisodeMediaBinary,
  slugifyEpisodeTitle,
  type StoredEpisodeMediaBinary,
} from './episodeStorage';

export const EPISODE_ZIP_MANIFEST_SCHEMA = 'kiboverse-episode-zip-manifest-v1';
const MAX_EPISODE_ZIP_FILE_BYTES = 64 * 1024 * 1024;

export interface EpisodeZipAssetManifestEntry {
  zipPath: string;
  assetKind: 'audio' | 'cover_image' | 'cast_glb' | 'world_glb';
  mediaId?: string;
  castId?: string;
  role?: string;
  fileName: string;
  mimeType: string;
  byteLength: number;
  sha256: string;
}

export interface EpisodeZipManifest {
  schema: typeof EPISODE_ZIP_MANIFEST_SCHEMA;
  schemaVersion: number;
  episodeId: string;
  title: string;
  exportedAt: string;
  checksumAlgorithm: 'SHA-256';
  assets: EpisodeZipAssetManifestEntry[];
}

export interface StagedEpisodeZipBundle {
  episode: KiboverseEpisodeRecord;
  manifest: EpisodeZipManifest;
  preview: EpisodeImportPreviewSummary;
  mediaBinaries: StoredEpisodeMediaBinary[];
  warnings: string[];
}

export function isSafeZipEntryPath(entryPath: string): boolean {
  if (!entryPath || typeof entryPath !== 'string') return false;
  if (entryPath.includes('\0')) return false;
  const normalized = entryPath.replace(/\\/g, '/');
  if (entryPath.includes('\\')) return false;
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return false;
  const segments = normalized.split('/');
  for (const seg of segments) {
    if (seg === '..' || seg === '.') return false;
  }
  return segments.every((s) => s.length > 0);
}

function validateBinaryMagicHeader(bytes: Uint8Array, assetKind: string, fileName: string): boolean {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_EPISODE_ZIP_FILE_BYTES) return false;
  const lower = fileName.toLowerCase();
  if (assetKind === 'cast_glb' || assetKind === 'world_glb') {
    if (bytes.byteLength < 12) return false;
    const isGlb =
      bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
    if (isGlb) return true;
    if (lower.endsWith('.gltf')) {
      const sample = new TextDecoder().decode(bytes.subarray(0, 64)).trimStart();
      return sample.startsWith('{');
    }
    return false;
  }
  if (assetKind === 'cover_image') {
    const isPng =
      bytes.byteLength >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47;
    const isJpg = bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isWebp =
      bytes.byteLength >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;
    return isPng || isJpg || isWebp;
  }
  if (assetKind === 'audio') {
    // Reject obvious HTML/JSON/ZIP disguised files; permit MP3 (ID3 or frame sync), WAV (RIFF), M4A/MP4 (ftyp), OGG (OggS), FLAC
    if (bytes.byteLength < 16) return false;
    const isId3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
    const isMp3Sync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    const isRiff =
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
    const isOgg =
      bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53;
    const isFtyp =
      bytes.byteLength >= 8 &&
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70;
    const isFlac =
      bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43;
    const textStart = new TextDecoder().decode(bytes.subarray(0, 32)).trimStart().toLowerCase();
    if (textStart.startsWith('<!doctype') || textStart.startsWith('<html') || textStart.startsWith('{')) {
      return false;
    }
    return isId3 || isMp3Sync || isRiff || isOgg || isFtyp || isFlac || /\.(mp3|wav|m4a|ogg|aac)$/i.test(lower);
  }
  return false;
}

async function resolveCastAssetBytes(
  member: EpisodeCastMember,
  ctx: {
    presets: CharacterPreset[];
    storedHairs: StoredGlbHairRecord[];
    bundledHairs: StoredGlbHairRecord[];
    storedAccessories: StoredGlbAccessoryRecord[];
    modularBinaries: Map<string, ModularBinaryAsset>;
  }
): Promise<
  Array<{
    kind: 'hair' | 'clothing' | 'accessory';
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
  }>
> {
  const out: Array<{
    kind: 'hair' | 'clothing' | 'accessory';
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
  }> = [];

  const fetchPublicBytes = async (url: string | null | undefined): Promise<Uint8Array | null> => {
    if (!url || !url.startsWith('/assets/') || typeof fetch === 'undefined') return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      return ab.byteLength > 0 ? new Uint8Array(ab) : null;
    } catch {
      return null;
    }
  };

  // Hair GLB
  if (member.assetRefs.hairAssetId || member.assetRefs.hairAssetUrl) {
    const hid = member.assetRefs.hairAssetId;
    const rec =
      ctx.storedHairs.find((h) => h.id === hid) ??
      ctx.bundledHairs.find((h) => h.id === hid) ??
      ctx.presets.find((p) => p.id === member.sourceCharacterId)?.glbRecord ??
      null;
    let bytes: Uint8Array | null = rec?.buffer && rec.buffer.byteLength > 0 ? new Uint8Array(rec.buffer) : null;
    if (!bytes) {
      bytes = await fetchPublicBytes(member.assetRefs.hairAssetUrl ?? rec?.assetUrl);
    }
    if (bytes) {
      out.push({
        kind: 'hair',
        fileName: member.assetRefs.hairFileName || 'hair.glb',
        mimeType: 'model/gltf-binary',
        bytes,
      });
    }
  }

  // Custom Clothing GLB
  if (member.assetRefs.clothingAssetId) {
    const cid = member.assetRefs.clothingAssetId;
    let bytes: Uint8Array | null = null;
    const bin = ctx.modularBinaries.get(cid);
    if (bin && bin.buffer.byteLength > 0) {
      bytes = new Uint8Array(bin.buffer);
    }
    if (!bytes) {
      bytes = await fetchPublicBytes(member.assetRefs.clothingAssetUrl);
    }
    if (bytes) {
      out.push({
        kind: 'clothing',
        fileName: member.assetRefs.clothingFileName || 'clothing.glb',
        mimeType: 'model/gltf-binary',
        bytes,
      });
    }
  }

  // External Accessory GLB
  if (member.assetRefs.accessoryAssetId) {
    const aid = member.assetRefs.accessoryAssetId;
    const acc = ctx.storedAccessories.find((a) => a.id === aid) ?? null;
    let bytes: Uint8Array | null = acc?.buffer && acc.buffer.byteLength > 0 ? new Uint8Array(acc.buffer) : null;
    if (!bytes) {
      bytes = await fetchPublicBytes(member.assetRefs.accessoryAssetUrl ?? acc?.assetUrl);
    }
    if (bytes) {
      out.push({
        kind: 'accessory',
        fileName: member.assetRefs.accessoryFileName || 'accessory.glb',
        mimeType: 'model/gltf-binary',
        bytes,
      });
    }
  }

  return out;
}

export async function exportEpisodeZipPackage(
  episode: KiboverseEpisodeRecord,
  assetCtx: {
    presets: CharacterPreset[];
    storedHairs: StoredGlbHairRecord[];
    bundledHairs: StoredGlbHairRecord[];
    storedAccessories: StoredGlbAccessoryRecord[];
    modularBinaries: Map<string, ModularBinaryAsset>;
  }
): Promise<{
  blob: Blob;
  fileName: string;
  assetCount: number;
  manifest: EpisodeZipManifest;
}> {
  const encoder = new TextEncoder();
  const entries: Array<{ path: string; data: Uint8Array }> = [];
  const manifestAssets: EpisodeZipAssetManifestEntry[] = [];
  const seenZipPaths = new Set<string>();

  const pushEntry = async (
    zipPath: string,
    bytes: Uint8Array,
    meta: Omit<EpisodeZipAssetManifestEntry, 'zipPath' | 'byteLength' | 'sha256'>
  ) => {
    if (!isSafeZipEntryPath(zipPath) || seenZipPaths.has(zipPath)) return;
    seenZipPaths.add(zipPath);
    const sha256 = await computeArrayBufferSha256(bytes.slice().buffer);
    entries.push({ path: zipPath, data: bytes });
    manifestAssets.push({
      ...meta,
      zipPath,
      byteLength: bytes.byteLength,
      sha256,
    });
  };

  // 1. Episode Audio & Cover Binary Media from IndexedDB
  const usedMediaIds = collectMediaIdsUsedInEpisode(episode);
  for (const mediaId of usedMediaIds) {
    const bin = await getEpisodeMediaBinary(mediaId);
    if (!bin || bin.buffer.byteLength === 0) continue;
    const safeFile = bin.fileName.replace(/[^a-zA-Z0-9._-]/g, '_') || `${mediaId}.bin`;
    const isCover = bin.role === 'cover_image';
    const isWorldGlb = bin.role === 'world_glb';
    const zipPath = isWorldGlb
      ? `assets/world/${mediaId}_${safeFile}`
      : isCover
      ? `assets/cover/${mediaId}_${safeFile}`
      : `assets/media/${mediaId}_${safeFile}`;
    await pushEntry(zipPath, new Uint8Array(bin.buffer), {
      assetKind: isWorldGlb ? 'world_glb' : isCover ? 'cover_image' : 'audio',
      mediaId,
      role: bin.role,
      fileName: bin.fileName,
      mimeType: bin.mimeType,
    });
  }

  // 2. Referenced GLB assets used by Cast members in this episode
  for (const member of episode.cast) {
    const glbBins = await resolveCastAssetBytes(member, assetCtx);
    for (const item of glbBins) {
      const safeFile = item.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const safeCast = member.castId.replace(/[^a-zA-Z0-9._-]/g, '_');
      const zipPath = `assets/cast/${safeCast}/${item.kind}_${safeFile}`;
      await pushEntry(zipPath, item.bytes, {
        assetKind: 'cast_glb',
        castId: member.castId,
        role: item.kind,
        fileName: item.fileName,
        mimeType: item.mimeType,
      });
    }
  }

  const manifest: EpisodeZipManifest = {
    schema: EPISODE_ZIP_MANIFEST_SCHEMA,
    schemaVersion: episode.schemaVersion,
    episodeId: episode.episodeId,
    title: episode.title,
    exportedAt: new Date().toISOString(),
    checksumAlgorithm: 'SHA-256',
    assets: manifestAssets,
  };

  entries.unshift(
    {
      path: 'episode.json',
      data: encoder.encode(JSON.stringify(episode, null, 2)),
    },
    {
      path: 'manifest.json',
      data: encoder.encode(JSON.stringify(manifest, null, 2)),
    }
  );

  const zipBytes = createZipBytes(entries);
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  return {
    blob: new Blob([copy.buffer], { type: 'application/zip' }),
    fileName: `${slugifyEpisodeTitle(episode.slug || episode.title || episode.episodeId)}-episode-backup.zip`,
    assetCount: manifestAssets.length,
    manifest,
  };
}

/**
 * Parses and validates an Episode Backup .zip archive BEFORE touching storage or active state.
 * Rejects path traversal, oversized/corrupt payloads, schema mismatches, or SHA-256 mismatches.
 */
export async function stageAndValidateEpisodeZipImport(
  buffer: ArrayBuffer,
  existingEpisodes: KiboverseEpisodeRecord[]
): Promise<
  | { ok: true; staged: StagedEpisodeZipBundle }
  | { ok: false; error: string }
> {
  if (!buffer || buffer.byteLength < 22) {
    return { ok: false, error: 'File ZIP terlalu kecil atau kosong.' };
  }

  let files: Map<string, Uint8Array>;
  try {
    files = await parseZipArchive(buffer);
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Gagal membaca arsip ZIP. File rusak atau format tidak didukung.',
    };
  }

  for (const entryName of files.keys()) {
    if (!isSafeZipEntryPath(entryName)) {
      return {
        ok: false,
        error: `Path ZIP tidak aman ditolak (path traversal): "${entryName}".`,
      };
    }
  }

  const episodeBytes = files.get('episode.json');
  const manifestBytes = files.get('manifest.json');
  if (!episodeBytes || !manifestBytes) {
    return {
      ok: false,
      error: 'Arsip ZIP episode tidak lengkap (wajib memuat episode.json dan manifest.json).',
    };
  }

  const decoder = new TextDecoder();
  let rawEpisode: unknown;
  let rawManifest: unknown;
  try {
    rawEpisode = JSON.parse(decoder.decode(episodeBytes));
    rawManifest = JSON.parse(decoder.decode(manifestBytes));
  } catch {
    return {
      ok: false,
      error: 'episode.json atau manifest.json di dalam arsip ZIP rusak / bukan JSON valid.',
    };
  }

  if (
    !rawManifest ||
    typeof rawManifest !== 'object' ||
    (rawManifest as Partial<EpisodeZipManifest>).schema !== EPISODE_ZIP_MANIFEST_SCHEMA
  ) {
    return {
      ok: false,
      error: 'Manifest ZIP episode tidak valid atau skema tidak dikenali.',
    };
  }

  const manifest = rawManifest as EpisodeZipManifest;
  const episode = sanitizeEpisodeRecord(rawEpisode);
  if (!episode) {
    return {
      ok: false,
      error: 'Data episode di dalam arsip ZIP tidak memenuhi kontrak skema Kiboverse.',
    };
  }

  const warnings: string[] = [];
  const mediaBinaries: StoredEpisodeMediaBinary[] = [];
  const manifestAssets = Array.isArray(manifest.assets) ? manifest.assets : [];

  for (const assetEntry of manifestAssets) {
    if (!assetEntry || typeof assetEntry.zipPath !== 'string' || !isSafeZipEntryPath(assetEntry.zipPath)) {
      return {
        ok: false,
        error: `Entri manifest ZIP tidak aman atau tidak valid: "${String(assetEntry?.zipPath)}".`,
      };
    }
    const bytes = files.get(assetEntry.zipPath);
    if (!bytes) {
      return {
        ok: false,
        error: `File aset yang tercantum di manifest hilang dari arsip ZIP: "${assetEntry.zipPath}".`,
      };
    }
    if (
      typeof assetEntry.byteLength === 'number' &&
      bytes.byteLength !== assetEntry.byteLength
    ) {
      return {
        ok: false,
        error: `Ukuran file "${assetEntry.fileName}" tidak cocok dengan manifest ZIP.`,
      };
    }
    if (!validateBinaryMagicHeader(bytes, assetEntry.assetKind, assetEntry.fileName)) {
      return {
        ok: false,
        error: `Tipe atau header file biner "${assetEntry.fileName}" (${assetEntry.assetKind}) tidak valid.`,
      };
    }
    if (assetEntry.sha256) {
      const actualHash = await computeArrayBufferSha256(bytes.slice().buffer);
      if (actualHash !== assetEntry.sha256) {
        return {
          ok: false,
          error: `Checksum SHA-256 tidak cocok untuk "${assetEntry.fileName}" (file kemungkinan korup).`,
        };
      }
    }

    if (
      (assetEntry.assetKind === 'audio' ||
        assetEntry.assetKind === 'cover_image' ||
        assetEntry.assetKind === 'world_glb') &&
      assetEntry.mediaId
    ) {
      const ab = bytes.slice().buffer;
      const hash = assetEntry.sha256 || (await computeArrayBufferSha256(ab));
      mediaBinaries.push({
        mediaId: assetEntry.mediaId,
        episodeId: episode.episodeId,
        role:
          assetEntry.assetKind === 'world_glb'
            ? 'world_glb'
            : assetEntry.assetKind === 'cover_image'
            ? 'cover_image'
            : assetEntry.role === 'bgm' || assetEntry.role === 'sfx'
            ? assetEntry.role
            : 'vo',
        fileName: assetEntry.fileName,
        mimeType:
          assetEntry.mimeType ||
          (assetEntry.assetKind === 'world_glb' ? 'model/gltf-binary' : 'application/octet-stream'),
        buffer: ab,
        byteLength: ab.byteLength,
        sha256: hash,
        createdAt: Date.now(),
      });
    }
  }

  // Verify any missing mediaIds that were declared in episode.audioStudio.mediaAssets but omitted from zip
  const stagedMediaIdSet = new Set(mediaBinaries.map((m) => m.mediaId));
  for (const [mid, meta] of Object.entries(episode.audioStudio.mediaAssets)) {
    if (!stagedMediaIdSet.has(mid)) {
      meta.missingMedia = true;
      meta.missingReason = 'File biner media tidak disertakan dalam ZIP.';
      warnings.push(`Media audio "${meta.fileName}" tidak ada di dalam ZIP.`);
    } else {
      meta.missingMedia = false;
      meta.missingReason = null;
    }
  }

  // Verify declared world GLB mediaIds against staged ZIP binaries
  for (const ar of episode.world?.assetRefs ?? []) {
    if (!ar.mediaId) continue;
    if (!stagedMediaIdSet.has(ar.mediaId)) {
      ar.status = 'missing';
      ar.reason = 'File biner GLB dunia tidak disertakan dalam ZIP.';
      warnings.push(`Aset dunia "${ar.fileName}" tidak ada di dalam ZIP.`);
    } else {
      ar.status = 'ready';
      ar.reason = null;
    }
  }

  // Verify declared coverConfig upload_image mediaIds against staged ZIP binaries
  const checkCoverSlotBinary = (slot: { sourceType: string; mediaId: string | null; fileName?: string | null; missingMedia?: boolean }, label: string) => {
    if (slot.sourceType !== 'upload_image' || !slot.mediaId) return;
    if (!stagedMediaIdSet.has(slot.mediaId)) {
      slot.missingMedia = true;
      warnings.push(`Gambar sampul ${label} ("${slot.fileName || slot.mediaId}") tidak ada di dalam ZIP.`);
    } else {
      slot.missingMedia = false;
    }
  };
  checkCoverSlotBinary(episode.coverConfig.singleSlot, 'Single');
  episode.coverConfig.collageSlots.forEach((sl, idx) => {
    checkCoverSlotBinary(sl, `Kolase ${idx + 1}`);
  });

  const existing = existingEpisodes.find((e) => e.episodeId === episode.episodeId) ?? null;
  const shotCount = episode.scenes.reduce((sum, sc) => sum + sc.shots.length, 0);

  return {
    ok: true,
    staged: {
      episode,
      manifest,
      mediaBinaries,
      warnings,
      preview: {
        schemaVersion: episode.schemaVersion,
        episodeId: episode.episodeId,
        title: episode.title,
        slug: episode.slug,
        genre: episode.genre,
        sceneCount: episode.scenes.length,
        shotCount,
        castCount: episode.cast.length,
        cueCount: episode.cues.length,
        durationSec: episode.durationSec,
        containsBinaries: mediaBinaries.length > 0,
        conflictWithExisting: Boolean(existing),
        existingEpisodeTitle: existing?.title ?? null,
      },
    },
  };
}

/**
 * Commits a validated StagedEpisodeZipBundle with rollback protection:
 * - Never overwrites different immutable binaries with colliding IDs.
 * - Rolls back newly staged IndexedDB media records if commit throws.
 */
export async function commitStagedEpisodeZipBundle(
  staged: StagedEpisodeZipBundle,
  mode: 'create_new' | 'overwrite_existing'
): Promise<{
  episode: KiboverseEpisodeRecord;
  restoredMediaCount: number;
}> {
  const writtenMediaIds: string[] = [];
  const clonedEp = cloneJsonSafe(staged.episode);

  try {
    const mediaRemap = new Map<string, string>();
    const targetEpisodeId =
      mode === 'create_new' ? generateUniqueEntityId('ep') : clonedEp.episodeId;

    for (const bin of staged.mediaBinaries) {
      const existing = await getEpisodeMediaBinary(bin.mediaId);
      let targetMediaId = bin.mediaId;

      if (mode === 'create_new') {
        // Deduplicate immutable identical binary content only if explicitly overwriting same ID;
        // for create_new, isolate cleanly under a fresh mediaId unless identical sha256 already exists
        targetMediaId =
          existing && existing.sha256 === bin.sha256
            ? existing.mediaId
            : generateUniqueEntityId('media');
        mediaRemap.set(bin.mediaId, targetMediaId);
      } else if (existing && existing.sha256 !== bin.sha256) {
        // Never silently overwrite a DIFFERENT asset under the same mediaId!
        targetMediaId = generateUniqueEntityId('media');
        mediaRemap.set(bin.mediaId, targetMediaId);
      }

      if (!existing || existing.sha256 !== bin.sha256 || targetMediaId !== bin.mediaId) {
        await saveEpisodeMediaBinary({
          ...bin,
          mediaId: targetMediaId,
          episodeId: targetEpisodeId,
          buffer: bin.buffer.slice(0),
        });
        writtenMediaIds.push(targetMediaId);
      }
    }

    const finalEpisode =
      mode === 'create_new' || mediaRemap.size > 0
        ? remapEpisodeIdentifiers(clonedEp, {
            targetEpisodeId,
            targetTitle:
              mode === 'create_new'
                ? `${clonedEp.title} (Impor)`
                : clonedEp.title,
            copyAudioBinaries: true,
            mediaIdRemap: mediaRemap,
          })
        : clonedEp;

    return {
      episode: finalEpisode,
      restoredMediaCount: staged.mediaBinaries.length,
    };
  } catch (err) {
    // Rollback any newly written media binaries so storage stays clean on failure
    for (const mid of writtenMediaIds) {
      await deleteEpisodeMediaBinary(mid).catch(() => {});
    }
    throw err;
  }
}
