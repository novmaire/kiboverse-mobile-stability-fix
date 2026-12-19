import * as THREE from 'three';
import {
  type ActorContinuitySnapshot,
  type EpisodeCastMember,
  type ExpressionCueItem,
  type KiboverseEpisodeRecord,
  type MotionCueItem,
  type MotionLayerKind,
  type MotionRootMode,
  type ShotCameraSpec3D,
  type ShotCastPlacement3D,
  type StoryboardDraftState,
  type StoryboardShotSkeleton,
} from '../types/productionLayout';
import {
  BODY_PROFILE_SPECS,
  DEFAULT_BODY_PROFILE,
  type BodyProfileId,
  sanitizeBodyProfile,
} from './bodyProfile';
import type { PoseParams } from './engine';
import { EXPRESSION_PRESETS, type ExpressionKey } from './faceEngine';
import { DEFAULT_HEAD_CONFIG, type HeadConfig, getHeadMetrics } from './headEngine';
import {
  FULL_BODY_MASK,
  MOTION_LIBRARY_BY_ID,
  type MotionCatalogItem,
  type MotionId,
  type MotionJointMask,
  evaluateRawMotionPose,
  resolveMotionId,
} from './motionLibrary';

/** Standard adult reference height matching StoryboardView default (168 cm). */
export const DEFAULT_STANDARD_HEIGHT_CM = 168;

/**
 * Calibrated directly from the actual R15 rig geometry (foot sole y=0 -> crown top)
 * rather than guessed, keeping X right, Y up, Z depth consistent across all shots.
 */
export function measureRigStandingHeightUnits(
  bodyProfile: BodyProfileId = DEFAULT_BODY_PROFILE,
  head: HeadConfig = DEFAULT_HEAD_CONFIG
): number {
  const spec = BODY_PROFILE_SPECS[sanitizeBodyProfile(bodyProfile)];
  const headMetrics = getHeadMetrics(head);
  return spec.hipsY + spec.headY + headMetrics.crownTopY;
}

export const RIG_REFERENCE_HEIGHT_UNITS = measureRigStandingHeightUnits(
  DEFAULT_BODY_PROFILE,
  DEFAULT_HEAD_CONFIG
);

/** Explicit, consistent cm -> Three.js rig unit conversion factor (~0.01726 units/cm). */
export const CM_TO_RIG_UNITS = RIG_REFERENCE_HEIGHT_UNITS / DEFAULT_STANDARD_HEIGHT_CM;
export const RIG_UNITS_TO_CM = 1 / CM_TO_RIG_UNITS;

export function cmToRig(cm: number): number {
  return cm * CM_TO_RIG_UNITS;
}

export function rigToCm(units: number): number {
  return units * RIG_UNITS_TO_CM;
}

// ---------- Pre-allocated zero-GC scratch math objects ----------
const _eA = new THREE.Euler(0, 0, 0, 'XYZ');
const _eB = new THREE.Euler(0, 0, 0, 'XYZ');
const _eOut = new THREE.Euler(0, 0, 0, 'XYZ');
const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function slerpEulerTuple(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  w: number
): [number, number, number] {
  if (w <= 0.0001) return [ax, ay, az];
  if (w >= 0.9999) return [bx, by, bz];
  _eA.set(ax, ay, az, 'XYZ');
  _eB.set(bx, by, bz, 'XYZ');
  _qA.setFromEuler(_eA);
  _qB.setFromEuler(_eB);
  _qA.slerp(_qB, w);
  _eOut.setFromQuaternion(_qA, 'XYZ');
  return [_eOut.x, _eOut.y, _eOut.z];
}

/**
 * Scales a PoseParams relative to its neutral rest pose (preserving body profile restArmZ).
 */
export function scalePoseIntensity(
  pose: PoseParams,
  intensity: number,
  restArmZ: number
): PoseParams {
  const k = clamp(Number.isFinite(intensity) ? intensity : 1, 0, 1.5);
  if (Math.abs(k - 1) < 0.0001) return { ...pose };
  const s = (v: number | undefined) => (v === undefined ? undefined : v * k);
  const sArmZ = (v: number | undefined) =>
    v === undefined ? undefined : restArmZ + (v - restArmZ) * k;
  return {
    x: s(pose.x),
    y: s(pose.y),
    z: s(pose.z),
    hipsY: pose.hipsY,
    hipsRx: s(pose.hipsRx),
    hipsRy: s(pose.hipsRy),
    hipsRz: s(pose.hipsRz),
    tx: s(pose.tx),
    ty: s(pose.ty),
    tz: s(pose.tz),
    hx: s(pose.hx),
    hy: s(pose.hy),
    hz: s(pose.hz),
    aLx: s(pose.aLx),
    aLy: s(pose.aLy),
    aLz: sArmZ(pose.aLz),
    eLx: s(pose.eLx),
    eLy: s(pose.eLy),
    eLz: s(pose.eLz),
    hLx: s(pose.hLx),
    hLy: s(pose.hLy),
    hLz: s(pose.hLz),
    aRx: s(pose.aRx),
    aRy: s(pose.aRy),
    aRz: sArmZ(pose.aRz),
    eRx: s(pose.eRx),
    eRy: s(pose.eRy),
    eRz: s(pose.eRz),
    hRx: s(pose.hRx),
    hRy: s(pose.hRy),
    hRz: s(pose.hRz),
    lL: s(pose.lL),
    lLy: s(pose.lLy),
    lLz: s(pose.lLz),
    kL: s(pose.kL),
    fLx: s(pose.fLx),
    lR: s(pose.lR),
    lRy: s(pose.lRy),
    lRz: s(pose.lRz),
    kR: s(pose.kR),
    fRx: s(pose.fRx),
    braidLx: s(pose.braidLx),
    braidLz: pose.braidLz === undefined ? undefined : 0.02 + (pose.braidLz - 0.02) * k,
    braidRx: s(pose.braidRx),
    braidRz: pose.braidRz === undefined ? undefined : 0.02 + (pose.braidRz - 0.02) * k,
    skirtSway: s(pose.skirtSway),
  };
}

/**
 * Blends `overlay` onto `base` using quaternion slerp on all rotational R15 joints
 * (preventing gimbal flip & linear angle distortion) with per-region joint mask weights.
 */
export function blendPosesQuaternion(
  base: PoseParams,
  overlay: PoseParams,
  weight: number,
  mask: MotionJointMask = FULL_BODY_MASK,
  restArmZ = 0.075
): PoseParams {
  const w = clamp01(weight);
  if (w <= 0.0001) return { ...base };

  const out: PoseParams = { ...base };
  const wHips = clamp01(w * mask.hips);
  const wTorso = clamp01(w * mask.torso);
  const wHead = clamp01(w * mask.head);
  const wLA = clamp01(w * mask.leftArm);
  const wRA = clamp01(w * mask.rightArm);
  const wLL = clamp01(w * mask.leftLeg);
  const wRL = clamp01(w * mask.rightLeg);

  if (wHips > 0) {
    out.x = lerp(base.x ?? 0, overlay.x ?? 0, wHips);
    out.y = lerp(base.y ?? 0, overlay.y ?? 0, wHips);
    out.z = lerp(base.z ?? 0, overlay.z ?? 0, wHips);
    const [hrx, hry, hrz] = slerpEulerTuple(
      base.hipsRx ?? 0,
      base.hipsRy ?? 0,
      base.hipsRz ?? 0,
      overlay.hipsRx ?? 0,
      overlay.hipsRy ?? 0,
      overlay.hipsRz ?? 0,
      wHips
    );
    out.hipsRx = hrx;
    out.hipsRy = hry;
    out.hipsRz = hrz;
    out.skirtSway = lerp(base.skirtSway ?? 0, overlay.skirtSway ?? 0, wHips);
  }

  if (wTorso > 0) {
    const [tx, ty, tz] = slerpEulerTuple(
      base.tx ?? 0,
      base.ty ?? 0,
      base.tz ?? 0,
      overlay.tx ?? 0,
      overlay.ty ?? 0,
      overlay.tz ?? 0,
      wTorso
    );
    out.tx = tx;
    out.ty = ty;
    out.tz = tz;
  }

  if (wHead > 0) {
    const [hx, hy, hz] = slerpEulerTuple(
      base.hx ?? 0,
      base.hy ?? 0,
      base.hz ?? 0,
      overlay.hx ?? 0,
      overlay.hy ?? 0,
      overlay.hz ?? 0,
      wHead
    );
    out.hx = hx;
    out.hy = hy;
    out.hz = hz;
  }

  if (wLA > 0) {
    const [ax, ay, az] = slerpEulerTuple(
      base.aLx ?? 0,
      base.aLy ?? 0,
      base.aLz ?? restArmZ,
      overlay.aLx ?? 0,
      overlay.aLy ?? 0,
      overlay.aLz ?? restArmZ,
      wLA
    );
    out.aLx = ax;
    out.aLy = ay;
    out.aLz = az;
    const [ex, ey, ez] = slerpEulerTuple(
      base.eLx ?? 0,
      base.eLy ?? 0,
      base.eLz ?? 0,
      overlay.eLx ?? 0,
      overlay.eLy ?? 0,
      overlay.eLz ?? 0,
      wLA
    );
    out.eLx = ex;
    out.eLy = ey;
    out.eLz = ez;
    const [hax, hay, haz] = slerpEulerTuple(
      base.hLx ?? 0,
      base.hLy ?? 0,
      base.hLz ?? 0,
      overlay.hLx ?? 0,
      overlay.hLy ?? 0,
      overlay.hLz ?? 0,
      wLA
    );
    out.hLx = hax;
    out.hLy = hay;
    out.hLz = haz;
  }

  if (wRA > 0) {
    const [ax, ay, az] = slerpEulerTuple(
      base.aRx ?? 0,
      base.aRy ?? 0,
      base.aRz ?? restArmZ,
      overlay.aRx ?? 0,
      overlay.aRy ?? 0,
      overlay.aRz ?? restArmZ,
      wRA
    );
    out.aRx = ax;
    out.aRy = ay;
    out.aRz = az;
    const [ex, ey, ez] = slerpEulerTuple(
      base.eRx ?? 0,
      base.eRy ?? 0,
      base.eRz ?? 0,
      overlay.eRx ?? 0,
      overlay.eRy ?? 0,
      overlay.eRz ?? 0,
      wRA
    );
    out.eRx = ex;
    out.eRy = ey;
    out.eRz = ez;
    const [hax, hay, haz] = slerpEulerTuple(
      base.hRx ?? 0,
      base.hRy ?? 0,
      base.hRz ?? 0,
      overlay.hRx ?? 0,
      overlay.hRy ?? 0,
      overlay.hRz ?? 0,
      wRA
    );
    out.hRx = hax;
    out.hRy = hay;
    out.hRz = haz;
  }

  if (wLL > 0) {
    const [lx, ly, lz] = slerpEulerTuple(
      base.lL ?? 0,
      base.lLy ?? 0,
      base.lLz ?? 0,
      overlay.lL ?? 0,
      overlay.lLy ?? 0,
      overlay.lLz ?? 0,
      wLL
    );
    out.lL = lx;
    out.lLy = ly;
    out.lLz = lz;
    out.kL = lerp(base.kL ?? 0, overlay.kL ?? 0, wLL);
    out.fLx = lerp(base.fLx ?? 0, overlay.fLx ?? 0, wLL);
  }

  if (wRL > 0) {
    const [lx, ly, lz] = slerpEulerTuple(
      base.lR ?? 0,
      base.lRy ?? 0,
      base.lRz ?? 0,
      overlay.lR ?? 0,
      overlay.lRy ?? 0,
      overlay.lRz ?? 0,
      wRL
    );
    out.lR = lx;
    out.lRy = ly;
    out.lRz = lz;
    out.kR = lerp(base.kR ?? 0, overlay.kR ?? 0, wRL);
    out.fRx = lerp(base.fRx ?? 0, overlay.fRx ?? 0, wRL);
  }

  return out;
}

/**
 * Enforces anatomically safe R15 joint limits across all 9 body types without
 * altering body proportions or clipping away valid expressive ranges.
 */
export function clampPoseJointLimits(pose: PoseParams): PoseParams {
  const c = (v: number | undefined, lo: number, hi: number) =>
    v === undefined || !Number.isFinite(v) ? undefined : clamp(v, lo, hi);
  return {
    ...pose,
    x: c(pose.x, -0.6, 0.6),
    y: c(pose.y, -1.0, 1.3),
    z: c(pose.z, -0.8, 0.8),
    hipsRx: c(pose.hipsRx, -1.62, 1.2),
    hipsRy: c(pose.hipsRy, -0.85, 0.85),
    hipsRz: c(pose.hipsRz, -0.45, 0.45),
    tx: c(pose.tx, -0.65, 1.15),
    ty: c(pose.ty, -0.78, 0.78),
    tz: c(pose.tz, -0.48, 0.48),
    hx: c(pose.hx, -0.65, 0.78),
    hy: c(pose.hy, -1.05, 1.05),
    hz: c(pose.hz, -0.58, 0.58),
    aLx: c(pose.aLx, -2.95, 1.35),
    aLy: c(pose.aLy, -1.1, 1.1),
    aLz: c(pose.aLz, -0.72, 2.2),
    eLx: c(pose.eLx, -2.25, 0.02),
    eLy: c(pose.eLy, -1.05, 1.05),
    eLz: c(pose.eLz, -0.85, 0.95),
    hLx: c(pose.hLx, -1.1, 1.1),
    hLy: c(pose.hLy, -0.85, 0.85),
    hLz: c(pose.hLz, -0.75, 0.75),
    aRx: c(pose.aRx, -2.95, 1.35),
    aRy: c(pose.aRy, -1.1, 1.1),
    aRz: c(pose.aRz, -0.72, 2.2),
    eRx: c(pose.eRx, -2.25, 0.02),
    eRy: c(pose.eRy, -1.05, 1.05),
    eRz: c(pose.eRz, -0.85, 0.95),
    hRx: c(pose.hRx, -1.1, 1.1),
    hRy: c(pose.hRy, -0.85, 0.85),
    hRz: c(pose.hRz, -0.75, 0.75),
    lL: c(pose.lL, -1.82, 1.25),
    lLy: c(pose.lLy, -0.45, 0.55),
    lLz: c(pose.lLz, -0.22, 0.68),
    kL: c(pose.kL, 0.0, 2.05),
    fLx: c(pose.fLx, -0.72, 0.78),
    lR: c(pose.lR, -1.82, 1.25),
    lRy: c(pose.lRy, -0.45, 0.55),
    lRz: c(pose.lRz, -0.22, 0.68),
    kR: c(pose.kR, 0.0, 2.05),
    fRx: c(pose.fRx, -0.72, 0.78),
  };
}

/**
 * Basic kinematic floor-grounding guard (prevents visible foot sink below y=0 on grounded poses
 * and keeps crouch/bend planted cleanly without claiming full P2.3 IK).
 */
function applyBasicFloorGrounding(
  pose: PoseParams,
  hipsBaseY: number,
  groundingMode: MotionCatalogItem['groundingMode']
): PoseParams {
  if (groundingMode === 'reclined') {
    // Keep torso/back above floor when supine (half torso depth ~0.26)
    const minHipsY = 0.28 - hipsBaseY;
    if ((pose.y ?? 0) < minHipsY) {
      return { ...pose, y: minHipsY };
    }
    return pose;
  }

  const hipsY = hipsBaseY + (pose.y ?? 0);
  const thighLen = 0.57;
  const shinLen = 0.43;
  const footSole = 0.1595;

  const legBottomY = (hipPitch: number, kneeBend: number) => {
    const hipTotal = (pose.hipsRx ?? 0) + hipPitch;
    const kneeTotal = hipTotal + kneeBend;
    return hipsY - thighLen * Math.cos(hipTotal) - shinLen * Math.cos(kneeTotal) - footSole;
  };

  const minFoot = Math.min(
    legBottomY(pose.lL ?? 0, pose.kL ?? 0),
    legBottomY(pose.lR ?? 0, pose.kR ?? 0)
  );

  if (minFoot < -0.004) {
    // Lift hips just enough so the lowest foot rests flush on y = 0
    return { ...pose, y: (pose.y ?? 0) - minFoot };
  }
  return pose;
}

// ---------- Expression helpers ----------
const EXPRESSION_KEY_SET = new Set<string>(EXPRESSION_PRESETS.map((e) => e.key));

export function normalizeExpressionKey(raw: unknown): ExpressionKey {
  if (typeof raw === 'string' && EXPRESSION_KEY_SET.has(raw.trim())) {
    return raw.trim() as ExpressionKey;
  }
  return 'netral';
}

/** Normalizes expression intensity (0..100% or legacy 0..1 float) into 0..1. */
export function normalizeExpressionIntensity01(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 1;
  if (raw <= 0) return 0;
  if (raw <= 1) return raw;
  return clamp01(raw / 100);
}

// ---------- Single-character preview evaluator (Karakter 40-Motion Panel) ----------
export interface MotionPreviewConfig {
  motionId: MotionId;
  playing: boolean;
  speed: number;
  intensity: number;
  loop: boolean;
  durationSec: number;
  blendSec: number;
}

export function createDefaultMotionPreview(motionId: MotionId): MotionPreviewConfig {
  const def = MOTION_LIBRARY_BY_ID.get(motionId)!;
  return {
    motionId,
    playing: true,
    speed: def.defaultParams.speed,
    intensity: def.defaultParams.intensity,
    loop: def.defaultLoop,
    durationSec: def.defaultDurationSec,
    blendSec: def.defaultParams.blendInSec,
  };
}

export function evaluateMotionPreviewPose(
  config: MotionPreviewConfig,
  elapsedSec: number,
  bodyProfile: BodyProfileId = DEFAULT_BODY_PROFILE
): { pose: PoseParams; normalizedTime: number; activeMarkers: string[]; finished: boolean } {
  const def = MOTION_LIBRARY_BY_ID.get(config.motionId);
  if (!def) return { pose: {}, normalizedTime: 0, activeMarkers: [], finished: false };

  const spec = BODY_PROFILE_SPECS[sanitizeBodyProfile(bodyProfile)];
  const safeSpeed = clamp(config.speed, 0.1, 3.0);
  const safeDur = Math.max(0.25, config.durationSec || def.defaultDurationSec);
  const scaled = Math.max(0, elapsedSec * safeSpeed);
  const finished = !config.loop && scaled >= safeDur;
  const localTime = config.loop ? scaled % safeDur : Math.min(scaled, safeDur);
  const cycleTime = config.loop
    ? scaled
    : Math.min(scaled, safeDur);
  const u = config.loop
    ? clamp01((scaled % def.defaultDurationSec) / def.defaultDurationSec)
    : clamp01(localTime / safeDur);

  // Subtle idle base beneath upper-body/head-only preview motions so legs don't freeze rigidly
  const basePose: PoseParams =
    def.defaultLayer === 'base' ? {} : evaluateRawMotionPose('idle', {
      localTimeSec: localTime,
      u: (localTime / 3.14) % 1,
      cycleTimeSec: elapsedSec,
      cueDurationSec: safeDur,
      baseDurationSec: 3.14,
    });

  const raw = evaluateRawMotionPose(config.motionId, {
    localTimeSec: localTime,
    u,
    cycleTimeSec: cycleTime,
    cueDurationSec: safeDur,
    baseDurationSec: def.defaultDurationSec,
  });

  const scaledPose = scalePoseIntensity(raw, config.intensity, spec.restArmZ);
  const blend = clamp(config.blendSec, 0, Math.min(0.6, safeDur * 0.4));
  let env = 1;
  if (blend > 0.001) {
    if (elapsedSec * safeSpeed < blend) {
      env = smooth01((elapsedSec * safeSpeed) / blend);
    } else if (!config.loop && localTime > safeDur - blend && !isHoldingPose(config.motionId)) {
      env = smooth01((safeDur - localTime) / blend);
    }
  }

  let blended = blendPosesQuaternion(
    basePose,
    scaledPose,
    env,
    def.defaultLayer === 'base' ? FULL_BODY_MASK : def.jointMask,
    spec.restArmZ
  );
  blended = clampPoseJointLimits(blended);
  blended = applyBasicFloorGrounding(blended, spec.hipsY, def.groundingMode);

  const activeMarkers = def.eventMarkers
    .filter((m) => Math.abs(m.normalizedTime - u) <= 0.065)
    .map((m) => m.name);

  return { pose: blended, normalizedTime: u, activeMarkers, finished };
}

function isHoldingPose(id: MotionId): boolean {
  return id === 'sit' || id === 'crouch' || id === 'lie_down' || id === 'cross_arms' || id === 'stand_up' || id === 'wake_up';
}

// ---------- Deterministic Multi-Character Production Frame Evaluator ----------
export interface FlattenedProductionShot {
  index: number;
  sceneId: string;
  sceneTitle: string;
  sceneOrder: number;
  locationId?: string;
  world3DRef?: string;
  shot: StoryboardShotSkeleton;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface ResolvedActorPlacement {
  actorId: string;
  castId: string;
  positionCm: { x: number; y: number; z: number };
  yawDeg: number;
  visible: boolean;
  visibleFromSec: number;
  visibleToSec: number;
  initialPose?: string;
  motionId?: string;
  rootMode: MotionRootMode;
  expression?: string;
  expressionIntensity?: number;
  lookAtActorId?: string | null;
  lookAtTargetCm?: { x: number; y: number; z: number } | null;
  carriedPropRef?: string | null;
  preserveContinuity: boolean;
  pathWaypointsCm?: ShotCastPlacement3D['pathWaypointsCm'];
  targetPropInstanceId?: string | null;
  targetAnchorId?: string | null;
}

export interface NormalizedMotionCue {
  cueId: string;
  actorId: string;
  motionId: MotionId | null;
  rawMotionId: string;
  startSec: number; // absolute episode seconds
  endSec: number;   // absolute episode seconds
  speed: number;
  intensity: number;
  loop: boolean;
  blendInSec: number;
  blendOutSec: number;
  rootMode: MotionRootMode;
  layer: MotionLayerKind;
  targetRef: MotionCueItem['targetRef'];
  order: number;
  isSyntheticPlacementDefault: boolean;
}

interface NormalizedExpressionCue {
  cueId: string;
  actorId: string;
  expressionId: ExpressionKey;
  intensity: number; // 0..1
  startSec: number;  // absolute episode seconds
  endSec: number;    // absolute episode seconds
  blendInSec: number;
  blendOutSec: number;
  lookAtActorId: string | null;
  lookAtTargetCm: { x: number; y: number; z: number } | null;
  gaze: { x: number; y: number } | null;
  headYawDeg: number | null;
  headPitchDeg: number | null;
  order: number;
}

export interface EvaluatedActorFrame {
  actorId: string;
  castMemberId: string;
  sourceCharacterId: string | null;
  name: string;
  role: string;
  kind: 'library' | 'npc';
  member: EpisodeCastMember;
  visible: boolean;
  positionCm: { x: number; y: number; z: number };
  rigPosition: [number, number, number];
  yawDeg: number;
  yawRad: number;
  pose: PoseParams;
  expressionId: ExpressionKey;
  expressionIntensity: number;
  gaze: { x: number; y: number };
  activeMotionIds: MotionId[];
  invalidMotionIds: string[];
  activeMarkers: string[];
  carriedPropRef: string | null;
  validationStatus: EpisodeCastMember['validationStatus'];
  validationMessage: string | null;
  continuityApplied: boolean;
  groundingMode?: MotionCatalogItem['groundingMode'];
}

export interface EvaluatedProductionFrame {
  timeSec: number;
  totalDurationSec: number;
  activeShot: FlattenedProductionShot | null;
  shotCount: number;
  isEmptyShot: boolean;
  actors: EvaluatedActorFrame[];
  continuity: Record<string, ActorContinuitySnapshot>;
  cameraSpec: ShotCameraSpec3D | null;
  invalidMotionIds: string[];
}

export function flattenEpisodeShots(
  scenes: KiboverseEpisodeRecord['scenes'] | StoryboardDraftState['scenes']
): FlattenedProductionShot[] {
  const out: FlattenedProductionShot[] = [];
  let cursor = 0;
  let index = 1;
  const sorted = [...scenes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const sc of sorted) {
    for (const sh of sc.shots) {
      const durationSec = Math.max(0.1, Number.isFinite(sh.durationSec) && sh.durationSec > 0 ? sh.durationSec : 0.5);
      const startSec = typeof sh.startSec === 'number' && Number.isFinite(sh.startSec) ? sh.startSec : cursor;
      const endSec = typeof sh.endSec === 'number' && Number.isFinite(sh.endSec) && sh.endSec > startSec
        ? sh.endSec
        : Number((startSec + durationSec).toFixed(3));
      cursor = endSec;
      out.push({
        index: index++,
        sceneId: sc.id,
        sceneTitle: sc.title,
        sceneOrder: sc.order ?? 1,
        locationId: sc.locationId,
        world3DRef: sc.world3DRef,
        shot: sh,
        startSec,
        endSec,
        durationSec: endSec - startSec,
      });
    }
  }
  return out;
}

/** Deterministic spread in cm when a shot lists castRefs without explicit castPlacements. */
export function computeDefaultSpreadCm(slotIndex: number, totalCount: number): { x: number; y: number; z: number } {
  if (totalCount <= 1) return { x: 0, y: 0, z: 0 };
  const spacingCm = totalCount === 2 ? 155 : totalCount === 3 ? 130 : 112;
  const centerOffset = (totalCount - 1) * 0.5;
  const x = Math.round((slotIndex - centerOffset) * spacingCm);
  const z = totalCount >= 3 && slotIndex === Math.floor(totalCount / 2) ? -45 : 0;
  return { x, y: 0, z };
}

export function resolveShotPlacements(
  flatShot: FlattenedProductionShot,
  continuityIn: Record<string, ActorContinuitySnapshot>,
  isContiguousWithPrev: boolean
): ResolvedActorPlacement[] {
  const { shot, startSec, endSec } = flatShot;
  const rawPlacements = Array.isArray(shot.castPlacements) ? shot.castPlacements : [];
  const castRefs = Array.isArray(shot.castRefs) ? shot.castRefs : [];

  const result: ResolvedActorPlacement[] = [];
  const seenActorIds = new Set<string>();
  const usedCastIdsFromPlacements = new Set<string>();

  const totalApprox = Math.max(
    rawPlacements.length,
    new Set([...castRefs, ...rawPlacements.map((p) => p.castId)]).size
  );

  rawPlacements.forEach((pl, idx) => {
    if (!pl || !pl.castId) return;
    let actorId = (pl.actorId?.trim() || pl.castId).trim();
    if (seenActorIds.has(actorId)) {
      let suffix = 2;
      while (seenActorIds.has(`${actorId}_${suffix}`)) suffix += 1;
      actorId = `${actorId}_${suffix}`;
    }
    seenActorIds.add(actorId);
    usedCastIdsFromPlacements.add(pl.castId);

    const prev = isContiguousWithPrev ? continuityIn[actorId] : undefined;
    const preserveContinuity = pl.preserveContinuity === true || (!pl.positionCm && Boolean(prev));
    const hasExplicitPos =
      pl.positionCm &&
      (Number.isFinite(pl.positionCm.x) ||
        Number.isFinite(pl.positionCm.y) ||
        Number.isFinite(pl.positionCm.z));
    const pos = hasExplicitPos
      ? {
          x: Number.isFinite(pl.positionCm!.x) ? pl.positionCm!.x : 0,
          y: Number.isFinite(pl.positionCm!.y) ? pl.positionCm!.y : 0,
          z: Number.isFinite(pl.positionCm!.z) ? pl.positionCm!.z : 0,
        }
      : prev
      ? { ...prev.positionCm }
      : computeDefaultSpreadCm(idx, totalApprox);

    const explicitYaw =
      typeof pl.yawDeg === 'number' && Number.isFinite(pl.yawDeg)
        ? pl.yawDeg
        : typeof pl.facingDeg === 'number' && Number.isFinite(pl.facingDeg)
        ? pl.facingDeg
        : undefined;
    const yawDeg = explicitYaw !== undefined ? explicitYaw : prev ? prev.yawDeg : 0;

    const visFrom =
      typeof pl.visibleFromSec === 'number' && Number.isFinite(pl.visibleFromSec)
        ? startSec + Math.max(0, pl.visibleFromSec)
        : startSec;
    const visTo =
      typeof pl.visibleToSec === 'number' && Number.isFinite(pl.visibleToSec)
        ? startSec + Math.max(0, pl.visibleToSec)
        : endSec;

    result.push({
      actorId,
      castId: pl.castId,
      positionCm: pos,
      yawDeg,
      visible: pl.visible !== false,
      visibleFromSec: Math.min(visFrom, visTo),
      visibleToSec: Math.max(visFrom, visTo),
      initialPose: pl.initialPose ?? pl.pose,
      motionId: pl.motionId,
      rootMode: pl.rootMode === 'root_motion' ? 'root_motion' : 'in_place',
      expression: pl.expression ?? (prev?.expressionId as string | undefined),
      expressionIntensity: pl.expressionIntensity ?? prev?.expressionIntensity,
      lookAtActorId: pl.lookAtActorId ?? null,
      lookAtTargetCm: pl.lookAtTargetCm ?? null,
      carriedPropRef: pl.carriedPropRef ?? prev?.carriedPropRef ?? null,
      preserveContinuity,
      pathWaypointsCm: pl.pathWaypointsCm,
      targetPropInstanceId: pl.targetPropInstanceId ?? null,
      targetAnchorId: pl.targetAnchorId ?? null,
    });
  });

  // Ensure any castRef without an explicit castPlacement still gets a valid actor instance
  let fallbackIdx = result.length;
  for (const cid of castRefs) {
    if (usedCastIdsFromPlacements.has(cid)) continue;
    let actorId = cid;
    if (seenActorIds.has(actorId)) continue;
    seenActorIds.add(actorId);
    const prev = isContiguousWithPrev ? continuityIn[actorId] : undefined;
    result.push({
      actorId,
      castId: cid,
      positionCm: prev ? { ...prev.positionCm } : computeDefaultSpreadCm(fallbackIdx, totalApprox),
      yawDeg: prev ? prev.yawDeg : 0,
      visible: prev ? prev.visible : true,
      visibleFromSec: startSec,
      visibleToSec: endSec,
      rootMode: 'in_place',
      expression: prev?.expressionId as string | undefined,
      expressionIntensity: prev?.expressionIntensity,
      carriedPropRef: prev?.carriedPropRef ?? null,
      preserveContinuity: Boolean(prev),
    });
    fallbackIdx += 1;
  }

  return result;
}

function toAbsoluteCueRange(
  startSec: number,
  endSec: number,
  timeBase: 'shot' | 'episode' | undefined,
  shot: FlattenedProductionShot | null
): { start: number; end: number } {
  const s = Number.isFinite(startSec) ? Math.max(0, startSec) : 0;
  const e = Number.isFinite(endSec) ? Math.max(s + 0.05, endSec) : s + 1;
  if (!shot || timeBase === 'episode') {
    return { start: s, end: e };
  }
  return {
    start: Number((shot.startSec + s).toFixed(4)),
    end: Number((shot.startSec + e).toFixed(4)),
  };
}

export function collectAllNormalizedMotionCues(
  episode: Pick<KiboverseEpisodeRecord, 'motionCues'>,
  flatShots: FlattenedProductionShot[]
): NormalizedMotionCue[] {
  const out: NormalizedMotionCue[] = [];
  let order = 0;

  const pushCue = (raw: MotionCueItem, shot: FlattenedProductionShot | null) => {
    if (!raw || !raw.actorId || !raw.motionId) return;
    const resolved = resolveMotionId(raw.motionId, true);
    const def = resolved ? MOTION_LIBRARY_BY_ID.get(resolved) : undefined;
    const baseDur = def?.defaultDurationSec ?? 1.5;
    const range = toAbsoluteCueRange(
      raw.startSec,
      Number.isFinite(raw.endSec) ? raw.endSec : raw.startSec + baseDur,
      raw.timeBase ?? (shot ? 'shot' : 'episode'),
      shot
    );
    const dur = Math.max(0.05, range.end - range.start);
    const rawIn = typeof raw.blendInSec === 'number' && Number.isFinite(raw.blendInSec)
      ? Math.max(0, raw.blendInSec)
      : def?.defaultParams.blendInSec ?? 0.16;
    const rawOut = typeof raw.blendOutSec === 'number' && Number.isFinite(raw.blendOutSec)
      ? Math.max(0, raw.blendOutSec)
      : def?.defaultParams.blendOutSec ?? 0.16;
    // Scale down blend when cue is very short so important action peak is never clipped
    const sum = rawIn + rawOut;
    const scale = sum > dur * 0.72 && sum > 0 ? (dur * 0.72) / sum : 1;

    out.push({
      cueId: raw.cueId || `mc_${order + 1}`,
      actorId: raw.actorId.trim(),
      motionId: resolved,
      rawMotionId: raw.motionId.trim(),
      startSec: range.start,
      endSec: range.end,
      speed: clamp(typeof raw.speed === 'number' && Number.isFinite(raw.speed) ? raw.speed : 1, 0.1, 3.0),
      intensity: clamp(typeof raw.intensity === 'number' && Number.isFinite(raw.intensity) ? raw.intensity : 1, 0, 1.5),
      loop: typeof raw.loop === 'boolean' ? raw.loop : def?.defaultLoop ?? true,
      blendInSec: rawIn * scale,
      blendOutSec: rawOut * scale,
      rootMode:
        raw.rootMode === 'root_motion'
          ? 'root_motion'
          : raw.rootMode === 'in_place'
          ? 'in_place'
          : def?.defaultRootMode ?? 'in_place',
      layer: raw.layer ?? def?.defaultLayer ?? 'base',
      targetRef: raw.targetRef ?? null,
      order: order++,
      isSyntheticPlacementDefault: false,
    });
  };

  for (const cue of episode.motionCues ?? []) {
    pushCue(cue, null);
  }
  for (const fs of flatShots) {
    for (const cue of fs.shot.motionCues ?? []) {
      pushCue(cue, fs);
    }
  }
  return out;
}

function collectAllNormalizedExpressionCues(
  episode: Pick<KiboverseEpisodeRecord, 'expressionCues'>,
  flatShots: FlattenedProductionShot[]
): NormalizedExpressionCue[] {
  const out: NormalizedExpressionCue[] = [];
  let order = 0;

  const pushCue = (raw: ExpressionCueItem, shot: FlattenedProductionShot | null) => {
    if (!raw || !raw.actorId) return;
    const range = toAbsoluteCueRange(
      raw.startSec,
      Number.isFinite(raw.endSec) ? raw.endSec : raw.startSec + 1.5,
      raw.timeBase ?? (shot ? 'shot' : 'episode'),
      shot
    );
    const dur = Math.max(0.05, range.end - range.start);
    const rawIn = typeof raw.blendInSec === 'number' && Number.isFinite(raw.blendInSec)
      ? Math.max(0, raw.blendInSec)
      : 0.15;
    const rawOut = typeof raw.blendOutSec === 'number' && Number.isFinite(raw.blendOutSec)
      ? Math.max(0, raw.blendOutSec)
      : 0.15;
    const sum = rawIn + rawOut;
    const scale = sum > dur * 0.72 && sum > 0 ? (dur * 0.72) / sum : 1;

    out.push({
      cueId: raw.cueId || `ec_${order + 1}`,
      actorId: raw.actorId.trim(),
      expressionId: normalizeExpressionKey(raw.expressionId),
      intensity: normalizeExpressionIntensity01(raw.intensity),
      startSec: range.start,
      endSec: range.end,
      blendInSec: rawIn * scale,
      blendOutSec: rawOut * scale,
      lookAtActorId: raw.lookAtActorId ?? null,
      lookAtTargetCm: raw.lookAtTargetCm ?? null,
      gaze: raw.gaze ?? null,
      headYawDeg: typeof raw.headYawDeg === 'number' && Number.isFinite(raw.headYawDeg) ? raw.headYawDeg : null,
      headPitchDeg: typeof raw.headPitchDeg === 'number' && Number.isFinite(raw.headPitchDeg) ? raw.headPitchDeg : null,
      order: order++,
    });
  };

  for (const cue of episode.expressionCues ?? []) {
    pushCue(cue, null);
  }
  for (const fs of flatShots) {
    for (const cue of fs.shot.expressionCues ?? []) {
      pushCue(cue, fs);
    }
  }
  return out;
}

export function cueEnvelopeWeight(t: number, start: number, end: number, blendIn: number, blendOut: number): number {
  if (t < start || t > end) return 0;
  let w = 1;
  if (blendIn > 0.0005 && t < start + blendIn) {
    w = Math.min(w, smooth01((t - start) / blendIn));
  }
  if (blendOut > 0.0005 && t > end - blendOut) {
    w = Math.min(w, smooth01((end - t) / blendOut));
  }
  return clamp01(w);
}

/** Computes calibrated deterministic root-motion local Z displacement (cm) accumulated up to timeSec. */
function computeRootDisplacementCm(
  actorCues: NormalizedMotionCue[],
  yawDeg: number,
  windowStartSec: number,
  evalTimeSec: number
): { dxCm: number; dzCm: number } {
  let localZCm = 0;
  for (const cue of actorCues) {
    if (cue.rootMode !== 'root_motion' || !cue.motionId) continue;
    const def = MOTION_LIBRARY_BY_ID.get(cue.motionId);
    if (!def) continue;
    const segStart = Math.max(cue.startSec, windowStartSec);
    const segEnd = Math.min(cue.endSec, evalTimeSec);
    if (segEnd <= segStart) continue;
    const dt = segEnd - segStart;
    if (def.rootSpeedCmPerSec !== 0) {
      localZCm += def.rootSpeedCmPerSec * cue.speed * dt;
    } else if (def.oneShotRootZCm) {
      const cueDur = Math.max(0.05, cue.endSec - cue.startSec);
      const p0 = clamp01((segStart - cue.startSec) / cueDur);
      const p1 = clamp01((segEnd - cue.startSec) / cueDur);
      localZCm += def.oneShotRootZCm * (p1 - p0);
    }
  }
  if (Math.abs(localZCm) < 0.001) return { dxCm: 0, dzCm: 0 };
  const rad = THREE.MathUtils.degToRad(yawDeg);
  return {
    dxCm: Math.sin(rad) * localZCm,
    dzCm: Math.cos(rad) * localZCm,
  };
}

export function computeLocalLookAngles(
  actorPosCm: { x: number; y: number; z: number },
  actorYawDeg: number,
  actorEyeHeightCm: number,
  targetCm: { x: number; y: number; z: number }
): { yawRad: number; pitchRad: number } {
  const dx = targetCm.x - actorPosCm.x;
  const dz = targetCm.z - actorPosCm.z;
  const dy = targetCm.y - (actorPosCm.y + actorEyeHeightCm);
  const horiz = Math.hypot(dx, dz);
  if (horiz < 1) return { yawRad: 0, pitchRad: 0 };
  const worldYaw = Math.atan2(dx, dz);
  const actorYaw = THREE.MathUtils.degToRad(actorYawDeg);
  let relYaw = worldYaw - actorYaw;
  while (relYaw > Math.PI) relYaw -= Math.PI * 2;
  while (relYaw < -Math.PI) relYaw += Math.PI * 2;
  const relPitch = -Math.atan2(dy, horiz); // positive hx pitches head down in lumi.ts
  return {
    yawRad: clamp(relYaw, -Math.PI * 0.34, Math.PI * 0.34),
    pitchRad: clamp(relPitch, -0.45, 0.48),
  };
}

/**
 * Pure, deterministic single-clock frame evaluator for the entire multi-character scene.
 * Calling evaluateProductionFrame(episode, t) twice—after seek, replay, or reload—always
 * returns the exact same positions, orientations, poses, expressions, and visibility.
 */
export function evaluateProductionFrame(
  episode: Pick<
    KiboverseEpisodeRecord,
    'cast' | 'scenes' | 'durationSec' | 'motionCues' | 'expressionCues'
  > | null,
  rawTimeSec: number
): EvaluatedProductionFrame {
  if (!episode) {
    return {
      timeSec: 0,
      totalDurationSec: 0,
      activeShot: null,
      shotCount: 0,
      isEmptyShot: true,
      actors: [],
      continuity: {},
      cameraSpec: null,
      invalidMotionIds: [],
    };
  }

  const flatShots = flattenEpisodeShots(episode.scenes);
  const lastShotEnd = flatShots.length > 0 ? flatShots[flatShots.length - 1].endSec : 0;
  const totalDurationSec = Math.max(episode.durationSec || 0, lastShotEnd);
  const timeSec = clamp(Number.isFinite(rawTimeSec) ? rawTimeSec : 0, 0, Math.max(0, totalDurationSec));

  if (flatShots.length === 0) {
    return {
      timeSec,
      totalDurationSec,
      activeShot: null,
      shotCount: 0,
      isEmptyShot: true,
      actors: [],
      continuity: {},
      cameraSpec: null,
      invalidMotionIds: [],
    };
  }

  // Pick active shot deterministically (inclusive end on the final shot)
  let activeShotIdx = flatShots.findIndex((fs, i) =>
    i === flatShots.length - 1
      ? timeSec >= fs.startSec && timeSec <= fs.endSec + 0.0005
      : timeSec >= fs.startSec && timeSec < fs.endSec
  );
  if (activeShotIdx === -1) {
    activeShotIdx = timeSec >= lastShotEnd ? flatShots.length - 1 : 0;
  }

  const castById = new Map(episode.cast.map((c) => [c.castId, c]));
  const allMotionCues = collectAllNormalizedMotionCues(episode, flatShots);
  const allExprCues = collectAllNormalizedExpressionCues(episode, flatShots);

  // Compute continuity deterministically across all preceding shots up to activeShotIdx
  const continuity: Record<string, ActorContinuitySnapshot> = {};
  let activePlacements: ResolvedActorPlacement[] = [];
  let prevShotEnd = 0;

  for (let i = 0; i <= activeShotIdx; i++) {
    const fs = flatShots[i];
    const isContiguous = i > 0 && Math.abs(fs.startSec - prevShotEnd) <= 0.05;
    const placements = resolveShotPlacements(fs, continuity, isContiguous);

    if (i < activeShotIdx) {
      // Advance continuity snapshot to end of shot i
      for (const pl of placements) {
        const actorCues = allMotionCues.filter((c) => c.actorId === pl.actorId);
        const hasExplicitBaseInPrev = actorCues.some(
          (c) => c.layer === 'base' && c.startSec < fs.endSec && c.endSec > fs.startSec
        );
        const effectivePrevRootCues = [...actorCues];
        if (!hasExplicitBaseInPrev && pl.motionId && pl.rootMode === 'root_motion') {
          const mid = resolveMotionId(pl.motionId, true);
          if (mid) {
            effectivePrevRootCues.push({
              cueId: `pl_${fs.shot.id}_${pl.actorId}`,
              actorId: pl.actorId,
              motionId: mid,
              rawMotionId: pl.motionId,
              startSec: fs.startSec,
              endSec: fs.endSec,
              speed: 1,
              intensity: 1,
              loop: true,
              blendInSec: 0,
              blendOutSec: 0,
              rootMode: 'root_motion',
              layer: 'base',
              targetRef: null,
              order: -1,
              isSyntheticPlacementDefault: true,
            });
          }
        }
        const disp = computeRootDisplacementCm(effectivePrevRootCues, pl.yawDeg, fs.startSec, fs.endSec);
        const lastBaseCue = [...actorCues]
          .filter((c) => c.startSec < fs.endSec && c.endSec >= fs.startSec && c.motionId)
          .sort((a, b) => b.endSec - a.endSec || b.order - a.order)[0];
        const lastExprCue = allExprCues
          .filter((c) => c.actorId === pl.actorId && c.startSec < fs.endSec && c.endSec >= fs.startSec)
          .sort((a, b) => b.endSec - a.endSec || b.order - a.order)[0];

        continuity[pl.actorId] = {
          actorId: pl.actorId,
          castMemberId: pl.castId,
          positionCm: {
            x: Number((pl.positionCm.x + disp.dxCm).toFixed(3)),
            y: Number(pl.positionCm.y.toFixed(3)),
            z: Number((pl.positionCm.z + disp.dzCm).toFixed(3)),
          },
          yawDeg: pl.yawDeg,
          visible: pl.visible && fs.endSec >= pl.visibleFromSec && fs.endSec <= pl.visibleToSec + 0.0005,
          carriedPropRef: pl.carriedPropRef ?? null,
          expressionId: lastExprCue ? lastExprCue.expressionId : pl.expression,
          expressionIntensity: lastExprCue ? lastExprCue.intensity * 100 : pl.expressionIntensity,
          lastMotionId: lastBaseCue?.motionId ?? pl.motionId ?? null,
          lastShotId: fs.shot.id,
        };
      }
      prevShotEnd = fs.endSec;
    } else {
      activePlacements = placements;
    }
  }

  const activeShot = flatShots[activeShotIdx];
  const isContiguousActive = activeShotIdx > 0 && Math.abs(activeShot.startSec - prevShotEnd) <= 0.05;

  // Pass 1: compute world positions for all actors in the active shot (for lookAtActorId resolution)
  const worldPosByActorId = new Map<string, { posCm: { x: number; y: number; z: number }; eyeYCm: number }>();
  const resolvedPosList: Array<{ pl: ResolvedActorPlacement; posCm: { x: number; y: number; z: number }; member: EpisodeCastMember }> = [];

  for (const pl of activePlacements) {
    const member = castById.get(pl.castId);
    if (!member) continue;
    const actorCues = allMotionCues.filter((c) => c.actorId === pl.actorId);
    // Include placement.motionId only when no explicit base cue overlaps this shot
    const hasExplicitBaseCueInShot = actorCues.some(
      (c) => c.layer === 'base' && c.startSec < activeShot.endSec && c.endSec > activeShot.startSec
    );
    const effectiveRootCues = [...actorCues];
    if (!hasExplicitBaseCueInShot && pl.motionId && pl.rootMode === 'root_motion') {
      const mid = resolveMotionId(pl.motionId, true);
      if (mid) {
        effectiveRootCues.push({
          cueId: `pl_${activeShot.shot.id}_${pl.actorId}`,
          actorId: pl.actorId,
          motionId: mid,
          rawMotionId: pl.motionId,
          startSec: activeShot.startSec,
          endSec: activeShot.endSec,
          speed: 1,
          intensity: 1,
          loop: true,
          blendInSec: 0,
          blendOutSec: 0,
          rootMode: 'root_motion',
          layer: 'base',
          targetRef: null,
          order: -1,
          isSyntheticPlacementDefault: true,
        });
      }
    }
    const disp = computeRootDisplacementCm(effectiveRootCues, pl.yawDeg, activeShot.startSec, timeSec);
    const posCm = {
      x: Number((pl.positionCm.x + disp.dxCm).toFixed(3)),
      y: Number(pl.positionCm.y.toFixed(3)),
      z: Number((pl.positionCm.z + disp.dzCm).toFixed(3)),
    };
    const heightCm = member.heightCm && member.heightCm > 0 ? member.heightCm : DEFAULT_STANDARD_HEIGHT_CM * member.snapshotConfig.bodyScale.y;
    worldPosByActorId.set(pl.actorId, { posCm, eyeYCm: heightCm * 0.86 });
    resolvedPosList.push({ pl, posCm, member });
  }

  // Pass 2: evaluate layered pose, expression, look-at, and markers for every actor instance
  const frameInvalidMotions = new Set<string>();
  const actors: EvaluatedActorFrame[] = [];

  for (const { pl, posCm, member } of resolvedPosList) {
    const bodyProfile = sanitizeBodyProfile(member.snapshotConfig.bodyProfile);
    const spec = BODY_PROFILE_SPECS[bodyProfile];
    const actorEyeHeightCm = worldPosByActorId.get(pl.actorId)?.eyeYCm ?? 144;

    const actorMotionCues = allMotionCues.filter((c) => c.actorId === pl.actorId);
    const actorExprCues = allExprCues.filter((c) => c.actorId === pl.actorId);

    const activeActorInvalid: string[] = [];
    const activeMotionIds: MotionId[] = [];
    const activeMarkers: string[] = [];

    // Collect overlapping active cues
    const overlappingBase: NormalizedMotionCue[] = [];
    const overlappingUpper: NormalizedMotionCue[] = [];
    const overlappingHead: NormalizedMotionCue[] = [];

    for (const cue of actorMotionCues) {
      if (timeSec < cue.startSec || timeSec > cue.endSec) continue;
      if (!cue.motionId) {
        activeActorInvalid.push(cue.rawMotionId);
        frameInvalidMotions.add(cue.rawMotionId);
        continue;
      }
      if (cue.layer === 'base') overlappingBase.push(cue);
      else if (cue.layer === 'upper_body') overlappingUpper.push(cue);
      else overlappingHead.push(cue);
    }

    // Also inspect placement-level default motionId when no explicit base cue is active right now
    let fallbackBaseMotionId: MotionId | null = null;
    if (pl.motionId && pl.motionId.trim()) {
      const resolvedPlMotion = resolveMotionId(pl.motionId, true);
      if (!resolvedPlMotion) {
        activeActorInvalid.push(pl.motionId.trim());
        frameInvalidMotions.add(pl.motionId.trim());
      } else {
        fallbackBaseMotionId = resolvedPlMotion;
      }
    }

    // Check continuity pose fallback when entering a contiguous shot before the first cue starts
    const prevCont = isContiguousActive ? continuity[pl.actorId] : undefined;
    const mostRecentFinishedBase = [...actorMotionCues]
      .filter((c) => c.layer === 'base' && c.motionId && c.endSec < timeSec)
      .sort((a, b) => b.endSec - a.endSec || b.order - a.order)[0];

    let defaultRestPose: PoseParams = evaluateRawMotionPose('idle', {
      localTimeSec: timeSec,
      u: (timeSec / 3.14) % 1,
      cycleTimeSec: timeSec,
      cueDurationSec: Math.max(1, totalDurationSec),
      baseDurationSec: 3.14,
    });
    let defaultGrounding: MotionCatalogItem['groundingMode'] = 'grounded';

    const holdFinishedInActiveShot = Boolean(
      mostRecentFinishedBase?.motionId &&
        isHoldingPose(mostRecentFinishedBase.motionId) &&
        mostRecentFinishedBase.endSec >= activeShot.startSec - 0.001
    );
    const holdFinishedBeforeShot = Boolean(
      mostRecentFinishedBase?.motionId &&
        isHoldingPose(mostRecentFinishedBase.motionId) &&
        !holdFinishedInActiveShot &&
        isContiguousActive
    );
    const applyHeldFinishedPose = () => {
      const def = MOTION_LIBRARY_BY_ID.get(mostRecentFinishedBase!.motionId!)!;
      const dur = Math.max(0.05, mostRecentFinishedBase!.endSec - mostRecentFinishedBase!.startSec);
      const rawHold = evaluateRawMotionPose(mostRecentFinishedBase!.motionId!, {
        localTimeSec: dur,
        u: 1,
        cycleTimeSec: dur * mostRecentFinishedBase!.speed,
        cueDurationSec: dur,
        baseDurationSec: def.defaultDurationSec,
      });
      defaultRestPose = scalePoseIntensity(rawHold, mostRecentFinishedBase!.intensity, spec.restArmZ);
      defaultGrounding = def.groundingMode;
    };

    // Hold final pose of a holding motion inside the current shot, or across contiguous cuts unless this shot explicitly specifies a different placement motion
    if (holdFinishedInActiveShot) {
      applyHeldFinishedPose();
    } else if (fallbackBaseMotionId && overlappingBase.length === 0) {
      const def = MOTION_LIBRARY_BY_ID.get(fallbackBaseMotionId)!;
      const elapsed = Math.max(0, timeSec - (isContiguousActive && prevCont?.lastMotionId === fallbackBaseMotionId ? 0 : activeShot.startSec));
      const u = def.defaultLoop
        ? (elapsed % def.defaultDurationSec) / def.defaultDurationSec
        : clamp01(elapsed / Math.max(0.2, activeShot.durationSec));
      const rawPl = evaluateRawMotionPose(fallbackBaseMotionId, {
        localTimeSec: elapsed,
        u,
        cycleTimeSec: elapsed,
        cueDurationSec: activeShot.durationSec,
        baseDurationSec: def.defaultDurationSec,
      });
      if (def.defaultLayer === 'base') {
        defaultRestPose = rawPl;
        defaultGrounding = def.groundingMode;
        activeMotionIds.push(fallbackBaseMotionId);
      } else {
        // Upper-body or head-only motion set directly on placement layers on top of idle
        defaultRestPose = blendPosesQuaternion(defaultRestPose, rawPl, 1, def.jointMask, spec.restArmZ);
        activeMotionIds.push(fallbackBaseMotionId);
      }
    } else if (holdFinishedBeforeShot) {
      applyHeldFinishedPose();
    } else if (pl.initialPose && resolveMotionId(pl.initialPose, true)) {
      const initId = resolveMotionId(pl.initialPose, true)!;
      const def = MOTION_LIBRARY_BY_ID.get(initId)!;
      if (isHoldingPose(initId)) {
        defaultRestPose = evaluateRawMotionPose(initId, {
          localTimeSec: def.defaultDurationSec,
          u: 1,
          cycleTimeSec: def.defaultDurationSec,
          cueDurationSec: def.defaultDurationSec,
          baseDurationSec: def.defaultDurationSec,
        });
        defaultGrounding = def.groundingMode;
      }
    }

    const evalCuePose = (cue: NormalizedMotionCue): { pose: PoseParams; weight: number; def: MotionCatalogItem } | null => {
      if (!cue.motionId) return null;
      const def = MOTION_LIBRARY_BY_ID.get(cue.motionId)!;
      const dur = Math.max(0.05, cue.endSec - cue.startSec);
      const localElapsed = Math.max(0, timeSec - cue.startSec);
      const scaled = localElapsed * cue.speed;
      const cycleTime = cue.loop ? scaled : Math.min(scaled, dur * cue.speed);
      const u = cue.loop
        ? (scaled % def.defaultDurationSec) / def.defaultDurationSec
        : clamp01(scaled / dur);

      let targetYawRad: number | undefined;
      let targetPitchRad: number | undefined;
      if (cue.targetRef?.actorId) {
        const tgt = worldPosByActorId.get(cue.targetRef.actorId);
        if (tgt) {
          const ang = computeLocalLookAngles(posCm, pl.yawDeg, actorEyeHeightCm, {
            x: tgt.posCm.x,
            y: tgt.posCm.y + tgt.eyeYCm,
            z: tgt.posCm.z,
          });
          targetYawRad = ang.yawRad;
          targetPitchRad = ang.pitchRad;
        }
      } else if (cue.targetRef?.targetCm) {
        const ang = computeLocalLookAngles(posCm, pl.yawDeg, actorEyeHeightCm, cue.targetRef.targetCm);
        targetYawRad = ang.yawRad;
        targetPitchRad = ang.pitchRad;
      }

      const raw = evaluateRawMotionPose(cue.motionId, {
        localTimeSec: localElapsed,
        u,
        cycleTimeSec: cycleTime,
        cueDurationSec: dur,
        baseDurationSec: def.defaultDurationSec,
        targetYawRad,
        targetPitchRad,
        hand: cue.targetRef?.hand,
        targetRef: cue.targetRef,
      });

      const scaledPose = scalePoseIntensity(raw, cue.intensity, spec.restArmZ);
      const outBlend = !cue.loop && isHoldingPose(cue.motionId) ? 0 : cue.blendOutSec;
      const w = cueEnvelopeWeight(timeSec, cue.startSec, cue.endSec, cue.blendInSec, outBlend);

      for (const m of def.eventMarkers) {
        if (Math.abs(m.normalizedTime - u) <= 0.055) {
          activeMarkers.push(`${cue.motionId}:${m.name}`);
        }
      }
      return { pose: scaledPose, weight: w, def };
    };

    // Layer 1: Base locomotion / full-body pose (ordered crossfade)
    let pose = { ...defaultRestPose };
    let groundingMode: MotionCatalogItem['groundingMode'] = defaultGrounding;
    overlappingBase.sort((a, b) => a.startSec - b.startSec || a.order - b.order);
    for (const cue of overlappingBase) {
      const ev = evalCuePose(cue);
      if (!ev || ev.weight <= 0.0001) continue;
      pose = blendPosesQuaternion(pose, ev.pose, ev.weight, FULL_BODY_MASK, spec.restArmZ);
      if (ev.weight >= 0.4) groundingMode = ev.def.groundingMode;
      activeMotionIds.push(cue.motionId!);
    }

    // Layer 2: Upper-body gesture mask (layers cleanly on top of walk/idle/sit)
    overlappingUpper.sort((a, b) => a.startSec - b.startSec || a.order - b.order);
    for (const cue of overlappingUpper) {
      const ev = evalCuePose(cue);
      if (!ev || ev.weight <= 0.0001) continue;
      pose = blendPosesQuaternion(pose, ev.pose, ev.weight, ev.def.jointMask, spec.restArmZ);
      activeMotionIds.push(cue.motionId!);
    }

    // Layer 3: Head-only gesture mask (nod/shake_head on top of upper-body & base)
    overlappingHead.sort((a, b) => a.startSec - b.startSec || a.order - b.order);
    for (const cue of overlappingHead) {
      const ev = evalCuePose(cue);
      if (!ev || ev.weight <= 0.0001) continue;
      pose = blendPosesQuaternion(pose, ev.pose, ev.weight, ev.def.jointMask, spec.restArmZ);
      activeMotionIds.push(cue.motionId!);
    }

    // Layer 4: Expression & Head-Look (independent facial layer)
    let expressionId: ExpressionKey = normalizeExpressionKey(pl.expression ?? member.snapshotConfig.expression);
    let expressionIntensity = normalizeExpressionIntensity01(
      pl.expressionIntensity ?? member.snapshotConfig.expressionIntensity
    );
    let gaze = {
      x: member.snapshotConfig.gaze?.x ?? 0,
      y: member.snapshotConfig.gaze?.y ?? 0,
    };
    let lookTargetCm: { x: number; y: number; z: number } | null = null;
    let lookWeight = 0;

    if (pl.lookAtActorId) {
      const tgt = worldPosByActorId.get(pl.lookAtActorId);
      if (tgt) {
        lookTargetCm = { x: tgt.posCm.x, y: tgt.posCm.y + tgt.eyeYCm, z: tgt.posCm.z };
        lookWeight = 0.72;
      }
    } else if (pl.lookAtTargetCm) {
      lookTargetCm = pl.lookAtTargetCm;
      lookWeight = 0.72;
    }

    const activeExprs = actorExprCues
      .filter((c) => timeSec >= c.startSec && timeSec <= c.endSec)
      .sort((a, b) => a.startSec - b.startSec || a.order - b.order);

    for (const ec of activeExprs) {
      const w = cueEnvelopeWeight(timeSec, ec.startSec, ec.endSec, ec.blendInSec, ec.blendOutSec);
      if (w <= 0.001) continue;
      expressionId = ec.expressionId;
      expressionIntensity = clamp01(ec.intensity * w + (1 - w) * 0.15);
      if (ec.gaze) {
        gaze = {
          x: clamp(lerp(gaze.x, ec.gaze.x, w), -1, 1),
          y: clamp(lerp(gaze.y, ec.gaze.y, w), -1, 1),
        };
      }
      if (ec.lookAtActorId) {
        const tgt = worldPosByActorId.get(ec.lookAtActorId);
        if (tgt) {
          lookTargetCm = { x: tgt.posCm.x, y: tgt.posCm.y + tgt.eyeYCm, z: tgt.posCm.z };
          lookWeight = Math.max(lookWeight, w * 0.85);
        }
      } else if (ec.lookAtTargetCm) {
        lookTargetCm = ec.lookAtTargetCm;
        lookWeight = Math.max(lookWeight, w * 0.85);
      }
      if (ec.headYawDeg !== null) {
        pose.hy = lerp(pose.hy ?? 0, THREE.MathUtils.degToRad(clamp(ec.headYawDeg, -60, 60)), w * 0.85);
      }
      if (ec.headPitchDeg !== null) {
        pose.hx = lerp(pose.hx ?? 0, THREE.MathUtils.degToRad(clamp(ec.headPitchDeg, -32, 36)), w * 0.85);
      }
    }

    if (lookTargetCm && lookWeight > 0.01) {
      const ang = computeLocalLookAngles(posCm, pl.yawDeg, actorEyeHeightCm, lookTargetCm);
      pose.hy = lerp(pose.hy ?? 0, ang.yawRad, lookWeight * 0.78);
      pose.hx = lerp(pose.hx ?? 0, ang.pitchRad, lookWeight * 0.65);
      pose.ty = lerp(pose.ty ?? 0, ang.yawRad * 0.28, lookWeight * 0.45);
      gaze = {
        x: clamp(gaze.x + (ang.yawRad / 0.8) * 0.35 * lookWeight, -1, 1),
        y: clamp(gaze.y - (ang.pitchRad / 0.6) * 0.25 * lookWeight, -1, 1),
      };
    }

    // Layer 5: Joint limits & basic floor grounding
    pose = clampPoseJointLimits(pose);
    pose = applyBasicFloorGrounding(pose, spec.hipsY, groundingMode);

    if (activeMotionIds.length === 0) {
      activeMotionIds.push('idle');
    }

    const isVisible = pl.visible && timeSec >= pl.visibleFromSec && timeSec <= pl.visibleToSec + 0.0005;

    actors.push({
      actorId: pl.actorId,
      castMemberId: pl.castId,
      sourceCharacterId: member.sourceCharacterId,
      name: member.name,
      role: member.role,
      kind: member.kind,
      member,
      visible: isVisible,
      positionCm: posCm,
      rigPosition: [cmToRig(posCm.x), cmToRig(posCm.y), cmToRig(posCm.z)],
      yawDeg: pl.yawDeg,
      yawRad: THREE.MathUtils.degToRad(pl.yawDeg),
      pose,
      expressionId,
      expressionIntensity,
      gaze,
      activeMotionIds: Array.from(new Set(activeMotionIds)),
      invalidMotionIds: Array.from(new Set(activeActorInvalid)),
      activeMarkers: Array.from(new Set(activeMarkers)),
      carriedPropRef: pl.carriedPropRef ?? null,
      validationStatus: member.validationStatus,
      validationMessage: member.validationMessage ?? null,
      continuityApplied: pl.preserveContinuity && Boolean(prevCont),
      groundingMode,
    });
  }

  return {
    timeSec,
    totalDurationSec,
    activeShot,
    shotCount: flatShots.length,
    isEmptyShot: actors.length === 0,
    actors,
    continuity,
    cameraSpec: activeShot.shot.cameraSpec ?? null,
    invalidMotionIds: Array.from(frameInvalidMotions),
  };
}

// ---------- Real Production Validation (Storyboard & Manifest) ----------
export interface ProductionValidationIssue {
  severity: 'error' | 'warning' | 'info';
  scope: 'cast' | 'shot' | 'motion' | 'expression';
  shotId?: string;
  actorId?: string;
  cueId?: string;
  message: string;
}

export interface ProductionValidationReport {
  ok: boolean;
  errorCount: number;
  warningCount: number;
  totalShots: number;
  emptyShotCount: number;
  totalMotionCues: number;
  totalExpressionCues: number;
  invalidMotionIds: string[];
  missingActorRefs: string[];
  issues: ProductionValidationIssue[];
  issuesByShotId: Record<string, ProductionValidationIssue[]>;
}

export function validateEpisodeProduction(
  data: Pick<KiboverseEpisodeRecord | StoryboardDraftState, 'cast' | 'scenes' | 'motionCues' | 'expressionCues'>
): ProductionValidationReport {
  const issues: ProductionValidationIssue[] = [];
  const issuesByShotId: Record<string, ProductionValidationIssue[]> = {};
  const addIssue = (issue: ProductionValidationIssue) => {
    issues.push(issue);
    if (issue.shotId) {
      if (!issuesByShotId[issue.shotId]) issuesByShotId[issue.shotId] = [];
      issuesByShotId[issue.shotId].push(issue);
    }
  };

  const castById = new Map(data.cast.map((c) => [c.castId, c]));
  const allActorIds = new Set<string>(data.cast.map((c) => c.castId));
  const invalidMotionIds = new Set<string>();
  const missingActorRefs = new Set<string>();

  for (const m of data.cast) {
    if (m.validationStatus === 'missing_source' || m.validationStatus === 'missing_asset') {
      addIssue({
        severity: 'error',
        scope: 'cast',
        actorId: m.castId,
        message: m.validationMessage || `Pemeran "${m.name}" berstatus ${m.validationStatus}.`,
      });
    } else if (m.validationStatus === 'id_conflict') {
      addIssue({
        severity: 'warning',
        scope: 'cast',
        actorId: m.castId,
        message: m.validationMessage || `Konflik ID impor pada "${m.name}".`,
      });
    }
  }

  let totalShots = 0;
  let emptyShotCount = 0;
  let totalMotionCues = (data.motionCues ?? []).length;
  let totalExpressionCues = (data.expressionCues ?? []).length;

  for (const sc of data.scenes) {
    for (const sh of sc.shots) {
      totalShots += 1;
      const refs = sh.castRefs ?? [];
      const placements = sh.castPlacements ?? [];
      const shotActorIds = new Set<string>();

      for (const cid of refs) {
        if (!castById.has(cid)) {
          missingActorRefs.add(cid);
          addIssue({
            severity: 'error',
            scope: 'shot',
            shotId: sh.id,
            actorId: cid,
            message: `Referensi pemeran "${cid}" tidak ada di daftar Pemeran Episode.`,
          });
        } else {
          shotActorIds.add(cid);
          allActorIds.add(cid);
        }
      }

      const seenPlacementActors = new Set<string>();
      for (const pl of placements) {
        if (!castById.has(pl.castId)) {
          missingActorRefs.add(pl.castId);
          addIssue({
            severity: 'error',
            scope: 'shot',
            shotId: sh.id,
            actorId: pl.castId,
            message: `Placement merujuk castId "${pl.castId}" yang tidak ditemukan.`,
          });
        }
        const aid = pl.actorId?.trim() || pl.castId;
        if (seenPlacementActors.has(aid)) {
          addIssue({
            severity: 'warning',
            scope: 'shot',
            shotId: sh.id,
            actorId: aid,
            message: `actorId "${aid}" duplikat di shot "${sh.title}" — sistem akan memberi akhiran otomatis.`,
          });
        }
        seenPlacementActors.add(aid);
        shotActorIds.add(aid);
        allActorIds.add(aid);

        if (pl.motionId && pl.motionId.trim() && !resolveMotionId(pl.motionId, true)) {
          invalidMotionIds.add(pl.motionId.trim());
          addIssue({
            severity: 'error',
            scope: 'motion',
            shotId: sh.id,
            actorId: aid,
            message: `Motion ID "${pl.motionId}" pada ${aid} tidak ada di katalog 40 motion.`,
          });
        }
      }

      if (shotActorIds.size === 0) {
        emptyShotCount += 1;
        addIssue({
          severity: 'info',
          scope: 'shot',
          shotId: sh.id,
          message: 'Shot lingkungan (0 pemeran) — valid untuk pratinjau P2.1.',
        });
      }

      const shotMotionCues = sh.motionCues ?? [];
      const shotExprCues = sh.expressionCues ?? [];
      totalMotionCues += shotMotionCues.length;
      totalExpressionCues += shotExprCues.length;

      for (const mc of shotMotionCues) {
        if (!shotActorIds.has(mc.actorId) && !castById.has(mc.actorId)) {
          missingActorRefs.add(mc.actorId);
          addIssue({
            severity: 'error',
            scope: 'motion',
            shotId: sh.id,
            actorId: mc.actorId,
            cueId: mc.cueId,
            message: `Motion cue "${mc.cueId}" merujuk aktor "${mc.actorId}" yang tidak aktif di shot.`,
          });
        }
        if (!resolveMotionId(mc.motionId, true)) {
          invalidMotionIds.add(mc.motionId);
          addIssue({
            severity: 'error',
            scope: 'motion',
            shotId: sh.id,
            actorId: mc.actorId,
            cueId: mc.cueId,
            message: `Motion ID "${mc.motionId}" tidak valid (cue "${mc.cueId}").`,
          });
        }
        if (mc.endSec <= mc.startSec) {
          addIssue({
            severity: 'error',
            scope: 'motion',
            shotId: sh.id,
            cueId: mc.cueId,
            message: `Motion cue "${mc.cueId}" memiliki endSec <= startSec.`,
          });
        }
      }

      // Check overlapping same-actor base cues with zero blend
      for (let i = 0; i < shotMotionCues.length; i++) {
        for (let j = i + 1; j < shotMotionCues.length; j++) {
          const a = shotMotionCues[i];
          const b = shotMotionCues[j];
          if (a.actorId !== b.actorId) continue;
          const defA = resolveMotionId(a.motionId, true);
          const defB = resolveMotionId(b.motionId, true);
          const layerA = a.layer ?? (defA ? MOTION_LIBRARY_BY_ID.get(defA)?.defaultLayer : 'base');
          const layerB = b.layer ?? (defB ? MOTION_LIBRARY_BY_ID.get(defB)?.defaultLayer : 'base');
          if (layerA !== layerB) continue;
          const overlaps = a.startSec < b.endSec && b.startSec < a.endSec;
          const blendOk = (a.blendOutSec ?? 0.16) > 0 || (b.blendInSec ?? 0.16) > 0;
          if (overlaps && !blendOk) {
            addIssue({
              severity: 'warning',
              scope: 'motion',
              shotId: sh.id,
              actorId: a.actorId,
              message: `Cue "${a.cueId}" dan "${b.cueId}" bertumpuk di layer ${layerA} tanpa blend.`,
            });
          }
        }
      }

      for (const ec of shotExprCues) {
        if (!shotActorIds.has(ec.actorId) && !castById.has(ec.actorId)) {
          missingActorRefs.add(ec.actorId);
          addIssue({
            severity: 'error',
            scope: 'expression',
            shotId: sh.id,
            actorId: ec.actorId,
            cueId: ec.cueId,
            message: `Expression cue "${ec.cueId}" merujuk aktor "${ec.actorId}" yang tidak aktif di shot.`,
          });
        }
        if (!EXPRESSION_KEY_SET.has(String(ec.expressionId).trim())) {
          addIssue({
            severity: 'warning',
            scope: 'expression',
            shotId: sh.id,
            cueId: ec.cueId,
            message: `Ekspresi "${ec.expressionId}" tidak dikenal (cue "${ec.cueId}"), fallback ke netral.`,
          });
        }
      }
    }
  }

  for (const mc of data.motionCues ?? []) {
    if (!allActorIds.has(mc.actorId)) {
      missingActorRefs.add(mc.actorId);
      addIssue({
        severity: 'error',
        scope: 'motion',
        actorId: mc.actorId,
        cueId: mc.cueId,
        message: `Episode motion cue "${mc.cueId}" merujuk aktor "${mc.actorId}" yang tidak ditemukan.`,
      });
    }
    if (!resolveMotionId(mc.motionId, true)) {
      invalidMotionIds.add(mc.motionId);
      addIssue({
        severity: 'error',
        scope: 'motion',
        actorId: mc.actorId,
        cueId: mc.cueId,
        message: `Episode motion cue "${mc.cueId}" memakai motionId tidak valid "${mc.motionId}".`,
      });
    }
  }

  for (const ec of data.expressionCues ?? []) {
    if (!allActorIds.has(ec.actorId)) {
      missingActorRefs.add(ec.actorId);
      addIssue({
        severity: 'error',
        scope: 'expression',
        actorId: ec.actorId,
        cueId: ec.cueId,
        message: `Episode expression cue "${ec.cueId}" merujuk aktor "${ec.actorId}" yang tidak ditemukan.`,
      });
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    ok: errorCount === 0,
    errorCount,
    warningCount,
    totalShots,
    emptyShotCount,
    totalMotionCues,
    totalExpressionCues,
    invalidMotionIds: Array.from(invalidMotionIds),
    missingActorRefs: Array.from(missingActorRefs),
    issues,
    issuesByShotId,
  };
}
