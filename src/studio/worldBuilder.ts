import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type {
  EpisodeWorldState,
  WorldLocationDef,
  WorldPropDef,
  WorldTextureKind,
} from '../types/productionLayout';
import { getEpisodeMediaBinary } from './episodeStorage';
import { fetchVerifiedGlbBuffer, isValidGltfOrGlbBuffer } from './gltfAssetUtils';
import { cmToRig } from './motionEngine';
import {
  type EvaluatedPropInstance,
  type EvaluatedWorldState,
  buildLocationWallSegments,
  getDoorHingeLocalOffset,
  getDoorHingeSignedYawRad,
  getDoorLeafCenterFromHinge,
  isSafeWorldAssetUrl,
  type WallSegmentCm,
} from './worldEngine';
import {
  auditAndEnhanceObjectMaterials,
  type EvaluatedVisualState,
} from './visualPresetEngine';

// ---------- Shared Procedural Texture Cache (SRGB albedo + Linear roughness, safe in headless Node) ----------

const textureCache = new Map<string, THREE.CanvasTexture>();
const roughnessTextureCache = new Map<string, THREE.CanvasTexture>();
let worldTextureAnisotropy = 4;

export function setWorldTextureAnisotropy(anisotropy: number): void {
  const next = Math.max(1, Math.min(8, Math.floor(Number.isFinite(anisotropy) ? anisotropy : 1)));
  if (next === worldTextureAnisotropy) return;
  worldTextureAnisotropy = next;
  for (const tex of textureCache.values()) {
    tex.anisotropy = next;
    tex.needsUpdate = true;
  }
  for (const tex of roughnessTextureCache.values()) {
    tex.anisotropy = next;
    tex.needsUpdate = true;
  }
}

function makeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function getProceduralTexture(kind: WorldTextureKind | 'hazard' | 'alarm_dial_off', repeatX = 1, repeatY = 1): THREE.CanvasTexture | null {
  if (kind === 'none' || kind === 'glass') return null;
  const key = `${kind}_${repeatX.toFixed(2)}_${repeatY.toFixed(2)}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const baseKey = `base_${kind}`;
  let baseCanvas: HTMLCanvasElement | null = textureCache.get(baseKey)?.image as HTMLCanvasElement | null;

  if (!baseCanvas) {
    const isHiRes =
      kind === 'wood' || kind === 'plaster' || kind === 'alarm_dial' || kind === 'alarm_dial_off';
    const detail = ['fabric', 'asphalt', 'concrete', 'grass', 'brick', 'tile'].includes(kind);
    const szBase = isHiRes || detail ? 512 : 256;
    baseCanvas = makeCanvas(szBase, szBase);
    if (!baseCanvas) return null;
    const ctx = baseCanvas.getContext('2d');
    if (!ctx) return null;

    // Retain the original tile period and UV scale at twice the sampling density.
    if (detail) ctx.scale(2, 2);
    if (kind === 'wood') {
      const S = 512;
      ctx.fillStyle = '#EAE6E0';
      ctx.fillRect(0, 0, S, S);
      const planks = 8;
      const ph = S / planks;
      let seed = 0x3b9aca07;
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < planks; i++) {
        const shade = 216 + Math.floor(rand() * 28);
        ctx.fillStyle = `rgb(${shade},${shade - 4},${shade - 9})`;
        ctx.fillRect(0, i * ph, S, ph);
        // Subtle plank-end staggered seam
        const seamX = Math.floor(((i * 173 + 64) % (S - 80)) + 40);
        ctx.strokeStyle = 'rgba(0,0,0,0.09)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(seamX, i * ph);
        ctx.lineTo(seamX, (i + 1) * ph);
        ctx.stroke();
        // Horizontal plank bevel groove
        ctx.strokeStyle = 'rgba(0,0,0,0.16)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, i * ph);
        ctx.lineTo(S, i * ph);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, i * ph + 2);
        ctx.lineTo(S, i * ph + 2);
        ctx.stroke();
        // Fine continuous organic wood grain fibers
        for (let g = 0; g < 9; g++) {
          const gy = i * ph + ((g + 0.8) / 9.6) * ph;
          const amp = (rand() - 0.5) * 4.5;
          const alpha = (0.024 + rand() * 0.032).toFixed(4);
          ctx.strokeStyle = rand() > 0.25 ? `rgba(38,24,12,${alpha})` : `rgba(255,248,236,${alpha})`;
          ctx.lineWidth = 0.8 + rand() * 0.9;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.bezierCurveTo(S * 0.33, gy + amp, S * 0.66, gy - amp, S, gy);
          ctx.stroke();
        }
      }
    } else if (kind === 'plaster') {
      const S = 512;
      ctx.fillStyle = '#F3F2EF';
      ctx.fillRect(0, 0, S, S);
      let seed = 0x51a7f321;
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      // Broad ultra-soft trowel mottling
      for (let i = 0; i < 60; i++) {
        const x = rand() * S;
        const y = rand() * S;
        const r = 28 + rand() * 58;
        const gr = ctx.createRadialGradient(x, y, 2, x, y, r);
        const a = (0.006 + rand() * 0.007).toFixed(4);
        const tone = rand() > 0.5 ? '0,0,0' : '255,255,255';
        gr.addColorStop(0, `rgba(${tone},${a})`);
        gr.addColorStop(1, `rgba(${tone},0)`);
        ctx.fillStyle = gr;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      // Fine restrained plaster grain (no visible chunky speckles on close-up)
      for (let i = 0; i < 2200; i++) {
        const x = Math.floor(rand() * S);
        const y = Math.floor(rand() * S);
        const a = (0.004 + rand() * 0.005).toFixed(4);
        ctx.fillStyle = rand() > 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
        ctx.fillRect(x, y, 2, 2);
      }
    } else if (kind === 'fabric') {
      ctx.fillStyle = '#ECECEC';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = 'rgba(0,0,0,0.035)';
      for (let y = 0; y < 256; y += 6) ctx.fillRect(0, y, 256, 2);
      for (let x = 0; x < 256; x += 6) ctx.fillRect(x, 0, 2, 256);
    } else if (kind === 'asphalt') {
      ctx.fillStyle = '#3E424A';
      ctx.fillRect(0, 0, 256, 256);
      let seed = 0x2c1b3c6d;
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 1100; i++) {
        const x = Math.floor(rand() * 256);
        const y = Math.floor(rand() * 256);
        ctx.fillStyle = rand() < 0.34 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(x, y, 2, 2);
      }
      // Dashed center lane line
      ctx.fillStyle = '#E8D27A';
      ctx.fillRect(16, 122, 88, 12);
      ctx.fillRect(148, 122, 88, 12);
      // Subtle edge lines
      ctx.fillStyle = 'rgba(240,240,240,0.45)';
      ctx.fillRect(0, 12, 256, 5);
      ctx.fillRect(0, 239, 256, 5);
    } else if (kind === 'concrete' || kind === 'tile') {
      ctx.fillStyle = '#E4E2DC';
      ctx.fillRect(0, 0, 256, 256);
      const step = kind === 'tile' ? 64 : 128;
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 2;
      for (let p = 0; p < 256; p += step) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(256, p);
        ctx.stroke();
      }
    } else if (kind === 'brick') {
      ctx.fillStyle = '#E6E2DC';
      ctx.fillRect(0, 0, 256, 256);
      // Stylized building facade bands & window grid
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 3; col++) {
          const wx = 22 + col * 78;
          const wy = 24 + row * 60;
          ctx.fillStyle = '#536A82';
          ctx.fillRect(wx, wy, 48, 36);
          ctx.strokeStyle = '#F2EFEA';
          ctx.lineWidth = 3;
          ctx.strokeRect(wx, wy, 48, 36);
          ctx.fillStyle = 'rgba(215,235,252,0.35)';
          ctx.fillRect(wx + 4, wy + 4, 18, 28);
        }
      }
    } else if (kind === 'grass') {
      ctx.fillStyle = '#D9E4CC';
      ctx.fillRect(0, 0, 256, 256);
      let seed = 0x7f4a7c15;
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 750; i++) {
        const x = Math.floor(rand() * 256);
        const y = Math.floor(rand() * 256);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(65,105,50,0.085)' : 'rgba(255,255,230,0.055)';
        ctx.fillRect(x, y, 3, 6);
      }
    } else if (kind === 'alarm_dial' || kind === 'alarm_dial_off') {
      ctx.save();
      ctx.scale(2, 2);
      const cx = 128;
      const cy = 128;
      const r = 118;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 256, 256);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FAFBFD';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#242933';
      ctx.stroke();

      // 60 tick marks
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
        const isHour = i % 5 === 0;
        const r0 = isHour ? r - 16 : r - 9;
        const r1 = r - 5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.strokeStyle = '#181C24';
        ctx.lineWidth = isHour ? 3.5 : 1.5;
        ctx.stroke();
      }

      // Numerals 1..12
      ctx.fillStyle = '#11141A';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let h = 1; h <= 12; h++) {
        const a = (h / 12) * Math.PI * 2 - Math.PI / 2;
        ctx.fillText(String(h), cx + Math.cos(a) * (r - 36), cy + Math.sin(a) * (r - 36));
      }

      // Status indicator dot positioned cleanly below 12 (clear of hands): red when ON, muted grey when OFF
      ctx.beginPath();
      ctx.arc(cx, cy - 44, 10, 0, Math.PI * 2);
      ctx.fillStyle = kind === 'alarm_dial_off' ? '#7E8794' : '#E03124';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = kind === 'alarm_dial_off' ? '#505762' : '#7A1610';
      ctx.stroke();

      // Hour hand (06:10, kept clear of status dot)
      ctx.strokeStyle = '#11141A';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - 14, cy + 50);
      ctx.stroke();

      // Minute hand
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 66, cy - 36);
      ctx.stroke();

      // Accent alarm hand
      ctx.strokeStyle = kind === 'alarm_dial_off' ? '#707884' : '#E03124';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - 50, cy - 26);
      ctx.stroke();

      // Center pin
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#11141A';
      ctx.fill();
      ctx.restore();
    } else if (kind === 'hazard') {
      ctx.fillStyle = '#2A2312';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#D99B26';
      for (let i = -256; i < 512; i += 40) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 20, 0);
        ctx.lineTo(i - 236, 256);
        ctx.lineTo(i - 256, 256);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(12,12,14,0.88)';
      ctx.fillRect(20, 96, 216, 64);
      ctx.fillStyle = '#FFD670';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ASET HILANG', 128, 128);
    }

    if (detail) {
      // Deterministic fine grain, shared by all repeats, preview and export.
      let seed = 1729;
      const pixels = ctx.getImageData(0, 0, szBase, szBase);
      const amplitude = kind === 'asphalt' ? 14 : kind === 'grass' ? 11 : 6;
      for (let i = 0; i < pixels.data.length; i += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const grain = ((seed >>> 24) / 255 - 0.5) * amplitude;
        for (let channel = 0; channel < 3; channel++) pixels.data[i + channel] += grain;
      }
      ctx.putImageData(pixels, 0, 0);
    }
    const baseTex = new THREE.CanvasTexture(baseCanvas);
    baseTex.colorSpace = THREE.SRGBColorSpace;
    baseTex.needsUpdate = true;
    textureCache.set(baseKey, baseTex);
  }

  const tex = new THREE.CanvasTexture(baseCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = kind === 'alarm_dial' || kind === 'alarm_dial_off' || kind === 'hazard' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = tex.wrapS;
  if (tex.wrapS === THREE.RepeatWrapping) {
    tex.repeat.set(Math.max(1, repeatX), Math.max(1, repeatY));
  }
  tex.anisotropy = worldTextureAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

/**
 * Generates paired linear (non-color, NoColorSpace) roughness maps for subtle realistic PBR response.
 * When attached to a material, scalar roughness should remain 1.0 so pixel intensity maps 1:1 to roughness.
 */
function getProceduralRoughnessTexture(
  kind: WorldTextureKind,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture | null {
  if (kind !== 'wood' && kind !== 'plaster' && kind !== 'asphalt' && kind !== 'concrete' && kind !== 'tile') {
    return null;
  }
  const key = `r_${kind}_${repeatX.toFixed(2)}_${repeatY.toFixed(2)}`;
  const cached = roughnessTextureCache.get(key);
  if (cached) return cached;

  const baseKey = `rbase_${kind}`;
  let baseCanvas: HTMLCanvasElement | null = roughnessTextureCache.get(baseKey)?.image as HTMLCanvasElement | null;
  if (!baseCanvas) {
    baseCanvas = makeCanvas(256, 256);
    if (!baseCanvas) return null;
    const ctx = baseCanvas.getContext('2d');
    if (!ctx) return null;
    let seed = 0x9e3779b9 ^ kind.charCodeAt(0);
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    if (kind === 'wood') {
      // Satin-matte wood: 0.62..0.78 (158..199), seams rougher (224)
      const ph = 256 / 8;
      for (let i = 0; i < 8; i++) {
        const v = 162 + Math.floor(rand() * 34);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, i * ph, 256, ph);
        ctx.fillStyle = 'rgb(226,226,226)';
        ctx.fillRect(0, i * ph, 256, 2);
      }
    } else if (kind === 'plaster') {
      // Matte interior plaster: 0.87..0.95 (222..242)
      ctx.fillStyle = 'rgb(232,232,232)';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 40; i++) {
        const v = 222 + Math.floor(rand() * 20);
        const x = rand() * 256;
        const y = rand() * 256;
        const r = 18 + rand() * 34;
        const gr = ctx.createRadialGradient(x, y, 2, x, y, r);
        gr.addColorStop(0, `rgba(${v},${v},${v},0.45)`);
        gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
        ctx.fillStyle = gr;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    } else if (kind === 'asphalt') {
      // Coarse matte asphalt: 0.84..0.96 (214..245)
      ctx.fillStyle = 'rgb(230,230,230)';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) {
        const v = 214 + Math.floor(rand() * 32);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(Math.floor(rand() * 256), Math.floor(rand() * 256), 2, 2);
      }
    } else {
      // Concrete / tile: 0.80..0.92 (204..235)
      const base = kind === 'tile' ? 186 : 220;
      ctx.fillStyle = `rgb(${base},${base},${base})`;
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 450; i++) {
        const v = Math.min(242, base - 10 + Math.floor(rand() * 24));
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(Math.floor(rand() * 256), Math.floor(rand() * 256), 3, 3);
      }
    }
    const bt = new THREE.CanvasTexture(baseCanvas);
    bt.colorSpace = THREE.NoColorSpace;
    bt.needsUpdate = true;
    roughnessTextureCache.set(baseKey, bt);
  }

  const tex = new THREE.CanvasTexture(baseCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(1, repeatX), Math.max(1, repeatY));
  tex.anisotropy = worldTextureAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  roughnessTextureCache.set(key, tex);
  return tex;
}

// ---------- Shared Lightweight Contact Shadow & Architectural AO Materials ----------

interface SharedAoAssets {
  stripTex: THREE.CanvasTexture;
  propShadowTex: THREE.CanvasTexture;
  propShadowGeo: THREE.PlaneGeometry;
  aoFloorMat: THREE.MeshBasicMaterial;
  aoCornerMat: THREE.MeshBasicMaterial;
  aoCeilMat: THREE.MeshBasicMaterial;
  propShadowMat: THREE.MeshBasicMaterial;
}

let cachedAoAssets: SharedAoAssets | null = null;

function getSharedAoAssets(): SharedAoAssets | null {
  if (cachedAoAssets) return cachedAoAssets;
  if (typeof document === 'undefined') return null;

  // Exponential soft seam gradient: dense at top (v=1 -> y=0 in canvas), transparent at bottom
  const sc = makeCanvas(16, 64);
  if (!sc) return null;
  const sctx = sc.getContext('2d');
  if (!sctx) return null;
  for (let y = 0; y < 64; y++) {
    const t = y / 63; // 0 = seam edge, 1 = faded out
    const a = Math.pow(1 - t, 2.35) * 0.92;
    sctx.fillStyle = `rgba(18, 22, 32, ${a.toFixed(4)})`;
    sctx.fillRect(0, y, 16, 1);
  }
  const stripTex = new THREE.CanvasTexture(sc);
  stripTex.colorSpace = THREE.SRGBColorSpace;
  stripTex.wrapS = THREE.ClampToEdgeWrapping;
  stripTex.wrapT = THREE.ClampToEdgeWrapping;
  stripTex.needsUpdate = true;

  // Soft rounded-box radial contact shadow for grounded props
  const pc = makeCanvas(128, 128);
  if (!pc) return null;
  const pctx = pc.getContext('2d');
  if (!pctx) return null;
  const img = pctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const nx = (x / 127) * 2 - 1;
      const ny = (y / 127) * 2 - 1;
      // Soft rounded-square SDF matching blocky R15 furniture/props
      const bx = Math.max(0, Math.abs(nx) - 0.56);
      const by = Math.max(0, Math.abs(ny) - 0.56);
      const dist = Math.hypot(bx, by) / 0.44;
      const a = dist >= 1 ? 0 : Math.pow(1 - dist, 2.15) * 0.88;
      const idx = (y * 128 + x) * 4;
      img.data[idx] = 16;
      img.data[idx + 1] = 20;
      img.data[idx + 2] = 30;
      img.data[idx + 3] = Math.round(a * 255);
    }
  }
  pctx.putImageData(img, 0, 0);
  const propShadowTex = new THREE.CanvasTexture(pc);
  propShadowTex.colorSpace = THREE.SRGBColorSpace;
  propShadowTex.wrapS = THREE.ClampToEdgeWrapping;
  propShadowTex.wrapT = THREE.ClampToEdgeWrapping;
  propShadowTex.needsUpdate = true;

  const makeAoMat = (opacity: number) => {
    const m = new THREE.MeshBasicMaterial({
      map: stripTex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    m.userData.sharedMaterial = true;
    return m;
  };

  const propShadowGeo = new THREE.PlaneGeometry(1, 1);
  propShadowGeo.userData.sharedGeometry = true;

  const propShadowMat = new THREE.MeshBasicMaterial({
    map: propShadowTex,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
  propShadowMat.userData.sharedMaterial = true;

  cachedAoAssets = {
    stripTex,
    propShadowTex,
    propShadowGeo,
    aoFloorMat: makeAoMat(0.18),
    aoCornerMat: makeAoMat(0.13),
    aoCeilMat: makeAoMat(0.11),
    propShadowMat,
  };
  return cachedAoAssets;
}

function buildInteriorAoStrips(
  loc: WorldLocationDef,
  segments: WallSegmentCm[],
  ao: SharedAoAssets
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'interior_ao_strips';
  const ox = loc.originCm.x;
  const oz = loc.originCm.z;
  const y0 = loc.floorLevelCm;
  const W = loc.sizeCm.x;
  const H = loc.ceilingHeightCm ?? loc.sizeCm.y;
  const D = loc.sizeCm.z;

  const addStrip = (
    wCm: number,
    hCm: number,
    mat: THREE.MeshBasicMaterial,
    pos: [number, number, number],
    rot: [number, number, number]
  ) => {
    if (wCm < 6 || hCm < 4) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(cmToRig(wCm), cmToRig(hCm)), mat);
    m.position.set(cmToRig(pos[0]), cmToRig(pos[1]), cmToRig(pos[2]));
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.renderOrder = 1;
    m.userData.isAoStrip = true;
    grp.add(m);
  };

  // 1. Floor-wall perimeter AO hugging non-door wall segments (30 cm reach)
  const floorReach = 30;
  const fy = y0 + 0.18;
  for (const seg of segments) {
    if (seg.role === 'lintel' || seg.minCm.y > y0 + 1) continue;
    if (seg.wall === 'north' || seg.wall === 'south') {
      const x0 = Math.max(seg.minCm.x, ox);
      const x1 = Math.min(seg.maxCm.x, ox + W);
      const len = x1 - x0;
      const cx = (x0 + x1) * 0.5;
      if (seg.wall === 'north') {
        // Plane top (local +Y = dark seam) maps to +Z when rotX = +PI/2
        addStrip(len, floorReach, ao.aoFloorMat, [cx, fy, oz + D - floorReach * 0.5 - 1.2], [Math.PI / 2, 0, 0]);
      } else {
        // Plane top (+Y = dark seam) maps to -Z when rotX = -PI/2
        addStrip(len, floorReach, ao.aoFloorMat, [cx, fy, oz + floorReach * 0.5 + 1.2], [-Math.PI / 2, 0, 0]);
      }
    } else {
      const z0 = Math.max(seg.minCm.z, oz);
      const z1 = Math.min(seg.maxCm.z, oz + D);
      const len = z1 - z0;
      const cz = (z0 + z1) * 0.5;
      if (seg.wall === 'west') {
        addStrip(len, floorReach, ao.aoFloorMat, [ox + floorReach * 0.5 + 1.2, fy, cz], [-Math.PI / 2, 0, Math.PI / 2]);
      } else {
        addStrip(len, floorReach, ao.aoFloorMat, [ox + W - floorReach * 0.5 - 1.2, fy, cz], [-Math.PI / 2, 0, -Math.PI / 2]);
      }
    }
  }

  // 2. Four vertical interior wall corners (24 cm width on each adjacent wall)
  // Note: stripTex dark seam is at local +Y (0, 1, 0). Under Three.js XYZ Euler:
  //   [0, 0, +PI/2] -> -X,  [0, 0, -PI/2] -> +X
  //   [0, +PI/2, +PI/2] -> +Z (north),  [0, +PI/2, -PI/2] -> -Z (south)
  const cw = 24;
  const eps = 0.35;
  const midY = y0 + H * 0.5;
  // North-West corner (ox, oz + D)
  addStrip(H, cw, ao.aoCornerMat, [ox + cw * 0.5, midY, oz + D - eps], [0, 0, Math.PI / 2]);
  addStrip(H, cw, ao.aoCornerMat, [ox + eps, midY, oz + D - cw * 0.5], [0, Math.PI / 2, Math.PI / 2]);
  // North-East corner (ox + W, oz + D)
  addStrip(H, cw, ao.aoCornerMat, [ox + W - cw * 0.5, midY, oz + D - eps], [0, 0, -Math.PI / 2]);
  addStrip(H, cw, ao.aoCornerMat, [ox + W - eps, midY, oz + D - cw * 0.5], [0, Math.PI / 2, Math.PI / 2]);
  // South-West corner (ox, oz)
  addStrip(H, cw, ao.aoCornerMat, [ox + cw * 0.5, midY, oz + eps], [0, 0, Math.PI / 2]);
  addStrip(H, cw, ao.aoCornerMat, [ox + eps, midY, oz + cw * 0.5], [0, Math.PI / 2, -Math.PI / 2]);
  // South-East corner (ox + W, oz)
  addStrip(H, cw, ao.aoCornerMat, [ox + W - cw * 0.5, midY, oz + eps], [0, 0, -Math.PI / 2]);
  addStrip(H, cw, ao.aoCornerMat, [ox + W - eps, midY, oz + cw * 0.5], [0, Math.PI / 2, -Math.PI / 2]);

  // 3. Ceiling-wall cove AO (26 cm drop along top of walls)
  if (loc.hasCeiling !== false) {
    const ch = 26;
    const cy = y0 + H - ch * 0.5 - 0.1;
    // Top edge (+Y) is dark seam; vertical plane at walls
    addStrip(W, ch, ao.aoCeilMat, [ox + W * 0.5, cy, oz + D - eps], [0, 0, 0]);
    addStrip(W, ch, ao.aoCeilMat, [ox + W * 0.5, cy, oz + eps], [0, 0, 0]);
    addStrip(D, ch, ao.aoCeilMat, [ox + eps, cy, oz + D * 0.5], [0, Math.PI / 2, 0]);
    addStrip(D, ch, ao.aoCeilMat, [ox + W - eps, cy, oz + D * 0.5], [0, Math.PI / 2, 0]);
  }

  return grp;
}

const SKIP_PROP_CONTACT_SHADOW = new Set(['road', 'sidewalk', 'window', 'door', 'curtain']);

function attachPropContactShadow(root: THREE.Group, prop: EvaluatedPropInstance): void {
  if (prop.isMissingAsset || SKIP_PROP_CONTACT_SHADOW.has(prop.category)) return;
  const ao = getSharedAoAssets();
  if (!ao) return;
  const pad = prop.category === 'alarm_clock' || prop.category === 'cup' || prop.category === 'book' ? 1.52 : 1.32;
  const sw = Math.max(8, prop.dimensionsCm.x * pad);
  const sd = Math.max(8, prop.dimensionsCm.z * pad);
  const quad = new THREE.Mesh(ao.propShadowGeo, ao.propShadowMat);
  quad.rotation.x = -Math.PI / 2;
  quad.position.set(0, 0.0035, 0);
  quad.scale.set(cmToRig(sw), cmToRig(sd), 1);
  quad.renderOrder = 1;
  quad.userData.isContactShadow = true;
  quad.userData.sharedGeometry = true;
  quad.name = 'prop_contact_shadow';
  root.add(quad);
  root.userData.contactShadowMesh = quad;
}

// ---------- Material Helpers (Default Opaque, depthWrite: true) ----------

function makeOpaqueMat(
  colorHex: string,
  roughness = 0.78,
  metalness = 0.02,
  textureKind: WorldTextureKind = 'none',
  repeatX = 1,
  repeatY = 1,
  extra?: Partial<THREE.MeshStandardMaterialParameters>
): THREE.MeshStandardMaterial {
  const map = getProceduralTexture(textureKind, repeatX, repeatY);
  const roughnessMap = getProceduralRoughnessTexture(textureKind, repeatX, repeatY);
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    roughness: roughnessMap ? (textureKind === 'wood' ? 0.88 : 0.98)
      : THREE.MathUtils.clamp(roughness, 0.22, 1),
    metalness: Math.max(0, Math.min(1, metalness)),
    envMapIntensity: metalness >= 0.3 ? 0.75 : textureKind === 'none' ? 0.58 : 0.48,
    ...(roughnessMap ? { bumpMap: roughnessMap, bumpScale: textureKind === 'wood' ? -0.009 : 0.005 } : {}),
    transparent: false,
    depthWrite: true,
    toneMapped: true,
    ...(map ? { map } : {}),
    ...(roughnessMap ? { roughnessMap } : {}),
    ...extra,
  });
}

function makeGlassMat(colorHex = '#C6E2F5', opacity = 0.3): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    roughness: 0.11,
    metalness: 0,
    envMapIntensity: 0.85,
    transparent: true,
    opacity: Math.max(0.1, Math.min(0.65, opacity)),
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function disposeObject3D(obj: THREE.Object3D, keepSharedTextures = true): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !mesh.userData?.sharedGeometry && !mesh.geometry.userData?.sharedGeometry) {
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of mats) {
      if (!m || m.userData?.sharedMaterial) continue;
      if (!keepSharedTextures) {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
      }
      m.dispose();
    }
  });
}

// ---------- Location Geometry Builder ----------

export function buildLocationGroup(loc: WorldLocationDef): THREE.Group {
  const group = new THREE.Group();
  group.name = `location_${loc.locationId}`;
  const pal = loc.palette ?? {};
  const floorHex = pal.floorHex ?? (loc.kind === 'exterior' ? '#7B9062' : '#92785F');
  const wallHex = pal.wallHex ?? '#E5DCD0';
  const ceilingHex = pal.ceilingHex ?? '#F2EEE8';
  const trimHex = pal.trimHex ?? '#C9BEAE';
  const ox = loc.originCm.x;
  const oz = loc.originCm.z;
  const y0 = loc.floorLevelCm;
  const W = loc.sizeCm.x;
  const H = loc.ceilingHeightCm ?? loc.sizeCm.y;
  const D = loc.sizeCm.z;
  const t = loc.wallThicknessCm;

  // Floor slab (top surface strictly at y0)
  const floorThickCm = 10;
  const floorMat = makeOpaqueMat(
    floorHex,
    loc.kind === 'exterior' ? 0.94 : 0.72,
    0.02,
    loc.floorTextureKind ?? (loc.kind === 'exterior' ? 'grass' : 'wood'),
    Math.max(1, W / 180),
    Math.max(1, D / 180)
  );
  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(cmToRig(W + t * 2), cmToRig(floorThickCm), cmToRig(D + t * 2)),
    floorMat
  );
  floorMesh.position.set(cmToRig(ox + W * 0.5), cmToRig(y0 - floorThickCm * 0.5), cmToRig(oz + D * 0.5));
  floorMesh.receiveShadow = true;
  floorMesh.name = 'floor_slab';
  group.add(floorMesh);

  // Exterior ground skirt so the horizon never ends in a hard floating void
  if (loc.kind === 'exterior' || loc.kind === 'hybrid') {
    const skirtMat = makeOpaqueMat(pal.groundHex ?? '#6B7E58', 0.96, 0.0, 'grass', 18, 18);
    const skirt = new THREE.Mesh(
      new THREE.PlaneGeometry(cmToRig(Math.max(18000, W * 4)), cmToRig(Math.max(18000, D * 4))),
      skirtMat
    );
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.set(cmToRig(ox + W * 0.5), cmToRig(y0 - 0.8), cmToRig(oz + D * 0.5));
    skirt.receiveShadow = true;
    skirt.name = 'exterior_skirt';
    group.add(skirt);
  }

  // Pierced wall segments (real openings for doors, windows, archways)
  const segments = buildLocationWallSegments(loc);
  if (segments.length > 0) {
    for (const seg of segments) {
      const span = Math.max(seg.sizeCm.x, seg.sizeCm.z);
      const wallMat = makeOpaqueMat(wallHex, 0.88, 0.0, 'plaster', Math.max(1, span / 200), Math.max(1, seg.sizeCm.y / 200));
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(cmToRig(seg.sizeCm.x), cmToRig(seg.sizeCm.y), cmToRig(seg.sizeCm.z)),
        wallMat
      );
      mesh.position.set(cmToRig(seg.centerCm.x), cmToRig(seg.centerCm.y), cmToRig(seg.centerCm.z));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = seg.id;
      group.add(mesh);
    }

    // Subtle baseboard trim on interior walls (skipping door openings)
    const trimMat = makeOpaqueMat(trimHex, 0.72, 0.02);
    const trimH = 9;
    const trimD = 1.6;
    for (const seg of segments) {
      if (seg.role === 'lintel' || seg.minCm.y > y0 + 1) continue;
      if (seg.wall === 'north' || seg.wall === 'south') {
        const len = Math.min(seg.maxCm.x, ox + W) - Math.max(seg.minCm.x, ox);
        if (len < 6) continue;
        const cx = (Math.min(seg.maxCm.x, ox + W) + Math.max(seg.minCm.x, ox)) * 0.5;
        const cz = seg.wall === 'south' ? oz + trimD * 0.5 : oz + D - trimD * 0.5;
        const m = new THREE.Mesh(new THREE.BoxGeometry(cmToRig(len), cmToRig(trimH), cmToRig(trimD)), trimMat);
        m.position.set(cmToRig(cx), cmToRig(y0 + trimH * 0.5), cmToRig(cz));
        m.receiveShadow = true;
        group.add(m);
      } else {
        const len = Math.min(seg.maxCm.z, oz + D) - Math.max(seg.minCm.z, oz);
        if (len < 6) continue;
        const cz = (Math.min(seg.maxCm.z, oz + D) + Math.max(seg.minCm.z, oz)) * 0.5;
        const cx = seg.wall === 'west' ? ox + trimD * 0.5 : ox + W - trimD * 0.5;
        const m = new THREE.Mesh(new THREE.BoxGeometry(cmToRig(trimD), cmToRig(trimH), cmToRig(len)), trimMat);
        m.position.set(cmToRig(cx), cmToRig(y0 + trimH * 0.5), cmToRig(cz));
        m.receiveShadow = true;
        group.add(m);
      }
    }

    // Subtle exterior daylight backing card behind windows only (outside wall thickness, never replacing 3D world)
    for (const op of loc.openings ?? []) {
      if (op.kind !== 'window') continue;
      const wSpan = op.rangeCm[1] - op.rangeCm[0];
      const uMid = (op.rangeCm[0] + op.rangeCm[1]) * 0.5;
      const vMid = y0 + op.sillCm + op.heightCm * 0.5;
      const skyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.skyHex ?? '#D2E6F7'), side: THREE.DoubleSide });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(cmToRig(wSpan + 16), cmToRig(op.heightCm + 16)), skyMat);
      if (op.wall === 'north') {
        plane.position.set(cmToRig(ox + uMid), cmToRig(vMid), cmToRig(oz + D + t + 18));
      } else if (op.wall === 'south') {
        plane.position.set(cmToRig(ox + uMid), cmToRig(vMid), cmToRig(oz - t - 18));
      } else if (op.wall === 'east') {
        plane.rotation.y = Math.PI / 2;
        plane.position.set(cmToRig(ox + W + t + 18), cmToRig(vMid), cmToRig(oz + uMid));
      } else {
        plane.rotation.y = Math.PI / 2;
        plane.position.set(cmToRig(ox - t - 18), cmToRig(vMid), cmToRig(oz + uMid));
      }
      plane.name = `window_sky_${op.openingId}`;
      plane.castShadow = false;
      plane.receiveShadow = false;
      plane.userData.isWindowSky = true;
      plane.userData.windowSkyMat = skyMat;
      group.add(plane);

      // Door/window jamb trim frame on the opening perimeter
      const frameMat = makeOpaqueMat(op.frameColorHex ?? '#F0ECE4', 0.65, 0.02);
      const fd = t + 2.5;
      const ft = 4;
      const frameGrp = new THREE.Group();
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(cmToRig(wSpan + ft * 2), cmToRig(ft), cmToRig(fd)), frameMat);
      topBar.position.set(0, cmToRig(op.heightCm * 0.5), 0);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(cmToRig(wSpan + ft * 2), cmToRig(ft), cmToRig(fd + 3)), frameMat);
      botBar.position.set(0, cmToRig(-op.heightCm * 0.5), 0);
      const lBar = new THREE.Mesh(new THREE.BoxGeometry(cmToRig(ft), cmToRig(op.heightCm), cmToRig(fd)), frameMat);
      lBar.position.set(cmToRig(-wSpan * 0.5), 0, 0);
      const rBar = new THREE.Mesh(new THREE.BoxGeometry(cmToRig(ft), cmToRig(op.heightCm), cmToRig(fd)), frameMat);
      rBar.position.set(cmToRig(wSpan * 0.5), 0, 0);
      frameGrp.add(topBar, botBar, lBar, rBar);
      if (op.wall === 'north') frameGrp.position.set(cmToRig(ox + uMid), cmToRig(vMid), cmToRig(oz + D + t * 0.5));
      else if (op.wall === 'south') frameGrp.position.set(cmToRig(ox + uMid), cmToRig(vMid), cmToRig(oz - t * 0.5));
      else if (op.wall === 'east') {
        frameGrp.rotation.y = Math.PI / 2;
        frameGrp.position.set(cmToRig(ox + W + t * 0.5), cmToRig(vMid), cmToRig(oz + uMid));
      } else {
        frameGrp.rotation.y = Math.PI / 2;
        frameGrp.position.set(cmToRig(ox - t * 0.5), cmToRig(vMid), cmToRig(oz + uMid));
      }
      group.add(frameGrp);
    }

    // Door jamb trim
    for (const op of loc.openings ?? []) {
      if (op.kind !== 'door') continue;
      const wSpan = op.rangeCm[1] - op.rangeCm[0];
      const uMid = (op.rangeCm[0] + op.rangeCm[1]) * 0.5;
      const vMid = y0 + op.heightCm * 0.5;
      const frameMat = makeOpaqueMat(op.frameColorHex ?? '#8F6F4E', 0.68, 0.02);
      const fd = t + 3;
      const ft = 4.5;
      const fg = new THREE.Group();
      const top = new THREE.Mesh(new THREE.BoxGeometry(cmToRig(wSpan + ft * 2), cmToRig(ft), cmToRig(fd)), frameMat);
      top.position.set(0, cmToRig(op.heightCm * 0.5 + ft * 0.25), 0);
      const left = new THREE.Mesh(new THREE.BoxGeometry(cmToRig(ft), cmToRig(op.heightCm), cmToRig(fd)), frameMat);
      left.position.set(cmToRig(-wSpan * 0.5 - ft * 0.25), 0, 0);
      const right = new THREE.Mesh(new THREE.BoxGeometry(cmToRig(ft), cmToRig(op.heightCm), cmToRig(fd)), frameMat);
      right.position.set(cmToRig(wSpan * 0.5 + ft * 0.25), 0, 0);
      fg.add(top, left, right);
      if (op.wall === 'south') fg.position.set(cmToRig(ox + uMid), cmToRig(vMid), cmToRig(oz - t * 0.5));
      else if (op.wall === 'north') fg.position.set(cmToRig(ox + uMid), cmToRig(vMid), cmToRig(oz + D + t * 0.5));
      else if (op.wall === 'east') {
        fg.rotation.y = Math.PI / 2;
        fg.position.set(cmToRig(ox + W + t * 0.5), cmToRig(vMid), cmToRig(oz + uMid));
      } else {
        fg.rotation.y = Math.PI / 2;
        fg.position.set(cmToRig(ox - t * 0.5), cmToRig(vMid), cmToRig(oz + uMid));
      }
      group.add(fg);
    }
  }

  // Opaque ceiling slab (bottom strictly at y0 + H; castShadow false so diagnostic overhead key light still illuminates interior cleanly!)
  if (loc.hasCeiling !== false && loc.kind !== 'exterior') {
    const ceilThickCm = 10;
    const ceilMat = makeOpaqueMat(ceilingHex, 0.92, 0.0, 'plaster', Math.max(1, W / 240), Math.max(1, D / 240));
    const ceilMesh = new THREE.Mesh(
      new THREE.BoxGeometry(cmToRig(W + t * 2), cmToRig(ceilThickCm), cmToRig(D + t * 2)),
      ceilMat
    );
    ceilMesh.position.set(cmToRig(ox + W * 0.5), cmToRig(y0 + H + ceilThickCm * 0.5), cmToRig(oz + D * 0.5));
    ceilMesh.castShadow = false;
    ceilMesh.receiveShadow = false;
    ceilMesh.name = 'ceiling_slab';
    group.add(ceilMesh);
  }

  // Subtle lightweight architectural contact AO strips for interior wall/floor/corner grounding
  if (loc.kind === 'interior' && segments.length > 0) {
    const ao = getSharedAoAssets();
    if (ao) {
      const aoGrp = buildInteriorAoStrips(loc, segments, ao);
      group.add(aoGrp);
      group.userData.aoGroup = aoGrp;
    }
  }

  // Stairs
  for (const st of loc.stairs ?? []) {
    const minX = Math.min(st.minX, st.maxX);
    const maxX = Math.max(st.minX, st.maxX);
    const minZ = Math.min(st.minZ, st.maxZ);
    const maxZ = Math.max(st.minZ, st.maxZ);
    const sw = maxX - minX;
    const sd = maxZ - minZ;
    const sh = st.endYCm - st.startYCm;
    const n = Math.max(2, st.stepCount);
    const mat = makeOpaqueMat(st.colorHex ?? '#C5B8A5', 0.78, 0.02, 'wood');
    for (let i = 0; i < n; i++) {
      const frac = (i + 1) / n;
      const stepH = Math.max(2, sh * frac);
      let bx = (minX + maxX) * 0.5;
      let bz = (minZ + maxZ) * 0.5;
      let bw = sw;
      let bd = sd;
      if (st.direction === 'north') {
        bd = sd / n;
        bz = minZ + (i + 0.5) * bd;
      } else if (st.direction === 'south') {
        bd = sd / n;
        bz = maxZ - (i + 0.5) * bd;
      } else if (st.direction === 'east') {
        bw = sw / n;
        bx = minX + (i + 0.5) * bw;
      } else {
        bw = sw / n;
        bx = maxX - (i + 0.5) * bw;
      }
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(cmToRig(bw), cmToRig(stepH), cmToRig(bd)), mat);
      mesh.position.set(cmToRig(bx), cmToRig(st.startYCm + stepH * 0.5), cmToRig(bz));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  return group;
}

// ---------- Missing Asset Diagnostic Placeholder ----------

function buildMissingAssetPlaceholder(prop: EvaluatedPropInstance): THREE.Group {
  const g = new THREE.Group();
  const w = Math.max(12, prop.dimensionsCm.x);
  const h = Math.max(12, prop.dimensionsCm.y);
  const d = Math.max(12, prop.dimensionsCm.z);
  const tex = getProceduralTexture('hazard', 1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : 0xd99b26,
    roughness: 0.6,
    metalness: 0.1,
    ...(tex ? { map: tex } : {}),
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(cmToRig(w), cmToRig(h), cmToRig(d)), mat);
  box.position.y = cmToRig(h * 0.5);
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);
  g.userData.isMissingPlaceholder = true;
  return g;
}

// ---------- Stylized Parametric Prop Builders (Roblox R15 aesthetic) ----------

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  xCm: number,
  yCm: number,
  zCm: number,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(cmToRig(xCm), cmToRig(yCm), cmToRig(zCm));
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  parent.add(m);
  return m;
}

export function buildParametricPropGroup(prop: EvaluatedPropInstance): THREE.Group {
  const root = new THREE.Group();
  root.name = `prop_${prop.instanceId}`;
  const def = prop.def;
  const W = prop.dimensionsCm.x;
  const H = prop.dimensionsCm.y;
  const D = prop.dimensionsCm.z;
  const primary = prop.colorHex;
  const secondary = def?.secondaryColorHex ?? '#D5C1A1';
  const rBase = def?.material?.roughness ?? 0.78;
  const mBase = def?.material?.metalness ?? 0.02;

  if (prop.isMissingAsset) {
    root.add(buildMissingAssetPlaceholder(prop));
    return root;
  }

  // Custom explicit parts list from JSON
  if (def?.parts && def.parts.length > 0) {
    for (const part of def.parts) {
      const pw = cmToRig(part.sizeCm.x);
      const ph = cmToRig(part.sizeCm.y);
      const pd = cmToRig(part.sizeCm.z);
      let geo: THREE.BufferGeometry;
      if (part.shape === 'cylinder') geo = new THREE.CylinderGeometry(pw * 0.5, pw * 0.5, ph, 18);
      else if (part.shape === 'sphere') geo = new THREE.SphereGeometry(Math.max(pw, ph, pd) * 0.5, 16, 12);
      else if (part.shape === 'cone') geo = new THREE.ConeGeometry(pw * 0.5, ph, 16);
      else if (part.shape === 'torus') geo = new THREE.TorusGeometry(pw * 0.42, Math.max(0.01, ph * 0.2), 10, 20);
      else geo = new THREE.BoxGeometry(pw, ph, pd);
      const isGlass = part.partRole === 'glass' || (part.material?.opacity !== undefined && part.material.opacity < 0.95);
      const mat = isGlass
        ? makeGlassMat(part.colorHex ?? '#C6E2F5', part.material?.opacity ?? 0.3)
        : makeOpaqueMat(
            part.colorHex ?? primary,
            part.material?.roughness ?? rBase,
            part.material?.metalness ?? mBase,
            part.material?.textureKind ?? 'none'
          );
      const mesh = addPart(root, geo, mat, part.positionCm.x, part.positionCm.y, part.positionCm.z, !isGlass, !isGlass);
      if (part.rotationDeg) {
        mesh.rotation.set(
          THREE.MathUtils.degToRad(part.rotationDeg.x),
          THREE.MathUtils.degToRad(part.rotationDeg.y),
          THREE.MathUtils.degToRad(part.rotationDeg.z)
        );
      }
      if (part.partRole === 'button') root.userData.alarmButton = mesh;
      if (part.partRole === 'drawer') root.userData.drawer = mesh;
      if (part.partRole === 'foliage') root.userData.foliagePivot = mesh;
    }
    return root;
  }

  const cat = prop.category;
  if (cat === 'bed') {
    const frameH = Math.min(22, H * 0.4);
    const mattH = H - frameH;
    const frameMat = makeOpaqueMat(secondary, 0.72, 0.02, 'wood');
    const mattMat = makeOpaqueMat('#F2EFEA', 0.9, 0.0, 'fabric');
    const blanketMat = makeOpaqueMat(primary, 0.88, 0.0, 'fabric', 2, 2);
    const pillowMat = makeOpaqueMat('#FAF8F5', 0.9, 0.0, 'fabric');
    // Bed frame base
    addPart(root, new RoundedBoxGeometry(cmToRig(W), cmToRig(frameH), cmToRig(D), 2, cmToRig(2)), frameMat, 0, frameH * 0.5, 0);
    // Headboard (at +Z north wall side)
    const hbH = Math.max(82, H + 34);
    addPart(root, new RoundedBoxGeometry(cmToRig(W + 2), cmToRig(hbH), cmToRig(8), 2, cmToRig(1.8)), frameMat, 0, hbH * 0.5, D * 0.5 - 4);
    // Mattress
    addPart(root, new RoundedBoxGeometry(cmToRig(W - 4), cmToRig(mattH), cmToRig(D - 10), 2, cmToRig(4)), mattMat, 0, frameH + mattH * 0.5, -2);
    // Soft blue blanket covering lower 68%
    const blD = D * 0.68;
    addPart(root, new RoundedBoxGeometry(cmToRig(W - 1), cmToRig(mattH * 0.52), cmToRig(blD), 2, cmToRig(4.5)), blanketMat, 0, H - mattH * 0.24, -D * 0.5 + blD * 0.5 + 2);
    // Pillow near headboard
    addPart(root, new RoundedBoxGeometry(cmToRig(W * 0.66), cmToRig(13), cmToRig(38), 2, cmToRig(5)), pillowMat, 0, H + 5.5, D * 0.5 - 30);
    return root;
  }

  if (cat === 'nightstand') {
    const woodMat = makeOpaqueMat(primary, 0.72, 0.02, 'wood');
    const knobMat = makeOpaqueMat('#4B3F33', 0.42, 0.35);
    const legH = 8;
    const bodyH = H - legH - 3;
    // 4 short tapered legs
    const lx = W * 0.5 - 5;
    const lz = D * 0.5 - 5;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addPart(root, new THREE.BoxGeometry(cmToRig(5), cmToRig(legH), cmToRig(5)), woodMat, sx * lx, legH * 0.5, sz * lz);
      }
    }
    // Cabinet body
    addPart(root, new RoundedBoxGeometry(cmToRig(W - 2), cmToRig(bodyH), cmToRig(D - 2), 2, cmToRig(1)), woodMat, 0, legH + bodyH * 0.5, 0);
    // Top overhanging surface strictly flush at y = H
    addPart(root, new RoundedBoxGeometry(cmToRig(W), cmToRig(3.2), cmToRig(D), 2, cmToRig(0.8)), woodMat, 0, H - 1.6, 0);
    // Upper & lower drawers on -Z front face
    const drawerGroup = new THREE.Group();
    const dFront1 = new THREE.Mesh(new RoundedBoxGeometry(cmToRig(W - 8), cmToRig(bodyH * 0.42), cmToRig(2), 2, cmToRig(0.5)), makeOpaqueMat('#C9B290', 0.68, 0.02, 'wood'));
    dFront1.position.set(0, cmToRig(legH + bodyH * 0.72), cmToRig(-D * 0.5 + 0.5));
    const knob1 = new THREE.Mesh(new THREE.SphereGeometry(cmToRig(1.8), 10, 10), knobMat);
    knob1.position.set(0, cmToRig(legH + bodyH * 0.72), cmToRig(-D * 0.5 - 1.8));
    drawerGroup.add(dFront1, knob1);
    drawerGroup.userData.restZ = 0;
    root.add(drawerGroup);
    root.userData.drawer = drawerGroup;

    addPart(root, new RoundedBoxGeometry(cmToRig(W - 8), cmToRig(bodyH * 0.42), cmToRig(2), 2, cmToRig(0.5)), makeOpaqueMat('#C9B290', 0.68, 0.02, 'wood'), 0, legH + bodyH * 0.26, -D * 0.5 + 0.5);
    addPart(root, new THREE.SphereGeometry(cmToRig(1.8), 10, 10), knobMat, 0, legH + bodyH * 0.26, -D * 0.5 - 1.8);
    return root;
  }

  if (cat === 'alarm_clock') {
    const bodyGrp = new THREE.Group();
    const radius = Math.min(W, H) * 0.39;
    const depth = Math.max(4.5, D);
    const centerY = radius + 1.2;
    const shellMat = makeOpaqueMat(primary, 0.82, 0.03); // matte white
    const metalMat = makeOpaqueMat('#D8DCE2', 0.35, 0.55);
    const footMat = makeOpaqueMat('#282D36', 0.45, 0.3);
    const dialTexOn = getProceduralTexture('alarm_dial');
    const dialTexOff = getProceduralTexture('alarm_dial_off');
    const dialMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.0,
      ...(dialTexOn ? { map: dialTexOn } : {}),
    });
    const glassMat = makeGlassMat('#EAF4FC', 0.18);

    // Two tiny feet resting strictly on y = 0
    for (const sx of [-1, 1]) {
      const foot = addPart(bodyGrp, new THREE.CylinderGeometry(cmToRig(1.1), cmToRig(1.3), cmToRig(2.2), 10), footMat, sx * (radius * 0.58), 1.1, 0);
      foot.rotation.z = sx * 0.35;
    }
    // Round clock casing (cylinder axis along Z)
    const casing = addPart(bodyGrp, new THREE.CylinderGeometry(cmToRig(radius), cmToRig(radius), cmToRig(depth * 0.78), 28), shellMat, 0, centerY, 0);
    casing.rotation.x = Math.PI / 2;
    // Front dial facing -Z (toward the bedroom center & S04 camera)
    const dial = addPart(bodyGrp, new THREE.CircleGeometry(cmToRig(radius * 0.86), 28), dialMat, 0, centerY, -depth * 0.4, false, false);
    dial.rotation.y = Math.PI;
    // Glass cover slightly in front of dial
    const glass = addPart(bodyGrp, new THREE.CircleGeometry(cmToRig(radius * 0.9), 28), glassMat, 0, centerY, -depth * 0.44, false, false);
    glass.rotation.y = Math.PI;
    // Twin stylized bells on top left/right
    for (const sx of [-1, 1]) {
      const bell = addPart(bodyGrp, new THREE.SphereGeometry(cmToRig(radius * 0.36), 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), metalMat, sx * (radius * 0.74), centerY + radius * 0.78, 0);
      bell.rotation.z = -sx * 0.62;
    }
    // Movable top snooze/stop button with top flush at H (14 cm); depressed travel keeps cap visibly above casing top
    const btnStem = addPart(bodyGrp, new THREE.CylinderGeometry(cmToRig(0.6), cmToRig(0.6), cmToRig(2.2), 10), metalMat, 0, centerY + radius + 0.5, 0);
    const btnMat = makeOpaqueMat('#D9483B', 0.42, 0.2);
    const btnCap = addPart(bodyGrp, new THREE.CylinderGeometry(cmToRig(2.1), cmToRig(1.9), cmToRig(1.4), 14), btnMat, 0, H - 0.7, 0);
    const btnGroup = new THREE.Group();
    bodyGrp.remove(btnStem);
    bodyGrp.remove(btnCap);
    btnGroup.add(btnStem, btnCap);
    btnGroup.userData.restY = 0;
    bodyGrp.add(btnGroup);

    root.add(bodyGrp);
    root.userData.alarmBody = bodyGrp;
    root.userData.alarmButton = btnGroup;
    root.userData.alarmButtonMat = btnMat;
    root.userData.alarmDialMat = dialMat;
    root.userData.alarmDialTexOn = dialTexOn;
    root.userData.alarmDialTexOff = dialTexOff;
    return root;
  }

  if (cat === 'desk') {
    const woodMat = makeOpaqueMat(primary, 0.7, 0.02, 'wood', 1.8, 1);
    const apronMat = makeOpaqueMat('#C4AD8B', 0.74, 0.02, 'wood');
    const topThick = 4.2;
    const legH = H - topThick;
    addPart(root, new RoundedBoxGeometry(cmToRig(W), cmToRig(topThick), cmToRig(D), 2, cmToRig(0.8)), woodMat, 0, H - topThick * 0.5, 0);
    addPart(root, new THREE.BoxGeometry(cmToRig(W - 10), cmToRig(9), cmToRig(D - 10)), apronMat, 0, legH - 4.5, 0);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addPart(root, new THREE.BoxGeometry(cmToRig(5.5), cmToRig(legH), cmToRig(5.5)), apronMat, sx * (W * 0.5 - 5), legH * 0.5, sz * (D * 0.5 - 5));
      }
    }
    return root;
  }

  if (cat === 'chair') {
    const woodMat = makeOpaqueMat(primary, 0.72, 0.02, 'wood');
    const seatH = 45 * (H / 90);
    const seatThick = 3.8;
    const legH = seatH - seatThick;
    const inset = 4.5;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addPart(root, new THREE.BoxGeometry(cmToRig(4.2), cmToRig(legH), cmToRig(4.2)), woodMat, sx * (W * 0.5 - inset), legH * 0.5, sz * (D * 0.5 - inset));
      }
    }
    // Seat panel top flush at seatH (45 cm)
    addPart(root, new RoundedBoxGeometry(cmToRig(W), cmToRig(seatThick), cmToRig(D), 2, cmToRig(0.9)), woodMat, 0, seatH - seatThick * 0.5, 0);
    // Backrest posts & slats on +Z side (so default actor sits facing -Z or rotate chair 180° for desk)
    const backH = H - seatH;
    for (const sx of [-1, 1]) {
      addPart(root, new THREE.BoxGeometry(cmToRig(4.2), cmToRig(backH), cmToRig(4.2)), woodMat, sx * (W * 0.5 - inset), seatH + backH * 0.5, D * 0.5 - inset);
    }
    addPart(root, new RoundedBoxGeometry(cmToRig(W - 4), cmToRig(13), cmToRig(3), 2, cmToRig(0.6)), woodMat, 0, H - 9, D * 0.5 - inset);
    addPart(root, new RoundedBoxGeometry(cmToRig(W - 8), cmToRig(9), cmToRig(2.6), 2, cmToRig(0.5)), woodMat, 0, seatH + backH * 0.42, D * 0.5 - inset);
    return root;
  }

  if (cat === 'door') {
    const pivotMode = def?.pivot ?? 'hinge';
    const hingeSide = def?.hingeSide ?? 'maxX';
    const hingeOff = getDoorHingeLocalOffset(prop.dimensionsCm, pivotMode, hingeSide);
    const leafCenter = getDoorLeafCenterFromHinge(prop.dimensionsCm, hingeSide);
    const hingePivot = new THREE.Group();
    hingePivot.position.set(cmToRig(hingeOff.x), 0, cmToRig(hingeOff.z));

    const doorMat = makeOpaqueMat(primary, 0.68, 0.02, 'wood', 1, 2);
    const panelMat = makeOpaqueMat('#A67F58', 0.72, 0.02, 'wood');
    const handleMat = makeOpaqueMat(secondary, 0.3, 0.72);

    addPart(hingePivot, new RoundedBoxGeometry(cmToRig(W), cmToRig(H), cmToRig(D), 2, cmToRig(0.6)), doorMat, leafCenter.x, leafCenter.y, leafCenter.z);
    // Decorative recessed-look panels on both faces
    for (const sz of [-1, 1]) {
      addPart(hingePivot, new THREE.BoxGeometry(cmToRig(W * 0.7), cmToRig(H * 0.36), cmToRig(0.9)), panelMat, leafCenter.x, H * 0.72, leafCenter.z + sz * (D * 0.5 + 0.3));
      addPart(hingePivot, new THREE.BoxGeometry(cmToRig(W * 0.7), cmToRig(H * 0.34), cmToRig(0.9)), panelMat, leafCenter.x, H * 0.27, leafCenter.z + sz * (D * 0.5 + 0.3));
      // Door handle on latch edge
      const handleX = hingeSide === 'maxX' ? -W + 11 : hingeSide === 'minX' ? W - 11 : leafCenter.x;
      addPart(hingePivot, new RoundedBoxGeometry(cmToRig(11), cmToRig(2.4), cmToRig(3.2), 2, cmToRig(0.8)), handleMat, handleX, 102, leafCenter.z + sz * (D * 0.5 + 2.8));
    }

    root.add(hingePivot);
    root.userData.doorHingePivot = hingePivot;
    root.userData.hingeSide = hingeSide;
    return root;
  }

  if (cat === 'window') {
    const frameMat = makeOpaqueMat(primary, 0.62, 0.02);
    const glassMat = makeGlassMat(secondary, def?.material?.opacity ?? 0.28);
    const ft = 5;
    addPart(root, new THREE.BoxGeometry(cmToRig(W), cmToRig(ft), cmToRig(D)), frameMat, 0, H - ft * 0.5, 0);
    addPart(root, new THREE.BoxGeometry(cmToRig(W), cmToRig(ft), cmToRig(D + 2)), frameMat, 0, ft * 0.5, 0);
    addPart(root, new THREE.BoxGeometry(cmToRig(ft), cmToRig(H), cmToRig(D)), frameMat, -W * 0.5 + ft * 0.5, H * 0.5, 0);
    addPart(root, new THREE.BoxGeometry(cmToRig(ft), cmToRig(H), cmToRig(D)), frameMat, W * 0.5 - ft * 0.5, H * 0.5, 0);
    // Center cross mullions
    addPart(root, new THREE.BoxGeometry(cmToRig(3), cmToRig(H - ft * 2), cmToRig(D * 0.7)), frameMat, 0, H * 0.5, 0);
    addPart(root, new THREE.BoxGeometry(cmToRig(W - ft * 2), cmToRig(3), cmToRig(D * 0.7)), frameMat, 0, H * 0.5, 0);
    // Glass pane (transparent, depthWrite: false)
    addPart(root, new THREE.BoxGeometry(cmToRig(W - ft * 2), cmToRig(H - ft * 2), cmToRig(1)), glassMat, 0, H * 0.5, 0, false, false);
    return root;
  }

  if (cat === 'road') {
    const mat = makeOpaqueMat('#FFFFFF', 0.92, 0.0, 'asphalt', Math.max(1, W / 420), 1);
    addPart(root, new THREE.BoxGeometry(cmToRig(W), cmToRig(H), cmToRig(D)), mat, 0, H * 0.5, 0, false, true);
    return root;
  }

  if (cat === 'sidewalk') {
    const mat = makeOpaqueMat(primary, 0.88, 0.0, 'concrete', Math.max(1, W / 200), Math.max(1, D / 180));
    addPart(root, new THREE.BoxGeometry(cmToRig(W), cmToRig(H), cmToRig(D)), mat, 0, H * 0.5, 0, false, true);
    return root;
  }

  if (cat === 'building') {
    const bodyMat = makeOpaqueMat(primary, 0.82, 0.02, 'brick', Math.max(1, W / 260), Math.max(1, H / 260));
    const roofMat = makeOpaqueMat(secondary, 0.86, 0.04);
    addPart(root, new THREE.BoxGeometry(cmToRig(W), cmToRig(H - 22), cmToRig(D)), bodyMat, 0, (H - 22) * 0.5, 0);
    addPart(root, new THREE.BoxGeometry(cmToRig(W + 18), cmToRig(22), cmToRig(D + 18)), roofMat, 0, H - 11, 0);
    // Ground-floor entrance door silhouette
    addPart(root, new THREE.BoxGeometry(cmToRig(Math.min(130, W * 0.28)), cmToRig(220), cmToRig(8)), makeOpaqueMat('#4C4035', 0.7, 0.05), 0, 110, D * 0.5 + 2);
    return root;
  }

  if (cat === 'tree') {
    const trunkH = H * 0.48;
    const trunkMat = makeOpaqueMat(secondary, 0.88, 0.0, 'wood');
    const leafMat1 = makeOpaqueMat(primary, 0.84, 0.0);
    const leafMat2 = makeOpaqueMat('#4A7844', 0.86, 0.0);
    addPart(root, new THREE.CylinderGeometry(cmToRig(W * 0.1), cmToRig(W * 0.15), cmToRig(trunkH), 10), trunkMat, 0, trunkH * 0.5, 0);
    const foliagePivot = new THREE.Group();
    foliagePivot.position.set(0, cmToRig(trunkH * 0.88), 0);
    addPart(foliagePivot, new THREE.DodecahedronGeometry(cmToRig(W * 0.44), 1), leafMat1, 0, H * 0.26, 0);
    addPart(foliagePivot, new THREE.DodecahedronGeometry(cmToRig(W * 0.32), 1), leafMat2, W * 0.2, H * 0.18, W * 0.14);
    addPart(foliagePivot, new THREE.DodecahedronGeometry(cmToRig(W * 0.3), 1), leafMat2, -W * 0.2, H * 0.2, -W * 0.12);
    root.add(foliagePivot);
    root.userData.foliagePivot = foliagePivot;
    return root;
  }

  if (cat === 'lamp') {
    const poleMat = makeOpaqueMat(primary, 0.44, 0.42);
    if (H <= 120) {
      // Compact table/bedside lamp with warm fabric shade and emissive bulb core
      const baseH = Math.max(3, H * 0.1);
      const stemH = Math.max(8, H * 0.46);
      const shadeH = Math.max(10, H * 0.44);
      const shadeRBot = Math.max(6, Math.min(W, D) * 0.48);
      const shadeRTop = shadeRBot * 0.68;
      const shadeMat = makeOpaqueMat('#F5E6CC', 0.86, 0.0, 'fabric', 1, 1, {
        emissive: new THREE.Color(secondary),
        emissiveIntensity: 0.55,
      });
      const glowMat = makeOpaqueMat(secondary, 0.28, 0.0, 'none', 1, 1, {
        emissive: new THREE.Color(secondary),
        emissiveIntensity: 1.4,
      });
      addPart(root, new THREE.CylinderGeometry(cmToRig(shadeRBot * 0.56), cmToRig(shadeRBot * 0.66), cmToRig(baseH), 16), poleMat, 0, baseH * 0.5, 0);
      addPart(root, new THREE.CylinderGeometry(cmToRig(1.6), cmToRig(2.2), cmToRig(stemH), 12), poleMat, 0, baseH + stemH * 0.5, 0);
      addPart(root, new THREE.CylinderGeometry(cmToRig(shadeRTop), cmToRig(shadeRBot), cmToRig(shadeH), 18), shadeMat, 0, baseH + stemH + shadeH * 0.45, 0, true, false);
      addPart(root, new THREE.SphereGeometry(cmToRig(Math.min(4.2, shadeRBot * 0.28)), 12, 10), glowMat, 0, baseH + stemH + shadeH * 0.22, 0, false, false);
      root.userData.lampGlowMat = glowMat;
      root.userData.lampShadeMat = shadeMat;
      return root;
    }
    const glowMat = makeOpaqueMat(secondary, 0.3, 0.0, 'none', 1, 1, { emissive: new THREE.Color(secondary), emissiveIntensity: 0.65 });
    addPart(root, new THREE.CylinderGeometry(cmToRig(10), cmToRig(14), cmToRig(24), 10), poleMat, 0, 12, 0);
    addPart(root, new THREE.CylinderGeometry(cmToRig(4.5), cmToRig(6), cmToRig(H - 42), 10), poleMat, 0, 24 + (H - 42) * 0.5, 0);
    addPart(root, new THREE.BoxGeometry(cmToRig(36), cmToRig(6), cmToRig(6)), poleMat, 14, H - 20, 0);
    addPart(root, new THREE.SphereGeometry(cmToRig(12), 12, 10), glowMat, 28, H - 28, 0, false, false);
    root.userData.lampGlowMat = glowMat;
    return root;
  }

  if (cat === 'cup') {
    const cupMat = makeOpaqueMat(primary, 0.3, 0.04);
    const rimMat = makeOpaqueMat(secondary, 0.28, 0.55);
    const r = Math.min(W, D) * 0.44;
    addPart(root, new THREE.CylinderGeometry(cmToRig(r), cmToRig(r * 0.86), cmToRig(H), 18), cupMat, 0, H * 0.5, 0);
    const handle = addPart(root, new THREE.TorusGeometry(cmToRig(r * 0.58), cmToRig(1.0), 8, 16, Math.PI), rimMat, r, H * 0.52, 0);
    handle.rotation.z = -Math.PI / 2;
    return root;
  }

  if (cat === 'book') {
    const coverMat = makeOpaqueMat(primary, 0.72, 0.02);
    const pageMat = makeOpaqueMat(secondary, 0.9, 0.0);
    addPart(root, new THREE.BoxGeometry(cmToRig(W), cmToRig(H), cmToRig(D)), coverMat, 0, H * 0.5, 0);
    addPart(root, new THREE.BoxGeometry(cmToRig(W - 2.2), cmToRig(H * 0.72), cmToRig(D - 1.6)), pageMat, 0.8, H * 0.5, 0);
    return root;
  }

  if (cat === 'curtain') {
    const mat = makeOpaqueMat(primary, 0.9, 0.0, 'fabric');
    const pivot = new THREE.Group();
    pivot.position.set(0, cmToRig(H), 0);
    addPart(pivot, new THREE.BoxGeometry(cmToRig(W * 0.44), cmToRig(H), cmToRig(D)), mat, -W * 0.28, -H * 0.5, 0);
    addPart(pivot, new THREE.BoxGeometry(cmToRig(W * 0.44), cmToRig(H), cmToRig(D)), mat, W * 0.28, -H * 0.5, 0);
    root.add(pivot);
    root.userData.foliagePivot = pivot;
    return root;
  }

  if (cat === 'vehicle') {
    const bodyMat = makeOpaqueMat(primary, 0.34, 0.3);
    const wheelMat = makeOpaqueMat(secondary, 0.82, 0.1);
    const glassMat = makeGlassMat('#9EC0D9', 0.45);
    addPart(root, new RoundedBoxGeometry(cmToRig(W), cmToRig(H * 0.46), cmToRig(D), 2, cmToRig(10)), bodyMat, 0, H * 0.38, 0);
    addPart(root, new RoundedBoxGeometry(cmToRig(W * 0.86), cmToRig(H * 0.38), cmToRig(D * 0.52), 2, cmToRig(10)), bodyMat, 0, H * 0.76, -D * 0.04);
    addPart(root, new THREE.BoxGeometry(cmToRig(W * 0.88), cmToRig(H * 0.28), cmToRig(D * 0.46)), glassMat, 0, H * 0.76, -D * 0.04, false, false);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const w = addPart(root, new THREE.CylinderGeometry(cmToRig(30), cmToRig(30), cmToRig(22), 14), wheelMat, sx * (W * 0.46), 30, sz * (D * 0.32));
        w.rotation.z = Math.PI / 2;
      }
    }
    return root;
  }

  if (cat === 'fence') {
    const mat = makeOpaqueMat(primary, 0.8, 0.03, 'wood');
    const posts = Math.max(2, Math.round(W / 32));
    for (let i = 0; i < posts; i++) {
      const px = -W * 0.5 + (i / Math.max(1, posts - 1)) * W;
      addPart(root, new THREE.BoxGeometry(cmToRig(8), cmToRig(H), cmToRig(D)), mat, px, H * 0.5, 0);
    }
    addPart(root, new THREE.BoxGeometry(cmToRig(W), cmToRig(10), cmToRig(D * 0.7)), mat, 0, H * 0.75, 0);
    addPart(root, new THREE.BoxGeometry(cmToRig(W), cmToRig(10), cmToRig(D * 0.7)), mat, 0, H * 0.28, 0);
    return root;
  }

  // Generic primitive
  const mat = makeOpaqueMat(primary, rBase, mBase, def?.material?.textureKind ?? 'none');
  const shape = def?.shape ?? 'box';
  let geo: THREE.BufferGeometry;
  if (shape === 'cylinder') geo = new THREE.CylinderGeometry(cmToRig(W * 0.5), cmToRig(W * 0.5), cmToRig(H), 20);
  else if (shape === 'sphere') geo = new THREE.SphereGeometry(cmToRig(Math.max(W, H, D) * 0.5), 18, 14);
  else if (shape === 'cone') geo = new THREE.ConeGeometry(cmToRig(W * 0.5), cmToRig(H), 18);
  else geo = new RoundedBoxGeometry(cmToRig(W), cmToRig(H), cmToRig(D), 2, cmToRig(Math.min(2, Math.min(W, H, D) * 0.1)));
  addPart(root, geo, mat, 0, H * 0.5, 0);
  return root;
}

// ---------- Async World GLB Cache & Loader ----------

interface CachedGlbEntry {
  status: 'loading' | 'ready' | 'failed';
  template?: THREE.Group;
  reason?: string;
}

const glbLoader = new GLTFLoader();
const worldGlbCache = new Map<string, CachedGlbEntry>();

function requestWorldGlb(
  def: WorldPropDef,
  world: EpisodeWorldState | null | undefined,
  onReady: () => void
): { key: string; entry: CachedGlbEntry } | null {
  if (def.source !== 'glb') return null;
  const ar = def.assetRef;
  const linked = ar?.assetId ? (world?.assetRefs ?? []).find((a) => a.assetId === ar.assetId) : undefined;
  const mediaId = ar?.mediaId || linked?.mediaId || null;
  const url = ar?.url || linked?.url || null;
  const key = mediaId || url || ar?.assetId || def.propId;
  const existing = worldGlbCache.get(key);
  if (existing) return { key, entry: existing };

  if (url && !isSafeWorldAssetUrl(url)) {
    const failed: CachedGlbEntry = { status: 'failed', reason: `unsafe_asset_path: ${url}` };
    worldGlbCache.set(key, failed);
    return { key, entry: failed };
  }
  if (!mediaId && !url) {
    const failed: CachedGlbEntry = { status: 'failed', reason: 'GLB tanpa sumber mediaId/url' };
    worldGlbCache.set(key, failed);
    return { key, entry: failed };
  }

  const entry: CachedGlbEntry = { status: 'loading' };
  worldGlbCache.set(key, entry);

  (async () => {
    try {
      let buffer: ArrayBuffer | null = null;
      if (mediaId) {
        const stored = await getEpisodeMediaBinary(mediaId);
        if (stored && isValidGltfOrGlbBuffer(stored.buffer, stored.fileName)) {
          buffer = stored.buffer;
        }
      }
      if (!buffer && url) {
        const fetched = await fetchVerifiedGlbBuffer(url, ar?.fileName || undefined);
        if (fetched.ok) buffer = fetched.buffer;
        else {
          entry.status = 'failed';
          entry.reason = fetched.reason;
          onReady();
          return;
        }
      }
      if (!buffer) {
        entry.status = 'failed';
        entry.reason = `Aset GLB "${ar?.fileName || def.propId}" tidak ditemukan.`;
        onReady();
        return;
      }
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        glbLoader.parse(buffer!, '', (res) => resolve(res), (err) => reject(err));
      });
      const tpl = gltf.scene;
      tpl.traverse((child) => {
        const m = child as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
          if (m.geometry) m.geometry.userData.sharedGeometry = true;
        }
      });
      entry.template = tpl;
      entry.status = 'ready';
    } catch (err) {
      entry.status = 'failed';
      entry.reason = err instanceof Error ? err.message : 'Gagal parse GLB';
    }
    onReady();
  })();

  return { key, entry };
}

function buildFittedGlbClone(template: THREE.Group, prop: EvaluatedPropInstance): THREE.Group {
  const wrapper = new THREE.Group();
  const clone = template.clone(true);
  // Clone mutable materials so per-instance tweaks stay isolated
  clone.traverse((child) => {
    const m = child as THREE.Mesh;
    if (m.isMesh && m.material) {
      if (Array.isArray(m.material)) m.material = m.material.map((mt) => mt.clone());
      else m.material = m.material.clone();
    }
  });
  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxSrc = Math.max(size.x, size.y, size.z, 1e-4);
  const targetMax = cmToRig(Math.max(prop.dimensionsCm.x, prop.dimensionsCm.y, prop.dimensionsCm.z));
  const scale = targetMax / maxSrc;
  clone.scale.multiplyScalar(scale);
  clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  auditAndEnhanceObjectMaterials(clone, {
    maxAnisotropy: worldTextureAnisotropy,
    kind: 'glb_prop',
  });
  wrapper.add(clone);
  return wrapper;
}

// ---------- Live World Scene Graph Synchronizer ----------

export interface WorldSceneHandle {
  root: THREE.Group;
  locationKey: string | null;
  locationGroup: THREE.Group | null;
  propNodes: Map<string, { signature: string; group: THREE.Group }>;
  missingAssetKeys: Set<string>;
}

export function createWorldSceneHandle(): WorldSceneHandle {
  const root = new THREE.Group();
  root.name = 'kiboverse_world_root';
  return {
    root,
    locationKey: null,
    locationGroup: null,
    propNodes: new Map(),
    missingAssetKeys: new Set(),
  };
}

function locationSignature(loc: WorldLocationDef): string {
  return JSON.stringify({
    id: loc.locationId,
    k: loc.kind,
    o: loc.originCm,
    s: loc.sizeCm,
    t: loc.wallThicknessCm,
    c: loc.hasCeiling,
    ch: loc.ceilingHeightCm,
    p: loc.palette,
    op: loc.openings,
    st: loc.stairs,
    ft: loc.floorTextureKind,
  });
}

export function syncWorldSceneGraph(
  handle: WorldSceneHandle,
  rawWorld: EpisodeWorldState | null | undefined,
  evaluated: EvaluatedWorldState,
  onAsyncAssetReady: () => void,
  visual?: EvaluatedVisualState | null
): { loadingCount: number } {
  let loadingCount = 0;

  if (!evaluated.location) {
    if (handle.locationGroup) {
      handle.root.remove(handle.locationGroup);
      disposeObject3D(handle.locationGroup);
      handle.locationGroup = null;
      handle.locationKey = null;
    }
    for (const node of handle.propNodes.values()) {
      handle.root.remove(node.group);
      disposeObject3D(node.group);
    }
    handle.propNodes.clear();
    return { loadingCount: 0 };
  }

  // Sync location architecture
  const locSig = locationSignature(evaluated.location);
  if (handle.locationKey !== locSig) {
    if (handle.locationGroup) {
      handle.root.remove(handle.locationGroup);
      disposeObject3D(handle.locationGroup);
    }
    handle.locationGroup = buildLocationGroup(evaluated.location);
    handle.root.add(handle.locationGroup);
    handle.locationKey = locSig;
  }

  const activeIds = new Set<string>();
  for (const prop of evaluated.props) {
    activeIds.add(prop.instanceId);
    let glbStatus: 'none' | 'loading' | 'ready' | 'failed' = 'none';
    let glbTemplate: THREE.Group | undefined;

    if (prop.def && prop.def.source === 'glb') {
      const req = requestWorldGlb(prop.def, rawWorld, onAsyncAssetReady);
      if (req) {
        glbStatus = req.entry.status;
        glbTemplate = req.entry.template;
        if (glbStatus === 'loading') loadingCount += 1;
        if (glbStatus === 'failed') handle.missingAssetKeys.add(req.key);
        else handle.missingAssetKeys.delete(req.key);
      }
    }

    const sig = `${prop.propId}|${prop.dimensionsCm.x.toFixed(1)},${prop.dimensionsCm.y.toFixed(1)},${prop.dimensionsCm.z.toFixed(1)}|${prop.colorHex}|${prop.isMissingAsset ? 'M' : 'O'}|${glbStatus}`;
    let entry = handle.propNodes.get(prop.instanceId);

    if (!entry || entry.signature !== sig) {
      if (entry) {
        handle.root.remove(entry.group);
        disposeObject3D(entry.group);
      }
      let grp: THREE.Group;
      if (prop.isMissingAsset || glbStatus === 'failed') {
        grp = buildMissingAssetPlaceholder(prop);
      } else if (glbStatus === 'ready' && glbTemplate) {
        grp = buildFittedGlbClone(glbTemplate, prop);
      } else if (glbStatus === 'loading') {
        grp = new THREE.Group();
        const wire = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(cmToRig(prop.dimensionsCm.x), cmToRig(prop.dimensionsCm.y), cmToRig(prop.dimensionsCm.z))),
          new THREE.LineBasicMaterial({ color: 0xf6c453 })
        );
        wire.position.y = cmToRig(prop.dimensionsCm.y * 0.5);
        grp.add(wire);
      } else {
        grp = buildParametricPropGroup(prop);
      }
      if (glbStatus !== 'loading' && !prop.isMissingAsset) {
        attachPropContactShadow(grp, prop);
      }
      grp.name = `prop_${prop.instanceId}`;
      handle.root.add(grp);
      entry = { signature: sig, group: grp };
      handle.propNodes.set(prop.instanceId, entry);
    }

    // Apply live deterministic transforms & animated sub-parts
    const g = entry.group;
    g.visible = prop.visible;
    g.position.set(
      cmToRig(prop.positionCm.x + prop.secondaryOffsetCm.x),
      cmToRig(prop.positionCm.y + prop.secondaryOffsetCm.y),
      cmToRig(prop.positionCm.z + prop.secondaryOffsetCm.z)
    );
    g.rotation.set(
      THREE.MathUtils.degToRad(prop.rotationDeg.x),
      THREE.MathUtils.degToRad(prop.rotationDeg.y),
      THREE.MathUtils.degToRad(prop.rotationDeg.z)
    );

    if (g.userData.doorHingePivot) {
      const openAngle = prop.state.openAngleDeg ?? (prop.state.openRatio ?? 0) * 90;
      (g.userData.doorHingePivot as THREE.Object3D).rotation.y = getDoorHingeSignedYawRad(
        g.userData.hingeSide,
        openAngle
      );
    }

    if (g.userData.alarmButton) {
      const pr = prop.state.pressedRatio ?? 0;
      const btn = g.userData.alarmButton as THREE.Object3D;
      btn.position.y = (btn.userData.restY ?? 0) - cmToRig(pr * 0.95);
      const isOff = prop.state.ringing === false || prop.state.active === false;
      const btnMat = g.userData.alarmButtonMat as THREE.MeshStandardMaterial | undefined;
      if (btnMat) {
        btnMat.color.setHex(isOff ? 0x5c6470 : 0xd9483b);
      }
      const dialMat = g.userData.alarmDialMat as THREE.MeshStandardMaterial | undefined;
      if (dialMat) {
        const nextTex = isOff ? g.userData.alarmDialTexOff : g.userData.alarmDialTexOn;
        if (nextTex && dialMat.map !== nextTex) {
          dialMat.map = nextTex;
          dialMat.needsUpdate = true;
        }
      }
      const body = g.userData.alarmBody as THREE.Object3D | undefined;
      if (body) {
        if (prop.state.ringing === true) {
          body.rotation.z = Math.sin(evaluated.timeSec * 42) * 0.045;
        } else {
          body.rotation.z = 0;
        }
      }
    }

    if (g.userData.drawer) {
      const dr = g.userData.drawer as THREE.Object3D;
      dr.position.z = (dr.userData.restZ ?? 0) - cmToRig((prop.state.slideRatio ?? 0) * prop.dimensionsCm.z * 0.45);
    }

    if (g.userData.foliagePivot) {
      const fp = g.userData.foliagePivot as THREE.Object3D;
      fp.rotation.x = THREE.MathUtils.degToRad(prop.secondaryRotDeg.x);
      fp.rotation.z = THREE.MathUtils.degToRad(prop.secondaryRotDeg.z);
    }

    // Update grounded prop contact shadow visibility (hide when carried by an actor or disabled)
    const csm = g.userData.contactShadowMesh as THREE.Mesh | undefined;
    if (csm) {
      const isCarried = Boolean(prop.state.ownerActorId);
      const showContact = visual ? visual.contactShadow : true;
      csm.visible = prop.visible && !isCarried && showContact;
    }

    // Modulate practical lamp emissive glow based on mood profile & prop active state
    const glowMat = g.userData.lampGlowMat as THREE.MeshStandardMaterial | undefined;
    if (glowMat) {
      const propActive = prop.state.active !== false;
      const lit = propActive && (visual ? visual.lampEnabled : true);
      const lampHex = visual ? visual.lampColorHex : '#FFE2B0';
      const mult = visual ? Math.min(2.4, 0.55 + visual.lampIntensity * 0.75) : 0.85;
      glowMat.emissive.set(lampHex);
      glowMat.emissiveIntensity = lit ? mult : 0.08;
      const shadeMat = g.userData.lampShadeMat as THREE.MeshStandardMaterial | undefined;
      if (shadeMat) {
        shadeMat.emissive.set(lampHex);
        shadeMat.emissiveIntensity = lit ? mult * 0.42 : 0.0;
      }
    }
  }

  // Sync shared AO/contact shadow opacity and window backing tint to active P2.5 visual state
  const ao = cachedAoAssets;
  if (ao && visual) {
    ao.aoFloorMat.opacity = visual.aoEnabled ? Math.min(0.38, 0.34 * visual.aoIntensity) : 0;
    ao.aoCornerMat.opacity = visual.aoEnabled ? Math.min(0.28, 0.24 * visual.aoIntensity) : 0;
    ao.aoCeilMat.opacity = visual.aoEnabled ? Math.min(0.24, 0.2 * visual.aoIntensity) : 0;
    ao.propShadowMat.opacity = visual.contactShadow ? visual.contactShadowOpacity : 0;
  }
  if (handle.locationGroup && visual) {
    const aoGrp = handle.locationGroup.userData.aoGroup as THREE.Group | undefined;
    if (aoGrp) aoGrp.visible = visual.aoEnabled && visual.aoIntensity > 0.01;
    handle.locationGroup.traverse((child) => {
      if (child.userData?.isWindowSky && child.userData.windowSkyMat) {
        (child.userData.windowSkyMat as THREE.MeshBasicMaterial).color.set(visual.windowSkyHex);
      }
    });
  }

  // Remove & dispose stale prop nodes
  for (const [id, node] of Array.from(handle.propNodes.entries())) {
    if (!activeIds.has(id)) {
      handle.root.remove(node.group);
      disposeObject3D(node.group);
      handle.propNodes.delete(id);
    }
  }

  return { loadingCount };
}

export function disposeWorldSceneHandle(handle: WorldSceneHandle): void {
  if (handle.locationGroup) {
    handle.root.remove(handle.locationGroup);
    disposeObject3D(handle.locationGroup);
    handle.locationGroup = null;
    handle.locationKey = null;
  }
  for (const node of handle.propNodes.values()) {
    handle.root.remove(node.group);
    disposeObject3D(node.group);
  }
  handle.propNodes.clear();
}
