import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  RefreshCw,
  Share2,
  Square,
  X,
} from 'lucide-react';
import {
  formatTimecodeMs,
  type KiboverseEpisodeRecord,
} from '../types/productionLayout';
import type { ProductionAssetResolvers } from '../studio/productionStageEngine';
import {
  EXPORT_DEFAULT_BITRATE_MBPS,
  deleteServerMp4ExportJob,
  formatBytesReadable,
  probeMp4ExportCapabilities,
  runDeterministicMp4Export,
  runMp4ExportPreflight,
  type Mp4EncoderPath,
  type Mp4ExportCapabilities,
  type Mp4ExportProgressSnapshot,
  type Mp4ExportVerificationResult,
} from '../studio/mp4ExportEngine';

export interface ExportMp4ModalProps {
  open: boolean;
  onClose: () => void;
  restoreFocusTo?: HTMLElement | null;
  activeEpisode: KiboverseEpisodeRecord | null;
  resolvers: ProductionAssetResolvers;
  onOpenSettings: () => void;
  onNavigateToFix?: (tab: 'pemutar' | 'storyboard' | 'karakter' | 'sampul') => void;
}

const BITRATE_CHOICES = [15, 16, 18, 20] as const;

const RENDER_PIPELINE_STEPS = [
  { id: 'preparing', label: 'Persiapan' },
  { id: 'mixing_audio', label: 'Mix Audio' },
  { id: 'rendering_frames', label: 'Render Frame' },
  { id: 'finalizing', label: 'Finalisasi' },
  { id: 'verifying', label: 'Verifikasi' },
] as const;

export function ExportMp4Modal({
  open,
  onClose,
  restoreFocusTo,
  activeEpisode,
  resolvers,
  onOpenSettings,
  onNavigateToFix,
}: ExportMp4ModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastResultRef = useRef<Mp4ExportVerificationResult | null>(null);
  const renderLockRef = useRef(false);

  const [capabilities, setCapabilities] = useState<Mp4ExportCapabilities | null>(null);
  const [probingCaps, setProbingCaps] = useState(false);

  const [encoderPath, setEncoderPath] = useState<Mp4EncoderPath>('server_ffmpeg');
  const [bitrateMbps, setBitrateMbps] = useState<number>(EXPORT_DEFAULT_BITRATE_MBPS);
  const [includeWatermark, setIncludeWatermark] = useState<boolean>(true);
  const [includeStoryTitleOverlay, setIncludeStoryTitleOverlay] = useState<boolean>(false);
  const [confirmSilentExport, setConfirmSilentExport] = useState<boolean>(false);
  const [confirmHardwareFallback, setConfirmHardwareFallback] = useState<boolean>(false);

  const [phase, setPhase] = useState<'idle' | 'rendering' | 'completed' | 'error' | 'cancelled'>('idle');
  const [progress, setProgress] = useState<Mp4ExportProgressSnapshot | null>(null);
  const [result, setResult] = useState<Mp4ExportVerificationResult | null>(null);
  const [errorInfo, setErrorInfo] = useState<{ stage: string; message: string } | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  const releaseCompletedArtifacts = useCallback((target: Mp4ExportVerificationResult | null) => {
    if (!target) return;
    if (target.previewUrl && target.previewUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(target.previewUrl);
      } catch {
        // ignore
      }
    }
    if (target.serverJobId) {
      deleteServerMp4ExportJob(target.serverJobId);
    }
  }, []);

  // Probe real capabilities when modal opens
  useEffect(() => {
    if (!open) return;
    setIncludeWatermark(Boolean(activeEpisode?.coverConfig?.showWatermark ?? true));
    setIncludeStoryTitleOverlay(false);
    setConfirmSilentExport(false);
    setConfirmHardwareFallback(false);
    setShareNotice(null);

    if (phase === 'idle') {
      setProbingCaps(true);
      void probeMp4ExportCapabilities()
        .then((caps) => {
          setCapabilities(caps);
          if (caps.recommendedEncoderPath) {
            setEncoderPath(caps.recommendedEncoderPath);
          }
        })
        .finally(() => setProbingCaps(false));
    }
  }, [open, activeEpisode?.episodeId, activeEpisode?.coverConfig?.showWatermark, phase]);

  // Focus & Escape handling (prevent accidental backdrop close while actively rendering)
  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase !== 'rendering') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (restoreFocusTo && typeof restoreFocusTo.focus === 'function') {
        restoreFocusTo.focus();
      }
    };
  }, [open, onClose, restoreFocusTo, phase]);

  // Release any completed object URL / server temp file when modal completely closes
  // ONLY if user is no longer rendering and closes the dialog intentionally.
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      releaseCompletedArtifacts(lastResultRef.current);
      lastResultRef.current = null;
    };
  }, [releaseCompletedArtifacts]);

  const preflight = useMemo(
    () =>
      runMp4ExportPreflight(activeEpisode, capabilities, {
        bitrateMbps,
        confirmSilentExport,
        confirmHardwareFallback,
        includeWatermark,
        includeStoryTitleOverlay,
      }),
    [
      activeEpisode,
      capabilities,
      bitrateMbps,
      confirmSilentExport,
      confirmHardwareFallback,
      includeWatermark,
      includeStoryTitleOverlay,
    ]
  );

  const handleRefreshProbe = async () => {
    setProbingCaps(true);
    try {
      const caps = await probeMp4ExportCapabilities();
      setCapabilities(caps);
      if (caps.recommendedEncoderPath) {
        setEncoderPath(caps.recommendedEncoderPath);
      }
    } finally {
      setProbingCaps(false);
    }
  };

  const handleStartExport = async () => {
    if (!activeEpisode || !preflight.canStartExport || renderLockRef.current) return;

    renderLockRef.current = true;
    // Clean any old completed artifact before starting new one
    if (lastResultRef.current) {
      releaseCompletedArtifacts(lastResultRef.current);
      lastResultRef.current = null;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setResult(null);
    setErrorInfo(null);
    setShareNotice(null);
    setPhase('rendering');
    setProgress({
      stage: 'preparing',
      stageLabel: 'Persiapan Snapshot & Aset',
      detailText: 'Mengunci snapshot episode & memeriksa kesiapan renderer...',
      progressPercent: 2,
      currentFrame: 0,
      totalFrames: preflight.totalFrames,
      actualFps: 0,
      elapsedSec: 0,
      etaSec: null,
      assetsLoaded: 0,
      assetsTotal: 1,
      audioStatusText: 'Menunggu mix 48 kHz...',
      tabWasHidden: false,
    });

    let activeStageName = 'Persiapan';
    try {
      const res = await runDeterministicMp4Export({
        episode: activeEpisode,
        resolvers,
        encoderPath,
        bitrateMbps,
        overlayOptions: {
          includeWatermark,
          includeStoryTitleOverlay,
        },
        confirmSilentExport,
        confirmHardwareFallback,
        signal: controller.signal,
        onProgress: (snap) => {
          activeStageName = snap.stageLabel;
          setProgress(snap);
        },
      });
      lastResultRef.current = res;
      setResult(res);
      setPhase('completed');
    } catch (err) {
      if (controller.signal.aborted && err instanceof DOMException && err.name === 'AbortError') {
        setPhase('cancelled');
      } else {
        setErrorInfo({
          stage: activeStageName,
          message: err instanceof Error ? err.message : 'Terjadi kegagalan saat merender MP4.',
        });
        setPhase('error');
      }
    } finally {
      abortControllerRef.current = null;
      renderLockRef.current = false;
    }
  };

  const handleCancelRender = () => {
    abortControllerRef.current?.abort();
  };

  const handleRetryReset = () => {
    setErrorInfo(null);
    setProgress(null);
    setPhase('idle');
    void handleRefreshProbe();
  };

  const handleDownloadMp4 = () => {
    if (!result) return;
    const anchor = document.createElement('a');
    anchor.href = result.downloadUrl;
    anchor.download = result.fileName;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleShareOrSaveVideo = async () => {
    if (!result || shareBusy) return;
    setShareBusy(true);
    setShareNotice(null);
    try {
      let fileBlob = result.blob;
      if (!fileBlob) {
        const resp = await fetch(result.previewUrl, { cache: 'no-store' });
        if (!resp.ok) throw new Error('Gagal membaca stream MP4 untuk dibagikan.');
        fileBlob = await resp.blob();
      }
      const mp4File = new File([fileBlob], result.fileName, { type: 'video/mp4' });
      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
        share?: (data?: ShareData) => Promise<void>;
      };
      if (typeof nav.share === 'function' && nav.canShare?.({ files: [mp4File] })) {
        await nav.share({
          files: [mp4File],
          title: activeEpisode?.title || result.fileName,
        });
        setShareNotice('Dialog sistem terbuka. Pilih "Save Video" / "Simpan Video" bila tersedia di perangkat.');
      } else {
        setShareNotice(
          'Browser ini belum mendukung Web Share File langsung. Tekan "Unduh MP4", buka file dari app Files di iPhone, lalu pilih Share -> Simpan Video.'
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setShareNotice('Berbagi dibatalkan.');
      } else {
        setShareNotice(
          'Tidak dapat membuka share sheet. Gunakan tombol "Unduh MP4", lalu di iPhone buka dari Files -> Share -> Simpan Video.'
        );
      }
    } finally {
      setShareBusy(false);
    }
  };

  const handleCloseModal = () => {
    if (phase === 'rendering') return;
    onClose();
  };

  if (!open) return null;

  const canUseShare =
    typeof navigator !== 'undefined' &&
    typeof (navigator as Navigator & { share?: unknown }).share === 'function';

  const currentStepIndex = progress
    ? RENDER_PIPELINE_STEPS.findIndex((s) => s.id === progress.stage)
    : -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2.5 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget && phase !== 'rendering') {
          handleCloseModal();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-mp4-modal-title"
        className="w-full max-w-xl max-h-[92dvh] flex flex-col rounded-xl bg-[#131318] border border-[#26262E] text-[#F4F3EF] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#26262E] bg-[#0B0B0D] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Film className="w-4 h-4 text-[#E5B454] shrink-0" />
            <div className="min-w-0">
              <h2
                id="export-mp4-modal-title"
                className="font-display text-sm sm:text-base font-semibold text-[#F8F7F4] truncate"
              >
                Export MP4 Final
              </h2>
              <p className="text-[11px] text-[#8C8B86] font-mono tabular-nums truncate">
                1080 × 1920 · 30 FPS · H.264 + AAC 48 kHz
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            disabled={phase === 'rendering'}
            onClick={handleCloseModal}
            aria-label="Tutup modal Export MP4"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] hover:text-[#E5B454] disabled:opacity-40 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 text-xs leading-relaxed">
          {phase === 'idle' && (
            <>
              {/* Clean Preflight Spec Summary (zero static pills) */}
              <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] divide-y divide-[#26262E]">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#8C8B86]">Episode</span>
                  <span className="font-semibold text-[#F8F7F4] text-right truncate max-w-[230px]">
                    {preflight.episodeTitle}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#8C8B86]">Output</span>
                  <span className="font-mono tabular-nums text-[#F4F3EF] text-right">
                    {preflight.width} × {preflight.height} · {preflight.fps} FPS · {preflight.totalFrames} frame
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#8C8B86]">Durasi &amp; Estimasi</span>
                  <span className="font-mono tabular-nums text-[#F4F3EF] text-right">
                    {formatTimecodeMs(preflight.durationSec)} · ~{formatBytesReadable(preflight.estimatedSizeBytes)}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#8C8B86]">Kualitas Visual</span>
                  <span className="text-[#F4F3EF] text-right truncate max-w-[250px]">
                    {preflight.qualityPresetLabel}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#8C8B86]">Layer Audio</span>
                  <span className="font-mono tabular-nums text-[11px] text-[#F4F3EF] text-right">
                    VO: {preflight.activeAudioLayers.vo} · BGM: {preflight.activeAudioLayers.bgm} · SFX: {preflight.activeAudioLayers.sfx}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#8C8B86]">Subtitle &amp; Watermark</span>
                  <span className="text-[11px] text-[#F4F3EF] text-right max-w-[260px]">
                    {preflight.subtitleSummary} · Watermark {preflight.watermarkActive ? '@kiboverse ON' : 'OFF'}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[#8C8B86]">Status Kesiapan</span>
                  <span
                    className={`font-semibold ${
                      preflight.statusLabel === 'Siap Export MP4'
                        ? 'text-[#4ADE80]'
                        : preflight.statusLabel === 'Perlu Konfirmasi'
                        ? 'text-[#E5B454]'
                        : 'text-[#F87171]'
                    }`}
                  >
                    {probingCaps ? 'Memeriksa encoder...' : preflight.statusLabel}
                  </span>
                </div>
              </div>

              {/* Encoder, Bitrate & Overlay Toggles */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#F8F7F4]">Jalur Encoder MP4</span>
                  <button
                    type="button"
                    disabled={probingCaps}
                    onClick={() => void handleRefreshProbe()}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#26262E] text-[11px] text-[#F4F3EF] hover:border-[#E5B454] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${probingCaps ? 'animate-spin' : ''}`} />
                    <span>Cek Ulang</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!capabilities?.serverFfmpegAvailable}
                    onClick={() => setEncoderPath('server_ffmpeg')}
                    className={`min-h-[44px] px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      encoderPath === 'server_ffmpeg'
                        ? 'border-[#E5B454] bg-[#E5B454]/12 text-[#F8F7F4]'
                        : 'border-[#26262E] bg-[#0E0E13] text-[#8C8B86]'
                    }`}
                  >
                    <div className="font-semibold text-xs text-[#F8F7F4]">
                      Server FFmpeg (H.264 + AAC)
                    </div>
                    <div className="text-[11px] text-[#8C8B86] truncate">
                      {capabilities?.serverFfmpegAvailable
                        ? 'BT.709 · yuv420p · faststart · ffprobe verified'
                        : capabilities?.serverError || 'FFmpeg server belum tersedia'}
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={!capabilities?.browserWebCodecsAvailable}
                    onClick={() => setEncoderPath('browser_webcodecs')}
                    className={`min-h-[44px] px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      encoderPath === 'browser_webcodecs'
                        ? 'border-[#E5B454] bg-[#E5B454]/12 text-[#F8F7F4]'
                        : 'border-[#26262E] bg-[#0E0E13] text-[#8C8B86]'
                    }`}
                  >
                    <div className="font-semibold text-xs text-[#F8F7F4]">
                      Browser WebCodecs (H.264 + AAC)
                    </div>
                    <div className="text-[11px] text-[#8C8B86] truncate">
                      {capabilities?.browserWebCodecsAvailable
                        ? `${capabilities.browserVideoCodec} + ${capabilities.browserAudioCodec}`
                        : capabilities?.browserWebCodecsReason || 'WebCodecs tidak didukung'}
                    </div>
                  </button>
                </div>

                {/* Bitrate & Overlay Toggles */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[#8C8B86]">Target Bitrate HD:</span>
                    <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0E0E13] border border-[#26262E]">
                      {BITRATE_CHOICES.map((mbps) => (
                        <button
                          key={mbps}
                          type="button"
                          onClick={() => setBitrateMbps(mbps)}
                          className={`min-h-[34px] px-2.5 rounded-md font-mono tabular-nums text-[11px] font-semibold transition-colors cursor-pointer ${
                            bitrateMbps === mbps
                              ? 'bg-[#E5B454] text-[#0B0B0D]'
                              : 'text-[#8C8B86] hover:text-[#F8F7F4]'
                          }`}
                        >
                          {mbps}M
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none min-h-[36px]">
                      <input
                        type="checkbox"
                        checked={includeWatermark}
                        onChange={(e) => setIncludeWatermark(e.target.checked)}
                        className="accent-[#E5B454] w-4 h-4 rounded"
                      />
                      <span className="text-[#F4F3EF]">Watermark @kiboverse</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none min-h-[36px]">
                      <input
                        type="checkbox"
                        checked={includeStoryTitleOverlay}
                        onChange={(e) => setIncludeStoryTitleOverlay(e.target.checked)}
                        className="accent-[#E5B454] w-4 h-4 rounded"
                      />
                      <span className="text-[#F4F3EF]">Overlay Judul Cerita</span>
                    </label>
                  </div>
                </div>

                <p className="text-[11px] text-[#8C8B86] font-mono">
                  {preflight.actualQualityNote}
                </p>
              </div>

              {/* Preflight Issues */}
              {preflight.issues.length > 0 && (
                <div className="space-y-2">
                  {preflight.issues.map((issue) => (
                    <div
                      key={issue.id}
                      className={`rounded-lg border px-3 py-2.5 flex items-start justify-between gap-3 ${
                        issue.severity === 'blocker'
                          ? 'border-[#F87171]/45 bg-red-500/10 text-[#FCA5A5]'
                          : 'border-[#E5B454]/40 bg-[#E5B454]/10 text-[#F4F3EF]'
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{issue.message}</span>
                      </div>
                      {issue.fixTarget && onNavigateToFix && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigateToFix(issue.fixTarget!.tab);
                          }}
                          className="min-h-[36px] px-2.5 py-1 rounded-md border border-[#26262E] bg-[#0B0B0D] text-[11px] font-semibold text-[#E5B454] hover:border-[#E5B454] shrink-0 cursor-pointer"
                        >
                          Perbaiki
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Explicit Confirmations when needed */}
              {preflight.requiresSilentConfirmation && (
                <label className="flex items-start gap-2.5 rounded-lg border border-[#E5B454]/40 bg-[#E5B454]/10 px-3.5 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmSilentExport}
                    onChange={(e) => setConfirmSilentExport(e.target.checked)}
                    className="accent-[#E5B454] w-4 h-4 mt-0.5 shrink-0"
                  />
                  <span className="text-[#F4F3EF]">
                    Saya konfirmasi ingin mengekspor MP4 hening (tetap menyertakan track audio AAC 48 kHz stereo silent).
                  </span>
                </label>
              )}

              {preflight.requiresHardwareFallbackConfirmation && (
                <label className="flex items-start gap-2.5 rounded-lg border border-[#E5B454]/40 bg-[#E5B454]/10 px-3.5 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmHardwareFallback}
                    onChange={(e) => setConfirmHardwareFallback(e.target.checked)}
                    className="accent-[#E5B454] w-4 h-4 mt-0.5 shrink-0"
                  />
                  <span className="text-[#F4F3EF]">
                    Setuju memakai mode Software GL aman (resolusi tetap 1080×1920, shadow 1024px, tanpa MSAA).
                  </span>
                </label>
              )}
            </>
          )}

          {/* Rendering Progress Phase */}
          {phase === 'rendering' && progress && (
            <div className="space-y-4">
              {/* Step strip */}
              <div className="grid grid-cols-5 gap-1.5 text-[11px]">
                {RENDER_PIPELINE_STEPS.map((step, idx) => {
                  const isDone = currentStepIndex > idx || progress.stage === 'completed';
                  const isActive = currentStepIndex === idx;
                  return (
                    <div
                      key={step.id}
                      className={`rounded-md border px-2 py-1.5 text-center truncate ${
                        isActive
                          ? 'border-[#E5B454] bg-[#E5B454]/15 text-[#E5B454] font-semibold'
                          : isDone
                          ? 'border-[#4ADE80]/40 bg-emerald-500/10 text-[#4ADE80]'
                          : 'border-[#26262E] bg-[#0E0E13] text-[#8C8B86]'
                      }`}
                    >
                      {step.label}
                    </div>
                  );
                })}
              </div>

              <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2 className="w-4 h-4 text-[#E5B454] animate-spin shrink-0" />
                    <span className="font-semibold text-[#F8F7F4] truncate">
                      {progress.stageLabel}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-sm font-semibold text-[#E5B454] shrink-0">
                    {progress.progressPercent}%
                  </span>
                </div>

                {/* Progress bar */}
                <div className="w-full h-2.5 rounded-full bg-[#1C1C24] overflow-hidden">
                  <div
                    className="h-full bg-[#E5B454] transition-[width] duration-200"
                    style={{ width: `${progress.progressPercent}%` }}
                  />
                </div>

                <p className="text-[#8C8B86]">{progress.detailText}</p>

                <div className="pt-2 border-t border-[#26262E] grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono tabular-nums text-[11px]">
                  <div>
                    <span className="text-[#8C8B86] block">Frame</span>
                    <span className="text-[#F8F7F4]">
                      {progress.currentFrame} / {progress.totalFrames}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#8C8B86] block">Kecepatan &amp; ETA</span>
                    <span className="text-[#F8F7F4]">
                      {progress.actualFps > 0 ? `${progress.actualFps} fps` : 'Menyiapkan'}{' '}
                      {progress.etaSec !== null ? `· ~${progress.etaSec}s` : ''}
                    </span>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <span className="text-[#8C8B86] block">Aset &amp; Elapsed</span>
                    <span className="text-[#F8F7F4]">
                      {progress.assetsLoaded}/{progress.assetsTotal} aset · {progress.elapsedSec}s
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#26262E] text-[11px] text-[#8C8B86] font-mono">
                  Audio Master: {progress.audioStatusText}
                </div>
              </div>

              {progress.tabWasHidden && (
                <div className="rounded-lg border border-[#E5B454]/40 bg-[#E5B454]/10 px-3.5 py-2 text-[11px] text-[#F4F3EF]">
                  Tab sempat berpindah ke latar belakang. Pastikan tab tetap terbuka agar timer browser dan GPU menyelesaikan frame 30 FPS dengan stabil.
                </div>
              )}
            </div>
          )}

          {/* Error / Cancelled Phase */}
          {(phase === 'error' || phase === 'cancelled') && (
            <div className="space-y-3">
              <div className="rounded-lg border border-[#F87171]/45 bg-red-500/10 p-4 space-y-2 text-[#FCA5A5]">
                <div className="flex items-center gap-2 font-semibold text-sm text-[#F87171]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    {phase === 'cancelled'
                      ? 'Export MP4 Dibatalkan'
                      : `Export MP4 Gagal pada Tahap ${errorInfo?.stage || 'Rendering'}`}
                  </span>
                </div>
                <p className="text-xs text-[#F4F3EF]">
                  {phase === 'cancelled'
                    ? 'Semua frame sementara, buffer audio, dan proses encoder telah dibersihkan dengan aman. Data episode Anda tetap utuh.'
                    : errorInfo?.message}
                </p>
                {phase === 'error' && (
                  <p className="text-[11px] text-[#8C8B86]">
                    Saran pemulihan: periksa kembali panel Preflight atau ganti jalur encoder bila tersedia, lalu tekan Coba Lagi.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Completed & Verified Phase */}
          {phase === 'completed' && result && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#4ADE80]/40 bg-emerald-500/10 px-3.5 py-2.5 flex items-center gap-2.5 text-[#4ADE80]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="font-semibold">
                  MP4 Final Terverifikasi — Video H.264 &amp; Audio AAC 48 kHz Stereo Aktif
                </span>
              </div>

              {/* Real MP4 Preview Video Player */}
              <div className="rounded-lg border border-[#26262E] bg-[#0B0B0D] p-3 flex flex-col sm:flex-row items-center gap-4">
                <div className="w-[168px] aspect-[9/16] rounded-md overflow-hidden bg-black border border-[#26262E] shrink-0">
                  <video
                    key={result.previewUrl}
                    controls
                    playsInline
                    preload="metadata"
                    src={result.previewUrl}
                    className="w-full h-full object-contain bg-black"
                  />
                </div>

                <div className="flex-1 w-full min-w-0 divide-y divide-[#26262E] text-[11px] font-mono tabular-nums">
                  <div className="py-1.5 flex justify-between gap-2">
                    <span className="text-[#8C8B86]">File</span>
                    <span className="text-[#F8F7F4] truncate max-w-[200px]">{result.fileName}</span>
                  </div>
                  <div className="py-1.5 flex justify-between gap-2">
                    <span className="text-[#8C8B86]">Ukuran</span>
                    <span className="text-[#E5B454] font-semibold">
                      {formatBytesReadable(result.fileSizeBytes)}
                    </span>
                  </div>
                  <div className="py-1.5 flex justify-between gap-2">
                    <span className="text-[#8C8B86]">Video Track</span>
                    <span className="text-[#F4F3EF] text-right">
                      {result.videoCodec} · {result.width}×{result.height} · {result.fps} FPS
                    </span>
                  </div>
                  <div className="py-1.5 flex justify-between gap-2">
                    <span className="text-[#8C8B86]">Audio Track</span>
                    <span className="text-[#F4F3EF] text-right">
                      {result.audioCodec} · {result.audioSampleRate / 1000} kHz {result.audioChannels}ch
                    </span>
                  </div>
                  <div className="py-1.5 flex justify-between gap-2">
                    <span className="text-[#8C8B86]">Durasi &amp; Frame</span>
                    <span className="text-[#F4F3EF]">
                      {result.durationSec.toFixed(3)}s · {result.frameCount} frame (Δ{result.durationDeltaMs}ms)
                    </span>
                  </div>
                  <div className="py-1.5 flex justify-between gap-2">
                    <span className="text-[#8C8B86]">Audio Mix MP4</span>
                    <span className="text-[#F4F3EF]">
                      {result.isSilentConfirmed
                        ? 'Track AAC silence (konfirmasi)'
                        : `Peak ${result.audioPeakDbfs} dBFS · RMS ${result.audioRmsDbfs} dBFS`}
                    </span>
                  </div>
                  <div className="py-1.5 flex justify-between gap-2">
                    <span className="text-[#8C8B86]">Jalur Encoder</span>
                    <span className="text-[#F4F3EF]">
                      {result.encoderPath === 'server_ffmpeg'
                        ? 'Server FFmpeg + faststart'
                        : 'Browser WebCodecs + faststart'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Verification Checks Summary */}
              <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] px-3.5 py-2.5 text-[11px] space-y-1.5">
                <div className="font-semibold text-[#F8F7F4]">
                  Hasil Pemeriksaan Track &amp; Frame
                </div>
                <div className="text-[#8C8B86] font-mono">
                  Frame non-hitam: {result.frameChecks.map((f) => `${f.label} (${f.meanLuma} luma)`).join(' · ')}
                </div>
                <div className="text-[#8C8B86] font-mono">
                  Layer Audio — VO: {result.layers.vo.status === 'verified_active' ? `aktif (${result.layers.decodedLayerEnergy?.vo.rmsDbfs ?? result.layers.vo.rmsDbfs} dBFS)` : result.layers.vo.status} · BGM:{' '}
                  {result.layers.bgm.status === 'verified_active' ? `aktif (${result.layers.decodedLayerEnergy?.bgm.rmsDbfs ?? result.layers.bgm.rmsDbfs} dBFS)` : result.layers.bgm.status} · SFX:{' '}
                  {result.layers.sfx.status === 'verified_active' ? `aktif (${result.layers.decodedLayerEnergy?.sfx.rmsDbfs ?? result.layers.sfx.rmsDbfs} dBFS)` : result.layers.sfx.status}
                </div>
              </div>

              {shareNotice && (
                <div className="rounded-lg border border-[#E5B454]/40 bg-[#E5B454]/10 px-3.5 py-2 text-[11px] text-[#F4F3EF]">
                  {shareNotice}
                </div>
              )}

              <p className="text-[11px] text-[#8C8B86]">
                Di iPhone Safari: tekan Unduh MP4 untuk menyimpan ke app Files, lalu buka file tersebut dan pilih Share -&gt; Simpan Video untuk memasukkannya ke galeri Foto.
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#26262E] bg-[#0B0B0D] flex flex-wrap items-center justify-between gap-2 shrink-0">
          {phase === 'idle' && (
            <>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-medium border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] transition-colors cursor-pointer"
              >
                Backup ZIP/JSON
              </button>
              <button
                type="button"
                disabled={!preflight.canStartExport || probingCaps}
                onClick={() => void handleStartExport()}
                className="min-h-[44px] px-5 py-2 rounded-lg text-xs font-semibold bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] disabled:opacity-45 disabled:cursor-not-allowed transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Mulai Export MP4</span>
              </button>
            </>
          )}

          {phase === 'rendering' && (
            <>
              <span className="text-[11px] text-[#8C8B86]">
                Episode &amp; kamera preview tetap aman tanpa perubahan.
              </span>
              <button
                type="button"
                onClick={handleCancelRender}
                className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold border border-[#F87171]/50 bg-red-500/15 text-[#FCA5A5] hover:bg-red-500/25 transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Batal Render</span>
              </button>
            </>
          )}

          {(phase === 'error' || phase === 'cancelled') && (
            <>
              <button
                type="button"
                onClick={handleCloseModal}
                className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-medium border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleRetryReset}
                className="min-h-[44px] px-5 py-2 rounded-lg text-xs font-semibold bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Coba Lagi</span>
              </button>
            </>
          )}

          {phase === 'completed' && result && (
            <>
              <button
                type="button"
                onClick={handleRetryReset}
                className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-medium border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] cursor-pointer"
              >
                Render Ulang
              </button>
              <div className="flex flex-wrap items-center gap-2">
                {canUseShare && (
                  <button
                    type="button"
                    disabled={shareBusy}
                    onClick={() => void handleShareOrSaveVideo()}
                    className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#E5B454]" />
                    <span>{shareBusy ? 'Menyiapkan...' : 'Share / Simpan Video'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadMp4}
                  className="min-h-[44px] px-5 py-2 rounded-lg text-xs font-semibold bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh MP4</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
