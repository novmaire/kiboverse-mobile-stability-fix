import {
  arrayBufferToBase64,
  buildCharacterPackageZip,
  createZipBytes,
  importCharacterPackageFile,
  parseZipArchive,
  type ZipArchiveEntry,
} from './characterProfileBundle';
import {
  type ModularBinaryAsset,
  type ModularCategory,
  type ModularLibraryItem,
  MODULAR_CATEGORIES,
  MODULAR_CATEGORY_META,
  characterPresetToModularItem,
  makeSafeModularId,
  modularItemToCharacterPreset,
  sanitizeModularItem,
} from './modularLibraryModels';
import {
  DEFAULT_EXTERNAL_HAIR_CONFIG,
  sanitizeExternalHairConfig,
} from './gltfHairLoader';
import {
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
  sanitizeExternalAccessoryConfig,
} from './gltfAccessoryLoader';
import { isValidGltfOrGlbBuffer } from './gltfAssetUtils';
import { sanitizeBodyProfile, sanitizeBodyScale, sanitizeCharacterType, sanitizeSkinColor } from './bodyProfile';
import {
  isCustomClothingId,
  sanitizeOutfitFitting,
  sanitizeOutfitFittingMap,
  sanitizeOutfitId,
} from './clothingEngine';
import { sanitizeCustomClothingFitMap } from './gltfClothingLoader';
import { sanitizeHeadConfig } from './headEngine';
import { sanitizeAccessoryConfig } from './accessoriesEngine';
import { sanitizeEyeCustomConfig, sanitizeFaceStyle } from './faceEngine';
import type { CharacterPreset } from '../components/HairCustomizerPanel';

const FORMAT_MODULAR_ITEM = 'lumi-asset-bundle-v1';
const FORMAT_CATEGORY_COLLECTION = 'lumi-category-collection-v1';
const FORMAT_FULL_BACKUP = 'lumi-full-library-backup-v1';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function slugifyFileName(raw: string, fallback = 'asset'): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || fallback
  );
}

function dataUrlToUint8(dataUrl: string): Uint8Array | null {
  const idx = dataUrl.indexOf(',');
  if (idx < 0 || !dataUrl.startsWith('data:image/')) return null;
  try {
    const bin = atob(dataUrl.slice(idx + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function uint8ToPngDataUrl(bytes: Uint8Array): string {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return `data:image/png;base64,${arrayBufferToBase64(copy.buffer)}`;
}

function collectItemBinaries(
  item: ModularLibraryItem,
  binaries: Map<string, ModularBinaryAsset>
): ModularBinaryAsset[] {
  const found: ModularBinaryAsset[] = [];
  const seen = new Set<string>();
  for (const ref of item.assetRefs ?? []) {
    if (seen.has(ref)) continue;
    const bin = binaries.get(ref);
    if (bin && bin.buffer.byteLength > 0) {
      seen.add(ref);
      found.push(bin);
    }
  }
  return found;
}

function buildUniqueImportedId(
  category: ModularCategory,
  preferredId: string,
  existingIds: Set<string>
): string {
  const base = makeSafeModularId(category, preferredId);
  if (!existingIds.has(base)) {
    existingIds.add(base);
    return base;
  }
  let idx = 2;
  let candidate = makeSafeModularId(category, `${base}_imp${idx}`);
  while (existingIds.has(candidate)) {
    idx += 1;
    candidate = makeSafeModularId(category, `${base}_imp${idx}`);
  }
  existingIds.add(candidate);
  return candidate;
}

// -----------------------------------------------------------------------------
// 1. Export Single Modular Item ZIP (all 7 categories)
// -----------------------------------------------------------------------------
export async function exportModularItemZip(
  item: ModularLibraryItem,
  binaries: Map<string, ModularBinaryAsset>,
  overrideThumbnail?: string
): Promise<{ blob: Blob; fileName: string }> {
  // For Character category, produce the full Character Package v3 (.zip)
  // so it remains 100% compatible with Lumi Multi-Character Master & Serasaanim2.
  if (item.category === 'character') {
    const preset = modularItemToCharacterPreset(item, binaries);
    if (preset) {
      return buildCharacterPackageZip(
        preset,
        preset.glbRecord ?? null,
        overrideThumbnail || preset.thumbnail || item.thumbnail || '',
        {
          clothingRecord: preset.clothingRecord ?? null,
          accessoryRecord: preset.accessoryRecord ?? null,
        }
      );
    }
  }

  const itemBinaries = collectItemBinaries(item, binaries);
  const thumbDataUrl = overrideThumbnail || item.thumbnail || '';
  const thumbBytes = thumbDataUrl ? dataUrlToUint8(thumbDataUrl) : null;

  const assetEntriesMeta: Array<{
    assetId: string;
    fileName: string;
    mimeType: string;
    zipPath: string;
    byteLength: number;
  }> = [];

  const entries: ZipArchiveEntry[] = [];
  for (const bin of itemBinaries) {
    const safeFile = bin.fileName.replace(/[^a-zA-Z0-9._\-]/g, '_') || `${bin.assetId}.bin`;
    const zipPath = `assets/${bin.assetId}_${safeFile}`;
    entries.push({ path: zipPath, data: new Uint8Array(bin.buffer) });
    assetEntriesMeta.push({
      assetId: bin.assetId,
      fileName: bin.fileName,
      mimeType: bin.mimeType || 'application/octet-stream',
      zipPath,
      byteLength: bin.buffer.byteLength,
    });
  }

  const cleanItem: ModularLibraryItem = {
    ...item,
    thumbnail: undefined,
  };

  if (thumbBytes) {
    entries.push({ path: 'thumbnail.png', data: thumbBytes });
  }

  const manifest = {
    format: FORMAT_MODULAR_ITEM,
    version: 1,
    exportedAt: Date.now(),
    category: item.category,
    itemId: item.id,
    itemName: item.name,
    locked: Boolean(item.locked),
    assets: assetEntriesMeta,
    thumbnailPath: thumbBytes ? 'thumbnail.png' : null,
  };

  entries.unshift(
    { path: 'manifest.json', data: encoder.encode(JSON.stringify(manifest, null, 2) + '\n') },
    { path: 'item.json', data: encoder.encode(JSON.stringify(cleanItem, null, 2) + '\n') },
    {
      path: 'material-config.json',
      data: encoder.encode(
        JSON.stringify(
          {
            category: item.category,
            id: item.id,
            name: item.name,
            payload: item.payload,
            assets: assetEntriesMeta,
          },
          null,
          2
        ) + '\n'
      ),
    }
  );

  const zipBytes = createZipBytes(entries);
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  const prefix = MODULAR_CATEGORY_META[item.category].filePrefix;
  return {
    blob: new Blob([copy.buffer], { type: 'application/zip' }),
    fileName: `${prefix}-${slugifyFileName(item.name, item.id)}.zip`,
  };
}

// -----------------------------------------------------------------------------
// 2. Export Full Category Collection ZIP (all items of one category)
// -----------------------------------------------------------------------------
export async function exportModularCategoryCollectionZip(
  category: ModularCategory,
  items: ModularLibraryItem[],
  binaries: Map<string, ModularBinaryAsset>
): Promise<{ blob: Blob; fileName: string }> {
  const categoryItems = items.filter((i) => i.category === category);
  const entries: ZipArchiveEntry[] = [];
  const indexList: Array<{
    folder: string;
    id: string;
    name: string;
    locked: boolean;
    source: string;
    assets: Array<{ assetId: string; fileName: string; mimeType: string; zipPath: string }>;
    thumbnailPath: string | null;
  }> = [];

  categoryItems.forEach((item, idx) => {
    const folder = `items/${String(idx + 1).padStart(3, '0')}_${makeSafeModularId(category, item.id)}`;
    const itemBins = collectItemBinaries(item, binaries);
    const assetMeta: Array<{
      assetId: string;
      fileName: string;
      mimeType: string;
      zipPath: string;
    }> = [];

    for (const bin of itemBins) {
      const safeFile = bin.fileName.replace(/[^a-zA-Z0-9._\-]/g, '_') || `${bin.assetId}.bin`;
      const zipPath = `${folder}/assets/${bin.assetId}_${safeFile}`;
      entries.push({ path: zipPath, data: new Uint8Array(bin.buffer) });
      assetMeta.push({
        assetId: bin.assetId,
        fileName: bin.fileName,
        mimeType: bin.mimeType || 'application/octet-stream',
        zipPath,
      });
    }

    const thumbBytes = item.thumbnail ? dataUrlToUint8(item.thumbnail) : null;
    const thumbPath = thumbBytes ? `${folder}/thumbnail.png` : null;
    if (thumbBytes && thumbPath) {
      entries.push({ path: thumbPath, data: thumbBytes });
    }

    const { thumbnail: _omitThumb, ...cleanItem } = item;
    entries.push({
      path: `${folder}/item.json`,
      data: encoder.encode(JSON.stringify(cleanItem, null, 2) + '\n'),
    });

    indexList.push({
      folder,
      id: item.id,
      name: item.name,
      locked: Boolean(item.locked),
      source: item.source,
      assets: assetMeta,
      thumbnailPath: thumbPath,
    });
  });

  const manifest = {
    format: FORMAT_CATEGORY_COLLECTION,
    version: 1,
    exportedAt: Date.now(),
    category,
    totalItems: categoryItems.length,
    items: indexList,
  };

  entries.unshift({
    path: 'manifest.json',
    data: encoder.encode(JSON.stringify(manifest, null, 2) + '\n'),
  });

  const zipBytes = createZipBytes(entries);
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  const prefix = MODULAR_CATEGORY_META[category].filePrefix;
  return {
    blob: new Blob([copy.buffer], { type: 'application/zip' }),
    fileName: `library-${prefix}-collection-${categoryItems.length}items.zip`,
  };
}

// -----------------------------------------------------------------------------
// 3. Import Category ZIP (adds permanently to target library WITHOUT auto-equipping)
// -----------------------------------------------------------------------------
export async function importModularCategoryZip(
  file: File,
  expectedCategory: ModularCategory,
  existingItems: ModularLibraryItem[]
): Promise<{
  importedItems: ModularLibraryItem[];
  binaries: ModularBinaryAsset[];
}> {
  const lowerName = file.name.toLowerCase();
  const existingIds = new Set(
    existingItems.filter((i) => i.category === expectedCategory).map((i) => i.id)
  );

  // Backwards-compatible import for Character Package v3 ZIP or Profile JSON into 'character' library
  if (lowerName.endsWith('.json')) {
    if (expectedCategory !== 'character') {
      throw new Error('File JSON profil hanya dapat diimpor ke Character Library.');
    }
    const pkg = await importCharacterPackageFile(file);
    const assignedId = buildUniqueImportedId('character', pkg.profileName, existingIds);
    const newPreset: CharacterPreset = {
      id: assignedId,
      name: pkg.profileName,
      characterType: sanitizeCharacterType(pkg.characterType),
      locked: false,
      isPermanentSource: false,
      thumbnail: pkg.thumbnail || '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      schemaVersion: 7,
      head: sanitizeHeadConfig(pkg.snapshot.head),
      accessories: sanitizeAccessoryConfig(pkg.snapshot.accessories),
      faceStyle: sanitizeFaceStyle(pkg.snapshot.faceStyle),
      eyeConfig: sanitizeEyeCustomConfig(pkg.snapshot.eyeConfig),
      gaze: pkg.snapshot.gaze,
      autoBlink: pkg.snapshot.autoBlink,
      expression: pkg.snapshot.expression,
      expressionIntensity: pkg.snapshot.expressionIntensity ?? 1,
      skinColor: sanitizeSkinColor(pkg.snapshot.skinColor),
      outfitStyle: sanitizeOutfitId(pkg.snapshot.outfitStyle),
      outfitFitting: sanitizeOutfitFitting(pkg.snapshot.outfitFitting),
      ...(pkg.snapshot.outfitFittingMap
        ? { outfitFittingMap: sanitizeOutfitFittingMap(pkg.snapshot.outfitFittingMap) }
        : {}),
      ...(pkg.snapshot.customOutfitFitMap
        ? { customOutfitFitMap: sanitizeCustomClothingFitMap(pkg.snapshot.customOutfitFitMap) }
        : {}),
      bodyProfile: sanitizeBodyProfile(pkg.snapshot.bodyProfile),
      bodyScale: sanitizeBodyScale(pkg.snapshot.bodyScale),
      externalConfig: sanitizeExternalHairConfig(pkg.snapshot.externalConfig),
      ...(pkg.snapshot.externalAccessoryConfig
        ? {
            externalAccessoryConfig: sanitizeExternalAccessoryConfig(
              pkg.snapshot.externalAccessoryConfig
            ),
          }
        : {}),
      glbRecord: pkg.glbRecord,
      clothingRecord: pkg.clothingRecord,
      accessoryRecord: pkg.accessoryRecord,
      motionMode: pkg.snapshot.motionMode,
      outlineOn: false,
      showReference: false,
      camera: pkg.snapshot.camera,
    };
    const modItem = characterPresetToModularItem(newPreset);
    modItem.source = 'imported';
    modItem.isPermanentSource = false;
    const bins: ModularBinaryAsset[] = [];
    const hairRef =
      typeof modItem.payload.hairAssetId === 'string' ? modItem.payload.hairAssetId : null;
    if (pkg.glbRecord && hairRef && isValidGltfOrGlbBuffer(pkg.glbRecord.buffer)) {
      bins.push({
        assetId: hairRef,
        fileName: pkg.glbRecord.fileName,
        mimeType: pkg.glbRecord.mimeType || 'model/gltf-binary',
        buffer: pkg.glbRecord.buffer.slice(0),
      });
    }
    const clothRef =
      typeof modItem.payload.clothingAssetId === 'string' ? modItem.payload.clothingAssetId : null;
    if (pkg.clothingRecord && clothRef && isValidGltfOrGlbBuffer(pkg.clothingRecord.buffer)) {
      bins.push({
        assetId: clothRef,
        fileName: pkg.clothingRecord.fileName,
        mimeType: pkg.clothingRecord.mimeType || 'model/gltf-binary',
        buffer: pkg.clothingRecord.buffer.slice(0),
      });
    }
    const accRef =
      typeof modItem.payload.accessoryAssetId === 'string' ? modItem.payload.accessoryAssetId : null;
    if (pkg.accessoryRecord && accRef && isValidGltfOrGlbBuffer(pkg.accessoryRecord.buffer)) {
      bins.push({
        assetId: accRef,
        fileName: pkg.accessoryRecord.fileName,
        mimeType: pkg.accessoryRecord.mimeType || 'model/gltf-binary',
        buffer: pkg.accessoryRecord.buffer.slice(0),
      });
    }
    return { importedItems: [modItem], binaries: bins };
  }

  if (!lowerName.endsWith('.zip')) {
    throw new Error('Pilih file .zip yang valid untuk mengimpor ke library.');
  }

  const ab = await file.arrayBuffer();
  const entries = await parseZipArchive(ab);
  const manifestRaw = entries.get('manifest.json');
  const manifest = manifestRaw
    ? (JSON.parse(decoder.decode(manifestRaw)) as Record<string, unknown>)
    : null;

  const format = typeof manifest?.format === 'string' ? manifest.format : '';

  // Case A: Character Package v3 or Permanent Character Source ZIP -> Character Library
  if (
    format === 'lumi-multi-character-package' ||
    entries.has('character.json') ||
    entries.has('src/studio/permanentCharacterConfig.json')
  ) {
    if (expectedCategory !== 'character') {
      throw new Error(
        `File ZIP ini berisi paket Karakter, tidak cocok dengan ${MODULAR_CATEGORY_META[expectedCategory].label}.`
      );
    }
    const pkg = await importCharacterPackageFile(file);
    const assignedId = buildUniqueImportedId('character', pkg.profileName, existingIds);
    const newPreset: CharacterPreset = {
      id: assignedId,
      name: pkg.profileName,
      characterType: sanitizeCharacterType(pkg.characterType),
      locked: false,
      isPermanentSource: false,
      thumbnail: pkg.thumbnail || '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      schemaVersion: 7,
      head: sanitizeHeadConfig(pkg.snapshot.head),
      accessories: sanitizeAccessoryConfig(pkg.snapshot.accessories),
      faceStyle: sanitizeFaceStyle(pkg.snapshot.faceStyle),
      eyeConfig: sanitizeEyeCustomConfig(pkg.snapshot.eyeConfig),
      gaze: pkg.snapshot.gaze,
      autoBlink: pkg.snapshot.autoBlink,
      expression: pkg.snapshot.expression,
      expressionIntensity: pkg.snapshot.expressionIntensity ?? 1,
      skinColor: sanitizeSkinColor(pkg.snapshot.skinColor),
      outfitStyle: sanitizeOutfitId(pkg.snapshot.outfitStyle),
      outfitFitting: sanitizeOutfitFitting(pkg.snapshot.outfitFitting),
      ...(pkg.snapshot.outfitFittingMap
        ? { outfitFittingMap: sanitizeOutfitFittingMap(pkg.snapshot.outfitFittingMap) }
        : {}),
      ...(pkg.snapshot.customOutfitFitMap
        ? { customOutfitFitMap: sanitizeCustomClothingFitMap(pkg.snapshot.customOutfitFitMap) }
        : {}),
      bodyProfile: sanitizeBodyProfile(pkg.snapshot.bodyProfile),
      bodyScale: sanitizeBodyScale(pkg.snapshot.bodyScale),
      externalConfig: sanitizeExternalHairConfig(pkg.snapshot.externalConfig),
      ...(pkg.snapshot.externalAccessoryConfig
        ? {
            externalAccessoryConfig: sanitizeExternalAccessoryConfig(
              pkg.snapshot.externalAccessoryConfig
            ),
          }
        : {}),
      glbRecord: pkg.glbRecord,
      clothingRecord: pkg.clothingRecord,
      accessoryRecord: pkg.accessoryRecord,
      motionMode: pkg.snapshot.motionMode,
      outlineOn: false,
      showReference: false,
      camera: pkg.snapshot.camera,
    };
    const modItem = characterPresetToModularItem(newPreset);
    modItem.source = 'imported';
    modItem.isPermanentSource = false;
    const bins: ModularBinaryAsset[] = [];
    const hairRef =
      typeof modItem.payload.hairAssetId === 'string' ? modItem.payload.hairAssetId : null;
    if (pkg.glbRecord && hairRef && isValidGltfOrGlbBuffer(pkg.glbRecord.buffer)) {
      bins.push({
        assetId: hairRef,
        fileName: pkg.glbRecord.fileName,
        mimeType: pkg.glbRecord.mimeType || 'model/gltf-binary',
        buffer: pkg.glbRecord.buffer.slice(0),
      });
    }
    const clothRef =
      typeof modItem.payload.clothingAssetId === 'string' ? modItem.payload.clothingAssetId : null;
    if (pkg.clothingRecord && clothRef && isValidGltfOrGlbBuffer(pkg.clothingRecord.buffer)) {
      bins.push({
        assetId: clothRef,
        fileName: pkg.clothingRecord.fileName,
        mimeType: pkg.clothingRecord.mimeType || 'model/gltf-binary',
        buffer: pkg.clothingRecord.buffer.slice(0),
      });
    }
    const accRef =
      typeof modItem.payload.accessoryAssetId === 'string' ? modItem.payload.accessoryAssetId : null;
    if (pkg.accessoryRecord && accRef && isValidGltfOrGlbBuffer(pkg.accessoryRecord.buffer)) {
      bins.push({
        assetId: accRef,
        fileName: pkg.accessoryRecord.fileName,
        mimeType: pkg.accessoryRecord.mimeType || 'model/gltf-binary',
        buffer: pkg.accessoryRecord.buffer.slice(0),
      });
    }
    return { importedItems: [modItem], binaries: bins };
  }

  // Case B: Single Modular Item ZIP
  if (format === FORMAT_MODULAR_ITEM || entries.has('item.json')) {
    const itemBytes = entries.get('item.json');
    if (!itemBytes) {
      throw new Error('File ZIP tidak berisi item.json yang valid.');
    }
    const rawItem = JSON.parse(decoder.decode(itemBytes)) as unknown;
    const sanitized = sanitizeModularItem(rawItem);
    if (!sanitized) {
      throw new Error('Metadata item di dalam file ZIP rusak atau tidak dikenali.');
    }
    if (sanitized.category !== expectedCategory) {
      throw new Error(
        `Kategori file ZIP (${MODULAR_CATEGORY_META[sanitized.category].singularLabel}) tidak cocok dengan ${MODULAR_CATEGORY_META[expectedCategory].label}.`
      );
    }

    const assignedId = buildUniqueImportedId(expectedCategory, sanitized.id, existingIds);
    const thumbPath =
      typeof manifest?.thumbnailPath === 'string' && entries.has(manifest.thumbnailPath)
        ? manifest.thumbnailPath
        : entries.has('thumbnail.png')
        ? 'thumbnail.png'
        : null;
    const thumbnail = thumbPath ? uint8ToPngDataUrl(entries.get(thumbPath)!) : sanitized.thumbnail;

    const importedBins: ModularBinaryAsset[] = [];
    const nextAssetRefs: string[] = [];
    const manifestAssets = Array.isArray(manifest?.assets)
      ? (manifest.assets as Array<{
          assetId?: string;
          fileName?: string;
          mimeType?: string;
          zipPath?: string;
        }>)
      : [];

    for (let i = 0; i < manifestAssets.length; i++) {
      const a = manifestAssets[i];
      if (!a?.zipPath || !entries.has(a.zipPath)) continue;
      const bytes = entries.get(a.zipPath)!;
      if (bytes.byteLength === 0) continue;
      const fileName = a.fileName || a.zipPath.split('/').pop() || `${assignedId}_a${i}.bin`;
      if (
        (expectedCategory === 'hair' ||
          expectedCategory === 'clothing' ||
          expectedCategory === 'accessory') &&
        (fileName.toLowerCase().endsWith('.glb') || fileName.toLowerCase().endsWith('.gltf')) &&
        !isValidGltfOrGlbBuffer(bytes, fileName)
      ) {
        continue;
      }
      const newAssetId = makeSafeModularId('asset', `${assignedId}_a${i}`);
      nextAssetRefs.push(newAssetId);
      importedBins.push({
        assetId: newAssetId,
        fileName,
        mimeType: a.mimeType || 'application/octet-stream',
        buffer: bytes.slice().buffer,
      });
    }

    // Fallback scan for binary files inside assets/ if manifest omitted them
    if (importedBins.length === 0) {
      let fallbackIdx = 0;
      for (const [entryPath, bytes] of entries.entries()) {
        if (!entryPath.startsWith('assets/') || bytes.byteLength === 0) continue;
        const fileName = entryPath.split('/').pop() || `${assignedId}_a${fallbackIdx}.bin`;
        if (
          (fileName.toLowerCase().endsWith('.glb') || fileName.toLowerCase().endsWith('.gltf')) &&
          !isValidGltfOrGlbBuffer(bytes, fileName)
        ) {
          continue;
        }
        const newAssetId = makeSafeModularId('asset', `${assignedId}_a${fallbackIdx++}`);
        nextAssetRefs.push(newAssetId);
        importedBins.push({
          assetId: newAssetId,
          fileName,
          mimeType: fileName.toLowerCase().endsWith('.glb')
            ? 'model/gltf-binary'
            : 'application/octet-stream',
          buffer: bytes.slice().buffer,
        });
      }
    }

    const now = Date.now();
    const nextPayload = { ...sanitized.payload };
    if (expectedCategory === 'hair' && importedBins.length > 0) {
      nextPayload.hairAssetId = nextAssetRefs[0];
      nextPayload.fileName = importedBins[0].fileName;
      nextPayload.mimeType = importedBins[0].mimeType;
      nextPayload.externalConfig = sanitizeExternalHairConfig({
        ...DEFAULT_EXTERNAL_HAIR_CONFIG,
        ...(nextPayload.externalConfig as Record<string, unknown> | undefined),
        enabled: true,
        activeId: assignedId,
        fileName: importedBins[0].fileName,
      });
    } else if (expectedCategory === 'clothing' && importedBins.length > 0) {
      nextPayload.clothingAssetId = nextAssetRefs[0];
      nextPayload.fileName = importedBins[0].fileName;
      nextPayload.mimeType = importedBins[0].mimeType;
      if (isCustomClothingId(assignedId)) {
        nextPayload.outfitStyle = assignedId;
      }
    } else if (expectedCategory === 'accessory' && importedBins.length > 0) {
      nextPayload.accessoryAssetId = nextAssetRefs[0];
      nextPayload.fileName = importedBins[0].fileName;
      nextPayload.mimeType = importedBins[0].mimeType;
      nextPayload.externalAccessoryConfig = sanitizeExternalAccessoryConfig({
        ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
        ...(nextPayload.externalAccessoryConfig as Record<string, unknown> | undefined),
        enabled: true,
        activeId: assignedId,
        fileName: importedBins[0].fileName,
      });
    } else if (expectedCategory === 'character' && importedBins.length > 0) {
      nextPayload.hairAssetId = nextAssetRefs[0];
    }

    const preservedLocked = expectedCategory === 'character' ? Boolean(sanitized.locked) : false;
    const preservedSnap =
      expectedCategory === 'character' &&
      nextPayload.lastLockedSnapshot &&
      typeof nextPayload.lastLockedSnapshot === 'object'
        ? {
            ...(nextPayload.lastLockedSnapshot as Record<string, unknown>),
            id: assignedId,
          }
        : nextPayload.lastLockedSnapshot;
    if (preservedSnap !== undefined) {
      nextPayload.lastLockedSnapshot = preservedSnap;
    }

    const importedItem: ModularLibraryItem = {
      ...sanitized,
      id: assignedId,
      source: 'imported',
      isPermanentSource: false,
      locked: preservedLocked,
      createdAt: now,
      updatedAt: now,
      thumbnail,
      assetRefs: nextAssetRefs,
      payload: nextPayload,
    };

    return { importedItems: [importedItem], binaries: importedBins };
  }

  // Case C: Category Collection ZIP
  if (format === FORMAT_CATEGORY_COLLECTION && Array.isArray(manifest?.items)) {
    if (manifest?.category !== expectedCategory) {
      const got = typeof manifest?.category === 'string' ? manifest.category : 'lainnya';
      throw new Error(
        `Koleksi ZIP (${got}) tidak cocok dengan ${MODULAR_CATEGORY_META[expectedCategory].label}.`
      );
    }

    const importedItems: ModularLibraryItem[] = [];
    const importedBins: ModularBinaryAsset[] = [];

    for (const entryMeta of manifest.items as Array<{
      folder?: string;
      assets?: Array<{ assetId?: string; fileName?: string; mimeType?: string; zipPath?: string }>;
      thumbnailPath?: string | null;
    }>) {
      if (!entryMeta?.folder) continue;
      const itemBytes = entries.get(`${entryMeta.folder}/item.json`);
      if (!itemBytes) continue;
      const sanitized = sanitizeModularItem(JSON.parse(decoder.decode(itemBytes)));
      if (!sanitized || sanitized.category !== expectedCategory) continue;

      const assignedId = buildUniqueImportedId(expectedCategory, sanitized.id, existingIds);
      const thumbnail =
        entryMeta.thumbnailPath && entries.has(entryMeta.thumbnailPath)
          ? uint8ToPngDataUrl(entries.get(entryMeta.thumbnailPath)!)
          : sanitized.thumbnail;

      const nextAssetRefs: string[] = [];
      const itemSpecificBins: ModularBinaryAsset[] = [];
      for (let i = 0; i < (entryMeta.assets ?? []).length; i++) {
        const a = entryMeta.assets![i];
        if (!a?.zipPath || !entries.has(a.zipPath)) continue;
        const bytes = entries.get(a.zipPath)!;
        if (bytes.byteLength === 0) continue;
        const fileName = a.fileName || a.zipPath.split('/').pop() || `${assignedId}_a${i}.bin`;
        if (
          (expectedCategory === 'hair' ||
            expectedCategory === 'clothing' ||
            expectedCategory === 'accessory') &&
          (fileName.toLowerCase().endsWith('.glb') || fileName.toLowerCase().endsWith('.gltf')) &&
          !isValidGltfOrGlbBuffer(bytes, fileName)
        ) {
          continue;
        }
        const newAssetId = makeSafeModularId('asset', `${assignedId}_a${i}`);
        nextAssetRefs.push(newAssetId);
        const bin: ModularBinaryAsset = {
          assetId: newAssetId,
          fileName,
          mimeType: a.mimeType || 'application/octet-stream',
          buffer: bytes.slice().buffer,
        };
        itemSpecificBins.push(bin);
        importedBins.push(bin);
      }

      const now = Date.now();
      const nextPayload = { ...sanitized.payload };
      if (expectedCategory === 'hair' && itemSpecificBins.length > 0) {
        nextPayload.hairAssetId = nextAssetRefs[0];
        nextPayload.fileName = itemSpecificBins[0].fileName;
        nextPayload.mimeType = itemSpecificBins[0].mimeType;
        nextPayload.externalConfig = sanitizeExternalHairConfig({
          ...DEFAULT_EXTERNAL_HAIR_CONFIG,
          ...(nextPayload.externalConfig as Record<string, unknown> | undefined),
          enabled: true,
          activeId: assignedId,
          fileName: itemSpecificBins[0].fileName,
        });
      } else if (expectedCategory === 'clothing' && itemSpecificBins.length > 0) {
        nextPayload.clothingAssetId = nextAssetRefs[0];
        nextPayload.fileName = itemSpecificBins[0].fileName;
        nextPayload.mimeType = itemSpecificBins[0].mimeType;
        if (isCustomClothingId(assignedId)) {
          nextPayload.outfitStyle = assignedId;
        }
      } else if (expectedCategory === 'accessory' && itemSpecificBins.length > 0) {
        nextPayload.accessoryAssetId = nextAssetRefs[0];
        nextPayload.fileName = itemSpecificBins[0].fileName;
        nextPayload.mimeType = itemSpecificBins[0].mimeType;
        nextPayload.externalAccessoryConfig = sanitizeExternalAccessoryConfig({
          ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
          ...(nextPayload.externalAccessoryConfig as Record<string, unknown> | undefined),
          enabled: true,
          activeId: assignedId,
          fileName: itemSpecificBins[0].fileName,
        });
      } else if (expectedCategory === 'character' && itemSpecificBins.length > 0) {
        nextPayload.hairAssetId = nextAssetRefs[0];
      }

      const preservedLocked = expectedCategory === 'character' ? Boolean(sanitized.locked) : false;
      const preservedSnap =
        expectedCategory === 'character' &&
        nextPayload.lastLockedSnapshot &&
        typeof nextPayload.lastLockedSnapshot === 'object'
          ? {
              ...(nextPayload.lastLockedSnapshot as Record<string, unknown>),
              id: assignedId,
            }
          : nextPayload.lastLockedSnapshot;
      if (preservedSnap !== undefined) {
        nextPayload.lastLockedSnapshot = preservedSnap;
      }

      importedItems.push({
        ...sanitized,
        id: assignedId,
        source: 'imported',
        isPermanentSource: false,
        locked: preservedLocked,
        createdAt: now,
        updatedAt: now,
        thumbnail,
        assetRefs: nextAssetRefs,
        payload: nextPayload,
      });
    }

    if (importedItems.length === 0) {
      throw new Error('Tidak ada item valid yang dapat diimpor dari file koleksi ZIP.');
    }

    return { importedItems, binaries: importedBins };
  }

  throw new Error('Format file ZIP tidak dikenali oleh sistem Modular Library.');
}

// -----------------------------------------------------------------------------
// 4. Full Library Backup ZIP & Lossless Restore ZIP (All 7 Categories + Lock States)
// -----------------------------------------------------------------------------
export async function exportFullLibraryBackupZip(
  allItems: ModularLibraryItem[],
  binaries: Map<string, ModularBinaryAsset>,
  sessionSummary?: Record<string, unknown>
): Promise<{ blob: Blob; fileName: string }> {
  const entries: ZipArchiveEntry[] = [];
  const manifestItems: Array<{
    category: ModularCategory;
    id: string;
    name: string;
    locked: boolean;
    source: string;
    folder: string;
    assets: Array<{ assetId: string; fileName: string; mimeType: string; zipPath: string }>;
    thumbnailPath: string | null;
  }> = [];

  for (const cat of MODULAR_CATEGORIES) {
    const catItems = allItems.filter((item) => item.category === cat);
    for (const item of catItems) {
      const safeId = makeSafeModularId(cat, item.id);
      const folder = `libraries/${cat}/${safeId}`;
      const itemBins = collectItemBinaries(item, binaries);
      const assetMeta: Array<{
        assetId: string;
        fileName: string;
        mimeType: string;
        zipPath: string;
      }> = [];

      for (const bin of itemBins) {
        const safeFile = bin.fileName.replace(/[^a-zA-Z0-9._\-]/g, '_') || `${bin.assetId}.bin`;
        const zipPath = `${folder}/assets/${bin.assetId}_${safeFile}`;
        entries.push({ path: zipPath, data: new Uint8Array(bin.buffer) });
        assetMeta.push({
          assetId: bin.assetId,
          fileName: bin.fileName,
          mimeType: bin.mimeType || 'application/octet-stream',
          zipPath,
        });
      }

      const thumbBytes = item.thumbnail ? dataUrlToUint8(item.thumbnail) : null;
      const thumbPath = thumbBytes ? `${folder}/thumbnail.png` : null;
      if (thumbBytes && thumbPath) {
        entries.push({ path: thumbPath, data: thumbBytes });
      }

      const { thumbnail: _omitThumb, ...cleanItem } = item;
      entries.push({
        path: `${folder}/item.json`,
        data: encoder.encode(JSON.stringify(cleanItem, null, 2) + '\n'),
      });

      manifestItems.push({
        category: cat,
        id: item.id,
        name: item.name,
        locked: Boolean(item.locked),
        source: item.source,
        folder,
        assets: assetMeta,
        thumbnailPath: thumbPath,
      });
    }
  }

  if (sessionSummary) {
    entries.push({
      path: 'session.json',
      data: encoder.encode(JSON.stringify(sessionSummary, null, 2) + '\n'),
    });
  }

  const manifest = {
    format: FORMAT_FULL_BACKUP,
    version: 1,
    exportedAt: Date.now(),
    categories: MODULAR_CATEGORIES,
    totalItems: manifestItems.length,
    items: manifestItems,
  };

  entries.unshift({
    path: 'manifest.json',
    data: encoder.encode(JSON.stringify(manifest, null, 2) + '\n'),
  });

  const zipBytes = createZipBytes(entries);
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  const stamp = new Date().toISOString().slice(0, 10);
  return {
    blob: new Blob([copy.buffer], { type: 'application/zip' }),
    fileName: `serasaanim-full-library-backup-${stamp}.zip`,
  };
}

export async function importFullLibraryRestoreZip(
  file: File,
  existingItems: ModularLibraryItem[]
): Promise<{
  restoredItems: ModularLibraryItem[];
  binaries: ModularBinaryAsset[];
  addedCount: number;
  updatedCount: number;
  skippedLockedCount: number;
}> {
  if (!file.name.toLowerCase().endsWith('.zip')) {
    throw new Error('File pemulihan seluruh library harus berformat .zip.');
  }

  const ab = await file.arrayBuffer();
  const entries = await parseZipArchive(ab);
  const manifestBytes = entries.get('manifest.json');
  if (!manifestBytes) {
    throw new Error('Arsip backup tidak memiliki manifest.json.');
  }
  const manifest = JSON.parse(decoder.decode(manifestBytes)) as Record<string, unknown>;
  if (manifest.format !== FORMAT_FULL_BACKUP || !Array.isArray(manifest.items)) {
    throw new Error('File ZIP ini bukan paket Backup Seluruh Library yang valid.');
  }

  const existingByKey = new Map<string, ModularLibraryItem>();
  for (const item of existingItems) {
    existingByKey.set(`${item.category}::${item.id}`, item);
  }

  const seenRestoreKeys = new Set<string>();
  const restoredItems: ModularLibraryItem[] = [];
  const restoredBins: ModularBinaryAsset[] = [];
  let addedCount = 0;
  let updatedCount = 0;
  let skippedLockedCount = 0;

  for (const entryMeta of manifest.items as Array<{
    folder?: string;
    assets?: Array<{ assetId?: string; fileName?: string; mimeType?: string; zipPath?: string }>;
    thumbnailPath?: string | null;
  }>) {
    if (!entryMeta?.folder) continue;
    const itemBytes = entries.get(`${entryMeta.folder}/item.json`);
    if (!itemBytes) continue;
    const sanitized = sanitizeModularItem(JSON.parse(decoder.decode(itemBytes)));
    if (!sanitized) continue;

    const key = `${sanitized.category}::${sanitized.id}`;
    // Prevent duplicate IDs inside the same backup archive
    if (seenRestoreKeys.has(key)) continue;
    seenRestoreKeys.add(key);

    const existing = existingByKey.get(key);
    // Respect locked items already present unless restoring missing binaries
    if (existing?.locked) {
      skippedLockedCount += 1;
      continue;
    }

    const thumbnail =
      entryMeta.thumbnailPath && entries.has(entryMeta.thumbnailPath)
        ? uint8ToPngDataUrl(entries.get(entryMeta.thumbnailPath)!)
        : sanitized.thumbnail;

    const preservedAssetRefs: string[] = [];
    for (const a of entryMeta.assets ?? []) {
      if (!a?.zipPath || !entries.has(a.zipPath)) continue;
      const bytes = entries.get(a.zipPath)!;
      if (bytes.byteLength === 0) continue;
      const assetId = a.assetId || makeSafeModularId('asset', sanitized.id);
      preservedAssetRefs.push(assetId);
      restoredBins.push({
        assetId,
        fileName: a.fileName || a.zipPath.split('/').pop() || `${assetId}.bin`,
        mimeType: a.mimeType || 'application/octet-stream',
        buffer: bytes.slice().buffer,
      });
    }

    const finalItem: ModularLibraryItem = {
      ...sanitized,
      thumbnail,
      assetRefs: preservedAssetRefs.length > 0 ? preservedAssetRefs : sanitized.assetRefs,
    };

    if (existing) updatedCount += 1;
    else addedCount += 1;

    restoredItems.push(finalItem);
  }

  return {
    restoredItems,
    binaries: restoredBins,
    addedCount,
    updatedCount,
    skippedLockedCount,
  };
}

// -----------------------------------------------------------------------------
// 5. P2.2.0 Clothing Asset Package V2 ZIP (geometry + textures + metadata + fitting + thumbnail)
// -----------------------------------------------------------------------------
const FORMAT_CLOTHING_PACKAGE_V2 = 'kiboverse-clothing-package-v2';

export async function exportClothingPackageV2Zip(
  item: ModularLibraryItem,
  binaries: Map<string, ModularBinaryAsset>,
  opts: {
    metadata?: Record<string, unknown> | null;
    smartFitV2?: Record<string, unknown> | null;
    materialOverrides?: Record<string, unknown> | null;
    overrideThumbnail?: string;
  } = {}
): Promise<{ blob: Blob; fileName: string }> {
  const itemBinaries = collectItemBinaries(item, binaries);
  const thumbDataUrl = opts.overrideThumbnail || item.thumbnail || '';
  const thumbBytes = thumbDataUrl ? dataUrlToUint8(thumbDataUrl) : null;

  const entries: ZipArchiveEntry[] = [];
  const assetEntriesMeta: Array<{
    assetId: string;
    fileName: string;
    mimeType: string;
    zipPath: string;
    byteLength: number;
    kind: 'geometry' | 'texture' | 'buffer';
  }> = [];

  for (const bin of itemBinaries) {
    const safeFile = bin.fileName.replace(/[^a-zA-Z0-9._\-]/g, '_') || `${bin.assetId}.glb`;
    const lower = safeFile.toLowerCase();
    const isTex = /\.(png|jpg|jpeg|webp)$/.test(lower);
    const isGeom = /\.(glb|gltf)$/.test(lower);
    const zipPath = isTex
      ? `textures/${bin.assetId}_${safeFile}`
      : `assets/${bin.assetId}_${safeFile}`;
    entries.push({ path: zipPath, data: new Uint8Array(bin.buffer) });
    assetEntriesMeta.push({
      assetId: bin.assetId,
      fileName: bin.fileName,
      mimeType: bin.mimeType || 'application/octet-stream',
      zipPath,
      byteLength: bin.buffer.byteLength,
      kind: isTex ? 'texture' : isGeom ? 'geometry' : 'buffer',
    });
  }

  if (thumbBytes) {
    entries.push({ path: 'thumbnail.png', data: thumbBytes });
  }

  const { thumbnail: _omitThumb, ...cleanItem } = item;
  const manifest = {
    format: FORMAT_CLOTHING_PACKAGE_V2,
    version: 2,
    exportedAt: Date.now(),
    category: item.category,
    itemId: item.id,
    itemName: item.name,
    locked: Boolean(item.locked),
    assets: assetEntriesMeta,
    thumbnailPath: thumbBytes ? 'thumbnail.png' : null,
  };

  entries.unshift(
    { path: 'manifest.json', data: encoder.encode(JSON.stringify(manifest, null, 2) + '\n') },
    { path: 'item.json', data: encoder.encode(JSON.stringify(cleanItem, null, 2) + '\n') },
    {
      path: 'metadata.json',
      data: encoder.encode(
        JSON.stringify(opts.metadata ?? item.payload?.metadata ?? null, null, 2) + '\n'
      ),
    },
    {
      path: 'fitting.json',
      data: encoder.encode(
        JSON.stringify(opts.smartFitV2 ?? item.payload?.smartFitV2 ?? item.payload?.customFit ?? null, null, 2) + '\n'
      ),
    },
    {
      path: 'material-config.json',
      data: encoder.encode(
        JSON.stringify(
          {
            category: item.category,
            id: item.id,
            name: item.name,
            materialOverrides: opts.materialOverrides ?? item.payload?.materialOverrides ?? null,
            payload: item.payload,
            assets: assetEntriesMeta,
          },
          null,
          2
        ) + '\n'
      ),
    }
  );

  const zipBytes = createZipBytes(entries);
  const copy = new Uint8Array(zipBytes.byteLength);
  copy.set(zipBytes);
  return {
    blob: new Blob([copy.buffer], { type: 'application/zip' }),
    fileName: `kiboverse-clothing-${slugifyFileName(item.name, item.id)}.zip`,
  };
}

export async function importClothingPackageV2Zip(
  file: File,
  existingItems: ModularLibraryItem[]
): Promise<{
  importedItems: ModularLibraryItem[];
  binaries: ModularBinaryAsset[];
}> {
  const ab = await file.arrayBuffer();
  const entries = await parseZipArchive(ab);
  const manifestBytes = entries.get('manifest.json');
  const manifest = manifestBytes
    ? (JSON.parse(decoder.decode(manifestBytes)) as Record<string, unknown>)
    : null;

  if (manifest?.format !== FORMAT_CLOTHING_PACKAGE_V2) {
    // Delegate seamlessly to existing v1/collection importer for full backward compatibility
    return importModularCategoryZip(file, 'clothing', existingItems);
  }

  const itemBytes = entries.get('item.json');
  if (!itemBytes) {
    throw new Error('Paket Clothing V2 ZIP tidak memiliki item.json.');
  }
  const sanitized = sanitizeModularItem(JSON.parse(decoder.decode(itemBytes)));
  if (!sanitized || (sanitized.category !== 'clothing' && sanitized.category !== 'accessory')) {
    throw new Error('Kategori item di dalam paket Clothing V2 tidak valid.');
  }

  const existingIds = new Set(
    existingItems.filter((i) => i.category === sanitized.category).map((i) => i.id)
  );
  const assignedId = buildUniqueImportedId(sanitized.category, sanitized.id, existingIds);

  const thumbPath =
    typeof manifest.thumbnailPath === 'string' && entries.has(manifest.thumbnailPath)
      ? manifest.thumbnailPath
      : entries.has('thumbnail.png')
      ? 'thumbnail.png'
      : null;
  const thumbnail = thumbPath ? uint8ToPngDataUrl(entries.get(thumbPath)!) : sanitized.thumbnail;

  const metadataBytes = entries.get('metadata.json');
  const fittingBytes = entries.get('fitting.json');
  const matBytes = entries.get('material-config.json');
  const parsedMeta = metadataBytes ? JSON.parse(decoder.decode(metadataBytes)) : null;
  const parsedFit = fittingBytes ? JSON.parse(decoder.decode(fittingBytes)) : null;
  const parsedMat = matBytes ? (JSON.parse(decoder.decode(matBytes)) as Record<string, unknown>) : null;

  const importedBins: ModularBinaryAsset[] = [];
  const nextAssetRefs: string[] = [];
  const manifestAssets = Array.isArray(manifest.assets)
    ? (manifest.assets as Array<{
        assetId?: string;
        fileName?: string;
        mimeType?: string;
        zipPath?: string;
        kind?: string;
      }>)
    : [];

  for (let i = 0; i < manifestAssets.length; i++) {
    const a = manifestAssets[i];
    if (!a?.zipPath || !entries.has(a.zipPath)) continue;
    const bytes = entries.get(a.zipPath)!;
    if (bytes.byteLength === 0) continue;
    const fileName = a.fileName || a.zipPath.split('/').pop() || `${assignedId}_a${i}.bin`;
    const newAssetId = makeSafeModularId('asset', `${assignedId}_a${i}`);
    nextAssetRefs.push(newAssetId);
    importedBins.push({
      assetId: newAssetId,
      fileName,
      mimeType: a.mimeType || 'application/octet-stream',
      buffer: bytes.slice().buffer,
    });
  }

  const now = Date.now();
  const nextPayload: Record<string, unknown> = {
    ...sanitized.payload,
    ...(parsedMeta ? { metadata: parsedMeta } : {}),
    ...(parsedFit ? { smartFitV2: parsedFit } : {}),
    ...(parsedMat?.materialOverrides ? { materialOverrides: parsedMat.materialOverrides } : {}),
  };
  if (importedBins.length > 0 && sanitized.category === 'clothing') {
    const primaryGeomIdx = importedBins.findIndex((b) => /\.(glb|gltf)$/i.test(b.fileName));
    if (primaryGeomIdx >= 0) {
      nextPayload.clothingAssetId = importedBins[primaryGeomIdx].assetId;
      nextPayload.fileName = importedBins[primaryGeomIdx].fileName;
      nextPayload.mimeType = importedBins[primaryGeomIdx].mimeType;
    }
  }
  if (sanitized.category === 'clothing' && isCustomClothingId(assignedId)) {
    nextPayload.outfitStyle = assignedId;
  }

  return {
    importedItems: [
      {
        ...sanitized,
        id: assignedId,
        source: 'imported',
        isPermanentSource: false,
        locked: false,
        createdAt: now,
        updatedAt: now,
        thumbnail,
        assetRefs: nextAssetRefs,
        payload: nextPayload,
      },
    ],
    binaries: importedBins,
  };
}

