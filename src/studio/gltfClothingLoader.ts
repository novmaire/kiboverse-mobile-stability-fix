import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { SmartFitV2Config } from './clothingCatalog';
import {
  type BodyProfileId,
  BODY_PROFILE_SPECS,
  DEFAULT_BODY_PROFILE,
  sanitizeBodyProfile,
} from './bodyProfile';
import {
  type R15SkeletonRig,
  attachSkinnedOutline,
  lerp,
  smoothstep,
} from './seamlessR15Body';

export type ClothingGarmentScope = 'full_outfit' | 'top' | 'bottom' | 'shoe';

export interface CustomClothingFitConfig {
  autoFitted: boolean;
  fittedBodyProfile: BodyProfileId;
  garmentScope: ClothingGarmentScope;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  clearance: number;
  preserveSilhouette: boolean;
}

export const DEFAULT_CUSTOM_CLOTHING_CLEARANCE = 0.008;

export const DEFAULT_CUSTOM_CLOTHING_FIT: CustomClothingFitConfig = {
  autoFitted: false,
  fittedBodyProfile: DEFAULT_BODY_PROFILE,
  garmentScope: 'full_outfit',
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  offsetX: 0,
  offsetY: 0,
  offsetZ: 0,
  clearance: DEFAULT_CUSTOM_CLOTHING_CLEARANCE,
  preserveSilhouette: true,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function sanitizeCustomClothingFit(
  raw?: Partial<CustomClothingFitConfig> | null
): CustomClothingFitConfig {
  const r = raw ?? {};
  const scope: ClothingGarmentScope =
    r.garmentScope === 'top' ||
    r.garmentScope === 'bottom' ||
    r.garmentScope === 'shoe' ||
    r.garmentScope === 'full_outfit'
      ? r.garmentScope
      : 'full_outfit';
  return {
    autoFitted: Boolean(r.autoFitted),
    fittedBodyProfile: sanitizeBodyProfile(r.fittedBodyProfile),
    garmentScope: scope,
    scaleX: clamp(typeof r.scaleX === 'number' && Number.isFinite(r.scaleX) ? r.scaleX : 1, 0.72, 1.45),
    scaleY: clamp(typeof r.scaleY === 'number' && Number.isFinite(r.scaleY) ? r.scaleY : 1, 0.72, 1.45),
    scaleZ: clamp(typeof r.scaleZ === 'number' && Number.isFinite(r.scaleZ) ? r.scaleZ : 1, 0.72, 1.45),
    offsetX: clamp(typeof r.offsetX === 'number' && Number.isFinite(r.offsetX) ? r.offsetX : 0, -0.3, 0.3),
    offsetY: clamp(typeof r.offsetY === 'number' && Number.isFinite(r.offsetY) ? r.offsetY : 0, -0.35, 0.35),
    offsetZ: clamp(typeof r.offsetZ === 'number' && Number.isFinite(r.offsetZ) ? r.offsetZ : 0, -0.25, 0.25),
    clearance: clamp(
      typeof r.clearance === 'number' && Number.isFinite(r.clearance)
        ? r.clearance
        : DEFAULT_CUSTOM_CLOTHING_CLEARANCE,
      0.006,
      0.045
    ),
    preserveSilhouette: typeof r.preserveSilhouette === 'boolean' ? r.preserveSilhouette : true,
  };
}

export function sanitizeCustomClothingFitMap(raw: unknown): Record<string, CustomClothingFitConfig> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, CustomClothingFitConfig> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || !val || typeof val !== 'object') continue;
    out[key] = sanitizeCustomClothingFit(val as Partial<CustomClothingFitConfig>);
  }
  return out;
}

export interface ClothingMeshEntry {
  mesh: THREE.Mesh;
  name: string;
  meshToModel: THREE.Matrix4;
}

export interface CrossSectionSlice {
  y: number;
  cx: number;
  cz: number;
  hw: number;
  hd: number;
  count: number;
}

export type SleeveLayerRole = 'outer' | 'inner' | 'single' | 'none';

export interface ClothingMeshMeta {
  minY: number;
  maxY: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  isDetail: boolean;
  isCollarOrHood: boolean;
  isSkirt: boolean;
  sleeveLayer: SleeveLayerRole;
}

export interface ClothingAnalysisSummary {
  boundsMin: THREE.Vector3;
  boundsMax: THREE.Vector3;
  boundsSize: THREE.Vector3;
  center: THREE.Vector3;
  detectedScope: ClothingGarmentScope;
  torsoHalfW: number;
  torsoHalfD: number;
  leftArmCenterX: number | null;
  rightArmCenterX: number | null;
  hasSleeves: boolean;
  armHalfW: number;
  legCenterOffsetX: number;
  legHalfW: number;
  hasSkirtOrWideBottom: boolean;
  bodyMaxY?: number;
  torsoSlices?: CrossSectionSlice[];
  leftArmSlices?: CrossSectionSlice[];
  rightArmSlices?: CrossSectionSlice[];
  leftLegSlices?: CrossSectionSlice[];
  rightLegSlices?: CrossSectionSlice[];
  armMinY?: number | null;
  armMaxY?: number | null;
  hasLayeredSleeves?: boolean;
  hasShoes?: boolean;
  hasSkirtMesh?: boolean;
  crotchY?: number | null;
  skirtMinY?: number | null;
  skirtMaxY?: number | null;
  waistHalfW?: number;
  waistHalfD?: number;
  meshMeta?: ClothingMeshMeta[];
}

export interface LoadedExternalClothingAsset {
  fileName: string;
  meshCount: number;
  vertexCount: number;
  rootGroup: THREE.Group;
  meshEntries: ClothingMeshEntry[];
  analysis: ClothingAnalysisSummary;
  dispose: () => void;
}

const RE_TORSO_KW = /(shirt|tee|tshirt|jacket|hoodie|blouse|coat|(?:^|[_\-. ])top(?:$|[_\-. 0-9])|crop_?top|tank_?top|torso|vest|sweater|kemeja|baju|jaket|cardigan|blazer|bodice|varsity)/;
const RE_BOTTOM_KW = /(pant|jean|trouser|short|skirt|rok|celana|legging|bottom|dress|gaun)/;
const RE_SHOE_KW = /(shoe|boot|sneaker|sepatu|sandal|foot|sole|heel)/;
const RE_SLEEVE_KW = /(sleeve|(?:^|[_\-. ])arm(?:$|[_\-. 0-9s])|leftarm|rightarm|upperarm|lowerarm|elbow|forearm|wrist|cuff|lengan|bahu)/;
const RE_LEG_KW = /((?:^|[_\-. ])leg(?:$|[_\-. 0-9s])|leftleg|rightleg|upperleg|lowerleg|thigh|shin|calf|pant|jean|trouser|kaki|celana|short)/;
const RE_SKIRT_KW = /(skirt|rok|pleat|dress|gaun|tutu|frill|peplum)/;
const RE_COLLAR_HOOD_KW = /(collar|kerah|hood(?!ie)|hoodie_?cap|lapel|neckband|headphone|scarf)/;
const RE_DETAIL_KW = /(collar|kerah|necktie|(?:^|[_\-. ])(?:bow|tie|tag|lace)(?:$|[_\-. 0-9s])|pita|button|kancing|dasi|hood(?!ie)|pocket|badge|logo|strap|zipper|resleting|buckle|belt|sabuk|renda|brooch|medal|patch|headphone|drawstring|emblem)/;
const RE_INNER_SLEEVE_KW = /(inner|under|dalam|undershirt|forearm|lower|cuff|wrist|base_sleeve|longsleeve)/;
const RE_OUTER_SLEEVE_KW = /(outer|jacket|shirt|hoodie|coat|overshirt|luar|upper|short|cardigan|varsity|blazer|main)/;

function detectScopeFromNamesAndBounds(
  fileName: string,
  entries: ClothingMeshEntry[],
  size: THREE.Vector3
): ClothingGarmentScope {
  const joinedNames = `${fileName} ${entries.map((e) => e.name).join(' ')}`.toLowerCase();
  const hasTorsoKw = RE_TORSO_KW.test(joinedNames);
  const hasBottomKw = RE_BOTTOM_KW.test(joinedNames);
  const hasShoeKw = RE_SHOE_KW.test(joinedNames);
  const hasDressKw = /(dress|gaun)/.test(joinedNames);

  if (hasDressKw) return 'full_outfit';
  if (hasTorsoKw && hasBottomKw) return 'full_outfit';
  if (hasShoeKw && !hasTorsoKw && !hasBottomKw && size.y < Math.max(size.x, size.z) * 1.1) {
    return 'shoe';
  }
  if (hasBottomKw && !hasTorsoKw) return 'bottom';
  if (hasTorsoKw && !hasBottomKw) return 'top';

  const hwRatio = size.y / Math.max(0.0001, size.x);
  if (hwRatio < 0.72 && entries.length <= 4) {
    return 'top';
  }
  return 'full_outfit';
}

function medianOrFallback(values: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.5)];
}

function percentile(values: number[], p: number, fallback: number): number {
  if (values.length === 0) return fallback;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = clamp(Math.floor((sorted.length - 1) * p), 0, sorted.length - 1);
  return sorted[idx];
}

function buildCrossSectionSlices(
  pts: Array<{ x: number; y: number; z: number }>,
  minY: number,
  maxY: number,
  binCount: number,
  fallbackCx: number,
  fallbackCz: number,
  fallbackHw: number,
  fallbackHd: number
): CrossSectionSlice[] {
  const span = maxY - minY;
  if (pts.length < 4 || span <= 1e-4 || binCount < 2) {
    return [
      { y: minY, cx: fallbackCx, cz: fallbackCz, hw: fallbackHw, hd: fallbackHd, count: pts.length },
      { y: maxY, cx: fallbackCx, cz: fallbackCz, hw: fallbackHw, hd: fallbackHd, count: pts.length },
    ];
  }

  const bins: Array<{ xs: number[]; zs: number[] }> = Array.from({ length: binCount }, () => ({
    xs: [],
    zs: [],
  }));
  for (const p of pts) {
    const t = clamp((p.y - minY) / span, 0, 0.999999);
    const bi = Math.floor(t * binCount);
    bins[bi].xs.push(p.x);
    bins[bi].zs.push(p.z);
  }

  const raw: CrossSectionSlice[] = [];
  for (let i = 0; i < binCount; i++) {
    const b = bins[i];
    if (b.xs.length < 4) continue;
    const xLo = percentile(b.xs, 0.02, fallbackCx - fallbackHw);
    const xHi = percentile(b.xs, 0.98, fallbackCx + fallbackHw);
    const zLo = percentile(b.zs, 0.02, fallbackCz - fallbackHd);
    const zHi = percentile(b.zs, 0.98, fallbackCz + fallbackHd);
    const cx = (xLo + xHi) * 0.5;
    const cz = (zLo + zHi) * 0.5;
    const hw = Math.max(0.015, (xHi - xLo) * 0.5);
    const hd = Math.max(0.015, (zHi - zLo) * 0.5);
    raw.push({
      y: minY + ((i + 0.5) / binCount) * span,
      cx,
      cz,
      hw,
      hd,
      count: b.xs.length,
    });
  }

  if (raw.length === 0) {
    return [
      { y: minY, cx: fallbackCx, cz: fallbackCz, hw: fallbackHw, hd: fallbackHd, count: pts.length },
      { y: maxY, cx: fallbackCx, cz: fallbackCz, hw: fallbackHw, hd: fallbackHd, count: pts.length },
    ];
  }

  // Guard tiny pinched end-cap slices from amplifying radial normalization
  const medHw = Math.max(0.02, medianOrFallback(raw.map((s) => s.hw), fallbackHw));
  const medHd = Math.max(0.02, medianOrFallback(raw.map((s) => s.hd), fallbackHd));
  for (const s of raw) {
    if (s.hw < medHw * 0.45) s.hw = medHw;
    if (s.hd < medHd * 0.45) s.hd = medHd;
  }

  if (raw.length <= 2) return raw;

  // Subtle 3-tap smoothing prevents abrupt jumps while keeping steep tapers crisp and straight
  return raw.map((s, i) => {
    const prev = raw[Math.max(0, i - 1)];
    const next = raw[Math.min(raw.length - 1, i + 1)];
    return {
      y: s.y,
      cx: prev.cx * 0.15 + s.cx * 0.7 + next.cx * 0.15,
      cz: prev.cz * 0.15 + s.cz * 0.7 + next.cz * 0.15,
      hw: Math.max(0.02, prev.hw * 0.15 + s.hw * 0.7 + next.hw * 0.15),
      hd: Math.max(0.02, prev.hd * 0.15 + s.hd * 0.7 + next.hd * 0.15),
      count: s.count,
    };
  });
}

function sampleCrossSection(
  slices: CrossSectionSlice[] | undefined,
  y: number,
  fallback: { cx: number; cz: number; hw: number; hd: number }
): { cx: number; cz: number; hw: number; hd: number } {
  if (!slices || slices.length === 0) return fallback;
  if (slices.length === 1 || y <= slices[0].y) return slices[0];
  const last = slices[slices.length - 1];
  if (y >= last.y) return last;
  for (let i = 0; i < slices.length - 1; i++) {
    const a = slices[i];
    const b = slices[i + 1];
    if (y >= a.y && y <= b.y) {
      const t = clamp((y - a.y) / Math.max(1e-5, b.y - a.y), 0, 1);
      return {
        cx: lerp(a.cx, b.cx, t),
        cz: lerp(a.cz, b.cz, t),
        hw: lerp(a.hw, b.hw, t),
        hd: lerp(a.hd, b.hd, t),
      };
    }
  }
  return last;
}

/**
 * Projects an XZ point strictly onto the exterior of a rounded rectangle if it lies inside.
 * Points already outside are returned unchanged.
 */
function enforceOutsideRoundedBox(
  x: number,
  z: number,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  radius: number
): [number, number] {
  const dx = x - cx;
  const dz = z - cz;
  const r = Math.max(0.001, Math.min(radius, halfW - 0.001, halfD - 0.001));
  const bx = halfW - r;
  const bz = halfD - r;
  const ax = Math.abs(dx);
  const az = Math.abs(dz);
  const qx = ax - bx;
  const qz = az - bz;
  const outLen = Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
  const inDist = Math.min(Math.max(qx, qz), 0);
  const sdf = outLen + inDist - r;
  if (sdf >= 0) return [x, z];

  const sx = dx >= 0 ? 1 : -1;
  const sz = dz >= 0 ? 1 : -1;
  if (qx > 0 && qz > 0) {
    const len = Math.hypot(qx, qz) || 1;
    return [cx + sx * (bx + (qx / len) * r), cz + sz * (bz + (qz / len) * r)];
  }
  if (qx >= qz) {
    return [cx + sx * halfW, z];
  }
  return [x, cz + sz * halfD];
}

function getSideFromName(name: string): 1 | -1 | 0 {
  const n = name.toLowerCase();
  const isLeft = /(left|_l\b|\.l\b|-l\b|\bl_|kiri)/.test(n);
  const isRight = /(right|_r\b|\.r\b|-r\b|\br_|kanan)/.test(n);
  if (isLeft && !isRight) return 1;
  if (isRight && !isLeft) return -1;
  return 0;
}

function isSleeveName(name: string): boolean {
  return RE_SLEEVE_KW.test(name.toLowerCase());
}

type VertexZone =
  | 'left_arm'
  | 'right_arm'
  | 'torso'
  | 'skirt'
  | 'left_leg'
  | 'right_leg'
  | 'left_shoe'
  | 'right_shoe';

function getZoneHintFromName(name: string): VertexZone | 'any_arm' | 'any_leg' | 'any_shoe' | null {
  const n = name.toLowerCase();
  const side = getSideFromName(n);
  if (RE_SHOE_KW.test(n)) {
    return side === 1 ? 'left_shoe' : side === -1 ? 'right_shoe' : 'any_shoe';
  }
  if (RE_SKIRT_KW.test(n) && !RE_TORSO_KW.test(n)) {
    return 'skirt';
  }
  if (RE_SLEEVE_KW.test(n)) {
    return side === 1 ? 'left_arm' : side === -1 ? 'right_arm' : 'any_arm';
  }
  if (RE_LEG_KW.test(n) && !RE_TORSO_KW.test(n)) {
    return side === 1 ? 'left_leg' : side === -1 ? 'right_leg' : 'any_leg';
  }
  if (/(torso|shirt|chest|collar|bow|jacket|bodice|waist|vest|baju|badan|kemeja|jaket)/.test(n)) {
    return 'torso';
  }
  return null;
}

export function analyzeClothingEntries(
  fileName: string,
  entries: ClothingMeshEntry[]
): ClothingAnalysisSummary {
  const boundsMin = new THREE.Vector3(Infinity, Infinity, Infinity);
  const boundsMax = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const pts: Array<{ x: number; y: number; z: number; name: string; entryIdx: number }> = [];
  let totalVerts = 0;

  for (const e of entries) {
    const pos = e.mesh.geometry?.attributes?.position;
    if (pos) totalVerts += pos.count;
  }
  const stride = totalVerts > 28000 ? Math.ceil(totalVerts / 28000) : 1;
  const v = new THREE.Vector3();

  const meshMeta: ClothingMeshMeta[] = entries.map((e, entryIdx) => {
    const pos = e.mesh.geometry?.attributes?.position;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    if (pos) {
      for (let i = 0; i < pos.count; i += stride) {
        v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(e.meshToModel);
        if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) continue;
        boundsMin.min(v);
        boundsMax.max(v);
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
        if (v.z < minZ) minZ = v.z;
        if (v.z > maxZ) maxZ = v.z;
        pts.push({ x: v.x, y: v.y, z: v.z, name: e.name, entryIdx });
      }
    }
    if (!Number.isFinite(minX)) {
      minX = -0.1; maxX = 0.1; minY = 0; maxY = 0.2; minZ = -0.1; maxZ = 0.1;
    }
    const lower = e.name.toLowerCase();
    const isSkirt = RE_SKIRT_KW.test(lower);
    const isLimb = RE_SLEEVE_KW.test(lower) || RE_LEG_KW.test(lower);
    const isCollarOrHood = RE_COLLAR_HOOD_KW.test(lower) && !isLimb && !isSkirt;
    const isDetail = RE_DETAIL_KW.test(lower) && !isLimb && !isSkirt;
    return {
      minY,
      maxY,
      minX,
      maxX,
      minZ,
      maxZ,
      centerX: (minX + maxX) * 0.5,
      centerY: (minY + maxY) * 0.5,
      centerZ: (minZ + maxZ) * 0.5,
      isDetail,
      isCollarOrHood,
      isSkirt,
      sleeveLayer: 'none',
    };
  });

  if (!Number.isFinite(boundsMin.x)) {
    boundsMin.set(-0.5, 0, -0.25);
    boundsMax.set(0.5, 2.2, 0.25);
  }

  const size = new THREE.Vector3().subVectors(boundsMax, boundsMin);
  size.x = Math.max(0.05, size.x);
  size.y = Math.max(0.05, size.y);
  size.z = Math.max(0.05, size.z);
  const center = new THREE.Vector3().addVectors(boundsMin, boundsMax).multiplyScalar(0.5);

  const detectedScope = detectScopeFromNamesAndBounds(fileName, entries, size);
  const hasShoes =
    detectedScope === 'shoe' ||
    entries.some((e) => RE_SHOE_KW.test(e.name.toLowerCase())) ||
    RE_SHOE_KW.test(fileName.toLowerCase());
  const hasSkirtMesh = meshMeta.some((m) => m.isSkirt);

  // Exclude tall collar/hood/headphone detail meshes when computing main body top height
  let bodyMaxY = -Infinity;
  for (let i = 0; i < entries.length; i++) {
    const mm = meshMeta[i];
    if (mm.isCollarOrHood || mm.isDetail) continue;
    if (mm.maxY > bodyMaxY) bodyMaxY = mm.maxY;
  }
  if (!Number.isFinite(bodyMaxY) || bodyMaxY <= boundsMin.y + size.y * 0.35) {
    bodyMaxY = boundsMax.y;
  }
  const bodySizeY = Math.max(0.05, bodyMaxY - boundsMin.y);

  const explicitSleeveIndices: number[] = [];
  for (let i = 0; i < entries.length; i++) {
    if (isSleeveName(entries[i].name)) explicitSleeveIndices.push(i);
  }
  const explicitSleeveMesh = explicitSleeveIndices.length > 0;

  const chestPts = pts.filter((p) => {
    const mm = meshMeta[p.entryIdx];
    if (mm.isDetail || mm.isCollarOrHood || mm.isSkirt) return false;
    const uy = (p.y - boundsMin.y) / bodySizeY;
    return detectedScope === 'top' ? uy >= 0.22 && uy <= 0.88 : uy >= 0.56 && uy <= 0.92;
  });
  const chestSamplePts = chestPts.length >= 8 ? chestPts : pts;
  const maxChestHalfX = Math.max(
    0.18,
    percentile(chestSamplePts.map((p) => Math.abs(p.x - center.x)), 0.98, size.x * 0.5)
  );

  // Use explicit torso meshes when available to avoid sleeve contamination
  const explicitTorsoPts = pts.filter((p) => {
    const mm = meshMeta[p.entryIdx];
    if (mm.isDetail || mm.isCollarOrHood || mm.isSkirt || isSleeveName(p.name) || RE_SHOE_KW.test(p.name)) {
      return false;
    }
    const hint = getZoneHintFromName(p.name);
    if (hint !== 'torso') return false;
    const uy = (p.y - boundsMin.y) / bodySizeY;
    return detectedScope === 'top' ? uy >= 0.12 && uy <= 0.96 : uy >= 0.52 && uy <= 0.96;
  });

  const midChestX = chestSamplePts
    .map((p) => Math.abs(p.x - center.x))
    .filter((ax) => ax >= 0.05 && ax <= maxChestHalfX * 0.68);
  const outerChestX = chestSamplePts
    .map((p) => Math.abs(p.x - center.x))
    .filter((ax) => ax > maxChestHalfX * 0.72);

  const aspectTorsoLike = detectedScope === 'top' ? size.x / bodySizeY : size.x / (bodySizeY * 0.48);
  const hasSleeves =
    explicitSleeveMesh ||
    (midChestX.length >= 6 && outerChestX.length >= 6 && aspectTorsoLike > 1.32);

  const torsoHalfW =
    explicitTorsoPts.length >= 12
      ? Math.max(0.14, percentile(explicitTorsoPts.map((p) => Math.abs(p.x - center.x)), 0.96, maxChestHalfX * 0.56))
      : hasSleeves
      ? Math.max(0.14, percentile(midChestX, 0.92, maxChestHalfX * 0.54))
      : maxChestHalfX;

  const torsoCorePts = pts.filter((p) => {
    const mm = meshMeta[p.entryIdx];
    if (mm.isDetail || mm.isCollarOrHood || mm.isSkirt || isSleeveName(p.name) || RE_SHOE_KW.test(p.name)) {
      return false;
    }
    const hint = getZoneHintFromName(p.name);
    if (hint === 'left_leg' || hint === 'right_leg' || hint === 'any_leg') return false;
    const uy = (p.y - boundsMin.y) / bodySizeY;
    const inTorsoY = detectedScope === 'top' ? uy >= 0.0 && uy <= 1.02 : uy >= 0.48 && uy <= 1.02;
    if (!inTorsoY) return false;
    if (hasSleeves && hint !== 'torso' && Math.abs(p.x - center.x) > torsoHalfW * 1.03) return false;
    return true;
  });

  const torsoHalfD = Math.max(
    0.08,
    percentile(
      (torsoCorePts.length >= 8 ? torsoCorePts : chestSamplePts).map((p) => Math.abs(p.z - center.z)),
      0.95,
      size.z * 0.48
    )
  );
  const torsoSlices = buildCrossSectionSlices(
    torsoCorePts.map((p) => ({ x: p.x - center.x, y: p.y, z: p.z - center.z })),
    detectedScope === 'top' ? boundsMin.y : boundsMin.y + bodySizeY * 0.48,
    bodyMaxY,
    12,
    0,
    0,
    torsoHalfW,
    torsoHalfD
  );

  // Classify arm points & detect layered outer/inner sleeves
  const leftArmPts: Array<{ x: number; y: number; z: number }> = [];
  const rightArmPts: Array<{ x: number; y: number; z: number }> = [];
  if (hasSleeves) {
    for (const p of pts) {
      const mm = meshMeta[p.entryIdx];
      if (mm.isDetail || mm.isSkirt || RE_SHOE_KW.test(p.name)) continue;
      const sx = p.x - center.x;
      const sz = p.z - center.z;
      const hint = getZoneHintFromName(p.name);
      const isExplicitArm = hint === 'left_arm' || hint === 'right_arm' || hint === 'any_arm';
      const uy = (p.y - boundsMin.y) / bodySizeY;
      const inUpperBody = detectedScope === 'top' ? uy >= 0.0 && uy <= 1.05 : uy >= 0.46 && uy <= 1.05;
      if (isExplicitArm || (inUpperBody && hint !== 'torso' && Math.abs(sx) > torsoHalfW * 1.02)) {
        const side = hint === 'left_arm' ? 1 : hint === 'right_arm' ? -1 : sx >= 0 ? 1 : -1;
        if (side === 1) leftArmPts.push({ x: sx, y: p.y, z: sz });
        else rightArmPts.push({ x: sx, y: p.y, z: sz });
      }
    }
  }

  const leftArmCenterX =
    leftArmPts.length > 4
      ? (percentile(leftArmPts.map((p) => p.x), 0.05, torsoHalfW * 1.1) +
          percentile(leftArmPts.map((p) => p.x), 0.95, torsoHalfW * 1.6)) *
        0.5
      : null;
  const rightArmCenterX =
    rightArmPts.length > 4
      ? (percentile(rightArmPts.map((p) => p.x), 0.05, -torsoHalfW * 1.6) +
          percentile(rightArmPts.map((p) => p.x), 0.95, -torsoHalfW * 1.1)) *
        0.5
      : null;

  const allArmPts = [...leftArmPts, ...rightArmPts];
  const armSpanXs = allArmPts.map((p) => Math.abs(p.x));
  const armSpanZs = allArmPts.map((p) => Math.abs(p.z));
  const armHalfW =
    armSpanXs.length > 6
      ? Math.max(0.06, (percentile(armSpanXs, 0.96, torsoHalfW * 1.6) - torsoHalfW) * 0.5)
      : torsoHalfW * 0.38;
  const armHalfD =
    armSpanZs.length > 6
      ? Math.max(0.06, percentile(armSpanZs, 0.96, torsoHalfD * 0.8))
      : torsoHalfD * 0.8;

  const armMinY = allArmPts.length > 0 ? allArmPts.reduce((m, p) => Math.min(m, p.y), Infinity) : null;
  const armMaxY = allArmPts.length > 0 ? allArmPts.reduce((m, p) => Math.max(m, p.y), -Infinity) : null;
  const armSpanY = armMinY !== null && armMaxY !== null ? Math.max(0.05, armMaxY - armMinY) : 0;

  const leftArmSlices =
    leftArmPts.length >= 6 && armMinY !== null && armMaxY !== null
      ? buildCrossSectionSlices(leftArmPts, armMinY, armMaxY, 14, leftArmCenterX ?? torsoHalfW * 1.38, 0, armHalfW, armHalfD)
      : undefined;
  const rightArmSlices =
    rightArmPts.length >= 6 && armMinY !== null && armMaxY !== null
      ? buildCrossSectionSlices(rightArmPts, armMinY, armMaxY, 14, rightArmCenterX ?? -torsoHalfW * 1.38, 0, armHalfW, armHalfD)
      : undefined;

  // Detect layered outer + inner sleeve meshes per side
  let hasLayeredSleeves = false;
  if (explicitSleeveIndices.length >= 2 && armMinY !== null && armMaxY !== null && armSpanY > 0.1) {
    const bySide: Record<'L' | 'R' | 'BOTH', number[]> = { L: [], R: [], BOTH: [] };
    for (const idx of explicitSleeveIndices) {
      const mm = meshMeta[idx];
      const side = getSideFromName(entries[idx].name);
      if (side === 1 || (side === 0 && mm.minX > center.x + torsoHalfW * 0.35)) {
        bySide.L.push(idx);
      } else if (side === -1 || (side === 0 && mm.maxX < center.x - torsoHalfW * 0.35)) {
        bySide.R.push(idx);
      } else {
        bySide.BOTH.push(idx);
      }
    }

    const assignLayers = (indices: number[]) => {
      if (indices.length === 1) {
        meshMeta[indices[0]].sleeveLayer = 'single';
        return;
      }
      if (indices.length === 0) return;

      let sawOuter = false;
      let sawInner = false;
      for (const idx of indices) {
        const lower = entries[idx].name.toLowerCase();
        if (RE_INNER_SLEEVE_KW.test(lower) && !RE_OUTER_SLEEVE_KW.test(lower)) {
          meshMeta[idx].sleeveLayer = 'inner';
          sawInner = true;
        } else if (RE_OUTER_SLEEVE_KW.test(lower) && !RE_INNER_SLEEVE_KW.test(lower)) {
          meshMeta[idx].sleeveLayer = 'outer';
          sawOuter = true;
        }
      }

      if (!sawOuter || !sawInner) {
        // Fallback geometric heuristic: mesh ending higher & starting near shoulder is outer; mesh reaching lower is inner
        const sortedByBotDesc = [...indices].sort((a, b) => meshMeta[b].minY - meshMeta[a].minY);
        const topMesh = meshMeta[sortedByBotDesc[0]];
        const botMesh = meshMeta[sortedByBotDesc[sortedByBotDesc.length - 1]];
        const topCoverage = (armMaxY - topMesh.minY) / armSpanY;
        const botCoverage = (armMaxY - botMesh.minY) / armSpanY;
        if (
          topMesh.maxY >= armMaxY - armSpanY * 0.18 &&
          topCoverage >= 0.2 &&
          topCoverage <= 0.72 &&
          botCoverage >= topCoverage + 0.16
        ) {
          for (const idx of indices) {
            const cov = (armMaxY - meshMeta[idx].minY) / armSpanY;
            if (meshMeta[idx].sleeveLayer === 'none') {
              meshMeta[idx].sleeveLayer = cov <= 0.72 && meshMeta[idx].maxY >= armMaxY - armSpanY * 0.2 ? 'outer' : 'inner';
            }
          }
          sawOuter = true;
          sawInner = true;
        } else {
          for (const idx of indices) {
            if (meshMeta[idx].sleeveLayer === 'none') meshMeta[idx].sleeveLayer = 'single';
          }
        }
      }
      if (sawOuter && sawInner) hasLayeredSleeves = true;
    };

    assignLayers(bySide.L);
    assignLayers(bySide.R);
    assignLayers(bySide.BOTH);
  } else {
    for (const idx of explicitSleeveIndices) {
      meshMeta[idx].sleeveLayer = 'single';
    }
  }

  // Leg & crotch analysis (excluding skirt & shoe meshes)
  const legZoneMaxUy = detectedScope === 'bottom' ? 0.92 : 0.48;
  const legZoneMinUy = hasShoes ? 0.08 : 0.0;
  const rawLegPts = pts.filter((p) => {
    const mm = meshMeta[p.entryIdx];
    if (mm.isSkirt || mm.isDetail || RE_SHOE_KW.test(p.name) || isSleeveName(p.name)) return false;
    const uy = (p.y - boundsMin.y) / bodySizeY;
    return uy >= legZoneMinUy && uy <= legZoneMaxUy;
  });

  // Detect crotch height: highest slice below waist where left & right leg points separate cleanly
  const lowerMinY = boundsMin.y + bodySizeY * legZoneMinUy;
  const lowerMaxY = boundsMin.y + bodySizeY * legZoneMaxUy;
  const lowerSpan = Math.max(0.05, lowerMaxY - lowerMinY);
  let crotchY: number | null = null;
  let splitBinCount = 0;
  let occupiedLowerBins = 0;
  if (rawLegPts.length >= 16) {
    const bins = 12;
    for (let bi = bins - 1; bi >= 0; bi--) {
      const y0 = lowerMinY + (bi / bins) * lowerSpan;
      const y1 = lowerMinY + ((bi + 1) / bins) * lowerSpan;
      const slicePts = rawLegPts.filter((p) => p.y >= y0 && p.y <= y1);
      if (slicePts.length < 6) continue;
      occupiedLowerBins++;
      const leftN = slicePts.filter((p) => p.x - center.x > torsoHalfW * 0.16).length;
      const rightN = slicePts.filter((p) => p.x - center.x < -torsoHalfW * 0.16).length;
      const midN = slicePts.filter((p) => Math.abs(p.x - center.x) <= torsoHalfW * 0.08).length;
      const isSplit = leftN >= 2 && rightN >= 2 && midN / slicePts.length < 0.12;
      if (isSplit) {
        splitBinCount++;
        if (crotchY === null) crotchY = y1;
      }
    }
  }
  const hasSplitLegs = occupiedLowerBins > 0 && splitBinCount / occupiedLowerBins >= 0.4;

  const legSamplePts =
    crotchY !== null ? rawLegPts.filter((p) => p.y <= crotchY + lowerSpan * 0.04) : rawLegPts;
  const leftLegPts = legSamplePts
    .filter((p) => p.x - center.x > 0.005)
    .map((p) => ({ x: p.x - center.x, y: p.y, z: p.z - center.z }));
  const rightLegPts = legSamplePts
    .filter((p) => p.x - center.x < -0.005)
    .map((p) => ({ x: p.x - center.x, y: p.y, z: p.z - center.z }));

  const leftLegLo = leftLegPts.length >= 4 ? percentile(leftLegPts.map((p) => p.x), 0.02, 0.02) : 0.02;
  const leftLegHi = leftLegPts.length >= 4 ? percentile(leftLegPts.map((p) => p.x), 0.98, torsoHalfW) : torsoHalfW;
  const rightLegLo = rightLegPts.length >= 4 ? percentile(rightLegPts.map((p) => p.x), 0.02, -torsoHalfW) : -torsoHalfW;
  const rightLegHi = rightLegPts.length >= 4 ? percentile(rightLegPts.map((p) => p.x), 0.98, -0.02) : -0.02;

  const legCenterOffsetX = Math.max(
    torsoHalfW * 0.35,
    ((leftLegLo + leftLegHi) * 0.5 + Math.abs((rightLegLo + rightLegHi) * 0.5)) * 0.5
  );
  const legHalfW = Math.max(
    0.08,
    ((leftLegHi - leftLegLo) * 0.5 + (rightLegHi - rightLegLo) * 0.5) * 0.5
  );
  const allLegZs = [...leftLegPts, ...rightLegPts].map((p) => Math.abs(p.z));
  const legHalfD = allLegZs.length >= 6 ? Math.max(0.08, percentile(allLegZs, 0.96, torsoHalfD)) : torsoHalfD;

  const legSliceTopY = crotchY ?? lowerMaxY;
  const leftLegSlices =
    leftLegPts.length >= 6
      ? buildCrossSectionSlices(leftLegPts, lowerMinY, legSliceTopY, 12, legCenterOffsetX, 0, legHalfW, legHalfD)
      : undefined;
  const rightLegSlices =
    rightLegPts.length >= 6
      ? buildCrossSectionSlices(rightLegPts, lowerMinY, legSliceTopY, 12, -legCenterOffsetX, 0, legHalfW, legHalfD)
      : undefined;

  // Waist & skirt bounds
  const waistPts = pts.filter((p) => {
    const mm = meshMeta[p.entryIdx];
    if (mm.isDetail || isSleeveName(p.name)) return false;
    const uy = (p.y - boundsMin.y) / bodySizeY;
    return detectedScope === 'bottom' ? uy >= 0.8 && uy <= 1.0 : uy >= 0.44 && uy <= 0.58;
  });
  const waistHalfW = Math.max(
    0.1,
    percentile(waistPts.map((p) => Math.abs(p.x - center.x)), 0.92, torsoHalfW)
  );
  const waistHalfD = Math.max(
    0.08,
    percentile(waistPts.map((p) => Math.abs(p.z - center.z)), 0.92, torsoHalfD)
  );

  const wideBottomPts = pts.filter((p) => {
    const mm = meshMeta[p.entryIdx];
    if (mm.isDetail || isSleeveName(p.name) || RE_SHOE_KW.test(p.name)) return false;
    const uy = (p.y - boundsMin.y) / bodySizeY;
    return detectedScope === 'bottom' ? uy >= 0.15 && uy <= 0.78 : uy >= 0.25 && uy <= 0.48;
  });
  const wideBottomHalfW = percentile(wideBottomPts.map((p) => Math.abs(p.x - center.x)), 0.95, torsoHalfW);
  const nameSaysSkirt = RE_SKIRT_KW.test(fileName.toLowerCase()) || hasSkirtMesh;
  const hasSkirtOrWideBottom =
    nameSaysSkirt || (!hasSplitLegs && wideBottomHalfW > torsoHalfW * 1.14);

  let skirtMinY: number | null = null;
  let skirtMaxY: number | null = null;
  if (hasSkirtMesh) {
    for (const mm of meshMeta) {
      if (!mm.isSkirt) continue;
      skirtMinY = skirtMinY === null ? mm.minY : Math.min(skirtMinY, mm.minY);
      skirtMaxY = skirtMaxY === null ? mm.maxY : Math.max(skirtMaxY, mm.maxY);
    }
  } else if (hasSkirtOrWideBottom) {
    skirtMinY = detectedScope === 'bottom' ? boundsMin.y : boundsMin.y + bodySizeY * 0.24;
    skirtMaxY = detectedScope === 'bottom' ? bodyMaxY : boundsMin.y + bodySizeY * 0.54;
  }

  return {
    boundsMin,
    boundsMax,
    boundsSize: size,
    center,
    detectedScope,
    torsoHalfW,
    torsoHalfD,
    leftArmCenterX,
    rightArmCenterX,
    hasSleeves,
    armHalfW,
    legCenterOffsetX,
    legHalfW,
    hasSkirtOrWideBottom,
    bodyMaxY,
    torsoSlices,
    leftArmSlices,
    rightArmSlices,
    leftLegSlices,
    rightLegSlices,
    armMinY,
    armMaxY,
    hasLayeredSleeves,
    hasShoes,
    hasSkirtMesh,
    crotchY,
    skirtMinY,
    skirtMaxY,
    waistHalfW,
    waistHalfD,
    meshMeta,
  };
}

export async function loadExternalClothingFromBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  companionFiles?: Map<string, ArrayBuffer>
): Promise<LoadedExternalClothingAsset> {
  const blobUrls: string[] = [];
  const manager = new THREE.LoadingManager();
  if (companionFiles && companionFiles.size > 0) {
    const lookup = new Map<string, string>();
    for (const [k, ab] of companionFiles.entries()) {
      const ext = k.toLowerCase().split('.').pop() || '';
      const mime =
        ext === 'png'
          ? 'image/png'
          : ext === 'jpg' || ext === 'jpeg'
          ? 'image/jpeg'
          : ext === 'webp'
          ? 'image/webp'
          : 'application/octet-stream';
      const url = URL.createObjectURL(new Blob([ab.slice(0)], { type: mime }));
      blobUrls.push(url);
      const base = k.replace(/\\/g, '/').split('/').pop()?.toLowerCase() ?? k.toLowerCase();
      lookup.set(base, url);
      lookup.set(k.replace(/\\/g, '/').toLowerCase(), url);
    }
    manager.setURLModifier((url) => {
      if (url.startsWith('data:') || url.startsWith('blob:')) return url;
      const clean = decodeURIComponent(url.split('?')[0].replace(/\\/g, '/')).toLowerCase();
      const base = clean.split('/').pop() ?? clean;
      return lookup.get(clean) ?? lookup.get(base) ?? url;
    });
  }
  const loader = new GLTFLoader(manager);
  let gltf;
  try {
    gltf = await loader.parseAsync(buffer.slice(0), '');
  } finally {
    // Allow Three.js image loaders one tick to decode blob URLs, then revoke safely
    if (blobUrls.length > 0) {
      window.setTimeout(() => {
        for (const u of blobUrls) {
          try {
            URL.revokeObjectURL(u);
          } catch {
            // ignore
          }
        }
      }, 2500);
    }
  }
  const rootGroup = new THREE.Group();
  rootGroup.name = `CustomClothingRoot_${fileName}`;

  const modelNode = gltf.scene || gltf.scenes[0] || new THREE.Group();
  rootGroup.add(modelNode);
  rootGroup.updateMatrixWorld(true);

  const rootInverse = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
  const meshEntries: ClothingMeshEntry[] = [];
  const geometriesToDispose = new Set<THREE.BufferGeometry>();
  const materialsToDispose = new Set<THREE.Material>();
  let vertexCount = 0;

  modelNode.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const geo = obj.geometry;
      const pos = geo.attributes?.position;
      if (!pos || pos.count === 0) return;
      vertexCount += pos.count;
      const meshToModel = new THREE.Matrix4().multiplyMatrices(rootInverse, obj.matrixWorld);
      meshEntries.push({
        mesh: obj,
        name: (obj.name || obj.parent?.name || '').toLowerCase(),
        meshToModel,
      });
      geometriesToDispose.add(geo);
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => materialsToDispose.add(m));
      } else if (obj.material) {
        materialsToDispose.add(obj.material);
      }
    }
  });

  if (meshEntries.length === 0) {
    throw new Error('File 3D pakaian (.glb/.gltf) tidak memiliki geometri mesh yang valid.');
  }

  const analysis = analyzeClothingEntries(fileName, meshEntries);

  return {
    fileName,
    meshCount: meshEntries.length,
    vertexCount,
    rootGroup,
    meshEntries,
    analysis,
    dispose: () => {
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
    },
  };
}

/**
 * Computes Smart Auto Outfit Fit parameters ONCE when a clothing asset is first
 * equipped on a character (never changing body proportions or saved fits on reload/Reset).
 */
export function computeSmartAutoClothingFit(
  asset: LoadedExternalClothingAsset,
  bodyProfile: BodyProfileId
): CustomClothingFitConfig {
  const safeProfile = sanitizeBodyProfile(bodyProfile);
  return {
    autoFitted: true,
    fittedBodyProfile: safeProfile,
    garmentScope: asset.analysis.detectedScope,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    clearance: DEFAULT_CUSTOM_CLOTHING_CLEARANCE,
    preserveSilhouette: true,
  };
}

export interface MountedExternalClothingHandle {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Performs flush per-slice anatomical surface fitting per vertex:
 * - Straight, parallel, uniform-width sleeves aligned shoulder-to-wrist (1:1 outer/inner split when layered)
 * - Tight flush torso and straight flush pants legs with zero pinch, bulge, or cross-limb overlap
 * - Minimum-clearance rounded-box envelope preventing skin penetration across all R15 poses
 * - Preserves UVs, original textures/materials/details (collars, pockets, buttons, hoods), and natural skirt volume
 */
export function mountAutoFittedClothingOnRig(
  asset: LoadedExternalClothingAsset,
  fitInput: Partial<CustomClothingFitConfig> | null | undefined,
  bodyProfile: BodyProfileId,
  r15Skeleton: R15SkeletonRig,
  rootContainer: THREE.Group,
  syncSkeletonGroups: Parameters<R15SkeletonRig['syncFromGroups']>[0],
  enableOutline = true,
  outlineMat?: THREE.Material
): MountedExternalClothingHandle {
  const fit = sanitizeCustomClothingFit(fitInput);
  const spec = BODY_PROFILE_SPECS[sanitizeBodyProfile(bodyProfile)];
  const a = asset.analysis;
  const scope = fit.garmentScope;

  const hipPivotY = spec.hipsY;
  const shoulderY = spec.hipsY + 1.03;
  const armTopY = shoulderY + spec.upperArm.y + spec.upperArm.h * 0.5;
  const wristY = shoulderY - 0.94;
  const sleeveMidY = (armTopY + wristY) * 0.5;
  const torsoTopY = spec.hipsY + 1.05;

  const clear = fit.clearance;
  const minClear = Math.max(0.005, clear * 0.72);
  const layerStep = 0.0025;

  const hasShoes = Boolean(a.hasShoes);
  const srcMinY = a.boundsMin.y;
  const srcBodyMaxY = a.bodyMaxY ?? a.boundsMax.y;
  const srcBodySpanY = Math.max(0.05, srcBodyMaxY - srcMinY);

  const targetYRange: [number, number] =
    scope === 'top'
      ? [hipPivotY - 0.035, torsoTopY + clear * 0.8]
      : scope === 'bottom'
      ? [hasShoes ? 0.0 : hipPivotY - 1.02, hipPivotY + 0.09]
      : scope === 'shoe'
      ? [0.0, 0.24]
      : [hasShoes ? 0.0 : hipPivotY - 1.02, torsoTopY + clear * 0.8];
  const targetSpanY = Math.max(0.05, targetYRange[1] - targetYRange[0]);
  const mapSourceY = (sy: number): number => {
    if (sy <= srcBodyMaxY) {
      return lerp(targetYRange[0], targetYRange[1], clamp((sy - srcMinY) / srcBodySpanY, 0, 1));
    }
    // Preserve collar / hood extension above main body top without compressing the garment
    const extra = (sy - srcBodyMaxY) * (targetSpanY / srcBodySpanY);
    return targetYRange[1] + Math.min(extra, 0.42);
  };

  const group = new THREE.Group();
  group.name = `FittedClothing_${asset.fileName}`;
  group.userData.exportRole = 'clothing';

  const clonedGeos: THREE.BufferGeometry[] = [];
  const clonedMats: THREE.Material[] = [];

  const srcTorsoHW = Math.max(0.1, a.torsoHalfW);
  const srcTorsoHD = Math.max(0.07, a.torsoHalfD);
  const srcWaistHW = Math.max(0.1, a.waistHalfW ?? srcTorsoHW);
  const srcWaistHD = Math.max(0.07, a.waistHalfD ?? srcTorsoHD);
  const srcArmCenterPos = a.leftArmCenterX ?? srcTorsoHW * 1.38;
  const srcArmCenterNeg = a.rightArmCenterX ?? -srcTorsoHW * 1.38;
  const srcArmHW = Math.max(0.05, a.armHalfW);
  const srcLegCenterOff = Math.max(0.07, a.legCenterOffsetX);
  const srcLegHW = Math.max(0.06, a.legHalfW);

  const armBaseHW = Math.max(spec.upperArm.w, spec.forearm.w) * 0.5;
  const armBaseHD = Math.max(spec.upperArm.d, spec.forearm.d) * 0.5;
  const armSkinR = Math.min(spec.upperArm.r, spec.forearm.r);
  const innerArmHW = armBaseHW + clear;
  const innerArmHD = armBaseHD + clear;
  const outerArmHW = a.hasLayeredSleeves ? innerArmHW + layerStep : innerArmHW;
  const outerArmHD = a.hasLayeredSleeves ? innerArmHD + layerStep : innerArmHD;

  const legBaseHW = Math.max(spec.thigh.w, spec.shin.w) * 0.5;
  const legBaseHD = Math.max(spec.thigh.d, spec.shin.d) * 0.5;
  const legSkinR = Math.min(spec.thigh.r, spec.shin.r);
  const maxLegHW = Math.max(legBaseHW + 0.005, spec.legPivotX - 0.004);
  const targetLegHW = clamp(legBaseHW + clear, legBaseHW + 0.005, maxLegHW);
  const targetLegHD = legBaseHD + clear;

  const torsoBaseHW = spec.torso.w * 0.5;
  const torsoBaseHD = spec.torso.d * 0.5;
  const maxTorsoHW = a.hasSleeves
    ? Math.max(torsoBaseHW + 0.005, spec.armPivotX - outerArmHW - 0.002)
    : torsoBaseHW + clear;
  const targetTorsoHW = clamp(torsoBaseHW + clear, torsoBaseHW + 0.005, maxTorsoHW);
  const targetTorsoHD = torsoBaseHD + clear;
  const pelvisOuterHW = Math.max(targetTorsoHW, spec.legPivotX + targetLegHW);
  const pelvisOuterHD = Math.max(targetTorsoHD, targetLegHD);

  const mappedCrotchY = a.crotchY !== null && a.crotchY !== undefined ? mapSourceY(a.crotchY) : hipPivotY - 0.08;
  const mappedSkirtMinY =
    a.skirtMinY !== null && a.skirtMinY !== undefined ? mapSourceY(a.skirtMinY) : hipPivotY - 0.52;
  const mappedSkirtMaxY =
    a.skirtMaxY !== null && a.skirtMaxY !== undefined ? mapSourceY(a.skirtMaxY) : hipPivotY + 0.14;

  const srcArmMinY = a.armMinY ?? srcMinY;
  const srcArmMaxY = a.armMaxY ?? srcBodyMaxY;
  const srcArmSpanY = Math.max(0.05, srcArmMaxY - srcArmMinY);
  const srcTorsoSpanY = scope === 'top' ? srcBodySpanY : srcBodySpanY * 0.48;
  const fullArmTargetSpan = Math.max(0.2, armTopY - wristY);

  const cloneMatSafe = (mat: THREE.Material, isOuterSleeve: boolean): THREE.Material => {
    const c = mat.clone();
    c.side = THREE.DoubleSide;
    if (!c.transparent || c.opacity >= 0.999) {
      c.depthWrite = true;
    }
    if (isOuterSleeve) {
      c.polygonOffset = true;
      c.polygonOffsetFactor = -1.5;
      c.polygonOffsetUnits = -1.5;
    }
    clonedMats.push(c);
    return c;
  };

  const v = new THREE.Vector3();
  const nVec = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  for (let entryIdx = 0; entryIdx < asset.meshEntries.length; entryIdx++) {
    const entry = asset.meshEntries[entryIdx];
    const meta = a.meshMeta?.[entryIdx];
    const geo = entry.mesh.geometry.clone();
    geo.deleteAttribute('skinIndex');
    geo.deleteAttribute('skinWeight');

    const posAttr = geo.attributes?.position;
    if (!posAttr) {
      geo.dispose();
      continue;
    }

    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    const normAttr = geo.attributes.normal;
    normalMat.getNormalMatrix(entry.meshToModel);

    // Measure this mesh's own slices when it's an explicit sleeve so layered outer/inner sleeves stay perfectly centered
    const vertCount = posAttr.count;
    const skinIndices = new Uint16Array(vertCount * 4);
    const skinWeights = new Float32Array(vertCount * 4);
    const zoneHint = getZoneHintFromName(entry.name);
    const sleeveLayer: SleeveLayerRole = meta?.sleeveLayer ?? 'none';
    const isOuterSleeveMesh = sleeveLayer === 'outer';
    const isInnerSleeveMesh = sleeveLayer === 'inner';
    const isDetailMesh = Boolean(meta?.isDetail);
    const isSkirtMesh = Boolean(meta?.isSkirt);

    // Compute per-mesh sleeve slices if this is a dedicated single-side sleeve mesh
    let meshSleeveSlices: CrossSectionSlice[] | undefined;
    if (
      (zoneHint === 'left_arm' || zoneHint === 'right_arm' || isOuterSleeveMesh || isInnerSleeveMesh) &&
      meta
    ) {
      const meshSpanX = meta.maxX - meta.minX;
      const singleSide = meshSpanX < srcTorsoHW * 1.4;
      if (singleSide) {
        const mPts: Array<{ x: number; y: number; z: number }> = [];
        const step = vertCount > 4000 ? Math.ceil(vertCount / 4000) : 1;
        for (let i = 0; i < vertCount; i += step) {
          v.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(entry.meshToModel);
          if (Number.isFinite(v.x)) mPts.push({ x: v.x - a.center.x, y: v.y, z: v.z - a.center.z });
        }
        const fbCx = meta.centerX - a.center.x;
        const fbCz = meta.centerZ - a.center.z;
        const fbHw = Math.max(0.04, (meta.maxX - meta.minX) * 0.5);
        const fbHd = Math.max(0.04, (meta.maxZ - meta.minZ) * 0.5);
        meshSleeveSlices = buildCrossSectionSlices(mPts, meta.minY, meta.maxY, 12, fbCx, fbCz, fbHw, fbHd);
      }
    }

    // For a skirt mesh, measure its top waistband edge so pleats & flare preserve exact natural ratio
    let skirtTopHW = srcWaistHW;
    let skirtTopHD = srcWaistHD;
    if (isSkirtMesh && meta) {
      const bandY = meta.maxY - Math.max(0.008, (meta.maxY - meta.minY) * 0.06);
      const topXs: number[] = [];
      const topZs: number[] = [];
      for (let i = 0; i < vertCount; i++) {
        v.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(entry.meshToModel);
        if (v.y >= bandY) {
          topXs.push(Math.abs(v.x - a.center.x));
          topZs.push(Math.abs(v.z - a.center.z));
        }
      }
      if (topXs.length >= 4) {
        skirtTopHW = Math.max(0.1, percentile(topXs, 0.98, srcWaistHW));
        skirtTopHD = Math.max(0.08, percentile(topZs, 0.98, srcWaistHD));
      }
    }

    // Detect if a detail mesh (e.g. cargo pocket or sleeve patch) lives on a limb rather than the torso
    let detailAnchor: 'torso' | 'left_arm' | 'right_arm' | 'left_leg' | 'right_leg' = 'torso';
    if (isDetailMesh && meta && !meta.isCollarOrHood) {
      const dcx = meta.centerX - a.center.x;
      const dcyMapped = mapSourceY(meta.centerY);
      const singleSide = meta.maxX - meta.minX < srcTorsoHW * 0.9;
      if (singleSide && a.hasSleeves && Math.abs(dcx) > srcTorsoHW * 0.98 && dcyMapped >= hipPivotY) {
        detailAnchor = dcx >= 0 ? 'left_arm' : 'right_arm';
      } else if (singleSide && (scope === 'full_outfit' || scope === 'bottom') && dcyMapped < mappedCrotchY) {
        detailAnchor = dcx >= 0 ? 'left_leg' : 'right_leg';
      }
    }

    // Precompute vertical mapping for this sleeve mesh (exact 1:1 outer/inner split when layered)
    const meshMinY = meta?.minY ?? srcArmMinY;
    const meshMaxY = meta?.maxY ?? srcArmMaxY;
    const meshSpanY = Math.max(0.02, meshMaxY - meshMinY);

    for (let i = 0; i < vertCount; i++) {
      v.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(entry.meshToModel);
      const sx = v.x - a.center.x;
      const sz = v.z - a.center.z;

      let absNy = 0;
      if (normAttr) {
        nVec.set(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i)).applyMatrix3(normalMat).normalize();
        absNy = Math.abs(nVec.y);
      }
      const isFlatCap = absNy > 0.78;

      let ty = mapSourceY(v.y);
      let tx = 0;
      let tz = 0;

      // Classify vertex zone
      let zone: VertexZone;
      if (isSkirtMesh && fit.preserveSilhouette) {
        zone = 'skirt';
      } else if (isDetailMesh && !meta?.isCollarOrHood) {
        zone = detailAnchor;
      } else if (zoneHint === 'any_arm') {
        zone = sx >= 0 ? 'left_arm' : 'right_arm';
      } else if (zoneHint === 'any_leg') {
        zone = ty >= mappedCrotchY + 0.02 ? 'torso' : sx >= 0 ? 'left_leg' : 'right_leg';
      } else if (zoneHint === 'any_shoe') {
        zone = sx >= 0 ? 'left_shoe' : 'right_shoe';
      } else if (zoneHint) {
        if ((zoneHint === 'left_leg' || zoneHint === 'right_leg') && ty >= mappedCrotchY + 0.04) {
          zone = 'torso';
        } else {
          zone = zoneHint;
        }
      } else if (scope === 'shoe') {
        zone = sx >= 0 ? 'left_shoe' : 'right_shoe';
      } else if (
        a.hasSleeves &&
        ty >= hipPivotY + 0.02 &&
        Math.abs(sx) > srcTorsoHW * 1.02
      ) {
        zone = sx >= 0 ? 'left_arm' : 'right_arm';
      } else if (
        fit.preserveSilhouette &&
        a.hasSkirtOrWideBottom &&
        ty <= mappedSkirtMaxY &&
        ty >= mappedSkirtMinY &&
        (scope === 'full_outfit' || scope === 'bottom')
      ) {
        zone = 'skirt';
      } else if (
        (scope === 'full_outfit' || scope === 'bottom') &&
        ty < mappedCrotchY + 0.02
      ) {
        zone = sx >= 0 ? 'left_leg' : 'right_leg';
      } else {
        zone = 'torso';
      }

      let b0 = r15Skeleton.boneIndex.torso;
      let w0 = 1;
      let b1 = 0;
      let w1 = 0;
      let b2 = 0;
      let w2 = 0;
      let b3 = 0;
      let w3 = 0;

      if (zone === 'left_arm' || zone === 'right_arm') {
        const s = zone === 'left_arm' ? 1 : -1;
        const layerClear = isOuterSleeveMesh ? clear + layerStep : clear;
        const tArmHW = isOuterSleeveMesh ? outerArmHW : innerArmHW;
        const tArmHD = isOuterSleeveMesh ? outerArmHD : innerArmHD;
        const tArmTopY = armTopY + layerClear;

        // Vertical sleeve alignment: 1:1 outer/inner split when layered; preserve short vs full length otherwise
        if (a.hasLayeredSleeves && isOuterSleeveMesh) {
          const t = clamp((v.y - meshMinY) / meshSpanY, 0, 1);
          ty = lerp(sleeveMidY, tArmTopY, t);
        } else if (a.hasLayeredSleeves && isInnerSleeveMesh) {
          const t = clamp((v.y - meshMinY) / meshSpanY, 0, 1);
          const startsNearShoulder = meshMaxY >= srcArmMaxY - srcArmSpanY * 0.15;
          const innerTopTarget = startsNearShoulder ? tArmTopY : sleeveMidY + 0.035;
          ty = lerp(wristY + 0.002, innerTopTarget, t);
        } else {
          const srcLenRatio = srcArmSpanY / Math.max(0.05, srcTorsoSpanY);
          const isFullLength = srcLenRatio >= 0.72;
          const t = clamp((v.y - srcArmMinY) / srcArmSpanY, 0, 1);
          if (isFullLength) {
            ty = lerp(wristY + 0.002, tArmTopY, t);
          } else {
            const desiredSpan = clamp(srcLenRatio * fullArmTargetSpan, 0.22, fullArmTargetSpan);
            ty = lerp(Math.max(wristY + 0.002, armTopY - desiredSpan), tArmTopY, t);
          }
        }

        const sideSlices = meshSleeveSlices ?? (s === 1 ? a.leftArmSlices : a.rightArmSlices);
        const fbCx = s === 1 ? srcArmCenterPos : srcArmCenterNeg;
        const sl = sampleCrossSection(sideSlices, v.y, {
          cx: fbCx,
          cz: 0,
          hw: srcArmHW,
          hd: srcTorsoHD * 0.8,
        });

        const rawNormX = (sx - sl.cx) / Math.max(0.02, sl.hw);
        const rawNormZ = (sz - sl.cz) / Math.max(0.02, sl.hd);
        const normAx = isDetailMesh ? clamp(rawNormX, -1.25, 1.25) : clamp(rawNormX, -1.0, 1.0);
        const normAz = isDetailMesh ? clamp(rawNormZ, -1.25, 1.25) : clamp(rawNormZ, -1.0, 1.0);

        tx = spec.armPivotX * s + normAx * tArmHW;
        tz = normAz * tArmHD;

        // Guarantee side-wall vertices stay flush outside the R15 arm skin rounded box
        if (!isFlatCap && !isDetailMesh && Math.max(Math.abs(rawNormX), Math.abs(rawNormZ)) >= 0.5) {
          const reqClear = isOuterSleeveMesh ? minClear + layerStep : minClear;
          [tx, tz] = enforceOutsideRoundedBox(
            tx,
            tz,
            spec.armPivotX * s,
            0,
            armBaseHW + reqClear,
            armBaseHD + reqClear,
            armSkinR + reqClear
          );
        }

        // Exact R15 arm skinning weights matching createSeamlessArmGeometry
        const ly = ty - shoulderY;
        const elbowT = smoothstep(-0.39, -0.63, ly);
        const wristT = smoothstep(-0.88, -1.01, ly);
        b0 = s === 1 ? r15Skeleton.boneIndex.leftUpperArm : r15Skeleton.boneIndex.rightUpperArm;
        b1 = s === 1 ? r15Skeleton.boneIndex.leftLowerArm : r15Skeleton.boneIndex.rightLowerArm;
        b2 = s === 1 ? r15Skeleton.boneIndex.leftHand : r15Skeleton.boneIndex.rightHand;
        w0 = Math.max(0, 1 - elbowT);
        w1 = Math.max(0, elbowT - wristT);
        w2 = wristT;
      } else if (zone === 'left_shoe' || zone === 'right_shoe') {
        const s = zone === 'left_shoe' ? 1 : -1;
        const srcCenterX = s * srcLegCenterOff;
        const relFx = sx - srcCenterX;
        const targetShoeHW = spec.defaultShoe.upperW * 0.5 + clear * 0.5;
        const targetShoeHD = spec.defaultShoe.upperD * 0.5 + clear * 0.5;
        tx = spec.legPivotX * s + clamp(relFx / srcLegHW, -1.18, 1.18) * targetShoeHW;
        tz = clamp(sz / srcTorsoHD, -1.2, 1.2) * targetShoeHD + 0.012;
        b0 = s === 1 ? r15Skeleton.boneIndex.leftFoot : r15Skeleton.boneIndex.rightFoot;
        w0 = 1;
      } else if (zone === 'left_leg' || zone === 'right_leg') {
        const s = zone === 'left_leg' ? 1 : -1;
        const sideSlices = s === 1 ? a.leftLegSlices : a.rightLegSlices;
        const sl = sampleCrossSection(sideSlices, v.y, {
          cx: s * srcLegCenterOff,
          cz: 0,
          hw: srcLegHW,
          hd: srcTorsoHD,
        });

        const rawNormX = (sx - sl.cx) / Math.max(0.02, sl.hw);
        const rawNormZ = (sz - sl.cz) / Math.max(0.02, sl.hd);
        const normLx = isDetailMesh ? clamp(rawNormX, -1.28, 1.28) : clamp(rawNormX, -1.0, 1.0);
        const normLz = isDetailMesh ? clamp(rawNormZ, -1.28, 1.28) : clamp(rawNormZ, -1.0, 1.0);

        let legTx = spec.legPivotX * s + normLx * targetLegHW;
        let legTz = normLz * targetLegHD;

        if (!isFlatCap && !isDetailMesh && Math.max(Math.abs(rawNormX), Math.abs(rawNormZ)) >= 0.45) {
          [legTx, legTz] = enforceOutsideRoundedBox(
            legTx,
            legTz,
            spec.legPivotX * s,
            0,
            legBaseHW + minClear,
            legBaseHD + minClear,
            legSkinR + minClear
          );
        }
        // Keep left & right pants legs cleanly separated at inner thigh
        if (!isDetailMesh && legTx * s < 0.004) {
          legTx = 0.004 * s;
        }

        // Smoothly blend into the continuous pelvis waistband across the crotch band to prevent splitting
        const pelvisT = smoothstep(mappedCrotchY - 0.045, mappedCrotchY + 0.02, ty);
        if (pelvisT > 0.001 && !isDetailMesh) {
          const pelTx = clamp(sx / srcWaistHW, -1.04, 1.04) * pelvisOuterHW;
          const pelTz = clamp(sz / srcWaistHD, -1.04, 1.04) * pelvisOuterHD;
          tx = lerp(legTx, pelTx, pelvisT);
          tz = lerp(legTz, pelTz, pelvisT);
        } else {
          tx = legTx;
          tz = legTz;
        }

        // Exact R15 leg skinning weights matching createSeamlessDefaultLegGeometry
        const ly = ty - hipPivotY;
        const hipBlend = smoothstep(-0.12, 0.04, ly) * 0.4;
        const kneeT = smoothstep(-0.44, -0.7, ly);
        const ankleT = smoothstep(-0.96, -1.035, ly) * 0.35;
        b0 = r15Skeleton.boneIndex.hips;
        b1 = s === 1 ? r15Skeleton.boneIndex.leftUpperLeg : r15Skeleton.boneIndex.rightUpperLeg;
        b2 = s === 1 ? r15Skeleton.boneIndex.leftLowerLeg : r15Skeleton.boneIndex.rightLowerLeg;
        b3 = s === 1 ? r15Skeleton.boneIndex.leftFoot : r15Skeleton.boneIndex.rightFoot;
        w0 = hipBlend;
        w1 = Math.max(0, 1 - hipBlend - kneeT);
        w2 = Math.max(0, kneeT - ankleT);
        w3 = ankleT;
      } else if (zone === 'skirt') {
        // Preserve natural skirt volume, pleats, and A-line flare scaled cleanly from waist
        const refHW = isSkirtMesh ? skirtTopHW : srcWaistHW;
        const refHD = isSkirtMesh ? skirtTopHD : srcWaistHD;
        const skirtScaleX = targetTorsoHW / Math.max(0.08, refHW);
        const skirtScaleZ = targetTorsoHD / Math.max(0.06, refHD);
        tx = sx * skirtScaleX;
        tz = sz * skirtScaleZ;

        // Ensure skirt never collapses inside hips/thighs while standing
        if (!isFlatCap && ty < hipPivotY + 0.05) {
          [tx, tz] = enforceOutsideRoundedBox(
            tx,
            tz,
            0,
            0,
            spec.legPivotX + legBaseHW + minClear,
            Math.max(torsoBaseHD, legBaseHD) + minClear,
            0.05
          );
        }

        const torsoWt = smoothstep(hipPivotY - 0.02, hipPivotY + 0.14, ty);
        const lowerHemT = smoothstep(hipPivotY - 0.08, mappedSkirtMinY, ty);
        const sideFactor = smoothstep(0.1, 0.34, Math.abs(tx)) * lowerHemT * 0.16;
        b0 = r15Skeleton.boneIndex.hips;
        b1 = r15Skeleton.boneIndex.torso;
        b2 = tx >= 0 ? r15Skeleton.boneIndex.leftUpperLeg : r15Skeleton.boneIndex.rightUpperLeg;
        w1 = torsoWt;
        w2 = (1 - torsoWt) * sideFactor;
        w0 = Math.max(0, 1 - w1 - w2);
      } else {
        // Torso / pelvis waistband / collar & chest detail meshes
        const isPelvisBand = ty < hipPivotY + 0.02 && (scope === 'full_outfit' || scope === 'bottom');
        const tHW = isPelvisBand ? lerp(pelvisOuterHW, targetTorsoHW, smoothstep(hipPivotY - 0.06, hipPivotY + 0.02, ty)) : targetTorsoHW;
        const tHD = isPelvisBand ? lerp(pelvisOuterHD, targetTorsoHD, smoothstep(hipPivotY - 0.06, hipPivotY + 0.02, ty)) : targetTorsoHD;

        if (isDetailMesh || meta?.isCollarOrHood) {
          // Keep collars, hoods, bows, ties, buttons, badges, and pockets 3D without flattening
          tx = (sx / srcTorsoHW) * tHW;
          tz = (sz / srcTorsoHD) * tHD;
        } else {
          const sl = sampleCrossSection(a.torsoSlices, v.y, {
            cx: 0,
            cz: 0,
            hw: srcTorsoHW,
            hd: srcTorsoHD,
          });
          const rawNormX = (sx - sl.cx) / Math.max(0.02, sl.hw);
          const rawNormZ = (sz - sl.cz) / Math.max(0.02, sl.hd);
          const normX = clamp(rawNormX, -1.0, 1.0);
          const normZ = clamp(rawNormZ, -1.0, 1.0);
          tx = normX * tHW;
          tz = normZ * tHD;

          if (!isFlatCap && ty >= hipPivotY - 0.02 && ty <= torsoTopY && Math.max(Math.abs(rawNormX), Math.abs(rawNormZ)) >= 0.45) {
            [tx, tz] = enforceOutsideRoundedBox(
              tx,
              tz,
              0,
              0,
              torsoBaseHW + minClear,
              torsoBaseHD + minClear,
              Math.min(spec.torso.r + minClear, 0.045)
            );
          }
        }

        // Exact R15 torso skinning weights matching createSeamlessTorsoGeometry
        const torsoWt = smoothstep(hipPivotY - 0.01, hipPivotY + 0.17, ty);
        b0 = r15Skeleton.boneIndex.hips;
        b1 = r15Skeleton.boneIndex.torso;
        w0 = 1 - torsoWt;
        w1 = torsoWt;
      }

      // Apply user manual scale & offset around character hips without altering stored fit config
      tx = tx * fit.scaleX + fit.offsetX;
      ty = lerp(hipPivotY, ty, fit.scaleY) + fit.offsetY;
      tz = tz * fit.scaleZ + fit.offsetZ;
      posAttr.setXYZ(i, tx, ty, tz);

      const wSum = w0 + w1 + w2 + w3 || 1;
      skinIndices[i * 4] = b0;
      skinIndices[i * 4 + 1] = b1;
      skinIndices[i * 4 + 2] = b2;
      skinIndices[i * 4 + 3] = b3;
      skinWeights[i * 4] = w0 / wSum;
      skinWeights[i * 4 + 1] = w1 / wSum;
      skinWeights[i * 4 + 2] = w2 / wSum;
      skinWeights[i * 4 + 3] = w3 / wSum;
    }

    posAttr.needsUpdate = true;
    geo.computeVertexNormals();
    if (geo.attributes.tangent) {
      if (geo.index && geo.attributes.uv) {
        geo.computeTangents();
      } else {
        geo.deleteAttribute('tangent');
      }
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    clonedGeos.push(geo);

    const meshMat = Array.isArray(entry.mesh.material)
      ? entry.mesh.material.map((m) => cloneMatSafe(m, isOuterSleeveMesh))
      : cloneMatSafe(entry.mesh.material, isOuterSleeveMesh);

    const skinnedMesh = new THREE.SkinnedMesh(geo, meshMat);
    skinnedMesh.name = entry.name || 'CustomFittedOutfitMesh';
    skinnedMesh.castShadow = true;
    skinnedMesh.receiveShadow = true;
    skinnedMesh.frustumCulled = false;
    skinnedMesh.userData.exportRole = 'clothing';
    skinnedMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
    if (enableOutline && outlineMat) {
      attachSkinnedOutline(skinnedMesh, outlineMat);
    }
    skinnedMesh.onBeforeRender = () => {
      r15Skeleton.syncFromGroups(syncSkeletonGroups);
    };
    group.add(skinnedMesh);
  }

  rootContainer.add(group);

  return {
    group,
    dispose: () => {
      rootContainer.remove(group);
      clonedGeos.forEach((g) => g.dispose());
      clonedMats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Exports a clothing group or asset root to a binary GLB Blob using GLTFExporter.
 */
export async function exportClothingAssetToGlb(
  object: THREE.Object3D,
  fileName = 'kiboverse-clothing-asset.glb'
): Promise<{ blob: Blob; fileName: string; byteLength: number }> {
  const exporter = new GLTFExporter();
  const result = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      object,
      (res) => {
        if (res instanceof ArrayBuffer) {
          resolve(res);
        } else {
          const enc = new TextEncoder().encode(JSON.stringify(res));
          resolve(enc.buffer);
        }
      },
      (err) => reject(err instanceof Error ? err : new Error('Gagal mengekspor GLB pakaian.')),
      { binary: true, onlyVisible: true }
    );
  });
  const safeName = fileName.toLowerCase().endsWith('.glb') ? fileName : `${fileName}.glb`;
  return {
    blob: new Blob([result], { type: 'model/gltf-binary' }),
    fileName: safeName,
    byteLength: result.byteLength,
  };
}

/**
 * Converts a SmartFitV2Config into the legacy CustomClothingFitConfig used by GLB auto-fit.
 */
export function smartFitV2ToCustomClothingFit(
  fit: SmartFitV2Config,
  base: Partial<CustomClothingFitConfig> = {}
): CustomClothingFitConfig {
  return sanitizeCustomClothingFit({
    ...base,
    autoFitted: fit.autoFitted,
    scaleX: fit.scaleX,
    scaleY: fit.scaleY * fit.torsoLength,
    scaleZ: fit.scaleZ,
    offsetX: fit.positionX,
    offsetY: fit.positionY,
    offsetZ: fit.positionZ,
    clearance: fit.clearance,
    preserveSilhouette: fit.preserveSilhouette,
  });
}

export interface ClippingCheckReport {
  ok: boolean;
  checkedMeshes: number;
  maxPenetration: number;
  issues: string[];
}

/**
 * Analytical clipping check verifying mounted garment bounding boxes & minimum clearance
 * relative to the active R15 torso rounded-box envelope.
 */
export function checkClothingRigClipping(
  garmentNodes: THREE.Object3D[],
  bodyProfile: BodyProfileId
): ClippingCheckReport {
  const spec = BODY_PROFILE_SPECS[sanitizeBodyProfile(bodyProfile)];
  const torsoHalfW = spec.torso.w * 0.5;
  const torsoHalfD = spec.torso.d * 0.5;
  let checkedMeshes = 0;
  let maxPenetration = 0;
  const issues: string[] = [];

  for (const root of garmentNodes) {
    root.updateMatrixWorld(true);
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.userData?.isOutlineMesh) return;
      const geo = obj.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      if (!geo.boundingBox) return;
      checkedMeshes += 1;
      const box = geo.boundingBox.clone().applyMatrix4(obj.matrixWorld);
      const size = new THREE.Vector3();
      box.getSize(size);
      // Only check torso-level shell meshes for envelope width/depth collapse
      if (obj.name.toLowerCase().includes('torso') && obj.name.toLowerCase().includes('shell')) {
        const penW = torsoHalfW - size.x * 0.5;
        const penD = torsoHalfD - size.z * 0.5;
        const worst = Math.max(penW, penD);
        if (worst > maxPenetration) maxPenetration = worst;
        if (worst > 0.002) {
          issues.push(`${obj.name} menembus torso sebesar ${worst.toFixed(4)}m.`);
        }
      }
    });
  }

  return {
    ok: issues.length === 0,
    checkedMeshes,
    maxPenetration,
    issues,
  };
}

