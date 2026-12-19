import { useMemo, useState } from 'react';
import {
  Check,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { KiboverseEpisodeRecord, MotionCueItem } from '../types/productionLayout';
import {
  MOTION_CATEGORY_META,
  MOTION_LIBRARY,
  type MotionCategory,
  type MotionId,
} from '../studio/motionLibrary';
import {
  createDefaultMotionPreview,
  type MotionPreviewConfig,
} from '../studio/motionEngine';

interface MotionLibraryPanelProps {
  preview: MotionPreviewConfig | null;
  activeEpisode: KiboverseEpisodeRecord | null;
  onChangePreview: (next: MotionPreviewConfig | null) => void;
  onResetPose: () => void;
  onApplyCueToEpisode?: (payload: { shotId: string; cue: MotionCueItem }) => void;
  onClose: () => void;
}

type FilterKey = 'all' | MotionCategory;

const LAYER_LABELS: Record<'base' | 'upper_body' | 'head_only', string> = {
  base: 'Dasar',
  upper_body: 'Gestur',
  head_only: 'Kepala',
};

export function MotionLibraryPanel({
  preview,
  activeEpisode,
  onChangePreview,
  onResetPose,
  onApplyCueToEpisode,
  onClose,
}: MotionLibraryPanelProps) {
  const [category, setCategory] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');
  const [applyOpen, setApplyOpen] = useState(false);
  const [targetShotId, setTargetShotId] = useState('');
  const [targetActorId, setTargetActorId] = useState('');
  const [applyStartSec, setApplyStartSec] = useState(0);
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MOTION_LIBRARY.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  const activeDef = useMemo(
    () => (preview ? MOTION_LIBRARY.find((m) => m.id === preview.motionId) ?? null : null),
    [preview]
  );

  const episodeShots = useMemo(() => {
    if (!activeEpisode) return [];
    return activeEpisode.scenes.flatMap((sc) =>
      sc.shots.map((sh) => ({
        id: sh.id,
        label: `${sc.title} · ${sh.title}`,
        durationSec: sh.durationSec,
        actors: Array.from(
          new Set([
            ...(sh.castPlacements ?? []).map((p) => p.actorId?.trim() || p.castId),
            ...(sh.castRefs ?? []),
          ])
        ),
      }))
    );
  }, [activeEpisode]);

  const selectedShot =
    episodeShots.find((s) => s.id === targetShotId) ?? episodeShots[0] ?? null;

  const selectableActors = useMemo(() => {
    if (!activeEpisode) return [];
    const ids = new Set<string>(selectedShot?.actors ?? []);
    if (ids.size === 0) {
      for (const c of activeEpisode.cast) ids.add(c.castId);
    }
    const castById = new Map(activeEpisode.cast.map((c) => [c.castId, c.name]));
    return Array.from(ids).map((id) => ({
      actorId: id,
      label: castById.get(id) ? `${castById.get(id)} (${id})` : id,
    }));
  }, [activeEpisode, selectedShot]);

  const effectiveActorId =
    selectableActors.find((a) => a.actorId === targetActorId)?.actorId ??
    selectableActors[0]?.actorId ??
    '';

  const handleSelectMotion = (id: MotionId) => {
    setAppliedMsg(null);
    onChangePreview(createDefaultMotionPreview(id));
  };

  const handleApplyToCue = () => {
    if (!preview || !selectedShot || !effectiveActorId || !onApplyCueToEpisode) return;
    const startSec = Math.max(0, Number(applyStartSec) || 0);
    const endSec = Number((startSec + Math.max(0.25, preview.durationSec)).toFixed(2));
    const cue: MotionCueItem = {
      cueId: `mc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      actorId: effectiveActorId,
      motionId: preview.motionId,
      startSec,
      endSec,
      speed: preview.speed,
      intensity: preview.intensity,
      loop: preview.loop,
      blendInSec: preview.blendSec,
      blendOutSec: preview.blendSec,
      timeBase: 'shot',
      shotId: selectedShot.id,
    };
    onApplyCueToEpisode({ shotId: selectedShot.id, cue });
    setAppliedMsg(`Ditambahkan "${preview.motionId}" ke ${selectedShot.label}.`);
  };

  const counts = useMemo(
    () => ({
      all: MOTION_LIBRARY.length,
      dasar: MOTION_LIBRARY.filter((m) => m.category === 'dasar').length,
      interaktif: MOTION_LIBRARY.filter((m) => m.category === 'interaktif').length,
      emosional: MOTION_LIBRARY.filter((m) => m.category === 'emosional').length,
    }),
    []
  );

  return (
    <aside
      aria-label="Motion Library 40 Gerakan"
      className="w-full max-w-full rounded-xl border border-[#26262E] bg-[#131318] text-[#F4F3EF] shadow-2xl overflow-hidden flex flex-col max-h-[56dvh] md:max-h-[70dvh]"
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-[#26262E] bg-[#0B0B0D] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#F8F7F4] truncate">
            Motion Library Produksi (40)
          </div>
          <div className="text-[10px] font-mono text-[#8C8B86] truncate">
            5 P0 asli + 35 baru · tanpa duplikasi
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup Motion Library"
          className="min-w-[34px] min-h-[34px] rounded-lg border border-[#26262E] bg-[#131318] text-[#8C8B86] hover:text-[#F4F3EF] hover:border-[#E5B454] inline-flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Category Filter + Search */}
      <div className="p-2.5 border-b border-[#26262E] space-y-2 shrink-0 bg-[#131318]">
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {(
            [
              { key: 'all', label: `Semua (${counts.all})` },
              { key: 'dasar', label: `${MOTION_CATEGORY_META.dasar.label} (${counts.dasar})` },
              { key: 'interaktif', label: `${MOTION_CATEGORY_META.interaktif.label} (${counts.interaktif})` },
              { key: 'emosional', label: `${MOTION_CATEGORY_META.emosional.label} (${counts.emosional})` },
            ] as Array<{ key: FilterKey; label: string }>
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setCategory(tab.key)}
              className={`min-h-[32px] px-2.5 py-1 rounded-md text-[11px] font-medium border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                category === tab.key
                  ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454] font-semibold'
                  : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]/50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8C8B86] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari motion (nama atau ID)..."
            aria-label="Cari motion di Motion Library"
            className="w-full min-h-[34px] pl-8 pr-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-xs text-[#F4F3EF] placeholder:text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
          />
        </div>
      </div>

      {/* Scrollable Motion Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 gap-1.5 bg-[#0E0E13]">
        {filtered.length === 0 ? (
          <p className="col-span-full text-center text-xs text-[#8C8B86] py-6">
            Tidak ada motion yang cocok dengan &ldquo;{query}&rdquo;.
          </p>
        ) : (
          filtered.map((item) => {
            const isSelected = preview?.motionId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectMotion(item.id)}
                className={`p-2 rounded-lg border text-left transition-colors cursor-pointer space-y-1 ${
                  isSelected
                    ? 'border-[#E5B454] bg-[#211C12] text-[#F8F7F4]'
                    : 'border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold truncate">{item.name}</span>
                  {item.isP0Legacy && (
                    <span className="px-1 py-0.5 rounded bg-[#E5B454]/20 border border-[#E5B454]/50 text-[9px] font-mono text-[#E5B454] shrink-0">
                      P0
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-1 text-[9px] font-mono text-[#8C8B86]">
                  <span className="truncate">{item.id}</span>
                  <span className="shrink-0">{LAYER_LABELS[item.defaultLayer]}</span>
                </div>
                {(item.requiresTarget || item.usesDiagnosticAnchor || item.eventMarkers.some((m) => m.kind === 'contact')) && (
                  <div className="flex items-center gap-1 flex-wrap text-[9px] font-mono text-[#8C8B86]">
                    {item.requiresTarget && <span>target</span>}
                    {item.usesDiagnosticAnchor && <span>anchor</span>}
                    {item.eventMarkers.some((m) => m.kind === 'contact') && <span>contact</span>}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Optional Preview Controls */}
      <div className="p-2.5 border-t border-[#26262E] bg-[#131318] space-y-2 shrink-0 text-[11px]">
        {preview && activeDef ? (
          <>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="min-w-0">
                <div className="font-semibold text-[#E5B454] truncate">
                  {activeDef.name}{' '}
                  <span className="font-mono text-[10px] text-[#8C8B86]">({activeDef.id})</span>
                </div>
                <div className="text-[10px] text-[#8C8B86] truncate">{activeDef.description}</div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onChangePreview({ ...preview, playing: !preview.playing })}
                  aria-label={preview.playing ? 'Jeda pratinjau motion' : 'Putar pratinjau motion'}
                  className="min-h-[32px] px-2.5 rounded-md bg-[#E5B454] text-[#0B0B0D] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {preview.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{preview.playing ? 'Jeda' : 'Putar'}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={preview.loop}
                  onClick={() => onChangePreview({ ...preview, loop: !preview.loop })}
                  title="Loop pratinjau"
                  className={`min-h-[32px] min-w-[32px] rounded-md border inline-flex items-center justify-center cursor-pointer ${
                    preview.loop
                      ? 'border-[#E5B454] bg-[#211C12] text-[#E5B454]'
                      : 'border-[#26262E] bg-[#0E0E13] text-[#8C8B86]'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onResetPose}
                  title="Reset Pose"
                  className="min-h-[32px] px-2 rounded-md border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] hover:border-[#E5B454] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span className="hidden min-[375px]:inline">Reset</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px]">
              <label className="space-y-0.5">
                <div className="flex justify-between text-[#8C8B86]">
                  <span>Speed</span>
                  <span className="font-mono text-[#F4F3EF]">{preview.speed.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={2}
                  step={0.05}
                  value={preview.speed}
                  onChange={(e) => onChangePreview({ ...preview, speed: Number(e.target.value) })}
                  className="w-full accent-[#E5B454]"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[#8C8B86]">
                  <span>Intensitas</span>
                  <span className="font-mono text-[#F4F3EF]">{Math.round(preview.intensity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={preview.intensity}
                  onChange={(e) => onChangePreview({ ...preview, intensity: Number(e.target.value) })}
                  className="w-full accent-[#E5B454]"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[#8C8B86]">
                  <span>Durasi</span>
                  <span className="font-mono text-[#F4F3EF]">{preview.durationSec.toFixed(1)}s</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={10}
                  step={0.1}
                  value={preview.durationSec}
                  onChange={(e) => onChangePreview({ ...preview, durationSec: Number(e.target.value) })}
                  className="w-full accent-[#E5B454]"
                />
              </label>

              <label className="space-y-0.5">
                <div className="flex justify-between text-[#8C8B86]">
                  <span>Blend</span>
                  <span className="font-mono text-[#F4F3EF]">{preview.blendSec.toFixed(2)}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.02}
                  value={preview.blendSec}
                  onChange={(e) => onChangePreview({ ...preview, blendSec: Number(e.target.value) })}
                  className="w-full accent-[#E5B454]"
                />
              </label>
            </div>

            {onApplyCueToEpisode && activeEpisode && episodeShots.length > 0 && activeEpisode.cast.length > 0 && (
              <div className="pt-1 border-t border-[#26262E] space-y-1.5">
                <button
                  type="button"
                  onClick={() => setApplyOpen((v) => !v)}
                  className="text-[11px] font-medium text-[#E5B454] hover:text-[#F2BA59] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{applyOpen ? 'Tutup Terapkan ke Cue Episode' : 'Terapkan ke Cue Episode'}</span>
                </button>
                {applyOpen && (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-1.5 text-[11px]">
                    <select
                      value={selectedShot?.id ?? ''}
                      onChange={(e) => setTargetShotId(e.target.value)}
                      aria-label="Pilih shot tujuan cue"
                      className="sm:col-span-2 min-h-[32px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                    >
                      {episodeShots.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label} ({s.durationSec.toFixed(1)}s)
                        </option>
                      ))}
                    </select>
                    <select
                      value={effectiveActorId}
                      onChange={(e) => setTargetActorId(e.target.value)}
                      aria-label="Pilih aktor tujuan cue"
                      className="min-h-[32px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                    >
                      {selectableActors.map((a) => (
                        <option key={a.actorId} value={a.actorId}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step={0.1}
                        value={applyStartSec}
                        onChange={(e) => setApplyStartSec(Math.max(0, Number(e.target.value) || 0))}
                        aria-label="Mulai detik"
                        className="w-16 min-h-[32px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                      <button
                        type="button"
                        onClick={handleApplyToCue}
                        className="flex-1 min-h-[32px] px-2 rounded bg-[#E5B454] text-[#0B0B0D] font-semibold cursor-pointer"
                      >
                        Tambah
                      </button>
                    </div>
                  </div>
                )}
                {appliedMsg && (
                  <p className="text-[10px] text-[#4ADE80] inline-flex items-center gap-1">
                    <Check className="w-3 h-3 shrink-0" />
                    <span>{appliedMsg}</span>
                  </p>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#8C8B86]">Pilih salah satu dari 40 motion di atas untuk pratinjau.</span>
            <button
              type="button"
              onClick={onResetPose}
              className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] hover:border-[#E5B454] inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Pose</span>
            </button>
          </div>
        )}

        <p className="text-[10px] text-[#8C8B86] leading-snug">
          Hanya mengubah pratinjau uji atau cue episode terpilih — tidak mengubah preset permanen.
        </p>
      </div>
    </aside>
  );
}
