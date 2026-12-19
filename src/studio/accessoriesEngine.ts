import * as THREE from 'three';
import { type createStudioKit } from './engine';
import { type HeadConfig, getHeadMetrics, sampleHeadSurfaceByAngles, sanitizeHeadConfig } from './headEngine';
import { type ExternalHairConfig } from './gltfHairLoader';

type StudioKit = ReturnType<typeof createStudioKit>;

export interface AccessoryConfig {
  clips: boolean;
  bows: boolean;
  flowers: boolean;
  headband: boolean;
  bonnet: boolean;
  hat: boolean;
  headphones: boolean;
}

export const EMPTY_ACCESSORY_CONFIG: AccessoryConfig = {
  clips: false,
  bows: false,
  flowers: false,
  headband: false,
  bonnet: false,
  hat: false,
  headphones: false,
};

export const DEFAULT_ACCESSORY_CONFIG: AccessoryConfig = {
  ...EMPTY_ACCESSORY_CONFIG,
};

export interface HeadAnchorPoint {
  position: THREE.Vector3;
  rotationY?: number;
}

export interface HeadAccessoryAnchors {
  crownTopY: number;
  clipSlots: HeadAnchorPoint[];
  bowSlots: HeadAnchorPoint[];
  flowerSlots: HeadAnchorPoint[];
}

function computeHeadAccessoryAnchors(headConfig: HeadConfig): HeadAccessoryAnchors {
  const metrics = getHeadMetrics(headConfig);
  const pt = (azDeg: number, elDeg: number, offset: number) =>
    sampleHeadSurfaceByAngles(
      THREE.MathUtils.degToRad(azDeg),
      THREE.MathUtils.degToRad(elDeg),
      headConfig,
      offset
    );

  return {
    crownTopY: metrics.crownTopY,
    clipSlots: [
      { position: pt(-36, 36, 0.036), rotationY: -0.35 },
      { position: pt(-20, 40, 0.040), rotationY: -0.18 },
      { position: pt(26, 38, 0.038), rotationY: 0.24 },
      { position: pt(44, 30, 0.034), rotationY: 0.44 },
    ],
    bowSlots: [
      { position: pt(-68, 42, 0.044), rotationY: -0.75 },
      { position: pt(68, 42, 0.044), rotationY: 0.75 },
    ],
    flowerSlots: [
      { position: pt(-62, 24, 0.046), rotationY: -0.68 },
      { position: pt(62, 24, 0.046), rotationY: 0.68 },
    ],
  };
}

export const ACCESSORY_OPTIONS: Array<{
  key: keyof AccessoryConfig;
  label: string;
}> = [
  { key: 'clips', label: 'Jepit Rambut' },
  { key: 'bows', label: 'Pita' },
  { key: 'flowers', label: 'Bunga' },
  { key: 'headband', label: 'Bando' },
  { key: 'bonnet', label: 'Bonnet' },
  { key: 'hat', label: 'Topi' },
  { key: 'headphones', label: 'Headphone' },
];

export function sanitizeAccessoryConfig(cfg: Partial<AccessoryConfig> | undefined): AccessoryConfig {
  return {
    clips: cfg?.clips ?? DEFAULT_ACCESSORY_CONFIG.clips,
    bows: cfg?.bows ?? DEFAULT_ACCESSORY_CONFIG.bows,
    flowers: cfg?.flowers ?? DEFAULT_ACCESSORY_CONFIG.flowers,
    headband: cfg?.headband ?? DEFAULT_ACCESSORY_CONFIG.headband,
    bonnet: cfg?.bonnet ?? DEFAULT_ACCESSORY_CONFIG.bonnet,
    hat: cfg?.hat ?? DEFAULT_ACCESSORY_CONFIG.hat,
    headphones: cfg?.headphones ?? DEFAULT_ACCESSORY_CONFIG.headphones,
  };
}

const BONNET_PINK = 0xf8c8da;
const LACE_CREAM = 0xfeeff5;
const RIBBON_PINK = 0xf4b6cc;
const CLIP_PEACH = 0xeb9b8e;
const CLIP_YELLOW = 0xf4db82;
const CLIP_STAR_PINK = 0xf8b9ce;
const BLOUSE_WHITE = 0xfdfcfe;

function buildDaisy(
  kit: StudioKit,
  scale: number,
  track: <T extends { dispose: () => void }>(i: T) => T
): THREE.Group {
  const g = new THREE.Group();
  const centerGeo = track(kit.SPH(0.033 * scale, 10));
  const center = kit.M(centerGeo, 0xf6d358, { outline: 0.0025, roughness: 0.6 });
  center.position.z = 0.014 * scale;
  g.add(center);

  const petalGeo = track(kit.SPH(0.028 * scale, 10));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = kit.M(petalGeo, BLOUSE_WHITE, { outline: 0.002, roughness: 0.72 });
    p.scale.set(0.95, 1.32, 0.52);
    p.position.set(Math.cos(a) * 0.043 * scale, Math.sin(a) * 0.043 * scale, 0.006 * scale);
    p.rotation.z = a - Math.PI / 2;
    g.add(p);
  }
  return g;
}

function buildRibbonBow(
  kit: StudioKit,
  color: number,
  knotColor: number,
  scale: number,
  track: <T extends { dispose: () => void }>(i: T) => T
): THREE.Group {
  const g = new THREE.Group();
  const knotGeo = track(kit.SPH(0.035 * scale, 12));
  const knot = kit.M(knotGeo, knotColor, { outline: 0.0025, roughness: 0.62 });
  knot.scale.set(1.0, 0.9, 0.82);
  g.add(knot);

  const loopGeo = track(new THREE.TorusGeometry(0.052 * scale, 0.02 * scale, 10, 18));
  const tailGeo = track(kit.RB(0.032 * scale, 0.115 * scale, 0.015 * scale, 0.006, 2));

  for (const s of [-1, 1]) {
    const loop = kit.M(loopGeo, color, { outline: 0.0025, roughness: 0.65 });
    loop.position.set(s * 0.064 * scale, 0.01 * scale, 0);
    loop.scale.set(1.22, 0.86, 0.76);
    loop.rotation.z = s * 0.24;
    g.add(loop);

    const tail = kit.M(tailGeo, color, { outline: 0.002, roughness: 0.65 });
    tail.position.set(s * 0.044 * scale, -0.068 * scale, -0.008 * scale);
    tail.rotation.z = s * 0.36;
    g.add(tail);
  }
  return g;
}

function buildStarClip(
  kit: StudioKit,
  color: number,
  scale: number,
  track: <T extends { dispose: () => void }>(i: T) => T
): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  const outer = 0.068 * scale;
  const inner = 0.036 * scale;
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = track(
    new THREE.ExtrudeGeometry(shape, {
      depth: 0.018 * scale,
      bevelEnabled: true,
      bevelThickness: 0.006 * scale,
      bevelSize: 0.006 * scale,
      bevelSegments: 2,
    })
  );
  geo.center();
  const mesh = kit.M(geo, color, { outline: 0.0025, roughness: 0.45 });
  g.add(mesh);
  return g;
}

export interface BuiltAccessoriesResult {
  accessoryGroup: THREE.Group;
  dispose: () => void;
}

/**
 * Builds all enabled optional head accessories completely separated from hair geometry,
 * adapting dynamically to HeadConfig without requiring procedural hair.
 */
export function buildHeadAccessories(
  kit: StudioKit,
  fabricBump: THREE.Texture,
  rawHeadConfig: HeadConfig,
  rawAccessories: AccessoryConfig,
  externalConfig?: ExternalHairConfig | null
): BuiltAccessoriesResult {
  const headConfig = sanitizeHeadConfig(rawHeadConfig);
  const accessories = sanitizeAccessoryConfig(rawAccessories);
  const metrics = getHeadMetrics(headConfig);
  const anchors = computeHeadAccessoryAnchors(headConfig);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const accessoryGroup = new THREE.Group();
  const widthScale = metrics.halfW / 0.42;
  const depthScale = metrics.halfD / 0.38;
  const heightScale = metrics.halfH / 0.365;
  const hairClearanceFactor = externalConfig?.enabled ? 1.06 : 1.0;

  // ---------------- 1. HAIR CLIPS (Jepit Rambut) ----------------
  if (accessories.clips && anchors.clipSlots.length >= 4) {
    const ovalClipGeo = track(new THREE.TorusGeometry(0.044, 0.012, 8, 20));
    const slots = anchors.clipSlots;

    const c0 = kit.M(ovalClipGeo, CLIP_PEACH, { outline: 0.002, roughness: 0.42 });
    c0.scale.set(1.26, 0.74, 0.78);
    c0.position.copy(slots[0].position);
    c0.rotation.set(-0.18, slots[0].rotationY ?? -0.36, 0.48);
    accessoryGroup.add(c0);

    const c1 = kit.M(ovalClipGeo, CLIP_YELLOW, { outline: 0.002, roughness: 0.42 });
    c1.scale.set(1.22, 0.72, 0.78);
    c1.position.copy(slots[1].position);
    c1.rotation.set(-0.18, slots[1].rotationY ?? -0.20, 0.48);
    accessoryGroup.add(c1);

    const star = buildStarClip(kit, CLIP_STAR_PINK, 0.94, track);
    star.position.copy(slots[2].position);
    star.rotation.set(-0.18, slots[2].rotationY ?? 0.25, -0.18);
    accessoryGroup.add(star);

    const c3 = kit.M(ovalClipGeo, CLIP_YELLOW, { outline: 0.002, roughness: 0.42 });
    c3.scale.set(0.76, 0.58, 0.75);
    c3.position.copy(slots[3].position);
    c3.rotation.set(-0.14, slots[3].rotationY ?? 0.42, -0.34);
    accessoryGroup.add(c3);
  }

  // ---------------- 2. RIBBON BOWS (Pita) ----------------
  if (accessories.bows) {
    for (const slot of anchors.bowSlots) {
      const bow = buildRibbonBow(kit, RIBBON_PINK, 0xe99cb7, 0.90, track);
      bow.position.copy(slot.position);
      bow.rotation.y = slot.rotationY ?? 0;
      accessoryGroup.add(bow);
    }
  }

  // ---------------- 3. DAISY FLOWERS (Bunga) ----------------
  if (accessories.flowers) {
    for (const slot of anchors.flowerSlots) {
      const daisy = buildDaisy(kit, 0.88, track);
      daisy.position.copy(slot.position);
      daisy.rotation.y = slot.rotationY ?? 0;
      accessoryGroup.add(daisy);
    }
  }

  // ---------------- 4. HEADBAND (Bando) ----------------
  if (accessories.headband) {
    const bandPts: THREE.Vector3[] = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sideAngle = THREE.MathUtils.lerp(-Math.PI * 0.52, Math.PI * 0.52, t);
      const az = Math.sin(sideAngle) * 1.48;
      const el = Math.cos(sideAngle) * 1.48;
      const clearance = externalConfig?.enabled ? 0.056 : 0.026;
      const pt = sampleHeadSurfaceByAngles(az, el, headConfig, clearance);
      pt.z += 0.04;
      bandPts.push(pt);
    }
    const bandCurve = new THREE.CatmullRomCurve3(bandPts);
    const bandGeo = track(new THREE.TubeGeometry(bandCurve, 32, 0.032, 10, false));
    const bandMesh = kit.M(bandGeo, RIBBON_PINK, {
      outline: 0.003,
      roughness: 0.62,
      bumpMap: fabricBump,
      bumpScale: 0.005,
    });
    accessoryGroup.add(bandMesh);

    const sideBow = buildRibbonBow(kit, 0xf29ebc, 0xe480a6, 0.78, track);
    const bowAnchor = bandCurve.getPointAt(0.76);
    sideBow.position.copy(bowAnchor).add(new THREE.Vector3(0.02, 0.035, 0.025));
    sideBow.rotation.set(-0.2, 0.35, -0.38);
    accessoryGroup.add(sideBow);
  }

  // ---------------- 5. OPTIONAL BONNET (Bonnet Pink) ----------------
  if (accessories.bonnet) {
    const bonnetGroup = new THREE.Group();
    bonnetGroup.position.set(0, metrics.centerY - 0.40, 0);
    bonnetGroup.scale.set(
      widthScale * hairClearanceFactor,
      heightScale * hairClearanceFactor,
      depthScale * hairClearanceFactor
    );
    accessoryGroup.add(bonnetGroup);

    const hoodGeo = track(new THREE.SphereGeometry(0.53, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.62));
    const hood = kit.M(hoodGeo, BONNET_PINK, {
      outline: 0.005,
      roughness: 0.80,
      bumpMap: fabricBump,
      bumpScale: 0.006,
      side: THREE.DoubleSide,
    });
    hood.scale.set(1.06, 0.99, 1.0);
    hood.position.set(0, 0.48, -0.08);
    hood.rotation.x = -0.45;
    bonnetGroup.add(hood);

    const flapGeo = track(kit.RB(0.11, 0.44, 0.34, 0.05, 2));
    const btnGeo = track(kit.SPH(0.062, 14));
    const tailGeo = track(kit.RB(0.046, 0.16, 0.025, 0.01, 2));

    for (const s of [-1, 1]) {
      const flap = kit.M(flapGeo, BONNET_PINK, { outline: 0.004, roughness: 0.80 });
      flap.position.set(0.495 * s, 0.38, -0.06);
      flap.rotation.z = s * -0.14;
      bonnetGroup.add(flap);

      const yellowBtn = kit.M(btnGeo, CLIP_YELLOW, { outline: 0.0025, roughness: 0.55 });
      yellowBtn.scale.set(0.62, 1.0, 1.0);
      yellowBtn.position.set(0.525 * s, 0.32, 0.04);
      bonnetGroup.add(yellowBtn);

      const tieTail = kit.M(tailGeo, BONNET_PINK, { roughness: 0.74 });
      tieTail.position.set(0.52 * s, 0.21, 0.03);
      tieTail.rotation.z = s * -0.12;
      bonnetGroup.add(tieTail);
    }

    const laceBeadGeo = track(kit.SPH(0.044, 10));
    const laceCount = 26;
    for (let i = 0; i < laceCount; i++) {
      const t = i / (laceCount - 1);
      const angle = -Math.PI * 0.65 + t * Math.PI * 1.30;
      const bead = kit.M(laceBeadGeo, LACE_CREAM, { roughness: 0.84 });
      bead.scale.set(0.95, 0.95, 0.72);
      bead.position.set(
        Math.sin(angle) * 0.51,
        0.45 + Math.cos(angle) * 0.485,
        0.145 - Math.abs(Math.sin(angle)) * 0.14
      );
      bonnetGroup.add(bead);
    }
  }

  // ---------------- 6. CAP / HAT (Topi) ----------------
  if (accessories.hat) {
    const hatGroup = new THREE.Group();
    const hatY = anchors.crownTopY - 0.21;
    hatGroup.position.set(0, hatY, -0.01);
    hatGroup.rotation.x = -0.08;
    const hatScaleX = widthScale * hairClearanceFactor * 1.04;
    const hatScaleZ = depthScale * hairClearanceFactor * 1.05;
    hatGroup.scale.set(hatScaleX, 1, hatScaleZ);
    accessoryGroup.add(hatGroup);

    // Rounded cap crown shell
    const crownGeo = track(new THREE.SphereGeometry(0.465, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.54));
    const capMain = kit.M(crownGeo, 0xf2b5cb, {
      outline: 0.004,
      roughness: 0.78,
      bumpMap: fabricBump,
      bumpScale: 0.007,
      side: THREE.DoubleSide,
    });
    capMain.scale.set(1.0, 0.68, 1.02);
    hatGroup.add(capMain);

    // Top button
    const topBtn = kit.M(track(kit.SPH(0.036, 12)), 0xfdfcfe, { outline: 0.002, roughness: 0.6 });
    topBtn.scale.set(1, 0.5, 1);
    topBtn.position.set(0, 0.315, 0);
    hatGroup.add(topBtn);

    // Curved front visor brim
    const brimShape = new THREE.Shape();
    brimShape.absarc(0, 0, 0.46, Math.PI * 0.16, Math.PI * 0.84, false);
    brimShape.quadraticCurveTo(0, 0.72, Math.cos(Math.PI * 0.16) * 0.46, Math.sin(Math.PI * 0.16) * 0.46);
    const brimGeo = track(
      new THREE.ExtrudeGeometry(brimShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 2,
      })
    );
    brimGeo.rotateX(Math.PI * 0.58);
    const brim = kit.M(brimGeo, 0xfdeaf2, { outline: 0.003, roughness: 0.70 });
    brim.position.set(0, 0.055, 0.18);
    hatGroup.add(brim);
  }

  // ---------------- 7. STUDIO OVER-EAR HEADPHONES (Headphone) ----------------
  if (accessories.headphones) {
    const hpGroup = new THREE.Group();
    accessoryGroup.add(hpGroup);

    const earY = metrics.centerY - 0.01;
    const earX = metrics.halfW * hairClearanceFactor + 0.052;
    const archTopY = anchors.crownTopY + (externalConfig?.enabled ? 0.075 : 0.048);

    // Arch headband
    const archPts: THREE.Vector3[] = [];
    const archSteps = 18;
    for (let i = 0; i <= archSteps; i++) {
      const t = i / archSteps;
      const a = THREE.MathUtils.lerp(-Math.PI * 0.5, Math.PI * 0.5, t);
      const px = Math.sin(a) * (earX + 0.015);
      const py = THREE.MathUtils.lerp(earY + 0.04, archTopY, Math.pow(Math.cos(a), 0.75));
      archPts.push(new THREE.Vector3(px, py, 0.01));
    }
    const archCurve = new THREE.CatmullRomCurve3(archPts);
    const archGeo = track(new THREE.TubeGeometry(archCurve, 32, 0.030, 12, false));
    const arch = kit.M(archGeo, 0x262830, { outline: 0.003, roughness: 0.38, metalness: 0.18 });
    arch.scale.set(1, 1, 1.45);
    hpGroup.add(arch);

    // Soft padded inner band cushion
    const padPts = archPts.slice(3, archPts.length - 3);
    if (padPts.length >= 3) {
      const padCurve = new THREE.CatmullRomCurve3(padPts);
      const padGeo = track(new THREE.TubeGeometry(padCurve, 22, 0.025, 10, false));
      const pad = kit.M(padGeo, 0x383b46, { roughness: 0.78 });
      pad.position.y = -0.018;
      pad.scale.set(1, 1, 1.5);
      hpGroup.add(pad);
    }

    const cupOuterGeo = track(new THREE.CylinderGeometry(0.145, 0.145, 0.078, 24));
    const cupCushionGeo = track(new THREE.TorusGeometry(0.125, 0.038, 12, 24));
    const cupAccentGeo = track(new THREE.CylinderGeometry(0.088, 0.088, 0.084, 24));

    for (const s of [-1, 1]) {
      const cup = new THREE.Group();
      cup.position.set(s * earX, earY, 0.01);
      cup.rotation.z = Math.PI * 0.5;
      hpGroup.add(cup);

      const shell = kit.M(cupOuterGeo, 0x25272f, { outline: 0.0035, roughness: 0.34, metalness: 0.25 });
      cup.add(shell);

      const cushion = kit.M(cupCushionGeo, 0x3a3d48, { roughness: 0.82 });
      cushion.rotation.x = Math.PI * 0.5;
      cushion.position.y = s * 0.036;
      cup.add(cushion);

      const accent = kit.M(cupAccentGeo, 0x4b4f5e, { roughness: 0.28, metalness: 0.45 });
      cup.add(accent);
    }
  }

  return {
    accessoryGroup,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
