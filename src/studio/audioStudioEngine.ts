import {
  DEFAULT_AUDIO_MIXER_STATE,
  type AudioAssetRole,
  type BgmTrackItem,
  type CueWordTimestamp,
  type EpisodeAudioAssetMeta,
  type EpisodeAudioStudioState,
  type EpisodeCueItem,
  type KiboverseEpisodeRecord,
  type MultiVoiceSpeakerTrack,
  type SfxCueItem,
} from '../types/productionLayout';
import {
  computeArrayBufferSha256,
  generateUniqueEntityId,
  getEpisodeMediaBinary,
  recomputeEpisodeTimeline,
  saveEpisodeMediaBinary,
} from './episodeStorage';

export const MASTER_SAMPLE_RATE = 48000;
export const MASTER_CHANNELS = 2;
export const ENV_SAMPLE_RATE_HZ = 30;
export const MAX_SYNC_TOLERANCE_SEC = 1 / 30; // ~33.3ms (1 frame at 30 FPS)
export const LIMITER_THRESHOLD_DBFS = -1.0;

const SUPPORTED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.webm'];

export interface DecodedPcmData {
  sampleRate: number;
  channels: number;
  length: number;
  durationSec: number;
  channelData: Float32Array[];
}

interface CacheEntry {
  cacheKey: string;
  pcm: DecodedPcmData;
  audioBuffer: AudioBuffer | null;
}

const decodedPcmCache = new Map<string, CacheEntry>();
const inflightDecodeMap = new Map<string, Promise<CacheEntry | null>>();

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function clampGain(value: number, max = 1.5): number {
  return clampNumber(value, 0, max);
}

export function clampPan(value: number | undefined | null): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(-1, Math.min(1, value));
}

export function linearToDbfs(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 1e-7) return -120;
  return Number((20 * Math.log10(linear)).toFixed(2));
}

export function dbfsToLinear(dbfs: number): number {
  return Math.pow(10, dbfs / 20);
}

function getAudioContextConstructor(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

function getOfflineAudioContextConstructor(): typeof OfflineAudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window.OfflineAudioContext ||
    (window as Window & { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext
  );
}

function looksLikeSupportedAudioBytes(bytes: Uint8Array, fileName: string): boolean {
  if (bytes.byteLength < 16) return false;
  const textSample = new TextDecoder().decode(bytes.subarray(0, 48)).trimStart().toLowerCase();
  if (
    textSample.startsWith('<!doctype') ||
    textSample.startsWith('<html') ||
    textSample.startsWith('{') ||
    textSample.startsWith('[') ||
    textSample.startsWith('pk')
  ) {
    return false;
  }
  const lower = fileName.toLowerCase();
  return SUPPORTED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Pure TypeScript WAV RIFF/PCM decoder (8/16/24/32-bit PCM & 32-bit IEEE Float).
 * Used as a deterministic fallback when Web Audio API is unavailable (e.g. headless/Node tests)
 * or to inspect WAV assets without browser decoder variance.
 */
export function decodeWavBufferToPcm(buffer: ArrayBuffer): DecodedPcmData | null {
  if (buffer.byteLength < 44) return null;
  const view = new DataView(buffer);
  const riff = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3)
  );
  const wave = String.fromCharCode(
    view.getUint8(8),
    view.getUint8(9),
    view.getUint8(10),
    view.getUint8(11)
  );
  if (riff !== 'RIFF' || wave !== 'WAVE') return null;

  let offset = 12;
  let audioFormat = 1;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buffer.byteLength) {
    const chunkId = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const chunkSize = view.getUint32(offset + 4, true);
    const bodyStart = offset + 8;
    if (chunkId === 'fmt ' && bodyStart + 16 <= buffer.byteLength) {
      audioFormat = view.getUint16(bodyStart, true);
      numChannels = view.getUint16(bodyStart + 2, true);
      sampleRate = view.getUint32(bodyStart + 4, true);
      bitsPerSample = view.getUint16(bodyStart + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, buffer.byteLength - bodyStart);
      break;
    }
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (
    dataOffset < 0 ||
    dataSize <= 0 ||
    numChannels < 1 ||
    numChannels > 8 ||
    sampleRate < 8000 ||
    sampleRate > 192000
  ) {
    return null;
  }

  if (audioFormat !== 1 && audioFormat !== 3) {
    return null;
  }

  const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
  const blockAlign = bytesPerSample * numChannels;
  const frameCount = Math.floor(dataSize / blockAlign);
  if (frameCount <= 0) return null;

  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    channelData.push(new Float32Array(frameCount));
  }

  for (let i = 0; i < frameCount; i += 1) {
    const frameBase = dataOffset + i * blockAlign;
    for (let ch = 0; ch < numChannels; ch += 1) {
      const p = frameBase + ch * bytesPerSample;
      let sample = 0;
      if (audioFormat === 3 && bitsPerSample === 32) {
        sample = view.getFloat32(p, true);
      } else if (bitsPerSample === 8) {
        sample = (view.getUint8(p) - 128) / 128;
      } else if (bitsPerSample === 16) {
        sample = view.getInt16(p, true) / 32768;
      } else if (bitsPerSample === 24) {
        const b0 = view.getUint8(p);
        const b1 = view.getUint8(p + 1);
        const b2 = view.getUint8(p + 2);
        let val = b0 | (b1 << 8) | (b2 << 16);
        if (val & 0x800000) val |= ~0xffffff;
        sample = val / 8388608;
      } else if (bitsPerSample === 32) {
        sample = view.getInt32(p, true) / 2147483648;
      }
      channelData[ch][i] = clampNumber(sample, -1, 1);
    }
  }

  return {
    sampleRate,
    channels: numChannels,
    length: frameCount,
    durationSec: Number((frameCount / sampleRate).toFixed(4)),
    channelData,
  };
}

export function extractWaveformAndEnvelopeFromPcm(pcm: DecodedPcmData): {
  waveformPeaks: number[];
  envelopePeaks: number[];
} {
  const totalSamples = pcm.length;
  const chCount = Math.max(1, pcm.channelData.length);

  // 1. 64-bar visual waveform
  const bars = 64;
  const barStep = Math.max(1, Math.floor(totalSamples / bars));
  const waveformPeaks: number[] = [];
  for (let i = 0; i < bars; i += 1) {
    const start = i * barStep;
    const end = Math.min(totalSamples, start + barStep);
    let maxAbs = 0;
    for (let ch = 0; ch < chCount; ch += 1) {
      const data = pcm.channelData[ch];
      for (let j = start; j < end; j += 1) {
        const a = Math.abs(data[j]);
        if (a > maxAbs) maxAbs = a;
      }
    }
    waveformPeaks.push(Number(Math.min(1, maxAbs).toFixed(3)));
  }

  // 2. Deterministic 30 Hz amplitude envelope for lip-sync & VAD
  const envCount = Math.max(1, Math.ceil(pcm.durationSec * ENV_SAMPLE_RATE_HZ));
  const samplesPerBucket = Math.max(1, pcm.sampleRate / ENV_SAMPLE_RATE_HZ);
  const envelopePeaks: number[] = [];
  for (let i = 0; i < envCount; i += 1) {
    const start = Math.floor(i * samplesPerBucket);
    const end = Math.min(totalSamples, Math.max(start + 1, Math.floor((i + 1) * samplesPerBucket)));
    let sumSq = 0;
    let peakAbs = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      let sMax = 0;
      for (let ch = 0; ch < chCount; ch += 1) {
        const a = Math.abs(pcm.channelData[ch][j]);
        if (a > sMax) sMax = a;
      }
      if (sMax > peakAbs) peakAbs = sMax;
      sumSq += sMax * sMax;
      count += 1;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    // Hybrid RMS+Peak normalized for crisp speech syllables while gating low noise floor
    const env = Math.min(1, rms * 0.72 + peakAbs * 0.28);
    envelopePeaks.push(Number(env.toFixed(3)));
  }

  return { waveformPeaks, envelopePeaks };
}

function pcmFromAudioBuffer(decoded: AudioBuffer): DecodedPcmData {
  const channels = Math.max(1, decoded.numberOfChannels);
  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch += 1) {
    channelData.push(decoded.getChannelData(ch).slice());
  }
  return {
    sampleRate: decoded.sampleRate,
    channels,
    length: decoded.length,
    durationSec: Number((decoded.duration || decoded.length / Math.max(1, decoded.sampleRate)).toFixed(4)),
    channelData,
  };
}

async function decodeRealAudioMetadata(
  buffer: ArrayBuffer,
  mimeType: string,
  fileName: string
): Promise<{
  ok: boolean;
  durationSec: number;
  sampleRate: number | null;
  channels: number | null;
  waveformPeaks: number[] | null;
  envelopePeaks: number[] | null;
  decodeStatus: 'decoded' | 'metadata_only' | 'error';
  decodeError: string | null;
  pcm: DecodedPcmData | null;
}> {
  // Try pure-TS WAV parser first if header matches WAV, or Web Audio decodeAudioData
  const Ctx = getAudioContextConstructor();
  if (Ctx) {
    let ctx: AudioContext | null = null;
    try {
      ctx = new Ctx();
      const decoded = await ctx.decodeAudioData(buffer.slice(0));
      if (!decoded || !Number.isFinite(decoded.duration) || decoded.duration <= 0 || decoded.length <= 0) {
        throw new Error('Durasi audio terdecode 0 detik.');
      }
      const pcm = pcmFromAudioBuffer(decoded);
      const { waveformPeaks, envelopePeaks } = extractWaveformAndEnvelopeFromPcm(pcm);
      return {
        ok: true,
        durationSec: Number(pcm.durationSec.toFixed(3)),
        sampleRate: pcm.sampleRate,
        channels: pcm.channels,
        waveformPeaks,
        envelopePeaks,
        decodeStatus: 'decoded',
        decodeError: null,
        pcm,
      };
    } catch (err) {
      const wavPcm = decodeWavBufferToPcm(buffer);
      if (wavPcm && wavPcm.durationSec > 0) {
        const { waveformPeaks, envelopePeaks } = extractWaveformAndEnvelopeFromPcm(wavPcm);
        return {
          ok: true,
          durationSec: Number(wavPcm.durationSec.toFixed(3)),
          sampleRate: wavPcm.sampleRate,
          channels: wavPcm.channels,
          waveformPeaks,
          envelopePeaks,
          decodeStatus: 'decoded',
          decodeError: null,
          pcm: wavPcm,
        };
      }
      // Fall through to <audio> element metadata probe
      void err;
    } finally {
      if (ctx) {
        await ctx.close().catch(() => {});
      }
    }
  } else {
    const wavPcm = decodeWavBufferToPcm(buffer);
    if (wavPcm && wavPcm.durationSec > 0) {
      const { waveformPeaks, envelopePeaks } = extractWaveformAndEnvelopeFromPcm(wavPcm);
      return {
        ok: true,
        durationSec: Number(wavPcm.durationSec.toFixed(3)),
        sampleRate: wavPcm.sampleRate,
        channels: wavPcm.channels,
        waveformPeaks,
        envelopePeaks,
        decodeStatus: 'decoded',
        decodeError: null,
        pcm: wavPcm,
      };
    }
  }

  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([buffer], { type: mimeType || 'audio/mpeg' });
    const url = URL.createObjectURL(blob);
    try {
      const probe = await new Promise<{ durationSec: number; error: string | null }>((resolve) => {
        const audio = document.createElement('audio');
        audio.preload = 'metadata';
        const timer = window.setTimeout(() => {
          resolve({ durationSec: 0, error: 'Timeout membaca metadata audio.' });
        }, 4500);
        audio.onloadedmetadata = () => {
          window.clearTimeout(timer);
          const d = Number.isFinite(audio.duration) ? audio.duration : 0;
          resolve({ durationSec: Number(Math.max(0, d).toFixed(3)), error: null });
        };
        audio.onerror = () => {
          window.clearTimeout(timer);
          resolve({ durationSec: 0, error: `Browser gagal mendekode "${fileName}".` });
        };
        audio.src = url;
      });

      if (probe.durationSec > 0) {
        return {
          ok: true,
          durationSec: probe.durationSec,
          sampleRate: null,
          channels: null,
          waveformPeaks: null,
          envelopePeaks: null,
          decodeStatus: 'metadata_only',
          decodeError:
            'Browser hanya membaca durasi tanpa PCM penuh (waveform & offline mix butuh codec yang didukung Web Audio seperti WAV/MP3/AAC).',
          pcm: null,
        };
      }
      return {
        ok: false,
        durationSec: 0,
        sampleRate: null,
        channels: null,
        waveformPeaks: null,
        envelopePeaks: null,
        decodeStatus: 'error',
        decodeError: probe.error ?? `File "${fileName}" tidak dapat didecode.`,
        pcm: null,
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return {
    ok: false,
    durationSec: 0,
    sampleRate: null,
    channels: null,
    waveformPeaks: null,
    envelopePeaks: null,
    decodeStatus: 'error',
    decodeError: `File "${fileName}" rusak atau tidak dapat didecode pada runtime ini.`,
    pcm: null,
  };
}

export async function ingestLocalAudioFile(
  file: File,
  role: AudioAssetRole,
  episodeId: string,
  catalogId?: string | null
): Promise<
  | { ok: true; meta: EpisodeAudioAssetMeta }
  | { ok: false; error: string }
> {
  if (!file) {
    return { ok: false, error: 'Tidak ada file audio yang dipilih.' };
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    return { ok: false, error: `File "${file.name}" kosong.` };
  }
  if (!looksLikeSupportedAudioBytes(bytes, file.name)) {
    return {
      ok: false,
      error: `Format "${file.name}" tidak didukung. Gunakan file audio lokal MP3, WAV, M4A, OGG, AAC, atau FLAC.`,
    };
  }

  const mimeType =
    file.type && file.type.startsWith('audio/')
      ? file.type
      : file.name.toLowerCase().endsWith('.wav')
      ? 'audio/wav'
      : file.name.toLowerCase().endsWith('.m4a')
      ? 'audio/mp4'
      : file.name.toLowerCase().endsWith('.aac')
      ? 'audio/aac'
      : file.name.toLowerCase().endsWith('.ogg')
      ? 'audio/ogg'
      : file.name.toLowerCase().endsWith('.flac')
      ? 'audio/flac'
      : 'audio/mpeg';

  const [sha256, decodedMeta] = await Promise.all([
    computeArrayBufferSha256(buffer.slice(0)),
    decodeRealAudioMetadata(buffer, mimeType, file.name),
  ]);

  if (!decodedMeta.ok || decodedMeta.durationSec <= 0) {
    return {
      ok: false,
      error:
        decodedMeta.decodeError ||
        `File "${file.name}" rusak, kosong, atau codec tidak didukung browser ini.`,
    };
  }

  const mediaId = generateUniqueEntityId('media');
  await saveEpisodeMediaBinary({
    mediaId,
    episodeId,
    role,
    fileName: file.name,
    mimeType,
    buffer: buffer.slice(0),
    byteLength: buffer.byteLength,
    sha256,
    createdAt: Date.now(),
  });

  if (decodedMeta.pcm) {
    const cacheKey = `${mediaId}:${sha256}`;
    decodedPcmCache.set(cacheKey, {
      cacheKey,
      pcm: decodedMeta.pcm,
      audioBuffer: null,
    });
  }

  return {
    ok: true,
    meta: {
      mediaId,
      role,
      fileName: file.name,
      mimeType,
      byteLength: buffer.byteLength,
      sha256,
      durationSec: decodedMeta.durationSec,
      sampleRate: decodedMeta.sampleRate,
      channels: decodedMeta.channels,
      waveformPeaks: decodedMeta.waveformPeaks,
      envelopePeaks: decodedMeta.envelopePeaks,
      decodeStatus: decodedMeta.decodeStatus,
      decodeError: decodedMeta.decodeError,
      catalogId: catalogId ?? null,
      missingMedia: false,
      missingReason: null,
      createdAt: Date.now(),
    },
  };
}

/**
 * Resolves and caches an immutable decoded PCM/AudioBuffer for a mediaId.
 * Falls back to server public media path if IndexedDB entry was purged.
 */
export async function getOrDecodeMediaAsset(
  mediaId: string,
  options?: {
    episodeId?: string;
    meta?: EpisodeAudioAssetMeta | null;
    audioContext?: BaseAudioContext | null;
  }
): Promise<CacheEntry | null> {
  const sha = options?.meta?.sha256 || String(options?.meta?.byteLength || '');
  const cacheKey = `${mediaId}:${sha}`;
  const existing = decodedPcmCache.get(cacheKey);
  if (existing) {
    if (options?.audioContext && !existing.audioBuffer) {
      const ab = options.audioContext.createBuffer(
        existing.pcm.channels,
        existing.pcm.length,
        existing.pcm.sampleRate
      );
      for (let ch = 0; ch < existing.pcm.channels; ch += 1) {
        ab.copyToChannel(new Float32Array(existing.pcm.channelData[ch]), ch);
      }
      existing.audioBuffer = ab;
    }
    return existing;
  }

  const inflight = inflightDecodeMap.get(cacheKey);
  if (inflight) return inflight;

  const work = (async (): Promise<CacheEntry | null> => {
    let bin = await getEpisodeMediaBinary(mediaId);
    if ((!bin || !bin.buffer || bin.buffer.byteLength === 0) && options?.episodeId && options?.meta?.fileName && typeof fetch !== 'undefined') {
      const safeName = options.meta.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const fallbackUrl = `/assets/episodes/${encodeURIComponent(options.episodeId)}/media/${encodeURIComponent(`${mediaId}_${safeName}`)}`;
      try {
        const resp = await fetch(fallbackUrl);
        if (resp.ok) {
          const buf = await resp.arrayBuffer();
          if (buf.byteLength > 0) {
            const nextSha = await computeArrayBufferSha256(buf.slice(0));
            bin = {
              mediaId,
              episodeId: options.episodeId,
              role: options.meta.role,
              fileName: options.meta.fileName,
              mimeType: options.meta.mimeType || 'audio/mpeg',
              buffer: buf,
              byteLength: buf.byteLength,
              sha256: nextSha,
              createdAt: options.meta.createdAt || Date.now(),
            };
            await saveEpisodeMediaBinary(bin).catch(() => {});
          }
        }
      } catch {
        // ignore network miss
      }
    }

    if (!bin || !bin.buffer || bin.buffer.byteLength === 0) {
      return null;
    }

    let pcm: DecodedPcmData | null = null;
    let audioBuffer: AudioBuffer | null = null;

    if (options?.audioContext) {
      try {
        const decoded = await options.audioContext.decodeAudioData(bin.buffer.slice(0));
        if (decoded && decoded.duration > 0) {
          audioBuffer = decoded;
          pcm = pcmFromAudioBuffer(decoded);
        }
      } catch {
        // fallback below
      }
    } else {
      const Ctx = getAudioContextConstructor();
      if (Ctx) {
        let tempCtx: AudioContext | null = null;
        try {
          tempCtx = new Ctx();
          const decoded = await tempCtx.decodeAudioData(bin.buffer.slice(0));
          if (decoded && decoded.duration > 0) {
            pcm = pcmFromAudioBuffer(decoded);
          }
        } catch {
          // fallback below
        } finally {
          if (tempCtx) await tempCtx.close().catch(() => {});
        }
      }
    }

    if (!pcm) {
      pcm = decodeWavBufferToPcm(bin.buffer);
      if (pcm && options?.audioContext) {
        const ab = options.audioContext.createBuffer(pcm.channels, pcm.length, pcm.sampleRate);
        for (let ch = 0; ch < pcm.channels; ch += 1) {
          ab.copyToChannel(new Float32Array(pcm.channelData[ch]), ch);
        }
        audioBuffer = ab;
      }
    }

    if (!pcm) return null;

    const entry: CacheEntry = { cacheKey, pcm, audioBuffer };
    decodedPcmCache.set(cacheKey, entry);
    return entry;
  })().finally(() => {
    inflightDecodeMap.delete(cacheKey);
  });

  inflightDecodeMap.set(cacheKey, work);
  return work;
}

export function createDefaultMultiVoiceSpeakers(): MultiVoiceSpeakerTrack[] {
  return [
    {
      speakerId: 'narrator',
      label: 'Narator (Dunia Aneh · Laki-laki)',
      roleType: 'narrator',
      voiceGender: 'male',
      order: 1,
      gapSec: 0.2,
      volume: 1.0,
      muted: false,
      solo: false,
      mediaId: null,
      fadeInSec: 0,
      fadeOutSec: 0,
      startOffsetSec: 0,
      trimInSec: 0,
      trimOutSec: null,
      pan: 0,
    },
    {
      speakerId: 'cast_kibo',
      label: 'Kibo',
      roleType: 'kibo',
      voiceGender: 'male',
      order: 2,
      gapSec: 0.15,
      volume: 1.0,
      muted: false,
      solo: false,
      mediaId: null,
      fadeInSec: 0,
      fadeOutSec: 0,
      startOffsetSec: 0,
      trimInSec: 0,
      trimOutSec: null,
      pan: -0.08,
    },
    {
      speakerId: 'cast_lumi',
      label: 'Lumi',
      roleType: 'lumi',
      voiceGender: 'female',
      order: 3,
      gapSec: 0.15,
      volume: 1.0,
      muted: false,
      solo: false,
      mediaId: null,
      fadeInSec: 0,
      fadeOutSec: 0,
      startOffsetSec: 0,
      trimInSec: 0,
      trimOutSec: null,
      pan: 0.08,
    },
  ];
}

export function ensureDefaultMultiVoiceSpeakers(
  existing: MultiVoiceSpeakerTrack[]
): MultiVoiceSpeakerTrack[] {
  if (existing.length > 0) return existing;
  return createDefaultMultiVoiceSpeakers();
}

export function computeEffectiveMixerGain(
  studio: EpisodeAudioStudioState,
  channel: 'vo_narrator' | 'vo_dialogue' | 'bgm' | 'sfx'
): number {
  const m = studio.mixer ?? DEFAULT_AUDIO_MIXER_STATE;
  if (m.masterMuted || m.masterVolume <= 0) return 0;

  let busGain = 1;
  if (channel === 'vo_narrator') {
    if (m.voMuted || m.narratorMuted) return 0;
    busGain = m.voVolume * m.narratorVolume;
  } else if (channel === 'vo_dialogue') {
    if (m.voMuted || m.characterDialogueMuted) return 0;
    busGain = m.voVolume * m.characterDialogueVolume;
  } else if (channel === 'bgm') {
    if (m.bgmMuted) return 0;
    busGain = m.bgmVolume;
  } else {
    if (m.sfxMuted) return 0;
    busGain = m.sfxVolume;
  }
  return Math.max(0, Math.min(1.5, m.masterVolume * busGain));
}

export function isMediaAssetReferencedInAudioStudio(
  studio: EpisodeAudioStudioState,
  mediaId: string
): boolean {
  if (studio.singleVo.mediaId === mediaId) return true;
  if (studio.speakers.some((sp) => sp.mediaId === mediaId)) return true;
  if (Object.values(studio.cueVoMap).some((mid) => mid === mediaId)) return true;
  if (studio.bgmTracks.some((tr) => tr.mediaId === mediaId)) return true;
  if (studio.sfxCues.some((c) => c.mediaId === mediaId)) return true;
  return false;
}

/**
 * Deletes an SFX cue while intentionally preserving the underlying audio asset
 * whenever another cue (or even library asset slot) still references it.
 */
export function removeSfxCueKeepSharedAsset(
  studio: EpisodeAudioStudioState,
  cueId: string,
  options?: { pruneUnreferencedAsset?: boolean }
): { nextStudio: EpisodeAudioStudioState; removedMediaId: string | null } {
  const target = studio.sfxCues.find((c) => c.id === cueId);
  const nextCues = studio.sfxCues.filter((c) => c.id !== cueId);
  const nextStudio: EpisodeAudioStudioState = {
    ...studio,
    sfxCues: nextCues,
  };

  if (
    options?.pruneUnreferencedAsset &&
    target?.mediaId &&
    !isMediaAssetReferencedInAudioStudio(nextStudio, target.mediaId)
  ) {
    const nextMediaAssets = { ...nextStudio.mediaAssets };
    delete nextMediaAssets[target.mediaId];
    return {
      nextStudio: { ...nextStudio, mediaAssets: nextMediaAssets },
      removedMediaId: target.mediaId,
    };
  }

  return { nextStudio, removedMediaId: null };
}

export function computeEnvelopeMultiplier(
  elapsedInTrackSec: number,
  trackDurationSec: number,
  fadeInSec: number,
  fadeOutSec: number
): number {
  let factor = 1;
  if (fadeInSec > 0 && elapsedInTrackSec < fadeInSec) {
    factor = Math.min(factor, Math.max(0, elapsedInTrackSec / fadeInSec));
  }
  if (fadeOutSec > 0 && trackDurationSec > 0) {
    const remaining = trackDurationSec - elapsedInTrackSec;
    if (remaining < fadeOutSec) {
      factor = Math.min(factor, Math.max(0, remaining / fadeOutSec));
    }
  }
  return Math.max(0, Math.min(1, factor));
}

// =============================================================================
// TIMESTAMP IMPORT (JSON / SRT / VTT) & LOCAL VOICE ALIGNMENT & MISMATCH
// =============================================================================

export interface ImportedTimestampSegment {
  cueId?: string;
  speakerId?: string;
  text: string;
  startSec: number;
  endSec: number;
  words?: CueWordTimestamp[];
}

export type TimestampImportResult =
  | {
      ok: true;
      format: 'json' | 'srt' | 'vtt';
      precision: 'word' | 'segment';
      segments: ImportedTimestampSegment[];
      wordCount: number;
    }
  | { ok: false; error: string };

function parseSrtVttTimecode(raw: string): number | null {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  let hours = 0;
  let minutes = 0;
  let seconds = 0;
  if (parts.length === 3) {
    hours = Number(parts[0]);
    minutes = Number(parts[1]);
    seconds = Number(parts[2]);
  } else {
    minutes = Number(parts[0]);
    seconds = Number(parts[1]);
  }
  if (![hours, minutes, seconds].every((n) => Number.isFinite(n) && n >= 0)) return null;
  return Number((hours * 3600 + minutes * 60 + seconds).toFixed(3));
}

export function parseTimestampImportText(rawText: string): TimestampImportResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: 'Teks atau file timestamp kosong.' };
  }

  // 1. JSON format (flat word array, cues array, or { segments / words })
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const toNum = (v: unknown): number | null =>
        typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Number(v.toFixed(3)) : null;

      const parseWords = (arr: unknown): CueWordTimestamp[] => {
        if (!Array.isArray(arr)) return [];
        const words: CueWordTimestamp[] = [];
        for (const item of arr) {
          if (!item || typeof item !== 'object') continue;
          const o = item as Record<string, unknown>;
          const word = String(o.word ?? o.text ?? o.token ?? '').trim();
          const s = toNum(o.startSec ?? o.start ?? o.startTime);
          const e = toNum(o.endSec ?? o.end ?? o.endTime);
          if (word && s !== null && e !== null && e >= s) {
            words.push({ word, startSec: s, endSec: Math.max(s + 0.04, e) });
          }
        }
        return words;
      };

      const segments: ImportedTimestampSegment[] = [];
      let totalWords = 0;

      if (Array.isArray(parsed)) {
        // Distinguish array of words vs array of segments
        const first = parsed[0] as Record<string, unknown> | undefined;
        if (first && typeof first === 'object' && ('word' in first || 'token' in first)) {
          const words = parseWords(parsed);
          if (words.length > 0) {
            segments.push({
              text: words.map((w) => w.word).join(' '),
              startSec: words[0].startSec,
              endSec: words[words.length - 1].endSec,
              words,
            });
            totalWords = words.length;
          }
        } else {
          for (const row of parsed) {
            if (!row || typeof row !== 'object') continue;
            const o = row as Record<string, unknown>;
            const words = parseWords(o.words ?? o.wordTimestamps);
            const s = toNum(o.startSec ?? o.start) ?? (words[0]?.startSec ?? null);
            const e = toNum(o.endSec ?? o.end) ?? (words[words.length - 1]?.endSec ?? null);
            const text = String(o.text ?? words.map((w) => w.word).join(' ')).trim();
            if (s !== null && e !== null && e > s) {
              segments.push({
                ...(typeof o.cueId === 'string' || typeof o.id === 'string'
                  ? { cueId: String(o.cueId ?? o.id) }
                  : {}),
                ...(typeof o.speakerId === 'string' ? { speakerId: o.speakerId } : {}),
                text,
                startSec: s,
                endSec: e,
                ...(words.length > 0 ? { words } : {}),
              });
              totalWords += words.length;
            }
          }
        }
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const rawSegs = Array.isArray(obj.segments)
          ? obj.segments
          : Array.isArray(obj.cues)
          ? obj.cues
          : null;
        if (rawSegs) {
          for (const row of rawSegs) {
            if (!row || typeof row !== 'object') continue;
            const o = row as Record<string, unknown>;
            const words = parseWords(o.words ?? o.wordTimestamps);
            const s = toNum(o.startSec ?? o.start) ?? (words[0]?.startSec ?? null);
            const e = toNum(o.endSec ?? o.end) ?? (words[words.length - 1]?.endSec ?? null);
            const text = String(o.text ?? words.map((w) => w.word).join(' ')).trim();
            if (s !== null && e !== null && e > s) {
              segments.push({
                ...(typeof o.cueId === 'string' || typeof o.id === 'string'
                  ? { cueId: String(o.cueId ?? o.id) }
                  : {}),
                ...(typeof o.speakerId === 'string' ? { speakerId: o.speakerId } : {}),
                text,
                startSec: s,
                endSec: e,
                ...(words.length > 0 ? { words } : {}),
              });
              totalWords += words.length;
            }
          }
        } else if (Array.isArray(obj.words ?? obj.wordTimestamps)) {
          const words = parseWords(obj.words ?? obj.wordTimestamps);
          if (words.length > 0) {
            segments.push({
              text: words.map((w) => w.word).join(' '),
              startSec: words[0].startSec,
              endSec: words[words.length - 1].endSec,
              words,
            });
            totalWords = words.length;
          }
        }
      }

      if (segments.length === 0) {
        return {
          ok: false,
          error: 'JSON tidak memuat segmen atau timestamp kata yang valid (butuh startSec/endSec).',
        };
      }

      return {
        ok: true,
        format: 'json',
        precision: totalWords > 0 ? 'word' : 'segment',
        segments,
        wordCount: totalWords,
      };
    } catch {
      return { ok: false, error: 'Format JSON timestamp tidak valid.' };
    }
  }

  // 2. SRT or WebVTT format
  const isVtt = /^WEBVTT/i.test(trimmed);
  const blocks = trimmed
    .replace(/\r\n/g, '\n')
    .replace(/^WEBVTT[^\n]*\n+/i, '')
    .split(/\n{2,}/);

  const segments: ImportedTimestampSegment[] = [];
  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx < 0) continue;
    const timeLine = lines[arrowIdx];
    const [leftRaw, rightRawWithMeta] = timeLine.split('-->');
    if (!leftRaw || !rightRawWithMeta) continue;
    const rightRaw = rightRawWithMeta.trim().split(/\s+/)[0];
    const startSec = parseSrtVttTimecode(leftRaw);
    const endSec = parseSrtVttTimecode(rightRaw);
    if (startSec === null || endSec === null || endSec <= startSec) continue;
    const textLines = lines.slice(arrowIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
    if (!textLines) continue;

    // If a single cue block contains a 1-2 word token, track as potential word timing too
    segments.push({
      text: textLines,
      startSec,
      endSec,
    });
  }

  if (segments.length === 0) {
    return {
      ok: false,
      error: `Tidak ditemukan timestamp valid (${isVtt ? 'WebVTT' : 'SRT'}).`,
    };
  }

  const allSingleOrPairWords = segments.every((s) => s.text.split(/\s+/).length <= 2);
  if (allSingleOrPairWords && segments.length >= 3) {
    return {
      ok: true,
      format: isVtt ? 'vtt' : 'srt',
      precision: 'word',
      segments: [
        {
          text: segments.map((s) => s.text).join(' '),
          startSec: segments[0].startSec,
          endSec: segments[segments.length - 1].endSec,
          words: segments.map((s) => ({
            word: s.text,
            startSec: s.startSec,
            endSec: s.endSec,
          })),
        },
      ],
      wordCount: segments.length,
    };
  }

  return {
    ok: true,
    format: isVtt ? 'vtt' : 'srt',
    precision: 'segment',
    segments,
    wordCount: 0,
  };
}

export function applyImportedTimestampsToCues(
  cues: EpisodeCueItem[],
  parsed: Extract<TimestampImportResult, { ok: true }>
): EpisodeCueItem[] {
  if (cues.length === 0) return cues;

  // Case A: Single flat stream of word timestamps spanning multiple cues
  if (
    parsed.segments.length === 1 &&
    parsed.segments[0].words &&
    parsed.segments[0].words.length > 0 &&
    cues.length > 1
  ) {
    const words = [...parsed.segments[0].words].sort((a, b) => a.startSec - b.startSec);
    let cursor = 0;
    return cues.map((cue, idx) => {
      const cueWordsCount = Math.max(1, cue.text.trim().split(/\s+/).filter(Boolean).length);
      const isLast = idx === cues.length - 1;
      const slice = isLast ? words.slice(cursor) : words.slice(cursor, cursor + cueWordsCount);
      cursor += slice.length;
      if (slice.length === 0) return cue;
      return {
        ...cue,
        startSec: slice[0].startSec,
        endSec: Math.max(slice[0].startSec + 0.15, slice[slice.length - 1].endSec),
        wordTimestamps: slice,
        timingSource: 'imported_timestamp',
      };
    });
  }

  // Case B: Segment-by-segment mapping (by cueId if supplied, else sequential)
  const byId = new Map<string, ImportedTimestampSegment>();
  for (const seg of parsed.segments) {
    if (seg.cueId) byId.set(seg.cueId, seg);
  }

  return cues.map((cue, idx) => {
    const seg = byId.get(cue.id) ?? parsed.segments[idx];
    if (!seg) return cue;
    const words = seg.words && seg.words.length > 0 ? seg.words : undefined;
    return {
      ...cue,
      startSec: seg.startSec,
      endSec: Math.max(seg.startSec + 0.15, seg.endSec),
      ...(words ? { wordTimestamps: words } : {}),
      timingSource: words ? 'imported_timestamp' : 'estimated_local',
    };
  });
}

export interface SpeechIslandInterval {
  startSec: number;
  endSec: number;
  durationSec: number;
  peakAmp: number;
}

/**
 * Local energy speech island detector operating strictly on real 30 Hz audio envelope peaks.
 */
export function analyzeLocalSpeechSegments(
  envelopePeaks: number[] | null | undefined,
  durationSec: number,
  threshold = 0.06,
  minGapSec = 0.2
): SpeechIslandInterval[] {
  if (!envelopePeaks || envelopePeaks.length === 0 || durationSec <= 0) return [];
  const stepSec = durationSec / envelopePeaks.length;
  const minGapBins = Math.max(1, Math.round(minGapSec / stepSec));

  const active = envelopePeaks.map((v) => v >= threshold);
  // Bridge tiny consonant pauses shorter than minGapBins
  let silentRun = 0;
  let inSpeech = false;
  for (let i = 0; i < active.length; i += 1) {
    if (active[i]) {
      if (inSpeech && silentRun > 0 && silentRun <= minGapBins) {
        for (let k = i - silentRun; k < i; k += 1) active[k] = true;
      }
      inSpeech = true;
      silentRun = 0;
    } else if (inSpeech) {
      silentRun += 1;
    }
  }

  const intervals: SpeechIslandInterval[] = [];
  let startIdx = -1;
  let maxAmp = 0;
  for (let i = 0; i < active.length; i += 1) {
    if (active[i]) {
      if (startIdx < 0) {
        startIdx = i;
        maxAmp = envelopePeaks[i];
      } else if (envelopePeaks[i] > maxAmp) {
        maxAmp = envelopePeaks[i];
      }
    } else if (startIdx >= 0) {
      const s = Number((startIdx * stepSec).toFixed(3));
      const e = Number((i * stepSec).toFixed(3));
      if (e - s >= 0.12) {
        intervals.push({
          startSec: s,
          endSec: e,
          durationSec: Number((e - s).toFixed(3)),
          peakAmp: Number(maxAmp.toFixed(3)),
        });
      }
      startIdx = -1;
      maxAmp = 0;
    }
  }
  if (startIdx >= 0) {
    const s = Number((startIdx * stepSec).toFixed(3));
    const e = Number(durationSec.toFixed(3));
    if (e - s >= 0.12) {
      intervals.push({
        startSec: s,
        endSec: e,
        durationSec: Number((e - s).toFixed(3)),
        peakAmp: Number(maxAmp.toFixed(3)),
      });
    }
  }
  return intervals;
}

export interface VoTimelineMismatchReport {
  hasVoAudio: boolean;
  voEffectiveDurationSec: number;
  voEndSec: number;
  timelineDurationSec: number;
  cueSpanEndSec: number;
  deltaVsTimelineSec: number;
  deltaVsCuesSec: number;
  hasMismatch: boolean;
  severity: 'ok' | 'info' | 'warning';
  message: string;
}

export function compareVoDurationWithTimeline(
  episode: KiboverseEpisodeRecord
): VoTimelineMismatchReport {
  const studio = episode.audioStudio;
  const timelineDurationSec = Number((episode.durationSec || 0).toFixed(3));
  const cueSpanEndSec =
    episode.cues.length > 0
      ? Number(Math.max(...episode.cues.map((c) => c.endSec)).toFixed(3))
      : 0;

  if (studio.voMode === 'single') {
    const meta = studio.singleVo.mediaId ? studio.mediaAssets[studio.singleVo.mediaId] : null;
    if (!meta || meta.durationSec <= 0) {
      return {
        hasVoAudio: false,
        voEffectiveDurationSec: 0,
        voEndSec: 0,
        timelineDurationSec,
        cueSpanEndSec,
        deltaVsTimelineSec: 0,
        deltaVsCuesSec: 0,
        hasMismatch: false,
        severity: 'info',
        message: 'Menunggu file VO Tunggal diunggah.',
      };
    }
    const trimIn = Math.max(0, studio.singleVo.trimInSec ?? 0);
    const trimOut =
      typeof studio.singleVo.trimOutSec === 'number' && studio.singleVo.trimOutSec > trimIn
        ? Math.min(meta.durationSec, studio.singleVo.trimOutSec)
        : meta.durationSec;
    const effDur = Math.max(0, Number((trimOut - trimIn).toFixed(3)));
    const voEnd = Number(((studio.singleVo.startOffsetSec || 0) + effDur).toFixed(3));
    const deltaVsTimeline = Number((voEnd - timelineDurationSec).toFixed(3));
    const deltaVsCues = cueSpanEndSec > 0 ? Number((voEnd - cueSpanEndSec).toFixed(3)) : 0;
    const maxAbsDiff = Math.max(Math.abs(deltaVsTimeline), Math.abs(deltaVsCues));
    const hasMismatch = maxAbsDiff > 0.35;

    let message = `VO Tunggal pas dengan timeline (${voEnd.toFixed(2)}s vs ${timelineDurationSec.toFixed(2)}s).`;
    if (deltaVsTimeline > 0.35) {
      message = `VO lebih panjang +${deltaVsTimeline.toFixed(2)}s daripada durasi visual (${timelineDurationSec.toFixed(2)}s). Pilih penyesuaian timeline atau trim tanpa mempercepat suara.`;
    } else if (deltaVsCues > 0.35) {
      message = `VO berakhir pada ${voEnd.toFixed(2)}s sedangkan cue subtitle terakhir berakhir ${cueSpanEndSec.toFixed(2)}s (selisih +${deltaVsCues.toFixed(2)}s).`;
    } else if (deltaVsCues < -0.35 && cueSpanEndSec > 0) {
      message = `VO lebih pendek ${Math.abs(deltaVsCues).toFixed(2)}s daripada naskah cue (${cueSpanEndSec.toFixed(2)}s).`;
    }

    return {
      hasVoAudio: true,
      voEffectiveDurationSec: effDur,
      voEndSec: voEnd,
      timelineDurationSec,
      cueSpanEndSec,
      deltaVsTimelineSec: deltaVsTimeline,
      deltaVsCuesSec: deltaVsCues,
      hasMismatch,
      severity: hasMismatch ? 'warning' : 'ok',
      message,
    };
  }

  // Multi-Voice inspection
  let activeSpeakerEnd = 0;
  let totalCueVoDur = 0;
  let hasAny = false;
  for (const cue of episode.cues) {
    const mappedId = studio.cueVoMap[cue.id] ?? cue.voAssetId;
    const meta = mappedId ? studio.mediaAssets[mappedId] : null;
    if (meta && meta.durationSec > 0) {
      hasAny = true;
      totalCueVoDur += meta.durationSec;
      activeSpeakerEnd = Math.max(activeSpeakerEnd, cue.startSec + meta.durationSec);
    }
  }
  for (const sp of studio.speakers) {
    const meta = sp.mediaId ? studio.mediaAssets[sp.mediaId] : null;
    if (meta && meta.durationSec > 0) {
      hasAny = true;
      const trimIn = Math.max(0, sp.trimInSec ?? 0);
      const trimOut =
        typeof sp.trimOutSec === 'number' && sp.trimOutSec > trimIn
          ? Math.min(meta.durationSec, sp.trimOutSec)
          : meta.durationSec;
      activeSpeakerEnd = Math.max(activeSpeakerEnd, (sp.startOffsetSec || 0) + (trimOut - trimIn));
    }
  }

  if (!hasAny) {
    return {
      hasVoAudio: false,
      voEffectiveDurationSec: 0,
      voEndSec: 0,
      timelineDurationSec,
      cueSpanEndSec,
      deltaVsTimelineSec: 0,
      deltaVsCuesSec: 0,
      hasMismatch: false,
      severity: 'info',
      message: 'Menunggu file Multi-Voice speaker atau per-cue diunggah.',
    };
  }

  const voEnd = Number(activeSpeakerEnd.toFixed(3));
  const deltaVsTimeline = Number((voEnd - timelineDurationSec).toFixed(3));
  const deltaVsCues = cueSpanEndSec > 0 ? Number((voEnd - cueSpanEndSec).toFixed(3)) : 0;
  const hasMismatch = deltaVsTimeline > 0.35 || Math.abs(deltaVsCues) > 0.45;

  return {
    hasVoAudio: true,
    voEffectiveDurationSec: Number(Math.max(voEnd, totalCueVoDur).toFixed(3)),
    voEndSec: voEnd,
    timelineDurationSec,
    cueSpanEndSec,
    deltaVsTimelineSec: deltaVsTimeline,
    deltaVsCuesSec: deltaVsCues,
    hasMismatch,
    severity: hasMismatch ? 'warning' : 'ok',
    message: hasMismatch
      ? `Estimasi akhir audio Multi-Voice (${voEnd.toFixed(2)}s) berbeda dari timeline (${timelineDurationSec.toFixed(2)}s, selisih ${deltaVsTimeline >= 0 ? '+' : ''}${deltaVsTimeline.toFixed(2)}s).`
      : `Audio Multi-Voice selaras dengan timeline (${timelineDurationSec.toFixed(2)}s).`,
  };
}

/**
 * Computes an explicit, previewable cue timing alignment proposal using local audio
 * envelope islands (Single VO) or actual per-cue file durations (Multi-Voice).
 * Marks cues honestly as 'estimated_local' (never claims word-level precision).
 */
export function buildLocalAlignedCuesProposal(episode: KiboverseEpisodeRecord): {
  cues: EpisodeCueItem[];
  note: string;
  usedEnergyIslands: boolean;
} {
  const cues = episode.cues;
  if (cues.length === 0) {
    return { cues, note: 'Belum ada cue naskah pada episode.', usedEnergyIslands: false };
  }
  const studio = episode.audioStudio;

  if (studio.voMode === 'single' && studio.singleVo.mediaId) {
    const meta = studio.mediaAssets[studio.singleVo.mediaId];
    if (!meta || meta.durationSec <= 0) {
      return { cues, note: 'File VO tunggal belum tersedia.', usedEnergyIslands: false };
    }
    const trimIn = Math.max(0, studio.singleVo.trimInSec ?? 0);
    const trimOut =
      typeof studio.singleVo.trimOutSec === 'number' && studio.singleVo.trimOutSec > trimIn
        ? Math.min(meta.durationSec, studio.singleVo.trimOutSec)
        : meta.durationSec;
    const effDur = Math.max(0.5, trimOut - trimIn);
    const voOffset = studio.singleVo.startOffsetSec || 0;

    // Detect energy islands inside the single VO
    const rawIslands = analyzeLocalSpeechSegments(meta.envelopePeaks, meta.durationSec, 0.055, 0.22);
    const trimmedIslands = rawIslands
      .filter((iv) => iv.endSec > trimIn && iv.startSec < trimOut)
      .map((iv) => ({
        startSec: Number((voOffset + Math.max(trimIn, iv.startSec) - trimIn).toFixed(3)),
        endSec: Number((voOffset + Math.min(trimOut, iv.endSec) - trimIn).toFixed(3)),
      }));

    if (trimmedIslands.length === cues.length) {
      const nextCues = cues.map((c, idx) => ({
        ...c,
        startSec: trimmedIslands[idx].startSec,
        endSec: Math.max(trimmedIslands[idx].startSec + 0.2, trimmedIslands[idx].endSec),
        voSourceStartSec: Number((trimIn + trimmedIslands[idx].startSec - voOffset).toFixed(3)),
        timingSource: 'estimated_local' as const,
      }));
      return {
        cues: nextCues,
        note: `Cocok tepat ${cues.length} segmen ucapan dari energi VO lokal (label: estimasi lokal).`,
        usedEnergyIslands: true,
      };
    }

    // Proportional word-weighted fit inside active speech span [speechStart, speechEnd]
    const spanStart =
      trimmedIslands.length > 0 ? trimmedIslands[0].startSec : voOffset;
    const spanEnd =
      trimmedIslands.length > 0
        ? trimmedIslands[trimmedIslands.length - 1].endSec
        : voOffset + effDur;
    const totalSpan = Math.max(0.5, spanEnd - spanStart);
    const weights = cues.map((c) => Math.max(1, c.text.trim().split(/\s+/).filter(Boolean).length));
    const totalWeight = weights.reduce((a, b) => a + b, 0);

    let cursor = spanStart;
    const nextCues = cues.map((c, idx) => {
      const share = (weights[idx] / totalWeight) * totalSpan;
      const startSec = Number(cursor.toFixed(3));
      const endSec = Number((idx === cues.length - 1 ? spanEnd : cursor + share).toFixed(3));
      cursor = endSec;
      return {
        ...c,
        startSec,
        endSec: Math.max(startSec + 0.2, endSec),
        voSourceStartSec: Number((trimIn + startSec - voOffset).toFixed(3)),
        timingSource: 'estimated_local' as const,
      };
    });

    return {
      cues: nextCues,
      note: `Cue disebar berdasarkan bobot kata dalam rentang VO aktif ${spanStart.toFixed(2)}s–${spanEnd.toFixed(2)}s (label: estimasi lokal).`,
      usedEnergyIslands: trimmedIslands.length > 0,
    };
  }

  // Multi-Voice sequential fit by actual per-cue or speaker durations
  let cursor = 0;
  const nextCues = cues.map((c) => {
    const mappedId = studio.cueVoMap[c.id] ?? c.voAssetId;
    const cueMeta = mappedId ? studio.mediaAssets[mappedId] : null;
    const sp = studio.speakers.find((s) => s.speakerId === c.speakerId);
    const gap = Math.max(0.05, sp?.gapSec ?? 0.15);
    const plannedDur = Math.max(0.3, c.endSec - c.startSec);
    const trimIn = Math.max(0, c.voTrimInSec ?? 0);
    const cueMetaDur = cueMeta
      ? Math.max(
          0.2,
          (typeof c.voTrimOutSec === 'number' && c.voTrimOutSec > trimIn
            ? Math.min(cueMeta.durationSec, c.voTrimOutSec)
            : cueMeta.durationSec) - trimIn
        )
      : plannedDur;
    const startSec = Number(Math.max(cursor, c.startSec).toFixed(3));
    const endSec = Number((startSec + cueMetaDur).toFixed(3));
    cursor = endSec + gap;
    return {
      ...c,
      startSec,
      endSec,
      timingSource: cueMeta ? ('estimated_local' as const) : c.timingSource ?? 'planned',
    };
  });

  return {
    cues: nextCues,
    note: 'Cue Multi-Voice disusun ulang mengikuti durasi file cue & jeda pembicara (label: estimasi lokal).',
    usedEnergyIslands: false,
  };
}

/**
 * Explicitly extends the final shot (or creates/adjusts timeline bounds) so that
 * episode visual duration covers the full VO audio without clipping narration.
 */
export function fitTimelineToVoDuration(episode: KiboverseEpisodeRecord): KiboverseEpisodeRecord {
  const report = compareVoDurationWithTimeline(episode);
  if (!report.hasVoAudio || report.voEndSec <= 0) return episode;

  const targetSec = Number(Math.max(report.voEndSec, report.cueSpanEndSec).toFixed(3));
  const lastSceneIdx = episode.scenes.length - 1;
  let nextScenes = episode.scenes;

  if (lastSceneIdx >= 0) {
    const lastScene = episode.scenes[lastSceneIdx];
    const lastShotIdx = lastScene.shots.length - 1;
    if (lastShotIdx >= 0) {
      const currentTotalShotsSec = episode.scenes.reduce(
        (acc, sc) => acc + sc.shots.reduce((s, sh) => s + Math.max(0.1, sh.durationSec), 0),
        0
      );
      const diff = targetSec - currentTotalShotsSec;
      if (diff > 0.01) {
        nextScenes = episode.scenes.map((sc, sIdx) => {
          if (sIdx !== lastSceneIdx) return sc;
          return {
            ...sc,
            shots: sc.shots.map((sh, shIdx) =>
              shIdx === lastShotIdx
                ? { ...sh, durationSec: Number((sh.durationSec + diff).toFixed(3)) }
                : sh
            ),
          };
        });
      }
    }
  }

  const tl = recomputeEpisodeTimeline(nextScenes, episode.cues, episode.audioStudio);
  return {
    ...episode,
    scenes: tl.scenes,
    cues: tl.cues,
    durationSec: Math.max(tl.durationSec, targetSec),
  };
}

// =============================================================================
// SHARED DETERMINISTIC AUDIO EVALUATION GRAPH (PREVIEW & OFFLINE MIX IDENTICAL)
// =============================================================================

export interface ScheduledAudioEvent {
  eventKey: string;
  layer: 'vo' | 'bgm' | 'sfx';
  subChannel: 'vo_narrator' | 'vo_dialogue' | 'bgm' | 'sfx';
  mediaId: string;
  speakerId?: string;
  cueId?: string;
  episodeStartSec: number;
  episodeEndSec: number;
  sourceStartSec: number;
  gain: number;
  fadeInSec: number;
  fadeOutSec: number;
  pan: number;
  mono: boolean;
  /** True when BGM ducking envelope should apply during active VO intervals */
  applyDucking: boolean;
}

export interface VoSpeechWindow {
  startSec: number;
  endSec: number;
}

export interface EpisodeAudioSchedule {
  totalDurationSec: number;
  events: ScheduledAudioEvent[];
  voWindows: VoSpeechWindow[];
  duckingEnabled: boolean;
  duckingAmount: number;
  limiterEnabled: boolean;
  hasSolo: boolean;
  missingReferences: Array<{
    layer: 'vo' | 'bgm' | 'sfx';
    label: string;
    mediaId: string | null;
    reason: string;
  }>;
}

export function buildEpisodeAudioSchedule(episode: KiboverseEpisodeRecord): EpisodeAudioSchedule {
  const studio = episode.audioStudio;
  const mixer = { ...DEFAULT_AUDIO_MIXER_STATE, ...studio.mixer };
  const totalDurationSec = Math.max(0, Number((episode.durationSec || 0).toFixed(3)));
  const events: ScheduledAudioEvent[] = [];
  const voWindows: VoSpeechWindow[] = [];
  const missingReferences: EpisodeAudioSchedule['missingReferences'] = [];

  const anyItemSolo =
    studio.speakers.some((s) => Boolean(s.solo)) ||
    studio.bgmTracks.some((b) => Boolean(b.solo)) ||
    studio.sfxCues.some((c) => Boolean(c.solo));
  const soloLayer = mixer.soloLayer && mixer.soloLayer !== 'none' ? mixer.soloLayer : null;
  const hasSolo = Boolean(soloLayer || anyItemSolo);

  const isLayerAllowed = (layer: 'vo' | 'bgm' | 'sfx', itemSolo?: boolean): boolean => {
    if (!hasSolo) return true;
    if (anyItemSolo) return Boolean(itemSolo);
    return soloLayer === layer;
  };

  // 1. VO LAYER
  if (studio.voMode === 'single') {
    const sv = studio.singleVo;
    if (sv.mediaId && !sv.muted) {
      const meta = studio.mediaAssets[sv.mediaId];
      if (!meta || meta.missingMedia || meta.durationSec <= 0) {
        missingReferences.push({
          layer: 'vo',
          label: 'VO Tunggal',
          mediaId: sv.mediaId,
          reason: meta?.missingReason || 'Asset audio VO Tunggal tidak ditemukan atau rusak.',
        });
      } else if (isLayerAllowed('vo', false) && totalDurationSec > 0) {
        const trimIn = Math.max(0, Math.min(meta.durationSec - 0.05, sv.trimInSec ?? 0));
        const trimOut =
          typeof sv.trimOutSec === 'number' && sv.trimOutSec > trimIn
            ? Math.min(meta.durationSec, sv.trimOutSec)
            : meta.durationSec;
        const trimmedDur = Math.max(0, trimOut - trimIn);
        const epStart = Math.max(0, sv.startOffsetSec || 0);
        const epEnd = Math.min(totalDurationSec, epStart + trimmedDur);
        const gain = computeEffectiveMixerGain(studio, 'vo_narrator') * clampGain(sv.volume);

        if (epEnd - epStart > 0.01 && gain > 0) {
          events.push({
            eventKey: 'single_vo',
            layer: 'vo',
            subChannel: 'vo_narrator',
            mediaId: sv.mediaId,
            episodeStartSec: Number(epStart.toFixed(4)),
            episodeEndSec: Number(epEnd.toFixed(4)),
            sourceStartSec: Number(trimIn.toFixed(4)),
            gain,
            fadeInSec: Math.max(0, sv.fadeInSec || 0),
            fadeOutSec: Math.max(0, sv.fadeOutSec || 0),
            pan: mixer.voMono ? 0 : clampPan(sv.pan ?? mixer.voPan),
            mono: Boolean(mixer.voMono),
            applyDucking: false,
          });
          // Collect actual speech islands or full span for BGM ducking
          const islands = analyzeLocalSpeechSegments(meta.envelopePeaks, meta.durationSec, 0.05, 0.25);
          if (islands.length > 0) {
            for (const iv of islands) {
              if (iv.endSec <= trimIn || iv.startSec >= trimOut) continue;
              const s = Math.max(epStart, epStart + (iv.startSec - trimIn));
              const e = Math.min(epEnd, epStart + (iv.endSec - trimIn));
              if (e > s) voWindows.push({ startSec: s, endSec: e });
            }
          } else {
            voWindows.push({ startSec: epStart, endSec: epEnd });
          }
        }
      }
    }
  } else {
    // Multi-Voice Cast Mode: schedule strictly per active cue without duplicating same stem simultaneously
    const sortedCues = [...episode.cues].sort((a, b) => a.startSec - b.startSec);
    const cueCountBySpeaker = new Map<string, number>();
    for (const c of sortedCues) {
      cueCountBySpeaker.set(c.speakerId, (cueCountBySpeaker.get(c.speakerId) || 0) + 1);
    }

    for (const cue of sortedCues) {
      if (cue.voMuted) continue;
      const mappedCueId = studio.cueVoMap[cue.id] ?? cue.voAssetId ?? null;
      const speaker = studio.speakers.find((sp) => sp.speakerId === cue.speakerId) ?? null;
      if (speaker?.muted) continue;

      const mediaId = mappedCueId || speaker?.mediaId || null;
      if (!mediaId) continue;

      const meta = studio.mediaAssets[mediaId];
      if (!meta || meta.missingMedia || meta.durationSec <= 0) {
        missingReferences.push({
          layer: 'vo',
          label: `Cue VO (${cue.speakerName})`,
          mediaId,
          reason: meta?.missingReason || `File audio VO untuk ${cue.speakerName} tidak ditemukan.`,
        });
        continue;
      }

      if (!isLayerAllowed('vo', Boolean(speaker?.solo)) || totalDurationSec <= 0) continue;

      const isPerCueFile = Boolean(mappedCueId);
      const trimIn = isPerCueFile
        ? Math.max(0, cue.voTrimInSec ?? 0)
        : Math.max(0, cue.voTrimInSec ?? speaker?.trimInSec ?? 0);
      const trimOutRaw = isPerCueFile
        ? cue.voTrimOutSec
        : cue.voTrimOutSec ?? speaker?.trimOutSec;
      const trimOut =
        typeof trimOutRaw === 'number' && trimOutRaw > trimIn
          ? Math.min(meta.durationSec, trimOutRaw)
          : meta.durationSec;

      let sourceStart = trimIn;
      if (!isPerCueFile && speaker) {
        const spCueCount = cueCountBySpeaker.get(cue.speakerId) || 1;
        if (typeof cue.voSourceStartSec === 'number' && Number.isFinite(cue.voSourceStartSec)) {
          sourceStart = Math.max(trimIn, cue.voSourceStartSec);
        } else if (spCueCount > 1 && meta.durationSec > cue.endSec - cue.startSec + 0.75) {
          // Long multi-cue speaker stem mapped along episode time
          sourceStart = Math.max(trimIn, trimIn + Math.max(0, cue.startSec - (speaker.startOffsetSec || 0)));
        }
      }

      const availableSourceDur = Math.max(0, trimOut - sourceStart);
      if (availableSourceDur <= 0.01) continue;

      const epStart = Math.max(0, cue.startSec);
      const cueSpan = Math.max(0.05, cue.endSec - cue.startSec);
      const playableDur = Math.min(cueSpan, availableSourceDur);
      const epEnd = Math.min(totalDurationSec, epStart + playableDur);
      if (epEnd - epStart <= 0.01) continue;

      const channel: 'vo_narrator' | 'vo_dialogue' =
        cue.kind === 'narration' ? 'vo_narrator' : 'vo_dialogue';
      const gain =
        computeEffectiveMixerGain(studio, channel) *
        clampGain(speaker?.volume ?? 1) *
        clampGain(cue.voGain ?? 1);

      if (gain <= 0) continue;

      events.push({
        eventKey: `cue_vo_${cue.id}`,
        layer: 'vo',
        subChannel: channel,
        mediaId,
        speakerId: cue.speakerId,
        cueId: cue.id,
        episodeStartSec: Number(epStart.toFixed(4)),
        episodeEndSec: Number(epEnd.toFixed(4)),
        sourceStartSec: Number(sourceStart.toFixed(4)),
        gain,
        fadeInSec: Math.max(0, cue.voFadeInSec ?? speaker?.fadeInSec ?? 0),
        fadeOutSec: Math.max(0, cue.voFadeOutSec ?? speaker?.fadeOutSec ?? 0),
        pan: mixer.voMono ? 0 : clampPan(cue.voPan ?? speaker?.pan ?? mixer.voPan),
        mono: Boolean(mixer.voMono),
        applyDucking: false,
      });
      voWindows.push({ startSec: epStart, endSec: epEnd });
    }
  }

  // 2. BGM LAYER (with trim, start/end clamp, and loop crossfades without exceeding durationSec)
  for (const track of studio.bgmTracks) {
    if (track.muted) continue;
    if (!track.mediaId || track.missingMedia) {
      missingReferences.push({
        layer: 'bgm',
        label: track.title || 'BGM',
        mediaId: track.mediaId,
        reason: 'Slot BGM aktif belum memiliki file audio lokal.',
      });
      continue;
    }
    const meta = studio.mediaAssets[track.mediaId];
    if (!meta || meta.missingMedia || meta.durationSec <= 0) {
      missingReferences.push({
        layer: 'bgm',
        label: track.title || 'BGM',
        mediaId: track.mediaId,
        reason: meta?.missingReason || 'Asset audio BGM rusak atau hilang.',
      });
      continue;
    }
    if (!isLayerAllowed('bgm', Boolean(track.solo)) || totalDurationSec <= 0) continue;

    const gain = computeEffectiveMixerGain(studio, 'bgm') * clampGain(track.volume, 1);
    if (gain <= 0) continue;

    const trimIn = Math.max(0, Math.min(meta.durationSec - 0.05, track.trimInSec ?? 0));
    const trimOut =
      typeof track.trimOutSec === 'number' && track.trimOutSec > trimIn
        ? Math.min(meta.durationSec, track.trimOutSec)
        : meta.durationSec;
    const loopBodyDur = Math.max(0.1, trimOut - trimIn);
    const trackStart = Math.max(0, track.startSec || 0);
    const trackMaxSpan = track.loop
      ? Math.max(0, totalDurationSec - trackStart)
      : Math.max(0.1, track.durationSec || loopBodyDur);
    const trackEnd = Math.min(totalDurationSec, trackStart + trackMaxSpan);
    if (trackEnd - trackStart <= 0.01) continue;

    const crossfadeSec = track.loop
      ? Math.min(loopBodyDur * 0.35, Math.max(0, track.loopCrossfadeSec ?? 0.35))
      : 0;
    const initialOffset = Math.max(0, track.offsetSec || 0) % loopBodyDur;

    let cursor = trackStart;
    let segIdx = 0;
    while (cursor < trackEnd - 0.005) {
      const segSrcStart = trimIn + (segIdx === 0 ? initialOffset : 0);
      const segSrcAvail = Math.max(0.05, trimOut - segSrcStart);
      const segEnd = Math.min(trackEnd, cursor + segSrcAvail);
      const isFirst = segIdx === 0;
      const isLast = segEnd >= trackEnd - 0.005 || !track.loop;

      const fadeInSec = isFirst ? Math.max(0, track.fadeInSec || 0) : crossfadeSec;
      const fadeOutSec = isLast
        ? Math.max(0, track.fadeOutSec || 0)
        : crossfadeSec;

      events.push({
        eventKey: `bgm_${track.id}_seg${segIdx}`,
        layer: 'bgm',
        subChannel: 'bgm',
        mediaId: track.mediaId,
        episodeStartSec: Number(cursor.toFixed(4)),
        episodeEndSec: Number(segEnd.toFixed(4)),
        sourceStartSec: Number(segSrcStart.toFixed(4)),
        gain,
        fadeInSec,
        fadeOutSec,
        pan: 0,
        mono: false,
        applyDucking: true,
      });

      if (!track.loop || isLast) break;
      const advance = Math.max(0.05, segEnd - cursor - crossfadeSec);
      cursor += advance;
      segIdx += 1;
      if (segIdx > 120) break; // safety guard
    }
  }

  // 3. SFX LAYER (strictly clamped to episode.durationSec)
  for (const sfx of studio.sfxCues) {
    if (sfx.muted) continue;
    if (!sfx.mediaId || sfx.missingMedia) {
      missingReferences.push({
        layer: 'sfx',
        label: sfx.label || 'SFX',
        mediaId: sfx.mediaId,
        reason: 'Cue SFX aktif belum memiliki file audio lokal.',
      });
      continue;
    }
    const meta = studio.mediaAssets[sfx.mediaId];
    if (!meta || meta.missingMedia || meta.durationSec <= 0) {
      missingReferences.push({
        layer: 'sfx',
        label: sfx.label || 'SFX',
        mediaId: sfx.mediaId,
        reason: meta?.missingReason || 'Asset audio SFX rusak atau hilang.',
      });
      continue;
    }
    if (!isLayerAllowed('sfx', Boolean(sfx.solo)) || totalDurationSec <= 0) continue;

    const gain = computeEffectiveMixerGain(studio, 'sfx') * clampGain(sfx.gain, 1.5);
    if (gain <= 0) continue;

    const trimIn = Math.max(0, Math.min(meta.durationSec - 0.02, sfx.trimInSec ?? 0));
    const trimOut =
      typeof sfx.trimOutSec === 'number' && sfx.trimOutSec > trimIn
        ? Math.min(meta.durationSec, sfx.trimOutSec)
        : meta.durationSec;
    const trimmedDur = Math.max(0.05, trimOut - trimIn);
    const cueDur = sfx.durationSec > 0 ? Math.min(sfx.durationSec, trimmedDur) : trimmedDur;

    const epStart = Math.max(0, sfx.startSec);
    const epEnd = Math.min(totalDurationSec, epStart + cueDur);
    if (epEnd - epStart <= 0.01) continue;

    events.push({
      eventKey: `sfx_${sfx.id}`,
      layer: 'sfx',
      subChannel: 'sfx',
      mediaId: sfx.mediaId,
      cueId: sfx.id,
      episodeStartSec: Number(epStart.toFixed(4)),
      episodeEndSec: Number(epEnd.toFixed(4)),
      sourceStartSec: Number(trimIn.toFixed(4)),
      gain,
      fadeInSec: Math.max(0, sfx.fadeInSec ?? 0),
      fadeOutSec: Math.max(0, sfx.fadeOutSec ?? 0),
      pan: clampPan(sfx.pan),
      mono: false,
      applyDucking: false,
    });
  }

  return {
    totalDurationSec,
    events,
    voWindows,
    duckingEnabled: mixer.bgmDuckingEnabled ?? true,
    duckingAmount: clampNumber(mixer.bgmDuckingAmount ?? 0.45, 0, 0.85),
    limiterEnabled: mixer.limiterEnabled ?? true,
    hasSolo,
    missingReferences,
  };
}

/**
 * Evaluates smooth BGM ducking multiplier (attack 120ms, release 250ms) during active VO windows.
 */
export function evaluateBgmDuckingMultiplier(
  episodeTimeSec: number,
  voWindows: VoSpeechWindow[],
  duckingEnabled: boolean,
  duckingAmount: number
): number {
  if (!duckingEnabled || duckingAmount <= 0 || voWindows.length === 0) return 1;
  const attackSec = 0.12;
  const releaseSec = 0.25;
  let maxDuckStrength = 0;

  for (const w of voWindows) {
    if (episodeTimeSec >= w.startSec && episodeTimeSec <= w.endSec) {
      maxDuckStrength = 1;
      break;
    }
    if (episodeTimeSec >= w.startSec - attackSec && episodeTimeSec < w.startSec) {
      const t = 1 - (w.startSec - episodeTimeSec) / attackSec;
      if (t > maxDuckStrength) maxDuckStrength = t;
    } else if (episodeTimeSec > w.endSec && episodeTimeSec <= w.endSec + releaseSec) {
      const t = 1 - (episodeTimeSec - w.endSec) / releaseSec;
      if (t > maxDuckStrength) maxDuckStrength = t;
    }
  }

  return Math.max(0.08, 1 - duckingAmount * maxDuckStrength);
}

export function evaluateScheduledEventGainAtTime(
  event: ScheduledAudioEvent,
  episodeTimeSec: number,
  voWindows: VoSpeechWindow[],
  duckingEnabled: boolean,
  duckingAmount: number
): number {
  if (episodeTimeSec < event.episodeStartSec || episodeTimeSec > event.episodeEndSec) return 0;
  const elapsed = episodeTimeSec - event.episodeStartSec;
  const dur = Math.max(0.001, event.episodeEndSec - event.episodeStartSec);
  const env = computeEnvelopeMultiplier(elapsed, dur, event.fadeInSec, event.fadeOutSec);
  const duck = event.applyDucking
    ? evaluateBgmDuckingMultiplier(episodeTimeSec, voWindows, duckingEnabled, duckingAmount)
    : 1;
  return event.gain * env * duck;
}

// =============================================================================
// DETERMINISTIC LIP-SYNC EVALUATOR (SPEAKER-ISOLATED, SEEK-CONSISTENT)
// =============================================================================

export interface DeterministicActorLipSyncState {
  active: boolean;
  cueId: string | null;
  mouthOpen: number;
  mouthO: number;
  mouthSmile: number;
  envelopeAmp: number;
  sourceTimeSec: number;
  hasRealAudio: boolean;
}

function sampleEnvelopePeaksAtTime(
  envelopePeaks: number[] | null | undefined,
  durationSec: number,
  timeSec: number
): number {
  if (!envelopePeaks || envelopePeaks.length === 0 || durationSec <= 0) return 0;
  if (timeSec < 0 || timeSec > durationSec) return 0;
  const pos = (timeSec / durationSec) * (envelopePeaks.length - 1);
  const idx0 = Math.max(0, Math.min(envelopePeaks.length - 1, Math.floor(pos)));
  const idx1 = Math.max(0, Math.min(envelopePeaks.length - 1, idx0 + 1));
  const frac = pos - idx0;
  return envelopePeaks[idx0] * (1 - frac) + envelopePeaks[idx1] * frac;
}

/**
 * Deterministically evaluates lip-sync per actorId at `playheadSec`.
 * - Off-screen narration (`kind === 'narration' && speakerId === 'narrator'`) NEVER drives character mouths.
 * - Dialogue (or narration explicitly assigned to a castId) drives ONLY the speaking actor's mouth
 *   using decoded 30 Hz `envelopePeaks` at mapped source audio time.
 * - Silence/pause returns neutral closed mouth (mouthOpen = 0).
 * - Identical playheadSec (on Seek / Replay / Loop) produces byte-exact identical mouth pose.
 */
export function evaluateDeterministicLipSyncForActors(
  episode: KiboverseEpisodeRecord | null,
  playheadSec: number
): Map<string, DeterministicActorLipSyncState> {
  const result = new Map<string, DeterministicActorLipSyncState>();
  if (!episode) return result;

  const castIds = new Set(episode.cast.map((m) => m.castId));
  // Initialize every visible cast member to silent/closed baseline when episode has cues
  if (episode.cues.length > 0) {
    for (const castId of castIds) {
      result.set(castId, {
        active: true,
        cueId: null,
        mouthOpen: 0,
        mouthO: 0,
        mouthSmile: 0,
        envelopeAmp: 0,
        sourceTimeSec: 0,
        hasRealAudio: false,
      });
    }
  }

  const activeCues = episode.cues.filter(
    (c) => playheadSec >= c.startSec && playheadSec <= c.endSec
  );
  if (activeCues.length === 0) return result;

  const studio = episode.audioStudio;
  const schedule = buildEpisodeAudioSchedule(episode);

  for (const cue of activeCues) {
    // Off-screen narration stays off-screen unless explicitly bound to an actual cast actor
    if (cue.kind === 'narration' && !castIds.has(cue.speakerId)) {
      continue;
    }
    if (!castIds.has(cue.speakerId)) {
      continue;
    }

    // Check scheduled VO event (Multi-Voice cue/speaker stem, or Single VO full track)
    let matchedEvent: ScheduledAudioEvent | undefined = schedule.events.find(
      (ev) => ev.layer === 'vo' && ev.cueId === cue.id
    );
    if (!matchedEvent && studio.voMode === 'single') {
      matchedEvent = schedule.events.find((ev) => ev.eventKey === 'single_vo');
    }

    let envAmp = 0;
    let sourceTimeSec = 0;
    let hasRealAudio = false;

    if (
      matchedEvent &&
      playheadSec >= matchedEvent.episodeStartSec &&
      playheadSec <= matchedEvent.episodeEndSec
    ) {
      const meta = studio.mediaAssets[matchedEvent.mediaId];
      if (meta && meta.durationSec > 0 && meta.envelopePeaks && meta.envelopePeaks.length > 0) {
        hasRealAudio = true;
        sourceTimeSec =
          matchedEvent.sourceStartSec + (playheadSec - matchedEvent.episodeStartSec);
        envAmp = sampleEnvelopePeaksAtTime(meta.envelopePeaks, meta.durationSec, sourceTimeSec);
      }
    }

    // Noise/silence gate: < 0.045 means silence -> closed mouth
    if (!hasRealAudio || envAmp < 0.045) {
      result.set(cue.speakerId, {
        active: true,
        cueId: cue.id,
        mouthOpen: 0,
        mouthO: 0,
        mouthSmile: 0,
        envelopeAmp: envAmp,
        sourceTimeSec,
        hasRealAudio,
      });
      continue;
    }

    // Deterministic syllable mouth shaping directly from real audio amplitude & local time phase
    const norm = Math.min(1, Math.max(0, (envAmp - 0.045) / 0.55));
    const roundness = Math.max(0, Math.sin(sourceTimeSec * 9.5 + 0.4)) * norm * 0.34;
    const smileWave = 0.25 + (Math.sin(sourceTimeSec * 5.2) * 0.5 + 0.5) * 0.25;

    result.set(cue.speakerId, {
      active: true,
      cueId: cue.id,
      mouthOpen: Number(Math.min(0.95, 0.14 + norm * 0.78).toFixed(3)),
      mouthO: Number(roundness.toFixed(3)),
      mouthSmile: Number(smileWave.toFixed(3)),
      envelopeAmp: Number(envAmp.toFixed(3)),
      sourceTimeSec: Number(sourceTimeSec.toFixed(3)),
      hasRealAudio: true,
    });
  }

  return result;
}

// =============================================================================
// UNIFIED WEB AUDIO TIMELINE PLAYBACK ENGINE (SINGLE CLOCK + PEAK METER)
// =============================================================================

export interface LiveAudioMeterSnapshot {
  peakLeftLinear: number;
  peakRightLinear: number;
  peakLeftDbfs: number;
  peakRightDbfs: number;
  clipping: boolean;
  contextState: AudioContextState | 'unavailable';
  activeSourceCount: number;
}

interface ActiveBufferNodeRecord {
  event: ScheduledAudioEvent;
  source: AudioBufferSourceNode;
  gainNode: GainNode;
  pannerNode: StereoPannerNode | null;
  ctxStartTime: number;
  startEpisodeSec: number;
  playbackSpeed: number;
}

export class EpisodeAudioPlayerController {
  private audioCtx: AudioContext | null = null;
  private masterGainNode: GainNode | null = null;
  private limiterNode: DynamicsCompressorNode | null = null;
  private analyserLeft: AnalyserNode | null = null;
  private analyserRight: AnalyserNode | null = null;
  private meterFloatLeft = new Float32Array(256);
  private meterFloatRight = new Float32Array(256);

  private activeBufferNodes = new Map<string, ActiveBufferNodeRecord>();
  private activeFallbackElements = new Map<string, { audio: HTMLAudioElement; event: ScheduledAudioEvent }>();
  private pendingEventLoads = new Set<string>();

  private urlCache = new Map<string, string>();
  private urlLoadingPromises = new Map<string, Promise<string | null>>();

  private auditionBufferSource: AudioBufferSourceNode | null = null;
  private auditionAudioEl: HTMLAudioElement | null = null;
  private auditionMediaId: string | null = null;
  private onAuditionEndedCallback: (() => void) | null = null;

  private playbackEpoch = 0;
  private isPlayingState = false;
  private latestEpisode: KiboverseEpisodeRecord | null = null;
  private latestSchedule: EpisodeAudioSchedule | null = null;
  private latestSpeed = 1;
  private clockAnchor: { ctxTime: number; episodeSec: number; speed: number } | null = null;
  private playbackNotice: string | null = null;
  private meterPeakHoldLeft = 0;
  private meterPeakHoldRight = 0;
  private meterClipHoldUntil = 0;

  private ensureAudioGraph(): AudioContext | null {
    const Ctx = getAudioContextConstructor();
    if (!Ctx) return null;
    if (!this.audioCtx) {
      try {
        const ctx = new Ctx();
        const master = ctx.createGain();
        master.gain.value = 1;

        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = LIMITER_THRESHOLD_DBFS;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.08;

        const splitter = ctx.createChannelSplitter(2);
        const aL = ctx.createAnalyser();
        const aR = ctx.createAnalyser();
        aL.fftSize = 256;
        aR.fftSize = 256;

        master.connect(limiter);
        limiter.connect(ctx.destination);
        limiter.connect(splitter);
        splitter.connect(aL, 0);
        splitter.connect(aR, 1);

        this.audioCtx = ctx;
        this.masterGainNode = master;
        this.limiterNode = limiter;
        this.analyserLeft = aL;
        this.analyserRight = aR;
      } catch {
        this.playbackNotice = 'Browser menolak inisialisasi AudioContext.';
        return null;
      }
    }
    return this.audioCtx;
  }

  /**
   * Must be called synchronously inside user Play click/tap handler for Safari & iOS autoplay unlock.
   */
  public async unlockOnUserGesture(): Promise<AudioContextState | 'unavailable'> {
    const ctx = this.ensureAudioGraph();
    if (!ctx) return 'unavailable';
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
        // Play 1 silent sample to fully unlock iOS WebKit audio hardware
        const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        this.playbackNotice = 'Audio menunggu izin interaksi browser (klik Play lagi bila perlu).';
      }
    }
    if (ctx.state === 'running') {
      this.playbackNotice = null;
    }
    return ctx.state;
  }

  public getAudioContextState(): AudioContextState | 'unavailable' {
    return this.audioCtx ? this.audioCtx.state : 'unavailable';
  }

  public getPlaybackNotice(): string | null {
    if (this.audioCtx && this.audioCtx.state === 'suspended' && this.isPlayingState) {
      return 'AudioContext dalam status suspended (Safari/autoplay). Klik tombol PLAY sekali lagi untuk membuka suara.';
    }
    return this.playbackNotice;
  }

  public setOnAuditionEnded(cb: (() => void) | null): void {
    this.onAuditionEndedCallback = cb;
  }

  public getActiveAuditionMediaId(): string | null {
    return this.auditionMediaId;
  }

  /**
   * Returns current episode time derived from the single running AudioContext hardware clock
   * whenever audio nodes are playing cleanly. Returns null if no clock anchor is active.
   */
  public getSynchronizedTimeSec(): number | null {
    if (!this.isPlayingState || !this.clockAnchor || !this.audioCtx) return null;
    if (this.audioCtx.state !== 'running') return null;
    const elapsedCtx = Math.max(0, this.audioCtx.currentTime - this.clockAnchor.ctxTime);
    return this.clockAnchor.episodeSec + elapsedCtx * this.clockAnchor.speed;
  }

  public getLiveMeterSnapshot(): LiveAudioMeterSnapshot {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!this.audioCtx || !this.analyserLeft || !this.analyserRight) {
      return {
        peakLeftLinear: 0,
        peakRightLinear: 0,
        peakLeftDbfs: -120,
        peakRightDbfs: -120,
        clipping: false,
        contextState: this.getAudioContextState(),
        activeSourceCount: this.activeBufferNodes.size + this.activeFallbackElements.size,
      };
    }

    this.analyserLeft.getFloatTimeDomainData(this.meterFloatLeft);
    this.analyserRight.getFloatTimeDomainData(this.meterFloatRight);

    let peakL = 0;
    let peakR = 0;
    for (let i = 0; i < this.meterFloatLeft.length; i += 1) {
      const aL = Math.abs(this.meterFloatLeft[i]);
      const aR = Math.abs(this.meterFloatRight[i]);
      if (aL > peakL) peakL = aL;
      if (aR > peakR) peakR = aR;
    }

    // Smooth peak decay
    this.meterPeakHoldLeft = Math.max(peakL, this.meterPeakHoldLeft * 0.85);
    this.meterPeakHoldRight = Math.max(peakR, this.meterPeakHoldRight * 0.85);

    if (peakL >= 0.985 || peakR >= 0.985) {
      this.meterClipHoldUntil = now + 1500;
    }

    return {
      peakLeftLinear: Number(this.meterPeakHoldLeft.toFixed(4)),
      peakRightLinear: Number(this.meterPeakHoldRight.toFixed(4)),
      peakLeftDbfs: linearToDbfs(this.meterPeakHoldLeft),
      peakRightDbfs: linearToDbfs(this.meterPeakHoldRight),
      clipping: now < this.meterClipHoldUntil,
      contextState: this.audioCtx.state,
      activeSourceCount: this.activeBufferNodes.size + this.activeFallbackElements.size,
    };
  }

  private async resolveObjectUrl(mediaId: string): Promise<string | null> {
    if (typeof URL === 'undefined' || typeof Blob === 'undefined') return null;
    const cached = this.urlCache.get(mediaId);
    if (cached) return cached;

    const inflight = this.urlLoadingPromises.get(mediaId);
    if (inflight) return inflight;

    const p = (async () => {
      const bin = await getEpisodeMediaBinary(mediaId);
      if (!bin || !bin.buffer || bin.buffer.byteLength === 0) return null;
      const url = URL.createObjectURL(
        new Blob([bin.buffer], { type: bin.mimeType || 'audio/mpeg' })
      );
      this.urlCache.set(mediaId, url);
      return url;
    })().finally(() => {
      this.urlLoadingPromises.delete(mediaId);
    });

    this.urlLoadingPromises.set(mediaId, p);
    return p;
  }

  public async auditionMedia(
    mediaId: string,
    volume = 0.85,
    onError?: (msg: string) => void
  ): Promise<boolean> {
    if (this.auditionMediaId === mediaId && (this.auditionAudioEl || this.auditionBufferSource)) {
      this.stopAudition();
      return false;
    }
    this.stopAudition();
    await this.unlockOnUserGesture();

    // Prefer Web Audio decoded playback when AudioContext is available
    const ctx = this.ensureAudioGraph();
    if (ctx && this.masterGainNode) {
      const entry = await getOrDecodeMediaAsset(mediaId, { audioContext: ctx });
      if (entry?.audioBuffer) {
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        const src = ctx.createBufferSource();
        src.buffer = entry.audioBuffer;
        src.playbackRate.value = 1;
        const g = ctx.createGain();
        g.gain.value = clampGain(volume, 1.25);
        src.connect(g);
        g.connect(this.masterGainNode);
        this.auditionBufferSource = src;
        this.auditionMediaId = mediaId;
        src.onended = () => {
          if (this.auditionBufferSource === src) {
            this.auditionBufferSource = null;
            this.auditionMediaId = null;
            this.onAuditionEndedCallback?.();
          }
        };
        src.start(0);
        return true;
      }
    }

    if (typeof Audio === 'undefined') {
      onError?.('Playback audio tidak tersedia di lingkungan ini.');
      return false;
    }
    const url = await this.resolveObjectUrl(mediaId);
    if (!url) {
      onError?.('File audio tidak ditemukan di penyimpanan atau gagal dimuat.');
      return false;
    }
    const audio = new Audio(url);
    audio.volume = Math.max(0, Math.min(1, volume));
    audio.playbackRate = 1;
    this.auditionAudioEl = audio;
    this.auditionMediaId = mediaId;
    audio.onended = () => {
      if (this.auditionAudioEl === audio) {
        this.auditionAudioEl = null;
        this.auditionMediaId = null;
        this.onAuditionEndedCallback?.();
      }
    };
    audio.onerror = () => {
      if (this.auditionAudioEl === audio) {
        this.auditionAudioEl = null;
        this.auditionMediaId = null;
        onError?.('Gagal memutar file audio (codec tidak didukung browser ini).');
      }
    };
    try {
      await audio.play();
      return true;
    } catch {
      this.stopAudition();
      onError?.('Browser memblokir autoplay; klik tombol Preview sekali lagi.');
      return false;
    }
  }

  public async auditionMasterStereoBuffer(
    left: Float32Array,
    right: Float32Array,
    sampleRate = MASTER_SAMPLE_RATE,
    onError?: (msg: string) => void
  ): Promise<boolean> {
    if (this.auditionMediaId === '__offline_master__') {
      this.stopAudition();
      return false;
    }
    this.stopAudition();
    await this.unlockOnUserGesture();
    const ctx = this.ensureAudioGraph();
    if (!ctx || !this.masterGainNode) {
      onError?.('AudioContext tidak tersedia untuk memutar hasil offline mix.');
      return false;
    }
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    const ab = ctx.createBuffer(2, left.length, sampleRate);
    ab.copyToChannel(new Float32Array(left), 0);
    ab.copyToChannel(new Float32Array(right), 1);
    const src = ctx.createBufferSource();
    src.buffer = ab;
    src.playbackRate.value = 1;
    src.connect(this.masterGainNode);
    this.auditionBufferSource = src;
    this.auditionMediaId = '__offline_master__';
    src.onended = () => {
      if (this.auditionBufferSource === src) {
        this.auditionBufferSource = null;
        this.auditionMediaId = null;
        this.onAuditionEndedCallback?.();
      }
    };
    src.start(0);
    return true;
  }

  public stopAudition(): void {
    if (this.auditionBufferSource) {
      try {
        this.auditionBufferSource.onended = null;
        this.auditionBufferSource.stop();
        this.auditionBufferSource.disconnect();
      } catch {
        // ignore
      }
      this.auditionBufferSource = null;
    }
    if (this.auditionAudioEl) {
      try {
        this.auditionAudioEl.pause();
        this.auditionAudioEl.currentTime = 0;
      } catch {
        // ignore
      }
      this.auditionAudioEl = null;
    }
    this.auditionMediaId = null;
  }

  private stopActiveBufferNode(eventKey: string): void {
    const rec = this.activeBufferNodes.get(eventKey);
    if (rec) {
      try {
        rec.source.onended = null;
        rec.source.stop();
        rec.source.disconnect();
        rec.gainNode.disconnect();
        rec.pannerNode?.disconnect();
      } catch {
        // ignore
      }
      this.activeBufferNodes.delete(eventKey);
    }
  }

  private stopFallbackElement(eventKey: string): void {
    const rec = this.activeFallbackElements.get(eventKey);
    if (rec) {
      try {
        rec.audio.pause();
        rec.audio.currentTime = 0;
      } catch {
        // ignore
      }
      this.activeFallbackElements.delete(eventKey);
    }
  }

  public resetTimelinePlayback(): void {
    this.playbackEpoch += 1;
    this.isPlayingState = false;
    this.clockAnchor = null;
    for (const key of Array.from(this.activeBufferNodes.keys())) {
      this.stopActiveBufferNode(key);
    }
    for (const key of Array.from(this.activeFallbackElements.keys())) {
      this.stopFallbackElement(key);
    }
    this.pendingEventLoads.clear();
  }

  private startBufferNodeForEvent(
    ctx: AudioContext,
    event: ScheduledAudioEvent,
    audioBuffer: AudioBuffer,
    episodeTimeSec: number,
    playbackSpeed: number,
    schedule: EpisodeAudioSchedule
  ): void {
    const srcOffset = Math.max(
      0,
      event.sourceStartSec + (episodeTimeSec - event.episodeStartSec)
    );
    if (srcOffset >= audioBuffer.duration - 0.005) return;

    const remainingEpSec = Math.max(0.01, event.episodeEndSec - episodeTimeSec);
    const maxAudioSec = Math.max(0.01, audioBuffer.duration - srcOffset);
    const playAudioDur = Math.min(remainingEpSec, maxAudioSec);

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.playbackRate.value = playbackSpeed;
    if (event.mono) {
      src.channelCount = 1;
      src.channelCountMode = 'explicit';
    }

    const gainNode = ctx.createGain();
    const initGain = evaluateScheduledEventGainAtTime(
      event,
      episodeTimeSec,
      schedule.voWindows,
      schedule.duckingEnabled,
      schedule.duckingAmount
    );
    gainNode.gain.setValueAtTime(initGain, ctx.currentTime);

    let panner: StereoPannerNode | null = null;
    if (typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(event.pan, ctx.currentTime);
    }

    if (panner && this.masterGainNode) {
      src.connect(gainNode);
      gainNode.connect(panner);
      panner.connect(this.masterGainNode);
    } else if (this.masterGainNode) {
      src.connect(gainNode);
      gainNode.connect(this.masterGainNode);
    }

    src.onended = () => {
      const current = this.activeBufferNodes.get(event.eventKey);
      if (current && current.source === src) {
        this.activeBufferNodes.delete(event.eventKey);
      }
    };

    const startTime = ctx.currentTime;
    try {
      src.start(startTime, srcOffset, playAudioDur);
      this.activeBufferNodes.set(event.eventKey, {
        event,
        source: src,
        gainNode,
        pannerNode: panner,
        ctxStartTime: startTime,
        startEpisodeSec: episodeTimeSec,
        playbackSpeed,
      });
    } catch {
      try {
        src.disconnect();
        gainNode.disconnect();
        panner?.disconnect();
      } catch {
        // ignore
      }
    }
  }

  public syncTimeline(
    episode: KiboverseEpisodeRecord | null,
    playheadSec: number,
    isPlaying: boolean,
    playbackSpeed = 1
  ): void {
    if (!isPlaying || !episode) {
      this.resetTimelinePlayback();
      return;
    }

    const safeSpeed = clampNumber(playbackSpeed, 0.5, 2);
    const schedule = buildEpisodeAudioSchedule(episode);
    this.isPlayingState = true;
    this.latestEpisode = episode;
    this.latestSchedule = schedule;
    this.latestSpeed = safeSpeed;

    const ctx = this.ensureAudioGraph();
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      // Adjust limiter threshold dynamically based on mixer.limiterEnabled
      if (this.limiterNode) {
        this.limiterNode.threshold.setValueAtTime(
          schedule.limiterEnabled ? LIMITER_THRESHOLD_DBFS : 0,
          ctx.currentTime
        );
        this.limiterNode.ratio.setValueAtTime(schedule.limiterEnabled ? 20 : 1, ctx.currentTime);
      }

      if (!this.clockAnchor) {
        this.clockAnchor = {
          ctxTime: ctx.currentTime,
          episodeSec: playheadSec,
          speed: safeSpeed,
        };
      } else {
        const expected =
          this.clockAnchor.episodeSec +
          (ctx.currentTime - this.clockAnchor.ctxTime) * this.clockAnchor.speed;
        if (
          this.clockAnchor.speed !== safeSpeed ||
          Math.abs(expected - playheadSec) > 0.08
        ) {
          this.clockAnchor = {
            ctxTime: ctx.currentTime,
            episodeSec: playheadSec,
            speed: safeSpeed,
          };
        }
      }
    }

    const activeWanted = new Map<string, ScheduledAudioEvent>();
    for (const ev of schedule.events) {
      if (playheadSec >= ev.episodeStartSec && playheadSec < ev.episodeEndSec - 0.005) {
        activeWanted.set(ev.eventKey, ev);
      }
    }

    // Tear down any nodes no longer in active range
    for (const key of Array.from(this.activeBufferNodes.keys())) {
      if (!activeWanted.has(key)) {
        this.stopActiveBufferNode(key);
      }
    }
    for (const key of Array.from(this.activeFallbackElements.keys())) {
      if (!activeWanted.has(key)) {
        this.stopFallbackElement(key);
      }
    }

    const capturedEpoch = this.playbackEpoch;

    // Schedule / update active events
    for (const [key, event] of activeWanted.entries()) {
      const existingNode = this.activeBufferNodes.get(key);
      if (existingNode && ctx) {
        const expectedEp =
          existingNode.startEpisodeSec +
          (ctx.currentTime - existingNode.ctxStartTime) * existingNode.playbackSpeed;
        const speedChanged = Math.abs(existingNode.playbackSpeed - safeSpeed) > 0.001;
        const seekedOrDrifted = Math.abs(expectedEp - playheadSec) > 0.085;

        if (speedChanged || seekedOrDrifted) {
          const buf = existingNode.source.buffer;
          this.stopActiveBufferNode(key);
          if (buf) {
            this.startBufferNodeForEvent(ctx, event, buf, playheadSec, safeSpeed, schedule);
          }
        } else {
          // Smoothly track gain, ducking, and pan in real time without restarting
          const nextGain = evaluateScheduledEventGainAtTime(
            event,
            playheadSec,
            schedule.voWindows,
            schedule.duckingEnabled,
            schedule.duckingAmount
          );
          existingNode.gainNode.gain.setTargetAtTime(nextGain, ctx.currentTime, 0.02);
          if (existingNode.pannerNode) {
            existingNode.pannerNode.pan.setTargetAtTime(event.pan, ctx.currentTime, 0.02);
          }
          existingNode.event = event;
        }
        continue;
      }

      const existingFallback = this.activeFallbackElements.get(key);
      if (existingFallback) {
        const g = evaluateScheduledEventGainAtTime(
          event,
          playheadSec,
          schedule.voWindows,
          schedule.duckingEnabled,
          schedule.duckingAmount
        );
        existingFallback.audio.volume = Math.max(0, Math.min(1, g));
        existingFallback.audio.playbackRate = safeSpeed;
        const expectedSrc = event.sourceStartSec + (playheadSec - event.episodeStartSec);
        if (Math.abs(existingFallback.audio.currentTime - expectedSrc) > 0.35) {
          existingFallback.audio.currentTime = Math.max(0, expectedSrc);
        }
        if (existingFallback.audio.paused) {
          void existingFallback.audio.play().catch(() => {});
        }
        continue;
      }

      if (this.pendingEventLoads.has(key)) continue;

      const meta = episode.audioStudio.mediaAssets[event.mediaId];
      if (ctx) {
        this.pendingEventLoads.add(key);
        void getOrDecodeMediaAsset(event.mediaId, {
          episodeId: episode.episodeId,
          meta,
          audioContext: ctx,
        })
          .then(async (entry) => {
            this.pendingEventLoads.delete(key);
            if (!this.isPlayingState || this.playbackEpoch !== capturedEpoch) return;
            const liveSchedule = this.latestSchedule ?? schedule;
            const liveEvent = liveSchedule.events.find((e) => e.eventKey === key);
            if (!liveEvent) return;
            const syncNow = this.getSynchronizedTimeSec() ?? playheadSec;
            if (syncNow < liveEvent.episodeStartSec || syncNow >= liveEvent.episodeEndSec - 0.01) {
              return;
            }

            if (entry?.audioBuffer) {
              this.startBufferNodeForEvent(
                ctx,
                liveEvent,
                entry.audioBuffer,
                syncNow,
                this.latestSpeed,
                liveSchedule
              );
            } else if (typeof Audio !== 'undefined') {
              // Fallback HTMLAudioElement ONLY if Web Audio decode failed for this codec
              const url = await this.resolveObjectUrl(liveEvent.mediaId);
              if (!url || !this.isPlayingState || this.playbackEpoch !== capturedEpoch) return;
              const a = new Audio(url);
              a.playbackRate = this.latestSpeed;
              a.volume = Math.max(
                0,
                Math.min(
                  1,
                  evaluateScheduledEventGainAtTime(
                    liveEvent,
                    syncNow,
                    liveSchedule.voWindows,
                    liveSchedule.duckingEnabled,
                    liveSchedule.duckingAmount
                  )
                )
              );
              a.currentTime = Math.max(
                0,
                liveEvent.sourceStartSec + (syncNow - liveEvent.episodeStartSec)
              );
              this.activeFallbackElements.set(key, { audio: a, event: liveEvent });
              void a.play().catch(() => {});
            }
          })
          .catch(() => {
            this.pendingEventLoads.delete(key);
          });
      }
    }
  }

  public stopAndReleaseAll(): void {
    this.stopAudition();
    this.resetTimelinePlayback();
    for (const url of this.urlCache.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    this.urlCache.clear();
  }

  public dispose(): void {
    this.stopAndReleaseAll();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.masterGainNode = null;
    this.limiterNode = null;
    this.analyserLeft = null;
    this.analyserRight = null;
  }
}

// =============================================================================
// DETERMINISTIC 48 KHZ STEREO OFFLINE MASTER & PREFLIGHT VERIFICATION (P3.1 -> P3.2)
// =============================================================================

export interface LayerVerificationReport {
  layer: 'vo' | 'bgm' | 'sfx';
  status: 'verified_active' | 'intentionally_disabled' | 'not_filled' | 'missing_or_broken';
  scheduledEventCount: number;
  activeSpanSec: number;
  peakDbfs: number;
  rmsDbfs: number;
  note: string;
}

export interface EpisodeAudioPreflightReport {
  readyForP32Mux: boolean;
  overallStatus: 'siap' | 'perlu_perhatian' | 'diblokir';
  voStatus: 'siap' | 'belum_diisi' | 'nonaktif_sengaja' | 'rusak_hilang';
  bgmStatus: 'siap' | 'belum_diisi' | 'nonaktif_sengaja' | 'rusak_hilang';
  sfxStatus: 'siap' | 'belum_diisi' | 'nonaktif_sengaja' | 'rusak_hilang';
  timingSubtitleStatus: 'siap_word_timestamp' | 'estimasi_sementara' | 'tanpa_cue';
  assetDecodeStatus: 'semua_terdecode' | 'sebagian_metadata' | 'ada_error';
  blockers: string[];
  warnings: string[];
  summaryText: string;
}

export interface OfflineMasterAudioResult {
  ok: boolean;
  error?: string;
  sampleRate: typeof MASTER_SAMPLE_RATE;
  channels: typeof MASTER_CHANNELS;
  durationSec: number;
  sampleCount: number;
  durationDeltaMs: number;
  leftChannel: Float32Array;
  rightChannel: Float32Array;
  wavBuffer: ArrayBuffer;
  engineUsed: 'offline_audio_context' | 'pure_ts_pcm_mixer';
  metrics: {
    peakLinear: number;
    peakDbfs: number;
    rmsDbfs: number;
    clippedSamples: number;
    hasClipping: boolean;
    limiterApplied: boolean;
  };
  layerReports: Record<'vo' | 'bgm' | 'sfx', LayerVerificationReport>;
  preflight: EpisodeAudioPreflightReport;
}

export function encodeStereoWavPcm16(
  left: Float32Array,
  right: Float32Array,
  sampleRate = MASTER_SAMPLE_RATE
): ArrayBuffer {
  const numFrames = Math.min(left.length, right.length);
  const dataBytes = numFrames * 4; // 2 channels * 2 bytes/sample
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(off + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM uncompressed
  view.setUint16(22, 2, true); // stereo
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true); // byteRate
  view.setUint16(32, 4, true); // blockAlign
  view.setUint16(34, 16, true); // bitsPerSample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let pos = 44;
  for (let i = 0; i < numFrames; i += 1) {
    const l = clampNumber(left[i], -1, 1);
    const r = clampNumber(right[i], -1, 1);
    view.setInt16(pos, l < 0 ? Math.round(l * 32768) : Math.round(l * 32767), true);
    view.setInt16(pos + 2, r < 0 ? Math.round(r * 32768) : Math.round(r * 32767), true);
    pos += 4;
  }

  return buffer;
}

function measureChannelStats(left: Float32Array, right: Float32Array): {
  peakLinear: number;
  peakDbfs: number;
  rmsDbfs: number;
  clippedSamples: number;
} {
  let peak = 0;
  let sumSq = 0;
  let clipped = 0;
  const n = Math.min(left.length, right.length);
  for (let i = 0; i < n; i += 1) {
    const l = left[i];
    const r = right[i];
    const al = Math.abs(l);
    const ar = Math.abs(r);
    if (al > peak) peak = al;
    if (ar > peak) peak = ar;
    if (al >= 0.9999) clipped += 1;
    if (ar >= 0.9999) clipped += 1;
    sumSq += l * l + r * r;
  }
  const rms = n > 0 ? Math.sqrt(sumSq / (n * 2)) : 0;
  return {
    peakLinear: Number(peak.toFixed(5)),
    peakDbfs: linearToDbfs(peak),
    rmsDbfs: linearToDbfs(rms),
    clippedSamples: clipped,
  };
}

function applySoftLimiter48kStereo(left: Float32Array, right: Float32Array): void {
  const ceil = dbfsToLinear(LIMITER_THRESHOLD_DBFS); // ~0.89125
  const n = Math.min(left.length, right.length);
  for (let i = 0; i < n; i += 1) {
    const al = Math.abs(left[i]);
    const ar = Math.abs(right[i]);
    const pk = Math.max(al, ar);
    if (pk > ceil) {
      // Smooth tanh knee above -1 dBFS ceiling preserving headroom cleanly
      const excess = pk - ceil;
      const compressed = ceil + (1 - ceil) * Math.tanh(excess / Math.max(1e-4, 1 - ceil)) * 0.35;
      const scale = Math.min(1, compressed / pk);
      left[i] *= scale;
      right[i] *= scale;
    }
  }
}

/**
 * Deterministic pure-TS 48 kHz stereo mixer & linear resampler.
 * Evaluates the exact same ScheduledAudioEvent list, fade curves, pan law, mono flag, and BGM ducking.
 */
function renderEventsPureTs48kStereo(
  events: ScheduledAudioEvent[],
  sampleCount: number,
  sampleRate: number,
  pcmByMediaId: Map<string, DecodedPcmData>,
  voWindows: VoSpeechWindow[],
  duckingEnabled: boolean,
  duckingAmount: number,
  limiterEnabled: boolean
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(sampleCount);
  const right = new Float32Array(sampleCount);

  for (const ev of events) {
    const pcm = pcmByMediaId.get(ev.mediaId);
    if (!pcm || pcm.length <= 0) continue;

    const startIdx = Math.max(0, Math.round(ev.episodeStartSec * sampleRate));
    const endIdx = Math.min(sampleCount, Math.round(ev.episodeEndSec * sampleRate));
    if (endIdx <= startIdx) continue;

    // Equal-power stereo pan law (-1 left .. +1 right)
    const panAngle = ((ev.pan + 1) * 0.5) * (Math.PI * 0.5);
    const panL = Math.cos(panAngle);
    const panR = Math.sin(panAngle);

    const srcCh0 = pcm.channelData[0];
    const srcCh1 = pcm.channels > 1 ? pcm.channelData[1] : srcCh0;
    const rateRatio = pcm.sampleRate / sampleRate;

    for (let i = startIdx; i < endIdx; i += 1) {
      const epTime = i / sampleRate;
      const localEpElapsed = epTime - ev.episodeStartSec;
      const srcTime = ev.sourceStartSec + localEpElapsed;
      const srcPos = srcTime * pcm.sampleRate;
      if (srcPos < 0 || srcPos >= pcm.length) continue;

      const idx0 = Math.floor(srcPos);
      const idx1 = Math.min(pcm.length - 1, idx0 + 1);
      const frac = srcPos - idx0;

      let s0 = srcCh0[idx0] * (1 - frac) + srcCh0[idx1] * frac;
      let s1 = srcCh1[idx0] * (1 - frac) + srcCh1[idx1] * frac;

      if (ev.mono) {
        const mono = (s0 + s1) * 0.5;
        s0 = mono;
        s1 = mono;
      }

      const g = evaluateScheduledEventGainAtTime(
        ev,
        epTime,
        voWindows,
        duckingEnabled,
        duckingAmount
      );

      // Apply pan when stereo panning is non-zero
      if (Math.abs(ev.pan) > 0.001) {
        const monoIn = (s0 + s1) * 0.5;
        left[i] += monoIn * panL * Math.SQRT2 * g;
        right[i] += monoIn * panR * Math.SQRT2 * g;
      } else {
        left[i] += s0 * g;
        right[i] += s1 * g;
      }
      void rateRatio;
    }
  }

  if (limiterEnabled) {
    applySoftLimiter48kStereo(left, right);
  }
  return { left, right };
}

export function runEpisodeAudioPreflight(episode: KiboverseEpisodeRecord): EpisodeAudioPreflightReport {
  const studio = episode.audioStudio;
  const mixer = { ...DEFAULT_AUDIO_MIXER_STATE, ...studio.mixer };
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (mixer.masterMuted || mixer.masterVolume <= 0) {
    blockers.push('Master audio dimute atau volume 0% — hasil ekspor akan bisu total.');
  }

  const activeSoloLayer = mixer.soloLayer && mixer.soloLayer !== 'none' ? mixer.soloLayer : null;

  // 1. VO Status
  let voStatus: EpisodeAudioPreflightReport['voStatus'] = 'belum_diisi';
  if (mixer.voMuted || mixer.voVolume <= 0 || (activeSoloLayer !== null && activeSoloLayer !== 'vo')) {
    voStatus = 'nonaktif_sengaja';
  } else if (studio.voMode === 'single') {
    if (!studio.singleVo.mediaId) {
      voStatus = studio.singleVo.muted ? 'nonaktif_sengaja' : 'belum_diisi';
      if (voStatus === 'belum_diisi' && episode.cues.length > 0) {
        warnings.push('VO Tunggal belum diunggah (Menunggu VO).');
      }
    } else {
      const m = studio.mediaAssets[studio.singleVo.mediaId];
      if (!m || m.missingMedia || m.decodeStatus === 'error' || m.durationSec <= 0) {
        voStatus = 'rusak_hilang';
        blockers.push('File VO Tunggal hilang atau gagal didecode.');
      } else {
        voStatus = studio.singleVo.muted ? 'nonaktif_sengaja' : 'siap';
      }
    }
  } else {
    const activeCues = episode.cues.filter((c) => !c.voMuted);
    let anyReady = false;
    let anyBroken = false;
    for (const c of activeCues) {
      const mapped = studio.cueVoMap[c.id] ?? c.voAssetId;
      const sp = studio.speakers.find((s) => s.speakerId === c.speakerId);
      if (sp?.muted) continue;
      const id = mapped || sp?.mediaId || null;
      if (!id) continue;
      const m = studio.mediaAssets[id];
      if (!m || m.missingMedia || m.decodeStatus === 'error' || m.durationSec <= 0) {
        anyBroken = true;
      } else {
        anyReady = true;
      }
    }
    if (anyBroken) {
      voStatus = 'rusak_hilang';
      blockers.push('Ada aset audio Multi-Voice yang hilang atau rusak.');
    } else if (anyReady) {
      voStatus = 'siap';
    } else if (activeCues.length === 0 && episode.cues.length > 0) {
      voStatus = 'nonaktif_sengaja';
    } else {
      voStatus = 'belum_diisi';
      if (episode.cues.length > 0) {
        warnings.push('Belum ada file audio untuk mode Multi-Voice.');
      }
    }
  }

  // 2. BGM Status
  let bgmStatus: EpisodeAudioPreflightReport['bgmStatus'] = 'belum_diisi';
  if (mixer.bgmMuted || mixer.bgmVolume <= 0 || (activeSoloLayer !== null && activeSoloLayer !== 'bgm')) {
    bgmStatus = 'nonaktif_sengaja';
  } else if (studio.bgmTracks.length === 0) {
    bgmStatus = 'belum_diisi';
  } else {
    const unmuted = studio.bgmTracks.filter((t) => !t.muted);
    if (unmuted.length === 0) {
      bgmStatus = 'nonaktif_sengaja';
    } else {
      const broken = unmuted.some((t) => {
        if (!t.mediaId || t.missingMedia) return true;
        const m = studio.mediaAssets[t.mediaId];
        return !m || m.missingMedia || m.decodeStatus === 'error' || m.durationSec <= 0;
      });
      if (broken) {
        bgmStatus = 'rusak_hilang';
        blockers.push('Ada track BGM aktif yang belum memiliki file lokal atau asetnya hilang/rusak.');
      } else {
        bgmStatus = 'siap';
      }
    }
  }

  // 3. SFX Status
  let sfxStatus: EpisodeAudioPreflightReport['sfxStatus'] = 'belum_diisi';
  if (mixer.sfxMuted || mixer.sfxVolume <= 0 || (activeSoloLayer !== null && activeSoloLayer !== 'sfx')) {
    sfxStatus = 'nonaktif_sengaja';
  } else if (studio.sfxCues.length === 0) {
    sfxStatus = 'belum_diisi';
  } else {
    const unmuted = studio.sfxCues.filter((c) => !c.muted);
    if (unmuted.length === 0) {
      sfxStatus = 'nonaktif_sengaja';
    } else {
      const broken = unmuted.some((c) => {
        if (!c.mediaId || c.missingMedia) return true;
        const m = studio.mediaAssets[c.mediaId];
        return !m || m.missingMedia || m.decodeStatus === 'error' || m.durationSec <= 0;
      });
      if (broken) {
        sfxStatus = 'rusak_hilang';
        blockers.push('Ada cue SFX aktif yang file audionya hilang/rusak.');
      } else {
        sfxStatus = 'siap';
      }
    }
  }

  // 4. Timing & Subtitle precision
  let timingSubtitleStatus: EpisodeAudioPreflightReport['timingSubtitleStatus'] = 'tanpa_cue';
  if (episode.cues.length > 0) {
    const allWord = episode.cues.every(
      (c) =>
        c.timingSource === 'imported_timestamp' &&
        Array.isArray(c.wordTimestamps) &&
        c.wordTimestamps.length > 0
    );
    timingSubtitleStatus = allWord ? 'siap_word_timestamp' : 'estimasi_sementara';
    if (!allWord) {
      warnings.push(
        'Sebagian cue subtitle memakai estimasi lokal/rencana (bukan timestamp per-kata terimpor).'
      );
    }
  }

  // 5. Asset Decode Status
  const referencedIds = new Set<string>();
  const schedule = buildEpisodeAudioSchedule(episode);
  for (const ev of schedule.events) referencedIds.add(ev.mediaId);
  let assetDecodeStatus: EpisodeAudioPreflightReport['assetDecodeStatus'] = 'semua_terdecode';
  for (const id of referencedIds) {
    const m = studio.mediaAssets[id];
    if (!m || m.decodeStatus === 'error' || m.missingMedia) {
      assetDecodeStatus = 'ada_error';
      break;
    }
    if (m.decodeStatus === 'metadata_only') {
      assetDecodeStatus = 'sebagian_metadata';
      warnings.push(`Aset "${m.fileName}" hanya terbaca metadata (tidak terdecode PCM penuh).`);
    }
  }

  const mismatch = compareVoDurationWithTimeline(episode);
  if (mismatch.hasMismatch) {
    warnings.push(mismatch.message);
  }

  const hasAnyActiveAudioLayer = schedule.events.length > 0;
  if (!hasAnyActiveAudioLayer && blockers.length === 0) {
    warnings.push('Belum ada layer audio aktif — mix master akan berupa keheningan.');
  }

  const readyForP32Mux = blockers.length === 0 && assetDecodeStatus !== 'ada_error';
  const overallStatus: EpisodeAudioPreflightReport['overallStatus'] = !readyForP32Mux
    ? 'diblokir'
    : warnings.length > 0
    ? 'perlu_perhatian'
    : 'siap';

  const summaryText =
    overallStatus === 'diblokir'
      ? `Diblokir (${blockers.length} masalah): ${blockers[0]}`
      : overallStatus === 'perlu_perhatian'
      ? `Siap mix 48 kHz dengan catatan (${warnings.length} peringatan).`
      : 'Semua layer audio & sinkronisasi siap untuk encoder P3.2.';

  return {
    readyForP32Mux,
    overallStatus,
    voStatus,
    bgmStatus,
    sfxStatus,
    timingSubtitleStatus,
    assetDecodeStatus,
    blockers,
    warnings,
    summaryText,
  };
}

/**
 * Deterministic 48 kHz stereo offline master renderer.
 * Uses the exact same `buildEpisodeAudioSchedule` graph as Preview (1x speed,
 * preserving trim, offset, gain, mute, fade, pan/mono, BGM ducking, and -1 dBFS limiter).
 * Prefers Web Audio `OfflineAudioContext(2, sampleCount, 48000)` and falls back seamlessly
 * to the pure-TS 48 kHz stereo PCM mixer when `OfflineAudioContext` is unavailable.
 */
export async function renderEpisodeMasterAudio48kStereo(
  episode: KiboverseEpisodeRecord,
  options?: {
    preferPureTs?: boolean;
  }
): Promise<OfflineMasterAudioResult> {
  const preflight = runEpisodeAudioPreflight(episode);
  const schedule = buildEpisodeAudioSchedule(episode);
  const durationSec = Math.max(0.1, Number((episode.durationSec || 0).toFixed(3)));
  const sampleCount = Math.max(1, Math.round(durationSec * MASTER_SAMPLE_RATE));

  // Decode all unique referenced audio files once
  const uniqueIds = new Set<string>(schedule.events.map((e) => e.mediaId));
  const pcmByMediaId = new Map<string, DecodedPcmData>();
  const missingDuringRender: string[] = [];

  for (const mediaId of uniqueIds) {
    const meta = episode.audioStudio.mediaAssets[mediaId];
    const entry = await getOrDecodeMediaAsset(mediaId, {
      episodeId: episode.episodeId,
      meta,
    });
    if (!entry) {
      missingDuringRender.push(meta?.fileName || mediaId);
    } else {
      pcmByMediaId.set(mediaId, entry.pcm);
    }
  }

  let leftChannel: Float32Array = new Float32Array(sampleCount);
  let rightChannel: Float32Array = new Float32Array(sampleCount);
  let engineUsed: OfflineMasterAudioResult['engineUsed'] = 'pure_ts_pcm_mixer';

  const OfflineCtx = !options?.preferPureTs ? getOfflineAudioContextConstructor() : undefined;

  if (OfflineCtx && schedule.events.length > 0 && missingDuringRender.length === 0) {
    try {
      const offlineCtx = new OfflineCtx(MASTER_CHANNELS, sampleCount, MASTER_SAMPLE_RATE);
      const masterGain = offlineCtx.createGain();
      masterGain.gain.value = 1;

      if (schedule.limiterEnabled) {
        const limiter = offlineCtx.createDynamicsCompressor();
        limiter.threshold.value = LIMITER_THRESHOLD_DBFS;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.08;
        masterGain.connect(limiter);
        limiter.connect(offlineCtx.destination);
      } else {
        masterGain.connect(offlineCtx.destination);
      }

      for (const ev of schedule.events) {
        const pcm = pcmByMediaId.get(ev.mediaId);
        if (!pcm) continue;
        const ab = offlineCtx.createBuffer(pcm.channels, pcm.length, pcm.sampleRate);
        for (let ch = 0; ch < pcm.channels; ch += 1) {
          ab.copyToChannel(new Float32Array(pcm.channelData[ch]), ch);
        }
        const src = offlineCtx.createBufferSource();
        src.buffer = ab;
        if (ev.mono) {
          src.channelCount = 1;
          src.channelCountMode = 'explicit';
        }

        const gainNode = offlineCtx.createGain();
        // Sample envelope + ducking automation densely (every 15ms) for exact parity
        const dur = ev.episodeEndSec - ev.episodeStartSec;
        const steps = Math.max(2, Math.ceil(dur / 0.015));
        for (let s = 0; s <= steps; s += 1) {
          const t = ev.episodeStartSec + (s / steps) * dur;
          const g = evaluateScheduledEventGainAtTime(
            ev,
            t,
            schedule.voWindows,
            schedule.duckingEnabled,
            schedule.duckingAmount
          );
          if (s === 0) {
            gainNode.gain.setValueAtTime(g, t);
          } else {
            gainNode.gain.linearRampToValueAtTime(g, t);
          }
        }

        if (typeof offlineCtx.createStereoPanner === 'function' && Math.abs(ev.pan) > 0.001) {
          const panner = offlineCtx.createStereoPanner();
          panner.pan.setValueAtTime(ev.pan, ev.episodeStartSec);
          src.connect(gainNode);
          gainNode.connect(panner);
          panner.connect(masterGain);
        } else {
          src.connect(gainNode);
          gainNode.connect(masterGain);
        }

        src.start(ev.episodeStartSec, ev.sourceStartSec, dur);
      }

      const rendered = await offlineCtx.startRendering();
      leftChannel = rendered.getChannelData(0).slice(0, sampleCount);
      rightChannel =
        rendered.numberOfChannels > 1
          ? rendered.getChannelData(1).slice(0, sampleCount)
          : leftChannel.slice();
      if (schedule.limiterEnabled) {
        applySoftLimiter48kStereo(leftChannel, rightChannel);
      }
      engineUsed = 'offline_audio_context';
    } catch {
      const pure = renderEventsPureTs48kStereo(
        schedule.events,
        sampleCount,
        MASTER_SAMPLE_RATE,
        pcmByMediaId,
        schedule.voWindows,
        schedule.duckingEnabled,
        schedule.duckingAmount,
        schedule.limiterEnabled
      );
      leftChannel = pure.left;
      rightChannel = pure.right;
      engineUsed = 'pure_ts_pcm_mixer';
    }
  } else {
    const pure = renderEventsPureTs48kStereo(
      schedule.events,
      sampleCount,
      MASTER_SAMPLE_RATE,
      pcmByMediaId,
      schedule.voWindows,
      schedule.duckingEnabled,
      schedule.duckingAmount,
      schedule.limiterEnabled
    );
    leftChannel = pure.left;
    rightChannel = pure.right;
    engineUsed = 'pure_ts_pcm_mixer';
  }

  // Per-layer independent energy verification using the exact pure-TS renderer on each layer slice
  const buildLayerReport = (layer: 'vo' | 'bgm' | 'sfx'): LayerVerificationReport => {
    const layerEvents = schedule.events.filter((e) => e.layer === layer);
    const layerStatusMap = {
      vo: preflight.voStatus,
      bgm: preflight.bgmStatus,
      sfx: preflight.sfxStatus,
    }[layer];

    if (layerStatusMap === 'nonaktif_sengaja') {
      return {
        layer,
        status: 'intentionally_disabled',
        scheduledEventCount: 0,
        activeSpanSec: 0,
        peakDbfs: -120,
        rmsDbfs: -120,
        note: 'Nonaktif sengaja (mute/volume 0/solo layer lain).',
      };
    }
    if (layerStatusMap === 'rusak_hilang' || missingDuringRender.length > 0 && layerEvents.some((e) => !pcmByMediaId.has(e.mediaId))) {
      return {
        layer,
        status: 'missing_or_broken',
        scheduledEventCount: layerEvents.length,
        activeSpanSec: 0,
        peakDbfs: -120,
        rmsDbfs: -120,
        note: 'Aset audio layer tidak ditemukan atau gagal didecode.',
      };
    }
    if (layerEvents.length === 0) {
      return {
        layer,
        status: 'not_filled',
        scheduledEventCount: 0,
        activeSpanSec: 0,
        peakDbfs: -120,
        rmsDbfs: -120,
        note: 'Belum diisi file audio.',
      };
    }

    const isolated = renderEventsPureTs48kStereo(
      layerEvents,
      sampleCount,
      MASTER_SAMPLE_RATE,
      pcmByMediaId,
      schedule.voWindows,
      schedule.duckingEnabled,
      schedule.duckingAmount,
      false
    );
    const stats = measureChannelStats(isolated.left, isolated.right);
    const activeSpanSec = Number(
      layerEvents
        .reduce((acc, ev) => acc + Math.max(0, ev.episodeEndSec - ev.episodeStartSec), 0)
        .toFixed(3)
    );
    return {
      layer,
      status: stats.peakLinear > 1e-4 ? 'verified_active' : 'not_filled',
      scheduledEventCount: layerEvents.length,
      activeSpanSec,
      peakDbfs: stats.peakDbfs,
      rmsDbfs: stats.rmsDbfs,
      note:
        stats.peakLinear > 1e-4
          ? `${layerEvents.length} segmen aktif · peak ${stats.peakDbfs} dBFS · RMS ${stats.rmsDbfs} dBFS`
          : 'Segmen dijadwalkan tetapi energi sinyal 0 (kemungkinan file hening).',
    };
  };

  const layerReports = {
    vo: buildLayerReport('vo'),
    bgm: buildLayerReport('bgm'),
    sfx: buildLayerReport('sfx'),
  };

  const finalStats = measureChannelStats(leftChannel, rightChannel);
  const actualDurationSec = sampleCount / MASTER_SAMPLE_RATE;
  const durationDeltaMs = Number(Math.abs((actualDurationSec - durationSec) * 1000).toFixed(3));
  const wavBuffer = encodeStereoWavPcm16(leftChannel, rightChannel, MASTER_SAMPLE_RATE);

  return {
    ok: missingDuringRender.length === 0 && preflight.readyForP32Mux,
    ...(missingDuringRender.length > 0
      ? { error: `Gagal memuat binary audio: ${missingDuringRender.join(', ')}` }
      : {}),
    sampleRate: MASTER_SAMPLE_RATE,
    channels: MASTER_CHANNELS,
    durationSec: Number(actualDurationSec.toFixed(4)),
    sampleCount,
    durationDeltaMs,
    leftChannel,
    rightChannel,
    wavBuffer,
    engineUsed,
    metrics: {
      peakLinear: finalStats.peakLinear,
      peakDbfs: finalStats.peakDbfs,
      rmsDbfs: finalStats.rmsDbfs,
      clippedSamples: finalStats.clippedSamples,
      hasClipping: finalStats.clippedSamples > 0 || finalStats.peakLinear > 0.999,
      limiterApplied: schedule.limiterEnabled,
    },
    layerReports,
    preflight,
  };
}

export function buildBgmTrackFromCatalog(
  genreId: string,
  title: string,
  sceneId?: string | null,
  durationSec = 15
): BgmTrackItem {
  return {
    id: generateUniqueEntityId('bgm'),
    title,
    genreId,
    mediaId: null,
    sceneId: sceneId ?? null,
    loop: true,
    loopCrossfadeSec: 0.35,
    volume: 0.2,
    muted: false,
    solo: false,
    startSec: 0,
    offsetSec: 0,
    trimInSec: 0,
    trimOutSec: null,
    durationSec: Math.max(1, durationSec),
    fadeInSec: 0.5,
    fadeOutSec: 0.5,
    missingMedia: true,
  };
}

export function buildSfxCueFromPlayhead(
  label: string,
  mediaId: string | null,
  playheadSec: number,
  durationSec = 1.5,
  catalogId?: string | null
): SfxCueItem {
  return {
    id: generateUniqueEntityId('sfx'),
    catalogId: catalogId ?? null,
    label,
    mediaId,
    startSec: Number(Math.max(0, playheadSec).toFixed(3)),
    durationSec: Math.max(0.2, Number(durationSec.toFixed(3))),
    trimInSec: 0,
    trimOutSec: null,
    fadeInSec: 0,
    fadeOutSec: 0.05,
    gain: 1,
    pan: 0,
    muted: false,
    solo: false,
    missingMedia: !mediaId,
  };
}
