import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { type HeadConfig, getHeadMetrics, sanitizeHeadConfig } from './headEngine';
import { isValidGltfOrGlbBuffer } from './gltfAssetUtils';

export type AccessoryAttachTarget = 'head' | 'torso';
export type AccessoryMaterialMode = 'original' | 'tint' | 'override';

export interface ExternalAccessoryConfig {
  enabled: boolean;
  activeId: string | null;
  fileName: string | null;
  attachTarget: AccessoryAttachTarget;
  fitVersion: number;
  autoFitted: boolean;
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
  materialMode: AccessoryMaterialMode;
  color: string;
  roughness: number;
  metalness: number;
}

export const DEFAULT_EXTERNAL_ACCESSORY_CONFIG: ExternalAccessoryConfig = {
  enabled: false,
  activeId: null,
  fileName: null,
  attachTarget: 'head',
  fitVersion: 2,
  autoFitted: false,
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
  color: '#f4b6cc',
  roughness: 0.48,
  metalness: 0.08,
};

interface MaterialSnapshot {
  material: THREE.Material;
  originalColor: THREE.Color | null;
  originalRoughness: number | null;
  originalMetalness: number | null;
}

export interface LoadedExternalAccessoryAsset {
  rootGroup: THREE.Group;
  modelNode: THREE.Group;
  materials: MaterialSnapshot[];
  boundsMin: THREE.Vector3;
  boundsMax: THREE.Vector3;
  boundsSize: THREE.Vector3;
  center: THREE.Vector3;
  dispose: () => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function sanitizeExternalAccessoryConfig(raw: unknown): ExternalAccessoryConfig {
  const def = DEFAULT_EXTERNAL_ACCESSORY_CONFIG;
  if (!raw || typeof raw !== 'object') return { ...def };
  const r = raw as Partial<ExternalAccessoryConfig>;
  const matMode: AccessoryMaterialMode =
    r.materialMode === 'tint' || r.materialMode === 'override' ? r.materialMode : 'original';
  const target: AccessoryAttachTarget = r.attachTarget === 'torso' ? 'torso' : 'head';
  const color =
    typeof r.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.color)
      ? r.color.toLowerCase()
      : def.color;

  return {
    enabled: Boolean(r.enabled),
    activeId: typeof r.activeId === 'string' && r.activeId.length > 0 ? r.activeId : null,
    fileName: typeof r.fileName === 'string' && r.fileName.length > 0 ? r.fileName : null,
    attachTarget: target,
    fitVersion: typeof r.fitVersion === 'number' && Number.isFinite(r.fitVersion) ? r.fitVersion : 2,
    autoFitted: Boolean(r.autoFitted),
    posX: clamp(finiteOr(r.posX, def.posX), -1.5, 1.5),
    posY: clamp(finiteOr(r.posY, def.posY), -1.5, 1.5),
    posZ: clamp(finiteOr(r.posZ, def.posZ), -1.5, 1.5),
    rotXDeg: clamp(finiteOr(r.rotXDeg, def.rotXDeg), -180, 180),
    rotYDeg: clamp(finiteOr(r.rotYDeg, def.rotYDeg), -180, 180),
    rotZDeg: clamp(finiteOr(r.rotZDeg, def.rotZDeg), -180, 180),
    scale: clamp(finiteOr(r.scale, def.scale), 0.15, 3.0),
    scaleX: clamp(finiteOr(r.scaleX, def.scaleX), 0.2, 3.0),
    scaleY: clamp(finiteOr(r.scaleY, def.scaleY), 0.2, 3.0),
    scaleZ: clamp(finiteOr(r.scaleZ, def.scaleZ), 0.2, 3.0),
    lockAspectRatio: typeof r.lockAspectRatio === 'boolean' ? r.lockAspectRatio : true,
    materialMode: matMode,
    color,
    roughness: clamp(finiteOr(r.roughness, def.roughness), 0.05, 1.0),
    metalness: clamp(finiteOr(r.metalness, def.metalness), 0.0, 1.0),
  };
}

export async function loadGltfAccessoryFromBuffer(
  buffer: ArrayBuffer,
  fileName = 'accessory.glb'
): Promise<LoadedExternalAccessoryAsset> {
  if (!isValidGltfOrGlbBuffer(buffer, fileName)) {
    throw new Error(`File aksesori "${fileName}" bukan GLB/glTF yang valid.`);
  }

  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    try {
      loader.parse(buffer.slice(0), '', (res) => resolve(res), (err) => reject(err));
    } catch (err) {
      reject(err);
    }
  });

  const modelNode = gltf.scene || new THREE.Group();
  const rootGroup = new THREE.Group();
  rootGroup.name = 'AccessoryGLB';
  rootGroup.add(modelNode);

  const materials: MaterialSnapshot[] = [];
  const seenMat = new Set<THREE.Material>();
  const geos: THREE.BufferGeometry[] = [];
  const textures: THREE.Texture[] = [];

  modelNode.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.exportRole = 'accessories';
    if (mesh.geometry) geos.push(mesh.geometry);

    const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of matList) {
      if (!m || seenMat.has(m)) continue;
      seenMat.add(m);
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) {
        std.map.colorSpace = THREE.SRGBColorSpace;
        textures.push(std.map);
      }
      materials.push({
        material: m,
        originalColor: std.color ? std.color.clone() : null,
        originalRoughness: typeof std.roughness === 'number' ? std.roughness : null,
        originalMetalness: typeof std.metalness === 'number' ? std.metalness : null,
      });
    }
  });

  modelNode.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(modelNode);
  if (box.isEmpty()) {
    box.set(new THREE.Vector3(-0.25, -0.25, -0.25), new THREE.Vector3(0.25, 0.25, 0.25));
  }
  const boundsSize = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(boundsSize);
  box.getCenter(center);

  return {
    rootGroup,
    modelNode,
    materials,
    boundsMin: box.min.clone(),
    boundsMax: box.max.clone(),
    boundsSize,
    center,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      textures.forEach((t) => t.dispose());
      seenMat.forEach((m) => m.dispose());
    },
  };
}

export function inferAccessoryTargetFromName(fileName: string): AccessoryAttachTarget {
  const low = fileName.toLowerCase();
  if (/wing|sayap|backpack|bag|tas|cape|jubah|sword|pedang|scarf|syal|torso|back/.test(low)) {
    return 'torso';
  }
  return 'head';
}

export function computeAutoFittedExternalAccessoryConfig(
  asset: LoadedExternalAccessoryAsset,
  activeId: string,
  fileName: string,
  rawHeadConfig: HeadConfig,
  attachTarget?: AccessoryAttachTarget
): ExternalAccessoryConfig {
  const headCfg = sanitizeHeadConfig(rawHeadConfig);
  const metrics = getHeadMetrics(headCfg);
  const target = attachTarget ?? inferAccessoryTargetFromName(fileName);

  const maxDim = Math.max(asset.boundsSize.x, asset.boundsSize.y, asset.boundsSize.z, 0.001);
  const desiredWidth = target === 'torso' ? 0.95 : metrics.halfW * 2.15;
  const baseNormScale = clamp(desiredWidth / maxDim, 0.2, 2.8);

  const low = fileName.toLowerCase();
  let posY = 0;
  let posZ = 0;
  if (target === 'head') {
    if (/glass|kacamata|visor|mask|eye/.test(low)) {
      posY = metrics.browY - metrics.crownTopY - 0.04;
      posZ = metrics.halfD * 0.85;
    } else if (/ear|telinga|horn|tanduk|crown|mahkota|hat|topi|cap|headband|bando|bow|pita/.test(low)) {
      posY = 0.02;
      posZ = 0;
    } else {
      posY = 0;
      posZ = 0;
    }
  } else {
    posY = 0.56;
    posZ = -0.32;
  }

  return sanitizeExternalAccessoryConfig({
    ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
    enabled: true,
    activeId,
    fileName,
    attachTarget: target,
    fitVersion: 2,
    autoFitted: true,
    posX: 0,
    posY: Number(posY.toFixed(3)),
    posZ: Number(posZ.toFixed(3)),
    scale: Number(baseNormScale.toFixed(3)),
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
  });
}

export function applyExternalAccessoryTransform(
  asset: LoadedExternalAccessoryAsset,
  rawCfg: ExternalAccessoryConfig,
  rawHeadConfig: HeadConfig
): void {
  const cfg = sanitizeExternalAccessoryConfig(rawCfg);
  const headCfg = sanitizeHeadConfig(rawHeadConfig);
  const metrics = getHeadMetrics(headCfg);

  const maxDim = Math.max(asset.boundsSize.x, asset.boundsSize.y, asset.boundsSize.z, 0.001);
  // Normalize large/tiny authoring scales around 1 unit so scale=1 is always studio-friendly
  const unitNormalize = maxDim > 5 || maxDim < 0.1 ? 0.8 / maxDim : 1;

  const sx = unitNormalize * cfg.scale * cfg.scaleX;
  const sy = unitNormalize * cfg.scale * cfg.scaleY;
  const sz = unitNormalize * cfg.scale * cfg.scaleZ;

  asset.modelNode.position.set(
    -asset.center.x * sx,
    -asset.center.y * sy,
    -asset.center.z * sz
  );
  asset.modelNode.scale.set(sx, sy, sz);

  const anchorBaseY = cfg.attachTarget === 'torso' ? 0.54 : metrics.crownTopY;
  asset.rootGroup.position.set(cfg.posX, anchorBaseY + cfg.posY, cfg.posZ);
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
