import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { HeadConfig } from './headEngine';
import type { AccessoryConfig } from './accessoriesEngine';
import type { ExternalHairConfig, LoadedExternalHairAsset } from './gltfHairLoader';
import type {
  ExternalAccessoryConfig,
  LoadedExternalAccessoryAsset,
} from './gltfAccessoryLoader';
import type { CustomClothingFitConfig, LoadedExternalClothingAsset } from './gltfClothingLoader';
import type { ExpressionKey, EyeCustomConfig, FaceStyleId } from './faceEngine';
import type { OutfitFittingConfig, OutfitId } from './clothingEngine';
import type { BodyProfileId } from './bodyProfile';

export type EyeState = 'normal' | 'happy' | 'wide' | 'closed' | 'half' | 'sad' | 'angry' | 'shy' | 'panic';
export type MouthState = 'pout' | 'smile' | 'grin' | 'open' | 'talk' | 'o' | 'frown' | 'wavy' | 'flat';
export type BrowState = 'neutral' | 'up' | 'sad' | 'angry' | 'confused' | 'worried';
export type FaceAccent = 'none' | 'shock' | 'question' | 'anger' | 'sweat';
export type MotionTestMode = 'idle' | 'turn_head' | 'walk' | 'run' | 'jump';

export interface FaceParams {
  eyes?: EyeState;
  mouth?: MouthState;
  brow?: BrowState;
  accent?: FaceAccent;
  lx?: number;
  ly?: number;
  blush?: number;
  blushLines?: boolean;
  faceStyle?: FaceStyleId;
}

export interface PoseParams {
  x?: number;
  y?: number;
  z?: number;
  hipsY?: number;
  hipsRx?: number;
  hipsRy?: number;
  hipsRz?: number;
  tx?: number;
  ty?: number;
  tz?: number;
  hx?: number;
  hy?: number;
  hz?: number;
  aLx?: number;
  aLy?: number;
  aLz?: number;
  eLx?: number;
  eLy?: number;
  eLz?: number;
  hLx?: number;
  hLy?: number;
  hLz?: number;
  aRx?: number;
  aRy?: number;
  aRz?: number;
  eRx?: number;
  eRy?: number;
  eRz?: number;
  hRx?: number;
  hRy?: number;
  hRz?: number;
  lL?: number;
  lLy?: number;
  lLz?: number;
  kL?: number;
  fLx?: number;
  lR?: number;
  lRy?: number;
  lRz?: number;
  kR?: number;
  fRx?: number;
  braidLx?: number;
  braidLz?: number;
  braidRx?: number;
  braidRz?: number;
  skirtSway?: number;
}

export interface LipSyncState {
  active: boolean;
  mouthOpen?: number;
  mouthO?: number;
  mouthSmile?: number;
  elapsedSec?: number;
}

export interface CharacterRig {
  name: string;
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  arms: [THREE.Group, THREE.Group];
  elbows: [THREE.Group, THREE.Group];
  hands: [THREE.Group, THREE.Group];
  legs: [THREE.Group, THREE.Group];
  knees: [THREE.Group, THREE.Group];
  feet: [THREE.Group, THREE.Group];
  braids: [THREE.Group, THREE.Group];
  skirt: THREE.Group;
  pose: (p?: PoseParams) => void;
  face: (f?: FaceParams) => void;
  setFaceStyle?: (style: FaceStyleId) => void;
  setFaceConfig?: (style: FaceStyleId, custom: EyeCustomConfig) => void;
  setExpressionPreset?: (key: ExpressionKey, immediate?: boolean, intensity?: number) => void;
  setExpressionIntensity?: (intensity: number) => void;
  setLipSyncState?: (lip: LipSyncState | null) => void;
  setGaze?: (gx: number, gy: number) => void;
  triggerBlink?: () => void;
  setAutoBlink?: (enabled: boolean) => void;
  sampleNpcMotion?: (seconds: number) => void;
  updateFace?: (dt: number, elapsedSec: number) => boolean;
  setAppearance?: (
    head: HeadConfig,
    accessories: AccessoryConfig,
    external?: { asset: LoadedExternalHairAsset | null; config: ExternalHairConfig },
    externalAccessory?: { asset: LoadedExternalAccessoryAsset | null; config: ExternalAccessoryConfig } | null
  ) => void;
  setExternalAccessory?: (
    externalAccessory: { asset: LoadedExternalAccessoryAsset | null; config: ExternalAccessoryConfig } | null
  ) => void;
  setBodyProfile?: (profile: BodyProfileId) => void;
  setBodyScale?: (scale: { x: number; y: number; z: number }) => void;
  setSkinColor?: (hex: string) => void;
  setOutfit?: (
    outfitId: OutfitId,
    fitting?: Partial<OutfitFittingConfig>,
    bodyProfile?: BodyProfileId,
    externalClothing?: {
      asset: LoadedExternalClothingAsset | null;
      fit?: Partial<CustomClothingFitConfig> | null;
    } | null
  ) => void;
  setOutfitComposition?: (opts: {
    composition: import('./clothingCatalog').ActiveOutfitComposition;
    catalogById: Map<string, import('./clothingCatalog').ClothingAssetMetadata>;
    bodyType: import('./bodyProfile').CharacterTypeId;
    bodyProfile?: BodyProfileId;
    fitV2Map?: Record<string, import('./clothingCatalog').SmartFitV2Config>;
    externalAssetsById?: Map<string, LoadedExternalClothingAsset>;
    materialOverride?: import('./clothingCatalog').ClothingMaterialOverride | null;
  }) => Promise<void> | void;
  getActiveOutfitNodes?: () => THREE.Object3D[];
  updateMotion?: (dt: number, mode: MotionTestMode, elapsedSec: number) => void;
  setOutline: (visible: boolean) => void;
  dispose: () => void;
}

export function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function createStudioKit(renderer?: THREE.WebGLRenderer | null) {
  const grad = new THREE.DataTexture(new Uint8Array([165, 190, 212, 230, 244, 255]), 6, 1, THREE.RedFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter;
  grad.needsUpdate = true;

  const matCache = new Map<string, THREE.Material>();
  const outlineMatCache = new Map<string, THREE.MeshBasicMaterial>();
  const outlineMeshes: THREE.Mesh[] = [];
  const textures: THREE.Texture[] = [];

  const toon = (color: number, map?: THREE.Texture) => {
    const key = `toon_${color}_${map?.uuid ?? 'none'}`;
    const existing = matCache.get(key);
    if (existing) return existing;
    const m = new THREE.MeshToonMaterial({
      color,
      gradientMap: grad,
      map: map ?? null,
    });
    matCache.set(key, m);
    return m;
  };

  const softStandard = (
    color: number,
    roughness = 0.72,
    metalness = 0.02,
    map?: THREE.Texture,
    side: THREE.Side = THREE.FrontSide,
    bumpMap?: THREE.Texture,
    bumpScale = 0.015
  ) => {
    const key = `std_${color}_${roughness}_${metalness}_${map?.uuid ?? 'none'}_${side}_${bumpMap?.uuid ?? 'none'}_${bumpScale}`;
    const existing = matCache.get(key);
    if (existing) return existing;
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      map: map ?? null,
      bumpMap: bumpMap ?? null,
      bumpScale: bumpMap ? bumpScale : 0,
      side,
    });
    matCache.set(key, m);
    return m;
  };

  const olMat = (th: number, color = 0x3b2a30) => {
    const key = `ol_${th.toFixed(4)}_${color}`;
    const existing = outlineMatCache.get(key);
    if (existing) return existing;
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace(
        '#include <begin_vertex>',
        `vec3 transformed = position + normalize(normal) * ${th.toFixed(4)};`
      );
    };
    m.customProgramCacheKey = () => key;
    outlineMatCache.set(key, m);
    return m;
  };

  function M(
    geo: THREE.BufferGeometry,
    color: number,
    options: {
      outline?: number;
      outlineColor?: number;
      material?: THREE.Material;
      roughness?: number;
      metalness?: number;
      map?: THREE.Texture;
      bumpMap?: THREE.Texture;
      bumpScale?: number;
      side?: THREE.Side;
      toonShade?: boolean;
      castShadow?: boolean;
      receiveShadow?: boolean;
    } = {}
  ) {
    const mat =
      options.material ??
      (options.toonShade
        ? toon(color, options.map)
        : softStandard(
            color,
            options.roughness ?? 0.74,
            options.metalness ?? 0.02,
            options.map,
            options.side,
            options.bumpMap,
            options.bumpScale ?? 0.014
          ));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = options.castShadow ?? true;
    mesh.receiveShadow = options.receiveShadow ?? true;
    const th = options.outline ?? 0;
    if (th > 0) {
      const ol = new THREE.Mesh(geo, olMat(th, options.outlineColor ?? 0x3b2a30));
      ol.castShadow = false;
      ol.receiveShadow = false;
      ol.userData.ol = true;
      mesh.add(ol);
      if (outlineMeshes.length > 200) {
        for (let i = outlineMeshes.length - 1; i >= 0; i--) {
          if (!outlineMeshes[i].parent) outlineMeshes.splice(i, 1);
        }
      }
      outlineMeshes.push(ol);
    }
    return mesh;
  }

  const RB = (w: number, h: number, d: number, r = 0.05, seg = 2) =>
    new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002));
  const SPH = (r: number, s = 22) => new THREE.SphereGeometry(r, s, Math.round(s * 0.75));

  function canvasTex(
    w: number,
    h: number,
    drawFn: (g: CanvasRenderingContext2D, cw: number, ch: number) => void,
    isLinearData = false
  ) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (ctx) drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = isLinearData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
    textures.push(tex);
    return tex;
  }

  function setOutlineVisible(visible: boolean) {
    for (let i = outlineMeshes.length - 1; i >= 0; i--) {
      const m = outlineMeshes[i];
      if (!m.parent) {
        outlineMeshes.splice(i, 1);
        continue;
      }
      m.visible = visible;
    }
  }

  function dispose() {
    grad.dispose();
    textures.forEach((t) => t.dispose());
    matCache.forEach((m) => m.dispose());
    outlineMatCache.forEach((m) => m.dispose());
  }

  return {
    M,
    RB,
    SPH,
    toon,
    softStandard,
    olMat,
    canvasTex,
    setOutlineVisible,
    dispose,
  };
}

export function createPlainStudioEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer, isSoftwareGl: boolean) {
  // Subtle neutral studio gray matching the depth & clarity of the 3D studio reference
  const bgColor = 0xe7e9ee;
  scene.background = new THREE.Color(bgColor);
  scene.fog = new THREE.Fog(bgColor, 14, 34);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.28;
  pmrem.dispose();

  // Balanced studio 3-point lighting (rich depth & shadow without washing out pastel colors)
  const hemi = new THREE.HemisphereLight(0xfcfcff, 0xcac6d0, 0.72);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff7ee, 1.18);
  keyLight.position.set(3.4, 5.6, 4.8);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  Object.assign(keyLight.shadow.camera, { left: -3.2, right: 3.2, top: 4.5, bottom: -1, near: 0.5, far: 18 });
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xeef3ff, 0.42);
  fillLight.position.set(-4.2, 3.0, 3.4);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xfff2f8, 0.48);
  rimLight.position.set(-1.2, 4.2, -4.6);
  scene.add(rimLight);

  const floorGeo = new THREE.CircleGeometry(28, 64);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xe3e5eb,
    roughness: 0.94,
    metalness: 0.0,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 256;
  const sctx = shadowCanvas.getContext('2d');
  if (sctx) {
    const gr = sctx.createRadialGradient(128, 128, 14, 128, 128, 122);
    gr.addColorStop(0, 'rgba(40, 36, 48, 0.28)');
    gr.addColorStop(0.52, 'rgba(40, 36, 48, 0.11)');
    gr.addColorStop(1, 'rgba(40, 36, 48, 0)');
    sctx.fillStyle = gr;
    sctx.fillRect(0, 0, 256, 256);
  }
  const contactTex = new THREE.CanvasTexture(shadowCanvas);
  contactTex.colorSpace = THREE.SRGBColorSpace;
  const contactGeo = new THREE.PlaneGeometry(2.1, 1.5);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
  });
  const contactDisc = new THREE.Mesh(contactGeo, contactMat);
  contactDisc.rotation.x = -Math.PI / 2;
  contactDisc.position.y = 0.004;
  scene.add(contactDisc);

  return () => {
    envTex.dispose();
    floorGeo.dispose();
    floorMat.dispose();
    contactTex.dispose();
    contactGeo.dispose();
    contactMat.dispose();
  };
}
