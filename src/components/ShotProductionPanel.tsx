import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import type {
  EpisodeCastMember,
  ExpressionCueItem,
  MotionCueItem,
  ShotCastPlacement3D,
  StoryboardShotSkeleton,
} from '../types/productionLayout';
import { EXPRESSION_PRESETS } from '../studio/faceEngine';
import {
  MOTION_CATEGORY_META,
  MOTION_LIBRARY,
  resolveMotionId,
} from '../studio/motionLibrary';
import type { ProductionValidationIssue } from '../studio/motionEngine';

interface ShotProductionPanelProps {
  shot: StoryboardShotSkeleton;
  cast: EpisodeCastMember[];
  issues: ProductionValidationIssue[];
  onPatchShot: (patch: Partial<StoryboardShotSkeleton>) => void;
}

const GROUPED_MOTIONS = {
  dasar: MOTION_LIBRARY.filter((m) => m.category === 'dasar'),
  interaktif: MOTION_LIBRARY.filter((m) => m.category === 'interaktif'),
  emosional: MOTION_LIBRARY.filter((m) => m.category === 'emosional'),
};

function renderMotionOptions(includeEmpty = false, invalidValue?: string) {
  return (
    <>
      {includeEmpty && <option value="">— Default (idle) —</option>}
      {invalidValue && (
        <option value={invalidValue}>{invalidValue} (TIDAK VALID)</option>
      )}
      <optgroup label={`${MOTION_CATEGORY_META.dasar.label} (13)`}>
        {GROUPED_MOTIONS.dasar.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} ({m.id}){m.isP0Legacy ? ' [P0]' : ''}
          </option>
        ))}
      </optgroup>
      <optgroup label={`${MOTION_CATEGORY_META.interaktif.label} (15)`}>
        {GROUPED_MOTIONS.interaktif.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} ({m.id})
          </option>
        ))}
      </optgroup>
      <optgroup label={`${MOTION_CATEGORY_META.emosional.label} (12)`}>
        {GROUPED_MOTIONS.emosional.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} ({m.id})
          </option>
        ))}
      </optgroup>
    </>
  );
}

export function ShotProductionPanel({
  shot,
  cast,
  issues,
  onPatchShot,
}: ShotProductionPanelProps) {
  const [open, setOpen] = useState(false);

  const castById = useMemo(() => new Map(cast.map((c) => [c.castId, c])), [cast]);
  const placements = shot.castPlacements ?? [];
  const motionCues = shot.motionCues ?? [];
  const exprCues = shot.expressionCues ?? [];

  const actorCount = useMemo(() => {
    const ids = new Set<string>();
    for (const p of placements) ids.add(p.actorId?.trim() || p.castId);
    for (const cid of shot.castRefs ?? []) {
      if (!placements.some((p) => p.castId === cid)) ids.add(cid);
    }
    return ids.size;
  }, [placements, shot.castRefs]);

  const knownActorIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of placements) ids.add(p.actorId?.trim() || p.castId);
    for (const cid of shot.castRefs ?? []) ids.add(cid);
    if (ids.size === 0) {
      for (const c of cast) ids.add(c.castId);
    }
    return Array.from(ids);
  }, [placements, shot.castRefs, cast]);

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const statusLabel =
    errorCount > 0
      ? `${errorCount} error`
      : warningCount > 0
      ? `${warningCount} peringatan`
      : 'Valid';

  const makeUniqueActorId = (baseCastId: string) => {
    const existing = new Set(placements.map((p) => p.actorId?.trim() || p.castId));
    if (!existing.has(baseCastId)) return baseCastId;
    let n = 2;
    while (existing.has(`${baseCastId}_${n}`)) n += 1;
    return `${baseCastId}_${n}`;
  };

  const handleAddPlacement = (castId?: string) => {
    const targetCastId = castId || cast[0]?.castId;
    if (!targetCastId) return;
    const actorId = makeUniqueActorId(targetCastId);
    const nextPlacement: ShotCastPlacement3D = {
      actorId,
      castId: targetCastId,
      positionCm: { x: placements.length * 140 - 70, y: 0, z: 0 },
      yawDeg: 0,
      facingDeg: 0,
      rootMode: 'in_place',
      motionId: 'idle',
      expression: 'netral',
      visible: true,
    };
    const nextRefs = Array.from(new Set([...(shot.castRefs ?? []), targetCastId]));
    onPatchShot({
      castRefs: nextRefs,
      castPlacements: [...placements, nextPlacement],
    });
  };

  const handleUpdatePlacement = (index: number, patch: Partial<ShotCastPlacement3D>) => {
    const next = placements.map((pl, idx) => (idx === index ? { ...pl, ...patch } : pl));
    onPatchShot({ castPlacements: next });
  };

  const handleRemovePlacement = (index: number) => {
    const next = placements.filter((_, idx) => idx !== index);
    onPatchShot({ castPlacements: next });
  };

  const handleAddMotionCue = () => {
    const actorId = knownActorIds[0];
    if (!actorId) return;
    const nextCue: MotionCueItem = {
      cueId: `mc_${Date.now().toString(36)}_${motionCues.length + 1}`,
      actorId,
      motionId: 'idle',
      startSec: 0,
      endSec: Math.max(0.5, Number(shot.durationSec.toFixed(1)) || 2),
      speed: 1,
      intensity: 1,
      loop: true,
      blendInSec: 0.16,
      blendOutSec: 0.16,
      rootMode: 'in_place',
      timeBase: 'shot',
      shotId: shot.id,
    };
    onPatchShot({ motionCues: [...motionCues, nextCue] });
  };

  const handleUpdateMotionCue = (index: number, patch: Partial<MotionCueItem>) => {
    const next = motionCues.map((mc, idx) => (idx === index ? { ...mc, ...patch } : mc));
    onPatchShot({ motionCues: next });
  };

  const handleRemoveMotionCue = (index: number) => {
    onPatchShot({ motionCues: motionCues.filter((_, idx) => idx !== index) });
  };

  const handleAddExprCue = () => {
    const actorId = knownActorIds[0];
    if (!actorId) return;
    const nextCue: ExpressionCueItem = {
      cueId: `ec_${Date.now().toString(36)}_${exprCues.length + 1}`,
      actorId,
      expressionId: 'netral',
      intensity: 100,
      startSec: 0,
      endSec: Math.max(0.5, Number(shot.durationSec.toFixed(1)) || 2),
      blendInSec: 0.15,
      blendOutSec: 0.15,
      timeBase: 'shot',
      shotId: shot.id,
    };
    onPatchShot({ expressionCues: [...exprCues, nextCue] });
  };

  const handleUpdateExprCue = (index: number, patch: Partial<ExpressionCueItem>) => {
    const next = exprCues.map((ec, idx) => (idx === index ? { ...ec, ...patch } : ec));
    onPatchShot({ expressionCues: next });
  };

  const handleRemoveExprCue = (index: number) => {
    onPatchShot({ expressionCues: exprCues.filter((_, idx) => idx !== index) });
  };

  return (
    <div className="rounded-lg border border-[#26262E] bg-[#131318] overflow-hidden text-[11px]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[36px] px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-[#191920] cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 min-w-0 text-[#F4F3EF] font-medium truncate">
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[#8C8B86] shrink-0" />
          )}
          <span className="truncate">
            Aktor &amp; Cue P2 ({actorCount === 0 ? '0 aktor · valid' : `${actorCount} aktor`} ·{' '}
            {motionCues.length} motion · {exprCues.length} ekspresi)
          </span>
        </span>
        <span
          className={`font-mono text-[10px] shrink-0 ${
            errorCount > 0
              ? 'text-[#F87171]'
              : warningCount > 0
              ? 'text-[#F2BA59]'
              : 'text-[#4ADE80]'
          }`}
        >
          {statusLabel}
        </span>
      </button>

      {open && (
        <div className="p-2.5 border-t border-[#26262E] bg-[#0E0E13] space-y-3">
          {/* Inline validation issues */}
          {issues.filter((i) => i.severity !== 'info').length > 0 && (
            <div className="space-y-1">
              {issues
                .filter((i) => i.severity !== 'info')
                .map((issue, idx) => (
                  <div
                    key={`${issue.scope}_${idx}`}
                    className={`rounded border px-2 py-1 flex items-start gap-1.5 text-[10px] ${
                      issue.severity === 'error'
                        ? 'border-[#F87171]/50 bg-[#2A1215] text-[#F87171]'
                        : 'border-[#F2BA59]/50 bg-[#2A1D0D] text-[#F2BA59]'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                    <span>{issue.message}</span>
                  </div>
                ))}
            </div>
          )}

          {/* 1. Placements (cm) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#E5B454]">Pemeran &amp; Posisi (cm)</span>
              <button
                type="button"
                disabled={cast.length === 0}
                onClick={() => handleAddPlacement()}
                className="min-h-[28px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="w-3 h-3" />
                <span>Tambah Instance</span>
              </button>
            </div>

            {placements.length === 0 ? (
              <p className="text-[10px] text-[#8C8B86]">
                Belum ada posisi eksplisit.{(shot.castRefs?.length ?? 0) > 0
                  ? ' Pemeran dari castRefs akan disebar otomatis.'
                  : ' Shot kosong (0 aktor) valid.'}
              </p>
            ) : (
              <div className="space-y-2">
                {placements.map((pl, idx) => {
                  const member = castById.get(pl.castId);
                  const rawMotion = pl.motionId?.trim() ?? '';
                  const invalidMotion = rawMotion && !resolveMotionId(rawMotion, true) ? rawMotion : undefined;
                  const yawVal = pl.yawDeg ?? pl.facingDeg ?? 0;

                  return (
                    <div
                      key={`${pl.actorId || pl.castId}_${idx}`}
                      className="rounded border border-[#26262E] bg-[#131318] p-2 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 flex-1 min-w-0">
                          <select
                            value={pl.castId}
                            onChange={(e) => handleUpdatePlacement(idx, { castId: e.target.value })}
                            aria-label={`Profil pemeran instance ${idx + 1}`}
                            className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                          >
                            {!member && <option value={pl.castId}>{pl.castId} (hilang)</option>}
                            {cast.map((c) => (
                              <option key={c.castId} value={c.castId}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={pl.actorId ?? pl.castId}
                            onChange={(e) => handleUpdatePlacement(idx, { actorId: e.target.value })}
                            aria-label={`actorId instance ${idx + 1}`}
                            placeholder="actorId unik"
                            className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemovePlacement(idx)}
                          aria-label={`Hapus instance ${pl.actorId || pl.castId}`}
                          className="min-w-[28px] min-h-[28px] rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F87171] inline-flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-[#8C8B86]">X (cm)</span>
                          <input
                            type="number"
                            value={pl.positionCm?.x ?? 0}
                            onChange={(e) =>
                              handleUpdatePlacement(idx, {
                                positionCm: {
                                  x: Number(e.target.value) || 0,
                                  y: pl.positionCm?.y ?? 0,
                                  z: pl.positionCm?.z ?? 0,
                                },
                              })
                            }
                            className="w-full min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-[#8C8B86]">Y (cm)</span>
                          <input
                            type="number"
                            value={pl.positionCm?.y ?? 0}
                            onChange={(e) =>
                              handleUpdatePlacement(idx, {
                                positionCm: {
                                  x: pl.positionCm?.x ?? 0,
                                  y: Number(e.target.value) || 0,
                                  z: pl.positionCm?.z ?? 0,
                                },
                              })
                            }
                            className="w-full min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-[#8C8B86]">Z (cm)</span>
                          <input
                            type="number"
                            value={pl.positionCm?.z ?? 0}
                            onChange={(e) =>
                              handleUpdatePlacement(idx, {
                                positionCm: {
                                  x: pl.positionCm?.x ?? 0,
                                  y: pl.positionCm?.y ?? 0,
                                  z: Number(e.target.value) || 0,
                                },
                              })
                            }
                            className="w-full min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-[#8C8B86]">Yaw (°)</span>
                          <input
                            type="number"
                            value={yawVal}
                            onChange={(e) => {
                              const deg = Number(e.target.value) || 0;
                              handleUpdatePlacement(idx, { yawDeg: deg, facingDeg: deg });
                            }}
                            className="w-full min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                        <select
                          value={rawMotion}
                          onChange={(e) => handleUpdatePlacement(idx, { motionId: e.target.value || undefined })}
                          aria-label={`Motion default ${pl.actorId || pl.castId}`}
                          className={`min-h-[30px] px-2 rounded border bg-[#0E0E13] text-[#F4F3EF] ${
                            invalidMotion ? 'border-[#F87171]' : 'border-[#26262E]'
                          }`}
                        >
                          {renderMotionOptions(true, invalidMotion)}
                        </select>
                        <select
                          value={String(pl.expression ?? 'netral')}
                          onChange={(e) => handleUpdatePlacement(idx, { expression: e.target.value })}
                          aria-label={`Ekspresi default ${pl.actorId || pl.castId}`}
                          className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                        >
                          {EXPRESSION_PRESETS.map((exp) => (
                            <option key={exp.key} value={exp.key}>
                              {exp.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={pl.rootMode ?? 'in_place'}
                          onChange={(e) =>
                            handleUpdatePlacement(idx, {
                              rootMode: e.target.value === 'root_motion' ? 'root_motion' : 'in_place',
                            })
                          }
                          aria-label={`Root mode ${pl.actorId || pl.castId}`}
                          className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                        >
                          <option value="in_place">In-Place</option>
                          <option value="root_motion">Root Motion</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Motion Cues */}
          <div className="space-y-1.5 pt-2 border-t border-[#26262E]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#E5B454]">Motion Cues ({motionCues.length})</span>
              <button
                type="button"
                disabled={knownActorIds.length === 0}
                onClick={handleAddMotionCue}
                className="min-h-[28px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="w-3 h-3" />
                <span>Tambah Motion</span>
              </button>
            </div>

            {motionCues.map((mc, idx) => {
              const invalidMotion = !resolveMotionId(mc.motionId, true) ? mc.motionId : undefined;
              return (
                <div
                  key={`${mc.cueId}_${idx}`}
                  className="rounded border border-[#26262E] bg-[#131318] p-2 space-y-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <select
                      value={mc.actorId}
                      onChange={(e) => handleUpdateMotionCue(idx, { actorId: e.target.value })}
                      aria-label={`Aktor motion cue ${idx + 1}`}
                      className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] max-w-[42%]"
                    >
                      {!knownActorIds.includes(mc.actorId) && (
                        <option value={mc.actorId}>{mc.actorId}</option>
                      )}
                      {knownActorIds.map((aid) => (
                        <option key={aid} value={aid}>
                          {castById.get(aid)?.name ?? aid}
                        </option>
                      ))}
                    </select>
                    <select
                      value={mc.motionId}
                      onChange={(e) => handleUpdateMotionCue(idx, { motionId: e.target.value })}
                      aria-label={`Motion ID cue ${idx + 1}`}
                      className={`flex-1 min-w-0 min-h-[30px] px-2 rounded border bg-[#0E0E13] text-[#F4F3EF] ${
                        invalidMotion ? 'border-[#F87171]' : 'border-[#26262E]'
                      }`}
                    >
                      {renderMotionOptions(false, invalidMotion)}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRemoveMotionCue(idx)}
                      aria-label={`Hapus motion cue ${idx + 1}`}
                      className="min-w-[28px] min-h-[28px] rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F87171] inline-flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#8C8B86]">Mulai (s)</span>
                      <input
                        type="number"
                        min={0}
                        step={0.1}
                        value={mc.startSec}
                        onChange={(e) =>
                          handleUpdateMotionCue(idx, { startSec: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#8C8B86]">Akhir (s)</span>
                      <input
                        type="number"
                        min={0.1}
                        step={0.1}
                        value={mc.endSec}
                        onChange={(e) =>
                          handleUpdateMotionCue(idx, { endSec: Math.max(0.1, Number(e.target.value) || 0.1) })
                        }
                        className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#8C8B86]">Speed</span>
                      <input
                        type="number"
                        min={0.1}
                        max={3}
                        step={0.1}
                        value={mc.speed ?? 1}
                        onChange={(e) =>
                          handleUpdateMotionCue(idx, { speed: Math.max(0.1, Math.min(3, Number(e.target.value) || 1)) })
                        }
                        className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#8C8B86]">Int (0–1.5)</span>
                      <input
                        type="number"
                        min={0}
                        max={1.5}
                        step={0.1}
                        value={mc.intensity ?? 1}
                        onChange={(e) =>
                          handleUpdateMotionCue(idx, { intensity: Math.max(0, Math.min(1.5, Number(e.target.value) || 0)) })
                        }
                        className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#8C8B86]">Root</span>
                      <select
                        value={mc.rootMode ?? 'in_place'}
                        onChange={(e) =>
                          handleUpdateMotionCue(idx, {
                            rootMode: e.target.value === 'root_motion' ? 'root_motion' : 'in_place',
                          })
                        }
                        className="w-full min-h-[28px] px-1 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                      >
                        <option value="in_place">In-Place</option>
                        <option value="root_motion">Root</option>
                      </select>
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 3. Expression Cues */}
          <div className="space-y-1.5 pt-2 border-t border-[#26262E]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#E5B454]">Expression Cues ({exprCues.length})</span>
              <button
                type="button"
                disabled={knownActorIds.length === 0}
                onClick={handleAddExprCue}
                className="min-h-[28px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="w-3 h-3" />
                <span>Tambah Ekspresi</span>
              </button>
            </div>

            {exprCues.map((ec, idx) => (
              <div
                key={`${ec.cueId}_${idx}`}
                className="rounded border border-[#26262E] bg-[#131318] p-2 space-y-1.5"
              >
                <div className="flex items-center gap-1.5">
                  <select
                    value={ec.actorId}
                    onChange={(e) => handleUpdateExprCue(idx, { actorId: e.target.value })}
                    aria-label={`Aktor expression cue ${idx + 1}`}
                    className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] max-w-[42%]"
                  >
                    {!knownActorIds.includes(ec.actorId) && (
                      <option value={ec.actorId}>{ec.actorId}</option>
                    )}
                    {knownActorIds.map((aid) => (
                      <option key={aid} value={aid}>
                        {castById.get(aid)?.name ?? aid}
                      </option>
                    ))}
                  </select>
                  <select
                    value={String(ec.expressionId)}
                    onChange={(e) => handleUpdateExprCue(idx, { expressionId: e.target.value })}
                    aria-label={`Ekspresi cue ${idx + 1}`}
                    className="flex-1 min-w-0 min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                  >
                    {EXPRESSION_PRESETS.map((exp) => (
                      <option key={exp.key} value={exp.key}>
                        {exp.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleRemoveExprCue(idx)}
                    aria-label={`Hapus expression cue ${idx + 1}`}
                    className="min-w-[28px] min-h-[28px] rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F87171] inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#8C8B86]">Mulai (s)</span>
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      value={ec.startSec}
                      onChange={(e) =>
                        handleUpdateExprCue(idx, { startSec: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#8C8B86]">Akhir (s)</span>
                    <input
                      type="number"
                      min={0.1}
                      step={0.1}
                      value={ec.endSec}
                      onChange={(e) =>
                        handleUpdateExprCue(idx, { endSec: Math.max(0.1, Number(e.target.value) || 0.1) })
                      }
                      className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[#8C8B86]">Intensitas (%)</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={5}
                      value={ec.intensity !== undefined && ec.intensity <= 1 ? Math.round(ec.intensity * 100) : Math.round(ec.intensity ?? 100)}
                      onChange={(e) =>
                        handleUpdateExprCue(idx, {
                          intensity: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
