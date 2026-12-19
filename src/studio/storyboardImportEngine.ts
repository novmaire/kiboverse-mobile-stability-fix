import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFStream,
  PDFString,
  decodePDFRawStream,
} from 'pdf-lib';
import {
  DEFAULT_AUDIO_MIXER_STATE,
  DEFAULT_ISOLATED_DRAFT_ID,
  EPISODE_DATA_SCHEMA_VERSION,
  INITIAL_AUDIO_STUDIO_STATE,
  INITIAL_COVER_DRAFT,
  INITIAL_SOCIAL_CAPTIONS,
  PERMANENT_SUBTITLE_STANDARD,
  buildEmptyDependencyManifest,
  createDefaultCoverSlot,
  type BgmTrackItem,
  type CoverDraftState,
  type EpisodeAudioStudioState,
  type EpisodeCastMember,
  type EpisodeCueItem,
  type EpisodeResetBaselineSnapshot,
  type KiboverseEpisodeRecord,
  type MultiVoiceSpeakerTrack,
  type SfxCueItem,
  type StoryboardDraftState,
  type StoryboardSceneSkeleton,
  type StoryboardShotSkeleton,
  type SubtitleStyleConfig,
  type WorldPropCueOperation,
} from '../types/productionLayout';
import { validateEpisodeCameras } from './cameraEngine';
import { CLOTHING_LIBRARY } from './clothingEngine';
import {
  attachShotReferencesToCast,
  canonicalizeRequestedSourceId,
  ingestStructuredStoryboard,
  parseStructuredStoryboardJson,
  rebuildDependencyManifest,
  resolveLibraryCastInput,
  resolveNpcCastInput,
  slugifyCastId,
  type StoryboardResolutionContext,
  type StructuredCastInput,
  type StructuredStoryboardInput,
} from './episodeCastIntegration';
import {
  buildEpisodeResetBaseline,
  generateUniqueEntityId,
  sanitizeAudioStudioState,
  sanitizeCoverDraftState,
  sanitizeEpisodeRecord,
  sanitizeSocialCaptionsState,
  slugifyEpisodeTitle,
} from './episodeStorage';
import { EXPRESSION_PRESETS } from './faceEngine';
import { evaluateWorldProductionFrame } from './ikCollisionEngine';
import { flattenEpisodeShots, validateEpisodeProduction } from './motionEngine';
import { resolveMotionId } from './motionLibrary';
import {
  KIBO_PERMANENT_CHARACTER_ID,
  STANDARD_MAIN_PRESET_ID,
} from './permanentCharacter';
import { buildWordByWordSubtitleChunks } from './subtitleEngine';
import { createDefaultVisualSpec, sanitizeVisualSpec } from './visualPresetEngine';
import {
  WORLD_PROP_REGISTRY,
  isSafeWorldAssetUrl,
  sanitizeEpisodeWorldState,
  validateEpisodeWorld,
} from './worldEngine';

const LUMI_PERMANENT_CHARACTER_ID = STANDARD_MAIN_PRESET_ID;

export const STORYBOARD_SUPPORTED_SCHEMA_VERSIONS = [1, 2] as const;

const SUPPORTED_PROP_OPERATIONS: ReadonlySet<WorldPropCueOperation> = new Set([
  'open',
  'close',
  'press',
  'release',
  'slide',
  'attach',
  'detach',
  'set_state',
  'visibility',
  'move',
]);

export type StoryboardImportIssueCategory =
  | 'fatal'
  | 'missing_asset'
  | 'unsupported_motion'
  | 'unsupported_interaction'
  | 'missing_audio'
  | 'warning';

export interface StoryboardPreflightIssue {
  category: StoryboardImportIssueCategory;
  code: string;
  sceneId?: string | null;
  shotId?: string | null;
  field: string;
  sourceRef?: string | null;
  message: string;
  suggestion?: string | null;
}

export type ReimportConflictResolution =
  | 'create_new_remap'
  | 'update_baseline'
  | 'keep_local_overrides';

export interface StoryboardReimportConflictInfo {
  existingEpisodeId: string;
  existingTitle: string;
  existingUpdatedAt: number;
  localCastOverrideCount: number;
  manualCameraShotCount: number;
  manualLightingCount: number;
  recommendedMode: ReimportConflictResolution;
}

export interface StoryboardPreflightSummary {
  schemaVersion: number;
  schemaName: string;
  episodeId: string;
  title: string;
  durationSec: number;
  castCount: number;
  permanentCastCount: number;
  npcCastCount: number;
  locationCount: number;
  propCount: number;
  sceneCount: number;
  shotCount: number;
  emptyShotCount: number;
  cueCount: number;
  bgmCount: number;
  sfxCount: number;
  hasVisualSpec: boolean;
  hasCoverPlan: boolean;
  narratorVoiceGender: 'male' | 'female' | 'neutral' | null;
}

export interface StoryboardPreflightReport {
  sourceKind: 'pdf_embedded_json' | 'json';
  sourceFileName: string;
  embeddedJsonFileName?: string | null;
  canCommit: boolean;
  productionReady: boolean;
  summary: StoryboardPreflightSummary;
  fatalErrors: StoryboardPreflightIssue[];
  missingAssets: StoryboardPreflightIssue[];
  unsupportedActions: StoryboardPreflightIssue[];
  missingAudio: StoryboardPreflightIssue[];
  warnings: StoryboardPreflightIssue[];
  reimportConflict: StoryboardReimportConflictInfo | null;
  parsedInput: StructuredStoryboardInput;
  rawObject: Record<string, unknown>;
}

export type StoryboardFileExtractResult =
  | {
      ok: true;
      sourceKind: 'pdf_embedded_json' | 'json';
      sourceFileName: string;
      embeddedJsonFileName?: string;
      rawText: string;
    }
  | {
      ok: false;
      kind: 'pdf_no_payload' | 'invalid_pdf' | 'invalid_json' | 'empty_file';
      sourceFileName: string;
      message: string;
    };

export type StoryboardBuildStageId =
  | 'validasi'
  | 'resolusi_pemeran_aset'
  | 'dunia_properti'
  | 'motion_ik_kamera'
  | 'visual_timeline_sampul'
  | 'simpan_atomik';

export interface StoryboardBuildProgressEvent {
  stepIndex: number;
  totalSteps: number;
  stageId: StoryboardBuildStageId;
  label: string;
  detail: string;
}

function decodePdfTextString(obj: unknown): string {
  if (obj instanceof PDFString) return obj.decodeText();
  if (obj instanceof PDFHexString) return obj.decodeText();
  return '';
}

function decodeEmbeddedStreamText(stream: PDFStream | PDFRawStream): string | null {
  try {
    let bytes: Uint8Array;
    if (stream instanceof PDFRawStream) {
      const hasFilter = stream.dict.has(PDFName.of('Filter'));
      bytes = hasFilter ? decodePDFRawStream(stream).decode() : stream.contents;
    } else {
      bytes = stream.getContents();
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return null;
  }
}

function collectFileSpecsFromNameTree(
  node: PDFDict,
  doc: PDFDocument,
  out: Array<{ name: string; dict: PDFDict }>,
  visited: Set<PDFDict>
) {
  if (visited.has(node)) return;
  visited.add(node);

  const namesArr = node.lookupMaybe(PDFName.of('Names'), PDFArray);
  if (namesArr) {
    const len = namesArr.size();
    for (let i = 0; i + 1 < len; i += 2) {
      const nameObj = namesArr.get(i);
      const valObj = namesArr.lookup(i + 1);
      const name = decodePdfTextString(nameObj);
      if (valObj instanceof PDFDict) {
        out.push({ name, dict: valObj });
      }
    }
  }

  const kidsArr = node.lookupMaybe(PDFName.of('Kids'), PDFArray);
  if (kidsArr) {
    const len = kidsArr.size();
    for (let i = 0; i < len; i += 1) {
      const kid = kidsArr.lookup(i);
      if (kid instanceof PDFDict) {
        collectFileSpecsFromNameTree(kid, doc, out, visited);
      }
    }
  }
}

/**
 * Extracts embedded structured JSON payload (e.g., kiboverse-storyboard.json) from a PDF
 * or reads a direct JSON storyboard file. Never fakes free-form AI PDF table/image parsing.
 */
export async function extractStoryboardFromFile(
  file: File
): Promise<StoryboardFileExtractResult> {
  if (!file) {
    return {
      ok: false,
      kind: 'empty_file',
      sourceFileName: '',
      message: 'Tidak ada file yang dipilih.',
    };
  }
  const buffer = await file.arrayBuffer();
  if (buffer.byteLength === 0) {
    return {
      ok: false,
      kind: 'empty_file',
      sourceFileName: file.name,
      message: `File "${file.name}" kosong.`,
    };
  }

  const bytes = new Uint8Array(buffer);
  const head = new TextDecoder('ascii', { fatal: false }).decode(bytes.subarray(0, 12));
  const looksLikePdf =
    file.name.toLowerCase().endsWith('.pdf') ||
    file.type === 'application/pdf' ||
    head.startsWith('%PDF-');

  if (!looksLikePdf) {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes).trim();
    if (!text) {
      return {
        ok: false,
        kind: 'empty_file',
        sourceFileName: file.name,
        message: `File "${file.name}" kosong.`,
      };
    }
    try {
      JSON.parse(text);
    } catch {
      return {
        ok: false,
        kind: 'invalid_json',
        sourceFileName: file.name,
        message: `File "${file.name}" bukan JSON valid atau PDF terstruktur.`,
      };
    }
    return {
      ok: true,
      sourceKind: 'json',
      sourceFileName: file.name,
      rawText: text,
    };
  }

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  } catch {
    return {
      ok: false,
      kind: 'invalid_pdf',
      sourceFileName: file.name,
      message: `File PDF "${file.name}" rusak atau terenkripsi tidak dapat dibaca.`,
    };
  }

  const fileSpecs: Array<{ name: string; dict: PDFDict }> = [];
  const namesDict = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  const embeddedFilesDict = namesDict?.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
  if (embeddedFilesDict) {
    collectFileSpecsFromNameTree(embeddedFilesDict, doc, fileSpecs, new Set());
  }

  const afArray = doc.catalog.lookupMaybe(PDFName.of('AF'), PDFArray);
  if (afArray) {
    for (let i = 0; i < afArray.size(); i += 1) {
      const item = afArray.lookup(i);
      if (item instanceof PDFDict) {
        fileSpecs.push({ name: '', dict: item });
      }
    }
  }

  const candidates: Array<{ fileName: string; rawText: string; score: number }> = [];
  for (const spec of fileSpecs) {
    const uf = decodePdfTextString(
      spec.dict.lookupMaybe(PDFName.of('UF'), PDFString, PDFHexString)
    );
    const fName = decodePdfTextString(
      spec.dict.lookupMaybe(PDFName.of('F'), PDFString, PDFHexString)
    );
    const fileName = uf || fName || spec.name || 'embedded-file';
    const efDict = spec.dict.lookupMaybe(PDFName.of('EF'), PDFDict);
    if (!efDict) continue;
    const streamObj =
      efDict.lookupMaybe(PDFName.of('UF'), PDFStream) ??
      efDict.lookupMaybe(PDFName.of('F'), PDFStream);
    if (!streamObj) continue;

    const decoded = decodeEmbeddedStreamText(streamObj);
    if (!decoded) continue;
    const trimmed = decoded.trim();
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) continue;

    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        const lower = fileName.toLowerCase();
        let score = 1;
        if (lower === 'kiboverse-storyboard.json') score = 100;
        else if (lower.endsWith('.json') && lower.includes('storyboard')) score = 50;
        else if (lower.endsWith('.json')) score = 20;
        if (Array.isArray(parsed.scenes) || Array.isArray((parsed.episode as Record<string, unknown> | undefined)?.scenes)) {
          score += 10;
        }
        candidates.push({ fileName, rawText: trimmed, score });
      }
    } catch {
      // ignore non-JSON embedded attachments
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best) {
    return {
      ok: false,
      kind: 'pdf_no_payload',
      sourceFileName: file.name,
      message:
        `PDF "${file.name}" adalah PDF biasa tanpa payload JSON terstruktur tertanam (misalnya lampiran kiboverse-storyboard.json). ` +
        'Browser tidak mengklaim parser PDF bebas berbasis AI. Minta AI Studio membaca PDF terlampir dan menerjemahkannya menjadi JSON valid sesuai kontrak Kiboverse ("Unduh Format Storyboard"), lalu impor file JSON tersebut.',
    };
  }

  return {
    ok: true,
    sourceKind: 'pdf_embedded_json',
    sourceFileName: file.name,
    embeddedJsonFileName: best.fileName,
    rawText: best.rawText,
  };
}

function checkUnsafeStringPath(
  val: unknown,
  field: string,
  issues: StoryboardPreflightIssue[],
  sceneId?: string | null,
  shotId?: string | null
) {
  if (typeof val !== 'string' || !val.trim()) return;
  const trimmed = val.trim();
  const lower = trimmed.toLowerCase();
  const hasTraversal =
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('blob:') ||
    lower.startsWith('file:');
  if (hasTraversal || !isSafeWorldAssetUrl(trimmed)) {
    // Allow plain file names without slash (e.g. "vo_narrator_01.mp3") as long as no traversal/protocol
    const isPlainSafeFileName =
      !hasTraversal &&
      !trimmed.includes('/') &&
      !trimmed.includes(':') &&
      /^[a-zA-Z0-9._-]+$/.test(trimmed);
    if (!isPlainSafeFileName) {
      issues.push({
        category: 'fatal',
        code: 'unsafe_asset_path',
        sceneId: sceneId ?? null,
        shotId: shotId ?? null,
        field,
        sourceRef: trimmed,
        message: `Path/URL berbahaya atau tidak valid pada ${field}: "${trimmed}". Dilarang memakai "..", backslash, atau skema javascript:/data:/blob:/file:.`,
      });
    }
  }
}

function checkUnsafeFileName(
  val: unknown,
  field: string,
  issues: StoryboardPreflightIssue[],
  sceneId?: string | null,
  shotId?: string | null
) {
  if (typeof val !== 'string' || !val.trim()) return;
  const trimmed = val.trim();
  if (
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0') ||
    trimmed.includes(':')
  ) {
    issues.push({
      category: 'fatal',
      code: 'unsafe_file_name',
      sceneId: sceneId ?? null,
      shotId: shotId ?? null,
      field,
      sourceRef: trimmed,
      message: `Nama file berbahaya (path traversal) pada ${field}: "${trimmed}".`,
    });
  }
}

function extractRawObjectForInspection(rawText: string): {
  ok: true;
  root: Record<string, unknown>;
  body: Record<string, unknown>;
} | {
  ok: false;
  error: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return {
      ok: false,
      error: `JSON tidak valid: ${err instanceof Error ? err.message : 'syntax error'}.`,
    };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Root JSON storyboard harus berupa objek.' };
  }
  const root = parsed as Record<string, unknown>;
  const body =
    root.schema === 'kiboverse-episode-json-v2' &&
    root.episode &&
    typeof root.episode === 'object' &&
    !Array.isArray(root.episode)
      ? (root.episode as Record<string, unknown>)
      : root;
  return { ok: true, root, body };
}

/**
 * Non-mutating strict preflight validation for P2.6 storyboard imports.
 * Checks schemaVersion, path traversal, duplicate IDs, duration/overlap rules,
 * world dimensions, cast & asset resolution, 40-motion/IK support, media readiness,
 * and re-import conflicts without touching any active episode or global library.
 */
export function inspectStoryboardPreflight(
  rawText: string,
  sourceMeta: {
    sourceKind: 'pdf_embedded_json' | 'json';
    sourceFileName: string;
    embeddedJsonFileName?: string | null;
  },
  resolutionCtx: StoryboardResolutionContext,
  existingEpisodes: KiboverseEpisodeRecord[],
  activeEpisodeId?: string | null
):
  | { ok: true; report: StoryboardPreflightReport }
  | { ok: false; fatalError: string; issues: StoryboardPreflightIssue[] } {
  const rawExtract = extractRawObjectForInspection(rawText);
  if (!rawExtract.ok) {
    return {
      ok: false,
      fatalError: rawExtract.error,
      issues: [
        {
          category: 'fatal',
          code: 'invalid_json',
          field: 'root',
          message: rawExtract.error,
        },
      ],
    };
  }

  const parsedRes = parseStructuredStoryboardJson(rawText);
  if (!parsedRes.ok) {
    return {
      ok: false,
      fatalError: parsedRes.error,
      issues: [
        {
          category: 'fatal',
          code: 'invalid_contract',
          field: 'root',
          message: parsedRes.error,
        },
      ],
    };
  }

  const { root, body } = rawExtract;
  const input = parsedRes.data;
  const fatalErrors: StoryboardPreflightIssue[] = [];
  const missingAssets: StoryboardPreflightIssue[] = [];
  const unsupportedActions: StoryboardPreflightIssue[] = [];
  const missingAudio: StoryboardPreflightIssue[] = [];
  const warnings: StoryboardPreflightIssue[] = [];

  // 1. schemaVersion & schema compatibility
  const rawSchema =
    typeof body.schema === 'string'
      ? body.schema
      : typeof root.schema === 'string'
      ? root.schema
      : 'kiboverse-structured-storyboard-v2';
  const rawSchemaVersion =
    body.schemaVersion !== undefined
      ? body.schemaVersion
      : root.schemaVersion !== undefined
      ? root.schemaVersion
      : rawSchema.endsWith('-v1')
      ? 1
      : 2;

  if (
    typeof rawSchemaVersion !== 'number' ||
    !Number.isInteger(rawSchemaVersion) ||
    !STORYBOARD_SUPPORTED_SCHEMA_VERSIONS.includes(rawSchemaVersion as 1 | 2)
  ) {
    fatalErrors.push({
      category: 'fatal',
      code: 'incompatible_schema_version',
      field: 'schemaVersion',
      sourceRef: String(rawSchemaVersion),
      message: `Versi skema (${String(rawSchemaVersion)}) tidak kompatibel. Aplikasi P2.6 mendukung schemaVersion 1 atau 2 (gunakan "Unduh Format Storyboard").`,
    });
  }
  const allowedSchemas = new Set([
    'kiboverse-structured-storyboard-v1',
    'kiboverse-structured-storyboard-v2',
    'kiboverse-episode-json-v2',
  ]);
  if (typeof rawSchema === 'string' && rawSchema.trim() && !allowedSchemas.has(rawSchema.trim())) {
    fatalErrors.push({
      category: 'fatal',
      code: 'unknown_schema',
      field: 'schema',
      sourceRef: rawSchema,
      message: `Nama skema "${rawSchema}" tidak dikenali.`,
    });
  }

  // 2. Title & minimum scenes/shots
  if (!input.episodeTitle.trim()) {
    fatalErrors.push({
      category: 'fatal',
      code: 'missing_title',
      field: 'episodeTitle',
      message: 'Judul episode (episodeTitle) wajib diisi pada storyboard.',
    });
  }
  const rawScenes = Array.isArray(body.scenes) ? body.scenes : [];
  if (rawScenes.length === 0) {
    fatalErrors.push({
      category: 'fatal',
      code: 'missing_scenes',
      field: 'scenes',
      message: 'Storyboard wajib memiliki minimal 1 adegan (scene) dengan minimal 1 shot.',
    });
  }

  // 3. Unique ID checks & path safety on Cast
  const rawCast = Array.isArray(body.cast) ? body.cast : [];
  const castIdSet = new Set<string>();
  const resolvedCastIdList: string[] = [];

  rawCast.forEach((rawMember, idx) => {
    if (!rawMember || typeof rawMember !== 'object') {
      fatalErrors.push({
        category: 'fatal',
        code: 'invalid_cast_entry',
        field: `cast[${idx}]`,
        message: `Entri pemeran pada cast[${idx}] tidak valid.`,
      });
      return;
    }
    const cm = rawMember as Record<string, unknown>;
    const castName = typeof cm.name === 'string' ? cm.name.trim() : '';
    if (!castName) {
      fatalErrors.push({
        category: 'fatal',
        code: 'missing_cast_name',
        field: `cast[${idx}].name`,
        message: `Pemeran pada cast[${idx}] tidak memiliki nama.`,
      });
    }
    const kind: 'library' | 'npc' =
      cm.kind === 'library' || cm.kind === 'npc'
        ? (cm.kind as 'library' | 'npc')
        : cm.sourceCharacterId
        ? 'library'
        : 'npc';
    const canonicalSource =
      kind === 'library' && typeof cm.sourceCharacterId === 'string'
        ? canonicalizeRequestedSourceId(cm.sourceCharacterId)
        : null;
    const effectiveCastId =
      typeof cm.castId === 'string' && cm.castId.trim()
        ? cm.castId.trim()
        : canonicalSource
        ? `cast_${slugifyCastId(canonicalSource)}`
        : `cast_npc_${slugifyCastId(castName || String(idx))}`;

    if (castIdSet.has(effectiveCastId)) {
      fatalErrors.push({
        category: 'fatal',
        code: 'duplicate_cast_id',
        field: `cast[${idx}].castId`,
        sourceRef: effectiveCastId,
        message: `ID pemeran ganda "${effectiveCastId}" ditemukan di cast[${idx}]. Setiap pemeran wajib punya castId unik.`,
      });
    } else {
      castIdSet.add(effectiveCastId);
      resolvedCastIdList.push(effectiveCastId);
    }

    checkUnsafeStringPath(cm.hairAssetUrl, `cast[${idx}].hairAssetUrl`, fatalErrors);
    checkUnsafeStringPath(cm.clothingAssetUrl, `cast[${idx}].clothingAssetUrl`, fatalErrors);
    checkUnsafeStringPath(cm.accessoryAssetUrl, `cast[${idx}].accessoryAssetUrl`, fatalErrors);
    checkUnsafeFileName(cm.hairFileName, `cast[${idx}].hairFileName`, fatalErrors);

    // Non-mutating cast preview resolution to detect missing sources / missing outfits / missing hair GLB
    const structuredCastItem = rawMember as StructuredCastInput;
    const previewMember: EpisodeCastMember =
      kind === 'library'
        ? resolveLibraryCastInput(structuredCastItem, input.episodeId || 'preflight', 'preflight', resolutionCtx)
        : resolveNpcCastInput(structuredCastItem, input.episodeId || 'preflight', 'preflight', resolutionCtx);

    if (previewMember.validationStatus === 'missing_source' || previewMember.validationStatus === 'missing_asset') {
      missingAssets.push({
        category: 'missing_asset',
        code: previewMember.validationStatus,
        field: `cast[${idx}] (${effectiveCastId})`,
        sourceRef:
          previewMember.assetRefs.clothingAssetId ||
          previewMember.assetRefs.hairAssetId ||
          previewMember.sourceCharacterId ||
          effectiveCastId,
        message: previewMember.validationMessage || `Aset/sumber untuk "${previewMember.name}" belum tersedia.`,
        suggestion:
          previewMember.validationStatus === 'missing_source'
            ? 'Pilih karakter pengganti dari Character Library atau perbaiki sourceCharacterId.'
            : 'Pilih pakaian/rambut dari katalog aktif atau unggah GLB setelah impor.',
      });
    }
  });

  // 4. World locations, props, path safety, buildability
  const rawWorld = body.world && typeof body.world === 'object' ? (body.world as Record<string, unknown>) : null;
  const locationIdSet = new Set<string>();
  const propDefMap = new Map<string, { anchors: Set<string>; missingAsset: boolean }>();
  for (const builtProp of WORLD_PROP_REGISTRY) {
    propDefMap.set(builtProp.propId, {
      anchors: new Set((builtProp.interactionAnchors ?? []).map((a) => a.anchorId)),
      missingAsset: false,
    });
  }
  const propInstanceLocationMap = new Map<string, string>();
  const propInstancePropIdMap = new Map<string, string>();

  if (rawWorld) {
    const rawLocations = Array.isArray(rawWorld.locations) ? rawWorld.locations : [];
    rawLocations.forEach((locRaw, idx) => {
      if (!locRaw || typeof locRaw !== 'object') {
        fatalErrors.push({
          category: 'fatal',
          code: 'invalid_location',
          field: `world.locations[${idx}]`,
          message: `Lokasi pada world.locations[${idx}] tidak valid.`,
        });
        return;
      }
      const loc = locRaw as Record<string, unknown>;
      const locId = typeof loc.locationId === 'string' ? loc.locationId.trim() : '';
      if (!locId) {
        fatalErrors.push({
          category: 'fatal',
          code: 'missing_location_id',
          field: `world.locations[${idx}].locationId`,
          message: `Lokasi pada world.locations[${idx}] wajib memiliki locationId.`,
        });
      } else if (locationIdSet.has(locId)) {
        fatalErrors.push({
          category: 'fatal',
          code: 'duplicate_location_id',
          field: `world.locations[${idx}].locationId`,
          sourceRef: locId,
          message: `ID lokasi ganda "${locId}" pada world.locations[${idx}].`,
        });
      } else {
        locationIdSet.add(locId);
      }

      const sizeCm = loc.sizeCm as Record<string, unknown> | undefined;
      if (
        !sizeCm ||
        typeof sizeCm.x !== 'number' ||
        typeof sizeCm.y !== 'number' ||
        typeof sizeCm.z !== 'number' ||
        sizeCm.x <= 0 ||
        sizeCm.y <= 0 ||
        sizeCm.z <= 0
      ) {
        fatalErrors.push({
          category: 'fatal',
          code: 'unbuildable_location',
          field: `world.locations[${idx}].sizeCm`,
          sourceRef: locId || `world.locations[${idx}]`,
          message: `Lokasi "${locId || idx}" tidak dapat dibangun: sizeCm (x, y, z) wajib lebih besar dari 0 cm.`,
        });
      }
    });

    const rawPropDefs = Array.isArray(rawWorld.propDefinitions) ? rawWorld.propDefinitions : [];
    const customPropIds = new Set<string>();
    rawPropDefs.forEach((pdRaw, idx) => {
      if (!pdRaw || typeof pdRaw !== 'object') return;
      const pd = pdRaw as Record<string, unknown>;
      const propId = typeof pd.propId === 'string' ? pd.propId.trim() : '';
      if (!propId) {
        fatalErrors.push({
          category: 'fatal',
          code: 'missing_prop_id',
          field: `world.propDefinitions[${idx}].propId`,
          message: `Definisi properti world.propDefinitions[${idx}] wajib memiliki propId.`,
        });
        return;
      }
      if (customPropIds.has(propId)) {
        fatalErrors.push({
          category: 'fatal',
          code: 'duplicate_prop_id',
          field: `world.propDefinitions[${idx}].propId`,
          sourceRef: propId,
          message: `ID properti ganda "${propId}" pada world.propDefinitions[${idx}].`,
        });
      }
      customPropIds.add(propId);

      const dims = pd.dimensionsCm as Record<string, unknown> | undefined;
      if (
        !dims ||
        typeof dims.x !== 'number' ||
        typeof dims.y !== 'number' ||
        typeof dims.z !== 'number' ||
        dims.x <= 0 ||
        dims.y <= 0 ||
        dims.z <= 0
      ) {
        fatalErrors.push({
          category: 'fatal',
          code: 'invalid_prop_dimensions',
          field: `world.propDefinitions[${idx}].dimensionsCm`,
          sourceRef: propId,
          message: `Properti "${propId}" wajib memiliki dimensionsCm (x, y, z) positif dalam cm.`,
        });
      }

      const assetRef = pd.assetRef as Record<string, unknown> | undefined;
      if (assetRef) {
        checkUnsafeStringPath(assetRef.url, `world.propDefinitions[${idx}].assetRef.url`, fatalErrors);
        checkUnsafeFileName(assetRef.fileName, `world.propDefinitions[${idx}].assetRef.fileName`, fatalErrors);
      }

      const isMissingGlb =
        pd.source === 'glb' && (!assetRef || (!assetRef.url && !assetRef.mediaId));
      const anchors = new Set<string>();
      if (Array.isArray(pd.interactionAnchors)) {
        for (const a of pd.interactionAnchors) {
          if (a && typeof a === 'object' && typeof (a as { anchorId?: unknown }).anchorId === 'string') {
            anchors.add((a as { anchorId: string }).anchorId);
          }
        }
      }
      propDefMap.set(propId, { anchors, missingAsset: isMissingGlb });
      if (isMissingGlb) {
        missingAssets.push({
          category: 'missing_asset',
          code: 'missing_prop_glb',
          field: `world.propDefinitions[${idx}].assetRef`,
          sourceRef: propId,
          message: `Properti GLB "${propId}" belum memiliki file/URL GLB yang valid.`,
          suggestion: 'Gunakan aset parametrik bawaan (19+) atau sediakan URL /assets/ atau mediaId ZIP.',
        });
      }
    });

    const rawPropInstances = Array.isArray(rawWorld.propInstances) ? rawWorld.propInstances : [];
    const instanceIdSet = new Set<string>();
    rawPropInstances.forEach((piRaw, idx) => {
      if (!piRaw || typeof piRaw !== 'object') return;
      const pi = piRaw as Record<string, unknown>;
      const instanceId = typeof pi.instanceId === 'string' ? pi.instanceId.trim() : '';
      const propId = typeof pi.propId === 'string' ? pi.propId.trim() : '';
      const locationId = typeof pi.locationId === 'string' ? pi.locationId.trim() : '';
      if (!instanceId) {
        fatalErrors.push({
          category: 'fatal',
          code: 'missing_instance_id',
          field: `world.propInstances[${idx}].instanceId`,
          message: `Properti instance pada world.propInstances[${idx}] wajib memiliki instanceId.`,
        });
        return;
      }
      if (instanceIdSet.has(instanceId)) {
        fatalErrors.push({
          category: 'fatal',
          code: 'duplicate_instance_id',
          field: `world.propInstances[${idx}].instanceId`,
          sourceRef: instanceId,
          message: `ID instance properti ganda "${instanceId}" pada world.propInstances[${idx}].`,
        });
      } else {
        instanceIdSet.add(instanceId);
        propInstanceLocationMap.set(instanceId, locationId);
        propInstancePropIdMap.set(instanceId, propId);
      }
      if (!propId || !propDefMap.has(propId)) {
        missingAssets.push({
          category: 'missing_asset',
          code: 'unknown_prop_definition',
          field: `world.propInstances[${idx}].propId`,
          sourceRef: propId || instanceId,
          message: `Properti "${instanceId}" merujuk propId "${propId}" yang tidak ada di katalog parametrik maupun propDefinitions.`,
          suggestion: 'Daftarkan propDefinitions parametrik/GLB atau pilih salah satu dari 19+ propId bawaan.',
        });
      }
      if (locationId && locationIdSet.size > 0 && !locationIdSet.has(locationId)) {
        fatalErrors.push({
          category: 'fatal',
          code: 'invalid_prop_location_ref',
          field: `world.propInstances[${idx}].locationId`,
          sourceRef: locationId,
          message: `Properti "${instanceId}" merujuk locationId "${locationId}" yang tidak ada di world.locations.`,
        });
      }
    });

    const rawWorldAssets = Array.isArray(rawWorld.assetRefs) ? rawWorld.assetRefs : [];
    rawWorldAssets.forEach((waRaw, idx) => {
      if (!waRaw || typeof waRaw !== 'object') return;
      const wa = waRaw as Record<string, unknown>;
      checkUnsafeStringPath(wa.url, `world.assetRefs[${idx}].url`, fatalErrors);
      checkUnsafeFileName(wa.fileName, `world.assetRefs[${idx}].fileName`, fatalErrors);
      if (wa.status === 'missing') {
        missingAssets.push({
          category: 'missing_asset',
          code: 'world_asset_missing',
          field: `world.assetRefs[${idx}]`,
          sourceRef: String(wa.assetId || wa.fileName || idx),
          message: String(wa.reason || `Aset dunia "${wa.fileName || wa.assetId}" belum tersedia.`),
          suggestion: 'Gunakan komponen parametrik atau unggah file aset terkait.',
        });
      }
    });
  }

  // 5. Scenes, Shots, Durations, Overlaps, References, Motions, Expressions, Camera, Lighting
  const sceneIdSet = new Set<string>();
  const shotIdSet = new Set<string>();
  const explicitIntervals: Array<{ sceneId: string; shotId: string; startSec: number; endSec: number }> = [];
  let totalShotsCount = 0;
  let emptyShotCount = 0;
  let computedDurationSec = 0;

  rawScenes.forEach((scRaw, scIdx) => {
    if (!scRaw || typeof scRaw !== 'object') {
      fatalErrors.push({
        category: 'fatal',
        code: 'invalid_scene',
        field: `scenes[${scIdx}]`,
        message: `Adegan pada scenes[${scIdx}] tidak valid.`,
      });
      return;
    }
    const sc = scRaw as Record<string, unknown>;
    const sceneId = typeof sc.id === 'string' && sc.id.trim() ? sc.id.trim() : `scene_${scIdx + 1}`;
    if (sceneIdSet.has(sceneId)) {
      fatalErrors.push({
        category: 'fatal',
        code: 'duplicate_scene_id',
        sceneId,
        field: `scenes[${scIdx}].id`,
        sourceRef: sceneId,
        message: `ID adegan ganda "${sceneId}" ditemukan pada scenes[${scIdx}].`,
      });
    } else {
      sceneIdSet.add(sceneId);
    }

    const scLocId = typeof sc.locationId === 'string' ? sc.locationId.trim() : '';
    if (scLocId && locationIdSet.size > 0 && !locationIdSet.has(scLocId)) {
      fatalErrors.push({
        category: 'fatal',
        code: 'invalid_scene_location_ref',
        sceneId,
        field: `scenes[${scIdx}].locationId`,
        sourceRef: scLocId,
        message: `Adegan "${sceneId}" merujuk locationId "${scLocId}" yang tidak ditemukan pada world.locations.`,
      });
    }

    const rawShots = Array.isArray(sc.shots) ? sc.shots : [];
    if (rawShots.length === 0) {
      fatalErrors.push({
        category: 'fatal',
        code: 'empty_scene_shots',
        sceneId,
        field: `scenes[${scIdx}].shots`,
        message: `Adegan "${sceneId}" tidak memiliki shot. Minimal 1 shot diperlukan.`,
      });
    }

    rawShots.forEach((shRaw, shIdx) => {
      if (!shRaw || typeof shRaw !== 'object') {
        fatalErrors.push({
          category: 'fatal',
          code: 'invalid_shot',
          sceneId,
          field: `scenes[${scIdx}].shots[${shIdx}]`,
          message: `Shot pada ${sceneId}.shots[${shIdx}] tidak valid.`,
        });
        return;
      }
      totalShotsCount += 1;
      const sh = shRaw as Record<string, unknown>;
      const shotId =
        typeof sh.id === 'string' && sh.id.trim() ? sh.id.trim() : `shot_${scIdx + 1}_${shIdx + 1}`;
      if (shotIdSet.has(shotId)) {
        fatalErrors.push({
          category: 'fatal',
          code: 'duplicate_shot_id',
          sceneId,
          shotId,
          field: `scenes[${scIdx}].shots[${shIdx}].id`,
          sourceRef: shotId,
          message: `ID shot ganda "${shotId}" pada adegan "${sceneId}".`,
        });
      } else {
        shotIdSet.add(shotId);
      }

      const rawDur = sh.durationSec;
      const rawStart = sh.startSec;
      const rawEnd = sh.endSec;
      let effectiveDur = typeof rawDur === 'number' ? rawDur : Number.NaN;
      if (!Number.isFinite(effectiveDur) && typeof rawStart === 'number' && typeof rawEnd === 'number') {
        effectiveDur = rawEnd - rawStart;
      }
      if (!Number.isFinite(effectiveDur) || effectiveDur <= 0) {
        fatalErrors.push({
          category: 'fatal',
          code: 'invalid_shot_duration',
          sceneId,
          shotId,
          field: 'durationSec',
          sourceRef: String(rawDur ?? ''),
          message: `Shot "${shotId}" di "${sceneId}" memiliki durationSec ilegal (${String(rawDur ?? 'kosong')}). Durasi wajib > 0 detik.`,
        });
      } else {
        computedDurationSec += effectiveDur;
      }

      if (typeof rawStart === 'number' && Number.isFinite(rawStart)) {
        const endVal =
          typeof rawEnd === 'number' && Number.isFinite(rawEnd)
            ? rawEnd
            : Number.isFinite(effectiveDur)
            ? rawStart + effectiveDur
            : rawStart;
        if (rawStart < 0 || endVal <= rawStart) {
          fatalErrors.push({
            category: 'fatal',
            code: 'invalid_shot_interval',
            sceneId,
            shotId,
            field: 'startSec/endSec',
            message: `Interval waktu shot "${shotId}" tidak valid (${rawStart}s .. ${endVal}s).`,
          });
        } else {
          explicitIntervals.push({ sceneId, shotId, startSec: rawStart, endSec: endVal });
        }
      }

      const shotCastRefs = Array.isArray(sh.castRefs) ? sh.castRefs : [];
      const shotPlacements = Array.isArray(sh.castPlacements) ? sh.castPlacements : [];
      if (shotCastRefs.length === 0 && shotPlacements.length === 0) {
        emptyShotCount += 1;
      }

      for (const ref of shotCastRefs) {
        if (typeof ref !== 'string' || !castIdSet.has(ref.trim())) {
          fatalErrors.push({
            category: 'fatal',
            code: 'dangling_cast_ref',
            sceneId,
            shotId,
            field: 'castRefs',
            sourceRef: String(ref),
            message: `Shot "${shotId}" (${sceneId}) merujuk castId "${String(ref)}" yang tidak ada di daftar cast.`,
          });
        }
      }

      const shotActorIds = new Set<string>();
      shotPlacements.forEach((plRaw, plIdx) => {
        if (!plRaw || typeof plRaw !== 'object') return;
        const pl = plRaw as Record<string, unknown>;
        const cid = typeof pl.castId === 'string' ? pl.castId.trim() : '';
        const aid = typeof pl.actorId === 'string' && pl.actorId.trim() ? pl.actorId.trim() : cid;
        if (aid) shotActorIds.add(aid);
        if (!cid || !castIdSet.has(cid)) {
          fatalErrors.push({
            category: 'fatal',
            code: 'dangling_placement_cast',
            sceneId,
            shotId,
            field: `castPlacements[${plIdx}].castId`,
            sourceRef: cid,
            message: `Placement ${plIdx} pada shot "${shotId}" merujuk castId "${cid}" yang tidak terdaftar di cast.`,
          });
        }
        if (typeof pl.motionId === 'string' && pl.motionId.trim()) {
          if (!resolveMotionId(pl.motionId, true)) {
            unsupportedActions.push({
              category: 'unsupported_motion',
              code: 'unsupported_motion',
              sceneId,
              shotId,
              field: `castPlacements[${plIdx}].motionId`,
              sourceRef: pl.motionId,
              message: `Motion "${pl.motionId}" pada shot "${shotId}" (${aid || cid}) tidak didukung katalog 40 motion (tidak diganti diam-diam ke Idle).`,
              suggestion: 'Ganti dengan salah satu ID 40 motion yang valid (mis. idle, walk, look_turn, sit, reach, react/surprised).',
            });
          }
        }
        if (typeof pl.outfitStyleOverride === 'string' && pl.outfitStyleOverride.trim()) {
          const reqOutfit = pl.outfitStyleOverride.trim();
          const hasBuiltin = CLOTHING_LIBRARY.some((c) => c.id === reqOutfit);
          const hasMod = resolutionCtx.modularItems.some(
            (m) => m.category === 'clothing' && (m.id === reqOutfit || m.payload?.outfitStyle === reqOutfit)
          );
          if (!hasBuiltin && !hasMod) {
            missingAssets.push({
              category: 'missing_asset',
              code: 'missing_shot_outfit',
              sceneId,
              shotId,
              field: `castPlacements[${plIdx}].outfitStyleOverride`,
              sourceRef: reqOutfit,
              message: `Pakaian shot override "${reqOutfit}" pada shot "${shotId}" tidak ditemukan di katalog.`,
              suggestion: 'Pilih outfitId dari katalog clothing atau sesuaikan storyboard.',
            });
          }
        }
        if (typeof pl.expression === 'string' && pl.expression.trim()) {
          if (!EXPRESSION_PRESETS.some((e) => e.key === pl.expression)) {
            warnings.push({
              category: 'warning',
              code: 'unknown_expression',
              sceneId,
              shotId,
              field: `castPlacements[${plIdx}].expression`,
              sourceRef: pl.expression,
              message: `Ekspresi "${pl.expression}" bukan salah satu dari 21 ekspresi standar.`,
            });
          }
        }
        if (typeof pl.targetPropInstanceId === 'string' && pl.targetPropInstanceId.trim()) {
          const pid = pl.targetPropInstanceId.trim();
          if (propInstancePropIdMap.size > 0 && !propInstancePropIdMap.has(pid)) {
            unsupportedActions.push({
              category: 'unsupported_interaction',
              code: 'dangling_prop_target',
              sceneId,
              shotId,
              field: `castPlacements[${plIdx}].targetPropInstanceId`,
              sourceRef: pid,
              message: `Placement target prop "${pid}" pada shot "${shotId}" tidak ditemukan di world.propInstances.`,
            });
          } else if (typeof pl.targetAnchorId === 'string' && pl.targetAnchorId.trim()) {
            const pDefId = propInstancePropIdMap.get(pid);
            const pDef = pDefId ? propDefMap.get(pDefId) : undefined;
            if (pDef && pDef.anchors.size > 0 && !pDef.anchors.has(pl.targetAnchorId.trim())) {
              unsupportedActions.push({
                category: 'unsupported_interaction',
                code: 'unsupported_interaction_anchor',
                sceneId,
                shotId,
                field: `castPlacements[${plIdx}].targetAnchorId`,
                sourceRef: `${pid}.${pl.targetAnchorId}`,
                message: `Anchor interaksi "${pl.targetAnchorId}" tidak tersedia pada properti "${pid}" (${pDefId}).`,
              });
            }
          }
        }
      });

      const rawShotMotionCues = Array.isArray(sh.motionCues) ? sh.motionCues : [];
      rawShotMotionCues.forEach((mcRaw, mcIdx) => {
        if (!mcRaw || typeof mcRaw !== 'object') return;
        const mc = mcRaw as Record<string, unknown>;
        const actorId = typeof mc.actorId === 'string' ? mc.actorId.trim() : typeof mc.castId === 'string' ? mc.castId.trim() : '';
        const mId = typeof mc.motionId === 'string' ? mc.motionId.trim() : '';
        if (!actorId || (!castIdSet.has(actorId) && !shotActorIds.has(actorId))) {
          fatalErrors.push({
            category: 'fatal',
            code: 'dangling_motion_actor',
            sceneId,
            shotId,
            field: `motionCues[${mcIdx}].actorId`,
            sourceRef: actorId,
            message: `Motion cue pada shot "${shotId}" merujuk actorId "${actorId}" yang tidak ada pada cast/placement.`,
          });
        }
        if (!mId || !resolveMotionId(mId, true)) {
          unsupportedActions.push({
            category: 'unsupported_motion',
            code: 'unsupported_motion',
            sceneId,
            shotId,
            field: `motionCues[${mcIdx}].motionId`,
            sourceRef: mId,
            message: `Motion cue "${mId}" pada shot "${shotId}" tidak didukung katalog 40 motion (tidak diganti diam-diam ke Idle).`,
            suggestion: 'Gunakan ID dari 40 motion aktif atau perbaiki storyboard.',
          });
        }
        const targetRef = mc.targetRef as Record<string, unknown> | undefined;
        if (targetRef && typeof targetRef.propInstanceId === 'string' && targetRef.propInstanceId.trim()) {
          const propInstId = targetRef.propInstanceId.trim();
          if (propInstancePropIdMap.size > 0 && !propInstancePropIdMap.has(propInstId)) {
            unsupportedActions.push({
              category: 'unsupported_interaction',
              code: 'dangling_motion_prop_target',
              sceneId,
              shotId,
              field: `motionCues[${mcIdx}].targetRef.propInstanceId`,
              sourceRef: propInstId,
              message: `Motion cue pada shot "${shotId}" menargetkan properti "${propInstId}" yang tidak ada di world.propInstances.`,
            });
          } else if (typeof targetRef.anchorId === 'string' && targetRef.anchorId.trim()) {
            const pDefId = propInstancePropIdMap.get(propInstId);
            const pDef = pDefId ? propDefMap.get(pDefId) : undefined;
            if (pDef && pDef.anchors.size > 0 && !pDef.anchors.has(targetRef.anchorId.trim())) {
              unsupportedActions.push({
                category: 'unsupported_interaction',
                code: 'unsupported_interaction_anchor',
                sceneId,
                shotId,
                field: `motionCues[${mcIdx}].targetRef.anchorId`,
                sourceRef: `${propInstId}.${targetRef.anchorId}`,
                message: `Anchor interaksi "${targetRef.anchorId}" tidak tersedia pada properti "${propInstId}".`,
              });
            }
          }
        }
      });
    });
  });

  // Check explicit shot interval overlaps (when storyboard provides explicit startSec/endSec)
  if (explicitIntervals.length > 1) {
    const sorted = [...explicitIntervals].sort((a, b) => a.startSec - b.startSec);
    for (let i = 1; i < sorted.length; i += 1) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (curr.startSec < prev.endSec - 0.001) {
        fatalErrors.push({
          category: 'fatal',
          code: 'overlapping_shot_intervals',
          sceneId: curr.sceneId,
          shotId: curr.shotId,
          field: 'startSec/endSec',
          message: `Shot "${curr.shotId}" (${curr.startSec}s–${curr.endSec}s) bertabrakan dengan "${prev.shotId}" (${prev.startSec}s–${prev.endSec}s).`,
        });
      }
    }
  }

  // Validate episode-level motionCues
  const rawEpMotionCues = Array.isArray(body.motionCues) ? body.motionCues : [];
  rawEpMotionCues.forEach((mcRaw, idx) => {
    if (!mcRaw || typeof mcRaw !== 'object') return;
    const mc = mcRaw as Record<string, unknown>;
    const mId = typeof mc.motionId === 'string' ? mc.motionId.trim() : '';
    if (!mId || !resolveMotionId(mId, true)) {
      unsupportedActions.push({
        category: 'unsupported_motion',
        code: 'unsupported_motion',
        shotId: typeof mc.shotId === 'string' ? mc.shotId : null,
        field: `motionCues[${idx}].motionId`,
        sourceRef: mId,
        message: `Motion cue episode "${mId}" tidak didukung katalog 40 motion.`,
      });
    }
  });

  // Validate world propCues operations & anchors
  if (rawWorld && Array.isArray(rawWorld.propCues)) {
    rawWorld.propCues.forEach((pcRaw, idx) => {
      if (!pcRaw || typeof pcRaw !== 'object') return;
      const pc = pcRaw as Record<string, unknown>;
      const targetInstId = typeof pc.targetInstanceId === 'string' ? pc.targetInstanceId.trim() : '';
      const op = typeof pc.operation === 'string' ? pc.operation.trim() : '';
      const sId = typeof pc.shotId === 'string' ? pc.shotId : null;
      const scId = typeof pc.sceneId === 'string' ? pc.sceneId : null;
      if (!targetInstId || (propInstancePropIdMap.size > 0 && !propInstancePropIdMap.has(targetInstId))) {
        unsupportedActions.push({
          category: 'unsupported_interaction',
          code: 'dangling_prop_cue_target',
          sceneId: scId,
          shotId: sId,
          field: `world.propCues[${idx}].targetInstanceId`,
          sourceRef: targetInstId,
          message: `Prop cue #${idx + 1} merujuk targetInstanceId "${targetInstId}" yang tidak ada pada world.propInstances.`,
        });
      }
      if (!op || !SUPPORTED_PROP_OPERATIONS.has(op as WorldPropCueOperation)) {
        unsupportedActions.push({
          category: 'unsupported_interaction',
          code: 'unsupported_prop_operation',
          sceneId: scId,
          shotId: sId,
          field: `world.propCues[${idx}].operation`,
          sourceRef: op,
          message: `Operasi interaksi properti "${op}" tidak didukung world/IK engine (didukung: open, close, press, release, slide, attach, detach, set_state, visibility, move).`,
        });
      }
      if (typeof pc.anchorId === 'string' && pc.anchorId.trim() && targetInstId) {
        const pDefId = propInstancePropIdMap.get(targetInstId);
        const pDef = pDefId ? propDefMap.get(pDefId) : undefined;
        if (pDef && pDef.anchors.size > 0 && !pDef.anchors.has(pc.anchorId.trim())) {
          unsupportedActions.push({
            category: 'unsupported_interaction',
            code: 'unsupported_interaction_anchor',
            sceneId: scId,
            shotId: sId,
            field: `world.propCues[${idx}].anchorId`,
            sourceRef: `${targetInstId}.${pc.anchorId}`,
            message: `Anchor "${pc.anchorId}" tidak tersedia pada properti "${targetInstId}" (${pDefId}).`,
          });
        }
      }
    });
  }

  // 6. Cues, Audio, Media readiness & Path Safety
  const rawCues = Array.isArray(body.cues) ? body.cues : [];
  const cueIdSet = new Set<string>();
  rawCues.forEach((cRaw, idx) => {
    if (!cRaw || typeof cRaw !== 'object') return;
    const c = cRaw as Record<string, unknown>;
    const cueId = typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `cue_${idx + 1}`;
    if (cueIdSet.has(cueId)) {
      fatalErrors.push({
        category: 'fatal',
        code: 'duplicate_cue_id',
        sceneId: typeof c.sceneId === 'string' ? c.sceneId : null,
        shotId: typeof c.shotId === 'string' ? c.shotId : null,
        field: `cues[${idx}].id`,
        sourceRef: cueId,
        message: `ID cue ganda "${cueId}" ditemukan pada cues[${idx}].`,
      });
    } else {
      cueIdSet.add(cueId);
    }

    const startSec = typeof c.startSec === 'number' ? c.startSec : 0;
    const endSec = typeof c.endSec === 'number' ? c.endSec : 0;
    if (startSec < 0 || endSec <= startSec) {
      fatalErrors.push({
        category: 'fatal',
        code: 'invalid_cue_timing',
        sceneId: typeof c.sceneId === 'string' ? c.sceneId : null,
        shotId: typeof c.shotId === 'string' ? c.shotId : null,
        field: `cues[${idx}]`,
        sourceRef: cueId,
        message: `Timing cue "${cueId}" tidak valid (startSec=${startSec}, endSec=${endSec}).`,
      });
    }

    checkUnsafeStringPath(c.voAssetId, `cues[${idx}].voAssetId`, fatalErrors);
    if (!c.voAssetId) {
      missingAudio.push({
        category: 'missing_audio',
        code: 'waiting_vo',
        sceneId: typeof c.sceneId === 'string' ? c.sceneId : null,
        shotId: typeof c.shotId === 'string' ? c.shotId : null,
        field: `cues[${idx}]`,
        sourceRef: cueId,
        message: `Cue ${c.kind === 'dialogue' ? 'dialog' : 'narasi'} "${cueId}" (${String(c.speakerName || c.speakerId || 'Narator')}) berstatus Menunggu VO (durasi rencana ${Math.max(0, endSec - startSec).toFixed(1)}s). Preview 3D tetap berjalan.`,
      });
    }
  });

  const rawAudio = (body.audioStudio && typeof body.audioStudio === 'object'
    ? body.audioStudio
    : null) as Record<string, unknown> | null;
  let bgmCount = 0;
  let sfxCount = 0;
  let narratorVoiceGender: 'male' | 'female' | 'neutral' | null = null;
  if (rawAudio) {
    if (
      rawAudio.narratorGender === 'male' ||
      rawAudio.narratorGender === 'female' ||
      rawAudio.narratorGender === 'neutral'
    ) {
      narratorVoiceGender = rawAudio.narratorGender;
    }
    if (Array.isArray(rawAudio.speakers)) {
      for (const sp of rawAudio.speakers) {
        if (sp && typeof sp === 'object') {
          const s = sp as Record<string, unknown>;
          if (s.roleType === 'narrator' && (s.voiceGender === 'male' || s.voiceGender === 'female' || s.voiceGender === 'neutral')) {
            narratorVoiceGender = s.voiceGender;
          }
          checkUnsafeStringPath(s.mediaId, 'audioStudio.speakers.mediaId', fatalErrors);
        }
      }
    }
    const bgmTracks = Array.isArray(rawAudio.bgmTracks) ? rawAudio.bgmTracks : [];
    bgmCount = bgmTracks.length;
    bgmTracks.forEach((bRaw, idx) => {
      if (!bRaw || typeof bRaw !== 'object') return;
      const b = bRaw as Record<string, unknown>;
      checkUnsafeStringPath(b.mediaId, `audioStudio.bgmTracks[${idx}].mediaId`, fatalErrors);
      checkUnsafeStringPath(b.url, `audioStudio.bgmTracks[${idx}].url`, fatalErrors);
      if (!b.mediaId && !b.url) {
        missingAudio.push({
          category: 'missing_audio',
          code: 'missing_bgm_audio',
          field: `audioStudio.bgmTracks[${idx}]`,
          sourceRef: String(b.title || b.genreId || idx),
          message: `BGM "${String(b.title || b.genreId || idx)}" belum memiliki file audio lokal (ditandai missing_audio).`,
        });
      }
    });
    const sfxCues = Array.isArray(rawAudio.sfxCues) ? rawAudio.sfxCues : [];
    sfxCount = sfxCues.length;
    sfxCues.forEach((sRaw, idx) => {
      if (!sRaw || typeof sRaw !== 'object') return;
      const s = sRaw as Record<string, unknown>;
      checkUnsafeStringPath(s.mediaId, `audioStudio.sfxCues[${idx}].mediaId`, fatalErrors);
      checkUnsafeStringPath(s.url, `audioStudio.sfxCues[${idx}].url`, fatalErrors);
      if (!s.mediaId && !s.url) {
        missingAudio.push({
          category: 'missing_audio',
          code: 'missing_sfx_audio',
          field: `audioStudio.sfxCues[${idx}]`,
          sourceRef: String(s.label || s.catalogId || idx),
          message: `SFX "${String(s.label || s.catalogId || idx)}" belum memiliki file audio lokal (ditandai missing_audio).`,
        });
      }
    });
  }

  // Cover path safety
  const rawCover = (body.coverConfig && typeof body.coverConfig === 'object'
    ? body.coverConfig
    : null) as Record<string, unknown> | null;
  if (rawCover) {
    const singleSlot = rawCover.singleSlot as Record<string, unknown> | undefined;
    if (singleSlot) {
      checkUnsafeStringPath(singleSlot.mediaId, 'coverConfig.singleSlot.mediaId', fatalErrors);
      checkUnsafeFileName(singleSlot.fileName, 'coverConfig.singleSlot.fileName', fatalErrors);
    }
    if (Array.isArray(rawCover.collageSlots)) {
      rawCover.collageSlots.forEach((slot, idx) => {
        if (slot && typeof slot === 'object') {
          checkUnsafeStringPath((slot as Record<string, unknown>).mediaId, `coverConfig.collageSlots[${idx}].mediaId`, fatalErrors);
          checkUnsafeFileName((slot as Record<string, unknown>).fileName, `coverConfig.collageSlots[${idx}].fileName`, fatalErrors);
        }
      });
    }
  }

  // 7. Re-import conflict detection
  const reqEpisodeId = input.episodeId?.trim() || '';
  const conflictTarget =
    (reqEpisodeId
      ? existingEpisodes.find((e) => e.episodeId === reqEpisodeId)
      : undefined) ??
    (activeEpisodeId && !reqEpisodeId
      ? existingEpisodes.find((e) => e.episodeId === activeEpisodeId)
      : undefined);

  let reimportConflict: StoryboardReimportConflictInfo | null = null;
  if (conflictTarget && (reqEpisodeId || conflictTarget.cast.length > 0 || conflictTarget.scenes.length > 0)) {
    const localCastOverrideCount = conflictTarget.cast.filter((c) => c.localOverride).length;
    const manualCameraShotCount = conflictTarget.scenes.reduce(
      (sum, sc) => sum + sc.shots.filter((sh) => sh.cameraSpec && sh.cameraSpec.shotType).length,
      0
    );
    const manualLightingCount =
      (conflictTarget.visualSpec?.lighting || (conflictTarget.visualSpec?.cues?.length ?? 0) > 0 ? 1 : 0) +
      conflictTarget.scenes.filter((sc) => Boolean(sc.lightingSpec)).length +
      conflictTarget.scenes.reduce(
        (sum, sc) => sum + sc.shots.filter((sh) => Boolean(sh.lightingSpec)).length,
        0
      );
    reimportConflict = {
      existingEpisodeId: conflictTarget.episodeId,
      existingTitle: conflictTarget.title,
      existingUpdatedAt: conflictTarget.timestamps.updatedAt,
      localCastOverrideCount,
      manualCameraShotCount,
      manualLightingCount,
      recommendedMode:
        localCastOverrideCount > 0 ? 'keep_local_overrides' : 'create_new_remap',
    };
  }

  const finalDurationSec =
    computedDurationSec > 0
      ? Number(computedDurationSec.toFixed(3))
      : input.targetDurationSec ?? 0;

  const permanentCastCount = input.cast.filter(
    (c) =>
      c.kind === 'library' ||
      Boolean(canonicalizeRequestedSourceId(c.sourceCharacterId))
  ).length;
  const npcCastCount = Math.max(0, input.cast.length - permanentCastCount);

  return {
    ok: true,
    report: {
      sourceKind: sourceMeta.sourceKind,
      sourceFileName: sourceMeta.sourceFileName,
      embeddedJsonFileName: sourceMeta.embeddedJsonFileName ?? null,
      canCommit: fatalErrors.length === 0,
      productionReady:
        fatalErrors.length === 0 &&
        missingAssets.length === 0 &&
        unsupportedActions.length === 0,
      summary: {
        schemaVersion: typeof rawSchemaVersion === 'number' ? rawSchemaVersion : 2,
        schemaName: String(rawSchema || 'kiboverse-structured-storyboard-v2'),
        episodeId: reqEpisodeId || '(otomatis)',
        title: input.episodeTitle || 'Episode Storyboard',
        durationSec: finalDurationSec,
        castCount: input.cast.length,
        permanentCastCount,
        npcCastCount,
        locationCount: locationIdSet.size,
        propCount: propInstancePropIdMap.size,
        sceneCount: input.scenes.length,
        shotCount: totalShotsCount,
        emptyShotCount,
        cueCount: input.cues?.length ?? 0,
        bgmCount,
        sfxCount,
        hasVisualSpec: Boolean(input.visualSpec),
        hasCoverPlan: Boolean(input.coverConfig),
        narratorVoiceGender,
      },
      fatalErrors,
      missingAssets,
      unsupportedActions,
      missingAudio,
      warnings,
      reimportConflict,
      parsedInput: input,
      rawObject: body,
    },
  };
}

function buildAudioStudioFromInput(
  input: StructuredStoryboardInput,
  cast: EpisodeCastMember[],
  cues: EpisodeCueItem[],
  existingAudio?: EpisodeAudioStudioState
): EpisodeAudioStudioState {
  const raw = input.audioStudio;
  const hasNarrator = cues.some((c) => c.kind === 'narration');
  const speakerIdsFromCues = Array.from(new Set(cues.map((c) => c.speakerId).filter(Boolean)));
  const narratorGender: 'male' | 'female' | 'neutral' =
    raw?.narratorGender === 'male' || raw?.narratorGender === 'female' || raw?.narratorGender === 'neutral'
      ? raw.narratorGender
      : 'male';

  let speakers: MultiVoiceSpeakerTrack[] = [];
  if (raw && Array.isArray(raw.speakers) && raw.speakers.length > 0) {
    speakers = raw.speakers.map((s, idx) => ({
      speakerId: s.speakerId || `speaker_${idx + 1}`,
      label: s.label || s.speakerId || `Pembicara ${idx + 1}`,
      roleType: s.roleType || 'npc',
      voiceGender: s.voiceGender ?? (s.roleType === 'narrator' ? narratorGender : undefined),
      order: typeof s.order === 'number' ? s.order : idx + 1,
      gapSec: typeof s.gapSec === 'number' ? Math.max(0, s.gapSec) : 0.2,
      volume: typeof s.volume === 'number' ? s.volume : 1,
      muted: Boolean(s.muted),
      mediaId: s.mediaId ?? null,
      fadeInSec: typeof s.fadeInSec === 'number' ? Math.max(0, s.fadeInSec) : 0,
      fadeOutSec: typeof s.fadeOutSec === 'number' ? Math.max(0, s.fadeOutSec) : 0,
      startOffsetSec: typeof s.startOffsetSec === 'number' ? Math.max(0, s.startOffsetSec) : 0,
    }));
  } else {
    let order = 1;
    if (hasNarrator || speakerIdsFromCues.includes('narrator') || raw?.narratorGender) {
      speakers.push({
        speakerId: 'narrator',
        label: raw?.narratorVoiceLabel || (narratorGender === 'male' ? 'Narator (Laki-laki)' : 'Narator'),
        roleType: 'narrator',
        voiceGender: narratorGender,
        order: order++,
        gapSec: 0.2,
        volume: 1,
        muted: false,
        mediaId: null,
        fadeInSec: 0,
        fadeOutSec: 0,
        startOffsetSec: 0,
      });
    }
    for (const cm of cast) {
      if (speakerIdsFromCues.includes(cm.castId) || speakerIdsFromCues.includes(cm.name)) {
        const canonical = cm.sourceCharacterId;
        const roleType: MultiVoiceSpeakerTrack['roleType'] =
          canonical === KIBO_PERMANENT_CHARACTER_ID
            ? 'kibo'
            : canonical === LUMI_PERMANENT_CHARACTER_ID
            ? 'lumi'
            : 'npc';
        speakers.push({
          speakerId: cm.castId,
          label: cm.name,
          roleType,
          order: order++,
          gapSec: 0.2,
          volume: 1,
          muted: false,
          mediaId: null,
          fadeInSec: 0,
          fadeOutSec: 0,
          startOffsetSec: 0,
        });
      }
    }
  }

  const bgmTracks: BgmTrackItem[] =
    raw && Array.isArray(raw.bgmTracks)
      ? raw.bgmTracks.map((b, idx) => ({
          id: b.id || `bgm_${idx + 1}`,
          title: b.title || `BGM ${idx + 1}`,
          genreId: b.genreId || 'ambient',
          mediaId: b.mediaId ?? null,
          sceneId: b.sceneId ?? null,
          loop: typeof b.loop === 'boolean' ? b.loop : true,
          volume: typeof b.volume === 'number' ? b.volume : 0.2,
          muted: Boolean(b.muted),
          startSec: typeof b.startSec === 'number' ? Math.max(0, b.startSec) : 0,
          offsetSec: typeof b.offsetSec === 'number' ? Math.max(0, b.offsetSec) : 0,
          durationSec: typeof b.durationSec === 'number' ? Math.max(0, b.durationSec) : 0,
          fadeInSec: typeof b.fadeInSec === 'number' ? Math.max(0, b.fadeInSec) : 0.5,
          fadeOutSec: typeof b.fadeOutSec === 'number' ? Math.max(0, b.fadeOutSec) : 0.8,
          missingMedia: b.mediaId ? Boolean(b.missingMedia) : true,
        }))
      : existingAudio?.bgmTracks ?? [];

  const sfxCues: SfxCueItem[] =
    raw && Array.isArray(raw.sfxCues)
      ? raw.sfxCues.map((s, idx) => ({
          id: s.id || `sfx_${idx + 1}`,
          catalogId: s.catalogId ?? null,
          label: s.label || `SFX ${idx + 1}`,
          mediaId: s.mediaId ?? null,
          startSec: typeof s.startSec === 'number' ? Math.max(0, s.startSec) : 0,
          durationSec: typeof s.durationSec === 'number' ? Math.max(0.1, s.durationSec) : 1,
          gain: typeof s.gain === 'number' ? s.gain : 0.7,
          muted: Boolean(s.muted),
          missingMedia: s.mediaId ? Boolean(s.missingMedia) : true,
        }))
      : existingAudio?.sfxCues ?? [];

  const merged: EpisodeAudioStudioState = {
    mixer: {
      ...DEFAULT_AUDIO_MIXER_STATE,
      ...(existingAudio?.mixer ?? {}),
      ...(raw?.mixer ?? {}),
    },
    voMode: raw?.voMode === 'single' ? 'single' : 'multi_voice',
    singleVo: {
      ...INITIAL_AUDIO_STUDIO_STATE.singleVo,
      ...(existingAudio?.singleVo ?? {}),
      ...(raw?.singleVo ?? {}),
    },
    speakers,
    cueVoMap: {
      ...(existingAudio?.cueVoMap ?? {}),
      ...(raw?.cueVoMap ?? {}),
    },
    bgmTracks,
    sfxCues,
    mediaAssets: {
      ...(existingAudio?.mediaAssets ?? {}),
      ...(raw?.mediaAssets ?? {}),
    },
  };

  return sanitizeAudioStudioState(merged);
}

function buildSubtitleConfigFromInput(
  input: StructuredStoryboardInput
): SubtitleStyleConfig {
  const raw = (input.subtitleConfig ?? null) as Record<string, unknown> | null;
  const xRaw =
    typeof raw?.positionXPercent === 'number'
      ? raw.positionXPercent
      : typeof raw?.posXPercent === 'number'
      ? raw.posXPercent
      : null;
  const yRaw =
    typeof raw?.positionYPercent === 'number'
      ? raw.positionYPercent
      : typeof raw?.posYPercent === 'number'
      ? raw.posYPercent
      : null;
  const sizeRaw =
    typeof raw?.sizePercent === 'number'
      ? raw.sizePercent
      : typeof raw?.fontSizePercent === 'number'
      ? raw.fontSizePercent
      : null;

  // FINAL standard enforced cleanly (Poppins ExtraBold 800, 70%, X50/Y75, #FFFFFF, 4px #000000, shadow OFF, gold OFF)
  return {
    ...PERMANENT_SUBTITLE_STANDARD,
    ...(xRaw !== null && Number.isFinite(xRaw)
      ? { positionXPercent: Math.max(10, Math.min(90, xRaw)) }
      : {}),
    ...(yRaw !== null && Number.isFinite(yRaw)
      ? { positionYPercent: Math.max(15, Math.min(92, yRaw)) }
      : {}),
    ...(sizeRaw !== null && Number.isFinite(sizeRaw)
      ? { sizePercent: Math.max(50, Math.min(130, sizeRaw)) }
      : {}),
    // Always preserve locked permanent visual rules:
    fontFamily: PERMANENT_SUBTITLE_STANDARD.fontFamily,
    fontWeight: PERMANENT_SUBTITLE_STANDARD.fontWeight,
    fontStyle: PERMANENT_SUBTITLE_STANDARD.fontStyle,
    uppercase: PERMANENT_SUBTITLE_STANDARD.uppercase,
    textColor: PERMANENT_SUBTITLE_STANDARD.textColor,
    outlineColor: PERMANENT_SUBTITLE_STANDARD.outlineColor,
    outlineWidthPx: PERMANENT_SUBTITLE_STANDARD.outlineWidthPx,
    outlineOrder: PERMANENT_SUBTITLE_STANDARD.outlineOrder,
    shadowEnabled: false,
    goldAccentEnabled: false,
    backgroundColor: 'transparent',
    backgroundOpacity: 0,
    mode: 'word-by-word',
    maxLines: 1,
    maxShortWordsPerChunk: 2,
  };
}

function buildCoverFromInput(
  input: StructuredStoryboardInput,
  totalDurationSec: number
): CoverDraftState {
  const raw = input.coverConfig;
  const fallbackSlot = {
    ...createDefaultCoverSlot(),
    sourceType: 'episode_frame' as const,
    timecodeSec: totalDurationSec > 1 ? Number((totalDurationSec * 0.25).toFixed(2)) : 0,
  };
  return sanitizeCoverDraftState({
    ...INITIAL_COVER_DRAFT,
    title: input.episodeTitle,
    goldSubtitle: input.hook || input.genre || '',
    tagline: input.premise ? input.premise.slice(0, 72) : '',
    ...raw,
    titleFont: 'Fraunces',
    titleColor: raw?.titleColor || INITIAL_COVER_DRAFT.titleColor,
    subtitleColor: raw?.subtitleColor || '#F6C453',
    showWatermark: raw?.showWatermark !== false,
    singleSlot: raw?.singleSlot ?? fallbackSlot,
  });
}

function mergeWithLocalOverrides(
  built: KiboverseEpisodeRecord,
  existing: KiboverseEpisodeRecord
): KiboverseEpisodeRecord {
  // Preserve cast local edits while updating untouched baseline items cleanly (no duplication)
  const existingCastById = new Map(existing.cast.map((c) => [c.castId, c]));
  const mergedCast: EpisodeCastMember[] = built.cast.map((nextMember) => {
    const prevMember = existingCastById.get(nextMember.castId);
    if (prevMember && prevMember.localOverride) {
      return {
        ...prevMember,
        baselineSnapshot: nextMember.baselineSnapshot,
        conflictDetails: null,
      };
    }
    return nextMember;
  });

  // Preserve manual per-shot cameraSpec / lightingSpec edits when keeping local overrides
  const existingShotMap = new Map<string, StoryboardShotSkeleton>();
  const existingSceneMap = new Map<string, StoryboardSceneSkeleton>();
  for (const sc of existing.scenes) {
    existingSceneMap.set(sc.id, sc);
    for (const sh of sc.shots) {
      existingShotMap.set(sh.id, sh);
    }
  }

  const mergedScenes: StoryboardSceneSkeleton[] = built.scenes.map((sc) => {
    const prevSc = existingSceneMap.get(sc.id);
    return {
      ...sc,
      ...(prevSc?.lightingSpec && !sc.lightingSpec ? { lightingSpec: prevSc.lightingSpec } : {}),
      shots: sc.shots.map((sh) => {
        const prevSh = existingShotMap.get(sh.id);
        return {
          ...sh,
          ...(prevSh?.cameraSpec ? { cameraSpec: prevSh.cameraSpec } : {}),
          ...(prevSh?.lightingSpec ? { lightingSpec: prevSh.lightingSpec } : {}),
        };
      }),
    };
  });

  const mergedVisual =
    existing.visualSpec &&
    (existing.visualSpec.lighting || (existing.visualSpec.cues?.length ?? 0) > 0)
      ? existing.visualSpec
      : built.visualSpec;

  const finalRecord = sanitizeEpisodeRecord({
    ...built,
    episodeId: existing.episodeId,
    draftId: existing.draftId,
    cast: mergedCast,
    scenes: mergedScenes,
    visualSpec: mergedVisual,
    resetBaselineSnapshot: built.resetBaselineSnapshot,
    timestamps: {
      ...existing.timestamps,
      updatedAt: Date.now(),
    },
  });
  return finalRecord ?? built;
}

/**
 * Atomically executes the 6-stage storyboard-to-episode build pipeline.
 * Never mutates global character library presets or leaves half-built episodes on failure.
 */
export async function buildEpisodeFromStoryboardStaged(
  preflight: StoryboardPreflightReport,
  options: {
    resolutionCtx: StoryboardResolutionContext;
    existingEpisodes: KiboverseEpisodeRecord[];
    conflictMode?: ReimportConflictResolution;
    onProgress?: (ev: StoryboardBuildProgressEvent) => void;
  }
): Promise<
  | {
      ok: true;
      episode: KiboverseEpisodeRecord;
      warnings: string[];
      resetBaselineSnapshot: EpisodeResetBaselineSnapshot;
    }
  | {
      ok: false;
      error: string;
      stageId: StoryboardBuildStageId;
    }
> {
  const { resolutionCtx, existingEpisodes, conflictMode = 'create_new_remap', onProgress } = options;
  const emit = async (
    stepIndex: number,
    stageId: StoryboardBuildStageId,
    label: string,
    detail: string
  ) => {
    onProgress?.({ stepIndex, totalSteps: 6, stageId, label, detail });
    await new Promise((r) => setTimeout(r, 15));
  };

  try {
    // Stage 1: Validasi
    await emit(1, 'validasi', '1. Validasi kontrak & skema', 'Memverifikasi ID, durasi, path, dan skema P2.6...');
    if (!preflight.canCommit || preflight.fatalErrors.length > 0) {
      return {
        ok: false,
        stageId: 'validasi',
        error: preflight.fatalErrors[0]?.message || 'Terdapat error fatal pada preflight storyboard.',
      };
    }

    const input = structuredClone(preflight.parsedInput);
    const conflictTarget = preflight.reimportConflict
      ? existingEpisodes.find((e) => e.episodeId === preflight.reimportConflict?.existingEpisodeId) ?? null
      : null;

    let targetEpisodeId =
      input.episodeId && input.episodeId.trim()
        ? input.episodeId.trim()
        : generateUniqueEntityId('ep');
    let targetDraftId =
      input.draftId && input.draftId.trim()
        ? input.draftId.trim()
        : DEFAULT_ISOLATED_DRAFT_ID;

    if (conflictTarget && conflictMode === 'create_new_remap') {
      targetEpisodeId = generateUniqueEntityId('ep');
      targetDraftId = generateUniqueEntityId('draft');
      if (existingEpisodes.some((e) => e.title.trim().toLowerCase() === input.episodeTitle.trim().toLowerCase())) {
        input.episodeTitle = `${input.episodeTitle.trim()} (Impor)`;
      }
    } else if (conflictTarget) {
      targetEpisodeId = conflictTarget.episodeId;
      targetDraftId = conflictTarget.draftId;
    }

    input.episodeId = targetEpisodeId;
    input.draftId = targetDraftId;

    // Stage 2: Resolusi Pemeran & Aset
    await emit(
      2,
      'resolusi_pemeran_aset',
      '2. Resolusi pemeran & aset',
      `Menyusun ${input.cast.length} pemeran (Kibo/Lumi terkunci + NPC deterministik)...`
    );
    const baseDraft: StoryboardDraftState = {
      episodeId: targetEpisodeId,
      draftId: targetDraftId,
      updatedAt: Date.now(),
      episodeTitle: input.episodeTitle,
      slug: input.slug || slugifyEpisodeTitle(input.episodeTitle),
      genre: input.genre || '',
      language: input.language || 'id',
      premise: input.premise || '',
      hook: input.hook || '',
      targetDurationSec: input.targetDurationSec ?? 0,
      scriptText: input.scriptText || '',
      cast: [],
      scenes: [],
      cues: [],
      motionCues: [],
      expressionCues: [],
      subtitleStyle: { ...PERMANENT_SUBTITLE_STANDARD },
      dependencyManifest: buildEmptyDependencyManifest(targetEpisodeId, targetDraftId),
    };
    const ingested = ingestStructuredStoryboard(baseDraft, input, resolutionCtx);

    // Stage 3: Dunia & Properti (cm)
    await emit(
      3,
      'dunia_properti',
      '3. Dunia & properti (cm)',
      `Membangun ${preflight.summary.locationCount} lokasi dan ${preflight.summary.propCount} properti cm...`
    );
    const sanitizedWorld = input.world ? sanitizeEpisodeWorldState(input.world) : undefined;
    const worldValidation = validateEpisodeWorld(sanitizedWorld, {
      scenes: ingested.nextDraft.scenes,
      cast: ingested.nextDraft.cast,
    });
    if (worldValidation.errorCount > 0) {
      const firstErr = worldValidation.issues.find((i) => i.severity === 'error');
      return {
        ok: false,
        stageId: 'dunia_properti',
        error: firstErr?.message || 'Gagal membangun world graph / properti episode.',
      };
    }

    // Stage 4: Motion, IK & Kamera
    await emit(
      4,
      'motion_ik_kamera',
      '4. Motion, IK & kamera 9:16',
      `Menyiapkan ${ingested.nextDraft.scenes.length} adegan & ${preflight.summary.shotCount} shot...`
    );
    const tempDraftForMotionCheck: StoryboardDraftState = {
      ...ingested.nextDraft,
      world: sanitizedWorld,
    };
    const prodValidation = validateEpisodeProduction(tempDraftForMotionCheck);
    if (prodValidation.errorCount > 0) {
      const firstProdErr = prodValidation.issues.find((i) => i.severity === 'error');
      return {
        ok: false,
        stageId: 'motion_ik_kamera',
        error: firstProdErr?.message || 'Validasi motion/cast shot gagal.',
      };
    }

    // Stage 5: Visual P2.5, Timeline, Audio, Subtitle & Sampul
    await emit(
      5,
      'visual_timeline_sampul',
      '5. Visual P2.5, audio, subtitle & sampul',
      'Menerapkan Kiboverse Cinematic Natural HD V1, timeline VO/BGM/SFX, Subtitle FINAL & cover...'
    );

    const subtitleConfig = buildSubtitleConfigFromInput(input);
    const normalizedCues: EpisodeCueItem[] = (ingested.nextDraft.cues ?? []).map((cue) => {
      const voMediaId = cue.voAssetId ?? null;
      return {
        ...cue,
        voAssetId: voMediaId,
        voStatus: cue.voStatus ?? (voMediaId ? 'ready' : 'waiting_vo'),
        subtitleChunks:
          Array.isArray(cue.subtitleChunks) && cue.subtitleChunks.length > 0
            ? cue.subtitleChunks
            : buildWordByWordSubtitleChunks(cue.text, subtitleConfig),
      };
    });

    const totalShotDur = ingested.nextDraft.scenes.reduce(
      (sum, sc) => sum + sc.shots.reduce((s, sh) => s + (sh.durationSec || 0), 0),
      0
    );
    const visualSpec = sanitizeVisualSpec(
      input.visualSpec ?? createDefaultVisualSpec()
    );
    const coverConfig = buildCoverFromInput(input, totalShotDur);
    const socialCaptions = sanitizeSocialCaptionsState(input.socialCaptions ?? INITIAL_SOCIAL_CAPTIONS);
    const audioStudio = buildAudioStudioFromInput(
      input,
      ingested.nextDraft.cast,
      normalizedCues,
      conflictTarget && conflictMode === 'keep_local_overrides' ? conflictTarget.audioStudio : undefined
    );

    const linked = attachShotReferencesToCast(ingested.nextDraft.cast, ingested.nextDraft.scenes);
    const manifest = rebuildDependencyManifest(targetEpisodeId, targetDraftId, linked.cast);

    const now = Date.now();
    const rawBuiltRecord = sanitizeEpisodeRecord({
      schemaVersion: EPISODE_DATA_SCHEMA_VERSION,
      episodeId: targetEpisodeId,
      draftId: targetDraftId,
      title: input.episodeTitle.trim(),
      slug: input.slug?.trim() || slugifyEpisodeTitle(input.episodeTitle),
      genre: input.genre || '',
      language: input.language || 'id',
      premise: input.premise || '',
      hook: input.hook || '',
      targetDurationSec: input.targetDurationSec ?? totalShotDur,
      resolution: { width: 1080, height: 1920 },
      fps: 30,
      durationSec: totalShotDur,
      scriptText: input.scriptText || '',
      cast: linked.cast,
      scenes: linked.scenes,
      cues: normalizedCues,
      motionCues: ingested.nextDraft.motionCues ?? [],
      expressionCues: ingested.nextDraft.expressionCues ?? [],
      ...(sanitizedWorld ? { world: sanitizedWorld } : {}),
      visualSpec,
      audioStudio,
      subtitleConfig,
      coverConfig,
      socialCaptions,
      dependencyManifest: manifest,
      resetBaselineSnapshot: null,
      timestamps: {
        createdAt: conflictTarget && conflictMode !== 'create_new_remap' ? conflictTarget.timestamps.createdAt : now,
        updatedAt: now,
        lastSavedAt: now,
      },
    });

    if (!rawBuiltRecord) {
      return {
        ok: false,
        stageId: 'visual_timeline_sampul',
        error: 'Gagal menyusun record episode terstandarisasi.',
      };
    }

    // Build baseline snapshot directly from storyboard import BEFORE applying any kept local overrides
    const storyboardBaseline = buildEpisodeResetBaseline(rawBuiltRecord);
    rawBuiltRecord.resetBaselineSnapshot = storyboardBaseline;

    const finalEpisode =
      conflictTarget && conflictMode === 'keep_local_overrides'
        ? mergeWithLocalOverrides(rawBuiltRecord, conflictTarget)
        : rawBuiltRecord;

    // Stage 6: Verification / Deterministic Preview Frame Check & Atomic Commit Prep
    await emit(
      6,
      'simpan_atomik',
      '6. Verifikasi & simpan atomik',
      'Menjalankan uji frame 3D deterministik (t=0, tengah, akhir) & menyiapkan penyimpanan...'
    );

    const flatShots = flattenEpisodeShots(finalEpisode.scenes);
    const camValidation = validateEpisodeCameras(finalEpisode, flatShots);
    const checkTimes =
      finalEpisode.durationSec > 0
        ? [0, Number((finalEpisode.durationSec * 0.5).toFixed(2)), Math.max(0, finalEpisode.durationSec - 0.05)]
        : [0];
    for (const t of checkTimes) {
      evaluateWorldProductionFrame(finalEpisode, t);
    }

    const extraWarnings: string[] = [];
    if (camValidation.errorCount > 0) {
      extraWarnings.push(`${camValidation.errorCount} peringatan/blok kamera terdeteksi (periksa Shot Kamera).`);
    }
    if (preflight.missingAudio.length > 0) {
      extraWarnings.push(`${preflight.missingAudio.length} cue audio/VO berstatus menunggu file lokal.`);
    }

    return {
      ok: true,
      episode: finalEpisode,
      warnings: extraWarnings,
      resetBaselineSnapshot: storyboardBaseline,
    };
  } catch (err) {
    return {
      ok: false,
      stageId: 'simpan_atomik',
      error: err instanceof Error ? err.message : 'Terjadi kegagalan tak terduga saat membangun episode.',
    };
  }
}

/**
 * Exports a clean JSON contract & starter template for ChatGPT/AI Studio
 * matching exact active productionLayout.ts & P2.6 schema v2.
 */
export function buildStoryboardFormatTemplate(): {
  fileName: string;
  jsonText: string;
} {
  const template = {
    $comment:
      'Kiboverse Animation Master P2.6 — Template & Kontrak Resmi Storyboard v2. ' +
      'Semua unit posisi/dimensi dunia menggunakan sentimeter (cm), Y+ ke atas, waktu dalam detik episode (0..durasi). ' +
      'Karakter terkunci: Kibo ("char-1797480322252-b4imh") dan Lumi ("builtin-lumi-standar-utama").',
    schema: 'kiboverse-structured-storyboard-v2',
    schemaVersion: 2,
    episodeId: 'ep_judul_unik_01',
    episodeTitle: 'Judul Episode Anda',
    slug: 'judul-episode-anda',
    genre: 'Slice of Life / Misteri',
    language: 'id',
    hook: 'Kalimat pembuka kuat di 2 detik pertama...',
    premise: 'Ringkasan konflik utama cerita dan aturan dunia.',
    targetDurationSec: 12,
    scriptText: 'Teks lengkap narasi dan dialog storyboard...',
    cast: [
      {
        castId: 'cast_kibo',
        name: 'Kibo',
        role: 'Pemeran Utama',
        kind: 'library',
        sourceCharacterId: KIBO_PERMANENT_CHARACTER_ID,
        outfitStyle: 'black_flame_hoodie',
        expression: 'curiga',
      },
      {
        castId: 'cast_lumi',
        name: 'Lumi',
        role: 'Pemeran Pendamping',
        kind: 'library',
        sourceCharacterId: LUMI_PERMANENT_CHARACTER_ID,
        expression: 'senang_lembut',
      },
      {
        castId: 'cast_npc_penjaga',
        name: 'Penjaga Toko',
        role: 'NPC',
        kind: 'npc',
        characterType: 'male_adult',
        bodyProfile: 'male_standard',
        heightCm: 174,
        skinColor: '#F3C9A8',
        headShape: 'rounded_top_boxy',
        faceStyle: 'stoic_slit',
        eyeColor: '#3B2F2F',
        outfitStyle: 'vintage_plaid_streetwear',
        expression: 'netral',
      },
    ],
    world: {
      schemaVersion: 1,
      worldUnit: 'cm',
      upAxis: '+Y',
      locations: [
        {
          locationId: 'loc_kamar',
          name: 'Kamar Utama',
          kind: 'interior',
          originCm: { x: -210, y: 0, z: -190 },
          sizeCm: { x: 420, y: 280, z: 380 },
          facingDeg: 0,
          floorLevelCm: 0,
          wallThicknessCm: 12,
          hasCeiling: true,
          ceilingHeightCm: 280,
          openings: [
            {
              openingId: 'op_pintu_kamar',
              kind: 'door',
              wall: 'north',
              rangeCm: [270, 360],
              sillCm: 0,
              heightCm: 210,
              linkedPropInstanceId: 'prop_pintu_01',
            },
            {
              openingId: 'op_jendela_kamar',
              kind: 'window',
              wall: 'east',
              rangeCm: [120, 260],
              sillCm: 95,
              heightCm: 120,
            },
          ],
        },
      ],
      propDefinitions: [],
      propInstances: [
        {
          instanceId: 'prop_pintu_01',
          propId: 'prop_door_interior',
          locationId: 'loc_kamar',
          name: 'Pintu Kamar',
          positionCm: { x: 105, y: 0, z: 190 },
          rotationDeg: { x: 0, y: 0, z: 0 },
          initialState: { openRatio: 0, openAngleDeg: 0 },
        },
        {
          instanceId: 'prop_kursi_01',
          propId: 'prop_chair_wood',
          locationId: 'loc_kamar',
          name: 'Kursi Kayu',
          positionCm: { x: -40, y: 0, z: 20 },
          rotationDeg: { x: 0, y: 180, z: 0 },
        },
      ],
      propCues: [
        {
          cueId: 'pc_buka_pintu',
          targetInstanceId: 'prop_pintu_01',
          shotId: 'shot_2',
          timeBase: 'shot',
          startSec: 0.4,
          endSec: 1.4,
          contactTimeSec: 0.55,
          operation: 'open',
          from: 0,
          to: 1,
          openAngleDeg: 80,
          actorId: 'cast_kibo',
          hand: 'right',
          anchorId: 'doorHandle',
          ikEnabled: true,
        },
      ],
      secondaryMotionCues: [],
      assetRefs: [],
    },
    visualSpec: {
      presetId: 'kiboverse_cinematic_natural_hd_v1',
      presetVersion: 1,
      lighting: {
        profileId: 'interior_siang',
        aoEnabled: true,
        contactShadow: true,
      },
      previewQuality: {
        renderScale: 'auto',
        shadowQuality: 'auto',
        antialias: true,
        aoEnabled: true,
      },
    },
    scenes: [
      {
        id: 'scene_1',
        order: 1,
        title: 'Adegan 1 — Pembuka Kamar',
        locationId: 'loc_kamar',
        timeOfDay: 'pagi',
        durationSec: 6,
        lightingSpec: {
          profileId: 'interior_siang',
        },
        shots: [
          {
            id: 'shot_1',
            title: 'Establishing Ruang (0 Aktor Valid)',
            framing: 'Establishing Wide',
            action: 'Menunjukkan tata ruang kamar, pintu, dan kursi secara penuh.',
            durationSec: 2.5,
            castRefs: [],
            castPlacements: [],
            cameraSpec: {
              shotType: 'establishing',
              moveType: 'pan',
              positionCm: { x: -160, y: 165, z: -150 },
              targetCm: { x: 20, y: 95, z: 80 },
              endPositionCm: { x: -115, y: 160, z: -145 },
              endTargetCm: { x: 35, y: 95, z: 95 },
              focalLengthMm: 28,
              easing: 'ease_in_out',
            },
          },
          {
            id: 'shot_2',
            title: 'Kibo Masuk & Buka Pintu',
            framing: 'Full Body',
            action: 'Kibo berjalan ke arah pintu lalu membuka pintu kamar.',
            durationSec: 3.5,
            castRefs: ['cast_kibo'],
            castPlacements: [
              {
                actorId: 'cast_kibo',
                castId: 'cast_kibo',
                positionCm: { x: 75, y: 0, z: 65 },
                yawDeg: 20,
                motionId: 'walk',
                rootMode: 'root_motion',
                expression: 'netral',
                pathWaypointsCm: [
                  { x: 75, z: 65, timeSec: 0 },
                  { x: 105, z: 130, timeSec: 1.3 },
                ],
                targetPropInstanceId: 'prop_pintu_01',
                targetAnchorId: 'doorHandle',
              },
            ],
            cameraSpec: {
              shotType: 'full_body',
              moveType: 'static',
              positionCm: { x: -30, y: 145, z: -110 },
              targetCm: { x: 95, y: 105, z: 105 },
              focalLengthMm: 35,
            },
          },
        ],
      },
    ],
    cues: [
      {
        id: 'cue_1',
        kind: 'narration',
        speakerId: 'narrator',
        speakerName: 'Narator',
        text: 'PAGI ITU PINTU KAMAR TERBUKA PERLAHAN.',
        startSec: 0.2,
        endSec: 3.2,
        shotId: 'shot_1',
        sceneId: 'scene_1',
      },
    ],
    audioStudio: {
      voMode: 'multi_voice',
      narratorGender: 'male',
      narratorVoiceLabel: 'Narator (Laki-laki)',
      bgmTracks: [],
      sfxCues: [],
    },
    subtitleConfig: {
      ...PERMANENT_SUBTITLE_STANDARD,
    },
    coverConfig: {
      templateMode: 'single',
      title: 'Judul Episode Anda',
      goldSubtitle: 'Subjudul Aksen Emas',
      showWatermark: true,
      singleSlot: { sourceType: 'episode_frame', timecodeSec: 2.0 },
    },
    socialCaptions: {
      facebook: { hook: 'Hook FB...', body: 'Ringkasan cerita...', question: 'Apa pendapatmu?', hashtags: '#kiboverse', includeHashtags: true },
      instagram: { hook: 'Hook IG...', body: 'Ringkasan cerita...', question: 'Komen di bawah!', hashtags: '#kiboverse', includeHashtags: true },
      tiktok: { hook: 'Hook TikTok...', body: 'Cerita 3D singkat.', question: 'Lanjut part 2?', hashtags: '#kiboverse', includeHashtags: true },
    },
    _supportedContractNotes: {
      supportedSchemaVersions: [1, 2],
      permanentCharacters: {
        Kibo: KIBO_PERMANENT_CHARACTER_ID,
        Lumi: LUMI_PERMANENT_CHARACTER_ID,
      },
      worldPropIds: WORLD_PROP_REGISTRY.map((p) => p.propId),
      lightingProfiles: [
        'siang_outdoor',
        'interior_siang',
        'pagi_sore',
        'indoor_lampu',
        'malam_misteri',
        'mendung',
      ],
      noteAudioAndExport:
        'VO/BGM/SFX tanpa file biner lokal ditandai menunggu VO / missing_audio. Ekspor PNG cover final dan render video MP4 berada pada Tahap P3.',
    },
  };

  return {
    fileName: 'kiboverse-storyboard-format-v2.json',
    jsonText: JSON.stringify(template, null, 2),
  };
}
