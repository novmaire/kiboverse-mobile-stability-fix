import * as THREE from 'three';
import type { LoadedExternalHairAsset } from './gltfHairLoader';
import type { LoadedExternalAccessoryAsset } from './gltfAccessoryLoader';

interface ClonedMaterialEntry {
  material: THREE.Material;
  originalColor: THREE.Color | null;
  originalRoughness: number | null;
  originalMetalness: number | null;
}

function cloneMaterialIsolated(src: THREE.Material): ClonedMaterialEntry {
  const cloned = src.clone();
  const std = cloned as THREE.MeshStandardMaterial;
  return {
    material: cloned,
    originalColor: std.color ? std.color.clone() : null,
    originalRoughness: typeof std.roughness === 'number' ? std.roughness : null,
    originalMetalness: typeof std.metalness === 'number' ? std.metalness : null,
  };
}

function cloneHierarchyWithIsolatedMaterials(
  sourceRoot: THREE.Object3D,
  sourceSnapshots: Array<{
    material: THREE.Material;
    originalColor: THREE.Color | null;
    originalRoughness: number | null;
    originalMetalness: number | null;
  }>
): {
  clonedRoot: THREE.Object3D;
  materials: ClonedMaterialEntry[];
  disposeMaterials: () => void;
} {
  const clonedRoot = sourceRoot.clone(true);
  const srcSnapByUuid = new Map(sourceSnapshots.map((s) => [s.material.uuid, s]));
  const clonedMatCache = new Map<string, ClonedMaterialEntry>();
  const materials: ClonedMaterialEntry[] = [];

  const getOrClone = (mat: THREE.Material): THREE.Material => {
    const existing = clonedMatCache.get(mat.uuid);
    if (existing) return existing.material;
    const entry = cloneMaterialIsolated(mat);
    // Preserve true unmodified source colors/roughness/metalness if the source was already tinted elsewhere
    const snap = srcSnapByUuid.get(mat.uuid);
    if (snap) {
      entry.originalColor = snap.originalColor ? snap.originalColor.clone() : entry.originalColor;
      entry.originalRoughness = snap.originalRoughness ?? entry.originalRoughness;
      entry.originalMetalness = snap.originalMetalness ?? entry.originalMetalness;
    }
    clonedMatCache.set(mat.uuid, entry);
    materials.push(entry);
    return entry.material;
  };

  clonedRoot.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      // Geometry and embedded Texture maps remain shared (immutable) across actor instances.
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map(getOrClone);
      } else if (obj.material) {
        obj.material = getOrClone(obj.material);
      }
    }
  });

  return {
    clonedRoot,
    materials,
    disposeMaterials: () => {
      for (const entry of materials) {
        entry.material.dispose();
      }
    },
  };
}

/**
 * Clones a cached GLB hair asset so multiple actors (and the Karakter editor) can mount
 * the exact same hair independently without stealing rootGroup parentage or leaking material edits.
 * Immutable BufferGeometry and Texture maps stay shared; dispose() releases only cloned materials.
 */
export function cloneExternalHairAssetForInstance(
  source: LoadedExternalHairAsset
): LoadedExternalHairAsset {
  const rootGroup = new THREE.Group();
  rootGroup.name = source.rootGroup.name || 'HairGLBInstance';
  const { clonedRoot, materials, disposeMaterials } = cloneHierarchyWithIsolatedMaterials(
    source.modelNode,
    source.materials
  );
  rootGroup.add(clonedRoot);

  return {
    ...source,
    rootGroup,
    modelNode: clonedRoot,
    boundsSize: source.boundsSize.clone(),
    crownAnchor: source.crownAnchor.clone(),
    innerCrownAnchor: source.innerCrownAnchor.clone(),
    autoOffset: source.autoOffset.clone(),
    materials,
    dispose: () => {
      if (rootGroup.parent) {
        rootGroup.parent.remove(rootGroup);
      }
      disposeMaterials();
    },
  };
}

/**
 * Clones a cached GLB accessory asset with independent transforms and isolated materials
 * while sharing immutable geometries and textures with the source cache.
 */
export function cloneExternalAccessoryAssetForInstance(
  source: LoadedExternalAccessoryAsset
): LoadedExternalAccessoryAsset {
  const rootGroup = new THREE.Group();
  rootGroup.name = source.rootGroup.name || 'AccessoryGLBInstance';
  const { clonedRoot, materials, disposeMaterials } = cloneHierarchyWithIsolatedMaterials(
    source.modelNode,
    source.materials
  );
  const modelGroup = clonedRoot instanceof THREE.Group ? clonedRoot : new THREE.Group();
  if (!(clonedRoot instanceof THREE.Group)) {
    modelGroup.add(clonedRoot);
  }
  rootGroup.add(modelGroup);

  return {
    ...source,
    rootGroup,
    modelNode: modelGroup,
    materials,
    boundsMin: source.boundsMin.clone(),
    boundsMax: source.boundsMax.clone(),
    boundsSize: source.boundsSize.clone(),
    center: source.center.clone(),
    dispose: () => {
      if (rootGroup.parent) {
        rootGroup.parent.remove(rootGroup);
      }
      disposeMaterials();
    },
  };
}
