import * as THREE from 'three';
import type {
  EpisodeCastMember,
  KiboverseEpisodeRecord,
  ShotCastPlacement3D,
  Vec3Cm,
} from '../types/productionLayout';
import { BODY_PROFILE_SPECS, sanitizeBodyProfile } from './bodyProfile';
import type { PoseParams } from './engine';
import { DEFAULT_HEAD_CONFIG, getHeadMetrics } from './headEngine';
import {
  type EvaluatedActorFrame,
  type EvaluatedProductionFrame,
  type FlattenedProductionShot,
  type NormalizedMotionCue,
  clampPoseJointLimits,
  cmToRig,
  collectAllNormalizedMotionCues,
  computeLocalLookAngles,
  cueEnvelopeWeight,
  evaluateProductionFrame,
  flattenEpisodeShots,
  rigToCm,
} from './motionEngine';
import {
  type ActivePropCueInteraction,
  type EvaluatedWorldState,
  type WorldColliderBox,
  applyWorldEasing,
  clamp01Num,
  clampNum,
  evaluateWorldState,
  lerpNum,
  resolveCircleVsObb2D,
  sampleWalkableHeightCm,
} from './worldEngine';

// Exact R15 bone lengths from src/studio/lumi.ts (in rig units)
export const R15_UPPER_ARM_LEN = 0.51;
export const R15_FOREARM_LEN = 0.435;
export const R15_PALM_OFFSET_Y = -0.115;
export const R15_PALM_OFFSET_Z = 0.03;
export const R15_TIP_OFFSET_Y = -0.235;
export const R15_TIP_OFFSET_Z = 0.04;
export const R15_SHOULDER_Y = 1.03;
export const R15_THIGH_LEN = 0.57;
export const R15_SHIN_LEN = 0.43;

export interface ActorRigMetricsCm {
  heightCm: number;
  eyeHeightCm: number;
  hipsHeightCm: number;
  shoulderHeightCm: number;
  shoulderPivotHalfSpanCm: number;
  outerShoulderSpanCm: number;
  torsoWidthCm: number;
  torsoDepthCm: number;
  upperArmCm: number;
  forearmCm: number;
  reachWristCm: number;
  reachPalmCm: number;
  reachTipCm: number;
  thighCm: number;
  shinCm: number;
  capsuleRadiusCm: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

export function measureActorRigMetrics(member: EpisodeCastMember): ActorRigMetricsCm {
  const cfg = member.snapshotConfig;
  const spec = BODY_PROFILE_SPECS[sanitizeBodyProfile(cfg.bodyProfile)];
  const head = cfg.head ?? DEFAULT_HEAD_CONFIG;
  const hm = getHeadMetrics(head);
  const sx = Number.isFinite(cfg.bodyScale?.x) && cfg.bodyScale.x > 0 ? cfg.bodyScale.x : 1;
  const sy = Number.isFinite(cfg.bodyScale?.y) && cfg.bodyScale.y > 0 ? cfg.bodyScale.y : 1;
  const sz = Number.isFinite(cfg.bodyScale?.z) && cfg.bodyScale.z > 0 ? cfg.bodyScale.z : 1;

  const heightUnits = (spec.hipsY + spec.headY + hm.crownTopY) * sy;
  const eyeUnits = (spec.hipsY + spec.headY + hm.centerY + 0.03) * sy;
  const upperArmCm = rigToCm(R15_UPPER_ARM_LEN * sy);
  const forearmCm = rigToCm(R15_FOREARM_LEN * sy);
  const torsoWidthCm = rigToCm(spec.torso.w * sx);
  const torsoDepthCm = rigToCm(spec.torso.d * sz);
  const shoulderPivotHalfSpanCm = rigToCm(spec.armPivotX * sx);
  const outerShoulderSpanCm = rigToCm((spec.armPivotX + spec.upperArm.w * 0.5) * 2 * sx);

  // Navigation capsule fits through a standard 90 cm doorway without scaling down the blocky R15 rig
  const capsuleRadiusCm = clampNum(
    rigToCm(Math.max(spec.torso.d * 0.55, spec.torso.w * 0.42)) * Math.max(sx, sz),
    19,
    27
  );

  return {
    heightCm: Number(rigToCm(heightUnits).toFixed(2)),
    eyeHeightCm: Number(rigToCm(eyeUnits).toFixed(2)),
    hipsHeightCm: Number(rigToCm(spec.hipsY * sy).toFixed(2)),
    shoulderHeightCm: Number(rigToCm((spec.hipsY + R15_SHOULDER_Y) * sy).toFixed(2)),
    shoulderPivotHalfSpanCm: Number(shoulderPivotHalfSpanCm.toFixed(2)),
    outerShoulderSpanCm: Number(outerShoulderSpanCm.toFixed(2)),
    torsoWidthCm: Number(torsoWidthCm.toFixed(2)),
    torsoDepthCm: Number(torsoDepthCm.toFixed(2)),
    upperArmCm: Number(upperArmCm.toFixed(2)),
    forearmCm: Number(forearmCm.toFixed(2)),
    reachWristCm: Number((upperArmCm + forearmCm).toFixed(2)),
    reachPalmCm: Number((upperArmCm + forearmCm + rigToCm(Math.hypot(R15_PALM_OFFSET_Y, R15_PALM_OFFSET_Z) * sy)).toFixed(2)),
    reachTipCm: Number((upperArmCm + forearmCm + rigToCm(Math.hypot(R15_TIP_OFFSET_Y, R15_TIP_OFFSET_Z) * sy)).toFixed(2)),
    thighCm: Number(rigToCm(R15_THIGH_LEN * sy).toFixed(2)),
    shinCm: Number(rigToCm(R15_SHIN_LEN * sy).toFixed(2)),
    capsuleRadiusCm: Number(capsuleRadiusCm.toFixed(2)),
    scaleX: sx,
    scaleY: sy,
    scaleZ: sz,
  };
}

// ---------- Exact R15 Forward Kinematics (matches src/studio/lumi.ts pose()) ----------

export interface ActorRigFK {
  rootCm: Vec3Cm;
  hipsCm: Vec3Cm;
  headCm: Vec3Cm;
  eyeCm: Vec3Cm;
  crownCm: Vec3Cm;
  shoulderLCm: Vec3Cm;
  elbowLCm: Vec3Cm;
  handLCm: Vec3Cm;
  palmLCm: Vec3Cm;
  tipLCm: Vec3Cm;
  shoulderRCm: Vec3Cm;
  elbowRCm: Vec3Cm;
  handRCm: Vec3Cm;
  palmRCm: Vec3Cm;
  tipRCm: Vec3Cm;
  footLCm: Vec3Cm;
  soleLCm: Vec3Cm;
  footRCm: Vec3Cm;
  soleRCm: Vec3Cm;
  handLQuat: [number, number, number, number];
  handRQuat: [number, number, number, number];
  torsoWorldMatrix: THREE.Matrix4;
  minCm: Vec3Cm;
  maxCm: Vec3Cm;
}

const _mTmp = new THREE.Matrix4();
const _vTmp = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _eTmp = new THREE.Euler(0, 0, 0, 'XYZ');

function composeLocal(tx: number, ty: number, tz: number, rx: number, ry: number, rz: number, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  _eTmp.set(rx, ry, rz, 'XYZ');
  _qTmp.setFromEuler(_eTmp);
  return new THREE.Matrix4().compose(new THREE.Vector3(tx, ty, tz), _qTmp, new THREE.Vector3(sx, sy, sz));
}

function matPointToCm(m: THREE.Matrix4, lx = 0, ly = 0, lz = 0): Vec3Cm {
  _vTmp.set(lx, ly, lz).applyMatrix4(m);
  return {
    x: rigToCm(_vTmp.x),
    y: rigToCm(_vTmp.y),
    z: rigToCm(_vTmp.z),
  };
}

export function computeActorRigFK(
  member: EpisodeCastMember,
  positionCm: Vec3Cm,
  yawDeg: number,
  p: PoseParams
): ActorRigFK {
  const cfg = member.snapshotConfig;
  const spec = BODY_PROFILE_SPECS[sanitizeBodyProfile(cfg.bodyProfile)];
  const hm = getHeadMetrics(cfg.head ?? DEFAULT_HEAD_CONFIG);
  const sx = Number.isFinite(cfg.bodyScale?.x) && cfg.bodyScale.x > 0 ? cfg.bodyScale.x : 1;
  const sy = Number.isFinite(cfg.bodyScale?.y) && cfg.bodyScale.y > 0 ? cfg.bodyScale.y : 1;
  const sz = Number.isFinite(cfg.bodyScale?.z) && cfg.bodyScale.z > 0 ? cfg.bodyScale.z : 1;

  const mRoot = composeLocal(
    cmToRig(positionCm.x),
    cmToRig(positionCm.y),
    cmToRig(positionCm.z),
    0,
    THREE.MathUtils.degToRad(yawDeg),
    0,
    sx,
    sy,
    sz
  );
  const mHips = new THREE.Matrix4().multiplyMatrices(
    mRoot,
    composeLocal(p.x ?? 0, (p.hipsY ?? spec.hipsY) + (p.y ?? 0), p.z ?? 0, p.hipsRx ?? 0, p.hipsRy ?? 0, p.hipsRz ?? 0)
  );
  const mTorso = new THREE.Matrix4().multiplyMatrices(
    mHips,
    composeLocal(0, 0, 0, p.tx ?? 0, p.ty ?? 0, p.tz ?? 0)
  );
  const mHead = new THREE.Matrix4().multiplyMatrices(
    mTorso,
    composeLocal(0, spec.headY, 0, p.hx ?? 0, p.hy ?? 0, p.hz ?? 0)
  );

  // Left arm (s = +1)
  const mArmL = new THREE.Matrix4().multiplyMatrices(
    mTorso,
    composeLocal(spec.armPivotX, R15_SHOULDER_Y, 0, p.aLx ?? 0, p.aLy ?? 0, p.aLz ?? spec.restArmZ)
  );
  const mElbowL = new THREE.Matrix4().multiplyMatrices(
    mArmL,
    composeLocal(0, -R15_UPPER_ARM_LEN, 0, p.eLx ?? 0, p.eLy ?? 0, p.eLz ?? 0)
  );
  const mHandL = new THREE.Matrix4().multiplyMatrices(
    mElbowL,
    composeLocal(0, -R15_FOREARM_LEN, 0, p.hLx ?? 0, p.hLy ?? 0, p.hLz ?? 0)
  );

  // Right arm (s = -1, Z rotations negated exactly like lumi.ts)
  const mArmR = new THREE.Matrix4().multiplyMatrices(
    mTorso,
    composeLocal(-spec.armPivotX, R15_SHOULDER_Y, 0, p.aRx ?? 0, p.aRy ?? 0, -(p.aRz ?? spec.restArmZ))
  );
  const mElbowR = new THREE.Matrix4().multiplyMatrices(
    mArmR,
    composeLocal(0, -R15_UPPER_ARM_LEN, 0, p.eRx ?? 0, p.eRy ?? 0, -(p.eRz ?? 0))
  );
  const mHandR = new THREE.Matrix4().multiplyMatrices(
    mElbowR,
    composeLocal(0, -R15_FOREARM_LEN, 0, p.hRx ?? 0, p.hRy ?? 0, -(p.hRz ?? 0))
  );

  // Left leg
  const mLegL = new THREE.Matrix4().multiplyMatrices(
    mHips,
    composeLocal(spec.legPivotX, 0, 0, p.lL ?? 0, p.lLy ?? 0, p.lLz ?? 0)
  );
  const mKneeL = new THREE.Matrix4().multiplyMatrices(
    mLegL,
    composeLocal(0, -R15_THIGH_LEN, 0, p.kL ?? 0, 0, 0)
  );
  const mFootL = new THREE.Matrix4().multiplyMatrices(
    mKneeL,
    composeLocal(0, -R15_SHIN_LEN, 0, p.fLx ?? 0, 0, 0)
  );

  // Right leg (Y & Z negated like lumi.ts)
  const mLegR = new THREE.Matrix4().multiplyMatrices(
    mHips,
    composeLocal(-spec.legPivotX, 0, 0, p.lR ?? 0, -(p.lRy ?? 0), -(p.lRz ?? 0))
  );
  const mKneeR = new THREE.Matrix4().multiplyMatrices(
    mLegR,
    composeLocal(0, -R15_THIGH_LEN, 0, p.kR ?? 0, 0, 0)
  );
  const mFootR = new THREE.Matrix4().multiplyMatrices(
    mKneeR,
    composeLocal(0, -R15_SHIN_LEN, 0, p.fRx ?? 0, 0, 0)
  );

  const qL = new THREE.Quaternion();
  const qR = new THREE.Quaternion();
  const pDiscard = new THREE.Vector3();
  const sDiscard = new THREE.Vector3();
  mHandL.decompose(pDiscard, qL, sDiscard);
  mHandR.decompose(pDiscard, qR, sDiscard);

  const rootCm = matPointToCm(mRoot);
  const hipsCm = matPointToCm(mHips);
  const headCm = matPointToCm(mHead, 0, hm.centerY, 0);
  const eyeCm = matPointToCm(mHead, 0, hm.centerY + 0.03, 0.25);
  const crownCm = matPointToCm(mHead, 0, hm.crownTopY, 0);
  const shoulderLCm = matPointToCm(mArmL);
  const elbowLCm = matPointToCm(mElbowL);
  const handLCm = matPointToCm(mHandL);
  const palmLCm = matPointToCm(mHandL, 0, R15_PALM_OFFSET_Y, R15_PALM_OFFSET_Z);
  const tipLCm = matPointToCm(mHandL, 0, R15_TIP_OFFSET_Y, R15_TIP_OFFSET_Z);
  const shoulderRCm = matPointToCm(mArmR);
  const elbowRCm = matPointToCm(mElbowR);
  const handRCm = matPointToCm(mHandR);
  const palmRCm = matPointToCm(mHandR, 0, R15_PALM_OFFSET_Y, R15_PALM_OFFSET_Z);
  const tipRCm = matPointToCm(mHandR, 0, R15_TIP_OFFSET_Y, R15_TIP_OFFSET_Z);
  const footLCm = matPointToCm(mFootL);
  const soleLCm = matPointToCm(mFootL, 0, spec.footSoleBottomY, 0);
  const footRCm = matPointToCm(mFootR);
  const soleRCm = matPointToCm(mFootR, 0, spec.footSoleBottomY, 0);

  const pts = [hipsCm, headCm, crownCm, shoulderLCm, shoulderRCm, tipLCm, tipRCm, soleLCm, soleRCm];
  const minCm = { x: Infinity, y: Infinity, z: Infinity };
  const maxCm = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const pt of pts) {
    if (pt.x < minCm.x) minCm.x = pt.x;
    if (pt.y < minCm.y) minCm.y = pt.y;
    if (pt.z < minCm.z) minCm.z = pt.z;
    if (pt.x > maxCm.x) maxCm.x = pt.x;
    if (pt.y > maxCm.y) maxCm.y = pt.y;
    if (pt.z > maxCm.z) maxCm.z = pt.z;
  }
  const padXZ = rigToCm(0.24 * Math.max(sx, sz));
  minCm.x -= padXZ;
  minCm.z -= padXZ;
  maxCm.x += padXZ;
  maxCm.z += padXZ;

  return {
    rootCm,
    hipsCm,
    headCm,
    eyeCm,
    crownCm,
    shoulderLCm,
    elbowLCm,
    handLCm,
    palmLCm,
    tipLCm,
    shoulderRCm,
    elbowRCm,
    handRCm,
    palmRCm,
    tipRCm,
    footLCm,
    soleLCm,
    footRCm,
    soleRCm,
    handLQuat: [qL.x, qL.y, qL.z, qL.w],
    handRQuat: [qR.x, qR.y, qR.z, qR.w],
    torsoWorldMatrix: mTorso,
    minCm,
    maxCm,
  };
}

// ---------- Analytic Two-Bone Arm IK (with Bounded Torso Assist & Zero Bone Stretching) ----------

export interface ArmIkSolveResult {
  solved: boolean;
  reachFailed: boolean;
  residualCm: number;
  hand: 'left' | 'right';
  targetCm: Vec3Cm;
  effectorCm: Vec3Cm;
}

function solveAnalyticArmInTorsoSpace(
  shoulderLocal: THREE.Vector3,
  targetLocal: THREE.Vector3,
  hand: 'left' | 'right',
  l1: number,
  l2: number,
  restArmZ: number
): { ax: number; ay: number; az: number; ex: number } {
  const s = hand === 'left' ? 1 : -1;
  const d = new THREE.Vector3().subVectors(targetLocal, shoulderLocal);
  const rawDist = d.length();
  const minDist = Math.abs(l1 - l2) + 0.025;
  const maxDist = l1 + l2 - 0.002;
  const dist = clampNum(rawDist, minDist, maxDist);

  const dir = rawDist > 1e-5 ? d.clone().divideScalar(rawDist) : new THREE.Vector3(0, -1, 0);

  // Natural R15 elbow pole: slightly outward, down, and behind the torso
  const pole = new THREE.Vector3(s * 0.62, -0.35, -0.78).normalize();
  const poleOrtho = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (poleOrtho.lengthSq() < 1e-5) {
    poleOrtho.set(s, 0, -0.2).normalize();
  } else {
    poleOrtho.normalize();
  }

  const cosAlpha = clampNum((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
  const u1 = dir.clone().multiplyScalar(cosAlpha).addScaledVector(poleOrtho, sinAlpha).normalize();

  const cosBeta = clampNum((l1 * l1 + l2 * l2 - dist * dist) / (2 * l1 * l2), -1, 1);
  const phi = Math.PI - Math.acos(cosBeta); // 0 = straight, + = elbow bends forward
  const ex = clampNum(-phi, -2.22, -0.02);

  const elbowPos = u1.clone().multiplyScalar(l1);
  const wristPos = dir.clone().multiplyScalar(dist);
  const u2 = wristPos.sub(elbowPos).normalize();

  // In lumi.ts, local -Y is down the upper arm, and eX < 0 bends the forearm toward local +Z
  const yAxis = u1.clone().negate();
  const zProj = u2.clone().addScaledVector(u1, -u2.dot(u1));
  const zAxis = zProj.lengthSq() > 1e-5 ? zProj.normalize() : poleOrtho.clone().negate().normalize();
  const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis);
  if (xAxis.lengthSq() < 1e-5) {
    xAxis.set(1, 0, 0);
  } else {
    xAxis.normalize();
  }
  zAxis.crossVectors(xAxis, yAxis).normalize();

  const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  const euler = new THREE.Euler(0, 0, 0, 'XYZ').setFromRotationMatrix(basis, 'XYZ');

  // lumi.ts negates aRz on the right arm (s = -1)
  const ax = Number.isFinite(euler.x) ? clampNum(euler.x, -2.92, 1.32) : 0;
  const ay = Number.isFinite(euler.y) ? clampNum(euler.y, -1.08, 1.08) : 0;
  const az = Number.isFinite(euler.z) ? clampNum(s * euler.z, -0.7, 2.15) : restArmZ;
  return { ax, ay, az, ex };
}

function evalArmEffectorLocal(
  shoulderLocal: THREE.Vector3,
  hand: 'left' | 'right',
  ax: number,
  ay: number,
  az: number,
  ex: number,
  hx: number,
  effY: number,
  effZ: number
): THREE.Vector3 {
  const s = hand === 'left' ? 1 : -1;
  const mA = composeLocal(shoulderLocal.x, shoulderLocal.y, shoulderLocal.z, ax, ay, s * az);
  const mE = mA.multiply(composeLocal(0, -R15_UPPER_ARM_LEN, 0, ex, 0, 0));
  const mH = mE.multiply(composeLocal(0, -R15_FOREARM_LEN, 0, hx, 0, 0));
  return new THREE.Vector3(0, effY, effZ).applyMatrix4(mH);
}

export function solveTwoBoneArmIkOnPose(
  member: EpisodeCastMember,
  positionCm: Vec3Cm,
  yawDeg: number,
  pose: PoseParams,
  hand: 'left' | 'right',
  targetCm: Vec3Cm,
  ikWeight: number,
  mode: 'tip' | 'palm' = 'tip',
  allowTorsoAssist = true
): { pose: PoseParams; result: ArmIkSolveResult } {
  const w = clamp01Num(ikWeight);
  const next: PoseParams = { ...pose };
  const spec = BODY_PROFILE_SPECS[sanitizeBodyProfile(member.snapshotConfig.bodyProfile)];
  const s = hand === 'left' ? 1 : -1;
  const effY = mode === 'tip' ? R15_TIP_OFFSET_Y : R15_PALM_OFFSET_Y;
  const effZ = mode === 'tip' ? R15_TIP_OFFSET_Z : R15_PALM_OFFSET_Z;
  const effLen = Math.hypot(effY, effZ);
  const l1 = R15_UPPER_ARM_LEN;
  const l2 = R15_FOREARM_LEN + effLen;
  const hxDesired = mode === 'tip' ? 0.22 : 0.05;

  if (w <= 0.01) {
    const fk0 = computeActorRigFK(member, positionCm, yawDeg, next);
    const eff0 = hand === 'left' ? (mode === 'tip' ? fk0.tipLCm : fk0.palmLCm) : mode === 'tip' ? fk0.tipRCm : fk0.palmRCm;
    return {
      pose: next,
      result: {
        solved: false,
        reachFailed: false,
        residualCm: Math.hypot(targetCm.x - eff0.x, targetCm.y - eff0.y, targetCm.z - eff0.z),
        hand,
        targetCm,
        effectorCm: eff0,
      },
    };
  }

  // Optional bounded torso lean + slight balanced knee dip when target is beyond comfortable standing reach
  if (allowTorsoAssist) {
    const fkPre = computeActorRigFK(member, positionCm, yawDeg, next);
    const shPre = hand === 'left' ? fkPre.shoulderLCm : fkPre.shoulderRCm;
    const rawDistCm = Math.hypot(targetCm.x - shPre.x, targetCm.y - shPre.y, targetCm.z - shPre.z);
    const maxArmCm = rigToCm(l1 + l2);
    if (rawDistCm > maxArmCm * 0.84) {
      const dx = targetCm.x - positionCm.x;
      const dz = targetCm.z - positionCm.z;
      const horiz = Math.hypot(dx, dz);
      const actorYawRad = THREE.MathUtils.degToRad(yawDeg);
      const fwdX = Math.sin(actorYawRad);
      const fwdZ = Math.cos(actorYawRad);
      const rightX = -Math.cos(actorYawRad); // +X is actor left, -X is actor right
      const rightZ = Math.sin(actorYawRad);
      const relFwd = dx * fwdX + dz * fwdZ;
      const relLeft = -(dx * rightX + dz * rightZ);

      let relYaw = Math.atan2(relLeft, Math.max(10, Math.abs(relFwd)));
      if (relFwd < -15) relYaw = Math.sign(relLeft || s) * 0.72;
      const deficitRatio = clamp01Num((rawDistCm - maxArmCm * 0.78) / 48);

      const targetTy = clampNum(relYaw * 0.65, -0.68, 0.68);
      const isLow = targetCm.y < fkPre.shoulderLCm.y - 25;
      const targetTx = isLow ? clampNum(0.32 + deficitRatio * 0.68, 0.25, 1.02) : clampNum(deficitRatio * 0.42, 0, 0.48);
      const targetTz = clampNum(-Math.sign(relLeft) * Math.min(0.24, (Math.abs(relLeft) / Math.max(40, horiz)) * 0.28), -0.26, 0.26);

      next.tx = lerpNum(next.tx ?? 0, targetTx, w * 0.92);
      next.ty = lerpNum(next.ty ?? 0, targetTy, w * 0.88);
      next.tz = lerpNum(next.tz ?? 0, targetTz, w * 0.75);

      // Balanced knee dip for low targets (e.g., Y=64 cm alarm on nightstand)
      if (targetCm.y < 82 && rawDistCm > maxArmCm * 0.9) {
        const dipAmt = clamp01Num((82 - targetCm.y) / 42) * deficitRatio;
        const dipY = -dipAmt * 0.24;
        next.y = Math.min(next.y ?? 0, lerpNum(next.y ?? 0, dipY, w * 0.9));
        const kneeBend = dipAmt * 0.58 * w;
        next.kL = Math.max(next.kL ?? 0, kneeBend);
        next.kR = Math.max(next.kR ?? 0, kneeBend);
        next.lL = Math.min(next.lL ?? 0, -kneeBend * 0.55);
        next.lR = Math.min(next.lR ?? 0, -kneeBend * 0.55);
        next.fLx = lerpNum(next.fLx ?? 0, -kneeBend * 0.35, w * 0.8);
        next.fRx = lerpNum(next.fRx ?? 0, -kneeBend * 0.35, w * 0.8);
      }

      // Counter-pitch head slightly so character looks at the target naturally while leaning
      const ang = computeLocalLookAngles(positionCm, yawDeg, 128, targetCm);
      next.hx = lerpNum(next.hx ?? 0, clampNum(ang.pitchRad - (next.tx ?? 0) * 0.52, -0.45, 0.42), w * 0.82);
      next.hy = lerpNum(next.hy ?? 0, clampNum(ang.yawRad - (next.ty ?? 0) * 0.6, -0.82, 0.82), w * 0.82);
    }
  }

  const fkTorso = computeActorRigFK(member, positionCm, yawDeg, next);
  const invTorso = _mTmp.copy(fkTorso.torsoWorldMatrix).invert();
  const targetRig = new THREE.Vector3(cmToRig(targetCm.x), cmToRig(targetCm.y), cmToRig(targetCm.z));
  const targetLocal = targetRig.applyMatrix4(invTorso);
  const shoulderLocal = new THREE.Vector3(s * spec.armPivotX, R15_SHOULDER_Y, 0);

  let { ax, ay, az, ex } = solveAnalyticArmInTorsoSpace(shoulderLocal, targetLocal, hand, l1, l2, spec.restArmZ);

  // Bounded coordinate-descent polish in torso space (eliminates any XYZ Euler gimbal error while strictly honoring joint limits)
  const stepSizes = [0.22, 0.1, 0.045, 0.02];
  let bestErrSq = evalArmEffectorLocal(shoulderLocal, hand, ax, ay, az, ex, hxDesired, effY, effZ).distanceToSquared(targetLocal);
  if (bestErrSq > 0.002) {
    for (const step of stepSizes) {
      for (let iter = 0; iter < 3; iter++) {
        let improved = false;
        const candidates: Array<[number, number, number, number]> = [
          [ax + step, ay, az, ex],
          [ax - step, ay, az, ex],
          [ax, ay + step, az, ex],
          [ax, ay - step, az, ex],
          [ax, ay, az + step, ex],
          [ax, ay, az - step, ex],
          [ax, ay, az, ex + step],
          [ax, ay, az, ex - step],
        ];
        for (const [cx, cy, cz, cex] of candidates) {
          const cax = clampNum(cx, -2.92, 1.32);
          const cay = clampNum(cy, -1.08, 1.08);
          const caz = clampNum(cz, -0.7, 2.15);
          const cEx = clampNum(cex, -2.22, -0.02);
          const errSq = evalArmEffectorLocal(shoulderLocal, hand, cax, cay, caz, cEx, hxDesired, effY, effZ).distanceToSquared(targetLocal);
          if (errSq + 1e-6 < bestErrSq) {
            bestErrSq = errSq;
            ax = cax;
            ay = cay;
            az = caz;
            ex = cEx;
            improved = true;
          }
        }
        if (!improved) break;
      }
    }
  }

  // Blend solved joint angles with underlying pose via quaternion slerp
  const curAx = hand === 'left' ? next.aLx ?? 0 : next.aRx ?? 0;
  const curAy = hand === 'left' ? next.aLy ?? 0 : next.aRy ?? 0;
  const curAz = hand === 'left' ? next.aLz ?? spec.restArmZ : next.aRz ?? spec.restArmZ;
  const qCur = new THREE.Quaternion().setFromEuler(new THREE.Euler(curAx, curAy, s * curAz, 'XYZ'));
  const qTgt = new THREE.Quaternion().setFromEuler(new THREE.Euler(ax, ay, s * az, 'XYZ'));
  qCur.slerp(qTgt, w);
  const eBlend = new THREE.Euler(0, 0, 0, 'XYZ').setFromQuaternion(qCur, 'XYZ');

  if (hand === 'left') {
    next.aLx = eBlend.x;
    next.aLy = eBlend.y;
    next.aLz = eBlend.z;
    next.eLx = lerpNum(next.eLx ?? 0, ex, w);
    next.eLy = lerpNum(next.eLy ?? 0, 0, w);
    next.eLz = lerpNum(next.eLz ?? 0, 0, w);
    next.hLx = lerpNum(next.hLx ?? 0, hxDesired, w);
  } else {
    next.aRx = eBlend.x;
    next.aRy = eBlend.y;
    next.aRz = -eBlend.z;
    next.eRx = lerpNum(next.eRx ?? 0, ex, w);
    next.eRy = lerpNum(next.eRy ?? 0, 0, w);
    next.eRz = lerpNum(next.eRz ?? 0, 0, w);
    next.hRx = lerpNum(next.hRx ?? 0, hxDesired, w);
  }

  const clamped = clampPoseJointLimits(next);
  const fkFinal = computeActorRigFK(member, positionCm, yawDeg, clamped);
  const effFinal =
    hand === 'left'
      ? mode === 'tip'
        ? fkFinal.tipLCm
        : fkFinal.palmLCm
      : mode === 'tip'
      ? fkFinal.tipRCm
      : fkFinal.palmRCm;
  const residualCm = Math.hypot(targetCm.x - effFinal.x, targetCm.y - effFinal.y, targetCm.z - effFinal.z);

  return {
    pose: clamped,
    result: {
      solved: w > 0.15,
      reachFailed: w >= 0.85 && residualCm > 12,
      residualCm: Number(residualCm.toFixed(2)),
      hand,
      targetCm,
      effectorCm: effFinal,
    },
  };
}

// ---------- Waypoint Path Evaluation & Swept Collision ----------

function sampleWaypointPath(
  startPos: Vec3Cm,
  startYawDeg: number,
  waypoints: NonNullable<ShotCastPlacement3D['pathWaypointsCm']>,
  shotStartSec: number,
  shotEndSec: number,
  evalTimeSec: number
): { posCm: Vec3Cm; yawDeg: number } {
  if (waypoints.length === 0) return { posCm: startPos, yawDeg: startYawDeg };
  const pts: Array<{ x: number; y: number; z: number; yawDeg?: number; timeSec?: number }> = [];
  const first = waypoints[0];
  if (Math.hypot(first.x - startPos.x, first.z - startPos.z) > 2) {
    pts.push({ x: startPos.x, y: startPos.y, z: startPos.z, yawDeg: startYawDeg, timeSec: 0 });
  }
  for (const wp of waypoints) {
    pts.push({
      x: wp.x,
      y: wp.y ?? startPos.y,
      z: wp.z,
      yawDeg: wp.yawDeg,
      timeSec: wp.timeSec,
    });
  }
  if (pts.length === 1) {
    return {
      posCm: { x: pts[0].x, y: pts[0].y, z: pts[0].z },
      yawDeg: pts[0].yawDeg ?? startYawDeg,
    };
  }

  const localT = clampNum(evalTimeSec - shotStartSec, 0, Math.max(0.001, shotEndSec - shotStartSec));
  const dur = Math.max(0.001, shotEndSec - shotStartSec);
  const allHaveTimes = pts.every((p) => typeof p.timeSec === 'number' && Number.isFinite(p.timeSec));

  if (allHaveTimes) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const t0 = a.timeSec!;
      const t1 = Math.max(t0 + 0.001, b.timeSec!);
      if (localT <= t1 || i === pts.length - 2) {
        const u = clamp01Num((localT - t0) / (t1 - t0));
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segYaw = Math.hypot(dx, dz) > 1 ? THREE.MathUtils.radToDeg(Math.atan2(dx, dz)) : startYawDeg;
        const yawA = a.yawDeg ?? segYaw;
        const yawB = b.yawDeg ?? segYaw;
        return {
          posCm: { x: lerpNum(a.x, b.x, u), y: lerpNum(a.y, b.y, u), z: lerpNum(a.z, b.z, u) },
          yawDeg: lerpAngleDeg(yawA, yawB, u),
        };
      }
    }
  }

  // Arc-length parameterization across shot duration with gentle ease-in/out
  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
    segLens.push(l);
    totalLen += l;
  }
  if (totalLen < 0.5) {
    const last = pts[pts.length - 1];
    return { posCm: { x: last.x, y: last.y, z: last.z }, yawDeg: last.yawDeg ?? startYawDeg };
  }
  const targetDist = applyWorldEasing(localT / dur, 'ease_in_out') * totalLen;
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    const l = segLens[i];
    if (acc + l >= targetDist || i === segLens.length - 1) {
      const u = l > 0.001 ? clamp01Num((targetDist - acc) / l) : 1;
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segYaw = Math.hypot(dx, dz) > 1 ? THREE.MathUtils.radToDeg(Math.atan2(dx, dz)) : startYawDeg;
      const nextSegYaw =
        i + 1 < segLens.length && segLens[i + 1] > 1
          ? THREE.MathUtils.radToDeg(Math.atan2(pts[i + 2].x - b.x, pts[i + 2].z - b.z))
          : b.yawDeg ?? segYaw;
      const yaw = u > 0.72 ? lerpAngleDeg(segYaw, nextSegYaw, (u - 0.72) / 0.28) : segYaw;
      return {
        posCm: { x: lerpNum(a.x, b.x, u), y: lerpNum(a.y, b.y, u), z: lerpNum(a.z, b.z, u) },
        yawDeg: b.yawDeg !== undefined && i === segLens.length - 1 && u > 0.75 ? lerpAngleDeg(yaw, b.yawDeg, (u - 0.75) / 0.25) : yaw,
      };
    }
    acc += l;
  }
  const last = pts[pts.length - 1];
  return { posCm: { x: last.x, y: last.y, z: last.z }, yawDeg: last.yawDeg ?? startYawDeg };
}

function lerpAngleDeg(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180;
  return a + diff * clamp01Num(t);
}

function sweepActorPosition2D(
  fromPos: Vec3Cm,
  toPos: Vec3Cm,
  radiusCm: number,
  actorHeightCm: number,
  colliders: WorldColliderBox[],
  ignoredInstanceIds: Set<string>
): { posCm: Vec3Cm; blocked: boolean; blockedBy: string[] } {
  const dx = toPos.x - fromPos.x;
  const dz = toPos.z - fromPos.z;
  const totalDist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(totalDist / 7));
  let cx = fromPos.x;
  let cz = fromPos.z;
  const blockedSet = new Set<string>();

  for (let s = 1; s <= steps; s++) {
    const u = s / steps;
    const stepX = lerpNum(fromPos.x, toPos.x, u);
    const stepZ = lerpNum(fromPos.z, toPos.z, u);
    const stepY = lerpNum(fromPos.y, toPos.y, u);
    // Move incrementally from previous resolved position so a closed door stops traversal cleanly
    const incX = stepX - lerpNum(fromPos.x, toPos.x, (s - 1) / steps);
    const incZ = stepZ - lerpNum(fromPos.z, toPos.z, (s - 1) / steps);
    cx += incX;
    cz += incZ;

    const minY = stepY + 8;
    const maxY = stepY + actorHeightCm - 10;

    for (let iter = 0; iter < 4; iter++) {
      for (const box of colliders) {
        if (!box.solid) continue;
        if (box.instanceId && ignoredInstanceIds.has(box.instanceId)) continue;
        if (box.maxYCm <= minY || box.minYCm >= maxY) continue;
        const hit = resolveCircleVsObb2D(cx, cz, radiusCm, box);
        if (hit) {
          cx += hit.pushX;
          cz += hit.pushZ;
          if (hit.penetration > 0.5) {
            blockedSet.add(box.instanceId || box.id);
          }
        }
      }
    }
  }

  const lostDist = Math.hypot(toPos.x - cx, toPos.z - cz);
  const blocked = lostDist > 8 && blockedSet.size > 0;
  return {
    posCm: { x: Number(cx.toFixed(2)), y: toPos.y, z: Number(cz.toFixed(2)) },
    blocked,
    blockedBy: Array.from(blockedSet),
  };
}

// ---------- Integrated P2.3 Pipeline Frame Evaluator ----------

export interface EvaluatedWorldActorFrame extends EvaluatedActorFrame {
  metricsCm: ActorRigMetricsCm;
  fk: ActorRigFK;
  blocked: boolean;
  blockedBy: string[];
  reachFailed: boolean;
  ikResults: ArmIkSolveResult[];
  seatedPropInstanceId: string | null;
}

export interface EvaluatedWorldProductionFrame extends Omit<EvaluatedProductionFrame, 'actors'> {
  actors: EvaluatedWorldActorFrame[];
  world: EvaluatedWorldState;
  flatShots: FlattenedProductionShot[];
}

function findPlacementInShot(
  shot: FlattenedProductionShot,
  actorId: string
): ShotCastPlacement3D | undefined {
  return (shot.shot.castPlacements ?? []).find(
    (p) => (p.actorId?.trim() || p.castId) === actorId
  );
}

/**
 * Runs the exact PDF p. 4 evaluation pipeline deterministically from episode time:
 * 1. episode time -> 2. location/prop state -> 3. base motion + expression ->
 * 4. root/path & swept collision -> 5. IK & contact -> 6. world transforms (FK + attached props).
 */
export function evaluateWorldProductionFrame(
  episode: KiboverseEpisodeRecord | null,
  rawTimeSec: number,
  options?: {
    missingAssetKeys?: Set<string>;
  }
): EvaluatedWorldProductionFrame {
  const baseFrame = evaluateProductionFrame(episode, rawTimeSec);
  const flatShots = episode ? flattenEpisodeShots(episode.scenes) : [];
  const shotSpans = flatShots.map((fs) => ({
    shotId: fs.shot.id,
    startSec: fs.startSec,
    endSec: fs.endSec,
  }));

  const locationRef = baseFrame.activeShot?.locationId || baseFrame.activeShot?.world3DRef || null;
  const world = evaluateWorldState(episode?.world, locationRef, baseFrame.timeSec, shotSpans, {
    missingAssetKeys: options?.missingAssetKeys,
  });

  if (!episode || !baseFrame.activeShot) {
    return {
      ...baseFrame,
      actors: [],
      world,
      flatShots,
    };
  }

  const activeShot = baseFrame.activeShot;
  const activeShotIdx = flatShots.findIndex((fs) => fs.shot.id === activeShot.shot.id);
  const allMotionCues = collectAllNormalizedMotionCues(episode, flatShots);
  const hasWorld = Boolean(world.location);

  // Track resolved end-of-shot positions across contiguous preceding shots (so waypoint travel carries across cuts!)
  const prevEndTransform = new Map<string, { posCm: Vec3Cm; yawDeg: number }>();
  if (hasWorld && activeShotIdx > 0) {
    let prevEndSec = 0;
    for (let i = 0; i < activeShotIdx; i++) {
      const fs = flatShots[i];
      const isContiguous = i > 0 && Math.abs(fs.startSec - prevEndSec) <= 0.05;
      const fsLocRef = fs.locationId || fs.world3DRef || null;
      const fsWorld = evaluateWorldState(episode.world, fsLocRef, fs.endSec, shotSpans);
      const nextMap = new Map<string, { posCm: Vec3Cm; yawDeg: number }>();
      for (const pl of fs.shot.castPlacements ?? []) {
        const actorId = (pl.actorId?.trim() || pl.castId).trim();
        const prev = isContiguous ? prevEndTransform.get(actorId) : undefined;
        const startPos = pl.positionCm
          ? { x: pl.positionCm.x, y: pl.positionCm.y ?? 0, z: pl.positionCm.z }
          : prev
          ? { ...prev.posCm }
          : { x: 0, y: 0, z: 0 };
        const startYaw = pl.yawDeg ?? pl.facingDeg ?? prev?.yawDeg ?? 0;
        if (pl.pathWaypointsCm && pl.pathWaypointsCm.length > 0) {
          const sampled = sampleWaypointPath(startPos, startYaw, pl.pathWaypointsCm, fs.startSec, fs.endSec, fs.endSec);
          const member = episode.cast.find((c) => c.castId === pl.castId);
          const metrics = member ? measureActorRigMetrics(member) : { capsuleRadiusCm: 25, heightCm: 168 };
          const swept = sweepActorPosition2D(startPos, sampled.posCm, metrics.capsuleRadiusCm, metrics.heightCm, fsWorld.colliders, new Set());
          nextMap.set(actorId, { posCm: swept.posCm, yawDeg: sampled.yawDeg });
        } else {
          nextMap.set(actorId, { posCm: startPos, yawDeg: startYaw });
        }
      }
      prevEndTransform.clear();
      nextMap.forEach((v, k) => prevEndTransform.set(k, v));
      prevEndSec = fs.endSec;
    }
  }

  const isContiguousActive =
    activeShotIdx > 0 && Math.abs(activeShot.startSec - flatShots[activeShotIdx - 1].endSec) <= 0.05;

  // Step 4: Waypoint pathing & swept collision for each actor
  const workingActors: Array<{
    base: EvaluatedActorFrame;
    placement: ShotCastPlacement3D | undefined;
    metrics: ActorRigMetricsCm;
    posCm: Vec3Cm;
    yawDeg: number;
    pose: PoseParams;
    blocked: boolean;
    blockedBy: string[];
    seatedPropInstanceId: string | null;
    ignoredColliders: Set<string>;
    actorCues: NormalizedMotionCue[];
  }> = [];

  for (const af of baseFrame.actors) {
    const metrics = measureActorRigMetrics(af.member);
    const pl = findPlacementInShot(activeShot, af.actorId);
    const actorCues = allMotionCues.filter((c) => c.actorId === af.actorId);
    const prev = isContiguousActive ? prevEndTransform.get(af.actorId) : undefined;

    const ignoredColliders = new Set<string>();
    // Ignore props carried by this actor
    for (const pr of world.props) {
      if (pr.state.ownerActorId === af.actorId) ignoredColliders.add(pr.instanceId);
    }

    // Detect active seat interaction (sit / stand_up)
    let seatedPropInstanceId: string | null = null;
    const activeSitCue = actorCues.find(
      (c) =>
        (c.motionId === 'sit' || c.motionId === 'stand_up') &&
        baseFrame.timeSec >= c.startSec &&
        baseFrame.timeSec <= c.endSec
    );
    const heldSitCue = [...actorCues]
      .filter((c) => c.motionId === 'sit' && c.endSec <= baseFrame.timeSec)
      .sort((a, b) => b.endSec - a.endSec)[0];
    const laterStandCue = [...actorCues]
      .filter((c) => c.motionId === 'stand_up' && c.endSec <= baseFrame.timeSec)
      .sort((a, b) => b.endSec - a.endSec)[0];
    const isSeated =
      Boolean(activeSitCue) ||
      (Boolean(heldSitCue) && (!laterStandCue || laterStandCue.endSec < heldSitCue.endSec));

    if (isSeated) {
      const targetPid =
        activeSitCue?.targetRef?.propInstanceId ??
        heldSitCue?.targetRef?.propInstanceId ??
        pl?.targetPropInstanceId ??
        null;
      if (targetPid && world.propsById[targetPid]) {
        seatedPropInstanceId = targetPid;
        ignoredColliders.add(targetPid);
      } else {
        // Also ignore nearest chair if sitting right on it
        for (const pr of world.props) {
          if (pr.category === 'chair' || pr.category === 'bed') {
            if (Math.hypot(pr.positionCm.x - af.positionCm.x, pr.positionCm.z - af.positionCm.z) < 55) {
              seatedPropInstanceId = pr.instanceId;
              ignoredColliders.add(pr.instanceId);
              break;
            }
          }
        }
      }
    }

    let posCm: Vec3Cm = { ...af.positionCm };
    let yawDeg = af.yawDeg;
    let blocked = false;
    let blockedBy: string[] = [];

    if (hasWorld) {
      const startPos = pl?.positionCm
        ? { x: pl.positionCm.x, y: pl.positionCm.y ?? 0, z: pl.positionCm.z }
        : prev
        ? { ...prev.posCm }
        : { ...af.positionCm };
      const startYaw = pl?.yawDeg ?? pl?.facingDeg ?? prev?.yawDeg ?? af.yawDeg;

      if (pl?.pathWaypointsCm && pl.pathWaypointsCm.length > 0) {
        const sampled = sampleWaypointPath(
          startPos,
          startYaw,
          pl.pathWaypointsCm,
          activeShot.startSec,
          activeShot.endSec,
          baseFrame.timeSec
        );
        const swept = sweepActorPosition2D(
          startPos,
          sampled.posCm,
          metrics.capsuleRadiusCm,
          metrics.heightCm,
          world.colliders,
          ignoredColliders
        );
        posCm = swept.posCm;
        yawDeg = sampled.yawDeg;
        blocked = swept.blocked;
        blockedBy = swept.blockedBy;
      } else {
        // Sweep from shot start position to root-motion displaced position
        const desiredPos = pl?.positionCm ? af.positionCm : prev ? { x: prev.posCm.x + (af.positionCm.x - (baseFrame.continuity[af.actorId]?.positionCm.x ?? prev.posCm.x)), y: prev.posCm.y, z: prev.posCm.z + (af.positionCm.z - (baseFrame.continuity[af.actorId]?.positionCm.z ?? prev.posCm.z)) } : af.positionCm;
        const swept = sweepActorPosition2D(
          startPos,
          desiredPos,
          metrics.capsuleRadiusCm,
          metrics.heightCm,
          world.colliders,
          ignoredColliders
        );
        posCm = swept.posCm;
        if (!pl?.yawDeg && pl?.facingDeg === undefined && prev) {
          yawDeg = prev.yawDeg;
        }
        blocked = swept.blocked;
        blockedBy = swept.blockedBy;
      }

      // Snap walkable height unless airborne
      if (af.groundingMode !== 'airborne') {
        const floorY = sampleWalkableHeightCm(world.location, posCm.x, posCm.z);
        posCm = { ...posCm, y: floorY };
      }
    }

    workingActors.push({
      base: af,
      placement: pl,
      metrics,
      posCm,
      yawDeg,
      pose: { ...af.pose },
      blocked,
      blockedBy,
      seatedPropInstanceId,
      ignoredColliders,
      actorCues,
    });
  }

  // Actor-vs-actor separation (3 light iterations, never pushing inside walls)
  if (hasWorld && workingActors.length >= 2) {
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < workingActors.length; i++) {
        for (let j = i + 1; j < workingActors.length; j++) {
          const a = workingActors[i];
          const b = workingActors[j];
          if (!a.base.visible || !b.base.visible) continue;
          if (Math.abs(a.posCm.y - b.posCm.y) > 130) continue;
          const dx = b.posCm.x - a.posCm.x;
          const dz = b.posCm.z - a.posCm.z;
          const dist = Math.hypot(dx, dz);
          const minDist = a.metrics.capsuleRadiusCm + b.metrics.capsuleRadiusCm + 4;
          if (dist < minDist) {
            const nx = dist > 1e-4 ? dx / dist : 1;
            const nz = dist > 1e-4 ? dz / dist : 0;
            const push = (minDist - dist) * 0.5;
            a.posCm = { ...a.posCm, x: a.posCm.x - nx * push, z: a.posCm.z - nz * push };
            b.posCm = { ...b.posCm, x: b.posCm.x + nx * push, z: b.posCm.z + nz * push };
          }
        }
      }
    }
    // Re-clamp against static world colliders
    for (const a of workingActors) {
      const clamped = sweepActorPosition2D(a.posCm, a.posCm, a.metrics.capsuleRadiusCm, a.metrics.heightCm, world.colliders, a.ignoredColliders);
      a.posCm = clamped.posCm;
      if (clamped.blocked) {
        a.blocked = true;
        a.blockedBy = Array.from(new Set([...a.blockedBy, ...clamped.blockedBy]));
      }
    }
  }

  // Step 5: Seat alignment, arm IK & foot grounding
  const finalActors: EvaluatedWorldActorFrame[] = [];
  const fkByActorId = new Map<string, ActorRigFK>();

  for (const wa of workingActors) {
    let pose = { ...wa.pose };
    const ikResults: ArmIkSolveResult[] = [];
    let reachFailed = false;
    const spec = BODY_PROFILE_SPECS[sanitizeBodyProfile(wa.base.member.snapshotConfig.bodyProfile)];

    // 5a. Seat height alignment (pelvis matches chair/bed seat surface, feet stay on floor)
    if (wa.seatedPropInstanceId && world.propsById[wa.seatedPropInstanceId]) {
      const prop = world.propsById[wa.seatedPropInstanceId];
      const seatAnchor =
        Object.values(prop.anchorsWorld).find((a) => a.anchor.type === 'seat') ?? null;
      const seatY = seatAnchor ? seatAnchor.positionCm.y : prop.worldMaxCm.y * 0.5;
      const sitCue = wa.actorCues.find(
        (c) => c.motionId === 'sit' && baseFrame.timeSec >= c.startSec && baseFrame.timeSec <= c.endSec
      );
      const standCue = wa.actorCues.find(
        (c) => c.motionId === 'stand_up' && baseFrame.timeSec >= c.startSec && baseFrame.timeSec <= c.endSec
      );
      let sitWeight = 1;
      if (sitCue) {
        sitWeight = applyWorldEasing((baseFrame.timeSec - sitCue.startSec) / Math.max(0.1, sitCue.endSec - sitCue.startSec), 'ease_in_out');
      } else if (standCue) {
        sitWeight = 1 - applyWorldEasing((baseFrame.timeSec - standCue.startSec) / Math.max(0.1, standCue.endSec - standCue.startSec), 'ease_in_out');
      }
      if (sitWeight > 0.05) {
        const targetHipsRigY = cmToRig(seatY - wa.posCm.y + 4); // slight thigh cushion thickness
        const desiredOffsetY = targetHipsRigY - spec.hipsY;
        pose.y = lerpNum(pose.y ?? 0, desiredOffsetY, sitWeight);
        // Ensure clean seated thigh/knee bend so feet rest near floor
        pose.lL = lerpNum(pose.lL ?? 0, -1.42, sitWeight * 0.75);
        pose.lR = lerpNum(pose.lR ?? 0, -1.42, sitWeight * 0.75);
        pose.kL = lerpNum(pose.kL ?? 0, 1.48, sitWeight * 0.75);
        pose.kR = lerpNum(pose.kR ?? 0, 1.48, sitWeight * 0.75);
        pose.fLx = lerpNum(pose.fLx ?? 0, -0.06, sitWeight * 0.75);
        pose.fRx = lerpNum(pose.fRx ?? 0, -0.06, sitWeight * 0.75);
      }
    }

    // 5b. Two-bone arm IK from active world prop cues
    const actorInteractions: ActivePropCueInteraction[] = world.activeInteractions.filter(
      (ix) => ix.actorId === wa.base.actorId && ix.ikEnabled
    );
    const solvedHands = new Set<'left' | 'right'>();

    for (const ix of actorInteractions) {
      const prop = world.propsById[ix.targetInstanceId];
      if (!prop || !prop.visible) continue;
      const anchorEntry =
        (ix.anchorId && prop.anchorsWorld[ix.anchorId]) ||
        Object.values(prop.anchorsWorld)[0] ||
        null;
      const targetCm: Vec3Cm = anchorEntry
        ? { ...anchorEntry.positionCm }
        : {
            x: prop.positionCm.x,
            y: prop.positionCm.y + prop.dimensionsCm.y * (ix.operation === 'press' ? 0.98 : 0.6),
            z: prop.positionCm.z,
          };
      // If pressing an alarm button, track slight depression at contact
      if (ix.operation === 'press' && prop.category === 'alarm_clock') {
        targetCm.y -= (prop.state.pressedRatio ?? 0) * 1.8;
      }
      const hand = ix.hand;
      if (solvedHands.has(hand)) continue;
      const mode: 'tip' | 'palm' = ix.operation === 'attach' || ix.operation === 'detach' ? 'palm' : 'tip';
      const solved = solveTwoBoneArmIkOnPose(
        wa.base.member,
        wa.posCm,
        wa.yawDeg,
        pose,
        hand,
        targetCm,
        ix.ikWeight,
        mode,
        true
      );
      pose = solved.pose;
      ikResults.push(solved.result);
      solvedHands.add(hand);
      if (solved.result.reachFailed) reachFailed = true;
    }

    // 5c. Two-bone arm IK from motion cues carrying targetRef (propInstanceId or targetCm)
    for (const cue of wa.actorCues) {
      if (
        !cue.targetRef ||
        cue.targetRef.ikEnabled === false ||
        baseFrame.timeSec < cue.startSec ||
        baseFrame.timeSec > cue.endSec
      ) {
        continue;
      }
      if (cue.motionId !== 'reach' && cue.motionId !== 'point' && cue.motionId !== 'knock' && cue.motionId !== 'carry') {
        continue;
      }
      const hand: 'left' | 'right' = cue.targetRef.hand === 'left' ? 'left' : 'right';
      if (solvedHands.has(hand)) continue;

      let targetCm: Vec3Cm | null = null;
      if (cue.targetRef.propInstanceId && world.propsById[cue.targetRef.propInstanceId]) {
        const pr = world.propsById[cue.targetRef.propInstanceId];
        const aId = cue.targetRef.anchorId || cue.targetRef.anchor;
        const anc = (aId && pr.anchorsWorld[aId]) || Object.values(pr.anchorsWorld)[0];
        targetCm = anc ? { ...anc.positionCm } : { x: pr.positionCm.x, y: pr.positionCm.y + pr.dimensionsCm.y * 0.9, z: pr.positionCm.z };
      } else if (cue.targetRef.targetCm) {
        targetCm = { ...cue.targetRef.targetCm };
      }
      if (!targetCm) continue;
      if (cue.motionId === 'point') {
        // Pointing doesn't need to touch — aim smoothly without triggering reach_failed
        const w = cueEnvelopeWeight(baseFrame.timeSec, cue.startSec, cue.endSec, cue.blendInSec, cue.blendOutSec);
        const solved = solveTwoBoneArmIkOnPose(wa.base.member, wa.posCm, wa.yawDeg, pose, hand, targetCm, w * 0.78, 'tip', false);
        pose = solved.pose;
        solvedHands.add(hand);
        continue;
      }
      const w = cueEnvelopeWeight(baseFrame.timeSec, cue.startSec, cue.endSec, cue.blendInSec, cue.blendOutSec);
      const solved = solveTwoBoneArmIkOnPose(wa.base.member, wa.posCm, wa.yawDeg, pose, hand, targetCm, w, 'tip', true);
      pose = solved.pose;
      ikResults.push(solved.result);
      solvedHands.add(hand);
      if (solved.result.reachFailed) reachFailed = true;
    }

    // 5d. Grounding / foot-sole contact guard (skip when airborne or lying down)
    const isLying = wa.base.activeMotionIds.includes('lie_down') || wa.base.activeMotionIds.includes('wake_up');
    if (wa.base.groundingMode !== 'airborne' && !isLying) {
      const fkCheck = computeActorRigFK(wa.base.member, wa.posCm, wa.yawDeg, pose);
      const minSoleY = Math.min(fkCheck.soleLCm.y, fkCheck.soleRCm.y);
      const floorY = hasWorld ? sampleWalkableHeightCm(world.location, wa.posCm.x, wa.posCm.z) : wa.posCm.y;
      if (minSoleY < floorY - 0.35) {
        pose.y = (pose.y ?? 0) + cmToRig(floorY - minSoleY);
      } else if (!wa.seatedPropInstanceId && wa.base.groundingMode !== 'seated' && minSoleY > floorY + 0.8) {
        // Keep standing/walking feet planted without floating
        const isWalking =
          wa.base.activeMotionIds.includes('walk') ||
          wa.base.activeMotionIds.includes('walk_slow') ||
          wa.base.activeMotionIds.includes('run') ||
          wa.base.activeMotionIds.includes('sprint');
        if (!isWalking || minSoleY > floorY + 3.5) {
          pose.y = (pose.y ?? 0) - cmToRig(minSoleY - floorY);
        }
      }
      pose = clampPoseJointLimits(pose);
    }

    const fk = computeActorRigFK(wa.base.member, wa.posCm, wa.yawDeg, pose);
    fkByActorId.set(wa.base.actorId, fk);

    finalActors.push({
      ...wa.base,
      positionCm: {
        x: Number(wa.posCm.x.toFixed(2)),
        y: Number(wa.posCm.y.toFixed(2)),
        z: Number(wa.posCm.z.toFixed(2)),
      },
      rigPosition: [cmToRig(wa.posCm.x), cmToRig(wa.posCm.y), cmToRig(wa.posCm.z)],
      yawDeg: Number(wa.yawDeg.toFixed(2)),
      yawRad: THREE.MathUtils.degToRad(wa.yawDeg),
      pose,
      metricsCm: wa.metrics,
      fk,
      blocked: wa.blocked,
      blockedBy: wa.blockedBy,
      reachFailed,
      ikResults,
      seatedPropInstanceId: wa.seatedPropInstanceId,
    });
  }

  // Step 6: Sync attached (carried) props to their owning actor's hand socket
  for (const prop of world.props) {
    if (!prop.state.ownerActorId) continue;
    const ownerFk = fkByActorId.get(prop.state.ownerActorId);
    const ownerActor = finalActors.find((a) => a.actorId === prop.state.ownerActorId);
    if (!ownerFk || !ownerActor) continue;
    const isLeft = prop.state.ownerHand === 'left';
    const palm = isLeft ? ownerFk.palmLCm : ownerFk.palmRCm;
    const gripAnchor = Object.values(prop.anchorsWorld).find((a) => a.anchor.type === 'handGrip');
    const offsetY = gripAnchor ? gripAnchor.anchor.localPositionCm.y : prop.dimensionsCm.y * 0.5;
    prop.positionCm = {
      x: Number(palm.x.toFixed(2)),
      y: Number((palm.y - offsetY * 0.5).toFixed(2)),
      z: Number(palm.z.toFixed(2)),
    };
    prop.rotationDeg = { x: 0, y: ownerActor.yawDeg, z: 0 };
    const hx = prop.dimensionsCm.x * 0.5;
    const hz = prop.dimensionsCm.z * 0.5;
    prop.worldMinCm = { x: prop.positionCm.x - hx, y: prop.positionCm.y, z: prop.positionCm.z - hz };
    prop.worldMaxCm = {
      x: prop.positionCm.x + hx,
      y: prop.positionCm.y + prop.dimensionsCm.y,
      z: prop.positionCm.z + hz,
    };
  }

  return {
    ...baseFrame,
    actors: finalActors,
    world,
    flatShots,
  };
}
