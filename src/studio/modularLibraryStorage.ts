import permanentLibraryRaw from './permanentLibrary.json';
import {
  getSharedHairDb,
  MODULAR_BINARY_STORE_NAME,
  MODULAR_LIBRARY_STORE_NAME,
  resetSharedHairDbCache,
  saveStoredGlbHair,
  type StoredGlbHairRecord,
} from './externalHairStorage';
import {
  DEFAULT_EXTERNAL_HAIR_CONFIG,
  sanitizeExternalHairConfig,
} from './gltfHairLoader';
import {
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
  sanitizeExternalAccessoryConfig,
} from './gltfAccessoryLoader';
import {
  saveStoredGlbAccessory,
  type StoredGlbAccessoryRecord,
} from './externalAccessoryStorage';
import { fetchVerifiedGlbBuffer, isValidGltfOrGlbBuffer } from './gltfAssetUtils';
import {
  makeSafeModularId,
  type ModularBinaryAsset,
  type ModularCategory,
  type ModularLibraryItem,
  sanitizeModularItem,
} from './modularLibraryModels';
import {
  getDeletedCharacterIdsSync,
  loadDeletedCharacterIds,
  recordDeletedCharacterId,
  STATIC_DELETED_CHARACTER_IDS,
  STANDARD_MAIN_PRESET_ID,
} from './permanentCharacter';

const MODULAR_LOCAL_CACHE_KEY = 'lumi_modular_library_meta_v1';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

// -----------------------------------------------------------------------------
// IndexedDB Storage for Modular Items + Binary Assets
// -----------------------------------------------------------------------------
async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  try {
    const db = await getSharedHairDb();
    return await fn(db);
  } catch {
    resetSharedHairDbCache();
    const db = await getSharedHairDb();
    return await fn(db);
  }
}

function readLocalMetaCache(): ModularLibraryItem[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(MODULAR_LOCAL_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => sanitizeModularItem(entry))
      .filter((entry): entry is ModularLibraryItem => entry !== null);
  } catch {
    return [];
  }
}

function writeLocalMetaCache(items: ModularLibraryItem[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    // Strip large thumbnails from localStorage mirror to stay cleanly within quota
    const compact = items.map((item) => ({
      ...item,
      thumbnail:
        item.thumbnail && item.thumbnail.length <= 28000 ? item.thumbnail : undefined,
    }));
    window.localStorage.setItem(MODULAR_LOCAL_CACHE_KEY, JSON.stringify(compact));
  } catch {
    // ignore quota error
  }
}

export async function listModularLibraryFromIdb(): Promise<ModularLibraryItem[]> {
  try {
    const rows = await withDb<ModularLibraryItem[]>(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(MODULAR_LIBRARY_STORE_NAME, 'readonly');
          const req = tx.objectStore(MODULAR_LIBRARY_STORE_NAME).getAll();
          req.onsuccess = () => {
            const list = Array.isArray(req.result) ? req.result : [];
            const clean = list
              .map((entry) => sanitizeModularItem(entry))
              .filter((entry): entry is ModularLibraryItem => entry !== null);
            resolve(clean);
          };
          req.onerror = () => reject(req.error);
          tx.onabort = () => reject(tx.error);
        })
    );
    if (rows.length > 0) {
      writeLocalMetaCache(rows);
      return rows;
    }
    const fallback = readLocalMetaCache();
    if (fallback.length > 0) {
      await Promise.all(fallback.map((item) => putModularItemToIdb(item)));
    }
    return fallback;
  } catch {
    return readLocalMetaCache();
  }
}

export async function putModularItemToIdb(
  item: ModularLibraryItem,
  options?: { allowRecreate?: boolean }
): Promise<void> {
  const clean = sanitizeModularItem(item);
  if (!clean) return;
  if (
    clean.category === 'character' &&
    clean.id !== STANDARD_MAIN_PRESET_ID &&
    !options?.allowRecreate &&
    getDeletedCharacterIdsSync().has(clean.id)
  ) {
    return;
  }
  await withDb<void>(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(MODULAR_LIBRARY_STORE_NAME, 'readwrite');
        tx.objectStore(MODULAR_LIBRARY_STORE_NAME).put(clean);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      })
  );
  const current = readLocalMetaCache().filter(
    (entry) => !(entry.id === clean.id && entry.category === clean.category)
  );
  current.push(clean);
  writeLocalMetaCache(current);
}

export async function deleteModularItemFromIdb(id: string): Promise<void> {
  await withDb<void>(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(MODULAR_LIBRARY_STORE_NAME, 'readwrite');
        tx.objectStore(MODULAR_LIBRARY_STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      })
  );
  const current = readLocalMetaCache().filter((entry) => entry.id !== id);
  writeLocalMetaCache(current);
}

export async function putModularBinaryToIdb(asset: ModularBinaryAsset): Promise<void> {
  const copy: ModularBinaryAsset = {
    assetId: asset.assetId,
    fileName: asset.fileName,
    mimeType: asset.mimeType,
    buffer: asset.buffer.slice(0),
  };
  await withDb<void>(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(MODULAR_BINARY_STORE_NAME, 'readwrite');
        tx.objectStore(MODULAR_BINARY_STORE_NAME).put(copy);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      })
  );
}

export async function listAllModularBinariesFromIdb(): Promise<Map<string, ModularBinaryAsset>> {
  const map = new Map<string, ModularBinaryAsset>();
  try {
    const rows = await withDb<ModularBinaryAsset[]>(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(MODULAR_BINARY_STORE_NAME, 'readonly');
          const req = tx.objectStore(MODULAR_BINARY_STORE_NAME).getAll();
          req.onsuccess = () =>
            resolve(Array.isArray(req.result) ? (req.result as ModularBinaryAsset[]) : []);
          req.onerror = () => reject(req.error);
          tx.onabort = () => reject(tx.error);
        })
    );
    for (const r of rows) {
      if (!r || typeof r.assetId !== 'string') continue;
      let buf: ArrayBuffer | null = null;
      if (r.buffer instanceof ArrayBuffer) {
        buf = r.buffer;
      } else if (ArrayBuffer.isView(r.buffer)) {
        const view = r.buffer as ArrayBufferView;
        buf = new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice().buffer;
      }
      if (buf && buf.byteLength > 0) {
        const fileName = r.fileName || `${r.assetId}.bin`;
        const isGlbOrGltf = /\.(glb|gltf)$/i.test(fileName) || r.mimeType === 'model/gltf-binary';
        if (isGlbOrGltf && !isValidGltfOrGlbBuffer(buf, fileName)) {
          continue;
        }
        map.set(r.assetId, {
          assetId: r.assetId,
          fileName,
          mimeType: r.mimeType || 'application/octet-stream',
          buffer: buf,
        });
      }
    }
  } catch {
    // ignore IDB read error
  }
  return map;
}

export async function deleteModularBinaryFromIdb(assetId: string): Promise<void> {
  try {
    await withDb<void>(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(MODULAR_BINARY_STORE_NAME, 'readwrite');
          tx.objectStore(MODULAR_BINARY_STORE_NAME).delete(assetId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        })
    );
  } catch {
    // ignore
  }
}

// -----------------------------------------------------------------------------
// Source Code Registry Loader (/api/permanent-library/list + permanentLibrary.json)
// -----------------------------------------------------------------------------
export async function loadPermanentSourceLibrary(): Promise<{
  items: ModularLibraryItem[];
  binaries: Map<string, ModularBinaryAsset>;
  serverResponding: boolean;
  deletedCharacterIds: string[];
}> {
  const binaries = new Map<string, ModularBinaryAsset>();
  let rawItems: unknown[] = Array.isArray(permanentLibraryRaw) ? [...permanentLibraryRaw] : [];
  let serverResponding = false;
  let serverDeletedIds: string[] = [...STATIC_DELETED_CHARACTER_IDS];

  try {
    const res = await fetch('/api/permanent-library/list', { cache: 'no-cache' });
    if (res.ok) {
      const data = (await res.json()) as { items?: unknown[]; deletedCharacterIds?: unknown[] };
      if (Array.isArray(data.items)) {
        rawItems = data.items;
        serverResponding = true;
      }
      if (Array.isArray(data.deletedCharacterIds)) {
        serverDeletedIds = data.deletedCharacterIds
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .map((v) => v.trim());
      }
    }
  } catch {
    // Fallback to statically bundled permanentLibrary.json in production/static builds
  }

  const deletedSet = await loadDeletedCharacterIds(serverDeletedIds);

  const items: ModularLibraryItem[] = [];
  for (const raw of rawItems) {
    const clean = sanitizeModularItem(raw);
    if (!clean) continue;
    if (
      clean.category === 'character' &&
      clean.id !== STANDARD_MAIN_PRESET_ID &&
      deletedSet.has(clean.id)
    ) {
      continue;
    }
    let allAssetsFetched = true;
    if (clean.assetUrlMap) {
      await Promise.all(
        Object.entries(clean.assetUrlMap).map(async ([assetId, info]) => {
          if (!info?.url || info.url.startsWith('blob:')) {
            allAssetsFetched = false;
            return;
          }
          const fileName = info.fileName || `${assetId}.bin`;
          const isGlbOrGltf =
            /\.(glb|gltf)$/i.test(fileName) || info.mimeType === 'model/gltf-binary';
          let buffer: ArrayBuffer | null = null;
          if (isGlbOrGltf) {
            const verified = await fetchVerifiedGlbBuffer(info.url, fileName);
            if (verified.ok) {
              buffer = verified.buffer;
            }
          } else {
            try {
              const assetRes = await fetch(info.url, { cache: 'no-cache' });
              if (assetRes.ok) {
                const ab = await assetRes.arrayBuffer();
                if (ab.byteLength > 0) buffer = ab;
              }
            } catch {
              buffer = null;
            }
          }
          if (buffer && buffer.byteLength > 0) {
            binaries.set(assetId, {
              assetId,
              fileName,
              mimeType: info.mimeType || 'application/octet-stream',
              buffer,
            });
          } else {
            allAssetsFetched = false;
          }
        })
      );
    } else if (clean.assetRefs && clean.assetRefs.length > 0 && clean.source !== 'builtin') {
      allAssetsFetched = false;
    }

    const verifiedPerm =
      Boolean(clean.isPermanentSource) &&
      clean.assetIntegrity?.verified !== false &&
      allAssetsFetched;
    items.push({
      ...clean,
      isPermanentSource: verifiedPerm,
      ...(clean.assetIntegrity
        ? {
            assetIntegrity: {
              ...clean.assetIntegrity,
              verified: verifiedPerm,
            },
          }
        : {}),
    });
  }

  return { items, binaries, serverResponding, deletedCharacterIds: Array.from(deletedSet) };
}

const uploadedModularBinaryShaCache = new Map<string, string>();

async function computeModularBufferSha(buffer: ArrayBuffer): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      const bytes = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
      }
      return hex;
    }
  } catch {
    // fallback below
  }
  const bytes = new Uint8Array(buffer);
  let h = 0x811c9dc5;
  const step = Math.max(1, Math.floor(bytes.length / 4096));
  for (let i = 0; i < bytes.length; i += step) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `fb-${bytes.length}-${h.toString(16)}`;
}

export async function saveModularItemToServerSource(
  item: ModularLibraryItem,
  binaries: ModularBinaryAsset[] = [],
  options?: { allowRecreate?: boolean }
): Promise<{
  ok: boolean;
  persistedToSource: boolean;
  isPermanentSource?: boolean;
  assetUrlMap?: Record<string, { url: string; fileName: string; mimeType: string }>;
  assetIntegrity?: { verified: boolean; missingFiles?: string[] };
  manifestUrl?: string;
  materialConfigUrl?: string;
  error?: string;
}> {
  const sendRequest = async (forceFullBinaries: boolean) => {
    const binHashes = await Promise.all(binaries.map((b) => computeModularBufferSha(b.buffer)));
    const encodedBins = binaries.map((bin, idx) => {
      const sha256 = binHashes[idx];
      const cacheKey = `${item.category}::${item.id}::${bin.assetId}`;
      const existingUrl = item.assetUrlMap?.[bin.assetId]?.url ?? null;
      const canSkipBase64 =
        !forceFullBinaries &&
        uploadedModularBinaryShaCache.get(cacheKey) === sha256 &&
        Boolean(existingUrl && existingUrl.startsWith('/assets/library/'));

      return {
        assetId: bin.assetId,
        fileName: bin.fileName,
        mimeType: bin.mimeType,
        sha256,
        ...(existingUrl ? { sourceAssetUrl: existingUrl } : {}),
        ...(canSkipBase64 ? {} : { dataBase64: arrayBufferToBase64(bin.buffer) }),
      };
    });

    const res = await fetch('/api/permanent-library/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        item,
        ...(options?.allowRecreate ? { allowRecreate: true } : {}),
        binaries: binaries.length > 0 ? encodedBins : undefined,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      persistedToSource?: boolean;
      needsBinaryReupload?: boolean;
      item?: {
        isPermanentSource?: boolean;
        assetUrlMap?: Record<string, { url: string; fileName: string; mimeType: string }>;
        assetIntegrity?: { verified: boolean; missingFiles?: string[] };
        manifestUrl?: string;
        materialConfigUrl?: string;
      };
      assetUrlMap?: Record<string, { url: string; fileName: string; mimeType: string }>;
      assetIntegrity?: { verified: boolean; missingFiles?: string[] };
      error?: string;
    };
    return { res, json, binHashes };
  };

  try {
    let attempt = await sendRequest(false);
    if (attempt.res.status === 422 && attempt.json.needsBinaryReupload) {
      for (const bin of binaries) {
        uploadedModularBinaryShaCache.delete(`${item.category}::${item.id}::${bin.assetId}`);
      }
      attempt = await sendRequest(true);
    }

    const { res, json, binHashes } = attempt;
    if (!res.ok) {
      return {
        ok: false,
        persistedToSource: false,
        isPermanentSource: false,
        error: json.error || `HTTP ${res.status}`,
      };
    }
    const persistedToSource = Boolean(json.persistedToSource);
    const resolvedUrlMap = json.item?.assetUrlMap ?? json.assetUrlMap;
    if (persistedToSource && resolvedUrlMap) {
      binaries.forEach((bin, idx) => {
        if (resolvedUrlMap[bin.assetId]?.url) {
          uploadedModularBinaryShaCache.set(
            `${item.category}::${item.id}::${bin.assetId}`,
            binHashes[idx]
          );
        }
      });
    }
    const resolvedIntegrity = json.item?.assetIntegrity ?? json.assetIntegrity;
    const isPermanentSource =
      persistedToSource &&
      Boolean(json.item?.isPermanentSource ?? true) &&
      resolvedIntegrity?.verified !== false;
    return {
      ok: Boolean(json.ok),
      persistedToSource,
      isPermanentSource,
      assetUrlMap: resolvedUrlMap,
      assetIntegrity: resolvedIntegrity,
      manifestUrl: json.item?.manifestUrl,
      materialConfigUrl: json.item?.materialConfigUrl,
      error: json.error,
    };
  } catch (err) {
    return {
      ok: false,
      persistedToSource: false,
      isPermanentSource: false,
      error: err instanceof Error ? err.message : 'Server source API tidak terjangkau.',
    };
  }
}

export async function deleteModularItemFromServerSource(
  category: ModularCategory,
  id: string
): Promise<{ ok: boolean; status?: number; persistedToSource?: boolean; error?: string }> {
  try {
    const res = await fetch(
      `/api/permanent-library/${encodeURIComponent(category)}/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      persistedToSource?: boolean;
      error?: string;
    };
    if (res.ok || res.status === 404 || res.status === 410) {
      return {
        ok: true,
        status: res.status,
        persistedToSource: Boolean(json.persistedToSource),
      };
    }
    return {
      ok: false,
      status: res.status,
      error: json.error || `HTTP ${res.status}`,
    };
  } catch {
    return { ok: false };
  }
}

// -----------------------------------------------------------------------------
// Unified Multi-Tier Persistence API (IndexedDB + LocalStorage + Project Source)
// -----------------------------------------------------------------------------
export interface PersistModularOptions {
  persistToSource?: boolean;
  allowRecreate?: boolean;
}

export async function saveModularLibraryItemUnified(
  item: ModularLibraryItem,
  binaries: ModularBinaryAsset[] = [],
  options: PersistModularOptions = {}
): Promise<{ item: ModularLibraryItem; persistedToSource: boolean; sourceError?: string }> {
  const normalizedId = makeSafeModularId(item.category, item.id);
  if (
    item.category === 'character' &&
    normalizedId !== STANDARD_MAIN_PRESET_ID &&
    !options.allowRecreate &&
    getDeletedCharacterIdsSync().has(normalizedId)
  ) {
    return { item: { ...item, id: normalizedId }, persistedToSource: false };
  }
  const now = Date.now();
  const normalizedBins: ModularBinaryAsset[] = [];
  for (const b of binaries) {
    if (!b.buffer || b.buffer.byteLength === 0) continue;
    const isGlbOrGltf =
      /\.(glb|gltf)$/i.test(b.fileName) || b.mimeType === 'model/gltf-binary';
    if (isGlbOrGltf && !isValidGltfOrGlbBuffer(b.buffer, b.fileName)) {
      throw new Error(`File aset "${b.fileName}" bukan file glTF/GLB yang valid.`);
    }
    normalizedBins.push({
      ...b,
      assetId: makeSafeModularId('asset', b.assetId),
    });
  }

  let normalizedItem: ModularLibraryItem = {
    ...item,
    id: normalizedId,
    updatedAt: Math.max(now, item.updatedAt || 0),
    isPermanentSource: false,
    assetRefs:
      normalizedBins.length > 0
        ? Array.from(
            new Set([
              ...(item.assetRefs ?? []),
              ...normalizedBins.map((b) => b.assetId),
            ])
          )
        : item.assetRefs,
  };

  // 1. Commit binaries & initial metadata to IndexedDB + localStorage fallback
  for (const bin of normalizedBins) {
    await putModularBinaryToIdb(bin);
  }
  await putModularItemToIdb(normalizedItem, { allowRecreate: options.allowRecreate });

  // 2. Persist physically to project files first so server verification sets truthful isPermanentSource
  let persistedToSource = false;
  let sourceError: string | undefined;
  if (options.persistToSource !== false) {
    const srvRes = await saveModularItemToServerSource(normalizedItem, normalizedBins, {
      allowRecreate: options.allowRecreate,
    });
    persistedToSource = srvRes.persistedToSource;
    if (!srvRes.ok && srvRes.error) {
      sourceError = srvRes.error;
    }
    if (srvRes.ok) {
      normalizedItem = {
        ...normalizedItem,
        isPermanentSource: Boolean(srvRes.isPermanentSource && srvRes.persistedToSource),
        ...(srvRes.assetUrlMap ? { assetUrlMap: srvRes.assetUrlMap } : {}),
        ...(srvRes.assetIntegrity ? { assetIntegrity: srvRes.assetIntegrity } : {}),
        ...(srvRes.manifestUrl ? { manifestUrl: srvRes.manifestUrl } : {}),
        ...(srvRes.materialConfigUrl ? { materialConfigUrl: srvRes.materialConfigUrl } : {}),
      };
      await putModularItemToIdb(normalizedItem, { allowRecreate: options.allowRecreate });
    }
  }

  const firstAssetUrl =
    normalizedItem.assetRefs?.[0] &&
    normalizedItem.assetUrlMap?.[normalizedItem.assetRefs[0]]?.url &&
    !normalizedItem.assetUrlMap[normalizedItem.assetRefs[0]].url.startsWith('blob:')
      ? normalizedItem.assetUrlMap[normalizedItem.assetRefs[0]].url
      : undefined;

  // 3. Mirror GLB hair or GLB accessory to dedicated stores for direct engine access
  if (normalizedItem.category === 'hair' && normalizedBins.length > 0) {
    const primaryBin = normalizedBins[0];
    const extCfg = sanitizeExternalHairConfig({
      ...DEFAULT_EXTERNAL_HAIR_CONFIG,
      ...(normalizedItem.payload.externalConfig as Record<string, unknown> | undefined),
      enabled: true,
      activeId: normalizedItem.id,
      fileName: primaryBin.fileName,
    });
    const hairRec: StoredGlbHairRecord = {
      id: normalizedItem.id,
      name: normalizedItem.name,
      fileName: primaryBin.fileName,
      mimeType: primaryBin.mimeType,
      buffer: primaryBin.buffer.slice(0),
      config: extCfg,
      thumbnail: normalizedItem.thumbnail || '',
      createdAt: normalizedItem.createdAt,
      updatedAt: normalizedItem.updatedAt,
      isPermanentSource: Boolean(normalizedItem.isPermanentSource),
      ...(firstAssetUrl ? { assetUrl: firstAssetUrl } : {}),
    };
    await saveStoredGlbHair(hairRec);
  } else if (
    normalizedItem.category === 'accessory' &&
    normalizedBins.length > 0 &&
    normalizedItem.payload.externalAccessoryConfig
  ) {
    const primaryBin = normalizedBins[0];
    const extAccCfg = sanitizeExternalAccessoryConfig({
      ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
      ...(normalizedItem.payload.externalAccessoryConfig as Record<string, unknown> | undefined),
      enabled: true,
      activeId: normalizedItem.id,
      fileName: primaryBin.fileName,
    });
    const accRec: StoredGlbAccessoryRecord = {
      id: normalizedItem.id,
      name: normalizedItem.name,
      fileName: primaryBin.fileName,
      mimeType: primaryBin.mimeType,
      buffer: primaryBin.buffer.slice(0),
      config: extAccCfg,
      thumbnail: normalizedItem.thumbnail || '',
      createdAt: normalizedItem.createdAt,
      updatedAt: normalizedItem.updatedAt,
      isPermanentSource: Boolean(normalizedItem.isPermanentSource),
      ...(firstAssetUrl ? { assetUrl: firstAssetUrl } : {}),
    };
    await saveStoredGlbAccessory(accRec);
  }

  return { item: normalizedItem, persistedToSource, ...(sourceError ? { sourceError } : {}) };
}

export async function toggleModularItemLockUnified(
  item: ModularLibraryItem,
  nextLocked: boolean
): Promise<ModularLibraryItem> {
  const updated: ModularLibraryItem = {
    ...item,
    locked: nextLocked,
    updatedAt: Date.now(),
  };
  await putModularItemToIdb(updated);
  await saveModularItemToServerSource(updated, []);
  return updated;
}

export async function deleteModularLibraryItemUnified(
  item: ModularLibraryItem,
  options?: { skipServerDelete?: boolean }
): Promise<void> {
  if (item.locked) {
    throw new Error('Item ini terkunci. Buka kunci terlebih dahulu sebelum menghapus.');
  }
  if (!options?.skipServerDelete) {
    const srvRes = await deleteModularItemFromServerSource(item.category, item.id);
    if (!srvRes.ok && (srvRes.status === 403 || srvRes.status === 409)) {
      throw new Error(srvRes.error || 'Item tidak dapat dihapus saat ini.');
    }
  }
  await deleteModularItemFromIdb(item.id);
  for (const key of Array.from(uploadedModularBinaryShaCache.keys())) {
    if (key.startsWith(`${item.category}::${item.id}::`)) {
      uploadedModularBinaryShaCache.delete(key);
    }
  }
  if (item.category === 'character' && item.id !== STANDARD_MAIN_PRESET_ID) {
    await recordDeletedCharacterId(item.id);
  }
  // Only delete IDB binary refs that are no longer referenced by any remaining modular library item
  const remainingItems = await listModularLibraryFromIdb().catch(() => []);
  const stillReferenced = new Set<string>();
  for (const rem of remainingItems) {
    for (const ref of rem.assetRefs ?? []) stillReferenced.add(ref);
  }
  for (const assetId of item.assetRefs ?? []) {
    if (stillReferenced.has(assetId)) continue;
    if (item.category === 'character' && !assetId.startsWith(`${item.id}_`)) continue;
    await deleteModularBinaryFromIdb(assetId);
  }
}

export async function hydrateAllModularLibraries(): Promise<{
  items: ModularLibraryItem[];
  binaries: Map<string, ModularBinaryAsset>;
  deletedCharacterIds: string[];
}> {
  const [sourceData, idbItems, idbBins] = await Promise.all([
    loadPermanentSourceLibrary(),
    listModularLibraryFromIdb(),
    listAllModularBinariesFromIdb(),
  ]);

  const deletedSet = await loadDeletedCharacterIds(sourceData.deletedCharacterIds);
  const itemMap = new Map<string, ModularLibraryItem>();
  const sourceByKey = new Map<string, ModularLibraryItem>();
  const binMap = new Map<string, ModularBinaryAsset>(idbBins);

  for (const [k, v] of sourceData.binaries.entries()) {
    binMap.set(k, v);
  }

  for (const srcItem of sourceData.items) {
    if (
      srcItem.category === 'character' &&
      srcItem.id !== STANDARD_MAIN_PRESET_ID &&
      deletedSet.has(srcItem.id)
    ) {
      continue;
    }
    const key = `${srcItem.category}::${srcItem.id}`;
    sourceByKey.set(key, srcItem);
    itemMap.set(key, srcItem);
  }

  const staleDeletedIds: string[] = [];
  for (const idbItem of idbItems) {
    if (
      idbItem.category === 'character' &&
      idbItem.id !== STANDARD_MAIN_PRESET_ID &&
      deletedSet.has(idbItem.id)
    ) {
      staleDeletedIds.push(idbItem.id);
      continue;
    }
    const key = `${idbItem.category}::${idbItem.id}`;
    const srcCounterpart = sourceByKey.get(key);
    if (!srcCounterpart || idbItem.updatedAt > srcCounterpart.updatedAt) {
      // Server disk verification ALWAYS overrides stale client-side isPermanentSource: true
      const truthfulPerm = srcCounterpart
        ? Boolean(srcCounterpart.isPermanentSource && idbItem.isPermanentSource)
        : Boolean(idbItem.isPermanentSource && !sourceData.serverResponding);
      itemMap.set(key, {
        ...idbItem,
        isPermanentSource: truthfulPerm,
        ...(srcCounterpart?.assetUrlMap && !idbItem.assetUrlMap
          ? { assetUrlMap: srcCounterpart.assetUrlMap }
          : {}),
        ...(srcCounterpart?.assetIntegrity ? { assetIntegrity: srcCounterpart.assetIntegrity } : {}),
      });
    }
  }
  if (staleDeletedIds.length > 0) {
    await Promise.all(staleDeletedIds.map((id) => deleteModularItemFromIdb(id).catch(() => {})));
  }

  // Verify binary presence for GLB-backed items & mirror to dedicated stores
  for (const [key, item] of itemMap.entries()) {
    const hasRefs = Boolean(item.assetRefs && item.assetRefs.length > 0);
    const firstBin = hasRefs ? binMap.get(item.assetRefs![0]) : undefined;
    const firstAssetUrl =
      hasRefs &&
      item.assetUrlMap?.[item.assetRefs![0]]?.url &&
      !item.assetUrlMap[item.assetRefs![0]].url.startsWith('blob:')
        ? item.assetUrlMap[item.assetRefs![0]].url
        : undefined;

    if (hasRefs && (!firstBin || !isValidGltfOrGlbBuffer(firstBin.buffer, firstBin.fileName))) {
      itemMap.set(key, {
        ...item,
        isPermanentSource: false,
        assetIntegrity: { verified: false, missingFiles: ['asset binary'] },
      });
      continue;
    }

    if (item.category === 'hair' && firstBin) {
      await saveStoredGlbHair({
        id: item.id,
        name: item.name,
        fileName: firstBin.fileName,
        mimeType: firstBin.mimeType,
        buffer: firstBin.buffer.slice(0),
        config: sanitizeExternalHairConfig({
          ...DEFAULT_EXTERNAL_HAIR_CONFIG,
          ...(item.payload.externalConfig as Record<string, unknown> | undefined),
          enabled: true,
          activeId: item.id,
          fileName: firstBin.fileName,
        }),
        thumbnail: item.thumbnail || '',
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        isPermanentSource: Boolean(item.isPermanentSource),
        ...(firstAssetUrl ? { assetUrl: firstAssetUrl } : {}),
      });
    } else if (
      item.category === 'accessory' &&
      firstBin &&
      item.payload.externalAccessoryConfig
    ) {
      await saveStoredGlbAccessory({
        id: item.id,
        name: item.name,
        fileName: firstBin.fileName,
        mimeType: firstBin.mimeType,
        buffer: firstBin.buffer.slice(0),
        config: sanitizeExternalAccessoryConfig({
          ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
          ...(item.payload.externalAccessoryConfig as Record<string, unknown> | undefined),
          enabled: true,
          activeId: item.id,
          fileName: firstBin.fileName,
        }),
        thumbnail: item.thumbnail || '',
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        isPermanentSource: Boolean(item.isPermanentSource),
        ...(firstAssetUrl ? { assetUrl: firstAssetUrl } : {}),
      });
    }
  }

  return {
    items: Array.from(itemMap.values()).sort((a, b) => a.createdAt - b.createdAt),
    binaries: binMap,
    deletedCharacterIds: Array.from(deletedSet),
  };
}
