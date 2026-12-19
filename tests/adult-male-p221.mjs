import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_BODY_TYPES,
  BUILTIN_FULL_OUTFIT_METADATA,
  BUILTIN_MIX_MATCH_COMPONENTS,
  applyAssetToComposition,
  buildUnifiedClothingCatalog,
  computeBodyAdaptiveSmartFitV2,
  createEmptyComposition,
  filterClothingCatalog,
  generateSmartMixMatchOutfit,
  getAssetsForSlot,
  isAssetCompatibleWithBodyType,
  makeSmartFitV2Key,
  removeSlotFromComposition,
  resolveClothingByRoleAndContext,
  resolveLayeredSlots,
  resolveSmartFitV2ForBodyType,
  sanitizeMaterialOverride,
  setBarefootInComposition,
  shouldAutoFitAssetForBodyType,
  toggleSlotLockInComposition,
} from '../src/studio/clothingCatalog.ts';
import {
  ADULT_MALE_OUTFIT_IDS,
  isAdultMaleOutfitId,
  isProceduralOutfitId,
} from '../src/studio/clothingEngine.ts';
import {
  exportClothingPackageV2Zip,
  importClothingPackageV2Zip,
} from '../src/studio/modularZipBundle.ts';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

console.log('Running KIBOVERSE P2.2.1 Adult Male Clothing Collection tests...\n');

const catalog = buildUnifiedClothingCatalog([]);
const catalogById = new Map(catalog.map((c) => [c.id, c]));

await test('All 13 presets (male_m01..male_m13) registered in engine and catalog', () => {
  assert.equal(ADULT_MALE_OUTFIT_IDS.length, 13);
  for (let i = 1; i <= 13; i++) {
    const id = `male_m${String(i).padStart(2, '0')}`;
    assert.ok(isAdultMaleOutfitId(id), `${id} recognized by isAdultMaleOutfitId`);
    assert.ok(isProceduralOutfitId(id), `${id} recognized by isProceduralOutfitId`);
    const entry = BUILTIN_FULL_OUTFIT_METADATA.find((o) => o.id === id);
    assert.ok(entry, `${id} present in BUILTIN_FULL_OUTFIT_METADATA`);
    assert.equal(entry.version, '2.2.1');
    assert.match(entry.primaryColor, /^#[0-9a-f]{6}$/);
    assert.match(entry.secondaryColor, /^#[0-9a-f]{6}$/);
    assert.match(entry.accentColor, /^#[0-9a-f]{6}$/);
    assert.ok(entry.material.length > 0);
    assert.ok(entry.motif.length > 0);
    assert.ok(entry.roles.length > 0);
    assert.ok(entry.contexts.length > 0);
    assert.ok(entry.thumbnailPath);
  }
});

await test('All 45 reusable M01–M13 components have unique IDs and valid slots/metadata', () => {
  const maleParts = BUILTIN_MIX_MATCH_COMPONENTS.filter((c) =>
    c.originOutfitId?.startsWith('male_m')
  );
  assert.equal(maleParts.length, 45);
  assert.equal(new Set(catalog.map((c) => c.id)).size, catalog.length, 'No duplicate IDs across entire catalog');
  for (const part of maleParts) {
    assert.ok(part.originOutfitId && isAdultMaleOutfitId(part.originOutfitId));
    assert.ok(part.proceduralPart && part.proceduralPart !== 'full');
    assert.match(part.primaryColor, /^#[0-9a-f]{6}$/);
    assert.ok(part.material && part.motif && part.cut);
    assert.ok(part.layeringPriority >= 10 && part.layeringPriority <= 80);
  }
  assert.ok(catalogById.has('male_m02_outer'));
  assert.ok(catalogById.has('male_m02_inner'));
  assert.ok(catalogById.has('male_m02_accessory'));
  assert.ok(catalogById.has('male_m06_outer'));
  assert.ok(catalogById.has('male_m08_inner'));
  assert.ok(catalogById.has('male_m08_top'));
  assert.ok(catalogById.has('male_m08_accessory'));
  assert.equal(catalogById.get('male_m08_accessory').builtinAccessoryKey, undefined, 'M08 cap must be procedural, not builtinAccessoryKey');
  assert.ok(catalogById.has('male_m09_outer'));
  assert.ok(catalogById.has('male_m09_inner'));
  assert.ok(catalogById.has('male_m10_outer'));
  assert.ok(catalogById.has('male_m10_inner'));
  assert.ok(catalogById.has('male_m13_shoe'));
});

await test('Physical disk manifests, material JSON, static PNG thumbnails, and contact sheet exist', () => {
  const base = path.resolve(process.cwd(), 'public/assets/catalog/clothing/adult_male');
  assert.ok(fs.existsSync(path.join(base, 'index.json')));
  assert.ok(fs.existsSync(path.join(base, 'contact-sheet.png')));
  const idx = JSON.parse(fs.readFileSync(path.join(base, 'index.json'), 'utf8'));
  assert.equal(idx.presetCount, 13);
  assert.equal(idx.componentCount, 45);
  for (const id of ADULT_MALE_OUTFIT_IDS) {
    const dir = path.join(base, id);
    const manifestPath = path.join(dir, 'manifest.json');
    const matPath = path.join(dir, 'material.json');
    const thumbPath = path.join(dir, 'thumbnail.png');
    assert.ok(fs.existsSync(manifestPath), `${id} manifest.json exists`);
    assert.ok(fs.existsSync(matPath), `${id} material.json exists`);
    assert.ok(fs.existsSync(thumbPath), `${id} thumbnail.png exists`);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(manifest.hasBakedBodyOrHead, false);
    assert.ok(manifest.components.length >= 3);
    const buf = fs.readFileSync(thumbPath);
    assert.ok(buf.length > 2000, `${id} thumbnail.png is non-empty`);
    assert.deepEqual([...buf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], `${id} thumbnail is real PNG`);
  }
});

await test('Full Outfit decomposition preserves layered components (M02, M06, M08, M09, M10)', () => {
  const swapShoe = catalogById.get('male_m05_shoe');
  assert.ok(swapShoe);

  // M02: jacket + shirt + tie + bottom + swapped shoe
  let comp = createEmptyComposition('male_m02');
  comp = applyAssetToComposition(comp, swapShoe, 'male_adult').composition;
  assert.equal(comp.mode, 'mix_match');
  assert.equal(comp.slots.outerwear, 'male_m02_outer');
  assert.equal(comp.slots.top, 'male_m02_inner');
  assert.equal(comp.slots.neck_accessory, 'male_m02_accessory');
  assert.equal(comp.slots.bottom, 'male_m02_bottom');
  assert.equal(comp.slots.footwear, 'male_m05_shoe');

  // M08: inner LS + skyline tee + bottom + backwards cap + swapped shoe
  let comp8 = createEmptyComposition('male_m08');
  comp8 = applyAssetToComposition(comp8, swapShoe, 'male_adult').composition;
  assert.equal(comp8.slots.inner_top, 'male_m08_inner');
  assert.equal(comp8.slots.top, 'male_m08_top');
  assert.equal(comp8.slots.bottom, 'male_m08_bottom');
  assert.equal(comp8.slots.head_accessory, 'male_m08_accessory');
  assert.equal(comp8.slots.footwear, 'male_m05_shoe');

  // Layer ordering check on M08 + M02 tie
  comp8 = applyAssetToComposition(comp8, catalogById.get('male_m02_accessory'), 'male_adult').composition;
  const layered = resolveLayeredSlots(comp8, catalogById);
  assert.deepEqual(
    layered.map((l) => l.slot),
    ['inner_top', 'footwear', 'bottom', 'top', 'neck_accessory', 'head_accessory']
  );

  // M06 hoodie uses outerwear slot without forcing a fake top
  let comp6 = createEmptyComposition('male_m06');
  comp6 = applyAssetToComposition(comp6, swapShoe, 'male_adult').composition;
  assert.equal(comp6.slots.outerwear, 'male_m06_outer');
  assert.equal(comp6.slots.top, undefined);
  assert.equal(comp6.slots.bottom, 'male_m06_bottom');

  // Barefoot & remove slot keep rest intact
  comp8 = setBarefootInComposition(comp8);
  assert.equal(comp8.barefoot, true);
  assert.equal(comp8.slots.footwear, undefined);
  assert.equal(comp8.slots.top, 'male_m08_top');
  comp8 = removeSlotFromComposition(comp8, 'head_accessory');
  assert.equal(comp8.slots.head_accessory, undefined);
  assert.equal(comp8.slots.inner_top, 'male_m08_inner');
});

await test('Smart Auto Outfit Fit V2 runs cleanly across all 9 body types independently', () => {
  assert.equal(ALL_BODY_TYPES.length, 9);
  const fitMap = {};
  for (const id of ADULT_MALE_OUTFIT_IDS) {
    const asset = catalogById.get(id);
    for (const bt of ALL_BODY_TYPES) {
      assert.equal(isAssetCompatibleWithBodyType(asset, bt), true, `${id} compatible with ${bt}`);
      const computed = computeBodyAdaptiveSmartFitV2(asset, bt);
      assert.equal(computed.autoFitted, true);
      assert.equal(computed.fittedBodyType, bt);
      const key = makeSmartFitV2Key(id, bt);
      fitMap[key] = computed;
      assert.equal(shouldAutoFitAssetForBodyType(id, bt, fitMap), false, 'Anti-re-autofit active');
      const resolved = resolveSmartFitV2ForBodyType(id, bt, fitMap);
      assert.equal(resolved.fittedBodyType, bt);
    }
  }
});

await test('Smart Mix & Match styles, lock slots, homewear filter, and missing_asset guards', () => {
  const homeItems = filterClothingCatalog(catalog, { category: 'homewear' });
  assert.ok(homeItems.some((i) => i.id === 'male_m13'), 'M13 full outfit appears in Homewear tab');
  assert.ok(homeItems.some((i) => i.id === 'male_m13_top'), 'M13 top appears in Homewear tab');
  assert.ok(homeItems.some((i) => i.id === 'male_m13_bottom'), 'M13 bottom appears in Homewear tab');

  let baseComp = createEmptyComposition('male_m01');
  baseComp = applyAssetToComposition(baseComp, catalogById.get('male_m03_top'), 'male_adult').composition;
  baseComp = toggleSlotLockInComposition(baseComp, 'top');

  for (const style of ['casual', 'streetwear', 'korean_style', 'sporty', 'homewear']) {
    const res = generateSmartMixMatchOutfit(
      {
        bodyType: 'male_adult',
        style,
        colorHarmony: 'auto',
        currentComposition: baseComp,
        seed: 42,
      },
      catalog
    );
    assert.ok(res.ok, `Smart Mix & Match succeeds for ${style}`);
    assert.equal(res.composition.slots.top, 'male_m03_top', 'Locked slot preserved');
  }

  // Active slot pickers include new M01–M13 items
  assert.ok(getAssetsForSlot('neck_accessory', catalog, 'male_adult').some((a) => a.id === 'male_m02_accessory'));
  assert.ok(getAssetsForSlot('head_accessory', catalog, 'male_adult').some((a) => a.id === 'male_m08_accessory'));

  // Missing asset guards must remain strict
  assert.equal(resolveClothingByRoleAndContext({ role: 'mayor', context: 'formal_event' }, catalog).status, 'missing_asset');
  assert.equal(resolveClothingByRoleAndContext({ role: 'doctor', context: 'hospital' }, catalog).status, 'missing_asset');
});

await test('Non-destructive override and ZIP V2 export/import round-trip for M02/M08', async () => {
  const override = sanitizeMaterialOverride({
    enabled: true,
    primaryColor: '#3a4a6b',
    roughness: 0.78,
    textureVisibility: 0.85,
  });
  assert.equal(override.enabled, true);
  assert.equal(override.primaryColor, '#3a4a6b');

  const asset = catalogById.get('male_m08');
  const fitMap = {
    [makeSmartFitV2Key('male_m08', 'male_adult')]: computeBodyAdaptiveSmartFitV2(asset, 'male_adult'),
  };
  const thumbBuf = fs.readFileSync(
    path.resolve(process.cwd(), 'public/assets/catalog/clothing/adult_male/male_m08/thumbnail.png')
  );
  const item = {
    id: 'male_m08',
    category: 'clothing',
    name: asset.name,
    subtitle: asset.subtitle,
    source: 'builtin',
    locked: true,
    createdAt: 1000,
    updatedAt: 1000,
    assetRefs: ['asset_thumb_m08'],
    thumbnail: `data:image/png;base64,${thumbBuf.toString('base64')}`,
    payload: {
      garmentScope: 'full_outfit',
      metadata: asset,
      smartFitV2: fitMap,
      savedComposition: {
        mode: 'mix_match',
        baseOutfitId: 'male_m08',
        slots: {
          inner_top: 'male_m08_inner',
          top: 'male_m08_top',
          bottom: 'male_m08_bottom',
          footwear: 'male_m08_shoe',
          head_accessory: 'male_m08_accessory',
        },
        headAccessories: {},
        materialOverrides: { male_m08_top: override },
      },
    },
  };
  const binaries = new Map([
    [
      'asset_thumb_m08',
      {
        assetId: 'asset_thumb_m08',
        fileName: 'thumbnail.png',
        mimeType: 'image/png',
        buffer: thumbBuf.buffer.slice(thumbBuf.byteOffset, thumbBuf.byteOffset + thumbBuf.byteLength),
      },
    ],
  ]);
  const { blob, fileName } = await exportClothingPackageV2Zip(item, binaries, {
    materialOverrides: override,
  });
  assert.ok(fileName.endsWith('.zip'));
  const zipFile = new File([await blob.arrayBuffer()], fileName, { type: 'application/zip' });
  const imported = await importClothingPackageV2Zip(zipFile, []);
  assert.equal(imported.importedItems.length, 1);
  assert.equal(imported.importedItems[0].id, 'male_m08');
  assert.equal(imported.importedItems[0].payload?.materialOverrides?.primaryColor, '#3a4a6b');
  assert.equal(imported.importedItems[0].payload?.savedComposition?.slots?.head_accessory, 'male_m08_accessory');
  assert.ok(imported.importedItems[0].payload?.smartFitV2?.[makeSmartFitV2Key('male_m08', 'male_adult')]);
});

console.log(`\nALL ${passed} P2.2.1 ADULT MALE TESTS PASSED!`);
