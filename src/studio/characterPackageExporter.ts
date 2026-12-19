import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { createStudioKit } from './engine';
import { createLumiRig } from './lumi';
import {
  type LoadedExternalHairAsset,
  DEFAULT_EXTERNAL_HAIR_CONFIG,
  loadExternalHairFromBuffer,
  sanitizeExternalHairConfig,
} from './gltfHairLoader';
import { type StoredGlbHairRecord } from './externalHairStorage';
import { type HeadConfig, getHeadMetrics, sanitizeHeadConfig } from './headEngine';
import { sanitizeAccessoryConfig } from './accessoriesEngine';
import { sanitizeEyeCustomConfig, sanitizeFaceStyle } from './faceEngine';
import {
  type LoadedExternalAccessoryAsset,
  type ExternalAccessoryConfig,
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
  sanitizeExternalAccessoryConfig,
} from './gltfAccessoryLoader';
import {
  type CustomClothingFitConfig,
  type LoadedExternalClothingAsset,
  sanitizeCustomClothingFit,
} from './gltfClothingLoader';
import { isCustomClothingId, sanitizeOutfitFitting, sanitizeOutfitId } from './clothingEngine';
import {
  BODY_PROFILE_SPECS,
  inferCharacterType,
  sanitizeBodyProfile,
  sanitizeBodyScale,
  sanitizeSkinColor,
} from './bodyProfile';
import type { CharacterPreset } from '../components/HairCustomizerPanel';

export interface ExportedPackageTextureAsset {
  name: string;
  zipPath: string;
  bytes: Uint8Array;
  width: number;
  height: number;
}

export interface ExportedCharacter3DAssets {
  characterRigGlb: Uint8Array | null;
  headGlb: Uint8Array | null;
  outfitGlb: Uint8Array | null;
  accessoriesGlb: Uint8Array | null;
  externalAccessoryGlb?: Uint8Array | null;
  textures: ExportedPackageTextureAsset[];
  r15RigSpec: Record<string, unknown>;
}

const R15_BONE_NAMES = new Set([
  'Lumi',
  'Hips',
  'Torso',
  'Head',
  'HairAnchor',
  'LeftUpperArm',
  'RightUpperArm',
  'LeftLowerArm',
  'RightLowerArm',
  'LeftHand',
  'RightHand',
  'LeftUpperLeg',
  'RightUpperLeg',
  'LeftLowerLeg',
  'RightLowerLeg',
  'LeftFoot',
  'RightFoot',
]);

function isVisibleAndNotOutline(obj: THREE.Object3D): boolean {
  if (!obj.visible) return false;
  if (obj.userData?.ol === true) return false;
  if (obj instanceof THREE.Sprite) return false;
  return true;
}

function sanitizeJsonUserData(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (
      typeof v === 'string' ||
      typeof v === 'number' ||
      typeof v === 'boolean' ||
      v === null
    ) {
      out[k] = v;
    } else if (Array.isArray(v) || (typeof v === 'object' && v.constructor === Object)) {
      try {
        out[k] = JSON.parse(JSON.stringify(v));
      } catch {
        // ignore non-serializable userData values
      }
    }
  }
  return out;
}

function createExportHeadWithDecal(headMesh: THREE.Mesh): THREE.Object3D {
  const clonedMesh = new THREE.Mesh(headMesh.geometry, headMesh.material);
  clonedMesh.name = headMesh.name;
  clonedMesh.position.copy(headMesh.position);
  clonedMesh.quaternion.copy(headMesh.quaternion);
  clonedMesh.scale.copy(headMesh.scale);
  clonedMesh.castShadow = headMesh.castShadow;
  clonedMesh.receiveShadow = headMesh.receiveShadow;
  clonedMesh.userData = sanitizeJsonUserData(headMesh.userData);
  return clonedMesh;
}

function cloneCleanTreeRecursive(
  node: THREE.Object3D,
  boneMap: Map<THREE.Bone, THREE.Bone>,
  skinnedJobs: Array<{ src: THREE.SkinnedMesh; dst: THREE.SkinnedMesh }>
): THREE.Object3D | null {
  if (!isVisibleAndNotOutline(node)) return null;

  let cloned: THREE.Object3D;
  if (node instanceof THREE.Bone) {
    const bone = new THREE.Bone();
    bone.name = node.name;
    bone.position.copy(node.position);
    bone.quaternion.copy(node.quaternion);
    bone.scale.copy(node.scale);
    bone.userData = sanitizeJsonUserData(node.userData);
    boneMap.set(node, bone);
    cloned = bone;
  } else if (node instanceof THREE.SkinnedMesh) {
    const skinned = new THREE.SkinnedMesh(node.geometry, node.material);
    skinned.name = node.name;
    skinned.position.copy(node.position);
    skinned.quaternion.copy(node.quaternion);
    skinned.scale.copy(node.scale);
    skinned.castShadow = node.castShadow;
    skinned.receiveShadow = node.receiveShadow;
    skinned.frustumCulled = false;
    skinned.userData = sanitizeJsonUserData(node.userData);
    skinnedJobs.push({ src: node, dst: skinned });
    cloned = skinned;
  } else if (node instanceof THREE.Mesh) {
    if (node.name === 'HeadMesh') {
      return createExportHeadWithDecal(node);
    }
    const clonedMesh = new THREE.Mesh(node.geometry, node.material);
    clonedMesh.name = node.name;
    clonedMesh.position.copy(node.position);
    clonedMesh.quaternion.copy(node.quaternion);
    clonedMesh.scale.copy(node.scale);
    clonedMesh.castShadow = node.castShadow;
    clonedMesh.receiveShadow = node.receiveShadow;
    clonedMesh.userData = sanitizeJsonUserData(node.userData);
    return clonedMesh;
  } else {
    const group = new THREE.Group();
    group.name = node.name;
    group.position.copy(node.position);
    group.quaternion.copy(node.quaternion);
    group.scale.copy(node.scale);
    group.userData = sanitizeJsonUserData(node.userData);
    cloned = group;
  }

  for (const child of node.children) {
    const clonedChild = cloneCleanTreeRecursive(child, boneMap, skinnedJobs);
    if (clonedChild) {
      cloned.add(clonedChild);
    }
  }

  return cloned;
}

function cloneCleanTreeForRigExport(node: THREE.Object3D): THREE.Object3D | null {
  const boneMap = new Map<THREE.Bone, THREE.Bone>();
  const skinnedJobs: Array<{ src: THREE.SkinnedMesh; dst: THREE.SkinnedMesh }> = [];
  const rootClone = cloneCleanTreeRecursive(node, boneMap, skinnedJobs);
  if (!rootClone) return null;

  rootClone.updateMatrixWorld(true);
  for (const { src, dst } of skinnedJobs) {
    const clonedBones = src.skeleton.bones.map((b) => boneMap.get(b) ?? b);
    const inverses = src.skeleton.boneInverses.map((m) => m.clone());
    const skeleton = new THREE.Skeleton(clonedBones, inverses);
    dst.bind(skeleton, src.bindMatrix.clone());
    dst.bindMode = src.bindMode;
  }

  return rootClone;
}

function bakeSkinnedMeshToWorldStatic(src: THREE.SkinnedMesh): THREE.Mesh {
  src.updateMatrixWorld(true);
  src.skeleton.update();
  const geo = src.geometry.clone();
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const worldMat = src.matrixWorld;
  const normMat = new THREE.Matrix3().getNormalMatrix(worldMat);

  if (posAttr) {
    const vPos = new THREE.Vector3();
    for (let i = 0; i < posAttr.count; i++) {
      vPos.fromBufferAttribute(posAttr, i);
      src.applyBoneTransform(i, vPos);
      vPos.applyMatrix4(worldMat);
      posAttr.setXYZ(i, vPos.x, vPos.y, vPos.z);
    }
    posAttr.needsUpdate = true;
  }

  if (normAttr) {
    const vNorm4 = new THREE.Vector4();
    const vNorm3 = new THREE.Vector3();
    for (let i = 0; i < normAttr.count; i++) {
      vNorm4.set(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i), 0);
      src.applyBoneTransform(i, vNorm4);
      vNorm3.set(vNorm4.x, vNorm4.y, vNorm4.z).applyMatrix3(normMat).normalize();
      normAttr.setXYZ(i, vNorm3.x, vNorm3.y, vNorm3.z);
    }
    normAttr.needsUpdate = true;
  }

  geo.deleteAttribute('skinIndex');
  geo.deleteAttribute('skinWeight');
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const baked = new THREE.Mesh(geo, src.material);
  baked.name = src.name || 'ClothingMesh';
  baked.userData = {
    ...sanitizeJsonUserData(src.userData),
    r15Bone: resolveNearestR15BoneName(src),
  };
  return baked;
}

function resolveNearestR15BoneName(obj: THREE.Object3D): string {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name && R15_BONE_NAMES.has(cur.name)) {
      return cur.name;
    }
    cur = cur.parent;
  }
  return 'Hips';
}

function resolveExportRole(obj: THREE.Object3D): string | null {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (typeof cur.userData?.exportRole === 'string') {
      return cur.userData.exportRole;
    }
    cur = cur.parent;
  }
  return null;
}

function isBranchVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    if (cur.userData?.ol === true) return false;
    cur = cur.parent;
  }
  return true;
}

function collectClothingWorldMeshes(root: THREE.Object3D): THREE.Group {
  const outGroup = new THREE.Group();
  outGroup.name = 'CharacterOutfit';
  root.updateMatrixWorld(true);

  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (!isBranchVisible(obj)) return;
    const role = resolveExportRole(obj);
    if (role !== 'clothing') return;

    if (obj instanceof THREE.SkinnedMesh) {
      outGroup.add(bakeSkinnedMeshToWorldStatic(obj));
      return;
    }

    const cloned = new THREE.Mesh(obj.geometry, obj.material);
    cloned.name = obj.name || 'ClothingMesh';
    obj.matrixWorld.decompose(pos, quat, scl);
    cloned.position.copy(pos);
    cloned.quaternion.copy(quat);
    cloned.scale.copy(scl);
    cloned.userData = {
      ...sanitizeJsonUserData(obj.userData),
      r15Bone: resolveNearestR15BoneName(obj),
    };
    outGroup.add(cloned);
  });

  return outGroup;
}

function collectAccessoriesGroupRelativeToHead(
  headGroup: THREE.Group,
  accessoriesRoot: THREE.Object3D | null
): THREE.Group | null {
  if (!accessoriesRoot || !isBranchVisible(accessoriesRoot)) return null;
  headGroup.updateMatrixWorld(true);
  const invHeadWorld = new THREE.Matrix4().copy(headGroup.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();

  const outGroup = new THREE.Group();
  outGroup.name = 'HeadAccessories';
  outGroup.userData = { headBoneBinding: 'Head' };

  accessoriesRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (!isBranchVisible(obj)) return;
    relMat.multiplyMatrices(invHeadWorld, obj.matrixWorld);
    relMat.decompose(pos, quat, scl);
    const cloned = new THREE.Mesh(obj.geometry, obj.material);
    cloned.name = obj.name || 'AccessoryMesh';
    cloned.position.copy(pos);
    cloned.quaternion.copy(quat);
    cloned.scale.copy(scl);
    cloned.userData = {
      ...sanitizeJsonUserData(obj.userData),
      headBoneBinding: 'Head',
    };
    outGroup.add(cloned);
  });

  return outGroup.children.length > 0 ? outGroup : null;
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array | null> {
  try {
    const blob = await new Promise<Blob | null>((resolve) => {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((b) => resolve(b), 'image/png');
      } else {
        resolve(null);
      }
    });
    if (blob) {
      const ab = await blob.arrayBuffer();
      return new Uint8Array(ab);
    }
  } catch {
    // fallback to dataURL below
  }

  try {
    const dataUrl = canvas.toDataURL('image/png');
    const comma = dataUrl.indexOf(',');
    if (comma < 0) return null;
    const bin = atob(dataUrl.slice(comma + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function collectActiveCanvasTextures(
  root: THREE.Object3D
): Promise<ExportedPackageTextureAsset[]> {
  const seenTextures = new Set<THREE.Texture>();
  const usedNames = new Set<string>();
  const assets: ExportedPackageTextureAsset[] = [];

  const registerTexture = async (tex: THREE.Texture | null | undefined, fallbackName: string) => {
    if (!tex || seenTextures.has(tex)) return;
    seenTextures.add(tex);
    const img = tex.image as Partial<HTMLCanvasElement> | undefined;
    if (!img || typeof img.toDataURL !== 'function') return;

    const canvas = img as HTMLCanvasElement;
    const bytes = await canvasToPngBytes(canvas);
    if (!bytes || bytes.byteLength === 0) return;

    let baseName = (tex.name || fallbackName || 'texture')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!baseName) baseName = 'texture';

    let finalName = baseName;
    let counter = 2;
    while (usedNames.has(finalName)) {
      finalName = `${baseName}-${counter}`;
      counter += 1;
    }
    usedNames.add(finalName);

    assets.push({
      name: finalName,
      zipPath: `assets/textures/${finalName}.png`,
      bytes,
      width: canvas.width || 0,
      height: canvas.height || 0,
    });
  };

  const pendingMaterials: THREE.Material[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (!isBranchVisible(obj)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (mat) pendingMaterials.push(mat);
    }
  });

  let idx = 0;
  for (const mat of pendingMaterials) {
    const std = mat as THREE.MeshStandardMaterial;
    if (std.map) {
      await registerTexture(std.map, `map-${idx}`);
    }
    if (std.bumpMap) {
      await registerTexture(std.bumpMap, `bump-${idx}`);
    }
    idx += 1;
  }

  return assets;
}

async function exportObjectToGlbBytes(obj: THREE.Object3D): Promise<Uint8Array | null> {
  try {
    const exporter = new GLTFExporter();
    const res = await exporter.parseAsync(obj, {
      binary: true,
      onlyVisible: true,
    });
    if (res instanceof ArrayBuffer) {
      return new Uint8Array(res);
    }
    return null;
  } catch {
    return null;
  }
}

export interface ExportCharacter3DAssetsExtra {
  customClothing?: {
    asset: LoadedExternalClothingAsset | null;
    fit?: CustomClothingFitConfig;
  } | null;
  externalAccessory?: {
    asset: LoadedExternalAccessoryAsset | null;
    config: ExternalAccessoryConfig;
  } | null;
}

export async function exportCharacter3DAssets(
  preset: CharacterPreset,
  glbRecord: StoredGlbHairRecord | null,
  extra?: ExportCharacter3DAssetsExtra
): Promise<ExportedCharacter3DAssets> {
  const bodyProfile = sanitizeBodyProfile(preset.bodyProfile);
  const characterType = inferCharacterType(preset.characterType, bodyProfile);
  const bodyScale = sanitizeBodyScale(preset.bodyScale);
  const skinColor = sanitizeSkinColor(preset.skinColor, '#ecc0a3');
  const headConfig: HeadConfig = sanitizeHeadConfig(preset.head);
  const headMetrics = getHeadMetrics(headConfig);
  const accessoriesConfig = sanitizeAccessoryConfig(preset.accessories);
  const faceStyle = sanitizeFaceStyle(preset.faceStyle);
  const eyeConfig = sanitizeEyeCustomConfig(preset.eyeConfig);
  const expression = preset.expression ?? 'netral';
  const gaze = preset.gaze ?? { x: 0, y: 0 };
  const outfitId = sanitizeOutfitId(preset.outfitStyle);
  const outfitFitting = sanitizeOutfitFitting(preset.outfitFitting);
  const extCfg = sanitizeExternalHairConfig(preset.externalConfig);
  const extAccCfg = sanitizeExternalAccessoryConfig(
    extra?.externalAccessory?.config ?? preset.externalAccessoryConfig
  );
  const bodySpec = BODY_PROFILE_SPECS[bodyProfile];

  const kit = createStudioKit(null);
  const rig = createLumiRig(kit);
  let loadedHair: LoadedExternalHairAsset | null = null;

  try {
    if (extCfg.enabled && glbRecord && glbRecord.buffer.byteLength > 0) {
      try {
        loadedHair = await loadExternalHairFromBuffer(
          glbRecord.buffer.slice(0),
          glbRecord.fileName || 'hair.glb'
        );
      } catch {
        loadedHair = null;
      }
    }

    const customFitForOutfit =
      extra?.customClothing?.fit ??
      (isCustomClothingId(outfitId) && preset.customOutfitFitMap?.[outfitId]
        ? sanitizeCustomClothingFit(preset.customOutfitFitMap[outfitId])
        : undefined);

    rig.setSkinColor?.(skinColor);
    rig.setBodyProfile?.(bodyProfile);
    rig.setBodyScale?.(bodyScale);
    rig.setOutfit?.(
      outfitId,
      outfitFitting,
      bodyProfile,
      extra?.customClothing?.asset
        ? {
            asset: extra.customClothing.asset,
            ...(customFitForOutfit ? { fit: customFitForOutfit } : {}),
          }
        : undefined
    );
    rig.setFaceConfig?.(faceStyle, eyeConfig);
    rig.setGaze?.(gaze.x, gaze.y);
    rig.setAutoBlink?.(false);
    rig.setExpressionPreset?.(expression, true);
    rig.setAppearance?.(
      headConfig,
      accessoriesConfig,
      loadedHair
        ? {
            asset: loadedHair,
            config: {
              ...extCfg,
              enabled: true,
              activeId: glbRecord?.id ?? extCfg.activeId,
              fileName: glbRecord?.fileName ?? extCfg.fileName,
            },
          }
        : { asset: null, config: { ...DEFAULT_EXTERNAL_HAIR_CONFIG } },
      extra?.externalAccessory?.asset && extAccCfg.enabled
        ? {
            asset: extra.externalAccessory.asset,
            config: extAccCfg,
          }
        : { asset: null, config: { ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG } }
    );
    rig.setOutline?.(false);
    rig.pose({});
    rig.root.updateMatrixWorld(true);

    // 1. Collect baked PNG textures from all visible materials (face + active clothing + bumps)
    const textures = await collectActiveCanvasTextures(rig.root);

    // 2. Full assembled R15 character GLB (Root + Hips + Torso + Limbs + Head + Clothing + Hair + Accessories)
    const rigClone = cloneCleanTreeForRigExport(rig.root);
    const characterRigGlb = rigClone ? await exportObjectToGlbBytes(rigClone) : null;

    // 3. Standalone Head GLB matching exact HeadConfig shape & face texture
    const headMeshOrig = rig.head.getObjectByName('HeadMesh');
    let headGlb: Uint8Array | null = null;
    if (headMeshOrig instanceof THREE.Mesh) {
      const headRoot = new THREE.Group();
      headRoot.name = 'Head';
      headRoot.userData = {
        headConfig,
        metrics: headMetrics,
      };
      const headExportObj = createExportHeadWithDecal(headMeshOrig);
      headExportObj.name = 'HeadMesh';
      headExportObj.position.set(0, headMetrics.centerY, 0);
      headExportObj.userData = {
        exportRole: 'head',
        headShape: headConfig.shape,
      };
      headRoot.add(headExportObj);
      headGlb = await exportObjectToGlbBytes(headRoot);
    }

    // 4. Standalone Outfit GLB containing all active visible 3D clothing & shoes aligned to R15 world coords
    const outfitGroup = collectClothingWorldMeshes(rig.root);
    const outfitGlb =
      outfitGroup.children.length > 0 ? await exportObjectToGlbBytes(outfitGroup) : null;

    // 5. Standalone Accessories GLB (procedural head accessories + mounted AccessoryGLB if active)
    const accRoot = rig.head.getObjectByName('HeadAccessories') ?? null;
    const accGroup = collectAccessoriesGroupRelativeToHead(rig.head, accRoot);
    const accessoriesGlb = accGroup ? await exportObjectToGlbBytes(accGroup) : null;

    const extAccObj = rig.root.getObjectByName('AccessoryGLB') ?? null;
    let externalAccessoryGlb: Uint8Array | null = null;
    if (extAccObj && isBranchVisible(extAccObj)) {
      const extAccClone = cloneCleanTreeForRigExport(extAccObj);
      if (extAccClone) {
        externalAccessoryGlb = await exportObjectToGlbBytes(extAccClone);
      }
    }

    // 6. R15 Skeleton & Proportion Spec JSON for exact programmatic reconstruction
    const r15RigSpec = {
      schema: 'roblox-r15-rig-spec-v1',
      characterId: preset.id,
      characterName: preset.name,
      characterType,
      bodyProfile,
      bodyScale,
      bodyDimensions: bodySpec,
      headConfig,
      headMetrics,
      joints: {
        Root: { position: [0, 0, 0], scale: [bodyScale.x, bodyScale.y, bodyScale.z] },
        Hips: { parent: 'Root', position: [0, rig.hips.position.y, 0] },
        Torso: { parent: 'Hips', position: [0, 0, 0] },
        Head: { parent: 'Torso', position: [0, rig.head.position.y, 0] },
        HairAnchor: { parent: 'Head', position: [0, 0, 0] },
        LeftUpperArm: {
          parent: 'Torso',
          position: [rig.arms[0].position.x, rig.arms[0].position.y, rig.arms[0].position.z],
          restRotationZ: rig.arms[0].rotation.z,
        },
        RightUpperArm: {
          parent: 'Torso',
          position: [rig.arms[1].position.x, rig.arms[1].position.y, rig.arms[1].position.z],
          restRotationZ: rig.arms[1].rotation.z,
        },
        LeftLowerArm: { parent: 'LeftUpperArm', position: [0, rig.elbows[0].position.y, 0] },
        RightLowerArm: { parent: 'RightUpperArm', position: [0, rig.elbows[1].position.y, 0] },
        LeftHand: { parent: 'LeftLowerArm', position: [0, rig.hands[0].position.y, 0] },
        RightHand: { parent: 'RightLowerArm', position: [0, rig.hands[1].position.y, 0] },
        LeftUpperLeg: {
          parent: 'Hips',
          position: [rig.legs[0].position.x, rig.legs[0].position.y, rig.legs[0].position.z],
        },
        RightUpperLeg: {
          parent: 'Hips',
          position: [rig.legs[1].position.x, rig.legs[1].position.y, rig.legs[1].position.z],
        },
        LeftLowerLeg: { parent: 'LeftUpperLeg', position: [0, rig.knees[0].position.y, 0] },
        RightLowerLeg: { parent: 'RightUpperLeg', position: [0, rig.knees[1].position.y, 0] },
        LeftFoot: { parent: 'LeftLowerLeg', position: [0, rig.feet[0].position.y, 0] },
        RightFoot: { parent: 'RightLowerLeg', position: [0, rig.feet[1].position.y, 0] },
      },
    };

    return {
      characterRigGlb,
      headGlb,
      outfitGlb,
      accessoriesGlb,
      externalAccessoryGlb,
      textures,
      r15RigSpec,
    };
  } finally {
    if (loadedHair) {
      loadedHair.dispose();
    }
    rig.dispose();
    kit.dispose();
  }
}
