import * as mp4Muxer from 'mp4-muxer';
import type { KiboverseEpisodeRecord } from '../types/productionLayout';
import {
  MASTER_SAMPLE_RATE,
  buildEpisodeAudioSchedule,
  encodeStereoWavPcm16,
  renderEpisodeMasterAudio48kStereo,
  type LayerVerificationReport,
  type OfflineMasterAudioResult,
} from './audioStudioEngine';
import {
  MASTER_EXPORT_HEIGHT,
  MASTER_EXPORT_WIDTH,
  createMp4ExportStageSession,
  type ProductionAssetResolvers,
} from './productionStageEngine';
import {
  compositeExportFrame2D,
  ensureLocalExportFontsLoaded,
  sampleCompositeFrameLuma,
  type Mp4FrameOverlayOptions,
} from './mp4FrameCompositor';
import { flattenEpisodeShots } from './motionEngine';
import { resolveMotionId } from './motionLibrary';

export const EXPORT_TARGET_FPS = 30;
export const EXPORT_MAX_DURATION_SEC = 90;
export const EXPORT_DEFAULT_BITRATE_MBPS = 16;

export type Mp4EncoderPath = 'server_ffmpeg' | 'browser_webcodecs';

export type Mp4ExportStage =
  | 'idle'
  | 'preparing'
  | 'mixing_audio'
  | 'rendering_frames'
  | 'finalizing'
  | 'verifying'
  | 'completed'
  | 'cancelled'
  | 'error';

export interface Mp4ParsedTrackInfo {
  handlerType: 'vide' | 'soun' | string;
  codecTag: string;
  width?: number;
  height?: number;
  sampleRate?: number;
  channels?: number;
  sampleCount: number;
  durationSec: number;
}

export interface Mp4ContainerInspection {
  validMp4: boolean;
  majorBrand: string;
  compatibleBrands: string[];
  hasFtyp: boolean;
  hasMoov: boolean;
  hasMdat: boolean;
  fastStart: boolean;
  durationSec: number;
  videoTrack: Mp4ParsedTrackInfo | null;
  audioTrack: Mp4ParsedTrackInfo | null;
  errors: string[];
}

export interface Mp4ExportCapabilities {
  probedAt: number;
  serverFfmpegAvailable: boolean;
  serverFfprobeAvailable: boolean;
  serverHasLibx264: boolean;
  serverHasAac: boolean;
  serverVersion: string | null;
  serverFreeDiskBytes: number | null;
  serverActiveJobs: number;
  serverMaxConcurrentJobs: number;
  serverError: string | null;
  browserWebCodecsAvailable: boolean;
  browserVideoCodec: string | null;
  browserAudioCodec: string | null;
  browserWebCodecsReason: string | null;
  webgl2Available: boolean;
  isSoftwareGl: boolean;
  fontsReady: {
    poppins800Ready: boolean;
    mono600Ready: boolean;
    frauncesReady: boolean;
  };
  recommendedEncoderPath: Mp4EncoderPath | null;
}

export interface Mp4PreflightIssue {
  id: string;
  severity: 'blocker' | 'warning';
  category: 'episode' | 'cast' | 'world' | 'motion' | 'camera' | 'audio' | 'system';
  message: string;
  fixTarget?: {
    tab: 'pemutar' | 'storyboard' | 'karakter' | 'sampul';
    label: string;
  };
}

export interface Mp4ExportPreflightReport {
  canStartExport: boolean;
  statusLabel: 'Siap Export MP4' | 'Perlu Konfirmasi' | 'Belum siap';
  episodeTitle: string;
  slug: string;
  outputFileName: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  quantizedDurationSec: number;
  totalFrames: number;
  estimatedSizeBytes: number;
  qualityPresetLabel: string;
  actualQualityNote: string;
  requiresSilentConfirmation: boolean;
  requiresHardwareFallbackConfirmation: boolean;
  activeAudioLayers: {
    vo: string;
    bgm: string;
    sfx: string;
  };
  subtitleSummary: string;
  watermarkActive: boolean;
  issues: Mp4PreflightIssue[];
}

export interface Mp4ExportProgressSnapshot {
  stage: Mp4ExportStage;
  stageLabel: string;
  detailText: string;
  progressPercent: number;
  currentFrame: number;
  totalFrames: number;
  actualFps: number;
  elapsedSec: number;
  etaSec: number | null;
  assetsLoaded: number;
  assetsTotal: number;
  audioStatusText: string;
  tabWasHidden: boolean;
}

export interface Mp4VerifiedLayerSummary {
  vo: LayerVerificationReport;
  bgm: LayerVerificationReport;
  sfx: LayerVerificationReport;
  decodedLayerEnergy?: {
    vo: { peakDbfs: number; rmsDbfs: number };
    bgm: { peakDbfs: number; rmsDbfs: number };
    sfx: { peakDbfs: number; rmsDbfs: number };
  };
}

export interface Mp4ExportVerificationResult {
  encoderPath: Mp4EncoderPath;
  fileName: string;
  fileSizeBytes: number;
  mimeType: 'video/mp4';
  previewUrl: string;
  downloadUrl: string;
  blob: Blob | null;
  serverJobId: string | null;
  containerFormat: string;
  fastStart: boolean;
  videoCodec: string;
  audioCodec: string;
  width: number;
  height: number;
  pixFmt: string;
  fps: number;
  frameCount: number;
  durationSec: number;
  durationDeltaMs: number;
  videoBitrateKbps: number;
  audioBitrateKbps: number;
  audioSampleRate: number;
  audioChannels: number;
  audioPeakDbfs: number;
  audioRmsDbfs: number;
  audioClippedSamples: number;
  isSilentConfirmed: boolean;
  frameChecks: Array<{
    label: string;
    timeSec: number;
    meanLuma: number;
    nonBlack: boolean;
  }>;
  layers: Mp4VerifiedLayerSummary;
  warnings: string[];
}

export interface StartMp4ExportParams {
  episode: KiboverseEpisodeRecord;
  resolvers: ProductionAssetResolvers;
  encoderPath: Mp4EncoderPath;
  bitrateMbps: number;
  overlayOptions: Mp4FrameOverlayOptions;
  confirmSilentExport: boolean;
  confirmHardwareFallback: boolean;
  signal: AbortSignal;
  onProgress: (snap: Mp4ExportProgressSnapshot) => void;
}

export function sanitizeEpisodeExportSlug(title: string | undefined, fallbackId?: string): string {
  const base = (title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  if (base.length >= 2) return base;
  const fb = (fallbackId || 'kiboverse-episode')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return fb || 'kiboverse-episode';
}

export function formatBytesReadable(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function estimateMp4SizeBytes(durationSec: number, bitrateMbps: number): number {
  const d = Math.max(0.1, durationSec);
  const videoBps = Math.max(4, Math.min(22, bitrateMbps)) * 1_000_000;
  const audioBps = 192_000;
  return Math.round(((videoBps + audioBps) / 8) * d * 1.03);
}

// =============================================================================
// REAL ISO-BMFF (.MP4) BOX PARSER (VALIDATES CONTAINER, TRACKS, TIMESCALE, CODECS)
// =============================================================================

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function readU16BE(bytes: Uint8Array, off: number): number {
  return ((bytes[off] << 8) | bytes[off + 1]) >>> 0;
}

function readU32BE(bytes: Uint8Array, off: number): number {
  return (
    ((bytes[off] << 24) |
      (bytes[off + 1] << 16) |
      (bytes[off + 2] << 8) |
      bytes[off + 3]) >>>
    0
  );
}

function readU64BE(bytes: Uint8Array, off: number): number {
  const hi = readU32BE(bytes, off);
  const lo = readU32BE(bytes, off + 4);
  return hi * 4294967296 + lo;
}

interface BoxSpan {
  type: string;
  start: number;
  headerSize: number;
  end: number;
}

function iterateBoxes(bytes: Uint8Array, start: number, end: number): BoxSpan[] {
  const boxes: BoxSpan[] = [];
  let cursor = start;
  const limit = Math.min(bytes.length, end);
  while (cursor + 8 <= limit) {
    let size = readU32BE(bytes, cursor);
    const type = readAscii(bytes, cursor + 4, 4);
    let headerSize = 8;
    if (size === 1) {
      if (cursor + 16 > limit) break;
      size = readU64BE(bytes, cursor + 8);
      headerSize = 16;
    } else if (size === 0) {
      size = limit - cursor;
    }
    if (!Number.isFinite(size) || size < headerSize || cursor + size > limit) {
      break;
    }
    boxes.push({
      type,
      start: cursor,
      headerSize,
      end: cursor + size,
    });
    cursor += size;
  }
  return boxes;
}

function findFirstBox(
  bytes: Uint8Array,
  start: number,
  end: number,
  type: string
): BoxSpan | null {
  for (const b of iterateBoxes(bytes, start, end)) {
    if (b.type === type) return b;
  }
  return null;
}

export function inspectMp4ContainerBytes(bytes: Uint8Array): Mp4ContainerInspection {
  const errors: string[] = [];
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 64) {
    return {
      validMp4: false,
      majorBrand: '',
      compatibleBrands: [],
      hasFtyp: false,
      hasMoov: false,
      hasMdat: false,
      fastStart: false,
      durationSec: 0,
      videoTrack: null,
      audioTrack: null,
      errors: ['Buffer MP4 kosong atau terlalu pendek.'],
    };
  }

  const topBoxes = iterateBoxes(bytes, 0, bytes.byteLength);
  const ftyp = topBoxes.find((b) => b.type === 'ftyp') ?? null;
  const moov = topBoxes.find((b) => b.type === 'moov') ?? null;
  const mdat = topBoxes.find((b) => b.type === 'mdat') ?? null;

  let majorBrand = '';
  const compatibleBrands: string[] = [];
  if (ftyp && ftyp.end - ftyp.start - ftyp.headerSize >= 8) {
    const bodyStart = ftyp.start + ftyp.headerSize;
    majorBrand = readAscii(bytes, bodyStart, 4);
    for (let pos = bodyStart + 8; pos + 4 <= ftyp.end; pos += 4) {
      compatibleBrands.push(readAscii(bytes, pos, 4));
    }
  } else {
    errors.push('Box ftyp MP4 tidak ditemukan (bukan file ISO-BMFF/MP4 valid).');
  }

  let mvhdDurationSec = 0;
  let videoTrack: Mp4ParsedTrackInfo | null = null;
  let audioTrack: Mp4ParsedTrackInfo | null = null;

  if (!moov) {
    errors.push('Box moov MP4 tidak ditemukan (file terpotong atau rusak).');
  } else {
    const moovChildren = iterateBoxes(bytes, moov.start + moov.headerSize, moov.end);
    const mvhd = moovChildren.find((b) => b.type === 'mvhd');
    if (mvhd) {
      const mBody = mvhd.start + mvhd.headerSize;
      const version = bytes[mBody] ?? 0;
      if (version === 1 && mBody + 32 <= mvhd.end) {
        const timescale = readU32BE(bytes, mBody + 20);
        const dur = readU64BE(bytes, mBody + 24);
        if (timescale > 0) mvhdDurationSec = dur / timescale;
      } else if (mBody + 20 <= mvhd.end) {
        const timescale = readU32BE(bytes, mBody + 12);
        const dur = readU32BE(bytes, mBody + 16);
        if (timescale > 0) mvhdDurationSec = dur / timescale;
      }
    }

    for (const trak of moovChildren.filter((b) => b.type === 'trak')) {
      const mdia = findFirstBox(bytes, trak.start + trak.headerSize, trak.end, 'mdia');
      if (!mdia) continue;
      const mdhd = findFirstBox(bytes, mdia.start + mdia.headerSize, mdia.end, 'mdhd');
      const hdlr = findFirstBox(bytes, mdia.start + mdia.headerSize, mdia.end, 'hdlr');
      const minf = findFirstBox(bytes, mdia.start + mdia.headerSize, mdia.end, 'minf');

      let timescale = 0;
      let trackDuration = 0;
      if (mdhd) {
        const b = mdhd.start + mdhd.headerSize;
        const ver = bytes[b] ?? 0;
        if (ver === 1 && b + 32 <= mdhd.end) {
          timescale = readU32BE(bytes, b + 20);
          trackDuration = readU64BE(bytes, b + 24);
        } else if (b + 20 <= mdhd.end) {
          timescale = readU32BE(bytes, b + 12);
          trackDuration = readU32BE(bytes, b + 16);
        }
      }

      let handlerType = '';
      if (hdlr && hdlr.start + hdlr.headerSize + 12 <= hdlr.end) {
        handlerType = readAscii(bytes, hdlr.start + hdlr.headerSize + 8, 4);
      }

      let codecTag = '';
      let width: number | undefined;
      let height: number | undefined;
      let sampleRate: number | undefined;
      let channels: number | undefined;
      let sampleCount = 0;

      if (minf) {
        const stbl = findFirstBox(bytes, minf.start + minf.headerSize, minf.end, 'stbl');
        if (stbl) {
          const stsd = findFirstBox(bytes, stbl.start + stbl.headerSize, stbl.end, 'stsd');
          if (stsd && stsd.start + stsd.headerSize + 16 <= stsd.end) {
            const entryStart = stsd.start + stsd.headerSize + 8;
            const entrySize = readU32BE(bytes, entryStart);
            codecTag = readAscii(bytes, entryStart + 4, 4);
            if (handlerType === 'vide' && entrySize >= 40 && entryStart + 40 <= stsd.end) {
              width = readU16BE(bytes, entryStart + 32);
              height = readU16BE(bytes, entryStart + 34);
            } else if (handlerType === 'soun' && entrySize >= 36 && entryStart + 36 <= stsd.end) {
              channels = readU16BE(bytes, entryStart + 24);
              const srFixed = readU32BE(bytes, entryStart + 32);
              sampleRate = Math.round(srFixed / 65536);
            }
          }

          const stts = findFirstBox(bytes, stbl.start + stbl.headerSize, stbl.end, 'stts');
          if (stts && stts.start + stts.headerSize + 8 <= stts.end) {
            const sBody = stts.start + stts.headerSize;
            const entryCount = readU32BE(bytes, sBody + 4);
            let p = sBody + 8;
            for (let i = 0; i < entryCount && p + 8 <= stts.end; i += 1) {
              sampleCount += readU32BE(bytes, p);
              p += 8;
            }
          }
        }
      }

      const durSec = timescale > 0 ? trackDuration / timescale : mvhdDurationSec;
      const info: Mp4ParsedTrackInfo = {
        handlerType,
        codecTag,
        width,
        height,
        sampleRate,
        channels,
        sampleCount,
        durationSec: Number(durSec.toFixed(4)),
      };
      if (handlerType === 'vide' && !videoTrack) {
        videoTrack = info;
      } else if (handlerType === 'soun' && !audioTrack) {
        audioTrack = info;
      }
    }
  }

  if (!mdat) {
    errors.push('Box mdat media data MP4 tidak ditemukan.');
  }
  if (!videoTrack) {
    errors.push('Track video H.264 tidak ditemukan dalam container MP4.');
  } else if (!videoTrack.codecTag.startsWith('avc')) {
    errors.push(`Codec video MP4 harus H.264 (avc1/avc3), aktual: ${videoTrack.codecTag || 'kosong'}.`);
  }
  if (!audioTrack) {
    errors.push('Track audio AAC tidak ditemukan dalam container MP4.');
  } else if (audioTrack.codecTag !== 'mp4a') {
    errors.push(`Codec audio MP4 harus AAC (mp4a), aktual: ${audioTrack.codecTag || 'kosong'}.`);
  }

  return {
    validMp4: errors.length === 0 && Boolean(ftyp && moov && mdat && videoTrack && audioTrack),
    majorBrand,
    compatibleBrands,
    hasFtyp: Boolean(ftyp),
    hasMoov: Boolean(moov),
    hasMdat: Boolean(mdat),
    fastStart: Boolean(moov && mdat && moov.start < mdat.start),
    durationSec: Number((mvhdDurationSec || videoTrack?.durationSec || 0).toFixed(4)),
    videoTrack,
    audioTrack,
    errors,
  };
}

// =============================================================================
// REAL CAPABILITY PROBER (SERVER FFMPEG + BROWSER WEBCODECS + GPU/FONTS)
// =============================================================================

export async function probeMp4ExportCapabilities(): Promise<Mp4ExportCapabilities> {
  const fontsReady = await ensureLocalExportFontsLoaded(6000);

  // 1. Check WebGL2 & Software GL
  let webgl2Available = false;
  let isSoftwareGl = false;
  if (typeof document !== 'undefined') {
    try {
      const probeCanvas = document.createElement('canvas');
      const gl2 = probeCanvas.getContext('webgl2');
      webgl2Available = Boolean(gl2);
      if (gl2) {
        const dbg = gl2.getExtension('WEBGL_debug_renderer_info');
        const rendererStr = dbg
          ? String(gl2.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
          : String(gl2.getParameter(gl2.RENDERER) || '');
        isSoftwareGl = /swiftshader|llvmpipe|softpipe|software rasterizer|mesa offscreen/i.test(
          rendererStr
        );
      }
      probeCanvas.width = 1;
      probeCanvas.height = 1;
    } catch {
      webgl2Available = false;
    }
  }

  // 2. Check Server FFmpeg + FFprobe endpoint
  let serverFfmpegAvailable = false;
  let serverFfprobeAvailable = false;
  let serverHasLibx264 = false;
  let serverHasAac = false;
  let serverVersion: string | null = null;
  let serverFreeDiskBytes: number | null = null;
  let serverActiveJobs = 0;
  let serverMaxConcurrentJobs = 2;
  let serverError: string | null = null;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const resp = await fetch('/api/export-mp4/capabilities', {
      signal: controller.signal,
      cache: 'no-store',
    });
    window.clearTimeout(timer);
    if (resp.ok) {
      const data = (await resp.json()) as {
        ok?: boolean;
        ffmpegAvailable?: boolean;
        ffprobeAvailable?: boolean;
        hasLibx264?: boolean;
        hasAac?: boolean;
        ffmpegVersion?: string | null;
        freeDiskBytes?: number | null;
        activeJobs?: number;
        maxConcurrentJobs?: number;
        error?: string | null;
      };
      serverFfmpegAvailable = Boolean(data.ffmpegAvailable);
      serverFfprobeAvailable = Boolean(data.ffprobeAvailable);
      serverHasLibx264 = Boolean(data.hasLibx264);
      serverHasAac = Boolean(data.hasAac);
      serverVersion = data.ffmpegVersion ?? null;
      serverFreeDiskBytes = typeof data.freeDiskBytes === 'number' ? data.freeDiskBytes : null;
      serverActiveJobs = Number(data.activeJobs ?? 0);
      serverMaxConcurrentJobs = Number(data.maxConcurrentJobs ?? 2);
      serverError = data.error ?? null;
    } else {
      serverError = `Endpoint server mengembalikan HTTP ${resp.status}.`;
    }
  } catch (err) {
    serverError =
      err instanceof Error
        ? `Server encoder tidak terjangkau: ${err.message}`
        : 'Server encoder tidak terjangkau.';
  }

  // 3. Check Browser WebCodecs (real H.264 1080x1920 + AAC 48kHz stereo + mp4-muxer test)
  let browserWebCodecsAvailable = false;
  let browserVideoCodec: string | null = null;
  let browserAudioCodec: string | null = null;
  let browserWebCodecsReason: string | null = null;

  if (
    typeof VideoEncoder === 'function' &&
    typeof AudioEncoder === 'function' &&
    typeof VideoFrame === 'function' &&
    typeof AudioData === 'function'
  ) {
    const h264Candidates = ['avc1.64002a', 'avc1.4d002a', 'avc1.420028', 'avc1.42E028'];
    for (const codec of h264Candidates) {
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec,
          width: MASTER_EXPORT_WIDTH,
          height: MASTER_EXPORT_HEIGHT,
          bitrate: EXPORT_DEFAULT_BITRATE_MBPS * 1_000_000,
          framerate: EXPORT_TARGET_FPS,
          avc: { format: 'avc' },
        });
        if (res.supported) {
          browserVideoCodec = codec;
          break;
        }
      } catch {
        // try next H.264 level/profile
      }
    }

    try {
      const aacRes = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        numberOfChannels: 2,
        sampleRate: MASTER_SAMPLE_RATE,
        bitrate: 192_000,
      });
      if (aacRes.supported) {
        browserAudioCodec = 'mp4a.40.2';
      }
    } catch {
      browserAudioCodec = null;
    }

    if (browserVideoCodec && browserAudioCodec && typeof mp4Muxer.Muxer === 'function') {
      browserWebCodecsAvailable = true;
    } else if (!browserVideoCodec && !browserAudioCodec) {
      browserWebCodecsReason = 'Browser tidak mendukung VideoEncoder H.264 (1080×1920) maupun AudioEncoder AAC.';
    } else if (!browserVideoCodec) {
      browserWebCodecsReason = 'Browser tidak mendukung encoding H.264 1080×1920 via WebCodecs.';
    } else {
      browserWebCodecsReason = 'Browser tidak mendukung encoding AudioEncoder AAC 48 kHz stereo.';
    }
  } else {
    browserWebCodecsReason = 'WebCodecs VideoEncoder/AudioEncoder tidak tersedia di browser ini.';
  }

  const serverReady =
    serverFfmpegAvailable && serverFfprobeAvailable && serverHasLibx264 && serverHasAac;
  const recommendedEncoderPath: Mp4EncoderPath | null = serverReady
    ? 'server_ffmpeg'
    : browserWebCodecsAvailable
    ? 'browser_webcodecs'
    : null;

  return {
    probedAt: Date.now(),
    serverFfmpegAvailable: serverReady,
    serverFfprobeAvailable,
    serverHasLibx264,
    serverHasAac,
    serverVersion,
    serverFreeDiskBytes,
    serverActiveJobs,
    serverMaxConcurrentJobs,
    serverError,
    browserWebCodecsAvailable,
    browserVideoCodec,
    browserAudioCodec,
    browserWebCodecsReason,
    webgl2Available,
    isSoftwareGl,
    fontsReady,
    recommendedEncoderPath,
  };
}

// =============================================================================
// PREFLIGHT CHECKS (BLOCKERS, ACTIONABLE FIX TARGETS, CONFIRMATIONS)
// =============================================================================

export function runMp4ExportPreflight(
  episode: KiboverseEpisodeRecord | null,
  capabilities: Mp4ExportCapabilities | null,
  options?: {
    bitrateMbps?: number;
    confirmSilentExport?: boolean;
    confirmHardwareFallback?: boolean;
    includeWatermark?: boolean;
    includeStoryTitleOverlay?: boolean;
  }
): Mp4ExportPreflightReport {
  const issues: Mp4PreflightIssue[] = [];
  const bitrateMbps = options?.bitrateMbps ?? EXPORT_DEFAULT_BITRATE_MBPS;

  if (!episode) {
    return {
      canStartExport: false,
      statusLabel: 'Belum siap',
      episodeTitle: '(Tidak ada episode aktif)',
      slug: 'episode',
      outputFileName: 'episode-1080x1920-30fps.mp4',
      width: MASTER_EXPORT_WIDTH,
      height: MASTER_EXPORT_HEIGHT,
      fps: EXPORT_TARGET_FPS,
      durationSec: 0,
      quantizedDurationSec: 0,
      totalFrames: 0,
      estimatedSizeBytes: 0,
      qualityPresetLabel: 'Kiboverse Cinematic Natural HD V1 (Scale 100%)',
      actualQualityNote: 'Episode belum dipilih.',
      requiresSilentConfirmation: false,
      requiresHardwareFallbackConfirmation: false,
      activeAudioLayers: {
        vo: 'Belum diisi',
        bgm: 'Belum diisi',
        sfx: 'Belum diisi',
      },
      subtitleSummary: 'Poppins 800 · UPPERCASE · #FFFFFF · Stroke 4px',
      watermarkActive: false,
      issues: [
        {
          id: 'no-episode',
          severity: 'blocker',
          category: 'episode',
          message: 'Belum ada episode aktif untuk dirender.',
          fixTarget: { tab: 'pemutar', label: 'Buka tab Pemutar' },
        },
      ],
    };
  }

  const durationSec = Number((episode.durationSec || 0).toFixed(3));
  const totalFrames = durationSec > 0 ? Math.max(1, Math.ceil(durationSec * EXPORT_TARGET_FPS)) : 0;
  const quantizedDurationSec = Number((totalFrames / EXPORT_TARGET_FPS).toFixed(3));
  const slug = sanitizeEpisodeExportSlug(episode.title, episode.episodeId);
  const outputFileName = `${slug}-1080x1920-30fps.mp4`;
  const flatShots = flattenEpisodeShots(episode.scenes);

  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    issues.push({
      id: 'invalid-duration',
      severity: 'blocker',
      category: 'episode',
      message: 'Durasi episode harus lebih besar dari 0 detik.',
      fixTarget: { tab: 'storyboard', label: 'Atur durasi di Storyboard' },
    });
  } else if (durationSec > EXPORT_MAX_DURATION_SEC) {
    issues.push({
      id: 'duration-too-long',
      severity: 'blocker',
      category: 'episode',
      message: `Durasi episode (${durationSec}s) melebihi batas ekspor aman (${EXPORT_MAX_DURATION_SEC}s).`,
      fixTarget: { tab: 'storyboard', label: 'Kurangi durasi Storyboard' },
    });
  }

  if (flatShots.length === 0) {
    issues.push({
      id: 'no-shots',
      severity: 'blocker',
      category: 'episode',
      message: 'Episode belum memiliki scene/shot valid (minimal 1 shot aktif; shot 0 aktor tetap valid).',
      fixTarget: { tab: 'storyboard', label: 'Tambah shot di Storyboard' },
    });
  }

  const shotsNeedingFix = flatShots.filter((fs) => fs.shot.referencesNeedFix).length;
  if (shotsNeedingFix > 0) {
    issues.push({
      id: 'shots-need-fix',
      severity: 'blocker',
      category: 'cast',
      message: `${shotsNeedingFix} shot memiliki referensi pemeran/aset yang perlu diperbaiki.`,
      fixTarget: { tab: 'storyboard', label: 'Periksa pemeran di Storyboard' },
    });
  }

  if (
    episode.dependencyManifest.unresolvedCount > 0 ||
    episode.dependencyManifest.conflictCount > 0
  ) {
    issues.push({
      id: 'cast-dependency-conflict',
      severity: 'blocker',
      category: 'cast',
      message: `Ada ${episode.dependencyManifest.unresolvedCount} pemeran belum terpetakan dan ${episode.dependencyManifest.conflictCount} konflik versi karakter.`,
      fixTarget: { tab: 'storyboard', label: 'Selesaikan di Pemeran Storyboard' },
    });
  }

  // Validate location & world prop integrity
  const locIds = new Set((episode.world?.locations ?? []).map((l) => l.locationId));
  for (const fs of flatShots) {
    if (fs.locationId && locIds.size > 0 && !locIds.has(fs.locationId)) {
      issues.push({
        id: `missing-loc-${fs.sceneId}`,
        severity: 'blocker',
        category: 'world',
        message: `Adegan "${fs.sceneTitle}" merujuk lokasi yang tidak ada di denah world.`,
        fixTarget: { tab: 'storyboard', label: 'Periksa Lokasi di Storyboard' },
      });
      break;
    }
  }

  // Validate motion IDs in shots & episode
  const invalidMotions: string[] = [];
  for (const mc of episode.motionCues ?? []) {
    if (mc.motionId && !resolveMotionId(mc.motionId, true)) {
      invalidMotions.push(mc.motionId);
    }
  }
  for (const fs of flatShots) {
    for (const mc of fs.shot.motionCues ?? []) {
      if (mc.motionId && !resolveMotionId(mc.motionId, true)) {
        invalidMotions.push(mc.motionId);
      }
    }
    for (const pl of fs.shot.castPlacements ?? []) {
      if (pl.motionId && !resolveMotionId(pl.motionId, true)) {
        invalidMotions.push(pl.motionId);
      }
    }
  }
  if (invalidMotions.length > 0) {
    issues.push({
      id: 'invalid-motions',
      severity: 'blocker',
      category: 'motion',
      message: `Ditemukan ID motion tidak valid (${Array.from(new Set(invalidMotions)).slice(0, 3).join(', ')}).`,
      fixTarget: { tab: 'storyboard', label: 'Perbaiki Motion di Storyboard' },
    });
  }

  // Camera readiness check
  const shotsWithoutCamera = flatShots.filter((fs) => !fs.shot.cameraSpec);
  if (shotsWithoutCamera.length > 0) {
    issues.push({
      id: 'missing-camera-spec',
      severity: 'warning',
      category: 'camera',
      message: `${shotsWithoutCamera.length} shot belum punya konfigurasi kamera khusus (memakai framing produksi otomatis).`,
      fixTarget: { tab: 'pemutar', label: 'Cek Editor Kamera di Pemutar' },
    });
  }

  // P3.1 Audio Preflight & Schedule Verification
  const schedule = buildEpisodeAudioSchedule(episode);
  const studio = episode.audioStudio;
  const mixer = studio.mixer;

  const hasBrokenAssetRef = schedule.missingReferences.length > 0;
  if (hasBrokenAssetRef) {
    for (const mr of schedule.missingReferences.slice(0, 3)) {
      issues.push({
        id: `audio-missing-${mr.layer}-${mr.mediaId ?? mr.label}`,
        severity: 'blocker',
        category: 'audio',
        message: `[${mr.layer.toUpperCase()}] ${mr.label}: ${mr.reason}`,
        fixTarget: { tab: 'pemutar', label: 'Perbaiki di Audio Studio (Pemutar)' },
      });
    }
  }

  // Also check explicit active audio slots with missing or decode-error metadata
  for (const [assetId, meta] of Object.entries(studio.mediaAssets)) {
    const isReferencedByVo =
      (studio.voMode === 'single' && studio.singleVo.mediaId === assetId && !studio.singleVo.muted) ||
      (studio.voMode === 'multi_voice' &&
        (studio.speakers.some((sp) => sp.mediaId === assetId && !sp.muted) ||
          Object.entries(studio.cueVoMap).some(([cid, mid]) => {
            if (mid !== assetId) return false;
            const cue = episode.cues.find((c) => c.id === cid);
            return cue ? !cue.voMuted : false;
          })));
    const isReferencedByBgm = studio.bgmTracks.some((b) => b.mediaId === assetId && !b.muted);
    const isReferencedBySfx = studio.sfxCues.some((s) => s.mediaId === assetId && !s.muted);

    if ((isReferencedByVo || isReferencedByBgm || isReferencedBySfx) && (meta.missingMedia || meta.decodeStatus === 'error')) {
      const existsAlready = issues.some((i) => i.id.includes(assetId));
      if (!existsAlready) {
        issues.push({
          id: `audio-decode-${assetId}`,
          severity: 'blocker',
          category: 'audio',
          message: `Asset audio "${meta.fileName}" hilang atau gagal didecode. Perbaiki atau nonaktifkan cue tersebut.`,
          fixTarget: { tab: 'pemutar', label: 'Perbaiki di Audio Studio' },
        });
      }
    }
  }

  const voCount = schedule.events.filter((e) => e.layer === 'vo').length;
  const bgmCount = schedule.events.filter((e) => e.layer === 'bgm').length;
  const sfxCount = schedule.events.filter((e) => e.layer === 'sfx').length;

  const isMasterMuted = Boolean(mixer.masterMuted) || (mixer.masterVolume ?? 1) <= 0;
  const hasAnySoundingEvent = !isMasterMuted && schedule.events.length > 0;
  const requiresSilentConfirmation = !hasBrokenAssetRef && !hasAnySoundingEvent;

  if (requiresSilentConfirmation && !options?.confirmSilentExport) {
    issues.push({
      id: 'silent-export-confirm',
      severity: 'warning',
      category: 'audio',
      message: isMasterMuted
        ? 'Master audio dimute/0% — konfirmasikan jika Anda memang ingin mengekspor MP4 hening (track AAC silence).'
        : 'Belum ada layer VO/BGM/SFX aktif — konfirmasikan ekspor hening atau tambahkan audio di Pemutar.',
      fixTarget: { tab: 'pemutar', label: 'Atur Audio Studio' },
    });
  }

  // System / Encoder / Hardware checks
  let requiresHardwareFallbackConfirmation = false;
  if (capabilities) {
    if (!capabilities.recommendedEncoderPath) {
      issues.push({
        id: 'no-encoder-path',
        severity: 'blocker',
        category: 'system',
        message:
          capabilities.serverError ||
          capabilities.browserWebCodecsReason ||
          'Baik encoder server (FFmpeg H.264+AAC) maupun Browser WebCodecs tidak tersedia.',
      });
    }
    if (!capabilities.webgl2Available) {
      issues.push({
        id: 'no-webgl2',
        severity: 'blocker',
        category: 'system',
        message: 'Konteks WebGL tidak tersedia di perangkat/tab ini.',
      });
    }
    if (capabilities.isSoftwareGl) {
      requiresHardwareFallbackConfirmation = true;
      if (!options?.confirmHardwareFallback) {
        issues.push({
          id: 'software-gl-fallback',
          severity: 'warning',
          category: 'system',
          message:
            'GPU menggunakan Software Renderer (shadow 1024px, tanpa MSAA) untuk menjaga stabilitas 1080×1920.',
        });
      }
    }
    if (!capabilities.fontsReady.poppins800Ready) {
      issues.push({
        id: 'font-poppins-not-ready',
        severity: 'warning',
        category: 'system',
        message: 'Font Poppins ExtraBold 800 lokal belum selesai termuat; subtitle akan menunggu font saat persiapan.',
      });
    }
    if (
      capabilities.serverFreeDiskBytes !== null &&
      capabilities.serverFreeDiskBytes < estimateMp4SizeBytes(durationSec, bitrateMbps) * 3
    ) {
      issues.push({
        id: 'low-disk',
        severity: 'blocker',
        category: 'system',
        message: 'Kapasitas disk sementara server tidak mencukupi untuk render 1080×1920.',
      });
    }
  }

  const hasBlockers = issues.some((i) => i.severity === 'blocker');
  const needsSilenceConfirm = requiresSilentConfirmation && !options?.confirmSilentExport;
  const needsHwConfirm = requiresHardwareFallbackConfirmation && !options?.confirmHardwareFallback;
  const canStartExport = !hasBlockers && !needsSilenceConfirm && !needsHwConfirm && Boolean(capabilities?.recommendedEncoderPath);

  const voLabel = mixer.voMuted
    ? 'Dimute'
    : voCount > 0
    ? `${voCount} segmen aktif`
    : 'Belum diisi';
  const bgmLabel = mixer.bgmMuted
    ? 'Dimute'
    : bgmCount > 0
    ? `${bgmCount} segmen aktif`
    : 'Belum diisi';
  const sfxLabel = mixer.sfxMuted
    ? 'Dimute'
    : sfxCount > 0
    ? `${sfxCount} cue aktif`
    : 'Belum diisi';

  const subCfg = episode.subtitleConfig;
  const subtitleSummary = `${subCfg.fontFamily} ${subCfg.fontWeight} ${
    subCfg.uppercase ? 'UPPERCASE' : 'Normal'
  } · ${subCfg.sizePercent}% · X${subCfg.positionXPercent}/Y${subCfg.positionYPercent} · ${
    subCfg.textColor
  } · Stroke ${subCfg.outlineWidthPx}px${subCfg.showNarration || subCfg.showDialogue ? '' : ' (Nonaktif)'}`;

  const actualQualityNote = capabilities?.isSoftwareGl
    ? `Software GL aktif: shadow 1024px, non-MSAA, render scale 100% (1080×1920 @ 30 FPS)`
    : `MASTER HD V1: ACES Filmic, sRGB, render scale 100%, shadow 2048px, bloom/DOF OFF (${bitrateMbps} Mbps)`;

  return {
    canStartExport,
    statusLabel: hasBlockers
      ? 'Belum siap'
      : needsSilenceConfirm || needsHwConfirm
      ? 'Perlu Konfirmasi'
      : 'Siap Export MP4',
    episodeTitle: episode.title || 'Episode Kiboverse',
    slug,
    outputFileName,
    width: MASTER_EXPORT_WIDTH,
    height: MASTER_EXPORT_HEIGHT,
    fps: EXPORT_TARGET_FPS,
    durationSec,
    quantizedDurationSec,
    totalFrames,
    estimatedSizeBytes: estimateMp4SizeBytes(durationSec, bitrateMbps),
    qualityPresetLabel:
      episode.visualSpec?.presetId === 'kiboverse_cinematic_natural_hd_v1' ||
      !episode.visualSpec?.presetId
        ? 'Kiboverse Cinematic Natural HD V1'
        : `Preset ${episode.visualSpec.presetId}`,
    actualQualityNote,
    requiresSilentConfirmation,
    requiresHardwareFallbackConfirmation,
    activeAudioLayers: {
      vo: voLabel,
      bgm: bgmLabel,
      sfx: sfxLabel,
    },
    subtitleSummary,
    watermarkActive: Boolean(
      episode.coverConfig?.showWatermark && (options?.includeWatermark ?? true)
    ),
    issues,
  };
}

// =============================================================================
// AUDIO MASTER QUANTIZER (STRETCH-FREE 1 Frame Max Trailing Silence Alignment)
// =============================================================================

export interface QuantizedAudioMasterPayload {
  masterResult: OfflineMasterAudioResult;
  leftChannel: Float32Array;
  rightChannel: Float32Array;
  wavBuffer: ArrayBuffer;
  sampleCount: number;
  quantizedDurationSec: number;
  voIntervals: Array<{ startSec: number; endSec: number }>;
  bgmIntervals: Array<{ startSec: number; endSec: number }>;
  sfxIntervals: Array<{ startSec: number; endSec: number }>;
  expectedAudioActive: boolean;
}

export async function prepareQuantizedMasterAudioForExport(
  frozenEpisode: KiboverseEpisodeRecord,
  totalFrames: number,
  confirmSilentExport: boolean
): Promise<QuantizedAudioMasterPayload> {
  const masterResult = await renderEpisodeMasterAudio48kStereo(frozenEpisode);
  const schedule = buildEpisodeAudioSchedule(frozenEpisode);

  if (!masterResult.ok) {
    throw new Error(
      masterResult.error ||
        masterResult.preflight.blockers[0] ||
        'Gagal merender audio master 48 kHz stereo dari timeline.'
    );
  }

  const hasActiveSound =
    !frozenEpisode.audioStudio.mixer.masterMuted &&
    (frozenEpisode.audioStudio.mixer.masterVolume ?? 1) > 0 &&
    schedule.events.length > 0;

  if (!hasActiveSound && !confirmSilentExport) {
    throw new Error('Tidak ada layer audio aktif dan ekspor hening belum dikonfirmasi.');
  }

  if (hasActiveSound && masterResult.metrics.peakLinear <= 1e-6) {
    throw new Error(
      'Audio master menghasilkan sinyal kosong meskipun layer audio aktif — ekspor dibatalkan untuk mencegah MP4 bisu.'
    );
  }

  const quantizedDurationSec = totalFrames / EXPORT_TARGET_FPS;
  const targetSamples = Math.max(1, Math.round(quantizedDurationSec * MASTER_SAMPLE_RATE));

  let left = masterResult.leftChannel;
  let right = masterResult.rightChannel;

  // Never time-stretch or chop VO; only clamp to target quantized sample boundary (max +1 frame silence pad)
  if (left.length !== targetSamples || right.length !== targetSamples) {
    const qLeft = new Float32Array(targetSamples);
    const qRight = new Float32Array(targetSamples);
    const copyLen = Math.min(targetSamples, left.length, right.length);
    qLeft.set(left.subarray(0, copyLen), 0);
    qRight.set(right.subarray(0, copyLen), 0);
    left = qLeft;
    right = qRight;
  }

  const wavBuffer = encodeStereoWavPcm16(left, right, MASTER_SAMPLE_RATE);

  const collectLayerIntervals = (layer: 'vo' | 'bgm' | 'sfx') =>
    schedule.events
      .filter((e) => e.layer === layer)
      .map((e) => ({ startSec: e.episodeStartSec, endSec: e.episodeEndSec }));

  return {
    masterResult,
    leftChannel: left,
    rightChannel: right,
    wavBuffer,
    sampleCount: targetSamples,
    quantizedDurationSec,
    voIntervals: collectLayerIntervals('vo'),
    bgmIntervals: collectLayerIntervals('bgm'),
    sfxIntervals: collectLayerIntervals('sfx'),
    expectedAudioActive: hasActiveSound,
  };
}

// =============================================================================
// PACKED PNG BATCH HELPER & DETERMINISTIC CANVAS BLOB CONVERSION
// =============================================================================

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise<Uint8Array>((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Gagal mengonversi frame 1080×1920 ke PNG.'));
          return;
        }
        try {
          const ab = await blob.arrayBuffer();
          resolve(new Uint8Array(ab));
        } catch (err) {
          reject(err);
        }
      },
      'image/png',
      1.0
    );
  });
}

function packPngFrameBatch(items: Array<{ frameIndex: number; png: Uint8Array }>): Uint8Array {
  let totalBytes = 0;
  for (const it of items) {
    totalBytes += 8 + it.png.byteLength;
  }
  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer);
  let offset = 0;
  for (const it of items) {
    view.setUint32(offset, it.frameIndex, true);
    view.setUint32(offset + 4, it.png.byteLength, true);
    out.set(it.png, offset + 8);
    offset += 8 + it.png.byteLength;
  }
  return out;
}

// =============================================================================
// DETERMINISTIC FROZEN-SNAPSHOT EXPORT ORCHESTRATOR
// =============================================================================

export async function runDeterministicMp4Export(
  params: StartMp4ExportParams
): Promise<Mp4ExportVerificationResult> {
  const {
    episode,
    resolvers,
    encoderPath,
    bitrateMbps,
    overlayOptions,
    confirmSilentExport,
    confirmHardwareFallback,
    signal,
    onProgress,
  } = params;

  const startedAtMs = performance.now();
  let lastProgressActivityMs = performance.now();
  let currentStage: Mp4ExportStage = 'preparing';
  let tabWasHidden = typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false;
  let serverJobId: string | null = null;
  let serverCompletedSuccessfully = false;
  let stageSession: ReturnType<typeof createMp4ExportStageSession> | null = null;
  let compositeCanvas: HTMLCanvasElement | null = null;
  let videoEncoder: VideoEncoder | null = null;
  let audioEncoder: AudioEncoder | null = null;

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      tabWasHidden = true;
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  // Per-phase inactivity watchdog (45s without frame/chunk progress)
  const watchdogError = { msg: null as string | null };
  const watchdogController = new AbortController();
  const forwardAbort = () => watchdogController.abort();
  signal.addEventListener('abort', forwardAbort);

  const watchdogTimer = window.setInterval(() => {
    if (signal.aborted) return;
    const idleMs = performance.now() - lastProgressActivityMs;
    const limitMs = currentStage === 'finalizing' ? 90000 : 45000;
    if (idleMs > limitMs) {
      watchdogError.msg = `Proses pada tahap "${currentStage}" berhenti merespons selama ${Math.round(
        idleMs / 1000
      )} detik. Periksa koneksi atau muat ulang dan coba lagi.`;
      watchdogController.abort();
    }
  }, 1500);

  const combinedSignal = watchdogController.signal;

  const throwIfAborted = () => {
    if (signal.aborted) {
      throw new DOMException('Ekspor MP4 dibatalkan oleh pengguna.', 'AbortError');
    }
    if (combinedSignal.aborted) {
      throw new Error(watchdogError.msg || 'Ekspor dihentikan oleh watchdog stabilitas.');
    }
  };

  // Freeze immutable deep snapshot of episode so live user edits cannot corrupt export
  const frozenEpisode = JSON.parse(JSON.stringify(episode)) as KiboverseEpisodeRecord;
  const durationSec = Math.max(0.1, Number((frozenEpisode.durationSec || 0).toFixed(3)));
  const totalFrames = Math.max(1, Math.ceil(durationSec * EXPORT_TARGET_FPS));
  const slug = sanitizeEpisodeExportSlug(frozenEpisode.title, frozenEpisode.episodeId);
  const warnings: string[] = [];

  let latestAudioStatusText = 'Menunggu mix master 48 kHz...';
  let assetsLoaded = 0;
  let assetsTotal = 1;

  const emitProgress = (patch: Partial<Mp4ExportProgressSnapshot>) => {
    lastProgressActivityMs = performance.now();
    const elapsedSec = Math.max(0.01, (performance.now() - startedAtMs) / 1000);
    const curFrame = patch.currentFrame ?? 0;
    const actualFps =
      curFrame > 0 && currentStage === 'rendering_frames'
        ? Number((curFrame / elapsedSec).toFixed(2))
        : 0;
    const etaSec =
      actualFps > 0.05 && curFrame < totalFrames
        ? Math.max(0, Math.round((totalFrames - curFrame) / actualFps))
        : null;

    onProgress({
      stage: patch.stage ?? currentStage,
      stageLabel: patch.stageLabel ?? 'Menyiapkan ekspor',
      detailText: patch.detailText ?? '',
      progressPercent: Math.min(100, Math.max(0, Math.round(patch.progressPercent ?? 0))),
      currentFrame: curFrame,
      totalFrames,
      actualFps,
      elapsedSec: Number(elapsedSec.toFixed(1)),
      etaSec,
      assetsLoaded: patch.assetsLoaded ?? assetsLoaded,
      assetsTotal: patch.assetsTotal ?? assetsTotal,
      audioStatusText: patch.audioStatusText ?? latestAudioStatusText,
      tabWasHidden,
    });
  };

  try {
    throwIfAborted();
    currentStage = 'preparing';
    emitProgress({
      stage: 'preparing',
      stageLabel: 'Persiapan Snapshot & Aset',
      detailText: 'Memuat font lokal & mengunci snapshot episode...',
      progressPercent: 3,
    });

    const fontStatus = await ensureLocalExportFontsLoaded(7000);
    if (!fontStatus.poppins800Ready) {
      warnings.push('Font Poppins ExtraBold 800 belum terkonfirmasi siap; memakai fallback font lokal.');
    }

    throwIfAborted();
    stageSession = createMp4ExportStageSession(frozenEpisode, resolvers, {
      allowSoftwareFallback: confirmHardwareFallback,
    });

    const preloadSummary = await stageSession.preloadAllAssets(25000, (loaded, total, detail) => {
      assetsLoaded = loaded;
      assetsTotal = total;
      emitProgress({
        stage: 'preparing',
        stageLabel: 'Persiapan Snapshot & Aset',
        detailText: detail,
        progressPercent: 4 + Math.round((loaded / Math.max(1, total)) * 8),
      });
    });

    if (preloadSummary.missingActorAssets.length > 0) {
      throw new Error(
        `Aset pemeran belum termuat: ${preloadSummary.missingActorAssets.slice(0, 2).join('; ')}`
      );
    }
    if (preloadSummary.missingWorldAssets.length > 0) {
      warnings.push(
        `Beberapa properti world tidak ditemukan dan memakai fallback aman: ${preloadSummary.missingWorldAssets.join(', ')}`
      );
    }

    throwIfAborted();
    compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = MASTER_EXPORT_WIDTH;
    compositeCanvas.height = MASTER_EXPORT_HEIGHT;
    const compCtx = compositeCanvas.getContext('2d', {
      alpha: false,
      willReadFrequently: true,
    });
    if (!compCtx) {
      throw new Error('Gagal membuat canvas komposit 2D 1080×1920.');
    }

    // =========================================================================
    // STAGE 2: MIX & QUANTIZE MASTER AUDIO (P3.1 48 KHZ STEREO CONTRACT)
    // =========================================================================
    currentStage = 'mixing_audio';
    emitProgress({
      stage: 'mixing_audio',
      stageLabel: 'Mix & Encode Audio Master',
      detailText: 'Merender audio master P3.1 (VO, BGM, SFX, ducking, limiter -1 dBFS)...',
      progressPercent: 14,
    });

    const quantizedAudio = await prepareQuantizedMasterAudioForExport(
      frozenEpisode,
      totalFrames,
      confirmSilentExport
    );
    const { layerReports, metrics: audioMetrics } = quantizedAudio.masterResult;
    latestAudioStatusText = quantizedAudio.expectedAudioActive
      ? `Master 48 kHz stereo · Peak ${audioMetrics.peakDbfs} dBFS · RMS ${audioMetrics.rmsDbfs} dBFS`
      : 'Track AAC silence 48 kHz stereo (dikonfirmasi pengguna)';

    emitProgress({
      stage: 'mixing_audio',
      stageLabel: 'Mix & Encode Audio Master',
      detailText: latestAudioStatusText,
      progressPercent: 18,
      audioStatusText: latestAudioStatusText,
    });
    throwIfAborted();

    const sampledFrames: Array<{
      label: string;
      timeSec: number;
      meanLuma: number;
      nonBlack: boolean;
    }> = [];
    const midIdx = Math.floor(totalFrames / 2);
    const lastIdx = totalFrames - 1;
    const lumaCheckIndices = new Set<number>([0, midIdx, lastIdx]);

    const renderSingleFrameToComposite = async (frameIndex: number): Promise<void> => {
      throwIfAborted();
      if (!stageSession || stageSession.isContextLost()) {
        throw new Error('Konteks WebGL terputus saat proses render berlangsung.');
      }
      const timeSec = frameIndex / EXPORT_TARGET_FPS;
      await stageSession.renderFrameAtTimecode(timeSec, 15000);
      compositeExportFrame2D(
        compCtx,
        stageSession.canvas,
        frozenEpisode,
        timeSec,
        overlayOptions
      );

      if (lumaCheckIndices.has(frameIndex)) {
        const luma = sampleCompositeFrameLuma(compCtx);
        if (luma.isLikelyBlack) {
          throw new Error(
            `Frame #${frameIndex + 1} (${timeSec.toFixed(2)}s) terdeteksi hitam kosong — ekspor dihentikan agar tidak menghasilkan video hitam.`
          );
        }
        const label =
          frameIndex === 0 ? 'start' : frameIndex === lastIdx ? 'end' : 'middle';
        sampledFrames.push({
          label,
          timeSec: Number(timeSec.toFixed(3)),
          meanLuma: luma.meanLuma,
          nonBlack: !luma.isLikelyBlack,
        });
      }
    };

    // =========================================================================
    // ENCODER PATH A: SERVER FFMPEG STREAMING H.264 + AAC + FFPROBE VERIFIER
    // =========================================================================
    if (encoderPath === 'server_ffmpeg') {
      emitProgress({
        stage: 'mixing_audio',
        stageLabel: 'Mix & Encode Audio Master',
        detailText: 'Mengirim WAV audio master 48 kHz ke server FFmpeg...',
        progressPercent: 19,
      });

      const createResp = await fetch('/api/export-mp4/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: combinedSignal,
        body: JSON.stringify({
          episodeId: frozenEpisode.episodeId,
          slug,
          width: MASTER_EXPORT_WIDTH,
          height: MASTER_EXPORT_HEIGHT,
          fps: EXPORT_TARGET_FPS,
          totalFrames,
          durationSec,
          bitrateMbps,
          expectedAudioActive: quantizedAudio.expectedAudioActive,
          voIntervals: quantizedAudio.voIntervals,
          bgmIntervals: quantizedAudio.bgmIntervals,
          sfxIntervals: quantizedAudio.sfxIntervals,
        }),
      });
      const createData = (await createResp.json()) as {
        ok?: boolean;
        jobId?: string;
        fileName?: string;
        error?: string;
      };
      if (!createResp.ok || !createData.ok || !createData.jobId) {
        throw new Error(createData.error || 'Gagal membuat sesi encoding di server.');
      }
      serverJobId = createData.jobId;

      const audioResp = await fetch(`/api/export-mp4/jobs/${serverJobId}/audio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        signal: combinedSignal,
        body: quantizedAudio.wavBuffer,
      });
      const audioData = (await audioResp.json()) as { ok?: boolean; error?: string };
      if (!audioResp.ok || !audioData.ok) {
        throw new Error(audioData.error || 'Gagal mengirim audio master 48 kHz ke FFmpeg.');
      }

      currentStage = 'rendering_frames';
      let batch: Array<{ frameIndex: number; png: Uint8Array }> = [];
      let batchBytes = 0;

      const flushBatch = async (frameIndexCompleted: number) => {
        if (batch.length === 0) return;
        const packet = packPngFrameBatch(batch);
        batch = [];
        batchBytes = 0;
        const fResp = await fetch(`/api/export-mp4/jobs/${serverJobId}/frames`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          signal: combinedSignal,
          body: packet as unknown as BodyInit,
        });
        const fData = (await fResp.json()) as { ok?: boolean; error?: string };
        if (!fResp.ok || !fData.ok) {
          throw new Error(fData.error || `Gagal mengirim batch frame ke encoder FFmpeg.`);
        }
        const frac = (frameIndexCompleted + 1) / totalFrames;
        emitProgress({
          stage: 'rendering_frames',
          stageLabel: 'Rendering & Encoding Frame',
          detailText: `Frame ${frameIndexCompleted + 1} / ${totalFrames} diproses ke stream H.264...`,
          progressPercent: 20 + Math.round(frac * 68),
          currentFrame: frameIndexCompleted + 1,
        });
      };

      for (let n = 0; n < totalFrames; n += 1) {
        await renderSingleFrameToComposite(n);
        const pngBytes = await canvasToPngBytes(compositeCanvas);
        batch.push({ frameIndex: n, png: pngBytes });
        batchBytes += pngBytes.byteLength + 8;

        const isLast = n === totalFrames - 1;
        if (batch.length >= 4 || batchBytes >= 10 * 1024 * 1024 || isLast) {
          await flushBatch(n);
        } else {
          const frac = (n + 1) / totalFrames;
          emitProgress({
            stage: 'rendering_frames',
            stageLabel: 'Rendering & Encoding Frame',
            detailText: `Merender frame ${n + 1} / ${totalFrames} (1080×1920 @ 30 FPS)...`,
            progressPercent: 20 + Math.round(frac * 68),
            currentFrame: n + 1,
          });
        }
        // Yield cleanly to browser event loop between frames so UI remains responsive (no freeze)
        if (n % 2 === 1) {
          await new Promise<void>((r) => window.setTimeout(r, 0));
        }
      }

      currentStage = 'finalizing';
      emitProgress({
        stage: 'finalizing',
        stageLabel: 'Finalisasi MP4',
        detailText: 'Menulis atom moov (+faststart), flush H.264 + AAC, dan memverifikasi file...',
        progressPercent: 92,
        currentFrame: totalFrames,
      });

      const finResp = await fetch(`/api/export-mp4/jobs/${serverJobId}/finalize`, {
        method: 'POST',
        signal: combinedSignal,
      });
      const finData = (await finResp.json()) as {
        ok?: boolean;
        jobId?: string;
        fileName?: string;
        fileSizeBytes?: number;
        previewUrl?: string;
        downloadUrl?: string;
        error?: string;
        verification?: {
          containerFormat: string;
          videoCodec: string;
          audioCodec: string;
          width: number;
          height: number;
          pixFmt: string;
          fpsText: string;
          frameCount: number;
          durationSec: number;
          durationDeltaMs: number;
          videoBitrateKbps: number;
          audioBitrateKbps: number;
          audioSampleRate: number;
          audioChannels: number;
          audioPeakDbfs: number;
          audioRmsDbfs: number;
          audioClippedSamples: number;
          layerEnergy?: {
            vo: { peakDbfs: number; rmsDbfs: number };
            bgm: { peakDbfs: number; rmsDbfs: number };
            sfx: { peakDbfs: number; rmsDbfs: number };
          };
          frameChecks: Array<{
            label: string;
            timeSec: number;
            meanLuma: number;
            nonBlack: boolean;
          }>;
        };
      };

      if (!finResp.ok || !finData.ok || !finData.verification || !finData.previewUrl) {
        throw new Error(finData.error || 'Finalisasi MP4 di server gagal.');
      }

      currentStage = 'verifying';
      emitProgress({
        stage: 'verifying',
        stageLabel: 'Verifikasi File MP4 Final',
        detailText: 'Memvalidasi header MP4, stream audio AAC & video H.264...',
        progressPercent: 97,
        currentFrame: totalFrames,
      });

      const v = finData.verification;
      serverCompletedSuccessfully = true;

      currentStage = 'completed';
      emitProgress({
        stage: 'completed',
        stageLabel: 'Ekspor MP4 Selesai & Terverifikasi',
        detailText: `${finData.fileName} (${formatBytesReadable(finData.fileSizeBytes || 0)}) siap diputar & diunduh.`,
        progressPercent: 100,
        currentFrame: totalFrames,
      });

      return {
        encoderPath: 'server_ffmpeg',
        fileName: finData.fileName || `${slug}-1080x1920-30fps.mp4`,
        fileSizeBytes: finData.fileSizeBytes || 0,
        mimeType: 'video/mp4',
        previewUrl: finData.previewUrl,
        downloadUrl: finData.downloadUrl || `${finData.previewUrl}?download=1`,
        blob: null,
        serverJobId,
        containerFormat: v.containerFormat,
        fastStart: true,
        videoCodec: v.videoCodec,
        audioCodec: v.audioCodec,
        width: v.width,
        height: v.height,
        pixFmt: v.pixFmt,
        fps: EXPORT_TARGET_FPS,
        frameCount: v.frameCount,
        durationSec: v.durationSec,
        durationDeltaMs: v.durationDeltaMs,
        videoBitrateKbps: v.videoBitrateKbps,
        audioBitrateKbps: v.audioBitrateKbps,
        audioSampleRate: v.audioSampleRate,
        audioChannels: v.audioChannels,
        audioPeakDbfs: v.audioPeakDbfs,
        audioRmsDbfs: v.audioRmsDbfs,
        audioClippedSamples: v.audioClippedSamples,
        isSilentConfirmed: !quantizedAudio.expectedAudioActive && confirmSilentExport,
        frameChecks: v.frameChecks?.length ? v.frameChecks : sampledFrames,
        layers: {
          vo: layerReports.vo,
          bgm: layerReports.bgm,
          sfx: layerReports.sfx,
          decodedLayerEnergy: v.layerEnergy,
        },
        warnings,
      };
    }

    // =========================================================================
    // ENCODER PATH B: BROWSER WEBCODECS (H.264 + AAC + MP4-MUXER INCREMENTAL)
    // =========================================================================
    const h264Candidates = ['avc1.64002a', 'avc1.4d002a', 'avc1.420028', 'avc1.42E028'];
    let chosenH264: string | null = null;
    for (const c of h264Candidates) {
      try {
        const sup = await VideoEncoder.isConfigSupported({
          codec: c,
          width: MASTER_EXPORT_WIDTH,
          height: MASTER_EXPORT_HEIGHT,
          bitrate: bitrateMbps * 1_000_000,
          framerate: EXPORT_TARGET_FPS,
          avc: { format: 'avc' },
        });
        if (sup.supported) {
          chosenH264 = c;
          break;
        }
      } catch {
        // continue
      }
    }
    if (!chosenH264) {
      throw new Error('Browser tidak mendukung encoding H.264 1080×1920 via WebCodecs.');
    }

    const aacSupport = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate: MASTER_SAMPLE_RATE,
      bitrate: 192_000,
    });
    if (!aacSupport.supported) {
      throw new Error('Browser tidak mendukung encoding audio AAC 48 kHz stereo via WebCodecs.');
    }

    const muxerTarget = new mp4Muxer.ArrayBufferTarget();
    const muxer = new mp4Muxer.Muxer({
      target: muxerTarget,
      video: {
        codec: 'avc',
        width: MASTER_EXPORT_WIDTH,
        height: MASTER_EXPORT_HEIGHT,
        frameRate: EXPORT_TARGET_FPS,
      },
      audio: {
        codec: 'aac',
        numberOfChannels: 2,
        sampleRate: MASTER_SAMPLE_RATE,
      },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'strict',
    });

    let encoderFatalError: Error | null = null;

    videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        try {
          muxer.addVideoChunk(chunk, meta);
        } catch (err) {
          encoderFatalError =
            err instanceof Error ? err : new Error('Gagal menambahkan chunk video ke muxer.');
        }
      },
      error: (err) => {
        encoderFatalError =
          err instanceof Error ? err : new Error('Kesalahan VideoEncoder H.264.');
      },
    });
    videoEncoder.configure({
      codec: chosenH264,
      width: MASTER_EXPORT_WIDTH,
      height: MASTER_EXPORT_HEIGHT,
      bitrate: bitrateMbps * 1_000_000,
      framerate: EXPORT_TARGET_FPS,
      bitrateMode: 'variable',
      avc: { format: 'avc' },
    });

    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        try {
          muxer.addAudioChunk(chunk, meta);
        } catch (err) {
          encoderFatalError =
            err instanceof Error ? err : new Error('Gagal menambahkan chunk audio AAC ke muxer.');
        }
      },
      error: (err) => {
        encoderFatalError =
          err instanceof Error ? err : new Error('Kesalahan AudioEncoder AAC.');
      },
    });
    audioEncoder.configure({
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate: MASTER_SAMPLE_RATE,
      bitrate: 192_000,
    });

    // Encode quantized audio master PCM incrementally in 1024-sample AAC frames
    const aacChunkSize = 1024;
    const totalSamples = quantizedAudio.sampleCount;
    for (let s = 0; s < totalSamples; s += aacChunkSize) {
      throwIfAborted();
      if (encoderFatalError) throw encoderFatalError;
      const count = Math.min(aacChunkSize, totalSamples - s);
      const planar = new Float32Array(count * 2);
      planar.set(quantizedAudio.leftChannel.subarray(s, s + count), 0);
      planar.set(quantizedAudio.rightChannel.subarray(s, s + count), count);

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: MASTER_SAMPLE_RATE,
        numberOfFrames: count,
        numberOfChannels: 2,
        timestamp: Math.round((s * 1_000_000) / MASTER_SAMPLE_RATE),
        data: planar,
      });
      try {
        audioEncoder.encode(audioData);
      } finally {
        audioData.close();
      }
      while (audioEncoder.encodeQueueSize > 16) {
        throwIfAborted();
        await new Promise<void>((r) => window.setTimeout(r, 4));
      }
    }

    currentStage = 'rendering_frames';
    const frameDurUs = Math.round(1_000_000 / EXPORT_TARGET_FPS);
    for (let n = 0; n < totalFrames; n += 1) {
      throwIfAborted();
      if (encoderFatalError) throw encoderFatalError;
      await renderSingleFrameToComposite(n);

      const timestampUs = Math.round((n * 1_000_000) / EXPORT_TARGET_FPS);
      const vFrame = new VideoFrame(compositeCanvas, {
        timestamp: timestampUs,
        duration: frameDurUs,
      });
      try {
        videoEncoder.encode(vFrame, { keyFrame: n % 60 === 0 });
      } finally {
        vFrame.close();
      }

      while (videoEncoder.encodeQueueSize > 6) {
        throwIfAborted();
        if (encoderFatalError) throw encoderFatalError;
        await new Promise<void>((r) => window.setTimeout(r, 4));
      }

      emitProgress({
        stage: 'rendering_frames',
        stageLabel: 'Rendering & Encoding Frame',
        detailText: `Frame ${n + 1} / ${totalFrames} dikodekan (H.264 WebCodecs)...`,
        progressPercent: 20 + Math.round(((n + 1) / totalFrames) * 68),
        currentFrame: n + 1,
      });

      if (n % 2 === 1) {
        await new Promise<void>((r) => window.setTimeout(r, 0));
      }
    }

    currentStage = 'finalizing';
    emitProgress({
      stage: 'finalizing',
      stageLabel: 'Finalisasi MP4',
      detailText: 'Menyelesaikan antrean VideoEncoder & AudioEncoder + menulis MP4 fast-start...',
      progressPercent: 92,
      currentFrame: totalFrames,
    });

    await videoEncoder.flush();
    await audioEncoder.flush();
    if (encoderFatalError) throw encoderFatalError;
    muxer.finalize();

    const mp4Bytes = new Uint8Array(muxerTarget.buffer);
    currentStage = 'verifying';
    emitProgress({
      stage: 'verifying',
      stageLabel: 'Verifikasi File MP4 Final',
      detailText: 'Memeriksa container ISO-BMFF (ftyp/moov/mdat), H.264 & AAC...',
      progressPercent: 97,
      currentFrame: totalFrames,
    });

    const parsed = inspectMp4ContainerBytes(mp4Bytes);
    if (!parsed.validMp4) {
      throw new Error(`Validasi container MP4 gagal: ${parsed.errors.join(' ')}`);
    }

    const mp4Blob = new Blob([mp4Bytes], { type: 'video/mp4' });
    const blobUrl = URL.createObjectURL(mp4Blob);
    const actualDurationSec = parsed.durationSec || quantizedAudio.quantizedDurationSec;
    const durationDeltaMs = Number(
      (Math.abs(actualDurationSec - quantizedAudio.quantizedDurationSec) * 1000).toFixed(1)
    );
    const avgVideoBps =
      actualDurationSec > 0 ? Math.round(((mp4Blob.size * 8) / actualDurationSec - 192_000) / 1000) : bitrateMbps * 1000;

    currentStage = 'completed';
    emitProgress({
      stage: 'completed',
      stageLabel: 'Ekspor MP4 Selesai & Terverifikasi',
      detailText: `${slug}-1080x1920-30fps.mp4 (${formatBytesReadable(mp4Blob.size)}) siap diputar & diunduh.`,
      progressPercent: 100,
      currentFrame: totalFrames,
    });

    return {
      encoderPath: 'browser_webcodecs',
      fileName: `${slug}-1080x1920-30fps.mp4`,
      fileSizeBytes: mp4Blob.size,
      mimeType: 'video/mp4',
      previewUrl: blobUrl,
      downloadUrl: blobUrl,
      blob: mp4Blob,
      serverJobId: null,
      containerFormat: `mp4 (${parsed.majorBrand})`,
      fastStart: parsed.fastStart,
      videoCodec: `h264 (${chosenH264})`,
      audioCodec: 'aac (mp4a.40.2)',
      width: parsed.videoTrack?.width || MASTER_EXPORT_WIDTH,
      height: parsed.videoTrack?.height || MASTER_EXPORT_HEIGHT,
      pixFmt: 'yuv420p',
      fps: EXPORT_TARGET_FPS,
      frameCount: parsed.videoTrack?.sampleCount || totalFrames,
      durationSec: Number(actualDurationSec.toFixed(3)),
      durationDeltaMs,
      videoBitrateKbps: Math.max(500, avgVideoBps),
      audioBitrateKbps: 192,
      audioSampleRate: parsed.audioTrack?.sampleRate || MASTER_SAMPLE_RATE,
      audioChannels: parsed.audioTrack?.channels || 2,
      audioPeakDbfs: audioMetrics.peakDbfs,
      audioRmsDbfs: audioMetrics.rmsDbfs,
      audioClippedSamples: audioMetrics.clippedSamples,
      isSilentConfirmed: !quantizedAudio.expectedAudioActive && confirmSilentExport,
      frameChecks: sampledFrames,
      layers: {
        vo: layerReports.vo,
        bgm: layerReports.bgm,
        sfx: layerReports.sfx,
      },
      warnings,
    };
  } catch (err) {
    // Cancel unfinished server job safely if user cancelled or error occurred before completion
    if (serverJobId && !serverCompletedSuccessfully) {
      void fetch(`/api/export-mp4/jobs/${serverJobId}/cancel`, {
        method: 'POST',
      }).catch(() => {});
    }
    throw err;
  } finally {
    window.clearInterval(watchdogTimer);
    signal.removeEventListener('abort', forwardAbort);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    try {
      if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore
    }
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore
    }
    try {
      stageSession?.dispose();
    } catch {
      // ignore
    }
    if (compositeCanvas) {
      compositeCanvas.width = 1;
      compositeCanvas.height = 1;
    }
  }
}

export function deleteServerMp4ExportJob(jobId: string | null | undefined): void {
  if (!jobId) return;
  void fetch(`/api/export-mp4/jobs/${encodeURIComponent(jobId)}`, {
    method: 'DELETE',
  }).catch(() => {});
}
