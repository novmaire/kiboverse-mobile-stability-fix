import * as THREE from 'three';
import type { createStudioKit } from './engine';
import {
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
import type { ClothingPartMask, FlushFittingDims } from './streetwearOutfitCollection';

// =============================================================================
// KIBOVERSE P2.2.1 — Adult Male Clothing Collection (M01 – M13)
// All designs are original R15-native procedural garments matched to the
// P2.2.1 specification PDF and reference photos 01–13 (no third-party logos).
// =============================================================================

export type AdultMaleOutfitId =
  | 'male_m01'
  | 'male_m02'
  | 'male_m03'
  | 'male_m04'
  | 'male_m05'
  | 'male_m06'
  | 'male_m07'
  | 'male_m08'
  | 'male_m09'
  | 'male_m10'
  | 'male_m11'
  | 'male_m12'
  | 'male_m13';

export const ADULT_MALE_OUTFIT_IDS: readonly AdultMaleOutfitId[] = [
  'male_m01',
  'male_m02',
  'male_m03',
  'male_m04',
  'male_m05',
  'male_m06',
  'male_m07',
  'male_m08',
  'male_m09',
  'male_m10',
  'male_m11',
  'male_m12',
  'male_m13',
] as const;

export const ADULT_MALE_OUTFIT_ID_SET = new Set<string>(ADULT_MALE_OUTFIT_IDS);

export function isAdultMaleOutfitId(raw: unknown): raw is AdultMaleOutfitId {
  return typeof raw === 'string' && ADULT_MALE_OUTFIT_ID_SET.has(raw);
}

const BASE_ADULT_MALE_FITTING: OutfitFittingConfig = {
  shirtOversize: 1.0,
  shirtLength: 1.0,
  sleeveSpread: 1.0,
  jeansBaggy: 1.0,
  hemStack: 0.0,
  shoeScale: 1.0,
};

export const ADULT_MALE_CLOTHING_ITEMS: ClothingCollectionItem[] = [
  {
    id: 'male_m01',
    name: 'M01 · Black Tee / Wide Sweatpants',
    subtitle: 'Kaos Hitam Crew Neck & Sweatpants Abu Lebar',
    category: 'Adult Male Casual',
    description:
      'Kaos hitam matte lengan pendek longgar dengan kerah crew neck, sweatpants fleece abu muda sangat lebar berpinggang elastis dan lipatan vertikal, serta sneaker gelap aksen krem.',
    tags: ['Adult Male', 'P2.2.1', 'Casual', 'Streetwear', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.14, hemStack: 0.01 },
  },
  {
    id: 'male_m02',
    name: 'M02 · Beige Jacket / Shirt & Tie',
    subtitle: 'Jaket Beige, Kemeja Krem, Dasi Cokelat & Jeans Biru',
    category: 'Adult Male Smart Casual',
    description:
      'Jaket blouson beige bukaan depan dengan kerah lipat dan manset, kemeja krem berkancing terpisah, dasi cokelat bermotif titik geometris halus terpisah, jeans biru wide straight faded, serta sneaker krem netral.',
    tags: ['Adult Male', 'P2.2.1', 'Smart Casual', 'Layered', 'Tie', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.1, hemStack: 0.008 },
  },
  {
    id: 'male_m03',
    name: 'M03 · Cream Number 7 Knit',
    subtitle: 'Sweater Rajut Krem Angka 7 & Jeans Olive Abu',
    category: 'Adult Male Korean Style',
    description:
      'Sweater rajut krem bertekstur rib pada kerah, manset, dan hem dengan grafis angka 7 hitam besar asimetris di dada, jeans abu olive lebar washed berlipat lutut lembut, dan sneaker suede beige bersol gelap.',
    tags: ['Adult Male', 'P2.2.1', 'Korean Style', 'Knitwear', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.14, hemStack: 0.01 },
  },
  {
    id: 'male_m04',
    name: 'M04 · Dark Plaid Shirt',
    subtitle: 'Kemeja Kotak Cokelat Navy & Jeans Biru Muda',
    category: 'Adult Male Streetwear',
    description:
      'Kemeja flanel kotak-kotak halus warna cokelat tua dan navy dengan kerah lipat, kancing depan gelap, dan lengan panjang longgar, celana jeans biru muda wide leg faded, serta sneaker kanvas terang bersol gum.',
    tags: ['Adult Male', 'P2.2.1', 'Plaid', 'Streetwear', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.1, hemStack: 0.008 },
  },
  {
    id: 'male_m05',
    name: 'M05 · Grey Raglan Sweatshirt',
    subtitle: 'Sweatshirt Abu Panel Gelap & Jeans Biru Washed',
    category: 'Adult Male Sporty',
    description:
      'Sweatshirt crew neck abu muda dengan panel samping/ketiak hitam gelap, jahitan raglan diagonal, manset rib, jeans biru medium longgar dengan jahitan panel paha diagonal, dan sneaker putih bersol hitam.',
    tags: ['Adult Male', 'P2.2.1', 'Raglan', 'Sporty', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.09, hemStack: 0.008 },
  },
  {
    id: 'male_m06',
    name: 'M06 · Grey Hoodie',
    subtitle: 'Hoodie Fleece Abu & Jeans Washed Charcoal',
    category: 'Adult Male Streetwear',
    description:
      'Hoodie pullover fleece abu dengan tudung 3D di belakang kepala, tali serut berujung logam, saku kanguru, rib manset dan hem, jeans abu washed wide straight, serta sneaker retro putih abu hitam.',
    tags: ['Adult Male', 'P2.2.1', 'Hoodie', 'Streetwear', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.1, hemStack: 0.008 },
  },
  {
    id: 'male_m07',
    name: 'M07 · Red Spider Graphic Tee',
    subtitle: 'Kaos Hitam Grafis Laba-Laba Merah & Jeans Gelap',
    category: 'Adult Male Streetwear',
    description:
      'Kaos hitam arang washed lengan pendek longgar dengan grafis original laba-laba merah dan jaring tipis di dada, jeans gelap faded wide leg, serta sneaker putih rendah beraksen garis gelap dan sol gum.',
    tags: ['Adult Male', 'P2.2.1', 'Graphic Tee', 'Streetwear', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.12, hemStack: 0.008 },
  },
  {
    id: 'male_m08',
    name: 'M08 · Blue Layered Graphic Tee',
    subtitle: 'Kaos Biru Grafis, Inner Putih Panjang & Topi Biru',
    category: 'Adult Male Streetwear',
    description:
      'Kaos biru royal berlengan pendek dengan grafis skyline abstrak terang original, lapisan inner putih lengan panjang terpisah dengan kerah dan hem mengintip, jeans biru longgar washed, sneaker putih aksen biru, dan topi biru polos opsional.',
    tags: ['Adult Male', 'P2.2.1', 'Layered', 'Streetwear', 'Cap', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.12, hemStack: 0.01 },
  },
  {
    id: 'male_m09',
    name: 'M09 · Brown Suede Jacket',
    subtitle: 'Jaket Suede Cokelat, Inner Hitam & Jeans Fade Hangat',
    category: 'Adult Male Smart Casual',
    description:
      'Jaket blouson resleting bahan suede cokelat espresso dengan saku dada beresleting, kerah lipat, manset dan hem rib, inner kaos hitam terpisah, jeans gelap wide leg dengan fade vertikal hangat kecokelatan, serta sneaker krem netral.',
    tags: ['Adult Male', 'P2.2.1', 'Suede', 'Smart Casual', 'Layered', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.12, hemStack: 0.01 },
  },
  {
    id: 'male_m10',
    name: 'M10 · Denim Jacket',
    subtitle: 'Jaket Denim Washed, Inner Putih & Jeans Biru Lebar',
    category: 'Adult Male Streetwear',
    description:
      'Jaket denim trucker washed slate-blue dengan jahitan kontras, kancing logam depan, dua saku dada berflap, kerah lipat, inner kaos putih terpisah, jeans biru faded wide leg, serta sneaker kanvas hitam berujung krem.',
    tags: ['Adult Male', 'P2.2.1', 'Denim', 'Jacket', 'Layered', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.09, hemStack: 0.008 },
  },
  {
    id: 'male_m11',
    name: 'M11 · Beige Linen Shirt',
    subtitle: 'Kemeja Linen Beige & Celana Hitam Wide Straight',
    category: 'Adult Male Smart Casual',
    description:
      'Kemeja linen beige lengan panjang bertekstur serat halus dengan jatuh longgar, kerah lipat, saku dada, kancing depan mutiara, manset gulung rapi, celana panjang hitam matte wide straight, dan sneaker kulit putih bersih.',
    tags: ['Adult Male', 'P2.2.1', 'Linen', 'Smart Casual', 'Korean Style', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.08, hemStack: 0.006 },
  },
  {
    id: 'male_m12',
    name: 'M12 · Cream Navy Red Jersey 23',
    subtitle: 'Jersey Krem Navy Merah 23 & Jeans Biru Muda',
    category: 'Adult Male Sporty',
    description:
      'Jersey olahraga lengan pendek warna krem berpanel bahu navy dan garis merah, emblem original 1963, teks varsity CALIFORNIA dan angka 23 besar di dada serta kedua lengan, jeans biru muda wide leg washed, dan sneaker atletik netral opsional.',
    tags: ['Adult Male', 'P2.2.1', 'Jersey', 'Sporty', 'Streetwear', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.1, hemStack: 0.008 },
  },
  {
    id: 'male_m13',
    name: 'M13 · Navy Plaid Homewear',
    subtitle: 'Atasan Navy Santai, Celana Piyama Plaid & Slide Hitam',
    category: 'Adult Male Homewear',
    description:
      'Atasan jersey lembut lengan panjang warna navy dengan kerah crew neck santai, celana piyama plaid navy garis abu dan krem berpinggang elastis longgar, serta sandal slide hitam dengan strap dan sol terpisah.',
    tags: ['Adult Male', 'P2.2.1', 'Homewear', 'Piyama', 'R15'],
    defaultFitting: { ...BASE_ADULT_MALE_FITTING, jeansBaggy: 1.08, hemStack: 0.006 },
  },
];

export interface AdultMaleTextureSet {
  outfitId: AdultMaleOutfitId;
  fabricBump: THREE.CanvasTexture;
  denimBump: THREE.CanvasTexture;
  innerBump: THREE.CanvasTexture;
  // Outer / main torso
  torsoFront: THREE.CanvasTexture;
  torsoBack: THREE.CanvasTexture;
  torsoSide: THREE.CanvasTexture;
  torsoTop: THREE.CanvasTexture;
  // Sleeves
  sleeveMain: THREE.CanvasTexture;
  sleeveLeft?: THREE.CanvasTexture;
  sleeveRight?: THREE.CanvasTexture;
  sleeveTop: THREE.CanvasTexture;
  // Optional inner shirt layer (M02, M08, M09, M10)
  innerFront?: THREE.CanvasTexture;
  innerBack?: THREE.CanvasTexture;
  innerSide?: THREE.CanvasTexture;
  innerSleeve?: THREE.CanvasTexture;
  // Collar / hood / tie / cap
  collarTex?: THREE.CanvasTexture;
  hoodTex?: THREE.CanvasTexture;
  tieTex?: THREE.CanvasTexture;
  capTex?: THREE.CanvasTexture;
  // Bottom
  waistFront: THREE.CanvasTexture;
  waistBack: THREE.CanvasTexture;
  waistSide: THREE.CanvasTexture;
  legFront: THREE.CanvasTexture;
  legSide: THREE.CanvasTexture;
  legBack: THREE.CanvasTexture;
  // Footwear
  shoeUpper: THREE.CanvasTexture;
  shoeSide: THREE.CanvasTexture;
  shoeToe: THREE.CanvasTexture;
  setSkinColor: (hex: string) => void;
  dispose: () => void;
}

export interface MountAdultMaleOptions {
  fitting: OutfitFittingConfig;
  dims: FlushFittingDims;
  bones: {
    hips: THREE.Group;
    torso: THREE.Group;
    head?: THREE.Group;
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

// =============================================================================
// UTILITIES & PROCEDURAL CANVAS TEXTURE PRIMITIVES
// =============================================================================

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

function fillGrain(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  alpha = 0.032,
  mode: 'cotton' | 'knit' | 'linen' | 'suede' | 'fleece' | 'mesh' = 'cotton'
) {
  const rand = seededRand(seed);
  if (mode === 'knit') {
    for (let x = 0; x < w; x += 6) {
      g.fillStyle = `rgba(0,0,0,${alpha * 1.4})`;
      g.fillRect(x, 0, 1.5, h);
      g.fillStyle = `rgba(255,255,255,${alpha * 0.9})`;
      g.fillRect(x + 2, 0, 1.5, h);
    }
    for (let y = 0; y < h; y += 7) {
      g.fillStyle = `rgba(0,0,0,${alpha * 0.7})`;
      g.fillRect(0, y, w, 1.1);
    }
    return;
  }
  if (mode === 'linen') {
    for (let y = 0; y < h; y += 3) {
      g.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha * 1.1})` : `rgba(0,0,0,${alpha * 0.9})`;
      g.fillRect(0, y, w, 1);
    }
    for (let x = 0; x < w; x += 4) {
      g.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha * 0.85})` : `rgba(0,0,0,${alpha * 0.8})`;
      g.fillRect(x, 0, 1, h);
    }
    for (let i = 0; i < 650; i++) {
      g.fillStyle = rand() > 0.5 ? `rgba(255,252,244,${alpha * 1.4})` : `rgba(90,78,65,${alpha * 1.1})`;
      g.fillRect(rand() * w, rand() * h, 2 + rand() * 14, 1.2);
    }
    return;
  }
  if (mode === 'mesh') {
    for (let y = 0; y < h; y += 6) {
      for (let x = (y % 12 === 0 ? 0 : 3); x < w; x += 6) {
        g.fillStyle = `rgba(0,0,0,${alpha * 1.6})`;
        g.fillRect(x, y, 2, 2);
      }
    }
    return;
  }
  if (mode === 'suede') {
    for (let i = 0; i < Math.min(3400, (w * h) / 65); i++) {
      const px = rand() * w;
      const py = rand() * h;
      const rad = 2 + rand() * 7;
      g.fillStyle = rand() > 0.48 ? `rgba(255,232,205,${alpha * 0.85})` : `rgba(38,20,10,${alpha * 1.25})`;
      g.fillRect(px, py, rad, rad * 0.65);
    }
    return;
  }
  // cotton / fleece
  const count = Math.min(2800, Math.floor((w * h) / 85));
  for (let i = 0; i < count; i++) {
    const px = rand() * w;
    const py = rand() * h;
    g.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.1})`;
    g.fillRect(px, py, mode === 'fleece' ? 2.5 : 1.8, mode === 'fleece' ? 2.2 : 1.5);
  }
}

function drawDrapeFolds(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  isFront = true,
  strength = 1
) {
  const topG = g.createLinearGradient(0, 0, 0, h * 0.15);
  topG.addColorStop(0, `rgba(0,0,0,${0.14 * strength})`);
  topG.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = topG;
  g.fillRect(0, 0, w, h * 0.15);

  const botG = g.createLinearGradient(0, h * 0.82, 0, h);
  botG.addColorStop(0, 'rgba(0,0,0,0)');
  botG.addColorStop(1, `rgba(0,0,0,${0.22 * strength})`);
  g.fillStyle = botG;
  g.fillRect(0, h * 0.82, w, h * 0.18);

  const sideG = g.createLinearGradient(0, 0, w, 0);
  sideG.addColorStop(0, `rgba(0,0,0,${0.15 * strength})`);
  sideG.addColorStop(0.14, 'rgba(0,0,0,0)');
  sideG.addColorStop(0.5, `rgba(255,255,255,${0.045 * strength})`);
  sideG.addColorStop(0.86, 'rgba(0,0,0,0)');
  sideG.addColorStop(1, `rgba(0,0,0,${0.15 * strength})`);
  g.fillStyle = sideG;
  g.fillRect(0, 0, w, h);

  const folds = isFront
    ? [
        [w * 0.19, h * 0.62, w * 0.04, h * 0.34, 0.1],
        [w * 0.37, h * 0.69, w * 0.03, h * 0.27, -0.05],
        [w * 0.63, h * 0.69, w * 0.03, h * 0.27, 0.05],
        [w * 0.81, h * 0.62, w * 0.04, h * 0.34, -0.1],
      ]
    : [
        [w * 0.24, h * 0.56, w * 0.044, h * 0.4, 0.07],
        [w * 0.5, h * 0.54, w * 0.04, h * 0.38, 0],
        [w * 0.76, h * 0.56, w * 0.044, h * 0.4, -0.07],
      ];

  for (const [fx, fy, rw, rh, rot] of folds) {
    g.save();
    g.translate(fx, fy);
    g.rotate(rot);
    g.scale(rw * 1.45, rh * 0.55);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    rg.addColorStop(0, `rgba(0,0,0,${0.11 * strength})`);
    rg.addColorStop(0.6, `rgba(0,0,0,${0.035 * strength})`);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

function drawRib(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  base: string,
  dark = 'rgba(0,0,0,0.22)',
  light = 'rgba(255,255,255,0.1)',
  step = 6
) {
  g.fillStyle = base;
  g.fillRect(x, y, w, h);
  for (let rx = x; rx < x + w; rx += step) {
    g.fillStyle = dark;
    g.fillRect(rx, y, 1.8, h);
    g.fillStyle = light;
    g.fillRect(rx + 2, y, 1.4, h);
  }
  g.fillStyle = dark;
  g.fillRect(x, y, w, 2);
}

function drawCrewNeck(
  g: CanvasRenderingContext2D,
  cx: number,
  skinHex: string,
  outerColor: string,
  opts: {
    ribColor?: string;
    innerColor?: string;
    oW?: number;
    oD?: number;
    sW?: number;
    sD?: number;
  } = {}
) {
  const oW = opts.oW ?? 82;
  const oD = opts.oD ?? 74;
  g.fillStyle = outerColor;
  g.beginPath();
  g.moveTo(cx - oW, 0);
  g.quadraticCurveTo(cx, oD, cx + oW, 0);
  g.closePath();
  g.fill();
  if (opts.ribColor) {
    g.strokeStyle = opts.ribColor;
    g.lineWidth = 2;
    for (let t = -0.88; t <= 0.88; t += 0.12) {
      const px = cx + t * oW;
      const py = (1 - t * t) * oD * 0.5;
      g.beginPath();
      g.moveTo(px * 0.94 + cx * 0.06, Math.max(0, py - 14));
      g.lineTo(px, py + 4);
      g.stroke();
    }
  }
  if (opts.innerColor) {
    g.fillStyle = opts.innerColor;
    g.beginPath();
    g.moveTo(cx - (oW - 18), 0);
    g.quadraticCurveTo(cx, oD - 14, cx + (oW - 18), 0);
    g.closePath();
    g.fill();
  }
  const sW = opts.sW ?? 52;
  const sD = opts.sD ?? 46;
  g.fillStyle = skinHex;
  g.beginPath();
  g.moveTo(cx - sW, 0);
  g.quadraticCurveTo(cx, sD, cx + sW, 0);
  g.closePath();
  g.fill();
}

function drawPlaidCheck(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  base: string,
  bands: Array<{ color: string; offset: number; width: number }>,
  thinLines: Array<{ color: string; offset: number; width?: number }>,
  cell = 64
) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  const cols = Math.ceil(w / cell) + 2;
  const rows = Math.ceil(h / cell) + 2;
  for (const b of bands) {
    g.fillStyle = b.color;
    for (let i = -1; i < cols; i++) g.fillRect(i * cell + b.offset, 0, b.width, h);
    for (let j = -1; j < rows; j++) g.fillRect(0, j * cell + b.offset, w, b.width);
  }
  for (const l of thinLines) {
    g.fillStyle = l.color;
    const lw = l.width ?? 2;
    for (let i = -1; i < cols; i++) g.fillRect(i * cell + l.offset, 0, lw, h);
    for (let j = -1; j < rows; j++) g.fillRect(0, j * cell + l.offset, w, lw);
  }
}

interface BottomPalette {
  kind: 'denim' | 'sweatpants' | 'trouser' | 'plaid_pajama';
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
  whisker?: string;
  buttonFill?: string;
  buttonStroke?: string;
  washY?: number;
  washStrength?: number;
  verticalWash?: boolean;
  kneeSeam?: 'arched' | 'straight' | 'dart' | 'none';
  drawstringColor?: string;
}

function drawBottomBase(g: CanvasRenderingContext2D, w: number, h: number, pal: BottomPalette, washScale = 1) {
  if (pal.kind === 'plaid_pajama') {
    // Authentic navy/grey/cream tartan plaid matching photo 18 (IMG_2701)
    drawPlaidCheck(
      g,
      w,
      h,
      '#28364C',
      [
        { color: 'rgba(120, 128, 138, 0.56)', offset: 0, width: 22 },
        { color: 'rgba(26, 36, 56, 0.58)', offset: 32, width: 26 },
        { color: 'rgba(168, 174, 180, 0.34)', offset: 14, width: 6 },
      ],
      [
        { color: 'rgba(210, 206, 192, 0.72)', offset: 10, width: 2.5 },
        { color: 'rgba(210, 206, 192, 0.55)', offset: 48, width: 1.8 },
        { color: 'rgba(62, 82, 112, 0.65)', offset: 24, width: 2 },
      ],
      68
    );
    const shade = g.createLinearGradient(0, 0, w, 0);
    shade.addColorStop(0, 'rgba(0,0,0,0.2)');
    shade.addColorStop(0.22, 'rgba(0,0,0,0)');
    shade.addColorStop(0.5, 'rgba(255,255,255,0.04)');
    shade.addColorStop(0.78, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.2)');
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h);
    fillGrain(g, w, h, 1313, 0.024, 'cotton');
    return;
  }

  const base = g.createLinearGradient(0, 0, w, 0);
  base.addColorStop(0, pal.edge);
  base.addColorStop(0.2, pal.mid);
  base.addColorStop(0.5, pal.center);
  base.addColorStop(0.8, pal.mid);
  base.addColorStop(1, pal.edge);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);

  const ws = (pal.washStrength ?? 0.55) * washScale;
  if (ws > 0.01) {
    const cy = h * (pal.washY ?? 0.36);
    if (pal.verticalWash) {
      g.save();
      g.translate(w * 0.5, cy);
      g.scale(0.66, 1.45);
      const rg = g.createRadialGradient(0, 0, w * 0.04, 0, 0, w * 0.72);
      rg.addColorStop(0, pal.washInner);
      rg.addColorStop(0.5, pal.washMid);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = clamp(ws, 0, 1);
      g.fillStyle = rg;
      g.fillRect(-w, -h, w * 2, h * 2);
      g.restore();
    } else {
      const rg = g.createRadialGradient(w * 0.5, cy, w * 0.06, w * 0.5, cy, Math.max(w, h) * 0.52);
      rg.addColorStop(0, pal.washInner);
      rg.addColorStop(0.5, pal.washMid);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = clamp(ws, 0, 1);
      g.fillStyle = rg;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
    }
  }

  if (pal.kind === 'denim') {
    for (let y = 0; y < h; y += 3) {
      g.fillStyle = 'rgba(255,255,255,0.036)';
      g.fillRect(0, y, w, 1);
    }
    for (let x = 0; x < w; x += 4) {
      g.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.045)';
      g.fillRect(x, 0, 1.4, h);
    }
  } else {
    fillGrain(g, w, h, pal.kind === 'sweatpants' ? 101 : 111, pal.kind === 'sweatpants' ? 0.032 : 0.022, pal.kind === 'sweatpants' ? 'fleece' : 'cotton');
  }
}

function drawBottomWaistFront(g: CanvasRenderingContext2D, w: number, h: number, pal: BottomPalette) {
  drawBottomBase(g, w, h, pal, 0.35);

  if (pal.kind === 'sweatpants' || pal.kind === 'plaid_pajama') {
    // Gathered elastic waistband + vertical gathers + drawstring
    g.fillStyle = pal.hemBg;
    g.fillRect(0, 0, w, 58);
    for (let gx = 8; gx < w; gx += 18) {
      g.fillStyle = pal.foldDark;
      g.fillRect(gx, 0, 2.6, 62);
      g.fillStyle = pal.foldLight;
      g.fillRect(gx + 3, 2, 1.8, 56);
    }
    g.strokeStyle = pal.stitch;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, 58);
    g.lineTo(w, 58);
    g.stroke();

    if (pal.kind === 'sweatpants') {
      // Soft side pocket slant
      g.strokeStyle = pal.foldDark;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(46, 62);
      g.quadraticCurveTo(78, 128, 118, 152);
      g.moveTo(466, 62);
      g.quadraticCurveTo(434, 128, 394, 152);
      g.stroke();
    }

    if (pal.drawstringColor) {
      g.strokeStyle = pal.drawstringColor;
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(240, 32);
      g.quadraticCurveTo(232, 92, 224, 134);
      g.moveTo(272, 32);
      g.quadraticCurveTo(280, 96, 288, 140);
      g.stroke();
      g.fillStyle = '#55555a';
      g.fillRect(221, 132, 6, 12);
      g.fillRect(285, 138, 6, 12);
    }
    return;
  }

  // Denim / wide trouser waistband with belt loops, J-fly & button
  g.fillStyle = pal.hemBg;
  g.fillRect(0, 0, w, 54);
  g.strokeStyle = pal.stitch;
  g.lineWidth = 2.2;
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
  g.strokeStyle = pal.stitch;
  g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(256, 54);
  g.lineTo(256, 178);
  g.quadraticCurveTo(256, 208, 224, 214);
  g.stroke();

  g.fillStyle = pal.buttonFill ?? '#9aa1a8';
  g.strokeStyle = pal.buttonStroke ?? '#464d54';
  g.lineWidth = 2.4;
  g.beginPath();
  g.arc(256, 28, 11, 0, Math.PI * 2);
  g.fill();
  g.stroke();

  g.strokeStyle = pal.stitch;
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(42, 54);
  g.quadraticCurveTo(86, 126, 152, 146);
  g.moveTo(470, 54);
  g.quadraticCurveTo(426, 126, 360, 146);
  g.stroke();
}

function drawBottomLegFront(g: CanvasRenderingContext2D, w: number, h: number, pal: BottomPalette) {
  drawBottomBase(g, w, h, pal, 1);

  if (pal.whisker && pal.kind === 'denim') {
    g.save();
    g.globalAlpha = 0.52;
    g.strokeStyle = pal.whisker;
    g.lineWidth = 4.5;
    g.lineCap = 'round';
    for (const wy of [46, 78, 112]) {
      g.beginPath();
      g.moveTo(44, wy);
      g.quadraticCurveTo(w * 0.5, wy + 20, w - 44, wy + 4);
      g.stroke();
    }
    g.restore();
  }

  // Deep vertical drape folds for wide sweatpants / baggy trousers / pajama pants
  const foldPairs: Array<[number, number, number, number]> =
    pal.kind === 'sweatpants'
      ? [
          [w * 0.22, 46, 480, 400],
          [w * 0.5, 42, 520, 420],
          [w * 0.78, 46, 490, 400],
        ]
      : [
          [w * 0.28, 52, 510, 340],
          [w * 0.72, 54, 525, 340],
        ];
  for (const [vx, vw, cy, vh] of foldPairs) {
    g.save();
    g.globalAlpha = pal.kind === 'sweatpants' ? 0.34 : 0.2;
    g.translate(vx, cy);
    g.scale(vw, vh);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    rg.addColorStop(0, pal.foldDark);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();

    g.save();
    g.globalAlpha = pal.kind === 'sweatpants' ? 0.24 : 0.12;
    g.translate(vx + vw * 0.44, cy - 10);
    g.scale(vw * 0.56, vh * 0.85);
    const lg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    lg.addColorStop(0, pal.foldLight);
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lg;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // Side double seams
  g.strokeStyle = pal.stitch;
  g.lineWidth = pal.kind === 'denim' ? 2.6 : 1.8;
  g.setLineDash(pal.kind === 'denim' ? [8, 4] : [5, 5]);
  g.beginPath();
  g.moveTo(16, 0);
  g.lineTo(16, h);
  g.moveTo(w - 16, 0);
  g.lineTo(w - 16, h);
  g.stroke();
  g.setLineDash([]);

  // Knee panel seams
  if (pal.kneeSeam === 'arched') {
    g.strokeStyle = pal.foldDark;
    g.lineWidth = 4.5;
    g.beginPath();
    g.moveTo(22, 608);
    g.quadraticCurveTo(w * 0.5, 642, w - 22, 608);
    g.stroke();
    g.strokeStyle = pal.stitch;
    g.lineWidth = 2.2;
    g.setLineDash([7, 4]);
    g.beginPath();
    g.moveTo(22, 604);
    g.quadraticCurveTo(w * 0.5, 638, w - 22, 604);
    g.stroke();
    g.setLineDash([]);
  } else if (pal.kneeSeam === 'dart') {
    // M05 angled dart panel seams visible on washed blue jeans
    g.strokeStyle = pal.stitch;
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(16, 286);
    g.lineTo(124, 210);
    g.moveTo(w - 16, 390);
    g.lineTo(w - 180, 480);
    g.stroke();
    g.strokeStyle = pal.foldDark;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(18, 635);
    g.quadraticCurveTo(w * 0.5, 610, w - 18, 668);
    g.stroke();
  }

  // Soft ankle stacking folds
  for (const [fy, sag] of [
    [790, 14],
    [878, 16],
    [940, 11],
  ] as const) {
    g.save();
    g.globalAlpha = pal.kind === 'sweatpants' ? 0.28 : 0.22;
    g.strokeStyle = pal.foldDark;
    g.lineWidth = 14;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(w * 0.1, fy - 4);
    g.quadraticCurveTo(w * 0.5, fy + sag, w * 0.9, fy - 2);
    g.stroke();
    g.restore();
  }

  // Hem cuff
  g.fillStyle = pal.hemBg;
  g.fillRect(0, h - 42, w, 42);
  g.strokeStyle = pal.stitch;
  g.lineWidth = 2.4;
  g.setLineDash([7, 4]);
  g.beginPath();
  g.moveTo(0, h - 32);
  g.lineTo(w, h - 32);
  g.stroke();
  g.setLineDash([]);
}

function drawBottomLegSide(g: CanvasRenderingContext2D, w: number, h: number, pal: BottomPalette) {
  drawBottomBase(g, w, h, pal, 0.38);
  g.fillStyle = pal.foldDark;
  g.fillRect(w * 0.5 - 10, 0, 20, h);
  g.strokeStyle = pal.stitch;
  g.lineWidth = 2.2;
  g.setLineDash([8, 4]);
  g.beginPath();
  g.moveTo(w * 0.5 - 6, 0);
  g.lineTo(w * 0.5 - 6, h);
  g.moveTo(w * 0.5 + 6, 0);
  g.lineTo(w * 0.5 + 6, h);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = pal.hemBg;
  g.fillRect(0, h - 42, w, 42);
}

function drawBottomLegBack(g: CanvasRenderingContext2D, w: number, h: number, pal: BottomPalette) {
  drawBottomBase(g, w, h, pal, 0.48);
  if (pal.kind === 'denim' || pal.kind === 'trouser') {
    g.fillStyle = pal.pocketBg;
    g.beginPath();
    g.moveTo(118, 44);
    g.lineTo(394, 44);
    g.lineTo(380, 212);
    g.lineTo(256, 252);
    g.lineTo(132, 212);
    g.closePath();
    g.fill();
    g.strokeStyle = pal.stitch;
    g.lineWidth = 2.4;
    g.setLineDash([7, 4]);
    g.stroke();
    g.setLineDash([]);
  }
  g.fillStyle = pal.hemBg;
  g.fillRect(0, h - 42, w, 42);
}

// =============================================================================
// ORIGINAL SIGNATURE ARTWORK FOR M03, M05, M07, M08, M12 (ZERO BRAND LOGOS)
// =============================================================================

function drawM03BigNumber7(g: CanvasRenderingContext2D) {
  // Asymmetric bold black knitted "7" on viewer's right / character's left chest (matching photo 03)
  g.save();
  g.fillStyle = '#242424';
  g.beginPath();
  g.moveTo(246, 118);
  g.lineTo(448, 118);
  g.lineTo(448, 204);
  g.lineTo(378, 448);
  g.lineTo(304, 448);
  g.lineTo(386, 208);
  g.lineTo(246, 208);
  g.closePath();
  g.fill();

  // Subtle knit stitch texture lines across the black 7 so it feels woven into the sweater
  g.strokeStyle = 'rgba(229, 220, 199, 0.14)';
  g.lineWidth = 1.6;
  for (let x = 246; x <= 448; x += 6) {
    g.beginPath();
    g.moveTo(x, 118);
    g.lineTo(x, 452);
    g.stroke();
  }
  g.restore();
}

function drawM07RedSpiderGraphic(g: CanvasRenderingContext2D, cx: number, cy: number) {
  // Original stylized crimson-red gothic spider & thin cobweb (matching photo 07 silhouette)
  g.save();
  g.translate(cx, cy);

  // Subtle radiating distressed cobweb behind spider
  g.strokeStyle = 'rgba(166, 43, 50, 0.56)';
  g.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a) * 148, Math.sin(a) * 114);
    g.stroke();
  }
  for (const r of [46, 82, 118]) {
    g.beginPath();
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * (r * 0.76);
      if (i === 0) g.moveTo(px, py);
      else {
        const prevA = ((i - 0.5) / 12) * Math.PI * 2;
        g.quadraticCurveTo(Math.cos(prevA) * r * 0.84, Math.sin(prevA) * (r * 0.64), px, py);
      }
    }
    g.stroke();
  }

  // Stylized sharp spider legs (4 left, 4 right)
  g.fillStyle = '#A62B32';
  for (const s of [-1, 1] as const) {
    const legPaths: Array<[number, number, number, number, number, number, number, number]> = [
      [12, -16, 62, -74, 96, -54, 116, -24],
      [18, -4, 78, -42, 118, -14, 134, 28],
      [18, 12, 76, 4, 112, 34, 114, 78],
      [12, 26, 56, 38, 78, 72, 74, 108],
    ];
    for (const [x0, y0, cx1, cy1, cx2, cy2, tx, ty] of legPaths) {
      g.beginPath();
      g.moveTo(s * x0, y0);
      g.quadraticCurveTo(s * cx1, cy1, s * cx2, cy2);
      g.lineTo(s * tx, ty);
      g.quadraticCurveTo(s * (cx2 - 14), cy2 + 8, s * (cx1 - 8), cy1 + 14);
      g.lineTo(s * x0, y0 + 12);
      g.closePath();
      g.fill();
    }
  }

  // Sculpted angular abdomen & thorax
  g.beginPath();
  g.moveTo(0, -48);
  g.lineTo(22, -18);
  g.lineTo(18, 12);
  g.lineTo(0, 26);
  g.lineTo(-18, 12);
  g.lineTo(-22, -18);
  g.closePath();
  g.fill();

  g.beginPath();
  g.moveTo(0, 12);
  g.quadraticCurveTo(34, 26, 28, 72);
  g.quadraticCurveTo(10, 96, 0, 106);
  g.quadraticCurveTo(-10, 96, -28, 72);
  g.quadraticCurveTo(-34, 26, 0, 12);
  g.closePath();
  g.fill();

  // Sharp charcoal negative-space chevron slash inside abdomen
  g.fillStyle = '#202023';
  g.beginPath();
  g.moveTo(0, 28);
  g.lineTo(11, 56);
  g.lineTo(0, 74);
  g.lineTo(-11, 56);
  g.closePath();
  g.fill();

  g.restore();
}

function drawM08BlueSkylineGraphic(g: CanvasRenderingContext2D, cx: number, cy: number) {
  // Original stylized frosty-white & sky-blue abstract skyline + starlight burst (matching photo 08)
  g.save();
  g.translate(cx, cy);

  // Soft misty glow backdrop
  const glow = g.createRadialGradient(0, -10, 12, 0, 0, 152);
  glow.addColorStop(0, 'rgba(220, 236, 255, 0.55)');
  glow.addColorStop(0.55, 'rgba(130, 174, 228, 0.24)');
  glow.addColorStop(1, 'rgba(41, 75, 131, 0)');
  g.fillStyle = glow;
  g.fillRect(-165, -135, 330, 260);

  // Abstract skyscraper silhouettes
  const towers: Array<[number, number, number, number]> = [
    [-112, 18, 28, 48],
    [-80, -8, 24, 74],
    [-50, -34, 30, 100],
    [-14, -18, 26, 84],
    [16, -46, 24, 112],
    [44, -22, 28, 88],
    [76, 4, 24, 62],
    [104, 22, 20, 44],
  ];
  for (const [x, y, tw, th] of towers) {
    const tg = g.createLinearGradient(x, y, x, y + th);
    tg.addColorStop(0, 'rgba(242, 248, 255, 0.92)');
    tg.addColorStop(0.6, 'rgba(182, 208, 240, 0.72)');
    tg.addColorStop(1, 'rgba(41, 75, 131, 0.1)');
    g.fillStyle = tg;
    g.fillRect(x, y, tw, th);
    g.fillStyle = 'rgba(41, 75, 131, 0.45)';
    for (let wy = y + 8; wy < y + th - 14; wy += 10) {
      g.fillRect(x + 4, wy, tw - 8, 2.2);
    }
  }

  // Sweeping angular starlight swooshes & crisp 4-point sparkles
  g.strokeStyle = 'rgba(245, 250, 255, 0.92)';
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-136, 46);
  g.quadraticCurveTo(-20, -4, 132, 30);
  g.stroke();
  g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(-98, 72);
  g.lineTo(-22, 28);
  g.lineTo(14, 92);
  g.lineTo(66, 22);
  g.stroke();

  const drawStar = (sx: number, sy: number, r: number) => {
    g.fillStyle = '#F7FBFF';
    g.beginPath();
    g.moveTo(sx, sy - r);
    g.quadraticCurveTo(sx + r * 0.12, sy - r * 0.12, sx + r, sy);
    g.quadraticCurveTo(sx + r * 0.12, sy + r * 0.12, sx, sy + r);
    g.quadraticCurveTo(sx - r * 0.12, sy + r * 0.12, sx - r, sy);
    g.quadraticCurveTo(sx - r * 0.12, sy - r * 0.12, sx, sy - r);
    g.fill();
  };
  drawStar(-40, -68, 24);
  drawStar(58, -58, 18);
  drawStar(102, -16, 12);

  g.restore();
}

function drawM12JerseyFront(g: CanvasRenderingContext2D, w: number, h: number, skinHex: string) {
  // Cream mesh base #E6DCC6
  g.fillStyle = '#E6DCC6';
  g.fillRect(0, 0, w, h);

  // Navy shoulder yoke #26364E
  g.fillStyle = '#26364E';
  g.fillRect(0, 0, w, 108);

  // Red horizontal stripe #A84239 across yoke edge
  g.fillStyle = '#A84239';
  g.fillRect(0, 108, w, 14);
  g.fillStyle = '#26364E';
  g.fillRect(0, 122, w, 5);

  fillGrain(g, w, h, 1212, 0.032, 'mesh');

  // Original small chest emblems inside navy yoke ("KB" crest left, "1963" right)
  g.fillStyle = '#E6DCC6';
  g.strokeStyle = '#A84239';
  g.lineWidth = 2.5;
  g.font = 'italic 900 28px "Georgia", serif';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.strokeText('KB', 74, 72);
  g.fillText('KB', 74, 72);

  g.font = '900 22px "Impact", "Arial Black", sans-serif';
  g.textAlign = 'right';
  g.strokeText('1963', w - 74, 72);
  g.fillText('1963', w - 74, 72);

  // Athletic "CALIFORNIA" arch-style block lettering
  g.font = '900 44px "Impact", "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.save();
  g.translate(w * 0.5, 174);
  g.scale(0.88, 1.05);
  g.lineWidth = 5;
  g.strokeStyle = '#26364E';
  g.strokeText('CALIFORNIA', 0, 0);
  g.fillStyle = '#A84239';
  g.fillText('CALIFORNIA', 0, 0);
  g.restore();

  // Giant bold varsity "23" center chest (#26364E fill, cream gap, #A84239 outer outline)
  g.save();
  g.translate(w * 0.5, 314);
  g.scale(0.95, 1.18);
  g.font = '900 186px "Impact", "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 14;
  g.strokeStyle = '#A84239';
  g.strokeText('23', 0, 0);
  g.lineWidth = 6;
  g.strokeStyle = '#E6DCC6';
  g.strokeText('23', 0, 0);
  g.fillStyle = '#26364E';
  g.fillText('23', 0, 0);
  g.restore();

  // Side lower hem angled navy-red varsity gusset stripes
  for (const s of [-1, 1] as const) {
    const bx = s === -1 ? 48 : w - 48;
    g.strokeStyle = '#26364E';
    g.lineWidth = 16;
    g.beginPath();
    g.moveTo(bx, h - 10);
    g.lineTo(bx - s * 22, h - 98);
    g.stroke();
    g.strokeStyle = '#A84239';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(bx + s * 14, h - 10);
    g.lineTo(bx - s * 8, h - 98);
    g.stroke();
  }

  // Crew neck cream rib + skin throat
  drawCrewNeck(g, w * 0.5, skinHex, '#E6DCC6', {
    ribColor: 'rgba(130, 118, 96, 0.35)',
    oW: 86,
    oD: 74,
    sW: 54,
    sD: 46,
  });

  drawDrapeFolds(g, w, h, true, 0.72);
}

// =============================================================================
// TEXTURE SET BUILDER (ALL 13 ADULT MALE OUTFITS)
// =============================================================================

interface ShoeSpec {
  soleColor: number;
  soleRoughness: number;
  soleHeightMult?: number;
  weltColor: number;
  upperBg: string;
  sideBg: string;
  toeBg: string;
  stripeColor?: string;
  stripeStyle?: 'triple' | 'wave' | 'minimal' | 'canvas_cap' | 'chunky' | 'none';
  laceColor: number;
  collarColor?: number;
  heelTabColor?: number;
  isSlideSandal?: boolean;
}

const ADULT_MALE_SHOE_SPECS: Record<AdultMaleOutfitId, ShoeSpec> = {
  male_m01: {
    soleColor: 0x16171a,
    soleRoughness: 0.78,
    weltColor: 0x26262b,
    upperBg: '#1D1E22',
    sideBg: '#1D1E22',
    toeBg: '#191A1E',
    stripeColor: '#E5DFDC',
    stripeStyle: 'wave',
    laceColor: 0x111216,
    collarColor: 0x2c2d33,
  },
  male_m02: {
    // Photo 02 shows clean off-white / cream sneakers
    soleColor: 0xd8cfc2,
    soleRoughness: 0.76,
    weltColor: 0xc2b8a8,
    upperBg: '#EAE6DF',
    sideBg: '#E3DDD2',
    toeBg: '#F0EDE7',
    stripeColor: '#CBBFA9',
    stripeStyle: 'minimal',
    laceColor: 0xf4f1eb,
    collarColor: 0xd9d2c7,
  },
  male_m03: {
    // Photo 03 shows warm taupe/beige suede sneakers with dark rubber sole
    soleColor: 0x2a2825,
    soleRoughness: 0.82,
    weltColor: 0x45413b,
    upperBg: '#A79A88',
    sideBg: '#9B8E7C',
    toeBg: '#B3A694',
    stripeStyle: 'none',
    laceColor: 0x8f8270,
    collarColor: 0x8d8171,
  },
  male_m04: {
    // Photo 04 shows light off-white slip-on moc sneakers w/ gum tan sole
    soleColor: 0xb5946b,
    soleRoughness: 0.8,
    weltColor: 0x997952,
    upperBg: '#DFDDD7',
    sideBg: '#D4D1CA',
    toeBg: '#E6E4DE',
    stripeStyle: 'none',
    laceColor: 0xc7c3ba,
    collarColor: 0xccc8bf,
  },
  male_m05: {
    // Photo 05: crisp white sneakers #E5E5E2 with black rubber sole & minimal black accents
    soleColor: 0x1d1e22,
    soleRoughness: 0.74,
    weltColor: 0x2d2e33,
    upperBg: '#E5E5E2',
    sideBg: '#DFDFDC',
    toeBg: '#ECECE8',
    stripeColor: '#222327',
    stripeStyle: 'minimal',
    laceColor: 0xf0f0ed,
    collarColor: 0x28292e,
    heelTabColor: 0x222327,
  },
  male_m06: {
    // Photo 06: chunky retro white/grey/black running sneakers
    soleColor: 0x232428,
    soleRoughness: 0.78,
    soleHeightMult: 1.15,
    weltColor: 0xd4d6d9,
    upperBg: '#EAEAE6',
    sideBg: '#DCDEE0',
    toeBg: '#F0F0EC',
    stripeColor: '#787C82',
    stripeStyle: 'chunky',
    laceColor: 0xeeeeea,
    collarColor: 0x7c8086,
  },
  male_m07: {
    // Photo 07: white low sneakers with dark triple-angle stripes, grey suede toe & dark gum sole
    soleColor: 0x453528,
    soleRoughness: 0.8,
    weltColor: 0x5c4736,
    upperBg: '#ECECE8',
    sideBg: '#E8E8E4',
    toeBg: '#C7C9CC',
    stripeColor: '#1E1F22',
    stripeStyle: 'triple',
    laceColor: 0xf4f4f0,
    collarColor: 0x24262a,
  },
  male_m08: {
    // Photo 08: crisp white low sneakers with royal-blue side wave accent
    soleColor: 0xe6e6e2,
    soleRoughness: 0.74,
    weltColor: 0x294b83,
    upperBg: '#F0F0ED',
    sideBg: '#EBEBE7',
    toeBg: '#F4F4F1',
    stripeColor: '#294B83',
    stripeStyle: 'wave',
    laceColor: 0xf6f6f3,
    collarColor: 0x294b83,
    heelTabColor: 0x294b83,
  },
  male_m09: {
    // Photo 10: cream / beige / white neutral retro sneakers
    soleColor: 0xd8d0c3,
    soleRoughness: 0.78,
    weltColor: 0xbfa98e,
    upperBg: '#E5E2DB',
    sideBg: '#DCD5C8',
    toeBg: '#ECEAE4',
    stripeColor: '#BFA98E',
    stripeStyle: 'minimal',
    laceColor: 0xefede8,
    collarColor: 0xc2b29c,
  },
  male_m10: {
    // Photo 11: charcoal-black canvas low sneakers w/ cream rubber toe cap & foxing sole
    soleColor: 0xeae6dc,
    soleRoughness: 0.76,
    weltColor: 0x24262a,
    upperBg: '#24262A',
    sideBg: '#2A2D32',
    toeBg: '#EAE6DC',
    stripeStyle: 'canvas_cap',
    laceColor: 0xf0ede6,
    collarColor: 0x1e2024,
  },
  male_m11: {
    // Photo 14: minimalist clean white leather sneakers #E8E7E3
    soleColor: 0xdfddd7,
    soleRoughness: 0.68,
    weltColor: 0xd2d0ca,
    upperBg: '#E8E7E3',
    sideBg: '#E5E4E0',
    toeBg: '#EFEFED',
    stripeStyle: 'none',
    laceColor: 0xf4f4f2,
    collarColor: 0xdcdbd7,
  },
  male_m12: {
    // Photo 16 shoes not visible -> optional neutral athletic sneakers
    soleColor: 0xd8d6d0,
    soleRoughness: 0.74,
    weltColor: 0x26364e,
    upperBg: '#E2E2DE',
    sideBg: '#DCDCD6',
    toeBg: '#EAEAE6',
    stripeColor: '#26364E',
    stripeStyle: 'minimal',
    laceColor: 0xf2f2ee,
    collarColor: 0x26364e,
  },
  male_m13: {
    // Photo 18: matte black open-toe slide sandals #252525
    soleColor: 0x202022,
    soleRoughness: 0.84,
    soleHeightMult: 0.92,
    weltColor: 0x2d2d30,
    upperBg: '#252525',
    sideBg: '#252525',
    toeBg: '#ECC0A3',
    stripeStyle: 'none',
    laceColor: 0x252525,
    isSlideSandal: true,
  },
};

const BOTTOM_PALETTES: Record<AdultMaleOutfitId, BottomPalette> = {
  male_m01: {
    kind: 'sweatpants',
    edge: '#A3A3A8',
    mid: '#B5B5BA',
    center: '#C4C4C9',
    washInner: 'rgba(220,220,224,0.3)',
    washMid: 'rgba(185,185,189,0.1)',
    hemBg: '#ACABB0',
    pocketBg: '#B2B2B7',
    stitch: 'rgba(120,120,126,0.36)',
    foldDark: 'rgba(65,65,72,0.52)',
    foldLight: 'rgba(235,235,240,0.45)',
    washStrength: 0.35,
    drawstringColor: '#C9C9CD',
  },
  male_m02: {
    kind: 'denim',
    edge: '#3D546B',
    mid: '#526B83',
    center: '#66819B',
    washInner: 'rgba(164,184,200,0.72)',
    washMid: 'rgba(104,132,158,0.42)',
    hemBg: '#3E556B',
    pocketBg: '#4C647B',
    stitch: 'rgba(184,172,146,0.55)',
    foldDark: 'rgba(22,34,46,0.45)',
    foldLight: 'rgba(168,188,205,0.28)',
    whisker: 'rgba(166,184,200,0.45)',
    washY: 0.36,
    washStrength: 0.8,
    verticalWash: true,
    kneeSeam: 'none',
  },
  male_m03: {
    kind: 'denim',
    edge: '#505245',
    mid: '#696B58',
    center: '#7A7B64',
    washInner: 'rgba(176,169,134,0.68)',
    washMid: 'rgba(122,122,98,0.4)',
    hemBg: '#4F5144',
    pocketBg: '#606252',
    stitch: 'rgba(178,170,144,0.5)',
    foldDark: 'rgba(30,32,24,0.46)',
    foldLight: 'rgba(184,179,148,0.28)',
    whisker: 'rgba(168,164,136,0.42)',
    washY: 0.38,
    washStrength: 0.78,
    verticalWash: true,
    kneeSeam: 'arched',
  },
  male_m04: {
    kind: 'denim',
    edge: '#708A9C',
    mid: '#91A8B8',
    center: '#A8BECA',
    washInner: 'rgba(218,228,232,0.72)',
    washMid: 'rgba(160,180,192,0.38)',
    hemBg: '#738C9E',
    pocketBg: '#849CAE',
    stitch: 'rgba(196,188,166,0.52)',
    foldDark: 'rgba(42,58,70,0.42)',
    foldLight: 'rgba(222,232,238,0.35)',
    whisker: 'rgba(205,216,222,0.5)',
    washY: 0.34,
    washStrength: 0.76,
    kneeSeam: 'none',
  },
  male_m05: {
    kind: 'denim',
    edge: '#4D6980',
    mid: '#66839B',
    center: '#7B99B2',
    washInner: 'rgba(172,194,212,0.68)',
    washMid: 'rgba(116,144,168,0.36)',
    hemBg: '#4F6A80',
    pocketBg: '#5C778E',
    stitch: 'rgba(188,180,158,0.56)',
    foldDark: 'rgba(28,44,58,0.45)',
    foldLight: 'rgba(178,200,218,0.3)',
    whisker: 'rgba(176,196,214,0.46)',
    washY: 0.34,
    washStrength: 0.72,
    kneeSeam: 'dart',
  },
  male_m06: {
    kind: 'denim',
    edge: '#585A5E',
    mid: '#77797D',
    center: '#8E9096',
    washInner: 'rgba(196,198,204,0.68)',
    washMid: 'rgba(136,138,144,0.38)',
    hemBg: '#54565B',
    pocketBg: '#6B6D72',
    stitch: 'rgba(188,188,192,0.46)',
    foldDark: 'rgba(28,28,32,0.5)',
    foldLight: 'rgba(206,208,214,0.32)',
    whisker: 'rgba(192,194,200,0.44)',
    washY: 0.38,
    washStrength: 0.82,
    verticalWash: true,
    kneeSeam: 'none',
  },
  male_m07: {
    kind: 'denim',
    edge: '#242529',
    mid: '#35363A',
    center: '#4B4C52',
    washInner: 'rgba(124,124,132,0.62)',
    washMid: 'rgba(72,72,78,0.34)',
    hemBg: '#232428',
    pocketBg: '#303136',
    stitch: 'rgba(132,132,138,0.42)',
    foldDark: 'rgba(10,10,14,0.58)',
    foldLight: 'rgba(140,142,150,0.28)',
    whisker: 'rgba(130,130,138,0.45)',
    washY: 0.36,
    washStrength: 0.72,
    verticalWash: true,
    kneeSeam: 'none',
  },
  male_m08: {
    kind: 'denim',
    edge: '#5B768F',
    mid: '#7894AE',
    center: '#8FAAC2',
    washInner: 'rgba(192,208,222,0.66)',
    washMid: 'rgba(136,160,182,0.36)',
    hemBg: '#5C7790',
    pocketBg: '#6B86A0',
    stitch: 'rgba(194,186,166,0.5)',
    foldDark: 'rgba(32,48,64,0.44)',
    foldLight: 'rgba(198,214,228,0.3)',
    whisker: 'rgba(186,204,220,0.44)',
    washY: 0.38,
    washStrength: 0.68,
    kneeSeam: 'none',
  },
  male_m09: {
    kind: 'denim',
    edge: '#272933',
    mid: '#383A44',
    center: '#444348',
    // Warm amber-tan vertical sandblast fade matching photo 10 (IMG_2693)
    washInner: 'rgba(176,144,108,0.78)',
    washMid: 'rgba(128,104,78,0.46)',
    hemBg: '#23242D',
    pocketBg: '#32343E',
    stitch: 'rgba(164,138,104,0.5)',
    foldDark: 'rgba(12,12,18,0.6)',
    foldLight: 'rgba(176,148,116,0.3)',
    whisker: 'rgba(168,144,116,0.5)',
    washY: 0.42,
    washStrength: 0.9,
    verticalWash: true,
    kneeSeam: 'none',
  },
  male_m10: {
    kind: 'denim',
    edge: '#4A687C',
    mid: '#648397',
    center: '#7A9BAE',
    washInner: 'rgba(186,204,210,0.72)',
    washMid: 'rgba(122,150,164,0.4)',
    hemBg: '#4C6A7E',
    pocketBg: '#5B7A8E',
    stitch: 'rgba(192,178,148,0.54)',
    foldDark: 'rgba(26,42,54,0.46)',
    foldLight: 'rgba(190,208,214,0.3)',
    whisker: 'rgba(184,200,206,0.46)',
    washY: 0.36,
    washStrength: 0.8,
    verticalWash: true,
    kneeSeam: 'none',
  },
  male_m11: {
    kind: 'trouser',
    edge: '#18181B',
    mid: '#222226',
    center: '#28282C',
    washInner: 'rgba(65,65,70,0.32)',
    washMid: 'rgba(42,42,46,0.14)',
    hemBg: '#19191D',
    pocketBg: '#202024',
    stitch: 'rgba(72,72,78,0.45)',
    foldDark: 'rgba(6,6,8,0.62)',
    foldLight: 'rgba(102,102,110,0.2)',
    washStrength: 0.28,
    kneeSeam: 'none',
  },
  male_m12: {
    kind: 'denim',
    edge: '#7890A4',
    mid: '#9AAFC0',
    center: '#B2C5D4',
    washInner: 'rgba(224,234,240,0.68)',
    washMid: 'rgba(166,184,198,0.34)',
    hemBg: '#7A92A6',
    pocketBg: '#8CA2B4',
    stitch: 'rgba(196,190,174,0.52)',
    foldDark: 'rgba(46,64,78,0.4)',
    foldLight: 'rgba(228,236,242,0.34)',
    whisker: 'rgba(210,222,230,0.48)',
    washY: 0.34,
    washStrength: 0.72,
    kneeSeam: 'none',
  },
  male_m13: {
    kind: 'plaid_pajama',
    edge: '#28364C',
    mid: '#28364C',
    center: '#28364C',
    washInner: 'rgba(0,0,0,0)',
    washMid: 'rgba(0,0,0,0)',
    hemBg: '#1F2C40',
    pocketBg: '#28364C',
    stitch: 'rgba(200,196,184,0.38)',
    foldDark: 'rgba(10,16,26,0.48)',
    foldLight: 'rgba(220,224,230,0.2)',
    washStrength: 0,
  },
};

const TOP_BASE_COLORS: Record<AdultMaleOutfitId, string> = {
  male_m01: '#19191B',
  male_m02: '#B5A28A',
  male_m03: '#E5DCC7',
  male_m04: '#493A35',
  male_m05: '#BFC0C2',
  male_m06: '#999B9E',
  male_m07: '#202023',
  male_m08: '#294B83',
  male_m09: '#76513A',
  male_m10: '#486477',
  male_m11: '#B8A997',
  male_m12: '#E6DCC6',
  male_m13: '#202E48',
};

const JACKET_INNER_COLORS: Partial<Record<AdultMaleOutfitId, string>> = {
  male_m02: '#E9DFCD',
  male_m08: '#E8E8E5',
  male_m09: '#202022',
  male_m10: '#E8E6E0',
};

const SHORT_SLEEVE_IDS = new Set<AdultMaleOutfitId>(['male_m01', 'male_m07', 'male_m08', 'male_m12']);
const OPEN_JACKET_IDS = new Set<AdultMaleOutfitId>(['male_m02', 'male_m09', 'male_m10']);
const HOODIE_IDS = new Set<AdultMaleOutfitId>(['male_m06']);

export function createAdultMaleTextureSet(
  kit: ReturnType<typeof createStudioKit>,
  outfitId: AdultMaleOutfitId
): AdultMaleTextureSet {
  const created: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    created.push(t);
    return t;
  };
  let skinHex = '#ecc0a3';
  const base = TOP_BASE_COLORS[outfitId];
  const pal = BOTTOM_PALETTES[outfitId];
  const shoeSpec = ADULT_MALE_SHOE_SPECS[outfitId];

  // Bump maps
  const fabricBump = track(
    kit.canvasTex(
      128,
      128,
      (g, w, h) => {
        g.fillStyle = '#808080';
        g.fillRect(0, 0, w, h);
        const step = outfitId === 'male_m03' ? 5 : outfitId === 'male_m11' ? 3 : 4;
        for (let x = 0; x < w; x += step) {
          g.fillStyle = x % (step * 2) === 0 ? '#949494' : '#707070';
          g.fillRect(x, 0, 1.5, h);
        }
        if (outfitId === 'male_m03' || outfitId === 'male_m11' || outfitId === 'male_m04') {
          for (let y = 0; y < h; y += step) {
            g.fillStyle = 'rgba(155,155,155,0.4)';
            g.fillRect(0, y, w, 1.3);
          }
        }
      },
      true
    )
  );

  const denimBump = track(
    kit.canvasTex(
      128,
      128,
      (g, w, h) => {
        g.fillStyle = '#808080';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#999999';
        g.lineWidth = 1.4;
        for (let i = -h; i < w + h; i += 4) {
          g.beginPath();
          g.moveTo(i, 0);
          g.lineTo(i + h * 0.65, h);
          g.stroke();
        }
      },
      true
    )
  );

  const innerBump = track(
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
    )
  );

  const paintTopFront = (g: CanvasRenderingContext2D, w: number, h: number, sHex: string) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    if (outfitId === 'male_m01') {
      fillGrain(g, w, h, 101, 0.025, 'cotton');
      drawCrewNeck(g, w * 0.5, sHex, '#262629', { ribColor: 'rgba(255,255,255,0.08)' });
      drawDrapeFolds(g, w, h, true, 0.9);
      g.strokeStyle = 'rgba(255,255,255,0.08)';
      g.lineWidth = 2;
      g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(0, h - 18);
      g.lineTo(w, h - 18);
      g.stroke();
      g.setLineDash([]);
      return;
    }

    if (outfitId === 'male_m02') {
      // Beige open blouson jacket revealing cream shirt & brown tie in center opening!
      fillGrain(g, w, h, 202, 0.028, 'cotton');
      drawDrapeFolds(g, w, h, true, 0.92);
      // Center open front revealing cream shirt #E9DFCD
      g.fillStyle = '#E9DFCD';
      g.fillRect(190, 0, 132, h);
      // Shirt placket & subtle fold shadow
      g.fillStyle = 'rgba(110,92,72,0.16)';
      g.fillRect(249, 0, 14, h);
      // Zipper metal edges on beige jacket flaps
      g.fillStyle = '#8b8378';
      g.fillRect(184, 0, 6, h - 18);
      g.fillRect(322, 0, 6, h - 18);
      // Jacket vertical hem seam & welt side pockets
      g.strokeStyle = 'rgba(90,74,56,0.34)';
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(118, 286);
      g.lineTo(94, 412);
      g.moveTo(394, 286);
      g.lineTo(418, 412);
      g.stroke();
      drawCrewNeck(g, w * 0.5, sHex, '#E9DFCD', { oW: 54, oD: 42, sW: 38, sD: 30 });
      // Subtle jacket bottom rib band
      g.fillStyle = '#A4927A';
      g.fillRect(0, h - 38, 184, 38);
      g.fillRect(328, h - 38, 184, 38);
      return;
    }

    if (outfitId === 'male_m03') {
      fillGrain(g, w, h, 303, 0.048, 'knit');
      drawM03BigNumber7(g);
      drawRib(g, 0, h - 46, w, 46, '#D8CEB7', 'rgba(92,80,62,0.22)', 'rgba(255,252,240,0.22)', 6);
      drawCrewNeck(g, w * 0.5, sHex, '#D8CEB7', { ribColor: 'rgba(92,80,62,0.26)', oW: 86, oD: 76 });
      drawDrapeFolds(g, w, h, true, 0.72);
      return;
    }

    if (outfitId === 'male_m04') {
      drawPlaidCheck(
        g,
        w,
        h,
        '#493A35',
        [
          { color: 'rgba(41, 50, 62, 0.72)', offset: 0, width: 32 },
          { color: 'rgba(98, 76, 66, 0.52)', offset: 36, width: 22 },
        ],
        [
          { color: 'rgba(138, 118, 98, 0.42)', offset: 14, width: 2 },
          { color: 'rgba(30, 36, 48, 0.65)', offset: 48, width: 2 },
        ],
        64
      );
      fillGrain(g, w, h, 404, 0.028, 'cotton');
      // Center button placket & dark buttons
      g.fillStyle = 'rgba(22,18,16,0.28)';
      g.fillRect(242, 62, 28, h - 62);
      for (let by = 104; by < h - 30; by += 66) {
        g.fillStyle = '#242022';
        g.beginPath();
        g.arc(256, by, 6.5, 0, Math.PI * 2);
        g.fill();
      }
      drawCrewNeck(g, w * 0.5, sHex, '#382C29', { oW: 68, oD: 62, sW: 48, sD: 42 });
      drawDrapeFolds(g, w, h, true, 0.8);
      return;
    }

    if (outfitId === 'male_m05') {
      // Heather grey sweatshirt #BFC0C2 with dark charcoal curved side panels #28292C & diagonal raglan seams
      fillGrain(g, w, h, 505, 0.036, 'fleece');
      // Curved side dark panels under arms
      g.fillStyle = '#28292C';
      g.beginPath();
      g.moveTo(0, 110);
      g.quadraticCurveTo(96, 260, 74, h - 46);
      g.lineTo(0, h - 46);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(w, 110);
      g.quadraticCurveTo(w - 96, 260, w - 74, h - 46);
      g.lineTo(w, h - 46);
      g.closePath();
      g.fill();
      // Diagonal raglan shoulder seam stitching
      g.strokeStyle = '#525358';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(164, 0);
      g.lineTo(0, 162);
      g.moveTo(w - 164, 0);
      g.lineTo(w, 162);
      g.stroke();
      // Tiny minimal original micro-text at upper center chest
      g.fillStyle = '#38393E';
      g.font = '700 13px "Plus Jakarta Sans", sans-serif';
      g.textAlign = 'center';
      g.fillText('KIBO', w * 0.5, 116);
      g.font = '600 10px "Plus Jakarta Sans", sans-serif';
      g.fillText('UNLIMITED', w * 0.5, 130);
      drawRib(g, 0, h - 46, w, 46, '#B0B1B5', 'rgba(60,62,68,0.2)', 'rgba(255,255,255,0.22)', 6);
      drawCrewNeck(g, w * 0.5, sHex, '#AAACB0', { ribColor: 'rgba(60,62,68,0.28)' });
      drawDrapeFolds(g, w, h, true, 0.72);
      return;
    }

    if (outfitId === 'male_m06') {
      fillGrain(g, w, h, 606, 0.044, 'fleece');
      // Pullover hoodie neck crossover
      g.fillStyle = '#85878B';
      g.beginPath();
      g.moveTo(170, 0);
      g.quadraticCurveTo(256, 86, 342, 0);
      g.closePath();
      g.fill();
      g.fillStyle = sHex;
      g.beginPath();
      g.moveTo(222, 0);
      g.quadraticCurveTo(256, 38, 290, 0);
      g.closePath();
      g.fill();
      // Kangaroo pocket
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.beginPath();
      g.moveTo(132, 298);
      g.lineTo(380, 298);
      g.lineTo(426, 448);
      g.lineTo(86, 448);
      g.closePath();
      g.fill();
      g.fillStyle = '#999B9E';
      g.beginPath();
      g.moveTo(134, 292);
      g.lineTo(378, 292);
      g.lineTo(422, 442);
      g.lineTo(90, 442);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(60,62,66,0.45)';
      g.lineWidth = 2.4;
      g.setLineDash([6, 4]);
      g.stroke();
      g.setLineDash([]);
      drawRib(g, 0, h - 46, w, 46, '#8B8D91', 'rgba(42,42,46,0.28)', 'rgba(255,255,255,0.14)', 6);
      drawDrapeFolds(g, w, h, true, 0.85);
      return;
    }

    if (outfitId === 'male_m07') {
      // Mineral-washed charcoal black tee + original red spider graphic
      const wash = g.createRadialGradient(w * 0.5, h * 0.42, 24, w * 0.5, h * 0.42, 290);
      wash.addColorStop(0, 'rgba(68,68,74,0.34)');
      wash.addColorStop(1, 'rgba(24,24,27,0)');
      g.fillStyle = wash;
      g.fillRect(0, 0, w, h);
      fillGrain(g, w, h, 707, 0.036, 'cotton');
      drawM07RedSpiderGraphic(g, w * 0.5, 224);
      drawCrewNeck(g, w * 0.5, sHex, '#2D2D32', { ribColor: 'rgba(255,255,255,0.08)' });
      drawDrapeFolds(g, w, h, true, 0.82);
      return;
    }

    if (outfitId === 'male_m08') {
      fillGrain(g, w, h, 808, 0.028, 'cotton');
      drawM08BlueSkylineGraphic(g, w * 0.5, 232);
      // White inner tee peeking cleanly at crew neck & subtle bottom band
      drawCrewNeck(g, w * 0.5, sHex, '#224072', { innerColor: '#E8E8E5', oW: 88, oD: 78, sW: 48, sD: 42 });
      drawDrapeFolds(g, w, h, true, 0.78);
      return;
    }

    if (outfitId === 'male_m09') {
      // Brown brushed suede zip jacket #76513A over black inner tee #202022
      fillGrain(g, w, h, 909, 0.06, 'suede');
      drawDrapeFolds(g, w, h, true, 0.9);
      // Center open black inner shirt
      g.fillStyle = '#202022';
      g.fillRect(204, 0, 104, h);
      // Crisp tiny white half-zip pull detail at inner neck (visible in photo 10)
      g.fillStyle = '#E8E6E0';
      g.beginPath();
      g.moveTo(246, 22);
      g.lineTo(266, 22);
      g.lineTo(256, 56);
      g.closePath();
      g.fill();
      // Silver zipper teeth along both jacket front edges
      g.fillStyle = '#B8BEC6';
      g.fillRect(198, 0, 7, h - 22);
      g.fillRect(307, 0, 7, h - 22);
      // Horizontal chest yoke seam + left chest zip pocket
      g.strokeStyle = 'rgba(42,24,14,0.5)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, 142);
      g.lineTo(198, 142);
      g.moveTo(314, 142);
      g.lineTo(w, 142);
      g.stroke();
      g.fillStyle = '#9EA4AC';
      g.fillRect(338, 162, 118, 5);
      g.fillRect(350, 164, 12, 12);
      // Brown ribbed waist hem
      drawRib(g, 0, h - 46, 198, 46, '#5D3D2B', 'rgba(30,16,8,0.34)', 'rgba(200,150,115,0.14)', 6);
      drawRib(g, 314, h - 46, 198, 46, '#5D3D2B', 'rgba(30,16,8,0.34)', 'rgba(200,150,115,0.14)', 6);
      drawCrewNeck(g, w * 0.5, sHex, '#202022', { oW: 52, oD: 38, sW: 34, sD: 26 });
      return;
    }

    if (outfitId === 'male_m10') {
      // Vintage washed slate-blue denim jacket #486477 open over white inner tee
      const wash = g.createLinearGradient(0, 0, w, 0);
      wash.addColorStop(0, '#3C5465');
      wash.addColorStop(0.25, '#557388');
      wash.addColorStop(0.75, '#557388');
      wash.addColorStop(1, '#3C5465');
      g.fillStyle = wash;
      g.fillRect(0, 0, w, h);
      fillGrain(g, w, h, 1010, 0.04, 'cotton');
      // White inner tee visible down center opening
      g.fillStyle = '#E8E6E0';
      g.fillRect(194, 0, 124, h);
      // Twin buttoned chest flap pockets & vertical seams
      for (const px of [58, 344]) {
        g.strokeStyle = 'rgba(186,176,148,0.68)';
        g.lineWidth = 2.6;
        g.strokeRect(px, 142, 110, 96);
        g.fillStyle = '#4B677B';
        g.fillRect(px, 142, 110, 34);
        g.strokeRect(px, 142, 110, 34);
        g.fillStyle = '#C4C8CE';
        g.beginPath();
        g.arc(px + 55, 166, 7, 0, Math.PI * 2);
        g.fill();
        // Vertical trucker pleat seam below pocket
        g.beginPath();
        g.moveTo(px + 28, 238);
        g.lineTo(px + 28, h - 38);
        g.moveTo(px + 82, 238);
        g.lineTo(px + 82, h - 38);
        g.stroke();
      }
      // Front metal jacket buttons along opening edge
      for (const by of [96, 174, 256, 338, 418]) {
        g.fillStyle = '#C8CCD2';
        g.strokeStyle = '#484D54';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(178, by, 8.5, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      drawCrewNeck(g, w * 0.5, sHex, '#E8E6E0', { oW: 58, oD: 48, sW: 42, sD: 34 });
      drawDrapeFolds(g, w, h, true, 0.72);
      return;
    }

    if (outfitId === 'male_m11') {
      // Relaxed beige linen button-up shirt #B8A997
      fillGrain(g, w, h, 1111, 0.044, 'linen');
      // Left chest patch pocket (viewer's right)
      g.fillStyle = 'rgba(164,148,130,0.34)';
      g.fillRect(324, 146, 108, 116);
      g.strokeStyle = 'rgba(116,102,86,0.44)';
      g.lineWidth = 2;
      g.strokeRect(324, 146, 108, 116);
      // Center button placket & pearlescent buttons
      g.fillStyle = 'rgba(130,116,98,0.16)';
      g.fillRect(240, 68, 32, h - 68);
      for (let by = 108; by < h - 36; by += 68) {
        g.fillStyle = '#EFECE4';
        g.strokeStyle = '#9D8E7B';
        g.lineWidth = 1.6;
        g.beginPath();
        g.arc(256, by, 6.2, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      drawCrewNeck(g, w * 0.5, sHex, '#A59682', { oW: 68, oD: 60, sW: 46, sD: 40 });
      drawDrapeFolds(g, w, h, true, 0.88);
      return;
    }

    if (outfitId === 'male_m12') {
      drawM12JerseyFront(g, w, h, sHex);
      return;
    }

    // male_m13: relaxed deep navy jersey homewear long-sleeve top #202E48
    fillGrain(g, w, h, 1301, 0.03, 'cotton');
    drawCrewNeck(g, w * 0.5, sHex, '#1A263D', { ribColor: 'rgba(255,255,255,0.08)' });
    drawDrapeFolds(g, w, h, true, 0.92);
  };

  const torsoFront = track(kit.canvasTex(512, 512, (g, w, h) => paintTopFront(g, w, h, skinHex)));

  const torsoBack = track(
    kit.canvasTex(512, 512, (g, w, h) => {
      if (outfitId === 'male_m04') {
        drawPlaidCheck(
          g,
          w,
          h,
          '#493A35',
          [
            { color: 'rgba(41, 50, 62, 0.72)', offset: 0, width: 32 },
            { color: 'rgba(98, 76, 66, 0.52)', offset: 36, width: 22 },
          ],
          [
            { color: 'rgba(138, 118, 98, 0.42)', offset: 14, width: 2 },
            { color: 'rgba(30, 36, 48, 0.65)', offset: 48, width: 2 },
          ],
          64
        );
      } else {
        g.fillStyle = base;
        g.fillRect(0, 0, w, h);
      }
      if (outfitId === 'male_m05') {
        g.fillStyle = '#28292C';
        g.beginPath();
        g.moveTo(0, 110);
        g.quadraticCurveTo(96, 260, 74, h - 46);
        g.lineTo(0, h - 46);
        g.closePath();
        g.fill();
        g.beginPath();
        g.moveTo(w, 110);
        g.quadraticCurveTo(w - 96, 260, w - 74, h - 46);
        g.lineTo(w, h - 46);
        g.closePath();
        g.fill();
        g.strokeStyle = '#525358';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(164, 0);
        g.lineTo(0, 162);
        g.moveTo(w - 164, 0);
        g.lineTo(w, 162);
        g.stroke();
        drawRib(g, 0, h - 46, w, 46, '#B0B1B5', 'rgba(60,62,68,0.2)', 'rgba(255,255,255,0.22)', 6);
      } else if (outfitId === 'male_m12') {
        g.fillStyle = '#26364E';
        g.fillRect(0, 0, w, 108);
        g.fillStyle = '#A84239';
        g.fillRect(0, 108, w, 14);
        fillGrain(g, w, h, 1213, 0.03, 'mesh');
        g.save();
        g.translate(w * 0.5, 294);
        g.scale(0.95, 1.18);
        g.font = '900 186px "Impact", "Arial Black", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineWidth = 14;
        g.strokeStyle = '#A84239';
        g.strokeText('23', 0, 0);
        g.lineWidth = 6;
        g.strokeStyle = '#E6DCC6';
        g.strokeText('23', 0, 0);
        g.fillStyle = '#26364E';
        g.fillText('23', 0, 0);
        g.restore();
      } else {
        const mode = outfitId === 'male_m03' ? 'knit' : outfitId === 'male_m11' ? 'linen' : outfitId === 'male_m09' ? 'suede' : 'cotton';
        fillGrain(g, w, h, 2000 + ADULT_MALE_OUTFIT_IDS.indexOf(outfitId), 0.035, mode);
      }
      // Subtle upper back yoke seam
      g.strokeStyle = 'rgba(0,0,0,0.2)';
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(0, 96);
      g.lineTo(w, 96);
      g.stroke();
      if (outfitId === 'male_m03' || outfitId === 'male_m06') {
        drawRib(g, 0, h - 46, w, 46, outfitId === 'male_m03' ? '#D8CEB7' : '#8B8D91');
      } else if (outfitId === 'male_m09') {
        drawRib(g, 0, h - 46, w, 46, '#5D3D2B');
      }
      drawDrapeFolds(g, w, h, false, 0.85);
    })
  );

  const torsoSide = track(
    kit.canvasTex(256, 512, (g, w, h) => {
      if (outfitId === 'male_m04') {
        drawPlaidCheck(
          g,
          w,
          h,
          '#493A35',
          [
            { color: 'rgba(41, 50, 62, 0.72)', offset: 0, width: 32 },
            { color: 'rgba(98, 76, 66, 0.52)', offset: 36, width: 22 },
          ],
          [{ color: 'rgba(138, 118, 98, 0.42)', offset: 14, width: 2 }],
          64
        );
      } else if (outfitId === 'male_m05') {
        g.fillStyle = '#28292C';
        g.fillRect(0, 0, w, h);
        fillGrain(g, w, h, 5052, 0.025, 'fleece');
      } else {
        g.fillStyle = base;
        g.fillRect(0, 0, w, h);
        fillGrain(g, w, h, 3000 + ADULT_MALE_OUTFIT_IDS.indexOf(outfitId), 0.032, outfitId === 'male_m09' ? 'suede' : 'cotton');
      }
      if (outfitId === 'male_m12') {
        g.fillStyle = '#26364E';
        g.fillRect(0, 0, w, 108);
        g.fillStyle = '#A84239';
        g.fillRect(0, 108, w, 14);
      }
      drawDrapeFolds(g, w, h, false, 0.78);
    })
  );

  const torsoTop = track(
    kit.canvasTex(256, 128, (g, w, h) => {
      g.fillStyle = outfitId === 'male_m12' ? '#26364E' : outfitId === 'male_m05' ? '#B8B9BC' : base;
      g.fillRect(0, 0, w, h);
    })
  );

  const paintSleeve = (g: CanvasRenderingContext2D, w: number, h: number, add23 = false) => {
    if (outfitId === 'male_m04') {
      drawPlaidCheck(
        g,
        w,
        h,
        '#493A35',
        [
          { color: 'rgba(41, 50, 62, 0.72)', offset: 0, width: 28 },
          { color: 'rgba(98, 76, 66, 0.52)', offset: 32, width: 18 },
        ],
        [{ color: 'rgba(138, 118, 98, 0.4)', offset: 12, width: 1.8 }],
        56
      );
    } else if (outfitId === 'male_m05') {
      g.fillStyle = '#BFC0C2';
      g.fillRect(0, 0, w, h);
      // Dark under-arm contrast stripe matching photo 05
      g.fillStyle = '#28292C';
      g.fillRect(0, h * 0.45, w * 0.28, h * 0.55);
      g.fillRect(w * 0.72, h * 0.45, w * 0.28, h * 0.55);
      drawRib(g, 0, h - 32, w, 32, '#ACAEB2');
    } else {
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      const mode = outfitId === 'male_m03' ? 'knit' : outfitId === 'male_m11' ? 'linen' : outfitId === 'male_m09' ? 'suede' : outfitId === 'male_m12' ? 'mesh' : 'cotton';
      fillGrain(g, w, h, 4000 + ADULT_MALE_OUTFIT_IDS.indexOf(outfitId), 0.036, mode);
    }

    if (add23) {
      g.save();
      g.translate(w * 0.5, h * 0.56);
      g.scale(0.88, 1.12);
      g.font = '900 104px "Impact", "Arial Black", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 9;
      g.strokeStyle = '#A84239';
      g.strokeText('23', 0, 0);
      g.lineWidth = 4;
      g.strokeStyle = '#E6DCC6';
      g.strokeText('23', 0, 0);
      g.fillStyle = '#26364E';
      g.fillText('23', 0, 0);
      g.restore();
    }

    if (outfitId === 'male_m03') drawRib(g, 0, h - 32, w, 32, '#D8CEB7');
    if (outfitId === 'male_m06') drawRib(g, 0, h - 32, w, 32, '#8B8D91');
    if (outfitId === 'male_m09') drawRib(g, 0, h - 34, w, 34, '#5D3D2B');
    if (outfitId === 'male_m11') {
      g.fillStyle = '#A89986';
      g.fillRect(0, h - 38, w, 38);
      g.strokeStyle = 'rgba(92,80,66,0.4)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, h - 38);
      g.lineTo(w, h - 38);
      g.stroke();
    }
    const sh = g.createLinearGradient(0, 0, w, 0);
    sh.addColorStop(0, 'rgba(0,0,0,0.16)');
    sh.addColorStop(0.5, 'rgba(255,255,255,0.04)');
    sh.addColorStop(1, 'rgba(0,0,0,0.16)');
    g.fillStyle = sh;
    g.fillRect(0, 0, w, h);
  };

  const sleeveMain = track(kit.canvasTex(256, 256, (g, w, h) => paintSleeve(g, w, h, false)));
  const sleeveLeft = outfitId === 'male_m12' ? track(kit.canvasTex(256, 256, (g, w, h) => paintSleeve(g, w, h, true))) : sleeveMain;
  const sleeveRight = outfitId === 'male_m12' ? track(kit.canvasTex(256, 256, (g, w, h) => paintSleeve(g, w, h, true))) : sleeveMain;
  const sleeveTop = track(
    kit.canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = outfitId === 'male_m12' ? '#E6DCC6' : base;
      g.fillRect(0, 0, w, h);
    })
  );

  // Separate inner layer textures for M02, M08, M09, M10
  const innerColor = JACKET_INNER_COLORS[outfitId];
  const makeInnerTex = (isFront: boolean) =>
    innerColor
      ? track(
          kit.canvasTex(256, 256, (g, w, h) => {
            g.fillStyle = innerColor;
            g.fillRect(0, 0, w, h);
            fillGrain(g, w, h, 7700 + ADULT_MALE_OUTFIT_IDS.indexOf(outfitId), 0.026, 'cotton');
            if (isFront) {
              if (outfitId === 'male_m02') {
                // Button-up cream shirt placket + pocket
                g.fillStyle = 'rgba(130,112,92,0.16)';
                g.fillRect(118, 0, 20, h);
                for (let by = 52; by < h - 20; by += 40) {
                  g.fillStyle = '#d4c9b8';
                  g.beginPath();
                  g.arc(128, by, 3.5, 0, Math.PI * 2);
                  g.fill();
                }
              }
              drawCrewNeck(g, w * 0.5, skinHex, innerColor === '#202022' ? '#2c2c30' : '#d8d6cf', {
                oW: 44,
                oD: 38,
                sW: 28,
                sD: 24,
              });
            }
            drawDrapeFolds(g, w, h, isFront, 0.55);
          })
        )
      : undefined;

  const innerFront = makeInnerTex(true);
  const innerBack = makeInnerTex(false);
  const innerSide = makeInnerTex(false);
  const innerSleeve =
    outfitId === 'male_m08'
      ? track(
          kit.canvasTex(256, 256, (g, w, h) => {
            g.fillStyle = '#E8E8E5';
            g.fillRect(0, 0, w, h);
            fillGrain(g, w, h, 8081, 0.024, 'cotton');
            drawRib(g, 0, h - 30, w, 30, '#DDDDD9', 'rgba(120,120,120,0.2)', 'rgba(255,255,255,0.25)', 5);
          })
        )
      : undefined;

  const collarTex = track(
    kit.canvasTex(256, 128, (g, w, h) => {
      if (outfitId === 'male_m04') {
        drawPlaidCheck(
          g,
          w,
          h,
          '#493A35',
          [{ color: 'rgba(41, 50, 62, 0.7)', offset: 0, width: 22 }],
          [{ color: 'rgba(138, 118, 98, 0.45)', offset: 10, width: 2 }],
          44
        );
      } else {
        g.fillStyle = outfitId === 'male_m02' ? '#B5A28A' : base;
        g.fillRect(0, 0, w, h);
        fillGrain(g, w, h, 5500 + ADULT_MALE_OUTFIT_IDS.indexOf(outfitId), 0.032, outfitId === 'male_m09' ? 'suede' : 'cotton');
      }
      g.strokeStyle = 'rgba(0,0,0,0.2)';
      g.lineWidth = 3;
      g.strokeRect(3, 3, w - 6, h - 6);
    })
  );

  const hoodTex = HOODIE_IDS.has(outfitId)
    ? track(
        kit.canvasTex(256, 256, (g, w, h) => {
          g.fillStyle = '#999B9E';
          g.fillRect(0, 0, w, h);
          fillGrain(g, w, h, 6061, 0.046, 'fleece');
          const hg = g.createLinearGradient(0, 0, 0, h);
          hg.addColorStop(0, 'rgba(255,255,255,0.1)');
          hg.addColorStop(1, 'rgba(0,0,0,0.16)');
          g.fillStyle = hg;
          g.fillRect(0, 0, w, h);
        })
      )
    : undefined;

  // Chocolate brown tie with subtle pale diamond dots (M02)
  const tieTex =
    outfitId === 'male_m02'
      ? track(
          kit.canvasTex(128, 256, (g, w, h) => {
            g.fillStyle = '#665044';
            g.fillRect(0, 0, w, h);
            const tg = g.createLinearGradient(0, 0, w, 0);
            tg.addColorStop(0, 'rgba(0,0,0,0.16)');
            tg.addColorStop(0.5, 'rgba(255,240,220,0.14)');
            tg.addColorStop(1, 'rgba(0,0,0,0.18)');
            g.fillStyle = tg;
            g.fillRect(0, 0, w, h);
            for (let y = 44; y < h - 24; y += 54) {
              g.fillStyle = '#E8DFD2';
              g.beginPath();
              g.moveTo(w * 0.5, y - 5);
              g.lineTo(w * 0.5 + 5, y);
              g.lineTo(w * 0.5, y + 5);
              g.lineTo(w * 0.5 - 5, y);
              g.closePath();
              g.fill();
              g.fillStyle = '#3c2d25';
              g.fillRect(w * 0.5 - 1.5, y - 1.5, 3, 3);
            }
          })
        )
      : undefined;

  // Plain royal-blue cotton baseball cap texture (M08, ZERO brand logos)
  const capTex =
    outfitId === 'male_m08'
      ? track(
          kit.canvasTex(256, 256, (g, w, h) => {
            g.fillStyle = '#244A9A';
            g.fillRect(0, 0, w, h);
            fillGrain(g, w, h, 8089, 0.036, 'cotton');
            g.strokeStyle = 'rgba(20, 38, 86, 0.45)';
            g.lineWidth = 2.5;
            for (let x = 32; x < w; x += 64) {
              g.beginPath();
              g.moveTo(x, 0);
              g.lineTo(x, h);
              g.stroke();
            }
          })
        )
      : undefined;

  // Bottom textures
  const waistFront = track(kit.canvasTex(512, 256, (g, w, h) => drawBottomWaistFront(g, w, h, pal)));
  const waistBack = track(kit.canvasTex(512, 256, (g, w, h) => drawBottomBase(g, w, h, pal, 0.4)));
  const waistSide = track(kit.canvasTex(256, 256, (g, w, h) => drawBottomBase(g, w, h, pal, 0.32)));
  const legFront = track(kit.canvasTex(512, 1024, (g, w, h) => drawBottomLegFront(g, w, h, pal)));
  const legSide = track(kit.canvasTex(256, 1024, (g, w, h) => drawBottomLegSide(g, w, h, pal)));
  const legBack = track(kit.canvasTex(512, 1024, (g, w, h) => drawBottomLegBack(g, w, h, pal)));

  // Footwear textures
  const shoeUpper = track(
    kit.canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = shoeSpec.upperBg;
      g.fillRect(0, 0, w, h);
      fillGrain(g, w, h, 9100 + ADULT_MALE_OUTFIT_IDS.indexOf(outfitId), 0.032, 'cotton');
      if (shoeSpec.stripeStyle === 'chunky') {
        g.fillStyle = '#787C82';
        g.fillRect(0, 26, w, 24);
        g.fillStyle = '#232428';
        g.fillRect(0, 56, w, 12);
      }
    })
  );

  const shoeSide = track(
    kit.canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = shoeSpec.sideBg;
      g.fillRect(0, 0, w, h);
      fillGrain(g, w, h, 9200 + ADULT_MALE_OUTFIT_IDS.indexOf(outfitId), 0.03, 'cotton');
      if (shoeSpec.stripeColor && shoeSpec.stripeStyle === 'triple') {
        g.fillStyle = shoeSpec.stripeColor;
        for (const ox of [72, 114, 156]) {
          g.beginPath();
          g.moveTo(ox, h - 38);
          g.lineTo(ox + 26, 68);
          g.lineTo(ox + 44, 68);
          g.lineTo(ox + 18, h - 38);
          g.closePath();
          g.fill();
        }
      } else if (shoeSpec.stripeColor && shoeSpec.stripeStyle === 'wave') {
        g.strokeStyle = shoeSpec.stripeColor;
        g.lineWidth = 22;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(32, 108);
        g.quadraticCurveTo(128, 178, 224, 96);
        g.stroke();
      } else if (shoeSpec.stripeColor && shoeSpec.stripeStyle === 'minimal') {
        g.fillStyle = shoeSpec.stripeColor;
        g.fillRect(58, h * 0.44, 140, 22);
      } else if (shoeSpec.stripeColor && shoeSpec.stripeStyle === 'chunky') {
        g.fillStyle = shoeSpec.stripeColor;
        g.beginPath();
        g.moveTo(22, h - 36);
        g.quadraticCurveTo(128, 48, 234, h - 36);
        g.lineTo(208, h - 22);
        g.quadraticCurveTo(128, 92, 48, h - 22);
        g.closePath();
        g.fill();
      }
    })
  );

  const shoeToe = track(
    kit.canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = shoeSpec.toeBg;
      g.fillRect(0, 0, w, h);
      fillGrain(g, w, h, 9300 + ADULT_MALE_OUTFIT_IDS.indexOf(outfitId), 0.025, 'cotton');
    })
  );

  return {
    outfitId,
    fabricBump,
    denimBump,
    innerBump,
    torsoFront,
    torsoBack,
    torsoSide,
    torsoTop,
    sleeveMain,
    sleeveLeft,
    sleeveRight,
    sleeveTop,
    innerFront,
    innerBack,
    innerSide,
    innerSleeve,
    collarTex,
    hoodTex,
    tieTex,
    capTex,
    waistFront,
    waistBack,
    waistSide,
    legFront,
    legSide,
    legBack,
    shoeUpper,
    shoeSide,
    shoeToe,
    setSkinColor: (hex: string) => {
      const safeHex = typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : '#ecc0a3';
      if (safeHex === skinHex) return;
      skinHex = safeHex;
      const canvas = torsoFront.image as HTMLCanvasElement | undefined;
      const ctx2d = canvas?.getContext?.('2d');
      if (ctx2d && canvas) {
        paintTopFront(ctx2d, canvas.width, canvas.height, safeHex);
        torsoFront.needsUpdate = true;
      }
      if (outfitId === 'male_m13') {
        const tc = shoeToe.image as HTMLCanvasElement | undefined;
        const tg = tc?.getContext?.('2d');
        if (tg && tc) {
          tg.fillStyle = safeHex;
          tg.fillRect(0, 0, tc.width, tc.height);
          shoeToe.needsUpdate = true;
        }
      }
    },
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}

// =============================================================================
// 3D MOUNTING ENGINE (ALL 13 OUTFITS, FULL PART MASK & R15 SKINNING)
// =============================================================================

export function mountAdultMaleOutfitOnBones(
  kit: ReturnType<typeof createStudioKit>,
  tex: AdultMaleTextureSet,
  opts: MountAdultMaleOptions
): MountedClothingHandle {
  const { outfitId } = tex;
  const { fitting, dims, bones, enableOutline, bodyProfile, r15Skeleton, skinRoot, partMask, clearanceBump } = opts;
  const safeProfile = sanitizeBodyProfile(bodyProfile ?? DEFAULT_BODY_PROFILE);
  const bodySpec = BODY_PROFILE_SPECS[safeProfile];
  const isFullMode = !partMask;
  const isOuter = OPEN_JACKET_IDS.has(outfitId) || HOODIE_IDS.has(outfitId);
  const isShortSleeve = SHORT_SLEEVE_IDS.has(outfitId);
  const hasSeparateInner = Boolean(tex.innerFront);
  const isM08 = outfitId === 'male_m08';
  const isM02 = outfitId === 'male_m02';

  const mountInner = isFullMode
    ? hasSeparateInner
    : Boolean(partMask?.inner_top || (partMask?.top && hasSeparateInner && isOuter));
  const mountTop = isFullMode
    ? true
    : Boolean(
        isOuter
          ? partMask?.outerwear
          : partMask?.top || partMask?.outerwear
      );
  const mountBottom = isFullMode ? true : Boolean(partMask?.bottom);
  const mountFootwear = isFullMode ? true : Boolean(partMask?.footwear);
  const mountNeckAcc = isFullMode ? isM02 : Boolean(partMask?.neck_accessory && isM02);
  const mountHeadAcc = isFullMode ? isM08 && Boolean(bones.head) : Boolean(partMask?.head_accessory && isM08 && bones.head);

  const extraClear = Math.max(0, clearanceBump ?? (partMask?.outerwear && !partMask?.top ? 0.022 : isOuter ? 0.014 : 0));
  const dimsEff: FlushFittingDims =
    extraClear > 0
      ? {
          ...dims,
          shirtW: dims.shirtW + extraClear * 2,
          shirtD: dims.shirtD + extraClear * 2,
          shirtTopLy: dims.shirtTopLy + extraClear * 0.35,
          innerSleeveW: dims.innerSleeveW + extraClear * 1.4,
          innerSleeveD: dims.innerSleeveD + extraClear * 1.4,
          outerSleeveW: dims.outerSleeveW + extraClear * 1.5,
          outerSleeveD: dims.outerSleeveD + extraClear * 1.5,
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
  const attach = (parent: THREE.Group, node: THREE.Object3D, slot?: string) => {
    node.userData.exportRole = 'clothing';
    if (slot) node.userData.kiboSlot = slot;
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

  const topRough = outfitId === 'male_m09' ? 0.94 : outfitId === 'male_m03' || outfitId === 'male_m06' ? 0.9 : outfitId === 'male_m10' ? 0.84 : 0.86;
  const topBumpScale = outfitId === 'male_m03' ? 0.015 : outfitId === 'male_m09' ? 0.012 : 0.008;
  const pantRough = BOTTOM_PALETTES[outfitId].kind === 'sweatpants' ? 0.92 : BOTTOM_PALETTES[outfitId].kind === 'trouser' ? 0.88 : 0.84;
  const pantBumpScale = BOTTOM_PALETTES[outfitId].kind === 'denim' ? 0.009 : 0.006;

  // ---------------------------------------------------------------------------
  // A. OPTIONAL SEPARATE INNER SHIRT LAYER (M02 cream shirt, M08 white LS, M09 black, M10 white)
  // ---------------------------------------------------------------------------
  if (mountInner && tex.innerFront && tex.innerBack && tex.innerSide) {
    const innerPad = 0.01;
    const iW = bodySpec.torso.w + innerPad;
    const iD = bodySpec.torso.d + innerPad;
    const iBot = isM08 ? -0.075 : -0.03; // M08 white inner peeks below royal-blue tee!
    const iTop = 1.045;
    const iH = iTop - iBot;
    const iMat = (map: THREE.CanvasTexture) =>
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map,
          bumpMap: tex.innerBump,
          bumpScale: 0.005,
          roughness: 0.85,
          metalness: 0.02,
        })
      );
    const iMats = [
      iMat(tex.innerSide),
      iMat(tex.innerSide),
      iMat(tex.innerSide),
      iMat(tex.innerSide),
      iMat(tex.innerFront),
      iMat(tex.innerBack),
    ];

    const innerGrp = new THREE.Group();
    innerGrp.name = `AdultMaleInnerTorso_${outfitId}`;
    innerGrp.userData.kiboZone = 'accent';

    const innerTorsoMesh = new THREE.Mesh(
      trackGeo(kit.RB(iW, iH, iD, Math.min(bodySpec.torso.r + 0.004, 0.028), 2)),
      iMats
    );
    innerTorsoMesh.position.y = (iTop + iBot) * 0.5;
    innerTorsoMesh.castShadow = true;
    innerTorsoMesh.receiveShadow = true;
    innerGrp.add(innerTorsoMesh);
    attach(bones.torso, innerGrp, isM08 ? 'inner_top' : 'top');

    // M08 white long-sleeve inner arms (shows cleanly under short blue outer sleeve!)
    if (isM08 && tex.innerSleeve) {
      const mInSl = iMat(tex.innerSleeve);
      for (const idx of [0, 1] as const) {
        const s = idx === 0 ? 1 : -1;
        if (r15Skeleton && skinRoot) {
          const bUpper = idx === 0 ? r15Skeleton.boneIndex.leftUpperArm : r15Skeleton.boneIndex.rightUpperArm;
          const bLower = idx === 0 ? r15Skeleton.boneIndex.leftLowerArm : r15Skeleton.boneIndex.rightLowerArm;
          const bHand = idx === 0 ? r15Skeleton.boneIndex.leftHand : r15Skeleton.boneIndex.rightHand;
          const slTop = dims.armTopLy + dims.innerSleevePad * 0.5;
          const slBot = dims.wristLy + 0.002;
          const span = Math.max(0.05, slTop - slBot);
          const ys = [slTop, slTop - span * 0.25, -0.36, -0.44, -0.51, -0.59, -0.78, -0.89, slBot]
            .sort((a, b) => b - a)
            .filter((ly, i, arr) => i === 0 || arr[i - 1] - ly > 0.004);
          const rings: LoftRingSpec[] = ys.map((ly) => {
            const elbowT = smoothstep(-0.39, -0.63, ly);
            const wristT = smoothstep(-0.88, -1.01, ly);
            return {
              y: dims.shoulderY + ly,
              cx: bodySpec.armPivotX * s,
              cz: 0,
              w: dims.innerSleeveW,
              d: dims.innerSleeveD,
              r: dims.innerSleeveR,
              v: clamp((ly - slBot) / span, 0, 1),
              weights: [
                { bone: bUpper, weight: 1 - elbowT },
                { bone: bLower, weight: Math.max(0, elbowT - wristT) },
                { bone: bHand, weight: wristT },
              ],
            };
          });
          const gIn = trackGeo(buildContinuousLimbGeometry(rings, { cornerHalfSegs: 2, topCapBevel: 0.006, bottomCapBevel: 0.003 }));
          const mIn = new THREE.SkinnedMesh(gIn, mInSl);
          mIn.name = `AdultMaleInnerSleeve_${outfitId}_${idx}`;
          mIn.castShadow = true;
          mIn.receiveShadow = true;
          mIn.frustumCulled = false;
          mIn.userData.kiboZone = 'accent';
          mIn.bind(r15Skeleton.skeleton, new THREE.Matrix4());
          if (outlineArg > 0) attachSkinnedOutline(mIn, kit.olMat(outlineArg));
          mIn.onBeforeRender = () => r15Skeleton.syncFromGroups(syncSkeletonGroups);
          attach(skinRoot, mIn, 'inner_top');
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // B. MAIN TOP / OUTERWEAR SHELL (skinned waist + 3D collars/hood/drawstrings)
  // ---------------------------------------------------------------------------
  if (mountTop) {
    const makeTopMat = (map: THREE.CanvasTexture) =>
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map,
          bumpMap: tex.fabricBump,
          bumpScale: topBumpScale,
          roughness: topRough,
          metalness: 0.02,
        })
      );
    const mFront = makeTopMat(tex.torsoFront);
    const mBack = makeTopMat(tex.torsoBack);
    const mSide = makeTopMat(tex.torsoSide);
    const mTop = makeTopMat(tex.torsoTop);
    const torsoMats = [mSide, mSide, mTop, mSide, mFront, mBack];

    const torsoGroup = new THREE.Group();
    torsoGroup.name = `AdultMaleTorso_${outfitId}`;
    torsoGroup.userData.kiboZone = 'primary';

    const topSlotName = isOuter ? 'outerwear' : 'top';

    if (r15Skeleton && skinRoot) {
      const bHips = r15Skeleton.boneIndex.hips;
      const bTorso = r15Skeleton.boneIndex.torso;
      const torsoYs = [dimsEff.shirtBotLy, 0.02, 0.08, 0.14, 0.42, 0.76, dimsEff.shirtTopLy]
        .filter((ly, i, arr) => i === 0 || ly > arr[i - 1] + 0.005);
      const rings: LoftRingSpec[] = torsoYs.map((ly) => {
        const wt = smoothstep(dimsEff.shirtBotLy + 0.01, 0.14, ly);
        return {
          y: bodySpec.hipsY + ly,
          cx: 0,
          cz: 0,
          w: dimsEff.shirtW,
          d: dimsEff.shirtD,
          r: dims.shirtBevel,
          v: clamp((ly - dimsEff.shirtBotLy) / dimsEff.shirtH, 0, 1),
          weights: [
            { bone: bTorso, weight: wt },
            { bone: bHips, weight: 1 - wt },
          ],
        };
      });
      const torsoGeo = trackGeo(
        buildContinuousLimbGeometry(rings, {
          cornerHalfSegs: 2,
          topCapBevel: Math.min(dims.shirtBevel * 0.55, 0.014),
          bottomCapBevel: 0.003,
        })
      );
      const torsoMesh = new THREE.SkinnedMesh(torsoGeo, torsoMats);
      torsoMesh.name = `AdultMaleTorsoShell_${outfitId}`;
      torsoMesh.castShadow = true;
      torsoMesh.receiveShadow = true;
      torsoMesh.frustumCulled = false;
      torsoMesh.userData.kiboZone = 'primary';
      torsoMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
      if (outlineArg > 0) attachSkinnedOutline(torsoMesh, kit.olMat(outlineArg));
      torsoMesh.onBeforeRender = () => r15Skeleton.syncFromGroups(syncSkeletonGroups);
      attach(skinRoot, torsoMesh, topSlotName);
    } else {
      const box = new THREE.Mesh(trackGeo(kit.RB(dimsEff.shirtW, dimsEff.shirtH, dimsEff.shirtD, dims.shirtBevel, 3)), torsoMats);
      box.position.y = dimsEff.shirtCenterY;
      box.castShadow = true;
      box.receiveShadow = true;
      torsoGroup.add(box);
    }

    // 3D Collar / Hood / Accent Details
    const topY = dimsEff.shirtTopLy;
    if (outfitId === 'male_m02' || outfitId === 'male_m04' || outfitId === 'male_m09' || outfitId === 'male_m10' || outfitId === 'male_m11') {
      const stand = kit.M(
        trackGeo(kit.RB(dimsEff.shirtW * 0.46, 0.068, dimsEff.shirtD * 0.54, 0.02, 2)),
        0xffffff,
        { map: tex.collarTex, roughness: topRough, outline: outlineArg * 0.55 }
      );
      stand.position.set(0, topY - 0.018, -0.02);
      torsoGroup.add(stand);

      for (const s of [-1, 1] as const) {
        const flap = kit.M(
          trackGeo(kit.RB(dimsEff.shirtW * 0.25, 0.026, 0.2, 0.008, 2)),
          0xffffff,
          { map: tex.collarTex, roughness: topRough, outline: outlineArg * 0.55 }
        );
        flap.position.set(dimsEff.shirtW * 0.175 * s, topY - 0.008, dimsEff.shirtD * 0.28);
        flap.rotation.set(0.46, -0.34 * s, -0.36 * s);
        torsoGroup.add(flap);
      }
    } else if (HOODIE_IDS.has(outfitId)) {
      // Layered 3D grey pullover hood behind neck + drawstrings with metal aglets
      const hoodMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: tex.hoodTex,
          bumpMap: tex.fabricBump,
          bumpScale: 0.009,
          roughness: 0.9,
          metalness: 0.02,
        })
      );
      const hoodRoll = new THREE.Mesh(
        trackGeo(kit.RB(dimsEff.shirtW * 0.66, 0.2, dimsEff.shirtD * 0.56, 0.06, 3)),
        hoodMat
      );
      hoodRoll.position.set(0, topY + 0.04, -dimsEff.shirtD * 0.25);
      hoodRoll.rotation.x = 0.24;
      hoodRoll.castShadow = true;
      hoodRoll.receiveShadow = true;
      torsoGroup.add(hoodRoll);

      const neckLoop = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.185, 0.032, 10, 22)),
        hoodMat
      );
      neckLoop.rotation.x = Math.PI * 0.5;
      neckLoop.scale.set(1.2, 0.92, 1);
      neckLoop.position.set(0, topY - 0.006, 0.01);
      torsoGroup.add(neckLoop);

      for (const s of [-1, 1] as const) {
        const stringMesh = kit.M(
          trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.28, 8)),
          0x8f9196,
          { roughness: 0.88 }
        );
        stringMesh.position.set(0.078 * s, topY - 0.145, dimsEff.shirtD * 0.515);
        stringMesh.rotation.z = 0.04 * s;
        torsoGroup.add(stringMesh);
        const aglet = kit.M(
          trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8)),
          0xb4b8be,
          { roughness: 0.3, metalness: 0.75 }
        );
        aglet.position.set(0.084 * s, topY - 0.285, dimsEff.shirtD * 0.515);
        torsoGroup.add(aglet);
      }
    } else {
      // Crisp 3D ribbed crewneck ring
      const rimColor =
        outfitId === 'male_m03'
          ? 0xd8ceb7
          : outfitId === 'male_m05'
          ? 0xaaacb0
          : outfitId === 'male_m12'
          ? 0xe6dcc6
          : outfitId === 'male_m13'
          ? 0x1a263d
          : outfitId === 'male_m08'
          ? 0x224072
          : 0x262629;
      const rim = kit.M(
        trackGeo(new THREE.TorusGeometry(0.175, 0.025, 10, 22)),
        rimColor,
        { roughness: topRough, bumpMap: tex.fabricBump, bumpScale: 0.006 }
      );
      rim.rotation.x = Math.PI * 0.5;
      rim.scale.set(1.18, 0.9, 1);
      rim.position.set(0, topY - 0.01, 0.016);
      torsoGroup.add(rim);
    }

    attach(bones.torso, torsoGroup, topSlotName);

    // Sleeves (short sleeve above elbow vs long sleeve flush to wrist)
    const makeSlMat = (map: THREE.CanvasTexture) =>
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map,
          bumpMap: tex.fabricBump,
          bumpScale: topBumpScale * 0.85,
          roughness: topRough,
          metalness: 0.02,
          ...(isM08 ? { polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 } : {}),
        })
      );
    const mSlPlain = makeSlMat(tex.sleeveMain);
    const mSlL = tex.sleeveLeft && tex.sleeveLeft !== tex.sleeveMain ? makeSlMat(tex.sleeveLeft) : mSlPlain;
    const mSlR = tex.sleeveRight && tex.sleeveRight !== tex.sleeveMain ? makeSlMat(tex.sleeveRight) : mSlPlain;
    const mSlTop = makeSlMat(tex.sleeveTop);

    for (const idx of [0, 1] as const) {
      const s = idx === 0 ? 1 : -1;
      const slMats = idx === 0 ? [mSlL, mSlPlain, mSlTop, mSlPlain, mSlPlain, mSlPlain] : [mSlPlain, mSlR, mSlTop, mSlPlain, mSlPlain, mSlPlain];
      const useW = isM08 ? dimsEff.outerSleeveW : dimsEff.innerSleeveW;
      const useD = isM08 ? dimsEff.outerSleeveD : dimsEff.innerSleeveD;
      const useR = isM08 ? dimsEff.outerSleeveR : dimsEff.innerSleeveR;
      const slTopLy = dimsEff.armTopLy + (isM08 ? dimsEff.outerSleevePad : dimsEff.innerSleevePad) * 0.5;
      const slBotLy = isShortSleeve ? -0.44 : dimsEff.wristLy + 0.002;
      const span = Math.max(0.05, slTopLy - slBotLy);

      if (r15Skeleton && skinRoot) {
        const bUpper = idx === 0 ? r15Skeleton.boneIndex.leftUpperArm : r15Skeleton.boneIndex.rightUpperArm;
        const bLower = idx === 0 ? r15Skeleton.boneIndex.leftLowerArm : r15Skeleton.boneIndex.rightLowerArm;
        const bHand = idx === 0 ? r15Skeleton.boneIndex.leftHand : r15Skeleton.boneIndex.rightHand;
        const ys = (isShortSleeve
          ? [slTopLy, slTopLy - span * 0.35, -0.32, -0.38, slBotLy]
          : [slTopLy, slTopLy - span * 0.16, -0.36, -0.44, -0.51, -0.59, -0.78, -0.89, slBotLy]
        )
          .sort((a, b) => b - a)
          .filter((ly, i, arr) => i === 0 || arr[i - 1] - ly > 0.004);
        const rings: LoftRingSpec[] = ys.map((ly) => {
          const elbowT = smoothstep(-0.39, -0.63, ly);
          const wristT = smoothstep(-0.88, -1.01, ly);
          return {
            y: dims.shoulderY + ly,
            cx: bodySpec.armPivotX * s,
            cz: 0,
            w: useW,
            d: useD,
            r: useR,
            v: clamp((ly - slBotLy) / span, 0, 1),
            weights: [
              { bone: bUpper, weight: 1 - elbowT },
              { bone: bLower, weight: Math.max(0, elbowT - wristT) },
              { bone: bHand, weight: wristT },
            ],
          };
        });
        const slGeo = trackGeo(
          buildContinuousLimbGeometry(rings, {
            cornerHalfSegs: 2,
            topCapBevel: Math.min(useR * 0.55, 0.01),
            bottomCapBevel: 0.003,
          })
        );
        const slMesh = new THREE.SkinnedMesh(slGeo, slMats);
        slMesh.name = `AdultMaleSleeve_${outfitId}_${idx}`;
        slMesh.castShadow = true;
        slMesh.receiveShadow = true;
        slMesh.frustumCulled = false;
        slMesh.userData.kiboZone = 'primary';
        slMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
        if (outlineArg > 0) attachSkinnedOutline(slMesh, kit.olMat(outlineArg));
        slMesh.onBeforeRender = () => r15Skeleton.syncFromGroups(syncSkeletonGroups);
        attach(skinRoot, slMesh, topSlotName);
      } else {
        const slH = isShortSleeve ? 0.36 : 0.52;
        const slMesh = new THREE.Mesh(trackGeo(kit.RB(useW, slH, useD, useR, 2)), slMats);
        slMesh.position.y = -slH * 0.48;
        slMesh.userData.kiboZone = 'primary';
        attach(bones.arms[idx], slMesh, topSlotName);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // C. SEPARATE CHOCOLATE BROWN TIE (M02 neck_accessory)
  // ---------------------------------------------------------------------------
  if (mountNeckAcc && tex.tieTex) {
    const tieGrp = new THREE.Group();
    tieGrp.name = 'AdultMaleTie_male_m02';
    tieGrp.userData.kiboZone = 'accent';
    const tieMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex.tieTex,
        roughness: 0.56,
        metalness: 0.06,
      })
    );
    const knot = new THREE.Mesh(trackGeo(kit.RB(0.088, 0.082, 0.064, 0.018, 2)), tieMat);
    knot.position.set(0, dimsEff.shirtTopLy - 0.085, dimsEff.shirtD * 0.525);
    tieGrp.add(knot);

    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.032, 0);
    bladeShape.lineTo(0.032, 0);
    bladeShape.lineTo(0.056, -0.52);
    bladeShape.lineTo(0, -0.61);
    bladeShape.lineTo(-0.056, -0.52);
    bladeShape.closePath();
    const bladeGeo = trackGeo(
      new THREE.ExtrudeGeometry(bladeShape, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2 })
    );
    const blade = new THREE.Mesh(bladeGeo, tieMat);
    blade.position.set(0, dimsEff.shirtTopLy - 0.125, dimsEff.shirtD * 0.52);
    blade.castShadow = true;
    tieGrp.add(blade);
    attach(bones.torso, tieGrp, 'neck_accessory');
  }

  // ---------------------------------------------------------------------------
  // D. OPTIONAL PLAIN ROYAL-BLUE BASEBALL CAP (M08 head_accessory, worn backwards)
  // ---------------------------------------------------------------------------
  if (mountHeadAcc && bones.head && tex.capTex) {
    const capGrp = new THREE.Group();
    capGrp.name = 'AdultMaleCap_male_m08';
    capGrp.userData.kiboZone = 'accent';
    const capMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex.capTex,
        bumpMap: tex.fabricBump,
        bumpScale: 0.006,
        roughness: 0.84,
        metalness: 0.02,
      })
    );
    // Clean fitted 6-panel crown seated flush on R15 head top (head default w=0.84, h=0.73, d=0.76)
    const crown = new THREE.Mesh(
      trackGeo(kit.RB(0.9, 0.34, 0.83, 0.14, 4)),
      capMat
    );
    crown.position.set(0, 0.62, 0.0);
    crown.castShadow = true;
    crown.receiveShadow = true;
    capGrp.add(crown);

    // Top button
    const btn = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.024, 12)), capMat);
    btn.position.set(0, 0.795, 0);
    capGrp.add(btn);

    // Curved brim pointing backward matching photo 08 (IMG_2691)
    const brim = new THREE.Mesh(
      trackGeo(kit.RB(0.68, 0.036, 0.42, 0.016, 3)),
      capMat
    );
    brim.position.set(0, 0.495, -0.44);
    brim.rotation.x = -0.14;
    brim.castShadow = true;
    capGrp.add(brim);

    // Subtle front adjuster strap arch (no logo)
    const strap = kit.M(
      trackGeo(kit.RB(0.26, 0.052, 0.036, 0.01, 2)),
      0x18346e,
      { roughness: 0.88 }
    );
    strap.position.set(0, 0.485, 0.42);
    capGrp.add(strap);

    attach(bones.head, capGrp, 'head_accessory');
  }

  // ---------------------------------------------------------------------------
  // E. WIDE PANTS / JEANS / SWEATPANTS / PAJAMA BOTTOMS
  // ---------------------------------------------------------------------------
  if (mountBottom) {
    const pal = BOTTOM_PALETTES[outfitId];
    const bBump = pal.kind === 'denim' ? tex.denimBump : tex.fabricBump;
    const makePantMat = (map: THREE.CanvasTexture) =>
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map,
          bumpMap: bBump,
          bumpScale: pantBumpScale,
          roughness: pantRough,
          metalness: 0.02,
        })
      );
    const mPantCap = trackMat(new THREE.MeshStandardMaterial({ color: new THREE.Color(pal.edge), roughness: 0.92 }));
    const mWaistF = makePantMat(tex.waistFront);
    const mWaistB = makePantMat(tex.waistBack);
    const mWaistS = makePantMat(tex.waistSide);

    const flushPelvisW = bodySpec.legPivotX * 2 + dims.legW - 0.003;
    const pelvisD = Math.min(dims.shirtD - 0.006, dims.legD - 0.002);
    const pelvis = new THREE.Mesh(
      trackGeo(kit.RB(flushPelvisW, 0.22, pelvisD, Math.min(dims.denimR, 0.026), 2)),
      [mWaistS, mWaistS, mPantCap, mPantCap, mWaistF, mWaistB]
    );
    pelvis.name = `AdultMalePelvis_${outfitId}`;
    pelvis.position.set(0, 0.02, 0);
    pelvis.castShadow = true;
    pelvis.receiveShadow = true;
    pelvis.userData.kiboZone = 'secondary';
    attach(bones.hips, pelvis, 'bottom');

    const mLegF = makePantMat(tex.legFront);
    const mLegS = makePantMat(tex.legSide);
    const mLegB = makePantMat(tex.legBack);
    const legMats = [mLegS, mLegS, mPantCap, mPantCap, mLegF, mLegB];

    for (const idx of [0, 1] as const) {
      const s = idx === 0 ? 1 : -1;
      if (r15Skeleton && skinRoot) {
        const bUpper = idx === 0 ? r15Skeleton.boneIndex.leftUpperLeg : r15Skeleton.boneIndex.rightUpperLeg;
        const bLower = idx === 0 ? r15Skeleton.boneIndex.leftLowerLeg : r15Skeleton.boneIndex.rightLowerLeg;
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
              { bone: bUpper, weight: Math.max(0, 1 - hipBlend - kneeT) },
              { bone: bLower, weight: Math.max(0, kneeT - ankleT) },
              { bone: bFoot, weight: ankleT },
            ],
          };
        });
        const legGeo = trackGeo(
          buildContinuousLimbGeometry(legRings, { cornerHalfSegs: 2, topCapBevel: 0.004, bottomCapBevel: 0.003 })
        );
        const legMesh = new THREE.SkinnedMesh(legGeo, legMats);
        legMesh.name = `AdultMaleLeg_${outfitId}_${idx}`;
        legMesh.castShadow = true;
        legMesh.receiveShadow = true;
        legMesh.frustumCulled = false;
        legMesh.userData.kiboZone = 'secondary';
        legMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
        if (outlineArg > 0) attachSkinnedOutline(legMesh, kit.olMat(outlineArg));
        legMesh.onBeforeRender = () => r15Skeleton.syncFromGroups(syncSkeletonGroups);
        attach(skinRoot, legMesh, 'bottom');
      } else {
        const th = new THREE.Mesh(trackGeo(kit.RB(dims.legW, 0.58, dims.legD, dims.denimR, 2)), legMats);
        th.position.y = -0.285;
        th.userData.kiboZone = 'secondary';
        attach(bones.legs[idx], th, 'bottom');
        const shH = 0.46 + fitting.hemStack;
        const sh = new THREE.Mesh(trackGeo(kit.RB(dims.legW, shH, dims.legD, dims.denimR, 2)), legMats);
        sh.position.y = -0.215 - fitting.hemStack * 0.5;
        sh.userData.kiboZone = 'secondary';
        attach(bones.knees[idx], sh, 'bottom');
      }
    }
  }

  // ---------------------------------------------------------------------------
  // F. FOOTWEAR (GROUNDED FLUSH AT bodySpec.footSoleBottomY; M13 = OPEN SLIDES!)
  // ---------------------------------------------------------------------------
  if (mountFootwear) {
    const shoeSpec = ADULT_MALE_SHOE_SPECS[outfitId];
    for (const idx of [0, 1] as const) {
      const shoeGroup = new THREE.Group();
      shoeGroup.name = `AdultMaleShoe_${outfitId}_${idx}`;
      shoeGroup.userData.kiboZone = 'accent';

      const ds = bodySpec.defaultShoe;
      const sc = Math.max(0.96, fitting.shoeScale);
      const soleH = ds.soleH * sc * (shoeSpec.soleHeightMult ?? 1);
      const upperH = ds.upperH * sc * 1.06;
      const soleCenterY = bodySpec.footSoleBottomY + soleH * 0.5;
      const upperCenterY = soleCenterY + soleH * 0.5 + upperH * 0.44;
      shoeGroup.position.set(0, 0, 0.032 * sc);

      const sole = kit.M(
        trackGeo(kit.RB(ds.soleW * sc, soleH, ds.soleD * sc, ds.soleR * sc, 2)),
        shoeSpec.soleColor,
        { roughness: shoeSpec.soleRoughness, metalness: 0.02, outline: outlineArg }
      );
      sole.position.set(0, soleCenterY, 0.016);
      shoeGroup.add(sole);

      if (shoeSpec.isSlideSandal) {
        // Authentic M13 matte-black house slides: separate contoured sole + wide arched strap + skin toes
        const skinToe = kit.M(
          trackGeo(kit.RB(ds.upperW * 0.78 * sc, upperH * 0.56, ds.upperD * 0.78 * sc, 0.035 * sc, 3)),
          0xffffff,
          { map: tex.shoeToe, roughness: 0.74 }
        );
        skinToe.position.set(0, soleCenterY + soleH * 0.5 + upperH * 0.24, 0.042 * sc);
        shoeGroup.add(skinToe);

        const strap = kit.M(
          trackGeo(kit.RB(ds.upperW * 0.98 * sc, upperH * 0.88, ds.upperD * 0.44 * sc, 0.026 * sc, 2)),
          shoeSpec.soleColor,
          { roughness: 0.84, outline: outlineArg }
        );
        strap.position.set(0, soleCenterY + soleH * 0.5 + upperH * 0.44, 0.015 * sc);
        shoeGroup.add(strap);
      } else {
        const welt = kit.M(
          trackGeo(kit.RB(ds.soleW * 0.975 * sc, 0.016 * sc, ds.soleD * 0.975 * sc, 0.006 * sc, 2)),
          shoeSpec.weltColor,
          { roughness: 0.74 }
        );
        welt.position.set(0, soleCenterY + soleH * 0.48, 0.016);
        shoeGroup.add(welt);

        const mUpperMain = trackMat(
          new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.shoeUpper, roughness: 0.72, metalness: 0.04 })
        );
        const mUpperSide = trackMat(
          new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.shoeSide, roughness: 0.72, metalness: 0.04 })
        );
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
          { map: tex.shoeToe, roughness: 0.7, outline: outlineArg * 0.7 }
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
      }

      attach(bones.feet[idx], shoeGroup, 'footwear');
    }
  }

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
