/**
 * Pure stability & GPU memory helper utilities used by the 3D viewports,
 * character rig, and offscreen thumbnail renderer.
 */

export function shouldResizeViewport(
  prevW: number,
  prevH: number,
  nextW: number,
  nextH: number,
  minDeltaPx = 2
): boolean {
  if (
    !Number.isFinite(nextW) ||
    !Number.isFinite(nextH) ||
    nextW <= 0 ||
    nextH <= 0
  ) {
    return false;
  }
  if (
    !Number.isFinite(prevW) ||
    !Number.isFinite(prevH) ||
    prevW <= 0 ||
    prevH <= 0
  ) {
    return true;
  }
  return (
    Math.abs(nextW - prevW) >= minDeltaPx ||
    Math.abs(nextH - prevH) >= minDeltaPx
  );
}

export function getLruMap<K, V>(map: Map<K, V>, key: K): V | undefined {
  if (!map.has(key)) return undefined;
  const value = map.get(key) as V;
  // Refresh insertion order to mark as most-recently-used
  map.delete(key);
  map.set(key, value);
  return value;
}

export function setLruMap<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  maxSize: number,
  options?: {
    onEvict?: (evictedKey: K, evictedValue: V) => void;
    isProtected?: (candidateKey: K) => boolean;
  }
): K[] {
  const evicted: K[] = [];
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);

  const safeMax = Math.max(1, Math.floor(maxSize));
  if (map.size <= safeMax) return evicted;

  const isProtected = options?.isProtected;
  const onEvict = options?.onEvict;

  for (const [candidateKey, candidateValue] of Array.from(map.entries())) {
    if (map.size <= safeMax) break;
    if (candidateKey === key) continue;
    if (isProtected && isProtected(candidateKey)) continue;
    map.delete(candidateKey);
    evicted.push(candidateKey);
    try {
      onEvict?.(candidateKey, candidateValue);
    } catch {
      // Never let disposal failure break cache bookkeeping
    }
  }

  return evicted;
}

export function drainCancelledJobs<T extends { listeners: ReadonlyArray<unknown> }>(
  queue: T[],
  onDrop?: (job: T) => void
): T | undefined {
  while (queue.length > 0) {
    const job = queue.shift()!;
    if (job.listeners.length > 0) {
      return job;
    }
    onDrop?.(job);
  }
  return undefined;
}
