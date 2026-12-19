import {
  formatTimecodeMs,
  type EpisodeCueItem,
  type EpisodeCueKind,
  type ShotCameraSpec3D,
  type ShotCastPlacement3D,
  type ShotLightingSpec3D,
  type StoryboardDraftState,
  type StoryboardSceneSkeleton,
  type StoryboardShotSkeleton,
  type WorldPropSpec3D,
} from '../types/productionLayout';
import {
  attachShotReferencesToCast,
  rebuildDependencyManifest,
} from './episodeCastIntegration';
import {
  cloneJsonSafe,
  generateUniqueEntityId,
  recomputeEpisodeTimeline,
} from './episodeStorage';
import { patchLightingSpecClean, sanitizeLightingSpec } from './visualPresetEngine';

function finalizeDraftTimelineAndRefs(
  draft: StoryboardDraftState,
  nextScenes: StoryboardSceneSkeleton[],
  nextCues: EpisodeCueItem[]
): StoryboardDraftState {
  const timeline = recomputeEpisodeTimeline(nextScenes, nextCues);
  const linked = attachShotReferencesToCast(draft.cast, timeline.scenes);
  return {
    ...draft,
    updatedAt: Date.now(),
    cast: linked.cast,
    scenes: linked.scenes,
    cues: timeline.cues,
    dependencyManifest: rebuildDependencyManifest(
      draft.episodeId,
      draft.draftId,
      linked.cast
    ),
  };
}

export function addSceneToStoryboard(
  draft: StoryboardDraftState,
  initial?: Partial<StoryboardSceneSkeleton>
): { nextDraft: StoryboardDraftState; sceneId: string } {
  const nextIndex = draft.scenes.length + 1;
  const sceneId = initial?.id?.trim() || generateUniqueEntityId(`scene_${nextIndex}`);
  const firstShotId = generateUniqueEntityId(`shot_${nextIndex}_1`);
  const defaultShot: StoryboardShotSkeleton = {
    id: firstShotId,
    sceneId,
    order: 1,
    title: `Shot 1 · Adegan ${nextIndex}`,
    framing: 'Medium Shot',
    action: '',
    dialogueCue: '',
    durationSec: 3,
    startTimecode: '00:00.000',
    castRefs: [],
    castPlacements: [],
    cameraSpec: {
      lensMm: 35,
      framing: 'Medium Shot',
      motion: 'statis',
      durationSec: 3,
    },
    lightingSpec: {
      source: 'Key Light Natural',
      shadows: true,
    },
    referencesNeedFix: false,
    missingCastIds: [],
  };

  const newScene: StoryboardSceneSkeleton = {
    id: sceneId,
    order: nextIndex,
    title: initial?.title?.trim() || `Adegan ${nextIndex}`,
    location: initial?.location ?? '',
    ...(initial?.locationId ? { locationId: initial.locationId } : {}),
    timeOfDay: initial?.timeOfDay ?? 'Siang',
    mood: initial?.mood ?? '',
    summary: initial?.summary ?? '',
    worldUnit: 'cm',
    world3DRef: initial?.world3DRef ?? '',
    worldFloorplanNote: initial?.worldFloorplanNote ?? '',
    doorDimensionsCm: initial?.doorDimensionsCm ?? '90 × 210 × 12 cm',
    furnitureDimensionsCm: initial?.furnitureDimensionsCm ?? '',
    audioNote: initial?.audioNote ?? '',
    ...(initial?.lightingSpec ? { lightingSpec: sanitizeLightingSpec(cloneJsonSafe(initial.lightingSpec)) } : {}),
    castIds: initial?.castIds ? [...initial.castIds] : [],
    props: initial?.props ? cloneJsonSafe(initial.props) : [],
    durationSec: 3,
    startTimecode: formatTimecodeMs(0),
    shots:
      Array.isArray(initial?.shots) && initial.shots.length > 0
        ? cloneJsonSafe(initial.shots)
        : [defaultShot],
  };

  return {
    sceneId,
    nextDraft: finalizeDraftTimelineAndRefs(
      draft,
      [...draft.scenes, newScene],
      draft.cues ?? []
    ),
  };
}

export function updateSceneInStoryboard(
  draft: StoryboardDraftState,
  sceneId: string,
  patch: Partial<StoryboardSceneSkeleton>
): StoryboardDraftState {
  const nextScenes = draft.scenes.map((sc) =>
    sc.id === sceneId
      ? {
          ...sc,
          ...patch,
          id: sc.id,
          worldUnit: 'cm' as const,
        }
      : sc
  );
  return finalizeDraftTimelineAndRefs(draft, nextScenes, draft.cues ?? []);
}

export function duplicateSceneInStoryboard(
  draft: StoryboardDraftState,
  sceneId: string
): { nextDraft: StoryboardDraftState; duplicatedSceneId: string | null } {
  const idx = draft.scenes.findIndex((s) => s.id === sceneId);
  if (idx === -1) return { nextDraft: draft, duplicatedSceneId: null };
  const target = cloneJsonSafe(draft.scenes[idx]);
  const newSceneId = generateUniqueEntityId('scene_copy');
  const nextScene: StoryboardSceneSkeleton = {
    ...target,
    id: newSceneId,
    title: `${target.title} (Salinan)`,
    order: idx + 2,
    shots: target.shots.map((sh, sIdx) => ({
      ...sh,
      id: generateUniqueEntityId(`shot_copy_${sIdx + 1}`),
      sceneId: newSceneId,
    })),
  };

  const nextScenes = [
    ...draft.scenes.slice(0, idx + 1),
    nextScene,
    ...draft.scenes.slice(idx + 1),
  ].map((s, orderIdx) => ({ ...s, order: orderIdx + 1 }));

  return {
    duplicatedSceneId: newSceneId,
    nextDraft: finalizeDraftTimelineAndRefs(draft, nextScenes, draft.cues ?? []),
  };
}

export function removeSceneFromStoryboard(
  draft: StoryboardDraftState,
  sceneId: string
): StoryboardDraftState {
  const removed = draft.scenes.find((s) => s.id === sceneId);
  const removedShotIds = new Set((removed?.shots ?? []).map((sh) => sh.id));
  const nextScenes = draft.scenes
    .filter((s) => s.id !== sceneId)
    .map((s, idx) => ({ ...s, order: idx + 1 }));
  const nextCues = (draft.cues ?? []).map((cue) => {
    const cleanScene = cue.sceneId === sceneId ? null : cue.sceneId;
    const cleanShot = cue.shotId && removedShotIds.has(cue.shotId) ? null : cue.shotId;
    return { ...cue, sceneId: cleanScene, shotId: cleanShot };
  });
  return finalizeDraftTimelineAndRefs(draft, nextScenes, nextCues);
}

export function reorderSceneInStoryboard(
  draft: StoryboardDraftState,
  sceneId: string,
  direction: 'up' | 'down'
): StoryboardDraftState {
  const idx = draft.scenes.findIndex((s) => s.id === sceneId);
  if (idx === -1) return draft;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= draft.scenes.length) return draft;
  const copy = [...draft.scenes];
  const temp = copy[idx];
  copy[idx] = copy[swapIdx];
  copy[swapIdx] = temp;
  const reordered = copy.map((s, orderIdx) => ({ ...s, order: orderIdx + 1 }));
  return finalizeDraftTimelineAndRefs(draft, reordered, draft.cues ?? []);
}

export function addWorldPropToScene(
  draft: StoryboardDraftState,
  sceneId: string,
  prop?: Partial<WorldPropSpec3D>
): StoryboardDraftState {
  const newProp: WorldPropSpec3D = {
    id: generateUniqueEntityId('prop'),
    name: prop?.name?.trim() || 'Properti Baru',
    geometry: prop?.geometry?.trim() || 'Box',
    dimensionsCm: prop?.dimensionsCm ?? '80 × 80 × 75 cm',
    material: prop?.material ?? 'Kayu matte',
    colorHex: prop?.colorHex ?? '#8C6D4F',
    positionCm: prop?.positionCm ?? '0, 0, 0 cm',
    orientationDeg: prop?.orientationDeg ?? '0°',
    condition: prop?.condition ?? 'Utuh',
    interactionRule: prop?.interactionRule ?? '',
    continuityRule: prop?.continuityRule ?? '',
  };
  const nextScenes = draft.scenes.map((sc) =>
    sc.id === sceneId ? { ...sc, props: [...(sc.props ?? []), newProp] } : sc
  );
  return finalizeDraftTimelineAndRefs(draft, nextScenes, draft.cues ?? []);
}

export function updateWorldPropInScene(
  draft: StoryboardDraftState,
  sceneId: string,
  propId: string,
  patch: Partial<WorldPropSpec3D>
): StoryboardDraftState {
  const nextScenes = draft.scenes.map((sc) =>
    sc.id === sceneId
      ? {
          ...sc,
          props: (sc.props ?? []).map((p) => (p.id === propId ? { ...p, ...patch, id: p.id } : p)),
        }
      : sc
  );
  return finalizeDraftTimelineAndRefs(draft, nextScenes, draft.cues ?? []);
}

export function removeWorldPropFromScene(
  draft: StoryboardDraftState,
  sceneId: string,
  propId: string
): StoryboardDraftState {
  const nextScenes = draft.scenes.map((sc) =>
    sc.id === sceneId
      ? {
          ...sc,
          props: (sc.props ?? []).filter((p) => p.id !== propId),
        }
      : sc
  );
  return finalizeDraftTimelineAndRefs(draft, nextScenes, draft.cues ?? []);
}

export function addShotToScene(
  draft: StoryboardDraftState,
  sceneId: string,
  initial?: Partial<StoryboardShotSkeleton>
): { nextDraft: StoryboardDraftState; shotId: string | null } {
  const scene = draft.scenes.find((s) => s.id === sceneId);
  if (!scene) return { nextDraft: draft, shotId: null };
  const nextShotNum = scene.shots.length + 1;
  const shotId = initial?.id?.trim() || generateUniqueEntityId(`shot_${nextShotNum}`);
  const durationSec =
    typeof initial?.durationSec === 'number' && initial.durationSec > 0
      ? initial.durationSec
      : 3;

  const newShot: StoryboardShotSkeleton = {
    id: shotId,
    sceneId,
    order: nextShotNum,
    title: initial?.title?.trim() || `Shot ${nextShotNum}`,
    framing: initial?.framing ?? 'Medium Shot',
    action: initial?.action ?? '',
    dialogueCue: initial?.dialogueCue ?? '',
    durationSec,
    startTimecode: '00:00.000',
    castRefs: initial?.castRefs ? [...initial.castRefs] : [],
    castPlacements: initial?.castPlacements ? cloneJsonSafe(initial.castPlacements) : [],
    cameraSpec: initial?.cameraSpec
      ? cloneJsonSafe(initial.cameraSpec)
      : {
          lensMm: 35,
          framing: initial?.framing ?? 'Medium Shot',
          motion: 'statis',
          durationSec,
        },
    lightingSpec: initial?.lightingSpec
      ? sanitizeLightingSpec(cloneJsonSafe(initial.lightingSpec))
      : {
          source: 'Key Light Natural',
          shadows: true,
        },
    ...(initial?.planning ? { planning: cloneJsonSafe(initial.planning) } : {}),
    referencesNeedFix: false,
    missingCastIds: [],
  };

  const nextScenes = draft.scenes.map((sc) =>
    sc.id === sceneId ? { ...sc, shots: [...sc.shots, newShot] } : sc
  );
  return {
    shotId,
    nextDraft: finalizeDraftTimelineAndRefs(draft, nextScenes, draft.cues ?? []),
  };
}

export function updateShotInScene(
  draft: StoryboardDraftState,
  sceneId: string,
  shotId: string,
  patch: Partial<StoryboardShotSkeleton>
): StoryboardDraftState {
  const nextScenes = draft.scenes.map((sc) => {
    if (sc.id !== sceneId) return sc;
    return {
      ...sc,
      shots: sc.shots.map((sh) =>
        sh.id === shotId
          ? {
              ...sh,
              ...patch,
              id: sh.id,
              sceneId: sc.id,
            }
          : sh
      ),
    };
  });
  return finalizeDraftTimelineAndRefs(draft, nextScenes, draft.cues ?? []);
}

export function duplicateShotInScene(
  draft: StoryboardDraftState,
  sceneId: string,
  shotId: string
): { nextDraft: StoryboardDraftState; duplicatedShotId: string | null } {
  const scene = draft.scenes.find((s) => s.id === sceneId);
  if (!scene) return { nextDraft: draft, duplicatedShotId: null };
  const idx = scene.shots.findIndex((sh) => sh.id === shotId);
  if (idx === -1) return { nextDraft: draft, duplicatedShotId: null };

  const orig = cloneJsonSafe(scene.shots[idx]);
  const newShotId = generateUniqueEntityId('shot_copy');
  const dup: StoryboardShotSkeleton = {
    ...orig,
    id: newShotId,
    sceneId,
    title: `${orig.title} (Salinan)`,
  };

  const nextScenes = draft.scenes.map((sc) => {
    if (sc.id !== sceneId) return sc;
    const nextShots = [
      ...sc.shots.slice(0, idx + 1),
      dup,
      ...sc.shots.slice(idx + 1),
    ];
    return { ...sc, shots: nextShots };
  });

  return {
    duplicatedShotId: newShotId,
    nextDraft: finalizeDraftTimelineAndRefs(draft, nextScenes, draft.cues ?? []),
  };
}

export function removeShotFromScene(
  draft: StoryboardDraftState,
  sceneId: string,
  shotId: string
): StoryboardDraftState {
  const nextScenes = draft.scenes.map((sc) =>
    sc.id === sceneId
      ? { ...sc, shots: sc.shots.filter((sh) => sh.id !== shotId) }
      : sc
  );
  const nextCues = (draft.cues ?? []).map((cue) =>
    cue.shotId === shotId ? { ...cue, shotId: null } : cue
  );
  return finalizeDraftTimelineAndRefs(draft, nextScenes, nextCues);
}

export function reorderShotInScene(
  draft: StoryboardDraftState,
  sceneId: string,
  shotId: string,
  direction: 'up' | 'down'
): StoryboardDraftState {
  const nextScenes = draft.scenes.map((sc) => {
    if (sc.id !== sceneId) return sc;
    const idx = sc.shots.findIndex((sh) => sh.id === shotId);
    if (idx === -1) return sc;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sc.shots.length) return sc;
    const copy = [...sc.shots];
    const temp = copy[idx];
    copy[idx] = copy[swapIdx];
    copy[swapIdx] = temp;
    return { ...sc, shots: copy };
  });
  return finalizeDraftTimelineAndRefs(draft, nextScenes, draft.cues ?? []);
}

export function upsertShotCastPlacement(
  shot: StoryboardShotSkeleton,
  castId: string,
  patch: Partial<ShotCastPlacement3D>
): ShotCastPlacement3D[] {
  const list = shot.castPlacements ? [...shot.castPlacements] : [];
  const idx = list.findIndex((p) => p.castId === castId);
  const current: ShotCastPlacement3D = idx >= 0 ? list[idx] : { castId };
  const merged: ShotCastPlacement3D = {
    ...current,
    ...patch,
    castId,
  };
  if (idx >= 0) {
    list[idx] = merged;
  } else {
    list.push(merged);
  }
  return list;
}

export function addCueToStoryboard(
  draft: StoryboardDraftState,
  initial?: {
    kind?: EpisodeCueKind;
    speakerId?: string;
    speakerName?: string;
    text?: string;
    startSec?: number;
    endSec?: number;
    shotId?: string | null;
    sceneId?: string | null;
  }
): { nextDraft: StoryboardDraftState; cueId: string } {
  const existingCues = draft.cues ?? [];
  const lastEnd =
    existingCues.length > 0
      ? Math.max(...existingCues.map((c) => c.endSec || 0))
      : 0;
  const startSec =
    typeof initial?.startSec === 'number' && Number.isFinite(initial.startSec)
      ? Math.max(0, Number(initial.startSec.toFixed(3)))
      : Number(lastEnd.toFixed(3));
  const endSec =
    typeof initial?.endSec === 'number' && Number.isFinite(initial.endSec) && initial.endSec > startSec
      ? Number(initial.endSec.toFixed(3))
      : Number((startSec + 2.5).toFixed(3));

  const cueId = generateUniqueEntityId('cue');
  const firstShot = draft.scenes[0]?.shots[0] ?? null;
  const newCue: EpisodeCueItem = {
    id: cueId,
    kind: initial?.kind === 'dialogue' ? 'dialogue' : 'narration',
    speakerId: initial?.speakerId?.trim() || 'narrator',
    speakerName: initial?.speakerName?.trim() || 'Narator',
    text: initial?.text ?? '',
    startSec,
    endSec,
    shotId: initial?.shotId !== undefined ? initial.shotId : firstShot?.id ?? null,
    sceneId: initial?.sceneId !== undefined ? initial.sceneId : draft.scenes[0]?.id ?? null,
    voAssetId: null,
    bgmTrackId: null,
    sfxCueIds: [],
  };

  return {
    cueId,
    nextDraft: finalizeDraftTimelineAndRefs(draft, draft.scenes, [...existingCues, newCue]),
  };
}

export function updateCueInStoryboard(
  draft: StoryboardDraftState,
  cueId: string,
  patch: Partial<EpisodeCueItem>
): StoryboardDraftState {
  // Never strips or mutates voAssetId/bgmTrackId/sfxCueIds when editing text/timing
  const nextCues = (draft.cues ?? []).map((c) =>
    c.id === cueId
      ? {
          ...c,
          ...patch,
          id: c.id,
        }
      : c
  );
  return finalizeDraftTimelineAndRefs(draft, draft.scenes, nextCues);
}

export function removeCueFromStoryboard(
  draft: StoryboardDraftState,
  cueId: string
): StoryboardDraftState {
  const nextCues = (draft.cues ?? []).filter((c) => c.id !== cueId);
  return finalizeDraftTimelineAndRefs(draft, draft.scenes, nextCues);
}

export function reorderCueInStoryboard(
  draft: StoryboardDraftState,
  cueId: string,
  direction: 'up' | 'down'
): StoryboardDraftState {
  const cues = [...(draft.cues ?? [])];
  const idx = cues.findIndex((c) => c.id === cueId);
  if (idx === -1) return draft;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= cues.length) return draft;
  const temp = cues[idx];
  cues[idx] = cues[swapIdx];
  cues[swapIdx] = temp;
  return finalizeDraftTimelineAndRefs(draft, draft.scenes, cues);
}

export function mergeCameraSpecPatch(
  prev: ShotCameraSpec3D | undefined,
  patch: Partial<ShotCameraSpec3D>
): ShotCameraSpec3D {
  return {
    lensMm: prev?.lensMm ?? 35,
    framing: prev?.framing ?? 'Medium Shot',
    motion: prev?.motion ?? 'statis',
    ...prev,
    ...patch,
  };
}

export function mergeLightingSpecPatch(
  prev: ShotLightingSpec3D | undefined,
  patch: Partial<ShotLightingSpec3D>
): ShotLightingSpec3D | undefined {
  return patchLightingSpecClean(prev, patch);
}
