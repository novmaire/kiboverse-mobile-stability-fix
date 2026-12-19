import { animateNpcFace, isNpcFace } from './npcFace';
import * as THREE from 'three';
import { getLruMap, setLruMap } from './stabilityHelpers';
import {
  type FaceParams,
  type LipSyncState,
  type MotionTestMode,
  type PoseParams,
  type CharacterRig,
  type createStudioKit,
} from './engine';
import {
  type ExpressionKey,
  type EyeCustomConfig,
  type FaceAnimState,
  type FaceStyleId,
  DEFAULT_EYE_CUSTOM_CONFIG,
  DEFAULT_FACE_STYLE,
  blendExpressionAnimState,
  cloneAnimState,
  drawLumiFaceFromState,
  faceParamsToAnimState,
  getExpressionPreset,
  sanitizeEyeCustomConfig,
  sanitizeFaceStyle,
} from './faceEngine';
import {
  type HeadConfig,
  DEFAULT_HEAD_CONFIG,
  createHeadGeometry,
  getHeadMetrics,
  sanitizeHeadConfig,
} from './headEngine';
import {
  type AccessoryConfig,
  type BuiltAccessoriesResult,
  DEFAULT_ACCESSORY_CONFIG,
  buildHeadAccessories,
  sanitizeAccessoryConfig,
} from './accessoriesEngine';
import {
  type ExternalHairConfig,
  type LoadedExternalHairAsset,
  applyExternalHairTransform,
} from './gltfHairLoader';
import {
  type ExternalAccessoryConfig,
  type LoadedExternalAccessoryAsset,
  applyExternalAccessoryTransform,
} from './gltfAccessoryLoader';
import {
  type MountedClothingHandle,
  type OutfitFittingConfig,
  type OutfitId,
  type ProceduralOutfitId,
  type ProceduralOutfitTextureSet,
  applyClothingMaterialOverride,
  applySmartFitV2ToNodes,
  DEFAULT_OUTFIT_FITTING,
  DEFAULT_OUTFIT_ID,
  createProceduralOutfitTextureSet,
  isCustomClothingId,
  isProceduralOutfitId,
  mountProceduralOutfitOnBones,
  sanitizeOutfitFitting,
  sanitizeOutfitId,
} from './clothingEngine';
import {
  type CustomClothingFitConfig,
  type LoadedExternalClothingAsset,
  type MountedExternalClothingHandle,
  mountAutoFittedClothingOnRig,
} from './gltfClothingLoader';
import {
  type BodyProfileId,
  BODY_PROFILE_SPECS,
  DEFAULT_BODY_PROFILE,
  sanitizeBodyProfile,
} from './bodyProfile';
import {
  type R15SkeletonRig,
  attachSkinnedOutline,
  createR15SkeletonRig,
  createSeamlessArmGeometry,
  createSeamlessDefaultLegGeometry,
  createSeamlessTorsoGeometry,
} from './seamlessR15Body';

type StudioKit = ReturnType<typeof createStudioKit>;

// Pastel Roblox palette matched directly to Lumi reference sheet
const SKIN = 0xecc0a3;
const SKIN_HEX = '#ecc0a3';
const RIBBON_PINK = 0xf4b6cc;
const BLOUSE_WHITE = 0xfdfcfe;
const SHOE_PINK = 0xf2b5cb;
const SHOE_SOLE_PINK = 0xf5c9d9;
const SOCK_WHITE = 0xfaf7f9;



function buildDaisy(kit: StudioKit, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const center = kit.M(kit.SPH(0.033 * scale, 10), 0xf6d358, { outline: 0.0025, roughness: 0.6 });
  center.position.z = 0.014 * scale;
  g.add(center);

  const petalGeo = kit.SPH(0.028 * scale, 10);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = kit.M(petalGeo, BLOUSE_WHITE, { outline: 0.002, roughness: 0.72 });
    p.scale.set(0.95, 1.32, 0.52);
    p.position.set(Math.cos(a) * 0.043 * scale, Math.sin(a) * 0.043 * scale, 0.006 * scale);
    p.rotation.z = a - Math.PI / 2;
    g.add(p);
  }
  return g;
}

function buildRibbonBow(kit: StudioKit, color: number, knotColor: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const knot = kit.M(kit.SPH(0.035 * scale, 12), knotColor, { outline: 0.0025, roughness: 0.62 });
  knot.scale.set(1.0, 0.9, 0.82);
  g.add(knot);

  for (const s of [-1, 1]) {
    const loop = kit.M(new THREE.TorusGeometry(0.052 * scale, 0.02 * scale, 10, 18), color, {
      outline: 0.0025,
      roughness: 0.65,
    });
    loop.position.set(s * 0.064 * scale, 0.01 * scale, 0);
    loop.scale.set(1.22, 0.86, 0.76);
    loop.rotation.z = s * 0.24;
    g.add(loop);

    const tail = kit.M(kit.RB(0.032 * scale, 0.115 * scale, 0.015 * scale, 0.006, 2), color, {
      outline: 0.002,
      roughness: 0.65,
    });
    tail.position.set(s * 0.044 * scale, -0.068 * scale, -0.008 * scale);
    tail.rotation.z = s * 0.36;
    g.add(tail);
  }
  return g;
}

/**
 * Authoritative P0 5-motion procedural evaluator (idle, turn_head, walk, run, jump).
 * Exported as the single source of truth so both the 5 legacy P0 test buttons and the
 * P2.2 40-motion catalog execute the exact same implementation with zero duplication.
 */
export function evaluateP0MotionPose(mode: MotionTestMode, elapsedSec: number): PoseParams {
  if (mode === 'turn_head') {
    return {
      hy: Math.sin(elapsedSec * 2.1) * 0.42,
      hx: Math.sin(elapsedSec * 1.4) * 0.08,
      hz: Math.sin(elapsedSec * 2.1) * 0.05,
      ty: Math.sin(elapsedSec * 2.1) * 0.08,
    };
  }
  if (mode === 'walk') {
    const w = elapsedSec * 5.4;
    const s = Math.sin(w);
    return {
      y: Math.abs(Math.cos(w)) * 0.045,
      tx: 0.04,
      ty: s * 0.06,
      hy: -s * 0.04,
      aLx: s * 0.36,
      aRx: -s * 0.36,
      eLx: -0.18 + Math.max(0, -s) * 0.12,
      eRx: -0.18 + Math.max(0, s) * 0.12,
      lL: -s * 0.42,
      lR: s * 0.42,
      kL: Math.max(0, s) * 0.45,
      kR: Math.max(0, -s) * 0.45,
      skirtSway: s * 0.03,
    };
  }
  if (mode === 'run') {
    const r = elapsedSec * 9.2;
    const s = Math.sin(r);
    return {
      y: Math.abs(Math.cos(r)) * 0.11,
      tx: 0.14,
      ty: s * 0.10,
      hx: -0.06,
      aLx: s * 0.68,
      aRx: -s * 0.68,
      eLx: -0.78,
      eRx: -0.78,
      lL: -s * 0.72,
      lR: s * 0.72,
      kL: Math.max(0, s) * 0.85,
      kR: Math.max(0, -s) * 0.85,
      skirtSway: s * 0.05,
    };
  }
  if (mode === 'jump') {
    const cycle = (elapsedSec * 1.35) % 1;
    const airArc = Math.max(0, Math.sin(cycle * Math.PI));
    const crouch = cycle > 0.86 ? (cycle - 0.86) / 0.14 : 0;
    return {
      y: airArc * 0.56 - crouch * 0.08,
      tx: 0.05 - airArc * 0.04,
      aLx: -airArc * 0.55,
      aRx: -airArc * 0.55,
      aLz: 0.08 + airArc * 0.42,
      aRz: 0.08 + airArc * 0.42,
      lL: -airArc * 0.18 + crouch * 0.25,
      lR: -airArc * 0.12 + crouch * 0.25,
      kL: airArc * 0.42 + crouch * 0.45,
      kR: airArc * 0.35 + crouch * 0.45,
    };
  }
  // Gentle breathing idle
  return {
    y: Math.sin(elapsedSec * 2.0) * 0.012,
    hx: Math.sin(elapsedSec * 1.1) * 0.02,
  };
}

export function createLumiRig(kit: StudioKit): CharacterRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const fabricBump = kit.canvasTex(
    128,
    128,
    (g, w, h) => {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#909090';
      for (let y = 0; y < h; y += 4) {
        g.fillRect(0, y, w, 1.5);
      }
      g.fillStyle = '#727272';
      for (let x = 0; x < w; x += 4) {
        g.fillRect(x, 0, 1.5, h);
      }
    },
    true
  );
  fabricBump.name = 'lumi-fabric-bump';

  // Overall dress + white blouse texture (pure pastel pink overall + white polka dots, no mint bar)
  const makeTorsoTex = (isFront: boolean) =>
    kit.canvasTex(512, 512, (g, w, h) => {
      // Soft white inner blouse
      g.fillStyle = '#fcfafc';
      g.fillRect(0, 0, w, h);

      // Pastel pink shoulder straps
      g.fillStyle = '#f2b2ca';
      g.fillRect(102, 0, 62, 140);
      g.fillRect(348, 0, 62, 140);

      // Pastel strawberry-pink overall bib body
      g.fillStyle = '#f2b2ca';
      g.fillRect(66, 126, 380, 282);

      // Crisp white polka dots on bib
      g.fillStyle = 'rgba(255, 248, 251, 0.94)';
      const dots = [
        [114, 174], [184, 166], [256, 176], [328, 166], [398, 174],
        [146, 224], [218, 218], [294, 218], [366, 224],
        [112, 276], [182, 270], [256, 278], [330, 270], [400, 276],
        [146, 328], [218, 322], [294, 322], [366, 328],
        [114, 376], [186, 370], [326, 370], [398, 376],
      ];
      for (const [dx, dy] of dots) {
        g.beginPath();
        g.arc(dx, dy, 8.5, 0, Math.PI * 2);
        g.fill();
      }

      if (isFront) {
        // Rounded white blouse collar tabs
        g.fillStyle = '#fcfafc';
        g.strokeStyle = '#e7d9e1';
        g.lineWidth = 4.5;
        for (const s of [-1, 1]) {
          g.beginPath();
          g.ellipse(256 + s * 50, 42, 54, 32, s * 0.22, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }

        // Subtle center placket + tiny white buttons
        g.fillStyle = 'rgba(255, 247, 250, 0.36)';
        g.fillRect(243, 128, 26, 278);
        for (const by of [188, 258, 328]) {
          g.fillStyle = '#fffafc';
          g.strokeStyle = '#dc9eb8';
          g.lineWidth = 3.5;
          g.beginPath();
          g.arc(256, by, 10, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }
      }

      // Waist transition band
      g.fillStyle = '#e49fb9';
      g.fillRect(0, 404, w, 6);
      const stripeCount = 12;
      const stripeW = w / stripeCount;
      for (let i = 0; i < stripeCount; i++) {
        g.fillStyle = i % 2 === 0 ? '#f6c2d7' : '#fdeaf2';
        g.fillRect(i * stripeW, 410, stripeW + 1, h - 410);
      }
    });

  const torsoFrontTex = makeTorsoTex(true);
  torsoFrontTex.name = 'lumi-torso-front';
  const torsoBackTex = makeTorsoTex(false);
  torsoBackTex.name = 'lumi-torso-back';

  let currentSkinColor = SKIN_HEX;

  const drawThighSkinAndSock = (g: CanvasRenderingContext2D, w: number, h: number, skinHex: string) => {
    const scaleY = h / 512;
    g.fillStyle = skinHex;
    g.fillRect(0, 0, w, Math.round(138 * scaleY));

    // Delicate white lace scalloped top trim on sock
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 8; i++) {
      g.beginPath();
      g.arc(16 + i * 32, 136 * scaleY, 17, 0, Math.PI * 2);
      g.fill();
    }

    // Pastel pink top band on thigh-high sock (aligned cleanly to legDaisy at y = -0.305)
    g.fillStyle = '#f2bfd4';
    g.fillRect(0, Math.round(140 * scaleY), w, Math.round(30 * scaleY));
    g.fillStyle = '#fdeef4';
    g.fillRect(0, Math.round(170 * scaleY), w, Math.round(6 * scaleY));

    // Unified crisp white thigh-high sock body (eliminates thigh/shin seam)
    g.fillStyle = '#faf7f9';
    g.fillRect(0, Math.round(176 * scaleY), w, h - Math.round(176 * scaleY));
    g.fillStyle = '#f2e8ed';
    for (const [dx, dy] of [
      [48, 214], [128, 210], [208, 214],
      [88, 256], [168, 256],
      [48, 304], [128, 298], [208, 304],
      [88, 356], [168, 356],
      [48, 412], [128, 406], [208, 412],
      [88, 466], [168, 466],
    ]) {
      g.beginPath();
      g.arc(dx, dy * scaleY, 6.5, 0, Math.PI * 2);
      g.fill();
    }
  };

  // Continuous thigh-to-ankle leg texture preserving Lumi's lace sock cuff & polka dots seamlessly
  const thighTex = kit.canvasTex(256, 512, (g, w, h) => {
    drawThighSkinAndSock(g, w, h, currentSkinColor);
  });
  thighTex.name = 'lumi-leg-sock-continuous';

  const root = new THREE.Group();
  root.name = 'Lumi';
  const defaultOutfitObjects: THREE.Object3D[] = [];
  const defaultShoeObjects: THREE.Object3D[] = [];
  const defaultSockObjects: THREE.Object3D[] = [];
  const defaultSpec = BODY_PROFILE_SPECS[DEFAULT_BODY_PROFILE];
  const r15Skeleton: R15SkeletonRig = createR15SkeletonRig(root, defaultSpec);

  // ---------------- HIPS & R15 BLOCKY-BEVELED LEGS (total leg height = 1.16) ----------------
  const hips = new THREE.Group();
  hips.name = 'Hips';
  hips.position.y = 1.16;
  root.add(hips);

  const legs: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  legs[0].name = 'LeftUpperLeg';
  legs[1].name = 'RightUpperLeg';
  const knees: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  knees[0].name = 'LeftLowerLeg';
  knees[1].name = 'RightLowerLeg';
  const feet: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  feet[0].name = 'LeftFoot';
  feet[1].name = 'RightFoot';

  const legBodyMeshes: Array<{
    legMesh: THREE.SkinnedMesh;
    legDaisy: THREE.Group;
    shoeUpper: THREE.Mesh;
    sole: THREE.Mesh;
    whiteToe: THREE.Mesh;
    shoeStrap: THREE.Mesh;
  }> = [];
  const skinLegMeshes: THREE.SkinnedMesh[] = [];

  const charSkinMat = track(
    new THREE.MeshStandardMaterial({
      color: SKIN,
      roughness: 0.72,
      metalness: 0.02,
    })
  );

  for (const idx of [0, 1] as const) {
    const s = idx === 0 ? 1 : -1;
    const hipLeg = legs[idx];
    hipLeg.position.set(defaultSpec.legPivotX * s, 0, 0);
    hips.add(hipLeg);

    const legMatSide = kit.softStandard(0xffffff, 0.74, 0.02, thighTex, THREE.FrontSide, fabricBump, 0.006);
    const legMatSkin = charSkinMat;
    const legMatSock = kit.softStandard(SOCK_WHITE, 0.78, 0.02);
    const legGeo = track(createSeamlessDefaultLegGeometry(defaultSpec, idx, r15Skeleton));
    const legMesh = new THREE.SkinnedMesh(legGeo, [
      legMatSide,
      legMatSide,
      legMatSkin,
      legMatSock,
      legMatSide,
      legMatSide,
    ]);
    legMesh.name = idx === 0 ? 'LeftSeamlessLeg' : 'RightSeamlessLeg';
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    legMesh.frustumCulled = false;
    legMesh.userData.exportRole = 'clothing';
    legMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
    attachSkinnedOutline(legMesh, kit.olMat(0.005));
    legMesh.onBeforeRender = () => {
      r15Skeleton.syncFromGroups({ hips, torso, arms, elbows, hands, legs, knees, feet });
    };
    root.add(legMesh);
    defaultOutfitObjects.push(legMesh);

    const skinLegGeo = track(createSeamlessDefaultLegGeometry(defaultSpec, idx, r15Skeleton));
    const skinLegMesh = new THREE.SkinnedMesh(skinLegGeo, charSkinMat);
    skinLegMesh.name = idx === 0 ? 'LeftSkinLeg' : 'RightSkinLeg';
    skinLegMesh.castShadow = true;
    skinLegMesh.receiveShadow = true;
    skinLegMesh.frustumCulled = false;
    skinLegMesh.userData.exportRole = 'body_skin';
    skinLegMesh.visible = false;
    skinLegMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
    attachSkinnedOutline(skinLegMesh, kit.olMat(0.005));
    skinLegMesh.onBeforeRender = () => {
      r15Skeleton.syncFromGroups({ hips, torso, arms, elbows, hands, legs, knees, feet });
    };
    root.add(skinLegMesh);
    skinLegMeshes[idx] = skinLegMesh;

    // Centered white daisy on pink sock band (Detail Kaus Kaki)
    const legDaisy = buildDaisy(kit, 0.78);
    legDaisy.name = idx === 0 ? 'LeftSockDaisy' : 'RightSockDaisy';
    legDaisy.position.set(0, -0.305, defaultSpec.thigh.d * 0.5 + 0.0025);
    legDaisy.userData.exportRole = 'clothing';
    hipLeg.add(legDaisy);
    defaultOutfitObjects.push(legDaisy);

    // Knee pivot preserved in R15 bone hierarchy
    const knee = knees[idx];
    knee.position.set(0, -0.57, 0);
    hipLeg.add(knee);

    // Foot / pastel pink sneaker with white rounded toe panel (Detail Sepatu)
    const foot = feet[idx];
    foot.position.set(0, -0.43, 0);
    knee.add(foot);

    // Pink sneaker body
    const shoeUpper = kit.M(track(kit.RB(0.46, 0.11, 0.495, 0.035, 2)), SHOE_PINK, {
      outline: 0.005,
      roughness: 0.65,
    });
    shoeUpper.name = idx === 0 ? 'LeftShoeUpper' : 'RightShoeUpper';
    shoeUpper.position.set(0, -0.055, 0.01);
    shoeUpper.userData.exportRole = 'clothing';
    foot.add(shoeUpper);
    defaultOutfitObjects.push(shoeUpper);

    // Pastel pink platform sole hitting world y = 0.00
    const sole = kit.M(track(kit.RB(0.48, 0.075, 0.525, 0.032, 2)), SHOE_SOLE_PINK, {
      outline: 0.005,
      roughness: 0.64,
    });
    sole.name = idx === 0 ? 'LeftShoeSole' : 'RightShoeSole';
    sole.position.set(0, -0.122, 0.016);
    sole.userData.exportRole = 'clothing';
    foot.add(sole);
    defaultOutfitObjects.push(sole);

    // Smooth white rounded toe-top panel matching Detail Sepatu
    const dsInit = defaultSpec.defaultShoe;
    const whiteToe = kit.M(
      track(kit.RB(dsInit.upperW * 0.85, dsInit.upperH * 0.71, dsInit.upperD * 0.545, dsInit.upperR * 0.96, 3)),
      BLOUSE_WHITE,
      {
        outline: 0.003,
        roughness: 0.58,
      }
    );
    whiteToe.name = idx === 0 ? 'LeftShoeToe' : 'RightShoeToe';
    whiteToe.position.set(0, -0.048, dsInit.upperD * 0.263);
    whiteToe.userData.exportRole = 'clothing';
    foot.add(whiteToe);
    defaultOutfitObjects.push(whiteToe);

    // Soft pink top arch strap over instep
    const shoeStrap = kit.M(
      track(kit.RB(dsInit.upperW * 0.935, 0.036, 0.075, 0.014, 2)),
      SHOE_PINK,
      {
        roughness: 0.62,
      }
    );
    shoeStrap.name = idx === 0 ? 'LeftShoeStrap' : 'RightShoeStrap';
    shoeStrap.position.set(0, -0.008, 0.03);
    shoeStrap.userData.exportRole = 'clothing';
    foot.add(shoeStrap);
    defaultOutfitObjects.push(shoeStrap);
    defaultShoeObjects.push(shoeUpper, sole, whiteToe, shoeStrap);
    defaultSockObjects.push(legDaisy);

    legBodyMeshes.push({
      legMesh,
      legDaisy,
      shoeUpper,
      sole,
      whiteToe,
      shoeStrap,
    });
  }

  // ---------------- SHORT SOFT-PINK PLEATED SKIRT ----------------
  const skirt = new THREE.Group();
  skirt.name = 'LumiSkirt';
  skirt.position.set(0, 0.03, 0);
  skirt.userData.exportRole = 'clothing';
  hips.add(skirt);
  defaultOutfitObjects.push(skirt);

  const skirtCore = kit.M(track(new THREE.CylinderGeometry(0.45, 0.55, 0.25, 24)), 0xf5c1d6, {
    roughness: 0.78,
    bumpMap: fabricBump,
    bumpScale: 0.006,
  });
  skirtCore.scale.set(defaultSpec.torso.w * 1.11, 1, (defaultSpec.torso.d / 0.5) * 0.65);
  skirtCore.position.y = -0.015;
  skirt.add(skirtCore);

  const pleatCount = 16;
  const pleatGeo = track(kit.RB(0.185, 0.28, 0.052, 0.018, 2));
  const pleatMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < pleatCount; i++) {
    const a = (i / pleatCount) * Math.PI * 2;
    const pleat = kit.M(pleatGeo, i % 2 === 0 ? 0xf6c4d8 : 0xfdeaf2, {
      outline: 0.0025,
      roughness: 0.76,
      bumpMap: fabricBump,
      bumpScale: 0.005,
    });
    const rx = defaultSpec.torso.w * 0.50;
    const rz = defaultSpec.torso.d * 0.59;
    pleat.position.set(Math.sin(a) * rx, -0.018, Math.cos(a) * rz);
    pleat.rotation.y = a;
    pleat.rotation.x = -0.22;
    skirt.add(pleat);
    pleatMeshes.push(pleat);
  }

  // ---------------- R15 PROPORTIONAL TORSO (width = 1.00, height = 1.04) ----------------
  const torso = new THREE.Group();
  torso.name = 'Torso';
  hips.add(torso);

  const torsoSideMat = kit.softStandard(0xf2b2ca, 0.76, 0.02, undefined, THREE.FrontSide, fabricBump, 0.006);
  const torsoTopMat = kit.softStandard(BLOUSE_WHITE, 0.76, 0.02);
  const torsoFrontMat = kit.softStandard(0xffffff, 0.76, 0.02, torsoFrontTex, THREE.FrontSide, fabricBump, 0.006);
  const torsoBackMat = kit.softStandard(0xffffff, 0.76, 0.02, torsoBackTex, THREE.FrontSide, fabricBump, 0.006);
  const torsoGeo = track(createSeamlessTorsoGeometry(defaultSpec, r15Skeleton));
  const torsoMesh = new THREE.SkinnedMesh(torsoGeo, [
    torsoSideMat,
    torsoSideMat,
    torsoTopMat,
    torsoSideMat,
    torsoFrontMat,
    torsoBackMat,
  ]);
  torsoMesh.name = 'TorsoMesh';
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoMesh.frustumCulled = false;
  torsoMesh.userData.exportRole = 'clothing';
  torsoMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
  attachSkinnedOutline(torsoMesh, kit.olMat(0.0045));
  torsoMesh.onBeforeRender = () => {
    r15Skeleton.syncFromGroups({ hips, torso, arms, elbows, hands, legs, knees, feet });
  };
  root.add(torsoMesh);
  defaultOutfitObjects.push(torsoMesh);

  const skinTorsoGeo = track(createSeamlessTorsoGeometry(defaultSpec, r15Skeleton));
  const skinTorsoMesh = new THREE.SkinnedMesh(skinTorsoGeo, charSkinMat);
  skinTorsoMesh.name = 'TorsoSkinMesh';
  skinTorsoMesh.castShadow = true;
  skinTorsoMesh.receiveShadow = true;
  skinTorsoMesh.frustumCulled = false;
  skinTorsoMesh.userData.exportRole = 'body_skin';
  skinTorsoMesh.visible = false;
  skinTorsoMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
  attachSkinnedOutline(skinTorsoMesh, kit.olMat(0.0045));
  skinTorsoMesh.onBeforeRender = () => {
    r15Skeleton.syncFromGroups({ hips, torso, arms, elbows, hands, legs, knees, feet });
  };
  root.add(skinTorsoMesh);

  // Center chest pastel pink bow (Detail Pita)
  const chestBow = buildRibbonBow(kit, RIBBON_PINK, 0xeb9cb8, 0.96);
  chestBow.name = 'ChestBow';
  chestBow.position.set(0, 0.89, defaultSpec.torso.d * 0.5 + 0.014);
  chestBow.userData.exportRole = 'clothing';
  torso.add(chestBow);
  defaultOutfitObjects.push(chestBow);

  // Two round pink strap buttons with soft white ring (Detail Pita)
  const strapButtonNodes: Array<{ s: -1 | 1; ring: THREE.Mesh; core: THREE.Mesh }> = [];
  for (const s of [-1, 1] as const) {
    const btnRing = kit.M(track(kit.SPH(0.036, 12)), BLOUSE_WHITE, { roughness: 0.55 });
    btnRing.name = s === 1 ? 'LeftStrapButtonRing' : 'RightStrapButtonRing';
    btnRing.scale.set(1, 1, 0.52);
    btnRing.position.set(defaultSpec.torso.w * 0.245 * s, 0.80, defaultSpec.torso.d * 0.5 + 0.008);
    btnRing.userData.exportRole = 'clothing';
    torso.add(btnRing);
    defaultOutfitObjects.push(btnRing);

    const btnCore = kit.M(track(kit.SPH(0.028, 12)), 0xef9cb8, { outline: 0.002, roughness: 0.5 });
    btnCore.name = s === 1 ? 'LeftStrapButtonCore' : 'RightStrapButtonCore';
    btnCore.scale.set(1, 1, 0.62);
    btnCore.position.set(defaultSpec.torso.w * 0.245 * s, 0.80, defaultSpec.torso.d * 0.5 + 0.018);
    btnCore.userData.exportRole = 'clothing';
    torso.add(btnCore);
    defaultOutfitObjects.push(btnCore);

    strapButtonNodes.push({ s, ring: btnRing, core: btnCore });
  }

  // 3 white daisies on front waist & 3 on back waist (Detail Bunga & Belakang)
  const waistDaisyNodes: Array<{ xNorm: number; front: THREE.Group; back: THREE.Group }> = [];
  for (const x of [-0.25, 0, 0.25]) {
    const df = buildDaisy(kit, 0.98);
    df.name = `FrontWaistDaisy_${x}`;
    df.position.set(x * defaultSpec.torso.w, 0.21, defaultSpec.torso.d * 0.5 + 0.012);
    df.userData.exportRole = 'clothing';
    torso.add(df);
    defaultOutfitObjects.push(df);

    const db = buildDaisy(kit, 0.92);
    db.name = `BackWaistDaisy_${x}`;
    db.position.set(x * defaultSpec.torso.w, 0.21, -(defaultSpec.torso.d * 0.5 + 0.012));
    db.rotation.y = Math.PI;
    db.userData.exportRole = 'clothing';
    torso.add(db);
    defaultOutfitObjects.push(db);

    waistDaisyNodes.push({ xNorm: x, front: df, back: db });
  }

  // ---------------- R15 BLOCKY-BEVELED ARMS WITH FLUSH SHORT SLEEVES ----------------
  const arms: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  arms[0].name = 'LeftUpperArm';
  arms[1].name = 'RightUpperArm';
  const elbows: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  elbows[0].name = 'LeftLowerArm';
  elbows[1].name = 'RightLowerArm';
  const hands: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  hands[0].name = 'LeftHand';
  hands[1].name = 'RightHand';

  const armBodyMeshes: Array<{
    armMesh: THREE.SkinnedMesh;
    sleeveCap: THREE.Mesh;
    sleeveCuff: THREE.Mesh;
    thumb: THREE.Mesh;
  }> = [];

  for (const idx of [0, 1] as const) {
    const s = idx === 0 ? 1 : -1;
    const arm = arms[idx];
    arm.position.set(defaultSpec.armPivotX * s, 1.03, 0);
    torso.add(arm);

    const initSleevePad = 0.012;
    const initArmTopLy = defaultSpec.upperArm.y + defaultSpec.upperArm.h * 0.5;
    const initSleeveH = 0.24;
    const initSleeveTopLy = initArmTopLy + initSleevePad * 0.5;
    const initSleeveR = Math.min(defaultSpec.upperArm.r + initSleevePad * 0.5, 0.032);
    // Flush straight white short sleeve hugging upper arm surface cleanly (zero gap / protruding ledge)
    const sleeveCap = kit.M(
      track(
        kit.RB(
          defaultSpec.upperArm.w + initSleevePad,
          initSleeveH,
          defaultSpec.upperArm.d + initSleevePad,
          initSleeveR,
          2
        )
      ),
      BLOUSE_WHITE,
      {
        outline: 0.0035,
        roughness: 0.78,
        bumpMap: fabricBump,
        bumpScale: 0.005,
      }
    );
    sleeveCap.name = idx === 0 ? 'LeftSleeveCap' : 'RightSleeveCap';
    sleeveCap.position.set(0, initSleeveTopLy - initSleeveH * 0.5, 0);
    sleeveCap.userData.exportRole = 'clothing';
    arm.add(sleeveCap);
    defaultOutfitObjects.push(sleeveCap);

    const initCuffH = 0.028;
    const sleeveCuff = kit.M(
      track(
        kit.RB(
          defaultSpec.upperArm.w + initSleevePad + 0.002,
          initCuffH,
          defaultSpec.upperArm.d + initSleevePad + 0.002,
          initSleeveR + 0.001,
          2
        )
      ),
      0xf7ecf1,
      {
        roughness: 0.78,
      }
    );
    sleeveCuff.name = idx === 0 ? 'LeftSleeveCuff' : 'RightSleeveCuff';
    sleeveCuff.position.set(0, initSleeveTopLy - initSleeveH - initCuffH * 0.35, 0);
    sleeveCuff.userData.exportRole = 'clothing';
    arm.add(sleeveCuff);
    defaultOutfitObjects.push(sleeveCuff);

    const elbow = elbows[idx];
    elbow.position.set(0, -0.51, 0);
    arm.add(elbow);

    const hand = hands[idx];
    hand.position.set(0, -0.435, 0);
    elbow.add(hand);

    // Continuous seamless skinned arm from shoulder -> elbow -> forearm -> wrist -> hand palm
    const armGeo = track(createSeamlessArmGeometry(defaultSpec, idx, r15Skeleton));
    const armMesh = new THREE.SkinnedMesh(armGeo, charSkinMat);
    armMesh.name = idx === 0 ? 'LeftSeamlessArm' : 'RightSeamlessArm';
    armMesh.castShadow = true;
    armMesh.receiveShadow = true;
    armMesh.frustumCulled = false;
    armMesh.userData.exportRole = 'body_skin';
    armMesh.bind(r15Skeleton.skeleton, new THREE.Matrix4());
    attachSkinnedOutline(armMesh, kit.olMat(0.005));
    armMesh.onBeforeRender = () => {
      r15Skeleton.syncFromGroups({ hips, torso, arms, elbows, hands, legs, knees, feet });
    };
    root.add(armMesh);

    const thumb = kit.M(track(kit.RB(0.105, 0.135, 0.125, 0.028, 2)), SKIN, {
      material: charSkinMat,
    });
    thumb.name = idx === 0 ? 'LeftThumbMesh' : 'RightThumbMesh';
    thumb.position.set(-0.135 * s, -0.068, 0.135);
    thumb.userData.exportRole = 'body_skin';
    hand.add(thumb);

    armBodyMeshes.push({
      armMesh,
      sleeveCap,
      sleeveCuff,
      thumb,
    });
  }

  // ---------------- R15 PROPORTIONAL HEAD (tanpa leher, menyentuh torso, pivot tetap aktif) ----------------
  const head = new THREE.Group();
  head.name = 'Head';
  head.position.y = 1.005;
  torso.add(head);

  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = faceCanvas.height = 1024;
  const faceTex = track(new THREE.CanvasTexture(faceCanvas));
  faceTex.name = 'face-front';
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 8;

  const skinMat = charSkinMat;
  const faceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.02,
      map: faceTex,
    })
  );
  let activeHeadGeo: THREE.BufferGeometry = createHeadGeometry(DEFAULT_HEAD_CONFIG);
  const initialMetrics = getHeadMetrics(DEFAULT_HEAD_CONFIG);
  const headMesh = new THREE.Mesh(activeHeadGeo, [
    skinMat,
    skinMat,
    skinMat,
    skinMat,
    faceMat,
    skinMat,
  ]);
  headMesh.name = 'HeadMesh';
  headMesh.position.y = initialMetrics.centerY;
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headMesh.userData.exportRole = 'head';
  head.add(headMesh);

  // Comic expression accent sprite beside upper-right head (Terkejut / Bingung / Marah / Panik / Takut)
  const accentCanvas = document.createElement('canvas');
  accentCanvas.width = accentCanvas.height = 128;
  const accentTex = track(new THREE.CanvasTexture(accentCanvas));
  accentTex.colorSpace = THREE.SRGBColorSpace;
  const accentMat = track(
    new THREE.SpriteMaterial({
      map: accentTex,
      transparent: true,
      depthTest: true,
    })
  );
  const accentSprite = new THREE.Sprite(accentMat);
  accentSprite.position.set(0.62, 0.76, 0.34);
  accentSprite.scale.set(0.32, 0.32, 1);
  accentSprite.visible = false;
  head.add(accentSprite);

  let currentHeadConfig: HeadConfig = sanitizeHeadConfig(DEFAULT_HEAD_CONFIG);
  let currentFaceStyle: FaceStyleId = DEFAULT_FACE_STYLE;
  let currentEyeConfig: EyeCustomConfig = sanitizeEyeCustomConfig(DEFAULT_EYE_CUSTOM_CONFIG);
  let currentExpressionKey: ExpressionKey = 'netral';
  let currentExpressionIntensity = 1.0;
  let isSpeaking = false;
  let lipSyncOverride: { active: boolean; mouthOpen: number; mouthO: number; mouthSmile: number } | null = null;
  let autoBlinkEnabled = true;
  let userGazeX = 0;
  let userGazeY = 0;
  let blinkPhase = -1; // -1 inactive, 0..1 active blink cycle
  let nextBlinkTimer = 2.8;

  const currentAnim: FaceAnimState = cloneAnimState(getExpressionPreset('netral').target);
  const targetAnim: FaceAnimState = cloneAnimState(getExpressionPreset('netral').target);
  const renderAnim: FaceAnimState = cloneAnimState(currentAnim);

  const renderFaceNow = (state: FaceAnimState) => {
    const ctx = faceCanvas.getContext('2d');
    if (ctx) drawLumiFaceFromState(ctx, currentFaceStyle, state, currentEyeConfig, currentSkinColor, currentHeadConfig.width / currentHeadConfig.height);
    faceTex.needsUpdate = true;
  };

  // Standard Expressions V2: never display comic symbols beside head
  const applyAccent = (_accent?: FaceParams['accent']) => {
    accentSprite.visible = false;
  };

  const composeRenderState = (elapsedSec: number) => {
    Object.assign(renderAnim, currentAnim);

    // Apply user gaze offset combined smoothly with expression gaze
    renderAnim.gazeX = Math.max(-1, Math.min(1, currentAnim.gazeX + userGazeX));
    renderAnim.gazeY = Math.max(-1, Math.min(1, currentAnim.gazeY + userGazeY));

    // Apply natural blink closure preserving active eye design
    if (blinkPhase >= 0 && blinkPhase <= 1 && renderAnim.lidOpen > 0.14) {
      const blinkWave = Math.sin(blinkPhase * Math.PI); // smooth 0 -> 1 -> 0
      renderAnim.lidOpen = renderAnim.lidOpen * (1 - blinkWave * 0.96);
      renderAnim.closedCurve = renderAnim.closedCurve * (1 - blinkWave * 0.5);
    }

    if (isNpcFace(currentFaceStyle)) {
      animateNpcFace(renderAnim, currentExpressionKey, elapsedSec, currentExpressionIntensity, !!lipSyncOverride?.active);
    }
    if (lipSyncOverride?.active) {
      // Deterministic audio-driven mouth parameters preserving eyes, brows, and active expression
      if (lipSyncOverride.mouthOpen <= 0.01) {
        renderAnim.mouthOpen = 0;
        renderAnim.mouthO = 0;
      } else {
        const scale = Math.max(0.25, currentExpressionIntensity);
        renderAnim.mouthOpen = Math.min(0.95, lipSyncOverride.mouthOpen * scale);
        renderAnim.mouthO = Math.min(0.65, lipSyncOverride.mouthO * scale);
        renderAnim.mouthSmile = lipSyncOverride.mouthSmile;
      }
      return;
    }

    // Fallback syllable rhythm for standalone 'berbicara' expression preview when no episode cue overrides
    if (isSpeaking && currentExpressionIntensity > 0.02) {
      const syll1 = Math.max(0, Math.sin(elapsedSec * 12.5));
      const syll2 = Math.max(0, Math.sin(elapsedSec * 7.8 + 1.1));
      const vowel = (0.20 + syll1 * 0.58 + syll2 * 0.22) * currentExpressionIntensity;
      renderAnim.mouthOpen = Math.min(0.95, vowel);
      renderAnim.mouthO = Math.max(0, Math.sin(elapsedSec * 4.4)) * 0.32 * currentExpressionIntensity;
      renderAnim.mouthSmile = 0.42 + (Math.sin(elapsedSec * 3.1) * 0.22 - 0.07) * currentExpressionIntensity;
    }
  };

  const setExpressionPreset = (key: ExpressionKey, immediate = false, intensity?: number) => {
    const preset = getExpressionPreset(key);
    currentExpressionKey = preset.key;
    if (typeof intensity === 'number' && Number.isFinite(intensity)) {
      currentExpressionIntensity = Math.max(0, Math.min(1, intensity));
    }
    isSpeaking = Boolean(preset.speaking);
    const blended = blendExpressionAnimState(preset.target, currentExpressionIntensity);
    Object.assign(targetAnim, blended);
    applyAccent(preset.accent);
    if (immediate) {
      Object.assign(currentAnim, blended);
      composeRenderState(0);
      renderFaceNow(renderAnim);
    }
  };

  const setExpressionIntensity = (intensity: number) => {
    const safe = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
    currentExpressionIntensity = safe;
    const preset = getExpressionPreset(currentExpressionKey);
    const blended = blendExpressionAnimState(preset.target, safe);
    Object.assign(targetAnim, blended);
  };

  const setLipSyncState = (lip: LipSyncState | null) => {
    if (!lip || !lip.active) {
      lipSyncOverride = null;
      composeRenderState(lip?.elapsedSec ?? 0);
      renderFaceNow(renderAnim);
      return;
    }
    lipSyncOverride = {
      active: true,
      mouthOpen: Math.max(0, Math.min(1, lip.mouthOpen ?? 0)),
      mouthO: Math.max(0, Math.min(1, lip.mouthO ?? 0)),
      mouthSmile: Math.max(0, Math.min(1, lip.mouthSmile ?? 0.3)),
    };
    composeRenderState(lip.elapsedSec ?? 0);
    renderFaceNow(renderAnim);
  };

  const setFace = (opts: FaceParams = {}) => {
    if (opts.faceStyle) {
      currentFaceStyle = sanitizeFaceStyle(opts.faceStyle);
    }
    const next = faceParamsToAnimState(opts);
    isSpeaking = opts.mouth === 'talk';
    Object.assign(targetAnim, next);
    Object.assign(currentAnim, next);
    applyAccent('none');
    composeRenderState(0);
    renderFaceNow(renderAnim);
  };

  const setFaceStyle = (style: FaceStyleId) => {
    currentFaceStyle = sanitizeFaceStyle(style);
    composeRenderState(0);
    renderFaceNow(renderAnim);
  };

  const setFaceConfig = (style: FaceStyleId, custom: EyeCustomConfig) => {
    currentFaceStyle = sanitizeFaceStyle(style);
    currentEyeConfig = sanitizeEyeCustomConfig(custom);
    composeRenderState(0);
    renderFaceNow(renderAnim);
  };

  const setGaze = (gx: number, gy: number) => {
    userGazeX = Math.max(-1, Math.min(1, gx));
    userGazeY = Math.max(-1, Math.min(1, gy));
    composeRenderState(0);
    renderFaceNow(renderAnim);
  };

  const triggerBlink = () => {
    if (blinkPhase < 0 && targetAnim.lidOpen > 0.14) {
      blinkPhase = 0;
    }
  };

  const setAutoBlink = (enabled: boolean) => {
    autoBlinkEnabled = enabled;
    if (!enabled) blinkPhase = -1;
  };

  const ANIM_KEYS: Array<keyof FaceAnimState> = [
    'lidOpen', 'closedCurve', 'upperDroop', 'lowerSquint',
    'irisScale', 'pupilScale', 'tearAmount',
    'browHeight', 'browTilt', 'browAsym',
    'blushLevel', 'blushLines',
    'mouthSmile', 'mouthOpen', 'mouthO', 'mouthWavy', 'mouthFlat',
    'mouthPinch', 'mouthSmirk', 'winkAmount', 'paleFactor',
    'gazeX', 'gazeY',
  ];

  const updateFace = (dt: number, elapsedSec: number): boolean => {
    const safeDt = Math.min(0.25, Math.max(0.001, dt));
    let settling = false;

    for (const k of ANIM_KEYS) {
      const cur = currentAnim[k];
      const tgt = targetAnim[k];
      const diff = Math.abs(tgt - cur);
      if (diff > 0.003) {
        currentAnim[k] = THREE.MathUtils.damp(cur, tgt, 16, safeDt);
        settling = true;
      } else if (diff > 0) {
        currentAnim[k] = tgt;
      }
    }

    if (autoBlinkEnabled && targetAnim.lidOpen > 0.14) {
      if (blinkPhase < 0) {
        nextBlinkTimer -= safeDt;
        if (nextBlinkTimer <= 0) {
          blinkPhase = 0;
          nextBlinkTimer = 3.2 + (Math.sin(elapsedSec * 1.7) * 0.5 + 0.5) * 2.4;
        }
      }
    }

    let blinking = false;
    if (blinkPhase >= 0) {
      blinkPhase += safeDt / 0.19;
      if (blinkPhase >= 1) {
        blinkPhase = -1;
      } else {
        blinking = true;
      }
    }

    const npcMotion = isNpcFace(currentFaceStyle) &&
      (currentExpressionKey === 'tertawa' || currentExpressionKey === 'berkedip');
    const active = settling || blinking || isSpeaking || npcMotion || (isNpcFace(currentFaceStyle) && blinkPhase < 0 && renderAnim.lidOpen !== currentAnim.lidOpen);
    if (active) {
      composeRenderState(elapsedSec);
      renderFaceNow(renderAnim);
    }
    return active;
  };

  // Initialize crisp 1024x1024 default face immediately
  setExpressionPreset(currentExpressionKey);
  Object.assign(currentAnim, targetAnim);
  composeRenderState(0);
  renderFaceNow(renderAnim);

  // ---------------- DYNAMIC HEAD, EXTERNAL GLB HAIR ONLY & OPTIONAL ACCESSORIES ----------------
  const hairAnchor = new THREE.Group();
  hairAnchor.name = 'HairAnchor';
  head.add(hairAnchor);

  const braids: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];

  let currentAccessories: BuiltAccessoriesResult | null = null;
  let mountedExternalRoot: THREE.Group | null = null;
  let mountedExternalAccessoryRoot: THREE.Group | null = null;
  let mountedExternalAccessoryParent: THREE.Group | null = null;
  let lastExternalAccessory: {
    asset: LoadedExternalAccessoryAsset | null;
    config: ExternalAccessoryConfig;
  } | null = null;

  let lastPose: PoseParams = {};
  let outlineVisible = false;
  let currentBodyProfile: BodyProfileId = DEFAULT_BODY_PROFILE;
  let currentOutfitId: OutfitId = DEFAULT_OUTFIT_ID;
  let currentOutfitFitting: OutfitFittingConfig = { ...DEFAULT_OUTFIT_FITTING };
  let mountedOutfitHandle: MountedClothingHandle | null = null;
  let mountedCustomClothingHandle: MountedExternalClothingHandle | null = null;
  interface CachedSlotMount {
    sig: string;
    handles: MountedClothingHandle[];
    customHandles: MountedExternalClothingHandle[];
    nodes: THREE.Object3D[];
  }
  const mountedSlotCache = new Map<string, CachedSlotMount>();
  let mountedMixMatchHandles: MountedClothingHandle[] = [];
  let mountedMixMatchCustomHandles: MountedExternalClothingHandle[] = [];
  let activeOutfitNodes: THREE.Object3D[] = [];
  let lastExternalClothing: {
    asset: LoadedExternalClothingAsset | null;
    fit?: Partial<CustomClothingFitConfig> | null;
  } | null = null;
  const proceduralTexCache = new Map<ProceduralOutfitId, ProceduralOutfitTextureSet>();
  const MAX_PROCEDURAL_TEX_CACHE = 4;
  let mountedSlotOriginIds = new Set<ProceduralOutfitId>();

  const getOrCreateProceduralTex = (id: ProceduralOutfitId): ProceduralOutfitTextureSet => {
    const cached = getLruMap(proceduralTexCache, id);
    if (cached) return cached;
    const created = createProceduralOutfitTextureSet(kit, id);
    setLruMap(proceduralTexCache, id, created, MAX_PROCEDURAL_TEX_CACHE, {
      isProtected: (k) => k === currentOutfitId || mountedSlotOriginIds.has(k),
      onEvict: (_k, tex) => tex.dispose(),
    });
    return created;
  };

  const clearMixMatchHandles = () => {
    mountedSlotOriginIds = new Set<ProceduralOutfitId>();
    for (const entry of mountedSlotCache.values()) {
      for (const h of entry.handles) h.dispose();
      for (const h of entry.customHandles) h.dispose();
    }
    mountedSlotCache.clear();
    for (const h of mountedMixMatchHandles) h.dispose();
    mountedMixMatchHandles = [];
    for (const h of mountedMixMatchCustomHandles) h.dispose();
    mountedMixMatchCustomHandles = [];
  };

  const swapMeshGeometry = (mesh: THREE.Mesh, nextGeo: THREE.BufferGeometry) => {
    const prevGeo = mesh.geometry;
    mesh.geometry = nextGeo;
    for (const child of mesh.children) {
      if (child.userData?.ol && child instanceof THREE.Mesh) {
        child.geometry = nextGeo;
      }
    }
    if (prevGeo && prevGeo !== nextGeo) {
      prevGeo.dispose();
    }
  };

  const applyOutlineState = () => {
    root.traverse((obj) => {
      if (obj.userData?.ol) {
        obj.visible = outlineVisible;
      }
    });
  };

  const applyBodyGeometrySpec = (profile: BodyProfileId) => {
    const safeProfile = sanitizeBodyProfile(profile);
    currentBodyProfile = safeProfile;
    const spec = BODY_PROFILE_SPECS[safeProfile];

    r15Skeleton.recalculateRestInverses(spec);

    // 1. Continuous seamless torso skinned geometry + flush torso outfit details
    swapMeshGeometry(
      torsoMesh,
      track(createSeamlessTorsoGeometry(spec, r15Skeleton))
    );
    swapMeshGeometry(
      skinTorsoMesh,
      track(createSeamlessTorsoGeometry(spec, r15Skeleton))
    );
    chestBow.position.set(0, 0.89, spec.torso.d * 0.5 + 0.014);
    for (const btn of strapButtonNodes) {
      btn.ring.position.set(spec.torso.w * 0.245 * btn.s, 0.80, spec.torso.d * 0.5 + 0.008);
      btn.core.position.set(spec.torso.w * 0.245 * btn.s, 0.80, spec.torso.d * 0.5 + 0.018);
    }
    for (const dNode of waistDaisyNodes) {
      dNode.front.position.set(dNode.xNorm * spec.torso.w, 0.21, spec.torso.d * 0.5 + 0.012);
      dNode.back.position.set(dNode.xNorm * spec.torso.w, 0.21, -(spec.torso.d * 0.5 + 0.012));
    }
    skirtCore.scale.set(spec.torso.w * 1.11, 1, (spec.torso.d / 0.5) * 0.65);
    for (let i = 0; i < pleatMeshes.length; i++) {
      const a = (i / pleatCount) * Math.PI * 2;
      pleatMeshes[i].position.set(
        Math.sin(a) * spec.torso.w * 0.50,
        -0.018,
        Math.cos(a) * spec.torso.d * 0.59
      );
    }

    // 2. Continuous seamless arms (shoulder -> elbow -> forearm -> wrist -> hand) + flush sleeves
    const sleevePad = 0.012;
    const armTopLy = spec.upperArm.y + spec.upperArm.h * 0.5;
    const sleeveH = 0.24;
    const sleeveTopLy = armTopLy + sleevePad * 0.5;
    const sleeveR = Math.min(spec.upperArm.r + sleevePad * 0.5, 0.032);
    const cuffH = 0.028;
    for (const idx of [0, 1] as const) {
      const s = idx === 0 ? 1 : -1;
      arms[idx].position.set(spec.armPivotX * s, 1.03, 0);

      const ab = armBodyMeshes[idx];
      swapMeshGeometry(
        ab.sleeveCap,
        track(kit.RB(spec.upperArm.w + sleevePad, sleeveH, spec.upperArm.d + sleevePad, sleeveR, 2))
      );
      ab.sleeveCap.position.set(0, sleeveTopLy - sleeveH * 0.5, 0);

      swapMeshGeometry(
        ab.sleeveCuff,
        track(
          kit.RB(
            spec.upperArm.w + sleevePad + 0.002,
            cuffH,
            spec.upperArm.d + sleevePad + 0.002,
            sleeveR + 0.001,
            2
          )
        )
      );
      ab.sleeveCuff.position.set(0, sleeveTopLy - sleeveH - cuffH * 0.35, 0);

      swapMeshGeometry(
        ab.armMesh,
        track(createSeamlessArmGeometry(spec, idx, r15Skeleton))
      );

      swapMeshGeometry(
        ab.thumb,
        track(kit.RB(spec.thumb.w, spec.thumb.h, spec.thumb.d, spec.thumb.r, 2))
      );
      ab.thumb.position.set(-spec.thumb.xOffset * s, spec.thumb.y, spec.thumb.z);

      // 3. Continuous seamless legs (hip -> knee -> shin -> ankle tuck) + shoes
      legs[idx].position.set(spec.legPivotX * s, 0, 0);
      const lb = legBodyMeshes[idx];

      swapMeshGeometry(
        lb.legMesh,
        track(createSeamlessDefaultLegGeometry(spec, idx, r15Skeleton))
      );
      if (skinLegMeshes[idx]) {
        swapMeshGeometry(
          skinLegMeshes[idx],
          track(createSeamlessDefaultLegGeometry(spec, idx, r15Skeleton))
        );
      }
      lb.legDaisy.position.set(0, -0.305, spec.thigh.d * 0.5 + 0.0025);

      const ds = spec.defaultShoe;
      swapMeshGeometry(
        lb.shoeUpper,
        track(kit.RB(ds.upperW, ds.upperH, ds.upperD, ds.upperR, 2))
      );
      swapMeshGeometry(
        lb.sole,
        track(kit.RB(ds.soleW, ds.soleH, ds.soleD, ds.soleR, 2))
      );
      swapMeshGeometry(
        lb.whiteToe,
        track(kit.RB(ds.upperW * 0.85, ds.upperH * 0.71, ds.upperD * 0.545, ds.upperR * 0.96, 3))
      );
      lb.whiteToe.position.set(0, -0.048, ds.upperD * 0.263);
      swapMeshGeometry(
        lb.shoeStrap,
        track(kit.RB(ds.upperW * 0.935, 0.036, 0.075, 0.014, 2))
      );
    }

    r15Skeleton.syncFromGroups({ hips, torso, arms, elbows, hands, legs, knees, feet });
  };

  const setOutfit = (
    outfitId: OutfitId,
    fitting?: Partial<OutfitFittingConfig>,
    bodyProfileOverride?: BodyProfileId,
    externalClothing?: {
      asset: LoadedExternalClothingAsset | null;
      fit?: Partial<CustomClothingFitConfig> | null;
    } | null
  ) => {
    const safeId = sanitizeOutfitId(outfitId);
    const safeFit = sanitizeOutfitFitting(fitting ?? currentOutfitFitting);
    if (bodyProfileOverride) {
      const nextBody = sanitizeBodyProfile(bodyProfileOverride);
      if (nextBody !== currentBodyProfile) {
        applyBodyGeometrySpec(nextBody);
      }
    }
    currentOutfitId = safeId;
    currentOutfitFitting = safeFit;
    if (externalClothing !== undefined) {
      lastExternalClothing = externalClothing;
    }

    clearMixMatchHandles();
    activeOutfitNodes = [];
    if (mountedOutfitHandle) {
      mountedOutfitHandle.dispose();
      mountedOutfitHandle = null;
    }
    if (mountedCustomClothingHandle) {
      mountedCustomClothingHandle.dispose();
      mountedCustomClothingHandle = null;
    }

    const useDefaultLumiOutfit = safeId === 'lumi_pastel_default';
    const isProcedural = isProceduralOutfitId(safeId);
    const showBareSkin = !useDefaultLumiOutfit && !isProcedural;
    for (const obj of defaultOutfitObjects) {
      obj.visible = useDefaultLumiOutfit;
    }
    skinTorsoMesh.visible = showBareSkin;
    for (const sl of skinLegMeshes) {
      sl.visible = showBareSkin;
    }

    if (isProcedural) {
      const texSet = getOrCreateProceduralTex(safeId);
      texSet.setSkinColor(currentSkinColor);
      mountedOutfitHandle = mountProceduralOutfitOnBones(
        kit,
        texSet,
        safeId,
        { hips, torso, head, arms, elbows, hands, legs, knees, feet },
        safeFit,
        true,
        currentBodyProfile,
        r15Skeleton,
        root
      );
      activeOutfitNodes = mountedOutfitHandle.nodes ? [...mountedOutfitHandle.nodes] : [];
    } else if (isCustomClothingId(safeId)) {
      const extSource = externalClothing !== undefined ? externalClothing : lastExternalClothing;
      if (extSource?.asset) {
        mountedCustomClothingHandle = mountAutoFittedClothingOnRig(
          extSource.asset,
          extSource.fit,
          currentBodyProfile,
          r15Skeleton,
          root,
          { hips, torso, arms, elbows, hands, legs, knees, feet },
          true,
          kit.olMat(0.004)
        );
        activeOutfitNodes = [mountedCustomClothingHandle.group];
      }
    } else {
      activeOutfitNodes = defaultOutfitObjects.filter((o) => o.visible);
    }

    applyOutlineState();
    pose(lastPose);
  };

  let compositionSeq = 0;

  const setOutfitComposition: NonNullable<CharacterRig['setOutfitComposition']> = async (opts) => {
    const mySeq = ++compositionSeq;
    const {
      composition,
      catalogById,
      bodyType,
      bodyProfile: bodyProfileOverride,
      fitV2Map = {},
      externalAssetsById,
      materialOverride,
    } = opts;
    const {
      resolveLayeredSlots,
      resolveSmartFitV2ForBodyType,
      smartFitV2ToLegacyOutfitFitting,
    } = await import('./clothingCatalog');
    const { smartFitV2ToCustomClothingFit } = await import('./gltfClothingLoader');
    if (mySeq !== compositionSeq) return;

    if (bodyProfileOverride) {
      const nextBody = sanitizeBodyProfile(bodyProfileOverride);
      if (nextBody !== currentBodyProfile) applyBodyGeometrySpec(nextBody);
    }

    if (composition.mode === 'full_outfit') {
      const baseId = sanitizeOutfitId(composition.baseOutfitId);
      const fitV2 = resolveSmartFitV2ForBodyType(baseId, bodyType, fitV2Map);
      const extAsset = externalAssetsById?.get(baseId) ?? lastExternalClothing?.asset ?? null;
      setOutfit(
        baseId,
        fitV2.autoFitted || fitV2.approved ? smartFitV2ToLegacyOutfitFitting(fitV2) : currentOutfitFitting,
        currentBodyProfile,
        extAsset
          ? {
              asset: extAsset,
              fit: smartFitV2ToCustomClothingFit(fitV2, lastExternalClothing?.fit ?? {}),
            }
          : undefined
      );
      if (activeOutfitNodes.length > 0) {
        const effOverride = materialOverride ?? composition.materialOverrides?.[baseId] ?? null;
        applyClothingMaterialOverride(activeOutfitNodes, effOverride);
        if (
          fitV2.positionX !== 0 ||
          fitV2.positionY !== 0 ||
          fitV2.positionZ !== 0 ||
          fitV2.rotationX !== 0 ||
          fitV2.rotationY !== 0 ||
          fitV2.rotationZ !== 0
        ) {
          applySmartFitV2ToNodes(activeOutfitNodes, fitV2);
        }
      }
      return;
    }

    // Mix & Match layered mounting with SLOT-LEVEL DIFF CACHE (zero rebuild for unchanged slots!)
    if (mountedOutfitHandle) {
      mountedOutfitHandle.dispose();
      mountedOutfitHandle = null;
    }
    if (mountedCustomClothingHandle) {
      mountedCustomClothingHandle.dispose();
      mountedCustomClothingHandle = null;
    }

    const layers = resolveLayeredSlots(composition, catalogById);
    const hasInnerOrTop = layers.some((l) => l.slot === 'top' || l.slot === 'inner_top');
    const keepLumiBase = Boolean(
      composition.keepBaseOutfit && composition.baseOutfitId === 'lumi_pastel_default'
    );
    const hasCustomShoeLayer = layers.some((l) => l.slot === 'footwear');
    const hasSockLayer = layers.some((l) => l.slot === 'socks');

    if (keepLumiBase) {
      for (const obj of defaultOutfitObjects) obj.visible = true;
      if (composition.barefoot || hasCustomShoeLayer) {
        for (const s of defaultShoeObjects) s.visible = false;
      }
      if (!hasSockLayer && composition.slots.socks === undefined && defaultSockObjects.length > 0) {
        // Keep Lumi's original socks visible unless user explicitly removed socks
        for (const sk of defaultSockObjects) sk.visible = true;
      }
      skinTorsoMesh.visible = false;
      for (const sl of skinLegMeshes) sl.visible = false;
    } else {
      for (const obj of defaultOutfitObjects) obj.visible = false;
      skinTorsoMesh.visible = true;
      for (const sl of skinLegMeshes) sl.visible = true;
      // Show Lumi daisy socks only if user explicitly selected the socks slot
      if (hasSockLayer) {
        const sockAsset = layers.find((l) => l.slot === 'socks')?.asset;
        if (sockAsset?.id === 'builtin_sock_lumi_daisy') {
          for (const sk of defaultSockObjects) sk.visible = true;
        }
      }
    }

    mountedSlotOriginIds = new Set<ProceduralOutfitId>();
    for (const layer of layers) {
      if (layer.asset.originOutfitId && isProceduralOutfitId(layer.asset.originOutfitId)) {
        mountedSlotOriginIds.add(layer.asset.originOutfitId);
      }
    }
    const desiredSlots = new Set<string>();
    const nextActiveNodes: THREE.Object3D[] = keepLumiBase
      ? defaultOutfitObjects.filter((o) => o.visible)
      : [];

    for (const layer of layers) {
      const { slot, asset } = layer;
      if (asset.builtinAccessoryKey) continue;
      if (slot === 'socks' && asset.id === 'builtin_sock_lumi_daisy') continue;
      if (slot === 'footwear' && composition.barefoot) continue;

      desiredSlots.add(slot);
      const fitV2 = resolveSmartFitV2ForBodyType(asset.id, bodyType, fitV2Map, asset.defaultFitting);
      const legacyFit = smartFitV2ToLegacyOutfitFitting(fitV2);
      if (asset.originOutfitId && isProceduralOutfitId(asset.originOutfitId)) {
        mountedSlotOriginIds.add(asset.originOutfitId);
      }
      const partOverride =
        composition.materialOverrides?.[asset.id] ?? materialOverride ?? null;
      const clearanceBump =
        asset.proceduralPart === 'outerwear' && hasInnerOrTop
          ? Math.max(0.022, fitV2.clearance)
          : 0;
      const extAsset = externalAssetsById?.get(asset.id);

      const sig = JSON.stringify({
        id: asset.id,
        origin: asset.originOutfitId ?? '',
        part: asset.proceduralPart ?? '',
        body: currentBodyProfile,
        ext: extAsset ? extAsset.fileName : '',
        skin: currentSkinColor,
        fit: [
          legacyFit.shirtOversize,
          legacyFit.shirtLength,
          legacyFit.sleeveSpread,
          legacyFit.jeansBaggy,
          legacyFit.hemStack,
          legacyFit.shoeScale,
        ],
        clear: clearanceBump,
      });

      const cached = mountedSlotCache.get(slot);
      if (cached && cached.sig === sig) {
        // Reuse mounted slot directly — just update non-destructive material/manual transforms!
        if (cached.nodes.length > 0) {
          applyClothingMaterialOverride(cached.nodes, partOverride);
          applySmartFitV2ToNodes(cached.nodes, fitV2);
          nextActiveNodes.push(...cached.nodes);
        }
        continue;
      }

      // Dispose ONLY the changed slot before remounting it
      if (cached) {
        for (const h of cached.handles) h.dispose();
        for (const h of cached.customHandles) h.dispose();
        mountedSlotCache.delete(slot);
      }

      if (extAsset) {
        const handle = mountAutoFittedClothingOnRig(
          extAsset,
          smartFitV2ToCustomClothingFit(fitV2, {
            garmentScope:
              slot === 'bottom'
                ? 'bottom'
                : slot === 'footwear'
                ? 'shoe'
                : slot === 'top' || slot === 'outerwear'
                ? 'top'
                : 'full_outfit',
          }),
          currentBodyProfile,
          r15Skeleton,
          root,
          { hips, torso, arms, elbows, hands, legs, knees, feet },
          true,
          kit.olMat(0.004)
        );
        if (partOverride) applyClothingMaterialOverride([handle.group], partOverride);
        applySmartFitV2ToNodes([handle.group], fitV2);
        mountedSlotCache.set(slot, {
          sig,
          handles: [],
          customHandles: [handle],
          nodes: [handle.group],
        });
        nextActiveNodes.push(handle.group);
        continue;
      }

      const originId = asset.originOutfitId;
      if (originId && isProceduralOutfitId(originId)) {
        mountedSlotOriginIds.add(originId);
        const texSet = getOrCreateProceduralTex(originId);
        texSet.setSkinColor(currentSkinColor);
        const partMask =
          asset.proceduralPart === 'inner_top'
            ? { inner_top: true }
            : asset.proceduralPart === 'outerwear'
            ? { outerwear: true }
            : asset.proceduralPart === 'top'
            ? { top: true }
            : asset.proceduralPart === 'bottom'
            ? { bottom: true }
            : asset.proceduralPart === 'footwear'
            ? { footwear: true }
            : asset.proceduralPart === 'neck_accessory'
            ? { neck_accessory: true }
            : asset.proceduralPart === 'head_accessory'
            ? { head_accessory: true }
            : undefined;
        const handle = mountProceduralOutfitOnBones(
          kit,
          texSet,
          originId,
          { hips, torso, head, arms, elbows, hands, legs, knees, feet },
          legacyFit,
          true,
          currentBodyProfile,
          r15Skeleton,
          root,
          partMask,
          clearanceBump
        );
        const nodes = handle.nodes ?? [];
        if (partOverride && nodes.length > 0) {
          applyClothingMaterialOverride(nodes, partOverride);
        }
        if (
          nodes.length > 0 &&
          (fitV2.positionX !== 0 ||
            fitV2.positionY !== 0 ||
            fitV2.positionZ !== 0 ||
            fitV2.rotationX !== 0 ||
            fitV2.rotationY !== 0 ||
            fitV2.rotationZ !== 0)
        ) {
          applySmartFitV2ToNodes(nodes, fitV2);
        }
        mountedSlotCache.set(slot, {
          sig,
          handles: [handle],
          customHandles: [],
          nodes,
        });
        nextActiveNodes.push(...nodes);
      }
    }

    // Dispose removed slots cleanly
    for (const [slotKey, entry] of Array.from(mountedSlotCache.entries())) {
      if (!desiredSlots.has(slotKey)) {
        for (const h of entry.handles) h.dispose();
        for (const h of entry.customHandles) h.dispose();
        mountedSlotCache.delete(slotKey);
      }
    }

    activeOutfitNodes = nextActiveNodes;
    applyOutlineState();
    pose(lastPose);
  };

  const setBodyProfile = (profile: BodyProfileId) => {
    const nextProfile = sanitizeBodyProfile(profile);
    if (nextProfile === currentBodyProfile) return;
    applyBodyGeometrySpec(nextProfile);
    // Refit active custom clothing cleanly to the new native R15 body proportions
    setOutfit(currentOutfitId, currentOutfitFitting, nextProfile, lastExternalClothing);
  };

  const setBodyScale = (scale: { x: number; y: number; z: number }) => {
    const sx = Math.max(0.68, Math.min(1.25, Number.isFinite(scale.x) ? scale.x : 1));
    const sy = Math.max(0.68, Math.min(1.25, Number.isFinite(scale.y) ? scale.y : 1));
    const sz = Math.max(0.68, Math.min(1.25, Number.isFinite(scale.z) ? scale.z : 1));
    root.scale.set(sx, sy, sz);
  };

  const setSkinColor = (hex: string) => {
    const safeHex =
      typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : SKIN_HEX;
    if (safeHex === currentSkinColor) return;
    currentSkinColor = safeHex;
    charSkinMat.color.set(safeHex);
    for (const texSet of proceduralTexCache.values()) {
      texSet.setSkinColor(safeHex);
    }
    const thighCanvas = thighTex.image as HTMLCanvasElement | undefined;
    const tctx = thighCanvas?.getContext?.('2d');
    if (tctx && thighCanvas) {
      drawThighSkinAndSock(tctx, thighCanvas.width, thighCanvas.height, safeHex);
      thighTex.needsUpdate = true;
    }
    composeRenderState(0);
    renderFaceNow(renderAnim);
  };

  const detachExternalAccessory = () => {
    if (mountedExternalAccessoryRoot && mountedExternalAccessoryParent) {
      mountedExternalAccessoryParent.remove(mountedExternalAccessoryRoot);
    }
    mountedExternalAccessoryRoot = null;
    mountedExternalAccessoryParent = null;
  };

  const applyExternalAccessoryState = (
    extAcc: { asset: LoadedExternalAccessoryAsset | null; config: ExternalAccessoryConfig } | null,
    headCfg: HeadConfig
  ) => {
    detachExternalAccessory();
    if (!extAcc?.config?.enabled || !extAcc.asset) return;
    applyExternalAccessoryTransform(extAcc.asset, extAcc.config, headCfg);
    extAcc.asset.rootGroup.name = 'AccessoryGLB';
    extAcc.asset.rootGroup.userData.exportRole = 'accessories';
    const parentGroup = extAcc.config.attachTarget === 'torso' ? torso : hairAnchor;
    parentGroup.add(extAcc.asset.rootGroup);
    mountedExternalAccessoryRoot = extAcc.asset.rootGroup;
    mountedExternalAccessoryParent = parentGroup;
  };

  const setExternalAccessory = (
    externalAccessory: { asset: LoadedExternalAccessoryAsset | null; config: ExternalAccessoryConfig } | null
  ) => {
    lastExternalAccessory = externalAccessory;
    applyExternalAccessoryState(externalAccessory, currentHeadConfig);
    applyOutlineState();
    pose(lastPose);
  };

  const setAppearance = (
    headCfg: HeadConfig = DEFAULT_HEAD_CONFIG,
    accCfg: AccessoryConfig = DEFAULT_ACCESSORY_CONFIG,
    external?: { asset: LoadedExternalHairAsset | null; config: ExternalHairConfig },
    externalAccessory?: { asset: LoadedExternalAccessoryAsset | null; config: ExternalAccessoryConfig } | null
  ) => {
    const nextHead = sanitizeHeadConfig(headCfg);
    const nextAcc = sanitizeAccessoryConfig(accCfg);
    if (externalAccessory !== undefined) {
      lastExternalAccessory = externalAccessory;
    }

    // 1. Rebuild head geometry only if HeadConfig changed
    if (
      nextHead.shape !== currentHeadConfig.shape ||
      nextHead.width !== currentHeadConfig.width ||
      nextHead.height !== currentHeadConfig.height ||
      nextHead.depth !== currentHeadConfig.depth ||
      nextHead.topCurve !== currentHeadConfig.topCurve ||
      nextHead.cornerRadius !== currentHeadConfig.cornerRadius
    ) {
      const nextGeo = createHeadGeometry(nextHead);
      headMesh.geometry = nextGeo;
      activeHeadGeo.dispose();
      activeHeadGeo = nextGeo;
      currentHeadConfig = nextHead;
      if (isNpcFace(currentFaceStyle)) renderFaceNow(renderAnim);
    }

    const metrics = getHeadMetrics(nextHead);
    headMesh.position.y = metrics.centerY;
    accentSprite.position.set(metrics.halfW + 0.20, metrics.centerY + metrics.halfH, metrics.halfD * 0.9);

    // 2. Cleanly detach previous GLB hair, GLB accessory & dispose previous procedural accessories
    detachExternalAccessory();
    if (mountedExternalRoot) {
      hairAnchor.remove(mountedExternalRoot);
      mountedExternalRoot = null;
    }
    if (currentAccessories) {
      hairAnchor.remove(currentAccessories.accessoryGroup);
      currentAccessories.dispose();
      currentAccessories = null;
    }
    while (hairAnchor.children.length > 0) {
      hairAnchor.remove(hairAnchor.children[0]);
    }

    // 3. GLB Hair Only: attach unmodified GLB asset when enabled, otherwise leave head bare (tanpa rambut)
    const useExternal = Boolean(external?.config.enabled && external.asset);
    if (useExternal && external?.asset) {
      applyExternalHairTransform(external.asset, external.config, nextHead);
      external.asset.rootGroup.name = 'HairGLB';
      external.asset.rootGroup.userData.exportRole = 'hair';
      hairAnchor.add(external.asset.rootGroup);
      mountedExternalRoot = external.asset.rootGroup;
    }

    // 4. Optional head accessories adapted to active HeadConfig
    const builtAcc = buildHeadAccessories(
      kit,
      fabricBump,
      nextHead,
      nextAcc,
      useExternal ? external?.config : null
    );
    builtAcc.accessoryGroup.name = 'HeadAccessories';
    builtAcc.accessoryGroup.userData.exportRole = 'accessories';
    hairAnchor.add(builtAcc.accessoryGroup);
    currentAccessories = builtAcc;

    // 5. Optional custom GLB/glTF accessory
    applyExternalAccessoryState(lastExternalAccessory, nextHead);

    applyOutlineState();
    pose(lastPose);
  };

  // ---------------- RIG POSE & EXPRESSION CONTROLLER ----------------
  const pose = (p: PoseParams = {}) => {
    lastPose = p;
    const spec = BODY_PROFILE_SPECS[currentBodyProfile];
    hips.position.set(p.x ?? 0, (p.hipsY ?? spec.hipsY) + (p.y ?? 0), p.z ?? 0);
    hips.rotation.set(p.hipsRx ?? 0, p.hipsRy ?? 0, p.hipsRz ?? 0);
    torso.rotation.set(p.tx ?? 0, p.ty ?? 0, p.tz ?? 0);
    head.rotation.set(p.hx ?? 0, p.hy ?? 0, p.hz ?? 0);

    arms[0].rotation.set(p.aLx ?? 0, p.aLy ?? 0, p.aLz ?? spec.restArmZ);
    arms[1].rotation.set(p.aRx ?? 0, p.aRy ?? 0, -(p.aRz ?? spec.restArmZ));
    elbows[0].rotation.set(p.eLx ?? 0, p.eLy ?? 0, p.eLz ?? 0);
    elbows[1].rotation.set(p.eRx ?? 0, p.eRy ?? 0, -(p.eRz ?? 0));
    hands[0].rotation.set(p.hLx ?? 0, p.hLy ?? 0, p.hLz ?? 0);
    hands[1].rotation.set(p.hRx ?? 0, p.hRy ?? 0, -(p.hRz ?? 0));

    legs[0].rotation.set(p.lL ?? 0, p.lLy ?? 0, p.lLz ?? 0);
    legs[1].rotation.set(p.lR ?? 0, -(p.lRy ?? 0), -(p.lRz ?? 0));
    knees[0].rotation.set(p.kL ?? 0, 0, 0);
    knees[1].rotation.set(p.kR ?? 0, 0, 0);
    feet[0].rotation.set(p.fLx ?? 0, 0, 0);
    feet[1].rotation.set(p.fRx ?? 0, 0, 0);

    if (braids[0]) braids[0].rotation.set(p.braidLx ?? 0, 0, p.braidLz ?? 0.02);
    if (braids[1]) braids[1].rotation.set(p.braidRx ?? 0, 0, -(p.braidRz ?? 0.02));
    skirt.rotation.z = p.skirtSway ?? 0;

    r15Skeleton.syncFromGroups({ hips, torso, arms, elbows, hands, legs, knees, feet });
  };

  // ---------------- REAL-TIME SECONDARY MOTION & RIG ANIMATION TEST ----------------
  const updateMotion = (_dt: number, mode: MotionTestMode, elapsedSec: number) => {
    pose(evaluateP0MotionPose(mode, elapsedSec));
  };

  // Initialize cleanly without any built-in hair (GLB Hair Only)
  setAppearance(DEFAULT_HEAD_CONFIG, DEFAULT_ACCESSORY_CONFIG);

  return {
    name: 'Lumi',
    root,
    hips,
    torso,
    head,
    arms,
    elbows,
    hands,
    legs,
    knees,
    feet,
    braids,
    skirt,
    pose,
    face: setFace,
    setFaceStyle,
    setFaceConfig,
    setExpressionPreset,
    setExpressionIntensity,
    setLipSyncState,
    setGaze,
    triggerBlink,
    setAutoBlink,
    sampleNpcMotion: (seconds) => {
      composeRenderState(seconds);
      renderFaceNow(renderAnim);
    },
    updateFace,
    setAppearance,
    setExternalAccessory,
    setBodyProfile,
    setBodyScale,
    setSkinColor,
    setOutfit,
    setOutfitComposition: (opts) => setOutfitComposition(opts),
    getActiveOutfitNodes: () => [...activeOutfitNodes],
    updateMotion,
    setOutline: (visible: boolean) => {
      outlineVisible = visible;
      kit.setOutlineVisible(visible);
      applyOutlineState();
    },
    dispose: () => {
      detachExternalAccessory();
      clearMixMatchHandles();
      if (mountedOutfitHandle) {
        mountedOutfitHandle.dispose();
        mountedOutfitHandle = null;
      }
      if (mountedCustomClothingHandle) {
        mountedCustomClothingHandle.dispose();
        mountedCustomClothingHandle = null;
      }
      for (const texSet of proceduralTexCache.values()) {
        texSet.dispose();
      }
      proceduralTexCache.clear();
      if (mountedExternalRoot) {
        hairAnchor.remove(mountedExternalRoot);
        mountedExternalRoot = null;
      }
      if (currentAccessories) {
        currentAccessories.dispose();
        currentAccessories = null;
      }
      activeHeadGeo.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
