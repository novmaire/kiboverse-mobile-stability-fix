import { useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileAudio2,
  Music,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_AUDIO_MIXER_STATE,
  formatTimecodeMs,
  type EpisodeAudioAssetMeta,
  type EpisodeCueItem,
  type KiboverseEpisodeRecord,
} from '../types/productionLayout';
import {
  BGM_GENRE_CATALOG,
  SFX_CATEGORY_CATALOG,
  getBgmGenreLabel,
} from '../studio/audioCatalog';
import {
  applyImportedTimestampsToCues,
  buildBgmTrackFromCatalog,
  buildLocalAlignedCuesProposal,
  buildSfxCueFromPlayhead,
  compareVoDurationWithTimeline,
  ensureDefaultMultiVoiceSpeakers,
  fitTimelineToVoDuration,
  ingestLocalAudioFile,
  isMediaAssetReferencedInAudioStudio,
  parseTimestampImportText,
  removeSfxCueKeepSharedAsset,
  renderEpisodeMasterAudio48kStereo,
  runEpisodeAudioPreflight,
  type LiveAudioMeterSnapshot,
  type OfflineMasterAudioResult,
} from '../studio/audioStudioEngine';
import {
  deleteEpisodeMediaBinary,
  recomputeEpisodeTimeline,
} from '../studio/episodeStorage';

interface AudioStudioPanelProps {
  episode: KiboverseEpisodeRecord | null;
  playheadSec: number;
  auditioningMediaId: string | null;
  liveMeter?: LiveAudioMeterSnapshot | null;
  onAuditionMedia: (mediaId: string, volume?: number) => void;
  onAuditionMasterBuffer?: (left: Float32Array, right: Float32Array, sampleRate: number) => void;
  onStopAudition: () => void;
  onUpdateEpisode: (
    updater: (prev: KiboverseEpisodeRecord) => KiboverseEpisodeRecord
  ) => void;
}

type AudioSubTab = 'mixer' | 'vo' | 'bgm' | 'sfx' | 'master';

function RealWaveformStrip({
  meta,
}: {
  meta: EpisodeAudioAssetMeta | null | undefined;
}) {
  if (!meta) return null;
  if (!meta.waveformPeaks || meta.waveformPeaks.length === 0) {
    return (
      <div className="rounded border border-[#26262E] bg-[#0B0B0D] px-2.5 py-1.5 text-[11px] text-[#8C8B86]">
        Waveform tidak tersedia pada decoder perangkat ini (durasi:{' '}
        <span className="font-mono text-[#F4F3EF]">{formatTimecodeMs(meta.durationSec)}</span>).
      </div>
    );
  }
  const bars = meta.waveformPeaks;
  const vbW = bars.length * 4;
  return (
    <div className="rounded border border-[#26262E] bg-[#0B0B0D] p-1.5">
      <svg
        viewBox={`0 0 ${vbW} 32`}
        className="w-full h-7 block"
        role="img"
        aria-label={`Waveform PCM asli ${meta.fileName}`}
      >
        {bars.map((amp, i) => {
          const h = Math.max(2, Math.round(amp * 28));
          const y = (32 - h) / 2;
          return (
            <rect
              key={i}
              x={i * 4 + 0.5}
              y={y}
              width={2.5}
              height={h}
              rx={1}
              fill="#E5B454"
            />
          );
        })}
      </svg>
    </div>
  );
}

function MeterBar({ label, linear, dbfs }: { label: string; linear: number; dbfs: number }) {
  const pct = Math.min(100, Math.max(0, Math.round(linear * 100)));
  const isHot = dbfs >= -1.5;
  const isWarm = dbfs >= -9;
  return (
    <div className="flex items-center gap-2 text-[10px] font-mono">
      <span className="w-4 text-[#8C8B86] shrink-0">{label}</span>
      <div className="flex-1 h-2 rounded bg-[#0B0B0D] border border-[#26262E] overflow-hidden">
        <div
          className={`h-full transition-[width] duration-75 ${
            isHot ? 'bg-[#F87171]' : isWarm ? 'bg-[#F2BA59]' : 'bg-[#4ADE80]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-16 text-right tabular-nums text-[#F4F3EF]">
        {dbfs <= -100 ? '-∞' : `${dbfs.toFixed(1)} dB`}
      </span>
    </div>
  );
}

function formatPreflightBadge(
  status: 'siap' | 'belum_diisi' | 'nonaktif_sengaja' | 'rusak_hilang'
): { text: string; cls: string } {
  if (status === 'siap') return { text: 'Siap', cls: 'border-[#4ADE80]/45 text-[#4ADE80] bg-[#4ADE80]/10' };
  if (status === 'nonaktif_sengaja') {
    return { text: 'Nonaktif Sengaja', cls: 'border-[#8C8B86]/45 text-[#8C8B86] bg-[#131318]' };
  }
  if (status === 'rusak_hilang') {
    return { text: 'Rusak / Hilang', cls: 'border-[#F87171]/60 text-[#F87171] bg-red-500/15' };
  }
  return { text: 'Belum Diisi', cls: 'border-[#F2BA59]/45 text-[#F2BA59] bg-[#F2BA59]/10' };
}

export function AudioStudioPanel({
  episode,
  playheadSec,
  auditioningMediaId,
  liveMeter,
  onAuditionMedia,
  onAuditionMasterBuffer,
  onStopAudition,
  onUpdateEpisode,
}: AudioStudioPanelProps) {
  const [subTab, setSubTab] = useState<AudioSubTab>('mixer');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [selectedBgmGenre, setSelectedBgmGenre] = useState<string>(BGM_GENRE_CATALOG[0].id);
  const [selectedBgmSceneId, setSelectedBgmSceneId] = useState<string>('');
  const [activeSfxCatId, setActiveSfxCatId] = useState<string>(SFX_CATEGORY_CATALOG[0].id);

  // Alignment / Timestamp import preview states (require explicit user confirmation)
  const [timestampInput, setTimestampInput] = useState('');
  const [pendingAlignment, setPendingAlignment] = useState<{
    cues: EpisodeCueItem[];
    note: string;
    fitTimelineToo: boolean;
  } | null>(null);

  // Offline 48 kHz master mix state
  const [masterBusy, setMasterBusy] = useState(false);
  const [masterResult, setMasterResult] = useState<OfflineMasterAudioResult | null>(null);

  if (!episode) {
    return (
      <div className="px-3.5 py-4 border-t border-[#26262E] bg-[#0E0E13] text-xs text-[#8C8B86]">
        Pilih atau buat episode untuk mengatur Mixer, VO/Multi-Voice, BGM, dan SFX.
      </div>
    );
  }

  const studio = episode.audioStudio;
  const mixer = { ...DEFAULT_AUDIO_MIXER_STATE, ...studio.mixer };
  const voMismatch = compareVoDurationWithTimeline(episode);
  const preflight = runEpisodeAudioPreflight(episode);

  const updateMixer = (patch: Partial<typeof mixer>) => {
    onUpdateEpisode((prev) => ({
      ...prev,
      audioStudio: {
        ...prev.audioStudio,
        mixer: { ...DEFAULT_AUDIO_MIXER_STATE, ...prev.audioStudio.mixer, ...patch },
      },
    }));
  };

  const pruneAssetIfUnused = async (mediaId: string | null | undefined, studioAfter: typeof studio) => {
    if (!mediaId) return studioAfter.mediaAssets;
    if (isMediaAssetReferencedInAudioStudio(studioAfter, mediaId)) {
      return studioAfter.mediaAssets;
    }
    const nextAssets = { ...studioAfter.mediaAssets };
    delete nextAssets[mediaId];
    await deleteEpisodeMediaBinary(mediaId).catch(() => {});
    return nextAssets;
  };

  const handleUploadSingleVo = async (file: File) => {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    const prevId = studio.singleVo.mediaId;
    const res = await ingestLocalAudioFile(file, 'vo', episode.episodeId);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onStopAudition();
    let unusedPrevId: string | null = null;
    onUpdateEpisode((prev) => {
      const nextAssets = { ...prev.audioStudio.mediaAssets, [res.meta.mediaId]: res.meta };
      const nextStudio = {
        ...prev.audioStudio,
        mediaAssets: nextAssets,
        singleVo: {
          ...prev.audioStudio.singleVo,
          mediaId: res.meta.mediaId,
          trimInSec: 0,
          trimOutSec: null,
        },
      };
      if (prevId && prevId !== res.meta.mediaId && !isMediaAssetReferencedInAudioStudio(nextStudio, prevId)) {
        delete nextAssets[prevId];
        unusedPrevId = prevId;
      }
      const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, nextStudio);
      return {
        ...prev,
        audioStudio: nextStudio,
        durationSec: tl.durationSec,
      };
    });
    if (unusedPrevId) {
      await deleteEpisodeMediaBinary(unusedPrevId).catch(() => {});
    }
    setNoticeMsg(
      `VO Tunggal dimuat (${res.meta.durationSec.toFixed(2)}s${res.meta.sampleRate ? ` · ${res.meta.sampleRate} Hz` : ''}). Cek selisih timeline & alignment bila perlu.`
    );
  };

  const handleClearSingleVo = async () => {
    const prevId = studio.singleVo.mediaId;
    onStopAudition();
    let shouldDeleteBinary = false;
    onUpdateEpisode((prev) => {
      const baseNextStudio = {
        ...prev.audioStudio,
        singleVo: { ...prev.audioStudio.singleVo, mediaId: null, trimInSec: 0, trimOutSec: null },
      };
      const nextAssets = { ...baseNextStudio.mediaAssets };
      if (prevId && !isMediaAssetReferencedInAudioStudio(baseNextStudio, prevId)) {
        delete nextAssets[prevId];
        shouldDeleteBinary = true;
      }
      const nextStudio = { ...baseNextStudio, mediaAssets: nextAssets };
      const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, nextStudio);
      return {
        ...prev,
        audioStudio: nextStudio,
        durationSec: tl.durationSec,
      };
    });
    if (prevId && shouldDeleteBinary) {
      await deleteEpisodeMediaBinary(prevId).catch(() => {});
    }
  };

  const handleUploadSpeakerVo = async (speakerId: string, file: File) => {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    const res = await ingestLocalAudioFile(file, 'vo', episode.episodeId);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    let pruneId: string | null = null;
    onUpdateEpisode((prev) => {
      const prevSpeaker = prev.audioStudio.speakers.find((sp) => sp.speakerId === speakerId);
      const oldId = prevSpeaker?.mediaId;
      const speakers = ensureDefaultMultiVoiceSpeakers(prev.audioStudio.speakers).map((sp) =>
        sp.speakerId === speakerId
          ? { ...sp, mediaId: res.meta.mediaId, trimInSec: 0, trimOutSec: null }
          : sp
      );
      const nextAssets = { ...prev.audioStudio.mediaAssets, [res.meta.mediaId]: res.meta };
      const nextStudio = { ...prev.audioStudio, speakers, mediaAssets: nextAssets };
      if (oldId && oldId !== res.meta.mediaId && !isMediaAssetReferencedInAudioStudio(nextStudio, oldId)) {
        delete nextAssets[oldId];
        pruneId = oldId;
      }
      return { ...prev, audioStudio: nextStudio };
    });
    if (pruneId) await deleteEpisodeMediaBinary(pruneId).catch(() => {});
    setNoticeMsg(`Audio speaker "${speakerId}" dimuat (${res.meta.durationSec.toFixed(2)}s).`);
  };

  const handleClearSpeakerVo = async (speakerId: string) => {
    let pruneId: string | null = null;
    onUpdateEpisode((prev) => {
      const prevSpeaker = prev.audioStudio.speakers.find((sp) => sp.speakerId === speakerId);
      const oldId = prevSpeaker?.mediaId;
      const speakers = ensureDefaultMultiVoiceSpeakers(prev.audioStudio.speakers).map((sp) =>
        sp.speakerId === speakerId ? { ...sp, mediaId: null, trimInSec: 0, trimOutSec: null } : sp
      );
      const nextStudio = { ...prev.audioStudio, speakers };
      const nextAssets = { ...nextStudio.mediaAssets };
      if (oldId && !isMediaAssetReferencedInAudioStudio(nextStudio, oldId)) {
        delete nextAssets[oldId];
        pruneId = oldId;
      }
      return { ...prev, audioStudio: { ...nextStudio, mediaAssets: nextAssets } };
    });
    if (pruneId) await deleteEpisodeMediaBinary(pruneId).catch(() => {});
  };

  const handleUploadCueVo = async (cueId: string, file: File) => {
    setBusy(true);
    setErrorMsg(null);
    const res = await ingestLocalAudioFile(file, 'vo', episode.episodeId);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onUpdateEpisode((prev) => ({
      ...prev,
      audioStudio: {
        ...prev.audioStudio,
        cueVoMap: { ...prev.audioStudio.cueVoMap, [cueId]: res.meta.mediaId },
        mediaAssets: { ...prev.audioStudio.mediaAssets, [res.meta.mediaId]: res.meta },
      },
      cues: prev.cues.map((c) =>
        c.id === cueId
          ? { ...c, voAssetId: res.meta.mediaId, voTrimInSec: 0, voTrimOutSec: null }
          : c
      ),
    }));
  };

  const handleClearCueVo = async (cueId: string) => {
    let pruneId: string | null = null;
    onUpdateEpisode((prev) => {
      const oldId = prev.audioStudio.cueVoMap[cueId] ?? prev.cues.find((c) => c.id === cueId)?.voAssetId;
      const nextCueMap = { ...prev.audioStudio.cueVoMap };
      delete nextCueMap[cueId];
      const nextCues = prev.cues.map((c) => (c.id === cueId ? { ...c, voAssetId: null } : c));
      const nextStudio = { ...prev.audioStudio, cueVoMap: nextCueMap };
      const nextAssets = { ...nextStudio.mediaAssets };
      if (oldId && !isMediaAssetReferencedInAudioStudio(nextStudio, oldId)) {
        delete nextAssets[oldId];
        pruneId = oldId;
      }
      return { ...prev, cues: nextCues, audioStudio: { ...nextStudio, mediaAssets: nextAssets } };
    });
    if (pruneId) await deleteEpisodeMediaBinary(pruneId).catch(() => {});
  };

  const handleUploadBgmTrackFile = async (trackId: string, file: File) => {
    setBusy(true);
    setErrorMsg(null);
    const res = await ingestLocalAudioFile(file, 'bgm', episode.episodeId);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onUpdateEpisode((prev) => {
      const nextTracks = prev.audioStudio.bgmTracks.map((tr) =>
        tr.id === trackId
          ? {
              ...tr,
              mediaId: res.meta.mediaId,
              durationSec: res.meta.durationSec > 0 ? res.meta.durationSec : tr.durationSec,
              trimInSec: 0,
              trimOutSec: null,
              missingMedia: false,
            }
          : tr
      );
      const nextAudio = {
        ...prev.audioStudio,
        bgmTracks: nextTracks,
        mediaAssets: { ...prev.audioStudio.mediaAssets, [res.meta.mediaId]: res.meta },
      };
      const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, nextAudio);
      return { ...prev, audioStudio: nextAudio, durationSec: tl.durationSec };
    });
  };

  const handleRemoveBgmTrack = async (trackId: string) => {
    let pruneId: string | null = null;
    onUpdateEpisode((prev) => {
      const target = prev.audioStudio.bgmTracks.find((x) => x.id === trackId);
      const nextTracks = prev.audioStudio.bgmTracks.filter((x) => x.id !== trackId);
      const nextStudio = { ...prev.audioStudio, bgmTracks: nextTracks };
      const nextAssets = { ...nextStudio.mediaAssets };
      if (target?.mediaId && !isMediaAssetReferencedInAudioStudio(nextStudio, target.mediaId)) {
        delete nextAssets[target.mediaId];
        pruneId = target.mediaId;
      }
      const finalStudio = { ...nextStudio, mediaAssets: nextAssets };
      const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, finalStudio);
      return { ...prev, audioStudio: finalStudio, durationSec: tl.durationSec };
    });
    if (pruneId) await deleteEpisodeMediaBinary(pruneId).catch(() => {});
  };

  const handleUploadSfxCatalogFile = async (
    catalogId: string | null,
    label: string,
    file: File
  ) => {
    setBusy(true);
    setErrorMsg(null);
    const res = await ingestLocalAudioFile(file, 'sfx', episode.episodeId, catalogId);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    onUpdateEpisode((prev) => {
      const newCue = buildSfxCueFromPlayhead(
        label || file.name,
        res.meta.mediaId,
        playheadSec,
        res.meta.durationSec > 0 ? res.meta.durationSec : 1.5,
        catalogId
      );
      const nextAudio = {
        ...prev.audioStudio,
        mediaAssets: { ...prev.audioStudio.mediaAssets, [res.meta.mediaId]: res.meta },
        sfxCues: [...prev.audioStudio.sfxCues, newCue],
      };
      const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, nextAudio);
      return { ...prev, audioStudio: nextAudio, durationSec: tl.durationSec };
    });
  };

  const handleParseTimestampInput = (raw: string) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    const parsed = parseTimestampImportText(raw);
    if (!parsed.ok) {
      setErrorMsg(parsed.error);
      return;
    }
    const nextCues = applyImportedTimestampsToCues(episode.cues, parsed);
    setPendingAlignment({
      cues: nextCues,
      note:
        parsed.precision === 'word'
          ? `Terbaca ${parsed.wordCount} timestamp kata (${parsed.format.toUpperCase()}) siap diterapkan ke ${nextCues.length} cue.`
          : `Terbaca ${parsed.segments.length} segmen timestamp (${parsed.format.toUpperCase()}) — status berlabel estimasi lokal.`,
      fitTimelineToo: false,
    });
  };

  const handleRunOfflineMasterRender = async () => {
    setMasterBusy(true);
    setErrorMsg(null);
    try {
      const res = await renderEpisodeMasterAudio48kStereo(episode);
      setMasterResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal merender master audio 48 kHz.');
    } finally {
      setMasterBusy(false);
    }
  };

  void pruneAssetIfUnused;

  const sfxPoolAssets = Object.values(studio.mediaAssets).filter((m) => m.role === 'sfx');
  const activeSfxCategory =
    SFX_CATEGORY_CATALOG.find((c) => c.id === activeSfxCatId) ?? SFX_CATEGORY_CATALOG[0];

  const speakersList =
    studio.speakers.length > 0
      ? studio.speakers
      : ensureDefaultMultiVoiceSpeakers(studio.speakers);

  const singleVoMeta = studio.singleVo.mediaId
    ? studio.mediaAssets[studio.singleVo.mediaId]
    : null;

  return (
    <div className="px-3.5 py-3 border-t border-[#26262E] bg-[#0E0E13] space-y-3 text-xs">
      {/* Segmented Sub-tabs */}
      <div className="grid grid-cols-3 min-[460px]:grid-cols-5 gap-1.5">
        {(
          [
            { id: 'mixer', label: 'Mixer' },
            { id: 'vo', label: 'VO & Cast' },
            { id: 'bgm', label: 'BGM' },
            { id: 'sfx', label: 'SFX' },
            { id: 'master', label: 'Master 48k' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`min-h-[40px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              subTab === t.id
                ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                : 'bg-[#131318] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-[#F87171]/45 bg-red-500/15 px-3 py-2 text-[#F87171] flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {noticeMsg && (
        <div className="rounded-lg border border-[#4ADE80]/40 bg-[#4ADE80]/10 px-3 py-2 text-[#4ADE80] flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* 1. MIXER */}
      {subTab === 'mixer' && (
        <div className="space-y-2.5">
          {/* Live Stereo Peak Meter + Clipping Indicator */}
          <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#F8F7F4]">
                <Activity className="w-3.5 h-3.5 text-[#E5B454]" />
                Meter Peak Live ({liveMeter?.contextState ?? 'idle'})
              </span>
              <span
                className={`px-2 py-0.5 rounded font-mono text-[10px] border ${
                  liveMeter?.clipping
                    ? 'border-[#F87171] bg-red-500/20 text-[#F87171] font-bold'
                    : 'border-[#26262E] bg-[#0B0B0D] text-[#4ADE80]'
                }`}
              >
                {liveMeter?.clipping ? 'CLIPPING (>0 dBFS)' : 'AMAN (≤-1 dBFS)'}
              </span>
            </div>
            <MeterBar
              label="L"
              linear={liveMeter?.peakLeftLinear ?? 0}
              dbfs={liveMeter?.peakLeftDbfs ?? -120}
            />
            <MeterBar
              label="R"
              linear={liveMeter?.peakRightLinear ?? 0}
              dbfs={liveMeter?.peakRightDbfs ?? -120}
            />
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#F8F7F4]">
              <Sliders className="w-3.5 h-3.5 text-[#E5B454]" />
              Gain Staging (Preview &amp; Master 48 kHz Identik)
            </span>
            <button
              type="button"
              onClick={() => updateMixer({ ...DEFAULT_AUDIO_MIXER_STATE })}
              className="min-h-[34px] px-2.5 rounded border border-[#26262E] bg-[#131318] text-[11px] text-[#F4F3EF] hover:border-[#E5B454] inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3 text-[#E5B454]" />
              Preset Rekomendasi
            </button>
          </div>

          {/* Solo Layer Switch + Limiter + Ducking + VO Mono/Pan */}
          <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] text-[#8C8B86]">Solo Layer:</span>
              <div className="flex items-center gap-1">
                {(['none', 'vo', 'bgm', 'sfx'] as const).map((layerKey) => (
                  <button
                    key={layerKey}
                    type="button"
                    onClick={() => updateMixer({ soloLayer: layerKey })}
                    className={`min-h-[30px] px-2 rounded border font-mono text-[10px] uppercase cursor-pointer ${
                      (mixer.soloLayer ?? 'none') === layerKey
                        ? 'border-[#E5B454] bg-[#E5B454] text-[#0B0B0D] font-bold'
                        : 'border-[#26262E] bg-[#0E0E13] text-[#8C8B86]'
                    }`}
                  >
                    {layerKey === 'none' ? 'Semua' : layerKey}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-[#26262E]">
              <label className="flex items-center justify-between gap-2 text-[11px] text-[#F4F3EF] cursor-pointer">
                <span>BGM Ducking saat VO</span>
                <input
                  type="checkbox"
                  checked={mixer.bgmDuckingEnabled ?? true}
                  onChange={(e) => updateMixer({ bgmDuckingEnabled: e.target.checked })}
                  className="accent-[#E5B454] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-[11px] text-[#F4F3EF] cursor-pointer">
                <span>Limiter -1 dBFS</span>
                <input
                  type="checkbox"
                  checked={mixer.limiterEnabled ?? true}
                  onChange={(e) => updateMixer({ limiterEnabled: e.target.checked })}
                  className="accent-[#E5B454] w-4 h-4"
                />
              </label>
            </div>

            {(mixer.bgmDuckingEnabled ?? true) && (
              <label className="block space-y-1 text-[11px] text-[#8C8B86]">
                <div className="flex justify-between">
                  <span>Kedalaman Ducking BGM</span>
                  <span className="font-mono text-[#E5B454]">
                    -{Math.round((mixer.bgmDuckingAmount ?? 0.45) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.05}
                  value={mixer.bgmDuckingAmount ?? 0.45}
                  onChange={(e) => updateMixer({ bgmDuckingAmount: Number(e.target.value) })}
                  className="w-full h-1.5 rounded bg-[#0E0E13] accent-[#E5B454] cursor-pointer"
                />
              </label>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#26262E] items-center">
              <label className="flex items-center justify-between gap-2 text-[11px] text-[#F4F3EF] cursor-pointer">
                <span>VO Mono Tengah</span>
                <input
                  type="checkbox"
                  checked={Boolean(mixer.voMono)}
                  onChange={(e) => updateMixer({ voMono: e.target.checked })}
                  className="accent-[#E5B454] w-4 h-4"
                />
              </label>
              <label className="space-y-0.5 text-[10px] text-[#8C8B86]">
                <div className="flex justify-between">
                  <span>VO Pan</span>
                  <span className="font-mono text-[#F4F3EF]">
                    {(mixer.voPan ?? 0) === 0
                      ? 'C'
                      : (mixer.voPan ?? 0) < 0
                      ? `L${Math.abs(Math.round((mixer.voPan ?? 0) * 100))}`
                      : `R${Math.round((mixer.voPan ?? 0) * 100)}`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  disabled={Boolean(mixer.voMono)}
                  value={mixer.voMono ? 0 : mixer.voPan ?? 0}
                  onChange={(e) => updateMixer({ voPan: Number(e.target.value) })}
                  className="w-full h-1.5 rounded bg-[#0E0E13] accent-[#E5B454] disabled:opacity-40"
                />
              </label>
            </div>
          </div>

          <div className="space-y-2">
            {(
              [
                { label: 'Master', volKey: 'masterVolume', muteKey: 'masterMuted' },
                { label: 'VO Total', volKey: 'voVolume', muteKey: 'voMuted' },
                { label: 'Narator (Dunia Aneh)', volKey: 'narratorVolume', muteKey: 'narratorMuted' },
                {
                  label: 'Dialog Karakter',
                  volKey: 'characterDialogueVolume',
                  muteKey: 'characterDialogueMuted',
                },
                { label: 'BGM', volKey: 'bgmVolume', muteKey: 'bgmMuted' },
                { label: 'SFX', volKey: 'sfxVolume', muteKey: 'sfxMuted' },
              ] as const
            ).map((row) => {
              const vol = mixer[row.volKey];
              const muted = mixer[row.muteKey];
              return (
                <div
                  key={row.label}
                  className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#F4F3EF]">{row.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono tabular-nums text-[11px] text-[#E5B454]">
                        {Math.round(vol * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => updateMixer({ [row.muteKey]: !muted })}
                        aria-label={`Mute ${row.label}`}
                        className={`min-h-[32px] px-2 rounded border text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                          muted
                            ? 'border-[#F87171]/60 bg-red-500/15 text-[#F87171]'
                            : 'border-[#26262E] bg-[#0E0E13] text-[#8C8B86]'
                        }`}
                      >
                        {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                        <span>{muted ? 'Mute' : 'Aktif'}</span>
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.25}
                    step={0.01}
                    value={vol}
                    onChange={(e) => updateMixer({ [row.volKey]: Number(e.target.value) })}
                    className="w-full h-1.5 rounded bg-[#0E0E13] accent-[#E5B454] cursor-pointer"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. VO & MULTI-VOICE CAST */}
      {subTab === 'vo' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdateEpisode((prev) => ({
                  ...prev,
                  audioStudio: { ...prev.audioStudio, voMode: 'single' },
                }))
              }
              className={`min-h-[40px] px-3 rounded-lg border font-semibold cursor-pointer ${
                studio.voMode === 'single'
                  ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                  : 'bg-[#131318] text-[#F4F3EF] border-[#26262E]'
              }`}
            >
              VO Tunggal
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateEpisode((prev) => ({
                  ...prev,
                  audioStudio: {
                    ...prev.audioStudio,
                    voMode: 'multi_voice',
                    speakers: ensureDefaultMultiVoiceSpeakers(prev.audioStudio.speakers),
                  },
                }))
              }
              className={`min-h-[40px] px-3 rounded-lg border font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                studio.voMode === 'multi_voice'
                  ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                  : 'bg-[#131318] text-[#F4F3EF] border-[#26262E]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Multi-Voice Cast
            </button>
          </div>

          {studio.voMode === 'single' ? (
            <div className="rounded-lg border border-[#26262E] bg-[#131318] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <div className="font-semibold text-[#F8F7F4]">File Voice Over Tunggal</div>
                  <div className="text-[11px] text-[#8C8B86]">
                    Unggah MP3/WAV/M4A/OGG lokal (tanpa API key · tempo &amp; pitch asli utuh).
                  </div>
                </div>
                <label className="min-h-[40px] px-3 rounded-lg bg-[#E5B454] text-[#0B0B0D] font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{busy ? 'Memproses...' : singleVoMeta ? 'Ganti VO' : 'Unggah VO'}</span>
                  <input
                    type="file"
                    accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.webm,audio/*"
                    disabled={busy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadSingleVo(f);
                      e.target.value = '';
                    }}
                    className="sr-only"
                  />
                </label>
              </div>

              {singleVoMeta ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-[#F4F3EF] truncate">{singleVoMeta.fileName}</span>
                    <span className="font-mono text-[#4ADE80] shrink-0">
                      {formatTimecodeMs(singleVoMeta.durationSec)} ·{' '}
                      {singleVoMeta.sampleRate ? `${singleVoMeta.sampleRate} Hz` : 'meta'}{' '}
                      {singleVoMeta.channels ? `· ${singleVoMeta.channels}ch` : ''}
                    </span>
                  </div>
                  <RealWaveformStrip meta={singleVoMeta} />
                  <div className="grid grid-cols-3 gap-2">
                    <label className="space-y-1 text-[10px] text-[#8C8B86]">
                      <span>Start Offset (s)</span>
                      <input
                        type="number"
                        min={0}
                        step={0.1}
                        value={studio.singleVo.startOffsetSec}
                        onChange={(e) =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              singleVo: {
                                ...prev.audioStudio.singleVo,
                                startOffsetSec: Math.max(0, Number(e.target.value) || 0),
                              },
                            },
                          }))
                        }
                        className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-1 text-[10px] text-[#8C8B86]">
                      <span>Trim In (s)</span>
                      <input
                        type="number"
                        min={0}
                        max={singleVoMeta.durationSec}
                        step={0.1}
                        value={studio.singleVo.trimInSec ?? 0}
                        onChange={(e) =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              singleVo: {
                                ...prev.audioStudio.singleVo,
                                trimInSec: Math.max(0, Number(e.target.value) || 0),
                              },
                            },
                          }))
                        }
                        className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-1 text-[10px] text-[#8C8B86]">
                      <span>Trim Out (s)</span>
                      <input
                        type="number"
                        min={0}
                        max={singleVoMeta.durationSec}
                        step={0.1}
                        placeholder={singleVoMeta.durationSec.toFixed(2)}
                        value={studio.singleVo.trimOutSec ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              singleVo: {
                                ...prev.audioStudio.singleVo,
                                trimOutSec: raw ? Math.max(0, Number(raw) || 0) : null,
                              },
                            },
                          }));
                        }}
                        className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="space-y-1 text-[10px] text-[#8C8B86]">
                      <span>Fade In (s)</span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.1}
                        value={studio.singleVo.fadeInSec}
                        onChange={(e) =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              singleVo: {
                                ...prev.audioStudio.singleVo,
                                fadeInSec: Math.max(0, Number(e.target.value) || 0),
                              },
                            },
                          }))
                        }
                        className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-1 text-[10px] text-[#8C8B86]">
                      <span>Fade Out (s)</span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.1}
                        value={studio.singleVo.fadeOutSec}
                        onChange={(e) =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              singleVo: {
                                ...prev.audioStudio.singleVo,
                                fadeOutSec: Math.max(0, Number(e.target.value) || 0),
                              },
                            },
                          }))
                        }
                        className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-1 text-[10px] text-[#8C8B86]">
                      <span>Gain</span>
                      <input
                        type="number"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={studio.singleVo.volume}
                        onChange={(e) =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              singleVo: {
                                ...prev.audioStudio.singleVo,
                                volume: Math.max(0, Math.min(1.5, Number(e.target.value) || 0)),
                              },
                            },
                          }))
                        }
                        className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        auditioningMediaId === singleVoMeta.mediaId
                          ? onStopAudition()
                          : onAuditionMedia(singleVoMeta.mediaId, mixer.masterVolume * mixer.voVolume)
                      }
                      className="min-h-[38px] px-3 rounded-lg bg-[#0E0E13] border border-[#26262E] hover:border-[#E5B454] text-[#F4F3EF] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {auditioningMediaId === singleVoMeta.mediaId ? (
                        <>
                          <Square className="w-3.5 h-3.5 text-[#E5B454]" />
                          <span>Stop Preview</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 text-[#E5B454]" />
                          <span>Preview VO</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateEpisode((prev) => ({
                          ...prev,
                          audioStudio: {
                            ...prev.audioStudio,
                            singleVo: {
                              ...prev.audioStudio.singleVo,
                              muted: !prev.audioStudio.singleVo.muted,
                            },
                          },
                        }))
                      }
                      className={`min-h-[38px] px-3 rounded-lg border text-[11px] cursor-pointer ${
                        studio.singleVo.muted
                          ? 'border-[#F87171]/60 text-[#F87171]'
                          : 'border-[#26262E] text-[#F4F3EF]'
                      }`}
                    >
                      {studio.singleVo.muted ? 'Mute' : 'Aktif'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleClearSingleVo()}
                      className="min-h-[38px] px-3 rounded-lg border border-[#F87171]/40 text-[#F87171] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-[#F2BA59]">
                  Status: Menunggu VO — unggah file VO lokal dari perangkat.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Sync NPC cast buttons */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] text-[#8C8B86]">
                  Narator (laki-laki untuk Dunia Aneh), Kibo, Lumi, &amp; NPC:
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateEpisode((prev) => {
                      const base = ensureDefaultMultiVoiceSpeakers(prev.audioStudio.speakers);
                      const existingIds = new Set(base.map((b) => b.speakerId));
                      const extras = prev.cast
                        .filter((c) => !existingIds.has(c.castId))
                        .map((c, idx) => ({
                          speakerId: c.castId,
                          label: `${c.name} (${c.role})`,
                          roleType: 'npc' as const,
                          voiceGender: 'neutral' as const,
                          order: base.length + idx + 1,
                          gapSec: 0.15,
                          volume: 1,
                          muted: false,
                          solo: false,
                          mediaId: null,
                          fadeInSec: 0,
                          fadeOutSec: 0,
                          startOffsetSec: 0,
                          trimInSec: 0,
                          trimOutSec: null,
                          pan: 0,
                        }));
                      return {
                        ...prev,
                        audioStudio: { ...prev.audioStudio, speakers: [...base, ...extras] },
                      };
                    });
                  }}
                  className="min-h-[34px] px-2.5 rounded border border-[#26262E] bg-[#131318] text-[11px] text-[#E5B454] cursor-pointer"
                >
                  Sinkronkan Cast NPC
                </button>
              </div>

              {speakersList.map((sp) => {
                const spMeta = sp.mediaId ? studio.mediaAssets[sp.mediaId] : null;
                return (
                  <div
                    key={sp.speakerId}
                    className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <div className="font-semibold text-[#F8F7F4]">{sp.label}</div>
                        <div className="font-mono text-[10px] text-[#8C8B86]">
                          ID: {sp.speakerId} · Urutan #{sp.order} · Jeda {sp.gapSec}s
                        </div>
                      </div>
                      <label className="min-h-[36px] px-2.5 rounded bg-[#E5B454] text-[#0B0B0D] font-semibold inline-flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>{spMeta ? 'Ganti' : 'Unggah Audio'}</span>
                        <input
                          type="file"
                          accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.webm,audio/*"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadSpeakerVo(sp.speakerId, f);
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    {spMeta ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#F4F3EF] truncate">{spMeta.fileName}</span>
                          <span className="font-mono text-[#4ADE80]">
                            {formatTimecodeMs(spMeta.durationSec)}
                          </span>
                        </div>
                        <RealWaveformStrip meta={spMeta} />
                        <div className="grid grid-cols-3 gap-1.5">
                          <label className="space-y-0.5 text-[10px] text-[#8C8B86]">
                            <span>Trim In (s)</span>
                            <input
                              type="number"
                              min={0}
                              step={0.1}
                              value={sp.trimInSec ?? 0}
                              onChange={(e) =>
                                onUpdateEpisode((prev) => ({
                                  ...prev,
                                  audioStudio: {
                                    ...prev.audioStudio,
                                    speakers: ensureDefaultMultiVoiceSpeakers(
                                      prev.audioStudio.speakers
                                    ).map((item) =>
                                      item.speakerId === sp.speakerId
                                        ? { ...item, trimInSec: Math.max(0, Number(e.target.value) || 0) }
                                        : item
                                    ),
                                  },
                                }))
                              }
                              className="w-full min-h-[30px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                            />
                          </label>
                          <label className="space-y-0.5 text-[10px] text-[#8C8B86]">
                            <span>Offset Stem (s)</span>
                            <input
                              type="number"
                              min={0}
                              step={0.1}
                              value={sp.startOffsetSec}
                              onChange={(e) =>
                                onUpdateEpisode((prev) => ({
                                  ...prev,
                                  audioStudio: {
                                    ...prev.audioStudio,
                                    speakers: ensureDefaultMultiVoiceSpeakers(
                                      prev.audioStudio.speakers
                                    ).map((item) =>
                                      item.speakerId === sp.speakerId
                                        ? { ...item, startOffsetSec: Math.max(0, Number(e.target.value) || 0) }
                                        : item
                                    ),
                                  },
                                }))
                              }
                              className="w-full min-h-[30px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                            />
                          </label>
                          <label className="space-y-0.5 text-[10px] text-[#8C8B86]">
                            <span>Pan (-1..1)</span>
                            <input
                              type="number"
                              min={-1}
                              max={1}
                              step={0.1}
                              value={sp.pan ?? 0}
                              onChange={(e) =>
                                onUpdateEpisode((prev) => ({
                                  ...prev,
                                  audioStudio: {
                                    ...prev.audioStudio,
                                    speakers: ensureDefaultMultiVoiceSpeakers(
                                      prev.audioStudio.speakers
                                    ).map((item) =>
                                      item.speakerId === sp.speakerId
                                        ? { ...item, pan: Math.max(-1, Math.min(1, Number(e.target.value) || 0)) }
                                        : item
                                    ),
                                  },
                                }))
                              }
                              className="w-full min-h-[30px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                            />
                          </label>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() =>
                              auditioningMediaId === spMeta.mediaId
                                ? onStopAudition()
                                : onAuditionMedia(spMeta.mediaId, mixer.masterVolume * sp.volume)
                            }
                            className="min-h-[34px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] inline-flex items-center gap-1 cursor-pointer"
                          >
                            {auditioningMediaId === spMeta.mediaId ? (
                              <Square className="w-3 h-3 text-[#E5B454]" />
                            ) : (
                              <Play className="w-3 h-3 text-[#E5B454]" />
                            )}
                            <span>{auditioningMediaId === spMeta.mediaId ? 'Stop' : 'Preview'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onUpdateEpisode((prev) => ({
                                ...prev,
                                audioStudio: {
                                  ...prev.audioStudio,
                                  speakers: ensureDefaultMultiVoiceSpeakers(
                                    prev.audioStudio.speakers
                                  ).map((item) =>
                                    item.speakerId === sp.speakerId
                                      ? { ...item, muted: !item.muted }
                                      : item
                                  ),
                                },
                              }))
                            }
                            className={`min-h-[34px] px-2.5 rounded border text-[11px] cursor-pointer ${
                              sp.muted
                                ? 'border-[#F87171]/60 text-[#F87171]'
                                : 'border-[#26262E] text-[#F4F3EF]'
                            }`}
                          >
                            {sp.muted ? 'Mute' : 'Aktif'}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onUpdateEpisode((prev) => ({
                                ...prev,
                                audioStudio: {
                                  ...prev.audioStudio,
                                  speakers: ensureDefaultMultiVoiceSpeakers(
                                    prev.audioStudio.speakers
                                  ).map((item) =>
                                    item.speakerId === sp.speakerId
                                      ? { ...item, solo: !item.solo }
                                      : item
                                  ),
                                },
                              }))
                            }
                            className={`min-h-[34px] px-2 rounded border font-mono text-[10px] cursor-pointer ${
                              sp.solo
                                ? 'border-[#E5B454] bg-[#E5B454]/20 text-[#E5B454]'
                                : 'border-[#26262E] text-[#8C8B86]'
                            }`}
                          >
                            SOLO
                          </button>

                          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#8C8B86]">
                            <span>Vol</span>
                            <input
                              type="range"
                              min={0}
                              max={1.25}
                              step={0.05}
                              value={sp.volume}
                              onChange={(e) =>
                                onUpdateEpisode((prev) => ({
                                  ...prev,
                                  audioStudio: {
                                    ...prev.audioStudio,
                                    speakers: ensureDefaultMultiVoiceSpeakers(
                                      prev.audioStudio.speakers
                                    ).map((item) =>
                                      item.speakerId === sp.speakerId
                                        ? { ...item, volume: Number(e.target.value) }
                                        : item
                                    ),
                                  },
                                }))
                              }
                              className="w-16 accent-[#E5B454]"
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() => void handleClearSpeakerVo(sp.speakerId)}
                            className="ml-auto min-h-[34px] px-2 rounded text-[#8C8B86] hover:text-[#F87171] cursor-pointer"
                            aria-label={`Hapus audio ${sp.label}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#8C8B86]">
                        Menunggu VO — impor file lokal atau gunakan mapping per cue di bawah.
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Per-Cue VO Mapping */}
              {episode.cues.length > 0 && (
                <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-2">
                  <div className="font-semibold text-[#F8F7F4]">Mapping Audio &amp; Timing per Cue</div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {episode.cues.map((c) => {
                      const mappedId = studio.cueVoMap[c.id] ?? c.voAssetId;
                      const cueMeta = mappedId ? studio.mediaAssets[mappedId] : null;
                      const precisionLabel =
                        c.timingSource === 'imported_timestamp'
                          ? 'Word Timestamp'
                          : c.timingSource === 'estimated_local'
                          ? 'Estimasi Lokal'
                          : 'Rencana';
                      return (
                        <div
                          key={c.id}
                          className="rounded border border-[#26262E] bg-[#0E0E13] px-2.5 py-2 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium text-[#F4F3EF] truncate">
                                [{c.speakerName}] {c.text}
                              </div>
                              <div className="font-mono text-[10px] text-[#8C8B86]">
                                {formatTimecodeMs(c.startSec)} – {formatTimecodeMs(c.endSec)} ·{' '}
                                <span className="text-[#E5B454]">{precisionLabel}</span>
                                {cueMeta ? ` · ${cueMeta.fileName}` : ' · Ikut file pembicara'}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {cueMeta && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      auditioningMediaId === cueMeta.mediaId
                                        ? onStopAudition()
                                        : onAuditionMedia(cueMeta.mediaId)
                                    }
                                    className="min-h-[30px] px-2 rounded border border-[#26262E] text-[#E5B454] cursor-pointer"
                                    aria-label="Preview cue VO"
                                  >
                                    {auditioningMediaId === cueMeta.mediaId ? (
                                      <Square className="w-3 h-3" />
                                    ) : (
                                      <Play className="w-3 h-3" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleClearCueVo(c.id)}
                                    className="min-h-[30px] px-1.5 rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F87171] cursor-pointer"
                                    aria-label="Hapus audio cue"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </>
                              )}
                              <label className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#131318] text-[10px] text-[#F4F3EF] inline-flex items-center gap-1 cursor-pointer">
                                <Upload className="w-3 h-3 text-[#E5B454]" />
                                <span>{cueMeta ? 'Ganti' : 'Audio Cue'}</span>
                                <input
                                  type="file"
                                  accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.webm,audio/*"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void handleUploadCueVo(c.id, f);
                                    e.target.value = '';
                                  }}
                                  className="sr-only"
                                />
                              </label>
                            </div>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5 text-[10px] text-[#8C8B86]">
                            <label className="space-y-0.5">
                              <span>Src Start</span>
                              <input
                                type="number"
                                min={0}
                                step={0.1}
                                value={c.voSourceStartSec ?? 0}
                                onChange={(e) =>
                                  onUpdateEpisode((prev) => ({
                                    ...prev,
                                    cues: prev.cues.map((x) =>
                                      x.id === c.id
                                        ? { ...x, voSourceStartSec: Math.max(0, Number(e.target.value) || 0) }
                                        : x
                                    ),
                                  }))
                                }
                                className="w-full px-1 py-0.5 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span>Trim In</span>
                              <input
                                type="number"
                                min={0}
                                step={0.1}
                                value={c.voTrimInSec ?? 0}
                                onChange={(e) =>
                                  onUpdateEpisode((prev) => ({
                                    ...prev,
                                    cues: prev.cues.map((x) =>
                                      x.id === c.id
                                        ? { ...x, voTrimInSec: Math.max(0, Number(e.target.value) || 0) }
                                        : x
                                    ),
                                  }))
                                }
                                className="w-full px-1 py-0.5 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span>Gain</span>
                              <input
                                type="number"
                                min={0}
                                max={1.5}
                                step={0.1}
                                value={c.voGain ?? 1}
                                onChange={(e) =>
                                  onUpdateEpisode((prev) => ({
                                    ...prev,
                                    cues: prev.cues.map((x) =>
                                      x.id === c.id
                                        ? { ...x, voGain: Math.max(0, Math.min(1.5, Number(e.target.value) || 0)) }
                                        : x
                                    ),
                                  }))
                                }
                                className="w-full px-1 py-0.5 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
                              />
                            </label>
                            <div className="flex items-end">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateEpisode((prev) => ({
                                    ...prev,
                                    cues: prev.cues.map((x) =>
                                      x.id === c.id ? { ...x, voMuted: !x.voMuted } : x
                                    ),
                                  }))
                                }
                                className={`w-full py-0.5 rounded border font-mono cursor-pointer ${
                                  c.voMuted
                                    ? 'border-[#F87171]/60 text-[#F87171]'
                                    : 'border-[#26262E] text-[#F4F3EF]'
                                }`}
                              >
                                {c.voMuted ? 'Mute' : 'Aktif'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* VO Duration Mismatch Diagnostic + Timestamp Import + Local Alignment */}
          <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-semibold text-[#F8F7F4]">
                Sinkronisasi Cue &amp; Timestamp Aktual VO
              </span>
              {voMismatch.hasVoAudio && (
                <span
                  className={`font-mono text-[10px] px-2 py-0.5 rounded border ${
                    voMismatch.hasMismatch
                      ? 'border-[#F2BA59]/60 bg-[#F2BA59]/10 text-[#F2BA59]'
                      : 'border-[#4ADE80]/40 bg-[#4ADE80]/10 text-[#4ADE80]'
                  }`}
                >
                  VO {voMismatch.voEndSec.toFixed(2)}s · Timeline {voMismatch.timelineDurationSec.toFixed(2)}s
                </span>
              )}
            </div>

            <p
              className={`text-[11px] ${
                voMismatch.severity === 'warning'
                  ? 'text-[#F2BA59]'
                  : voMismatch.severity === 'ok'
                  ? 'text-[#4ADE80]'
                  : 'text-[#8C8B86]'
              }`}
            >
              {voMismatch.message}
            </p>

            {voMismatch.hasVoAudio && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const prop = buildLocalAlignedCuesProposal(episode);
                    setPendingAlignment({
                      cues: prop.cues,
                      note: prop.note,
                      fitTimelineToo: voMismatch.deltaVsTimelineSec > 0.35,
                    });
                  }}
                  className="min-h-[34px] px-2.5 rounded border border-[#E5B454]/60 bg-[#E5B454]/10 text-[11px] font-semibold text-[#E5B454] cursor-pointer"
                >
                  Deteksi Alignment Lokal
                </button>
                {voMismatch.deltaVsTimelineSec > 0.35 && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateEpisode((prev) => fitTimelineToVoDuration(prev));
                      setNoticeMsg('Durasi timeline diperpanjang mengikuti VO tanpa mempercepat suara.');
                    }}
                    className="min-h-[34px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[11px] text-[#F4F3EF] hover:border-[#E5B454] cursor-pointer"
                  >
                    Perpanjang Shot Akhir (+{voMismatch.deltaVsTimelineSec.toFixed(2)}s)
                  </button>
                )}
              </div>
            )}

            {/* JSON / SRT / VTT Timestamp Import */}
            <div className="pt-2 border-t border-[#26262E] space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] text-[#8C8B86]">
                  Impor Timestamp Kata/Segmen (JSON / SRT / VTT):
                </span>
                <label className="min-h-[32px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[11px] text-[#E5B454] inline-flex items-center gap-1 cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>Pilih File .json/.srt/.vtt</span>
                  <input
                    type="file"
                    accept=".json,.srt,.vtt,text/plain,application/json"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      const txt = await f.text();
                      setTimestampInput(txt);
                      handleParseTimestampInput(txt);
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
              <textarea
                rows={2}
                value={timestampInput}
                onChange={(e) => setTimestampInput(e.target.value)}
                placeholder='Tempel SRT, VTT, atau JSON [{"word":"DI","startSec":0.1,"endSec":0.3}, ...]'
                className="w-full rounded border border-[#26262E] bg-[#0E0E13] px-2 py-1.5 font-mono text-[10px] text-[#F4F3EF]"
              />
              {timestampInput.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => handleParseTimestampInput(timestampInput)}
                  className="min-h-[32px] px-2.5 rounded bg-[#E5B454] text-[#0B0B0D] text-[11px] font-semibold cursor-pointer"
                >
                  Proses Timestamp &amp; Preview
                </button>
              )}
            </div>

            {pendingAlignment && (
              <div className="rounded border border-[#E5B454] bg-[#E5B454]/10 p-2 space-y-2">
                <div className="text-[11px] text-[#F4F3EF]">{pendingAlignment.note}</div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateEpisode((prev) => {
                        const tl = recomputeEpisodeTimeline(
                          prev.scenes,
                          pendingAlignment.cues,
                          prev.audioStudio
                        );
                        const nextEp = {
                          ...prev,
                          scenes: tl.scenes,
                          cues: tl.cues,
                          durationSec: tl.durationSec,
                        };
                        return pendingAlignment.fitTimelineToo
                          ? fitTimelineToVoDuration(nextEp)
                          : nextEp;
                      });
                      setPendingAlignment(null);
                      setNoticeMsg('Timing cue berhasil diperbarui.');
                    }}
                    className="min-h-[32px] px-2.5 rounded bg-[#4ADE80] text-[#0B0B0D] font-bold text-[11px] cursor-pointer"
                  >
                    Terapkan Perubahan
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingAlignment(null)}
                    className="min-h-[32px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] text-[11px] cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. BGM (10 GENRE) */}
      {subTab === 'bgm' && (
        <div className="space-y-2.5">
          <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-2">
            <div className="font-semibold text-[#F8F7F4] flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-[#E5B454]" />
              <span>Katalog BGM (10 Genre Referensi · Tanpa Audio Dummy)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={selectedBgmGenre}
                onChange={(e) => setSelectedBgmGenre(e.target.value)}
                aria-label="Pilih genre BGM"
                className="min-h-[40px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
              >
                {BGM_GENRE_CATALOG.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label} ({g.id})
                  </option>
                ))}
              </select>
              <select
                value={selectedBgmSceneId}
                onChange={(e) => setSelectedBgmSceneId(e.target.value)}
                aria-label="Penempatan adegan BGM"
                className="min-h-[40px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
              >
                <option value="">Seluruh Episode</option>
                {episode.scenes.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    Adegan {sc.order}: {sc.title}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                const label = getBgmGenreLabel(selectedBgmGenre);
                const track = buildBgmTrackFromCatalog(
                  selectedBgmGenre,
                  label,
                  selectedBgmSceneId || null,
                  Math.max(10, episode.durationSec || 15)
                );
                onUpdateEpisode((prev) => ({
                  ...prev,
                  audioStudio: {
                    ...prev.audioStudio,
                    bgmTracks: [...prev.audioStudio.bgmTracks, track],
                  },
                }));
              }}
              className="w-full min-h-[40px] px-3 rounded-lg bg-[#E5B454] text-[#0B0B0D] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Slot Track BGM</span>
            </button>
          </div>

          {studio.bgmTracks.length === 0 ? (
            <p className="text-[11px] text-[#8C8B86] px-1">
              Belum ada track BGM pada episode ini. Pilih genre di atas lalu impor file BGM lokal.
            </p>
          ) : (
            <div className="space-y-2">
              {studio.bgmTracks.map((tr) => {
                const meta = tr.mediaId ? studio.mediaAssets[tr.mediaId] : null;
                return (
                  <div
                    key={tr.id}
                    className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <div className="font-semibold text-[#F8F7F4]">{tr.title}</div>
                        <div className="font-mono text-[10px] text-[#8C8B86]">
                          {tr.genreId} · {tr.sceneId ? `Adegan (${tr.sceneId})` : 'Seluruh Episode'}
                        </div>
                      </div>
                      <label className="min-h-[36px] px-2.5 rounded bg-[#E5B454] text-[#0B0B0D] font-semibold inline-flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>{meta ? 'Ganti File' : 'Impor File Lokal'}</span>
                        <input
                          type="file"
                          accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.webm,audio/*"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadBgmTrackFile(tr.id, f);
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    {!meta || tr.missingMedia ? (
                      <div className="text-[11px] text-[#F87171] flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Belum tersedia — impor file BGM lokal</span>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate text-[#F4F3EF]">{meta.fileName}</span>
                          <span className="font-mono text-[#4ADE80]">
                            {formatTimecodeMs(meta.durationSec)}
                          </span>
                        </div>
                        <RealWaveformStrip meta={meta} />
                      </div>
                    )}

                    {/* Trim, Fade, Loop Crossfade Controls */}
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 text-[10px] text-[#8C8B86]">
                      <label className="space-y-0.5">
                        <span>Start (s)</span>
                        <input
                          type="number"
                          min={0}
                          step={0.1}
                          value={tr.startSec}
                          onChange={(e) =>
                            onUpdateEpisode((prev) => ({
                              ...prev,
                              audioStudio: {
                                ...prev.audioStudio,
                                bgmTracks: prev.audioStudio.bgmTracks.map((x) =>
                                  x.id === tr.id ? { ...x, startSec: Math.max(0, Number(e.target.value) || 0) } : x
                                ),
                              },
                            }))
                          }
                          className="w-full px-1.5 py-1 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span>Trim In (s)</span>
                        <input
                          type="number"
                          min={0}
                          step={0.1}
                          value={tr.trimInSec ?? 0}
                          onChange={(e) =>
                            onUpdateEpisode((prev) => ({
                              ...prev,
                              audioStudio: {
                                ...prev.audioStudio,
                                bgmTracks: prev.audioStudio.bgmTracks.map((x) =>
                                  x.id === tr.id ? { ...x, trimInSec: Math.max(0, Number(e.target.value) || 0) } : x
                                ),
                              },
                            }))
                          }
                          className="w-full px-1.5 py-1 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span>Fade In (s)</span>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.1}
                          value={tr.fadeInSec}
                          onChange={(e) =>
                            onUpdateEpisode((prev) => ({
                              ...prev,
                              audioStudio: {
                                ...prev.audioStudio,
                                bgmTracks: prev.audioStudio.bgmTracks.map((x) =>
                                  x.id === tr.id ? { ...x, fadeInSec: Math.max(0, Number(e.target.value) || 0) } : x
                                ),
                              },
                            }))
                          }
                          className="w-full px-1.5 py-1 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span>Fade Out (s)</span>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          step={0.1}
                          value={tr.fadeOutSec}
                          onChange={(e) =>
                            onUpdateEpisode((prev) => ({
                              ...prev,
                              audioStudio: {
                                ...prev.audioStudio,
                                bgmTracks: prev.audioStudio.bgmTracks.map((x) =>
                                  x.id === tr.id ? { ...x, fadeOutSec: Math.max(0, Number(e.target.value) || 0) } : x
                                ),
                              },
                            }))
                          }
                          className="w-full px-1.5 py-1 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span>Xfade (s)</span>
                        <input
                          type="number"
                          min={0}
                          max={5}
                          step={0.05}
                          value={tr.loopCrossfadeSec ?? 0.35}
                          onChange={(e) =>
                            onUpdateEpisode((prev) => ({
                              ...prev,
                              audioStudio: {
                                ...prev.audioStudio,
                                bgmTracks: prev.audioStudio.bgmTracks.map((x) =>
                                  x.id === tr.id
                                    ? { ...x, loopCrossfadeSec: Math.max(0, Number(e.target.value) || 0) }
                                    : x
                                ),
                              },
                            }))
                          }
                          className="w-full px-1.5 py-1 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                        />
                      </label>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {meta && (
                        <button
                          type="button"
                          onClick={() =>
                            auditioningMediaId === meta.mediaId
                              ? onStopAudition()
                              : onAuditionMedia(meta.mediaId, mixer.masterVolume * mixer.bgmVolume * tr.volume)
                          }
                          className="min-h-[34px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] inline-flex items-center gap-1 cursor-pointer"
                        >
                          {auditioningMediaId === meta.mediaId ? (
                            <Square className="w-3 h-3 text-[#E5B454]" />
                          ) : (
                            <Play className="w-3 h-3 text-[#E5B454]" />
                          )}
                          <span>Preview</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              bgmTracks: prev.audioStudio.bgmTracks.map((x) =>
                                x.id === tr.id ? { ...x, loop: !x.loop } : x
                              ),
                            },
                          }))
                        }
                        className={`min-h-[34px] px-2.5 rounded border text-[11px] cursor-pointer ${
                          tr.loop
                            ? 'border-[#E5B454] text-[#E5B454]'
                            : 'border-[#26262E] text-[#8C8B86]'
                        }`}
                      >
                        Loop: {tr.loop ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              bgmTracks: prev.audioStudio.bgmTracks.map((x) =>
                                x.id === tr.id ? { ...x, muted: !x.muted } : x
                              ),
                            },
                          }))
                        }
                        className={`min-h-[34px] px-2.5 rounded border text-[11px] cursor-pointer ${
                          tr.muted ? 'border-[#F87171] text-[#F87171]' : 'border-[#26262E] text-[#F4F3EF]'
                        }`}
                      >
                        {tr.muted ? 'Mute' : 'Aktif'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              bgmTracks: prev.audioStudio.bgmTracks.map((x) =>
                                x.id === tr.id ? { ...x, solo: !x.solo } : x
                              ),
                            },
                          }))
                        }
                        className={`min-h-[34px] px-2 rounded border font-mono text-[10px] cursor-pointer ${
                          tr.solo
                            ? 'border-[#E5B454] bg-[#E5B454]/20 text-[#E5B454]'
                            : 'border-[#26262E] text-[#8C8B86]'
                        }`}
                      >
                        SOLO
                      </button>
                      <label className="inline-flex items-center gap-1 text-[11px] text-[#8C8B86]">
                        <span>Vol</span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={tr.volume}
                          onChange={(e) =>
                            onUpdateEpisode((prev) => ({
                              ...prev,
                              audioStudio: {
                                ...prev.audioStudio,
                                bgmTracks: prev.audioStudio.bgmTracks.map((x) =>
                                  x.id === tr.id ? { ...x, volume: Number(e.target.value) } : x
                                ),
                              },
                            }))
                          }
                          className="w-16 accent-[#E5B454]"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleRemoveBgmTrack(tr.id)}
                        className="ml-auto min-h-[34px] px-2 rounded text-[#8C8B86] hover:text-[#F87171] cursor-pointer"
                        aria-label="Hapus track BGM"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. SFX (5 KATEGORI + SHARED ASSET POOL) */}
      {subTab === 'sfx' && (
        <div className="space-y-3">
          {/* SFX Category Selector */}
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {SFX_CATEGORY_CATALOG.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveSfxCatId(cat.id)}
                  className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    activeSfxCatId === cat.id
                      ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                      : 'bg-[#131318] text-[#F4F3EF] border-[#26262E]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="rounded-lg border border-[#26262E] bg-[#131318] divide-y divide-[#26262E] max-h-60 overflow-y-auto">
              {activeSfxCategory.items.map((item) => {
                const linkedAsset = Object.values(studio.mediaAssets).find(
                  (m) => m.role === 'sfx' && m.catalogId === item.id
                );
                return (
                  <div
                    key={item.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 flex-wrap"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#F4F3EF]">{item.label}</div>
                      <div className="text-[10px] text-[#8C8B86]">
                        {linkedAsset
                          ? `${linkedAsset.fileName} (${formatTimecodeMs(linkedAsset.durationSec)})`
                          : 'Belum tersedia — impor file lokal'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {linkedAsset && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              auditioningMediaId === linkedAsset.mediaId
                                ? onStopAudition()
                                : onAuditionMedia(linkedAsset.mediaId)
                            }
                            className="min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#E5B454] cursor-pointer"
                            aria-label={`Preview ${item.label}`}
                          >
                            {auditioningMediaId === linkedAsset.mediaId ? (
                              <Square className="w-3 h-3" />
                            ) : (
                              <Play className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateEpisode((prev) => {
                                const cue = buildSfxCueFromPlayhead(
                                  item.label,
                                  linkedAsset.mediaId,
                                  playheadSec,
                                  linkedAsset.durationSec > 0 ? linkedAsset.durationSec : 1.5,
                                  item.id
                                );
                                const nextAudio = {
                                  ...prev.audioStudio,
                                  sfxCues: [...prev.audioStudio.sfxCues, cue],
                                };
                                const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, nextAudio);
                                return { ...prev, audioStudio: nextAudio, durationSec: tl.durationSec };
                              })
                            }
                            className="min-h-[34px] px-2 rounded border border-[#E5B454]/45 bg-[#E5B454]/10 text-[10px] font-semibold text-[#E5B454] cursor-pointer"
                          >
                            + Cue di Playhead
                          </button>
                        </>
                      )}
                      <label className="min-h-[34px] px-2.5 rounded bg-[#E5B454] text-[#0B0B0D] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>{linkedAsset ? 'Ganti' : 'Impor'}</span>
                        <input
                          type="file"
                          accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.webm,audio/*"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadSfxCatalogFile(item.id, item.label, f);
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active SFX Pool & Multi-file Upload */}
          <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-semibold text-[#F8F7F4]">
                Pool Aset SFX Terunggah ({sfxPoolAssets.length})
              </span>
              <label className="min-h-[36px] px-2.5 rounded border border-[#E5B454] text-[#E5B454] font-semibold inline-flex items-center gap-1 cursor-pointer">
                <Upload className="w-3 h-3" />
                <span>Unggah Beberapa SFX</span>
                <input
                  type="file"
                  multiple
                  accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.webm,audio/*"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    for (const f of files) {
                      await handleUploadSfxCatalogFile(null, f.name.replace(/\.[^.]+$/, ''), f);
                    }
                  }}
                  className="sr-only"
                />
              </label>
            </div>
            {sfxPoolAssets.length > 0 && (
              <div className="space-y-1.5">
                {sfxPoolAssets.map((asset) => {
                  const refCount = studio.sfxCues.filter((c) => c.mediaId === asset.mediaId).length;
                  return (
                    <div
                      key={asset.mediaId}
                      className="rounded border border-[#26262E] bg-[#0E0E13] px-2.5 py-1.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[#F4F3EF] truncate">
                          {asset.fileName}
                        </div>
                        <div className="font-mono text-[10px] text-[#8C8B86]">
                          Dipakai oleh {refCount} cue · {formatTimecodeMs(asset.durationSec)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEpisode((prev) => {
                            const cue = buildSfxCueFromPlayhead(
                              asset.fileName.replace(/\.[^.]+$/, ''),
                              asset.mediaId,
                              playheadSec,
                              asset.durationSec > 0 ? asset.durationSec : 1.5,
                              asset.catalogId
                            );
                            const nextAudio = {
                              ...prev.audioStudio,
                              sfxCues: [...prev.audioStudio.sfxCues, cue],
                            };
                            const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, nextAudio);
                            return { ...prev, audioStudio: nextAudio, durationSec: tl.durationSec };
                          })
                        }
                        className="min-h-[32px] px-2 rounded bg-[#E5B454] text-[#0B0B0D] text-[10px] font-semibold shrink-0 cursor-pointer"
                      >
                        + Pakai di {formatTimecodeMs(playheadSec)}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active SFX Cues */}
          <div className="space-y-2">
            <div className="font-semibold text-[#F8F7F4] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#E5B454]" />
              <span>Daftar Cue SFX ({studio.sfxCues.length})</span>
            </div>
            {studio.sfxCues.length === 0 ? (
              <p className="text-[11px] text-[#8C8B86]">Belum ada cue SFX di timeline.</p>
            ) : (
              studio.sfxCues.map((cue) => (
                <div
                  key={cue.id}
                  className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-medium text-[#F4F3EF] truncate">{cue.label}</span>
                    <div className="flex items-center gap-1.5">
                      {cue.mediaId && (
                        <button
                          type="button"
                          onClick={() => {
                            const mid = cue.mediaId;
                            if (!mid) return;
                            if (auditioningMediaId === mid) {
                              onStopAudition();
                            } else {
                              onAuditionMedia(mid, mixer.masterVolume * mixer.sfxVolume * cue.gain);
                            }
                          }}
                          className="min-h-[30px] px-2 rounded border border-[#26262E] text-[#E5B454] cursor-pointer"
                          aria-label={`Preview SFX ${cue.label}`}
                        >
                          {auditioningMediaId === cue.mediaId ? (
                            <Square className="w-3 h-3" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              sfxCues: prev.audioStudio.sfxCues.map((x) =>
                                x.id === cue.id ? { ...x, muted: !x.muted } : x
                              ),
                            },
                          }))
                        }
                        className={`min-h-[30px] px-2 rounded border text-[10px] cursor-pointer ${
                          cue.muted
                            ? 'border-[#F87171]/60 text-[#F87171]'
                            : 'border-[#26262E] text-[#F4F3EF]'
                        }`}
                      >
                        {cue.muted ? 'Mute' : 'Aktif'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEpisode((prev) => {
                            const { nextStudio } = removeSfxCueKeepSharedAsset(
                              prev.audioStudio,
                              cue.id,
                              { pruneUnreferencedAsset: false }
                            );
                            const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, nextStudio);
                            return { ...prev, audioStudio: nextStudio, durationSec: tl.durationSec };
                          })
                        }
                        aria-label={`Hapus cue ${cue.label}`}
                        className="min-h-[30px] px-2 rounded text-[#8C8B86] hover:text-[#F87171] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span className="text-[11px]">Hapus Cue</span>
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    <label className="space-y-0.5 text-[10px] text-[#8C8B86]">
                      <span>Start (s)</span>
                      <input
                        type="number"
                        min={0}
                        step={0.1}
                        value={cue.startSec}
                        onChange={(e) =>
                          onUpdateEpisode((prev) => {
                            const nextSfx = prev.audioStudio.sfxCues.map((x) =>
                              x.id === cue.id
                                ? { ...x, startSec: Math.max(0, Number(e.target.value) || 0) }
                                : x
                            );
                            const nextAudio = { ...prev.audioStudio, sfxCues: nextSfx };
                            const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, nextAudio);
                            return { ...prev, audioStudio: nextAudio, durationSec: tl.durationSec };
                          })
                        }
                        className="w-full min-h-[32px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-0.5 text-[10px] text-[#8C8B86]">
                      <span>Durasi (s)</span>
                      <input
                        type="number"
                        min={0.2}
                        step={0.1}
                        value={cue.durationSec}
                        onChange={(e) =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              sfxCues: prev.audioStudio.sfxCues.map((x) =>
                                x.id === cue.id
                                  ? { ...x, durationSec: Math.max(0.2, Number(e.target.value) || 0.2) }
                                  : x
                              ),
                            },
                          }))
                        }
                        className="w-full min-h-[32px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-0.5 text-[10px] text-[#8C8B86]">
                      <span>Trim In</span>
                      <input
                        type="number"
                        min={0}
                        step={0.05}
                        value={cue.trimInSec ?? 0}
                        onChange={(e) =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              sfxCues: prev.audioStudio.sfxCues.map((x) =>
                                x.id === cue.id
                                  ? { ...x, trimInSec: Math.max(0, Number(e.target.value) || 0) }
                                  : x
                              ),
                            },
                          }))
                        }
                        className="w-full min-h-[32px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-0.5 text-[10px] text-[#8C8B86]">
                      <span>Fade Out</span>
                      <input
                        type="number"
                        min={0}
                        step={0.05}
                        value={cue.fadeOutSec ?? 0.05}
                        onChange={(e) =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              sfxCues: prev.audioStudio.sfxCues.map((x) =>
                                x.id === cue.id
                                  ? { ...x, fadeOutSec: Math.max(0, Number(e.target.value) || 0) }
                                  : x
                              ),
                            },
                          }))
                        }
                        className="w-full min-h-[32px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-0.5 text-[10px] text-[#8C8B86]">
                      <span>Gain</span>
                      <input
                        type="number"
                        min={0}
                        max={1.5}
                        step={0.1}
                        value={cue.gain}
                        onChange={(e) =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              sfxCues: prev.audioStudio.sfxCues.map((x) =>
                                x.id === cue.id
                                  ? {
                                      ...x,
                                      gain: Math.max(0, Math.min(1.5, Number(e.target.value) || 0)),
                                    }
                                  : x
                              ),
                            },
                          }))
                        }
                        className="w-full min-h-[32px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-0.5 text-[10px] text-[#8C8B86]">
                      <span>Pan</span>
                      <input
                        type="number"
                        min={-1}
                        max={1}
                        step={0.1}
                        value={cue.pan ?? 0}
                        onChange={(e) =>
                          onUpdateEpisode((prev) => ({
                            ...prev,
                            audioStudio: {
                              ...prev.audioStudio,
                              sfxCues: prev.audioStudio.sfxCues.map((x) =>
                                x.id === cue.id
                                  ? { ...x, pan: Math.max(-1, Math.min(1, Number(e.target.value) || 0)) }
                                  : x
                              ),
                            },
                          }))
                        }
                        className="w-full min-h-[32px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                  </div>
                  {cue.mediaId && !isMediaAssetReferencedInAudioStudio(studio, cue.mediaId) && (
                    <span className="text-[10px] text-[#F87171]">Asset SFX hilang</span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 5. MASTER 48 KHZ OFFLINE & PREFLIGHT P3.2 */}
      {subTab === 'master' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-[#26262E] bg-[#131318] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#F8F7F4]">
                <ShieldCheck className="w-4 h-4 text-[#E5B454]" />
                Preflight Audio Master P3.1 → Kontrak Encoder P3.2
              </span>
              <span
                className={`px-2 py-0.5 rounded font-mono text-[10px] border ${
                  preflight.overallStatus === 'diblokir'
                    ? 'border-[#F87171]/60 bg-red-500/15 text-[#F87171]'
                    : preflight.overallStatus === 'perlu_perhatian'
                    ? 'border-[#F2BA59]/50 bg-[#F2BA59]/10 text-[#F2BA59]'
                    : 'border-[#4ADE80]/50 bg-[#4ADE80]/10 text-[#4ADE80]'
                }`}
              >
                {preflight.overallStatus.toUpperCase()}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px]">
              {(
                [
                  { label: 'VO / Dialog', st: preflight.voStatus },
                  { label: 'BGM', st: preflight.bgmStatus },
                  { label: 'SFX', st: preflight.sfxStatus },
                ] as const
              ).map((item) => {
                const badge = formatPreflightBadge(item.st);
                return (
                  <div
                    key={item.label}
                    className="rounded border border-[#26262E] bg-[#0E0E13] px-2 py-1.5 space-y-1"
                  >
                    <div className="text-[#8C8B86]">{item.label}</div>
                    <div className={`inline-block px-1.5 py-0.5 rounded border font-mono ${badge.cls}`}>
                      {badge.text}
                    </div>
                  </div>
                );
              })}
              <div className="rounded border border-[#26262E] bg-[#0E0E13] px-2 py-1.5 space-y-1">
                <div className="text-[#8C8B86]">Subtitle / Timing</div>
                <div className="font-mono text-[#E5B454]">
                  {preflight.timingSubtitleStatus === 'siap_word_timestamp'
                    ? 'Word Timestamp'
                    : preflight.timingSubtitleStatus === 'estimasi_sementara'
                    ? 'Estimasi Lokal'
                    : 'Tanpa Cue'}
                </div>
              </div>
            </div>

            {preflight.blockers.length > 0 && (
              <div className="rounded border border-[#F87171]/45 bg-red-500/10 p-2 text-[11px] text-[#F87171] space-y-1">
                {preflight.blockers.map((b, i) => (
                  <div key={i}>• Blokir: {b}</div>
                ))}
              </div>
            )}
            {preflight.warnings.length > 0 && (
              <div className="rounded border border-[#F2BA59]/40 bg-[#F2BA59]/10 p-2 text-[11px] text-[#F2BA59] space-y-1">
                {preflight.warnings.map((w, i) => (
                  <div key={i}>• Catatan: {w}</div>
                ))}
              </div>
            )}

            <button
              type="button"
              disabled={masterBusy}
              onClick={() => void handleRunOfflineMasterRender()}
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#E5B454] text-[#0B0B0D] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <FileAudio2 className="w-4 h-4" />
              <span>
                {masterBusy
                  ? 'Merender Master 48 kHz Stereo...'
                  : 'Render & Verifikasi Audio Master 48 kHz Stereo'}
              </span>
            </button>
          </div>

          {masterResult && (
            <div className="rounded-lg border border-[#26262E] bg-[#131318] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-semibold text-[#F8F7F4]">
                  Hasil Verifikasi Offline Mix 48 kHz Stereo
                </span>
                <span className="font-mono text-[10px] text-[#4ADE80]">
                  {masterResult.sampleRate} Hz · {masterResult.channels}ch ·{' '}
                  {masterResult.durationSec.toFixed(3)}s (Δ {masterResult.durationDeltaMs}ms)
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                <div className="rounded border border-[#26262E] bg-[#0E0E13] px-2 py-1.5">
                  <div className="text-[#8C8B86]">Peak Output</div>
                  <div className={masterResult.metrics.hasClipping ? 'text-[#F87171]' : 'text-[#4ADE80]'}>
                    {masterResult.metrics.peakDbfs <= -100
                      ? '-∞ dBFS'
                      : `${masterResult.metrics.peakDbfs} dBFS`}
                  </div>
                </div>
                <div className="rounded border border-[#26262E] bg-[#0E0E13] px-2 py-1.5">
                  <div className="text-[#8C8B86]">RMS Rata-rata</div>
                  <div className="text-[#F4F3EF]">
                    {masterResult.metrics.rmsDbfs <= -100
                      ? '-∞ dBFS'
                      : `${masterResult.metrics.rmsDbfs} dBFS`}
                  </div>
                </div>
                <div className="rounded border border-[#26262E] bg-[#0E0E13] px-2 py-1.5">
                  <div className="text-[#8C8B86]">Engine / Clip</div>
                  <div className="text-[#E5B454]">
                    {masterResult.engineUsed === 'offline_audio_context' ? 'OfflineCtx' : 'TS PCM'} ·{' '}
                    {masterResult.metrics.clippedSamples}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                {(['vo', 'bgm', 'sfx'] as const).map((lk) => {
                  const rep = masterResult.layerReports[lk];
                  return (
                    <div
                      key={lk}
                      className="rounded border border-[#26262E] bg-[#0E0E13] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px]"
                    >
                      <span className="font-mono uppercase font-bold text-[#E5B454]">{lk}</span>
                      <span className="text-[#F4F3EF] text-right">{rep.note}</span>
                    </div>
                  );
                })}
              </div>

              {onAuditionMasterBuffer && (
                <button
                  type="button"
                  onClick={() =>
                    auditioningMediaId === '__offline_master__'
                      ? onStopAudition()
                      : onAuditionMasterBuffer(
                          masterResult.leftChannel,
                          masterResult.rightChannel,
                          masterResult.sampleRate
                        )
                  }
                  className="w-full min-h-[38px] px-3 rounded-lg border border-[#E5B454] bg-[#0E0E13] text-[#E5B454] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {auditioningMediaId === '__offline_master__' ? (
                    <>
                      <Square className="w-3.5 h-3.5" />
                      <span>Stop Mix Master</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Dengarkan Hasil Mix Offline 48 kHz</span>
                    </>
                  )}
                </button>
              )}

              <p className="text-[10px] text-[#8C8B86]">
                Buffer stereo 48 kHz ({masterResult.sampleCount.toLocaleString('id-ID')} sampel) + WAV{' '}
                {Math.round(masterResult.wavBuffer.byteLength / 1024)} KB siap dipanggil encoder H.264 + AAC pada P3.2 (belum melakukan ekspor MP4 pada tahap P3.1).
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
