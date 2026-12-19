import { useMemo, useState } from 'react';
import { AlertTriangle, Camera, ChevronDown, ChevronRight } from 'lucide-react';
import type {
  CameraEasing,
  CameraMoveType,
  CameraShotType,
  EpisodeCastMember,
  ShotCameraSpec3D,
  StoryboardShotSkeleton,
  WorldLocationDef,
  WorldPropInstance,
} from '../types/productionLayout';
import {
  lensMmToVerticalFovDeg,
  normalizeShotCameraSpec,
  verticalFovDegToLensMm,
  type CameraFramingWarning,
} from '../studio/cameraEngine';

interface ShotCameraPanelProps {
  shot: StoryboardShotSkeleton;
  cast: EpisodeCastMember[];
  locationProps: WorldPropInstance[];
  activeLocation: WorldLocationDef | null;
  warnings: CameraFramingWarning[];
  onChangeCameraSpec: (next: ShotCameraSpec3D) => void;
}

const SHOT_TYPE_OPTIONS: Array<{ value: CameraShotType; label: string }> = [
  { value: 'establishing', label: 'Establishing' },
  { value: 'extreme_wide', label: 'Extreme Wide' },
  { value: 'wide', label: 'Wide' },
  { value: 'full_body', label: 'Full Body' },
  { value: 'medium_wide', label: 'Medium Wide' },
  { value: 'medium', label: 'Medium' },
  { value: 'two_shot', label: 'Two-Shot' },
  { value: 'ots', label: 'OTS (Over Shoulder)' },
  { value: 'pov', label: 'POV' },
  { value: 'insert', label: 'Insert' },
  { value: 'close_up', label: 'Close-Up' },
  { value: 'reaction', label: 'Reaction' },
  { value: 'high_angle', label: 'High Angle' },
  { value: 'low_angle', label: 'Low Angle' },
  { value: 'reveal', label: 'Reveal' },
];

const MOVE_TYPE_OPTIONS: Array<{ value: CameraMoveType; label: string }> = [
  { value: 'static', label: 'Static (Statis)' },
  { value: 'pan', label: 'Pan (Putar Kiri/Kanan)' },
  { value: 'tilt', label: 'Tilt (Angkat/Tunduk)' },
  { value: 'dolly_in', label: 'Dolly In (Geser Maju)' },
  { value: 'dolly_out', label: 'Dolly Out (Geser Mundur)' },
  { value: 'truck', label: 'Truck (Geser Samping)' },
  { value: 'pedestal', label: 'Pedestal (Naik/Turun)' },
  { value: 'orbit', label: 'Orbit (Melingkar)' },
  { value: 'follow', label: 'Follow (Ikuti Subjek)' },
  { value: 'reveal', label: 'Reveal' },
  { value: 'zoom', label: 'Zoom (Ubah FOV/Lensa)' },
];

const EASING_OPTIONS: Array<{ value: CameraEasing; label: string }> = [
  { value: 'linear', label: 'Linear' },
  { value: 'ease_in', label: 'Ease In' },
  { value: 'ease_out', label: 'Ease Out' },
  { value: 'ease_in_out', label: 'Ease In-Out' },
  { value: 'step', label: 'Step' },
];

function parseNum(raw: string, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function ShotCameraPanel({
  shot,
  cast,
  locationProps,
  activeLocation,
  warnings,
  onChangeCameraSpec,
}: ShotCameraPanelProps) {
  const [open, setOpen] = useState(false);

  const spec = useMemo(() => normalizeShotCameraSpec(shot.cameraSpec), [shot.cameraSpec]);
  const hasExplicitCoords = Boolean(
    spec &&
      (spec.positionCm ||
        (spec.keyframes && spec.keyframes.length > 0) ||
        spec.shotType === 'pov' ||
        spec.shotType === 'ots')
  );

  const actorOptions = useMemo(() => {
    const out: Array<{ id: string; label: string }> = [];
    const seen = new Set<string>();
    const castById = new Map(cast.map((c) => [c.castId, c]));
    for (const pl of shot.castPlacements ?? []) {
      const id = pl.actorId?.trim() || pl.castId;
      if (seen.has(id)) continue;
      seen.add(id);
      const name = castById.get(pl.castId)?.name ?? id;
      out.push({ id, label: id === pl.castId ? name : `${name} (${id})` });
    }
    for (const c of cast) {
      if (seen.has(c.castId)) continue;
      seen.add(c.castId);
      out.push({ id: c.castId, label: c.name });
    }
    return out;
  }, [cast, shot.castPlacements]);

  const errorCount = warnings.filter((w) => w.severity === 'error').length;
  const warningCount = warnings.filter((w) => w.severity === 'warning').length;
  const isBlocked = warnings.some((w) => w.code === 'camera_blocked');
  const isNotReady = !hasExplicitCoords || warnings.some((w) => w.code === 'not_ready');

  const statusLabel =
    errorCount > 0
      ? `${errorCount} error`
      : isBlocked
      ? 'Terhalang'
      : isNotReady
      ? 'Belum siap'
      : warningCount > 0
      ? `${warningCount} peringatan`
      : 'Valid';

  const statusClass =
    errorCount > 0 || isBlocked
      ? 'text-[#F87171]'
      : isNotReady || warningCount > 0
      ? 'text-[#F2BA59]'
      : 'text-[#4ADE80]';

  const fovVal = spec?.verticalFovDeg ?? (spec?.focalLengthMm ? lensMmToVerticalFovDeg(spec.focalLengthMm) : 52);
  const lensVal = spec?.focalLengthMm ?? spec?.lensMm ?? verticalFovDegToLensMm(fovVal);
  const moveType = spec?.moveType ?? 'static';
  const cutMode = spec?.cutMode === 'blend' ? 'blend' : 'hard';
  const kfCount = spec?.keyframes?.length ?? 0;

  const patchSpec = (patch: Partial<ShotCameraSpec3D>) => {
    const base: ShotCameraSpec3D = {
      ...(shot.cameraSpec ?? {}),
      ...(spec ?? {}),
      shotId: shot.id,
      aspect: 9 / 16,
      durationSec: shot.durationSec,
    };
    onChangeCameraSpec({ ...base, ...patch });
  };

  const handleInitCamera = () => {
    const pos = activeLocation
      ? {
          x: Math.round(activeLocation.originCm.x + activeLocation.sizeCm.x * 0.82),
          y: Math.round(activeLocation.floorLevelCm + 170),
          z: Math.round(activeLocation.originCm.z + activeLocation.sizeCm.z * 0.16),
        }
      : { x: 180, y: 145, z: 320 };
    const tgt = activeLocation
      ? {
          x: Math.round(activeLocation.originCm.x + activeLocation.sizeCm.x * 0.45),
          y: Math.round(activeLocation.floorLevelCm + 95),
          z: Math.round(activeLocation.originCm.z + activeLocation.sizeCm.z * 0.62),
        }
      : { x: 0, y: 95, z: 0 };
    // Fit a standing subject plus headroom within a 9:16 gate. Use a longer
    // lens for distant locations and limit distortion in confined spaces.
    const distance = Math.hypot(pos.x - tgt.x, pos.z - tgt.z);
    const fov = Math.min(64, Math.max(40, 360 / Math.PI * Math.atan(151 / Math.max(distance, 1))));
    const lens = Number(verticalFovDegToLensMm(fov, spec?.sensorGateHeightMm).toFixed(1));
    patchSpec({
      cameraId: spec?.cameraId || `cam_${shot.id}`,
      shotType: spec?.shotType ?? 'wide',
      moveType: spec?.moveType ?? 'static',
      cutMode: 'hard',
      positionCm: pos,
      targetCm: tgt,
      verticalFovDeg: fov,
      focalLengthMm: lens,
      lensMm: lens,
    });
  };

  const pos = spec?.positionCm ?? { x: 0, y: 140, z: 300 };
  const tgt = spec?.targetCm ?? { x: 0, y: 95, z: 0 };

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
          <Camera className="w-3 h-3 text-[#E5B454] shrink-0" aria-hidden="true" />
          <span className="truncate">
            Kamera (
            {hasExplicitCoords
              ? `${spec?.shotType ?? 'wide'} · ${moveType} · ${Math.round(fovVal)}°${kfCount > 0 ? ` · ${kfCount} kf` : ''}`
              : 'belum siap'}
            )
          </span>
        </span>
        <span className={`font-mono text-[10px] shrink-0 ${statusClass}`}>{statusLabel}</span>
      </button>

      {open && (
        <div className="p-2.5 border-t border-[#26262E] bg-[#0E0E13] space-y-2.5">
          {warnings.filter((w) => w.severity !== 'info').length > 0 && (
            <div className="space-y-1">
              {warnings
                .filter((w) => w.severity !== 'info')
                .map((w, idx) => (
                  <div
                    key={`${w.code}_${idx}`}
                    className={`rounded border px-2 py-1 flex items-start gap-1.5 text-[10px] ${
                      w.severity === 'error' || w.code === 'camera_blocked'
                        ? 'border-[#F87171]/50 bg-[#2A1215] text-[#F87171]'
                        : 'border-[#F2BA59]/50 bg-[#2A1D0D] text-[#F2BA59]'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                    <span className="leading-snug break-words min-w-0">
                      [{w.code}] {w.message}
                    </span>
                  </div>
                ))}
            </div>
          )}

          {!hasExplicitCoords && (
            <div className="flex items-center justify-between gap-2 rounded border border-[#F2BA59]/40 bg-[#231B0E] px-2 py-1.5 text-[10px] text-[#F2BA59]">
              <span>Kamera belum siap (koordinat belum diisi).</span>
              <button
                type="button"
                onClick={handleInitCamera}
                className="min-h-[28px] px-2 rounded bg-[#E5B454] text-[#0B0B0D] font-semibold shrink-0 cursor-pointer"
              >
                Atur Kamera
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-1.5 text-[10px]">
            <label className="min-w-0">
              <span className="block text-[#8C8B86] mb-0.5">Jenis Shot</span>
              <select
                value={spec?.shotType ?? 'wide'}
                onChange={(e) => patchSpec({ shotType: e.target.value as CameraShotType })}
                className="w-full min-h-[30px] px-1.5 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
              >
                {SHOT_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0">
              <span className="block text-[#8C8B86] mb-0.5">Gerakan</span>
              <select
                value={moveType}
                onChange={(e) => {
                  const nextMove = e.target.value as CameraMoveType;
                  patchSpec(
                    nextMove === 'zoom'
                      ? { moveType: nextMove }
                      : { moveType: nextMove, endVerticalFovDeg: undefined, endFocalLengthMm: undefined }
                  );
                }}
                className="w-full min-h-[30px] px-1.5 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
              >
                {MOVE_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <label className="min-w-0">
              <span className="block text-[#8C8B86] mb-0.5">vFOV (°) · 9:16</span>
              <input
                type="number"
                min="12"
                max="110"
                step="1"
                value={Math.round(fovVal * 10) / 10}
                onChange={(e) => {
                  const nextFov = Math.max(12, Math.min(110, parseNum(e.target.value, fovVal)));
                  const nextLens = Number(verticalFovDegToLensMm(nextFov, spec?.sensorGateHeightMm).toFixed(1));
                  patchSpec({ verticalFovDeg: nextFov, focalLengthMm: nextLens, lensMm: nextLens });
                }}
                className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
              />
            </label>
            <label className="min-w-0">
              <span className="block text-[#8C8B86] mb-0.5">Lensa (mm · 36mm)</span>
              <input
                type="number"
                min="12"
                max="180"
                step="1"
                value={Math.round(lensVal * 10) / 10}
                onChange={(e) => {
                  const nextLens = Math.max(12, Math.min(180, parseNum(e.target.value, lensVal)));
                  const nextFov = Number(lensMmToVerticalFovDeg(nextLens, spec?.sensorGateHeightMm).toFixed(1));
                  patchSpec({ focalLengthMm: nextLens, lensMm: nextLens, verticalFovDeg: nextFov });
                }}
                className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
              />
            </label>
          </div>

          {moveType === 'zoom' && (
            <label className="block text-[10px]">
              <span className="block text-[#8C8B86] mb-0.5">vFOV Akhir (°) — Zoom Optik</span>
              <input
                type="number"
                min="12"
                max="110"
                step="1"
                value={spec?.endVerticalFovDeg ?? Math.round(fovVal * 0.78)}
                onChange={(e) =>
                  patchSpec({ endVerticalFovDeg: Math.max(12, Math.min(110, parseNum(e.target.value, fovVal))) })
                }
                className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
              />
            </label>
          )}

          <div className="space-y-1 text-[10px]">
            <span className="block text-[#8C8B86]">Posisi Kamera (cm)</span>
            <div className="grid grid-cols-3 gap-1">
              {(['x', 'y', 'z'] as const).map((axis) => (
                <label key={`pos_${axis}`} className="min-w-0">
                  <span className="block text-[9px] text-[#8C8B86] uppercase">{axis}</span>
                  <input
                    type="number"
                    step="1"
                    value={pos[axis]}
                    onChange={(e) =>
                      patchSpec({
                        positionCm: { ...pos, [axis]: parseNum(e.target.value, pos[axis]) },
                      })
                    }
                    className="w-full min-w-0 min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
                  />
                </label>
              ))}
            </div>
          </div>

          {moveType !== 'static' && moveType !== 'zoom' && (
            <div className="space-y-1 text-[10px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#8C8B86]">Posisi Akhir (cm, opsional)</span>
                {spec?.endPositionCm ? (
                  <button
                    type="button"
                    onClick={() => patchSpec({ endPositionCm: undefined })}
                    className="text-[9px] text-[#F87171] hover:underline cursor-pointer"
                  >
                    Hapus
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => patchSpec({ endPositionCm: { ...pos, x: pos.x + 40 } })}
                    className="text-[9px] text-[#E5B454] hover:underline cursor-pointer"
                  >
                    + Set posisi akhir
                  </button>
                )}
              </div>
              {spec?.endPositionCm && (
                <div className="grid grid-cols-3 gap-1">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <input
                      key={`epos_${axis}`}
                      type="number"
                      step="1"
                      aria-label={`Posisi akhir ${axis}`}
                      value={spec.endPositionCm![axis]}
                      onChange={(e) =>
                        patchSpec({
                          endPositionCm: {
                            ...spec.endPositionCm!,
                            [axis]: parseNum(e.target.value, spec.endPositionCm![axis]),
                          },
                        })
                      }
                      className="w-full min-w-0 min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-1 text-[10px]">
            <span className="block text-[#8C8B86]">Target Pandang (cm)</span>
            <div className="grid grid-cols-3 gap-1">
              {(['x', 'y', 'z'] as const).map((axis) => (
                <label key={`tgt_${axis}`} className="min-w-0">
                  <span className="block text-[9px] text-[#8C8B86] uppercase">{axis}</span>
                  <input
                    type="number"
                    step="1"
                    value={tgt[axis]}
                    onChange={(e) =>
                      patchSpec({
                        targetCm: { ...tgt, [axis]: parseNum(e.target.value, tgt[axis]) },
                      })
                    }
                    className="w-full min-w-0 min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-1.5 text-[10px]">
            <label className="min-w-0">
              <span className="block text-[#8C8B86] mb-0.5">Easing</span>
              <select
                value={spec?.easing ?? 'ease_in_out'}
                onChange={(e) => patchSpec({ easing: e.target.value as CameraEasing })}
                className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
              >
                {EASING_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0">
              <span className="block text-[#8C8B86] mb-0.5">Transisi Cut</span>
              <select
                value={cutMode}
                onChange={(e) => patchSpec({ cutMode: e.target.value === 'blend' ? 'blend' : 'hard' })}
                className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
              >
                <option value="hard">Hard Cut (Langsung)</option>
                <option value="blend">Blend (Eksplisit)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-1.5 text-[10px]">
            <label className="min-w-0">
              <span className="block text-[#8C8B86] mb-0.5">Look-At Aktor</span>
              <select
                value={spec?.lookAtActorId ?? ''}
                onChange={(e) =>
                  patchSpec({
                    lookAtActorId: e.target.value || null,
                    lookAtPropInstanceId: e.target.value ? null : spec?.lookAtPropInstanceId ?? null,
                  })
                }
                className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
              >
                <option value="">— Tidak ada (pakai targetCm) —</option>
                {actorOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0">
              <span className="block text-[#8C8B86] mb-0.5">Look-At Properti</span>
              <select
                value={spec?.lookAtPropInstanceId ?? ''}
                onChange={(e) =>
                  patchSpec({
                    lookAtPropInstanceId: e.target.value || null,
                    lookAtActorId: e.target.value ? null : spec?.lookAtActorId ?? null,
                  })
                }
                className="w-full min-h-[28px] px-1.5 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
              >
                <option value="">— Tidak ada —</option>
                {locationProps.map((p) => (
                  <option key={p.instanceId} value={p.instanceId}>
                    {p.name || p.instanceId}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 text-[9px] font-mono text-[#8C8B86] pt-0.5 border-t border-[#26262E]">
            <span>Durasi shot: {shot.durationSec.toFixed(2)}s</span>
            <span>
              Keyframes: {kfCount}
              {spec?.rollDeg ? ` · roll ${spec.rollDeg}°` : ''}
            </span>
          </div>

          {kfCount > 0 && (
            <div className="space-y-0.5 text-[9px] font-mono text-[#8C8B86]">
              {(spec?.keyframes ?? []).slice(0, 6).map((kf, idx) => (
                <div key={kf.id ?? `kf_${idx}`} className="truncate">
                  t={kf.timeSec.toFixed(2)}s · pos({Math.round(kf.positionCm.x)},{Math.round(kf.positionCm.y)},
                  {Math.round(kf.positionCm.z)})
                  {kf.verticalFovDeg ? ` · ${Math.round(kf.verticalFovDeg)}°` : ''}
                  {kf.easing ? ` · ${kf.easing}` : ''}
                </div>
              ))}
              {kfCount > 6 && <div>+{kfCount - 6} keyframe lainnya</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
