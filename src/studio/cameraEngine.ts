import * as THREE from 'three';
import {
  type CameraEasing,
  type CameraKeyframeItem,
  type CameraMoveType,
  type CameraShotType,
  type CameraSubjectRef,
  type KiboverseEpisodeRecord,
  type ShotCameraSpec3D,
  type Vec3Cm,
} from '../types/productionLayout';
import {
  type EvaluatedWorldActorFrame,
  type EvaluatedWorldProductionFrame,
  evaluateWorldProductionFrame,
} from './ikCollisionEngine';
import type { FlattenedProductionShot } from './motionEngine';
import {
  type EvaluatedPropInstance,
  type WorldColliderBox,
  applyWorldEasing,
  clamp01Num,
  clampNum,
  intersectSegmentObb3D,
  isFiniteNum,
  isFinitePositive,
  lerpNum,
} from './worldEngine';

export const PRODUCTION_ASPECT_9_16 = 9 / 16;
export const DEFAULT_SENSOR_GATE_HEIGHT_MM = 36;
export const DEFAULT_VERTICAL_FOV_DEG = 52;
export const DEFAULT_CAMERA_NEAR_CM = 4;
export const DEFAULT_CAMERA_FAR_CM = 25000;
export const CAMERA_COLLISION_RADIUS_CM = 10;

const VALID_SHOT_TYPES = new Set<CameraShotType>([
  'establishing',
  'extreme_wide',
  'wide',
  'full_body',
  'medium_wide',
  'medium',
  'two_shot',
  'ots',
  'pov',
  'insert',
  'close_up',
  'reaction',
  'high_angle',
  'low_angle',
  'reveal',
]);

const VALID_MOVE_TYPES = new Set<CameraMoveType>([
  'static',
  'pan',
  'tilt',
  'dolly_in',
  'dolly_out',
  'truck',
  'pedestal',
  'orbit',
  'follow',
  'reveal',
  'zoom',
]);

const VALID_EASINGS = new Set<CameraEasing>(['linear', 'ease_in', 'ease_out', 'ease_in_out', 'step']);

export function lensMmToVerticalFovDeg(lensMm: number, sensorGateHeightMm = DEFAULT_SENSOR_GATE_HEIGHT_MM): number {
  const f = Math.max(8, lensMm);
  const g = Math.max(8, sensorGateHeightMm);
  return THREE.MathUtils.radToDeg(2 * Math.atan(g / (2 * f)));
}

export function verticalFovDegToLensMm(verticalFovDeg: number, sensorGateHeightMm = DEFAULT_SENSOR_GATE_HEIGHT_MM): number {
  const fov = clampNum(verticalFovDeg, 8, 130);
  const g = Math.max(8, sensorGateHeightMm);
  return g / (2 * Math.tan(THREE.MathUtils.degToRad(fov) * 0.5));
}

function readVec3(raw: unknown): Vec3Cm | undefined {
  if (Array.isArray(raw) && raw.length >= 3 && isFiniteNum(raw[0]) && isFiniteNum(raw[1]) && isFiniteNum(raw[2])) {
    return { x: raw[0], y: raw[1], z: raw[2] };
  }
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    if (isFiniteNum(o.x) && isFiniteNum(o.y) && isFiniteNum(o.z)) {
      return { x: o.x, y: o.y, z: o.z };
    }
  }
  return undefined;
}

function inferShotTypeFromFraming(framing?: string): CameraShotType | undefined {
  if (!framing) return undefined;
  const f = framing.toLowerCase();
  if (f.includes('establish')) return 'establishing';
  if (f.includes('extreme wide') || f.includes('ews')) return 'extreme_wide';
  if (f.includes('two')) return 'two_shot';
  if (f.includes('ots') || f.includes('over the shoulder')) return 'ots';
  if (f.includes('pov')) return 'pov';
  if (f.includes('insert') || f.includes('detail')) return 'insert';
  if (f.includes('react')) return 'reaction';
  if (f.includes('close')) return 'close_up';
  if (f.includes('medium wide') || f.includes('medium_wide') || f.includes('cowboy')) return 'medium_wide';
  if (f.includes('full')) return 'full_body';
  if (f.includes('medium') || f.includes('mid')) return 'medium';
  if (f.includes('high')) return 'high_angle';
  if (f.includes('low')) return 'low_angle';
  if (f.includes('reveal')) return 'reveal';
  if (f.includes('wide') || f.includes('lebar')) return 'wide';
  return undefined;
}

function inferMoveTypeFromMotion(motion?: string): CameraMoveType | undefined {
  if (!motion) return undefined;
  const m = motion.toLowerCase();
  if (m.includes('dolly in') || m.includes('dolly_in') || m.includes('push')) return 'dolly_in';
  if (m.includes('dolly out') || m.includes('dolly_out') || m.includes('pull')) return 'dolly_out';
  if (m.includes('zoom')) return 'zoom';
  if (m.includes('truck') || m.includes('track')) return 'truck';
  if (m.includes('pedestal') || m.includes('boom') || m.includes('crane')) return 'pedestal';
  if (m.includes('orbit') || m.includes('arc')) return 'orbit';
  if (m.includes('follow')) return 'follow';
  if (m.includes('reveal')) return 'reveal';
  if (m.includes('tilt')) return 'tilt';
  if (m.includes('pan')) return 'pan';
  if (m.includes('static') || m.includes('statis') || m.includes('lock')) return 'static';
  return undefined;
}

export function normalizeShotCameraSpec(raw: unknown): ShotCameraSpec3D | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const gate = isFinitePositive(r.sensorGateHeightMm) ? clampNum(r.sensorGateHeightMm, 10, 70) : DEFAULT_SENSOR_GATE_HEIGHT_MM;
  const rawFocal = isFinitePositive(r.focalLengthMm) ? r.focalLengthMm : isFinitePositive(r.lensMm) ? r.lensMm : undefined;
  const rawFov = isFinitePositive(r.verticalFovDeg)
    ? clampNum(r.verticalFovDeg, 12, 115)
    : rawFocal
    ? clampNum(lensMmToVerticalFovDeg(rawFocal, gate), 12, 115)
    : undefined;
  const rawEndFocal = isFinitePositive(r.endFocalLengthMm) ? r.endFocalLengthMm : undefined;
  const rawEndFov = isFinitePositive(r.endVerticalFovDeg)
    ? clampNum(r.endVerticalFovDeg, 12, 115)
    : rawEndFocal
    ? clampNum(lensMmToVerticalFovDeg(rawEndFocal, gate), 12, 115)
    : undefined;

  const framing = typeof r.framing === 'string' ? r.framing.trim() : undefined;
  const motion = typeof r.motion === 'string' ? r.motion.trim() : undefined;
  const shotType = VALID_SHOT_TYPES.has(r.shotType as CameraShotType)
    ? (r.shotType as CameraShotType)
    : inferShotTypeFromFraming(framing);
  const moveType = VALID_MOVE_TYPES.has(r.moveType as CameraMoveType)
    ? (r.moveType as CameraMoveType)
    : inferMoveTypeFromMotion(motion);

  const keyframes: CameraKeyframeItem[] | undefined = Array.isArray(r.keyframes)
    ? r.keyframes
        .filter((k): k is Record<string, unknown> => Boolean(k && typeof k === 'object'))
        .map((k, idx) => {
          const pos = readVec3(k.positionCm);
          const tgt = readVec3(k.targetCm);
          if (!pos || !tgt || !isFiniteNum(k.timeSec)) return null;
          const kfFocal = isFinitePositive(k.focalLengthMm) ? k.focalLengthMm : undefined;
          const kfFov = isFinitePositive(k.verticalFovDeg)
            ? clampNum(k.verticalFovDeg, 12, 115)
            : kfFocal
            ? clampNum(lensMmToVerticalFovDeg(kfFocal, gate), 12, 115)
            : undefined;
          const item: CameraKeyframeItem = {
            id: typeof k.id === 'string' ? k.id : `ckf_${idx + 1}`,
            timeSec: Math.max(0, k.timeSec),
            timeBase: k.timeBase === 'episode' ? 'episode' : 'shot',
            positionCm: pos,
            targetCm: tgt,
            verticalFovDeg: kfFov,
            focalLengthMm: kfFocal,
            rollDeg: isFiniteNum(k.rollDeg) ? clampNum(k.rollDeg, -60, 60) : 0,
            focusDistanceCm: isFinitePositive(k.focusDistanceCm) ? k.focusDistanceCm : undefined,
            easing: VALID_EASINGS.has(k.easing as CameraEasing) ? (k.easing as CameraEasing) : 'ease_in_out',
            interpolation:
              k.interpolation === 'catmull_rom'
                ? 'catmull_rom'
                : k.interpolation === 'step'
                ? 'step'
                : 'linear',
          };
          return item;
        })
        .filter((k): k is NonNullable<typeof k> => k !== null)
    : undefined;

  const parseSubject = (sr: unknown): CameraSubjectRef | null | undefined => {
    if (sr === null) return null;
    if (!sr || typeof sr !== 'object') return undefined;
    const o = sr as Record<string, unknown>;
    if (o.kind !== 'actor' && o.kind !== 'prop' && o.kind !== 'location' && o.kind !== 'point') return undefined;
    return {
      kind: o.kind,
      id: typeof o.id === 'string' ? o.id.trim() || null : null,
      anchorId: typeof o.anchorId === 'string' ? o.anchorId.trim() || null : null,
      positionCm: readVec3(o.positionCm) ?? null,
      offsetCm: readVec3(o.offsetCm) ?? null,
    };
  };

  return {
    cameraId: typeof r.cameraId === 'string' ? r.cameraId.trim() || undefined : undefined,
    shotId: typeof r.shotId === 'string' ? r.shotId.trim() || undefined : undefined,
    shotType,
    moveType,
    subjectRef: parseSubject(r.subjectRef),
    secondarySubjectRef: parseSubject(r.secondarySubjectRef),
    positionCm: readVec3(r.positionCm),
    targetCm: readVec3(r.targetCm),
    endPositionCm: readVec3(r.endPositionCm),
    endTargetCm: readVec3(r.endTargetCm),
    lookAtActorId: typeof r.lookAtActorId === 'string' ? r.lookAtActorId.trim() || null : null,
    lookAtPropInstanceId: typeof r.lookAtPropInstanceId === 'string' ? r.lookAtPropInstanceId.trim() || null : null,
    lookAtOffsetCm: readVec3(r.lookAtOffsetCm) ?? null,
    yawDeg: isFiniteNum(r.yawDeg) ? r.yawDeg : undefined,
    pitchDeg: isFiniteNum(r.pitchDeg) ? clampNum(r.pitchDeg, -85, 85) : undefined,
    rollDeg: isFiniteNum(r.rollDeg) ? clampNum(r.rollDeg, -60, 60) : 0,
    aspect: isFinitePositive(r.aspect) ? clampNum(r.aspect, 0.25, 3) : PRODUCTION_ASPECT_9_16,
    verticalFovDeg: rawFov,
    endVerticalFovDeg: rawEndFov,
    lensMm: rawFocal ? Number(rawFocal.toFixed(1)) : undefined,
    focalLengthMm: rawFocal ? Number(rawFocal.toFixed(1)) : rawFov ? Number(verticalFovDegToLensMm(rawFov, gate).toFixed(1)) : undefined,
    endFocalLengthMm: rawEndFocal ? Number(rawEndFocal.toFixed(1)) : rawEndFov ? Number(verticalFovDegToLensMm(rawEndFov, gate).toFixed(1)) : undefined,
    sensorGateHeightMm: gate,
    nearCm: isFinitePositive(r.nearCm) ? clampNum(r.nearCm, 2, 120) : DEFAULT_CAMERA_NEAR_CM,
    farCm: isFinitePositive(r.farCm) ? clampNum(r.farCm, 500, 100000) : DEFAULT_CAMERA_FAR_CM,
    focusDistanceCm: isFinitePositive(r.focusDistanceCm) ? r.focusDistanceCm : undefined,
    dof: r.dof && typeof r.dof === 'object' ? (r.dof as ShotCameraSpec3D['dof']) : null,
    easing: VALID_EASINGS.has(r.easing as CameraEasing) ? (r.easing as CameraEasing) : 'ease_in_out',
    interpolation: r.interpolation === 'catmull_rom' || r.interpolation === 'step' ? r.interpolation : 'linear',
    orbitDeg: isFiniteNum(r.orbitDeg) ? clampNum(r.orbitDeg, -360, 360) : undefined,
    followOffsetCm: readVec3(r.followOffsetCm) ?? null,
    keyframes: keyframes && keyframes.length > 0 ? keyframes : undefined,
    fallbackWaypointsCm: Array.isArray(r.fallbackWaypointsCm)
      ? r.fallbackWaypointsCm.map(readVec3).filter((v): v is Vec3Cm => Boolean(v))
      : undefined,
    cutMode: r.cutMode === 'blend' ? 'blend' : 'hard',
    blendDurationSec: isFinitePositive(r.blendDurationSec) ? clampNum(r.blendDurationSec, 0.05, 3) : 0.35,
    allowCrop: typeof r.allowCrop === 'boolean' ? r.allowCrop : undefined,
    framing,
    motion,
    durationSec: isFinitePositive(r.durationSec) ? r.durationSec : undefined,
  };
}

// ---------- Subject Resolution & Framing Validation ----------

export type CameraWarningCode =
  | 'not_ready'
  | 'target_missing'
  | 'cropped'
  | 'over_zoomed'
  | 'headroom_tight'
  | 'subtitle_overlap'
  | 'clip_plane'
  | 'occluded'
  | 'camera_blocked'
  | 'line_of_action_180';

export interface CameraFramingWarning {
  severity: 'error' | 'warning' | 'info';
  code: CameraWarningCode;
  shotId?: string;
  message: string;
}

export interface EvaluatedProductionCamera {
  ready: boolean;
  notReadyReason: string | null;
  shotId: string | null;
  cameraId: string;
  shotType: CameraShotType;
  moveType: CameraMoveType;
  cutMode: 'hard' | 'blend';
  positionCm: Vec3Cm;
  desiredPositionCm: Vec3Cm;
  targetCm: Vec3Cm;
  verticalFovDeg: number;
  focalLengthMm: number;
  rollDeg: number;
  nearCm: number;
  farCm: number;
  focusDistanceCm: number;
  aspect: number;
  cameraBlocked: boolean;
  blockedReason: string | null;
  collisionAdjusted: boolean;
  usedFallbackWaypoint: boolean;
  isBlendingFromPrev: boolean;
  subjectCoverageHeight: number;
  framingWarnings: CameraFramingWarning[];
}

interface ResolvedSubjectBounds {
  kind: CameraSubjectRef['kind'];
  label: string;
  actorId?: string;
  propInstanceId?: string;
  centerCm: Vec3Cm;
  minCm: Vec3Cm;
  maxCm: Vec3Cm;
  headCm?: Vec3Cm;
  missing: boolean;
}

function resolveSubjectBounds(
  ref: CameraSubjectRef | null | undefined,
  frame: EvaluatedWorldProductionFrame
): ResolvedSubjectBounds | null {
  if (!ref) return null;
  const off = ref.offsetCm ?? { x: 0, y: 0, z: 0 };
  if (ref.kind === 'actor') {
    const actor: EvaluatedWorldActorFrame | undefined = ref.id
      ? frame.actors.find((a) => a.actorId === ref.id || a.castMemberId === ref.id)
      : frame.actors[0];
    if (!actor || !actor.visible) {
      return {
        kind: 'actor',
        label: ref.id || 'aktor',
        actorId: ref.id ?? undefined,
        centerCm: { x: 0, y: 100, z: 0 },
        minCm: { x: -20, y: 0, z: -20 },
        maxCm: { x: 20, y: 168, z: 20 },
        missing: true,
      };
    }
    const center = {
      x: (actor.fk.minCm.x + actor.fk.maxCm.x) * 0.5 + off.x,
      y: actor.positionCm.y + actor.metricsCm.heightCm * 0.56 + off.y,
      z: (actor.fk.minCm.z + actor.fk.maxCm.z) * 0.5 + off.z,
    };
    return {
      kind: 'actor',
      label: actor.name,
      actorId: actor.actorId,
      centerCm: center,
      minCm: actor.fk.minCm,
      maxCm: actor.fk.maxCm,
      headCm: actor.fk.headCm,
      missing: false,
    };
  }
  if (ref.kind === 'prop') {
    const prop: EvaluatedPropInstance | undefined = ref.id ? frame.world.propsById[ref.id] : undefined;
    if (!prop || !prop.visible) {
      return {
        kind: 'prop',
        label: ref.id || 'properti',
        propInstanceId: ref.id ?? undefined,
        centerCm: { x: 0, y: 50, z: 0 },
        minCm: { x: -10, y: 0, z: -10 },
        maxCm: { x: 10, y: 20, z: 10 },
        missing: true,
      };
    }
    const anc = ref.anchorId ? prop.anchorsWorld[ref.anchorId] : undefined;
    const center = anc
      ? { x: anc.positionCm.x + off.x, y: anc.positionCm.y + off.y, z: anc.positionCm.z + off.z }
      : {
          x: (prop.worldMinCm.x + prop.worldMaxCm.x) * 0.5 + off.x,
          y: (prop.worldMinCm.y + prop.worldMaxCm.y) * 0.5 + off.y,
          z: (prop.worldMinCm.z + prop.worldMaxCm.z) * 0.5 + off.z,
        };
    return {
      kind: 'prop',
      label: prop.name,
      propInstanceId: prop.instanceId,
      centerCm: center,
      minCm: prop.worldMinCm,
      maxCm: prop.worldMaxCm,
      missing: false,
    };
  }
  if (ref.kind === 'location') {
    const loc = frame.world.location;
    if (!loc) return null;
    return {
      kind: 'location',
      label: loc.name,
      centerCm: {
        x: loc.originCm.x + loc.sizeCm.x * 0.5 + off.x,
        y: loc.floorLevelCm + loc.sizeCm.y * 0.35 + off.y,
        z: loc.originCm.z + loc.sizeCm.z * 0.5 + off.z,
      },
      minCm: { x: loc.originCm.x, y: loc.floorLevelCm, z: loc.originCm.z },
      maxCm: { x: loc.originCm.x + loc.sizeCm.x, y: loc.floorLevelCm + loc.sizeCm.y, z: loc.originCm.z + loc.sizeCm.z },
      missing: false,
    };
  }
  if (ref.positionCm) {
    const p = { x: ref.positionCm.x + off.x, y: ref.positionCm.y + off.y, z: ref.positionCm.z + off.z };
    return {
      kind: 'point',
      label: 'titik',
      centerCm: p,
      minCm: { x: p.x - 10, y: p.y - 10, z: p.z - 10 },
      maxCm: { x: p.x + 10, y: p.y + 10, z: p.z + 10 },
      missing: false,
    };
  }
  return null;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function lerpVec3(a: Vec3Cm, b: Vec3Cm, t: number): Vec3Cm {
  return { x: lerpNum(a.x, b.x, t), y: lerpNum(a.y, b.y, t), z: lerpNum(a.z, b.z, t) };
}

function sampleKeyframes(
  keyframes: CameraKeyframeItem[],
  shotStartSec: number,
  evalTimeSec: number,
  defaultFov: number,
  defaultInterp: 'linear' | 'catmull_rom' | 'step'
): { pos: Vec3Cm; tgt: Vec3Cm; fov: number; roll: number } {
  const sorted = [...keyframes]
    .map((k) => ({
      ...k,
      absT: k.timeBase === 'episode' ? k.timeSec : shotStartSec + k.timeSec,
    }))
    .sort((a, b) => a.absT - b.absT);

  if (sorted.length === 1 || evalTimeSec <= sorted[0].absT) {
    const k = sorted[0];
    return { pos: k.positionCm, tgt: k.targetCm, fov: k.verticalFovDeg ?? defaultFov, roll: k.rollDeg ?? 0 };
  }
  const last = sorted[sorted.length - 1];
  if (evalTimeSec >= last.absT) {
    return { pos: last.positionCm, tgt: last.targetCm, fov: last.verticalFovDeg ?? defaultFov, roll: last.rollDeg ?? 0 };
  }

  let idx = 0;
  for (let i = 0; i < sorted.length - 1; i++) {
    if (evalTimeSec >= sorted[i].absT && evalTimeSec <= sorted[i + 1].absT) {
      idx = i;
      break;
    }
  }
  const k1 = sorted[idx];
  const k2 = sorted[idx + 1];
  const k0 = sorted[Math.max(0, idx - 1)];
  const k3 = sorted[Math.min(sorted.length - 1, idx + 2)];
  const span = Math.max(0.0001, k2.absT - k1.absT);
  const rawU = clamp01Num((evalTimeSec - k1.absT) / span);
  const u = applyWorldEasing(rawU, k1.easing ?? 'ease_in_out');
  const interp = k1.interpolation ?? defaultInterp;

  if (interp === 'step') {
    return { pos: k1.positionCm, tgt: k1.targetCm, fov: k1.verticalFovDeg ?? defaultFov, roll: k1.rollDeg ?? 0 };
  }
  if (interp === 'catmull_rom' && sorted.length >= 3) {
    return {
      pos: {
        x: catmullRom(k0.positionCm.x, k1.positionCm.x, k2.positionCm.x, k3.positionCm.x, u),
        y: catmullRom(k0.positionCm.y, k1.positionCm.y, k2.positionCm.y, k3.positionCm.y, u),
        z: catmullRom(k0.positionCm.z, k1.positionCm.z, k2.positionCm.z, k3.positionCm.z, u),
      },
      tgt: {
        x: catmullRom(k0.targetCm.x, k1.targetCm.x, k2.targetCm.x, k3.targetCm.x, u),
        y: catmullRom(k0.targetCm.y, k1.targetCm.y, k2.targetCm.y, k3.targetCm.y, u),
        z: catmullRom(k0.targetCm.z, k1.targetCm.z, k2.targetCm.z, k3.targetCm.z, u),
      },
      fov: lerpNum(k1.verticalFovDeg ?? defaultFov, k2.verticalFovDeg ?? defaultFov, u),
      roll: lerpNum(k1.rollDeg ?? 0, k2.rollDeg ?? 0, u),
    };
  }
  return {
    pos: lerpVec3(k1.positionCm, k2.positionCm, u),
    tgt: lerpVec3(k1.targetCm, k2.targetCm, u),
    fov: lerpNum(k1.verticalFovDeg ?? defaultFov, k2.verticalFovDeg ?? defaultFov, u),
    roll: lerpNum(k1.rollDeg ?? 0, k2.rollDeg ?? 0, u),
  };
}

function buildCameraColliders(
  frame: EvaluatedWorldProductionFrame,
  ignoreActorId?: string | null,
  ignorePropId?: string | null
): WorldColliderBox[] {
  const out: WorldColliderBox[] = [];
  const loc = frame.world.location;
  for (const c of frame.world.colliders) {
    if (!c.solid) continue;
    if (ignorePropId && c.instanceId === ignorePropId) continue;
    if (c.layer === 'pickup') continue; // tiny pickups shouldn't jerk camera back
    out.push(c);
  }
  // Add floor and ceiling slabs for interior collision
  if (loc && loc.kind !== 'exterior') {
    const W = loc.sizeCm.x + loc.wallThicknessCm * 2;
    const D = loc.sizeCm.z + loc.wallThicknessCm * 2;
    const cx = loc.originCm.x + loc.sizeCm.x * 0.5;
    const cz = loc.originCm.z + loc.sizeCm.z * 0.5;
    const ceilY = loc.floorLevelCm + (loc.ceilingHeightCm ?? loc.sizeCm.y);
    out.push({
      id: `${loc.locationId}_floor_cam`,
      sourceKind: 'floor',
      layer: 'static',
      centerCm: { x: cx, y: loc.floorLevelCm - 5, z: cz },
      halfExtentsCm: { x: W * 0.5, y: 5, z: D * 0.5 },
      yawRad: 0,
      minYCm: loc.floorLevelCm - 10,
      maxYCm: loc.floorLevelCm,
      solid: true,
    });
    if (loc.hasCeiling !== false) {
      out.push({
        id: `${loc.locationId}_ceil_cam`,
        sourceKind: 'ceiling',
        layer: 'static',
        centerCm: { x: cx, y: ceilY + 5, z: cz },
        halfExtentsCm: { x: W * 0.5, y: 5, z: D * 0.5 },
        yawRad: 0,
        minYCm: ceilY,
        maxYCm: ceilY + 10,
        solid: true,
      });
    }
  }
  // Add non-POV actor capsules (only solid against camera entering torso/head, not slight OTS pass)
  for (const a of frame.actors) {
    if (!a.visible) continue;
    if (ignoreActorId && a.actorId === ignoreActorId) continue;
    out.push({
      id: `actor_cam_${a.actorId}`,
      sourceKind: 'prop',
      instanceId: `actor:${a.actorId}`,
      layer: 'furniture',
      centerCm: { x: a.positionCm.x, y: a.positionCm.y + a.metricsCm.heightCm * 0.5, z: a.positionCm.z },
      halfExtentsCm: { x: a.metricsCm.capsuleRadiusCm * 0.65, y: a.metricsCm.heightCm * 0.45, z: a.metricsCm.capsuleRadiusCm * 0.65 },
      yawRad: a.yawRad,
      minYCm: a.positionCm.y + 10,
      maxYCm: a.positionCm.y + a.metricsCm.heightCm - 5,
      solid: true,
    });
  }
  return out;
}

function resolveCameraCollision(
  desiredPos: Vec3Cm,
  targetPos: Vec3Cm,
  colliders: WorldColliderBox[],
  fallbackWaypoints: Vec3Cm[] | undefined,
  floorLevelCm: number,
  targetActorId?: string | null
): { posCm: Vec3Cm; blocked: boolean; reason: string | null; usedFallback: boolean } {
  const safeFloorY = floorLevelCm + CAMERA_COLLISION_RADIUS_CM;
  const clampedDesired: Vec3Cm = {
    x: desiredPos.x,
    y: Math.max(safeFloorY, desiredPos.y),
    z: desiredPos.z,
  };

  const checkRay = (cand: Vec3Cm) => {
    let bestHit: { t: number; normalCm: Vec3Cm; box: WorldColliderBox } | null = null;
    for (const box of colliders) {
      if (targetActorId && box.instanceId === `actor:${targetActorId}`) continue;
      // Ignore camera starting slightly inside target's own volume; test target -> candidate
      const hit = intersectSegmentObb3D(targetPos, cand, box, CAMERA_COLLISION_RADIUS_CM);
      if (!hit) continue;
      // Only count hits strictly after leaving the immediate target center (t > 0.06)
      if (hit.t <= 0.06) continue;
      if (!bestHit || hit.t < bestHit.t) {
        bestHit = { ...hit, box };
      }
    }
    return bestHit;
  };

  const directHit = checkRay(clampedDesired);
  if (!directHit && clampedDesired.y === desiredPos.y) {
    return { posCm: clampedDesired, blocked: false, reason: null, usedFallback: false };
  }

  // Try explicit fallback waypoints before pulling camera closer
  if (fallbackWaypoints && fallbackWaypoints.length > 0) {
    for (const wp of fallbackWaypoints) {
      const safeWp = { x: wp.x, y: Math.max(safeFloorY, wp.y), z: wp.z };
      if (!checkRay(safeWp)) {
        return {
          posCm: safeWp,
          blocked: false,
          reason: directHit ? `Menghindari ${directHit.box.id} via fallback waypoint` : null,
          usedFallback: true,
        };
      }
    }
  }

  if (directHit) {
    const safeT = Math.max(0.18, directHit.t - 0.04);
    const pulled: Vec3Cm = {
      x: lerpNum(targetPos.x, clampedDesired.x, safeT) + directHit.normalCm.x * 4,
      y: Math.max(safeFloorY, lerpNum(targetPos.y, clampedDesired.y, safeT) + directHit.normalCm.y * 4),
      z: lerpNum(targetPos.z, clampedDesired.z, safeT) + directHit.normalCm.z * 4,
    };
    return {
      posCm: pulled,
      blocked: true,
      reason: `Kamera terhalang oleh ${directHit.box.instanceId || directHit.box.id}`,
      usedFallback: false,
    };
  }

  return {
    posCm: clampedDesired,
    blocked: true,
    reason: 'Kamera di bawah level lantai',
    usedFallback: false,
  };
}

function validateFraming916(
  posCm: Vec3Cm,
  targetCm: Vec3Cm,
  fovDeg: number,
  rollDeg: number,
  nearCm: number,
  farCm: number,
  aspect: number,
  shotType: CameraShotType,
  allowCrop: boolean | undefined,
  subject: ResolvedSubjectBounds | null,
  worldColliders: WorldColliderBox[],
  shotId: string | null
): { warnings: CameraFramingWarning[]; coverageHeight: number } {
  const warnings: CameraFramingWarning[] = [];
  if (!subject) return { warnings, coverageHeight: 0 };
  if (subject.missing) {
    warnings.push({
      severity: 'error',
      code: 'target_missing',
      shotId: shotId ?? undefined,
      message: `Subjek kamera "${subject.label}" tidak ditemukan atau tidak terlihat.`,
    });
    return { warnings, coverageHeight: 0 };
  }
  if (subject.kind === 'location') {
    return { warnings, coverageHeight: 1 };
  }

  const cam = new THREE.PerspectiveCamera(fovDeg, aspect, nearCm, farCm);
  cam.position.set(posCm.x, posCm.y, posCm.z);
  cam.up.set(0, 1, 0);
  cam.lookAt(targetCm.x, targetCm.y, targetCm.z);
  if (Math.abs(rollDeg) > 0.01) {
    cam.rotateZ(THREE.MathUtils.degToRad(rollDeg));
  }
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  const invView = cam.matrixWorldInverse;
  const corners: Vec3Cm[] = [
    { x: subject.minCm.x, y: subject.minCm.y, z: subject.minCm.z },
    { x: subject.maxCm.x, y: subject.minCm.y, z: subject.minCm.z },
    { x: subject.minCm.x, y: subject.maxCm.y, z: subject.minCm.z },
    { x: subject.maxCm.x, y: subject.maxCm.y, z: subject.minCm.z },
    { x: subject.minCm.x, y: subject.minCm.y, z: subject.maxCm.z },
    { x: subject.maxCm.x, y: subject.minCm.y, z: subject.maxCm.z },
    { x: subject.minCm.x, y: subject.maxCm.y, z: subject.maxCm.z },
    { x: subject.maxCm.x, y: subject.maxCm.y, z: subject.maxCm.z },
  ];

  let minNdcX = Infinity;
  let maxNdcX = -Infinity;
  let minNdcY = Infinity;
  let maxNdcY = -Infinity;
  let behindCount = 0;
  let nearClipped = false;
  const v = new THREE.Vector3();

  for (const c of corners) {
    v.set(c.x, c.y, c.z).applyMatrix4(invView);
    const depth = -v.z;
    if (depth <= 0.1) behindCount += 1;
    else if (depth < nearCm) nearClipped = true;
    v.set(c.x, c.y, c.z).project(cam);
    if (v.x < minNdcX) minNdcX = v.x;
    if (v.x > maxNdcX) maxNdcX = v.x;
    if (v.y < minNdcY) minNdcY = v.y;
    if (v.y > maxNdcY) maxNdcY = v.y;
  }

  if (behindCount === 8 || maxNdcX < -1 || minNdcX > 1 || maxNdcY < -1 || minNdcY > 1) {
    warnings.push({
      severity: 'warning',
      code: 'target_missing',
      shotId: shotId ?? undefined,
      message: `Subjek "${subject.label}" berada di luar frame 9:16.`,
    });
    return { warnings, coverageHeight: 0 };
  }

  if (nearClipped) {
    warnings.push({
      severity: 'warning',
      code: 'clip_plane',
      shotId: shotId ?? undefined,
      message: `Sebagian "${subject.label}" terlalu dekat dengan near plane (${nearCm} cm).`,
    });
  }

  const coverageHeight = Number(((Math.min(1, maxNdcY) - Math.max(-1, minNdcY)) * 0.5).toFixed(3));
  const rawHeight = (maxNdcY - minNdcY) * 0.5;
  const intentionalCrop =
    allowCrop === true ||
    shotType === 'insert' ||
    shotType === 'close_up' ||
    shotType === 'reaction' ||
    shotType === 'medium' ||
    shotType === 'ots' ||
    shotType === 'pov';

  if (subject.kind === 'actor' && !intentionalCrop) {
    if (minNdcX < -1.04 || maxNdcX > 1.04 || minNdcY < -1.04 || maxNdcY > 1.02) {
      warnings.push({
        severity: 'warning',
        code: 'cropped',
        shotId: shotId ?? undefined,
        message: `Subjek "${subject.label}" terpotong pada frame 9:16 (${shotType}).`,
      });
    }
    if (maxNdcY > 0.94 && maxNdcY <= 1.02) {
      warnings.push({
        severity: 'info',
        code: 'headroom_tight',
        shotId: shotId ?? undefined,
        message: `Headroom "${subject.label}" sempit (${Math.round((1 - maxNdcY) * 50)}%).`,
      });
    }
  }

  if (subject.kind === 'actor' && shotType !== 'close_up' && shotType !== 'insert' && rawHeight > 1.85 && allowCrop !== true) {
    warnings.push({
      severity: 'warning',
      code: 'over_zoomed',
      shotId: shotId ?? undefined,
      message: `Shot "${shotType}" terlalu dekat/zoom pada "${subject.label}".`,
    });
  }

  // Subtitle safe area check (Y75% permanent Kiboverse subtitle -> NDC y in [-0.62, -0.38])
  const focalPt = subject.headCm ?? subject.centerCm;
  const pFocal = new THREE.Vector3(focalPt.x, focalPt.y, focalPt.z).project(cam);
  if (Math.abs(pFocal.x) < 0.42 && pFocal.y >= -0.6 && pFocal.y <= -0.4 && (shotType === 'insert' || subject.headCm)) {
    warnings.push({
      severity: 'info',
      code: 'subtitle_overlap',
      shotId: shotId ?? undefined,
      message: `Titik fokus "${subject.label}" mendekati area subtitle permanen Y75%.`,
    });
  }

  // Line-of-sight occlusion check against solid walls/furniture
  for (const box of worldColliders) {
    if (!box.solid) continue;
    if (subject.propInstanceId && box.instanceId === subject.propInstanceId) continue;
    if (subject.actorId && box.instanceId === `actor:${subject.actorId}`) continue;
    const hit = intersectSegmentObb3D(posCm, subject.centerCm, box, 0.5);
    if (hit && hit.t > 0.05 && hit.t < 0.9) {
      warnings.push({
        severity: 'warning',
        code: 'occluded',
        shotId: shotId ?? undefined,
        message: `Garis pandang ke "${subject.label}" terhalang oleh ${box.instanceId || box.id}.`,
      });
      break;
    }
  }

  return { warnings, coverageHeight };
}

export function evaluateProductionCamera(
  frame: EvaluatedWorldProductionFrame,
  options?: {
    prevShotEndCamera?: Pick<EvaluatedProductionCamera, 'positionCm' | 'targetCm' | 'verticalFovDeg' | 'rollDeg'> | null;
    aspectOverride?: number;
  }
): EvaluatedProductionCamera {
  const shot = frame.activeShot;
  const loc = frame.world.location;
  const floorY = loc?.floorLevelCm ?? 0;

  const fallbackPos: Vec3Cm = loc
    ? { x: loc.originCm.x + loc.sizeCm.x * 0.82, y: floorY + 175, z: loc.originCm.z + loc.sizeCm.z * 0.16 }
    : frame.actors.length > 0
    ? { x: frame.actors[0].positionCm.x + 120, y: 135, z: frame.actors[0].positionCm.z + 290 }
    : { x: 180, y: 145, z: 320 };
  const fallbackTgt: Vec3Cm = loc
    ? { x: loc.originCm.x + loc.sizeCm.x * 0.45, y: floorY + 95, z: loc.originCm.z + loc.sizeCm.z * 0.62 }
    : frame.actors.length > 0
    ? { x: frame.actors[0].positionCm.x, y: 98, z: frame.actors[0].positionCm.z }
    : { x: 0, y: 95, z: 0 };

  if (!shot) {
    return {
      ready: false,
      notReadyReason: 'Tidak ada shot aktif',
      shotId: null,
      cameraId: 'cam_fallback',
      shotType: 'wide',
      moveType: 'static',
      cutMode: 'hard',
      positionCm: fallbackPos,
      desiredPositionCm: fallbackPos,
      targetCm: fallbackTgt,
      verticalFovDeg: DEFAULT_VERTICAL_FOV_DEG,
      focalLengthMm: Number(verticalFovDegToLensMm(DEFAULT_VERTICAL_FOV_DEG).toFixed(1)),
      rollDeg: 0,
      nearCm: DEFAULT_CAMERA_NEAR_CM,
      farCm: DEFAULT_CAMERA_FAR_CM,
      focusDistanceCm: 280,
      aspect: options?.aspectOverride ?? PRODUCTION_ASPECT_9_16,
      cameraBlocked: false,
      blockedReason: null,
      collisionAdjusted: false,
      usedFallbackWaypoint: false,
      isBlendingFromPrev: false,
      subjectCoverageHeight: 0,
      framingWarnings: [{ severity: 'warning', code: 'not_ready', message: 'Kamera belum siap (tidak ada shot aktif).' }],
    };
  }

  const rawSpec = shot.shot.cameraSpec;
  const spec = normalizeShotCameraSpec(rawSpec);
  const hasExplicitCoords = Boolean(
    spec && (spec.positionCm || (spec.keyframes && spec.keyframes.length > 0) || spec.shotType === 'pov' || spec.shotType === 'ots')
  );

  if (!spec || !hasExplicitCoords) {
    return {
      ready: false,
      notReadyReason: 'kamera belum siap',
      shotId: shot.shot.id,
      cameraId: spec?.cameraId || `cam_${shot.shot.id}`,
      shotType: spec?.shotType || 'wide',
      moveType: spec?.moveType || 'static',
      cutMode: 'hard',
      positionCm: fallbackPos,
      desiredPositionCm: fallbackPos,
      targetCm: fallbackTgt,
      verticalFovDeg: spec?.verticalFovDeg ?? DEFAULT_VERTICAL_FOV_DEG,
      focalLengthMm: spec?.focalLengthMm ?? Number(verticalFovDegToLensMm(spec?.verticalFovDeg ?? DEFAULT_VERTICAL_FOV_DEG).toFixed(1)),
      rollDeg: 0,
      nearCm: spec?.nearCm ?? DEFAULT_CAMERA_NEAR_CM,
      farCm: spec?.farCm ?? DEFAULT_CAMERA_FAR_CM,
      focusDistanceCm: Math.hypot(fallbackTgt.x - fallbackPos.x, fallbackTgt.y - fallbackPos.y, fallbackTgt.z - fallbackPos.z),
      aspect: options?.aspectOverride ?? spec?.aspect ?? PRODUCTION_ASPECT_9_16,
      cameraBlocked: false,
      blockedReason: null,
      collisionAdjusted: false,
      usedFallbackWaypoint: false,
      isBlendingFromPrev: false,
      subjectCoverageHeight: 0,
      framingWarnings: [
        {
          severity: 'warning',
          code: 'not_ready',
          shotId: shot.shot.id,
          message: `Shot "${shot.shot.title}": kamera belum siap (positionCm/keyframes belum diisi).`,
        },
      ],
    };
  }

  const gate = spec.sensorGateHeightMm ?? DEFAULT_SENSOR_GATE_HEIGHT_MM;
  const aspect = options?.aspectOverride ?? spec.aspect ?? PRODUCTION_ASPECT_9_16;
  const shotType = spec.shotType ?? 'wide';
  const moveType = spec.moveType ?? 'static';
  const cutMode = spec.cutMode === 'blend' ? 'blend' : 'hard';
  const nearCm = spec.nearCm ?? DEFAULT_CAMERA_NEAR_CM;
  const farCm = spec.farCm ?? DEFAULT_CAMERA_FAR_CM;

  const dur = Math.max(0.001, shot.durationSec);
  const localT = clampNum(frame.timeSec - shot.startSec, 0, dur);
  const rawU = clamp01Num(localT / dur);
  const u = applyWorldEasing(rawU, spec.easing ?? 'ease_in_out');

  const primarySubject = resolveSubjectBounds(
    spec.subjectRef ??
      (spec.lookAtPropInstanceId
        ? { kind: 'prop', id: spec.lookAtPropInstanceId }
        : spec.lookAtActorId
        ? { kind: 'actor', id: spec.lookAtActorId }
        : undefined),
    frame
  );
  const secondarySubject = resolveSubjectBounds(spec.secondarySubjectRef, frame);

  const baseFov = spec.verticalFovDeg ?? DEFAULT_VERTICAL_FOV_DEG;
  let posCm: Vec3Cm = spec.positionCm ? { ...spec.positionCm } : { ...fallbackPos };
  let tgtCm: Vec3Cm = spec.targetCm ? { ...spec.targetCm } : primarySubject ? { ...primarySubject.centerCm } : { ...fallbackTgt };
  let fovDeg = baseFov;
  let rollDeg = spec.rollDeg ?? 0;

  // Dynamic subject look-at tracking
  if (spec.lookAtPropInstanceId) {
    const pr = frame.world.propsById[spec.lookAtPropInstanceId];
    if (pr) {
      const off = spec.lookAtOffsetCm ?? { x: 0, y: 0, z: 0 };
      tgtCm = {
        x: (pr.worldMinCm.x + pr.worldMaxCm.x) * 0.5 + off.x,
        y: (pr.worldMinCm.y + pr.worldMaxCm.y) * 0.5 + off.y,
        z: (pr.worldMinCm.z + pr.worldMaxCm.z) * 0.5 + off.z,
      };
    }
  } else if (spec.lookAtActorId) {
    const ac = frame.actors.find((a) => a.actorId === spec.lookAtActorId || a.castMemberId === spec.lookAtActorId);
    if (ac) {
      const off = spec.lookAtOffsetCm ?? { x: 0, y: 0, z: 0 };
      const aimY =
        shotType === 'close_up' || shotType === 'reaction'
          ? ac.fk.headCm.y - 6
          : shotType === 'medium'
          ? ac.positionCm.y + ac.metricsCm.heightCm * 0.72
          : ac.positionCm.y + ac.metricsCm.heightCm * 0.56;
      tgtCm = { x: ac.positionCm.x + off.x, y: aimY + off.y, z: ac.positionCm.z + off.z };
    }
  } else if (shotType === 'two_shot' && primarySubject && secondarySubject && !spec.targetCm) {
    tgtCm = lerpVec3(primarySubject.centerCm, secondarySubject.centerCm, 0.5);
  }

  // Compute POV / OTS derived base positions when positionCm wasn't pinned
  let povIgnoreActorId: string | null = null;
  if (shotType === 'pov' && primarySubject?.actorId) {
    const ac = frame.actors.find((a) => a.actorId === primarySubject.actorId);
    if (ac) {
      povIgnoreActorId = ac.actorId;
      if (!spec.positionCm) {
        posCm = {
          x: ac.fk.eyeCm.x + Math.sin(ac.yawRad) * 14,
          y: ac.fk.eyeCm.y,
          z: ac.fk.eyeCm.z + Math.cos(ac.yawRad) * 14,
        };
      }
      if (!spec.targetCm && secondarySubject) {
        tgtCm = { ...secondarySubject.centerCm };
      } else if (!spec.targetCm) {
        tgtCm = { x: posCm.x + Math.sin(ac.yawRad) * 200, y: posCm.y - 8, z: posCm.z + Math.cos(ac.yawRad) * 200 };
      }
    }
  } else if (shotType === 'ots' && secondarySubject?.actorId) {
    povIgnoreActorId = secondarySubject.actorId;
    if (!spec.positionCm) {
      const fg = frame.actors.find((a) => a.actorId === secondarySubject.actorId);
      if (fg) {
        const backX = -Math.sin(fg.yawRad);
        const backZ = -Math.cos(fg.yawRad);
        const rightX = -Math.cos(fg.yawRad);
        const rightZ = Math.sin(fg.yawRad);
        posCm = {
          x: fg.fk.shoulderRCm.x + backX * 72 + rightX * 18,
          y: fg.fk.shoulderRCm.y + 18,
          z: fg.fk.shoulderRCm.z + backZ * 72 + rightZ * 18,
        };
      }
    }
  }

  // Apply keyframes or explicit moveType
  if (spec.keyframes && spec.keyframes.length > 0) {
    const kf = sampleKeyframes(spec.keyframes, shot.startSec, frame.timeSec, baseFov, spec.interpolation ?? 'linear');
    posCm = kf.pos;
    if (!spec.lookAtActorId && !spec.lookAtPropInstanceId) tgtCm = kf.tgt;
    fovDeg = kf.fov;
    rollDeg = kf.roll;
  } else {
    const startPos = { ...posCm };
    const startTgt = { ...tgtCm };

    if (spec.endPositionCm && moveType !== 'zoom') {
      posCm = lerpVec3(startPos, spec.endPositionCm, u);
    }
    if (spec.endTargetCm && !spec.lookAtActorId && !spec.lookAtPropInstanceId && moveType !== 'zoom') {
      tgtCm = lerpVec3(startTgt, spec.endTargetCm, u);
    }

    switch (moveType) {
      case 'dolly_in': {
        // Strictly moves camera closer along view axis; keeps FOV constant unless explicitly overridden
        if (!spec.endPositionCm) {
          posCm = lerpVec3(startPos, startTgt, u * 0.28);
        }
        break;
      }
      case 'dolly_out': {
        if (!spec.endPositionCm) {
          const away = { x: startPos.x - startTgt.x, y: startPos.y - startTgt.y, z: startPos.z - startTgt.z };
          posCm = { x: startPos.x + away.x * 0.3 * u, y: startPos.y + away.y * 0.1 * u, z: startPos.z + away.z * 0.3 * u };
        }
        break;
      }
      case 'zoom': {
        // Strictly optical FOV change; camera stays locked at startPos!
        posCm = startPos;
        const endFov = spec.endVerticalFovDeg ?? clampNum(baseFov * 0.68, 16, 105);
        fovDeg = lerpNum(baseFov, endFov, u);
        break;
      }
      case 'pan': {
        if (!spec.endTargetCm) {
          const spanDeg = spec.orbitDeg ?? 22;
          const ang = THREE.MathUtils.degToRad((u - 0.5) * spanDeg);
          const dx = startTgt.x - startPos.x;
          const dz = startTgt.z - startPos.z;
          tgtCm = {
            x: startPos.x + dx * Math.cos(ang) + dz * Math.sin(ang),
            y: startTgt.y,
            z: startPos.z - dx * Math.sin(ang) + dz * Math.cos(ang),
          };
        }
        break;
      }
      case 'tilt': {
        if (!spec.endTargetCm) {
          const dist = Math.max(40, Math.hypot(startTgt.x - startPos.x, startTgt.z - startPos.z));
          const spanDeg = spec.pitchDeg ?? 16;
          tgtCm = { ...startTgt, y: startTgt.y + Math.tan(THREE.MathUtils.degToRad((u - 0.5) * spanDeg)) * dist };
        }
        break;
      }
      case 'truck': {
        if (!spec.endPositionCm) {
          const fwdX = startTgt.x - startPos.x;
          const fwdZ = startTgt.z - startPos.z;
          const len = Math.hypot(fwdX, fwdZ) || 1;
          const rx = -fwdZ / len;
          const rz = fwdX / len;
          const shift = (u - 0.5) * 90;
          posCm = { x: startPos.x + rx * shift, y: startPos.y, z: startPos.z + rz * shift };
          if (!spec.endTargetCm) tgtCm = { x: startTgt.x + rx * shift, y: startTgt.y, z: startTgt.z + rz * shift };
        }
        break;
      }
      case 'pedestal': {
        if (!spec.endPositionCm) {
          const dy = (u - 0.5) * 65;
          posCm = { ...startPos, y: startPos.y + dy };
          if (!spec.endTargetCm) tgtCm = { ...startTgt, y: startTgt.y + dy * 0.6 };
        }
        break;
      }
      case 'orbit': {
        const ang = THREE.MathUtils.degToRad((spec.orbitDeg ?? 32) * u);
        const rx = startPos.x - tgtCm.x;
        const rz = startPos.z - tgtCm.z;
        posCm = {
          x: tgtCm.x + rx * Math.cos(ang) + rz * Math.sin(ang),
          y: startPos.y,
          z: tgtCm.z - rx * Math.sin(ang) + rz * Math.cos(ang),
        };
        break;
      }
      case 'follow': {
        if (spec.followOffsetCm && primarySubject && !primarySubject.missing) {
          posCm = {
            x: primarySubject.centerCm.x + spec.followOffsetCm.x,
            y: primarySubject.centerCm.y + spec.followOffsetCm.y,
            z: primarySubject.centerCm.z + spec.followOffsetCm.z,
          };
          tgtCm = { ...primarySubject.centerCm };
        }
        break;
      }
      case 'reveal': {
        if (!spec.endPositionCm) {
          const fwdX = startTgt.x - startPos.x;
          const fwdZ = startTgt.z - startPos.z;
          const len = Math.hypot(fwdX, fwdZ) || 1;
          const rx = -fwdZ / len;
          const rz = fwdX / len;
          posCm = { x: startPos.x + rx * 75 * u, y: startPos.y + 18 * u, z: startPos.z + rz * 75 * u };
        }
        break;
      }
      case 'static':
      default:
        break;
    }

    if (moveType !== 'zoom' && spec.endVerticalFovDeg !== undefined) {
      fovDeg = lerpNum(baseFov, spec.endVerticalFovDeg, u);
    }
  }

  // Apply explicit shot-to-shot blend ONLY when cutMode === 'blend' (never smooth hard cuts automatically!)
  let isBlendingFromPrev = false;
  if (cutMode === 'blend' && options?.prevShotEndCamera) {
    const blendDur = spec.blendDurationSec ?? 0.35;
    if (localT < blendDur) {
      const bu = applyWorldEasing(localT / blendDur, 'ease_in_out');
      posCm = lerpVec3(options.prevShotEndCamera.positionCm, posCm, bu);
      tgtCm = lerpVec3(options.prevShotEndCamera.targetCm, tgtCm, bu);
      fovDeg = lerpNum(options.prevShotEndCamera.verticalFovDeg, fovDeg, bu);
      rollDeg = lerpNum(options.prevShotEndCamera.rollDeg, rollDeg, bu);
      isBlendingFromPrev = true;
    }
  }

  const desiredPositionCm = { ...posCm };
  const colliders = buildCameraColliders(frame, povIgnoreActorId, primarySubject?.propInstanceId);
  const colRes = resolveCameraCollision(
    posCm,
    tgtCm,
    colliders,
    spec.fallbackWaypointsCm,
    floorY,
    primarySubject?.actorId
  );

  posCm = colRes.posCm;
  const focusDistanceCm =
    spec.focusDistanceCm ?? Math.max(nearCm + 2, Math.hypot(tgtCm.x - posCm.x, tgtCm.y - posCm.y, tgtCm.z - posCm.z));

  const framing = validateFraming916(
    posCm,
    tgtCm,
    fovDeg,
    rollDeg,
    nearCm,
    farCm,
    aspect,
    shotType,
    spec.allowCrop,
    primarySubject,
    frame.world.colliders,
    shot.shot.id
  );

  const warnings: CameraFramingWarning[] = [...framing.warnings];
  if (colRes.blocked) {
    warnings.push({
      severity: 'error',
      code: 'camera_blocked',
      shotId: shot.shot.id,
      message: colRes.reason || 'Kamera terhalang collider.',
    });
  }

  return {
    ready: true,
    notReadyReason: null,
    shotId: shot.shot.id,
    cameraId: spec.cameraId || `cam_${shot.shot.id}`,
    shotType,
    moveType,
    cutMode,
    positionCm: { x: Number(posCm.x.toFixed(2)), y: Number(posCm.y.toFixed(2)), z: Number(posCm.z.toFixed(2)) },
    desiredPositionCm: {
      x: Number(desiredPositionCm.x.toFixed(2)),
      y: Number(desiredPositionCm.y.toFixed(2)),
      z: Number(desiredPositionCm.z.toFixed(2)),
    },
    targetCm: { x: Number(tgtCm.x.toFixed(2)), y: Number(tgtCm.y.toFixed(2)), z: Number(tgtCm.z.toFixed(2)) },
    verticalFovDeg: Number(fovDeg.toFixed(2)),
    focalLengthMm: Number(verticalFovDegToLensMm(fovDeg, gate).toFixed(1)),
    rollDeg: Number(rollDeg.toFixed(2)),
    nearCm,
    farCm,
    focusDistanceCm: Number(focusDistanceCm.toFixed(1)),
    aspect,
    cameraBlocked: colRes.blocked,
    blockedReason: colRes.reason,
    collisionAdjusted: Math.hypot(posCm.x - desiredPositionCm.x, posCm.y - desiredPositionCm.y, posCm.z - desiredPositionCm.z) > 1,
    usedFallbackWaypoint: colRes.usedFallback,
    isBlendingFromPrev,
    subjectCoverageHeight: framing.coverageHeight,
    framingWarnings: warnings,
  };
}

// ---------- Episode-Wide Camera & 180° Continuity Validation ----------

export interface EpisodeCameraValidationReport {
  ok: boolean;
  readyCount: number;
  notReadyCount: number;
  blockedCount: number;
  warningCount: number;
  errorCount: number;
  warnings: CameraFramingWarning[];
  warningsByShotId: Record<string, CameraFramingWarning[]>;
}

function lineOfActionSideSign(a: Vec3Cm, b: Vec3Cm, cam: Vec3Cm): number {
  const abX = b.x - a.x;
  const abZ = b.z - a.z;
  const acX = cam.x - a.x;
  const acZ = cam.z - a.z;
  const cross = abX * acZ - abZ * acX;
  if (Math.abs(cross) < 400) return 0; // on the line
  return cross > 0 ? 1 : -1;
}

export function validateEpisodeCameras(
  episode: KiboverseEpisodeRecord | null,
  flatShots: FlattenedProductionShot[]
): EpisodeCameraValidationReport {
  const warnings: CameraFramingWarning[] = [];
  const warningsByShotId: Record<string, CameraFramingWarning[]> = {};
  if (!episode || flatShots.length === 0) {
    return { ok: true, readyCount: 0, notReadyCount: 0, blockedCount: 0, warningCount: 0, errorCount: 0, warnings, warningsByShotId };
  }

  let readyCount = 0;
  let notReadyCount = 0;
  let blockedCount = 0;
  const seenKey = new Set<string>();

  const pushWarn = (w: CameraFramingWarning) => {
    const key = `${w.shotId || ''}|${w.code}|${w.message}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    warnings.push(w);
    if (w.shotId) {
      if (!warningsByShotId[w.shotId]) warningsByShotId[w.shotId] = [];
      warningsByShotId[w.shotId].push(w);
    }
  };

  let prevMidFrame: EvaluatedWorldProductionFrame | null = null;
  let prevMidCam: EvaluatedProductionCamera | null = null;

  for (const fs of flatShots) {
    const samples = [fs.startSec + 0.02, fs.startSec + fs.durationSec * 0.5, Math.max(fs.startSec, fs.endSec - 0.02)];
    let shotReady = true;
    let shotBlocked = false;
    let midFrame: EvaluatedWorldProductionFrame | null = null;
    let midCam: EvaluatedProductionCamera | null = null;

    for (let idx = 0; idx < samples.length; idx += 1) {
      const fr = evaluateWorldProductionFrame(episode, samples[idx]);
      const cam = evaluateProductionCamera(fr);
      if (idx === 1) {
        midFrame = fr;
        midCam = cam;
      }
      if (!cam.ready) shotReady = false;
      if (cam.cameraBlocked) shotBlocked = true;
      for (const w of cam.framingWarnings) pushWarn(w);
    }

    if (shotReady) readyCount += 1;
    else notReadyCount += 1;
    if (shotBlocked) blockedCount += 1;

    // 180° rule continuity check across consecutive shots sharing 2+ visible actors
    if (prevMidFrame && prevMidCam && midFrame && midCam && prevMidCam.ready && midCam.ready) {
      if (prevMidFrame.world.location?.locationId === midFrame.world.location?.locationId) {
        const currActors = midFrame.actors;
        const shared = prevMidFrame.actors.filter(
          (pa) => pa.visible && currActors.some((ca) => ca.actorId === pa.actorId && ca.visible)
        );
        if (shared.length >= 2) {
          const idA = shared[0].actorId;
          const idB = shared[1].actorId;
          const pA = prevMidFrame.actors.find((a) => a.actorId === idA)!.positionCm;
          const pB = prevMidFrame.actors.find((a) => a.actorId === idB)!.positionCm;
          const cA = currActors.find((a) => a.actorId === idA)!.positionCm;
          const cB = currActors.find((a) => a.actorId === idB)!.positionCm;
          const sPrev = lineOfActionSideSign(pA, pB, prevMidCam.positionCm);
          const sCurr = lineOfActionSideSign(cA, cB, midCam.positionCm);
          if (sPrev !== 0 && sCurr !== 0 && sPrev !== sCurr) {
            pushWarn({
              severity: 'warning',
              code: 'line_of_action_180',
              shotId: fs.shot.id,
              message: `Shot "${fs.shot.title}" melintasi garis aksi 180° antara ${shared[0].name} dan ${shared[1].name}.`,
            });
          }
        }
      }
    }

    prevMidFrame = midFrame;
    prevMidCam = midCam;
  }

  const errorCount = warnings.filter((w) => w.severity === 'error').length;
  const warningCount = warnings.filter((w) => w.severity === 'warning').length;
  return {
    ok: errorCount === 0,
    readyCount,
    notReadyCount,
    blockedCount,
    warningCount,
    errorCount,
    warnings,
    warningsByShotId,
  };
}
