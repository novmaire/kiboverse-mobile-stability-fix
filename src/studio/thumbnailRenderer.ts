import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createStudioKit, detectSoftwareGl } from './engine';
import { type HeadConfig, createHeadGeometry, getHeadMetrics, sanitizeHeadConfig } from './headEngine';
import {
  type AccessoryConfig,
  EMPTY_ACCESSORY_CONFIG,
  buildHeadAccessories,
} from './accessoriesEngine';
import {
  type EyeCustomConfig,
  type FaceStyleId,
  DEFAULT_EYE_CUSTOM_CONFIG,
  drawLumiFace,
} from './faceEngine';
import {
  type ExternalHairConfig,
  type LoadedExternalHairAsset,
  applyExternalHairTransform,
} from './gltfHairLoader';
import {
  type ExternalAccessoryConfig,
  type LoadedExternalAccessoryAsset,
  applyExternalAccessoryTransform,
} from './gltfAccessoryLoader';
import {
  type ClothingTextureSet,
  type OutfitFittingConfig,
  type OutfitId,
  type ProceduralOutfitId,
  type ProceduralOutfitTextureSet,
  DEFAULT_OUTFIT_FITTING,
  applyClothingMaterialOverride,
  createClothingMannequinForThumbnail,
  createProceduralOutfitTextureSet,
  createVintagePlaidTextureSet,
  isProceduralOutfitId,
  mountProceduralOutfitOnBones,
  sanitizeOutfitFitting,
} from './clothingEngine';
import {
  type CustomClothingFitConfig,
  type LoadedExternalClothingAsset,
  DEFAULT_CUSTOM_CLOTHING_FIT,
  mountAutoFittedClothingOnRig,
} from './gltfClothingLoader';
import {
  type BodyProfileId,
  BODY_PROFILE_SPECS,
  DEFAULT_BODY_PROFILE,
  sanitizeBodyProfile,
} from './bodyProfile';
import {
  createR15SkeletonRig,
  createSeamlessArmGeometry,
  createSeamlessDefaultLegGeometry,
  createSeamlessTorsoGeometry,
} from './seamlessR15Body';

import {
  drainCancelledJobs,
  getLruMap,
  setLruMap,
} from './stabilityHelpers';

const THUMB_SIZE = 152;
const MAX_THUMB_URL_CACHE = 160;
const MAX_THUMB_TEX_CACHE = 2;
const cache = new Map<string, string>();
let contextLost = false;
let queuePaused = false;
let visibilityHooked = false;

function setCachedUrl(key: string, url: string): void {
  if (!url) return;
  setLruMap(cache, key, url, MAX_THUMB_URL_CACHE);
}

function getOrCreateClothingTex(
  ctx: NonNullable<typeof sharedCtx>,
  outfitId: ProceduralOutfitId
): ProceduralOutfitTextureSet {
  const existing = getLruMap(ctx.clothingTexMap, outfitId);
  if (existing) return existing;
  if (outfitId === 'vintage_plaid_streetwear') {
    setLruMap(ctx.clothingTexMap, outfitId, ctx.clothingTex, MAX_THUMB_TEX_CACHE, {
      isProtected: (k) => k === 'vintage_plaid_streetwear',
      onEvict: (_k, tex) => {
        if (tex !== ctx.clothingTex) tex.dispose();
      },
    });
    return ctx.clothingTex;
  }
  const created = createProceduralOutfitTextureSet(ctx.kit, outfitId);
  setLruMap(ctx.clothingTexMap, outfitId, created, MAX_THUMB_TEX_CACHE, {
    isProtected: (k) => k === 'vintage_plaid_streetwear',
    onEvict: (_k, tex) => {
      if (tex !== ctx.clothingTex) tex.dispose();
    },
  });
  return created;
}

function hookVisibilityPause(): void {
  if (visibilityHooked || typeof document === 'undefined') return;
  visibilityHooked = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !queuePaused && !contextLost && pendingThumbQueue.length > 0) {
      scheduleThumbDrain();
    }
  });
}

let sharedCtx: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  kit: ReturnType<typeof createStudioKit>;
  fabricBump: THREE.Texture;
  clothingTex: ClothingTextureSet;
  clothingTexMap: Map<ProceduralOutfitId, ProceduralOutfitTextureSet>;
  faceTex: THREE.CanvasTexture;
  skinMat: THREE.Material;
  faceMat: THREE.Material;
  envTex: THREE.Texture;
  onContextLost: (e: Event) => void;
  onContextRestored: () => void;
} | null = null;

function ensureRenderer() {
  if (sharedCtx) {
    const gl = sharedCtx.renderer.getContext?.();
    if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) {
      contextLost = true;
      throw new Error('Thumbnail WebGL context is currently lost');
    }
    return sharedCtx;
  }
  if (contextLost) {
    throw new Error('Thumbnail WebGL context is currently lost');
  }

  hookVisibilityPause();

  const isSw = detectSoftwareGl();
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSw,
    alpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'default',
  });
  renderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf1f3f8);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.30;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xffffff, 0xcac6d4, 0.78);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff7ee, 1.15);
  key.position.set(2.4, 3.6, 3.8);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xeef3ff, 0.48);
  fill.position.set(-2.6, 1.8, 2.4);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xfff0f6, 0.44);
  rim.position.set(-1.0, 2.5, -3.2);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
  const kit = createStudioKit(renderer);

  const fabricBump = kit.canvasTex(
    64,
    64,
    (g, w, h) => {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#909090';
      for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.5);
    },
    true
  );

  // Neutral Lumi face texture with solid skin base for authentic head/hair framing in thumbnails
  const faceTex = kit.canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ecc0a3';
    g.fillRect(0, 0, w, h);

    for (const s of [-1, 1]) {
      const cx = 128 + s * 52;
      g.fillStyle = 'rgba(238, 118, 128, 0.34)';
      g.beginPath();
      g.ellipse(cx, 176, 30, 18, 0, 0, Math.PI * 2);
      g.fill();

      // Cute eyes
      g.fillStyle = '#251a1e';
      g.beginPath();
      g.ellipse(cx, 146, 22, 24, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(cx - 7, 138, 6, 0, Math.PI * 2);
      g.fill();
    }
    // Smile
    g.strokeStyle = '#3d2320';
    g.lineWidth = 3.5;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(128, 188, 9, Math.PI * 0.2, Math.PI * 0.8);
    g.stroke();
  });

  const skinMat = kit.softStandard(0xecc0a3, 0.72, 0.02);
  const faceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.02,
    map: faceTex,
  });
  const clothingTex = createVintagePlaidTextureSet(kit);
  const clothingTexMap = new Map<ProceduralOutfitId, ProceduralOutfitTextureSet>([
    ['vintage_plaid_streetwear', clothingTex],
  ]);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
  };
  const onContextRestored = () => {
    contextLost = false;
    if (!queuePaused && pendingThumbQueue.length > 0) {
      scheduleThumbDrain();
    }
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  const created = {
    renderer,
    scene,
    camera,
    kit,
    fabricBump,
    clothingTex,
    clothingTexMap,
    faceTex,
    skinMat,
    faceMat,
    envTex,
    onContextLost,
    onContextRestored,
  };
  sharedCtx = created;
  return created;
}

function renderStage(
  headCfg: HeadConfig,
  accCfg: AccessoryConfig | null,
  camOpts: { azDeg: number; elDeg: number; dist: number; targetY: number }
): string {
  const ctx = ensureRenderer();
  const safeHead = sanitizeHeadConfig(headCfg);
  const metrics = getHeadMetrics(safeHead);

  const stage = new THREE.Group();
  const headGeo = createHeadGeometry(safeHead, 14);
  const headMesh = new THREE.Mesh(headGeo, [
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.faceMat,
    ctx.skinMat,
  ]);
  headMesh.position.y = metrics.centerY;
  stage.add(headMesh);

  let builtAcc: ReturnType<typeof buildHeadAccessories> | null = null;
  if (accCfg) {
    builtAcc = buildHeadAccessories(ctx.kit, ctx.fabricBump, safeHead, accCfg);
    stage.add(builtAcc.accessoryGroup);
  }

  ctx.scene.add(stage);

  const az = THREE.MathUtils.degToRad(camOpts.azDeg);
  const el = THREE.MathUtils.degToRad(camOpts.elDeg);
  const r = camOpts.dist;
  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * r,
    camOpts.targetY + Math.sin(el) * r,
    Math.cos(az) * Math.cos(el) * r
  );
  ctx.camera.lookAt(0, camOpts.targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  ctx.scene.remove(stage);
  builtAcc?.dispose();
  headGeo.dispose();

  return url;
}

export function getHeadThumbnail(headCfg: HeadConfig): string {
  const key = `head:${headCfg.shape}:${headCfg.width.toFixed(2)}:${headCfg.height.toFixed(2)}:${headCfg.depth.toFixed(2)}:${headCfg.topCurve.toFixed(2)}:${headCfg.cornerRadius.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const metrics = getHeadMetrics(headCfg);
  const url = renderStage(headCfg, null, {
    azDeg: 24,
    elDeg: 14,
    dist: 1.95,
    targetY: metrics.centerY + 0.02,
  });
  setCachedUrl(key, url);
  return url;
}

export function getAccessoryThumbnail(
  headCfg: HeadConfig,
  accKey: keyof AccessoryConfig | 'none'
): string {
  const key = `acc:${headCfg.shape}:${accKey}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const metrics = getHeadMetrics(headCfg);
  const acc: AccessoryConfig = { ...EMPTY_ACCESSORY_CONFIG };
  if (accKey !== 'none') acc[accKey] = true;

  const url = renderStage(headCfg, acc, {
    azDeg: 22,
    elDeg: 18,
    dist: 2.25,
    targetY: metrics.centerY + 0.08,
  });
  setCachedUrl(key, url);
  return url;
}

export function getFaceThumbnail(
  headCfg: HeadConfig,
  faceStyle: FaceStyleId,
  eyeCustom: EyeCustomConfig = DEFAULT_EYE_CUSTOM_CONFIG,
  skinColor = '#ecc0a3'
): string {
  const safeSkin =
    typeof skinColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(skinColor.trim())
      ? skinColor.trim().toLowerCase()
      : '#ecc0a3';
  const key = `face:${headCfg.shape}:${faceStyle}:${eyeCustom.irisColor}:${safeSkin}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const ctx = ensureRenderer();
  const safeHead = sanitizeHeadConfig(headCfg);
  const metrics = getHeadMetrics(safeHead);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext('2d');
  if (g) {
    drawLumiFace(
      g,
      {
        eyes: 'normal',
        mouth: faceStyle === 'intimidating_face' ? 'frown' : 'pout',
        brow: 'neutral',
        blush: 0.44,
      },
      faceStyle,
      {
        ...DEFAULT_EYE_CUSTOM_CONFIG,
        irisColor: eyeCustom.irisColor,
      },
      safeSkin
    );
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex,
    roughness: 0.72,
    metalness: 0.02,
  });
  const customSideMat =
    safeSkin === '#ecc0a3'
      ? null
      : new THREE.MeshStandardMaterial({
          color: safeSkin,
          roughness: 0.72,
          metalness: 0.02,
        });
  const sideMat = customSideMat ?? ctx.skinMat;

  const stage = new THREE.Group();
  const headGeo = createHeadGeometry(safeHead, 14);
  const headMesh = new THREE.Mesh(headGeo, [
    sideMat,
    sideMat,
    sideMat,
    sideMat,
    mat,
    sideMat,
  ]);
  headMesh.position.y = metrics.centerY;
  stage.add(headMesh);
  ctx.scene.add(stage);

  const dist = 1.52;
  ctx.camera.position.set(0.10, metrics.centerY + 0.02, dist);
  ctx.camera.lookAt(0, metrics.centerY - 0.02, 0);
  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  ctx.scene.remove(stage);
  headGeo.dispose();
  mat.dispose();
  customSideMat?.dispose();
  tex.dispose();

  setCachedUrl(key, url);
  return url;
}

/**
 * Renders a real 3D preview thumbnail of an imported GLB/GLTF hair model mounted on the head,
 * restoring the asset's live parent and transform state synchronously afterward.
 */
export function getExternalHairThumbnail(
  headCfg: HeadConfig,
  asset: LoadedExternalHairAsset,
  extCfg: ExternalHairConfig
): string {
  const ctx = ensureRenderer();
  const safeHead = sanitizeHeadConfig(headCfg);
  const metrics = getHeadMetrics(safeHead);

  // Snapshot live scene parenting & transform so active viewport hair is undisturbed
  const prevParent = asset.rootGroup.parent;
  const prevRootPos = asset.rootGroup.position.clone();
  const prevRootRot = asset.rootGroup.rotation.clone();
  const prevModelPos = asset.modelNode.position.clone();
  const prevModelScale = asset.modelNode.scale.clone();

  const stage = new THREE.Group();
  const headGeo = createHeadGeometry(safeHead, 14);
  const headMesh = new THREE.Mesh(headGeo, [
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.faceMat,
    ctx.skinMat,
  ]);
  headMesh.position.y = metrics.centerY;
  stage.add(headMesh);

  applyExternalHairTransform(asset, extCfg, safeHead);
  stage.add(asset.rootGroup);
  ctx.scene.add(stage);
  stage.updateMatrixWorld(true);

  // Frame both head & hair comfortably in the thumbnail
  const box = new THREE.Box3().setFromObject(stage);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxSpan = Math.max(size.x, size.y, size.z, 0.9);
  const dist = Math.max(1.95, Math.min(4.8, maxSpan * 1.95));
  const targetY = THREE.MathUtils.clamp(center.y, metrics.centerY - 0.35, metrics.centerY + 0.14);

  const az = THREE.MathUtils.degToRad(22);
  const el = THREE.MathUtils.degToRad(14);
  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * dist,
    targetY + Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist
  );
  ctx.camera.lookAt(0, targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  // Restore live state & dispose temporary head mesh
  stage.remove(asset.rootGroup);
  ctx.scene.remove(stage);
  headGeo.dispose();

  asset.modelNode.position.copy(prevModelPos);
  asset.modelNode.scale.copy(prevModelScale);
  asset.rootGroup.position.copy(prevRootPos);
  asset.rootGroup.rotation.copy(prevRootRot);
  if (prevParent) {
    prevParent.add(asset.rootGroup);
  }

  return url;
}

export function getExternalAccessoryThumbnail(
  headCfg: HeadConfig,
  asset: LoadedExternalAccessoryAsset,
  accCfg: ExternalAccessoryConfig
): string {
  const ctx = ensureRenderer();
  const safeHead = sanitizeHeadConfig(headCfg);
  const metrics = getHeadMetrics(safeHead);

  const prevParent = asset.rootGroup.parent;
  const prevRootPos = asset.rootGroup.position.clone();
  const prevRootRot = asset.rootGroup.rotation.clone();
  const prevModelPos = asset.modelNode.position.clone();
  const prevModelScale = asset.modelNode.scale.clone();

  const stage = new THREE.Group();
  const headGeo = createHeadGeometry(safeHead, 14);
  const headMesh = new THREE.Mesh(headGeo, [
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.faceMat,
    ctx.skinMat,
  ]);
  headMesh.position.y = metrics.centerY;
  stage.add(headMesh);

  applyExternalAccessoryTransform(asset, accCfg, safeHead);
  stage.add(asset.rootGroup);
  ctx.scene.add(stage);
  stage.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(stage);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxSpan = Math.max(size.x, size.y, size.z, 0.9);
  const dist = Math.max(1.85, Math.min(4.6, maxSpan * 1.95));
  const targetY = THREE.MathUtils.clamp(center.y, 0.4, metrics.centerY + 0.25);

  const az = THREE.MathUtils.degToRad(22);
  const el = THREE.MathUtils.degToRad(14);
  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * dist,
    targetY + Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist
  );
  ctx.camera.lookAt(0, targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  stage.remove(asset.rootGroup);
  ctx.scene.remove(stage);
  headGeo.dispose();

  asset.modelNode.position.copy(prevModelPos);
  asset.modelNode.scale.copy(prevModelScale);
  asset.rootGroup.position.copy(prevRootPos);
  asset.rootGroup.rotation.copy(prevRootRot);
  if (prevParent) {
    prevParent.add(asset.rootGroup);
  }

  return url;
}

export function getOutfitThumbnail(
  outfitId: OutfitId,
  fitting: OutfitFittingConfig = DEFAULT_OUTFIT_FITTING,
  bodyProfile: BodyProfileId = DEFAULT_BODY_PROFILE
): string {
  const safeFit = sanitizeOutfitFitting(fitting);
  const safeBody = sanitizeBodyProfile(bodyProfile);
  const key = `outfit:${outfitId}:${safeBody}:${safeFit.shirtOversize.toFixed(2)}:${safeFit.shirtLength.toFixed(2)}:${safeFit.sleeveSpread.toFixed(2)}:${safeFit.jeansBaggy.toFixed(2)}:${safeFit.hemStack.toFixed(3)}:${safeFit.shoeScale.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const ctx = ensureRenderer();
  let tex: ProceduralOutfitTextureSet = ctx.clothingTex;
  if (isProceduralOutfitId(outfitId)) {
    tex = getOrCreateClothingTex(ctx, outfitId);
  }
  const mannequin = createClothingMannequinForThumbnail(
    ctx.kit,
    tex,
    outfitId,
    safeFit,
    safeBody
  );

  ctx.scene.add(mannequin.root);

  const az = THREE.MathUtils.degToRad(16);
  const el = THREE.MathUtils.degToRad(10);
  const dist = 4.25;
  const targetY = 1.12;
  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * dist,
    targetY + Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist
  );
  ctx.camera.lookAt(0, targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  ctx.scene.remove(mannequin.root);
  mannequin.dispose();

  setCachedUrl(key, url);
  return url;
}

export function getExternalClothingThumbnail(
  asset: LoadedExternalClothingAsset,
  bodyProfile: BodyProfileId = DEFAULT_BODY_PROFILE,
  fit: Partial<CustomClothingFitConfig> = DEFAULT_CUSTOM_CLOTHING_FIT
): string {
  const safeBody = sanitizeBodyProfile(bodyProfile);
  const spec = BODY_PROFILE_SPECS[safeBody];
  const ctx = ensureRenderer();

  const root = new THREE.Group();
  const skel = createR15SkeletonRig(root, spec);
  const hips = new THREE.Group();
  hips.position.y = spec.hipsY;
  root.add(hips);
  const torso = new THREE.Group();
  hips.add(torso);

  const arms: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const elbows: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const hands: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const legs: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const knees: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const feet: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];

  for (const idx of [0, 1] as const) {
    const s = idx === 0 ? 1 : -1;
    arms[idx].position.set(spec.armPivotX * s, 1.03, 0);
    arms[idx].rotation.z = spec.restArmZ * s;
    torso.add(arms[idx]);
    elbows[idx].position.set(0, -0.51, 0);
    arms[idx].add(elbows[idx]);
    hands[idx].position.set(0, -0.435, 0);
    elbows[idx].add(hands[idx]);

    legs[idx].position.set(spec.legPivotX * s, 0, 0);
    hips.add(legs[idx]);
    knees[idx].position.set(0, -0.57, 0);
    legs[idx].add(knees[idx]);
    feet[idx].position.set(0, -0.43, 0);
    knees[idx].add(feet[idx]);
  }

  const geos: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const syncGroups = { hips, torso, arms, elbows, hands, legs, knees, feet };
  skel.syncFromGroups(syncGroups);

  const skinTorso = new THREE.SkinnedMesh(
    trackGeo(createSeamlessTorsoGeometry(spec, skel)),
    ctx.skinMat
  );
  skinTorso.frustumCulled = false;
  skinTorso.bind(skel.skeleton, new THREE.Matrix4());
  root.add(skinTorso);

  for (const idx of [0, 1] as const) {
    const armM = new THREE.SkinnedMesh(
      trackGeo(createSeamlessArmGeometry(spec, idx, skel)),
      ctx.skinMat
    );
    armM.frustumCulled = false;
    armM.bind(skel.skeleton, new THREE.Matrix4());
    root.add(armM);

    const legM = new THREE.SkinnedMesh(
      trackGeo(createSeamlessDefaultLegGeometry(spec, idx, skel)),
      ctx.skinMat
    );
    legM.frustumCulled = false;
    legM.bind(skel.skeleton, new THREE.Matrix4());
    root.add(legM);
  }

  const mounted = mountAutoFittedClothingOnRig(
    asset,
    fit,
    safeBody,
    skel,
    root,
    syncGroups,
    false
  );

  ctx.scene.add(root);
  root.updateMatrixWorld(true);
  skel.syncFromGroups(syncGroups);

  const az = THREE.MathUtils.degToRad(16);
  const el = THREE.MathUtils.degToRad(10);
  const dist = 4.25;
  const targetY = 1.12;
  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * dist,
    targetY + Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist
  );
  ctx.camera.lookAt(0, targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  ctx.scene.remove(root);
  mounted.dispose();
  geos.forEach((g) => g.dispose());

  return url;
}

/**
 * Renders a real 3D thumbnail for a Mix & Match / Saved Outfit composition on a neutral
 * studio background with consistent framing and lighting.
 */
export function getMixMatchOutfitThumbnail(
  comp: import('./clothingCatalog').ActiveOutfitComposition,
  catalogById: Map<string, import('./clothingCatalog').ClothingAssetMetadata>,
  bodyProfile: BodyProfileId = DEFAULT_BODY_PROFILE,
  externalAssetsById?: Map<string, LoadedExternalClothingAsset>
): string {
  const safeBody = sanitizeBodyProfile(bodyProfile);
  const spec = BODY_PROFILE_SPECS[safeBody];
  const ctx = ensureRenderer();

  // If pure full_outfit, delegate to existing getOutfitThumbnail for identical parity
  if (comp.mode === 'full_outfit') {
    const baseId = comp.baseOutfitId as OutfitId;
    const ext = externalAssetsById?.get(comp.baseOutfitId);
    if (ext) return getExternalClothingThumbnail(ext, safeBody);
    return getOutfitThumbnail(baseId, DEFAULT_OUTFIT_FITTING, safeBody);
  }

  const root = new THREE.Group();
  const skel = createR15SkeletonRig(root, spec);
  const hips = new THREE.Group();
  hips.position.y = spec.hipsY;
  root.add(hips);
  const torso = new THREE.Group();
  hips.add(torso);

  const arms: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const elbows: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const hands: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const legs: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const knees: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const feet: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];

  for (const idx of [0, 1] as const) {
    const s = idx === 0 ? 1 : -1;
    arms[idx].position.set(spec.armPivotX * s, 1.03, 0);
    arms[idx].rotation.z = spec.restArmZ * s;
    torso.add(arms[idx]);
    elbows[idx].position.set(0, -0.51, 0);
    arms[idx].add(elbows[idx]);
    hands[idx].position.set(0, -0.435, 0);
    elbows[idx].add(hands[idx]);
    legs[idx].position.set(spec.legPivotX * s, 0, 0);
    hips.add(legs[idx]);
    knees[idx].position.set(0, -0.57, 0);
    legs[idx].add(knees[idx]);
    feet[idx].position.set(0, -0.43, 0);
    knees[idx].add(feet[idx]);
  }

  const geos: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const head = new THREE.Group();
  head.position.y = 1.005;
  torso.add(head);
  const syncGroups = { hips, torso, head, arms, elbows, hands, legs, knees, feet };
  skel.syncFromGroups(syncGroups);

  const skinTorso = new THREE.SkinnedMesh(trackGeo(createSeamlessTorsoGeometry(spec, skel)), ctx.skinMat);
  skinTorso.frustumCulled = false;
  skinTorso.bind(skel.skeleton, new THREE.Matrix4());
  root.add(skinTorso);

  for (const idx of [0, 1] as const) {
    const armM = new THREE.SkinnedMesh(trackGeo(createSeamlessArmGeometry(spec, idx, skel)), ctx.skinMat);
    armM.frustumCulled = false;
    armM.bind(skel.skeleton, new THREE.Matrix4());
    root.add(armM);
    const legM = new THREE.SkinnedMesh(trackGeo(createSeamlessDefaultLegGeometry(spec, idx, skel)), ctx.skinMat);
    legM.frustumCulled = false;
    legM.bind(skel.skeleton, new THREE.Matrix4());
    root.add(legM);
  }

  const disposers: Array<() => void> = [];
  // Mount each assigned slot ordered by priority
  const slotEntries = Object.entries(comp.slots)
    .map(([slot, id]) => {
      const asset = id ? catalogById.get(id) : undefined;
      return asset ? { slot, asset } : null;
    })
    .filter((v): v is NonNullable<typeof v> => v !== null)
    .sort((a, b) => a.asset.layeringPriority - b.asset.layeringPriority);

  const hasInnerTop = slotEntries.some((e) => e.slot === 'top' || e.slot === 'inner_top');

  // Synchronous import helper via cached module already loaded at top
  void Promise.resolve().then(() => {});
  for (const { asset } of slotEntries) {
    if (asset.originOutfitId && isProceduralOutfitId(asset.originOutfitId)) {
      const tex = getOrCreateClothingTex(ctx, asset.originOutfitId);
      const partMask =
        asset.proceduralPart === 'inner_top'
          ? { inner_top: true }
          : asset.proceduralPart === 'outerwear'
          ? { outerwear: true }
          : asset.proceduralPart === 'top'
          ? { top: true }
          : asset.proceduralPart === 'bottom'
          ? { bottom: true }
          : asset.proceduralPart === 'footwear'
          ? { footwear: true }
          : asset.proceduralPart === 'neck_accessory'
          ? { neck_accessory: true }
          : asset.proceduralPart === 'head_accessory'
          ? { head_accessory: true }
          : undefined;
      const mounted = mountProceduralOutfitOnBones(
        ctx.kit,
        tex,
        asset.originOutfitId,
        syncGroups,
        DEFAULT_OUTFIT_FITTING,
        false,
        safeBody,
        skel,
        root,
        partMask,
        asset.proceduralPart === 'outerwear' && hasInnerTop ? 0.022 : 0
      );
      if (mounted.nodes && comp.materialOverrides?.[asset.id]) {
        applyClothingMaterialOverride(mounted.nodes, comp.materialOverrides[asset.id]);
      }
      disposers.push(() => mounted.dispose());
    } else if (externalAssetsById?.has(asset.id)) {
      const extAsset = externalAssetsById.get(asset.id)!;
      const mounted = mountAutoFittedClothingOnRig(
        extAsset,
        DEFAULT_CUSTOM_CLOTHING_FIT,
        safeBody,
        skel,
        root,
        syncGroups,
        false
      );
      if (comp.materialOverrides?.[asset.id]) {
        applyClothingMaterialOverride([mounted.group], comp.materialOverrides[asset.id]);
      }
      disposers.push(() => mounted.dispose());
    }
  }

  ctx.scene.add(root);
  root.updateMatrixWorld(true);
  skel.syncFromGroups(syncGroups);

  const az = THREE.MathUtils.degToRad(16);
  const el = THREE.MathUtils.degToRad(10);
  const dist = 4.25;
  const targetY = 1.12;
  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * dist,
    targetY + Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist
  );
  ctx.camera.lookAt(0, targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  ctx.scene.remove(root);
  for (const d of disposers) d();
  geos.forEach((g) => g.dispose());

  return url;
}

// =============================================================================
// Finalisasi P2.2.0 — Per-Slot Close-Up Thumbnail Renderer & Async Idle Queue
// Prevents blocking mobile main thread when opening Clothing Library or Slot Picker!
// =============================================================================

const pendingThumbQueue: Array<{ key: string; fn: () => string; listeners: Array<(url: string) => void> }> = [];
const queuedKeys = new Map<string, { key: string; fn: () => string; listeners: Array<(url: string) => void> }>();
let queueScheduled = false;
let drainTimerId = 0;

function isPageHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

function drainThumbnailQueue(): void {
  queueScheduled = false;
  drainTimerId = 0;
  if (queuePaused || contextLost || isPageHidden()) return;

  // Skip jobs that were scrolled out / unmounted before doing any WebGL work
  const job = drainCancelledJobs(pendingThumbQueue, (dropped) => {
    queuedKeys.delete(dropped.key);
  });
  if (!job) return;
  queuedKeys.delete(job.key);

  let url = getLruMap(cache, job.key) ?? '';
  if (!url) {
    try {
      url = job.fn();
      if (url) setCachedUrl(job.key, url);
    } catch {
      url = '';
    }
  }
  for (const cb of job.listeners) {
    try {
      cb(url);
    } catch {
      // ignore listener errors
    }
  }
  if (pendingThumbQueue.length > 0 && !queuePaused && !contextLost && !isPageHidden()) {
    scheduleThumbDrain();
  }
}

function scheduleThumbDrain(): void {
  if (queueScheduled || queuePaused || contextLost || isPageHidden()) return;
  queueScheduled = true;
  if (typeof window !== 'undefined') {
    const winWithIdle = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    drainTimerId = window.setTimeout(() => {
      if (!queueScheduled) return;
      if (typeof winWithIdle.requestIdleCallback === 'function') {
        winWithIdle.requestIdleCallback(drainThumbnailQueue, { timeout: 220 });
      } else {
        window.requestAnimationFrame(drainThumbnailQueue);
      }
    }, 48);
  } else {
    drainTimerId = setTimeout(drainThumbnailQueue, 32) as unknown as number;
  }
}

export function setThumbnailQueuePaused(paused: boolean): void {
  queuePaused = paused;
  if (paused) {
    if (drainTimerId) {
      if (typeof window !== 'undefined') window.clearTimeout(drainTimerId);
      else clearTimeout(drainTimerId);
      drainTimerId = 0;
    }
    queueScheduled = false;
  } else if (!contextLost && !isPageHidden() && pendingThumbQueue.length > 0) {
    scheduleThumbDrain();
  }
}

export function disposeThumbnailRenderer(): void {
  setThumbnailQueuePaused(true);
  pendingThumbQueue.length = 0;
  queuedKeys.clear();
  if (!sharedCtx) return;
  const ctx = sharedCtx;
  sharedCtx = null;
  try {
    ctx.renderer.domElement.removeEventListener('webglcontextlost', ctx.onContextLost);
    ctx.renderer.domElement.removeEventListener('webglcontextrestored', ctx.onContextRestored);
    for (const tex of ctx.clothingTexMap.values()) {
      if (tex !== ctx.clothingTex) tex.dispose();
    }
    ctx.clothingTexMap.clear();
    ctx.clothingTex.dispose();
    ctx.fabricBump.dispose();
    ctx.faceTex.dispose();
    ctx.skinMat.dispose();
    ctx.faceMat.dispose();
    ctx.envTex.dispose();
    ctx.kit.dispose();
    ctx.renderer.dispose();
  } catch {
    // ignore teardown errors
  }
}

export function getThumbnailCacheStats(): {
  urlCacheSize: number;
  texCacheSize: number;
  queueLength: number;
  paused: boolean;
  contextLost: boolean;
} {
  return {
    urlCacheSize: cache.size,
    texCacheSize: sharedCtx?.clothingTexMap.size ?? 0,
    queueLength: pendingThumbQueue.length,
    paused: queuePaused,
    contextLost,
  };
}

export function getCachedThumbnail(key: string): string | null {
  return getLruMap(cache, key) ?? null;
}

export function enqueueThumbnailRender(
  key: string,
  fn: () => string,
  onReady: (url: string) => void
): () => void {
  const hit = getLruMap(cache, key);
  if (hit) {
    onReady(hit);
    return () => {};
  }
  const existing = queuedKeys.get(key);
  if (existing) {
    existing.listeners.push(onReady);
    return () => {
      existing.listeners = existing.listeners.filter((l) => l !== onReady);
    };
  }
  const job = { key, fn, listeners: [onReady] };
  queuedKeys.set(key, job);
  pendingThumbQueue.push(job);
  scheduleThumbDrain();
  return () => {
    job.listeners = job.listeners.filter((l) => l !== onReady);
  };
}

export function getClothingSlotPartThumbnailKey(
  assetId: string,
  part: string,
  bodyProfile: BodyProfileId = DEFAULT_BODY_PROFILE
): string {
  return `slotpart:${assetId}:${part}:${sanitizeBodyProfile(bodyProfile)}`;
}

/**
 * Renders a real close-up 3D thumbnail of a SINGLE clothing component
 * (footwear frames BOTH shoes flush on the floor; top/outerwear frames torso+sleeves;
 * bottom frames waist+legs) without eagerly rendering full outfits on mount.
 */
export function getClothingSlotPartThumbnail(
  asset: import('./clothingCatalog').ClothingAssetMetadata,
  bodyProfile: BodyProfileId = DEFAULT_BODY_PROFILE
): string {
  const safeBody = sanitizeBodyProfile(bodyProfile);
  const part =
    asset.proceduralPart ??
    (asset.clothingSlot === 'footwear'
      ? 'footwear'
      : asset.clothingSlot === 'bottom'
      ? 'bottom'
      : asset.clothingSlot === 'outerwear'
      ? 'outerwear'
      : asset.clothingSlot === 'inner_top'
      ? 'inner_top'
      : asset.clothingSlot === 'neck_accessory'
      ? 'neck_accessory'
      : asset.clothingSlot === 'head_accessory'
      ? 'head_accessory'
      : asset.clothingSlot === 'top'
      ? 'top'
      : 'full');
  const key = getClothingSlotPartThumbnailKey(asset.id, part, safeBody);
  const hit = cache.get(key);
  if (hit) return hit;

  if (!asset.originOutfitId || !isProceduralOutfitId(asset.originOutfitId) || part === 'full') {
    if (asset.originOutfitId && (isProceduralOutfitId(asset.originOutfitId) || asset.originOutfitId === 'lumi_pastel_default')) {
      const url = getOutfitThumbnail(asset.originOutfitId as OutfitId, DEFAULT_OUTFIT_FITTING, safeBody);
      cache.set(key, url);
      return url;
    }
    return '';
  }

  const ctx = ensureRenderer();
  const spec = BODY_PROFILE_SPECS[safeBody];
  const root = new THREE.Group();
  const skel = createR15SkeletonRig(root, spec);
  const hips = new THREE.Group();
  hips.position.y = spec.hipsY;
  root.add(hips);
  const torso = new THREE.Group();
  hips.add(torso);

  const arms: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const elbows: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const hands: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const legs: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const knees: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const feet: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];

  for (const idx of [0, 1] as const) {
    const s = idx === 0 ? 1 : -1;
    arms[idx].position.set(spec.armPivotX * s, 1.03, 0);
    arms[idx].rotation.z = spec.restArmZ * s;
    torso.add(arms[idx]);
    elbows[idx].position.set(0, -0.51, 0);
    arms[idx].add(elbows[idx]);
    hands[idx].position.set(0, -0.435, 0);
    elbows[idx].add(hands[idx]);
    legs[idx].position.set(spec.legPivotX * s, 0, 0);
    hips.add(legs[idx]);
    knees[idx].position.set(0, -0.57, 0);
    legs[idx].add(knees[idx]);
    feet[idx].position.set(0, -0.43, 0);
    knees[idx].add(feet[idx]);
  }
  const head = new THREE.Group();
  head.position.y = 1.005;
  torso.add(head);
  const syncGroups = { hips, torso, head, arms, elbows, hands, legs, knees, feet };
  skel.syncFromGroups(syncGroups);

  const originId = asset.originOutfitId;
  const tex = getOrCreateClothingTex(ctx, originId);
  const partMask =
    part === 'inner_top'
      ? { inner_top: true }
      : part === 'outerwear'
      ? { outerwear: true }
      : part === 'top'
      ? { top: true }
      : part === 'bottom'
      ? { bottom: true }
      : part === 'neck_accessory'
      ? { neck_accessory: true }
      : part === 'head_accessory'
      ? { head_accessory: true }
      : { footwear: true };

  const handle = mountProceduralOutfitOnBones(
    ctx.kit,
    tex,
    originId,
    syncGroups,
    DEFAULT_OUTFIT_FITTING,
    true,
    safeBody,
    skel,
    root,
    partMask,
    0
  );

  ctx.scene.add(root);
  root.updateMatrixWorld(true);

  const az = THREE.MathUtils.degToRad(part === 'footwear' ? 28 : part === 'head_accessory' ? 145 : 16);
  const el = THREE.MathUtils.degToRad(part === 'footwear' ? 20 : part === 'head_accessory' ? 16 : 10);
  const dist =
    part === 'footwear'
      ? 1.85
      : part === 'head_accessory'
      ? 1.95
      : part === 'neck_accessory'
      ? 2.15
      : part === 'bottom'
      ? 2.85
      : 3.05;
  const targetY =
    part === 'footwear'
      ? 0.14
      : part === 'head_accessory'
      ? spec.hipsY + 1.32
      : part === 'neck_accessory'
      ? spec.hipsY + 0.78
      : part === 'bottom'
      ? 0.68
      : 1.62;

  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * dist,
    targetY + Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist
  );
  ctx.camera.lookAt(0, targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  ctx.scene.remove(root);
  handle.dispose();
  setCachedUrl(key, url);
  return url;
}



