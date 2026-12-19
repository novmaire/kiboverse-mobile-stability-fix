import { forwardRef, memo, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { shouldResizeViewport } from './stabilityHelpers';
import {
  type CharacterRig,
  type FaceParams,
  type MotionTestMode,
  createPlainStudioEnvironment,
  createStudioKit,
  detectSoftwareGl,
} from './engine';
import { createLumiRig } from './lumi';
import { type HeadConfig, DEFAULT_HEAD_CONFIG } from './headEngine';
import { type AccessoryConfig, DEFAULT_ACCESSORY_CONFIG } from './accessoriesEngine';
import {
  type ExternalHairConfig,
  type LoadedExternalHairAsset,
  DEFAULT_EXTERNAL_HAIR_CONFIG,
} from './gltfHairLoader';
import {
  type ExternalAccessoryConfig,
  type LoadedExternalAccessoryAsset,
  DEFAULT_EXTERNAL_ACCESSORY_CONFIG,
} from './gltfAccessoryLoader';
import type {
  CustomClothingFitConfig,
  LoadedExternalClothingAsset,
} from './gltfClothingLoader';
import {
  type ExpressionKey,
  type EyeCustomConfig,
  type FaceStyleId,
  DEFAULT_EYE_CUSTOM_CONFIG,
  DEFAULT_FACE_STYLE,
} from './faceEngine';
import {
  type OutfitFittingConfig,
  type OutfitId,
  DEFAULT_OUTFIT_FITTING,
  DEFAULT_OUTFIT_ID,
} from './clothingEngine';
import { type BodyProfileId, DEFAULT_BODY_PROFILE } from './bodyProfile';
import { type MotionPreviewConfig, evaluateMotionPreviewPose } from './motionEngine';

export interface PresetViewOptions {
  polarRad?: number;
  distance?: number;
  target?: [number, number, number];
}

export interface LumiViewportHandle {
  resetCamera: () => void;
  orbitBy: (deltaAzimuthRad: number) => void;
  setPresetView: (azimuthRad: number, options?: PresetViewOptions) => void;
  zoomBy: (scale: number) => void;
  setExpression: (face: FaceParams) => void;
  setExpressionPreset: (key: ExpressionKey, intensity?: number) => void;
  setExpressionIntensity: (intensity: number) => void;
  setFaceStyle: (style: FaceStyleId) => void;
  setFaceConfig: (style: FaceStyleId, custom: EyeCustomConfig) => void;
  setGaze: (gx: number, gy: number) => void;
  triggerBlink: () => void;
  setAutoBlink: (enabled: boolean) => void;
  setAppearance: (
    head: HeadConfig,
    accessories: AccessoryConfig,
    external?: { asset: LoadedExternalHairAsset | null; config: ExternalHairConfig },
    externalAccessory?: { asset: LoadedExternalAccessoryAsset | null; config: ExternalAccessoryConfig } | null
  ) => void;
  setExternalAccessory: (
    externalAccessory: { asset: LoadedExternalAccessoryAsset | null; config: ExternalAccessoryConfig } | null
  ) => void;
  setOutfit: (
    outfitId: OutfitId,
    fitting?: Partial<OutfitFittingConfig>,
    bodyProfile?: BodyProfileId,
    externalClothing?: {
      asset: LoadedExternalClothingAsset | null;
      fit?: Partial<CustomClothingFitConfig> | null;
    } | null
  ) => void;
  setOutfitComposition: (opts: {
    composition: import('./clothingCatalog').ActiveOutfitComposition;
    catalogById: Map<string, import('./clothingCatalog').ClothingAssetMetadata>;
    bodyType: import('./bodyProfile').CharacterTypeId;
    bodyProfile?: BodyProfileId;
    fitV2Map?: Record<string, import('./clothingCatalog').SmartFitV2Config>;
    externalAssetsById?: Map<string, LoadedExternalClothingAsset>;
    materialOverride?: import('./clothingCatalog').ClothingMaterialOverride | null;
  }) => void;
  exportActiveClothingGlb: (fileName?: string) => Promise<{ blob: Blob; fileName: string; byteLength: number } | null>;
  setBodyProfile: (profile: BodyProfileId) => void;
  setBodyScale: (scale: { x: number; y: number; z: number }) => void;
  setSkinColor: (hex: string) => void;
  setMotionMode: (mode: MotionTestMode) => void;
  setMotionPreview: (config: MotionPreviewConfig | null) => void;
  resetPose: () => void;
  setOutline: (visible: boolean) => void;
  captureSnapshot: () => string | null;
  getCameraPose: () => { pos: [number, number, number]; target: [number, number, number] } | null;
  setCameraPose: (pos: [number, number, number], target: [number, number, number]) => void;
}

interface LumiViewportProps {
  active?: boolean;
  initialHead?: HeadConfig;
  initialAccessories?: AccessoryConfig;
  initialFaceStyle?: FaceStyleId;
  initialFaceConfig?: EyeCustomConfig;
  initialExpression?: ExpressionKey;
  initialExpressionIntensity?: number;
  initialGaze?: { x: number; y: number };
  initialAutoBlink?: boolean;
  initialBodyProfile?: BodyProfileId;
  initialBodyScale?: { x: number; y: number; z: number };
  initialSkinColor?: string;
  initialOutfitStyle?: OutfitId;
  initialOutfitFitting?: OutfitFittingConfig;
  initialExternalClothing?: {
    asset: LoadedExternalClothingAsset | null;
    fit?: Partial<CustomClothingFitConfig> | null;
  } | null;
  initialMotionMode?: MotionTestMode;
  initialOutline?: boolean;
  initialExternal?: { asset: LoadedExternalHairAsset | null; config: ExternalHairConfig };
  initialExternalAccessory?: { asset: LoadedExternalAccessoryAsset | null; config: ExternalAccessoryConfig } | null;
  initialCamera?: { pos: [number, number, number]; target: [number, number, number] };
  onReady?: () => void;
  onCameraChange?: (azimuthDeg: number, distance: number) => void;
  onCameraPoseChange?: (
    pos: [number, number, number],
    target: [number, number, number],
    isUserAdjustment?: boolean
  ) => void;
}

export const LumiViewport = memo(forwardRef<LumiViewportHandle, LumiViewportProps>(function LumiViewport(
  {
    active = true,
    initialHead,
    initialAccessories,
    initialFaceStyle,
    initialFaceConfig,
    initialExpression,
    initialExpressionIntensity,
    initialGaze,
    initialAutoBlink,
    initialBodyProfile,
    initialBodyScale,
    initialSkinColor,
    initialOutfitStyle,
    initialOutfitFitting,
    initialExternalClothing,
    initialMotionMode,
    initialOutline,
    initialExternal,
    initialExternalAccessory,
    initialCamera,
    onReady,
    onCameraChange,
    onCameraPoseChange,
  },
  ref
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const activeRef = useRef<boolean>(active);
  const resumeRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    activeRef.current = active;
    if (active) {
      resumeRenderRef.current?.();
    }
  }, [active]);

  const initialHeadRef = useRef(initialHead ?? DEFAULT_HEAD_CONFIG);
  const initialAccRef = useRef(initialAccessories ?? DEFAULT_ACCESSORY_CONFIG);
  const initialFaceStyleRef = useRef(initialFaceStyle ?? DEFAULT_FACE_STYLE);
  const initialFaceConfigRef = useRef(initialFaceConfig ?? DEFAULT_EYE_CUSTOM_CONFIG);
  const initialExpressionRef = useRef<ExpressionKey>(initialExpression ?? 'netral');
  const initialExpressionIntensityRef = useRef<number>(initialExpressionIntensity ?? 1.0);
  const initialGazeRef = useRef(initialGaze ?? { x: 0, y: 0 });
  const initialAutoBlinkRef = useRef(initialAutoBlink ?? true);
  const initialBodyProfileRef = useRef<BodyProfileId>(initialBodyProfile ?? DEFAULT_BODY_PROFILE);
  const initialBodyScaleRef = useRef(initialBodyScale ?? { x: 1, y: 1, z: 1 });
  const initialSkinColorRef = useRef(initialSkinColor ?? '#ecc0a3');
  const initialOutfitStyleRef = useRef<OutfitId>(initialOutfitStyle ?? DEFAULT_OUTFIT_ID);
  const initialOutfitFittingRef = useRef<OutfitFittingConfig>(
    initialOutfitFitting ?? DEFAULT_OUTFIT_FITTING
  );
  const initialExternalClothingRef = useRef(initialExternalClothing ?? null);
  const initialMotionModeRef = useRef<MotionTestMode>(initialMotionMode ?? 'idle');
  const initialOutlineRef = useRef(initialOutline ?? false);
  const initialExternalRef = useRef(
    initialExternal ?? { asset: null, config: DEFAULT_EXTERNAL_HAIR_CONFIG }
  );
  const initialExternalAccessoryRef = useRef(
    initialExternalAccessory ?? { asset: null, config: DEFAULT_EXTERNAL_ACCESSORY_CONFIG }
  );
  const initialCameraRef = useRef(initialCamera ?? null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const onCameraChangeRef = useRef(onCameraChange);
  onCameraChangeRef.current = onCameraChange;
  const onCameraPoseChangeRef = useRef(onCameraPoseChange);
  onCameraPoseChangeRef.current = onCameraPoseChange;

  const actionsRef = useRef<{
    resetCamera: () => void;
    orbitBy: (deltaAzimuthRad: number) => void;
    setPresetView: (azimuthRad: number, options?: PresetViewOptions) => void;
    zoomBy: (scale: number) => void;
    setExpression: (face: FaceParams) => void;
    setExpressionPreset: (key: ExpressionKey, intensity?: number) => void;
    setExpressionIntensity: (intensity: number) => void;
    setFaceStyle: (style: FaceStyleId) => void;
    setFaceConfig: (style: FaceStyleId, custom: EyeCustomConfig) => void;
    setGaze: (gx: number, gy: number) => void;
    triggerBlink: () => void;
    setAutoBlink: (enabled: boolean) => void;
    setAppearance: (
      head: HeadConfig,
      accessories: AccessoryConfig,
      external?: { asset: LoadedExternalHairAsset | null; config: ExternalHairConfig },
      externalAccessory?: { asset: LoadedExternalAccessoryAsset | null; config: ExternalAccessoryConfig } | null
    ) => void;
    setExternalAccessory: (
      externalAccessory: { asset: LoadedExternalAccessoryAsset | null; config: ExternalAccessoryConfig } | null
    ) => void;
    setOutfit: (
      outfitId: OutfitId,
      fitting?: Partial<OutfitFittingConfig>,
      bodyProfile?: BodyProfileId,
      externalClothing?: {
        asset: LoadedExternalClothingAsset | null;
        fit?: Partial<CustomClothingFitConfig> | null;
      } | null
    ) => void;
    setOutfitComposition: (opts: {
      composition: import('./clothingCatalog').ActiveOutfitComposition;
      catalogById: Map<string, import('./clothingCatalog').ClothingAssetMetadata>;
      bodyType: import('./bodyProfile').CharacterTypeId;
      bodyProfile?: BodyProfileId;
      fitV2Map?: Record<string, import('./clothingCatalog').SmartFitV2Config>;
      externalAssetsById?: Map<string, LoadedExternalClothingAsset>;
      materialOverride?: import('./clothingCatalog').ClothingMaterialOverride | null;
    }) => void;
    exportActiveClothingGlb: (fileName?: string) => Promise<{ blob: Blob; fileName: string; byteLength: number } | null>;
    setBodyProfile: (profile: BodyProfileId) => void;
    setBodyScale: (scale: { x: number; y: number; z: number }) => void;
    setSkinColor: (hex: string) => void;
    setMotionMode: (mode: MotionTestMode) => void;
    setMotionPreview: (config: MotionPreviewConfig | null) => void;
    resetPose: () => void;
    setOutline: (visible: boolean) => void;
    captureSnapshot: () => string | null;
    getCameraPose: () => { pos: [number, number, number]; target: [number, number, number] } | null;
    setCameraPose: (pos: [number, number, number], target: [number, number, number]) => void;
  } | null>(null);

  useImperativeHandle(ref, () => ({
    resetCamera: () => actionsRef.current?.resetCamera(),
    orbitBy: (delta) => actionsRef.current?.orbitBy(delta),
    setPresetView: (az, opts) => actionsRef.current?.setPresetView(az, opts),
    zoomBy: (scale) => actionsRef.current?.zoomBy(scale),
    setExpression: (face) => actionsRef.current?.setExpression(face),
    setExpressionPreset: (key, intensity) => actionsRef.current?.setExpressionPreset(key, intensity),
    setExpressionIntensity: (intensity) => actionsRef.current?.setExpressionIntensity(intensity),
    setFaceStyle: (style) => actionsRef.current?.setFaceStyle(style),
    setFaceConfig: (style, custom) => actionsRef.current?.setFaceConfig(style, custom),
    setGaze: (gx, gy) => actionsRef.current?.setGaze(gx, gy),
    triggerBlink: () => actionsRef.current?.triggerBlink(),
    setAutoBlink: (enabled) => actionsRef.current?.setAutoBlink(enabled),
    setAppearance: (head, acc, ext, extAcc) => actionsRef.current?.setAppearance(head, acc, ext, extAcc),
    setExternalAccessory: (extAcc) => actionsRef.current?.setExternalAccessory(extAcc),
    setOutfit: (id, fit, body, extCloth) => actionsRef.current?.setOutfit(id, fit, body, extCloth),
    setOutfitComposition: (opts) => actionsRef.current?.setOutfitComposition(opts),
    exportActiveClothingGlb: (fileName) =>
      actionsRef.current?.exportActiveClothingGlb(fileName) ?? Promise.resolve(null),
    setBodyProfile: (profile) => actionsRef.current?.setBodyProfile(profile),
    setBodyScale: (scale) => actionsRef.current?.setBodyScale(scale),
    setSkinColor: (hex) => actionsRef.current?.setSkinColor(hex),
    setMotionMode: (mode) => actionsRef.current?.setMotionMode(mode),
    setMotionPreview: (config) => actionsRef.current?.setMotionPreview(config),
    resetPose: () => actionsRef.current?.resetPose(),
    setOutline: (visible) => actionsRef.current?.setOutline(visible),
    captureSnapshot: () => actionsRef.current?.captureSnapshot() ?? null,
    getCameraPose: () => actionsRef.current?.getCameraPose() ?? null,
    setCameraPose: (pos, target) => actionsRef.current?.setCameraPose(pos, target),
  }));

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        preserveDrawingBuffer: isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL renderer could not be initialized.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const aspect = width / height;
    const camera = new THREE.PerspectiveCamera(36, aspect, 0.1, 100);

    const getDefaultDistance = (asp: number) => (asp < 0.72 ? 6.6 : 5.85);
    const defaultTarget = new THREE.Vector3(0, 1.56, 0);
    const initialDist = getDefaultDistance(aspect);
    const restoredCam = initialCameraRef.current;
    if (restoredCam) {
      camera.position.set(restoredCam.pos[0], restoredCam.pos[1], restoredCam.pos[2]);
    } else {
      camera.position.set(0, 1.64, initialDist);
    }

    const disposeStudioEnv = createPlainStudioEnvironment(scene, renderer, isSoftwareGl);
    const kit = createStudioKit(renderer);
    const lumi: CharacterRig = createLumiRig(kit);
    lumi.pose();
    lumi.setFaceConfig?.(initialFaceStyleRef.current, initialFaceConfigRef.current);
    lumi.setExpressionPreset?.(
      initialExpressionRef.current,
      true,
      initialExpressionIntensityRef.current
    );
    lumi.setGaze?.(initialGazeRef.current.x, initialGazeRef.current.y);
    lumi.setAutoBlink?.(initialAutoBlinkRef.current);
    lumi.setAppearance?.(
      initialHeadRef.current,
      initialAccRef.current,
      initialExternalRef.current,
      initialExternalAccessoryRef.current
    );
    lumi.setBodyProfile?.(initialBodyProfileRef.current);
    lumi.setBodyScale?.(initialBodyScaleRef.current);
    lumi.setSkinColor?.(initialSkinColorRef.current);
    lumi.setOutfit?.(
      initialOutfitStyleRef.current,
      initialOutfitFittingRef.current,
      initialBodyProfileRef.current,
      initialExternalClothingRef.current
    );
    lumi.setOutline(initialOutlineRef.current);
    scene.add(lumi.root);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    if (restoredCam) {
      controls.target.set(restoredCam.target[0], restoredCam.target[1], restoredCam.target[2]);
    } else {
      controls.target.copy(defaultTarget);
    }
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.9;
    controls.minDistance = 1.15;
    controls.maxDistance = 10.5;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.update();

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let contextLost = false;
    let pageHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    let lastResizeW = width;
    let lastResizeH = height;
    let resizeRafId = 0;

    // Smooth scripted camera transition state (cancelled immediately if user drags)
    let transition: {
      active: boolean;
      goalPos: THREE.Vector3;
      goalTarget: THREE.Vector3;
    } = {
      active: false,
      goalPos: camera.position.clone(),
      goalTarget: controls.target.clone(),
    };

    const roundPose = (posVec: THREE.Vector3, targetVec: THREE.Vector3) => {
      const p: [number, number, number] = [
        Number(posVec.x.toFixed(4)),
        Number(posVec.y.toFixed(4)),
        Number(posVec.z.toFixed(4)),
      ];
      const t: [number, number, number] = [
        Number(targetVec.x.toFixed(4)),
        Number(targetVec.y.toFixed(4)),
        Number(targetVec.z.toFixed(4)),
      ];
      return { p, t, key: `${p.join(',')}|${t.join(',')}` };
    };

    let lastEmittedCamKey = roundPose(camera.position, controls.target).key;
    let scriptedMoveActive = false;
    let userCameraInputActive = false;
    let mountSettling = true;

    const emitCameraPose = (
      posVec: THREE.Vector3 = camera.position,
      targetVec: THREE.Vector3 = controls.target,
      isUserAdjustment = false
    ) => {
      const { p, t, key } = roundPose(posVec, targetVec);
      if (key === lastEmittedCamKey) return;
      lastEmittedCamKey = key;
      onCameraPoseChangeRef.current?.(p, t, isUserAdjustment);
    };

    const emitCameraStats = () => {
      const offset = camera.position.clone().sub(controls.target);
      const dist = offset.length();
      let az = (Math.atan2(offset.x, offset.z) * 180) / Math.PI;
      if (az < 0) az += 360;
      onCameraChangeRef.current?.(Math.round(az), Number(dist.toFixed(2)));
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    let lastClock = performance.now();
    let motionMode: MotionTestMode = initialMotionModeRef.current;
    let motionPreview: MotionPreviewConfig | null = null;
    let previewElapsed = 0;
    let currentBodyProfile: BodyProfileId = initialBodyProfileRef.current;
    let motionElapsed = 0;
    let faceElapsed = 0;
    let camEmitTimer = 0;

    const requestRender = () => {
      if (disposed || contextLost || pageHidden || !activeRef.current) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame((now) => {
        if (disposed) return;
        if (contextLost || pageHidden || !activeRef.current) {
          renderBusy = false;
          return;
        }
        renderDirty = false;
        const dt = Math.min(0.08, Math.max(0.001, (now - lastClock) / 1000));
        lastClock = now;
        faceElapsed += dt;

        if (lumi.updateFace?.(dt, faceElapsed)) {
          renderDirty = true;
        }

        if (motionPreview) {
          if (motionPreview.playing) {
            previewElapsed += dt;
            renderDirty = true;
          }
          const res = evaluateMotionPreviewPose(motionPreview, previewElapsed, currentBodyProfile);
          lumi.pose(res.pose);
          if (res.finished && !motionPreview.loop) {
            renderDirty = false;
          }
        } else if (motionMode !== 'idle') {
          motionElapsed += dt;
          lumi.updateMotion?.(dt, motionMode, motionElapsed);
          renderDirty = true;
        }

        if (transition.active) {
          if (isSoftwareGl) {
            camera.position.copy(transition.goalPos);
            controls.target.copy(transition.goalTarget);
            transition.active = false;
            emitCameraPose(camera.position, controls.target, false);
          } else {
            const alpha = 1 - Math.exp(-10 * dt);
            camera.position.lerp(transition.goalPos, alpha);
            controls.target.lerp(transition.goalTarget, alpha);
            if (
              camera.position.distanceTo(transition.goalPos) < 0.01 &&
              controls.target.distanceTo(transition.goalTarget) < 0.01
            ) {
              camera.position.copy(transition.goalPos);
              controls.target.copy(transition.goalTarget);
              transition.active = false;
              emitCameraPose(camera.position, controls.target, false);
            } else {
              renderDirty = true;
            }
          }
        }

        const changed = controls.update();
        if (mountSettling) {
          mountSettling = false;
          if (!userCameraInputActive && !transition.active) {
            lastEmittedCamKey = roundPose(camera.position, controls.target).key;
          }
        }
        if (changed && !isSoftwareGl) {
          renderDirty = true;
        }

        if (contextLost) {
          renderBusy = false;
          return;
        }
        renderer.render(scene, camera);
        emitCameraStats();

        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed && !contextLost && !pageHidden) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const handleControlStart = () => {
      transition.active = false;
      scriptedMoveActive = false;
      userCameraInputActive = true;
      mountSettling = false;
    };
    const handleControlChange = () => {
      requestRender();
      if (!mountSettling && userCameraInputActive && !transition.active && !scriptedMoveActive) {
        window.clearTimeout(camEmitTimer);
        camEmitTimer = window.setTimeout(() => {
          if (!disposed) emitCameraPose(camera.position, controls.target, true);
        }, 120);
      }
    };
    const handleControlEnd = () => {
      window.clearTimeout(camEmitTimer);
      if (!mountSettling && userCameraInputActive && !transition.active && !scriptedMoveActive) {
        emitCameraPose(camera.position, controls.target, true);
      }
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);
    controls.addEventListener('end', handleControlEnd);

    const applyResizeNow = () => {
      resizeRafId = 0;
      if (!container || disposed || contextLost) return;
      const w = Math.round(container.clientWidth);
      const h = Math.round(container.clientHeight);
      if (!shouldResizeViewport(lastResizeW, lastResizeH, w, h, 2)) return;
      lastResizeW = w;
      lastResizeH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };

    const handleResize = () => {
      if (!container || disposed || resizeRafId) return;
      resizeRafId = window.requestAnimationFrame(applyResizeNow);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const handleVisibilityChange = () => {
      pageHidden = document.visibilityState === 'hidden';
      if (!pageHidden && !disposed && !contextLost && activeRef.current) {
        lastClock = performance.now();
        requestRender();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      renderBusy = false;
      renderDirty = false;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      setWebglError('Konteks WebGL terputus sementara. Memulihkan pratinjau 3D…');
    };
    const handleContextRestored = () => {
      contextLost = false;
      lastClock = performance.now();
      setWebglError(null);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const spherical = new THREE.Spherical();
    actionsRef.current = {
      resetCamera: () => {
        const dist = getDefaultDistance(camera.aspect);
        const goalPos = new THREE.Vector3(0, 1.64, dist);
        const goalTarget = defaultTarget.clone();
        scriptedMoveActive = true;
        transition = {
          active: true,
          goalPos,
          goalTarget,
        };
        emitCameraPose(goalPos, goalTarget, false);
        requestRender();
      },
      orbitBy: (deltaAzimuthRad: number) => {
        const offset = camera.position.clone().sub(controls.target);
        spherical.setFromVector3(offset);
        spherical.theta += deltaAzimuthRad;
        const nextPos = new THREE.Vector3().setFromSpherical(spherical).add(controls.target);
        const goalTarget = controls.target.clone();
        scriptedMoveActive = true;
        transition = {
          active: true,
          goalPos: nextPos,
          goalTarget,
        };
        emitCameraPose(nextPos, goalTarget, false);
        requestRender();
      },
      setPresetView: (azimuthRad: number, options: PresetViewOptions = {}) => {
        const nextTarget = options.target
          ? new THREE.Vector3(...options.target)
          : defaultTarget.clone();
        const nextRadius = options.distance ?? getDefaultDistance(camera.aspect);
        const polarRad = options.polarRad ?? Math.PI * 0.485;
        spherical.radius = Math.max(controls.minDistance, Math.min(controls.maxDistance, nextRadius));
        spherical.theta = azimuthRad;
        spherical.phi = Math.max(controls.minPolarAngle, Math.min(controls.maxPolarAngle, polarRad));
        const nextPos = new THREE.Vector3().setFromSpherical(spherical).add(nextTarget);
        scriptedMoveActive = true;
        transition = {
          active: true,
          goalPos: nextPos,
          goalTarget: nextTarget,
        };
        emitCameraPose(nextPos, nextTarget, false);
        requestRender();
      },
      zoomBy: (scale: number) => {
        const offset = camera.position.clone().sub(controls.target);
        spherical.setFromVector3(offset);
        spherical.radius = Math.max(controls.minDistance, Math.min(controls.maxDistance, spherical.radius * scale));
        const nextPos = new THREE.Vector3().setFromSpherical(spherical).add(controls.target);
        const goalTarget = controls.target.clone();
        scriptedMoveActive = true;
        transition = {
          active: true,
          goalPos: nextPos,
          goalTarget,
        };
        emitCameraPose(nextPos, goalTarget, false);
        requestRender();
      },
      setExpression: (face: FaceParams) => {
        lumi.face(face);
        requestRender();
      },
      setExpressionPreset: (key: ExpressionKey, intensity?: number) => {
        lumi.setExpressionPreset?.(key, false, intensity);
        requestRender();
      },
      setExpressionIntensity: (intensity: number) => {
        lumi.setExpressionIntensity?.(intensity);
        requestRender();
      },
      setFaceStyle: (style: FaceStyleId) => {
        lumi.setFaceStyle?.(style);
        requestRender();
      },
      setFaceConfig: (style: FaceStyleId, custom: EyeCustomConfig) => {
        lumi.setFaceConfig?.(style, custom);
        requestRender();
      },
      setGaze: (gx: number, gy: number) => {
        lumi.setGaze?.(gx, gy);
        requestRender();
      },
      triggerBlink: () => {
        lumi.triggerBlink?.();
        requestRender();
      },
      setAutoBlink: (enabled: boolean) => {
        lumi.setAutoBlink?.(enabled);
        requestRender();
      },
      setAppearance: (head, accessories, external, externalAccessory) => {
        lumi.setAppearance?.(head, accessories, external, externalAccessory);
        requestRender();
      },
      setExternalAccessory: (externalAccessory) => {
        lumi.setExternalAccessory?.(externalAccessory);
        requestRender();
      },
      setOutfit: (outfitId, fitting, bodyProfile, externalClothing) => {
        if (bodyProfile) currentBodyProfile = bodyProfile;
        lumi.setOutfit?.(outfitId, fitting, bodyProfile, externalClothing);
        requestRender();
      },
      setOutfitComposition: (opts) => {
        if (opts.bodyProfile) currentBodyProfile = opts.bodyProfile;
        const maybePromise = lumi.setOutfitComposition?.(opts);
        requestRender();
        if (maybePromise && typeof (maybePromise as Promise<void>).finally === 'function') {
          void (maybePromise as Promise<void>).finally(() => {
            requestRender();
          });
        } else {
          window.setTimeout(() => requestRender(), 30);
        }
      },
      exportActiveClothingGlb: async (fileName) => {
        const nodes = lumi.getActiveOutfitNodes?.() ?? [];
        if (nodes.length === 0) return null;
        const { exportClothingAssetToGlb } = await import('./gltfClothingLoader');
        const exportGroup = new THREE.Group();
        exportGroup.name = 'KiboverseExportedClothing';
        for (const n of nodes) {
          exportGroup.add(n.clone(true));
        }
        return exportClothingAssetToGlb(exportGroup, fileName);
      },
      setBodyProfile: (profile) => {
        currentBodyProfile = profile;
        lumi.setBodyProfile?.(profile);
        requestRender();
      },
      setBodyScale: (scale) => {
        lumi.setBodyScale?.(scale);
        requestRender();
      },
      setSkinColor: (hex) => {
        lumi.setSkinColor?.(hex);
        requestRender();
      },
      setMotionMode: (mode: MotionTestMode) => {
        motionPreview = null;
        previewElapsed = 0;
        motionMode = mode;
        if (mode === 'idle') {
          motionElapsed = 0;
          lumi.pose();
          lumi.updateMotion?.(0.016, 'idle', 0);
        }
        lastClock = performance.now();
        requestRender();
      },
      setMotionPreview: (config: MotionPreviewConfig | null) => {
        if (!config) {
          motionPreview = null;
          previewElapsed = 0;
          lumi.pose();
          if (motionMode !== 'idle') {
            lumi.updateMotion?.(0.016, motionMode, motionElapsed);
          }
          requestRender();
          return;
        }
        const changedMotion = !motionPreview || motionPreview.motionId !== config.motionId;
        if (changedMotion) {
          previewElapsed = 0;
        }
        motionPreview = { ...config };
        lastClock = performance.now();
        const res = evaluateMotionPreviewPose(motionPreview, previewElapsed, currentBodyProfile);
        lumi.pose(res.pose);
        requestRender();
      },
      resetPose: () => {
        motionPreview = null;
        previewElapsed = 0;
        motionMode = 'idle';
        motionElapsed = 0;
        lumi.pose();
        requestRender();
      },
      setOutline: (visible: boolean) => {
        lumi.setOutline(visible);
        requestRender();
      },
      captureSnapshot: () => {
        if (contextLost) return '';
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/png');
      },
      getCameraPose: () => {
        const posVec = transition.active ? transition.goalPos : camera.position;
        const targetVec = transition.active ? transition.goalTarget : controls.target;
        return {
          pos: [
            Number(posVec.x.toFixed(4)),
            Number(posVec.y.toFixed(4)),
            Number(posVec.z.toFixed(4)),
          ],
          target: [
            Number(targetVec.x.toFixed(4)),
            Number(targetVec.y.toFixed(4)),
            Number(targetVec.z.toFixed(4)),
          ],
        };
      },
      setCameraPose: (pos: [number, number, number], target: [number, number, number]) => {
        const goalPos = new THREE.Vector3(pos[0], pos[1], pos[2]);
        const goalTarget = new THREE.Vector3(target[0], target[1], target[2]);
        scriptedMoveActive = true;
        transition = {
          active: true,
          goalPos,
          goalTarget,
        };
        emitCameraPose(goalPos, goalTarget, false);
        requestRender();
      },
    };

    resumeRenderRef.current = () => {
      if (disposed || !activeRef.current) return;
      lastClock = performance.now();
      handleResize();
    };

    let autoBlinkInterval = 0;
    if (!isSoftwareGl) {
      autoBlinkInterval = window.setInterval(() => {
        if (!disposed && !contextLost && !pageHidden && activeRef.current) {
          lumi.triggerBlink?.();
          requestRender();
        }
      }, 4200);
    }

    if (activeRef.current) {
      requestRender();
    }
    onReadyRef.current?.();

    return () => {
      disposed = true;
      resumeRenderRef.current = null;
      window.clearInterval(autoBlinkInterval);
      window.cancelAnimationFrame(frameId);
      window.cancelAnimationFrame(resizeRafId);
      window.clearTimeout(frameId);
      window.clearTimeout(camEmitTimer);
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.removeEventListener('end', handleControlEnd);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      lumi.dispose();
      kit.dispose();
      disposeStudioEnv();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      actionsRef.current = null;
    };
  }, []);

  if (webglError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#0E0E13] text-[#F4F3EF] p-6 text-center border border-[#26262E]">
        <p className="text-sm font-semibold text-[#F87171]">3D Viewport Unavailable</p>
        <p className="text-xs text-[#8C8B86] mt-1.5 max-w-sm leading-relaxed">{webglError}</p>
      </div>
    );
  }

  return <div ref={mountRef} className="w-full h-full select-none cursor-grab active:cursor-grabbing" />;
}));
