import { isNpcFace } from './npcFace';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  EpisodeCastMember,
  KiboverseEpisodeRecord,
  PreviewQualitySpec,
  WorldLocationDef,
} from '../types/productionLayout';
import {
  cloneExternalAccessoryAssetForInstance,
  cloneExternalHairAssetForInstance,
} from './actorAssetClone';
import { EMPTY_ACCESSORY_CONFIG, sanitizeAccessoryConfig } from './accessoriesEngine';
import { DEFAULT_SKIN_COLOR, sanitizeBodyProfile } from './bodyProfile';
import {
  CLOTHING_LIBRARY,
  DEFAULT_OUTFIT_FITTING,
  isCustomClothingId,
  sanitizeOutfitFitting,
  sanitizeOutfitId,
} from './clothingEngine';
import {
  evaluateProductionCamera,
  lensMmToVerticalFovDeg,
  type EvaluatedProductionCamera,
} from './cameraEngine';
import {
  type CharacterRig,
  createStudioKit,
  detectSoftwareGl,
} from './engine';
import {
  evaluateDeterministicLipSyncForActors,
  type DeterministicActorLipSyncState,
} from './audioStudioEngine';
import type { StoredGlbAccessoryRecord } from './externalAccessoryStorage';
import type { StoredGlbHairRecord } from './externalHairStorage';
import {
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
  type LoadedExternalAccessoryAsset,
} from './gltfAccessoryLoader';
import type { LoadedExternalClothingAsset } from './gltfClothingLoader';
import {
  DEFAULT_EXTERNAL_HAIR_CONFIG,
  type LoadedExternalHairAsset,
} from './gltfHairLoader';
import { DEFAULT_HEAD_CONFIG } from './headEngine';
import {
  evaluateWorldProductionFrame,
  type EvaluatedWorldProductionFrame,
} from './ikCollisionEngine';
import { createLumiRig } from './lumi';
import {
  cmToRig,
  measureRigStandingHeightUnits,
  resolveShotPlacements,
  flattenEpisodeShots,
  type EvaluatedActorFrame,
} from './motionEngine';
import {
  createWorldSceneHandle,
  disposeWorldSceneHandle,
  setWorldTextureAnisotropy,
  syncWorldSceneGraph,
  type WorldSceneHandle,
} from './worldBuilder';
import {
  auditAndEnhanceObjectMaterials,
  resolveActualPreviewCapabilities,
  resolveEffectiveVisualState,
  type ActualRenderCapabilities,
  type EvaluatedVisualState,
  type GpuCapabilityInfo,
} from './visualPresetEngine';

export type DiagnosticCameraMode = 'production' | 'auto' | 'front' | 'wide' | 'side';

export interface ProductionAssetResolvers {
  resolveHairAsset: (
    member: EpisodeCastMember,
    hairId: string | null | undefined
  ) => Promise<{
    asset: LoadedExternalHairAsset | null;
    record: StoredGlbHairRecord | null;
    error?: string;
  }>;
  resolveClothingAsset: (
    member: EpisodeCastMember,
    outfitId: string
  ) => Promise<LoadedExternalClothingAsset | null>;
  resolveAccessoryAsset: (
    member: EpisodeCastMember,
    accId: string | null | undefined
  ) => Promise<{
    asset: LoadedExternalAccessoryAsset | null;
    record: StoredGlbAccessoryRecord | null;
  }>;
}

export interface ProductionSceneStatus {
  shotId: string | null;
  shotIndex: number;
  shotCount: number;
  isEmptyShot: boolean;
  visibleActorCount: number;
  totalShotActorCount: number;
  loadingActorCount: number;
  loadingWorldCount: number;
  missingAssetActors: string[];
  invalidMotionIds: string[];
  activeMotions: Array<{ actorId: string; name: string; motions: string[] }>;
  locationId: string | null;
  locationName: string | null;
  propCount: number;
  cameraMode: DiagnosticCameraMode;
  cameraReady: boolean;
  cameraNotReadyReason: string | null;
  cameraBlocked: boolean;
  cameraBlockedReason: string | null;
  cameraShotType: string;
  cameraMoveType: string;
  cameraFovDeg: number;
  cameraPosCm: [number, number, number];
  missingWorldAssets: string[];
  blockedActors: string[];
  reachFailedActors: string[];
  cameraWarnings: string[];
  /** P2.5 active visual preset/profile & honest actual device quality status */
  visualPresetId?: string;
  visualPresetLabel?: string;
  visualProfileId?: string;
  visualProfileLabel?: string;
  visualExposure?: number;
  visualActiveCueId?: string | null;
  visualCapabilities?: ActualRenderCapabilities | null;
  visualPerf?: {
    lastFrameMs: number;
    avgFrameMs: number;
    geometries: number;
    textures: number;
  };
}

export interface ProductionActorInstance {
  actorId: string;
  castId: string;
  episodeId: string;
  appearanceKey: string;
  loadToken: number;
  kit: ReturnType<typeof createStudioKit>;
  rig: CharacterRig;
  clonedHair: LoadedExternalHairAsset | null;
  clonedAccessory: LoadedExternalAccessoryAsset | null;
  cachedHairId: string | null;
  cachedHairAsset: LoadedExternalHairAsset | null;
  cachedAccId: string | null;
  cachedAccAsset: LoadedExternalAccessoryAsset | null;
  cachedClothId: string | null;
  cachedClothAsset: LoadedExternalClothingAsset | null;
  contactDisc: THREE.Mesh;
  calibratedHeightUnits: number;
  assetsReady: boolean;
  loading: boolean;
  loadError: string | null;
  lastExprKey: string;
  lastGazeKey: string;
  lastTalkBucket: number;
  lastLipKey: string;
  lastBlinkClosed: boolean;
}

export const MASTER_EXPORT_QUALITY_PRESET: PreviewQualitySpec = {
  renderScale: 1,
  shadowQuality: '2048',
  antialias: true,
  contactShadowAo: true,
  dofEnabled: false,
};

export const MASTER_EXPORT_WIDTH = 1080;
export const MASTER_EXPORT_HEIGHT = 1920;

export function buildActorAppearanceKey(member: EpisodeCastMember): string {
  const s = member.snapshotConfig;
  return JSON.stringify({
    h: s.head,
    a: s.accessories,
    fs: s.faceStyle,
    ec: s.eyeConfig,
    bp: s.bodyProfile,
    bs: s.bodyScale,
    sk: s.skinColor,
    os: s.outfitStyle,
    of: s.outfitFitting,
    ofm: s.outfitFittingMap,
    cofm: s.customOutfitFitMap,
    xh: s.externalConfig,
    xa: s.externalAccessoryConfig,
    ar: member.assetRefs,
    hc: member.heightCm ?? null,
    vs: member.validationStatus,
  });
}

export function computeCalibratedBodyScale(member: EpisodeCastMember): {
  scale: { x: number; y: number; z: number };
  heightUnits: number;
} {
  const snap = member.snapshotConfig;
  const bodyProfile = sanitizeBodyProfile(snap.bodyProfile);
  const raw = snap.bodyScale ?? { x: 1, y: 1, z: 1 };
  const rx = Number.isFinite(raw.x) && raw.x > 0 ? raw.x : 1;
  const ry = Number.isFinite(raw.y) && raw.y > 0 ? raw.y : 1;
  const rz = Number.isFinite(raw.z) && raw.z > 0 ? raw.z : 1;
  const baseUnits = measureRigStandingHeightUnits(bodyProfile, snap.head ?? DEFAULT_HEAD_CONFIG);

  if (
    typeof member.heightCm === 'number' &&
    Number.isFinite(member.heightCm) &&
    member.heightCm > 40 &&
    baseUnits > 0.1
  ) {
    const targetUnits = cmToRig(member.heightCm);
    const targetY = targetUnits / baseUnits;
    const factor = targetY / ry;
    return {
      scale: {
        x: Number((rx * factor).toFixed(4)),
        y: Number(targetY.toFixed(4)),
        z: Number((rz * factor).toFixed(4)),
      },
      heightUnits: targetUnits,
    };
  }

  return {
    scale: { x: rx, y: ry, z: rz },
    heightUnits: baseUnits * ry,
  };
}

export function diagnosticLensToFovDeg(lensMm: number | undefined): number {
  if (typeof lensMm !== 'number' || !Number.isFinite(lensMm) || lensMm <= 0) {
    return 44;
  }
  const clampedLens = Math.max(14, Math.min(180, lensMm));
  return Math.max(20, Math.min(72, lensMmToVerticalFovDeg(clampedLens)));
}

/** Deterministic blink window so seek/replay/export produces identical eyelid state. */
export function isDeterministicBlinkClosed(actorId: string, timeSec: number): boolean {
  let hash = 0;
  for (let i = 0; i < actorId.length; i += 1) {
    hash = (hash * 31 + actorId.charCodeAt(i)) >>> 0;
  }
  const period = 3.6 + (hash % 15) * 0.14;
  const offset = ((hash >>> 4) % 100) * 0.03;
  const phase = (timeSec + offset) % period;
  return phase >= 0 && phase <= 0.11;
}

export function queryGpuCapabilityInfo(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): GpuCapabilityInfo {
  const gl = renderer.getContext();
  let rendererName = isSoftwareGl ? 'Software WebGL' : 'WebGL GPU';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const unmasked = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === 'string' && unmasked.trim()) rendererName = unmasked.trim();
    } else {
      const r = gl.getParameter(gl.RENDERER);
      if (typeof r === 'string' && r.trim()) rendererName = r.trim();
    }
  } catch {
    // ignore debug extension restriction
  }
  const attrs = typeof gl.getContextAttributes === 'function' ? gl.getContextAttributes() : null;
  return {
    isSoftwareGl,
    rendererName,
    maxTextureSize: renderer.capabilities.maxTextureSize || 2048,
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy?.() || 1,
    devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    hasWebGL2: renderer.capabilities.isWebGL2,
    contextAntialias: Boolean(attrs?.antialias),
  };
}

export interface ProductionVisualRigHandle {
  applyVisual: (
    loc: WorldLocationDef | null,
    visual: EvaluatedVisualState,
    caps: ActualRenderCapabilities
  ) => void;
  dispose: () => void;
}

/**
 * Single-pass P2.5 Cinematic Natural HD V1 lighting rig.
 * Shared verbatim by Live Pemutar Viewport and P3.2 Master MP4 Export.
 */
export function createProductionVisualRig(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  gpu: GpuCapabilityInfo
): ProductionVisualRigHandle {
  const defaultBg = 0xdce2eb;
  const bgColor = new THREE.Color(defaultBg);
  const sharedFog = new THREE.Fog(defaultBg, 20, 58);
  scene.background = bgColor;
  scene.fog = sharedFog;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  room.dispose();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.28;
  pmrem.dispose();

  const ambient = new THREE.AmbientLight(0xf3f6fb, 0.3);
  scene.add(ambient);

  const hemi = new THREE.HemisphereLight(0xcbe2ff, 0x8e8b78, 0.5);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff6e8, 1.5);
  keyLight.position.set(4.5, 8.2, 6.4);
  keyLight.castShadow = !gpu.isSoftwareGl;
  keyLight.shadow.mapSize.set(gpu.isSoftwareGl ? 1024 : 2048, gpu.isSoftwareGl ? 1024 : 2048);
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.022;
  keyLight.shadow.radius = 2.0;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const fillLight = new THREE.DirectionalLight(0xc7ddfb, 0.25);
  fillLight.position.set(-5.2, 4.0, 4.2);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xfff7ee, 0.16);
  rimLight.position.set(-1.5, 5.2, -6.4);
  scene.add(rimLight);

  const lampLight = new THREE.PointLight(0xffc982, 0, cmToRig(760), 2);
  lampLight.visible = false;
  lampLight.castShadow = false;
  scene.add(lampLight);

  const floorGeo = new THREE.CircleGeometry(42, 64);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xd0d6e0,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const grid = new THREE.GridHelper(cmToRig(1200), 24, 0x8f97a8, 0xb9bfcc);
  grid.position.y = 0.0025;
  scene.add(grid);

  let currentShadowSize: number = gpu.isSoftwareGl ? 1024 : 2048;
  let currentShadowsEnabled: boolean = renderer.shadowMap.enabled;
  let currentPixelRatio: number = renderer.getPixelRatio();
  let lastVisualSig = '';

  const applyVisual = (
    loc: WorldLocationDef | null,
    visual: EvaluatedVisualState,
    caps: ActualRenderCapabilities
  ) => {
    const nextSig = [
      loc?.locationId ?? 'none',
      visual.profileId,
      visual.exposure.toFixed(3),
      visual.ambientIntensity.toFixed(3),
      visual.ambientColorHex,
      visual.hemiIntensity.toFixed(3),
      visual.hemiSkyColorHex,
      visual.hemiGroundColorHex,
      visual.keyIntensity.toFixed(3),
      visual.keyColorHex,
      visual.keyPositionCm.x.toFixed(1),
      visual.keyPositionCm.y.toFixed(1),
      visual.keyPositionCm.z.toFixed(1),
      visual.keyTargetCm.x.toFixed(1),
      visual.keyTargetCm.y.toFixed(1),
      visual.keyTargetCm.z.toFixed(1),
      visual.fillIntensity.toFixed(3),
      visual.fillColorHex,
      visual.rimIntensity.toFixed(3),
      visual.rimColorHex,
      visual.envIntensity.toFixed(3),
      visual.lampEnabled ? '1' : '0',
      visual.lampIntensity.toFixed(3),
      visual.lampColorHex,
      visual.lampPositionCm.x.toFixed(1),
      visual.lampPositionCm.y.toFixed(1),
      visual.lampPositionCm.z.toFixed(1),
      visual.lampDistanceCm.toFixed(0),
      visual.skyHex,
      visual.fogHex,
      visual.useFog ? '1' : '0',
      visual.shadowRadius.toFixed(2),
      visual.shadowHalfExtentCm.toFixed(0),
      caps.effectiveShadowSize,
      caps.effectiveShadowsEnabled ? '1' : '0',
      caps.effectivePixelRatio.toFixed(2),
    ].join('|');

    if (nextSig === lastVisualSig) return;
    lastVisualSig = nextSig;

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = visual.exposure;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    if (Math.abs(caps.effectivePixelRatio - currentPixelRatio) > 0.005) {
      currentPixelRatio = caps.effectivePixelRatio;
      renderer.setPixelRatio(currentPixelRatio);
    }

    floor.visible = !loc;
    grid.visible = !loc;
    if (!loc) {
      const darkStudio =
        visual.profileId === 'malam_misteri' || visual.profileId === 'indoor_lampu';
      floorMat.color.setHex(darkStudio ? 0x262c38 : 0xd0d6e0);
    }

    bgColor.set(visual.skyHex);
    scene.background = bgColor;
    if (visual.useFog) {
      sharedFog.color.set(visual.fogHex);
      sharedFog.near = cmToRig(visual.fogNearCm);
      sharedFog.far = cmToRig(visual.fogFarCm);
      scene.fog = sharedFog;
    } else {
      scene.fog = null;
    }

    scene.environmentIntensity = visual.envIntensity;

    ambient.color.set(visual.ambientColorHex);
    ambient.intensity = visual.ambientIntensity;
    hemi.color.set(visual.hemiSkyColorHex);
    hemi.groundColor.set(visual.hemiGroundColorHex);
    hemi.intensity = visual.hemiIntensity;

    keyLight.color.set(visual.keyColorHex);
    keyLight.intensity = visual.keyIntensity;
    keyLight.position.set(
      cmToRig(visual.keyPositionCm.x),
      cmToRig(visual.keyPositionCm.y),
      cmToRig(visual.keyPositionCm.z)
    );
    keyLight.target.position.set(
      cmToRig(visual.keyTargetCm.x),
      cmToRig(visual.keyTargetCm.y),
      cmToRig(visual.keyTargetCm.z)
    );
    keyLight.target.updateMatrixWorld();

    const wantShadows = caps.effectiveShadowsEnabled && caps.effectiveShadowSize > 0;
    if (wantShadows !== currentShadowsEnabled) {
      currentShadowsEnabled = wantShadows;
      renderer.shadowMap.enabled = wantShadows;
      renderer.shadowMap.needsUpdate = true;
    }
    keyLight.castShadow = wantShadows;
    if (wantShadows) {
      if (caps.effectiveShadowSize !== currentShadowSize) {
        currentShadowSize = caps.effectiveShadowSize;
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose();
          keyLight.shadow.map = null;
        }
        keyLight.shadow.mapSize.set(currentShadowSize, currentShadowSize);
        keyLight.shadow.needsUpdate = true;
      }
      const half = cmToRig(visual.shadowHalfExtentCm);
      Object.assign(keyLight.shadow.camera, {
        left: -half,
        right: half,
        top: half,
        bottom: -half,
        near: Math.max(0.15, cmToRig(visual.shadowNearCm)),
        far: Math.max(10, cmToRig(visual.shadowFarCm)),
      });
      keyLight.shadow.camera.updateProjectionMatrix();
      const isExt = loc && loc.kind !== 'interior';
      keyLight.shadow.bias = isExt ? -0.00018 : -0.00014;
      keyLight.shadow.normalBias = isExt ? 0.018 : 0.012;
      // Keep the penumbra width comparable across shadow-map quality tiers.
      keyLight.shadow.radius = visual.shadowRadius * (currentShadowSize / 2048);
      keyLight.shadow.intensity = isExt ? 0.86 : 0.78;
    }

    fillLight.color.set(visual.fillColorHex);
    fillLight.intensity = visual.fillIntensity;
    fillLight.position.set(
      cmToRig(visual.fillPositionCm.x),
      cmToRig(visual.fillPositionCm.y),
      cmToRig(visual.fillPositionCm.z)
    );
    fillLight.visible = visual.fillIntensity > 0.002;

    rimLight.color.set(visual.rimColorHex);
    rimLight.intensity = visual.rimIntensity;
    rimLight.position.set(
      cmToRig(visual.rimPositionCm.x),
      cmToRig(visual.rimPositionCm.y),
      cmToRig(visual.rimPositionCm.z)
    );
    rimLight.visible = visual.rimIntensity > 0.002;

    if (visual.lampEnabled && visual.lampIntensity > 0.005) {
      lampLight.visible = true;
      lampLight.color.set(visual.lampColorHex);
      lampLight.intensity = visual.lampIntensity * 6.8;
      lampLight.distance = cmToRig(visual.lampDistanceCm);
      lampLight.position.set(
        cmToRig(visual.lampPositionCm.x),
        cmToRig(visual.lampPositionCm.y),
        cmToRig(visual.lampPositionCm.z)
      );
    } else {
      lampLight.visible = false;
      lampLight.intensity = 0;
    }
  };

  return {
    applyVisual,
    dispose: () => {
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
      environment.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      grid.geometry.dispose();
      if (Array.isArray(grid.material)) {
        grid.material.forEach((m) => m.dispose());
      } else {
        grid.material.dispose();
      }
    },
  };
}

export function createSharedContactShadowResources(): {
  geometry: THREE.PlaneGeometry;
  material: THREE.MeshBasicMaterial;
  dispose: () => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gr = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    gr.addColorStop(0, 'rgba(16, 20, 30, 0.92)');
    gr.addColorStop(0.42, 'rgba(16, 20, 30, 0.68)');
    gr.addColorStop(0.72, 'rgba(16, 20, 30, 0.14)');
    gr.addColorStop(1, 'rgba(16, 20, 30, 0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.PlaneGeometry(1.96, 1.28);
  const material = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
  return {
    geometry,
    material,
    dispose: () => {
      tex.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

export function collectEpisodeActorSpecs(
  episode: KiboverseEpisodeRecord | null
): Map<string, EpisodeCastMember> {
  const map = new Map<string, EpisodeCastMember>();
  if (!episode) return map;
  const castById = new Map(episode.cast.map((c) => [c.castId, c]));
  const flatShots = flattenEpisodeShots(episode.scenes);
  for (const fs of flatShots) {
    const placements = resolveShotPlacements(fs, {}, false);
    for (const pl of placements) {
      const member = castById.get(pl.castId);
      if (member && !map.has(pl.actorId)) {
        map.set(pl.actorId, member);
      }
    }
  }
  return map;
}

export function applyShotPlacementAppearanceOverride(
  member: EpisodeCastMember,
  placement: {
    outfitStyleOverride?: string;
    accessoriesOverride?: Partial<EpisodeCastMember['snapshotConfig']['accessories']>;
  } | null | undefined
): EpisodeCastMember {
  if (!placement || (!placement.outfitStyleOverride && !placement.accessoriesOverride)) {
    return member;
  }
  const nextSnap = { ...member.snapshotConfig };
  if (placement.outfitStyleOverride && placement.outfitStyleOverride.trim()) {
    const reqOutfit = sanitizeOutfitId(placement.outfitStyleOverride.trim());
    nextSnap.outfitStyle = reqOutfit;
    const builtin = CLOTHING_LIBRARY.find((c) => c.id === reqOutfit);
    const fit = sanitizeOutfitFitting(
      nextSnap.outfitFittingMap?.[reqOutfit] ??
        builtin?.defaultFitting ??
        nextSnap.outfitFitting ??
        DEFAULT_OUTFIT_FITTING
    );
    nextSnap.outfitFitting = fit;
    nextSnap.outfitFittingMap = {
      ...(nextSnap.outfitFittingMap ?? {}),
      [reqOutfit]: fit,
    };
  }
  if (placement.accessoriesOverride && typeof placement.accessoriesOverride === 'object') {
    nextSnap.accessories = sanitizeAccessoryConfig({
      ...nextSnap.accessories,
      ...placement.accessoriesOverride,
    });
  }
  return {
    ...member,
    snapshotConfig: nextSnap,
  };
}

export function applyActorFrameToInstance(
  inst: ProductionActorInstance,
  af: EvaluatedActorFrame,
  timeSec: number,
  lipSync: DeterministicActorLipSyncState | null,
  contactOpacity: number
): void {
  if (!inst.assetsReady) {
    inst.rig.root.visible = false;
    inst.contactDisc.visible = false;
    return;
  }
  inst.rig.root.visible = af.visible;
  inst.contactDisc.visible = af.visible && af.groundingMode !== 'airborne' && contactOpacity > 0.005;
  if (!af.visible) return;

  inst.rig.root.position.set(af.rigPosition[0], af.rigPosition[1], af.rigPosition[2]);
  inst.rig.root.rotation.set(0, af.yawRad, 0);
  inst.rig.pose(af.pose);

  inst.contactDisc.position.set(af.rigPosition[0], af.rigPosition[1] + 0.005, af.rigPosition[2]);
  const heightRatio = Math.max(0.55, Math.min(1.4, inst.calibratedHeightUnits / 2.9));
  inst.contactDisc.rotation.set(-Math.PI / 2, 0, af.yawRad);
  inst.contactDisc.scale.set(heightRatio, heightRatio, 1);

  const qIntensity = Math.round(af.expressionIntensity * 20) / 20;
  const exprKey = `${af.expressionId}|${qIntensity.toFixed(2)}`;
  if (exprKey !== inst.lastExprKey) {
    inst.lastExprKey = exprKey;
    inst.rig.setExpressionPreset?.(af.expressionId, true, qIntensity);
  }

  const gx = Math.round(af.gaze.x * 20) / 20;
  const gy = Math.round(af.gaze.y * 20) / 20;
  const gazeKey = `${gx.toFixed(2)}|${gy.toFixed(2)}`;
  if (gazeKey !== inst.lastGazeKey) {
    inst.lastGazeKey = gazeKey;
    inst.rig.setGaze?.(gx, gy);
  }

  if (lipSync?.active) {
    const qOpen = Math.round(lipSync.mouthOpen * 25) / 25;
    const qO = Math.round(lipSync.mouthO * 25) / 25;
    const qSmile = Math.round(lipSync.mouthSmile * 25) / 25;
    const lipKey = `audio|${qOpen.toFixed(2)}|${qO.toFixed(2)}|${qSmile.toFixed(2)}`;
    if (lipKey !== inst.lastLipKey) {
      inst.lastLipKey = lipKey;
      inst.rig.setLipSyncState?.({
        active: true,
        mouthOpen: qOpen,
        mouthO: qO,
        mouthSmile: qSmile,
        elapsedSec: timeSec,
      });
    }
  } else if (af.expressionId === 'berbicara') {
    const syll1 = Math.max(0, Math.sin(timeSec * 12.5));
    const syll2 = Math.max(0, Math.sin(timeSec * 7.8 + 1.1));
    const mouthOpen = Number(
      Math.min(0.95, (0.2 + syll1 * 0.58 + syll2 * 0.22) * qIntensity).toFixed(2)
    );
    const mouthO = Number((Math.max(0, Math.sin(timeSec * 4.4)) * 0.32 * qIntensity).toFixed(2));
    const mouthSmile = Number(
      (0.42 + (Math.sin(timeSec * 3.1) * 0.22 - 0.07) * qIntensity).toFixed(2)
    );
    const lipKey = `fallback|${mouthOpen}|${mouthO}|${mouthSmile}`;
    if (lipKey !== inst.lastLipKey) {
      inst.lastLipKey = lipKey;
      inst.rig.setLipSyncState?.({
        active: true,
        mouthOpen,
        mouthO,
        mouthSmile,
        elapsedSec: timeSec,
      });
    }
  } else {
    if (inst.lastLipKey !== 'off') {
      inst.lastLipKey = 'off';
      inst.rig.setLipSyncState?.(null);
    }
    if (isNpcFace(af.member.snapshotConfig.faceStyle) &&
        (af.expressionId === 'berkedip' || af.expressionId === 'tertawa')) {
      inst.rig.sampleNpcMotion?.(timeSec);
      inst.lastBlinkClosed = false;
      return;
    }
    const blinkClosed =
      af.member.snapshotConfig.autoBlink &&
      af.expressionId !== 'wink' &&
      af.expressionId !== 'tertawa' &&
      isDeterministicBlinkClosed(inst.actorId, timeSec);
    if (blinkClosed !== inst.lastBlinkClosed) {
      inst.lastBlinkClosed = blinkClosed;
      if (blinkClosed) {
        inst.rig.face({ eyes: 'closed' });
      } else {
        inst.rig.setExpressionPreset?.(af.expressionId, true, qIntensity);
      }
    }
  }
}

export function applyProductionCameraToThree(
  camera: THREE.PerspectiveCamera,
  evalCam: EvaluatedProductionCamera,
  controlsTarget?: THREE.Vector3 | null
): void {
  const nearUnits = Math.max(0.03, Math.min(2.0, cmToRig(evalCam.nearCm)));
  const farUnits = Math.max(120, Math.min(1000, cmToRig(evalCam.farCm)));
  if (
    Math.abs(camera.fov - evalCam.verticalFovDeg) > 0.01 ||
    Math.abs(camera.near - nearUnits) > 0.001 ||
    Math.abs(camera.far - farUnits) > 1
  ) {
    camera.fov = evalCam.verticalFovDeg;
    camera.near = nearUnits;
    camera.far = farUnits;
    camera.updateProjectionMatrix();
  }
  const px = cmToRig(evalCam.positionCm.x);
  const py = cmToRig(evalCam.positionCm.y);
  const pz = cmToRig(evalCam.positionCm.z);
  const tx = cmToRig(evalCam.targetCm.x);
  const ty = cmToRig(evalCam.targetCm.y);
  const tz = cmToRig(evalCam.targetCm.z);
  camera.position.set(px, py, pz);
  camera.up.set(0, 1, 0);
  camera.lookAt(tx, ty, tz);
  if (Math.abs(evalCam.rollDeg) > 0.01) {
    camera.rotateZ(THREE.MathUtils.degToRad(evalCam.rollDeg));
  }
  if (controlsTarget) {
    controlsTarget.set(tx, ty, tz);
  }
}

export function computeDiagnosticCameraPose(
  frame: EvaluatedWorldProductionFrame,
  mode: DiagnosticCameraMode,
  aspect: number,
  actorMap: Map<string, ProductionActorInstance>
): {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  near: number;
  far: number;
} {
  const spec = frame.cameraSpec;
  const safeAspect = Math.max(0.35, aspect || 9 / 16);
  const hasExplicitCamera =
    mode === 'auto' &&
    spec?.positionCm &&
    spec?.targetCm &&
    (Number.isFinite(spec.positionCm.x) ||
      Number.isFinite(spec.positionCm.y) ||
      Number.isFinite(spec.positionCm.z));

  if (hasExplicitCamera && spec?.positionCm && spec?.targetCm) {
    const fov =
      typeof spec.verticalFovDeg === 'number' && Number.isFinite(spec.verticalFovDeg)
        ? spec.verticalFovDeg
        : diagnosticLensToFovDeg(spec.focalLengthMm ?? spec.lensMm);
    return {
      position: [
        cmToRig(spec.positionCm.x || 0),
        cmToRig(spec.positionCm.y ?? 140),
        cmToRig(spec.positionCm.z ?? 380),
      ],
      target: [
        cmToRig(spec.targetCm.x || 0),
        cmToRig(spec.targetCm.y ?? 130),
        cmToRig(spec.targetCm.z || 0),
      ],
      fov,
      near: 0.05,
      far: 500,
    };
  }

  let fov = diagnosticLensToFovDeg(mode === 'wide' ? 28 : 38);
  const visibleActors = frame.actors.filter((a) => a.visible);
  if (visibleActors.length === 0) {
    const loc = frame.world.location;
    if (loc) {
      const cx = cmToRig(loc.originCm.x + loc.sizeCm.x * 0.5);
      const cy = cmToRig(loc.floorLevelCm + Math.min(loc.sizeCm.y * 0.36, 120));
      const cz = cmToRig(loc.originCm.z + loc.sizeCm.z * 0.5);
      const span = Math.max(cmToRig(loc.sizeCm.x), cmToRig(loc.sizeCm.z), 6);
      if (loc.kind === 'interior') {
        return {
          position: [
            cmToRig(loc.originCm.x + loc.sizeCm.x * 0.88),
            cmToRig(loc.floorLevelCm + Math.min(loc.sizeCm.y - 35, 225)),
            cmToRig(loc.originCm.z + loc.sizeCm.z * 0.12),
          ],
          target: [cx, cy, cz],
          fov: 60,
          near: 0.05,
          far: 500,
        };
      }
      if (mode === 'side') {
        return {
          position: [cx + span * 0.9, cy + span * 0.3, cz],
          target: [cx, cy, cz],
          fov,
          near: 0.05,
          far: 500,
        };
      }
      return {
        position: [cx, cy + span * 0.35, cz - span * 0.85],
        target: [cx, cy, cz],
        fov,
        near: 0.05,
        far: 500,
      };
    }
    return {
      position: [0, 1.95, 6.8],
      target: [0, 1.32, 0],
      fov,
      near: 0.05,
      far: 500,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  let maxH = -Infinity;

  for (const a of visibleActors) {
    const inst = actorMap.get(a.actorId);
    const h = inst ? inst.calibratedHeightUnits : computeCalibratedBodyScale(a.member).heightUnits;
    // Reserve shoulder, hair and gesture room even in narrow portrait previews.
    const padX = Math.max(0.76, h * 0.35);
    minY = Math.min(minY, a.rigPosition[1]);
    minX = Math.min(minX, a.rigPosition[0] - padX);
    maxX = Math.max(maxX, a.rigPosition[0] + padX);
    minZ = Math.min(minZ, a.rigPosition[2] - 0.5);
    maxZ = Math.max(maxZ, a.rigPosition[2] + 0.5);
    maxH = Math.max(maxH, a.rigPosition[1] + h);
  }

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const height = maxH - minY;
  const cy = minY + height * 0.53;
  const spanX = Math.max(1.4, maxX - minX);
  const spanZ = Math.max(1.0, maxZ - minZ);
  const vFovRad = THREE.MathUtils.degToRad(fov);
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * safeAspect);
  const distV = (height * 0.6) / Math.tan(vFovRad * 0.5);
  const distH = ((mode === 'side' ? spanZ : spanX) * 0.6) / Math.tan(hFovRad * 0.5);
  const autoDist = Math.max(4.9, Math.max(distV, distH) * 1.12 + (mode === 'side' ? spanX : spanZ) * 0.5);

  const loc = frame.world.location;
  let pos: [number, number, number];
  if (loc && loc.kind === 'interior') {
    const margin = cmToRig(22);
    const minRx = cmToRig(loc.originCm.x) + margin;
    const maxRx = cmToRig(loc.originCm.x + loc.sizeCm.x) - margin;
    const minRy = cmToRig(loc.floorLevelCm) + cmToRig(35);
    const maxRy = cmToRig(loc.floorLevelCm + loc.sizeCm.y) - cmToRig(24);
    const minRz = cmToRig(loc.originCm.z) + margin;
    const maxRz = cmToRig(loc.originCm.z + loc.sizeCm.z) - margin;
    const midX = (minRx + maxRx) * 0.5;
    const midZ = (minRz + maxRz) * 0.5;
    const clamp = (v: number, lo: number, hi: number) =>
      lo <= hi ? Math.max(lo, Math.min(hi, v)) : (lo + hi) * 0.5;
    const sideSign = cx > midX ? -1 : 1;
    const depthSign = cz > midZ ? -1 : 1;
    if (mode === 'wide') {
      fov = Math.max(fov, 64);
      pos = [
        sideSign > 0 ? maxRx : minRx,
        clamp(maxRy - cmToRig(28), minRy, maxRy),
        depthSign > 0 ? maxRz : minRz,
      ];
    } else if (mode === 'side') {
      const d = Math.max(autoDist * 0.9, cmToRig(180));
      pos = [
        clamp(cx + sideSign * d, minRx, maxRx),
        clamp(cy + 0.18, minRy, maxRy),
        clamp(cz + 0.25, minRz, maxRz),
      ];
    } else {
      const d = autoDist;
      pos = [
        clamp(cx, minRx, maxRx),
        clamp(cy + 0.18, minRy, maxRy),
        clamp(cz + depthSign * d, minRz, maxRz),
      ];
    }
  } else if (mode === 'wide') {
    const d = Math.max(autoDist * 1.38, 7.6);
    pos = [cx, cy + 0.52, cz + d];
  } else if (mode === 'side') {
    const d = Math.max(autoDist * 1.12, 6.2);
    pos = [cx + d, cy + 0.18, cz + 0.25];
  } else {
    const d = mode === 'front' ? autoDist * 0.96 : autoDist;
    pos = [cx, cy + 0.12, cz + d];
  }

  // When walls limit dolly distance, widen only enough to fit the group.
  if (loc?.kind === 'interior' && mode !== 'wide') {
    const distance = Math.max(0.1, Math.hypot(pos[0] - cx, pos[2] - cz));
    const width = mode === 'side' ? spanZ : spanX;
    const halfFrame = Math.max(height * 0.61, width * 0.58 / safeAspect);
    fov = Math.min(68, Math.max(fov, THREE.MathUtils.radToDeg(2 * Math.atan(halfFrame / distance))));
  }
  return {
    position: pos,
    target: [cx, cy, cz],
    fov,
    near: 0.05,
    far: 500,
  };
}

export function disposeActorInstance(
  scene: THREE.Scene,
  inst: ProductionActorInstance
): void {
  inst.loadToken += 1;
  try {
    inst.rig.setAppearance?.(
      DEFAULT_HEAD_CONFIG,
      EMPTY_ACCESSORY_CONFIG,
      { asset: null, config: { ...DEFAULT_EXTERNAL_HAIR_CONFIG } },
      null
    );
  } catch {
    // ignore teardown guard
  }
  if (inst.clonedHair) {
    inst.clonedHair.dispose();
    inst.clonedHair = null;
  }
  if (inst.clonedAccessory) {
    inst.clonedAccessory.dispose();
    inst.clonedAccessory = null;
  }
  scene.remove(inst.rig.root);
  scene.remove(inst.contactDisc);
  inst.rig.dispose();
  inst.kit.dispose();
}

export function applyResolvedAppearanceToInstance(
  inst: ProductionActorInstance,
  member: EpisodeCastMember,
  hairAsset: LoadedExternalHairAsset | null,
  clothingAsset: LoadedExternalClothingAsset | null,
  accessoryAsset: LoadedExternalAccessoryAsset | null,
  gpuInfo: GpuCapabilityInfo
): void {
  const snap = member.snapshotConfig;
  const bodyProfile = sanitizeBodyProfile(snap.bodyProfile);
  const outfitId = sanitizeOutfitId(snap.outfitStyle);
  const { scale, heightUnits } = computeCalibratedBodyScale(member);
  inst.calibratedHeightUnits = heightUnits;

  if (inst.clonedHair) {
    inst.rig.setAppearance?.(
      snap.head ?? DEFAULT_HEAD_CONFIG,
      snap.accessories ?? EMPTY_ACCESSORY_CONFIG,
      { asset: null, config: { ...DEFAULT_EXTERNAL_HAIR_CONFIG } },
      null
    );
    inst.clonedHair.dispose();
    inst.clonedHair = null;
  }
  if (inst.clonedAccessory) {
    inst.clonedAccessory.dispose();
    inst.clonedAccessory = null;
  }

  const clonedHair = hairAsset ? cloneExternalHairAssetForInstance(hairAsset) : null;
  const clonedAccessory = accessoryAsset
    ? cloneExternalAccessoryAssetForInstance(accessoryAsset)
    : null;
  inst.clonedHair = clonedHair;
  inst.clonedAccessory = clonedAccessory;

  inst.rig.setFaceConfig?.(snap.faceStyle, snap.eyeConfig);
  inst.rig.setAutoBlink?.(false);
  inst.rig.setAppearance?.(
    snap.head ?? DEFAULT_HEAD_CONFIG,
    snap.accessories ?? EMPTY_ACCESSORY_CONFIG,
    { asset: clonedHair, config: snap.externalConfig ?? DEFAULT_EXTERNAL_HAIR_CONFIG },
    clonedAccessory
      ? {
          asset: clonedAccessory,
          config: snap.externalAccessoryConfig ?? DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
        }
      : null
  );
  inst.rig.setBodyProfile?.(bodyProfile);
  inst.rig.setBodyScale?.(scale);
  inst.rig.setSkinColor?.(snap.skinColor || DEFAULT_SKIN_COLOR);
  const fit = snap.outfitFittingMap?.[outfitId] ?? snap.outfitFitting;
  inst.rig.setOutfit?.(
    outfitId,
    fit,
    bodyProfile,
    isCustomClothingId(outfitId) && clothingAsset
      ? { asset: clothingAsset, fit: snap.customOutfitFitMap?.[outfitId] ?? null }
      : null
  );
  inst.rig.setOutline(false);

  const maxAniso = Math.min(8, gpuInfo.maxAnisotropy);
  auditAndEnhanceObjectMaterials(inst.rig.root, { maxAnisotropy: maxAniso, kind: 'character' });
  if (clonedHair?.rootGroup) {
    auditAndEnhanceObjectMaterials(clonedHair.rootGroup, { maxAnisotropy: maxAniso, kind: 'hair' });
  }
  if (clonedAccessory?.rootGroup) {
    auditAndEnhanceObjectMaterials(clonedAccessory.rootGroup, {
      maxAnisotropy: maxAniso,
      kind: 'accessory',
    });
  }
  inst.lastExprKey = '';
  inst.lastGazeKey = '';
  inst.lastTalkBucket = -1;
  inst.lastLipKey = '';
  inst.lastBlinkClosed = false;
  inst.assetsReady = true;
  inst.loading = false;
}

export function resolveDeterministicPrevShotEndCamera(
  episode: KiboverseEpisodeRecord,
  frame: EvaluatedWorldProductionFrame,
  worldHandle: WorldSceneHandle,
  aspect: number
): Pick<
  EvaluatedProductionCamera,
  'positionCm' | 'targetCm' | 'verticalFovDeg' | 'rollDeg'
> | null {
  if (
    !frame.activeShot ||
    frame.activeShot.shot.cameraSpec?.cutMode !== 'blend' ||
    frame.activeShot.index <= 1
  ) {
    return null;
  }
  const prevShot = frame.flatShots[frame.activeShot.index - 2];
  if (!prevShot) return null;
  const prevFrame = evaluateWorldProductionFrame(
    episode,
    Math.max(prevShot.startSec, prevShot.endSec - 0.001),
    { missingAssetKeys: worldHandle.missingAssetKeys }
  );
  const prevCam = evaluateProductionCamera(prevFrame, {
    aspectOverride: aspect || 9 / 16,
  });
  if (!prevCam.ready) return null;
  return {
    positionCm: { ...prevCam.positionCm },
    targetCm: { ...prevCam.targetCm },
    verticalFovDeg: prevCam.verticalFovDeg,
    rollDeg: prevCam.rollDeg,
  };
}

// =============================================================================
// ISOLATED DETERMINISTIC OFFSCREEN 1080 × 1920 3D EXPORT SESSION (P3.2)
// =============================================================================

export interface Mp4ExportStagePreloadSummary {
  actorCount: number;
  locationCount: number;
  worldPropCount: number;
  gpuInfo: GpuCapabilityInfo;
  visualCapabilities: ActualRenderCapabilities;
  missingActorAssets: string[];
  missingWorldAssets: string[];
}

export interface Mp4ExportStageSession {
  readonly canvas: HTMLCanvasElement;
  readonly gpuInfo: GpuCapabilityInfo;
  readonly visualCapabilities: ActualRenderCapabilities;
  isContextLost: () => boolean;
  preloadAllAssets: (
    timeoutMs?: number,
    onProgress?: (loaded: number, total: number, detail: string) => void
  ) => Promise<Mp4ExportStagePreloadSummary>;
  renderFrameAtTimecode: (timeSec: number, timeoutMs?: number) => Promise<void>;
  dispose: () => void;
}

export function waitForWebGlRenderComplete(
  renderer: THREE.WebGLRenderer,
  timeoutMs = 8000
): Promise<void> {
  const gl = renderer.getContext();
  if (!gl) return Promise.resolve();
  if (typeof gl.isContextLost === 'function' && gl.isContextLost()) {
    return Promise.reject(new Error('Konteks WebGL terputus sebelum GPU selesai merender.'));
  }

  const gl2 = gl as WebGL2RenderingContext;
  if (typeof gl2.fenceSync === 'function') {
    const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl2.flush();
    if (!sync) return Promise.resolve();
    const started = performance.now();
    return new Promise<void>((resolve, reject) => {
      const check = () => {
        if (gl2.isContextLost()) {
          try {
            gl2.deleteSync(sync);
          } catch {
            // ignore
          }
          reject(new Error('Konteks WebGL terputus saat sinkronisasi GPU.'));
          return;
        }
        const state = gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
        if (state === gl2.SIGNALED || state === gl2.CONDITION_SATISFIED) {
          gl2.deleteSync(sync);
          resolve();
          return;
        }
        if (performance.now() - started >= timeoutMs) {
          gl2.deleteSync(sync);
          gl2.finish();
          resolve();
          return;
        }
        window.setTimeout(check, 2);
      };
      check();
    });
  }

  gl.finish();
  return Promise.resolve();
}

/**
 * Creates a completely isolated 1080 × 1920 deterministic 3D export stage using
 * the exact same `ProductionSceneViewport` lighting rig, actor rigs, material audit,
 * worldBuilder, IK/collision, lip-sync, and camera evaluator.
 */
export function createMp4ExportStageSession(
  frozenEpisode: KiboverseEpisodeRecord,
  resolvers: ProductionAssetResolvers,
  options?: {
    allowSoftwareFallback?: boolean;
  }
): Mp4ExportStageSession {
  const isSoftwareGl = detectSoftwareGl();
  const canvas = document.createElement('canvas');
  canvas.width = MASTER_EXPORT_WIDTH;
  canvas.height = MASTER_EXPORT_HEIGHT;

  let contextLost = false;
  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    canvas.removeEventListener('webglcontextlost', onContextLost);
    throw new Error(
      err instanceof Error
        ? `Gagal membuat renderer WebGL 1080×1920: ${err.message}`
        : 'Renderer WebGL 1080×1920 tidak tersedia.'
    );
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const rawGpuInfo = queryGpuCapabilityInfo(renderer, isSoftwareGl);
  // Master export strictly uses 1:1 native 1080x1920 pixel output (never multiplied DPR)
  const exportGpuInfo: GpuCapabilityInfo = {
    ...rawGpuInfo,
    devicePixelRatio: 1,
  };

  renderer.setPixelRatio(1);
  renderer.setSize(MASTER_EXPORT_WIDTH, MASTER_EXPORT_HEIGHT, false);
  renderer.shadowMap.enabled = !isSoftwareGl || Boolean(options?.allowSoftwareFallback);
  renderer.shadowMap.type = THREE.PCFShadowMap;
  setWorldTextureAnisotropy(Math.min(8, exportGpuInfo.maxAnisotropy));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, 9 / 16, 0.05, 500);
  camera.position.set(0, 1.85, 6.8);

  const visualRig = createProductionVisualRig(scene, renderer, exportGpuInfo);
  const contactRes = createSharedContactShadowResources();
  const worldHandle = createWorldSceneHandle();
  scene.add(worldHandle.root);

  const actorMap = new Map<string, ProductionActorInstance>();
  // Preload cache per (member+override) key so mid-episode outfit switches resolve immediately
  const resolvedAppearanceCache = new Map<
    string,
    {
      hairAsset: LoadedExternalHairAsset | null;
      clothingAsset: LoadedExternalClothingAsset | null;
      accessoryAsset: LoadedExternalAccessoryAsset | null;
      error: string | null;
    }
  >();
  let disposed = false;

  const exportQuality: PreviewQualitySpec = {
    ...MASTER_EXPORT_QUALITY_PRESET,
    shadowQuality: isSoftwareGl ? '1024' : '2048',
    antialias: exportGpuInfo.contextAntialias,
  };

  const baseVisual = resolveEffectiveVisualState({
    episode: frozenEpisode,
    scene: frozenEpisode.scenes[0] ?? null,
    shot: frozenEpisode.scenes[0]?.shots[0] ?? null,
    location: null,
    timeSec: 0,
    previewQualityOverride: exportQuality,
  });
  const baseCaps = resolveActualPreviewCapabilities(
    exportQuality,
    baseVisual.shadows,
    exportGpuInfo
  );

  const ensureAndLoadAppearance = async (
    inst: ProductionActorInstance,
    member: EpisodeCastMember
  ): Promise<void> => {
    const key = buildActorAppearanceKey(member);
    if (inst.appearanceKey === key && inst.assetsReady) return;

    const cached = resolvedAppearanceCache.get(key);
    if (cached) {
      inst.appearanceKey = key;
      inst.loadError = cached.error;
      applyResolvedAppearanceToInstance(
        inst,
        member,
        cached.hairAsset,
        cached.clothingAsset,
        cached.accessoryAsset,
        exportGpuInfo
      );
      return;
    }

    inst.appearanceKey = key;
    inst.loadError = null;
    inst.assetsReady = false;
    inst.loading = true;

    const snap = member.snapshotConfig;
    const outfitId = sanitizeOutfitId(snap.outfitStyle);
    const hairId = snap.externalConfig?.enabled ? snap.externalConfig.activeId : null;
    const accId = snap.externalAccessoryConfig?.enabled
      ? snap.externalAccessoryConfig.activeId
      : null;
    const needsCustomClothing = isCustomClothingId(outfitId);

    const [hairRes, clothRes, accRes] = await Promise.all([
      hairId
        ? resolvers.resolveHairAsset(member, hairId)
        : Promise.resolve<{
            asset: LoadedExternalHairAsset | null;
            record: StoredGlbHairRecord | null;
            error?: string;
          }>({ asset: null, record: null }),
      needsCustomClothing ? resolvers.resolveClothingAsset(member, outfitId) : Promise.resolve(null),
      accId
        ? resolvers.resolveAccessoryAsset(member, accId)
        : Promise.resolve({ asset: null, record: null }),
    ]);

    if (disposed) return;
    const errMsg = hairRes.error ?? null;
    const entry = {
      hairAsset: hairRes.asset ?? null,
      clothingAsset: clothRes ?? null,
      accessoryAsset: accRes.asset ?? null,
      error: errMsg,
    };
    resolvedAppearanceCache.set(key, entry);
    inst.loadError = errMsg;
    applyResolvedAppearanceToInstance(
      inst,
      member,
      entry.hairAsset,
      entry.clothingAsset,
      entry.accessoryAsset,
      exportGpuInfo
    );
  };

  const createActorSkeletonInstance = (
    actorId: string,
    member: EpisodeCastMember
  ): ProductionActorInstance => {
    const kit = createStudioKit(renderer);
    const rig = createLumiRig(kit);
    rig.name = `${member.name} (${actorId})`;
    rig.pose();
    rig.root.visible = false;
    scene.add(rig.root);

    const contactDisc = new THREE.Mesh(contactRes.geometry, contactRes.material);
    contactDisc.rotation.x = -Math.PI / 2;
    contactDisc.position.y = 0.005;
    contactDisc.visible = false;
    scene.add(contactDisc);

    const inst: ProductionActorInstance = {
      actorId,
      castId: member.castId,
      episodeId: frozenEpisode.episodeId,
      appearanceKey: '',
      loadToken: 0,
      kit,
      rig,
      clonedHair: null,
      clonedAccessory: null,
      cachedHairId: null,
      cachedHairAsset: null,
      cachedAccId: null,
      cachedAccAsset: null,
      cachedClothId: null,
      cachedClothAsset: null,
      contactDisc,
      calibratedHeightUnits: 2.9,
      assetsReady: false,
      loading: false,
      loadError: null,
      lastExprKey: '',
      lastGazeKey: '',
      lastTalkBucket: -1,
      lastLipKey: '',
      lastBlinkClosed: false,
    };
    actorMap.set(actorId, inst);
    return inst;
  };

  const preloadAllAssets = async (
    timeoutMs = 25000,
    onProgress?: (loaded: number, total: number, detail: string) => void
  ): Promise<Mp4ExportStagePreloadSummary> => {
    if (disposed || contextLost) {
      throw new Error('Stage 3D tidak tersedia saat memuat aset.');
    }

    const neededSpecs = collectEpisodeActorSpecs(frozenEpisode);
    const castById = new Map(frozenEpisode.cast.map((c) => [c.castId, c]));
    const flatShots = flattenEpisodeShots(frozenEpisode.scenes);

    // Collect base actor specs + any shot-level overrides
    const preloadPairs: Array<{ actorId: string; member: EpisodeCastMember }> = [];
    const seenKeys = new Set<string>();
    for (const [aid, member] of neededSpecs.entries()) {
      const inst = actorMap.get(aid) ?? createActorSkeletonInstance(aid, member);
      const k = buildActorAppearanceKey(member);
      if (!seenKeys.has(`${aid}:${k}`)) {
        seenKeys.add(`${aid}:${k}`);
        preloadPairs.push({ actorId: aid, member });
      }
      void inst;
    }
    for (const fs of flatShots) {
      const placements = resolveShotPlacements(fs, {}, false);
      const rawPlacements = fs.shot.castPlacements ?? [];
      for (const pl of placements) {
        const base = castById.get(pl.castId);
        if (!base) continue;
        const rawPl = rawPlacements.find(
          (rp) => (rp.actorId?.trim() || rp.castId) === pl.actorId
        );
        const overridden = applyShotPlacementAppearanceOverride(base, rawPl);
        const k = buildActorAppearanceKey(overridden);
        if (!seenKeys.has(`${pl.actorId}:${k}`)) {
          seenKeys.add(`${pl.actorId}:${k}`);
          preloadPairs.push({ actorId: pl.actorId, member: overridden });
        }
      }
    }

    // Collect unique location/timecodes to warm world locations + GLB props
    const locationSampleTimes: number[] = [];
    const seenLocs = new Set<string>();
    for (const fs of flatShots) {
      const locKey = fs.locationId || '__default__';
      if (!seenLocs.has(locKey)) {
        seenLocs.add(locKey);
        locationSampleTimes.push(fs.startSec + 0.01);
      }
    }
    if (locationSampleTimes.length === 0) locationSampleTimes.push(0);

    const totalTasks = Math.max(1, preloadPairs.length + locationSampleTimes.length);
    let completedTasks = 0;
    const missingActorAssets: string[] = [];
    const missingWorldAssets = new Set<string>();

    const withDeadline = <T,>(promise: Promise<T>, label: string): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          reject(new Error(`Timeout memuat aset ${label} (> ${Math.round(timeoutMs / 1000)}s).`));
        }, timeoutMs);
        promise.then(
          (val) => {
            window.clearTimeout(timer);
            resolve(val);
          },
          (err) => {
            window.clearTimeout(timer);
            reject(err);
          }
        );
      });

    // 1. Preload all actor assets (hair/clothing/accessory GLBs + rigs)
    await withDeadline(
      Promise.all(
        preloadPairs.map(async ({ actorId, member }) => {
          const inst = actorMap.get(actorId) ?? createActorSkeletonInstance(actorId, member);
          await ensureAndLoadAppearance(inst, member);
          if (inst.loadError) {
            missingActorAssets.push(`${member.name}: ${inst.loadError}`);
          }
          completedTasks += 1;
          onProgress?.(completedTasks, totalTasks, `Memuat pemeran ${member.name}`);
        })
      ),
      'karakter/rambut/pakaian GLB'
    );

    // 2. Warm all world locations & wait for any GLB prop loaders to settle
    for (const sampleT of locationSampleTimes) {
      let pendingWorld = 0;
      const startWait = performance.now();
      do {
        if (disposed || contextLost) {
          throw new Error('Konteks WebGL terputus saat memuat properti dunia.');
        }
        const frame = evaluateWorldProductionFrame(frozenEpisode, sampleT, {
          missingAssetKeys: worldHandle.missingAssetKeys,
        });
        const sync = syncWorldSceneGraph(
          worldHandle,
          frozenEpisode.world,
          frame.world,
          () => {},
          baseVisual
        );
        pendingWorld = sync.loadingCount;
        for (const m of frame.world.missingAssets) {
          missingWorldAssets.add(m.name || m.propId);
        }
        if (pendingWorld > 0) {
          if (performance.now() - startWait > timeoutMs) {
            throw new Error(
              `Timeout memuat properti GLB lokasi (${pendingWorld} aset belum selesai).`
            );
          }
          await new Promise((r) => window.setTimeout(r, 25));
        }
      } while (pendingWorld > 0);

      completedTasks += 1;
      onProgress?.(completedTasks, totalTasks, 'Memuat lokasi & properti 3D');
    }

    // Re-apply initial t=0 actors cleanly so no shot override lingers on frame 0
    for (const [aid, member] of neededSpecs.entries()) {
      const inst = actorMap.get(aid);
      if (inst) await ensureAndLoadAppearance(inst, member);
    }

    // Compile shader programs & warm initial GPU state before first captured frame
    const frame0 = evaluateWorldProductionFrame(frozenEpisode, 0, {
      missingAssetKeys: worldHandle.missingAssetKeys,
    });
    syncWorldSceneGraph(worldHandle, frozenEpisode.world, frame0.world, () => {}, baseVisual);
    renderer.compile(scene, camera);

    return {
      actorCount: neededSpecs.size,
      locationCount: frozenEpisode.world?.locations?.length ?? 0,
      worldPropCount: frozenEpisode.world?.propInstances?.length ?? 0,
      gpuInfo: exportGpuInfo,
      visualCapabilities: baseCaps,
      missingActorAssets: Array.from(new Set(missingActorAssets)),
      missingWorldAssets: Array.from(missingWorldAssets),
    };
  };

  const renderFrameAtTimecode = async (timeSec: number, timeoutMs = 15000): Promise<void> => {
    if (disposed) {
      throw new Error('Sesi render 3D sudah dibersihkan.');
    }
    if (contextLost || renderer.getContext().isContextLost?.()) {
      contextLost = true;
      throw new Error('Konteks WebGL terputus saat proses rendering frame.');
    }

    const frame = evaluateWorldProductionFrame(frozenEpisode, timeSec, {
      missingAssetKeys: worldHandle.missingAssetKeys,
    });
    const neededSpecs = collectEpisodeActorSpecs(frozenEpisode);
    const activeRawPlacements = frame.activeShot?.shot.castPlacements ?? [];
    const activePlacementByActorId = new Map(
      activeRawPlacements.map((p) => [p.actorId?.trim() || p.castId, p])
    );

    // Ensure actor instances match active shot override (instant via preloaded cache)
    const actorPromises: Promise<void>[] = [];
    for (const [aid, member] of neededSpecs.entries()) {
      const inst = actorMap.get(aid) ?? createActorSkeletonInstance(aid, member);
      const effectiveMember = applyShotPlacementAppearanceOverride(
        member,
        activePlacementByActorId.get(aid)
      );
      if (inst.appearanceKey !== buildActorAppearanceKey(effectiveMember) || !inst.assetsReady) {
        actorPromises.push(ensureAndLoadAppearance(inst, effectiveMember));
      }
    }
    if (actorPromises.length > 0) {
      await Promise.all(actorPromises);
    }

    const activeScene = frame.activeShot
      ? frozenEpisode.scenes.find((s) => s.id === frame.activeShot?.sceneId) ??
        frozenEpisode.scenes[0] ??
        null
      : frozenEpisode.scenes[0] ?? null;

    const visual = resolveEffectiveVisualState({
      episode: frozenEpisode,
      scene: activeScene,
      shot: frame.activeShot?.shot ?? null,
      location: frame.world.location,
      timeSec: frame.timeSec,
      previewQualityOverride: exportQuality,
    });
    const visualCaps = resolveActualPreviewCapabilities(
      exportQuality,
      visual.shadows,
      exportGpuInfo
    );
    visualRig.applyVisual(frame.world.location, visual, visualCaps);
    contactRes.material.opacity = visual.contactShadow ? visual.contactShadowOpacity : 0;

    // Wait if world switches location and triggers an uncached GLB prop
    const waitStart = performance.now();
    let worldSync = syncWorldSceneGraph(
      worldHandle,
      frozenEpisode.world,
      frame.world,
      () => {},
      visual
    );
    while (worldSync.loadingCount > 0) {
      if (disposed || contextLost) {
        throw new Error('Konteks WebGL terputus saat menunggu properti dunia.');
      }
      if (performance.now() - waitStart > timeoutMs) {
        throw new Error('Timeout menunggu properti dunia 3D siap dirender.');
      }
      await new Promise((r) => window.setTimeout(r, 15));
      worldSync = syncWorldSceneGraph(
        worldHandle,
        frozenEpisode.world,
        frame.world,
        () => {},
        visual
      );
    }

    const activeActorById = new Map(frame.actors.map((a) => [a.actorId, a]));
    const lipSyncByCastId = evaluateDeterministicLipSyncForActors(frozenEpisode, frame.timeSec);

    for (const [aid, inst] of actorMap.entries()) {
      const af = activeActorById.get(aid);
      if (!af) {
        inst.rig.root.visible = false;
        inst.contactDisc.visible = false;
        continue;
      }
      const lipSync = lipSyncByCastId.get(af.member.castId) ?? lipSyncByCastId.get(aid) ?? null;
      applyActorFrameToInstance(
        inst,
        af,
        frame.timeSec,
        lipSync,
        visual.contactShadow ? visual.contactShadowOpacity : 0
      );
    }

    // Evaluate deterministic production camera (including explicit cutMode='blend' from previous shot)
    const prevShotEndCamera = resolveDeterministicPrevShotEndCamera(
      frozenEpisode,
      frame,
      worldHandle,
      9 / 16
    );
    const evalCam = evaluateProductionCamera(frame, {
      prevShotEndCamera,
      aspectOverride: 9 / 16,
    });

    if (evalCam.ready) {
      applyProductionCameraToThree(camera, evalCam, null);
    } else {
      const diag = computeDiagnosticCameraPose(frame, 'auto', 9 / 16, actorMap);
      camera.fov = diag.fov;
      camera.near = diag.near;
      camera.far = diag.far;
      camera.updateProjectionMatrix();
      camera.position.set(diag.position[0], diag.position[1], diag.position[2]);
      camera.up.set(0, 1, 0);
      camera.lookAt(diag.target[0], diag.target[1], diag.target[2]);
    }

    renderer.setViewport(0, 0, MASTER_EXPORT_WIDTH, MASTER_EXPORT_HEIGHT);
    renderer.render(scene, camera);
    await waitForWebGlRenderComplete(renderer, timeoutMs);
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener('webglcontextlost', onContextLost);
    for (const inst of actorMap.values()) {
      disposeActorInstance(scene, inst);
    }
    actorMap.clear();
    resolvedAppearanceCache.clear();
    disposeWorldSceneHandle(worldHandle);
    scene.remove(worldHandle.root);
    contactRes.dispose();
    visualRig.dispose();
    renderer.dispose();
    canvas.width = 1;
    canvas.height = 1;
  };

  return {
    canvas,
    gpuInfo: exportGpuInfo,
    visualCapabilities: baseCaps,
    isContextLost: () => contextLost || Boolean(renderer.getContext()?.isContextLost?.()),
    preloadAllAssets,
    renderFrameAtTimecode,
    dispose,
  };
}
