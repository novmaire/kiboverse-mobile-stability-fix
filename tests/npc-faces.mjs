// node --import tsx tests/npc-faces.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildDeterministicNpcConfig} from '../src/studio/episodeCastIntegration.ts';
import {CHARACTER_TYPE_OPTIONS} from '../src/studio/bodyProfile.ts';
import {expressionsFor, LEGACY_EYES} from '../src/studio/faceEngine.ts';
import {NPC_FACES, NPC_EXPRESSIONS, animateNpcFace} from '../src/studio/npcFace.ts';
import {getBuiltinModularItemsForCategory} from '../src/studio/modularLibraryModels.ts';

assert.equal(LEGACY_EYES.length,15);
const faces=getBuiltinModularItemsForCategory('face');
let total=0;
for(const {id} of NPC_FACES) {
  const item=faces.find(f=>f.payload.faceStyle===id);
  const read=path=>JSON.parse(readFileSync('public/assets/'+path));
  assert.deepEqual(read('library/face/'+item.id+'/item.json'),item);
  const config=read('catalog/face/'+id+'/expressions.json');
  assert.deepEqual(config.expressions.map(e=>e.key),NPC_EXPRESSIONS);
  for(const {key,target} of expressionsFor(id)) {
    assert.deepEqual(config.expressions.find(e=>e.key===key).target,target);
    for(const {id:characterType} of CHARACTER_TYPE_OPTIONS) {
      const {snapshotConfig:s,assetRefs}=buildDeterministicNpcConfig(
        {name:'test',characterType,faceStyle:id,expression:key},'test',{modularItems:[]});
      assert.equal(s.characterType,characterType);
      assert.equal(s.faceStyle,id);
      assert.equal(s.expression,key);
      assert.equal(s.externalConfig.enabled,false);
      assert.equal(assetRefs.hairAssetId,null);
      total++;
    }
  }
}
const curve=[0,.04,.08,.15,.22].map(t=>{
  const a={};
  animateNpcFace(a,'berkedip',t,1,false);
  return a.lidOpen;
});
assert.deepEqual(curve.map(v=>Math.round(v*100)),[100,50,0,50,100]);
assert.equal(total,270);
console.log(total,'NPC cast combinations, library and blink curve OK');
