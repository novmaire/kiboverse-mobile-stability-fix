// node --import tsx tests/cinematic.mjs
import assert from 'node:assert/strict';
import {
  computeDiagnosticCameraPose, MASTER_EXPORT_WIDTH, MASTER_EXPORT_HEIGHT,
  MASTER_EXPORT_QUALITY_PRESET,
} from '../src/studio/productionStageEngine.ts';
import {
  DEFAULT_PREVIEW_QUALITY, LIGHTING_MOOD_PROFILE_LIST,
  resolveActualPreviewCapabilities, resolveEffectiveVisualState,
} from '../src/studio/visualPresetEngine.ts';

const aspect = MASTER_EXPORT_WIDTH / MASTER_EXPORT_HEIGHT;
assert.equal(aspect, 9 / 16);
assert.deepEqual([MASTER_EXPORT_WIDTH, MASTER_EXPORT_HEIGHT], [1080, 1920]);
for (const profile of LIGHTING_MOOD_PROFILE_LIST) {
  const evaluate = previewQualityOverride => resolveEffectiveVisualState({
    episode: null, scene: null, shot: { lightingSpec: { profileId: profile.id } },
    location: null, timeSec: 0, previewQualityOverride,
  });
  const preview = evaluate(DEFAULT_PREVIEW_QUALITY);
  const master = evaluate(MASTER_EXPORT_QUALITY_PRESET);
  assert.equal(master.profileId, profile.id);
  for (const field of ['exposure', 'keyIntensity', 'hemiIntensity', 'ambientIntensity',
    'fillIntensity', 'rimIntensity', 'shadowRadius', 'contactShadowOpacity']) {
    assert.ok(Number.isFinite(master[field]), field);
    assert.equal(preview[field], master[field], field);
  }
}
const caps = resolveActualPreviewCapabilities(DEFAULT_PREVIEW_QUALITY, true, {
  devicePixelRatio: 3, maxTextureSize: 4096, maxAnisotropy: 4, contextAntialias: true,
});
assert.equal(caps.effectivePixelRatio, 1.5);
const instances = new Map([['actor', { calibratedHeightUnits: 3 }]]);
const frame = y => ({
  world: { location: null },
  actors: [{ visible: true, actorId: 'actor', rigPosition: [0, y, 0] }],
});
const auto = y => computeDiagnosticCameraPose(frame(y), 'auto', aspect, instances);
const base = auto(0);
assert.equal(auto(3).position[2], base.position[2]);
assert.ok(Math.abs(auto(3).target[1] - base.target[1] - 3) < 1e-6);
assert.ok(2 * base.position[2] * Math.tan(base.fov * Math.PI / 360) * aspect > 2.1);
const fixed = computeDiagnosticCameraPose({
  ...frame(0), cameraSpec: {
    positionCm: { x: 200, y: 0, z: 0 }, targetCm: { x: 0, y: 0, z: 0 }, verticalFovDeg: 41,
  },
}, 'auto', aspect, instances);
assert.equal(fixed.fov, 41);
assert.deepEqual(fixed.position.slice(1), [0, 0]);
assert.deepEqual(fixed.target, [0, 0, 0]);
console.log(LIGHTING_MOOD_PROFILE_LIST.length, 'lighting profiles, portrait camera and DPR OK');
