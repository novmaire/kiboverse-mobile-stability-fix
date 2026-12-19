import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileUp,
  Info,
  Loader2,
  Music2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatTimecodeMs,
  type KiboverseEpisodeRecord,
} from '../types/productionLayout';
import { CLOTHING_LIBRARY } from '../studio/clothingEngine';
import type { StoryboardResolutionContext } from '../studio/episodeCastIntegration';
import { MOTION_LIBRARY } from '../studio/motionLibrary';
import {
  buildEpisodeFromStoryboardStaged,
  buildStoryboardFormatTemplate,
  extractStoryboardFromFile,
  inspectStoryboardPreflight,
  type ReimportConflictResolution,
  type StoryboardBuildProgressEvent,
  type StoryboardPreflightReport,
} from '../studio/storyboardImportEngine';

interface StoryboardImportPanelProps {
  activeEpisodeId: string;
  episodes: KiboverseEpisodeRecord[];
  resolutionCtx: StoryboardResolutionContext;
  onCommitEpisode: (episode: KiboverseEpisodeRecord) => Promise<void>;
  onStatusMessage: (notice: string | null, error: string | null) => void;
}

export function StoryboardImportPanel({
  activeEpisodeId,
  episodes,
  resolutionCtx,
  onCommitEpisode,
  onStatusMessage,
}: StoryboardImportPanelProps) {
  const [panelOpen, setPanelOpen] = useState(true);
  const [busyInspect, setBusyInspect] = useState(false);
  const [busyBuild, setBusyBuild] = useState(false);
  const [progress, setProgress] = useState<StoryboardBuildProgressEvent | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [preflight, setPreflight] = useState<StoryboardPreflightReport | null>(null);
  const [conflictMode, setConflictMode] = useState<ReimportConflictResolution>('create_new_remap');

  const reapplyUpdatedRawObject = (nextRaw: Record<string, unknown>) => {
    if (!preflight) return;
    const nextRes = inspectStoryboardPreflight(
      JSON.stringify(nextRaw),
      {
        sourceKind: preflight.sourceKind,
        sourceFileName: preflight.sourceFileName,
        embeddedJsonFileName: preflight.embeddedJsonFileName ?? null,
      },
      resolutionCtx,
      episodes,
      activeEpisodeId
    );
    if (nextRes.ok) {
      setPreflight(nextRes.report);
    }
  };

  const handleRemapUnsupportedMotion = (shotId: string | null | undefined, badMotionId: string, nextMotionId: string) => {
    if (!preflight || !nextMotionId) return;
    const cloned = structuredClone(preflight.rawObject);
    const scenes = Array.isArray(cloned.scenes) ? cloned.scenes : [];
    for (const sc of scenes) {
      if (!sc || typeof sc !== 'object') continue;
      const shots = Array.isArray((sc as Record<string, unknown>).shots) ? ((sc as Record<string, unknown>).shots as unknown[]) : [];
      for (const sh of shots) {
        if (!sh || typeof sh !== 'object') continue;
        const shot = sh as Record<string, unknown>;
        if (shotId && shot.id !== shotId) continue;
        const placements = Array.isArray(shot.castPlacements) ? shot.castPlacements : [];
        for (const pl of placements) {
          if (pl && typeof pl === 'object' && (pl as Record<string, unknown>).motionId === badMotionId) {
            (pl as Record<string, unknown>).motionId = nextMotionId;
          }
        }
        const mCues = Array.isArray(shot.motionCues) ? shot.motionCues : [];
        for (const mc of mCues) {
          if (mc && typeof mc === 'object' && (mc as Record<string, unknown>).motionId === badMotionId) {
            (mc as Record<string, unknown>).motionId = nextMotionId;
          }
        }
      }
    }
    const epCues = Array.isArray(cloned.motionCues) ? cloned.motionCues : [];
    for (const mc of epCues) {
      if (mc && typeof mc === 'object' && (mc as Record<string, unknown>).motionId === badMotionId) {
        (mc as Record<string, unknown>).motionId = nextMotionId;
      }
    }
    reapplyUpdatedRawObject(cloned);
  };

  const handleRemapMissingOutfit = (badOutfitId: string, nextOutfitId: string) => {
    if (!preflight || !nextOutfitId) return;
    const cloned = structuredClone(preflight.rawObject);
    const castList = Array.isArray(cloned.cast) ? cloned.cast : [];
    for (const cm of castList) {
      if (cm && typeof cm === 'object' && (cm as Record<string, unknown>).outfitStyle === badOutfitId) {
        (cm as Record<string, unknown>).outfitStyle = nextOutfitId;
      }
    }
    const scenes = Array.isArray(cloned.scenes) ? cloned.scenes : [];
    for (const sc of scenes) {
      if (!sc || typeof sc !== 'object') continue;
      const shots = Array.isArray((sc as Record<string, unknown>).shots) ? ((sc as Record<string, unknown>).shots as unknown[]) : [];
      for (const sh of shots) {
        if (!sh || typeof sh !== 'object') continue;
        const placements = Array.isArray((sh as Record<string, unknown>).castPlacements)
          ? ((sh as Record<string, unknown>).castPlacements as unknown[])
          : [];
        for (const pl of placements) {
          if (pl && typeof pl === 'object' && (pl as Record<string, unknown>).outfitStyleOverride === badOutfitId) {
            (pl as Record<string, unknown>).outfitStyleOverride = nextOutfitId;
          }
        }
      }
    }
    reapplyUpdatedRawObject(cloned);
  };

  const handleDownloadTemplate = () => {
    const { fileName, jsonText } = buildStoryboardFormatTemplate();
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    onStatusMessage(
      `Template & kontrak storyboard v2 diunduh (${fileName}). Lampirkan file ini ke ChatGPT agar payload cocok dengan engine P2.6.`,
      null
    );
  };

  const handleSelectStoryboardFile = async (file: File) => {
    setBusyInspect(true);
    setFallbackNotice(null);
    setPreflight(null);
    setProgress(null);
    onStatusMessage(null, null);

    try {
      const extracted = await extractStoryboardFromFile(file);
      if (!extracted.ok) {
        if (extracted.kind === 'pdf_no_payload') {
          setFallbackNotice({
            title: `PDF "${file.name}" tidak memiliki payload JSON terstruktur`,
            message: extracted.message,
          });
        } else {
          setFallbackNotice({
            title: `Gagal memeriksa "${file.name}"`,
            message: extracted.message,
          });
        }
        return;
      }

      const preflightRes = inspectStoryboardPreflight(
        extracted.rawText,
        {
          sourceKind: extracted.sourceKind,
          sourceFileName: extracted.sourceFileName,
          embeddedJsonFileName: extracted.embeddedJsonFileName ?? null,
        },
        resolutionCtx,
        episodes,
        activeEpisodeId
      );

      if (!preflightRes.ok) {
        setFallbackNotice({
          title: `Error fatal pada "${file.name}"`,
          message: preflightRes.fatalError,
        });
        return;
      }

      setPreflight(preflightRes.report);
      if (preflightRes.report.reimportConflict) {
        setConflictMode(preflightRes.report.reimportConflict.recommendedMode);
      } else {
        setConflictMode('create_new_remap');
      }
      setPanelOpen(true);
    } catch (err) {
      setFallbackNotice({
        title: `Gagal memeriksa "${file.name}"`,
        message: err instanceof Error ? err.message : 'Kesalahan membaca file.',
      });
    } finally {
      setBusyInspect(false);
    }
  };

  const handleCancelPreflight = () => {
    setPreflight(null);
    setFallbackNotice(null);
    setProgress(null);
    onStatusMessage('Impor storyboard dibatalkan — episode aktif tidak diubah.', null);
  };

  const handleConfirmBuild = async () => {
    if (!preflight || !preflight.canCommit || busyBuild) return;
    setBusyBuild(true);
    setProgress({
      stepIndex: 1,
      totalSteps: 6,
      stageId: 'validasi',
      label: '1. Memulai validasi...',
      detail: 'Menyiapkan build atomik P2.6...',
    });
    onStatusMessage(null, null);

    try {
      const built = await buildEpisodeFromStoryboardStaged(preflight, {
        resolutionCtx,
        existingEpisodes: episodes,
        conflictMode,
        onProgress: (ev) => setProgress(ev),
      });

      if (!built.ok) {
        setFallbackNotice({
          title: `Pembangunan episode gagal pada tahap "${built.stageId}" (di-rollback)`,
          message: built.error,
        });
        return;
      }

      await onCommitEpisode(built.episode);
      const summary = preflight.summary;
      setPreflight(null);
      setFallbackNotice(null);
      setProgress(null);
      onStatusMessage(
        `Episode "${built.episode.title}" selesai dibangun (${summary.castCount} pemeran, ${summary.locationCount} lokasi, ${summary.propCount} properti, ${summary.shotCount} shot, ${summary.cueCount} cue) dan dibuka di Pemutar 9:16.`,
        null
      );
    } catch (err) {
      setFallbackNotice({
        title: 'Commit atomik gagal — episode aktif dipertahankan',
        message: err instanceof Error ? err.message : 'Gagal menyimpan episode.',
      });
    } finally {
      setBusyBuild(false);
    }
  };

  return (
    <div
      aria-label="Panel Impor Otomatis Storyboard P2.6"
      className="rounded-xl border border-[#E5B454]/45 bg-[#131318] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setPanelOpen((v) => !v)}
        aria-expanded={panelOpen}
        className="w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#191920]"
      >
        <div className="flex items-center gap-2 min-w-0">
          {panelOpen ? (
            <ChevronDown className="w-4 h-4 text-[#E5B454] shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-[#8C8B86] shrink-0" />
          )}
          <Sparkles className="w-4 h-4 text-[#E5B454] shrink-0" />
          <span className="font-display text-sm font-semibold text-[#F8F7F4] truncate">
            Impor Otomatis Storyboard (PDF / JSON)
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#E5B454] shrink-0">P2.6 · Skema v2</span>
      </button>

      {panelOpen && (
        <div className="px-3.5 pb-3.5 pt-2.5 border-t border-[#26262E] space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label
              className={`min-h-[44px] px-3 py-2 rounded-lg bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                busyInspect || busyBuild ? 'opacity-55 pointer-events-none' : ''
              }`}
            >
              {busyInspect ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <FileUp className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">
                {busyInspect ? 'Memeriksa Kontrak...' : 'Pilih PDF / JSON Storyboard'}
              </span>
              <input
                type="file"
                accept=".pdf,.json,application/pdf,application/json"
                disabled={busyInspect || busyBuild}
                data-testid="p26-storyboard-file-input"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleSelectStoryboardFile(f);
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              disabled={busyInspect || busyBuild}
              onClick={handleDownloadTemplate}
              data-testid="p26-download-template-btn"
              className="min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-[#F4F3EF] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4 text-[#E5B454] shrink-0" />
              <span className="truncate">Unduh Format Storyboard</span>
            </button>
          </div>

          <p className="text-[11px] text-[#8C8B86] leading-relaxed">
            Pilih PDF storyboard Kiboverse (yang memiliki lampiran payload JSON tertanam{' '}
            <span className="font-mono text-[#F4F3EF]">kiboverse-storyboard.json</span>) atau JSON langsung.
            Pemeriksaan (Preflight) tidak mengubah episode aktif hingga Anda menekan{' '}
            <span className="text-[#E5B454] font-medium">Konfirmasi &amp; Bangun Episode</span>.
          </p>

          {/* Honest Fallback / Fatal Extract Alert */}
          {fallbackNotice && (
            <div
              role="alert"
              data-testid="p26-fallback-alert"
              className="rounded-lg border border-[#F87171]/50 bg-[#2A1215] p-3 space-y-1.5 text-[11px] text-[#F87171]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{fallbackNotice.title}</span>
                </div>
                <button
                  type="button"
                  aria-label="Tutup keterangan"
                  onClick={() => setFallbackNotice(null)}
                  className="text-[#8C8B86] hover:text-[#F4F3EF] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[#F4F3EF] leading-relaxed pl-6">{fallbackNotice.message}</p>
            </div>
          )}

          {/* Non-mutating Preflight Inspection Report */}
          {preflight && (
            <div
              role="region"
              aria-label="Hasil Pemeriksaan Preflight Storyboard"
              data-testid="p26-preflight-panel"
              className="rounded-xl border border-[#26262E] bg-[#0E0E13] p-3 space-y-3"
            >
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <FileCheck2 className="w-4 h-4 text-[#E5B454] shrink-0" />
                    <span className="font-semibold text-[#F8F7F4] truncate">
                      {preflight.summary.title}
                    </span>
                  </div>
                  <div className="font-mono text-[10px] text-[#8C8B86] break-all">
                    Sumber:{' '}
                    {preflight.sourceKind === 'pdf_embedded_json'
                      ? `PDF (${preflight.sourceFileName} → ${preflight.embeddedJsonFileName})`
                      : `JSON (${preflight.sourceFileName})`}{' '}
                    · v{preflight.summary.schemaVersion} · ID: {preflight.summary.episodeId}
                  </div>
                </div>

                <span
                  data-testid="p26-preflight-status"
                  className={`px-2 py-1 rounded text-[10px] font-mono font-semibold shrink-0 border ${
                    !preflight.canCommit
                      ? 'border-[#F87171]/60 bg-[#2A1215] text-[#F87171]'
                      : !preflight.productionReady
                      ? 'border-[#F2BA59]/60 bg-[#2A1D0D] text-[#F2BA59]'
                      : 'border-[#4ADE80]/50 bg-emerald-500/15 text-[#4ADE80]'
                  }`}
                >
                  {!preflight.canCommit
                    ? 'Error Fatal — Blokir Commit'
                    : !preflight.productionReady
                    ? 'Perlu Resolusi Aset / Motion'
                    : 'Siap Bangun 3D'}
                </span>
              </div>

              {/* Contract Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2">
                  <div className="text-[#8C8B86]">Durasi</div>
                  <div className="font-mono font-semibold text-[#F8F7F4]">
                    {formatTimecodeMs(preflight.summary.durationSec)}
                  </div>
                </div>
                <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2">
                  <div className="text-[#8C8B86]">Pemeran</div>
                  <div className="font-mono font-semibold text-[#F8F7F4]">
                    {preflight.summary.castCount} ({preflight.summary.permanentCastCount} tetap ·{' '}
                    {preflight.summary.npcCastCount} NPC)
                  </div>
                </div>
                <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2">
                  <div className="text-[#8C8B86]">Dunia 3D (cm)</div>
                  <div className="font-mono font-semibold text-[#F8F7F4]">
                    {preflight.summary.locationCount} lok · {preflight.summary.propCount} prop
                  </div>
                </div>
                <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2">
                  <div className="text-[#8C8B86]">Adegan / Cue</div>
                  <div className="font-mono font-semibold text-[#F8F7F4]">
                    {preflight.summary.sceneCount} adg · {preflight.summary.shotCount} shot ·{' '}
                    {preflight.summary.cueCount} cue
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-[10px] font-mono text-[#8C8B86]">
                {preflight.summary.emptyShotCount > 0 && (
                  <span>· {preflight.summary.emptyShotCount} shot lokasi 0-aktor valid</span>
                )}
                <span>
                  · Visual:{' '}
                  {preflight.summary.hasVisualSpec
                    ? 'Cinematic Natural HD V1 (storyboard)'
                    : 'Cinematic Natural HD V1 (default)'}
                </span>
                {preflight.summary.narratorVoiceGender && (
                  <span>
                    · Narator:{' '}
                    {preflight.summary.narratorVoiceGender === 'male'
                      ? 'Laki-laki'
                      : preflight.summary.narratorVoiceGender}
                  </span>
                )}
                <span>
                  · Audio: {preflight.summary.bgmCount} BGM, {preflight.summary.sfxCount} SFX
                </span>
                <span>· Ekspor PNG/MP4 tetap P3</span>
              </div>

              {/* 1. Fatal Errors (Blocks Commit) */}
              {preflight.fatalErrors.length > 0 && (
                <div
                  role="alert"
                  data-testid="p26-fatal-errors"
                  className="rounded-lg border border-[#F87171]/60 bg-[#2A1215] p-2.5 space-y-1.5 text-[11px] text-[#F87171]"
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      {preflight.fatalErrors.length} Error Fatal (Commit Diblokir — Perbaiki JSON):
                    </span>
                  </div>
                  <ul className="space-y-1 pl-5 list-disc text-[#F4F3EF]">
                    {preflight.fatalErrors.map((err, i) => (
                      <li key={`fatal_${err.code}_${i}`}>
                        <span className="font-mono text-[#F87171]">
                          [{err.sceneId ? `${err.sceneId}/` : ''}
                          {err.shotId ? `${err.shotId}/` : ''}
                          {err.field}]
                        </span>{' '}
                        {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 2. Missing Asset / Source */}
              {preflight.missingAssets.length > 0 && (
                <div
                  data-testid="p26-missing-assets"
                  className="rounded-lg border border-[#F2BA59]/50 bg-[#2A1D0D] p-2.5 space-y-1.5 text-[11px] text-[#F2BA59]"
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {preflight.missingAssets.length} Aset / Sumber Belum Tersedia (Status Siap
                      Produksi Diblokir):
                    </span>
                  </div>
                  <ul className="space-y-2 pl-5 list-disc text-[#F4F3EF]">
                    {preflight.missingAssets.map((item, i) => (
                      <li key={`miss_${item.code}_${i}`} className="space-y-1">
                        <div>
                          <span className="font-mono text-[#F2BA59]">[{item.field}]</span>{' '}
                          {item.message}
                          {item.suggestion ? ` (${item.suggestion})` : ''}
                        </div>
                        {(item.code === 'missing_asset' || item.code === 'missing_shot_outfit') &&
                          item.sourceRef && (
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[10px] text-[#8C8B86]">Pemetaan pakaian valid:</span>
                              <select
                                key={`remap_outfit_${item.code}_${item.shotId ?? ''}_${item.sourceRef}`}
                                aria-label={`Petakan pakaian ${item.sourceRef}`}
                                value=""
                                onChange={(e) => {
                                  if (e.target.value && item.sourceRef) {
                                    handleRemapMissingOutfit(item.sourceRef, e.target.value);
                                  }
                                }}
                                className="min-h-[30px] px-2 rounded border border-[#E5B454]/45 bg-[#131318] text-[11px] text-[#F4F3EF]"
                              >
                                <option value="">Pilih pakaian katalog...</option>
                                {CLOTHING_LIBRARY.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name} ({c.id})
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 3. Unsupported Motion / Interaction */}
              {preflight.unsupportedActions.length > 0 && (
                <div
                  data-testid="p26-unsupported-actions"
                  className="rounded-lg border border-[#F2BA59]/50 bg-[#2A1D0D] p-2.5 space-y-1.5 text-[11px] text-[#F2BA59]"
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {preflight.unsupportedActions.length} Motion / Interaksi Tidak Didukung (Tidak
                      Diganti Diam-Diam ke Idle):
                    </span>
                  </div>
                  <ul className="space-y-2 pl-5 list-disc text-[#F4F3EF]">
                    {preflight.unsupportedActions.map((item, i) => (
                      <li key={`unsup_${item.code}_${i}`} className="space-y-1">
                        <div>
                          <span className="font-mono text-[#F2BA59]">
                            [{item.shotId ? `${item.shotId}/` : ''}
                            {item.field}]
                          </span>{' '}
                          {item.message}
                        </div>
                        {item.code === 'unsupported_motion' && item.sourceRef && (
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] text-[#8C8B86]">Petakan ke 40 motion valid:</span>
                            <select
                              key={`remap_motion_${item.code}_${item.shotId ?? ''}_${item.sourceRef}`}
                              aria-label={`Petakan motion ${item.sourceRef}`}
                              value=""
                              onChange={(e) => {
                                if (e.target.value && item.sourceRef) {
                                  handleRemapUnsupportedMotion(item.shotId, item.sourceRef, e.target.value);
                                }
                              }}
                              className="min-h-[30px] px-2 rounded border border-[#E5B454]/45 bg-[#131318] text-[11px] text-[#F4F3EF]"
                            >
                              <option value="">Pilih motion valid...</option>
                              {MOTION_LIBRARY.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} ({m.id})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 4. Honest Missing Audio / VO Status */}
              {preflight.missingAudio.length > 0 && (
                <div
                  data-testid="p26-missing-audio"
                  className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-1.5 text-[11px]"
                >
                  <div className="font-semibold text-[#E5B454] flex items-center gap-1.5">
                    <Music2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {preflight.missingAudio.length} Media Audio / VO Belum Tersedia (Preview 3D
                      Tetap Diizinkan)
                    </span>
                  </div>
                  <p className="text-[#8C8B86] leading-relaxed">
                    Cue narasi/dialog tetap dibangun dengan status{' '}
                    <span className="text-[#F4F3EF]">Menunggu VO</span>, subtitle rencana sementara,
                    dan BGM/SFX bertanda <span className="font-mono text-[#F4F3EF]">missing_audio</span>.
                    Unggah audio lokal di Audio Studio (P1.5); sinkronisasi &amp; render MP4 tetap P3.
                  </p>
                </div>
              )}

              {/* 5. Warnings */}
              {preflight.warnings.length > 0 && (
                <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 text-[11px] text-[#8C8B86] space-y-1">
                  <div className="font-semibold text-[#F4F3EF] flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-[#E5B454]" />
                    <span>{preflight.warnings.length} Catatan Tambahan</span>
                  </div>
                  <ul className="pl-5 list-disc space-y-0.5">
                    {preflight.warnings.map((w, i) => (
                      <li key={`warn_${i}`}>{w.message}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 6. Re-import Conflict Resolution Choices */}
              {preflight.reimportConflict && (
                <div
                  data-testid="p26-reimport-conflict"
                  className="rounded-lg border border-[#E5B454]/50 bg-[#1B1710] p-2.5 space-y-2 text-[11px]"
                >
                  <div className="font-semibold text-[#E5B454] flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                    <span>
                      Konflik Impor Ulang: Episode "{preflight.reimportConflict.existingTitle}" (
                      {preflight.reimportConflict.existingEpisodeId}) sudah ada
                    </span>
                  </div>
                  <div className="text-[#8C8B86]">
                    Edit lokal tersimpan: {preflight.reimportConflict.localCastOverrideCount} pemeran
                    diedit · {preflight.reimportConflict.manualCameraShotCount} kamera shot ·{' '}
                    {preflight.reimportConflict.manualLightingCount} override visual.
                  </div>
                  <div className="space-y-1.5">
                    {(
                      [
                        {
                          id: 'create_new_remap',
                          label: 'Buat Episode Baru dengan Remap ID (Aman, tanpa menimpa)',
                        },
                        {
                          id: 'keep_local_overrides',
                          label:
                            'Pertahankan Edit Lokal & Update Baseline Episode Ada (tanpa duplikasi)',
                        },
                        {
                          id: 'update_baseline',
                          label: 'Update Penuh Episode Ada sesuai Storyboard Baru',
                        },
                      ] as const
                    ).map((opt) => (
                      <label
                        key={opt.id}
                        className="flex items-center gap-2 text-[#F4F3EF] cursor-pointer"
                      >
                        <input
                          type="radio"
                          name="p26-reimport-mode"
                          checked={conflictMode === opt.id}
                          onChange={() => setConflictMode(opt.id)}
                          className="accent-[#E5B454]"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* 6-Step Staged Progress */}
              {busyBuild && progress && (
                <div
                  data-testid="p26-build-progress"
                  className="rounded-lg border border-[#E5B454]/45 bg-[#131318] p-2.5 space-y-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#E5B454] inline-flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {progress.label}
                    </span>
                    <span className="font-mono text-[#8C8B86]">
                      Langkah {progress.stepIndex}/{progress.totalSteps}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#26262E] overflow-hidden">
                    <div
                      className="h-full bg-[#E5B454] transition-all duration-150"
                      style={{
                        width: `${Math.round((progress.stepIndex / progress.totalSteps) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="text-[#8C8B86]">{progress.detail}</div>
                </div>
              )}

              {/* Confirm / Cancel Actions */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyBuild}
                  onClick={handleCancelPreflight}
                  data-testid="p26-cancel-btn"
                  className="min-h-[40px] px-3.5 rounded-lg border border-[#26262E] bg-[#131318] hover:border-[#8C8B86] text-[#F4F3EF] font-medium cursor-pointer disabled:opacity-45"
                >
                  Batal
                </button>

                <button
                  type="button"
                  disabled={!preflight.canCommit || busyBuild}
                  onClick={() => void handleConfirmBuild()}
                  data-testid="p26-confirm-build-btn"
                  className="min-h-[40px] px-4 rounded-lg bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] disabled:opacity-40 disabled:cursor-not-allowed font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {preflight.productionReady
                      ? 'Konfirmasi & Bangun Episode'
                      : preflight.canCommit
                      ? 'Bangun Draft (Perlu Resolusi)'
                      : 'Diblokir Error Fatal'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
