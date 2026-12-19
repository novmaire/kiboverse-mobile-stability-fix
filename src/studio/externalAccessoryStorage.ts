import {
  type ExternalAccessoryConfig,
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
  sanitizeExternalAccessoryConfig,
} from './gltfAccessoryLoader';
import {
  GLB_ACCESSORY_STORE_NAME,
  getCachedHairDbSync,
  getSharedHairDb,
  resetSharedHairDbCache,
} from './externalHairStorage';
import { arrayBufferToBase64, isValidGltfOrGlbBuffer } from './gltfAssetUtils';

export interface StoredGlbAccessoryRecord {
  id: string;
  name: string;
  fileName: string;
  mimeType: string;
  buffer: ArrayBuffer;
  config: ExternalAccessoryConfig;
  thumbnail: string;
  createdAt: number;
  updatedAt: number;
  isPermanentSource?: boolean;
  assetUrl?: string;
}

const ACC_LOCAL_FALLBACK_KEY = 'lumi_studio_glb_accessories_fallback_v1';
const MAX_LOCAL_FALLBACK_CHARS = 1_800_000;

interface SerializedAccFallback {
  id: string;
  name: string;
  fileName: string;
  mimeType: string;
  bufferB64: string;
  config: ExternalAccessoryConfig;
  thumbnail: string;
  createdAt: number;
  updatedAt: number;
  isPermanentSource?: boolean;
  assetUrl?: string;
}

export function cleanAccessoryDisplayName(fileName: string): string {
  const base = fileName.replace(/\.(glb|gltf)$/i, '').replace(/[_-]+/g, ' ').trim();
  return base || 'Aksesori Impor';
}

function normalizeBuffer(raw: unknown): ArrayBuffer | null {
  if (raw instanceof ArrayBuffer) return raw;
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength).slice().buffer;
  }
  return null;
}

function base64ToBuffer(b64: string): ArrayBuffer | null {
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  } catch {
    return null;
  }
}

function readLocalFallback(): StoredGlbAccessoryRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(ACC_LOCAL_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: StoredGlbAccessoryRecord[] = [];
    for (const item of parsed as SerializedAccFallback[]) {
      if (!item || typeof item.id !== 'string' || typeof item.bufferB64 !== 'string') continue;
      const buf = base64ToBuffer(item.bufferB64);
      if (!buf || !isValidGltfOrGlbBuffer(buf, item.fileName)) continue;
      out.push({
        id: item.id,
        name: String(item.name || cleanAccessoryDisplayName(item.fileName || '')),
        fileName: String(item.fileName || 'accessory.glb'),
        mimeType: String(item.mimeType || 'model/gltf-binary'),
        buffer: buf,
        config: sanitizeExternalAccessoryConfig({
          ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
          ...item.config,
          activeId: item.id,
          fileName: item.fileName,
        }),
        thumbnail: typeof item.thumbnail === 'string' ? item.thumbnail : '',
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : 0,
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : 0,
        isPermanentSource: Boolean(item.isPermanentSource),
        ...(typeof item.assetUrl === 'string' && !item.assetUrl.startsWith('blob:')
          ? { assetUrl: item.assetUrl }
          : {}),
      });
    }
    out.sort((a, b) => a.createdAt - b.createdAt);
    return out;
  } catch {
    return [];
  }
}

function writeLocalFallback(records: StoredGlbAccessoryRecord[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (records.length === 0) {
      window.localStorage.removeItem(ACC_LOCAL_FALLBACK_KEY);
      return;
    }
    const serialized: SerializedAccFallback[] = [];
    let approxChars = 2;
    const byRecency = [...records].sort((a, b) => b.updatedAt - a.updatedAt);
    for (const r of byRecency) {
      if (!r.buffer || !isValidGltfOrGlbBuffer(r.buffer, r.fileName)) continue;
      const estLen = Math.ceil((r.buffer.byteLength * 4) / 3) + 4;
      if (approxChars + estLen + r.thumbnail.length + 512 > MAX_LOCAL_FALLBACK_CHARS) continue;
      const entry: SerializedAccFallback = {
        id: r.id,
        name: r.name,
        fileName: r.fileName,
        mimeType: r.mimeType,
        bufferB64: arrayBufferToBase64(r.buffer),
        config: sanitizeExternalAccessoryConfig(r.config),
        thumbnail: r.thumbnail,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        isPermanentSource: Boolean(r.isPermanentSource),
        ...(r.assetUrl && !r.assetUrl.startsWith('blob:') ? { assetUrl: r.assetUrl } : {}),
      };
      const len = JSON.stringify(entry).length + 1;
      if (approxChars + len > MAX_LOCAL_FALLBACK_CHARS) continue;
      serialized.push(entry);
      approxChars += len;
    }
    serialized.sort((a, b) => a.createdAt - b.createdAt);
    if (serialized.length > 0) {
      window.localStorage.setItem(ACC_LOCAL_FALLBACK_KEY, JSON.stringify(serialized));
    } else {
      window.localStorage.removeItem(ACC_LOCAL_FALLBACK_KEY);
    }
  } catch {
    // ignore quota errors
  }
}

function readAllFromDb(db: IDBDatabase): Promise<StoredGlbAccessoryRecord[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(GLB_ACCESSORY_STORE_NAME, 'readonly');
    const req = tx.objectStore(GLB_ACCESSORY_STORE_NAME).getAll();
    req.onsuccess = () => {
      const rows = Array.isArray(req.result) ? (req.result as StoredGlbAccessoryRecord[]) : [];
      const out: StoredGlbAccessoryRecord[] = [];
      for (const r of rows) {
        if (!r || typeof r.id !== 'string') continue;
        const buf = normalizeBuffer(r.buffer);
        if (!buf || !isValidGltfOrGlbBuffer(buf, r.fileName)) continue;
        out.push({
          ...r,
          buffer: buf,
          config: sanitizeExternalAccessoryConfig({
            ...DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
            ...r.config,
            activeId: r.id,
            fileName: r.fileName,
          }),
        });
      }
      out.sort((a, b) => a.createdAt - b.createdAt);
      resolve(out);
    };
    req.onerror = () => reject(req.error ?? new Error('Gagal membaca daftar aksesori GLB.'));
    tx.onabort = () => reject(tx.error ?? new Error('Pembacaan aksesori GLB dibatalkan.'));
  });
}

function putOnDb(db: IDBDatabase, record: StoredGlbAccessoryRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(GLB_ACCESSORY_STORE_NAME, 'readwrite');
    tx.objectStore(GLB_ACCESSORY_STORE_NAME).put({
      ...record,
      config: sanitizeExternalAccessoryConfig(record.config),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan aksesori GLB ke IndexedDB.'));
    tx.onabort = () => reject(tx.error ?? new Error('Penyimpanan aksesori GLB dibatalkan.'));
  });
}

function deleteOnDb(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(GLB_ACCESSORY_STORE_NAME, 'readwrite');
    tx.objectStore(GLB_ACCESSORY_STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menghapus aksesori GLB.'));
    tx.onabort = () => reject(tx.error ?? new Error('Penghapusan aksesori GLB dibatalkan.'));
  });
}

export async function listStoredGlbAccessories(): Promise<StoredGlbAccessoryRecord[]> {
  const localFallback = readLocalFallback();
  try {
    let db = await getSharedHairDb();
    let rows: StoredGlbAccessoryRecord[];
    try {
      rows = await readAllFromDb(db);
    } catch {
      resetSharedHairDbCache();
      db = await getSharedHairDb();
      rows = await readAllFromDb(db);
    }
    if (rows.length === 0 && localFallback.length > 0) {
      for (const rec of localFallback) {
        await putOnDb(db, rec).catch(() => {});
      }
      return localFallback;
    }
    const byId = new Map<string, StoredGlbAccessoryRecord>();
    for (const r of rows) byId.set(r.id, r);
    for (const f of localFallback) {
      const existing = byId.get(f.id);
      if (!existing || f.updatedAt > existing.updatedAt) {
        byId.set(f.id, f);
        await putOnDb(db, f).catch(() => {});
      }
    }
    const merged = Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt);
    writeLocalFallback(merged);
    return merged;
  } catch {
    return localFallback;
  }
}

export async function saveStoredGlbAccessory(record: StoredGlbAccessoryRecord): Promise<void> {
  const payload: StoredGlbAccessoryRecord = {
    ...record,
    config: sanitizeExternalAccessoryConfig(record.config),
  };
  const current = readLocalFallback().filter((r) => r.id !== payload.id);
  current.push(payload);
  writeLocalFallback(current);

  try {
    const db = await getSharedHairDb();
    await putOnDb(db, payload);
  } catch {
    resetSharedHairDbCache();
    const db = await getSharedHairDb();
    await putOnDb(db, payload);
  }
}

export function flushStoredGlbAccessorySync(record: StoredGlbAccessoryRecord): Promise<void> {
  const payload: StoredGlbAccessoryRecord = {
    ...record,
    config: sanitizeExternalAccessoryConfig(record.config),
  };
  const db = getCachedHairDbSync();
  if (db) {
    try {
      return putOnDb(db, payload).catch(() => saveStoredGlbAccessory(payload));
    } catch {
      resetSharedHairDbCache();
    }
  }
  return saveStoredGlbAccessory(payload);
}

export async function deleteStoredGlbAccessory(id: string): Promise<void> {
  const current = readLocalFallback().filter((r) => r.id !== id);
  writeLocalFallback(current);
  try {
    const db = await getSharedHairDb();
    await deleteOnDb(db, id);
  } catch {
    resetSharedHairDbCache();
    const db = await getSharedHairDb();
    await deleteOnDb(db, id);
  }
}
