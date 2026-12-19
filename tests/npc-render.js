// Bundle with esbuild for the browser. Only the temporary head is attached.
import * as T from 'three';
import {createStudioKit} from '../src/studio/engine';
import {createLumiRig} from '../src/studio/lumi';
import {DEFAULT_HEAD_CONFIG,HEAD_SHAPE_PRESETS} from '../src/studio/headEngine';
import {createProductionVisualRig} from '../src/studio/productionStageEngine';
import {resolveEffectiveVisualState,resolveActualPreviewCapabilities,DEFAULT_PREVIEW_QUALITY} from '../src/studio/visualPresetEngine';
import {NPC_FACES,drawNpcLayer} from '../src/studio/npcFace';
import {expressionsFor} from '../src/studio/faceEngine';

const r = new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
const scene = new T.Scene(), camera = new T.PerspectiveCamera(30,1,.01,100);
const rig = createLumiRig(createStudioKit(r));
const gpu = {maxTextureSize:4096,devicePixelRatio:1,maxAnisotropy:8,contextAntialias:true,isSoftwareGl:false};
const stage = createProductionVisualRig(scene,r,gpu);
rig.setAutoBlink(false);
scene.add(rig.head);
function render(id,key,angle=0,skin='#ecc0a3',head=DEFAULT_HEAD_CONFIG,kind='interior',time=null,size=320) {
  const location = {kind,locationId:kind,originCm:{x:-300,y:0,z:-240},sizeCm:{x:600,y:300,z:660},floorLevelCm:0,wallThicknessCm:12,openings:[],defaultLightingProfileId:kind==='interior'?'interior_siang':'siang_outdoor'};
  const v=resolveEffectiveVisualState({location,timeSec:0});
  stage.applyVisual(location,v,resolveActualPreviewCapabilities(DEFAULT_PREVIEW_QUALITY,v.shadows,gpu));
  rig.setAppearance(head);
  rig.setSkinColor(skin);
  rig.setFaceStyle(id);
  rig.setExpressionPreset(key,true);
  if(time!==null)rig.updateFace(1/30,time);
  rig.head.rotation.set(0,angle,0);
  rig.head.position.set(0,1.6-head.height/2-.04,0);
  camera.position.set(0,1.6,size===1080?4.2:2.44);
  camera.lookAt(0,1.6,0);
  camera.aspect=size===1080?9/16:1;
  camera.updateProjectionMatrix();
  r.setSize(size,size/camera.aspect);
  r.render(scene,camera);
  return r.domElement;
}
function sheet(title,labels,cols,draw) {
  const c=document.createElement('canvas');
  c.width=cols*320;c.height=76+Math.ceil(labels.length/cols)*372;
  const g=c.getContext('2d');
  g.fillStyle='#101115';g.fillRect(0,0,c.width,c.height);
  g.fillStyle='#e5b454';g.font='bold 24px sans-serif';g.fillText(title,20,47);
  labels.forEach((label,i)=>{
    const x=i%cols*320,y=76+Math.floor(i/cols)*372;
    g.drawImage(draw(i),x+3,y,314,314);
    g.font='20px sans-serif';g.fillStyle='#faf7f1';g.fillText(label,x+16,y+347);
  });
  return c.toDataURL();
}
window.makeFaces = index => {
  const {id,label}=NPC_FACES[index], expressions=expressionsFor(id);
  const out={};
  for(const exp of expressions){
    const c=document.createElement('canvas');c.width=c.height=1024;
    drawNpcLayer(c.getContext('2d'),id,exp.target);
    out[exp.key]=c.toDataURL();
  }
  out.thumbnail=render(id,'netral').toDataURL();
  out.expressions=sheet(label,expressions.map(e=>e.label),5,i=>render(id,expressions[i].key,0,'#ecc0a3',DEFAULT_HEAD_CONFIG,'interior',expressions[i].key==='berkedip'?.08:null));
  out.angles=sheet(label+'  /  P1.3', ['Front','45°','90°','Interior','Exterior','Exterior'],3,i=>
    render(id,'netral',[0,.7854,Math.PI/2,0,0,-.42][i],['#ecc0a3','#ecc0a3','#ecc0a3','#693b28','#ffe1c8','#af6f45'][i],
    i<3?DEFAULT_HEAD_CONFIG:{...DEFAULT_HEAD_CONFIG,...HEAD_SHAPE_PRESETS[i].config},i<4?'interior':'exterior'));
  out.heads=sheet(label+'  /  Head shapes',HEAD_SHAPE_PRESETS.map(h=>h.id),3,i=>
    render(id,'netral',0,'#ecc0a3',{...DEFAULT_HEAD_CONFIG,...HEAD_SHAPE_PRESETS[i].config}));
  out.full=render(id,'netral',0,'#ecc0a3',DEFAULT_HEAD_CONFIG,'exterior',null,1080).toDataURL();
  out.motion=sheet(label+'  /  Motion',['Blink 0','40 ms','80 ms','220 ms','Talk 0','100 ms','250 ms','400 ms','Laugh 0','80 ms','160 ms','240 ms'],4,i=>
    render(id,['berkedip','berbicara','tertawa'][Math.floor(i/4)],0,'#ecc0a3',DEFAULT_HEAD_CONFIG,'interior',[0,.04,.08,.22,0,.1,.25,.4,0,.08,.16,.24][i]));
  return out;
};

// Exercise the application's real ZIP writer and reader with no default hair.
import {buildCharacterPackageZip,importCharacterPackageFile,parseZipArchive} from '../src/studio/characterProfileBundle';
import {createDefaultStudioSession,sanitizeSessionSnapshot} from '../src/studio/sessionStorage';
import {CHARACTER_TYPE_OPTIONS} from '../src/studio/bodyProfile';
import {DEFAULT_EXTERNAL_HAIR_CONFIG} from '../src/studio/gltfHairLoader';
window.testPackages=async()=>{
  let count=0;
  for(const face of NPC_FACES){
    for(const body of CHARACTER_TYPE_OPTIONS){
      for(const {key} of expressionsFor(face.id)){
        const snap=sanitizeSessionSnapshot({...createDefaultStudioSession(),faceStyle:face.id,
          expression:key,bodyProfile:body.defaultBodyProfile,bodyScale:body.defaultBodyScale,externalConfig:DEFAULT_EXTERNAL_HAIR_CONFIG});
        if(snap.faceStyle!==face.id || snap.expression!==key || snap.externalConfig.enabled) throw Error('snapshot '+face.id+' '+key);
        count++;
      }
    }
    const expression=face.id==='npc_female'?'mengantuk':'berkedip';
    const preset={...createDefaultStudioSession(),id:'test-'+face.id,name:face.label,faceStyle:face.id,expression,
      externalConfig:DEFAULT_EXTERNAL_HAIR_CONFIG,locked:false,characterType:face.id==='npc_female'?'female_standard':'male_standard'};
    const {blob,fileName}=await buildCharacterPackageZip(preset,null);
    const entries=await parseZipArchive(await blob.arrayBuffer());
    const data=JSON.parse(new TextDecoder().decode(entries.get('character.json')));
    const imported=await importCharacterPackageFile(new File([blob],fileName));
    for(const value of [data,imported.snapshot]){
      if(value.faceStyle!==face.id || value.expression!==expression || value.externalConfig.enabled)throw Error(JSON.stringify([value.faceStyle,value.expression,value.externalConfig]));
    }
    console.log('ZIP',face.id,expression,blob.size);
  }
  return count;
};

window.testLips = () => NPC_FACES.map(({id}) => {
  rig.setFaceStyle(id);
  rig.setExpressionPreset('netral',true);
  const canvas = rig.head.getObjectByName('HeadMesh').material[4].map.image;
  // Avoid changing the rendering backend of the live face texture through
  // repeated readbacks. Capture the three frames into a separate strip.
  const strip=document.createElement('canvas');
  strip.width=3072;strip.height=1024;
  const g=strip.getContext('2d',{willReadFrequently:true});
  [[0,0],[.9,0],[.8,.65]].forEach(([mouthOpen,mouthO],i)=>{
    rig.setLipSyncState({active:true,mouthOpen,mouthO,mouthSmile:.35});
    g.drawImage(canvas,1024*i,0);
  });
  const [closed,open,vowel]=[0,1,2].map(i=>g.getImageData(i*1024,0,1024,1024).data);
  const eyes=465*1024*4;
  for(let i=0;i<eyes;i++) if(closed[i]!==open[i] || open[i]!==vowel[i]) throw Error('Eyes changed '+id);
  if(!open.some((v,i)=>v!==closed[i]) || !vowel.some((v,i)=>v!==open[i])) throw Error('Mouth unchanged');
  rig.setLipSyncState(null);
  return id;
});
