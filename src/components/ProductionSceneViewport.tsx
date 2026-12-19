import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { shouldResizeViewport } from '../studio/stabilityHelpers';
import type {
  EpisodeCastMember,
  KiboverseEpisodeRecord,
  PreviewQualitySpec,
} from '../types/productionLayout';
import { evaluateProductionCamera, type EvaluatedProductionCamera } from '../studio/cameraEngine';
import { createStudioKit, detectSoftwareGl } from '../studio/engine';
import { evaluateDeterministicLipSyncForActors } from '../studio/audioStudioEngine';
import type { StoredGlbAccessoryRecord } from '../studio/externalAccessoryStorage';
import type { StoredGlbHairRecord } from '../studio/externalHairStorage';
import { isCustomClothingId, sanitizeOutfitId } from '../studio/clothingEngine';
import type { LoadedExternalAccessoryAsset } from '../studio/gltfAccessoryLoader';
import type { LoadedExternalClothingAsset } from '../studio/gltfClothingLoader';
import type { LoadedExternalHairAsset } from '../studio/gltfHairLoader';
import {
  evaluateWorldProductionFrame,
  type EvaluatedWorldProductionFrame,
} from '../studio/ikCollisionEngine';
import { createLumiRig } from '../studio/lumi';
import { resolveActualPreviewCapabilities, resolveEffectiveVisualState } from '../studio/visualPresetEngine';
import {
  createWorldSceneHandle,
  disposeWorldSceneHandle,
  setWorldTextureAnisotropy,
  syncWorldSceneGraph,
} from '../studio/worldBuilder';
import {
  applyActorFrameToInstance,
  applyProductionCameraToThree,
  applyResolvedAppearanceToInstance,
  applyShotPlacementAppearanceOverride,
  buildActorAppearanceKey,
  collectEpisodeActorSpecs,
  computeDiagnosticCameraPose,
  createProductionVisualRig,
  createSharedContactShadowResources,
  disposeActorInstance,
  queryGpuCapabilityInfo,
  resolveDeterministicPrevShotEndCamera,
  type DiagnosticCameraMode,
  type ProductionActorInstance,
  type ProductionSceneStatus,
} from '../studio/productionStageEngine';

export type { DiagnosticCameraMode, ProductionSceneStatus };

interface ProductionSceneViewportProps {
  episode: KiboverseEpisodeRecord | null;
  playheadSec: number;
  isPlaying: boolean;
  cameraMode: DiagnosticCameraMode;
  cameraResetSeq: number;
  previewQualityOverride?: PreviewQualitySpec | null;
  resolveHairAsset: (
    member: EpisodeCastMember,
    hairId: string | null | undefined
  ) => Promise<{
    asset: LoadedExternalHairAsset | null;
    record: StoredGlbHairRecord | null;
    error?: string;
  }>;
  resolveClothingAsset: (
    member: EpisodeCastMember,
    outfitId: string
  ) => Promise<LoadedExternalClothingAsset | null>;
  resolveAccessoryAsset: (
    member: EpisodeCastMember,
    accId: string | null | undefined
  ) => Promise<{
    asset: LoadedExternalAccessoryAsset | null;
    record: StoredGlbAccessoryRecord | null;
  }>;
  onStatusChange?: (status: ProductionSceneStatus) => void;
}

export function ProductionSceneViewport({
  episode,
  playheadSec,
  isPlaying,
  cameraMode,
  cameraResetSeq,
  previewQualityOverride,
  resolveHairAsset,
  resolveClothingAsset,
  resolveAccessoryAsset,
  onStatusChange,
}: ProductionSceneViewportProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [overlayStatus, setOverlayStatus] = useState<ProductionSceneStatus>({
    shotId: null,
    shotIndex: 0,
    shotCount: 0,
    isEmptyShot: true,
    visibleActorCount: 0,
    totalShotActorCount: 0,
    loadingActorCount: 0,
    loadingWorldCount: 0,
    missingAssetActors: [],
    invalidMotionIds: [],
    activeMotions: [],
    locationId: null,
    locationName: null,
    propCount: 0,
    cameraMode,
    cameraReady: false,
    cameraNotReadyReason: null,
    cameraBlocked: false,
    cameraBlockedReason: null,
    cameraShotType: 'wide',
    cameraMoveType: 'static',
    cameraFovDeg: 52,
    cameraPosCm: [0, 0, 0],
    missingWorldAssets: [],
    blockedActors: [],
    reachFailedActors: [],
    cameraWarnings: [],
  });

  const episodeRef = useRef(episode);
  episodeRef.current = episode;
  const playheadRef = useRef(playheadSec);
  playheadRef.current = playheadSec;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const cameraModeRef = useRef(cameraMode);
  cameraModeRef.current = cameraMode;
  const resolversRef = useRef({ resolveHairAsset, resolveClothingAsset, resolveAccessoryAsset });
  resolversRef.current = { resolveHairAsset, resolveClothingAsset, resolveAccessoryAsset };
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;
  const previewQualityOverrideRef = useRef<PreviewQualitySpec | null | undefined>(previewQualityOverride);
  previewQualityOverrideRef.current = previewQualityOverride;

  const syncFnRef = useRef<((forceCameraSnap?: boolean) => void) | null>(null);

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
      setWebglError(err instanceof Error ? err.message : 'Renderer WebGL produksi tidak tersedia.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    const gpuInfo = queryGpuCapabilityInfo(renderer, isSoftwareGl);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(gpuInfo.devicePixelRatio, 1.75));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    setWorldTextureAnisotropy(Math.min(8, gpuInfo.maxAnisotropy));

    const initW = Math.max(1, container.clientWidth);
    const initH = Math.max(1, container.clientHeight);
    renderer.setSize(initW, initH);
    renderer.domElement.className = 'block w-full h-full';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, initW / initH, 0.05, 500);
    camera.position.set(0, 1.85, 6.8);

    const visualRig = createProductionVisualRig(scene, renderer, gpuInfo);
    const contactRes = createSharedContactShadowResources();
    const worldHandle = createWorldSceneHandle();
    scene.add(worldHandle.root);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.38, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = 0.25;
    controls.maxDistance = 260;
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = Math.PI * 0.92;
    controls.update();

    const actorMap = new Map<string, ProductionActorInstance>();
    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let userCameraOverride = false;
    let lastShotKey = '';
    let lastCameraMode: DiagnosticCameraMode = cameraModeRef.current;
    let lastStatusHash = '';
    let currentEpisodeId = '';
    let prevShotEndCamera: Pick<
      EvaluatedProductionCamera,
      'positionCm' | 'targetCm' | 'verticalFovDeg' | 'rollDeg'
    > | null = null;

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
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const wrapper = wrapperRef.current;
    let renderSeq = 0;
    let syncedSeq = 0;
    let lastFrameMs = 0;
    let avgFrameMs = 0;
    if (wrapper) {
      wrapper.dataset.renderSeq = '0';
      wrapper.dataset.syncedSeq = '0';
      wrapper.dataset.renderedSyncSeq = '0';
      wrapper.dataset.renderIdle = '0';
    }

    const requestRender = () => {
      if (disposed) return;
      if (wrapper) wrapper.dataset.renderIdle = '0';
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const targetSync = syncedSeq;
        // Skip OrbitControls.update() while production camera drives the lens so insert/low-angle shots are never clamped
        const productionOwned = cameraModeRef.current === 'production' && !userCameraOverride;
        const changed = productionOwned ? false : controls.update();
        if (changed && !isSoftwareGl) {
          renderDirty = true;
        }
        const tRenderStart = performance.now();
        renderer.render(scene, camera);
        const frameMs = performance.now() - tRenderStart;
        lastFrameMs = Number(frameMs.toFixed(1));
        avgFrameMs = Number((avgFrameMs === 0 ? frameMs : avgFrameMs * 0.78 + frameMs * 0.22).toFixed(1));
        const done = () => {
          renderBusy = false;
          if (wrapper && !disposed) {
            wrapper.dataset.renderSeq = String(++renderSeq);
            wrapper.dataset.renderedSyncSeq = String(targetSync);
            wrapper.dataset.frameMs = String(lastFrameMs);
            wrapper.dataset.avgFrameMs = String(avgFrameMs);
            wrapper.dataset.memGeo = String(renderer.info.memory.geometries);
            wrapper.dataset.memTex = String(renderer.info.memory.textures);
          }
          if (renderDirty && !disposed) {
            requestRender();
          } else if (wrapper && !disposed) {
            wrapper.dataset.renderIdle = '1';
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const loadActorAssets = (inst: ProductionActorInstance, member: EpisodeCastMember, key: string) => {
      inst.appearanceKey = key;
      inst.loadError = null;
      const snap = member.snapshotConfig;
      const outfitId = sanitizeOutfitId(snap.outfitStyle);
      const hairId = snap.externalConfig?.enabled ? snap.externalConfig.activeId : null;
      const accId = snap.externalAccessoryConfig?.enabled
        ? snap.externalAccessoryConfig.activeId
        : null;
      const needsCustomClothing = isCustomClothingId(outfitId);

      const hairReady = !hairId || inst.cachedHairId === hairId;
      const accReady = !accId || inst.cachedAccId === accId;
      const clothReady = !needsCustomClothing || inst.cachedClothId === outfitId;

      if (hairReady && accReady && clothReady) {
        inst.loadToken += 1;
        applyResolvedAppearanceToInstance(
          inst,
          member,
          hairId ? inst.cachedHairAsset : null,
          needsCustomClothing ? inst.cachedClothAsset : null,
          accId ? inst.cachedAccAsset : null,
          gpuInfo
        );
        return;
      }

      // Never show a fake placeholder rig while external GLB assets are loading
      inst.assetsReady = false;
      inst.loading = true;
      inst.rig.root.visible = false;
      inst.contactDisc.visible = false;
      const token = ++inst.loadToken;
      const { resolveHairAsset: resHair, resolveClothingAsset: resCloth, resolveAccessoryAsset: resAcc } =
        resolversRef.current;

      void Promise.allSettled([
        hairId
          ? hairReady
            ? Promise.resolve<{
                asset: LoadedExternalHairAsset | null;
                record: StoredGlbHairRecord | null;
                error?: string;
              }>({ asset: inst.cachedHairAsset, record: null })
            : resHair(member, hairId)
          : Promise.resolve<{
              asset: LoadedExternalHairAsset | null;
              record: StoredGlbHairRecord | null;
              error?: string;
            }>({ asset: null, record: null }),
        needsCustomClothing
          ? clothReady
            ? Promise.resolve(inst.cachedClothAsset)
            : resCloth(member, outfitId)
          : Promise.resolve(null),
        accId
          ? accReady
            ? Promise.resolve({ asset: inst.cachedAccAsset, record: null })
            : resAcc(member, accId)
          : Promise.resolve({ asset: null, record: null }),
      ]).then(([hairRes, clothRes, accRes]) => {
        if (disposed || inst.loadToken !== token || actorMap.get(inst.actorId) !== inst) return;
        const hairAsset = hairRes.status === 'fulfilled' ? hairRes.value.asset : null;
        const clothAsset = clothRes.status === 'fulfilled' ? clothRes.value : null;
        const accAsset = accRes.status === 'fulfilled' ? accRes.value.asset : null;
        if (hairId && hairRes.status === 'fulfilled') {
          inst.cachedHairId = hairId;
          inst.cachedHairAsset = hairAsset;
          if (hairRes.value.error) {
            inst.loadError = hairRes.value.error;
          }
        } else if (!hairId) {
          inst.cachedHairId = null;
          inst.cachedHairAsset = null;
        }
        if (needsCustomClothing && clothRes.status === 'fulfilled') {
          inst.cachedClothId = outfitId;
          inst.cachedClothAsset = clothAsset;
        } else if (!needsCustomClothing) {
          inst.cachedClothId = null;
          inst.cachedClothAsset = null;
        }
        if (accId && accRes.status === 'fulfilled') {
          inst.cachedAccId = accId;
          inst.cachedAccAsset = accAsset;
        } else if (!accId) {
          inst.cachedAccId = null;
          inst.cachedAccAsset = null;
        }
        applyResolvedAppearanceToInstance(inst, member, hairAsset, clothAsset, accAsset, gpuInfo);
        syncScene(false);
      });
    };

    const ensureActorInstance = (actorId: string, member: EpisodeCastMember, epId: string) => {
      const key = buildActorAppearanceKey(member);
      let inst = actorMap.get(actorId);
      if (!inst) {
        const kit = createStudioKit(renderer);
        const rig = createLumiRig(kit);
        rig.name = `${member.name} (${actorId})`;
        rig.pose();
        rig.root.visible = false;
        scene.add(rig.root);

        const contactDisc = new THREE.Mesh(contactRes.geometry, contactRes.material);
        contactDisc.rotation.x = -Math.PI / 2;
        contactDisc.position.y = 0.005;
        contactDisc.visible = false;
        scene.add(contactDisc);

        inst = {
          actorId,
          castId: member.castId,
          episodeId: epId,
          appearanceKey: '',
          loadToken: 0,
          kit,
          rig,
          clonedHair: null,
          clonedAccessory: null,
          cachedHairId: null,
          cachedHairAsset: null,
          cachedAccId: null,
          cachedAccAsset: null,
          cachedClothId: null,
          cachedClothAsset: null,
          contactDisc,
          calibratedHeightUnits: 2.9,
          assetsReady: false,
          loading: false,
          loadError: null,
          lastExprKey: '',
          lastGazeKey: '',
          lastTalkBucket: -1,
          lastLipKey: '',
          lastBlinkClosed: false,
        };
        actorMap.set(actorId, inst);
        loadActorAssets(inst, member, key);
      } else if (inst.appearanceKey !== key || inst.castId !== member.castId) {
        inst.castId = member.castId;
        loadActorAssets(inst, member, key);
      }
      return inst;
    };

    const positionDiagnosticCamera = (frame: EvaluatedWorldProductionFrame) => {
      const pose = computeDiagnosticCameraPose(
        frame,
        cameraModeRef.current,
        camera.aspect || 9 / 16,
        actorMap
      );
      camera.fov = pose.fov;
      camera.near = pose.near;
      camera.far = pose.far;
      camera.updateProjectionMatrix();
      camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
      controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
      controls.update();
    };

    const syncScene = (forceCameraSnap = false) => {
      if (disposed) return;
      syncedSeq += 1;
      if (wrapper) {
        wrapper.dataset.syncedSeq = String(syncedSeq);
        wrapper.dataset.renderIdle = '0';
      }
      const ep = episodeRef.current;
      const epId = ep?.episodeId ?? '';

      // Dispose all actors cleanly when switching to a different episode
      if (epId !== currentEpisodeId) {
        for (const inst of actorMap.values()) {
          disposeActorInstance(scene, inst);
        }
        actorMap.clear();
        worldHandle.missingAssetKeys.clear();
        currentEpisodeId = epId;
        lastShotKey = '';
        userCameraOverride = false;
        prevShotEndCamera = null;
      }

      // Evaluate deterministic P2.3 world + motion + IK/collision frame at exact absolute episode clock
      const frame = evaluateWorldProductionFrame(ep, playheadRef.current, {
        missingAssetKeys: worldHandle.missingAssetKeys,
      });

      // Reconcile actor instances for the entire active episode (no reload across shot cuts)
      // plus any active-shot outfit/accessory override (reverts cleanly on other shots)
      const neededSpecs = collectEpisodeActorSpecs(ep);
      const activeRawPlacements = frame.activeShot?.shot.castPlacements ?? [];
      const activePlacementByActorId = new Map(
        activeRawPlacements.map((p) => [p.actorId?.trim() || p.castId, p])
      );

      for (const [aid, inst] of Array.from(actorMap.entries())) {
        if (!neededSpecs.has(aid)) {
          disposeActorInstance(scene, inst);
          actorMap.delete(aid);
        }
      }
      for (const [aid, member] of neededSpecs.entries()) {
        const activePl = activePlacementByActorId.get(aid);
        const effectiveMember = applyShotPlacementAppearanceOverride(member, activePl);
        ensureActorInstance(aid, effectiveMember, epId);
      }

      // Evaluate & sync P2.5 Cinematic Natural HD V1 visual state (floorplan-anchored, single source of truth)
      const activeScene = frame.activeShot
        ? ep?.scenes.find((s) => s.id === frame.activeShot?.sceneId) ?? ep?.scenes[0] ?? null
        : ep?.scenes[0] ?? null;
      const visual = resolveEffectiveVisualState({
        episode: ep,
        scene: activeScene,
        shot: frame.activeShot?.shot ?? null,
        location: frame.world.location,
        timeSec: frame.timeSec,
        previewQualityOverride: previewQualityOverrideRef.current,
      });
      const visualCaps = resolveActualPreviewCapabilities(
        visual.previewQuality,
        visual.shadows,
        gpuInfo
      );
      visualRig.applyVisual(frame.world.location, visual, visualCaps);
      contactRes.material.opacity = visual.contactShadow ? visual.contactShadowOpacity : 0;

      if (wrapper) {
        wrapper.dataset.visualPreset = visual.presetId;
        wrapper.dataset.visualProfile = visual.profileId;
        wrapper.dataset.exposure = visual.exposure.toFixed(2);
        wrapper.dataset.shadowSize = String(visualCaps.effectiveShadowSize);
        wrapper.dataset.renderScale = String(visualCaps.effectiveRenderScale);
        wrapper.dataset.aa = visualCaps.effectiveAntialias ? 'on' : 'off';
        wrapper.dataset.ao = visual.aoEnabled ? 'on' : 'off';
        wrapper.dataset.visualFallback = visualCaps.isFallback ? 'true' : 'false';
        wrapper.dataset.visualCue = visual.activeCueId ?? '';
      }

      const worldSync = syncWorldSceneGraph(
        worldHandle,
        ep?.world,
        frame.world,
        () => {
          syncScene(false);
        },
        visual
      );

      const activeActorById = new Map(frame.actors.map((a) => [a.actorId, a]));
      const lipSyncByCastId = evaluateDeterministicLipSyncForActors(ep, frame.timeSec);

      let loadingActorCount = 0;
      let visibleActorCount = 0;
      const missingAssetActors: string[] = [];
      const blockedActors: string[] = [];
      const reachFailedActors: string[] = [];
      const contactOpacity = visual.contactShadow ? visual.contactShadowOpacity : 0;

      for (const [aid, inst] of actorMap.entries()) {
        const af = activeActorById.get(aid);
        if (!af) {
          inst.rig.root.visible = false;
          inst.contactDisc.visible = false;
          continue;
        }
        const lipSync = lipSyncByCastId.get(af.member.castId) ?? lipSyncByCastId.get(aid) ?? null;
        applyActorFrameToInstance(inst, af, frame.timeSec, lipSync, contactOpacity);
        if (inst.loading) loadingActorCount += 1;
        if (af.visible && inst.assetsReady) visibleActorCount += 1;
        if (
          af.validationStatus === 'missing_asset' ||
          af.validationStatus === 'missing_source' ||
          inst.loadError
        ) {
          missingAssetActors.push(af.name);
        }
        if (af.blocked) blockedActors.push(af.name);
        if (af.reachFailed) reachFailedActors.push(af.name);
      }

      const shotKey = frame.activeShot ? `${epId}:${frame.activeShot.shot.id}` : `${epId}:empty`;
      const shotChanged = shotKey !== lastShotKey;
      const modeChanged = cameraModeRef.current !== lastCameraMode;

      if (shotChanged) {
        prevShotEndCamera = ep
          ? resolveDeterministicPrevShotEndCamera(
              ep,
              frame,
              worldHandle,
              camera.aspect || 9 / 16
            )
          : null;
        userCameraOverride = false;
      } else if (forceCameraSnap || modeChanged) {
        userCameraOverride = false;
      }

      lastShotKey = shotKey;
      lastCameraMode = cameraModeRef.current;

      const evalCam = evaluateProductionCamera(frame, {
        prevShotEndCamera,
        aspectOverride: camera.aspect || 9 / 16,
      });

      if (cameraModeRef.current === 'production') {
        if (!userCameraOverride) {
          if (evalCam.ready) {
            applyProductionCameraToThree(camera, evalCam, controls.target);
          } else if (forceCameraSnap || shotChanged || modeChanged) {
            positionDiagnosticCamera(frame);
          }
        }
      } else if ((forceCameraSnap || shotChanged || modeChanged) && !userCameraOverride) {
        positionDiagnosticCamera(frame);
      }

      const missingWorldAssets = Array.from(
        new Set(frame.world.missingAssets.map((m) => m.name || m.propId))
      );
      const cameraWarnings = evalCam.framingWarnings
        .filter((w) => w.severity !== 'info' && w.code !== 'not_ready')
        .map((w) => w.code);

      const nextStatus: ProductionSceneStatus = {
        shotId: frame.activeShot?.shot.id ?? null,
        shotIndex: frame.activeShot?.index ?? 0,
        shotCount: frame.shotCount,
        isEmptyShot: frame.isEmptyShot,
        visibleActorCount,
        totalShotActorCount: frame.actors.length,
        loadingActorCount,
        loadingWorldCount: worldSync.loadingCount,
        missingAssetActors: Array.from(new Set(missingAssetActors)),
        invalidMotionIds: frame.invalidMotionIds,
        activeMotions: frame.actors
          .filter((a) => a.visible)
          .map((a) => ({
            actorId: a.actorId,
            name: a.name,
            motions: a.activeMotionIds,
          })),
        locationId: frame.world.location?.locationId ?? null,
        locationName: frame.world.location?.name ?? null,
        propCount: frame.world.props.length,
        cameraMode: cameraModeRef.current,
        cameraReady: evalCam.ready,
        cameraNotReadyReason: evalCam.notReadyReason,
        cameraBlocked: evalCam.cameraBlocked,
        cameraBlockedReason: evalCam.blockedReason,
        cameraShotType: evalCam.shotType,
        cameraMoveType: evalCam.moveType,
        cameraFovDeg: Number(evalCam.verticalFovDeg.toFixed(1)),
        cameraPosCm: [
          Number(evalCam.positionCm.x.toFixed(1)),
          Number(evalCam.positionCm.y.toFixed(1)),
          Number(evalCam.positionCm.z.toFixed(1)),
        ],
        missingWorldAssets,
        blockedActors: Array.from(new Set(blockedActors)),
        reachFailedActors: Array.from(new Set(reachFailedActors)),
        cameraWarnings: Array.from(new Set(cameraWarnings)),
        visualPresetId: visual.presetId,
        visualPresetLabel: visual.presetLabel,
        visualProfileId: visual.profileId,
        visualProfileLabel: visual.profileLabel,
        visualExposure: Number(visual.exposure.toFixed(2)),
        visualActiveCueId: visual.activeCueId,
        visualCapabilities: visualCaps,
        visualPerf: {
          lastFrameMs,
          avgFrameMs,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
        },
      };

      // Exclude volatile frameMs from statusHash so telemetry never triggers idle React re-renders
      const statusHash = JSON.stringify({
        ...nextStatus,
        visualPerf: {
          geometries: nextStatus.visualPerf?.geometries,
          textures: nextStatus.visualPerf?.textures,
        },
      });
      if (statusHash !== lastStatusHash) {
        lastStatusHash = statusHash;
        setOverlayStatus(nextStatus);
        onStatusChangeRef.current?.(nextStatus);
      }

      requestRender();
    };

    syncFnRef.current = syncScene;

    const handleControlStart = () => {
      userCameraOverride = true;
    };
    const handleControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    let lastResizeW = container.clientWidth;
    let lastResizeH = container.clientHeight;
    let resizeRafId = 0;
    let contextLost = false;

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
      if (!userCameraOverride && !isPlayingRef.current) {
        syncScene(true);
      } else {
        requestRender();
      }
    };
    const handleResize = () => {
      if (!container || disposed || resizeRafId) return;
      resizeRafId = window.requestAnimationFrame(applyResizeNow);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      setWebglError('Konteks WebGL terputus sementara. Memulihkan pratinjau 3D…');
    };
    const handleContextRestored = () => {
      contextLost = false;
      setWebglError(null);
      syncScene(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    syncScene(true);

    return () => {
      disposed = true;
      syncFnRef.current = null;
      window.cancelAnimationFrame(frameId);
      window.cancelAnimationFrame(resizeRafId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      for (const inst of actorMap.values()) {
        disposeActorInstance(scene, inst);
      }
      actorMap.clear();
      disposeWorldSceneHandle(worldHandle);
      scene.remove(worldHandle.root);
      contactRes.dispose();
      visualRig.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    syncFnRef.current?.(false);
  }, [episode, playheadSec, cameraMode, previewQualityOverride]);

  useEffect(() => {
    if (cameraResetSeq > 0) {
      syncFnRef.current?.(true);
    }
  }, [cameraResetSeq]);

  if (webglError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#0B0B0D] text-[#F4F3EF] p-5 text-center">
        <p className="text-xs font-semibold text-[#F87171]">Preview 3D Tidak Tersedia</p>
        <p className="text-[11px] text-[#8C8B86] mt-1 leading-relaxed">{webglError}</p>
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className="relative w-full h-full overflow-hidden bg-[#DDE1E8]"
      data-production-viewport="active"
      data-shot-id={overlayStatus.shotId ?? ''}
      data-actor-count={overlayStatus.visibleActorCount}
      data-loading-count={overlayStatus.loadingActorCount + overlayStatus.loadingWorldCount}
      data-empty-shot={overlayStatus.isEmptyShot ? 'true' : 'false'}
      data-location-id={overlayStatus.locationId ?? ''}
      data-camera-mode={overlayStatus.cameraMode}
      data-camera-ready={overlayStatus.cameraReady ? 'true' : 'false'}
      data-camera-blocked={overlayStatus.cameraBlocked ? 'true' : 'false'}
      data-camera-fov={overlayStatus.cameraFovDeg}
      data-camera-pos={overlayStatus.cameraPosCm.join(',')}
      data-prop-count={overlayStatus.propCount}
      data-missing-world-count={overlayStatus.missingWorldAssets.length}
    >
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing touch-none" />

      {/* Quiet top status badges (solid surfaces, zero backdrop-blur, zero pulse) */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-1.5 text-[10px] font-mono">
        <span className="px-2 py-0.5 rounded bg-[#131318] border border-[#26262E] text-[#F4F3EF] truncate">
          {overlayStatus.shotCount > 0
            ? `Shot ${overlayStatus.shotIndex}/${overlayStatus.shotCount} · ${overlayStatus.totalShotActorCount} aktor`
            : '1080 × 1920'}
        </span>
        <span className="px-2 py-0.5 rounded bg-[#131318] border border-[#26262E] text-[#E5B454] shrink-0">
          {overlayStatus.cameraMode === 'production' && overlayStatus.cameraReady
            ? `${Math.round(overlayStatus.cameraFovDeg)}° · 9:16`
            : '30 FPS · 9:16'}
        </span>
      </div>

      {/* Honest loading / empty / missing-asset / camera readouts */}
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex flex-col items-center gap-1 text-[10px] font-mono">
        {overlayStatus.loadingActorCount + overlayStatus.loadingWorldCount > 0 && (
          <span className="px-2.5 py-1 rounded bg-[#131318] border border-[#E5B454]/60 text-[#E5B454]">
            Memuat aset ({overlayStatus.loadingActorCount + overlayStatus.loadingWorldCount})…
          </span>
        )}
        {overlayStatus.loadingActorCount + overlayStatus.loadingWorldCount === 0 &&
          overlayStatus.isEmptyShot &&
          overlayStatus.shotCount > 0 && (
            <span className="px-2.5 py-1 rounded bg-[#131318] border border-[#26262E] text-[#F4F3EF]">
              Shot lingkungan · 0 pemeran (valid)
            </span>
          )}
        {overlayStatus.shotCount > 0 &&
          overlayStatus.cameraMode === 'production' &&
          !overlayStatus.cameraReady && (
            <span className="px-2.5 py-1 rounded bg-[#2A1D0D] border border-[#F2BA59]/60 text-[#F2BA59] max-w-full truncate">
              Kamera belum siap · tampilan fallback
            </span>
          )}
        {overlayStatus.cameraBlocked && (
          <span className="px-2.5 py-1 rounded bg-[#2A1215] border border-[#F87171]/60 text-[#F87171] max-w-full truncate">
            Kamera terhalang: {overlayStatus.cameraBlockedReason || 'collider'}
          </span>
        )}
        {overlayStatus.missingWorldAssets.length > 0 && (
          <span className="px-2.5 py-1 rounded bg-[#2A1215] border border-[#F87171]/60 text-[#F87171] max-w-full truncate">
            Aset dunia hilang: {overlayStatus.missingWorldAssets.join(', ')}
          </span>
        )}
        {overlayStatus.missingAssetActors.length > 0 && (
          <span className="px-2.5 py-1 rounded bg-[#2A1215] border border-[#F87171]/60 text-[#F87171] max-w-full truncate">
            Preview sementara · aset hilang ({overlayStatus.missingAssetActors.join(', ')})
          </span>
        )}
        {overlayStatus.invalidMotionIds.length > 0 && (
          <span className="px-2.5 py-1 rounded bg-[#2A1D0D] border border-[#F2BA59]/60 text-[#F2BA59] max-w-full truncate">
            Motion ID tidak valid: {overlayStatus.invalidMotionIds.join(', ')}
          </span>
        )}
      </div>
    </div>
  );
}
