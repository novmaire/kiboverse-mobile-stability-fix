import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_BODY_TYPES,
  BUILTIN_ACCESSORY_METADATA,
  BUILTIN_FULL_OUTFIT_METADATA,
  BUILTIN_MIX_MATCH_COMPONENTS,
  BUILTIN_SOCK_METADATA,
  CLOTHING_LIBRARY_CATEGORIES,
  DEFAULT_SMART_FIT_V2,
  FULL_SLOT_LIST,
  applyAssetToComposition,
  buildUnifiedClothingCatalog,
  computeBodyAdaptiveSmartFitV2,
  createEmptyComposition,
  filterClothingCatalog,
  generateSmartMixMatchOutfit,
  getAssetsForSlot,
  isAssetCompatibleWithBodyType,
  isMaterialOverrideModified,
  makeSmartFitV2Key,
  removeSlotFromComposition,
  resolveClothingByRoleAndContext,
  resolveLayeredSlots,
  resolveSmartFitV2ForBodyType,
  sanitizeComposition,
  sanitizeMaterialOverride,
  setBarefootInComposition,
  shouldAutoFitAssetForBodyType,
  smartFitV2ToLegacyOutfitFitting,
  toggleSlotLockInComposition,
} from '../src/studio/clothingCatalog.ts';
import {
  exportClothingPackageV2Zip,
  importClothingPackageV2Zip,
} from '../src/studio/modularZipBundle.ts';
import { parseZipArchive } from '../src/studio/characterProfileBundle.ts';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

console.log('Running KIBOVERSE P2.2.0 Clothing & Accessories Library tests...\n');

// 1. All 10 required categories & catalog.json on disk
await test('All 10 required categories defined', () => {
  const expected = [
    'full_outfit',
    'tops',
    'bottoms',
    'outerwear',
    'dresses',
    'uniforms',
    'homewear',
    'footwear',
    'accessories',
    'saved_outfits',
  ];
  assert.deepEqual(
    CLOTHING_LIBRARY_CATEGORIES.map((c) => c.id),
    expected
  );
});

await test('Physical catalog.json exists and matches builtin counts', () => {
  const catalogPath = path.resolve(process.cwd(), 'public/assets/catalog/clothing/catalog.json');
  assert.ok(fs.existsSync(catalogPath), 'public/assets/catalog/clothing/catalog.json must exist');
  const parsed = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.version, '2.2.0');
  assert.equal(parsed.categories.length, 10);
  assert.equal(parsed.builtinFullOutfits.length, BUILTIN_FULL_OUTFIT_METADATA.length);
  assert.equal(parsed.builtinMixMatchComponents.length, BUILTIN_MIX_MATCH_COMPONENTS.length);
  assert.equal(parsed.builtinAccessories.length, BUILTIN_ACCESSORY_METADATA.length);
});

// 2. Unified catalog deduplication
await test('buildUnifiedClothingCatalog deduplicates builtin wrappers and keeps unique IDs', () => {
  const catalog = buildUnifiedClothingCatalog([
    {
      id: 'builtin_clothing_lumi_pastel_default',
      category: 'clothing',
      name: 'Duplicate Wrapper',
      source: 'builtin',
      locked: true,
      createdAt: 1,
      updatedAt: 1,
      assetRefs: [],
      payload: {},
    },
    {
      id: 'user_saved_preset_01',
      category: 'clothing',
      name: 'Saved Preset Demo',
      source: 'user',
      locked: false,
      createdAt: 2,
      updatedAt: 2,
      assetRefs: [],
      payload: {
        isSavedOutfitPreset: true,
        savedComposition: {
          mode: 'mix_match',
          baseOutfitId: 'black_ny_layered_streetwear',
          slots: { top: 'part_top_vintage_plaid_streetwear', bottom: 'part_bottom_black_flame_hoodie' },
        },
      },
    },
  ]);

  const ids = catalog.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, 'Catalog IDs must be unique');
  assert.ok(!ids.includes('builtin_clothing_lumi_pastel_default'), 'Duplicate builtin wrapper skipped');
  const saved = catalog.find((c) => c.id === 'user_saved_preset_01');
  assert.ok(saved, 'Saved outfit preset merged');
  assert.equal(saved.category, 'saved_outfits');
  assert.equal(saved.source, 'saved_preset');
});

// 3. 9 body types compatibility & guards
await test('All 9 body types supported and incompatible outfits rejected', () => {
  assert.equal(ALL_BODY_TYPES.length, 9);
  const catalog = buildUnifiedClothingCatalog([]);
  const lumi = catalog.find((c) => c.id === 'lumi_pastel_default');
  assert.ok(lumi);
  assert.equal(isAssetCompatibleWithBodyType(lumi, 'female_standard'), true);
  assert.equal(isAssetCompatibleWithBodyType(lumi, 'male_adult'), false);

  const comp = createEmptyComposition('black_ny_layered_streetwear');
  const blocked = applyAssetToComposition(comp, lumi, 'male_adult');
  assert.equal(blocked.ok, false);
  assert.ok(blocked.error && blocked.error.length > 0);
});

// 4. Full Outfit Mode + Mix & Match slot swapping & layering
await test('Mix & Match swaps top independently, layers outerwear, removes slot cleanly, prevents dress conflict', () => {
  const catalog = buildUnifiedClothingCatalog([]);
  const catalogById = new Map(catalog.map((c) => [c.id, c]));
  const topA = catalog.find((c) => c.id === 'part_top_vintage_plaid_streetwear');
  const topB = catalog.find((c) => c.id === 'part_top_pink_sweater_baggy_denim');
  const bottom = catalog.find((c) => c.id === 'part_bottom_black_ny_layered_streetwear');
  const shoe = catalog.find((c) => c.id === 'part_shoe_yellow_blue_raglan_88');
  const outer = catalog.find((c) => c.id === 'part_outer_navy_hoodie_soft_wide_pants');
  const acc = catalog.find((c) => c.id === 'builtin_acc_headphones');
  assert.ok(topA && topB && bottom && shoe && outer && acc);

  let comp = createEmptyComposition('black_ny_layered_streetwear');
  comp = applyAssetToComposition(comp, topA, 'male_standard').composition;
  comp = applyAssetToComposition(comp, bottom, 'male_standard').composition;
  comp = applyAssetToComposition(comp, shoe, 'male_standard').composition;
  assert.equal(comp.mode, 'mix_match');
  assert.equal(comp.slots.top, topA.id);
  assert.equal(comp.slots.bottom, bottom.id);
  assert.equal(comp.slots.footwear, shoe.id);

  // Swap top without replacing bottom/shoe
  comp = applyAssetToComposition(comp, topB, 'male_standard').composition;
  assert.equal(comp.slots.top, topB.id);
  assert.equal(comp.slots.bottom, bottom.id);
  assert.equal(comp.slots.footwear, shoe.id);

  // Layer outerwear over top + add head accessory
  comp = applyAssetToComposition(comp, outer, 'male_standard').composition;
  comp = applyAssetToComposition(comp, acc, 'male_standard').composition;
  assert.equal(comp.slots.top, topB.id);
  assert.equal(comp.slots.outerwear, outer.id);
  assert.equal(comp.slots.head_accessory, acc.id);

  // Check layering order: footwear (15) < bottom (20) < top (30) < outerwear (52) < head_accessory (80)
  const layered = resolveLayeredSlots(comp, catalogById);
  const priorities = layered.map((l) => l.priority);
  for (let i = 1; i < priorities.length; i++) {
    assert.ok(priorities[i] >= priorities[i - 1], 'Layered slots must be sorted ascending by priority');
  }

  // Remove accessory without clearing outfit
  comp = removeSlotFromComposition(comp, 'head_accessory');
  assert.equal(comp.slots.head_accessory, undefined);
  assert.equal(comp.slots.top, topB.id);
  assert.equal(comp.slots.outerwear, outer.id);
  assert.equal(comp.slots.bottom, bottom.id);
  assert.equal(comp.slots.footwear, shoe.id);

  // Synthetic dress clears conflicting top/bottom/inner_top
  const dressFixture = {
    ...topA,
    id: 'fixture_dress_test',
    category: 'dresses',
    componentType: 'dress',
    clothingSlot: 'dress',
    layeringPriority: 35,
  };
  const dressRes = applyAssetToComposition(comp, dressFixture, 'female_standard');
  assert.equal(dressRes.ok, true);
  assert.equal(dressRes.composition.slots.dress, 'fixture_dress_test');
  assert.equal(dressRes.composition.slots.top, undefined);
  assert.equal(dressRes.composition.slots.bottom, undefined);
  assert.equal(dressRes.composition.slots.footwear, shoe.id);

  // Switch back to Full Outfit Mode
  const full = catalog.find((c) => c.id === 'black_flame_hoodie');
  const fullRes = applyAssetToComposition(dressRes.composition, full, 'male_standard');
  assert.equal(fullRes.composition.mode, 'full_outfit');
  assert.equal(fullRes.composition.baseOutfitId, 'black_flame_hoodie');
});

// 5. Smart Fit V2 per-(assetId, bodyType) & anti-re-autofit lock
await test('Smart Fit V2 stores independently per (assetId, bodyType) and blocks re-autofit when approved', () => {
  const catalog = buildUnifiedClothingCatalog([]);
  const asset = catalog.find((c) => c.id === 'navy_hoodie_soft_wide_pants');
  assert.ok(asset);

  const maleFit = computeBodyAdaptiveSmartFitV2(asset, 'male_adult', 0);
  const childFit = computeBodyAdaptiveSmartFitV2(asset, 'boy_child', 0);
  const fitMap = {
    [makeSmartFitV2Key(asset.id, 'male_adult')]: { ...maleFit, waistFit: 1.07, approved: true, autoFitted: true },
    [makeSmartFitV2Key(asset.id, 'boy_child')]: { ...childFit, torsoLength: 0.96, approved: false, autoFitted: true },
  };

  const resolvedMale = resolveSmartFitV2ForBodyType(asset.id, 'male_adult', fitMap, asset.defaultFitting);
  const resolvedChild = resolveSmartFitV2ForBodyType(asset.id, 'boy_child', fitMap, asset.defaultFitting);
  assert.equal(resolvedMale.waistFit, 1.07);
  assert.equal(resolvedChild.torsoLength, 0.96);
  assert.equal(shouldAutoFitAssetForBodyType(asset.id, 'male_adult', fitMap), false);
  assert.equal(shouldAutoFitAssetForBodyType(asset.id, 'female_adult', fitMap), true);

  const legacy = smartFitV2ToLegacyOutfitFitting({ ...DEFAULT_SMART_FIT_V2, fitMode: 'oversized', scaleX: 1.05 });
  assert.ok(legacy.shirtOversize >= 1.05 && legacy.shirtOversize <= 1.18);
});

// 6. Non-destructive Material Override
await test('ClothingMaterialOverride sanitizes cleanly and detects modifications', () => {
  const clean = sanitizeMaterialOverride({ enabled: false });
  assert.equal(isMaterialOverrideModified(clean), false);
  const modified = sanitizeMaterialOverride({
    enabled: true,
    primaryColor: '#123456',
    roughness: 2.5, // should clamp to 1
    metalness: -0.4, // should clamp to 0
    textureVisibility: 0.65,
  });
  assert.equal(modified.primaryColor, '#123456');
  assert.equal(modified.roughness, 1);
  assert.equal(modified.metalness, 0);
  assert.equal(modified.textureVisibility, 0.65);
  assert.equal(isMaterialOverrideModified(modified), true);
});

// 7. Role & Context Resolver (P2.4 foundation) + explicit missing_asset
await test('Role & Context resolver matches known tags and returns missing_asset instead of random outfit', () => {
  const catalog = buildUnifiedClothingCatalog([]);
  const citizen = resolveClothingByRoleAndContext({ role: 'citizen', context: 'casual' }, catalog);
  assert.equal(citizen.status, 'matched');
  assert.ok(citizen.assets.length > 0);

  const mayor = resolveClothingByRoleAndContext({ role: 'mayor', context: 'formal_event' }, catalog);
  assert.equal(mayor.status, 'missing_asset');
  assert.equal(mayor.assets.length, 0);
  assert.ok(mayor.missingReason?.includes('missing_asset'));

  const doctor = resolveClothingByRoleAndContext({ role: 'doctor', context: 'hospital' }, catalog);
  assert.equal(doctor.status, 'missing_asset');
  assert.equal(doctor.assets.length, 0);

  const filtered = filterClothingCatalog(catalog, { category: 'footwear', bodyType: 'elder_male' });
  assert.ok(filtered.length > 0);
  assert.ok(filtered.every((i) => i.category === 'footwear' && isAssetCompatibleWithBodyType(i, 'elder_male')));
});

// 8. Composition sanitization resilience
await test('sanitizeComposition handles malformed input safely', () => {
  const safe = sanitizeComposition({ mode: 'invalid', slots: { top: 123, bottom: 'part_bottom_black_flame_hoodie' } });
  assert.equal(safe.mode, 'full_outfit');
  assert.equal(safe.slots.top, undefined);
  assert.equal(safe.slots.bottom, 'part_bottom_black_flame_hoodie');
});

// 9. Clothing Package V2 ZIP export/import round-trip
await test('Clothing Package V2 ZIP round-trips manifest, metadata, fitting, material config, and geometry/texture', async () => {
  const dummyGlb = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 12, 0, 0, 0]).buffer;
  const dummyPng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer;
  const item = {
    id: 'custom_clothing_roundtrip_test',
    category: 'clothing',
    name: 'Jaket Uji Roundtrip',
    subtitle: 'Fixture V2',
    source: 'imported',
    locked: false,
    createdAt: 1000,
    updatedAt: 1000,
    assetRefs: ['asset_geom_1', 'asset_tex_1'],
    thumbnail: 'data:image/png;base64,iVBORw0KGgo=',
    payload: {
      garmentScope: 'full_outfit',
      metadata: { category: 'outerwear', roles: ['mayor'], contexts: ['formal_event', 'office'] },
      smartFitV2: { 'custom_clothing_roundtrip_test::male_adult': { ...DEFAULT_SMART_FIT_V2, approved: true } },
    },
  };
  const binaries = new Map([
    ['asset_geom_1', { assetId: 'asset_geom_1', fileName: 'jacket.glb', mimeType: 'model/gltf-binary', buffer: dummyGlb }],
    ['asset_tex_1', { assetId: 'asset_tex_1', fileName: 'fabric.png', mimeType: 'image/png', buffer: dummyPng }],
  ]);

  const { blob, fileName } = await exportClothingPackageV2Zip(item, binaries, {
    materialOverrides: { primaryColor: '#1f2b42', roughness: 0.7 },
  });
  assert.ok(fileName.endsWith('.zip'));
  const zipEntries = await parseZipArchive(await blob.arrayBuffer());
  assert.ok(zipEntries.has('manifest.json'));
  assert.ok(zipEntries.has('item.json'));
  assert.ok(zipEntries.has('metadata.json'));
  assert.ok(zipEntries.has('fitting.json'));
  assert.ok(zipEntries.has('material-config.json'));
  assert.ok(zipEntries.has('thumbnail.png'));

  const manifest = JSON.parse(new TextDecoder().decode(zipEntries.get('manifest.json')));
  assert.equal(manifest.format, 'kiboverse-clothing-package-v2');
  assert.equal(manifest.version, 2);
  assert.equal(manifest.assets.length, 2);
  assert.ok(manifest.assets.some((a) => a.zipPath.startsWith('assets/') && a.kind === 'geometry'));
  assert.ok(manifest.assets.some((a) => a.zipPath.startsWith('textures/') && a.kind === 'texture'));

  const zipFile = new File([await blob.arrayBuffer()], fileName, { type: 'application/zip' });
  const imported = await importClothingPackageV2Zip(zipFile, []);
  assert.equal(imported.importedItems.length, 1);
  assert.equal(imported.binaries.length, 2);
  assert.deepEqual(imported.importedItems[0].payload?.metadata?.roles, ['mayor']);
  assert.equal(imported.importedItems[0].payload?.materialOverrides?.primaryColor, '#1f2b42');
});

// 10. Finalisasi P2.2.0 — 12 permanent slots, Full Outfit decomposition, barefoot, Smart Mix & Match & locks
await test('Finalisasi P2.2.0: 12 permanent slots, builtin sock, shoe decomposition, barefoot, and empty slots', () => {
  const expectedSlots = [
    'full_outfit',
    'top',
    'bottom',
    'outerwear',
    'dress',
    'footwear',
    'socks',
    'head_accessory',
    'eye_accessory',
    'neck_accessory',
    'wrist_accessory',
    'bag_accessory',
  ];
  assert.deepEqual(FULL_SLOT_LIST.map((s) => s.slot), expectedSlots);
  assert.ok(BUILTIN_SOCK_METADATA.length >= 1);

  const catalog = buildUnifiedClothingCatalog([]);
  const shoeB = catalog.find((c) => c.id === 'part_shoe_yellow_blue_raglan_88');
  assert.ok(shoeB);

  // Changing shoes from Lumi Pastel keeps Lumi dress intact (keepBaseOutfit=true)
  const lumiComp = createEmptyComposition('lumi_pastel_default');
  const lumiShoeSwap = applyAssetToComposition(lumiComp, shoeB, 'female_standard');
  assert.equal(lumiShoeSwap.ok, true);
  assert.equal(lumiShoeSwap.composition.keepBaseOutfit, true);
  assert.equal(lumiShoeSwap.composition.barefoot, false);
  assert.equal(lumiShoeSwap.composition.slots.footwear, shoeB.id);

  // Changing shoes from procedural full outfit decomposes top+bottom so nothing disappears!
  const plaidComp = createEmptyComposition('vintage_plaid_streetwear');
  const plaidShoeSwap = applyAssetToComposition(plaidComp, shoeB, 'male_standard');
  assert.equal(plaidShoeSwap.ok, true);
  assert.equal(plaidShoeSwap.composition.keepBaseOutfit, false);
  assert.equal(plaidShoeSwap.composition.slots.top, 'part_top_vintage_plaid_streetwear');
  assert.equal(plaidShoeSwap.composition.slots.bottom, 'part_bottom_vintage_plaid_streetwear');
  assert.equal(plaidShoeSwap.composition.slots.footwear, shoeB.id);

  // Barefoot clears footwear explicitly without removing top/bottom
  const bare = setBarefootInComposition(plaidShoeSwap.composition);
  assert.equal(bare.barefoot, true);
  assert.equal(bare.slots.footwear, undefined);
  assert.equal(bare.slots.top, 'part_top_vintage_plaid_streetwear');
  assert.equal(bare.slots.bottom, 'part_bottom_vintage_plaid_streetwear');

  // Empty categories report 0 items (never fake assets)
  assert.equal(getAssetsForSlot('eye_accessory', catalog, 'male_standard').length, 0);
  assert.ok(getAssetsForSlot('footwear', catalog, 'male_standard').length >= 6);
  assert.equal(getAssetsForSlot('socks', catalog, 'female_standard').length, 1);
  assert.equal(getAssetsForSlot('socks', catalog, 'male_adult').length, 0);
});

await test('Finalisasi P2.2.0: Smart Mix & Match respects locked slots, style, color harmony, and returns missing_asset', () => {
  const catalog = buildUnifiedClothingCatalog([]);
  let comp = createEmptyComposition('vintage_plaid_streetwear');
  const lockedTop = catalog.find((c) => c.id === 'part_top_vintage_plaid_streetwear');
  assert.ok(lockedTop);
  comp = applyAssetToComposition(comp, lockedTop, 'male_standard').composition;
  comp = toggleSlotLockInComposition(comp, 'top');
  assert.equal(comp.lockedSlots?.top, true);

  const gen1 = generateSmartMixMatchOutfit(
    {
      bodyType: 'male_standard',
      style: 'streetwear',
      colorHarmony: 'auto',
      currentComposition: comp,
      seed: 11,
    },
    catalog
  );
  assert.equal(gen1.ok, true);
  assert.equal(gen1.composition.slots.top, lockedTop.id, 'Locked top must NOT change');
  assert.ok(gen1.composition.slots.bottom);
  assert.ok(gen1.composition.slots.footwear);

  const gen2 = generateSmartMixMatchOutfit(
    {
      bodyType: 'male_standard',
      style: 'streetwear',
      colorHarmony: 'dark',
      currentComposition: gen1.composition,
      seed: 47,
    },
    catalog
  );
  assert.equal(gen2.ok, true);
  assert.equal(gen2.composition.slots.top, lockedTop.id, 'Locked top must remain locked on reshuffle');

  // Strict unavailable combo must return explicit missing_asset
  const missing = generateSmartMixMatchOutfit(
    {
      bodyType: 'male_adult',
      style: 'formal',
      colorHarmony: 'auto',
      role: 'mayor',
      context: 'formal_event',
      currentComposition: comp,
      seed: 9,
    },
    catalog
  );
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 'missing_asset');
  assert.ok(missing.reason?.includes('missing_asset'));
});

console.log(`\nALL ${passed} P2.2.0 clothing library tests PASSED!`);
