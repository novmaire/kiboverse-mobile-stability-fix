import {
  buildEmptyDependencyManifest,
  createDefaultCoverSlot,
  createEmptySocialCaption,
  DEFAULT_AUDIO_MIXER_STATE,
  EPISODE_DATA_SCHEMA_VERSION,
  formatTimecodeMs,
  INITIAL_AUDIO_STUDIO_STATE,
  INITIAL_COVER_DRAFT,
  INITIAL_SOCIAL_CAPTIONS,
  PERMANENT_SUBTITLE_STANDARD,
  type BgmTrackItem,
  type CoverDraftState,
  type CoverSlotConfig,
  type EpisodeAudioAssetMeta,
  type EpisodeAudioStudioState,
  type EpisodeCastMember,
  type EpisodeCueItem,
  type EpisodeDependencyManifest,
  type EpisodeResetBaselineSnapshot,
  type EpisodeWorldState,
  type ExpressionCueItem,
  type KiboverseEpisodeRecord,
  type MotionCueItem,
  type ProductionEpisodeSummary,
  type SfxCueItem,
  type SocialCaptionsState,
  type StoryboardDraftState,
  type StoryboardSceneSkeleton,
  type StoryboardShotSkeleton,
  type SubtitleStyleConfig,
} from '../types/productionLayout';
import { normalizeShotCameraSpec } from './cameraEngine';
import {
  attachShotReferencesToCast,
  normalizeRawExpressionCue,
  normalizeRawMotionCue,
  normalizeRawPlacement3D,
  rebuildDependencyManifest,
} from './episodeCastIntegration';
import { validateEpisodeProduction } from './motionEngine';
import {
  buildWorldAssetManifestEntries,
  remapEpisodeWorldIdentifiers,
  sanitizeEpisodeWorldState,
  validateEpisodeWorld,
} from './worldEngine';
import {
  createDefaultVisualSpec,
  sanitizeLightingSpec,
  sanitizeVisualSpec,
} from './visualPresetEngine';
import {
  EPISODE_MEDIA_STORE_NAME,
  EPISODE_TOMBSTONES_STORE_NAME,
  EPISODES_STORE_NAME,
  getCachedHairDbSync,
  getSharedHairDb,
} from './externalHairStorage';

export const EPISODES_INDEX_LOCAL_KEY = 'kiboverse_episodes_index_v1';
export const EPISODE_ACTIVE_ID_LOCAL_KEY = 'kiboverse_active_episode_id_v1';
export const EPISODE_TOMBSTONES_LOCAL_KEY = 'kiboverse_episode_tombstones_v1';

export type EpisodeSaveSyncState = 'idle' | 'saving' | 'saved_local' | 'saved_source' | 'error';

export interface StoredEpisodeMediaBinary {
  mediaId: string;
  episodeId: string;
  role: 'vo' | 'bgm' | 'sfx' | 'cover_image' | 'world_glb';
  fileName: string;
  mimeType: string;
  buffer: ArrayBuffer;
  byteLength: number;
  sha256: string;
  createdAt: number;
}

export interface EpisodeTombstoneRecord {
  episodeId: string;
  deletedAt: number;
  title?: string;
}

export interface EpisodeImportPreviewSummary {
  schemaVersion: number;
  episodeId: string;
  title: string;
  slug: string;
  genre: string;
  sceneCount: number;
  shotCount: number;
  castCount: number;
  cueCount: number;
  durationSec: number;
  containsBinaries: boolean;
  conflictWithExisting: boolean;
  existingEpisodeTitle: string | null;
}

export function cloneJsonSafe<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

export function slugifyEpisodeTitle(raw: string, fallback = 'episode'): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return (clean || fallback).slice(0, 72);
}

export function generateUniqueEpisodeId(prefix = 'ep'): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${ts}_${rand}`;
}

export function generateUniqueEntityId(prefix: string): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${ts}_${rand}`;
}

export async function computeArrayBufferSha256(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback hash when WebCrypto subtle is unavailable (e.g. non-secure context)
  const view = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < view.length; i += 1) {
    h1 ^= view[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= view[i] + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function sanitizeSubtitleStyleConfig(raw: unknown): SubtitleStyleConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<SubtitleStyleConfig>) : {};
  return {
    fontFamily:
      typeof obj.fontFamily === 'string' && obj.fontFamily.trim()
        ? obj.fontFamily.trim()
        : PERMANENT_SUBTITLE_STANDARD.fontFamily,
    fontWeight:
      typeof obj.fontWeight === 'number' && Number.isFinite(obj.fontWeight)
        ? Math.max(100, Math.min(900, Math.round(obj.fontWeight / 100) * 100))
        : PERMANENT_SUBTITLE_STANDARD.fontWeight,
    fontStyle: obj.fontStyle === 'italic' ? 'italic' : 'normal',
    uppercase: typeof obj.uppercase === 'boolean' ? obj.uppercase : PERMANENT_SUBTITLE_STANDARD.uppercase,
    sizePercent:
      typeof obj.sizePercent === 'number' && Number.isFinite(obj.sizePercent)
        ? Math.max(30, Math.min(200, obj.sizePercent))
        : PERMANENT_SUBTITLE_STANDARD.sizePercent,
    positionXPercent:
      typeof obj.positionXPercent === 'number' && Number.isFinite(obj.positionXPercent)
        ? Math.max(5, Math.min(95, obj.positionXPercent))
        : PERMANENT_SUBTITLE_STANDARD.positionXPercent,
    positionYPercent:
      typeof obj.positionYPercent === 'number' && Number.isFinite(obj.positionYPercent)
        ? Math.max(10, Math.min(95, obj.positionYPercent))
        : PERMANENT_SUBTITLE_STANDARD.positionYPercent,
    textColor:
      typeof obj.textColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.textColor.trim())
        ? obj.textColor.trim().toUpperCase()
        : PERMANENT_SUBTITLE_STANDARD.textColor,
    outlineColor:
      typeof obj.outlineColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.outlineColor.trim())
        ? obj.outlineColor.trim().toUpperCase()
        : PERMANENT_SUBTITLE_STANDARD.outlineColor,
    outlineWidthPx:
      typeof obj.outlineWidthPx === 'number' && Number.isFinite(obj.outlineWidthPx)
        ? Math.max(0, Math.min(16, obj.outlineWidthPx))
        : PERMANENT_SUBTITLE_STANDARD.outlineWidthPx,
    outlineOrder: 'outer-stroke-first',
    shadowEnabled:
      typeof obj.shadowEnabled === 'boolean'
        ? obj.shadowEnabled
        : PERMANENT_SUBTITLE_STANDARD.shadowEnabled,
    goldAccentEnabled:
      typeof obj.goldAccentEnabled === 'boolean'
        ? obj.goldAccentEnabled
        : PERMANENT_SUBTITLE_STANDARD.goldAccentEnabled,
    backgroundColor:
      typeof obj.backgroundColor === 'string' && obj.backgroundColor.trim()
        ? obj.backgroundColor.trim()
        : PERMANENT_SUBTITLE_STANDARD.backgroundColor,
    backgroundOpacity:
      typeof obj.backgroundOpacity === 'number' && Number.isFinite(obj.backgroundOpacity)
        ? Math.max(0, Math.min(1, obj.backgroundOpacity))
        : PERMANENT_SUBTITLE_STANDARD.backgroundOpacity,
    letterSpacingPx:
      typeof obj.letterSpacingPx === 'number' && Number.isFinite(obj.letterSpacingPx)
        ? Math.max(-4, Math.min(20, obj.letterSpacingPx))
        : PERMANENT_SUBTITLE_STANDARD.letterSpacingPx,
    timingOffsetSec:
      typeof obj.timingOffsetSec === 'number' && Number.isFinite(obj.timingOffsetSec)
        ? Math.max(-10, Math.min(10, obj.timingOffsetSec))
        : PERMANENT_SUBTITLE_STANDARD.timingOffsetSec,
    showNarration:
      typeof obj.showNarration === 'boolean'
        ? obj.showNarration
        : PERMANENT_SUBTITLE_STANDARD.showNarration,
    showDialogue:
      typeof obj.showDialogue === 'boolean'
        ? obj.showDialogue
        : PERMANENT_SUBTITLE_STANDARD.showDialogue,
    mode: obj.mode === 'line-by-line' ? 'line-by-line' : 'word-by-word',
    maxLines:
      typeof obj.maxLines === 'number' && Number.isFinite(obj.maxLines)
        ? Math.max(1, Math.min(2, Math.round(obj.maxLines)))
        : PERMANENT_SUBTITLE_STANDARD.maxLines,
    maxShortWordsPerChunk:
      typeof obj.maxShortWordsPerChunk === 'number' && Number.isFinite(obj.maxShortWordsPerChunk)
        ? Math.max(1, Math.min(4, Math.round(obj.maxShortWordsPerChunk)))
        : PERMANENT_SUBTITLE_STANDARD.maxShortWordsPerChunk,
    transition: 'instant-vo-sync',
  };
}

function sanitizeCoverSlot(raw: unknown): CoverSlotConfig {
  const def = createDefaultCoverSlot();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Partial<CoverSlotConfig>;
  return {
    sourceType:
      obj.sourceType === 'episode_frame' || obj.sourceType === 'upload_image'
        ? obj.sourceType
        : 'none',
    timecodeSec:
      typeof obj.timecodeSec === 'number' && Number.isFinite(obj.timecodeSec)
        ? Math.max(0, obj.timecodeSec)
        : 0,
    mediaId: typeof obj.mediaId === 'string' && obj.mediaId.trim() ? obj.mediaId.trim() : null,
    fileName: typeof obj.fileName === 'string' && obj.fileName.trim() ? obj.fileName.trim() : null,
    missingMedia: Boolean(obj.missingMedia),
    cropXPercent:
      typeof obj.cropXPercent === 'number' && Number.isFinite(obj.cropXPercent)
        ? Math.max(0, Math.min(100, obj.cropXPercent))
        : 50,
    cropYPercent:
      typeof obj.cropYPercent === 'number' && Number.isFinite(obj.cropYPercent)
        ? Math.max(0, Math.min(100, obj.cropYPercent))
        : 50,
    zoom:
      typeof obj.zoom === 'number' && Number.isFinite(obj.zoom)
        ? Math.max(1, Math.min(2.5, Number(obj.zoom.toFixed(2))))
        : 1,
  };
}

export function sanitizeCoverDraftState(raw: unknown): CoverDraftState {
  if (!raw || typeof raw !== 'object') {
    return cloneJsonSafe(INITIAL_COVER_DRAFT);
  }
  const obj = raw as Partial<CoverDraftState>;
  const slots = Array.isArray(obj.collageSlots) ? obj.collageSlots : [];
  return {
    title: typeof obj.title === 'string' ? obj.title : '',
    goldSubtitle: typeof obj.goldSubtitle === 'string' ? obj.goldSubtitle : '',
    tagline: typeof obj.tagline === 'string' ? obj.tagline : '',
    templateMode: obj.templateMode === 'collage_3' ? 'collage_3' : 'single',
    showWatermark: typeof obj.showWatermark === 'boolean' ? obj.showWatermark : true,
    includeVideoSubtitle: Boolean(obj.includeVideoSubtitle),
    titleFont: obj.titleFont === 'Plus Jakarta Sans' ? 'Plus Jakarta Sans' : 'Fraunces',
    titleColor:
      typeof obj.titleColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.titleColor.trim())
        ? obj.titleColor.trim().toUpperCase()
        : INITIAL_COVER_DRAFT.titleColor,
    subtitleColor:
      typeof obj.subtitleColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.subtitleColor.trim())
        ? obj.subtitleColor.trim().toUpperCase()
        : INITIAL_COVER_DRAFT.subtitleColor,
    titleSizePercent:
      typeof obj.titleSizePercent === 'number' && Number.isFinite(obj.titleSizePercent)
        ? Math.max(50, Math.min(200, obj.titleSizePercent))
        : INITIAL_COVER_DRAFT.titleSizePercent,
    subtitleSizePercent:
      typeof obj.subtitleSizePercent === 'number' && Number.isFinite(obj.subtitleSizePercent)
        ? Math.max(50, Math.min(200, obj.subtitleSizePercent))
        : INITIAL_COVER_DRAFT.subtitleSizePercent,
    textPosXPercent:
      typeof obj.textPosXPercent === 'number' && Number.isFinite(obj.textPosXPercent)
        ? Math.max(10, Math.min(90, obj.textPosXPercent))
        : INITIAL_COVER_DRAFT.textPosXPercent,
    textPosYPercent:
      typeof obj.textPosYPercent === 'number' && Number.isFinite(obj.textPosYPercent)
        ? Math.max(15, Math.min(85, obj.textPosYPercent))
        : INITIAL_COVER_DRAFT.textPosYPercent,
    singleSlot: sanitizeCoverSlot(obj.singleSlot),
    collageSlots: [
      sanitizeCoverSlot(slots[0]),
      sanitizeCoverSlot(slots[1]),
      sanitizeCoverSlot(slots[2]),
    ],
  };
}

export function sanitizeSocialCaptionsState(raw: unknown): SocialCaptionsState {
  if (!raw || typeof raw !== 'object') {
    return cloneJsonSafe(INITIAL_SOCIAL_CAPTIONS);
  }
  const obj = raw as Partial<SocialCaptionsState>;
  const cleanPlat = (p: unknown) => {
    const def = createEmptySocialCaption();
    if (!p || typeof p !== 'object') return def;
    const r = p as Partial<typeof def>;
    return {
      hook: typeof r.hook === 'string' ? r.hook : '',
      body: typeof r.body === 'string' ? r.body : '',
      question: typeof r.question === 'string' ? r.question : '',
      hashtags: typeof r.hashtags === 'string' ? r.hashtags : '',
      includeHashtags: typeof r.includeHashtags === 'boolean' ? r.includeHashtags : true,
      fullTextOverride: typeof r.fullTextOverride === 'string' ? r.fullTextOverride : null,
    };
  };
  return {
    facebook: cleanPlat(obj.facebook),
    instagram: cleanPlat(obj.instagram),
    tiktok: cleanPlat(obj.tiktok),
  };
}

export function sanitizeAudioStudioState(raw: unknown): EpisodeAudioStudioState {
  if (!raw || typeof raw !== 'object') {
    return cloneJsonSafe(INITIAL_AUDIO_STUDIO_STATE);
  }
  const obj = raw as Partial<EpisodeAudioStudioState>;
  const mixerRaw = (obj.mixer && typeof obj.mixer === 'object' ? obj.mixer : {}) as Partial<
    typeof DEFAULT_AUDIO_MIXER_STATE
  >;
  const clampVol = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1.5, v)) : fallback;

  const mediaAssets: Record<string, EpisodeAudioAssetMeta> = {};
  if (obj.mediaAssets && typeof obj.mediaAssets === 'object') {
    for (const [k, v] of Object.entries(obj.mediaAssets)) {
      if (!v || typeof v !== 'object' || typeof v.mediaId !== 'string') continue;
      mediaAssets[k] = {
        mediaId: v.mediaId,
        role: v.role === 'bgm' || v.role === 'sfx' ? v.role : 'vo',
        fileName: typeof v.fileName === 'string' ? v.fileName : 'audio',
        mimeType: typeof v.mimeType === 'string' ? v.mimeType : 'audio/mpeg',
        byteLength: typeof v.byteLength === 'number' ? Math.max(0, v.byteLength) : 0,
        sha256: typeof v.sha256 === 'string' ? v.sha256 : null,
        durationSec:
          typeof v.durationSec === 'number' && Number.isFinite(v.durationSec)
            ? Math.max(0, v.durationSec)
            : 0,
        sampleRate: typeof v.sampleRate === 'number' ? v.sampleRate : null,
        channels: typeof v.channels === 'number' ? v.channels : null,
        waveformPeaks: Array.isArray(v.waveformPeaks)
          ? v.waveformPeaks.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
          : null,
        envelopePeaks: Array.isArray(v.envelopePeaks)
          ? v.envelopePeaks.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
          : null,
        decodeStatus:
          v.decodeStatus === 'decoded' || v.decodeStatus === 'metadata_only' || v.decodeStatus === 'error'
            ? v.decodeStatus
            : undefined,
        decodeError: typeof v.decodeError === 'string' ? v.decodeError : null,
        catalogId: typeof v.catalogId === 'string' ? v.catalogId : null,
        missingMedia: Boolean(v.missingMedia),
        missingReason: typeof v.missingReason === 'string' ? v.missingReason : null,
        createdAt: typeof v.createdAt === 'number' ? v.createdAt : Date.now(),
      };
    }
  }

  const singleRaw = (obj.singleVo && typeof obj.singleVo === 'object' ? obj.singleVo : {}) as Partial<
    EpisodeAudioStudioState['singleVo']
  >;
  const clampPan = (v: unknown, fallback = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : fallback;
  const soloLayer =
    mixerRaw.soloLayer === 'vo' || mixerRaw.soloLayer === 'bgm' || mixerRaw.soloLayer === 'sfx'
      ? mixerRaw.soloLayer
      : 'none';

  return {
    mixer: {
      masterVolume: clampVol(mixerRaw.masterVolume, DEFAULT_AUDIO_MIXER_STATE.masterVolume),
      masterMuted: Boolean(mixerRaw.masterMuted),
      voVolume: clampVol(mixerRaw.voVolume, DEFAULT_AUDIO_MIXER_STATE.voVolume),
      voMuted: Boolean(mixerRaw.voMuted),
      narratorVolume: clampVol(mixerRaw.narratorVolume, DEFAULT_AUDIO_MIXER_STATE.narratorVolume),
      narratorMuted: Boolean(mixerRaw.narratorMuted),
      characterDialogueVolume: clampVol(
        mixerRaw.characterDialogueVolume,
        DEFAULT_AUDIO_MIXER_STATE.characterDialogueVolume
      ),
      characterDialogueMuted: Boolean(mixerRaw.characterDialogueMuted),
      bgmVolume: clampVol(mixerRaw.bgmVolume, DEFAULT_AUDIO_MIXER_STATE.bgmVolume),
      bgmMuted: Boolean(mixerRaw.bgmMuted),
      sfxVolume: clampVol(mixerRaw.sfxVolume, DEFAULT_AUDIO_MIXER_STATE.sfxVolume),
      sfxMuted: Boolean(mixerRaw.sfxMuted),
      bgmDuckingEnabled:
        typeof mixerRaw.bgmDuckingEnabled === 'boolean'
          ? mixerRaw.bgmDuckingEnabled
          : DEFAULT_AUDIO_MIXER_STATE.bgmDuckingEnabled,
      bgmDuckingAmount:
        typeof mixerRaw.bgmDuckingAmount === 'number' && Number.isFinite(mixerRaw.bgmDuckingAmount)
          ? Math.max(0, Math.min(0.85, mixerRaw.bgmDuckingAmount))
          : DEFAULT_AUDIO_MIXER_STATE.bgmDuckingAmount,
      limiterEnabled:
        typeof mixerRaw.limiterEnabled === 'boolean'
          ? mixerRaw.limiterEnabled
          : DEFAULT_AUDIO_MIXER_STATE.limiterEnabled,
      voMono:
        typeof mixerRaw.voMono === 'boolean' ? mixerRaw.voMono : DEFAULT_AUDIO_MIXER_STATE.voMono,
      voPan: clampPan(mixerRaw.voPan, 0),
      soloLayer,
    },
    voMode: obj.voMode === 'multi_voice' ? 'multi_voice' : 'single',
    singleVo: {
      mediaId: typeof singleRaw.mediaId === 'string' ? singleRaw.mediaId : null,
      startOffsetSec:
        typeof singleRaw.startOffsetSec === 'number' && Number.isFinite(singleRaw.startOffsetSec)
          ? Math.max(0, singleRaw.startOffsetSec)
          : 0,
      trimInSec:
        typeof singleRaw.trimInSec === 'number' && Number.isFinite(singleRaw.trimInSec)
          ? Math.max(0, singleRaw.trimInSec)
          : 0,
      trimOutSec:
        typeof singleRaw.trimOutSec === 'number' &&
        Number.isFinite(singleRaw.trimOutSec) &&
        singleRaw.trimOutSec > 0
          ? singleRaw.trimOutSec
          : null,
      fadeInSec:
        typeof singleRaw.fadeInSec === 'number' && Number.isFinite(singleRaw.fadeInSec)
          ? Math.max(0, singleRaw.fadeInSec)
          : 0,
      fadeOutSec:
        typeof singleRaw.fadeOutSec === 'number' && Number.isFinite(singleRaw.fadeOutSec)
          ? Math.max(0, singleRaw.fadeOutSec)
          : 0,
      volume: clampVol(singleRaw.volume, 1),
      pan: clampPan(singleRaw.pan, 0),
      muted: Boolean(singleRaw.muted),
    },
    speakers: Array.isArray(obj.speakers) ? cloneJsonSafe(obj.speakers) : [],
    cueVoMap:
      obj.cueVoMap && typeof obj.cueVoMap === 'object'
        ? { ...obj.cueVoMap }
        : {},
    bgmTracks: Array.isArray(obj.bgmTracks) ? cloneJsonSafe(obj.bgmTracks) : [],
    sfxCues: Array.isArray(obj.sfxCues) ? cloneJsonSafe(obj.sfxCues) : [],
    mediaAssets,
  };
}

/**
 * Deterministically recomputes scene & shot start/end timecodes and overall episode duration
 * without mutating audio binaries or altering export target duration via playback speed.
 */
export function recomputeEpisodeTimeline(
  scenesInput: StoryboardSceneSkeleton[],
  cuesInput: EpisodeCueItem[],
  audioStudio?: EpisodeAudioStudioState,
  motionCuesInput?: MotionCueItem[]
): {
  scenes: StoryboardSceneSkeleton[];
  cues: EpisodeCueItem[];
  durationSec: number;
  sceneCount: number;
  shotCount: number;
} {
  let cursorSec = 0;
  let totalShots = 0;

  const sortedScenes = [...scenesInput].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const scenes: StoryboardSceneSkeleton[] = sortedScenes.map((scene, sIdx) => {
    const sceneStartSec = cursorSec;
    const rawShots = Array.isArray(scene.shots) ? scene.shots : [];
    let sceneDurationSec = 0;

    const shots: StoryboardShotSkeleton[] = rawShots.map((shot, shIdx) => {
      const dur =
        typeof shot.durationSec === 'number' && Number.isFinite(shot.durationSec) && shot.durationSec > 0
          ? Number(shot.durationSec.toFixed(3))
          : 0.5;
      const startSec = Number(cursorSec.toFixed(3));
      const endSec = Number((startSec + dur).toFixed(3));
      cursorSec = endSec;
      sceneDurationSec += dur;
      totalShots += 1;

      return {
        ...shot,
        sceneId: scene.id,
        order: shIdx + 1,
        durationSec: dur,
        startSec,
        endSec,
        startTimecode: formatTimecodeMs(startSec),
      };
    });

    if (shots.length === 0) {
      const fallbackDur =
        typeof scene.durationSec === 'number' && Number.isFinite(scene.durationSec) && scene.durationSec > 0
          ? Number(scene.durationSec.toFixed(3))
          : 0;
      sceneDurationSec = fallbackDur;
      cursorSec = Number((cursorSec + fallbackDur).toFixed(3));
    }

    return {
      ...scene,
      order: sIdx + 1,
      durationSec: Number(sceneDurationSec.toFixed(3)),
      startTimecode: formatTimecodeMs(sceneStartSec),
      shots,
    };
  });

  let maxEndSec = cursorSec;
  const cues: EpisodeCueItem[] = (Array.isArray(cuesInput) ? cuesInput : []).map((cue, idx) => {
    const startSec =
      typeof cue.startSec === 'number' && Number.isFinite(cue.startSec)
        ? Math.max(0, Number(cue.startSec.toFixed(3)))
        : 0;
    const rawEnd =
      typeof cue.endSec === 'number' && Number.isFinite(cue.endSec)
        ? cue.endSec
        : startSec + 1;
    const endSec = Math.max(startSec + 0.1, Number(rawEnd.toFixed(3)));
    if (endSec > maxEndSec) maxEndSec = endSec;
    return {
      ...cue,
      id: cue.id?.trim() || `cue_${idx + 1}`,
      kind: cue.kind === 'dialogue' ? 'dialogue' : 'narration',
      speakerId: cue.speakerId?.trim() || 'narrator',
      speakerName: cue.speakerName?.trim() || 'Narator',
      text: typeof cue.text === 'string' ? cue.text : '',
      startSec,
      endSec,
      ...(Array.isArray(cue.wordTimestamps)
        ? {
            wordTimestamps: cue.wordTimestamps
              .filter(
                (w) =>
                  w &&
                  typeof w.word === 'string' &&
                  w.word.trim().length > 0 &&
                  typeof w.startSec === 'number' &&
                  Number.isFinite(w.startSec) &&
                  typeof w.endSec === 'number' &&
                  Number.isFinite(w.endSec)
              )
              .map((w) => ({
                word: w.word.trim(),
                startSec: Math.max(0, Number(w.startSec.toFixed(3))),
                endSec: Math.max(Math.max(0, w.startSec) + 0.04, Number(w.endSec.toFixed(3))),
              })),
          }
        : {}),
    };
  });

  if (audioStudio) {
    for (const cue of audioStudio.sfxCues) {
      const end = (cue.startSec || 0) + (cue.durationSec || 0);
      if (end > maxEndSec) maxEndSec = end;
    }
    for (const track of audioStudio.bgmTracks) {
      if (!track.loop) {
        const end = (track.startSec || 0) + (track.durationSec || 0);
        if (end > maxEndSec) maxEndSec = end;
      }
    }
    if (audioStudio.singleVo.mediaId && !audioStudio.singleVo.muted) {
      const meta = audioStudio.mediaAssets[audioStudio.singleVo.mediaId];
      if (meta && meta.durationSec > 0) {
        const trimIn = Math.max(0, audioStudio.singleVo.trimInSec ?? 0);
        const trimOut =
          typeof audioStudio.singleVo.trimOutSec === 'number' &&
          audioStudio.singleVo.trimOutSec > trimIn
            ? Math.min(meta.durationSec, audioStudio.singleVo.trimOutSec)
            : meta.durationSec;
        const effectiveDur = Math.max(0, trimOut - trimIn);
        const end = (audioStudio.singleVo.startOffsetSec || 0) + effectiveDur;
        if (end > maxEndSec) maxEndSec = end;
      }
    }
  }

  if (Array.isArray(motionCuesInput)) {
    for (const mc of motionCuesInput) {
      if (mc && mc.timeBase === 'episode' && typeof mc.endSec === 'number' && Number.isFinite(mc.endSec)) {
        if (mc.endSec > maxEndSec) maxEndSec = mc.endSec;
      }
    }
  }

  return {
    scenes,
    cues,
    durationSec: Number(maxEndSec.toFixed(3)),
    sceneCount: scenes.length,
    shotCount: totalShots,
  };
}

export function collectEpisodeCoverMediaIds(cover: CoverDraftState): string[] {
  const ids = new Set<string>();
  if (cover.singleSlot.mediaId) ids.add(cover.singleSlot.mediaId);
  for (const slot of cover.collageSlots) {
    if (slot.mediaId) ids.add(slot.mediaId);
  }
  return Array.from(ids);
}

export function buildEpisodeManifest(
  episodeId: string,
  draftId: string,
  cast: EpisodeCastMember[],
  subtitleConfig: SubtitleStyleConfig,
  audioStudio: EpisodeAudioStudioState,
  coverConfig: CoverDraftState,
  scenes: StoryboardSceneSkeleton[] = [],
  motionCues: MotionCueItem[] = [],
  expressionCues: ExpressionCueItem[] = [],
  world?: EpisodeWorldState
): EpisodeDependencyManifest {
  const base = rebuildDependencyManifest(episodeId, draftId, cast);
  const report = validateEpisodeProduction({
    cast,
    scenes,
    motionCues,
    expressionCues,
  });
  const worldReport = world ? validateEpisodeWorld(world, { scenes, cast }) : null;
  const worldAssetRefs = world ? buildWorldAssetManifestEntries(world) : undefined;
  return {
    ...base,
    subtitleStandard: sanitizeSubtitleStyleConfig(subtitleConfig),
    mediaAssetIds: Object.keys(audioStudio.mediaAssets),
    coverMediaIds: collectEpisodeCoverMediaIds(coverConfig),
    motionValidation: {
      totalMotionCues: report.totalMotionCues,
      totalExpressionCues: report.totalExpressionCues,
      invalidMotionIds: report.invalidMotionIds,
      missingActorRefs: report.missingActorRefs,
    },
    ...(worldAssetRefs ? { worldAssetRefs } : {}),
    ...(worldReport
      ? {
          worldValidation: {
            locationCount: worldReport.locationCount,
            propDefinitionCount: worldReport.propDefinitionCount,
            propInstanceCount: worldReport.propInstanceCount,
            propCueCount: worldReport.propCueCount,
            missingAssetCount: worldReport.missingAssetCount,
            invalidRefCount: worldReport.invalidRefCount,
            errorCount: worldReport.errorCount,
            warningCount: worldReport.warningCount,
          },
          unresolvedCount: base.unresolvedCount + worldReport.missingAssetCount,
        }
      : {}),
  };
}

export function buildEpisodeResetBaseline(
  ep: Pick<
    KiboverseEpisodeRecord,
    | 'title'
    | 'slug'
    | 'genre'
    | 'language'
    | 'premise'
    | 'hook'
    | 'targetDurationSec'
    | 'scriptText'
    | 'cast'
    | 'scenes'
    | 'cues'
    | 'motionCues'
    | 'expressionCues'
    | 'world'
    | 'visualSpec'
    | 'subtitleConfig'
    | 'coverConfig'
    | 'socialCaptions'
  >
): EpisodeResetBaselineSnapshot {
  return cloneJsonSafe({
    capturedAt: Date.now(),
    title: ep.title,
    slug: ep.slug,
    genre: ep.genre,
    language: ep.language,
    premise: ep.premise,
    hook: ep.hook,
    targetDurationSec: ep.targetDurationSec,
    scriptText: ep.scriptText,
    cast: ep.cast,
    scenes: ep.scenes,
    cues: ep.cues,
    motionCues: ep.motionCues ?? [],
    expressionCues: ep.expressionCues ?? [],
    ...(ep.world ? { world: ep.world } : {}),
    ...(ep.visualSpec ? { visualSpec: ep.visualSpec } : {}),
    subtitleConfig: ep.subtitleConfig,
    coverConfig: ep.coverConfig,
    socialCaptions: ep.socialCaptions,
  });
}

export function sanitizeEpisodeRecord(raw: unknown): KiboverseEpisodeRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<KiboverseEpisodeRecord>;
  const episodeId =
    typeof r.episodeId === 'string' && r.episodeId.trim()
      ? r.episodeId.trim()
      : generateUniqueEpisodeId('ep');
  const draftId =
    typeof r.draftId === 'string' && r.draftId.trim()
      ? r.draftId.trim()
      : `draft_${episodeId}`;
  const title = typeof r.title === 'string' ? r.title : 'Episode Tanpa Judul';
  const slug =
    typeof r.slug === 'string' && r.slug.trim()
      ? slugifyEpisodeTitle(r.slug)
      : slugifyEpisodeTitle(title || episodeId);

  const rawCast = Array.isArray(r.cast) ? r.cast : [];
  const rawScenes: StoryboardSceneSkeleton[] = Array.isArray(r.scenes)
    ? r.scenes.map((sc) => {
        const cleanSceneLighting = sanitizeLightingSpec(sc.lightingSpec);
        const { lightingSpec: _dropSceneLighting, ...scRest } = sc;
        return {
          ...scRest,
          ...(cleanSceneLighting ? { lightingSpec: cleanSceneLighting } : {}),
          shots: Array.isArray(sc.shots)
            ? sc.shots.map((sh) => {
                const cleanShotLighting = sanitizeLightingSpec(sh.lightingSpec);
                const { lightingSpec: _dropShotLighting, ...shRest } = sh;
                return {
                  ...shRest,
                  ...(cleanShotLighting ? { lightingSpec: cleanShotLighting } : {}),
                  ...(Array.isArray(sh.castPlacements)
                    ? {
                        castPlacements: sh.castPlacements
                          .map((p) => normalizeRawPlacement3D(p))
                          .filter((p): p is NonNullable<typeof p> => p !== null),
                      }
                    : {}),
                  ...(Array.isArray(sh.motionCues)
                    ? {
                        motionCues: sh.motionCues
                          .map((mc, mIdx) => normalizeRawMotionCue(mc, mIdx, 'shot', sh.id))
                          .filter((mc): mc is MotionCueItem => mc !== null),
                      }
                    : {}),
                  ...(Array.isArray(sh.expressionCues)
                    ? {
                        expressionCues: sh.expressionCues
                          .map((ec, eIdx) => normalizeRawExpressionCue(ec, eIdx, 'shot', sh.id))
                          .filter((ec): ec is ExpressionCueItem => ec !== null),
                      }
                    : {}),
                  ...(sh.cameraSpec && typeof sh.cameraSpec === 'object'
                    ? { cameraSpec: normalizeShotCameraSpec(sh.cameraSpec) ?? sh.cameraSpec }
                    : {}),
                };
              })
            : [],
        };
      })
    : [];
  const rawCues = Array.isArray(r.cues) ? r.cues : [];
  const motionCues: MotionCueItem[] = Array.isArray(r.motionCues)
    ? r.motionCues
        .map((mc, mIdx) => normalizeRawMotionCue(mc, mIdx, 'episode', null))
        .filter((mc): mc is MotionCueItem => mc !== null)
    : [];
  const expressionCues: ExpressionCueItem[] = Array.isArray(r.expressionCues)
    ? r.expressionCues
        .map((ec, eIdx) => normalizeRawExpressionCue(ec, eIdx, 'episode', null))
        .filter((ec): ec is ExpressionCueItem => ec !== null)
    : [];

  const linked = attachShotReferencesToCast(
    rawCast.map((m) => ({ ...m, episodeId, draftId })),
    rawScenes
  );
  const audioStudio = sanitizeAudioStudioState(r.audioStudio);
  const subtitleConfig = sanitizeSubtitleStyleConfig(r.subtitleConfig);
  const coverConfig = sanitizeCoverDraftState(r.coverConfig);
  const socialCaptions = sanitizeSocialCaptionsState(r.socialCaptions);

  const timeline = recomputeEpisodeTimeline(linked.scenes, rawCues, audioStudio, motionCues);
  const relinked = attachShotReferencesToCast(linked.cast, timeline.scenes);

  const now = Date.now();
  const createdAt =
    r.timestamps && typeof r.timestamps.createdAt === 'number' ? r.timestamps.createdAt : now;
  const updatedAt =
    r.timestamps && typeof r.timestamps.updatedAt === 'number' ? r.timestamps.updatedAt : now;
  const lastSavedAt =
    r.timestamps && typeof r.timestamps.lastSavedAt === 'number' ? r.timestamps.lastSavedAt : updatedAt;

  const world = r.world && typeof r.world === 'object' ? sanitizeEpisodeWorldState(r.world) : undefined;
  const visualSpec = sanitizeVisualSpec(r.visualSpec);
  const dependencyManifest = buildEpisodeManifest(
    episodeId,
    draftId,
    relinked.cast,
    subtitleConfig,
    audioStudio,
    coverConfig,
    relinked.scenes,
    motionCues,
    expressionCues,
    world
  );

  const record: KiboverseEpisodeRecord = {
    schemaVersion: EPISODE_DATA_SCHEMA_VERSION,
    episodeId,
    draftId,
    title,
    slug,
    genre: typeof r.genre === 'string' ? r.genre : '',
    language: typeof r.language === 'string' && r.language.trim() ? r.language.trim() : 'id',
    premise: typeof r.premise === 'string' ? r.premise : '',
    hook: typeof r.hook === 'string' ? r.hook : '',
    targetDurationSec:
      typeof r.targetDurationSec === 'number' && Number.isFinite(r.targetDurationSec)
        ? Math.max(0, r.targetDurationSec)
        : 0,
    resolution: { width: 1080, height: 1920 },
    fps: 30,
    durationSec: timeline.durationSec,
    scriptText: typeof r.scriptText === 'string' ? r.scriptText : '',
    cast: relinked.cast,
    scenes: relinked.scenes,
    cues: timeline.cues,
    motionCues,
    expressionCues,
    ...(world ? { world } : {}),
    visualSpec,
    audioStudio,
    subtitleConfig,
    coverConfig,
    socialCaptions,
    dependencyManifest,
    resetBaselineSnapshot: r.resetBaselineSnapshot
      ? cloneJsonSafe(r.resetBaselineSnapshot)
      : null,
    timestamps: {
      createdAt,
      updatedAt,
      lastSavedAt,
      ...(r.timestamps?.lastSourceSavedAt ? { lastSourceSavedAt: r.timestamps.lastSourceSavedAt } : {}),
    },
    ...(r.sourcePersistence ? { sourcePersistence: cloneJsonSafe(r.sourcePersistence) } : {}),
  };

  if (!record.resetBaselineSnapshot) {
    record.resetBaselineSnapshot = buildEpisodeResetBaseline(record);
  }
  return record;
}

export function createNewEpisodeRecord(
  mode: 'blank_episode' | 'empty_template',
  existingEpisodes: KiboverseEpisodeRecord[]
): KiboverseEpisodeRecord {
  const existingTitles = new Set(existingEpisodes.map((e) => e.title.trim().toLowerCase()));
  const baseTitle = mode === 'empty_template' ? 'Template Kosong' : 'Episode Baru';
  let finalTitle = baseTitle;
  let counter = existingEpisodes.length + 1;
  while (existingTitles.has(finalTitle.toLowerCase())) {
    finalTitle = `${baseTitle} ${counter}`;
    counter += 1;
  }

  const episodeId = generateUniqueEpisodeId(mode === 'empty_template' ? 'tpl' : 'ep');
  const draftId = `draft_${episodeId}`;
  const now = Date.now();
  const audioStudio = cloneJsonSafe(INITIAL_AUDIO_STUDIO_STATE);
  const subtitleConfig = cloneJsonSafe(PERMANENT_SUBTITLE_STANDARD);
  const coverConfig = cloneJsonSafe(INITIAL_COVER_DRAFT);
  const socialCaptions = cloneJsonSafe(INITIAL_SOCIAL_CAPTIONS);

  const rec: KiboverseEpisodeRecord = {
    schemaVersion: EPISODE_DATA_SCHEMA_VERSION,
    episodeId,
    draftId,
    title: finalTitle,
    slug: slugifyEpisodeTitle(finalTitle),
    genre: '',
    language: 'id',
    premise: '',
    hook: '',
    targetDurationSec: 0,
    resolution: { width: 1080, height: 1920 },
    fps: 30,
    durationSec: 0,
    scriptText: '',
    cast: [],
    scenes: [],
    cues: [],
    motionCues: [],
    expressionCues: [],
    visualSpec: createDefaultVisualSpec(),
    audioStudio,
    subtitleConfig,
    coverConfig,
    socialCaptions,
    dependencyManifest: buildEmptyDependencyManifest(episodeId, draftId),
    resetBaselineSnapshot: null,
    timestamps: {
      createdAt: now,
      updatedAt: now,
      lastSavedAt: now,
    },
  };
  rec.resetBaselineSnapshot = buildEpisodeResetBaseline(rec);
  return rec;
}

export function migrateLegacyDraftToEpisodeRecord(
  legacyDraft: StoryboardDraftState,
  legacyCover: CoverDraftState
): KiboverseEpisodeRecord {
  const episodeId =
    legacyDraft.episodeId && legacyDraft.episodeId !== 'episode_draft_p1_3'
      ? legacyDraft.episodeId
      : generateUniqueEpisodeId('ep');
  const draftId = `draft_${episodeId}`;
  const title = legacyDraft.episodeTitle.trim() || 'Episode Migrasi P1.3';
  const now = Date.now();
  const sanitized = sanitizeEpisodeRecord({
    schemaVersion: EPISODE_DATA_SCHEMA_VERSION,
    episodeId,
    draftId,
    title,
    slug: slugifyEpisodeTitle(title),
    genre: legacyDraft.genre ?? '',
    language: legacyDraft.language ?? 'id',
    premise: legacyDraft.premise ?? '',
    hook: legacyDraft.hook ?? '',
    targetDurationSec: legacyDraft.targetDurationSec ?? 0,
    scriptText: legacyDraft.scriptText,
    cast: legacyDraft.cast,
    scenes: legacyDraft.scenes,
    cues: legacyDraft.cues ?? [],
    motionCues: legacyDraft.motionCues ?? [],
    expressionCues: legacyDraft.expressionCues ?? [],
    ...(legacyDraft.world ? { world: legacyDraft.world } : {}),
    ...(legacyDraft.visualSpec ? { visualSpec: legacyDraft.visualSpec } : {}),
    audioStudio: INITIAL_AUDIO_STUDIO_STATE,
    subtitleConfig: legacyDraft.subtitleStyle,
    coverConfig: legacyCover,
    socialCaptions: INITIAL_SOCIAL_CAPTIONS,
    timestamps: {
      createdAt: legacyDraft.updatedAt || now,
      updatedAt: legacyDraft.updatedAt || now,
      lastSavedAt: now,
    },
  });
  return sanitized!;
}

export function episodeToStoryboardDraft(episode: KiboverseEpisodeRecord): StoryboardDraftState {
  return {
    episodeId: episode.episodeId,
    draftId: episode.draftId,
    updatedAt: episode.timestamps.updatedAt,
    episodeTitle: episode.title,
    slug: episode.slug,
    genre: episode.genre,
    language: episode.language,
    premise: episode.premise,
    hook: episode.hook,
    targetDurationSec: episode.targetDurationSec,
    scriptText: episode.scriptText,
    cast: episode.cast,
    scenes: episode.scenes,
    cues: episode.cues,
    motionCues: episode.motionCues ?? [],
    expressionCues: episode.expressionCues ?? [],
    ...(episode.world ? { world: episode.world } : {}),
    ...(episode.visualSpec ? { visualSpec: episode.visualSpec } : {}),
    subtitleStyle: episode.subtitleConfig,
    dependencyManifest: episode.dependencyManifest,
  };
}

export function episodeToSummary(episode: KiboverseEpisodeRecord): ProductionEpisodeSummary {
  const shotCount = episode.scenes.reduce((sum, sc) => sum + sc.shots.length, 0);
  return {
    id: episode.episodeId,
    title: episode.title,
    slug: episode.slug,
    genre: episode.genre,
    language: episode.language,
    durationSec: episode.durationSec,
    sceneCount: episode.scenes.length,
    shotCount,
    cueCount: episode.cues.length,
    castCount: episode.cast.length,
    updatedAt: episode.timestamps.updatedAt,
  };
}

export function remapEpisodeIdentifiers(
  source: KiboverseEpisodeRecord,
  options: {
    targetEpisodeId?: string;
    targetTitle?: string;
    copyAudioBinaries: boolean;
    mediaIdRemap?: Map<string, string>;
  }
): KiboverseEpisodeRecord {
  const cloned = cloneJsonSafe(source);
  const newEpisodeId = options.targetEpisodeId || generateUniqueEpisodeId('ep');
  const newDraftId = `draft_${newEpisodeId}`;
  const now = Date.now();
  const title = options.targetTitle ?? `${cloned.title} (Salinan)`;

  const sceneIdMap = new Map<string, string>();
  const shotIdMap = new Map<string, string>();
  const cueIdMap = new Map<string, string>();
  const bgmIdMap = new Map<string, string>();
  const sfxIdMap = new Map<string, string>();

  const nextScenes: StoryboardSceneSkeleton[] = cloned.scenes.map((sc, sIdx) => {
    const nextSceneId = generateUniqueEntityId(`sc_${sIdx + 1}`);
    sceneIdMap.set(sc.id, nextSceneId);
    return {
      ...sc,
      id: nextSceneId,
      shots: sc.shots.map((sh, shIdx) => {
        const nextShotId = generateUniqueEntityId(`sh_${sIdx + 1}_${shIdx + 1}`);
        shotIdMap.set(sh.id, nextShotId);
        // Preserve actorId and castId verbatim on duplicate/reload while issuing unique cueIds
        const nextShotMotionCues = sh.motionCues?.map((mc, mIdx) => ({
          ...mc,
          cueId: generateUniqueEntityId(`mc_${sIdx + 1}_${shIdx + 1}_${mIdx + 1}`),
          shotId: nextShotId,
        }));
        const nextShotExprCues = sh.expressionCues?.map((ec, eIdx) => ({
          ...ec,
          cueId: generateUniqueEntityId(`ec_${sIdx + 1}_${shIdx + 1}_${eIdx + 1}`),
          shotId: nextShotId,
        }));
        return {
          ...sh,
          id: nextShotId,
          sceneId: nextSceneId,
          ...(nextShotMotionCues ? { motionCues: nextShotMotionCues } : {}),
          ...(nextShotExprCues ? { expressionCues: nextShotExprCues } : {}),
        };
      }),
    };
  });

  const nextCast: EpisodeCastMember[] = cloned.cast.map((m) => ({
    ...m,
    episodeId: newEpisodeId,
    draftId: newDraftId,
    shotRefs: m.shotRefs.map((ref) => ({
      ...ref,
      sceneId: sceneIdMap.get(ref.sceneId) ?? ref.sceneId,
      shotId: shotIdMap.get(ref.shotId) ?? ref.shotId,
    })),
  }));

  const mediaMap = options.mediaIdRemap ?? new Map<string, string>();
  const mapMediaRef = (oldId: string | null | undefined): { id: string | null; missing: boolean } => {
    if (!oldId) return { id: null, missing: false };
    if (!options.copyAudioBinaries) {
      return { id: null, missing: true };
    }
    return { id: mediaMap.get(oldId) ?? oldId, missing: false };
  };

  const nextMediaAssets: Record<string, EpisodeAudioAssetMeta> = {};
  if (options.copyAudioBinaries) {
    for (const [oldId, meta] of Object.entries(cloned.audioStudio.mediaAssets)) {
      const mappedId = mediaMap.get(oldId) ?? oldId;
      nextMediaAssets[mappedId] = {
        ...meta,
        mediaId: mappedId,
      };
    }
  }

  const nextBgmTracks: BgmTrackItem[] = cloned.audioStudio.bgmTracks.map((track, idx) => {
    const nextId = generateUniqueEntityId(`bgm_${idx + 1}`);
    bgmIdMap.set(track.id, nextId);
    const mediaRes = mapMediaRef(track.mediaId);
    return {
      ...track,
      id: nextId,
      sceneId: track.sceneId ? sceneIdMap.get(track.sceneId) ?? track.sceneId : null,
      mediaId: mediaRes.id,
      missingMedia: track.mediaId ? mediaRes.missing : Boolean(track.missingMedia),
    };
  });

  const nextSfxCues: SfxCueItem[] = cloned.audioStudio.sfxCues.map((cue, idx) => {
    const nextId = generateUniqueEntityId(`sfx_${idx + 1}`);
    sfxIdMap.set(cue.id, nextId);
    const mediaRes = mapMediaRef(cue.mediaId);
    return {
      ...cue,
      id: nextId,
      mediaId: mediaRes.id,
      missingMedia: cue.mediaId ? mediaRes.missing : Boolean(cue.missingMedia),
    };
  });

  const singleMedia = mapMediaRef(cloned.audioStudio.singleVo.mediaId);
  const nextSpeakers = cloned.audioStudio.speakers.map((sp) => {
    const spMedia = mapMediaRef(sp.mediaId);
    return {
      ...sp,
      mediaId: spMedia.id,
    };
  });

  const nextCueVoMap: Record<string, string> = {};
  const nextCues: EpisodeCueItem[] = cloned.cues.map((cue, idx) => {
    const nextCueId = generateUniqueEntityId(`cue_${idx + 1}`);
    cueIdMap.set(cue.id, nextCueId);
    const rawVoId = cloned.audioStudio.cueVoMap[cue.id] ?? cue.voAssetId;
    const voMedia = mapMediaRef(rawVoId);
    if (voMedia.id) {
      nextCueVoMap[nextCueId] = voMedia.id;
    }
    return {
      ...cue,
      id: nextCueId,
      shotId: cue.shotId ? shotIdMap.get(cue.shotId) ?? cue.shotId : null,
      sceneId: cue.sceneId ? sceneIdMap.get(cue.sceneId) ?? cue.sceneId : null,
      voAssetId: voMedia.id,
      bgmTrackId: cue.bgmTrackId ? bgmIdMap.get(cue.bgmTrackId) ?? cue.bgmTrackId : null,
      sfxCueIds: (cue.sfxCueIds ?? []).map((sid) => sfxIdMap.get(sid) ?? sid),
    };
  });

  const mapCoverSlot = (slot: CoverSlotConfig): CoverSlotConfig => {
    if (slot.sourceType !== 'upload_image' || !slot.mediaId) return slot;
    if (!options.copyAudioBinaries) {
      return {
        ...slot,
        mediaId: null,
        missingMedia: true,
      };
    }
    return {
      ...slot,
      mediaId: mediaMap.get(slot.mediaId) ?? slot.mediaId,
      missingMedia: false,
    };
  };

  const nextCoverConfig: CoverDraftState = {
    ...cloned.coverConfig,
    singleSlot: mapCoverSlot(cloned.coverConfig.singleSlot),
    collageSlots: [
      mapCoverSlot(cloned.coverConfig.collageSlots[0]),
      mapCoverSlot(cloned.coverConfig.collageSlots[1]),
      mapCoverSlot(cloned.coverConfig.collageSlots[2]),
    ],
  };

  const nextAudioStudio: EpisodeAudioStudioState = {
    ...cloned.audioStudio,
    singleVo: {
      ...cloned.audioStudio.singleVo,
      mediaId: singleMedia.id,
    },
    speakers: nextSpeakers,
    cueVoMap: nextCueVoMap,
    bgmTracks: nextBgmTracks,
    sfxCues: nextSfxCues,
    mediaAssets: nextMediaAssets,
  };

  const worldSuffix = `${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const remappedWorld = remapEpisodeWorldIdentifiers(cloned.world, sceneIdMap, shotIdMap, mediaMap, worldSuffix);
  const mapPropInst = (id: string | null | undefined): string | null | undefined =>
    id ? remappedWorld.instanceIdMap.get(id) ?? id : id;

  const finalScenes: StoryboardSceneSkeleton[] = nextScenes.map((sc) => ({
    ...sc,
    shots: sc.shots.map((sh) => ({
      ...sh,
      ...(sh.castPlacements
        ? {
            castPlacements: sh.castPlacements.map((pl) => ({
              ...pl,
              ...(pl.targetPropInstanceId ? { targetPropInstanceId: mapPropInst(pl.targetPropInstanceId) } : {}),
            })),
          }
        : {}),
      ...(sh.motionCues
        ? {
            motionCues: sh.motionCues.map((mc) => ({
              ...mc,
              ...(mc.targetRef?.propInstanceId
                ? { targetRef: { ...mc.targetRef, propInstanceId: mapPropInst(mc.targetRef.propInstanceId) } }
                : {}),
            })),
          }
        : {}),
      ...(sh.cameraSpec
        ? {
            cameraSpec: {
              ...sh.cameraSpec,
              shotId: sh.id,
              ...(sh.cameraSpec.lookAtPropInstanceId
                ? { lookAtPropInstanceId: mapPropInst(sh.cameraSpec.lookAtPropInstanceId) }
                : {}),
              ...(sh.cameraSpec.subjectRef?.kind === 'prop' && sh.cameraSpec.subjectRef.id
                ? {
                    subjectRef: {
                      ...sh.cameraSpec.subjectRef,
                      id: mapPropInst(sh.cameraSpec.subjectRef.id) ?? null,
                    },
                  }
                : {}),
              ...(sh.cameraSpec.secondarySubjectRef?.kind === 'prop' && sh.cameraSpec.secondarySubjectRef.id
                ? {
                    secondarySubjectRef: {
                      ...sh.cameraSpec.secondarySubjectRef,
                      id: mapPropInst(sh.cameraSpec.secondarySubjectRef.id) ?? null,
                    },
                  }
                : {}),
            },
          }
        : {}),
    })),
  }));

  const nextEpisodeMotionCues: MotionCueItem[] = (cloned.motionCues ?? []).map((mc, idx) => ({
    ...mc,
    cueId: generateUniqueEntityId(`emc_${idx + 1}`),
    shotId: mc.shotId ? shotIdMap.get(mc.shotId) ?? mc.shotId : null,
    ...(mc.targetRef?.propInstanceId
      ? { targetRef: { ...mc.targetRef, propInstanceId: mapPropInst(mc.targetRef.propInstanceId) } }
      : {}),
  }));
  const nextEpisodeExprCues: ExpressionCueItem[] = (cloned.expressionCues ?? []).map((ec, idx) => ({
    ...ec,
    cueId: generateUniqueEntityId(`eec_${idx + 1}`),
    shotId: ec.shotId ? shotIdMap.get(ec.shotId) ?? ec.shotId : null,
  }));

  return sanitizeEpisodeRecord({
    ...cloned,
    episodeId: newEpisodeId,
    draftId: newDraftId,
    title,
    slug: slugifyEpisodeTitle(title),
    cast: nextCast,
    scenes: finalScenes,
    cues: nextCues,
    motionCues: nextEpisodeMotionCues,
    expressionCues: nextEpisodeExprCues,
    ...(remappedWorld.world ? { world: remappedWorld.world } : {}),
    ...(cloned.visualSpec ? { visualSpec: cloneJsonSafe(cloned.visualSpec) } : {}),
    audioStudio: nextAudioStudio,
    coverConfig: nextCoverConfig,
    resetBaselineSnapshot: null,
    timestamps: {
      createdAt: now,
      updatedAt: now,
      lastSavedAt: now,
    },
    sourcePersistence: undefined,
  })!;
}

export function resetEpisodeToBaselineSnapshot(
  episode: KiboverseEpisodeRecord
): KiboverseEpisodeRecord {
  const snap = episode.resetBaselineSnapshot;
  if (!snap) {
    return episode;
  }
  const cloned = cloneJsonSafe(snap);
  const now = Date.now();
  return sanitizeEpisodeRecord({
    ...episode,
    title: cloned.title,
    slug: cloned.slug,
    genre: cloned.genre,
    language: cloned.language,
    premise: cloned.premise,
    hook: cloned.hook,
    targetDurationSec: cloned.targetDurationSec,
    scriptText: cloned.scriptText,
    cast: cloned.cast,
    scenes: cloned.scenes,
    cues: cloned.cues,
    motionCues: cloned.motionCues ?? [],
    expressionCues: cloned.expressionCues ?? [],
    world: cloned.world,
    visualSpec: cloned.visualSpec ? cloneJsonSafe(cloned.visualSpec) : createDefaultVisualSpec(),
    subtitleConfig: cloned.subtitleConfig,
    coverConfig: cloned.coverConfig,
    socialCaptions: cloned.socialCaptions,
    resetBaselineSnapshot: episode.resetBaselineSnapshot,
    timestamps: {
      ...episode.timestamps,
      updatedAt: now,
    },
  })!;
}

export function exportEpisodeJsonDocument(episode: KiboverseEpisodeRecord): {
  fileName: string;
  jsonText: string;
} {
  const payload = {
    schema: 'kiboverse-episode-json-v2',
    schemaVersion: EPISODE_DATA_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    containsBinaries: false,
    note: 'Ekspor JSON terstruktur Kiboverse (data cerita, pemeran, adegan, shot, cue, audio metadata, subtitle, sampul, dan caption). Gunakan Backup ZIP untuk menyertakan file audio/gambar/GLB biner.',
    episode,
    dependencyManifest: episode.dependencyManifest,
  };
  return {
    fileName: `${slugifyEpisodeTitle(episode.slug || episode.title || episode.episodeId)}-episode.json`,
    jsonText: JSON.stringify(payload, null, 2),
  };
}

export function parseImportedEpisodeJsonText(
  rawText: string,
  existingEpisodes: KiboverseEpisodeRecord[]
):
  | {
      ok: true;
      episode: KiboverseEpisodeRecord;
      preview: EpisodeImportPreviewSummary;
    }
  | {
      ok: false;
      error: string;
    } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: 'File JSON episode kosong.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'File bukan JSON yang valid.' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Struktur file JSON episode tidak valid.' };
  }
  const obj = parsed as Record<string, unknown>;
  const rawEpisode =
    obj.schema === 'kiboverse-episode-json-v2' && obj.episode && typeof obj.episode === 'object'
      ? obj.episode
      : typeof obj.episodeId === 'string' && (Array.isArray(obj.scenes) || Array.isArray(obj.cast))
      ? obj
      : null;

  if (!rawEpisode) {
    return {
      ok: false,
      error:
        'Skema JSON episode tidak dikenali. Pastikan menggunakan ekspor JSON Episode Kiboverse (.json).',
    };
  }

  const sanitized = sanitizeEpisodeRecord(rawEpisode);
  if (!sanitized) {
    return { ok: false, error: 'Data episode di dalam JSON rusak atau tidak lengkap.' };
  }

  const existing = existingEpisodes.find((e) => e.episodeId === sanitized.episodeId) ?? null;
  const shotCount = sanitized.scenes.reduce((sum, s) => sum + s.shots.length, 0);

  return {
    ok: true,
    episode: sanitized,
    preview: {
      schemaVersion: sanitized.schemaVersion,
      episodeId: sanitized.episodeId,
      title: sanitized.title,
      slug: sanitized.slug,
      genre: sanitized.genre,
      sceneCount: sanitized.scenes.length,
      shotCount,
      castCount: sanitized.cast.length,
      cueCount: sanitized.cues.length,
      durationSec: sanitized.durationSec,
      containsBinaries: false,
      conflictWithExisting: Boolean(existing),
      existingEpisodeTitle: existing?.title ?? null,
    },
  };
}

// ---------- IndexedDB & Light LocalStorage Persistence ----------

export function saveEpisodeIndexLocalSync(
  episodes: KiboverseEpisodeRecord[],
  activeEpisodeId: string | null
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const summaries = episodes.map(episodeToSummary);
    window.localStorage.setItem(EPISODES_INDEX_LOCAL_KEY, JSON.stringify(summaries));
    if (activeEpisodeId) {
      window.localStorage.setItem(EPISODE_ACTIVE_ID_LOCAL_KEY, activeEpisodeId);
    } else {
      window.localStorage.removeItem(EPISODE_ACTIVE_ID_LOCAL_KEY);
    }
  } catch {
    // ignore storage quota errors; IndexedDB holds authoritative state
  }
}

export function loadActiveEpisodeIdLocalSync(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const v = window.localStorage.getItem(EPISODE_ACTIVE_ID_LOCAL_KEY);
    return v && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

export function loadLocalEpisodeTombstonesSync(): Map<string, EpisodeTombstoneRecord> {
  const out = new Map<string, EpisodeTombstoneRecord>();
  try {
    if (typeof window === 'undefined' || !window.localStorage) return out;
    const raw = window.localStorage.getItem(EPISODE_TOMBSTONES_LOCAL_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const row of parsed) {
        if (row && typeof row === 'object' && typeof row.episodeId === 'string') {
          out.set(row.episodeId, {
            episodeId: row.episodeId,
            deletedAt: typeof row.deletedAt === 'number' ? row.deletedAt : Date.now(),
            ...(typeof row.title === 'string' ? { title: row.title } : {}),
          });
        }
      }
    }
  } catch {
    // ignore corrupt tombstone cache
  }
  return out;
}

function saveLocalEpisodeTombstonesSync(map: Map<string, EpisodeTombstoneRecord>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      EPISODE_TOMBSTONES_LOCAL_KEY,
      JSON.stringify(Array.from(map.values()))
    );
  } catch {
    // ignore quota errors
  }
}

export async function listEpisodeTombstonesFromIdb(): Promise<Map<string, EpisodeTombstoneRecord>> {
  const merged = loadLocalEpisodeTombstonesSync();
  try {
    const db = await getSharedHairDb();
    const rows = await new Promise<EpisodeTombstoneRecord[]>((resolve) => {
      const tx = db.transaction(EPISODE_TOMBSTONES_STORE_NAME, 'readonly');
      const req = tx.objectStore(EPISODE_TOMBSTONES_STORE_NAME).getAll();
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? (req.result as EpisodeTombstoneRecord[]) : []);
      req.onerror = () => resolve([]);
    });
    for (const r of rows) {
      if (r && typeof r.episodeId === 'string') {
        merged.set(r.episodeId, r);
      }
    }
    saveLocalEpisodeTombstonesSync(merged);
  } catch {
    // fallback already populated
  }
  return merged;
}

export async function recordEpisodeTombstone(episodeId: string, title?: string): Promise<void> {
  const record: EpisodeTombstoneRecord = {
    episodeId,
    deletedAt: Date.now(),
    ...(title ? { title } : {}),
  };
  const map = loadLocalEpisodeTombstonesSync();
  map.set(episodeId, record);
  saveLocalEpisodeTombstonesSync(map);

  try {
    const db = await getSharedHairDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(EPISODE_TOMBSTONES_STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal mencatat tombstone episode.'));
      tx.objectStore(EPISODE_TOMBSTONES_STORE_NAME).put(record);
    });
  } catch {
    // localStorage cache keeps tombstone
  }
}

export async function removeEpisodeTombstone(episodeId: string): Promise<void> {
  const map = loadLocalEpisodeTombstonesSync();
  map.delete(episodeId);
  saveLocalEpisodeTombstonesSync(map);

  try {
    const db = await getSharedHairDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(EPISODE_TOMBSTONES_STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.objectStore(EPISODE_TOMBSTONES_STORE_NAME).delete(episodeId);
    });
  } catch {
    // ignore
  }
}

export async function listEpisodesFromIdb(): Promise<KiboverseEpisodeRecord[]> {
  try {
    const db = await getSharedHairDb();
    const tombstones = await listEpisodeTombstonesFromIdb();
    const rows = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction(EPISODES_STORE_NAME, 'readonly');
      const req = tx.objectStore(EPISODES_STORE_NAME).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error ?? new Error('Gagal membaca daftar episode.'));
    });

    const episodes: KiboverseEpisodeRecord[] = [];
    for (const raw of rows) {
      const ep = sanitizeEpisodeRecord(raw);
      if (ep && !tombstones.has(ep.episodeId)) {
        episodes.push(ep);
      }
    }
    episodes.sort((a, b) => b.timestamps.updatedAt - a.timestamps.updatedAt);
    return episodes;
  } catch {
    return [];
  }
}

export async function saveEpisodeToIdb(episode: KiboverseEpisodeRecord): Promise<void> {
  const db = await getSharedHairDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(EPISODES_STORE_NAME, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Penyimpanan episode ke IndexedDB dibatalkan.'));
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan episode ke IndexedDB.'));
    tx.objectStore(EPISODES_STORE_NAME).put(episode);
  });
}

export function flushEpisodeToIdbSync(episode: KiboverseEpisodeRecord): void {
  const db = getCachedHairDbSync();
  if (!db) return;
  try {
    const tx = db.transaction(EPISODES_STORE_NAME, 'readwrite');
    tx.objectStore(EPISODES_STORE_NAME).put(episode);
  } catch {
    // ignore sync flush error on unload
  }
}

export async function deleteEpisodeFromIdb(episodeId: string): Promise<void> {
  try {
    const db = await getSharedHairDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(EPISODES_STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menghapus episode dari IndexedDB.'));
      tx.objectStore(EPISODES_STORE_NAME).delete(episodeId);
    });
  } catch {
    // ignore
  }
}

// ---------- Episode Media Binary Storage (Audio + Cover Images) ----------

export async function saveEpisodeMediaBinary(
  record: StoredEpisodeMediaBinary
): Promise<void> {
  const db = await getSharedHairDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(EPISODE_MEDIA_STORE_NAME, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Penyimpanan media biner dibatalkan.'));
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan media biner episode.'));
    tx.objectStore(EPISODE_MEDIA_STORE_NAME).put(record);
  });
}

export async function getEpisodeMediaBinary(
  mediaId: string
): Promise<StoredEpisodeMediaBinary | null> {
  try {
    const db = await getSharedHairDb();
    return await new Promise<StoredEpisodeMediaBinary | null>((resolve) => {
      const tx = db.transaction(EPISODE_MEDIA_STORE_NAME, 'readonly');
      const req = tx.objectStore(EPISODE_MEDIA_STORE_NAME).get(mediaId);
      req.onsuccess = () => {
        const res = req.result as StoredEpisodeMediaBinary | undefined;
        resolve(res && res.buffer ? res : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function deleteEpisodeMediaBinary(mediaId: string): Promise<void> {
  try {
    const db = await getSharedHairDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(EPISODE_MEDIA_STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.objectStore(EPISODE_MEDIA_STORE_NAME).delete(mediaId);
    });
  } catch {
    // ignore
  }
}

export function collectMediaIdsUsedInEpisode(episode: KiboverseEpisodeRecord): Set<string> {
  const ids = new Set<string>(Object.keys(episode.audioStudio.mediaAssets));
  if (episode.audioStudio.singleVo.mediaId) ids.add(episode.audioStudio.singleVo.mediaId);
  for (const sp of episode.audioStudio.speakers) {
    if (sp.mediaId) ids.add(sp.mediaId);
  }
  for (const mediaId of Object.values(episode.audioStudio.cueVoMap)) {
    if (mediaId) ids.add(mediaId);
  }
  for (const track of episode.audioStudio.bgmTracks) {
    if (track.mediaId) ids.add(track.mediaId);
  }
  for (const cue of episode.audioStudio.sfxCues) {
    if (cue.mediaId) ids.add(cue.mediaId);
  }
  for (const covId of collectEpisodeCoverMediaIds(episode.coverConfig)) {
    ids.add(covId);
  }
  for (const ar of episode.world?.assetRefs ?? []) {
    if (ar.mediaId) ids.add(ar.mediaId);
  }
  for (const def of episode.world?.propDefinitions ?? []) {
    if (def.assetRef?.mediaId) ids.add(def.assetRef.mediaId);
  }
  return ids;
}

export async function deleteUnusedEpisodeMediaBinaries(
  candidateMediaIds: Iterable<string>,
  remainingEpisodes: KiboverseEpisodeRecord[]
): Promise<void> {
  const stillReferenced = new Set<string>();
  for (const ep of remainingEpisodes) {
    for (const id of collectMediaIdsUsedInEpisode(ep)) {
      stillReferenced.add(id);
    }
  }
  for (const mediaId of candidateMediaIds) {
    if (!stillReferenced.has(mediaId)) {
      await deleteEpisodeMediaBinary(mediaId);
    }
  }
}

export async function cloneEpisodeMediaBinariesForDuplicate(
  source: KiboverseEpisodeRecord,
  newEpisodeId: string
): Promise<Map<string, string>> {
  const remap = new Map<string, string>();
  const usedIds = collectMediaIdsUsedInEpisode(source);
  for (const oldMediaId of usedIds) {
    const bin = await getEpisodeMediaBinary(oldMediaId);
    if (!bin) continue;
    const nextMediaId = generateUniqueEntityId('media');
    remap.set(oldMediaId, nextMediaId);
    await saveEpisodeMediaBinary({
      ...bin,
      mediaId: nextMediaId,
      episodeId: newEpisodeId,
      buffer: bin.buffer.slice(0),
      createdAt: Date.now(),
    });
  }
  return remap;
}

// ---------- Server Source Persistence Integration (Honest Status) ----------

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function saveEpisodeToServerSource(
  episode: KiboverseEpisodeRecord,
  options?: { includeMediaBinaries?: boolean }
): Promise<{
  ok: boolean;
  persistedToSource: boolean;
  verified: boolean;
  filePersistenceSupported: boolean;
  error?: string;
}> {
  if (typeof fetch === 'undefined') {
    return {
      ok: true,
      persistedToSource: false,
      verified: false,
      filePersistenceSupported: false,
    };
  }

  try {
    const mediaUploads: Array<{
      mediaId: string;
      role: string;
      fileName: string;
      mimeType: string;
      sha256: string;
      dataBase64: string;
    }> = [];

    if (options?.includeMediaBinaries !== false) {
      const usedIds = collectMediaIdsUsedInEpisode(episode);
      for (const mid of usedIds) {
        const bin = await getEpisodeMediaBinary(mid);
        if (bin && bin.buffer.byteLength <= 24 * 1024 * 1024) {
          mediaUploads.push({
            mediaId: bin.mediaId,
            role: bin.role,
            fileName: bin.fileName,
            mimeType: bin.mimeType,
            sha256: bin.sha256,
            dataBase64: arrayBufferToBase64(bin.buffer),
          });
        }
      }
    }

    const res = await fetch('/api/episodes/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        episode,
        mediaBinaries: mediaUploads,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      persistedToSource?: boolean;
      verified?: boolean;
      filePersistenceSupported?: boolean;
      error?: string;
    };
    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        persistedToSource: false,
        verified: false,
        filePersistenceSupported: Boolean(data.filePersistenceSupported),
        error: data.error || `Server error (${res.status})`,
      };
    }
    return {
      ok: true,
      persistedToSource: Boolean(data.persistedToSource),
      verified: Boolean(data.verified),
      filePersistenceSupported: Boolean(data.filePersistenceSupported),
    };
  } catch (err) {
    return {
      ok: false,
      persistedToSource: false,
      verified: false,
      filePersistenceSupported: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi server source.',
    };
  }
}

export async function listEpisodesFromServerSource(): Promise<{
  ok: boolean;
  filePersistenceSupported: boolean;
  episodes: KiboverseEpisodeRecord[];
  tombstones: string[];
}> {
  if (typeof fetch === 'undefined') {
    return { ok: false, filePersistenceSupported: false, episodes: [], tombstones: [] };
  }
  try {
    const res = await fetch('/api/episodes/list', { cache: 'no-store' });
    if (!res.ok) {
      return { ok: false, filePersistenceSupported: false, episodes: [], tombstones: [] };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      filePersistenceSupported?: boolean;
      episodes?: unknown[];
      tombstones?: string[];
    };
    const parsed: KiboverseEpisodeRecord[] = [];
    if (Array.isArray(data.episodes)) {
      for (const raw of data.episodes) {
        const clean = sanitizeEpisodeRecord(raw);
        if (clean) parsed.push(clean);
      }
    }
    return {
      ok: Boolean(data.ok),
      filePersistenceSupported: Boolean(data.filePersistenceSupported),
      episodes: parsed,
      tombstones: Array.isArray(data.tombstones) ? data.tombstones : [],
    };
  } catch {
    return { ok: false, filePersistenceSupported: false, episodes: [], tombstones: [] };
  }
}

export async function deleteEpisodeOnServerSource(
  episodeId: string
): Promise<{ ok: boolean; persistedToSource: boolean; error?: string }> {
  if (typeof fetch === 'undefined') {
    return { ok: true, persistedToSource: false };
  }
  try {
    const res = await fetch(`/api/episodes/${encodeURIComponent(episodeId)}`, {
      method: 'DELETE',
    });
    const data = (await res.json()) as {
      ok?: boolean;
      persistedToSource?: boolean;
      error?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok !== false),
      persistedToSource: Boolean(data.persistedToSource),
      error: data.error,
    };
  } catch (err) {
    return {
      ok: false,
      persistedToSource: false,
      error: err instanceof Error ? err.message : 'Gagal menghapus episode di server source.',
    };
  }
}
