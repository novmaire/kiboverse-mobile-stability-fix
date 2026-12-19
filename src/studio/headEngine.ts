import * as THREE from 'three';

export type HeadShapeId =
  | 'rounded_top_boxy'
  | 'classic_boxy'
  | 'soft_boxy'
  | 'slim_boxy'
  | 'wide_boxy'
  | 'cute_chibi_box'
  | 'classic_rounded'
  | 'soft_round'
  | 'soft_oval';

export interface HeadConfig {
  shape: HeadShapeId;
  width: number;        // 0.68 .. 0.96
  height: number;       // 0.60 .. 0.84
  depth: number;        // 0.64 .. 0.86
  topCurve: number;     // 0.00 .. 1.00
  cornerRadius: number; // 0.03 .. 0.18
}

export interface HeadShapePreset {
  id: HeadShapeId;
  label: string;
  description: string;
  config: HeadConfig;
}

export const HEAD_SHAPE_PRESETS: HeadShapePreset[] = [
  {
    id: 'rounded_top_boxy',
    label: 'Rounded Top Boxy',
    description: 'Atas membulat natural, wajah datar & samping boxy halus',
    config: {
      shape: 'rounded_top_boxy',
      width: 0.84,
      height: 0.73,
      depth: 0.76,
      topCurve: 0.68,
      cornerRadius: 0.115,
    },
  },
  {
    id: 'classic_boxy',
    label: 'Classic Boxy',
    description: 'Kepala kotak klasik khas Roblox dengan bevel tegas',
    config: {
      shape: 'classic_boxy',
      width: 0.84,
      height: 0.74,
      depth: 0.76,
      topCurve: 0.04,
      cornerRadius: 0.048,
    },
  },
  {
    id: 'soft_boxy',
    label: 'Soft Boxy',
    description: 'Kotak lembut klasik dengan sudut membulat merata',
    config: {
      shape: 'soft_boxy',
      width: 0.84,
      height: 0.72,
      depth: 0.76,
      topCurve: 0.14,
      cornerRadius: 0.14,
    },
  },
  {
    id: 'slim_boxy',
    label: 'Slim Boxy',
    description: 'Siluet wajah lebih ramping dan proporsional',
    config: {
      shape: 'slim_boxy',
      width: 0.76,
      height: 0.74,
      depth: 0.72,
      topCurve: 0.56,
      cornerRadius: 0.105,
    },
  },
  {
    id: 'wide_boxy',
    label: 'Wide Boxy',
    description: 'Proporsi kepala lebih lebar dan ekspresif',
    config: {
      shape: 'wide_boxy',
      width: 0.92,
      height: 0.70,
      depth: 0.78,
      topCurve: 0.52,
      cornerRadius: 0.11,
    },
  },
  {
    id: 'cute_chibi_box',
    label: 'Cute Chibi Box',
    description: 'Lebih pendek dan imut dengan pipi lembut',
    config: {
      shape: 'cute_chibi_box',
      width: 0.86,
      height: 0.65,
      depth: 0.76,
      topCurve: 0.62,
      cornerRadius: 0.145,
    },
  },
  {
    id: 'classic_rounded',
    label: 'Classic Rounded',
    description: 'Default standar — kepala Roblox klasik membulat halus dengan dagu lembut',
    config: {
      shape: 'classic_rounded',
      width: 0.82,
      height: 0.74,
      depth: 0.76,
      topCurve: 0.76,
      cornerRadius: 0.165,
    },
  },
  {
    id: 'soft_round',
    label: 'Soft Round',
    description: 'Kepala bulat penuh nan lembut dengan pipi berisi proporsional',
    config: {
      shape: 'soft_round',
      width: 0.84,
      height: 0.72,
      depth: 0.78,
      topCurve: 0.90,
      cornerRadius: 0.18,
    },
  },
  {
    id: 'soft_oval',
    label: 'Soft Oval',
    description: 'Siluet oval lembut proporsional dengan garis dagu halus',
    config: {
      shape: 'soft_oval',
      width: 0.78,
      height: 0.78,
      depth: 0.74,
      topCurve: 0.85,
      cornerRadius: 0.175,
    },
  },
];

export function isRoundedHeadShape(shape: HeadShapeId): boolean {
  return shape === 'classic_rounded' || shape === 'soft_round' || shape === 'soft_oval';
}

const CLASSIC_ROUNDED_HEAD_CONFIG: HeadConfig = {
  shape: 'classic_rounded',
  width: 0.82,
  height: 0.74,
  depth: 0.76,
  topCurve: 0.76,
  cornerRadius: 0.165,
};

const LEGACY_SOFT_BOXY_DEFAULT_HEAD_CONFIG: HeadConfig = {
  shape: 'soft_boxy',
  width: 0.84,
  height: 0.72,
  depth: 0.76,
  topCurve: 0.14,
  cornerRadius: 0.14,
};

export const DEFAULT_HEAD_CONFIG: HeadConfig = {
  ...CLASSIC_ROUNDED_HEAD_CONFIG,
};

export const LUMI_BACKUP_HEAD_CONFIG: HeadConfig = {
  ...CLASSIC_ROUNDED_HEAD_CONFIG,
};

export function isLegacySoftBoxyDefaultHead(
  head: Partial<HeadConfig> | null | undefined
): boolean {
  if (!head || head.shape !== LEGACY_SOFT_BOXY_DEFAULT_HEAD_CONFIG.shape) return false;
  const near = (v: unknown, target: number) =>
    typeof v === 'number' && Number.isFinite(v) && Math.abs(v - target) < 1e-4;
  return (
    near(head.width, LEGACY_SOFT_BOXY_DEFAULT_HEAD_CONFIG.width) &&
    near(head.height, LEGACY_SOFT_BOXY_DEFAULT_HEAD_CONFIG.height) &&
    near(head.depth, LEGACY_SOFT_BOXY_DEFAULT_HEAD_CONFIG.depth) &&
    near(head.topCurve, LEGACY_SOFT_BOXY_DEFAULT_HEAD_CONFIG.topCurve) &&
    near(head.cornerRadius, LEGACY_SOFT_BOXY_DEFAULT_HEAD_CONFIG.cornerRadius)
  );
}

export interface HeadMetrics {
  halfW: number;
  halfH: number;
  halfD: number;
  centerY: number;
  chinY: number;
  browY: number;
  crownTopY: number;
  frontZ: number;
  backZ: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function sanitizeHeadConfig(cfg: Partial<HeadConfig> | undefined): HeadConfig {
  const base = HEAD_SHAPE_PRESETS.find((p) => p.id === cfg?.shape)?.config ?? DEFAULT_HEAD_CONFIG;
  const num = (v: unknown, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
  return {
    shape: base.shape,
    width: clamp(num(cfg?.width, base.width), 0.68, 0.96),
    height: clamp(num(cfg?.height, base.height), 0.60, 0.84),
    depth: clamp(num(cfg?.depth, base.depth), 0.64, 0.86),
    topCurve: clamp(num(cfg?.topCurve, base.topCurve), 0, 1),
    cornerRadius: clamp(num(cfg?.cornerRadius, base.cornerRadius), 0.03, 0.18),
  };
}

export function getHeadMetrics(rawConfig: HeadConfig): HeadMetrics {
  const cfg = sanitizeHeadConfig(rawConfig);
  const halfW = cfg.width * 0.5;
  const halfH = cfg.height * 0.5;
  const halfD = cfg.depth * 0.5;
  const centerY = halfH + 0.04; // Keeps chin flush at local y = 0.04 (touching torso at y = 1.045)
  const crownArch = isRoundedHeadShape(cfg.shape)
    ? cfg.topCurve * (cfg.shape === 'soft_oval' ? 0.035 : cfg.shape === 'soft_round' ? 0.032 : 0.025)
    : cfg.topCurve * 0.068;
  return {
    halfW,
    halfH,
    halfD,
    centerY,
    chinY: 0.04,
    browY: centerY + halfH * 0.30,
    crownTopY: centerY + halfH + crownArch,
    frontZ: halfD,
    backZ: -halfD,
  };
}

function cubeToUnitSphere(nx: number, ny: number, nz: number): [number, number, number] {
  const maxAbs = Math.max(Math.abs(nx), Math.abs(ny), Math.abs(nz), 1e-6);
  const x = nx / maxAbs;
  const y = ny / maxAbs;
  const z = nz / maxAbs;
  const x2 = x * x;
  const y2 = y * y;
  const z2 = z * z;
  const sx = x * Math.sqrt(Math.max(0, 1 - y2 * 0.5 - z2 * 0.5 + (y2 * z2) / 3));
  const sy = y * Math.sqrt(Math.max(0, 1 - z2 * 0.5 - x2 * 0.5 + (z2 * x2) / 3));
  const sz = z * Math.sqrt(Math.max(0, 1 - x2 * 0.5 - y2 * 0.5 + (x2 * y2) / 3));
  const len = Math.hypot(sx, sy, sz) || 1;
  return [sx / len, sy / len, sz / len];
}

function biasFrontHemisphere(sx: number, sy: number, sz: number, k = 0.48): [number, number, number] {
  const szShifted = clamp((sz - k) / (1 - k * sz), -1, 1);
  const rXY = Math.hypot(sx, sy);
  if (rXY < 1e-6) {
    return [0, 0, szShifted >= 0 ? 1 : -1];
  }
  const newRXY = Math.sqrt(Math.max(0, 1 - szShifted * szShifted));
  const scale = newRXY / rXY;
  return [sx * scale, sy * scale, szShifted];
}

function evaluateRoundedHeadPointFromDir(
  dirX: number,
  dirY: number,
  dirZ: number,
  config: HeadConfig,
  outOffset = 0
): THREE.Vector3 {
  const cfg = sanitizeHeadConfig(config);
  const halfW = cfg.width * 0.5;
  const halfH = cfg.height * 0.5;
  const halfD = cfg.depth * 0.5;
  const centerY = halfH + 0.04;

  const dirLen = Math.hypot(dirX, dirY, dirZ) || 1;
  const dx = dirX / dirLen;
  const dy = dirY / dirLen;
  const dz = dirZ / dirLen;

  const rFactor = clamp((cfg.cornerRadius - 0.03) / 0.15, 0, 1);
  let pxz = 2.02;
  let py = 2.08;
  if (cfg.shape === 'classic_rounded') {
    pxz = 2.16 - 0.12 * rFactor;
    py = 2.75 - 0.25 * rFactor;
  } else if (cfg.shape === 'soft_round') {
    pxz = 2.04 - 0.04 * rFactor;
    py = 2.18 - 0.14 * rFactor;
  } else if (cfg.shape === 'soft_oval') {
    pxz = 2.04 - 0.04 * rFactor;
    py = 2.14 - 0.10 * rFactor;
  }

  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const az = Math.abs(dz);
  const xzTerm = Math.pow(Math.pow(ax, pxz) + Math.pow(az, pxz), py / pxz);
  const yTerm = Math.pow(ay, py);
  const denom = Math.pow(Math.max(1e-8, xzTerm + yTerm), 1 / py);

  const ex = dx / denom;
  const ey = dy / denom;
  const ez = dz / denom;

  let bx = ex * halfW;
  let by = ey * halfH;
  let bz = ez * halfD;

  // Smooth crown arch matching getHeadMetrics.crownTopY
  const crownArchMax =
    cfg.topCurve * (cfg.shape === 'soft_oval' ? 0.035 : cfg.shape === 'soft_round' ? 0.032 : 0.025);
  if (ey > 0 && crownArchMax > 0) {
    const topT = smoothstep(0.05, 1.0, ey);
    const radWeight = Math.max(0, 1 - ex * ex * 0.45 - ez * ez * 0.45);
    by += crownArchMax * topT * radWeight;
  }

  // Organic rounded facial & jaw contours (smooth, soft, never boxy or overly angular)
  if (cfg.shape === 'classic_rounded') {
    if (ey < -0.15) {
      const jawT = smoothstep(-0.15, -1.0, ey);
      bx *= 1 - 0.055 * jawT * jawT;
      bz *= 1 - 0.035 * jawT * jawT;
    }
    if (ey > 0.25 && cfg.topCurve > 0) {
      const topTaper = smoothstep(0.25, 1.0, ey);
      bx *= 1 - cfg.topCurve * 0.04 * topTaper * topTaper;
      bz *= 1 - cfg.topCurve * 0.03 * topTaper * topTaper;
    }
  } else if (cfg.shape === 'soft_round') {
    const cheekBell = Math.exp(-Math.pow((ey + 0.15) / 0.38, 2));
    bx *= 1 + 0.024 * cheekBell;
    if (ey < -0.45) {
      const chinT = smoothstep(-0.45, -1.0, ey);
      bx *= 1 - 0.045 * chinT * chinT;
      bz *= 1 - 0.04 * chinT * chinT;
    }
  } else if (cfg.shape === 'soft_oval') {
    if (ey > 0.05) {
      const foreheadBell = Math.exp(-Math.pow((ey - 0.35) / 0.45, 2));
      bx *= 1 + 0.018 * foreheadBell;
    }
    if (ey < 0.08) {
      const ovalT = smoothstep(0.08, -1.0, ey);
      bx *= 1 - 0.155 * Math.pow(ovalT, 1.45);
      bz *= 1 - 0.095 * Math.pow(ovalT, 1.5);
    }
  }

  if (outOffset !== 0) {
    const nVec = new THREE.Vector3(bx / halfW, by / halfH, bz / halfD);
    if (nVec.lengthSq() > 1e-6) {
      nVec.normalize();
      bx += nVec.x * outOffset;
      by += nVec.y * outOffset;
      bz += nVec.z * outOffset;
    }
  }

  return new THREE.Vector3(bx, centerY + by, bz);
}

/**
 * Evaluates a point in Head-local space (where chin sits at y=0.04) from unit cube surface coordinates (nx, ny, nz) in [-1, 1]^3.
 * Front face (+Z center) stays flat for crisp facial UVs; crown (+Y) rounds naturally according to topCurve;
 * sides stay boxy with smooth rounded corners; back (-Z) rounds softly.
 */
export function evaluateHeadCubePoint(
  nx: number,
  ny: number,
  nz: number,
  config: HeadConfig,
  outOffset = 0
): THREE.Vector3 {
  const cfg = sanitizeHeadConfig(config);
  const halfW = cfg.width * 0.5;
  const halfH = cfg.height * 0.5;
  const halfD = cfg.depth * 0.5;
  const centerY = halfH + 0.04;

  const r = Math.min(cfg.cornerRadius, halfW * 0.46, halfH * 0.46, halfD * 0.46);
  const px = nx * halfW;
  const py = ny * halfH;
  const pz = nz * halfD;

  const cx = clamp(px, -(halfW - r), halfW - r);
  const cy = clamp(py, -(halfH - r), halfH - r);
  const cz = clamp(pz, -(halfD - r), halfD - r);

  let dx = px - cx;
  let dy = py - cy;
  let dz = pz - cz;
  const dLen = Math.hypot(dx, dy, dz);

  let bx = px;
  let by = py;
  let bz = pz;
  if (dLen > 1e-6) {
    dx /= dLen;
    dy /= dLen;
    dz /= dLen;
    bx = cx + dx * r;
    by = cy + dy * r;
    bz = cz + dz * r;
  }

  // Smooth crown arch & natural top inward rounding (leaves front face flat below brow)
  const yNorm = clamp(by / halfH, -1, 1);
  const topT = smoothstep(0.08, 1.0, yNorm);
  if (topT > 0 && cfg.topCurve > 0) {
    const t2 = topT * topT;
    const xTaper = 1 - cfg.topCurve * 0.155 * t2;
    const zTaper = bz < 0 ? 1 - cfg.topCurve * 0.155 * t2 : 1 - cfg.topCurve * 0.085 * t2;
    bx *= xTaper;
    bz *= zTaper;

    const rx = bx / halfW;
    const rz = bz / halfD;
    const radialWeight = Math.max(0, 1 - rx * rx * 0.52 - rz * rz * 0.52);
    by += cfg.topCurve * 0.068 * topT * radialWeight;
  }

  // Soft rear skull corner rounding so back hair hugs cleanly
  if (bz < 0) {
    const backT = smoothstep(0.1, 1.0, -bz / halfD);
    const rx = Math.abs(bx / halfW);
    const rearRound = 1 - (0.045 + cfg.topCurve * 0.065) * (backT * backT) * (rx * rx);
    bx *= rearRound;
    bz *= 1 - (0.02 + cfg.topCurve * 0.04) * (backT * backT) * (rx * rx);
  }

  if (outOffset !== 0) {
    const nVec = new THREE.Vector3(
      bx / halfW,
      by / halfH,
      bz / halfD
    );
    if (nVec.lengthSq() > 1e-6) {
      nVec.normalize();
      bx += nVec.x * outOffset;
      by += nVec.y * outOffset;
      bz += nVec.z * outOffset;
    }
  }

  return new THREE.Vector3(bx, centerY + by, bz);
}

/**
 * Samples a point on (or offset outside) the selected head surface given a direction vector
 * from the head center in head-local coordinates.
 */
export function sampleHeadSurfaceByDir(
  dirX: number,
  dirY: number,
  dirZ: number,
  config: HeadConfig,
  outOffset = 0
): THREE.Vector3 {
  const cfg = sanitizeHeadConfig(config);
  if (isRoundedHeadShape(cfg.shape)) {
    return evaluateRoundedHeadPointFromDir(dirX, dirY, dirZ, cfg, outOffset);
  }
  const maxAbs = Math.max(Math.abs(dirX), Math.abs(dirY), Math.abs(dirZ), 1e-6);
  return evaluateHeadCubePoint(dirX / maxAbs, dirY / maxAbs, dirZ / maxAbs, cfg, outOffset);
}

/**
 * Samples a point on the head surface using spherical-like angles:
 * azimuth = 0 is front (+Z), +PI/2 is +X, PI is back (-Z);
 * elevation = 0 is equator (head middle), +PI/2 is crown apex (+Y), -PI/2 is chin (-Y).
 */
export function sampleHeadSurfaceByAngles(
  azimuthRad: number,
  elevationRad: number,
  config: HeadConfig,
  outOffset = 0
): THREE.Vector3 {
  const cosE = Math.cos(elevationRad);
  const dx = Math.sin(azimuthRad) * cosE;
  const dy = Math.sin(elevationRad);
  const dz = Math.cos(azimuthRad) * cosE;
  return sampleHeadSurfaceByDir(dx, dy, dz, config, outOffset);
}

/**
 * Builds a 6-material-group custom BufferGeometry for the head mesh.
 * Material groups match BoxGeometry / RoundedBoxGeometry order:
 * 0: +X (right side), 1: -X (left side), 2: +Y (top), 3: -Y (bottom), 4: +Z (front face), 5: -Z (back).
 */
export function createHeadGeometry(rawConfig: HeadConfig, segments = 18): THREE.BufferGeometry {
  const config = sanitizeHeadConfig(rawConfig);
  const rounded = isRoundedHeadShape(config.shape);
  const effSegments = rounded ? Math.max(segments, 24) : segments;
  const halfW = config.width * 0.5;
  const halfH = config.height * 0.5;
  const centerY = halfH + 0.04;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const geo = new THREE.BufferGeometry();
  const faceDefs: Array<{
    axisU: [number, number, number];
    axisV: [number, number, number];
    normal: [number, number, number];
    isFront?: boolean;
  }> = [
    // 0: +X
    { axisU: [0, 0, -1], axisV: [0, 1, 0], normal: [1, 0, 0] },
    // 1: -X
    { axisU: [0, 0, 1], axisV: [0, 1, 0], normal: [-1, 0, 0] },
    // 2: +Y
    { axisU: [1, 0, 0], axisV: [0, 0, -1], normal: [0, 1, 0] },
    // 3: -Y
    { axisU: [1, 0, 0], axisV: [0, 0, 1], normal: [0, -1, 0] },
    // 4: +Z (Front Face)
    { axisU: [1, 0, 0], axisV: [0, 1, 0], normal: [0, 0, 1], isFront: true },
    // 5: -Z (Back)
    { axisU: [-1, 0, 0], axisV: [0, 1, 0], normal: [0, 0, -1] },
  ];

  let vertexOffset = 0;

  faceDefs.forEach((face, matIndex) => {
    const groupStart = indices.length;
    for (let iy = 0; iy <= effSegments; iy++) {
      const vFrac = iy / effSegments;
      const v = vFrac * 2 - 1;
      for (let ix = 0; ix <= effSegments; ix++) {
        const uFrac = ix / effSegments;
        const u = uFrac * 2 - 1;

        const nx = face.normal[0] + face.axisU[0] * u + face.axisV[0] * v;
        const ny = face.normal[1] + face.axisU[1] * u + face.axisV[1] * v;
        const nz = face.normal[2] + face.axisU[2] * u + face.axisV[2] * v;

        // Position centered around (0, 0, 0) so headMesh.position.y = centerY works identically
        let pt: THREE.Vector3;
        if (rounded) {
          const [sx, sy, sz] = cubeToUnitSphere(nx, ny, nz);
          const [ux, uy, uz] = biasFrontHemisphere(sx, sy, sz, 0.48);
          pt = evaluateRoundedHeadPointFromDir(ux, uy, uz, config, 0);
        } else {
          pt = evaluateHeadCubePoint(nx, ny, nz, config, 0);
        }
        positions.push(pt.x, pt.y - centerY, pt.z);

        if (face.isFront) {
          // Exact face UV mapping so eyes/mouth/blush keep identical placement across head variants
          const fu = clamp(0.5 + pt.x / config.width, 0.004, 0.996);
          const fv = clamp(0.5 + (pt.y - centerY) / config.height, 0.004, 0.996);
          uvs.push(fu, fv);
        } else {
          uvs.push(uFrac, vFrac);
        }
      }
    }

    const row = effSegments + 1;
    for (let iy = 0; iy < effSegments; iy++) {
      for (let ix = 0; ix < effSegments; ix++) {
        const a = vertexOffset + iy * row + ix;
        const b = a + 1;
        const c = a + row + 1;
        const d = a + row;
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    const groupCount = indices.length - groupStart;
    geo.addGroup(groupStart, groupCount, matIndex);
    vertexOffset += row * row;
  });

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld normals across shared positions across cube face boundaries for completely seamless shading
  const posAttr = geo.attributes.position;
  const normAttr = geo.attributes.normal;
  const accum = new Map<string, [number, number, number]>();
  for (let i = 0; i < posAttr.count; i++) {
    const key = `${Math.round(posAttr.getX(i) * 10000)}_${Math.round(posAttr.getY(i) * 10000)}_${Math.round(posAttr.getZ(i) * 10000)}`;
    const cur = accum.get(key);
    const nx = normAttr.getX(i);
    const ny = normAttr.getY(i);
    const nz = normAttr.getZ(i);
    if (cur) {
      cur[0] += nx;
      cur[1] += ny;
      cur[2] += nz;
    } else {
      accum.set(key, [nx, ny, nz]);
    }
  }
  for (let i = 0; i < posAttr.count; i++) {
    const key = `${Math.round(posAttr.getX(i) * 10000)}_${Math.round(posAttr.getY(i) * 10000)}_${Math.round(posAttr.getZ(i) * 10000)}`;
    const sum = accum.get(key)!;
    const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    normAttr.setXYZ(i, sum[0] / len, sum[1] / len, sum[2] / len);
  }
  normAttr.needsUpdate = true;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
