import * as THREE from 'three';
import type { createStudioKit } from './engine';
import {
  type BodyDimensionsSpec,
  type BodyProfileId,
  BODY_PROFILE_SPECS,
  DEFAULT_BODY_PROFILE,
  sanitizeBodyProfile,
} from './bodyProfile';
import {
  type LoftRingSpec,
  type R15SkeletonRig,
  attachSkinnedOutline,
  buildContinuousLimbGeometry,
  smoothstep,
} from './seamlessR15Body';
import type {
  ClothingCollectionItem,
  MountedClothingHandle,
  OutfitFittingConfig,
} from './clothingEngine';

export type StreetwearOutfitId =
  | 'black_ny_layered_streetwear'
  | 'pink_sweater_baggy_denim'
  | 'navy_hoodie_soft_wide_pants'
  | 'yellow_blue_raglan_88'
  | 'peanuts_varsity_casual'
  | 'black_flame_hoodie';

export const STREETWEAR_OUTFIT_IDS: readonly StreetwearOutfitId[] = [
  'black_ny_layered_streetwear',
  'pink_sweater_baggy_denim',
  'navy_hoodie_soft_wide_pants',
  'yellow_blue_raglan_88',
  'peanuts_varsity_casual',
  'black_flame_hoodie',
] as const;

export const STREETWEAR_OUTFIT_ID_SET = new Set<string>(STREETWEAR_OUTFIT_IDS);

export function isStreetwearOutfitId(raw: unknown): raw is StreetwearOutfitId {
  return typeof raw === 'string' && STREETWEAR_OUTFIT_ID_SET.has(raw);
}

const BASE_FLUSH_FITTING: OutfitFittingConfig = {
  shirtOversize: 1.0,
  shirtLength: 1.0,
  sleeveSpread: 1.0,
  jeansBaggy: 1.0,
  hemStack: 0.0,
  shoeScale: 1.0,
};

export const STREETWEAR_CLOTHING_ITEMS: ClothingCollectionItem[] = [
  {
    id: 'black_ny_layered_streetwear',
    name: 'Black NY Layered Streetwear',
    subtitle: 'Kaos Hitam NY Biru, Inner Putih & Jeans Indigo',
    category: 'Streetwear Layered',
    description:
      'Kaos hitam arang dengan logo NY biru di dada dan aksen ikat pinggang eyelet, inner putih lengan panjang sejajar 1:1, celana jeans indigo balloon baggy dengan jahitan kontras putih, serta sepatu boots suede warna tan mustard.',
    tags: ['Layered', 'NY Logo', 'Indigo', 'R15'],
    defaultFitting: { ...BASE_FLUSH_FITTING, jeansBaggy: 1.08, hemStack: 0.008 },
  },
  {
    id: 'pink_sweater_baggy_denim',
    name: 'Pink Sweater Baggy Denim',
    subtitle: 'Sweater Rajut Dusty Pink & Jeans Washed Charcoal',
    category: 'Knitwear Casual',
    description:
      'Sweater rajut warna dusty pink dengan kerah, manset, dan rib bawah bertekstur serta motif oval putih berkesan rajut di dada, celana jeans washed charcoal wide baggy dengan jahitan panel lutut, dan sneakers putih abu-abu.',
    tags: ['Sweater', 'Dusty Pink', 'Charcoal', 'R15'],
    defaultFitting: { ...BASE_FLUSH_FITTING, jeansBaggy: 1.08, hemStack: 0.008 },
  },
  {
    id: 'navy_hoodie_soft_wide_pants',
    name: 'Navy Hoodie Soft Wide Pants',
    subtitle: 'Hoodie Pullover Navy & Celana Wide Sage',
    category: 'Hoodie Minimalis',
    description:
      'Hoodie pullover navy tanpa resleting dan tanpa tali dengan logo kecil berwarna kuning di bawah kerah, kantong kanguru, label kuning di lengan kanan, celana panjang wide pants warna sage dengan detail bordir saku putih, serta sneakers off-white.',
    tags: ['Hoodie', 'Navy', 'Sage', 'R15'],
    defaultFitting: { ...BASE_FLUSH_FITTING, jeansBaggy: 1.1, hemStack: 0.01 },
  },
  {
    id: 'yellow_blue_raglan_88',
    name: 'Yellow Blue Raglan 88',
    subtitle: 'Raglan Kuning-Biru 88 & Jeans Abu Extra Wide',
    category: 'Vintage Retro',
    description:
      'Baju raglan lengan panjang dengan badan kuning pastel, kerah dan bahu-lengan biru slate, motif angka 88 vintage distressed di depan, celana jeans abu-abu model extra wide bergaya carpenter, serta sepatu off-white bersol gum tan.',
    tags: ['Raglan', '88', 'Extra Wide', 'R15'],
    defaultFitting: { ...BASE_FLUSH_FITTING, jeansBaggy: 1.12, hemStack: 0.012 },
  },
  {
    id: 'peanuts_varsity_casual',
    name: 'Peanuts Varsity Casual',
    subtitle: 'Varsity Krem-Mustard Peanuts & Washed Blue Denim',
    category: 'Varsity Retro',
    description:
      'Atasan varsity V-neck warna krem dengan lengan mustard, trim rib hijau tua-mustard, kerah kemeja dalam garis biru-putih, motif lengkung PEANUTS dengan ilustrasi Snoopy dan angka 19 50, celana denim washed blue, serta sepatu hitam.',
    tags: ['Varsity', 'Peanuts', 'Denim', 'R15'],
    defaultFitting: { ...BASE_FLUSH_FITTING, jeansBaggy: 1.06, hemStack: 0.006 },
  },
  {
    id: 'black_flame_hoodie',
    name: 'Black Flame Hoodie',
    subtitle: 'Hoodie Hitam Garis Api Putih & Washed Black Jeans',
    category: 'Streetwear Monokrom',
    description:
      'Hoodie pullover hitam pekat tanpa resleting dengan motif garis api line-art berwarna putih murni (tanpa merah atau kuning) di bagian bawah badan dan kedua lengan, celana jeans washed black dengan efek pudar abu-abu, serta sneakers putih.',
    tags: ['Hoodie', 'Flame', 'Monokrom', 'R15'],
    defaultFitting: { ...BASE_FLUSH_FITTING, jeansBaggy: 1.08, hemStack: 0.008 },
  },
];

export interface StreetwearOutfitTextureSet {
  outfitId: StreetwearOutfitId;
  topBump: THREE.CanvasTexture;
  innerBump: THREE.CanvasTexture;
  bottomBump: THREE.CanvasTexture;
  shirtFront: THREE.CanvasTexture;
  shirtBack: THREE.CanvasTexture;
  shirtSide: THREE.CanvasTexture;
  shirtTop: THREE.CanvasTexture;
  sleevePlain: THREE.CanvasTexture;
  sleeveOuterLeft?: THREE.CanvasTexture;
  sleeveOuterRight?: THREE.CanvasTexture;
  sleeveTop: THREE.CanvasTexture;
  innerSleeve?: THREE.CanvasTexture;
  collarTex?: THREE.CanvasTexture;
  hoodTex?: THREE.CanvasTexture;
  waistFront: THREE.CanvasTexture;
  waistBack: THREE.CanvasTexture;
  waistSide: THREE.CanvasTexture;
  legFrontLeft: THREE.CanvasTexture;
  legFrontRight: THREE.CanvasTexture;
  legSidePlain: THREE.CanvasTexture;
  legSideLeft: THREE.CanvasTexture;
  legSideRight: THREE.CanvasTexture;
  legBack: THREE.CanvasTexture;
  shoeUpper: THREE.CanvasTexture;
  shoeSide?: THREE.CanvasTexture;
  shoeToe: THREE.CanvasTexture;
  setSkinColor: (hex: string) => void;
  dispose: () => void;
}

export interface FlushFittingDims {
  shoulderY: number;
  armTopLy: number;
  wristLy: number;
  sleeveMidLy: number;
  innerSleevePad: number;
  outerSleevePad: number;
  innerSleeveW: number;
  innerSleeveD: number;
  outerSleeveW: number;
  outerSleeveD: number;
  innerSleeveR: number;
  outerSleeveR: number;
  legW: number;
  legD: number;
  denimR: number;
  shirtW: number;
  shirtD: number;
  shirtTopLy: number;
  shirtBotLy: number;
  shirtH: number;
  shirtCenterY: number;
  shirtBevel: number;
}

export interface ClothingPartMask {
  inner_top?: boolean;
  top?: boolean;
  outerwear?: boolean;
  bottom?: boolean;
  footwear?: boolean;
  neck_accessory?: boolean;
  head_accessory?: boolean;
}

export interface MountStreetwearOptions {
  fitting: OutfitFittingConfig;
  dims: FlushFittingDims;
  bones: {
    hips: THREE.Group;
    torso: THREE.Group;
    arms: [THREE.Group, THREE.Group];
    elbows: [THREE.Group, THREE.Group];
    hands?: [THREE.Group, THREE.Group];
    legs: [THREE.Group, THREE.Group];
    knees: [THREE.Group, THREE.Group];
    feet: [THREE.Group, THREE.Group];
  };
  enableOutline: boolean;
  bodyProfile?: BodyProfileId;
  r15Skeleton?: R15SkeletonRig;
  skinRoot?: THREE.Group;
  partMask?: ClothingPartMask;
  clearanceBump?: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// -----------------------------------------------------------------------------
// SHARED CANVAS FABRIC HELPERS
// -----------------------------------------------------------------------------

function drawSoftDrapeShading(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: {
    darkRgba?: string;
    lightRgba?: string;
    topAlpha?: number;
    botAlpha?: number;
    isFront?: boolean;
  } = {}
) {
  const dark = opts.darkRgba ?? '10, 10, 14';
  const light = opts.lightRgba ?? '255, 255, 255';
  const topA = opts.topAlpha ?? 0.14;
  const botA = opts.botAlpha ?? 0.22;

  const topG = g.createLinearGradient(0, 0, 0, h * 0.16);
  topG.addColorStop(0, `rgba(${dark}, ${topA})`);
  topG.addColorStop(1, `rgba(${dark}, 0)`);
  g.fillStyle = topG;
  g.fillRect(0, 0, w, h * 0.16);

  const botG = g.createLinearGradient(0, h * 0.82, 0, h);
  botG.addColorStop(0, `rgba(${dark}, 0)`);
  botG.addColorStop(1, `rgba(${dark}, ${botA})`);
  g.fillStyle = botG;
  g.fillRect(0, h * 0.82, w, h * 0.18);

  const sideG = g.createLinearGradient(0, 0, w, 0);
  sideG.addColorStop(0, `rgba(${dark}, 0.16)`);
  sideG.addColorStop(0.14, `rgba(${dark}, 0)`);
  sideG.addColorStop(0.5, `rgba(${light}, 0.04)`);
  sideG.addColorStop(0.86, `rgba(${dark}, 0)`);
  sideG.addColorStop(1, `rgba(${dark}, 0.16)`);
  g.fillStyle = sideG;
  g.fillRect(0, 0, w, h);

  const folds = opts.isFront
    ? [
        [w * 0.2, h * 0.62, w * 0.042, h * 0.36, 0.11],
        [w * 0.36, h * 0.68, w * 0.032, h * 0.28, -0.05],
        [w * 0.64, h * 0.68, w * 0.032, h * 0.28, 0.05],
        [w * 0.8, h * 0.62, w * 0.042, h * 0.36, -0.11],
      ]
    : [
        [w * 0.24, h * 0.56, w * 0.045, h * 0.42, 0.07],
        [w * 0.5, h * 0.54, w * 0.04, h * 0.4, 0],
        [w * 0.76, h * 0.56, w * 0.045, h * 0.42, -0.07],
      ];

  for (const [fx, fy, rw, rh, rot] of folds) {
    g.save();
    g.translate(fx, fy);
    g.rotate(rot);
    g.scale(rw * 1.45, rh * 0.55);
    const fg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    fg.addColorStop(0, `rgba(${dark}, 0.09)`);
    fg.addColorStop(0.55, `rgba(${dark}, 0.035)`);
    fg.addColorStop(1, `rgba(${dark}, 0)`);
    g.fillStyle = fg;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();

    g.save();
    g.translate(fx + rw * 0.45, fy);
    g.rotate(rot);
    g.scale(rw * 0.85, rh * 0.48);
    const lg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    lg.addColorStop(0, `rgba(${light}, 0.035)`);
    lg.addColorStop(1, `rgba(${light}, 0)`);
    g.fillStyle = lg;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

function drawCottonGrain(g: CanvasRenderingContext2D, w: number, h: number, seed: number, alpha = 0.032) {
  const rand = seededRand(seed);
  for (let i = 0; i < Math.min(2600, Math.floor((w * h) / 90)); i++) {
    const x = rand() * w;
    const y = rand() * h;
    g.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.15})`;
    g.fillRect(x, y, 2, 1.5);
  }
}

function drawRibbedBand(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  baseColor: string,
  darkLine: string,
  lightLine: string,
  step = 6
) {
  g.fillStyle = baseColor;
  g.fillRect(x, y, w, h);
  for (let rx = x; rx < x + w; rx += step) {
    g.fillStyle = darkLine;
    g.fillRect(rx, y, 1.8, h);
    g.fillStyle = lightLine;
    g.fillRect(rx + 2, y, 1.4, h);
  }
  g.fillStyle = darkLine;
  g.fillRect(x, y, w, 2);
}

function drawSleeveFolds(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  darkRgba: string,
  lightRgba: string,
  count = 5
) {
  const sideG = g.createLinearGradient(0, 0, w, 0);
  sideG.addColorStop(0, `rgba(${darkRgba}, 0.18)`);
  sideG.addColorStop(0.26, `rgba(${lightRgba}, 0.06)`);
  sideG.addColorStop(0.74, `rgba(${lightRgba}, 0.04)`);
  sideG.addColorStop(1, `rgba(${darkRgba}, 0.2)`);
  g.fillStyle = sideG;
  g.fillRect(0, 0, w, h);

  for (let i = 0; i < count; i++) {
    const fy = h * (0.28 + i * 0.13);
    const tilt = (i % 2 === 0 ? 1 : -1) * 0.09;
    g.save();
    g.translate(w * 0.5, fy);
    g.rotate(tilt);
    g.scale(w * 0.46, 11);
    const fg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    fg.addColorStop(0, `rgba(${darkRgba}, 0.085)`);
    fg.addColorStop(0.65, `rgba(${darkRgba}, 0.03)`);
    fg.addColorStop(1, `rgba(${darkRgba}, 0)`);
    g.fillStyle = fg;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();

    g.save();
    g.translate(w * 0.5, fy + 6);
    g.rotate(tilt);
    g.scale(w * 0.38, 7);
    const lg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    lg.addColorStop(0, `rgba(${lightRgba}, 0.045)`);
    lg.addColorStop(1, `rgba(${lightRgba}, 0)`);
    g.fillStyle = lg;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

function drawCrewNeckCutout(
  g: CanvasRenderingContext2D,
  cx: number,
  skinHex: string,
  opts: {
    outerColor: string;
    innerColor?: string;
    outerHalfW?: number;
    outerDepth?: number;
    innerHalfW?: number;
    innerDepth?: number;
    skinHalfW?: number;
    skinDepth?: number;
    ribColor?: string;
  }
) {
  const oW = opts.outerHalfW ?? 78;
  const oD = opts.outerDepth ?? 74;
  g.fillStyle = opts.outerColor;
  g.beginPath();
  g.moveTo(cx - oW, 0);
  g.quadraticCurveTo(cx, oD, cx + oW, 0);
  g.closePath();
  g.fill();

  if (opts.ribColor) {
    g.strokeStyle = opts.ribColor;
    g.lineWidth = 2;
    for (let t = -0.88; t <= 0.88; t += 0.11) {
      const px = cx + t * oW;
      const py = (1 - t * t) * oD * 0.52;
      g.beginPath();
      g.moveTo(px * 0.94 + cx * 0.06, Math.max(0, py - 14));
      g.lineTo(px, py + 4);
      g.stroke();
    }
  }

  if (opts.innerColor) {
    const iW = opts.innerHalfW ?? 58;
    const iD = opts.innerDepth ?? 58;
    g.fillStyle = opts.innerColor;
    g.beginPath();
    g.moveTo(cx - iW, 0);
    g.quadraticCurveTo(cx, iD, cx + iW, 0);
    g.closePath();
    g.fill();
  }

  const sW = opts.skinHalfW ?? 44;
  const sD = opts.skinDepth ?? 42;
  g.fillStyle = skinHex;
  g.beginPath();
  g.moveTo(cx - sW, 0);
  g.quadraticCurveTo(cx, sD, cx + sW, 0);
  g.closePath();
  g.fill();
}

function drawPulloverHoodNeck(
  g: CanvasRenderingContext2D,
  cx: number,
  skinHex: string,
  fabricColor: string,
  shadowColor: string,
  highlightColor: string,
  innerTeePeekColor?: string
) {
  // Overlapping hoodie collar crossover at top center (no zipper, no drawstrings)
  g.fillStyle = shadowColor;
  g.beginPath();
  g.moveTo(cx - 86, 0);
  g.quadraticCurveTo(cx - 12, 82, cx + 62, 68);
  g.lineTo(cx + 86, 0);
  g.closePath();
  g.fill();

  g.fillStyle = fabricColor;
  g.beginPath();
  g.moveTo(cx - 80, 0);
  g.quadraticCurveTo(cx - 8, 72, cx + 56, 60);
  g.lineTo(cx + 80, 0);
  g.closePath();
  g.fill();

  // Crossover fold crease lines
  g.strokeStyle = shadowColor;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(cx - 56, 0);
  g.quadraticCurveTo(cx - 4, 52, cx + 38, 56);
  g.stroke();

  g.strokeStyle = highlightColor;
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(cx - 52, 0);
  g.quadraticCurveTo(cx - 2, 48, cx + 36, 52);
  g.stroke();

  if (innerTeePeekColor) {
    g.fillStyle = innerTeePeekColor;
    g.beginPath();
    g.moveTo(cx - 28, 0);
    g.lineTo(cx, 38);
    g.lineTo(cx + 28, 0);
    g.closePath();
    g.fill();
  }

  g.fillStyle = skinHex;
  g.beginPath();
  g.moveTo(cx - 32, 0);
  g.quadraticCurveTo(cx, 28, cx + 32, 0);
  g.closePath();
  g.fill();
}

interface PantPalette {
  edge: string;
  mid: string;
  center: string;
  washInner: string;
  washMid: string;
  hemBg: string;
  pocketBg: string;
  stitch: string;
  foldDark: string;
  foldLight: string;
  whisker: string;
  buttonFill: string;
  buttonStroke: string;
  twillAlpha?: number;
  washStrength?: number;
  washY?: number;
  verticalWash?: boolean;
  kneeSeam?: 'arched' | 'straight' | 'none';
  contrastOutseam?: boolean;
}

function drawPantBase(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: PantPalette,
  washScale = 1
) {
  const base = g.createLinearGradient(0, 0, w, 0);
  base.addColorStop(0, pal.edge);
  base.addColorStop(0.18, pal.mid);
  base.addColorStop(0.5, pal.center);
  base.addColorStop(0.82, pal.mid);
  base.addColorStop(1, pal.edge);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);

  const ws = (pal.washStrength ?? 0.65) * washScale;
  if (ws > 0.01) {
    const cy = h * (pal.washY ?? 0.36);
    if (pal.verticalWash) {
      g.save();
      g.translate(w * 0.5, cy);
      g.scale(0.68, 1.38);
      const rad = g.createRadialGradient(0, 0, w * 0.04, 0, 0, w * 0.72);
      rad.addColorStop(0, pal.washInner);
      rad.addColorStop(0.5, pal.washMid);
      rad.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = clamp(ws, 0, 1);
      g.fillStyle = rad;
      g.fillRect(-w, -h, w * 2, h * 2);
      g.restore();
    } else {
      const rad = g.createRadialGradient(w * 0.5, cy, w * 0.05, w * 0.5, cy, Math.max(w, h) * 0.5);
      rad.addColorStop(0, pal.washInner);
      rad.addColorStop(0.48, pal.washMid);
      rad.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = clamp(ws, 0, 1);
      g.fillStyle = rad;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
    }
  }

  const ta = pal.twillAlpha ?? 0.04;
  g.fillStyle = `rgba(255,255,255,${ta})`;
  for (let y = 0; y < h; y += 3) {
    g.fillRect(0, y, w, 1);
  }
  for (let x = 0; x < w; x += 4) {
    g.fillStyle = x % 8 === 0 ? `rgba(255,255,255,${ta * 0.85})` : `rgba(0,0,0,${ta * 1.25})`;
    g.fillRect(x, 0, 1.4, h);
  }
}

function drawPantLegFrontTex(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: PantPalette,
  opts: {
    extraWideFolds?: boolean;
    yokeStitch?: boolean;
    pleats?: boolean;
  } = {}
) {
  drawPantBase(g, w, h, pal, 1);

  // Subtle hip whiskers
  g.save();
  g.globalAlpha = 0.48;
  g.strokeStyle = pal.whisker;
  g.lineWidth = 4;
  g.lineCap = 'round';
  for (const wy of [48, 78, 108]) {
    g.beginPath();
    g.moveTo(56, wy);
    g.quadraticCurveTo(w * 0.5, wy + 18, w - 56, wy + 4);
    g.stroke();
  }
  g.restore();

  if (opts.pleats) {
    // Soft tapered trouser-style front pleats at upper thigh
    for (const px of [154, 214, 318]) {
      g.save();
      g.globalAlpha = 0.42;
      g.translate(px, 92);
      g.scale(15, 118);
      const pg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      pg.addColorStop(0, pal.foldDark);
      pg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = pg;
      g.beginPath();
      g.arc(0, 0, 1, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  if (opts.yokeStitch) {
    // Curved carpenter/workwear upper-thigh panel seam
    g.strokeStyle = pal.stitch;
    g.lineWidth = 2.6;
    g.setLineDash([7, 4]);
    g.beginPath();
    g.moveTo(18, 126);
    g.quadraticCurveTo(w * 0.5, 148, w - 18, 126);
    g.stroke();
    g.setLineDash([]);
  }

  // Side double seams
  g.strokeStyle = pal.stitch;
  g.lineWidth = pal.contrastOutseam ? 4.2 : 2.8;
  g.setLineDash([8, 4]);
  g.beginPath();
  g.moveTo(16, 0);
  g.lineTo(16, h);
  g.moveTo(w - 16, 0);
  g.lineTo(w - 16, h);
  g.stroke();
  if (pal.contrastOutseam) {
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(28, 0);
    g.lineTo(28, h);
    g.moveTo(w - 28, 0);
    g.lineTo(w - 28, h);
    g.stroke();
  }
  g.setLineDash([]);

  // Soft organic vertical wide-leg drape shading (tapered radial fade, zero hard stripes)
  if (opts.extraWideFolds) {
    for (const [vx, vw, cy, vh] of [
      [w * 0.27, 56, 510, 330],
      [w * 0.71, 62, 535, 340],
    ] as const) {
      g.save();
      g.globalAlpha = 0.24;
      g.translate(vx, cy);
      g.scale(vw, vh);
      const vg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      vg.addColorStop(0, pal.foldDark);
      vg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = vg;
      g.beginPath();
      g.arc(0, 0, 1, 0, Math.PI * 2);
      g.fill();
      g.restore();

      g.save();
      g.globalAlpha = 0.16;
      g.translate(vx + vw * 0.42, cy - 12);
      g.scale(vw * 0.58, vh * 0.85);
      const lg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      lg.addColorStop(0, pal.foldLight);
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lg;
      g.beginPath();
      g.arc(0, 0, 1, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  // Knee panel seam
  if (pal.kneeSeam === 'arched') {
    g.strokeStyle = pal.foldDark;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(22, 588);
    g.quadraticCurveTo(w * 0.5, 620, w - 22, 588);
    g.stroke();
    g.strokeStyle = pal.stitch;
    g.lineWidth = 2.4;
    g.setLineDash([7, 4]);
    g.beginPath();
    g.moveTo(22, 584);
    g.quadraticCurveTo(w * 0.5, 616, w - 22, 584);
    g.stroke();
    g.setLineDash([]);
  } else if (pal.kneeSeam === 'straight') {
    g.strokeStyle = pal.foldDark;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(20, 612);
    g.lineTo(w - 20, 612);
    g.stroke();
    g.strokeStyle = pal.stitch;
    g.lineWidth = 2.4;
    g.setLineDash([7, 4]);
    g.beginPath();
    g.moveTo(20, 608);
    g.lineTo(w - 20, 608);
    g.stroke();
    g.setLineDash([]);
  }

  // Soft curved baggy ankle stacking creases (natural fabric drape, no rigid horizontal bars)
  const stacks = opts.extraWideFolds
    ? [
        [758, 16, 0.46],
        [846, 20, 0.54],
        [924, 14, 0.5],
      ]
    : [
        [818, 15, 0.48],
        [908, 14, 0.52],
      ];
  for (const [fy, sag, midT] of stacks) {
    g.save();
    g.globalAlpha = 0.24;
    g.strokeStyle = pal.foldDark;
    g.lineWidth = 14;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(w * 0.12, fy - sag * 0.3);
    g.quadraticCurveTo(w * midT, fy + sag, w * 0.88, fy - sag * 0.15);
    g.stroke();

    g.globalAlpha = 0.15;
    g.strokeStyle = pal.foldLight;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(w * 0.16, fy - sag * 0.3 + 9);
    g.quadraticCurveTo(w * midT, fy + sag + 9, w * 0.84, fy - sag * 0.15 + 9);
    g.stroke();
    g.restore();
  }

  // Stitched bottom cuff hem
  g.fillStyle = pal.hemBg;
  g.fillRect(0, h - 46, w, 46);
  g.strokeStyle = pal.foldLight;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(0, h - 46);
  g.lineTo(w, h - 46);
  g.stroke();
  g.strokeStyle = pal.stitch;
  g.lineWidth = pal.contrastOutseam ? 3.8 : 2.5;
  g.setLineDash([8, 4]);
  g.beginPath();
  g.moveTo(0, h - 34);
  g.lineTo(w, h - 34);
  g.stroke();
  if (pal.contrastOutseam) {
    g.beginPath();
    g.moveTo(0, h - 22);
    g.lineTo(w, h - 22);
    g.stroke();
  }
  g.setLineDash([]);
}

function drawPantLegSideTex(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: PantPalette,
  carpenterFeature?: 'loop' | 'pocket'
) {
  drawPantBase(g, w, h, pal, 0.38);

  g.fillStyle = pal.foldDark;
  g.fillRect(w * 0.5 - 12, 0, 24, h);
  g.strokeStyle = pal.stitch;
  g.lineWidth = pal.contrastOutseam ? 3.6 : 2.2;
  g.setLineDash([8, 4]);
  g.beginPath();
  g.moveTo(w * 0.5 - 8, 0);
  g.lineTo(w * 0.5 - 8, h);
  g.moveTo(w * 0.5 + 8, 0);
  g.lineTo(w * 0.5 + 8, h);
  g.stroke();
  g.setLineDash([]);

  if (carpenterFeature === 'loop') {
    // Classic carpenter hammer loop strap
    g.fillStyle = pal.mid;
    g.strokeStyle = pal.stitch;
    g.lineWidth = 2.5;
    g.fillRect(w * 0.2, 224, w * 0.6, 30);
    g.strokeRect(w * 0.2, 224, w * 0.6, 30);
    g.fillStyle = pal.foldDark;
    g.fillRect(w * 0.24, 254, w * 0.52, 8);
  } else if (carpenterFeature === 'pocket') {
    // Carpenter side utility patch pocket
    g.fillStyle = pal.pocketBg;
    g.fillRect(w * 0.24, 214, w * 0.52, 168);
    g.strokeStyle = pal.stitch;
    g.lineWidth = 2.5;
    g.setLineDash([7, 4]);
    g.strokeRect(w * 0.28, 220, w * 0.44, 156);
    g.setLineDash([]);
  }

  g.fillStyle = pal.hemBg;
  g.fillRect(0, h - 46, w, 46);
  g.strokeStyle = pal.stitch;
  g.lineWidth = pal.contrastOutseam ? 3.4 : 2.4;
  g.setLineDash([8, 4]);
  g.beginPath();
  g.moveTo(0, h - 34);
  g.lineTo(w, h - 34);
  g.stroke();
  g.setLineDash([]);
}

function drawPantLegBackTex(g: CanvasRenderingContext2D, w: number, h: number, pal: PantPalette) {
  drawPantBase(g, w, h, pal, 0.46);

  // Rear patch pocket
  g.fillStyle = pal.pocketBg;
  g.beginPath();
  g.moveTo(116, 44);
  g.lineTo(396, 44);
  g.lineTo(382, 216);
  g.lineTo(256, 256);
  g.lineTo(130, 216);
  g.closePath();
  g.fill();
  g.strokeStyle = pal.stitch;
  g.lineWidth = pal.contrastOutseam ? 3.6 : 2.8;
  g.setLineDash([8, 4]);
  g.stroke();
  g.setLineDash([]);

  // Back knee crease
  g.strokeStyle = pal.foldDark;
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(64, 534);
  g.quadraticCurveTo(w * 0.5, 558, w - 64, 534);
  g.stroke();

  g.fillStyle = pal.hemBg;
  g.fillRect(0, h - 46, w, 46);
  g.strokeStyle = pal.stitch;
  g.lineWidth = pal.contrastOutseam ? 3.4 : 2.4;
  g.setLineDash([8, 4]);
  g.beginPath();
  g.moveTo(0, h - 34);
  g.lineTo(w, h - 34);
  g.stroke();
  g.setLineDash([]);
}

function drawPantWaistFront(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: PantPalette,
  opts: {
    pocketWave?: boolean;
  } = {}
) {
  drawPantBase(g, w, h, pal, 0.32);

  g.fillStyle = pal.hemBg;
  g.fillRect(0, 0, w, 54);
  g.strokeStyle = pal.stitch;
  g.lineWidth = pal.contrastOutseam ? 3.2 : 2.2;
  g.setLineDash([7, 4]);
  g.strokeRect(4, 10, w - 8, 34);
  g.setLineDash([]);

  for (const lx of [76, 180, 326, 430]) {
    g.fillStyle = pal.mid;
    g.fillRect(lx, 6, 18, 48);
    g.strokeStyle = pal.stitch;
    g.lineWidth = 1.6;
    g.strokeRect(lx, 6, 18, 48);
  }

  // J-fly
  g.strokeStyle = pal.stitch;
  g.lineWidth = pal.contrastOutseam ? 3.8 : 2.6;
  g.beginPath();
  g.moveTo(256, 54);
  g.lineTo(256, 178);
  g.quadraticCurveTo(256, 208, 224, 214);
  g.stroke();

  // Button
  g.fillStyle = pal.buttonFill;
  g.strokeStyle = pal.buttonStroke;
  g.lineWidth = 2.4;
  g.beginPath();
  g.arc(256, 28, 11, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Front pocket scoops
  g.strokeStyle = pal.stitch;
  g.lineWidth = pal.contrastOutseam ? 3.4 : 2.4;
  g.beginPath();
  g.moveTo(42, 54);
  g.quadraticCurveTo(86, 128, 152, 148);
  g.moveTo(470, 54);
  g.quadraticCurveTo(426, 128, 360, 148);
  g.stroke();

  if (opts.pocketWave) {
    // Small white embroidered wave graphic tucked in viewer's right front pocket (ref: Navy Hoodie)
    g.save();
    g.translate(418, 92);
    g.strokeStyle = 'rgba(248, 249, 246, 0.92)';
    g.lineWidth = 6.5;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(0, 6, 22, Math.PI * 0.85, Math.PI * 1.92);
    g.stroke();
    g.lineWidth = 4.2;
    g.beginPath();
    g.arc(4, 14, 13, Math.PI * 0.9, Math.PI * 1.88);
    g.stroke();
    g.restore();
  }
}

// -----------------------------------------------------------------------------
// SIGNATURE OUTFIT MOTIF ARTWORK
// -----------------------------------------------------------------------------

function drawNYMonogram(g: CanvasRenderingContext2D, cx: number, cy: number, scale = 1.0) {
  g.save();
  g.translate(cx, cy);
  g.scale(scale, scale);

  const blue = '#668ad0';
  const outline = '#2c426e';
  const gap = '#232020';

  const drawN = () => {
    g.beginPath();
    // Left stem outer
    g.moveTo(-48, -36);
    g.lineTo(-22, -36);
    // Diagonal top edge
    g.lineTo(20, 22);
    // Right stem inner up
    g.lineTo(20, -26);
    g.lineTo(11, -26);
    g.lineTo(11, -36);
    g.lineTo(44, -36);
    g.lineTo(44, -26);
    g.lineTo(35, -26);
    // Right stem outer down
    g.lineTo(35, 36);
    g.lineTo(17, 36);
    // Diagonal bottom edge
    g.lineTo(-24, -20);
    // Left stem inner down
    g.lineTo(-24, 26);
    g.lineTo(-14, 26);
    g.lineTo(-14, 36);
    g.lineTo(-48, 36);
    g.lineTo(-48, 26);
    g.lineTo(-39, 26);
    g.lineTo(-39, -26);
    g.lineTo(-48, -26);
    g.closePath();
  };

  const drawY = () => {
    g.beginPath();
    // Left upper serif & arm
    g.moveTo(-29, -54);
    g.lineTo(1, -54);
    g.lineTo(1, -44);
    g.lineTo(-8, -44);
    g.lineTo(7, -8);
    // Right upper arm & serif
    g.lineTo(28, -40);
    g.lineTo(20, -40);
    g.lineTo(20, -50);
    g.lineTo(49, -50);
    g.lineTo(49, -40);
    g.lineTo(40, -40);
    g.lineTo(12, 4);
    // Lower stem & base serif
    g.lineTo(12, 46);
    g.lineTo(22, 46);
    g.lineTo(22, 56);
    g.lineTo(-14, 56);
    g.lineTo(-14, 46);
    g.lineTo(-4, 46);
    g.lineTo(-4, 4);
    g.lineTo(-23, -44);
    g.lineTo(-29, -44);
    g.closePath();
  };

  // Base N
  drawN();
  g.fillStyle = blue;
  g.fill();
  g.strokeStyle = outline;
  g.lineWidth = 2;
  g.stroke();

  // Knock-out outline behind Y so it reads cleanly interlocked
  drawY();
  g.strokeStyle = gap;
  g.lineWidth = 6.5;
  g.lineJoin = 'round';
  g.stroke();

  // Base Y
  drawY();
  g.fillStyle = blue;
  g.fill();
  g.strokeStyle = outline;
  g.lineWidth = 2;
  g.stroke();

  // Bring the lower portion of N's diagonal slightly OVER Y's stem for classic interlocking weave
  g.save();
  g.beginPath();
  g.rect(-14, 0, 32, 34);
  g.clip();
  drawN();
  g.strokeStyle = gap;
  g.lineWidth = 5;
  g.stroke();
  drawN();
  g.fillStyle = blue;
  g.fill();
  g.strokeStyle = outline;
  g.lineWidth = 1.8;
  g.stroke();
  g.restore();

  g.restore();
}

function drawEyeletBeltStrip(g: CanvasRenderingContext2D, w: number, y: number, h: number, includeBuckle: boolean) {
  // Subtle shadow under tee hem
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(0, y - 4, w, 6);

  // Dark charcoal leather belt
  const bg = g.createLinearGradient(0, y, 0, y + h);
  bg.addColorStop(0, '#3a383c');
  bg.addColorStop(0.5, '#272528');
  bg.addColorStop(1, '#1b191c');
  g.fillStyle = bg;
  g.fillRect(0, y, w, h);

  g.strokeStyle = '#4e4b52';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(0, y + 3);
  g.lineTo(w, y + 3);
  g.moveTo(0, y + h - 3);
  g.lineTo(w, y + h - 3);
  g.stroke();

  // Silver metal grommet eyelets
  const spacing = w >= 400 ? 44 : 40;
  for (let ex = 26; ex < w - 18; ex += spacing) {
    if (includeBuckle && Math.abs(ex - w * 0.5) < 34) continue;
    g.fillStyle = '#c4cad2';
    g.beginPath();
    g.arc(ex, y + h * 0.5, 8.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#18181b';
    g.beginPath();
    g.arc(ex, y + h * 0.5, 4.4, 0, Math.PI * 2);
    g.fill();
  }

  if (includeBuckle) {
    g.strokeStyle = '#aeb5be';
    g.lineWidth = 5;
    g.strokeRect(w * 0.5 - 24, y + 3, 48, h - 6);
    g.strokeStyle = '#d8dde3';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(w * 0.5 - 20, y + h * 0.5);
    g.lineTo(w * 0.5 + 16, y + h * 0.5);
    g.stroke();
  }
}

function drawKnittedPinkOval(g: CanvasRenderingContext2D, cx: number, cy: number, pinkBase: string) {
  const rand = seededRand(202502);
  g.save();
  g.translate(cx, cy);
  g.rotate(-0.025);

  // Sporty variable-thickness oval ring (thick upper-right & lower-left, wispy bottom-center like reference knit)
  const fillOval = (ox: number, oy: number, rxO: number, ryO: number, rxI: number, ryI: number, alpha: number) => {
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = '#f8f5f6';
    g.beginPath();
    g.ellipse(ox, oy, rxO, ryO, 0, 0, Math.PI * 2);
    g.ellipse(ox - 10, oy + 5, rxI, ryI, 0.05, 0, Math.PI * 2);
    g.fill('evenodd');
    g.restore();
  };

  fillOval(0, 0, 174, 44, 134, 31, 0.92);
  fillOval(4, -2, 178, 46, 130, 30, 0.38);
  fillOval(-4, 2, 168, 42, 138, 33, 0.34);

  // Organic knitted fuzz & textured distressed edge notches
  for (let i = 0; i < 520; i++) {
    const ang = rand() * Math.PI * 2;
    const isOuter = rand() > 0.46;
    const rx = isOuter ? 170 + (rand() - 0.5) * 18 : 132 + (rand() - 0.5) * 14;
    const ry = isOuter ? 43 + (rand() - 0.5) * 10 : 30 + (rand() - 0.5) * 8;
    const px = Math.cos(ang) * rx - (isOuter ? 0 : 8);
    const py = Math.sin(ang) * ry + (isOuter ? 0 : 4);
    g.fillStyle = rand() > 0.5 ? 'rgba(249,246,247,0.78)' : pinkBase;
    g.fillRect(px, py, 2.5 + rand() * 4, 2 + rand() * 2.6);
  }

  // Subtle vertical knit-stitch lines slicing through the white oval so it sits naturally in the knit
  g.strokeStyle = 'rgba(218, 162, 180, 0.24)';
  g.lineWidth = 1.4;
  for (let x = -160; x <= 160; x += 5) {
    g.beginPath();
    g.moveTo(x, -52);
    g.lineTo(x, 52);
    g.stroke();
  }

  g.restore();
}

function drawNavySmallYellowLogo(g: CanvasRenderingContext2D, cx: number, cy: number) {
  g.save();
  g.translate(cx, cy);

  // Tiny stylized emblem swirl on left
  g.strokeStyle = '#f3c332';
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.beginPath();
  g.ellipse(-28, 0, 9.5, 5.8, -0.35, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(-34, 4);
  g.quadraticCurveTo(-28, -5, -21, -2);
  g.stroke();

  // Compact embroidered yellow script mark
  g.fillStyle = '#f5c738';
  g.font = 'italic 700 22px "Georgia", "Times New Roman", serif';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('Scff', -14, 1);

  g.restore();
}

function drawKangarooPocket(
  g: CanvasRenderingContext2D,
  fabricColor: string,
  shadowRgba: string,
  stitchRgba: string,
  topY = 304,
  botY = 452
) {
  const path = () => {
    g.beginPath();
    g.moveTo(132, topY);
    g.lineTo(380, topY);
    g.quadraticCurveTo(400, topY + 62, 424, botY);
    g.lineTo(88, botY);
    g.quadraticCurveTo(112, topY + 62, 132, topY);
    g.closePath();
  };

  // Soft outer drop shadow along pocket perimeter
  g.save();
  g.translate(0, 4);
  path();
  g.fillStyle = shadowRgba;
  g.fill();
  g.restore();

  path();
  g.fillStyle = fabricColor;
  g.fill();

  // Dark diagonal hand-entry opening shadows
  g.strokeStyle = shadowRgba;
  g.lineWidth = 10;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(130, topY + 12);
  g.quadraticCurveTo(106, topY + 68, 86, botY - 8);
  g.moveTo(382, topY + 12);
  g.quadraticCurveTo(406, topY + 68, 426, botY - 8);
  g.stroke();

  // Twin-needle topstitching
  g.strokeStyle = stitchRgba;
  g.lineWidth = 2;
  g.setLineDash([6, 4]);
  g.beginPath();
  g.moveTo(136, topY + 7);
  g.lineTo(376, topY + 7);
  g.moveTo(138, topY + 15);
  g.quadraticCurveTo(116, topY + 68, 96, botY - 8);
  g.moveTo(374, topY + 15);
  g.quadraticCurveTo(396, topY + 68, 416, botY - 8);
  g.stroke();
  g.setLineDash([]);
}

function drawVintageEight(g: CanvasRenderingContext2D, cx: number, cy: number, color: string) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = color;

  // Plump rounded vintage collegiate '8' using evenodd outer/inner ellipses
  g.beginPath();
  // Upper bowl outer
  g.ellipse(0, -48, 50, 46, 0, 0, Math.PI * 2);
  // Lower bowl outer (slightly wider)
  g.ellipse(0, 42, 58, 56, 0, 0, Math.PI * 2);
  // Upper inner counter
  g.moveTo(15, -50);
  g.ellipse(0, -50, 15, 20, 0, 0, Math.PI * 2);
  // Lower inner counter
  g.moveTo(20, 42);
  g.ellipse(0, 42, 20, 24, 0, 0, Math.PI * 2);
  g.fill('evenodd');

  // Smooth waist bridge so outer silhouette looks like a cohesive athletic '8'
  g.fillRect(-38, -14, 76, 20);
  g.restore();
}

function drawVarsityRibTrim(g: CanvasRenderingContext2D, w: number, y: number, h: number) {
  const h1 = Math.round(h * 0.36);
  const h2 = Math.round(h * 0.28);
  const h3 = h - h1 - h2;
  g.fillStyle = '#1b4733';
  g.fillRect(0, y, w, h1);
  g.fillStyle = '#cf8b27';
  g.fillRect(0, y + h1, w, h2);
  g.fillStyle = '#1b4733';
  g.fillRect(0, y + h1 + h2, w, h3);

  for (let rx = 0; rx < w; rx += 6) {
    g.fillStyle = 'rgba(8, 22, 15, 0.36)';
    g.fillRect(rx, y, 2, h);
    g.fillStyle = 'rgba(255, 246, 220, 0.12)';
    g.fillRect(rx + 2, y, 1.4, h);
  }
}

function drawPeanutsSnoopyGraphic(g: CanvasRenderingContext2D, cx: number, cy: number) {
  g.save();

  // 1. Arched collegiate "PEANUTS" lettering
  const word = 'PEANUTS';
  const arcCenterY = cy + 168;
  const arcRadius = 264;
  const startAng = -0.45;
  const endAng = 0.45;
  g.font = '900 58px "Impact", "Arial Black", "Helvetica Neue", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < word.length; i++) {
    const t = i / (word.length - 1);
    const ang = startAng + (endAng - startAng) * t;
    const lx = cx + Math.sin(ang) * arcRadius;
    const ly = arcCenterY - Math.cos(ang) * arcRadius;
    g.save();
    g.translate(lx, ly);
    g.rotate(ang);
    g.scale(0.84, 1.16);
    g.lineJoin = 'round';
    g.strokeStyle = '#5c401d';
    g.lineWidth = 4.6;
    g.strokeText(word[i], 0, 0);
    g.fillStyle = '#c88c36';
    g.fillText(word[i], 0, 0);
    g.fillStyle = 'rgba(252, 232, 186, 0.28)';
    g.fillText(word[i], -0.8, -1.2);
    g.restore();
  }

  // 2. Crisp vintage vector Snoopy holding a baseball bat & wearing a brown cap
  g.save();
  g.translate(cx, cy + 12);
  const ink = '#241e18';

  // Angled wooden baseball bat behind shoulder
  g.save();
  g.rotate(-0.56);
  g.beginPath();
  g.moveTo(-4, 14);
  g.lineTo(-2, 48);
  g.lineTo(5, 48);
  g.lineTo(9, 12);
  g.quadraticCurveTo(10, -2, 3, -6);
  g.quadraticCurveTo(-5, -4, -4, 14);
  g.closePath();
  g.fillStyle = '#a4692d';
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 2.6;
  g.stroke();
  g.restore();

  // Lower body & cute feet
  g.fillStyle = '#ffffff';
  g.strokeStyle = ink;
  g.lineWidth = 2.8;
  g.beginPath();
  g.ellipse(-4, 24, 19, 20, 0.1, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Feet
  for (const [fx, fy] of [
    [-16, 40],
    [8, 41],
  ] as const) {
    g.beginPath();
    g.ellipse(fx, fy, 12, 8, -0.1, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(fx + 2, fy + 2);
    g.lineTo(fx + 5, fy + 6);
    g.moveTo(fx - 3, fy + 3);
    g.lineTo(fx - 1, fy + 7);
    g.stroke();
  }

  // Front paw holding bat handle
  g.beginPath();
  g.ellipse(8, 22, 8, 6.5, -0.35, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  // Tiny dark collar
  g.strokeStyle = ink;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(-14, 7);
  g.quadraticCurveTo(-4, 11, 8, 7);
  g.stroke();

  // Rounded beagle head & snout facing slightly right
  g.fillStyle = '#ffffff';
  g.strokeStyle = ink;
  g.lineWidth = 2.8;
  g.beginPath();
  g.moveTo(-24, -12);
  g.bezierCurveTo(-26, -34, 4, -38, 12, -20);
  g.bezierCurveTo(28, -20, 34, -8, 24, 4);
  g.bezierCurveTo(16, 12, -2, 10, -14, 6);
  g.bezierCurveTo(-24, 3, -24, -4, -24, -12);
  g.closePath();
  g.fill();
  g.stroke();

  // Signature black floppy ear
  g.fillStyle = ink;
  g.beginPath();
  g.ellipse(-18, -4, 7.5, 14, 0.25, 0, Math.PI * 2);
  g.fill();

  // Nose
  g.beginPath();
  g.ellipse(27, -10, 5.2, 4.2, -0.2, 0, Math.PI * 2);
  g.fill();

  // Happy eye & smile
  g.beginPath();
  g.arc(3, -17, 2.2, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(2, 2);
  g.quadraticCurveTo(11, 4, 16, -2);
  g.stroke();

  // Cute brown baseball cap tilted playfully
  g.fillStyle = '#9a6128';
  g.strokeStyle = ink;
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(-4, -27, 17, Math.PI * 0.95, Math.PI * 2.02);
  g.closePath();
  g.fill();
  g.stroke();
  // Cap brim pointing right
  g.beginPath();
  g.ellipse(14, -28, 14, 5.2, -0.22, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.restore();

  // 3. Bold varsity numbers "19" (left) and "50" (right)
  g.fillStyle = '#1f3629';
  g.font = '900 36px "Impact", "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.save();
  g.translate(cx - 78, cy + 12);
  g.scale(0.88, 1.1);
  g.fillText('19', 0, 0);
  g.restore();
  g.save();
  g.translate(cx + 78, cy + 12);
  g.scale(0.88, 1.1);
  g.fillText('50', 0, 0);
  g.restore();

  g.restore();
}

function drawWhiteOutlineFlames(
  g: CanvasRenderingContext2D,
  w: number,
  baseY: number,
  maxRise: number,
  seed: number,
  isSleeve = false
) {
  const rand = seededRand(seed);

  // Draw one bold, sculptural, hand-drawn S-curve hollow flame plume (strictly pure white/black monochrome)
  const drawPlume = (
    cx: number,
    bw: number,
    bh: number,
    flip: 1 | -1,
    lineW: number,
    hasSideLick: boolean,
    hasInnerLoop: boolean
  ) => {
    g.save();
    g.translate(cx, baseY);
    g.scale(bw * flip, bh);

    // Outer sinuous flame silhouette in normalized coords: x in [-0.7..0.7], y in [-1..0.06]
    g.beginPath();
    g.moveTo(-0.56, 0.04);
    // Left rounded belly billowing outward then sweeping right into an S-curve
    g.bezierCurveTo(-0.78, -0.18, -0.66, -0.46, -0.26, -0.58);
    // Sweeping back left into slender curling tip
    g.bezierCurveTo(-0.02, -0.66, -0.16, -0.84, 0.14, -1.0);
    // Right side of tip curling gracefully back down-right
    g.bezierCurveTo(0.02, -0.78, 0.34, -0.7, 0.32, -0.46);
    if (hasSideLick) {
      // Flowing curled secondary side flame lick
      g.bezierCurveTo(0.48, -0.56, 0.54, -0.68, 0.68, -0.72);
      g.bezierCurveTo(0.58, -0.54, 0.72, -0.34, 0.62, -0.14);
    } else {
      g.bezierCurveTo(0.56, -0.38, 0.68, -0.18, 0.54, -0.02);
    }
    g.bezierCurveTo(0.56, 0.03, 0.48, 0.06, 0.38, 0.04);
    // Soft undulating hollow bottom closure just above the ribbed hem
    g.bezierCurveTo(0.16, 0.0, -0.18, 0.06, -0.56, 0.04);
    g.closePath();

    // Opaque matte-black fill keeps overlapping white-outline plumes airy and legible
    g.fillStyle = '#131315';
    g.fill();

    // Restore uniform scale before stroking so outline thickness is crisp and even everywhere
    g.restore();

    const p = (nx: number, ny: number): [number, number] => [cx + nx * bw * flip, baseY + ny * bh];
    const strokePlumePath = (pts: () => void, lw: number, color: string) => {
      g.save();
      g.beginPath();
      pts();
      g.strokeStyle = color;
      g.lineWidth = lw;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.stroke();
      g.restore();
    };

    strokePlumePath(() => {
      g.moveTo(...p(-0.56, 0.02));
      g.bezierCurveTo(...p(-0.78, -0.18), ...p(-0.66, -0.46), ...p(-0.26, -0.58));
      g.bezierCurveTo(...p(-0.02, -0.66), ...p(-0.16, -0.84), ...p(0.14, -1.0));
      g.bezierCurveTo(...p(0.02, -0.78), ...p(0.34, -0.7), ...p(0.32, -0.46));
      if (hasSideLick) {
        g.bezierCurveTo(...p(0.48, -0.56), ...p(0.54, -0.68), ...p(0.68, -0.72));
        g.bezierCurveTo(...p(0.58, -0.54), ...p(0.72, -0.34), ...p(0.62, -0.14));
      } else {
        g.bezierCurveTo(...p(0.56, -0.38), ...p(0.68, -0.18), ...p(0.54, -0.02));
      }
      g.bezierCurveTo(...p(0.52, 0.03), ...p(0.44, 0.04), ...p(0.34, 0.03));
      g.bezierCurveTo(...p(0.14, -0.01), ...p(-0.18, 0.05), ...p(-0.56, 0.02));
    }, lineW, 'rgba(248, 248, 250, 0.96)');

    if (hasInnerLoop) {
      // Sculptural inner flame contour echoing the S-curve silhouette
      strokePlumePath(() => {
        g.moveTo(...p(-0.24, -0.04));
        g.bezierCurveTo(...p(-0.4, -0.18), ...p(-0.34, -0.36), ...p(-0.08, -0.48));
        g.bezierCurveTo(...p(0.06, -0.54), ...p(0.02, -0.66), ...p(0.14, -0.74));
        g.bezierCurveTo(...p(0.08, -0.58), ...p(0.28, -0.46), ...p(0.22, -0.22));
        g.bezierCurveTo(...p(0.18, -0.08), ...p(0.02, 0.0), ...p(-0.24, -0.04));
      }, Math.max(2.1, lineW * 0.72), 'rgba(234, 236, 240, 0.9)');
    }
  };

  // Curated graceful silhouette specs (matches reference flowing tribal-flame spacing & hierarchy)
  const backSpecs: Array<[number, number, number, 1 | -1, boolean]> = isSleeve
    ? [
        [0.08, 0.34, 0.76, 1, false],
        [0.36, 0.42, 0.98, -1, true],
        [0.68, 0.38, 0.88, 1, true],
        [0.94, 0.34, 0.76, -1, false],
      ]
    : [
        [0.06, 0.17, 0.72, 1, true],
        [0.24, 0.19, 0.84, -1, true],
        [0.44, 0.22, 1.0, 1, true],
        [0.64, 0.2, 0.92, -1, true],
        [0.82, 0.18, 0.78, 1, true],
        [0.96, 0.17, 0.7, -1, false],
      ];

  for (const [xt, wt, ht, flip, lick] of backSpecs) {
    const jx = (rand() - 0.5) * w * 0.025;
    const jh = 0.93 + rand() * 0.12;
    drawPlume(w * xt + jx, w * wt, maxRise * ht * jh, flip, isSleeve ? 3.5 : 4.2, lick, true);
  }

  // Secondary lower-mid curling flame tongues tucked cleanly into the valleys
  const midSpecs: Array<[number, number, number, 1 | -1]> = isSleeve
    ? [
        [0.2, 0.28, 0.52, 1],
        [0.54, 0.3, 0.58, -1],
        [0.84, 0.26, 0.48, 1],
      ]
    : [
        [0.14, 0.14, 0.48, -1],
        [0.34, 0.15, 0.56, 1],
        [0.54, 0.16, 0.6, -1],
        [0.74, 0.14, 0.52, 1],
        [0.9, 0.13, 0.46, -1],
      ];

  for (const [xt, wt, ht, flip] of midSpecs) {
    const jx = (rand() - 0.5) * w * 0.02;
    const jh = 0.92 + rand() * 0.14;
    drawPlume(w * xt + jx, w * wt, maxRise * ht * jh, flip, isSleeve ? 3.0 : 3.5, false, ht >= 0.52);
  }

  // Delicate detached curved white teardrop flame licks floating above the peaks
  const sparkSpecs: Array<[number, number, number, 1 | -1]> = isSleeve
    ? [
        [0.22, 0.88, 22, 1],
        [0.56, 1.04, 26, -1],
        [0.82, 0.86, 20, 1],
      ]
    : [
        [0.16, 0.84, 24, 1],
        [0.33, 0.96, 28, -1],
        [0.53, 1.06, 30, 1],
        [0.72, 0.94, 26, -1],
        [0.88, 0.82, 22, 1],
      ];

  for (const [xt, yt, sh, flip] of sparkSpecs) {
    const sx = w * xt + (rand() - 0.5) * 10;
    const sy = baseY - maxRise * yt;
    g.save();
    g.beginPath();
    g.moveTo(sx, sy);
    g.bezierCurveTo(sx - 9 * flip, sy - sh * 0.35, sx + 4 * flip, sy - sh * 0.72, sx + 7 * flip, sy - sh);
    g.bezierCurveTo(sx + 10 * flip, sy - sh * 0.6, sx + 7 * flip, sy - sh * 0.25, sx, sy);
    g.closePath();
    g.fillStyle = '#131315';
    g.fill();
    g.strokeStyle = 'rgba(246, 246, 248, 0.95)';
    g.lineWidth = isSleeve ? 2.4 : 2.8;
    g.lineJoin = 'round';
    g.stroke();
    g.restore();
  }
}

// -----------------------------------------------------------------------------
// TEXTURE SET FACTORY FOR ALL 6 NEW OUTFITS
// -----------------------------------------------------------------------------

export function createStreetwearOutfitTextureSet(
  kit: ReturnType<typeof createStudioKit>,
  outfitId: StreetwearOutfitId
): StreetwearOutfitTextureSet {
  const created: THREE.CanvasTexture[] = [];
  const track = (tex: THREE.CanvasTexture, name: string) => {
    tex.name = `${outfitId}-${name}`;
    created.push(tex);
    return tex;
  };

  const makeJerseyBump = () =>
    track(
      kit.canvasTex(
        128,
        128,
        (g, w, h) => {
          g.fillStyle = '#808080';
          g.fillRect(0, 0, w, h);
          for (let x = 0; x < w; x += 4) {
            g.fillStyle = x % 8 === 0 ? '#8c8c8c' : '#777777';
            g.fillRect(x, 0, 1.5, h);
          }
        },
        true
      ),
      'jersey-bump'
    );

  const makeKnitBump = () =>
    track(
      kit.canvasTex(
        128,
        128,
        (g, w, h) => {
          g.fillStyle = '#7e7e7e';
          g.fillRect(0, 0, w, h);
          for (let x = 0; x < w; x += 6) {
            g.fillStyle = '#9a9a9a';
            g.fillRect(x, 0, 2.2, h);
            g.fillStyle = '#626262';
            g.fillRect(x + 3, 0, 1.8, h);
            for (let y = 0; y < h; y += 6) {
              g.fillStyle = '#a8a8a8';
              g.fillRect(x, y, 1.6, 2.2);
              g.fillRect(x + 2, y + 2, 1.6, 2.2);
            }
          }
        },
        true
      ),
      'knit-bump'
    );

  const makeDenimBump = () =>
    track(
      kit.canvasTex(
        128,
        128,
        (g, w, h) => {
          g.fillStyle = '#808080';
          g.fillRect(0, 0, w, h);
          g.strokeStyle = '#9b9b9b';
          g.lineWidth = 1.4;
          for (let i = -h; i < w + h; i += 4) {
            g.beginPath();
            g.moveTo(i, 0);
            g.lineTo(i + h * 0.65, h);
            g.stroke();
          }
        },
        true
      ),
      'denim-bump'
    );

  let currentSkinHex = '#ecc0a3';
  let redrawFrontFn: ((g: CanvasRenderingContext2D, w: number, h: number, skinHex: string) => void) | null = null;

  const makePlainShoeTex = (
    base: string,
    welt: string,
    opts: {
      overlay?: string;
      stripes?: string;
      grainAlpha?: number;
      seed?: number;
    } = {}
  ) =>
    kit.canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(255,255,255,0.08)');
      gr.addColorStop(1, 'rgba(0,0,0,0.16)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);

      if (opts.overlay) {
        g.fillStyle = opts.overlay;
        g.fillRect(0, h * 0.62, w, h * 0.24);
        g.strokeStyle = 'rgba(0,0,0,0.12)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(0, h * 0.62);
        g.lineTo(w, h * 0.62);
        g.stroke();
      }
      if (opts.stripes) {
        g.fillStyle = opts.stripes;
        for (const sx of [92, 132, 172]) {
          g.save();
          g.translate(sx, h * 0.46);
          g.rotate(-0.24);
          g.fillRect(-9, -62, 18, 128);
          g.restore();
        }
      }
      if (opts.grainAlpha) {
        drawCottonGrain(g, w, h, opts.seed ?? 99, opts.grainAlpha);
      }
      g.strokeStyle = welt;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(0, h - 18);
      g.lineTo(w, h - 18);
      g.stroke();
    });

  // Helper to wrap pant textures from a palette
  const buildPantTextures = (
    pal: PantPalette,
    opts: {
      pocketWave?: boolean;
      extraWideFolds?: boolean;
      yokeStitch?: boolean;
      pleats?: boolean;
      carpenterSides?: boolean;
    } = {}
  ) => {
    const waistFront = track(
      kit.canvasTex(512, 256, (g, w, h) => drawPantWaistFront(g, w, h, pal, { pocketWave: opts.pocketWave })),
      'waist-front'
    );
    const waistBack = track(
      kit.canvasTex(512, 256, (g, w, h) => {
        drawPantBase(g, w, h, pal, 0.28);
        g.fillStyle = pal.hemBg;
        g.fillRect(0, 0, w, 54);
        g.strokeStyle = pal.stitch;
        g.lineWidth = pal.contrastOutseam ? 3 : 2.2;
        g.setLineDash([7, 4]);
        g.strokeRect(4, 10, w - 8, 34);
        g.beginPath();
        g.moveTo(0, 108);
        g.lineTo(256, 132);
        g.lineTo(w, 108);
        g.stroke();
        g.setLineDash([]);
      }),
      'waist-back'
    );
    const waistSide = track(
      kit.canvasTex(256, 256, (g, w, h) => {
        drawPantBase(g, w, h, pal, 0.24);
        g.fillStyle = pal.hemBg;
        g.fillRect(0, 0, w, 54);
      }),
      'waist-side'
    );
    const legFrontShared = track(
      kit.canvasTex(512, 1024, (g, w, h) => drawPantLegFrontTex(g, w, h, pal, opts)),
      'leg-front'
    );
    const legSidePlain = track(
      kit.canvasTex(256, 1024, (g, w, h) => drawPantLegSideTex(g, w, h, pal)),
      'leg-side'
    );
    const legSideLeft = opts.carpenterSides
      ? track(
          kit.canvasTex(256, 1024, (g, w, h) => drawPantLegSideTex(g, w, h, pal, 'pocket')),
          'leg-side-l'
        )
      : legSidePlain;
    const legSideRight = opts.carpenterSides
      ? track(
          kit.canvasTex(256, 1024, (g, w, h) => drawPantLegSideTex(g, w, h, pal, 'loop')),
          'leg-side-r'
        )
      : legSidePlain;
    const legBack = track(
      kit.canvasTex(512, 1024, (g, w, h) => drawPantLegBackTex(g, w, h, pal)),
      'leg-back'
    );
    return {
      waistFront,
      waistBack,
      waistSide,
      legFrontLeft: legFrontShared,
      legFrontRight: legFrontShared,
      legSidePlain,
      legSideLeft,
      legSideRight,
      legBack,
    };
  };

  let topBump: THREE.CanvasTexture;
  const innerBump = makeJerseyBump();
  const bottomBump = makeDenimBump();
  let shirtFront: THREE.CanvasTexture;
  let shirtBack: THREE.CanvasTexture;
  let shirtSide: THREE.CanvasTexture;
  let shirtTop: THREE.CanvasTexture;
  let sleevePlain: THREE.CanvasTexture;
  let sleeveOuterLeft: THREE.CanvasTexture | undefined;
  let sleeveOuterRight: THREE.CanvasTexture | undefined;
  let sleeveTop: THREE.CanvasTexture;
  let innerSleeve: THREE.CanvasTexture | undefined;
  let collarTex: THREE.CanvasTexture | undefined;
  let hoodTex: THREE.CanvasTexture | undefined;
  let pants: ReturnType<typeof buildPantTextures>;
  let shoeUpper: THREE.CanvasTexture;
  let shoeSide: THREE.CanvasTexture | undefined;
  let shoeToe: THREE.CanvasTexture;

  if (outfitId === 'black_ny_layered_streetwear') {
    topBump = innerBump;
    const teeBase = '#232020';
    const drawCharcoalTeeBase = (g: CanvasRenderingContext2D, w: number, h: number, isFront: boolean) => {
      g.fillStyle = teeBase;
      g.fillRect(0, 0, w, h);
      drawCottonGrain(g, w, h, isFront ? 101 : 102, 0.025);
      drawSoftDrapeShading(g, w, h, { darkRgba: '8, 7, 7', lightRgba: '215, 210, 210', isFront });
    };
    redrawFrontFn = (g, w, h, skinHex) => {
      drawCharcoalTeeBase(g, w, h, true);
      drawCrewNeckCutout(g, 256, skinHex, {
        outerColor: '#2b2828',
        innerColor: '#f3f4f6',
        outerHalfW: 84,
        outerDepth: 76,
        innerHalfW: 64,
        innerDepth: 62,
        skinHalfW: 48,
        skinDepth: 46,
      });
      drawNYMonogram(g, 256, 200, 1.08);
      // Stitched tee bottom edge slightly above the peeking eyelet belt
      g.strokeStyle = 'rgba(210, 208, 208, 0.16)';
      g.lineWidth = 2;
      g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(0, h - 48);
      g.lineTo(w, h - 48);
      g.stroke();
      g.setLineDash([]);
      drawEyeletBeltStrip(g, w, h - 36, 34, true);
    };
    shirtFront = track(kit.canvasTex(512, 512, (g, w, h) => redrawFrontFn!(g, w, h, currentSkinHex)), 'shirt-front');
    shirtBack = track(
      kit.canvasTex(512, 512, (g, w, h) => {
        drawCharcoalTeeBase(g, w, h, false);
        drawEyeletBeltStrip(g, w, h - 36, 34, false);
      }),
      'shirt-back'
    );
    shirtSide = track(
      kit.canvasTex(256, 512, (g, w, h) => {
        drawCharcoalTeeBase(g, w, h, false);
        drawEyeletBeltStrip(g, w, h - 36, 34, false);
      }),
      'shirt-side'
    );
    shirtTop = track(
      kit.canvasTex(256, 128, (g, w, h) => {
        g.fillStyle = '#252222';
        g.fillRect(0, 0, w, h);
        drawCottonGrain(g, w, h, 103, 0.02);
      }),
      'shirt-top'
    );
    const drawShortTeeSleeve = (g: CanvasRenderingContext2D, w: number, h: number, withBlueFlag: boolean) => {
      g.fillStyle = teeBase;
      g.fillRect(0, 0, w, h);
      drawCottonGrain(g, w, h, 104, 0.022);
      drawSleeveFolds(g, w, h, '8, 7, 7', '210, 206, 206', 3);
      g.strokeStyle = 'rgba(210, 208, 208, 0.18)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, h - 16);
      g.lineTo(w, h - 16);
      g.stroke();
      if (withBlueFlag) {
        // Tiny blue embroidered flag badge near left outer cuff
        g.fillStyle = '#6488ce';
        g.fillRect(w * 0.5 - 15, h - 46, 30, 18);
        g.fillStyle = teeBase;
        g.fillRect(w * 0.5 - 11, h - 42, 6, 10);
        g.fillRect(w * 0.5 - 2, h - 40, 10, 3);
      }
    };
    sleevePlain = track(kit.canvasTex(256, 256, (g, w, h) => drawShortTeeSleeve(g, w, h, false)), 'sleeve-plain');
    sleeveOuterLeft = track(kit.canvasTex(256, 256, (g, w, h) => drawShortTeeSleeve(g, w, h, true)), 'sleeve-l');
    sleeveTop = shirtTop;
    innerSleeve = track(
      kit.canvasTex(256, 256, (g, w, h) => {
        const bg = g.createLinearGradient(0, 0, w, 0);
        bg.addColorStop(0, '#e3e5e8');
        bg.addColorStop(0.3, '#f3f4f6');
        bg.addColorStop(0.7, '#f8f9fa');
        bg.addColorStop(1, '#dfe2e6');
        g.fillStyle = bg;
        g.fillRect(0, 0, w, h);
        drawSleeveFolds(g, w, h, '135, 140, 148', '255, 255, 255', 5);
        g.fillStyle = '#eceef0';
        g.fillRect(0, h - 28, w, 28);
        g.strokeStyle = 'rgba(155, 160, 168, 0.42)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(0, h - 28);
        g.lineTo(w, h - 28);
        g.stroke();
      }),
      'inner-sleeve'
    );
    pants = buildPantTextures(
      {
        edge: '#161d2f',
        mid: '#1f2840',
        center: '#283452',
        washInner: 'rgba(84, 102, 146, 0.36)',
        washMid: 'rgba(54, 68, 104, 0.22)',
        hemBg: '#192034',
        pocketBg: '#232e49',
        stitch: 'rgba(236, 240, 248, 0.82)',
        foldDark: 'rgba(10, 14, 24, 0.34)',
        foldLight: 'rgba(148, 164, 200, 0.16)',
        whisker: 'rgba(128, 144, 182, 0.2)',
        buttonFill: '#b8bfc8',
        buttonStroke: '#4c5460',
        washStrength: 0.45,
        kneeSeam: 'none',
        contrastOutseam: true,
      },
      { extraWideFolds: true }
    );
    shoeUpper = track(makePlainShoeTex('#c88e36', '#5e3e20', { grainAlpha: 0.06, seed: 109 }), 'shoe-upper');
    shoeToe = track(makePlainShoeTex('#be842e', '#5e3e20', { grainAlpha: 0.06, seed: 110 }), 'shoe-toe');
  } else if (outfitId === 'pink_sweater_baggy_denim') {
    topBump = makeKnitBump();
    const pinkBase = '#e8b3c3';
    const drawPinkKnit = (g: CanvasRenderingContext2D, w: number, h: number, isFront: boolean) => {
      g.fillStyle = pinkBase;
      g.fillRect(0, 0, w, h);
      // Fine vertical knit stitch columns
      for (let x = 0; x < w; x += 5) {
        g.fillStyle = x % 10 === 0 ? 'rgba(255, 246, 250, 0.14)' : 'rgba(166, 98, 120, 0.11)';
        g.fillRect(x, 0, 2, h);
      }
      drawSoftDrapeShading(g, w, h, { darkRgba: '148, 86, 106', lightRgba: '255, 242, 246', isFront });
    };
    redrawFrontFn = (g, w, h, skinHex) => {
      drawPinkKnit(g, w, h, true);
      drawCrewNeckCutout(g, 256, skinHex, {
        outerColor: '#df9fb3',
        outerHalfW: 88,
        outerDepth: 84,
        skinHalfW: 52,
        skinDepth: 48,
        ribColor: 'rgba(162, 92, 114, 0.42)',
      });
      drawKnittedPinkOval(g, 256, 212, pinkBase);
      drawRibbedBand(g, 0, h - 76, w, 76, '#e0a2b6', 'rgba(154, 86, 108, 0.34)', 'rgba(255, 244, 248, 0.24)', 6);
    };
    shirtFront = track(kit.canvasTex(512, 512, (g, w, h) => redrawFrontFn!(g, w, h, currentSkinHex)), 'shirt-front');
    shirtBack = track(
      kit.canvasTex(512, 512, (g, w, h) => {
        drawPinkKnit(g, w, h, false);
        drawRibbedBand(g, 0, h - 76, w, 76, '#e0a2b6', 'rgba(154, 86, 108, 0.34)', 'rgba(255, 244, 248, 0.24)', 6);
      }),
      'shirt-back'
    );
    shirtSide = track(
      kit.canvasTex(256, 512, (g, w, h) => {
        drawPinkKnit(g, w, h, false);
        drawRibbedBand(g, 0, h - 76, w, 76, '#e0a2b6', 'rgba(154, 86, 108, 0.34)', 'rgba(255, 244, 248, 0.24)', 6);
      }),
      'shirt-side'
    );
    shirtTop = track(
      kit.canvasTex(256, 128, (g, w, h) => {
        g.fillStyle = '#e5aec0';
        g.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 5) {
          g.fillStyle = x % 10 === 0 ? 'rgba(255,246,250,0.12)' : 'rgba(166,98,120,0.1)';
          g.fillRect(x, 0, 2, h);
        }
      }),
      'shirt-top'
    );
    sleevePlain = track(
      kit.canvasTex(256, 512, (g, w, h) => {
        drawPinkKnit(g, w, h, false);
        drawSleeveFolds(g, w, h, '148, 86, 106', '255, 244, 248', 5);
        drawRibbedBand(g, 0, h - 74, w, 74, '#e0a2b6', 'rgba(154, 86, 108, 0.36)', 'rgba(255, 244, 248, 0.24)', 6);
      }),
      'sleeve'
    );
    sleeveTop = shirtTop;
    pants = buildPantTextures(
      {
        edge: '#202226',
        mid: '#2d3035',
        center: '#3b3e44',
        washInner: 'rgba(118, 122, 128, 0.56)',
        washMid: 'rgba(78, 82, 88, 0.34)',
        hemBg: '#23252a',
        pocketBg: '#32353b',
        stitch: 'rgba(164, 168, 176, 0.36)',
        foldDark: 'rgba(10, 11, 14, 0.34)',
        foldLight: 'rgba(156, 160, 168, 0.16)',
        whisker: 'rgba(128, 132, 138, 0.22)',
        buttonFill: '#8b9098',
        buttonStroke: '#383c42',
        washStrength: 0.78,
        washY: 0.38,
        kneeSeam: 'straight',
      },
      { extraWideFolds: true, pleats: true }
    );
    shoeUpper = track(makePlainShoeTex('#f2f3f5', '#c8ccd2', { overlay: '#c8ccd2', grainAlpha: 0.02, seed: 201 }), 'shoe-upper');
    shoeToe = track(makePlainShoeTex('#e8eaee', '#c2c6cc', { grainAlpha: 0.02, seed: 202 }), 'shoe-toe');
  } else if (outfitId === 'navy_hoodie_soft_wide_pants') {
    topBump = innerBump;
    const navyBase = '#1b2438';
    const drawNavyFleece = (g: CanvasRenderingContext2D, w: number, h: number, isFront: boolean) => {
      g.fillStyle = navyBase;
      g.fillRect(0, 0, w, h);
      drawCottonGrain(g, w, h, isFront ? 301 : 302, 0.026);
      drawSoftDrapeShading(g, w, h, { darkRgba: '8, 12, 22', lightRgba: '124, 146, 196', isFront });
    };
    redrawFrontFn = (g, w, h, skinHex) => {
      drawNavyFleece(g, w, h, true);
      drawPulloverHoodNeck(g, 256, skinHex, '#202b44', '#101624', 'rgba(120, 144, 194, 0.25)');
      drawNavySmallYellowLogo(g, 256, 102);
      drawKangarooPocket(g, '#1e2840', 'rgba(8, 12, 22, 0.5)', 'rgba(98, 120, 166, 0.42)', 308, 452);
      drawRibbedBand(g, 0, h - 58, w, 58, '#161e30', 'rgba(6, 10, 18, 0.42)', 'rgba(116, 138, 186, 0.14)', 6);
    };
    shirtFront = track(kit.canvasTex(512, 512, (g, w, h) => redrawFrontFn!(g, w, h, currentSkinHex)), 'shirt-front');
    shirtBack = track(
      kit.canvasTex(512, 512, (g, w, h) => {
        drawNavyFleece(g, w, h, false);
        drawRibbedBand(g, 0, h - 58, w, 58, '#161e30', 'rgba(6, 10, 18, 0.42)', 'rgba(116, 138, 186, 0.14)', 6);
      }),
      'shirt-back'
    );
    shirtSide = track(
      kit.canvasTex(256, 512, (g, w, h) => {
        drawNavyFleece(g, w, h, false);
        drawRibbedBand(g, 0, h - 58, w, 58, '#161e30', 'rgba(6, 10, 18, 0.42)', 'rgba(116, 138, 186, 0.14)', 6);
      }),
      'shirt-side'
    );
    shirtTop = track(
      kit.canvasTex(256, 128, (g, w, h) => {
        g.fillStyle = '#1e2840';
        g.fillRect(0, 0, w, h);
        drawCottonGrain(g, w, h, 303, 0.02);
      }),
      'shirt-top'
    );
    hoodTex = track(
      kit.canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#192236';
        g.fillRect(0, 0, w, h);
        drawSoftDrapeShading(g, w, h, { darkRgba: '7, 10, 18', lightRgba: '122, 146, 196' });
        g.strokeStyle = 'rgba(104, 126, 174, 0.24)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(w * 0.5, 0);
        g.lineTo(w * 0.5, h);
        g.stroke();
      }),
      'hood'
    );
    const drawNavySleeve = (g: CanvasRenderingContext2D, w: number, h: number, withYellowTab: boolean) => {
      drawNavyFleece(g, w, h, false);
      drawSleeveFolds(g, w, h, '8, 12, 22', '120, 144, 192', 5);
      if (withYellowTab) {
        // Small woven yellow brand tab on lower outer right sleeve
        g.fillStyle = '#eab826';
        g.fillRect(w * 0.5 - 9, h * 0.62, 18, 38);
        g.strokeStyle = '#9a7410';
        g.lineWidth = 1.6;
        g.strokeRect(w * 0.5 - 9, h * 0.62, 18, 38);
      }
      drawRibbedBand(g, 0, h - 62, w, 62, '#161e30', 'rgba(6, 10, 18, 0.44)', 'rgba(116, 138, 186, 0.14)', 6);
    };
    sleevePlain = track(kit.canvasTex(256, 512, (g, w, h) => drawNavySleeve(g, w, h, false)), 'sleeve');
    sleeveOuterRight = track(kit.canvasTex(256, 512, (g, w, h) => drawNavySleeve(g, w, h, true)), 'sleeve-r');
    sleeveTop = shirtTop;
    pants = buildPantTextures(
      {
        edge: '#969f8a',
        mid: '#aeb6a2',
        center: '#c1c8b4',
        washInner: 'rgba(232, 236, 222, 0.36)',
        washMid: 'rgba(206, 212, 196, 0.22)',
        hemBg: '#a4ac98',
        pocketBg: '#b3bba7',
        stitch: 'rgba(112, 120, 102, 0.48)',
        foldDark: 'rgba(72, 78, 64, 0.24)',
        foldLight: 'rgba(244, 246, 238, 0.28)',
        whisker: 'rgba(128, 136, 118, 0.2)',
        buttonFill: '#c9ccb8',
        buttonStroke: '#6f7766',
        twillAlpha: 0.025,
        washStrength: 0.45,
        kneeSeam: 'none',
      },
      { pocketWave: true, extraWideFolds: true }
    );
    shoeUpper = track(makePlainShoeTex('#ede9dc', '#cfc7b0', { grainAlpha: 0.02, seed: 305 }), 'shoe-upper');
    shoeSide = track(makePlainShoeTex('#ede9dc', '#cfc7b0', { stripes: '#1f2636', grainAlpha: 0.02, seed: 306 }), 'shoe-side');
    shoeToe = track(
      kit.canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#e4decb';
        g.fillRect(0, 0, w, h);
        // Subtle shell-toe ridge lines
        g.strokeStyle = 'rgba(148, 140, 118, 0.36)';
        g.lineWidth = 4;
        for (const sx of [64, 128, 192]) {
          g.beginPath();
          g.moveTo(sx, 20);
          g.lineTo(sx, h - 24);
          g.stroke();
        }
      }),
      'shoe-toe'
    );
  } else if (outfitId === 'yellow_blue_raglan_88') {
    topBump = innerBump;
    const yellowBase = '#f0d47a';
    const blueBase = '#597eb0';
    const drawRaglanBody = (g: CanvasRenderingContext2D, w: number, h: number, isFront: boolean) => {
      g.fillStyle = yellowBase;
      g.fillRect(0, 0, w, h);
      drawCottonGrain(g, w, h, isFront ? 401 : 402, 0.028);

      // Diagonal dusty-blue raglan shoulder panels
      const topSpan = isFront ? 132 : 124;
      const dropH = isFront ? 174 : 158;
      g.fillStyle = blueBase;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(topSpan, 0);
      g.quadraticCurveTo(topSpan * 0.44, dropH * 0.56, 0, dropH);
      g.closePath();
      g.fill();

      g.beginPath();
      g.moveTo(w, 0);
      g.lineTo(w - topSpan, 0);
      g.quadraticCurveTo(w - topSpan * 0.44, dropH * 0.56, w, dropH);
      g.closePath();
      g.fill();

      // Raglan seam coverstitch
      g.strokeStyle = 'rgba(42, 62, 92, 0.48)';
      g.lineWidth = 3;
      g.setLineDash([6, 4]);
      g.beginPath();
      g.moveTo(topSpan - 2, 0);
      g.quadraticCurveTo(topSpan * 0.44 - 2, dropH * 0.56, 0, dropH - 2);
      g.moveTo(w - topSpan + 2, 0);
      g.quadraticCurveTo(w - topSpan * 0.44 + 2, dropH * 0.56, w, dropH - 2);
      g.stroke();
      g.setLineDash([]);

      drawSoftDrapeShading(g, w, h, { darkRgba: '126, 102, 42', lightRgba: '255, 250, 224', isFront });
    };
    redrawFrontFn = (g, w, h, skinHex) => {
      drawRaglanBody(g, w, h, true);
      drawCrewNeckCutout(g, 256, skinHex, {
        outerColor: '#4e72a4',
        outerHalfW: 86,
        outerDepth: 72,
        skinHalfW: 58,
        skinDepth: 50,
        ribColor: 'rgba(34, 54, 82, 0.35)',
      });
      // Large vintage plump "88" in dusty cobalt-blue
      drawVintageEight(g, 190, 260, '#4c70a4');
      drawVintageEight(g, 322, 260, '#4c70a4');
      // Subtle distressed vintage screen-print speckling inside "88"
      const rand = seededRand(8804);
      for (let i = 0; i < 420; i++) {
        const px = 128 + rand() * 256;
        const py = 160 + rand() * 204;
        g.fillStyle = rand() > 0.35 ? 'rgba(240, 212, 122, 0.55)' : 'rgba(248, 232, 174, 0.42)';
        g.fillRect(px, py, 2 + rand() * 2.5, 1.5 + rand() * 2);
      }
      // Subtle stitched tee hem
      g.strokeStyle = 'rgba(138, 114, 48, 0.35)';
      g.lineWidth = 2;
      g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(0, h - 18);
      g.lineTo(w, h - 18);
      g.stroke();
      g.setLineDash([]);
    };
    shirtFront = track(kit.canvasTex(512, 512, (g, w, h) => redrawFrontFn!(g, w, h, currentSkinHex)), 'shirt-front');
    shirtBack = track(kit.canvasTex(512, 512, (g, w, h) => drawRaglanBody(g, w, h, false)), 'shirt-back');
    shirtSide = track(
      kit.canvasTex(256, 512, (g, w, h) => {
        g.fillStyle = yellowBase;
        g.fillRect(0, 0, w, h);
        g.fillStyle = blueBase;
        g.fillRect(0, 0, w, 148);
        drawCottonGrain(g, w, h, 403, 0.025);
        drawSoftDrapeShading(g, w, h, { darkRgba: '110, 90, 42', lightRgba: '255, 250, 224' });
      }),
      'shirt-side'
    );
    shirtTop = track(
      kit.canvasTex(256, 128, (g, w, h) => {
        g.fillStyle = blueBase;
        g.fillRect(0, 0, w, h);
        g.fillStyle = yellowBase;
        g.fillRect(w * 0.28, 0, w * 0.44, h);
      }),
      'shirt-top'
    );
    sleevePlain = track(
      kit.canvasTex(256, 512, (g, w, h) => {
        g.fillStyle = blueBase;
        g.fillRect(0, 0, w, h);
        drawCottonGrain(g, w, h, 404, 0.026);
        drawSleeveFolds(g, w, h, '34, 52, 80', '166, 194, 232', 5);
        g.fillStyle = '#4f73a5';
        g.fillRect(0, h - 26, w, 26);
        g.strokeStyle = 'rgba(34, 52, 80, 0.4)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(0, h - 26);
        g.lineTo(w, h - 26);
        g.stroke();
      }),
      'sleeve'
    );
    sleeveTop = track(
      kit.canvasTex(128, 128, (g, w, h) => {
        g.fillStyle = blueBase;
        g.fillRect(0, 0, w, h);
      }),
      'sleeve-top'
    );
    pants = buildPantTextures(
      {
        edge: '#34373b',
        mid: '#4a4e53',
        center: '#61656b',
        washInner: 'rgba(154, 158, 164, 0.62)',
        washMid: 'rgba(112, 116, 122, 0.36)',
        hemBg: '#3d4045',
        pocketBg: '#50545a',
        stitch: 'rgba(182, 186, 192, 0.38)',
        foldDark: 'rgba(20, 22, 25, 0.32)',
        foldLight: 'rgba(186, 190, 196, 0.2)',
        whisker: 'rgba(156, 160, 166, 0.24)',
        buttonFill: '#9fa4ac',
        buttonStroke: '#464a50',
        washStrength: 0.78,
        washY: 0.42,
        kneeSeam: 'none',
      },
      { extraWideFolds: true, yokeStitch: true, carpenterSides: true }
    );
    shoeUpper = track(makePlainShoeTex('#ebe6da', '#b99d74', { grainAlpha: 0.03, seed: 409 }), 'shoe-upper');
    shoeToe = track(
      kit.canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#e6e0d2';
        g.fillRect(0, 0, w, h);
        drawCottonGrain(g, w, h, 410, 0.03);
        g.strokeStyle = '#c2b9a6';
        g.lineWidth = 4;
        g.setLineDash([7, 4]);
        g.beginPath();
        g.arc(128, 168, 84, Math.PI * 1.12, Math.PI * 1.88);
        g.stroke();
        g.setLineDash([]);
      }),
      'shoe-toe'
    );
  } else if (outfitId === 'peanuts_varsity_casual') {
    topBump = innerBump;
    const creamBase = '#f2edd9';
    const mustardBase = '#c98324';
    const drawCreamBody = (g: CanvasRenderingContext2D, w: number, h: number, isFront: boolean) => {
      g.fillStyle = creamBase;
      g.fillRect(0, 0, w, h);
      drawCottonGrain(g, w, h, isFront ? 501 : 502, 0.022);
      drawSoftDrapeShading(g, w, h, { darkRgba: '138, 126, 94', lightRgba: '255, 253, 244', isFront });
      drawVarsityRibTrim(g, w, h - 68, 68);
    };
    redrawFrontFn = (g, w, h, skinHex) => {
      drawCreamBody(g, w, h, true);

      // Varsity striped V-neck border (forest green / mustard / forest green)
      const fillV = (hw: number, depth: number, color: string) => {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(256 - hw, 0);
        g.lineTo(256 + hw, 0);
        g.lineTo(256, depth);
        g.closePath();
        g.fill();
      };
      fillV(96, 134, '#1b4733');
      fillV(82, 114, '#cf8b27');
      fillV(72, 100, '#1b4733');

      // Inner pale blue-and-white vertical pinstriped shirt peeking in V-neck
      g.save();
      g.beginPath();
      g.moveTo(256 - 62, 0);
      g.lineTo(256 + 62, 0);
      g.lineTo(256, 86);
      g.closePath();
      g.clip();
      g.fillStyle = '#e5edf7';
      g.fillRect(190, 0, 132, 90);
      g.fillStyle = '#8fa8cb';
      for (let sx = 192; sx < 324; sx += 7) {
        g.fillRect(sx, 0, 2, 90);
      }
      g.strokeStyle = 'rgba(72, 94, 124, 0.42)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(256, 40);
      g.lineTo(256, 90);
      g.stroke();
      g.restore();

      // Throat skin synced to active character
      fillV(36, 48, skinHex);

      // Pointed pale-blue-and-white pinstriped inner shirt collar lapels fanning over the upper V-neck
      for (const s of [-1, 1] as const) {
        g.save();
        g.beginPath();
        g.moveTo(256 + 44 * s, 0);
        g.lineTo(256 + 104 * s, 0);
        g.lineTo(256 + 128 * s, 50);
        g.lineTo(256 + 64 * s, 58);
        g.closePath();
        g.save();
        g.clip();
        g.fillStyle = '#e7eff9';
        g.fillRect(110, 0, 292, 70);
        g.fillStyle = '#8aa5ca';
        for (let sx = 112; sx < 402; sx += 7) {
          g.fillRect(sx, 0, 2.2, 70);
        }
        g.restore();
        g.strokeStyle = 'rgba(72, 96, 128, 0.52)';
        g.lineWidth = 2.6;
        g.stroke();
        g.restore();
      }

      // Arched PEANUTS + Snoopy + 19 / 50
      drawPeanutsSnoopyGraphic(g, 256, 274);
    };
    shirtFront = track(kit.canvasTex(512, 512, (g, w, h) => redrawFrontFn!(g, w, h, currentSkinHex)), 'shirt-front');
    shirtBack = track(kit.canvasTex(512, 512, (g, w, h) => drawCreamBody(g, w, h, false)), 'shirt-back');
    shirtSide = track(kit.canvasTex(256, 512, (g, w, h) => drawCreamBody(g, w, h, false)), 'shirt-side');
    shirtTop = track(
      kit.canvasTex(256, 128, (g, w, h) => {
        g.fillStyle = creamBase;
        g.fillRect(0, 0, w, h);
      }),
      'shirt-top'
    );
    // Color-block sleeve: cream upper shoulder cap -> mustard lower sleeve -> varsity striped cuff
    sleevePlain = track(
      kit.canvasTex(256, 512, (g, w, h) => {
        g.fillStyle = creamBase;
        g.fillRect(0, 0, w, 138);
        g.fillStyle = mustardBase;
        g.fillRect(0, 138, w, h - 138);
        // Clean color-block seam stitch
        g.strokeStyle = 'rgba(116, 72, 16, 0.42)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(0, 138);
        g.lineTo(w, 138);
        g.stroke();
        drawCottonGrain(g, w, h, 504, 0.024);
        drawSleeveFolds(g, w, h, '106, 68, 18', '255, 240, 204', 5);
        drawVarsityRibTrim(g, w, h - 68, 68);
      }),
      'sleeve'
    );
    sleeveTop = shirtTop;
    // Pale blue pinstriped collar texture for the 3D pointed inner shirt flaps
    collarTex = track(
      kit.canvasTex(256, 128, (g, w, h) => {
        g.fillStyle = '#e5edf7';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#8fa8cb';
        for (let sx = 0; sx < w; sx += 8) {
          g.fillRect(sx, 0, 2.4, h);
        }
        g.strokeStyle = 'rgba(112, 136, 168, 0.45)';
        g.lineWidth = 2.5;
        g.strokeRect(4, 4, w - 8, h - 8);
      }),
      'collar'
    );
    pants = buildPantTextures(
      {
        edge: '#586e7b',
        mid: '#718996',
        center: '#89a1ad',
        washInner: 'rgba(186, 202, 208, 0.6)',
        washMid: 'rgba(150, 170, 178, 0.36)',
        hemBg: '#627986',
        pocketBg: '#7a929e',
        stitch: 'rgba(196, 184, 158, 0.56)',
        foldDark: 'rgba(42, 56, 66, 0.28)',
        foldLight: 'rgba(218, 228, 232, 0.24)',
        whisker: 'rgba(196, 208, 212, 0.34)',
        buttonFill: '#b8b2a2',
        buttonStroke: '#586268',
        washStrength: 0.72,
        washY: 0.4,
        kneeSeam: 'none',
      },
      { extraWideFolds: true }
    );
    shoeUpper = track(makePlainShoeTex('#18191c', '#2a2c32', { grainAlpha: 0.015, seed: 509 }), 'shoe-upper');
    shoeToe = track(makePlainShoeTex('#141518', '#2a2c32', { grainAlpha: 0.015, seed: 510 }), 'shoe-toe');
  } else {
    // black_flame_hoodie — matte jet-black fleece + PURE WHITE line-art outline flames (NO red/yellow!)
    topBump = innerBump;
    const blackBase = '#141416';
    const drawBlackFleece = (g: CanvasRenderingContext2D, w: number, h: number, isFront: boolean) => {
      g.fillStyle = blackBase;
      g.fillRect(0, 0, w, h);
      drawCottonGrain(g, w, h, isFront ? 601 : 602, 0.02);
      drawSoftDrapeShading(g, w, h, { darkRgba: '4, 4, 5', lightRgba: '128, 130, 136', isFront });
    };
    redrawFrontFn = (g, w, h, skinHex) => {
      drawBlackFleece(g, w, h, true);
      drawPulloverHoodNeck(g, 256, skinHex, '#18181b', '#0a0a0c', 'rgba(130, 132, 138, 0.22)', '#f0f0f2');
      // Subtle kangaroo pouch outline (kept understated behind white flame line-art)
      drawKangarooPocket(g, '#161619', 'rgba(4, 4, 5, 0.45)', 'rgba(84, 86, 92, 0.26)', 320, 456);
      drawWhiteOutlineFlames(g, w, 464, 246, 610, false);
      drawRibbedBand(g, 0, h - 54, w, 54, '#111113', 'rgba(0, 0, 0, 0.5)', 'rgba(116, 118, 124, 0.14)', 6);
    };
    shirtFront = track(kit.canvasTex(512, 512, (g, w, h) => redrawFrontFn!(g, w, h, currentSkinHex)), 'shirt-front');
    shirtBack = track(
      kit.canvasTex(512, 512, (g, w, h) => {
        drawBlackFleece(g, w, h, false);
        drawWhiteOutlineFlames(g, w, 464, 224, 611, false);
        drawRibbedBand(g, 0, h - 54, w, 54, '#111113', 'rgba(0, 0, 0, 0.5)', 'rgba(116, 118, 124, 0.14)', 6);
      }),
      'shirt-back'
    );
    shirtSide = track(
      kit.canvasTex(256, 512, (g, w, h) => {
        drawBlackFleece(g, w, h, false);
        drawWhiteOutlineFlames(g, w, 464, 210, 612, true);
        drawRibbedBand(g, 0, h - 54, w, 54, '#111113', 'rgba(0, 0, 0, 0.5)', 'rgba(116, 118, 124, 0.14)', 6);
      }),
      'shirt-side'
    );
    shirtTop = track(
      kit.canvasTex(256, 128, (g, w, h) => {
        g.fillStyle = '#161618';
        g.fillRect(0, 0, w, h);
      }),
      'shirt-top'
    );
    hoodTex = track(
      kit.canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#151518';
        g.fillRect(0, 0, w, h);
        drawSoftDrapeShading(g, w, h, { darkRgba: '4, 4, 5', lightRgba: '124, 126, 132' });
      }),
      'hood'
    );
    sleevePlain = track(
      kit.canvasTex(256, 512, (g, w, h) => {
        drawBlackFleece(g, w, h, false);
        drawSleeveFolds(g, w, h, '4, 4, 5', '120, 122, 128', 4);
        drawWhiteOutlineFlames(g, w, 456, 240, 615, true);
        drawRibbedBand(g, 0, h - 58, w, 58, '#111113', 'rgba(0, 0, 0, 0.5)', 'rgba(116, 118, 124, 0.14)', 6);
      }),
      'sleeve'
    );
    sleeveTop = shirtTop;
    pants = buildPantTextures(
      {
        edge: '#111214',
        mid: '#1f2024',
        center: '#303237',
        washInner: 'rgba(156, 158, 162, 0.78)',
        washMid: 'rgba(98, 100, 104, 0.48)',
        hemBg: '#17181b',
        pocketBg: '#232428',
        stitch: 'rgba(148, 150, 156, 0.34)',
        foldDark: 'rgba(6, 6, 8, 0.38)',
        foldLight: 'rgba(176, 178, 182, 0.2)',
        whisker: 'rgba(154, 156, 160, 0.32)',
        buttonFill: '#7a7e84',
        buttonStroke: '#282a2e',
        washStrength: 0.92,
        washY: 0.44,
        verticalWash: true,
        kneeSeam: 'none',
      },
      { extraWideFolds: false }
    );
    shoeUpper = track(makePlainShoeTex('#f5f6f8', '#d6d9de', { grainAlpha: 0.012, seed: 620 }), 'shoe-upper');
    shoeToe = track(
      kit.canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#f4f5f7';
        g.fillRect(0, 0, w, h);
        // Subtle crisp white AF1-style toe perforations
        g.fillStyle = 'rgba(170, 174, 182, 0.45)';
        for (const row of [118, 146]) {
          for (const dx of [-46, -23, 0, 23, 46]) {
            g.beginPath();
            g.arc(128 + dx, row, 3, 0, Math.PI * 2);
            g.fill();
          }
        }
      }),
      'shoe-toe'
    );
  }

  return {
    outfitId,
    topBump,
    innerBump,
    bottomBump,
    shirtFront,
    shirtBack,
    shirtSide,
    shirtTop,
    sleevePlain,
    sleeveOuterLeft,
    sleeveOuterRight,
    sleeveTop,
    innerSleeve,
    collarTex,
    hoodTex,
    ...pants,
    shoeUpper,
    shoeSide,
    shoeToe,
    setSkinColor: (hex: string) => {
      const safeHex =
        typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : '#ecc0a3';
      if (safeHex === currentSkinHex) return;
      currentSkinHex = safeHex;
      const canvas = shirtFront.image as HTMLCanvasElement | undefined;
      const ctx2d = canvas?.getContext?.('2d');
      if (ctx2d && canvas && redrawFrontFn) {
        redrawFrontFn(ctx2d, canvas.width, canvas.height, safeHex);
        shirtFront.needsUpdate = true;
      }
    },
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}

// -----------------------------------------------------------------------------
// 3D INTERNAL R15 GEOMETRY MOUNTING (MATCHING SMART AUTO OUTFIT FIT STANDARD)
// -----------------------------------------------------------------------------

interface ShoeStyleSpec {
  soleColor: number;
  weltColor: number;
  laceColor: number;
  upperRoughness: number;
  soleRoughness: number;
  soleHeightMult?: number;
  collarColor?: number;
  heelTabColor?: number;
}

const SHOE_SPECS: Record<StreetwearOutfitId, ShoeStyleSpec> = {
  black_ny_layered_streetwear: {
    soleColor: 0x3f2918,
    weltColor: 0x624224,
    laceColor: 0x926525,
    upperRoughness: 0.9,
    soleRoughness: 0.82,
    soleHeightMult: 1.08,
    collarColor: 0x5c3c1e,
  },
  pink_sweater_baggy_denim: {
    soleColor: 0xe6e8ec,
    weltColor: 0xc2c6cc,
    laceColor: 0xffffff,
    upperRoughness: 0.66,
    soleRoughness: 0.72,
    heelTabColor: 0xc0c4ca,
  },
  navy_hoodie_soft_wide_pants: {
    soleColor: 0xe2dcc8,
    weltColor: 0xcac2a8,
    laceColor: 0xf4f1e8,
    upperRoughness: 0.68,
    soleRoughness: 0.76,
    heelTabColor: 0x1f2636,
  },
  yellow_blue_raglan_88: {
    soleColor: 0xbba078,
    weltColor: 0x9d835e,
    laceColor: 0xf0ece0,
    upperRoughness: 0.84,
    soleRoughness: 0.78,
  },
  peanuts_varsity_casual: {
    soleColor: 0x101114,
    weltColor: 0x24262b,
    laceColor: 0x0b0c0e,
    upperRoughness: 0.46,
    soleRoughness: 0.68,
  },
  black_flame_hoodie: {
    soleColor: 0xf0f1f4,
    weltColor: 0xd2d5da,
    laceColor: 0xffffff,
    upperRoughness: 0.58,
    soleRoughness: 0.68,
    soleHeightMult: 1.06,
  },
};

const PANT_CAP_COLORS: Record<StreetwearOutfitId, number> = {
  black_ny_layered_streetwear: 0x171e30,
  pink_sweater_baggy_denim: 0x212328,
  navy_hoodie_soft_wide_pants: 0x9aa28e,
  yellow_blue_raglan_88: 0x383b40,
  peanuts_varsity_casual: 0x5b717e,
  black_flame_hoodie: 0x141518,
};

function attachPulloverHood(
  parent: THREE.Group,
  kit: ReturnType<typeof createStudioKit>,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  hoodTex: THREE.CanvasTexture | undefined,
  bumpTex: THREE.CanvasTexture,
  shirtW: number,
  shirtD: number,
  topY: number,
  outlineArg: number
) {
  const matOpts = {
    map: hoodTex,
    bumpMap: bumpTex,
    bumpScale: 0.008,
    roughness: 0.88,
    outline: outlineArg * 0.65,
  };

  // Soft low-profile back neck cowl (stays below head chin/jaw curve y <= topY + 0.014)
  const backCowl = kit.M(
    trackGeo(kit.RB(shirtW * 0.48, 0.068, 0.145, 0.032, 2)),
    0xffffff,
    matOpts
  );
  backCowl.position.set(0, topY - 0.018, -shirtD * 0.24);
  parent.add(backCowl);

  // Gently crossed left/right pullover hood collar wings framing neck base
  for (const s of [-1, 1] as const) {
    const wing = kit.M(
      trackGeo(kit.RB(shirtW * 0.21, 0.052, shirtD * 0.42, 0.022, 2)),
      0xffffff,
      matOpts
    );
    wing.position.set(shirtW * 0.145 * s, topY - 0.022, 0.012);
    wing.rotation.set(0.24, -0.32 * s, -0.18 * s);
    parent.add(wing);
  }

  // Relaxed folded hood resting flat on upper back (below head bottom, never clips chin/face)
  const hoodDrape = kit.M(
    trackGeo(kit.RB(shirtW * 0.56, 0.21, 0.088, 0.038, 3)),
    0xffffff,
    matOpts
  );
  hoodDrape.position.set(0, topY - 0.12, -shirtD * 0.5 - 0.028);
  hoodDrape.rotation.set(0.14, 0, 0);
  parent.add(hoodDrape);

  // Soft nested inner hood fold pleat for depth
  const hoodFold = kit.M(
    trackGeo(kit.RB(shirtW * 0.4, 0.12, 0.042, 0.018, 2)),
    0xffffff,
    {
      map: hoodTex,
      bumpMap: bumpTex,
      bumpScale: 0.007,
      roughness: 0.9,
    }
  );
  hoodFold.position.set(0, topY - 0.072, -shirtD * 0.5 - 0.056);
  hoodFold.rotation.set(0.22, 0, 0);
  parent.add(hoodFold);
}

export function mountStreetwearOutfitOnBones(
  kit: ReturnType<typeof createStudioKit>,
  tex: StreetwearOutfitTextureSet,
  opts: MountStreetwearOptions
): MountedClothingHandle {
  const { fitting, dims, bones, enableOutline, r15Skeleton, skinRoot } = opts;
  const outfitId = tex.outfitId;
  const safeProfile = sanitizeBodyProfile(opts.bodyProfile ?? DEFAULT_BODY_PROFILE);
  const bodySpec: BodyDimensionsSpec = BODY_PROFILE_SPECS[safeProfile];
  const mask = opts.partMask;
  const mountTop = mask ? Boolean(mask.top || mask.outerwear) : true;
  const mountBottom = mask ? Boolean(mask.bottom) : true;
  const mountFootwear = mask ? Boolean(mask.footwear) : true;
  const extraClear = Math.max(0, opts.clearanceBump ?? (mask?.outerwear && !mask?.top ? 0.022 : 0));
  const dimsEff: FlushFittingDims =
    extraClear > 0
      ? {
          ...dims,
          shirtW: dims.shirtW + extraClear * 2,
          shirtD: dims.shirtD + extraClear * 2,
          innerSleeveW: dims.innerSleeveW + extraClear * 1.4,
          innerSleeveD: dims.innerSleeveD + extraClear * 1.4,
          outerSleeveW: dims.outerSleeveW + extraClear * 1.6,
          outerSleeveD: dims.outerSleeveD + extraClear * 1.6,
          shirtTopLy: dims.shirtTopLy + extraClear * 0.35,
          armTopLy: dims.armTopLy + extraClear * 0.25,
          outerSleevePad: dims.outerSleevePad + extraClear * 0.5,
          innerSleevePad: dims.innerSleevePad + extraClear * 0.5,
        }
      : dims;

  const mountedNodes: Array<{ parent: THREE.Group; node: THREE.Object3D }> = [];
  const geometries: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    localMaterials.push(m);
    return m;
  };
  const attach = (parent: THREE.Group, node: THREE.Object3D) => {
    node.userData.exportRole = 'clothing';
    parent.add(node);
    mountedNodes.push({ parent, node });
  };
  const outlineArg = enableOutline ? 0.004 : 0;

  const dummyHand = new THREE.Group();
  const syncSkeletonGroups = {
    hips: bones.hips,
    torso: bones.torso,
    arms: bones.arms,
    elbows: bones.elbows,
    hands: bones.hands ?? ([dummyHand, dummyHand] as [THREE.Group, THREE.Group]),
    legs: bones.legs,
    knees: bones.knees,
    feet: bones.feet,
  };

  const topRough = outfitId === 'pink_sweater_baggy_denim' ? 0.9 : 0.86;
  const topBumpScale = outfitId === 'pink_sweater_baggy_denim' ? 0.015 : 0.009;
  const pantRough = outfitId === 'navy_hoodie_soft_wide_pants' ? 0.85 : 0.87;
  const pantBumpScale = outfitId === 'navy_hoodie_soft_wide_pants' ? 0.007 : 0.011;

  // ---------------------------------------------------------------------------
  // 1. FLUSH TORSO SHELL + NECKLINE / COLLAR / HOOD
  // ---------------------------------------------------------------------------
  if (mountTop) {
  const torsoGroup = new THREE.Group();
  torsoGroup.name = `OutfitTorso_${outfitId}`;

  const makeTopMat = (map: THREE.CanvasTexture) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map,
        bumpMap: tex.topBump,
        bumpScale: topBumpScale,
        roughness: topRough,
        metalness: 0.02,
      })
    );

  const mSide = makeTopMat(tex.shirtSide);
  const mTop = makeTopMat(tex.shirtTop);
  const mFront = makeTopMat(tex.shirtFront);
  const mBack = makeTopMat(tex.shirtBack);
  const shirtMats = [mSide, mSide, mTop, mSide, mFront, mBack];

  if (r15Skeleton && skinRoot) {
    const bHips = r15Skeleton.boneIndex.hips;
    const bTorso = r15Skeleton.boneIndex.torso;
    const torsoLocalYs = [
      dims.shirtBotLy,
      0.01,
      0.06,
      0.11,
      0.16,
      0.42,
      0.76,
      dims.shirtTopLy,
    ].filter((ly, i, arr) => i === 0 || ly > arr[i - 1] + 0.005);

    const torsoRings: LoftRingSpec[] = torsoLocalYs.map((ly) => {
      const wt = smoothstep(dimsEff.shirtBotLy + 0.01, 0.14, ly);
      return {
        y: bodySpec.hipsY + ly,
        cx: 0,
        cz: 0,
        w: dimsEff.shirtW,
        d: dimsEff.shirtD,
        r: dimsEff.shirtBevel,
        v: clamp((ly - dimsEff.shirtBotLy) / dimsEff.shirtH, 0, 1),
        weights: [
          { bone: bTorso, weight: wt },
          { bone: bHips, weight: 1 - wt },
        ],
      };
    });

    const torsoSkinnedGeo = trackGeo(
      buildContinuousLimbGeometry(torsoRings, {
        cornerHalfSegs: 2,
        topCapBevel: Math.min(dimsEff.shirtBevel * 0.55, 0.014),
        bottomCapBevel: 0.003,
      })
    );
    const torsoSkinned = new THREE.SkinnedMesh(torsoSkinnedGeo, shirtMats);
    torsoSkinned.name = `OutfitTorsoShell_${outfitId}`;
    torsoSkinned.castShadow = true;
    torsoSkinned.receiveShadow = true;
    torsoSkinned.frustumCulled = false;
    torsoSkinned.userData.kiboZone = 'primary';
    torsoSkinned.bind(r15Skeleton.skeleton, new THREE.Matrix4());
    if (outlineArg > 0) {
      attachSkinnedOutline(torsoSkinned, kit.olMat(outlineArg));
    }
    torsoSkinned.onBeforeRender = () => {
      r15Skeleton.syncFromGroups(syncSkeletonGroups);
    };
    attach(skinRoot, torsoSkinned);
  } else {
    const torsoShell = new THREE.Mesh(
      trackGeo(kit.RB(dimsEff.shirtW, dimsEff.shirtH, dimsEff.shirtD, dimsEff.shirtBevel, 3)),
      shirtMats
    );
    torsoShell.position.y = dimsEff.shirtCenterY;
    torsoShell.castShadow = true;
    torsoShell.receiveShadow = true;
    torsoShell.userData.kiboZone = 'primary';
    torsoGroup.add(torsoShell);
  }

  const topY = dims.shirtTopLy;
  if (outfitId === 'black_ny_layered_streetwear') {
    const innerRim = kit.M(
      trackGeo(new THREE.TorusGeometry(0.155, 0.022, 10, 22)),
      0xf2f3f5,
      { roughness: 0.85, bumpMap: tex.innerBump, bumpScale: 0.004 }
    );
    innerRim.rotation.x = Math.PI * 0.5;
    innerRim.scale.set(1.16, 0.88, 1);
    innerRim.position.set(0, topY - 0.012, 0.018);
    torsoGroup.add(innerRim);

    const outerRim = kit.M(
      trackGeo(new THREE.TorusGeometry(0.19, 0.02, 10, 22)),
      0x272424,
      { roughness: 0.86, bumpMap: tex.topBump, bumpScale: 0.005 }
    );
    outerRim.rotation.x = Math.PI * 0.5;
    outerRim.scale.set(1.16, 0.88, 1);
    outerRim.position.set(0, topY - 0.018, 0.018);
    torsoGroup.add(outerRim);
  } else if (outfitId === 'pink_sweater_baggy_denim') {
    const ribRim = kit.M(
      trackGeo(new THREE.TorusGeometry(0.175, 0.03, 12, 24)),
      0xe1a4b7,
      { roughness: 0.9, bumpMap: tex.topBump, bumpScale: 0.012, outline: outlineArg * 0.5 }
    );
    ribRim.rotation.x = Math.PI * 0.5;
    ribRim.scale.set(1.18, 0.9, 1);
    ribRim.position.set(0, topY - 0.012, 0.014);
    torsoGroup.add(ribRim);
  } else if (outfitId === 'yellow_blue_raglan_88') {
    const blueRim = kit.M(
      trackGeo(new THREE.TorusGeometry(0.17, 0.023, 10, 22)),
      0x5073a5,
      { roughness: 0.86, bumpMap: tex.topBump, bumpScale: 0.006 }
    );
    blueRim.rotation.x = Math.PI * 0.5;
    blueRim.scale.set(1.18, 0.9, 1);
    blueRim.position.set(0, topY - 0.014, 0.016);
    torsoGroup.add(blueRim);
  } else if (outfitId === 'navy_hoodie_soft_wide_pants' || outfitId === 'black_flame_hoodie') {
    attachPulloverHood(
      torsoGroup,
      kit,
      trackGeo,
      tex.hoodTex,
      tex.topBump,
      dims.shirtW,
      dims.shirtD,
      topY,
      outlineArg
    );
  } else if (outfitId === 'peanuts_varsity_casual') {
    const stand = kit.M(
      trackGeo(kit.RB(dims.shirtW * 0.44, 0.064, dims.shirtD * 0.54, 0.022, 2)),
      0xffffff,
      { map: tex.collarTex, roughness: 0.8, outline: outlineArg * 0.55 }
    );
    stand.position.set(0, topY - 0.024, -0.02);
    torsoGroup.add(stand);

    for (const s of [-1, 1] as const) {
      const flap = kit.M(
        trackGeo(kit.RB(dims.shirtW * 0.24, 0.024, 0.19, 0.008, 2)),
        0xffffff,
        { map: tex.collarTex, roughness: 0.8, outline: outlineArg * 0.55 }
      );
      flap.position.set(dims.shirtW * 0.175 * s, topY - 0.014, dims.shirtD * 0.27);
      flap.rotation.set(0.46, -0.34 * s, -0.36 * s);
      torsoGroup.add(flap);
    }
  }

  torsoGroup.userData.kiboZone = 'accent';
  attach(bones.torso, torsoGroup);

  // ---------------------------------------------------------------------------
  // 2. STRAIGHT FLUSH SLEEVES (1:1 LAYERED OR SINGLE CONTINUOUS LONG SLEEVE)
  // ---------------------------------------------------------------------------
  const isLayered = outfitId === 'black_ny_layered_streetwear';
  const makeSleeveMat = (map: THREE.CanvasTexture, bump: THREE.CanvasTexture, offset = false) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map,
        bumpMap: bump,
        bumpScale: offset ? topBumpScale : topBumpScale * 0.9,
        roughness: topRough,
        metalness: 0.02,
        ...(offset
          ? { polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 }
          : {}),
      })
    );

  const mSleevePlain = makeSleeveMat(tex.sleevePlain, tex.topBump, isLayered);
  const mSleeveLeft = tex.sleeveOuterLeft ? makeSleeveMat(tex.sleeveOuterLeft, tex.topBump, isLayered) : mSleevePlain;
  const mSleeveRight = tex.sleeveOuterRight ? makeSleeveMat(tex.sleeveOuterRight, tex.topBump, isLayered) : mSleevePlain;
  const mSleeveTop = makeSleeveMat(tex.sleeveTop, tex.topBump, isLayered);
  const mInnerSleeve = tex.innerSleeve
    ? trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: tex.innerSleeve,
          bumpMap: tex.innerBump,
          bumpScale: 0.006,
          roughness: 0.85,
          metalness: 0.02,
        })
      )
    : null;

  for (const idx of [0, 1] as const) {
    const s = idx === 0 ? 1 : -1;
    // idx=0 is +X (character's left arm, viewer's right); idx=1 is -X (character's right arm, viewer's left)
    const sleeveMats =
      idx === 0
        ? [mSleeveLeft, mSleevePlain, mSleeveTop, mSleevePlain, mSleevePlain, mSleevePlain]
        : [mSleevePlain, mSleeveRight, mSleeveTop, mSleevePlain, mSleevePlain, mSleevePlain];

    if (r15Skeleton && skinRoot) {
      const bUpper = idx === 0 ? r15Skeleton.boneIndex.leftUpperArm : r15Skeleton.boneIndex.rightUpperArm;
      const bLower = idx === 0 ? r15Skeleton.boneIndex.leftLowerArm : r15Skeleton.boneIndex.rightLowerArm;
      const bHand = idx === 0 ? r15Skeleton.boneIndex.leftHand : r15Skeleton.boneIndex.rightHand;
      const cx = bodySpec.armPivotX * s;

      const buildArmRing = (ly: number, w: number, d: number, r: number, v: number): LoftRingSpec => {
        const elbowT = smoothstep(-0.39, -0.63, ly);
        const wristT = smoothstep(-0.88, -1.01, ly);
        return {
          y: dims.shoulderY + ly,
          cx,
          cz: 0,
          w,
          d,
          r,
          v: clamp(v, 0, 1),
          weights: [
            { bone: bUpper, weight: 1 - elbowT },
            { bone: bLower, weight: Math.max(0, elbowT - wristT) },
            { bone: bHand, weight: wristT },
          ],
        };
      };

      if (isLayered && mInnerSleeve) {
        const outerTopLy = dimsEff.armTopLy + dimsEff.outerSleevePad * 0.5;
        const outerBotLy = dimsEff.sleeveMidLy;
        const outerSpan = Math.max(0.05, outerTopLy - outerBotLy);
        const innerTopLy = dimsEff.sleeveMidLy + 0.035;
        const innerBotLy = dimsEff.wristLy + 0.002;
        const innerSpan = Math.max(0.05, innerTopLy - innerBotLy);

        const outerYs = [
          outerTopLy,
          outerTopLy - outerSpan * 0.28,
          outerTopLy - outerSpan * 0.56,
          -0.36,
          -0.39,
          -0.43,
          outerBotLy,
        ]
          .sort((a, b) => b - a)
          .filter((ly, i, arr) => i === 0 || arr[i - 1] - ly > 0.004);
        const outerGeo = trackGeo(
          buildContinuousLimbGeometry(
            outerYs.map((ly) =>
              buildArmRing(ly, dimsEff.outerSleeveW, dimsEff.outerSleeveD, dimsEff.outerSleeveR, (ly - outerBotLy) / outerSpan)
            ),
            { cornerHalfSegs: 2, topCapBevel: Math.min(dimsEff.outerSleeveR * 0.55, 0.01), bottomCapBevel: 0 }
          )
        );
        const outerMesh = new THREE.SkinnedMesh(outerGeo, sleeveMats);
        outerMesh.name = `OutfitOuterSleeve_${outfitId}_${idx}`;
        outerMesh.castShadow = true;
        outerMesh.receiveShadow = true;
        outerMesh.frustumCulled = false;
        outerMesh.userData.kiboZone = 'primary';
        outerMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
        if (outlineArg > 0) attachSkinnedOutline(outerMesh, kit.olMat(outlineArg));
        outerMesh.onBeforeRender = () => r15Skeleton.syncFromGroups(syncSkeletonGroups);
        attach(skinRoot, outerMesh);

        const innerYs = [innerTopLy, dimsEff.sleeveMidLy, -0.51, -0.55, -0.59, -0.63, -0.78, -0.88, -0.915, innerBotLy]
          .sort((a, b) => b - a)
          .filter((ly, i, arr) => i === 0 || arr[i - 1] - ly > 0.004);
        const innerGeo = trackGeo(
          buildContinuousLimbGeometry(
            innerYs.map((ly) =>
              buildArmRing(ly, dimsEff.innerSleeveW, dimsEff.innerSleeveD, dimsEff.innerSleeveR, (ly - innerBotLy) / innerSpan)
            ),
            { cornerHalfSegs: 2, topCapBevel: 0, bottomCapBevel: 0.003 }
          )
        );
        const innerMesh = new THREE.SkinnedMesh(innerGeo, mInnerSleeve);
        innerMesh.name = `OutfitInnerSleeve_${outfitId}_${idx}`;
        innerMesh.castShadow = true;
        innerMesh.receiveShadow = true;
        innerMesh.frustumCulled = false;
        innerMesh.userData.kiboZone = 'accent';
        innerMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
        if (outlineArg > 0) attachSkinnedOutline(innerMesh, kit.olMat(outlineArg));
        innerMesh.onBeforeRender = () => r15Skeleton.syncFromGroups(syncSkeletonGroups);
        attach(skinRoot, innerMesh);
      } else {
        // Single unbroken straight flush long sleeve from shoulder to wrist
        const slTopLy = dimsEff.armTopLy + dimsEff.innerSleevePad * 0.5;
        const slBotLy = dimsEff.wristLy + 0.002;
        const slSpan = Math.max(0.05, slTopLy - slBotLy);
        const slYs = [
          slTopLy,
          slTopLy - slSpan * 0.16,
          slTopLy - slSpan * 0.34,
          -0.36,
          -0.39,
          -0.44,
          -0.51,
          -0.57,
          -0.63,
          -0.78,
          -0.88,
          -0.915,
          slBotLy,
        ]
          .sort((a, b) => b - a)
          .filter((ly, i, arr) => i === 0 || arr[i - 1] - ly > 0.004);

        const slGeo = trackGeo(
          buildContinuousLimbGeometry(
            slYs.map((ly) =>
              buildArmRing(ly, dimsEff.innerSleeveW, dimsEff.innerSleeveD, dimsEff.innerSleeveR, (ly - slBotLy) / slSpan)
            ),
            {
              cornerHalfSegs: 2,
              topCapBevel: Math.min(dimsEff.innerSleeveR * 0.55, 0.01),
              bottomCapBevel: 0.003,
            }
          )
        );
        const slMesh = new THREE.SkinnedMesh(slGeo, sleeveMats);
        slMesh.name = `OutfitSleeve_${outfitId}_${idx}`;
        slMesh.castShadow = true;
        slMesh.receiveShadow = true;
        slMesh.frustumCulled = false;
        slMesh.userData.kiboZone = 'primary';
        slMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
        if (outlineArg > 0) attachSkinnedOutline(slMesh, kit.olMat(outlineArg));
        slMesh.onBeforeRender = () => r15Skeleton.syncFromGroups(syncSkeletonGroups);
        attach(skinRoot, slMesh);
      }
    } else {
      // Non-skinned fallback
      const armGrp = new THREE.Group();
      const upperMesh = new THREE.Mesh(
        trackGeo(kit.RB(dimsEff.innerSleeveW, 0.52, dimsEff.innerSleeveD, dimsEff.innerSleeveR, 2)),
        sleeveMats
      );
      upperMesh.position.y = -0.25;
      armGrp.userData.kiboZone = 'primary';
      armGrp.add(upperMesh);
      attach(bones.arms[idx], armGrp);

      const foreGrp = new THREE.Group();
      const foreMesh = new THREE.Mesh(
        trackGeo(kit.RB(dimsEff.innerSleeveW, 0.44, dimsEff.innerSleeveD, dimsEff.innerSleeveR, 2)),
        isLayered && mInnerSleeve ? mInnerSleeve : sleeveMats
      );
      foreMesh.position.y = -0.2;
      foreGrp.userData.kiboZone = isLayered ? 'accent' : 'primary';
      foreGrp.add(foreMesh);
      attach(bones.elbows[idx], foreGrp);
    }
  }
  } // end if (mountTop)

  // ---------------------------------------------------------------------------
  // 3. FLUSH STRAIGHT PANTS / JEANS (PELVIS + CONTINUOUS SKINNED LEGS)
  // ---------------------------------------------------------------------------
  if (mountBottom) {
  const makePantMat = (map: THREE.CanvasTexture) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map,
        bumpMap: tex.bottomBump,
        bumpScale: pantBumpScale,
        roughness: pantRough,
        metalness: 0.02,
      })
    );

  const mPantCap = trackMat(
    new THREE.MeshStandardMaterial({ color: PANT_CAP_COLORS[outfitId], roughness: 0.92 })
  );
  const mWaistFront = makePantMat(tex.waistFront);
  const mWaistBack = makePantMat(tex.waistBack);
  const mWaistSide = makePantMat(tex.waistSide);

  const flushPelvisW = bodySpec.legPivotX * 2 + dims.legW - 0.003;
  const pelvisD = Math.min(dims.shirtD - 0.006, dims.legD - 0.002);
  const pelvisMesh = new THREE.Mesh(
    trackGeo(kit.RB(flushPelvisW, 0.22, pelvisD, Math.min(dims.denimR, 0.026), 2)),
    [mWaistSide, mWaistSide, mPantCap, mPantCap, mWaistFront, mWaistBack]
  );
  pelvisMesh.name = `OutfitPelvis_${outfitId}`;
  pelvisMesh.position.set(0, 0.02, 0);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  pelvisMesh.userData.kiboZone = 'secondary';
  attach(bones.hips, pelvisMesh);

  const mLegFrontL = makePantMat(tex.legFrontLeft);
  const mLegFrontR = tex.legFrontRight === tex.legFrontLeft ? mLegFrontL : makePantMat(tex.legFrontRight);
  const mLegSideL = makePantMat(tex.legSideLeft);
  const mLegSideR = tex.legSideRight === tex.legSideLeft ? mLegSideL : makePantMat(tex.legSideRight);
  const mLegBack = makePantMat(tex.legBack);
  const mLegSidePlain =
    tex.legSidePlain === tex.legSideLeft
      ? mLegSideL
      : makePantMat(tex.legSidePlain);

  for (const idx of [0, 1] as const) {
    const s = idx === 0 ? 1 : -1;
    const legMats =
      idx === 0
        ? [mLegSideL, mLegSidePlain, mPantCap, mPantCap, mLegFrontL, mLegBack]
        : [mLegSidePlain, mLegSideR, mPantCap, mPantCap, mLegFrontR, mLegBack];

    if (r15Skeleton && skinRoot) {
      const bUpperLeg = idx === 0 ? r15Skeleton.boneIndex.leftUpperLeg : r15Skeleton.boneIndex.rightUpperLeg;
      const bLowerLeg = idx === 0 ? r15Skeleton.boneIndex.leftLowerLeg : r15Skeleton.boneIndex.rightLowerLeg;
      const bFoot = idx === 0 ? r15Skeleton.boneIndex.leftFoot : r15Skeleton.boneIndex.rightFoot;
      const topLy = 0.06;
      const botLy = -1.015 - fitting.hemStack;
      const legSpan = topLy - botLy;

      const legRings: LoftRingSpec[] = [
        topLy, -0.06, -0.24, -0.44, -0.49, -0.53, -0.57, -0.61, -0.65, -0.7, -0.9, -0.96, botLy,
      ].map((ly) => {
        const hipBlend = smoothstep(-0.08, topLy, ly) * 0.4;
        const kneeT = smoothstep(-0.44, -0.7, ly);
        const ankleT = smoothstep(-0.96, -1.035, ly) * 0.35;
        return {
          y: bodySpec.hipsY + ly,
          cx: bodySpec.legPivotX * s,
          cz: 0,
          w: dims.legW,
          d: dims.legD,
          r: dims.denimR,
          v: clamp((ly - botLy) / legSpan, 0, 1),
          weights: [
            { bone: r15Skeleton.boneIndex.hips, weight: hipBlend },
            { bone: bUpperLeg, weight: Math.max(0, 1 - hipBlend - kneeT) },
            { bone: bLowerLeg, weight: Math.max(0, kneeT - ankleT) },
            { bone: bFoot, weight: ankleT },
          ],
        };
      });

      const legGeo = trackGeo(
        buildContinuousLimbGeometry(legRings, {
          cornerHalfSegs: 2,
          topCapBevel: 0.004,
          bottomCapBevel: 0.003,
        })
      );
      const legMesh = new THREE.SkinnedMesh(legGeo, legMats);
      legMesh.name = `OutfitLeg_${outfitId}_${idx}`;
      legMesh.castShadow = true;
      legMesh.receiveShadow = true;
      legMesh.frustumCulled = false;
      legMesh.userData.kiboZone = 'secondary';
      legMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
      if (outlineArg > 0) attachSkinnedOutline(legMesh, kit.olMat(outlineArg));
      legMesh.onBeforeRender = () => r15Skeleton.syncFromGroups(syncSkeletonGroups);
      attach(skinRoot, legMesh);
    } else {
      const thighMesh = new THREE.Mesh(
        trackGeo(kit.RB(dims.legW, 0.58, dims.legD, dims.denimR, 2)),
        legMats
      );
      thighMesh.position.y = -0.285;
      thighMesh.userData.kiboZone = 'secondary';
      attach(bones.legs[idx], thighMesh);

      const shinH = 0.46 + fitting.hemStack;
      const shinMesh = new THREE.Mesh(
        trackGeo(kit.RB(dims.legW, shinH, dims.legD, dims.denimR, 2)),
        legMats
      );
      shinMesh.position.y = -0.215 - fitting.hemStack * 0.5;
      shinMesh.userData.kiboZone = 'secondary';
      attach(bones.knees[idx], shinMesh);
    }
  }
  } // end if (mountBottom)

  // ---------------------------------------------------------------------------
  // 4. FOOTWEAR (GROUNDED FLUSH AT bodySpec.footSoleBottomY)
  // ---------------------------------------------------------------------------
  if (mountFootwear) {
  for (const idx of [0, 1] as const) {
    const shoeSpec = SHOE_SPECS[outfitId];
    const shoeGroup = new THREE.Group();
    shoeGroup.name = `OutfitShoe_${outfitId}_${idx}`;
    shoeGroup.userData.kiboSlot = 'footwear';

    const ds = bodySpec.defaultShoe;
    const sc = Math.max(0.96, fitting.shoeScale);
    const soleH = ds.soleH * sc * (shoeSpec.soleHeightMult ?? 1);
    const upperH = ds.upperH * sc * 1.06;
    const soleCenterY = bodySpec.footSoleBottomY + soleH * 0.5;
    const upperCenterY = soleCenterY + soleH * 0.5 + upperH * 0.44;
    // Slight forward toe offset so baggy jeans hems never completely hide the shoes from front view
    shoeGroup.position.set(0, 0, 0.032 * sc);

    const sole = kit.M(
      trackGeo(kit.RB(ds.soleW * sc, soleH, ds.soleD * sc, ds.soleR * sc, 2)),
      shoeSpec.soleColor,
      { roughness: shoeSpec.soleRoughness, metalness: 0.02, outline: outlineArg }
    );
    sole.position.set(0, soleCenterY, 0.016);
    shoeGroup.add(sole);

    const welt = kit.M(
      trackGeo(kit.RB(ds.soleW * 0.975 * sc, 0.016 * sc, ds.soleD * 0.975 * sc, 0.006 * sc, 2)),
      shoeSpec.weltColor,
      { roughness: 0.74 }
    );
    welt.position.set(0, soleCenterY + soleH * 0.48, 0.016);
    shoeGroup.add(welt);

    const mUpperMain = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex.shoeUpper,
        roughness: shoeSpec.upperRoughness,
        metalness: 0.03,
      })
    );
    const mUpperSide = tex.shoeSide
      ? trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: tex.shoeSide,
            roughness: shoeSpec.upperRoughness,
            metalness: 0.03,
          })
        )
      : mUpperMain;
    const upperMesh = new THREE.Mesh(
      trackGeo(kit.RB(ds.upperW * sc, upperH, ds.upperD * sc, ds.upperR * sc, 2)),
      [mUpperSide, mUpperSide, mUpperMain, mUpperMain, mUpperMain, mUpperMain]
    );
    upperMesh.position.set(0, upperCenterY, 0.01);
    upperMesh.castShadow = true;
    upperMesh.receiveShadow = true;
    shoeGroup.add(upperMesh);

    const toeMesh = kit.M(
      trackGeo(kit.RB(ds.upperW * 0.85 * sc, upperH * 0.74, ds.upperD * 0.5 * sc, ds.upperR * 0.96 * sc, 3)),
      0xffffff,
      { map: tex.shoeToe, roughness: shoeSpec.upperRoughness * 0.96, outline: outlineArg * 0.7 }
    );
    toeMesh.position.set(0, upperCenterY - 0.008 * sc, ds.upperD * 0.275 * sc);
    shoeGroup.add(toeMesh);

    if (shoeSpec.collarColor !== undefined) {
      const collar = kit.M(
        trackGeo(kit.RB(ds.upperW * 0.96 * sc, 0.028 * sc, ds.upperD * 0.62 * sc, 0.012 * sc, 2)),
        shoeSpec.collarColor,
        { roughness: 0.82 }
      );
      collar.position.set(0, upperCenterY + upperH * 0.46, -ds.upperD * 0.14 * sc);
      shoeGroup.add(collar);
    }

    if (shoeSpec.heelTabColor !== undefined) {
      const heelTab = kit.M(
        trackGeo(kit.RB(ds.upperW * 0.58 * sc, upperH * 0.5 * sc, 0.02 * sc, 0.008 * sc, 2)),
        shoeSpec.heelTabColor,
        { roughness: 0.72 }
      );
      heelTab.position.set(0, upperCenterY + upperH * 0.2, -ds.upperD * 0.48 * sc);
      shoeGroup.add(heelTab);
    }

    for (const lz of [ds.upperD * 0.12 * sc, ds.upperD * 0.22 * sc]) {
      const lace = kit.M(
        trackGeo(kit.RB(ds.upperW * 0.46 * sc, 0.014 * sc, 0.022 * sc, 0.006 * sc, 2)),
        shoeSpec.laceColor,
        { roughness: 0.66 }
      );
      lace.position.set(0, upperCenterY + upperH * 0.42, lz);
      shoeGroup.add(lace);
    }

    shoeGroup.userData.kiboZone = 'accent';
    attach(bones.feet[idx], shoeGroup);
  }
  } // end if (mountFootwear)

  return {
    nodes: mountedNodes.map((m) => m.node),
    dispose: () => {
      for (const { parent, node } of mountedNodes) {
        parent.remove(node);
      }
      geometries.forEach((g) => g.dispose());
      localMaterials.forEach((m) => m.dispose());
    },
  };
}
