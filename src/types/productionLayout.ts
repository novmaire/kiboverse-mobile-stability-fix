import type { AccessoryConfig } from '../studio/accessoriesEngine';
import type { BodyProfileId, BodyScaleVec, CharacterTypeId } from '../studio/bodyProfile';
import type { OutfitFittingConfig } from '../studio/clothingEngine';
import type { MotionTestMode } from '../studio/engine';
import type { ExpressionKey, EyeCustomConfig, FaceStyleId } from '../studio/faceEngine';
import type { ExternalAccessoryConfig } from '../studio/gltfAccessoryLoader';
import type { CustomClothingFitConfig } from '../studio/gltfClothingLoader';
import type { ExternalHairConfig } from '../studio/gltfHairLoader';
import type { HeadConfig } from '../studio/headEngine';

export type MainStudioTab = 'pemutar' | 'storyboard' | 'karakter' | 'sampul';

export const EPISODE_DATA_SCHEMA_VERSION = 2;

export interface ProductionEpisodeSummary {
  id: string;
  title: string;
  slug?: string;
  genre?: string;
  language?: string;
  durationSec: number;
  sceneCount: number;
  shotCount: number;
  cueCount?: number;
  castCount?: number;
  updatedAt?: number;
}

export interface SubtitleStyleConfig {
  fontFamily: string;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  uppercase: boolean;
  sizePercent: number;
  positionXPercent: number;
  positionYPercent: number;
  textColor: string;
  outlineColor: string;
  outlineWidthPx: number;
  outlineOrder: 'outer-stroke-first';
  shadowEnabled: boolean;
  goldAccentEnabled: boolean;
  backgroundColor: string;
  backgroundOpacity: number;
  letterSpacingPx: number;
  timingOffsetSec: number;
  showNarration: boolean;
  showDialogue: boolean;
  mode: 'word-by-word' | 'line-by-line';
  maxLines: number;
  maxShortWordsPerChunk: number;
  transition: 'instant-vo-sync';
}

export const PERMANENT_SUBTITLE_STANDARD: SubtitleStyleConfig = {
  fontFamily: 'Poppins',
  fontWeight: 800,
  fontStyle: 'normal',
  uppercase: true,
  sizePercent: 70,
  positionXPercent: 50,
  positionYPercent: 75,
  textColor: '#FFFFFF',
  outlineColor: '#000000',
  outlineWidthPx: 4,
  outlineOrder: 'outer-stroke-first',
  shadowEnabled: false,
  goldAccentEnabled: false,
  backgroundColor: 'transparent',
  backgroundOpacity: 0,
  letterSpacingPx: 0,
  timingOffsetSec: 0,
  showNarration: true,
  showDialogue: true,
  mode: 'word-by-word',
  maxLines: 1,
  maxShortWordsPerChunk: 2,
  transition: 'instant-vo-sync',
};

export interface ShotPlanningReference {
  position?: string;
  facing?: string;
  pose?: string;
  motion?: string;
  motionId?: string;
  expression?: string;
  gesture?: string;
  camera?: string;
  cameraPos?: string;
  cameraTarget?: string;
  cameraLensMm?: number;
  cameraMotion?: string;
  lightingSummary?: string;
  lightingSource?: string;
  lightingIntensity?: string;
  lightingColor?: string;
  lightingShadows?: boolean;
  ikContactNotes?: string;
  collisionNotes?: string;
  keyframesNote?: string;
  interaction?: string;
  continuity?: string;
}

export type MotionRootMode = 'in_place' | 'root_motion';
export type MotionLayerKind = 'base' | 'upper_body' | 'head_only';

export interface Vec3Cm {
  x: number;
  y: number;
  z: number;
}

export interface MotionTargetRef {
  actorId?: string | null;
  targetCm?: Vec3Cm | null;
  hand?: 'left' | 'right' | 'both';
  anchor?: string;
  /** P2.3: target world prop instance ID for IK/contact */
  propInstanceId?: string | null;
  /** P2.3: interaction anchor ID on the target prop (e.g. 'button', 'doorHandle', 'seat', 'handGrip') */
  anchorId?: string | null;
  /** P2.3: set false to explicitly disable two-bone IK while preserving pose direction */
  ikEnabled?: boolean;
}

export interface MotionCueItem {
  cueId: string;
  actorId: string;
  motionId: string;
  startSec: number;
  endSec: number;
  speed?: number;
  intensity?: number;
  loop?: boolean;
  blendInSec?: number;
  blendOutSec?: number;
  rootMode?: MotionRootMode;
  layer?: MotionLayerKind;
  targetRef?: MotionTargetRef | null;
  /** 'shot' = relative to shot.startSec; 'episode' = absolute episode clock seconds */
  timeBase?: 'shot' | 'episode';
  shotId?: string | null;
}

export interface ExpressionCueItem {
  cueId: string;
  actorId: string;
  expressionId: ExpressionKey | string;
  /** 0..100 percent (0..1 legacy floats are normalized safely at evaluation time) */
  intensity?: number;
  startSec: number;
  endSec: number;
  blendInSec?: number;
  blendOutSec?: number;
  lookAtActorId?: string | null;
  lookAtTargetCm?: { x: number; y: number; z: number } | null;
  gaze?: { x: number; y: number } | null;
  headYawDeg?: number;
  headPitchDeg?: number;
  /** 'shot' = relative to shot.startSec; 'episode' = absolute episode clock seconds */
  timeBase?: 'shot' | 'episode';
  shotId?: string | null;
}

export interface ActorContinuitySnapshot {
  actorId: string;
  castMemberId: string;
  positionCm: { x: number; y: number; z: number };
  yawDeg: number;
  visible: boolean;
  carriedPropRef?: string | null;
  expressionId?: ExpressionKey | string;
  expressionIntensity?: number;
  lastMotionId?: string | null;
  lastShotId?: string | null;
}

export interface ShotCastPlacement3D {
  /** Unique actor instance ID within the shot/episode (defaults to castId when omitted) */
  actorId?: string;
  castId: string;
  positionCm?: { x: number; y: number; z: number };
  facingDeg?: number;
  /** Alias for facingDeg (yaw around Y axis in degrees, 0 = facing +Z) */
  yawDeg?: number;
  visible?: boolean;
  visibleFromSec?: number;
  visibleToSec?: number;
  initialPose?: string;
  pose?: string;
  motionId?: string;
  rootMode?: MotionRootMode;
  gesture?: string;
  expression?: ExpressionKey | string;
  expressionIntensity?: number;
  lookAtActorId?: string | null;
  lookAtTargetCm?: { x: number; y: number; z: number } | null;
  carriedPropRef?: string | null;
  preserveContinuity?: boolean;
  keyframeCount?: number;
  ikContactNotes?: string;
  collisionNotes?: string;
  /** P2.3: deterministic waypoint polyline (cm) for swept root travel inside the shot */
  pathWaypointsCm?: Array<{
    x: number;
    y?: number;
    z: number;
    /** Optional shot-relative seconds (or episode-relative if >= shot.startSec and timeBase='episode') */
    timeSec?: number;
    yawDeg?: number;
  }>;
  /** P2.3: optional target prop instance ID used when seating/reaching/attaching via placement */
  targetPropInstanceId?: string | null;
  targetAnchorId?: string | null;
  /** P2.6: optional shot-level episode-isolated outfit/accessory override (never mutates permanent library) */
  outfitStyleOverride?: string;
  accessoriesOverride?: Partial<AccessoryConfig>;
}

export type CameraShotType =
  | 'establishing'
  | 'extreme_wide'
  | 'wide'
  | 'full_body'
  | 'medium_wide'
  | 'medium'
  | 'two_shot'
  | 'ots'
  | 'pov'
  | 'insert'
  | 'close_up'
  | 'reaction'
  | 'high_angle'
  | 'low_angle'
  | 'reveal';

export type CameraMoveType =
  | 'static'
  | 'pan'
  | 'tilt'
  | 'dolly_in'
  | 'dolly_out'
  | 'truck'
  | 'pedestal'
  | 'orbit'
  | 'follow'
  | 'reveal'
  | 'zoom';

export type CameraEasing = 'linear' | 'ease_in' | 'ease_out' | 'ease_in_out' | 'step';

export interface CameraSubjectRef {
  kind: 'actor' | 'prop' | 'location' | 'point';
  id?: string | null;
  anchorId?: string | null;
  positionCm?: Vec3Cm | null;
  offsetCm?: Vec3Cm | null;
}

export interface CameraKeyframeItem {
  id?: string;
  /** Shot-relative seconds by default (or episode seconds when timeBase='episode') */
  timeSec: number;
  timeBase?: 'shot' | 'episode';
  positionCm: Vec3Cm;
  targetCm: Vec3Cm;
  verticalFovDeg?: number;
  focalLengthMm?: number;
  rollDeg?: number;
  focusDistanceCm?: number;
  easing?: CameraEasing;
  interpolation?: 'linear' | 'catmull_rom' | 'step';
}

export interface ShotCameraSpec3D {
  cameraId?: string;
  shotId?: string;
  shotType?: CameraShotType;
  moveType?: CameraMoveType;
  subjectRef?: CameraSubjectRef | null;
  /** Optional secondary actor/prop reference (e.g. two_shot / ots) */
  secondarySubjectRef?: CameraSubjectRef | null;
  positionCm?: Vec3Cm;
  targetCm?: Vec3Cm;
  endPositionCm?: Vec3Cm;
  endTargetCm?: Vec3Cm;
  lookAtActorId?: string | null;
  lookAtPropInstanceId?: string | null;
  lookAtOffsetCm?: Vec3Cm | null;
  yawDeg?: number;
  pitchDeg?: number;
  rollDeg?: number;
  /** Aspect ratio width/height; production default is 9/16 (0.5625) */
  aspect?: number;
  verticalFovDeg?: number;
  endVerticalFovDeg?: number;
  lensMm?: number;
  focalLengthMm?: number;
  endFocalLengthMm?: number;
  /** Vertical sensor gate height in mm (portrait 9:16 default 36 mm) */
  sensorGateHeightMm?: number;
  nearCm?: number;
  farCm?: number;
  focusDistanceCm?: number;
  dof?: { enabled?: boolean; aperture?: number; maxBlur?: number } | null;
  easing?: CameraEasing;
  interpolation?: 'linear' | 'catmull_rom' | 'step';
  /** Degrees to orbit around target/subject for moveType='orbit' */
  orbitDeg?: number;
  /** Offset (cm) from tracked subject for moveType='follow' / 'pov' / 'ots' */
  followOffsetCm?: Vec3Cm | null;
  keyframes?: CameraKeyframeItem[];
  fallbackWaypointsCm?: Vec3Cm[];
  /** Explicit cut semantics: 'hard' snap by default; 'blend' only when explicitly requested */
  cutMode?: 'hard' | 'blend';
  blendDurationSec?: number;
  /** Allow intentional subject cropping without raising a framing crop warning */
  allowCrop?: boolean;
  /** Legacy P1–P2.2 descriptive fields preserved for backwards compatibility */
  framing?: string;
  motion?: string;
  durationSec?: number;
}

export type VisualPresetId = 'kiboverse_cinematic_natural_hd_v1';

export type LightingMoodProfileId =
  | 'auto'
  | 'siang_outdoor'
  | 'interior_siang'
  | 'pagi_sore'
  | 'indoor_lampu'
  | 'malam_misteri'
  | 'mendung';

export type ConcreteLightingMoodProfileId = Exclude<LightingMoodProfileId, 'auto'>;

export type LightKind3D = 'directional' | 'point' | 'spot';

export type PreviewRenderScaleOption = 'auto' | 0.5 | 0.75 | 1;
export type PreviewShadowQualityOption = 'auto' | '4096' | '2048' | '1024' | 'off';

export interface LightingCue3D {
  cueId: string;
  label?: string;
  startSec: number;
  endSec?: number;
  profileId?: LightingMoodProfileId;
  exposure?: number;
  keyIntensity?: number;
  keyColorHex?: string;
  keyAzimuthDeg?: number;
  keyElevationDeg?: number;
  lampEnabled?: boolean;
  lampIntensity?: number;
  lampColorHex?: string;
  easing?: 'linear' | 'ease_in' | 'ease_out' | 'ease_in_out' | 'step';
}

export interface PreviewQualitySpec {
  renderScale: PreviewRenderScaleOption;
  shadowQuality: PreviewShadowQualityOption;
  antialias: boolean;
  contactShadowAo: boolean;
  aoIntensity?: number;
  dofEnabled?: boolean;
}

export interface ShotLightingSpec3D {
  /** Legacy P1–P2.4 fields preserved for backwards compatibility */
  source?: string;
  intensity?: number;
  colorHex?: string;
  shadows?: boolean;
  /** P2.5 Cinematic Natural HD V1 fields */
  presetId?: VisualPresetId;
  presetVersion?: number;
  profileId?: LightingMoodProfileId;
  toneMapping?: 'aces_filmic';
  exposure?: number;
  ambientIntensity?: number;
  ambientColorHex?: string;
  hemiIntensity?: number;
  hemiSkyColorHex?: string;
  hemiGroundColorHex?: string;
  keyType?: LightKind3D;
  keyIntensity?: number;
  keyColorHex?: string;
  keyAzimuthDeg?: number;
  keyElevationDeg?: number;
  keyPositionCm?: Vec3Cm;
  keyTargetCm?: Vec3Cm;
  fillIntensity?: number;
  fillColorHex?: string;
  rimIntensity?: number;
  rimColorHex?: string;
  envIntensity?: number;
  lampEnabled?: boolean;
  lampIntensity?: number;
  lampColorHex?: string;
  lampPositionCm?: Vec3Cm;
  lampDistanceCm?: number;
  contactShadow?: boolean;
  aoEnabled?: boolean;
  aoIntensity?: number;
  shadowRadius?: number;
  dofEnabled?: boolean;
  /** Subtle optional linear PBR contrast (0.85..1.18, default 1.0) */
  contrast?: number;
  /** Subtle optional light/sky chroma saturation (0.75..1.25, default 1.0) */
  saturation?: number;
  /** Optional deterministic time/lamp/window lighting cues */
  cues?: LightingCue3D[];
}

export interface VisualProductionConfig {
  presetId: VisualPresetId;
  presetVersion: number;
  /** Optional episode-level baseline override layered above the preset */
  lighting?: ShotLightingSpec3D;
  /** Optional preview-only quality preference (does not alter master 1080×1920 30 FPS target) */
  previewQuality?: PreviewQualitySpec;
  /** Optional episode-wide deterministic lighting cues */
  cues?: LightingCue3D[];
}

export interface StoryboardShotSkeleton {
  id: string;
  sceneId?: string;
  order?: number;
  title: string;
  framing?: string;
  action?: string;
  dialogueCue?: string;
  durationSec: number;
  startTimecode: string;
  startSec?: number;
  endSec?: number;
  thumbnail?: string;
  castRefs?: string[];
  castPlacements?: ShotCastPlacement3D[];
  motionCues?: MotionCueItem[];
  expressionCues?: ExpressionCueItem[];
  cameraSpec?: ShotCameraSpec3D;
  lightingSpec?: ShotLightingSpec3D;
  planning?: ShotPlanningReference;
  continuityOut?: ActorContinuitySnapshot[];
  referencesNeedFix?: boolean;
  missingCastIds?: string[];
}

export interface WorldPropSpec3D {
  id: string;
  name: string;
  geometry: string;
  dimensionsCm?: string;
  material?: string;
  colorHex?: string;
  positionCm?: string;
  orientationDeg?: string;
  condition?: string;
  interactionRule?: string;
  continuityRule?: string;
}

export type WorldLocationKind = 'interior' | 'exterior' | 'hybrid';
export type WorldWallSide = 'north' | 'south' | 'east' | 'west';

export interface WorldOpeningDef {
  openingId: string;
  kind: 'door' | 'window' | 'archway';
  wall: WorldWallSide;
  /** [startCm, endCm] along the wall axis (X for north/south, Z for east/west) relative to originCm */
  rangeCm: [number, number];
  /** Bottom edge height in cm above floorLevelCm (0 for doors) */
  sillCm: number;
  /** Opening height in cm */
  heightCm: number;
  depthCm?: number;
  frameColorHex?: string;
  glassOpacity?: number;
  linkedPropInstanceId?: string | null;
}

export interface WorldWalkableArea {
  id: string;
  label?: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yCm: number;
}

export interface WorldStairDef {
  stairId: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  startYCm: number;
  endYCm: number;
  direction: 'north' | 'south' | 'east' | 'west';
  stepCount: number;
  colorHex?: string;
}

export interface WorldZoneDef {
  zoneId: string;
  name: string;
  minCm: Vec3Cm;
  maxCm: Vec3Cm;
  kind?: string;
}

export interface WorldAnchorPoint {
  anchorId: string;
  label?: string;
  positionCm: Vec3Cm;
  targetCm?: Vec3Cm;
  yawDeg?: number;
  intensity?: number;
  colorHex?: string;
}

export interface WorldLocationPalette {
  floorHex?: string;
  wallHex?: string;
  ceilingHex?: string;
  trimHex?: string;
  skyHex?: string;
  groundHex?: string;
  fogHex?: string;
}

export interface WorldLocationDef {
  locationId: string;
  name: string;
  kind: WorldLocationKind;
  originCm: Vec3Cm;
  /** Interior/playable footprint X (width) × Y (height) × Z (depth) in cm */
  sizeCm: Vec3Cm;
  axes: { right: '+X'; up: '+Y'; forward: '+Z' };
  facingDeg: number;
  bounds: { minCm: Vec3Cm; maxCm: Vec3Cm };
  floorLevelCm: number;
  wallThicknessCm: number;
  hasCeiling?: boolean;
  ceilingHeightCm?: number;
  palette?: WorldLocationPalette;
  openings?: WorldOpeningDef[];
  zones?: WorldZoneDef[];
  walkableAreas?: WorldWalkableArea[];
  stairs?: WorldStairDef[];
  cameraAnchors?: WorldAnchorPoint[];
  lightAnchors?: WorldAnchorPoint[];
  connectedLocationId?: string | null;
  floorTextureKind?: 'none' | 'wood' | 'plaster' | 'concrete' | 'asphalt' | 'grass' | 'tile';
  /** P2.5 optional default mood profile & lighting baseline for this location */
  defaultLightingProfileId?: LightingMoodProfileId;
  lightingSpec?: ShotLightingSpec3D;
}

export type WorldPropCategory =
  | 'bed'
  | 'nightstand'
  | 'alarm_clock'
  | 'desk'
  | 'chair'
  | 'door'
  | 'window'
  | 'road'
  | 'sidewalk'
  | 'building'
  | 'tree'
  | 'lamp'
  | 'fence'
  | 'vehicle'
  | 'curtain'
  | 'cup'
  | 'book'
  | 'box'
  | 'generic';

export type WorldTextureKind =
  | 'none'
  | 'wood'
  | 'plaster'
  | 'fabric'
  | 'asphalt'
  | 'concrete'
  | 'brick'
  | 'glass'
  | 'alarm_dial'
  | 'grass'
  | 'tile';

export interface WorldPropMaterial {
  roughness?: number;
  metalness?: number;
  opacity?: number;
  emissiveHex?: string;
  emissiveIntensity?: number;
  textureKind?: WorldTextureKind;
}

export interface WorldPropCollider {
  enabled: boolean;
  shape: 'aabb' | 'obb' | 'none';
  sizeCm?: Vec3Cm;
  offsetCm?: Vec3Cm;
  layer?: 'static' | 'door' | 'furniture' | 'pickup' | 'trigger';
  isTrigger?: boolean;
}

export interface WorldPropPart {
  name: string;
  shape: 'box' | 'cylinder' | 'sphere' | 'cone' | 'torus';
  positionCm: Vec3Cm;
  sizeCm: Vec3Cm;
  rotationDeg?: Vec3Cm;
  colorHex?: string;
  material?: WorldPropMaterial;
  partRole?:
    | 'body'
    | 'door_leaf'
    | 'button'
    | 'drawer'
    | 'glass'
    | 'foliage'
    | 'curtain'
    | 'dial'
    | 'handle'
    | 'lamp_glow';
}

export interface WorldInteractionAnchor {
  anchorId: string;
  type: 'handGrip' | 'seat' | 'foot' | 'button' | 'doorHandle';
  /** Position in prop-local cm relative to prop pivot */
  localPositionCm: Vec3Cm;
  localRotationDeg?: Vec3Cm;
  hand?: 'left' | 'right' | 'both';
  /** Recommended actor root position in prop-local cm (or world cm if worldSpace=true) */
  approachPositionCm?: Vec3Cm;
  approachYawDeg?: number;
  approachPose?: string;
  contactWindow?: [number, number];
  clearanceCm?: number;
  reachCm?: number;
}

export interface WorldPropDef {
  propId: string;
  name: string;
  category?: WorldPropCategory;
  source: 'parametric' | 'primitive' | 'glb';
  assetRef?: {
    assetId?: string | null;
    fileName?: string | null;
    url?: string | null;
    mediaId?: string | null;
    hash?: string | null;
    version?: string | number | null;
  } | null;
  storyFunction?: string;
  shape?: 'box' | 'cylinder' | 'sphere' | 'cone' | 'composite';
  dimensionsCm: Vec3Cm;
  pivot?: 'bottom_center' | 'center' | 'hinge' | Vec3Cm;
  /** For hinged doors: 'minX' | 'maxX' | 'minZ' | 'maxZ' or explicit local offset */
  hingeSide?: 'minX' | 'maxX' | 'minZ' | 'maxZ';
  colorHex?: string;
  secondaryColorHex?: string;
  material?: WorldPropMaterial;
  parts?: WorldPropPart[];
  collider?: WorldPropCollider;
  interactionAnchors?: WorldInteractionAnchor[];
}

export interface WorldPropState {
  openRatio?: number;
  openAngleDeg?: number;
  pressedRatio?: number;
  slideRatio?: number;
  active?: boolean;
  ringing?: boolean;
  visible?: boolean;
  ownerActorId?: string | null;
  ownerHand?: 'left' | 'right' | null;
  label?: string;
  custom?: Record<string, string | number | boolean | null>;
}

export interface WorldPropInstance {
  instanceId: string;
  propId: string;
  locationId: string;
  name?: string;
  /** Position in cm (matching prop pivot: bottom_center or hinge) */
  positionCm: Vec3Cm;
  rotationDeg?: Vec3Cm;
  /** Physical scale multiplier (must be positive and finite; defaults to 1,1,1) */
  scale?: Vec3Cm;
  /** Optional dimensions override in cm for reusing a generic parametric prop */
  dimensionsOverrideCm?: Vec3Cm;
  colorOverrideHex?: string;
  parentId?: string | null;
  initialState?: WorldPropState;
  visible?: boolean;
  sceneRefs?: string[];
  shotRefs?: string[];
}

export type WorldPropCueOperation =
  | 'open'
  | 'close'
  | 'press'
  | 'release'
  | 'slide'
  | 'attach'
  | 'detach'
  | 'set_state'
  | 'visibility'
  | 'move';

export interface WorldPropCue {
  cueId: string;
  targetInstanceId: string;
  shotId?: string | null;
  sceneId?: string | null;
  timeBase?: 'shot' | 'episode';
  startSec: number;
  endSec: number;
  contactTimeSec?: number;
  /** Optional exact contact frame (30 FPS) relative to timeBase */
  contactFrame?: number;
  operation: WorldPropCueOperation;
  from?: number;
  to?: number;
  easing?: CameraEasing;
  actorId?: string | null;
  hand?: 'left' | 'right';
  anchorId?: string | null;
  targetPositionCm?: Vec3Cm;
  targetRotationDeg?: Vec3Cm;
  openAngleDeg?: number;
  visibility?: boolean;
  initialState?: WorldPropState;
  finalState?: WorldPropState;
  /** Set false if the prop changes state without triggering actor arm IK */
  ikEnabled?: boolean;
}

export interface WorldSecondaryMotionCue {
  cueId: string;
  targetInstanceId?: string | null;
  locationId?: string | null;
  kind: 'curtain' | 'foliage' | 'cloud' | 'traffic' | 'lamp' | 'sway';
  directionCm?: Vec3Cm;
  speed: number;
  phase?: number;
  amplitudeCm: number;
  loop?: boolean;
  enabled?: boolean;
}

export interface WorldAssetRef {
  assetId: string;
  fileName: string;
  url?: string | null;
  mediaId?: string | null;
  hash?: string | null;
  version?: string | number | null;
  status: 'ready' | 'missing' | 'conflict';
  reason?: string | null;
  sceneRefs?: string[];
  shotRefs?: string[];
}

export interface EpisodeWorldState {
  schemaVersion: 1;
  defaultLocationId?: string | null;
  locations: WorldLocationDef[];
  propDefinitions: WorldPropDef[];
  propInstances: WorldPropInstance[];
  propCues: WorldPropCue[];
  secondaryCues?: WorldSecondaryMotionCue[];
  assetRefs?: WorldAssetRef[];
}

export interface StoryboardSceneSkeleton {
  id: string;
  order: number;
  title: string;
  location?: string;
  /** P2.3: stable reference to WorldLocationDef.locationId inside episode.world */
  locationId?: string;
  timeOfDay?: string;
  mood?: string;
  summary?: string;
  worldUnit?: 'cm';
  world3DRef?: string;
  worldFloorplanNote?: string;
  doorDimensionsCm?: string;
  furnitureDimensionsCm?: string;
  audioNote?: string;
  castIds?: string[];
  props?: WorldPropSpec3D[];
  /** P2.5 optional scene-level lighting baseline (shared by Storyboard & Pemutar) */
  lightingSpec?: ShotLightingSpec3D;
  durationSec: number;
  startTimecode: string;
  shots: StoryboardShotSkeleton[];
}

export type EpisodeCueKind = 'narration' | 'dialogue';

export interface CueWordTimestamp {
  word: string;
  startSec: number;
  endSec: number;
}

export interface EpisodeCueItem {
  id: string;
  kind: EpisodeCueKind;
  speakerId: string;
  speakerName: string;
  text: string;
  startSec: number;
  endSec: number;
  shotId?: string | null;
  sceneId?: string | null;
  voAssetId?: string | null;
  voStatus?: 'waiting_vo' | 'ready' | 'missing_audio';
  bgmTrackId?: string | null;
  sfxCueIds?: string[];
  subtitleChunks?: string[];
  wordTimestamps?: CueWordTimestamp[];
  timingSource?: 'planned' | 'estimated_local' | 'imported_timestamp';
  voSourceStartSec?: number;
  voTrimInSec?: number;
  voTrimOutSec?: number | null;
  voGain?: number;
  voMuted?: boolean;
  voFadeInSec?: number;
  voFadeOutSec?: number;
  voPan?: number;
}

export type AudioAssetRole = 'vo' | 'bgm' | 'sfx';

export interface EpisodeAudioAssetMeta {
  mediaId: string;
  role: AudioAssetRole;
  fileName: string;
  mimeType: string;
  byteLength: number;
  sha256?: string | null;
  durationSec: number;
  sampleRate?: number | null;
  channels?: number | null;
  waveformPeaks?: number[] | null;
  /** Deterministic 30 Hz (33.3ms) normalized amplitude envelope 0..1 for lip-sync & local alignment */
  envelopePeaks?: number[] | null;
  decodeStatus?: 'decoded' | 'metadata_only' | 'error';
  decodeError?: string | null;
  catalogId?: string | null;
  missingMedia?: boolean;
  missingReason?: string | null;
  createdAt: number;
}

export interface MultiVoiceSpeakerTrack {
  speakerId: string;
  label: string;
  roleType: 'narrator' | 'kibo' | 'lumi' | 'npc';
  voiceGender?: 'male' | 'female' | 'neutral';
  order: number;
  gapSec: number;
  volume: number; // 0..1.25
  muted: boolean;
  solo?: boolean;
  mediaId: string | null;
  fadeInSec: number;
  fadeOutSec: number;
  startOffsetSec: number;
  trimInSec?: number;
  trimOutSec?: number | null;
  pan?: number; // -1..1
}

export interface BgmTrackItem {
  id: string;
  title: string;
  genreId: string;
  mediaId: string | null;
  sceneId?: string | null;
  loop: boolean;
  loopCrossfadeSec?: number;
  volume: number; // 0..1
  muted: boolean;
  solo?: boolean;
  startSec: number;
  offsetSec: number;
  trimInSec?: number;
  trimOutSec?: number | null;
  durationSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  missingMedia?: boolean;
}

export interface SfxCueItem {
  id: string;
  catalogId?: string | null;
  label: string;
  mediaId: string | null;
  startSec: number;
  durationSec: number;
  trimInSec?: number;
  trimOutSec?: number | null;
  fadeInSec?: number;
  fadeOutSec?: number;
  gain: number; // 0..1.5
  pan?: number; // -1..1
  muted: boolean;
  solo?: boolean;
  missingMedia?: boolean;
}

export interface EpisodeAudioMixerState {
  masterVolume: number; // 0..1, default 0.85
  masterMuted: boolean;
  voVolume: number; // 0..1, default 1.0
  voMuted: boolean;
  narratorVolume: number; // 0..1, default 1.0
  narratorMuted: boolean;
  characterDialogueVolume: number; // 0..1, default 1.0
  characterDialogueMuted: boolean;
  bgmVolume: number; // 0..1, default 0.2
  bgmMuted: boolean;
  sfxVolume: number; // 0..1, default 0.7
  sfxMuted: boolean;
  bgmDuckingEnabled?: boolean;
  bgmDuckingAmount?: number; // 0..0.85 reduction fraction during active VO
  limiterEnabled?: boolean;
  voMono?: boolean;
  voPan?: number; // -1..1
  soloLayer?: 'none' | 'vo' | 'bgm' | 'sfx';
}

export const DEFAULT_AUDIO_MIXER_STATE: EpisodeAudioMixerState = {
  masterVolume: 0.85,
  masterMuted: false,
  voVolume: 1.0,
  voMuted: false,
  narratorVolume: 1.0,
  narratorMuted: false,
  characterDialogueVolume: 1.0,
  characterDialogueMuted: false,
  bgmVolume: 0.2,
  bgmMuted: false,
  sfxVolume: 0.7,
  sfxMuted: false,
  bgmDuckingEnabled: true,
  bgmDuckingAmount: 0.45,
  limiterEnabled: true,
  voMono: true,
  voPan: 0,
  soloLayer: 'none',
};

export interface EpisodeAudioStudioState {
  mixer: EpisodeAudioMixerState;
  voMode: 'single' | 'multi_voice';
  singleVo: {
    mediaId: string | null;
    startOffsetSec: number;
    trimInSec?: number;
    trimOutSec?: number | null;
    fadeInSec: number;
    fadeOutSec: number;
    volume: number;
    pan?: number;
    muted: boolean;
  };
  speakers: MultiVoiceSpeakerTrack[];
  cueVoMap: Record<string, string>; // cueId -> mediaId
  bgmTracks: BgmTrackItem[];
  sfxCues: SfxCueItem[];
  mediaAssets: Record<string, EpisodeAudioAssetMeta>;
}

export const INITIAL_AUDIO_STUDIO_STATE: EpisodeAudioStudioState = {
  mixer: { ...DEFAULT_AUDIO_MIXER_STATE },
  voMode: 'single',
  singleVo: {
    mediaId: null,
    startOffsetSec: 0,
    trimInSec: 0,
    trimOutSec: null,
    fadeInSec: 0,
    fadeOutSec: 0,
    volume: 1,
    pan: 0,
    muted: false,
  },
  speakers: [],
  cueVoMap: {},
  bgmTracks: [],
  sfxCues: [],
  mediaAssets: {},
};

export type EpisodeCastKind = 'library' | 'npc';

export type CastValidationStatus =
  | 'valid'
  | 'missing_source'
  | 'missing_asset'
  | 'id_conflict'
  | 'unreferenced';

export interface CastCharacterSnapshotConfig {
  characterType: CharacterTypeId;
  bodyProfile: BodyProfileId;
  bodyScale: BodyScaleVec;
  skinColor: string;
  head: HeadConfig;
  faceStyle: FaceStyleId;
  eyeConfig: EyeCustomConfig;
  gaze: { x: number; y: number };
  autoBlink: boolean;
  expression: ExpressionKey;
  expressionIntensity: number;
  outfitStyle: string;
  outfitFitting: OutfitFittingConfig;
  outfitFittingMap: Record<string, OutfitFittingConfig>;
  customOutfitFitMap: Record<string, CustomClothingFitConfig>;
  accessories: AccessoryConfig;
  externalConfig: ExternalHairConfig;
  externalAccessoryConfig: ExternalAccessoryConfig;
  motionMode: MotionTestMode;
}

export interface CastAssetReferences {
  hairAssetId: string | null;
  hairName: string | null;
  hairFileName: string | null;
  hairAssetUrl: string | null;
  clothingAssetId: string | null;
  clothingFileName: string | null;
  clothingAssetUrl: string | null;
  accessoryAssetId: string | null;
  accessoryFileName: string | null;
  accessoryAssetUrl: string | null;
}

export interface EpisodeCastBaseline {
  name: string;
  role: string;
  age?: string;
  gender?: string;
  kind: EpisodeCastKind;
  sourceCharacterId: string | null;
  snapshotConfig: CastCharacterSnapshotConfig;
  assetRefs: CastAssetReferences;
}

export interface EpisodeCastShotRef {
  sceneId: string;
  sceneOrder: number;
  shotId: string;
  shotTitle: string;
  planning?: ShotPlanningReference;
}

export interface EpisodeCastConflictPayload {
  incomingName: string;
  incomingRole: string;
  incomingKind: EpisodeCastKind;
  incomingSourceCharacterId: string | null;
  incomingBaseline: EpisodeCastBaseline;
  incomingThumbnail: string;
  incomingValidationStatus: CastValidationStatus;
  incomingValidationMessage: string | null;
}

export interface EpisodeCastMember {
  episodeId: string;
  draftId: string;
  castId: string;
  name: string;
  role: string;
  age?: string;
  gender?: string;
  heightCm?: number;
  shoeStyle?: string;
  kind: EpisodeCastKind;
  sourceCharacterId: string | null;
  sourceCharacterName?: string | null;
  sourceLocked?: boolean;
  sourceVersion?: number;
  promotedLibraryId?: string | null;
  snapshotConfig: CastCharacterSnapshotConfig;
  assetRefs: CastAssetReferences;
  baselineSnapshot: EpisodeCastBaseline;
  localOverride: boolean;
  localOverrideAt?: number;
  validationStatus: CastValidationStatus;
  validationMessage?: string | null;
  conflictDetails?: EpisodeCastConflictPayload | null;
  thumbnail: string;
  shotRefs: EpisodeCastShotRef[];
}

export interface EpisodeDependencyManifest {
  schema: 'kiboverse-episode-dependency-manifest-v1';
  episodeId: string;
  draftId: string;
  updatedAt: number;
  subtitleStandard: SubtitleStyleConfig;
  sourceCharacters: Array<{
    castId: string;
    name: string;
    kind: EpisodeCastKind;
    sourceCharacterId: string | null;
    locked: boolean;
    sourceVersion?: number;
    validationStatus: CastValidationStatus;
  }>;
  assetRefs: Array<{
    castId: string;
    assetKind: 'hair' | 'clothing' | 'accessory';
    assetId: string;
    fileName?: string | null;
    url?: string | null;
    version?: string | number | null;
    fittingSnapshot?: Record<string, unknown> | null;
    status?: 'ready' | 'missing' | 'conflict';
  }>;
  mediaAssetIds?: string[];
  coverMediaIds?: string[];
  motionValidation?: {
    totalMotionCues: number;
    totalExpressionCues: number;
    invalidMotionIds: string[];
    missingActorRefs: string[];
  };
  worldAssetRefs?: WorldAssetRef[];
  worldValidation?: {
    locationCount: number;
    propDefinitionCount: number;
    propInstanceCount: number;
    propCueCount: number;
    missingAssetCount: number;
    invalidRefCount: number;
    errorCount: number;
    warningCount: number;
  };
  unresolvedCount: number;
  conflictCount: number;
}

export interface StoryboardDraftState {
  episodeId: string;
  draftId: string;
  updatedAt: number;
  episodeTitle: string;
  slug?: string;
  genre?: string;
  language?: string;
  premise?: string;
  hook?: string;
  targetDurationSec?: number;
  scriptText: string;
  cast: EpisodeCastMember[];
  scenes: StoryboardSceneSkeleton[];
  cues?: EpisodeCueItem[];
  motionCues?: MotionCueItem[];
  expressionCues?: ExpressionCueItem[];
  world?: EpisodeWorldState;
  /** P2.5 optional episode-level visual standard & overrides */
  visualSpec?: VisualProductionConfig;
  subtitleStyle: SubtitleStyleConfig;
  dependencyManifest: EpisodeDependencyManifest;
}

export type CoverTemplateMode = 'single' | 'collage_3';

export interface CoverSlotConfig {
  sourceType: 'none' | 'episode_frame' | 'upload_image';
  timecodeSec: number;
  mediaId: string | null;
  fileName?: string | null;
  missingMedia?: boolean;
  cropXPercent?: number;
  cropYPercent?: number;
  zoom?: number;
}

export interface CoverDraftState {
  title: string;
  goldSubtitle: string;
  tagline: string;
  templateMode: CoverTemplateMode;
  showWatermark: boolean;
  includeVideoSubtitle?: boolean;
  titleFont: 'Fraunces' | 'Plus Jakarta Sans';
  titleColor: string;
  subtitleColor: string;
  titleSizePercent: number;
  subtitleSizePercent: number;
  textPosXPercent: number;
  textPosYPercent: number;
  singleSlot: CoverSlotConfig;
  collageSlots: [CoverSlotConfig, CoverSlotConfig, CoverSlotConfig];
}

export type SocialPlatformKey = 'facebook' | 'instagram' | 'tiktok';

export interface SocialPlatformCaption {
  hook: string;
  body: string;
  question: string;
  hashtags: string;
  includeHashtags: boolean;
  fullTextOverride?: string | null;
}

export interface SocialCaptionsState {
  facebook: SocialPlatformCaption;
  instagram: SocialPlatformCaption;
  tiktok: SocialPlatformCaption;
}

export interface EpisodeResetBaselineSnapshot {
  capturedAt: number;
  title: string;
  slug: string;
  genre: string;
  language: string;
  premise: string;
  hook: string;
  targetDurationSec: number;
  scriptText: string;
  cast: EpisodeCastMember[];
  scenes: StoryboardSceneSkeleton[];
  cues: EpisodeCueItem[];
  motionCues?: MotionCueItem[];
  expressionCues?: ExpressionCueItem[];
  world?: EpisodeWorldState;
  visualSpec?: VisualProductionConfig;
  subtitleConfig: SubtitleStyleConfig;
  coverConfig: CoverDraftState;
  socialCaptions: SocialCaptionsState;
}

export interface KiboverseEpisodeRecord {
  schemaVersion: number;
  episodeId: string;
  draftId: string;
  title: string;
  slug: string;
  genre: string;
  language: string;
  premise: string;
  hook: string;
  targetDurationSec: number;
  resolution: { width: 1080; height: 1920 };
  fps: 30;
  durationSec: number;
  scriptText: string;
  cast: EpisodeCastMember[];
  scenes: StoryboardSceneSkeleton[];
  cues: EpisodeCueItem[];
  motionCues?: MotionCueItem[];
  expressionCues?: ExpressionCueItem[];
  world?: EpisodeWorldState;
  /** P2.5 Cinematic Natural HD V1 visual preset, episode baseline, and preview quality */
  visualSpec?: VisualProductionConfig;
  audioStudio: EpisodeAudioStudioState;
  subtitleConfig: SubtitleStyleConfig;
  coverConfig: CoverDraftState;
  socialCaptions: SocialCaptionsState;
  dependencyManifest: EpisodeDependencyManifest;
  resetBaselineSnapshot: EpisodeResetBaselineSnapshot | null;
  timestamps: {
    createdAt: number;
    updatedAt: number;
    lastSavedAt: number;
    lastSourceSavedAt?: number;
  };
  sourcePersistence?: {
    persistedToSource: boolean;
    verified: boolean;
    lastError?: string | null;
  };
}

export const DEFAULT_ISOLATED_EPISODE_ID = 'episode_draft_p1_3';
export const DEFAULT_ISOLATED_DRAFT_ID = 'draft_storyboard_v1';

export function buildEmptyDependencyManifest(
  episodeId = DEFAULT_ISOLATED_EPISODE_ID,
  draftId = DEFAULT_ISOLATED_DRAFT_ID
): EpisodeDependencyManifest {
  return {
    schema: 'kiboverse-episode-dependency-manifest-v1',
    episodeId,
    draftId,
    updatedAt: 0,
    subtitleStandard: { ...PERMANENT_SUBTITLE_STANDARD },
    sourceCharacters: [],
    assetRefs: [],
    mediaAssetIds: [],
    coverMediaIds: [],
    unresolvedCount: 0,
    conflictCount: 0,
  };
}

export const INITIAL_STORYBOARD_DRAFT: StoryboardDraftState = {
  episodeId: DEFAULT_ISOLATED_EPISODE_ID,
  draftId: DEFAULT_ISOLATED_DRAFT_ID,
  updatedAt: 0,
  episodeTitle: '',
  slug: '',
  genre: '',
  language: 'id',
  premise: '',
  hook: '',
  targetDurationSec: 0,
  scriptText: '',
  cast: [],
  scenes: [],
  cues: [],
  subtitleStyle: { ...PERMANENT_SUBTITLE_STANDARD },
  dependencyManifest: buildEmptyDependencyManifest(),
};

export function createDefaultCoverSlot(): CoverSlotConfig {
  return {
    sourceType: 'none',
    timecodeSec: 0,
    mediaId: null,
    fileName: null,
    missingMedia: false,
    cropXPercent: 50,
    cropYPercent: 50,
    zoom: 1,
  };
}

export const INITIAL_COVER_DRAFT: CoverDraftState = {
  title: '',
  goldSubtitle: '',
  tagline: '',
  templateMode: 'single',
  showWatermark: true,
  includeVideoSubtitle: false,
  titleFont: 'Fraunces',
  titleColor: '#F8F7F4',
  subtitleColor: '#F6C453',
  titleSizePercent: 100,
  subtitleSizePercent: 100,
  textPosXPercent: 50,
  textPosYPercent: 50,
  singleSlot: createDefaultCoverSlot(),
  collageSlots: [createDefaultCoverSlot(), createDefaultCoverSlot(), createDefaultCoverSlot()],
};

export function createEmptySocialCaption(): SocialPlatformCaption {
  return {
    hook: '',
    body: '',
    question: '',
    hashtags: '',
    includeHashtags: true,
    fullTextOverride: null,
  };
}

export const INITIAL_SOCIAL_CAPTIONS: SocialCaptionsState = {
  facebook: createEmptySocialCaption(),
  instagram: createEmptySocialCaption(),
  tiktok: createEmptySocialCaption(),
};

export function formatTimecodeMs(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '00:00.000';
  }
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000) % 1000;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
