import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  type HeadConfig,
  getHeadMetrics,
  sanitizeHeadConfig,
} from './headEngine';

export type ExternalMaterialMode = 'original' | 'tint' | 'override';

export interface ExternalHairConfig {
  enabled: boolean;
  activeId: string | null;
  fileName: string | null;
  combineWithHairCap: boolean;
  fitVersion?: number;
  posX: number;
  posY: number;
  posZ: number;
  rotXDeg: number;
  rotYDeg: number;
  rotZDeg: number;
  scale: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  lockAspectRatio: boolean;
  materialMode: ExternalMaterialMode;
  color: string;
  roughness: number;
  metalness: number;
}

export const DEFAULT_EXTERNAL_HAIR_CONFIG: ExternalHairConfig = {
  enabled: false,
  activeId: null,
  fileName: null,
  combineWithHairCap: false,
  posX: 0,
  posY: 0,
  posZ: 0,
  rotXDeg: 0,
  rotYDeg: 0,
  rotZDeg: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  lockAspectRatio: true,
  materialMode: 'original',
  color: '#8d6553',
  roughness: 0.58,
  metalness: 0.04,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function sanitizeExternalHairConfig(
  raw: Partial<ExternalHairConfig> | undefined
): ExternalHairConfig {
  const c = raw ?? {};
  const mode: ExternalMaterialMode =
    c.materialMode === 'tint' || c.materialMode === 'override' ? c.materialMode : 'original';
  const fitVersion = c.fitVersion === 2 ? 2 : 1;
  return {
    enabled: Boolean(c.enabled),
    activeId: typeof c.activeId === 'string' && c.activeId.length > 0 ? c.activeId : null,
    fileName: typeof c.fileName === 'string' && c.fileName.length > 0 ? c.fileName : null,
    combineWithHairCap: false,
    fitVersion,
    posX: clamp(typeof c.posX === 'number' && Number.isFinite(c.posX) ? c.posX : 0, -0.6, 0.6),
    posY: clamp(typeof c.posY === 'number' && Number.isFinite(c.posY) ? c.posY : 0, -0.6, 0.6),
    posZ: clamp(typeof c.posZ === 'number' && Number.isFinite(c.posZ) ? c.posZ : 0, -0.6, 0.6),
    rotXDeg: clamp(
      typeof c.rotXDeg === 'number' && Number.isFinite(c.rotXDeg) ? c.rotXDeg : 0,
      -180,
      180
    ),
    rotYDeg: clamp(
      typeof c.rotYDeg === 'number' && Number.isFinite(c.rotYDeg) ? c.rotYDeg : 0,
      -180,
      180
    ),
    rotZDeg: clamp(
      typeof c.rotZDeg === 'number' && Number.isFinite(c.rotZDeg) ? c.rotZDeg : 0,
      -180,
      180
    ),
    scale: clamp(typeof c.scale === 'number' && Number.isFinite(c.scale) ? c.scale : 1, 0.2, 3.0),
    scaleX: clamp(
      typeof c.scaleX === 'number' && Number.isFinite(c.scaleX) ? c.scaleX : 1,
      0.25,
      2.5
    ),
    scaleY: clamp(
      typeof c.scaleY === 'number' && Number.isFinite(c.scaleY) ? c.scaleY : 1,
      0.25,
      2.5
    ),
    scaleZ: clamp(
      typeof c.scaleZ === 'number' && Number.isFinite(c.scaleZ) ? c.scaleZ : 1,
      0.25,
      2.5
    ),
    lockAspectRatio: typeof c.lockAspectRatio === 'boolean' ? c.lockAspectRatio : true,
    materialMode: mode,
    color: typeof c.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : '#8d6553',
    roughness: clamp(
      typeof c.roughness === 'number' && Number.isFinite(c.roughness) ? c.roughness : 0.58,
      0.05,
      1.0
    ),
    metalness: clamp(
      typeof c.metalness === 'number' && Number.isFinite(c.metalness) ? c.metalness : 0.04,
      0.0,
      1.0
    ),
  };
}

export function createAutoFittedExternalConfig(
  base: Partial<ExternalHairConfig> = {},
  asset?: LoadedExternalHairAsset | null
): ExternalHairConfig {
  return sanitizeExternalHairConfig({
    ...DEFAULT_EXTERNAL_HAIR_CONFIG,
    ...base,
    combineWithHairCap: false,
    fitVersion: 2,
    posX: 0,
    posY: 0,
    posZ: 0,
    rotXDeg: 0,
    rotYDeg: asset ? asset.recommendedRotYDeg : 0,
    rotZDeg: 0,
    scale: 1,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
  });
}

interface MaterialSnapshot {
  material: THREE.Material;
  originalColor: THREE.Color | null;
  originalRoughness: number | null;
  originalMetalness: number | null;
}

interface MeshGeometryEntry {
  mesh: THREE.Mesh;
  meshToModel: THREE.Matrix4;
}

export interface HairGeometryProfile {
  boundsMinY: number;
  boundsMaxY: number;
  domeTopY: number;
  innerCeilingY: number;
  cranialBandH: number;
  innerWidth: number;
  outerWidth: number;
  innerDepth: number;
  outerDepth: number;
  hasFrontHairline: boolean;
  leftOuter: number;
  rightOuter: number;
  backOuter: number;
  frontOuter: number;
  bangsBottomY: number | null;
  sideBackBottomY: number;
  hasFrontBangsGap: boolean;
}

export interface HairFitValidationResult {
  valid: boolean;
  score: number;
  eyesClear: boolean;
  notFloating: boolean;
  topCovered: boolean;
  templesCovered: boolean;
  backCovered: boolean;
  proportionBalanced: boolean;
  issues: string[];
}

export interface LoadedExternalHairAsset {
  fileName: string;
  meshCount: number;
  vertexCount: number;
  rootGroup: THREE.Group;
  modelNode: THREE.Object3D;
  boundsSize: THREE.Vector3;
  crownAnchor: THREE.Vector3;
  innerCrownAnchor: THREE.Vector3;
  capWidth: number;
  capDepth: number;
  recommendedRotYDeg: number;
  autoScale: number;
  autoOffset: THREE.Vector3;
  hairProfile: HairGeometryProfile;
  meshEntries: MeshGeometryEntry[];
  materials: MaterialSnapshot[];
  dispose: () => void;
}

function percentileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = clamp(Math.floor((sorted.length - 1) * p), 0, sorted.length - 1);
  return sorted[idx];
}

/**
 * Analyzes unmodified GLB vertices in model-root coordinates using cranial root,
 * crown dome, hairline, temple, orientation, and inner scalp cavity regions
 * (ignoring full hair tail/ponytail length so tails never distort head sizing).
 */
function analyzeHairGeometry(meshEntries: MeshGeometryEntry[]): {
  boundsSize: THREE.Vector3;
  crownAnchor: THREE.Vector3;
  innerCrownAnchor: THREE.Vector3;
  capWidth: number;
  capDepth: number;
  recommendedRotYDeg: number;
  hairProfile: HairGeometryProfile;
} {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let totalVerts = 0;

  for (const entry of meshEntries) {
    const pos = entry.mesh.geometry?.attributes?.position;
    if (pos) totalVerts += pos.count;
  }
  const stride = totalVerts > 24000 ? Math.ceil(totalVerts / 24000) : 1;

  const pts: Array<{ x: number; y: number; z: number }> = [];
  const allY: number[] = [];
  const v = new THREE.Vector3();

  for (const entry of meshEntries) {
    const pos = entry.mesh.geometry?.attributes?.position;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i += stride) {
      v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(entry.meshToModel);
      if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) continue;
      minX = Math.min(minX, v.x);
      minY = Math.min(minY, v.y);
      minZ = Math.min(minZ, v.z);
      maxX = Math.max(maxX, v.x);
      maxY = Math.max(maxY, v.y);
      maxZ = Math.max(maxZ, v.z);
      pts.push({ x: v.x, y: v.y, z: v.z });
      allY.push(v.y);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = minY = minZ = -0.5;
    maxX = maxY = maxZ = 0.5;
  }

  const size = new THREE.Vector3(maxX - minX, maxY - minY, maxZ - minZ);
  const center = new THREE.Vector3((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
  const safeW = Math.max(size.x, 0.001);
  const safeH = Math.max(size.y, 0.001);
  const safeD = Math.max(size.z, 0.001);

  if (pts.length < 12) {
    const legacyCrown = new THREE.Vector3(center.x, maxY, center.z);
    return {
      boundsSize: size,
      crownAnchor: legacyCrown,
      innerCrownAnchor: legacyCrown.clone(),
      capWidth: safeW,
      capDepth: safeD,
      recommendedRotYDeg: 0,
      hairProfile: {
        boundsMinY: minY,
        boundsMaxY: maxY,
        domeTopY: maxY,
        innerCeilingY: maxY,
        cranialBandH: safeH * 0.7,
        innerWidth: safeW * 0.85,
        outerWidth: safeW,
        innerDepth: safeD * 0.85,
        outerDepth: safeD,
        hasFrontHairline: false,
        leftOuter: safeW * 0.5,
        rightOuter: safeW * 0.5,
        backOuter: safeD * 0.5,
        frontOuter: safeD * 0.5,
        bangsBottomY: null,
        sideBackBottomY: minY,
        hasFrontBangsGap: false,
      },
    };
  }

  // --- Legacy v1 crownAnchor + capWidth/capDepth (preserved strictly for fitVersion === 1) ---
  allY.sort((a, b) => a - b);
  const p96Y = percentileSorted(allY, 0.96);
  const legacyCrownTopY =
    maxY - p96Y > safeH * 0.14
      ? Math.min(maxY, p96Y + (maxY - p96Y) * 0.35)
      : maxY;

  const upperThresholdY = maxY - Math.max(safeH * 0.36, Math.min(safeW, safeD) * 0.35);
  const upperVerts = pts.filter((pt) => pt.y >= upperThresholdY);
  const uBase = upperVerts.length >= 12 ? upperVerts : pts;
  const uxs = uBase.map((pt) => pt.x).sort((a, b) => a - b);
  const uzs = uBase.map((pt) => pt.z).sort((a, b) => a - b);
  const capWidth = clamp(percentileSorted(uxs, 0.96) - percentileSorted(uxs, 0.04), safeW * 0.52, safeW);
  const capDepth = clamp(percentileSorted(uzs, 0.96) - percentileSorted(uzs, 0.04), safeD * 0.52, safeD);
  const crownAnchor = new THREE.Vector3(
    (percentileSorted(uxs, 0.04) + percentileSorted(uxs, 0.96)) * 0.5,
    legacyCrownTopY,
    (percentileSorted(uzs, 0.04) + percentileSorted(uzs, 0.96)) * 0.5
  );

  // --- V2 Cranial Root, Crown, Hairline, Orientation & Temple Cavity Analysis ---
  // 1. Estimate upper cranial span from top region ONLY so long tails/ponytails cannot skew width
  const top36Pts = pts.filter((p) => p.y >= maxY - safeH * 0.36);
  const seedPts = top36Pts.length >= 16 ? top36Pts : pts;
  const seedXs = seedPts.map((p) => p.x).sort((a, b) => a - b);
  const seedZs = seedPts.map((p) => p.z).sort((a, b) => a - b);
  const roughSpanW = Math.max(percentileSorted(seedXs, 0.90) - percentileSorted(seedXs, 0.10), 0.001);
  const roughSpanD = Math.max(percentileSorted(seedZs, 0.90) - percentileSorted(seedZs, 0.10), 0.001);
  const roughSpan = Math.max(roughSpanW, Math.min(roughSpanD, roughSpanW * 1.15), 0.001);

  // Bound cranial scan vertically using head-scale proportions (never waist/floor tail height)
  const cranialScanDepth = clamp(roughSpan * 0.92, safeH * 0.28, safeH);
  const cranialScanFloor = maxY - cranialScanDepth;
  const cranialSeedPts = pts.filter((p) => p.y >= cranialScanFloor);
  const cSeedXs = cranialSeedPts.map((p) => p.x).sort((a, b) => a - b);
  const cSeedZs = cranialSeedPts.map((p) => p.z).sort((a, b) => a - b);
  const estSpanW = Math.max(percentileSorted(cSeedXs, 0.92) - percentileSorted(cSeedXs, 0.08), roughSpanW * 0.5);
  const rawSpanD = Math.max(percentileSorted(cSeedZs, 0.92) - percentileSorted(cSeedZs, 0.08), roughSpanD * 0.5);
  // Prevent protruding high ponytails from exaggerating cranial depth estimate
  const estSpanD = clamp(rawSpanD, estSpanW * 0.72, estSpanW * 1.15);
  const estCx = (percentileSorted(cSeedXs, 0.08) + percentileSorted(cSeedXs, 0.92)) * 0.5;
  const estCz = (percentileSorted(cSeedZs, 0.14) + percentileSorted(cSeedZs, 0.86)) * 0.5;

  // 2. Vertical slice scan in cranial band to locate main crown dome (ignoring tall buns/ahoge)
  const SLICE_COUNT = 28;
  const sliceBuckets: Array<Array<{ x: number; y: number; z: number }>> = Array.from(
    { length: SLICE_COUNT },
    () => []
  );
  for (const p of cranialSeedPts) {
    const idx = clamp(
      Math.floor(((p.y - cranialScanFloor) / cranialScanDepth) * SLICE_COUNT),
      0,
      SLICE_COUNT - 1
    );
    sliceBuckets[idx].push(p);
  }

  let domeTopY = legacyCrownTopY;
  for (let s = SLICE_COUNT - 1; s >= Math.floor(SLICE_COUNT * 0.36); s--) {
    const b = sliceBuckets[s];
    if (b.length < 4) continue;
    const sxs = b.map((p) => p.x).sort((a, b2) => a - b2);
    const szs = b.map((p) => p.z).sort((a, b2) => a - b2);
    const sw = percentileSorted(sxs, 0.94) - percentileSorted(sxs, 0.06);
    const sd = percentileSorted(szs, 0.94) - percentileSorted(szs, 0.06);
    if (sw >= estSpanW * 0.52 && sd >= estSpanD * 0.50) {
      domeTopY = cranialScanFloor + ((s + 1) / SLICE_COUNT) * cranialScanDepth;
      break;
    }
  }
  domeTopY = clamp(domeTopY, cranialScanFloor + cranialScanDepth * 0.32, maxY);

  // 3. Measure inner scalp ceiling (crown underside touching top of head)
  const crownThickLimit = Math.max(estSpanW, estSpanD) * 0.25;
  const centralFloorY = Math.max(minY + safeH * 0.30, domeTopY - crownThickLimit);
  let centralPts = pts.filter(
    (p) =>
      Math.abs(p.x - estCx) <= estSpanW * 0.20 &&
      Math.abs(p.z - estCz) <= estSpanD * 0.20 &&
      p.y >= centralFloorY &&
      p.y <= domeTopY + crownThickLimit * 0.18
  );
  if (centralPts.length < 8) {
    centralPts = pts.filter(
      (p) =>
        Math.abs(p.x - estCx) <= estSpanW * 0.32 &&
        Math.abs(p.z - estCz) <= estSpanD * 0.32 &&
        p.y >= Math.max(minY + safeH * 0.25, domeTopY - crownThickLimit * 1.2) &&
        p.y <= domeTopY + crownThickLimit * 0.22
    );
  }

  let innerCeilingY = domeTopY;
  if (centralPts.length >= 6) {
    const cys = centralPts.map((p) => p.y).sort((a, b) => a - b);
    const cyLow = percentileSorted(cys, 0.14);
    const cyHigh = percentileSorted(cys, 0.92);
    if (cyHigh - cyLow > Math.max(estSpanW, estSpanD) * 0.045) {
      innerCeilingY = cyLow;
    } else {
      innerCeilingY = percentileSorted(cys, 0.30);
    }
    innerCeilingY = clamp(innerCeilingY, centralFloorY, domeTopY);
  }

  // 4. Analyze mid-cranial temple, side, back, and hairline cavity ONLY
  // Clamp radial cap sampling so protruding ponytails never bloat cranial depth/width
  const cranialBandH = clamp(
    Math.max(estSpanW, estSpanD) * 0.78,
    safeH * 0.22,
    Math.max(estSpanW, estSpanD) * 0.96
  );
  const wallTopY = innerCeilingY - cranialBandH * 0.20;
  const wallBottomY = Math.max(minY + safeH * 0.03, innerCeilingY - cranialBandH * 0.72);
  let wallPts = pts.filter((p) => p.y >= wallBottomY && p.y <= wallTopY);
  if (wallPts.length < 16) {
    wallPts = pts.filter(
      (p) => p.y >= wallBottomY && p.y <= innerCeilingY - cranialBandH * 0.06
    );
  }
  const wPts = wallPts.length >= 16 ? wallPts : cranialSeedPts;
  const maxCranialRadiusZ = Math.max(estSpanD, estSpanW) * 0.68;

  const leftDists: number[] = [];
  const rightDists: number[] = [];
  const backDists: number[] = [];
  const frontDists: number[] = [];

  for (const p of wPts) {
    const dx = p.x - estCx;
    const dz = p.z - estCz;
    if (Math.abs(dz) <= estSpanD * 0.34) {
      if (dx < -estSpanW * 0.22 && -dx <= estSpanW * 0.75) leftDists.push(-dx);
      else if (dx > estSpanW * 0.22 && dx <= estSpanW * 0.75) rightDists.push(dx);
    }
    if (Math.abs(dx) <= estSpanW * 0.32 && Math.abs(dz) <= maxCranialRadiusZ) {
      if (dz < -estSpanD * 0.22) backDists.push(-dz);
      else if (dz > estSpanD * 0.22 && p.y >= innerCeilingY - cranialBandH * 0.52) {
        frontDists.push(dz);
      }
    }
  }

  leftDists.sort((a, b) => a - b);
  rightDists.sort((a, b) => a - b);
  backDists.sort((a, b) => a - b);
  frontDists.sort((a, b) => a - b);

  // Detect front (+Z) vs back (-Z) orientation from face opening vs back/ponytail coverage
  const posZFaceYs: number[] = [];
  const negZFaceYs: number[] = [];
  let posZTailMax = 0;
  let negZTailMax = 0;

  for (const p of pts) {
    if (p.y > innerCeilingY - cranialBandH * 0.22) continue;
    const dx = p.x - estCx;
    const dz = p.z - estCz;
    if (Math.abs(dx) <= estSpanW * 0.26) {
      if (dz >= estSpanD * 0.18 && p.y >= innerCeilingY - cranialBandH * 1.15) {
        posZFaceYs.push(p.y);
      } else if (dz <= -estSpanD * 0.18 && p.y >= innerCeilingY - cranialBandH * 1.15) {
        negZFaceYs.push(p.y);
      }
    }
    if (p.y <= innerCeilingY - cranialBandH * 0.45 && Math.abs(dx) <= estSpanW * 0.42) {
      if (dz > 0) posZTailMax = Math.max(posZTailMax, dz);
      else negZTailMax = Math.max(negZTailMax, -dz);
    }
  }
  posZFaceYs.sort((a, b) => a - b);
  negZFaceYs.sort((a, b) => a - b);

  const posZBottom = posZFaceYs.length >= 3 ? percentileSorted(posZFaceYs, 0.10) : innerCeilingY;
  const negZBottom = negZFaceYs.length >= 3 ? percentileSorted(negZFaceYs, 0.10) : innerCeilingY;

  // Flip 180 deg around Y ONLY when -Z is clearly the open face side and +Z carries the back hair/ponytail
  let recommendedRotYDeg = 0;
  const negZIsMoreOpen = negZBottom - posZBottom > cranialBandH * 0.22;
  const posZHasPonytail =
    posZTailMax > negZTailMax * 1.25 &&
    posZTailMax > estSpanD * 0.56 &&
    negZFaceYs.length <= posZFaceYs.length * 0.65;
  if (negZIsMoreOpen || posZHasPonytail) {
    recommendedRotYDeg = 180;
  }

  const leftOuter =
    leftDists.length >= 4 ? percentileSorted(leftDists, 0.88) : estSpanW * 0.5;
  const rightOuter =
    rightDists.length >= 4 ? percentileSorted(rightDists, 0.88) : estSpanW * 0.5;
  const leftInner =
    leftDists.length >= 4 ? percentileSorted(leftDists, 0.14) : leftOuter * 0.86;
  const rightInner =
    rightDists.length >= 4 ? percentileSorted(rightDists, 0.14) : rightOuter * 0.86;

  const backOuter =
    backDists.length >= 4 ? percentileSorted(backDists, 0.88) : estSpanD * 0.5;
  const backInner =
    backDists.length >= 4 ? percentileSorted(backDists, 0.14) : backOuter * 0.86;

  const hasFrontHairline = frontDists.length >= 4;
  const frontOuter = hasFrontHairline
    ? percentileSorted(frontDists, 0.88)
    : backOuter * 0.88;
  const frontInner = hasFrontHairline
    ? percentileSorted(frontDists, 0.16)
    : backInner * 0.88;

  // Center pivot on inner skull cavity (never dragged backward by protruding ponytails)
  const coreCx = estCx + (rightInner - leftInner) * 0.35;
  const coreCz =
    estCz + clamp((frontInner - backInner) * 0.25, -estSpanD * 0.08, estSpanD * 0.08);
  const innerCrownAnchor = new THREE.Vector3(coreCx, innerCeilingY, coreCz);

  const outerWidth = Math.max(leftOuter + rightOuter, estSpanW * 0.60, 0.001);
  const innerWidth = clamp(leftInner + rightInner, outerWidth * 0.52, outerWidth);
  const outerDepth = Math.max(frontOuter + backOuter, estSpanD * 0.60, 0.001);
  const innerDepth = clamp(frontInner + backInner, outerDepth * 0.52, outerDepth);

  // 5. Measure front bangs opening vs side/back drop
  const frontFaceYs: number[] = [];
  const sideBackYs: number[] = [];
  for (const p of pts) {
    if (p.y > innerCeilingY) continue;
    const dx = p.x - coreCx;
    const dz = (p.z - coreCz) * (recommendedRotYDeg === 180 ? -1 : 1);
    if (
      Math.abs(dx) <= estSpanW * 0.26 &&
      dz >= estSpanD * 0.20 &&
      p.y >= innerCeilingY - cranialBandH * 0.90
    ) {
      frontFaceYs.push(p.y);
    }
    if (
      (Math.abs(dx) > estSpanW * 0.28 || dz < -estSpanD * 0.18) &&
      p.y >= innerCeilingY - cranialBandH * 1.15
    ) {
      sideBackYs.push(p.y);
    }
  }
  frontFaceYs.sort((a, b) => a - b);
  sideBackYs.sort((a, b) => a - b);

  const bangsBottomY = frontFaceYs.length >= 4 ? percentileSorted(frontFaceYs, 0.08) : null;
  const sideBackBottomY =
    sideBackYs.length >= 6 ? percentileSorted(sideBackYs, 0.08) : minY;
  const hasFrontBangsGap =
    bangsBottomY === null ||
    bangsBottomY - sideBackBottomY > cranialBandH * 0.12 ||
    innerCeilingY - bangsBottomY < cranialBandH * 0.45;

  return {
    boundsSize: size,
    crownAnchor,
    innerCrownAnchor,
    capWidth,
    capDepth,
    recommendedRotYDeg,
    hairProfile: {
      boundsMinY: minY,
      boundsMaxY: maxY,
      domeTopY,
      innerCeilingY,
      cranialBandH,
      innerWidth,
      outerWidth,
      innerDepth,
      outerDepth,
      hasFrontHairline,
      leftOuter,
      rightOuter,
      backOuter,
      frontOuter,
      bangsBottomY,
      sideBackBottomY,
      hasFrontBangsGap,
    },
  };
}

/**
 * Parses an ArrayBuffer (.glb or .gltf) in-browser using Three.js GLTFLoader.
 * Preserves original mesh vertices, textures, and materials untouched (zero deformation).
 */
export async function loadExternalHairFromBuffer(
  buffer: ArrayBuffer,
  fileName: string
): Promise<LoadedExternalHairAsset> {
  const lower = fileName.toLowerCase();
  if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
    throw new Error('Format file harus .glb atau .gltf.');
  }

  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (result) => resolve(result),
      (err) => reject(err instanceof Error ? err : new Error('Gagal membaca file GLB/GLTF.'))
    );
  });

  const modelNode = gltf.scene;
  modelNode.updateMatrixWorld(true);

  let meshCount = 0;
  let vertexCount = 0;
  const materials: MaterialSnapshot[] = [];
  const seenMats = new Set<THREE.Material>();
  const meshEntries: MeshGeometryEntry[] = [];

  modelNode.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      meshCount += 1;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const pos = mesh.geometry?.attributes?.position;
      if (pos) {
        vertexCount += pos.count;
        meshEntries.push({
          mesh,
          meshToModel: mesh.matrixWorld.clone(),
        });
      }

      const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      matList.forEach((m) => {
        if (m && !seenMats.has(m)) {
          seenMats.add(m);
          const std = m as THREE.MeshStandardMaterial;
          materials.push({
            material: m,
            originalColor: std.color ? std.color.clone() : null,
            originalRoughness: typeof std.roughness === 'number' ? std.roughness : null,
            originalMetalness: typeof std.metalness === 'number' ? std.metalness : null,
          });
        }
      });
    }
  });

  if (meshCount === 0 || vertexCount === 0) {
    throw new Error('File GLB/GLTF tidak mengandung geometri mesh 3D yang valid.');
  }

  const {
    boundsSize,
    crownAnchor,
    innerCrownAnchor,
    capWidth,
    capDepth,
    recommendedRotYDeg,
    hairProfile,
  } = analyzeHairGeometry(meshEntries);
  const autoScale = 0.94 / Math.max(capWidth, capDepth, 0.001);
  const autoOffset = innerCrownAnchor.clone().negate();

  const rootGroup = new THREE.Group();
  rootGroup.name = 'ImportedExternalHair';
  rootGroup.add(modelNode);

  return {
    fileName,
    meshCount,
    vertexCount,
    rootGroup,
    modelNode,
    boundsSize,
    crownAnchor,
    innerCrownAnchor,
    capWidth,
    capDepth,
    recommendedRotYDeg,
    autoScale,
    autoOffset,
    hairProfile,
    meshEntries,
    materials,
    dispose: () => {
      modelNode.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          matList.forEach((m) => {
            if (!m) return;
            const std = m as THREE.MeshStandardMaterial;
            std.map?.dispose();
            std.normalMap?.dispose();
            std.roughnessMap?.dispose();
            std.metalnessMap?.dispose();
            m.dispose();
          });
        }
      });
    },
  };
}

/**
 * Parses an uploaded .glb or .gltf File in-browser using Three.js GLTFLoader.
 */
export async function loadExternalHairFromFile(file: File): Promise<LoadedExternalHairAsset> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) {
    throw new Error('Format file harus .glb atau .gltf.');
  }
  const buffer = await file.arrayBuffer();
  return loadExternalHairFromBuffer(buffer, file.name);
}

/**
 * Legacy v1 fit computation preserved ONLY so previously adjusted and saved user GLB configs
 * (without fitVersion === 2) stay pixel-identical and are never re-fitted.
 */
function computeHeadAdaptiveExternalFitV1(
  asset: LoadedExternalHairAsset,
  rawHeadConfig: HeadConfig
): {
  fitScaleX: number;
  fitScaleY: number;
  fitScaleZ: number;
  anchorWorldY: number;
  anchorWorldZ: number;
  pivotLocal: THREE.Vector3;
} {
  const headConfig = sanitizeHeadConfig(rawHeadConfig);
  const metrics = getHeadMetrics(headConfig);

  const targetCapW = headConfig.width * 1.12;
  const targetCapD = headConfig.depth * 1.13;

  const rawSx = targetCapW / Math.max(asset.capWidth, 0.001);
  const rawSz = targetCapD / Math.max(asset.capDepth, 0.001);
  const uniformFit = (rawSx + rawSz) * 0.5;

  const fitScaleX = clamp(rawSx, uniformFit * 0.88, uniformFit * 1.14);
  const fitScaleZ = clamp(rawSz, uniformFit * 0.88, uniformFit * 1.14);
  const heightRatio = clamp(headConfig.height / 0.73, 0.9, 1.1);
  const fitScaleY = uniformFit * heightRatio;

  const crownThickness = clamp(headConfig.height * 0.055, 0.032, 0.052);
  const anchorWorldY = metrics.crownTopY + crownThickness;
  const anchorWorldZ = -0.015;

  return {
    fitScaleX,
    fitScaleY,
    fitScaleZ,
    anchorWorldY,
    anchorWorldZ,
    pivotLocal: asset.crownAnchor,
  };
}

/**
 * V2 Smart Auto Hair Fit: calibrated using the "ponytail pink" reference
 * (proportional X/Y/Z cranial mapping against active HeadConfig without using
 * fixed scales across models or mutating original GLB vertices).
 */
export function computeHeadAdaptiveExternalFit(
  asset: LoadedExternalHairAsset,
  rawHeadConfig: HeadConfig
): {
  fitScaleX: number;
  fitScaleY: number;
  fitScaleZ: number;
  anchorWorldY: number;
  anchorWorldZ: number;
  pivotLocal: THREE.Vector3;
} {
  const headConfig = sanitizeHeadConfig(rawHeadConfig);
  const metrics = getHeadMetrics(headConfig);
  const prof = asset.hairProfile;

  // 1. Cranial cavity & mid-temple outer proportions (independent per GLB)
  const widthCavityRatio = clamp(prof.innerWidth / Math.max(prof.outerWidth, 0.001), 0.52, 1.0);
  const depthCavityRatio = clamp(prof.innerDepth / Math.max(prof.outerDepth, 0.001), 0.52, 1.0);

  const targetInnerW = headConfig.width * 1.07;
  const targetOuterW = headConfig.width * 1.28;
  const targetInnerD = headConfig.depth * 1.06;
  const targetOuterD = headConfig.depth * 1.25;

  const sxInner = targetInnerW / Math.max(prof.innerWidth, 0.001);
  const sxOuter = targetOuterW / Math.max(prof.outerWidth, 0.001);
  const szInner = targetInnerD / Math.max(prof.innerDepth, 0.001);
  const szOuter = targetOuterD / Math.max(prof.outerDepth, 0.001);

  const isThickShellX = widthCavityRatio < 0.85;
  const isThickShellZ = depthCavityRatio < 0.85;

  let fitScaleX = isThickShellX
    ? clamp(sxInner * 0.65 + sxOuter * 0.35, sxOuter * 0.88, sxOuter * 1.15)
    : clamp(sxInner * 0.40 + sxOuter * 0.60, sxOuter * 0.88, sxOuter * 1.12);

  let fitScaleZ = isThickShellZ
    ? clamp(szInner * 0.65 + szOuter * 0.35, szOuter * 0.88, szOuter * 1.14)
    : clamp(szInner * 0.40 + szOuter * 0.60, szOuter * 0.88, szOuter * 1.12);

  // Preserve head width-vs-depth ratio (calibrated with ponytail pink: ~1.16 X/Z aspect)
  const uniformXZ = (fitScaleX + fitScaleZ) * 0.5;
  fitScaleX = clamp(fitScaleX, uniformXZ * 0.84, uniformXZ * 1.18);
  fitScaleZ = clamp(fitScaleZ, uniformXZ * 0.84, uniformXZ * 1.18);

  // 2. Proportional Y scale calibrated to ponytail pink ratio (1.22 / 1.35 ≈ 0.905)
  const heightRatio = clamp(headConfig.height / 0.73, 0.88, 1.14);
  let fitScaleY = uniformXZ * 0.905 * heightRatio;

  // Gentle guard ONLY for ultra-shallow caps (never stretch normal/long hair)
  const dropBelowRoof = Math.max(prof.innerCeilingY - prof.boundsMinY, 0.001);
  const scaledDrop = dropBelowRoof * fitScaleY;
  const minCapDrop = headConfig.height * 0.44;
  if (scaledDrop < minCapDrop && scaledDrop > 0.001) {
    fitScaleY *= clamp(minCapDrop / scaledDrop, 1.0, 1.14);
  }

  // 3. Anchor inner scalp ceiling snugly onto crownTopY (calibrated to ponytail pink -0.005 Z)
  const crownCushion = clamp(headConfig.height * 0.040, 0.024, 0.044);
  const anchorWorldY = metrics.crownTopY + crownCushion;
  const anchorWorldZ = -clamp(headConfig.depth * 0.007, 0.004, 0.009);

  return {
    fitScaleX,
    fitScaleY,
    fitScaleZ,
    anchorWorldY,
    anchorWorldZ,
    pivotLocal: asset.innerCrownAnchor,
  };
}

/**
 * Validates the transformed hair in head-local space (including user rotation)
 * before applying auto-fit, preserving better working configurations.
 */
export function validateExternalHairFit(
  asset: LoadedExternalHairAsset,
  rawCfg: ExternalHairConfig,
  rawHeadConfig: HeadConfig
): HairFitValidationResult {
  const cfg = sanitizeExternalHairConfig(rawCfg);
  const headConfig = sanitizeHeadConfig(rawHeadConfig);
  const metrics = getHeadMetrics(headConfig);
  const fit =
    cfg.fitVersion === 2
      ? computeHeadAdaptiveExternalFit(asset, headConfig)
      : computeHeadAdaptiveExternalFitV1(asset, headConfig);

  const sx = fit.fitScaleX * cfg.scale * cfg.scaleX;
  const sy = fit.fitScaleY * cfg.scale * cfg.scaleY;
  const sz = fit.fitScaleZ * cfg.scale * cfg.scaleZ;
  const rotEuler = new THREE.Euler(
    THREE.MathUtils.degToRad(cfg.rotXDeg),
    THREE.MathUtils.degToRad(cfg.rotYDeg),
    THREE.MathUtils.degToRad(cfg.rotZDeg)
  );

  const p = new THREE.Vector3();
  const eyeWindowYs: number[] = [];
  let maxTopY = -Infinity;
  let minLeftX = Infinity;
  let maxRightX = -Infinity;
  let minBackZ = Infinity;

  for (const entry of asset.meshEntries) {
    const posAttr = entry.mesh.geometry?.attributes?.position;
    if (!posAttr) continue;
    const step = posAttr.count > 8000 ? Math.ceil(posAttr.count / 8000) : 1;
    for (let i = 0; i < posAttr.count; i += step) {
      p.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(entry.meshToModel);
      p.set(
        (p.x - fit.pivotLocal.x) * sx,
        (p.y - fit.pivotLocal.y) * sy,
        (p.z - fit.pivotLocal.z) * sz
      ).applyEuler(rotEuler);
      const wx = p.x + cfg.posX;
      const wy = p.y + fit.anchorWorldY + cfg.posY;
      const wz = p.z + fit.anchorWorldZ + cfg.posZ;

      maxTopY = Math.max(maxTopY, wy);
      if (wy >= metrics.browY - headConfig.height * 0.25 && wy <= metrics.crownTopY + 0.08) {
        minLeftX = Math.min(minLeftX, wx);
        maxRightX = Math.max(maxRightX, wx);
        minBackZ = Math.min(minBackZ, wz);
      }
      if (
        Math.abs(wx) <= metrics.halfW * 0.65 &&
        wz >= metrics.halfD * 0.78 &&
        wy >= metrics.chinY + headConfig.height * 0.08 &&
        wy <= metrics.crownTopY
      ) {
        eyeWindowYs.push(wy);
      }
    }
  }

  eyeWindowYs.sort((a, b) => a - b);

  const eyeMinY = eyeWindowYs.length >= 3 ? percentileSorted(eyeWindowYs, 0.06) : metrics.browY;
  const eyesClear = eyeMinY >= metrics.centerY + headConfig.height * 0.02;

  const anchorDiff = Math.abs(fit.anchorWorldY + cfg.posY - metrics.crownTopY);
  const notFloating = anchorDiff <= 0.14;
  const topCovered = maxTopY >= metrics.crownTopY - 0.01;
  const templesCovered = minLeftX <= -metrics.halfW * 0.99 && maxRightX >= metrics.halfW * 0.99;
  const backCovered = minBackZ <= -metrics.halfD * 0.99;

  const scaleSpread = Math.max(sx, sy, sz) / Math.max(Math.min(sx, sy, sz), 0.001);
  const cranialOuterW = asset.hairProfile.outerWidth * sx;
  const proportionBalanced = scaleSpread <= 1.45 && cranialOuterW <= headConfig.width * 1.75;

  const issues: string[] = [];
  if (!eyesClear) issues.push('poni menutupi area mata');
  if (!notFloating) issues.push('rambut melayang di atas kepala');
  if (!topCovered) issues.push('bagian atas kepala terbuka');
  if (!templesCovered) issues.push('pelipis kiri/kanan kopong');
  if (!backCovered) issues.push('belakang kepala tidak tertutup');
  if (!proportionBalanced) issues.push('skala terlalu besar atau tidak seimbang');

  let score = 0;
  if (eyesClear) score += 25;
  if (notFloating) score += 20;
  if (topCovered) score += 15;
  if (templesCovered) score += 15;
  if (backCovered) score += 10;
  if (proportionBalanced) score += 15;

  return {
    valid: issues.length === 0,
    score,
    eyesClear,
    notFloating,
    topCovered,
    templesCovered,
    backCovered,
    proportionBalanced,
    issues,
  };
}

/**
 * Applies live position, rotation, uniform & per-axis scale, and material overrides
 * onto the imported GLB/GLTF root anchored to HeadConfig (never altering mesh vertices).
 */
export function applyExternalHairTransform(
  asset: LoadedExternalHairAsset,
  rawCfg: ExternalHairConfig,
  rawHeadConfig: HeadConfig
): void {
  const cfg = sanitizeExternalHairConfig(rawCfg);
  const headConfig = sanitizeHeadConfig(rawHeadConfig);
  const fit =
    cfg.fitVersion === 2
      ? computeHeadAdaptiveExternalFit(asset, headConfig)
      : computeHeadAdaptiveExternalFitV1(asset, headConfig);

  const totalSx = fit.fitScaleX * cfg.scale * cfg.scaleX;
  const totalSy = fit.fitScaleY * cfg.scale * cfg.scaleY;
  const totalSz = fit.fitScaleZ * cfg.scale * cfg.scaleZ;

  asset.modelNode.position.set(
    -fit.pivotLocal.x * totalSx,
    -fit.pivotLocal.y * totalSy,
    -fit.pivotLocal.z * totalSz
  );
  asset.modelNode.scale.set(totalSx, totalSy, totalSz);

  asset.rootGroup.position.set(
    cfg.posX,
    fit.anchorWorldY + cfg.posY,
    fit.anchorWorldZ + cfg.posZ
  );
  asset.rootGroup.rotation.set(
    THREE.MathUtils.degToRad(cfg.rotXDeg),
    THREE.MathUtils.degToRad(cfg.rotYDeg),
    THREE.MathUtils.degToRad(cfg.rotZDeg)
  );

  const targetCol = new THREE.Color(cfg.color);
  for (const snap of asset.materials) {
    const std = snap.material as THREE.MeshStandardMaterial;
    if (!std) continue;
    if (cfg.materialMode === 'original') {
      if (std.color && snap.originalColor) std.color.copy(snap.originalColor);
      if (typeof std.roughness === 'number' && snap.originalRoughness !== null) {
        std.roughness = snap.originalRoughness;
      }
      if (typeof std.metalness === 'number' && snap.originalMetalness !== null) {
        std.metalness = snap.originalMetalness;
      }
    } else if (cfg.materialMode === 'tint') {
      if (std.color && snap.originalColor) {
        std.color.copy(snap.originalColor).multiply(targetCol);
      } else if (std.color) {
        std.color.copy(targetCol);
      }
      if (typeof std.roughness === 'number') std.roughness = cfg.roughness;
      if (typeof std.metalness === 'number') std.metalness = cfg.metalness;
    } else {
      if (std.color) std.color.copy(targetCol);
      if (typeof std.roughness === 'number') std.roughness = cfg.roughness;
      if (typeof std.metalness === 'number') std.metalness = cfg.metalness;
    }
    std.needsUpdate = true;
  }
}
