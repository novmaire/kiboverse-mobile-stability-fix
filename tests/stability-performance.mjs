import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  drainCancelledJobs,
  getLruMap,
  setLruMap,
  shouldResizeViewport,
} from '../src/studio/stabilityHelpers.ts';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

test('shouldResizeViewport skips 0px/1px jitter and invalid dims (iOS URL-bar protection)', () => {
  assert.equal(shouldResizeViewport(390, 420, 390, 420, 2), false);
  assert.equal(shouldResizeViewport(390, 420, 390, 421, 2), false);
  assert.equal(shouldResizeViewport(390, 420, 391, 419, 2), false);
  assert.equal(shouldResizeViewport(390, 420, 390, 422, 2), true);
  assert.equal(shouldResizeViewport(390, 420, 844, 390, 2), true);
  assert.equal(shouldResizeViewport(0, 0, 390, 420, 2), true);
  assert.equal(shouldResizeViewport(390, 420, 0, 420, 2), false);
  assert.equal(shouldResizeViewport(390, 420, Number.NaN, 420, 2), false);
});

test('LRU cache bounds GPU texture sets across 20 outfits and disposes evicted textures', () => {
  const map = new Map();
  const disposed = [];
  for (let i = 1; i <= 20; i += 1) {
    const id = `outfit_${i}`;
    setLruMap(map, id, { id }, 4, {
      onEvict: (k) => disposed.push(k),
    });
  }
  assert.equal(map.size, 4);
  assert.deepEqual(Array.from(map.keys()), ['outfit_17', 'outfit_18', 'outfit_19', 'outfit_20']);
  assert.equal(disposed.length, 16);
  assert.equal(disposed[0], 'outfit_1');
  assert.equal(disposed[15], 'outfit_16');
});

test('LRU cache refreshes recency on read and protects active/mounted outfits from eviction', () => {
  const map = new Map();
  const disposed = [];
  setLruMap(map, 'active_base', { id: 'active_base' }, 2, { onEvict: (k) => disposed.push(k) });
  setLruMap(map, 'slot_a', { id: 'slot_a' }, 2, { onEvict: (k) => disposed.push(k) });
  assert.ok(getLruMap(map, 'active_base'));

  for (let i = 1; i <= 5; i += 1) {
    setLruMap(map, `browse_${i}`, { id: `browse_${i}` }, 2, {
      isProtected: (k) => k === 'active_base',
      onEvict: (k) => disposed.push(k),
    });
  }
  assert.equal(map.has('active_base'), true);
  assert.equal(map.has('browse_5'), true);
  assert.equal(map.size, 2);
  assert.equal(disposed.includes('active_base'), false);
  assert.equal(disposed.includes('slot_a'), true);
});

test('drainCancelledJobs skips scrolled-out thumbnail jobs with zero listeners', () => {
  const dropped = [];
  const queue = [
    { key: 'a', listeners: [] },
    { key: 'b', listeners: [] },
    { key: 'c', listeners: [() => {}] },
    { key: 'd', listeners: [] },
  ];
  const next = drainCancelledJobs(queue, (j) => dropped.push(j.key));
  assert.equal(next?.key, 'c');
  assert.deepEqual(dropped, ['a', 'b']);
  assert.equal(drainCancelledJobs(queue, (j) => dropped.push(j.key)), undefined);
  assert.deepEqual(dropped, ['a', 'b', 'd']);
});

test('Simulated 20-minute browsing loop keeps LRU memory bounded with zero leak growth', () => {
  const texMap = new Map();
  const urlMap = new Map();
  let texAlloc = 0;
  let texDisposed = 0;
  const outfits = Array.from({ length: 21 }, (_, i) => `outfit_${i}`);
  const activeSet = new Set(['outfit_0', 'outfit_3']);

  for (let step = 0; step < 1200; step += 1) {
    const id = outfits[step % outfits.length];
    if (!getLruMap(texMap, id)) {
      texAlloc += 1;
      setLruMap(texMap, id, { id }, 4, {
        isProtected: (k) => activeSet.has(k),
        onEvict: () => {
          texDisposed += 1;
        },
      });
    }
    setLruMap(urlMap, `thumb_${step % 96}`, `data:image/png;base64,${step}`, 160);
  }

  assert.equal(texMap.size, 4);
  assert.equal(texAlloc - texDisposed, texMap.size);
  assert.ok(urlMap.size <= 160);
  assert.equal(texMap.has('outfit_0'), true);
  assert.equal(texMap.has('outfit_3'), true);
});

test('Static audit: App.tsx, LumiViewport, ProductionSceneViewport, thumbnailRenderer, ClothingLibraryV2Panel', () => {
  const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
  const vpSrc = fs.readFileSync('src/studio/LumiViewport.tsx', 'utf8');
  const prodVpSrc = fs.readFileSync('src/components/ProductionSceneViewport.tsx', 'utf8');
  const thumbSrc = fs.readFileSync('src/studio/thumbnailRenderer.ts', 'utf8');
  const panelSrc = fs.readFileSync('src/components/ClothingLibraryV2Panel.tsx', 'utf8');
  const lumiSrc = fs.readFileSync('src/studio/lumi.ts', 'utf8');

  // No dvh viewport height jitter left on main stage
  assert.equal(appSrc.includes('h-[56dvh]'), false);
  assert.equal(appSrc.includes('min-h-dvh'), false);
  assert.equal(appSrc.includes('h-[56svh]'), true);
  assert.equal(appSrc.includes('min-h-svh'), true);

  // GLB autosave fingerprint guards + debounced P2.2.0 writes
  assert.equal(appSrc.includes('lastSavedHairGlbFpRef'), true);
  assert.equal(appSrc.includes('lastSavedAccGlbFpRef'), true);
  assert.equal(appSrc.includes('p220CompJsonRef'), true);
  assert.equal(appSrc.includes('disposeThumbnailRenderer'), true);

  // Main viewport memoized, resize guarded, visibility + contextlost handled
  assert.equal(vpSrc.includes('memo(forwardRef'), true);
  assert.equal(vpSrc.includes('shouldResizeViewport'), true);
  assert.equal(vpSrc.includes('visibilitychange'), true);
  assert.equal(vpSrc.includes('contextLost'), true);

  // Production viewport resize guarded + contextlost handled
  assert.equal(prodVpSrc.includes('shouldResizeViewport'), true);
  assert.equal(prodVpSrc.includes('contextLost'), true);

  // Thumbnail renderer LRU limits, cancelled job skipping, scroll pause, context handling
  assert.equal(thumbSrc.includes('preserveDrawingBuffer: false'), true);
  assert.equal(thumbSrc.includes('MAX_THUMB_TEX_CACHE = 2'), true);
  assert.equal(thumbSrc.includes('MAX_THUMB_URL_CACHE = 160'), true);
  assert.equal(thumbSrc.includes('drainCancelledJobs'), true);
  assert.equal(thumbSrc.includes('webglcontextlost'), true);
  assert.equal(thumbSrc.includes('setThumbnailQueuePaused'), true);

  // Clothing library scroll pause + overscroll isolation + async image decode
  assert.equal(panelSrc.includes('setThumbnailQueuePaused'), true);
  assert.equal(panelSrc.includes('overscroll-contain'), true);
  assert.equal(panelSrc.includes('decoding="async"'), true);

  // Lumi rig bounded proceduralTexCache with protected active/mounted IDs
  assert.equal(lumiSrc.includes('MAX_PROCEDURAL_TEX_CACHE = 4'), true);
  assert.equal(lumiSrc.includes('mountedSlotOriginIds'), true);
});

console.log(`\nALL ${passed} STABILITY & PERFORMANCE CHECKS PASSED`);
