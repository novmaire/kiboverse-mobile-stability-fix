import * as THREE from 'three';
import type { BodyDimensionsSpec } from './bodyProfile';

export interface R15GroupHierarchy {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  arms: [THREE.Group, THREE.Group];
  elbows: [THREE.Group, THREE.Group];
  hands: [THREE.Group, THREE.Group];
  legs: [THREE.Group, THREE.Group];
  knees: [THREE.Group, THREE.Group];
  feet: [THREE.Group, THREE.Group];
}

export interface R15SkeletonRig {
  boneRoot: THREE.Bone;
  boneHips: THREE.Bone;
  boneTorso: THREE.Bone;
  boneUpperArms: [THREE.Bone, THREE.Bone];
  boneLowerArms: [THREE.Bone, THREE.Bone];
  boneHands: [THREE.Bone, THREE.Bone];
  boneUpperLegs: [THREE.Bone, THREE.Bone];
  boneLowerLegs: [THREE.Bone, THREE.Bone];
  boneFeet: [THREE.Bone, THREE.Bone];
  bones: THREE.Bone[];
  skeleton: THREE.Skeleton;
  boneIndex: {
    root: number;
    hips: number;
    torso: number;
    leftUpperArm: number;
    leftLowerArm: number;
    leftHand: number;
    rightUpperArm: number;
    rightLowerArm: number;
    rightHand: number;
    leftUpperLeg: number;
    leftLowerLeg: number;
    leftFoot: number;
    rightUpperLeg: number;
    rightLowerLeg: number;
    rightFoot: number;
  };
  syncFromGroups: (groups: Omit<R15GroupHierarchy, 'root'>) => void;
  recalculateRestInverses: (spec: BodyDimensionsSpec) => void;
}

/**
 * Builds an R15 THREE.Bone hierarchy mirroring the rig's pivot structure and
 * computes root-local inverse bind matrices independent of root world/scale transforms.
 */
export function createR15SkeletonRig(
  root: THREE.Group,
  spec: BodyDimensionsSpec
): R15SkeletonRig {
  const boneRoot = new THREE.Bone();
  boneRoot.name = 'R15SkinnedRoot';
  root.add(boneRoot);

  const boneHips = new THREE.Bone();
  boneHips.name = 'BoneHips';
  boneRoot.add(boneHips);

  const boneTorso = new THREE.Bone();
  boneTorso.name = 'BoneTorso';
  boneHips.add(boneTorso);

  const boneUpperArms: [THREE.Bone, THREE.Bone] = [new THREE.Bone(), new THREE.Bone()];
  boneUpperArms[0].name = 'BoneLeftUpperArm';
  boneUpperArms[1].name = 'BoneRightUpperArm';
  boneTorso.add(boneUpperArms[0]);
  boneTorso.add(boneUpperArms[1]);

  const boneLowerArms: [THREE.Bone, THREE.Bone] = [new THREE.Bone(), new THREE.Bone()];
  boneLowerArms[0].name = 'BoneLeftLowerArm';
  boneLowerArms[1].name = 'BoneRightLowerArm';
  boneUpperArms[0].add(boneLowerArms[0]);
  boneUpperArms[1].add(boneLowerArms[1]);

  const boneHands: [THREE.Bone, THREE.Bone] = [new THREE.Bone(), new THREE.Bone()];
  boneHands[0].name = 'BoneLeftHand';
  boneHands[1].name = 'BoneRightHand';
  boneLowerArms[0].add(boneHands[0]);
  boneLowerArms[1].add(boneHands[1]);

  const boneUpperLegs: [THREE.Bone, THREE.Bone] = [new THREE.Bone(), new THREE.Bone()];
  boneUpperLegs[0].name = 'BoneLeftUpperLeg';
  boneUpperLegs[1].name = 'BoneRightUpperLeg';
  boneHips.add(boneUpperLegs[0]);
  boneHips.add(boneUpperLegs[1]);

  const boneLowerLegs: [THREE.Bone, THREE.Bone] = [new THREE.Bone(), new THREE.Bone()];
  boneLowerLegs[0].name = 'BoneLeftLowerLeg';
  boneLowerLegs[1].name = 'BoneRightLowerLeg';
  boneUpperLegs[0].add(boneLowerLegs[0]);
  boneUpperLegs[1].add(boneLowerLegs[1]);

  const boneFeet: [THREE.Bone, THREE.Bone] = [new THREE.Bone(), new THREE.Bone()];
  boneFeet[0].name = 'BoneLeftFoot';
  boneFeet[1].name = 'BoneRightFoot';
  boneLowerLegs[0].add(boneFeet[0]);
  boneLowerLegs[1].add(boneFeet[1]);

  const bones: THREE.Bone[] = [
    boneRoot,          // 0
    boneHips,          // 1
    boneTorso,         // 2
    boneUpperArms[0],  // 3
    boneLowerArms[0],  // 4
    boneHands[0],      // 5
    boneUpperArms[1],  // 6
    boneLowerArms[1],  // 7
    boneHands[1],      // 8
    boneUpperLegs[0],  // 9
    boneLowerLegs[0],  // 10
    boneFeet[0],       // 11
    boneUpperLegs[1],  // 12
    boneLowerLegs[1],  // 13
    boneFeet[1],       // 14
  ];

  const boneIndex = {
    root: 0,
    hips: 1,
    torso: 2,
    leftUpperArm: 3,
    leftLowerArm: 4,
    leftHand: 5,
    rightUpperArm: 6,
    rightLowerArm: 7,
    rightHand: 8,
    leftUpperLeg: 9,
    leftLowerLeg: 10,
    leftFoot: 11,
    rightUpperLeg: 12,
    rightLowerLeg: 13,
    rightFoot: 14,
  };

  const boneInverses: THREE.Matrix4[] = bones.map(() => new THREE.Matrix4());
  const skeleton = new THREE.Skeleton(bones, boneInverses);

  const restPos = (idx: number, x: number, y: number, z: number, parentWorld: THREE.Matrix4) => {
    const local = new THREE.Matrix4().makeTranslation(x, y, z);
    const world = new THREE.Matrix4().multiplyMatrices(parentWorld, local);
    boneInverses[idx].copy(world).invert();
    return world;
  };

  const applyRestTransforms = (s: BodyDimensionsSpec) => {
    boneRoot.position.set(0, 0, 0);
    boneRoot.quaternion.identity();
    boneRoot.scale.set(1, 1, 1);

    boneHips.position.set(0, s.hipsY, 0);
    boneHips.quaternion.identity();
    boneHips.scale.set(1, 1, 1);

    boneTorso.position.set(0, 0, 0);
    boneTorso.quaternion.identity();
    boneTorso.scale.set(1, 1, 1);

    for (const sideIdx of [0, 1] as const) {
      const sign = sideIdx === 0 ? 1 : -1;
      boneUpperArms[sideIdx].position.set(s.armPivotX * sign, 1.03, 0);
      boneUpperArms[sideIdx].quaternion.identity();
      boneUpperArms[sideIdx].scale.set(1, 1, 1);

      boneLowerArms[sideIdx].position.set(0, -0.51, 0);
      boneLowerArms[sideIdx].quaternion.identity();
      boneLowerArms[sideIdx].scale.set(1, 1, 1);

      boneHands[sideIdx].position.set(0, -0.435, 0);
      boneHands[sideIdx].quaternion.identity();
      boneHands[sideIdx].scale.set(1, 1, 1);

      boneUpperLegs[sideIdx].position.set(s.legPivotX * sign, 0, 0);
      boneUpperLegs[sideIdx].quaternion.identity();
      boneUpperLegs[sideIdx].scale.set(1, 1, 1);

      boneLowerLegs[sideIdx].position.set(0, -0.57, 0);
      boneLowerLegs[sideIdx].quaternion.identity();
      boneLowerLegs[sideIdx].scale.set(1, 1, 1);

      boneFeet[sideIdx].position.set(0, -0.43, 0);
      boneFeet[sideIdx].quaternion.identity();
      boneFeet[sideIdx].scale.set(1, 1, 1);
    }
  };

  const recalculateRestInverses = (s: BodyDimensionsSpec) => {
    // Compute root-space rest inverses purely mathematically so root.scale changes never corrupt boneInverses
    const mRoot = new THREE.Matrix4();
    boneInverses[0].copy(mRoot).invert();
    const mHips = restPos(1, 0, s.hipsY, 0, mRoot);
    const mTorso = restPos(2, 0, 0, 0, mHips);

    const mUA_L = restPos(3, s.armPivotX, 1.03, 0, mTorso);
    const mLA_L = restPos(4, 0, -0.51, 0, mUA_L);
    restPos(5, 0, -0.435, 0, mLA_L);

    const mUA_R = restPos(6, -s.armPivotX, 1.03, 0, mTorso);
    const mLA_R = restPos(7, 0, -0.51, 0, mUA_R);
    restPos(8, 0, -0.435, 0, mLA_R);

    const mUL_L = restPos(9, s.legPivotX, 0, 0, mHips);
    const mLL_L = restPos(10, 0, -0.57, 0, mUL_L);
    restPos(11, 0, -0.43, 0, mLL_L);

    const mUL_R = restPos(12, -s.legPivotX, 0, 0, mHips);
    const mLL_R = restPos(13, 0, -0.57, 0, mUL_R);
    restPos(14, 0, -0.43, 0, mLL_R);

    applyRestTransforms(s);
    boneRoot.updateMatrixWorld(true);
    skeleton.update();
  };

  const syncFromGroups = (groups: Omit<R15GroupHierarchy, 'root'>) => {
    boneHips.position.copy(groups.hips.position);
    boneHips.quaternion.copy(groups.hips.quaternion);

    boneTorso.position.copy(groups.torso.position);
    boneTorso.quaternion.copy(groups.torso.quaternion);

    for (const sideIdx of [0, 1] as const) {
      boneUpperArms[sideIdx].position.copy(groups.arms[sideIdx].position);
      boneUpperArms[sideIdx].quaternion.copy(groups.arms[sideIdx].quaternion);

      boneLowerArms[sideIdx].position.copy(groups.elbows[sideIdx].position);
      boneLowerArms[sideIdx].quaternion.copy(groups.elbows[sideIdx].quaternion);

      boneHands[sideIdx].position.copy(groups.hands[sideIdx].position);
      boneHands[sideIdx].quaternion.copy(groups.hands[sideIdx].quaternion);

      boneUpperLegs[sideIdx].position.copy(groups.legs[sideIdx].position);
      boneUpperLegs[sideIdx].quaternion.copy(groups.legs[sideIdx].quaternion);

      boneLowerLegs[sideIdx].position.copy(groups.knees[sideIdx].position);
      boneLowerLegs[sideIdx].quaternion.copy(groups.knees[sideIdx].quaternion);

      boneFeet[sideIdx].position.copy(groups.feet[sideIdx].position);
      boneFeet[sideIdx].quaternion.copy(groups.feet[sideIdx].quaternion);
    }

    boneRoot.updateMatrixWorld(true);
    skeleton.update();
  };

  recalculateRestInverses(spec);

  return {
    boneRoot,
    boneHips,
    boneTorso,
    boneUpperArms,
    boneLowerArms,
    boneHands,
    boneUpperLegs,
    boneLowerLegs,
    boneFeet,
    bones,
    skeleton,
    boneIndex,
    syncFromGroups,
    recalculateRestInverses,
  };
}

export interface LoftRingSpec {
  /** Height in root space */
  y: number;
  /** Width along X */
  w: number;
  /** Depth along Z */
  d: number;
  /** Vertical corner bevel radius */
  r: number;
  /** Center X offset in root space */
  cx?: number;
  /** Center Z offset in root space */
  cz?: number;
  /** Normalized vertical texture coordinate (0 bottom .. 1 top) */
  v: number;
  /** Bone weights (normalized internally) */
  weights: Array<{ bone: number; weight: number }>;
}

export interface ContinuousLoftOptions {
  /** Number of steps across each half-corner (default 2 -> 5 verts per half-corner arc) */
  cornerHalfSegs?: number;
  /** Optional subtle end-cap rounding on top cap (only at extreme outer shoulder/waist/hip top) */
  topCapBevel?: number;
  /** Optional subtle end-cap rounding on bottom cap (only at extreme fingertip/hem bottom) */
  bottomCapBevel?: number;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

interface PerimeterSample {
  x: number;
  z: number;
  nx: number;
  nz: number;
  u: number;
}

interface FaceSpec {
  matIndex: number; // 0:+X, 1:-X, 4:+Z, 5:-Z
  angles: Array<{ thetaStart: number; thetaEnd: number; cornerSignX: number; cornerSignZ: number }>;
  samples: (w: number, d: number, r: number, cx: number, cz: number, cornerSegs: number) => PerimeterSample[];
}

function buildSideFaceSamples(
  faceIndex: 0 | 1 | 4 | 5,
  w: number,
  d: number,
  r: number,
  cx: number,
  cz: number,
  halfSegs: number
): PerimeterSample[] {
  const hx = w * 0.5;
  const hz = d * 0.5;
  const cr = Math.max(0.001, Math.min(r, hx - 0.0015, hz - 0.0015));
  const ix = hx - cr;
  const iz = hz - cr;

  // Compute arc & flat widths for undistorted UVs matching RoundedBoxGeometry proportions
  const arcHalfLen = (Math.PI * cr) / 4;
  const flatLen = faceIndex === 4 || faceIndex === 5 ? Math.max(0, 2 * ix) : Math.max(0, 2 * iz);
  const totalLen = Math.max(1e-5, flatLen + 2 * arcHalfLen);
  const arcRatio = arcHalfLen / totalLen;

  const pts: PerimeterSample[] = [];

  // Polar angles in XZ plane: x = cos(theta), z = sin(theta)
  // Corners:
  // (+ix, +iz): theta 0 (+X) -> PI/2 (+Z)
  // (-ix, +iz): theta PI/2 (+Z) -> PI (-X)
  // (-ix, -iz): theta PI (-X) -> 3*PI/2 (-Z)
  // (+ix, -iz): theta 3*PI/2 (-Z) -> 2*PI (+X)

  let c1x = 0;
  let c1z = 0;
  let a1Start = 0;
  let a1End = 0;
  let c2x = 0;
  let c2z = 0;
  let a2Start = 0;
  let a2End = 0;

  if (faceIndex === 4) {
    // +Z Front: sweep -X -> +X (u: 0 -> 1)
    c1x = -ix; c1z = iz; a1Start = Math.PI * 0.75; a1End = Math.PI * 0.5;
    c2x = ix;  c2z = iz; a2Start = Math.PI * 0.5;  a2End = Math.PI * 0.25;
  } else if (faceIndex === 0) {
    // +X Right: sweep +Z -> -Z (u: 0 -> 1)
    c1x = ix; c1z = iz;  a1Start = Math.PI * 0.25; a1End = 0;
    c2x = ix; c2z = -iz; a2Start = 0;              a2End = -Math.PI * 0.25;
  } else if (faceIndex === 5) {
    // -Z Back: sweep +X -> -X (u: 0 -> 1)
    c1x = ix;  c1z = -iz; a1Start = -Math.PI * 0.25; a1End = -Math.PI * 0.5;
    c2x = -ix; c2z = -iz; a2Start = -Math.PI * 0.5;  a2End = -Math.PI * 0.75;
  } else {
    // -X Left: sweep -Z -> +Z (u: 0 -> 1)
    c1x = -ix; c1z = -iz; a1Start = -Math.PI * 0.75; a1End = -Math.PI;
    c2x = -ix; c2z = iz;  a2Start = Math.PI;         a2End = Math.PI * 0.75;
  }

  for (let i = 0; i <= halfSegs; i++) {
    const t = i / halfSegs;
    const th = lerp(a1Start, a1End, t);
    const nx = Math.cos(th);
    const nz = Math.sin(th);
    pts.push({
      x: cx + c1x + nx * cr,
      z: cz + c1z + nz * cr,
      nx,
      nz,
      u: t * arcRatio,
    });
  }

  // Flat segment center point (2 segments along flat face keeps shading crisp & symmetric)
  {
    const x0 = pts[pts.length - 1].x;
    const z0 = pts[pts.length - 1].z;
    const thEnd = a2Start;
    const x1 = cx + c2x + Math.cos(thEnd) * cr;
    const z1 = cz + c2z + Math.sin(thEnd) * cr;
    const midN = pts[pts.length - 1];
    pts.push({
      x: (x0 + x1) * 0.5,
      z: (z0 + z1) * 0.5,
      nx: midN.nx,
      nz: midN.nz,
      u: 0.5,
    });
  }

  for (let i = 0; i <= halfSegs; i++) {
    const t = i / halfSegs;
    const th = lerp(a2Start, a2End, t);
    const nx = Math.cos(th);
    const nz = Math.sin(th);
    pts.push({
      x: cx + c2x + nx * cr,
      z: cz + c2z + nz * cr,
      nx,
      nz,
      u: 1 - arcRatio + t * arcRatio,
    });
  }

  return pts;
}

function packWeights(weights: Array<{ bone: number; weight: number }>): {
  indices: [number, number, number, number];
  weights: [number, number, number, number];
} {
  const sorted = weights
    .filter((w) => w.weight > 1e-6)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4);
  const sum = sorted.reduce((acc, w) => acc + w.weight, 0);
  const indices: [number, number, number, number] = [0, 0, 0, 0];
  const outW: [number, number, number, number] = [0, 0, 0, 0];
  if (sum <= 1e-6) {
    outW[0] = 1;
    return { indices, weights: outW };
  }
  for (let i = 0; i < sorted.length; i++) {
    indices[i] = sorted[i].bone;
    outW[i] = sorted[i].weight / sum;
  }
  return { indices, weights: outW };
}

/**
 * Generates a continuous, watertight, Roblox-Blocky rounded-corner loft BufferGeometry
 * with 6 material groups matching BoxGeometry order (0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z)
 * and smooth skinIndex/skinWeight attributes across internal joints.
 */
export function buildContinuousLimbGeometry(
  rawRings: LoftRingSpec[],
  options: ContinuousLoftOptions = {}
): THREE.BufferGeometry {
  if (rawRings.length < 2) {
    throw new Error('buildContinuousLimbGeometry requires at least 2 rings.');
  }

  const halfSegs = options.cornerHalfSegs ?? 2;
  // Sort rings bottom -> top along Y so triangle winding is uniformly outward
  const rings = [...rawRings].sort((a, b) => a.y - b.y);

  // Optional subtle outer end-cap bevel rings ONLY on extreme bottom & top ends
  const bottomCapBevel = Math.max(0, options.bottomCapBevel ?? 0);
  const topCapBevel = Math.max(0, options.topCapBevel ?? 0);
  const effectiveRings: Array<LoftRingSpec & { nyTilt?: number }> = [];

  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    if (i === 0 && bottomCapBevel > 0.002 && rings.length >= 2) {
      const span = Math.max(0.01, rings[1].y - r.y);
      const bev = Math.min(bottomCapBevel, span * 0.45, r.w * 0.25, r.d * 0.25);
      effectiveRings.push({
        ...r,
        w: Math.max(0.01, r.w - bev * 1.35),
        d: Math.max(0.01, r.d - bev * 1.35),
        r: Math.max(0.002, r.r - bev * 0.65),
        nyTilt: -0.58,
      });
      effectiveRings.push({
        ...r,
        y: r.y + bev,
        v: lerp(r.v, rings[1].v, bev / span),
        nyTilt: -0.18,
      });
    } else if (i === rings.length - 1 && topCapBevel > 0.002 && rings.length >= 2) {
      const prev = rings[i - 1];
      const span = Math.max(0.01, r.y - prev.y);
      const bev = Math.min(topCapBevel, span * 0.45, r.w * 0.25, r.d * 0.25);
      effectiveRings.push({
        ...r,
        y: r.y - bev,
        v: lerp(r.v, prev.v, bev / span),
        nyTilt: 0.18,
      });
      effectiveRings.push({
        ...r,
        w: Math.max(0.01, r.w - bev * 1.35),
        d: Math.max(0.01, r.d - bev * 1.35),
        r: Math.max(0.002, r.r - bev * 0.65),
        nyTilt: 0.58,
      });
    } else {
      effectiveRings.push(r);
    }
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const indices: number[] = [];

  const pushVertex = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    packed: { indices: [number, number, number, number]; weights: [number, number, number, number] }
  ): number => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    const len = Math.hypot(nx, ny, nz) || 1;
    normals.push(nx / len, ny / len, nz / len);
    uvs.push(u, v);
    skinIndices.push(...packed.indices);
    skinWeights.push(...packed.weights);
    return idx;
  };

  const geo = new THREE.BufferGeometry();
  const sideFaces: Array<0 | 1 | 4 | 5> = [0, 1, 4, 5];

  // Keep per-face index buckets matching exact BoxGeometry material slots [0..5]
  const buckets: Record<number, number[]> = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [] };

  // Build side walls cleanly per face group (0:+X, 1:-X, 4:+Z, 5:-Z)
  for (const faceIdx of sideFaces) {
    const ringRowVerts: number[][] = [];
    for (let ri = 0; ri < effectiveRings.length; ri++) {
      const ring = effectiveRings[ri];
      const packed = packWeights(ring.weights);
      const samples = buildSideFaceSamples(
        faceIdx,
        ring.w,
        ring.d,
        ring.r,
        ring.cx ?? 0,
        ring.cz ?? 0,
        halfSegs
      );
      const tilt = ring.nyTilt ?? 0;
      const horizScale = Math.sqrt(Math.max(0.01, 1 - tilt * tilt));
      const row: number[] = [];
      for (const s of samples) {
        row.push(
          pushVertex(
            s.x,
            ring.y,
            s.z,
            s.nx * horizScale,
            tilt,
            s.nz * horizScale,
            s.u,
            ring.v,
            packed
          )
        );
      }
      ringRowVerts.push(row);
    }

    const bucket = buckets[faceIdx];
    for (let ri = 0; ri < ringRowVerts.length - 1; ri++) {
      const bot = ringRowVerts[ri];
      const top = ringRowVerts[ri + 1];
      const cols = bot.length;
      for (let ci = 0; ci < cols - 1; ci++) {
        const v00 = bot[ci];
        const v10 = bot[ci + 1];
        const v01 = top[ci];
        const v11 = top[ci + 1];
        bucket.push(v00, v10, v11);
        bucket.push(v00, v11, v01);
      }
    }
  }

  // Build closed +Y Top Cap (matIndex = 2) and -Y Bottom Cap (matIndex = 3)
  const buildCap = (ring: LoftRingSpec, isTop: boolean) => {
    const matIdx = isTop ? 2 : 3;
    const ny = isTop ? 1 : -1;
    const cx = ring.cx ?? 0;
    const cz = ring.cz ?? 0;
    const hx = Math.max(0.005, ring.w * 0.5);
    const hz = Math.max(0.005, ring.d * 0.5);
    const packed = packWeights(ring.weights);

    // Gather ordered CCW perimeter loop (looking down from +Y): +Z -> +X -> -Z -> -X
    const loopPts: Array<{ x: number; z: number }> = [];
    for (const faceIdx of [4, 0, 5, 1] as const) {
      const samples = buildSideFaceSamples(faceIdx, ring.w, ring.d, ring.r, cx, cz, halfSegs);
      // Skip last sample of each face because it equals first sample of next face
      for (let k = 0; k < samples.length - 1; k++) {
        loopPts.push({ x: samples[k].x, z: samples[k].z });
      }
    }

    const centerV = pushVertex(cx, ring.y, cz, 0, ny, 0, 0.5, 0.5, packed);
    const rimVerts = loopPts.map((pt) => {
      const u = 0.5 + (pt.x - cx) / (2 * hx);
      const v = 0.5 - (pt.z - cz) / (2 * hz);
      return pushVertex(pt.x, ring.y, pt.z, 0, ny, 0, u, v, packed);
    });

    const bucket = buckets[matIdx];
    const n = rimVerts.length;
    for (let i = 0; i < n; i++) {
      const a = rimVerts[i];
      const b = rimVerts[(i + 1) % n];
      if (isTop) {
        bucket.push(centerV, a, b);
      } else {
        bucket.push(centerV, b, a);
      }
    }
  };

  buildCap(effectiveRings[effectiveRings.length - 1], true);
  buildCap(effectiveRings[0], false);

  // Concatenate index groups strictly in order 0..5
  for (const matIdx of [0, 1, 2, 3, 4, 5]) {
    const start = indices.length;
    const grp = buckets[matIdx];
    for (let i = 0; i < grp.length; i++) {
      indices.push(grp[i]);
    }
    geo.addGroup(start, grp.length, matIdx);
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  return geo;
}

/**
 * Creates a matching skinned outline mesh synced to the same Skeleton & bindMatrix
 * so character outline toggles never detach from deformed limbs.
 */
export function attachSkinnedOutline(
  target: THREE.SkinnedMesh,
  outlineMaterial: THREE.Material
): THREE.SkinnedMesh {
  const ol = new THREE.SkinnedMesh(target.geometry, outlineMaterial);
  ol.name = `${target.name}_Outline`;
  ol.castShadow = false;
  ol.receiveShadow = false;
  ol.frustumCulled = false;
  ol.userData.ol = true;
  ol.bind(target.skeleton, target.bindMatrix);
  ol.bindMode = target.bindMode;
  target.add(ol);
  return ol;
}

export function createSeamlessTorsoGeometry(
  spec: BodyDimensionsSpec,
  skeletonRig: R15SkeletonRig
): THREE.BufferGeometry {
  const bHips = skeletonRig.boneIndex.hips;
  const bTorso = skeletonRig.boneIndex.torso;
  const yBot = spec.hipsY - 0.01;
  const yTexStart = spec.hipsY + 0.01;
  const yTop = spec.hipsY + 1.05;
  const texSpan = yTop - yTexStart;

  const yLevels = [
    yBot,
    spec.hipsY + 0.02,
    spec.hipsY + 0.06,
    spec.hipsY + 0.11,
    spec.hipsY + 0.17,
    spec.hipsY + 0.35,
    spec.hipsY + 0.72,
    yTop,
  ];

  const rings: LoftRingSpec[] = yLevels.map((y) => {
    const wt = smoothstep(spec.hipsY - 0.01, spec.hipsY + 0.17, y);
    const v = Math.max(0, Math.min(1, (y - yTexStart) / texSpan));
    return {
      y,
      w: spec.torso.w,
      d: spec.torso.d,
      r: spec.torso.r,
      v,
      weights: [
        { bone: bTorso, weight: wt },
        { bone: bHips, weight: 1 - wt },
      ],
    };
  });

  return buildContinuousLimbGeometry(rings, {
    cornerHalfSegs: 2,
    bottomCapBevel: Math.min(spec.torso.r * 0.65, 0.02),
    topCapBevel: Math.min(spec.torso.r * 0.85, 0.035),
  });
}

export function createSeamlessArmGeometry(
  spec: BodyDimensionsSpec,
  sideIdx: 0 | 1,
  skeletonRig: R15SkeletonRig
): THREE.BufferGeometry {
  const s = sideIdx === 0 ? 1 : -1;
  const bUpper = sideIdx === 0 ? skeletonRig.boneIndex.leftUpperArm : skeletonRig.boneIndex.rightUpperArm;
  const bLower = sideIdx === 0 ? skeletonRig.boneIndex.leftLowerArm : skeletonRig.boneIndex.rightLowerArm;
  const bHand = sideIdx === 0 ? skeletonRig.boneIndex.leftHand : skeletonRig.boneIndex.rightHand;

  const shoulderY = spec.hipsY + 1.03;
  const elbowY = shoulderY - 0.51;
  const handY = elbowY - 0.435;

  const yTop = shoulderY + spec.upperArm.y + spec.upperArm.h * 0.5;
  const yBot = handY + spec.hand.y - spec.hand.h * 0.5;
  const cx = spec.armPivotX * s;

  // Continuous rings across shoulder -> elbow -> forearm -> wrist -> palm bottom
  const sampleLocalYs = [
    yTop - shoulderY,
    -0.25,
    -0.38,
    -0.43,
    -0.47,
    -0.51, // elbow pivot
    -0.55,
    -0.59,
    -0.64,
    -0.84,
    -0.89,
    -0.925,
    -0.945, // wrist pivot
    -0.97,
    -1.005,
    yBot - shoulderY,
  ];

  const totalH = Math.max(0.01, yTop - yBot);
  const rings: LoftRingSpec[] = sampleLocalYs.map((ly) => {
    const y = shoulderY + ly;
    // Elbow blend (-0.63 .. -0.39)
    const elbowT = smoothstep(-0.39, -0.63, ly);
    // Wrist blend (-1.01 .. -0.88)
    const wristT = smoothstep(-0.88, -1.01, ly);

    const wUF = lerp(spec.upperArm.w, spec.forearm.w, elbowT);
    const dUF = lerp(spec.upperArm.d, spec.forearm.d, elbowT);
    const rUF = lerp(spec.upperArm.r, spec.forearm.r, elbowT);

    const w = lerp(wUF, spec.hand.w, wristT);
    const d = lerp(dUF, spec.hand.d, wristT);
    const r = lerp(rUF, spec.hand.r, wristT);

    const wUpper = 1 - elbowT;
    const wLower = Math.max(0, elbowT - wristT);
    const wHand = wristT;

    return {
      y,
      cx,
      cz: 0,
      w,
      d,
      r,
      v: Math.max(0, Math.min(1, (y - yBot) / totalH)),
      weights: [
        { bone: bUpper, weight: wUpper },
        { bone: bLower, weight: wLower },
        { bone: bHand, weight: wHand },
      ],
    };
  });

  return buildContinuousLimbGeometry(rings, {
    cornerHalfSegs: 2,
    topCapBevel: Math.min(spec.upperArm.r * 0.85, 0.025),
    bottomCapBevel: Math.min(spec.hand.r * 0.9, 0.03),
  });
}

export function createSeamlessDefaultLegGeometry(
  spec: BodyDimensionsSpec,
  sideIdx: 0 | 1,
  skeletonRig: R15SkeletonRig
): THREE.BufferGeometry {
  const s = sideIdx === 0 ? 1 : -1;
  const bUpper = sideIdx === 0 ? skeletonRig.boneIndex.leftUpperLeg : skeletonRig.boneIndex.rightUpperLeg;
  const bLower = sideIdx === 0 ? skeletonRig.boneIndex.leftLowerLeg : skeletonRig.boneIndex.rightLowerLeg;
  const bFoot = sideIdx === 0 ? skeletonRig.boneIndex.leftFoot : skeletonRig.boneIndex.rightFoot;

  const hipY = spec.hipsY;
  const cx = spec.legPivotX * s;

  // Continuous sock leg from hip (0.00) smoothly past knee (-0.57) tucked into shoe (-1.032)
  const yTop = hipY + 0.005;
  const yBot = hipY - 1.032;
  const totalH = Math.max(0.01, yTop - yBot);

  const sampleLocalYs = [
    0.005,
    -0.24,
    -0.44,
    -0.49,
    -0.53,
    -0.57, // knee pivot
    -0.61,
    -0.65,
    -0.70,
    -0.91,
    -0.96,
    -1.00, // ankle / shoe top
    -1.032,
  ];

  const rings: LoftRingSpec[] = sampleLocalYs.map((ly) => {
    const y = hipY + ly;
    const kneeT = smoothstep(-0.44, -0.70, ly);
    const ankleT = smoothstep(-0.96, -1.035, ly) * 0.35; // gentle ankle follow into shoe

    const w = lerp(spec.thigh.w, spec.shin.w, kneeT);
    const d = lerp(spec.thigh.d, spec.shin.d, kneeT);
    const r = lerp(spec.thigh.r, spec.shin.r, kneeT);

    const wUpper = 1 - kneeT;
    const wLower = Math.max(0, kneeT - ankleT);
    const wFoot = ankleT;

    return {
      y,
      cx,
      cz: 0,
      w,
      d,
      r,
      v: Math.max(0, Math.min(1, (y - yBot) / totalH)),
      weights: [
        { bone: bUpper, weight: wUpper },
        { bone: bLower, weight: wLower },
        { bone: bFoot, weight: wFoot },
      ],
    };
  });

  return buildContinuousLimbGeometry(rings, {
    cornerHalfSegs: 2,
    topCapBevel: Math.min(spec.thigh.r * 0.85, 0.025),
    bottomCapBevel: 0.012,
  });
}
