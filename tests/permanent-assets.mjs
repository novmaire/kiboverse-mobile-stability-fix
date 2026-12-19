// Offline check. No server, browser storage or generated dist directory needed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const json = path => JSON.parse(readFileSync(path, 'utf8'));
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const root = 'public/assets/';
const catalog = root + 'catalog/';
const registry = json('src/studio/permanentCharacters.json');
const library = json('src/studio/permanentLibrary.json');
const urls = new Set();
JSON.stringify([registry, library], (_, v) => {
  if (typeof v === 'string' && v.startsWith('/assets/')) urls.add(v);
  return v;
});
assert.ok(urls.size >= 27);
for (const url of urls) assert.ok(statSync('public' + url).isFile(), url);
for (const item of library) {
  for (const asset of Object.values(item.assetUrlMap ?? {})) {
    if (asset.sha256) assert.equal(hash('public' + asset.url), asset.sha256, asset.url);
  }
}
const checksums = json('tests/permanent-sha256.json');
for (const [path, expected] of Object.entries(checksums)) {
  assert.equal(hash(root + path), expected, path);
}
console.log(urls.size, 'physical registry URLs;', Object.keys(checksums).length, 'verified hashes');

function file(base, name) {
  assert.ok(typeof name === 'string' && name && !name.startsWith('/') &&
    !name.includes('\\') && !name.split('/').includes('..'), String(name));
  const path = base + name;
  assert.ok(statSync(path).isFile(), path);
  return path;
}

// Geometry only. Texture bytes are pinned separately and rendered in the browser.
globalThis.self = globalThis;
const loader = new GLTFLoader().register(() => ({
  name: 'boundsOnly', loadTexture: () => Promise.resolve(null),
}));
const ids = new Set();
for (const asset of json(catalog + 'index.json').assets) {
  const { id, category, dimensionsCm } = asset;
  assert.match(id, /^[a-zA-Z0-9_-]+$/);
  assert.match(category, /^[a-z_]+$/);
  assert.ok(!ids.has(id), id);
  ids.add(id);
  if (category === 'face') {
    const base = catalog + 'face/' + id + '/';
    const manifest = json(file(catalog, asset.manifest));
    assert.equal(manifest.id, id);
    for (const key of ['thumbnail', 'texture', 'material']) {
      assert.equal(file(base, manifest[key]), file(catalog, asset[key]));
    }
    const { expressions } = json(file(base, manifest.expressions));
    assert.equal(new Set(expressions.map(e => e.key)).size, 15);
    for (const { texture } of expressions) {
      const path = file(base, texture);
      const png = readFileSync(path);
      assert.equal(hash(path), manifest.sha256[texture]);
      assert.equal(png.toString('ascii', 1, 4), 'PNG');
      assert.equal(png.readUInt32BE(16), 1024);
      assert.equal(png.readUInt32BE(20), 1024);
      assert.equal(png[25], 6); // RGBA
    }
    console.log(id, '15 RGBA expression textures OK');
    continue;
  }
  for (const key of ['manifest', 'material', 'thumbnail', 'model']) file(catalog, asset[key]);
  for (const key of ['width', 'height', 'depth']) assert.ok(Number.isFinite(dimensionsCm[key]) && dimensionsCm[key] > 0);
  const manifest = json(catalog + asset.manifest);
  if (category !== 'character') {
    assert.equal(manifest.id, id);
    continue;
  }
  const base = catalog + category + '/' + id + '/';
  const source = registry.find(c => c.id === id);
  assert.equal(manifest.characterId, id);
  assert.deepEqual(json(root + 'characters/' + id + '/character.json'), source);
  const profile = json(file(base, manifest.characterJsonPath));
  for (const field of ['id','locked','head','eyeConfig','faceStyle','expression','skinColor','bodyProfile',
    'bodyScale','externalConfig','outfitStyle','outfitFitting','accessories','motionMode']) {
    assert.deepEqual(profile[field], source[field], id + ' ' + field);
  }
  for (const record of [manifest, profile.assets]) {
    for (const [key, value] of Object.entries(record)) {
      if (key.endsWith('Path') && value) file(base, value);
    }
  }
  for (const name of manifest.textures) file(base, name);
  assert.deepEqual(profile.assets.texturePaths, manifest.textures);
  assert.equal(hash(base + manifest.hairGlbPath), hash('public' + source.glbAssetUrl));
  const rig = json(base + manifest.r15RigSpecPath);
  assert.equal(rig.characterId, id);
  assert.deepEqual(rig.headConfig, source.head);
  assert.deepEqual(rig.bodyScale, source.bodyScale);
  assert.equal(rig.bodyProfile, source.bodyProfile);
  const bytes = readFileSync(base + manifest.characterRigGlbPath);
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  for (const joint of ['Head','HairAnchor','Hips','Torso', ...['Left','Right'].flatMap(side =>
    ['UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot'].map(part => side + part))]) {
    assert.ok(rig.joints[joint], joint);
    assert.ok(scene.getObjectByName(joint) || scene.getObjectByName('Bone' + joint), joint);
  }
  const shoes = [];
  scene.traverse(obj => { if (/shoe/i.test(obj.name)) shoes.push(obj.name); });
  assert.ok(shoes.length >= 2);
  const bounds = new Box3().setFromObject(scene, true).getSize(new Vector3()).divideScalar(asset.unitsPerCm);
  for (const [axis, key] of Object.entries({ x: 'width', y: 'height', z: 'depth' })) {
    assert.ok(Math.abs(bounds[axis] - dimensionsCm[key]) < 0.01, id + ' ' + key);
  }
  console.log(id, 'profile, R15, shoes, bounds and', manifest.textures.length, 'textures OK');
}
