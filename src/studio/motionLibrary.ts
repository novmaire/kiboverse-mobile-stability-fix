import type { MotionLayerKind, MotionRootMode, MotionTargetRef } from '../types/productionLayout';
import type { MotionTestMode, PoseParams } from './engine';
import { evaluateP0MotionPose } from './lumi';

export type MotionCategory = 'dasar' | 'interaktif' | 'emosional';

export type MotionId =
  // 13 Dasar (5 P0 reused + 8 new)
  | 'idle'
  | 'look_turn'
  | 'walk'
  | 'walk_slow'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'sit'
  | 'stand_up'
  | 'crouch'
  | 'bend'
  | 'lie_down'
  | 'wake_up'
  // 15 Interaktif (new)
  | 'wave'
  | 'point'
  | 'nod'
  | 'shake_head'
  | 'talk'
  | 'shrug'
  | 'cross_arms'
  | 'hold_phone'
  | 'type_phone'
  | 'reach'
  | 'carry'
  | 'eat'
  | 'drink'
  | 'knock'
  | 'clap'
  // 12 Emosional (new)
  | 'cry'
  | 'laugh'
  | 'angry'
  | 'surprised'
  | 'afraid'
  | 'shy'
  | 'panic'
  | 'sad'
  | 'confused'
  | 'happy'
  | 'relieved'
  | 'suspicious';

export interface MotionJointMask {
  hips: number;
  torso: number;
  head: number;
  leftArm: number;
  rightArm: number;
  leftLeg: number;
  rightLeg: number;
}

export interface MotionEventMarker {
  name: string;
  normalizedTime: number; // 0..1 within baseDurationSec
  kind: 'contact' | 'peak' | 'phase';
}

export interface MotionEvalContext {
  /** Local elapsed seconds inside the clip (already speed-scaled and looped/clamped) */
  localTimeSec: number;
  /** Normalized clip progress 0..1 within baseDurationSec */
  u: number;
  /** Continuous phase seconds for seamless looping cycles */
  cycleTimeSec: number;
  /** Total active cue duration in seconds */
  cueDurationSec: number;
  /** Base clip duration in seconds */
  baseDurationSec: number;
  /** Optional relative yaw/pitch toward targetRef in radians (actor local frame) */
  targetYawRad?: number;
  targetPitchRad?: number;
  /** Optional hand preference for targeted interactive clips */
  hand?: 'left' | 'right' | 'both';
  targetRef?: MotionTargetRef | null;
}

export interface MotionCatalogItem {
  id: MotionId;
  name: string;
  category: MotionCategory;
  isP0Legacy: boolean;
  /** When isP0Legacy is true, points directly to the existing P0 MotionTestMode in lumi.ts */
  p0SourceMode?: MotionTestMode;
  defaultDurationSec: number;
  defaultLoop: boolean;
  defaultRootMode: MotionRootMode;
  defaultLayer: MotionLayerKind;
  jointMask: MotionJointMask;
  defaultParams: {
    speed: number;
    intensity: number;
    blendInSec: number;
    blendOutSec: number;
  };
  /** Calibrated forward speed in cm/s along actor local +Z when rootMode === 'root_motion' */
  rootSpeedCmPerSec: number;
  /** Optional total root-motion local Z displacement (cm) for one-shot clips (e.g. afraid step back) */
  oneShotRootZCm?: number;
  /** Skips automatic floor-pull-down when airborne or reclined */
  groundingMode: 'grounded' | 'airborne' | 'reclined' | 'seated';
  requiresTarget?: boolean;
  usesDiagnosticAnchor?: boolean;
  note?: string;
  description: string;
  eventMarkers: MotionEventMarker[];
}

export const FULL_BODY_MASK: MotionJointMask = {
  hips: 1,
  torso: 1,
  head: 1,
  leftArm: 1,
  rightArm: 1,
  leftLeg: 1,
  rightLeg: 1,
};

export const UPPER_BODY_MASK: MotionJointMask = {
  hips: 0,
  torso: 0.72,
  head: 0.85,
  leftArm: 1,
  rightArm: 1,
  leftLeg: 0,
  rightLeg: 0,
};

export const RIGHT_ARM_GESTURE_MASK: MotionJointMask = {
  hips: 0,
  torso: 0.45,
  head: 0.55,
  leftArm: 0.2,
  rightArm: 1,
  leftLeg: 0,
  rightLeg: 0,
};

export const HEAD_ONLY_MASK: MotionJointMask = {
  hips: 0,
  torso: 0.16,
  head: 1,
  leftArm: 0,
  rightArm: 0,
  leftLeg: 0,
  rightLeg: 0,
};

/** Exact source mapping for the 5 reused P0 motions (no duplicate clips). */
export const P0_MOTION_SOURCE_MAP: Record<'idle' | 'look_turn' | 'walk' | 'run' | 'jump', MotionTestMode> = {
  idle: 'idle',
  look_turn: 'turn_head',
  walk: 'walk',
  run: 'run',
  jump: 'jump',
};

const DEFAULT_PARAMS = {
  speed: 1,
  intensity: 1,
  blendInSec: 0.16,
  blendOutSec: 0.16,
};

// ---------- Exact 40-Motion Production Catalog (13 dasar + 15 interaktif + 12 emosional) ----------
export const MOTION_LIBRARY: readonly MotionCatalogItem[] = [
  // === 13 DASAR (5 P0 reused + 8 new) ===
  {
    id: 'idle',
    name: 'Diam',
    category: 'dasar',
    isP0Legacy: true,
    p0SourceMode: 'idle',
    defaultDurationSec: 3.14,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.18, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Loop napas ringan dan posisi berdiri tenang (implementasi P0 asli).',
    eventMarkers: [{ name: 'breath_peak', normalizedTime: 0.25, kind: 'phase' }],
  },
  {
    id: 'look_turn',
    name: 'Menoleh',
    category: 'dasar',
    isP0Legacy: true,
    p0SourceMode: 'turn_head',
    defaultDurationSec: 3.0,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: HEAD_ONLY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.16, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Menoleh kepala dan torso secara halus (implementasi P0 asli turn_head).',
    eventMarkers: [
      { name: 'turn_left_peak', normalizedTime: 0.25, kind: 'peak' },
      { name: 'turn_right_peak', normalizedTime: 0.75, kind: 'peak' },
    ],
  },
  {
    id: 'walk',
    name: 'Jalan',
    category: 'dasar',
    isP0Legacy: true,
    p0SourceMode: 'walk',
    defaultDurationSec: 1.16,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.18, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 115,
    groundingMode: 'grounded',
    description: 'Siklus langkah berjalan standar (implementasi P0 asli).',
    eventMarkers: [
      { name: 'left_foot_contact', normalizedTime: 0.25, kind: 'contact' },
      { name: 'right_foot_contact', normalizedTime: 0.75, kind: 'contact' },
    ],
  },
  {
    id: 'walk_slow',
    name: 'Jalan pelan',
    category: 'dasar',
    isP0Legacy: false,
    defaultDurationSec: 1.75,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.2, blendOutSec: 0.2 },
    rootSpeedCmPerSec: 58,
    groundingMode: 'grounded',
    description: 'Langkah pendek berhati-hati dengan ayunan lembut dan perpindahan bobot lateral.',
    eventMarkers: [
      { name: 'left_foot_contact', normalizedTime: 0.25, kind: 'contact' },
      { name: 'right_foot_contact', normalizedTime: 0.75, kind: 'contact' },
    ],
  },
  {
    id: 'run',
    name: 'Lari',
    category: 'dasar',
    isP0Legacy: true,
    p0SourceMode: 'run',
    defaultDurationSec: 0.68,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.14, blendOutSec: 0.16 },
    rootSpeedCmPerSec: 245,
    groundingMode: 'grounded',
    description: 'Ayunan lengan dan fase langkah lari cepat (implementasi P0 asli).',
    eventMarkers: [
      { name: 'left_foot_contact', normalizedTime: 0.25, kind: 'contact' },
      { name: 'right_foot_contact', normalizedTime: 0.75, kind: 'contact' },
    ],
  },
  {
    id: 'sprint',
    name: 'Sprint',
    category: 'dasar',
    isP0Legacy: false,
    defaultDurationSec: 1.4,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.12, blendOutSec: 0.16 },
    rootSpeedCmPerSec: 360,
    groundingMode: 'grounded',
    description: 'Lari cepat condong maju dengan kurva akselerasi, lutut tinggi, dan deselerasi.',
    eventMarkers: [
      { name: 'accel_drive', normalizedTime: 0.15, kind: 'phase' },
      { name: 'peak_stride', normalizedTime: 0.5, kind: 'peak' },
      { name: 'decel_check', normalizedTime: 0.85, kind: 'phase' },
    ],
  },
  {
    id: 'jump',
    name: 'Lompat',
    category: 'dasar',
    isP0Legacy: true,
    p0SourceMode: 'jump',
    defaultDurationSec: 0.74,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.1, blendOutSec: 0.14 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'airborne',
    description: 'Antisipasi, lepas landas, melayang, dan mendarat (implementasi P0 asli).',
    eventMarkers: [
      { name: 'takeoff', normalizedTime: 0.08, kind: 'phase' },
      { name: 'apex', normalizedTime: 0.5, kind: 'peak' },
      { name: 'landing_contact', normalizedTime: 0.88, kind: 'contact' },
    ],
  },
  {
    id: 'sit',
    name: 'Duduk',
    category: 'dasar',
    isP0Legacy: false,
    defaultDurationSec: 1.5,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.18, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'seated',
    usesDiagnosticAnchor: true,
    note: 'Memakai target pose dudukan diagnostik; kontak furnitur nyata di tahap P2.3.',
    description: 'Turun ke tinggi dudukan target dengan tumpuan stabil dan tangan di pangkuan.',
    eventMarkers: [
      { name: 'anticipation', normalizedTime: 0.18, kind: 'phase' },
      { name: 'seat_contact', normalizedTime: 0.62, kind: 'contact' },
      { name: 'settled', normalizedTime: 0.88, kind: 'phase' },
    ],
  },
  {
    id: 'stand_up',
    name: 'Bangun',
    category: 'dasar',
    isP0Legacy: false,
    defaultDurationSec: 1.35,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.16, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'seated',
    usesDiagnosticAnchor: true,
    note: 'Memakai target pose dudukan diagnostik; IK furnitur di tahap P2.3.',
    description: 'Bangkit dari posisi duduk dengan condong depan lalu dorongan kaki hingga tegak.',
    eventMarkers: [
      { name: 'lean_forward', normalizedTime: 0.25, kind: 'phase' },
      { name: 'seat_liftoff', normalizedTime: 0.45, kind: 'contact' },
      { name: 'upright', normalizedTime: 0.86, kind: 'phase' },
    ],
  },
  {
    id: 'crouch',
    name: 'Jongkok',
    category: 'dasar',
    isP0Legacy: false,
    defaultDurationSec: 1.4,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.18, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Menekuk pinggul dan lutut secara seimbang dengan torso sedikit condong depan.',
    eventMarkers: [
      { name: 'anticipation', normalizedTime: 0.15, kind: 'phase' },
      { name: 'crouch_low', normalizedTime: 0.52, kind: 'peak' },
    ],
  },
  {
    id: 'bend',
    name: 'Membungkuk',
    category: 'dasar',
    isP0Legacy: false,
    defaultDurationSec: 1.5,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.18, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Membungkuk dari pinggul/torso dengan lutut sedikit menekuk untuk keseimbangan.',
    eventMarkers: [
      { name: 'bend_peak', normalizedTime: 0.48, kind: 'peak' },
      { name: 'recover', normalizedTime: 0.88, kind: 'phase' },
    ],
  },
  {
    id: 'lie_down',
    name: 'Berbaring',
    category: 'dasar',
    isP0Legacy: false,
    defaultDurationSec: 2.1,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.2, blendOutSec: 0.2 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'reclined',
    usesDiagnosticAnchor: true,
    note: 'Memakai anchor diagnostik lantai; kontak kasur/furnitur di tahap P2.3.',
    description: 'Transisi dari berdiri/duduk turun menuju posisi rebah terlentang.',
    eventMarkers: [
      { name: 'drop_to_seat', normalizedTime: 0.35, kind: 'contact' },
      { name: 'back_contact', normalizedTime: 0.78, kind: 'contact' },
    ],
  },
  {
    id: 'wake_up',
    name: 'Bangun tidur',
    category: 'dasar',
    isP0Legacy: false,
    defaultDurationSec: 2.2,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.2, blendOutSec: 0.2 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'reclined',
    usesDiagnosticAnchor: true,
    note: 'Memakai anchor diagnostik lantai; kontak kasur/furnitur di tahap P2.3.',
    description: 'Bangkit sigap dari posisi rebah ke duduk lalu berdiri dengan tempo wajar.',
    eventMarkers: [
      { name: 'sit_up', normalizedTime: 0.42, kind: 'phase' },
      { name: 'push_stand', normalizedTime: 0.72, kind: 'peak' },
      { name: 'upright', normalizedTime: 0.94, kind: 'phase' },
    ],
  },

  // === 15 INTERAKTIF (new) ===
  {
    id: 'wave',
    name: 'Melambaikan tangan',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 1.8,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: RIGHT_ARM_GESTURE_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.16, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    requiresTarget: false,
    description: 'Angkat lengan, ayunan tangan ramah dengan pergelangan aktif, lalu recovery.',
    eventMarkers: [
      { name: 'arm_raised', normalizedTime: 0.22, kind: 'phase' },
      { name: 'wave_peak_1', normalizedTime: 0.4, kind: 'peak' },
      { name: 'wave_peak_2', normalizedTime: 0.62, kind: 'peak' },
    ],
  },
  {
    id: 'point',
    name: 'Menunjuk',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 1.6,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: RIGHT_ARM_GESTURE_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.15, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    requiresTarget: true,
    description: 'Mengarahkan lengan, siku, dan pergelangan tegas menuju target/arah pandang.',
    eventMarkers: [
      { name: 'anticipation', normalizedTime: 0.14, kind: 'phase' },
      { name: 'point_lock', normalizedTime: 0.34, kind: 'peak' },
      { name: 'release', normalizedTime: 0.8, kind: 'phase' },
    ],
  },
  {
    id: 'nod',
    name: 'Mengangguk',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 1.15,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'head_only',
    jointMask: HEAD_ONLY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.12, blendOutSec: 0.14 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Pitch kepala mengangguk dua siklus natural tanpa mengganggu gerak kaki/tangan.',
    eventMarkers: [
      { name: 'nod_down_1', normalizedTime: 0.28, kind: 'peak' },
      { name: 'nod_down_2', normalizedTime: 0.66, kind: 'peak' },
    ],
  },
  {
    id: 'shake_head',
    name: 'Menggeleng',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 1.25,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'head_only',
    jointMask: HEAD_ONLY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.12, blendOutSec: 0.14 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Yaw kepala menggeleng ritmis natural lalu kembali ke tengah.',
    eventMarkers: [
      { name: 'shake_1', normalizedTime: 0.24, kind: 'peak' },
      { name: 'shake_2', normalizedTime: 0.5, kind: 'peak' },
      { name: 'shake_3', normalizedTime: 0.74, kind: 'peak' },
    ],
  },
  {
    id: 'talk',
    name: 'Berbicara',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 2.4,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: UPPER_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.16, blendOutSec: 0.16 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    note: 'Gesture tangan dan torso percakapan; bukan lip-sync audio final.',
    description: 'Gesture tangan dan torso percakapan asimetris; bukan lip-sync final.',
    eventMarkers: [
      { name: 'beat_1', normalizedTime: 0.22, kind: 'peak' },
      { name: 'beat_2', normalizedTime: 0.58, kind: 'peak' },
      { name: 'beat_3', normalizedTime: 0.84, kind: 'peak' },
    ],
  },
  {
    id: 'shrug',
    name: 'Mengangkat bahu',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 1.45,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: UPPER_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.14, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Angkat bahu dan lengan terbuka dengan pergelangan menghadap keluar lalu turun.',
    eventMarkers: [
      { name: 'shrug_peak', normalizedTime: 0.38, kind: 'peak' },
      { name: 'drop', normalizedTime: 0.78, kind: 'phase' },
    ],
  },
  {
    id: 'cross_arms',
    name: 'Melipat tangan',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 2.0,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: UPPER_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.18, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Menyilangkan kedua lengan di depan dada dengan pose tahan stabil.',
    eventMarkers: [{ name: 'arms_locked', normalizedTime: 0.32, kind: 'contact' }],
  },
  {
    id: 'hold_phone',
    name: 'Memegang HP',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 2.4,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: UPPER_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.18, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    requiresTarget: true,
    note: 'Pose genggam & arah pandang; attachment properti HP & IK penuh di P2.3.',
    description: 'Pose menggenggam ponsel di depan dada dengan arah pandang menunduk terarah.',
    eventMarkers: [{ name: 'phone_raised', normalizedTime: 0.2, kind: 'contact' }],
  },
  {
    id: 'type_phone',
    name: 'Mengetik HP',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 1.8,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: UPPER_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.16, blendOutSec: 0.16 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    requiresTarget: true,
    note: 'Menggerakkan sendi tangan/pergelangan R15 yang didukung rig; properti HP di P2.3.',
    description: 'Kedua tangan mengetuk ritmis pada level ponsel (sendi tangan R15) sambil menunduk.',
    eventMarkers: [
      { name: 'tap_1', normalizedTime: 0.2, kind: 'contact' },
      { name: 'tap_2', normalizedTime: 0.5, kind: 'contact' },
      { name: 'tap_3', normalizedTime: 0.8, kind: 'contact' },
    ],
  },
  {
    id: 'reach',
    name: 'Meraih',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 1.6,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: UPPER_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.15, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    requiresTarget: true,
    note: 'Pose & marker kontak anchor; collider/IK objek nyata di P2.3.',
    description: 'Antisipasi singkat, condong torso, dan menjulurkan lengan menuju anchor target.',
    eventMarkers: [
      { name: 'anticipation', normalizedTime: 0.16, kind: 'phase' },
      { name: 'reach_contact', normalizedTime: 0.48, kind: 'contact' },
      { name: 'recover', normalizedTime: 0.84, kind: 'phase' },
    ],
  },
  {
    id: 'carry',
    name: 'Membawa',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 2.2,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: UPPER_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.18, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    requiresTarget: true,
    note: 'Pose pegangan stabil; attachment objek fisik nyata di P2.3.',
    description: 'Kedua tangan menopang beban stabil di depan tubuh dengan imbang torso ringan.',
    eventMarkers: [{ name: 'grip_steady', normalizedTime: 0.15, kind: 'contact' }],
  },
  {
    id: 'eat',
    name: 'Makan',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 1.85,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: RIGHT_ARM_GESTURE_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.16, blendOutSec: 0.16 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    requiresTarget: true,
    description: 'Tangan membawa makanan ke mulut dengan gerak kepala halus lalu turun kembali.',
    eventMarkers: [
      { name: 'scoop', normalizedTime: 0.18, kind: 'phase' },
      { name: 'mouth_contact', normalizedTime: 0.46, kind: 'contact' },
      { name: 'lower_hand', normalizedTime: 0.78, kind: 'phase' },
    ],
  },
  {
    id: 'drink',
    name: 'Minum',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 2.0,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: RIGHT_ARM_GESTURE_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.16, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    requiresTarget: true,
    description: 'Mengangkat tangan ke mulut, memiringkan pergelangan dan kepala, lalu menurunkan.',
    eventMarkers: [
      { name: 'cup_contact', normalizedTime: 0.34, kind: 'contact' },
      { name: 'sip_peak', normalizedTime: 0.56, kind: 'peak' },
      { name: 'cup_lowered', normalizedTime: 0.88, kind: 'phase' },
    ],
  },
  {
    id: 'knock',
    name: 'Mengetuk pintu',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 1.65,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: RIGHT_ARM_GESTURE_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.14, blendOutSec: 0.16 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    requiresTarget: true,
    description: 'Tiga ketukan pintu ritmis tegas lengkap dengan event marker kontak.',
    eventMarkers: [
      { name: 'knock_1', normalizedTime: 0.3, kind: 'contact' },
      { name: 'knock_2', normalizedTime: 0.5, kind: 'contact' },
      { name: 'knock_3', normalizedTime: 0.7, kind: 'contact' },
    ],
  },
  {
    id: 'clap',
    name: 'Bertepuk tangan',
    category: 'interaktif',
    isP0Legacy: false,
    defaultDurationSec: 1.6,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: UPPER_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.14, blendOutSec: 0.16 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Kedua tangan bertemu di tengah dada secara ritmis dengan pantulan torso ringan.',
    eventMarkers: [
      { name: 'clap_1', normalizedTime: 0.18, kind: 'contact' },
      { name: 'clap_2', normalizedTime: 0.43, kind: 'contact' },
      { name: 'clap_3', normalizedTime: 0.68, kind: 'contact' },
      { name: 'clap_4', normalizedTime: 0.93, kind: 'contact' },
    ],
  },

  // === 12 EMOSIONAL (new — supporting the 21 P0 facial expressions, zero floating symbols) ===
  {
    id: 'cry',
    name: 'Menangis',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 2.2,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.2, blendOutSec: 0.2 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Kepala menunduk, tangan dekat wajah, bahu turun dan bergetar isak ritmis.',
    eventMarkers: [
      { name: 'sob_1', normalizedTime: 0.3, kind: 'peak' },
      { name: 'sob_2', normalizedTime: 0.72, kind: 'peak' },
    ],
  },
  {
    id: 'laugh',
    name: 'Tertawa',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 1.9,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.16, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Torso dan bahu bereaksi ritmis, kepala sedikit mendongak; padukan ekspresi tertawa.',
    eventMarkers: [
      { name: 'laugh_1', normalizedTime: 0.24, kind: 'peak' },
      { name: 'laugh_2', normalizedTime: 0.56, kind: 'peak' },
      { name: 'laugh_3', normalizedTime: 0.84, kind: 'peak' },
    ],
  },
  {
    id: 'angry',
    name: 'Marah',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 1.8,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.14, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Postur tegang kuda-kuda kokoh dengan condong depan dan gesture tangan tegas.',
    eventMarkers: [
      { name: 'emphasis_1', normalizedTime: 0.36, kind: 'peak' },
      { name: 'emphasis_2', normalizedTime: 0.74, kind: 'peak' },
    ],
  },
  {
    id: 'surprised',
    name: 'Terkejut',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 1.15,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.1, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Antisipasi singkat, sentakan mundur cepat, kedua tangan terangkat, lalu recovery.',
    eventMarkers: [
      { name: 'jolt_peak', normalizedTime: 0.22, kind: 'peak' },
      { name: 'recover', normalizedTime: 0.76, kind: 'phase' },
    ],
  },
  {
    id: 'afraid',
    name: 'Ketakutan',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 1.85,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.14, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    oneShotRootZCm: -24,
    groundingMode: 'grounded',
    description: 'Langkah mundur kecil dengan lutut merendah dan kedua tangan melindungi dada.',
    eventMarkers: [
      { name: 'step_back_contact', normalizedTime: 0.28, kind: 'contact' },
      { name: 'guard_hold', normalizedTime: 0.6, kind: 'phase' },
    ],
  },
  {
    id: 'shy',
    name: 'Malu',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 2.2,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.18, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Tatapan turun menyamping, lengan rapat tertahan di depan, dan ayunan halus.',
    eventMarkers: [{ name: 'sway_peak', normalizedTime: 0.5, kind: 'phase' }],
  },
  {
    id: 'panic',
    name: 'Panik',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 1.5,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.12, blendOutSec: 0.16 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Gerak cepat terarah: memindai kiri-kanan dengan tangan siaga tinggi dan ritme sigap.',
    eventMarkers: [
      { name: 'scan_left', normalizedTime: 0.22, kind: 'peak' },
      { name: 'scan_right', normalizedTime: 0.56, kind: 'peak' },
      { name: 'scan_center', normalizedTime: 0.86, kind: 'phase' },
    ],
  },
  {
    id: 'sad',
    name: 'Sedih',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 2.6,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.2, blendOutSec: 0.22 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Postur turun lesu, kepala menunduk, lengan menggantung lunglai, napas berat.',
    eventMarkers: [{ name: 'sigh_low', normalizedTime: 0.55, kind: 'phase' }],
  },
  {
    id: 'confused',
    name: 'Bingung',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 2.0,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'upper_body',
    jointMask: UPPER_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.16, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Kepala miring penuh tanya dengan satu tangan dekat dagu dan tangan lain terbuka.',
    eventMarkers: [
      { name: 'tilt_peak', normalizedTime: 0.36, kind: 'peak' },
      { name: 'hold_query', normalizedTime: 0.68, kind: 'phase' },
    ],
  },
  {
    id: 'happy',
    name: 'Senang',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 1.7,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.15, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Postur terbuka cerah dengan pegas lutut ringan dan gesture antusias.',
    eventMarkers: [
      { name: 'cheer_1', normalizedTime: 0.28, kind: 'peak' },
      { name: 'cheer_2', normalizedTime: 0.72, kind: 'peak' },
    ],
  },
  {
    id: 'relieved',
    name: 'Lega',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 2.1,
    defaultLoop: false,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.18, blendOutSec: 0.2 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Tarik napas singkat lalu embusan panjang yang menurunkan bahu secara rileks.',
    eventMarkers: [
      { name: 'inhale_peak', normalizedTime: 0.24, kind: 'peak' },
      { name: 'exhale_settle', normalizedTime: 0.68, kind: 'phase' },
    ],
  },
  {
    id: 'suspicious',
    name: 'Curiga',
    category: 'emosional',
    isP0Legacy: false,
    defaultDurationSec: 2.4,
    defaultLoop: true,
    defaultRootMode: 'in_place',
    defaultLayer: 'base',
    jointMask: FULL_BODY_MASK,
    defaultParams: { ...DEFAULT_PARAMS, blendInSec: 0.18, blendOutSec: 0.18 },
    rootSpeedCmPerSec: 0,
    groundingMode: 'grounded',
    description: 'Tubuh menyerong waspada, dagu sedikit turun, dan tatapan menyamping tajam.',
    eventMarkers: [{ name: 'glance_hold', normalizedTime: 0.45, kind: 'phase' }],
  },
];

export const MOTION_LIBRARY_BY_ID: ReadonlyMap<MotionId, MotionCatalogItem> = new Map(
  MOTION_LIBRARY.map((item) => [item.id, item])
);

export const MOTION_CATEGORY_META: Record<MotionCategory, { label: string; expectedCount: number }> = {
  dasar: { label: 'Dasar', expectedCount: 13 },
  interaktif: { label: 'Interaktif', expectedCount: 15 },
  emosional: { label: 'Emosional', expectedCount: 12 },
};

const LEGACY_ALIASES: Record<string, MotionId> = {
  turn_head: 'look_turn',
};

export function isValidMotionId(raw: unknown): raw is MotionId {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return MOTION_LIBRARY_BY_ID.has(trimmed as MotionId);
}

/**
 * Resolves a motion ID strictly against the 40-motion catalog.
 * Accepts legacy P0 key 'turn_head' only when allowLegacyAlias is true.
 * Returns null for invalid IDs so validators can report them honestly.
 */
export function resolveMotionId(raw: unknown, allowLegacyAlias = false): MotionId | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim();
  if (!key) return null;
  if (MOTION_LIBRARY_BY_ID.has(key as MotionId)) return key as MotionId;
  if (allowLegacyAlias && key in LEGACY_ALIASES) return LEGACY_ALIASES[key];
  return null;
}

export function getMotionDefinition(id: MotionId): MotionCatalogItem {
  return MOTION_LIBRARY_BY_ID.get(id)!;
}

// ---------- Deterministic Easing & Phase Helpers ----------
function clamp01(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInCubic(t: number): number {
  const c = clamp01(t);
  return c * c * c;
}

function easeOutBack(t: number, overshoot = 1.15): number {
  const c = clamp01(t);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + overshoot * Math.pow(c - 1, 2);
}

/** Normalized window ramp inside [t0, t1] */
function seg(u: number, t0: number, t1: number): number {
  if (t1 <= t0) return u >= t1 ? 1 : 0;
  return clamp01((u - t0) / (t1 - t0));
}

/** Smooth bell pulse peaking at 1 in the center of [t0, t1] */
function pulse(u: number, t0: number, t1: number): number {
  const s = seg(u, t0, t1);
  if (s <= 0 || s >= 1) return 0;
  return Math.sin(s * Math.PI);
}

/** Raises from 0->1 over [in0, in1], holds 1 until out0, drops 1->0 over [out0, out1] */
function envelope(u: number, in0: number, in1: number, out0: number, out1: number): number {
  if (u <= in0 || u >= out1) return 0;
  if (u < in1) return easeInOutCubic(seg(u, in0, in1));
  if (u <= out0) return 1;
  return 1 - easeInOutCubic(seg(u, out0, out1));
}

function mirrorPoseArms(p: PoseParams): PoseParams {
  return {
    ...p,
    ty: p.ty !== undefined ? -p.ty : undefined,
    tz: p.tz !== undefined ? -p.tz : undefined,
    hy: p.hy !== undefined ? -p.hy : undefined,
    hz: p.hz !== undefined ? -p.hz : undefined,
    aLx: p.aRx,
    aLy: p.aRy !== undefined ? -p.aRy : undefined,
    aLz: p.aRz,
    eLx: p.eRx,
    eLy: p.eRy !== undefined ? -p.eRy : undefined,
    eLz: p.eRz,
    hLx: p.hRx,
    hLy: p.hRy !== undefined ? -p.hRy : undefined,
    hLz: p.hRz,
    aRx: p.aLx,
    aRy: p.aLy !== undefined ? -p.aLy : undefined,
    aRz: p.aLz,
    eRx: p.eLx,
    eRy: p.eLy !== undefined ? -p.eLy : undefined,
    eRz: p.eLz,
    hRx: p.hLx,
    hRy: p.hLy !== undefined ? -p.hLy : undefined,
    hRz: p.hLz,
  };
}

/**
 * Evaluates a single raw (unblended, intensity=1) R15 PoseParams for any of the 40 motions.
 * - The 5 P0 motions (idle, look_turn, walk, run, jump) call evaluateP0MotionPose directly.
 * - The 35 new motions execute deterministic, phase-structured procedural kinematics.
 */
export function evaluateRawMotionPose(id: MotionId, ctx: MotionEvalContext): PoseParams {
  const def = MOTION_LIBRARY_BY_ID.get(id);
  if (!def) return {};

  // 5 P0 motions: reuse original lumi.ts implementation directly via adapter
  if (def.isP0Legacy && def.p0SourceMode) {
    return evaluateP0MotionPose(def.p0SourceMode, Math.max(0, ctx.cycleTimeSec));
  }

  const u = clamp01(ctx.u);
  const t = Math.max(0, ctx.cycleTimeSec);
  const aimYaw = clamp(ctx.targetYawRad ?? 0, -0.85, 0.85);
  const aimPitch = clamp(ctx.targetPitchRad ?? 0, -0.5, 0.45);
  const useLeft = ctx.hand === 'left';

  switch (id) {
    // ---------- 8 NEW DASAR ----------
    case 'walk_slow': {
      const w = (t / def.defaultDurationSec) * Math.PI * 2;
      const s = Math.sin(w);
      const c = Math.cos(w);
      return {
        x: Math.sin(w) * 0.045,
        y: -0.025 + Math.abs(c) * 0.022,
        hipsRz: -s * 0.025,
        tx: 0.03,
        ty: s * 0.035,
        tz: s * 0.02,
        hy: -s * 0.025,
        hx: 0.04 + Math.sin(w * 2) * 0.015,
        aLx: s * 0.16,
        aRx: -s * 0.16,
        aLz: 0.06,
        aRz: 0.06,
        eLx: -0.1 - Math.max(0, -s) * 0.06,
        eRx: -0.1 - Math.max(0, s) * 0.06,
        lL: -s * 0.24,
        lR: s * 0.24,
        kL: 0.08 + Math.max(0, s) * 0.26,
        kR: 0.08 + Math.max(0, -s) * 0.26,
        fLx: Math.max(0, -s) * 0.1 - Math.max(0, s) * 0.08,
        fRx: Math.max(0, s) * 0.1 - Math.max(0, -s) * 0.08,
        skirtSway: s * 0.02,
      };
    }

    case 'sprint': {
      // Acceleration/peak/deceleration drive envelope within cue duration
      const cueDur = Math.max(0.5, ctx.cueDurationSec);
      const cueU = clamp01(ctx.localTimeSec / cueDur);
      const accel = smooth01(seg(cueU, 0, 0.22));
      const decel = cueDur > 1.2 ? 1 - 0.32 * smooth01(seg(cueU, 0.84, 1.0)) : 1;
      const drive = lerp(0.68, 1.0, accel) * decel;
      const w = t * 13.8;
      const s = Math.sin(w);
      const c = Math.cos(w);
      return {
        y: Math.abs(c) * 0.14 * drive - 0.03,
        hipsRy: -s * 0.14 * drive,
        hipsRz: s * 0.04 * drive,
        tx: 0.34 * drive + Math.sin(w * 2) * 0.03,
        ty: s * 0.16 * drive,
        hx: -0.18 * drive,
        aLx: s * 1.05 * drive,
        aRx: -s * 1.05 * drive,
        aLz: 0.14,
        aRz: 0.14,
        eLx: -1.28 + Math.max(0, s) * 0.22,
        eRx: -1.28 + Math.max(0, -s) * 0.22,
        hLx: 0.12,
        hRx: 0.12,
        lL: -s * 0.96 * drive,
        lR: s * 0.96 * drive,
        kL: Math.max(0, s) * 1.28 * drive + Math.max(0, -s) * 0.18,
        kR: Math.max(0, -s) * 1.28 * drive + Math.max(0, s) * 0.18,
        fLx: -Math.max(0, s) * 0.22 + Math.max(0, -s) * 0.28,
        fRx: -Math.max(0, -s) * 0.22 + Math.max(0, s) * 0.28,
        skirtSway: s * 0.08 * drive,
      };
    }

    case 'sit': {
      // Initial -> anticipation bend -> drop to diagnostic seat height -> settle & hold
      const antic = pulse(u, 0, 0.22);
      const down = easeInOutCubic(seg(u, 0.16, 0.66));
      const settle = easeOutCubic(seg(u, 0.62, 0.88));
      const breath = Math.sin(t * 2.1) * 0.008 * settle;
      return {
        y: -0.52 * down - 0.04 * antic + 0.015 * settle + breath,
        z: -0.18 * down + 0.05 * antic,
        tx: 0.22 * antic + 0.28 * pulse(u, 0.25, 0.65) + 0.04 * down,
        hx: -0.06 * antic + 0.02 * down,
        aLx: -0.22 * antic - 0.36 * down,
        aRx: -0.22 * antic - 0.36 * down,
        aLz: 0.1 + 0.04 * antic - 0.05 * settle,
        aRz: 0.1 + 0.04 * antic - 0.05 * settle,
        eLx: -0.25 * antic - 0.68 * down,
        eRx: -0.25 * antic - 0.68 * down,
        hLx: 0.14 * down,
        hRx: 0.14 * down,
        lL: -0.25 * antic - 1.46 * down,
        lR: -0.25 * antic - 1.46 * down,
        lLy: 0.08 * down,
        lRy: 0.08 * down,
        lLz: 0.06 * down,
        lRz: 0.06 * down,
        kL: 0.35 * antic + 1.44 * down,
        kR: 0.35 * antic + 1.44 * down,
        fLx: -0.05 * antic + 0.02 * down,
        fRx: -0.05 * antic + 0.02 * down,
      };
    }

    case 'stand_up': {
      // Seated -> lean torso forward over feet -> drive up -> upright settle
      const lean = easeInOutCubic(seg(u, 0, 0.34)) * (1 - easeInOutCubic(seg(u, 0.42, 0.86)));
      const rise = easeInOutCubic(seg(u, 0.3, 0.86));
      const seat = 1 - rise;
      const pushArms = pulse(u, 0.22, 0.62);
      return {
        y: -0.505 * seat - 0.04 * lean,
        z: -0.18 * seat + 0.08 * lean,
        tx: 0.04 * seat + 0.38 * lean,
        hx: -0.14 * lean,
        aLx: -0.36 * seat + 0.18 * pushArms,
        aRx: -0.36 * seat + 0.18 * pushArms,
        aLz: 0.06 + 0.1 * pushArms,
        aRz: 0.06 + 0.1 * pushArms,
        eLx: -0.68 * seat - 0.24 * pushArms,
        eRx: -0.68 * seat - 0.24 * pushArms,
        lL: -1.46 * seat - 0.1 * lean,
        lR: -1.46 * seat - 0.1 * lean,
        lLz: 0.06 * seat,
        lRz: 0.06 * seat,
        kL: 1.44 * seat + 0.16 * lean,
        kR: 1.44 * seat + 0.16 * lean,
        fLx: -0.18 * lean,
        fRx: -0.18 * lean,
      };
    }

    case 'crouch': {
      const antic = pulse(u, 0, 0.16);
      const low = easeInOutCubic(seg(u, 0.1, 0.48));
      const breath = Math.sin(t * 2.5) * 0.01 * low;
      return {
        y: 0.02 * antic - 0.56 * low + breath,
        z: -0.1 * low,
        tx: -0.04 * antic + 0.34 * low,
        hx: -0.22 * low,
        aLx: -0.44 * low,
        aRx: -0.44 * low,
        aLz: 0.16 * low + 0.06,
        aRz: 0.16 * low + 0.06,
        eLx: -0.62 * low,
        eRx: -0.62 * low,
        lL: -0.98 * low,
        lR: -0.98 * low,
        lLy: 0.16 * low,
        lRy: 0.16 * low,
        lLz: 0.14 * low,
        lRz: 0.14 * low,
        kL: 1.48 * low,
        kR: 1.48 * low,
        fLx: -0.42 * low,
        fRx: -0.42 * low,
      };
    }

    case 'bend': {
      const env = envelope(u, 0.06, 0.42, 0.62, 0.96);
      const antic = pulse(u, 0, 0.12);
      return {
        y: 0.015 * antic - 0.09 * env,
        z: -0.14 * env,
        tx: -0.06 * antic + 0.86 * env,
        hx: -0.26 * env,
        aLx: -0.52 * env,
        aRx: -0.52 * env,
        aLz: 0.08 + 0.04 * env,
        aRz: 0.08 + 0.04 * env,
        eLx: -0.2 * env,
        eRx: -0.2 * env,
        lL: -0.28 * env,
        lR: -0.28 * env,
        kL: 0.36 * env,
        kR: 0.36 * env,
        fLx: -0.08 * env,
        fRx: -0.08 * env,
      };
    }

    case 'lie_down': {
      // Drop to crouch/sit -> recline backward onto floor (hipsRx = -1.46)
      const drop = easeInOutCubic(seg(u, 0.04, 0.4));
      const recline = easeInOutCubic(seg(u, 0.34, 0.82));
      const relax = easeOutCubic(seg(u, 0.76, 0.98));
      const seatOnly = drop * (1 - recline);
      const breath = Math.sin(t * 1.8) * 0.012 * relax;
      return {
        y: -0.54 * seatOnly - 0.86 * recline + breath,
        z: -0.2 * seatOnly - 0.32 * recline,
        hipsRx: -1.46 * recline,
        tx: 0.22 * seatOnly + 0.08 * (1 - relax) * recline,
        hx: 0.18 * recline - 0.08 * relax,
        aLx: -0.28 * seatOnly + 0.12 * recline,
        aRx: -0.28 * seatOnly + 0.12 * recline,
        aLz: 0.08 + 0.22 * recline,
        aRz: 0.08 + 0.22 * recline,
        eLx: -0.55 * seatOnly - 0.16 * recline,
        eRx: -0.55 * seatOnly - 0.16 * recline,
        lL: -1.35 * seatOnly - 0.08 * recline,
        lR: -1.35 * seatOnly - 0.06 * recline,
        lLz: 0.08 * recline,
        lRz: 0.08 * recline,
        kL: 1.32 * seatOnly + 0.14 * recline,
        kR: 1.32 * seatOnly + 0.1 * recline,
        fLx: 0.28 * recline,
        fRx: 0.24 * recline,
      };
    }

    case 'wake_up': {
      // Reclined -> snappy sit-up -> swing legs & push to stand
      const sitUp = easeInOutCubic(seg(u, 0.08, 0.44));
      const stand = easeInOutCubic(seg(u, 0.48, 0.92));
      const reclined = 1 - sitUp;
      const seated = sitUp * (1 - stand);
      const lean = pulse(u, 0.42, 0.78);
      return {
        y: -0.86 * reclined - 0.5 * seated - 0.04 * lean,
        z: -0.32 * reclined - 0.18 * seated + 0.06 * lean,
        hipsRx: -1.46 * reclined,
        tx: 0.08 * reclined + 0.16 * seated + 0.34 * lean,
        hx: 0.22 * reclined + 0.1 * seated - 0.12 * lean,
        aLx: 0.12 * reclined - 0.34 * seated + 0.22 * pulse(u, 0.18, 0.44),
        aRx: 0.12 * reclined - 0.34 * seated + 0.22 * pulse(u, 0.18, 0.44),
        aLz: 0.08 + 0.22 * reclined + 0.1 * seated,
        aRz: 0.08 + 0.22 * reclined + 0.1 * seated,
        eLx: -0.16 * reclined - 0.62 * seated - 0.2 * lean,
        eRx: -0.16 * reclined - 0.62 * seated - 0.2 * lean,
        lL: -0.08 * reclined - 1.42 * seated,
        lR: -0.06 * reclined - 1.42 * seated,
        lLz: 0.08 * (1 - stand),
        lRz: 0.08 * (1 - stand),
        kL: 0.12 * reclined + 1.4 * seated + 0.12 * lean,
        kR: 0.1 * reclined + 1.4 * seated + 0.12 * lean,
      };
    }

    // ---------- 15 INTERAKTIF ----------
    case 'wave': {
      const lift = envelope(u, 0.0, 0.24, 0.78, 1.0);
      const waveOsc = Math.sin((u - 0.2) * Math.PI * 6.0) * envelope(u, 0.18, 0.28, 0.76, 0.88);
      const base: PoseParams = {
        tz: -0.08 * lift,
        ty: 0.1 * lift + aimYaw * 0.25,
        hz: -0.09 * lift + waveOsc * 0.03,
        hy: aimYaw * 0.45,
        aRx: -2.42 * lift,
        aRz: 0.56 * lift,
        eRx: -0.82 * lift,
        eRz: 0.28 * lift + waveOsc * 0.42,
        hRz: waveOsc * 0.28,
        hRx: -0.12 * lift,
        aLx: 0.06 * lift,
        aLz: 0.12 * lift,
      };
      return useLeft ? mirrorPoseArms(base) : base;
    }

    case 'point': {
      const antic = pulse(u, 0, 0.16);
      const ext = envelope(u, 0.1, 0.34, 0.76, 0.98);
      const base: PoseParams = {
        ty: 0.18 * ext + aimYaw * 0.38,
        tx: 0.06 * ext,
        hy: aimYaw * 0.62 - 0.04 * ext,
        hx: aimPitch * 0.55,
        aRx: 0.22 * antic + (-1.52 + aimPitch * 0.8) * ext,
        aRy: aimYaw * 0.7 * ext,
        aRz: 0.14 * ext,
        eRx: -0.58 * antic - 0.08 * ext,
        hRx: 0.2 * ext,
        aLx: 0.08 * ext,
        eLx: -0.22 * ext,
      };
      return useLeft ? mirrorPoseArms(base) : base;
    }

    case 'nod': {
      const n1 = pulse(u, 0.08, 0.44);
      const n2 = pulse(u, 0.46, 0.84) * 0.82;
      const p = n1 + n2;
      const antic = pulse(u, 0, 0.1) * 0.06;
      return {
        hx: -antic + 0.34 * p,
        tx: 0.055 * p,
        y: -0.008 * p,
      };
    }

    case 'shake_head': {
      const env = envelope(u, 0.02, 0.14, 0.78, 0.98);
      const s = Math.sin(u * Math.PI * 3.8);
      return {
        hy: s * 0.44 * env,
        hz: -s * 0.05 * env,
        ty: s * 0.04 * env,
      };
    }

    case 'talk': {
      const w = (t / def.defaultDurationSec) * Math.PI * 2;
      const b1 = Math.sin(w * 2.0);
      const b2 = Math.sin(w * 3.0 + 1.15);
      const hold = 0.82 + 0.18 * Math.sin(w);
      return {
        tx: 0.04 + Math.max(0, b1) * 0.04,
        ty: Math.sin(w) * 0.09,
        tz: Math.sin(w * 2) * 0.025,
        hx: 0.03 + b2 * 0.06,
        hy: Math.sin(w + 0.4) * 0.12,
        hz: b1 * 0.05,
        aLx: (-0.52 + b1 * 0.22) * hold,
        aLz: 0.18 + Math.max(0, b1) * 0.16,
        eLx: -1.18 + b1 * 0.28,
        eLy: -0.25 + b1 * 0.18,
        hRx: -0.18 + b2 * 0.24,
        hLx: -0.18 + b1 * 0.24,
        hLz: 0.18 + Math.max(0, b1) * 0.16,
        aRx: (-0.56 - b2 * 0.24) * hold,
        aRz: 0.18 + Math.max(0, -b2) * 0.18,
        eRx: -1.22 - b2 * 0.26,
        eRy: 0.25 - b2 * 0.18,
        hRz: 0.18 + Math.max(0, -b2) * 0.18,
      };
    }

    case 'shrug': {
      const antic = pulse(u, 0, 0.14);
      const peak = envelope(u, 0.1, 0.36, 0.64, 0.96);
      const bounce = easeOutBack(seg(u, 0.1, 0.36), 0.7) * (1 - easeInOutCubic(seg(u, 0.64, 0.96)));
      const lift = Math.max(peak, bounce);
      return {
        y: -0.02 * antic + 0.03 * lift,
        tx: 0.04 * antic - 0.04 * lift,
        hz: 0.2 * lift,
        hx: -0.06 * lift,
        aLx: -0.34 * lift,
        aRx: -0.34 * lift,
        aLz: 0.56 * lift,
        aRz: 0.56 * lift,
        eLx: -1.15 * lift,
        eRx: -1.15 * lift,
        eLy: 0.42 * lift,
        eRy: -0.42 * lift,
        hLx: -0.32 * lift,
        hRx: -0.32 * lift,
        hLz: 0.38 * lift,
        hRz: 0.38 * lift,
      };
    }

    case 'cross_arms': {
      const fold = easeInOutCubic(seg(u, 0.04, 0.36));
      const breath = Math.sin(t * 2.1) * 0.015 * fold;
      return {
        tx: -0.05 * fold + breath,
        hx: -0.04 * fold,
        hy: -0.06 * fold,
        aLx: -0.88 * fold,
        aRx: -0.78 * fold,
        aLz: -0.44 * fold,
        aRz: -0.46 * fold,
        eLx: -1.42 * fold,
        eRx: -1.32 * fold,
        eLy: -0.74 * fold,
        eRy: 0.74 * fold,
        hLx: 0.12 * fold,
        hRx: 0.12 * fold,
      };
    }

    case 'hold_phone': {
      const drift = Math.sin(t * 2.3) * 0.025;
      const base: PoseParams = {
        tx: 0.06,
        hx: 0.34 + drift * 0.4,
        hy: -0.1,
        aRx: -0.74 + drift,
        aRz: -0.26,
        eRx: -1.56 - drift * 0.5,
        eRy: 0.38,
        hRx: -0.28,
        hRy: 0.25,
        aLx: -0.18,
        aLz: 0.08,
        eLx: -0.42,
      };
      return useLeft ? mirrorPoseArms(base) : base;
    }

    case 'type_phone': {
      const tapL = Math.max(0, Math.sin(t * 14.5));
      const tapR = Math.max(0, Math.sin(t * 14.5 + Math.PI * 0.85));
      return {
        tx: 0.09,
        hx: 0.4 + Math.sin(t * 3.1) * 0.02,
        aLx: -0.68,
        aRx: -0.68,
        aLz: -0.34,
        aRz: -0.34,
        eLx: -1.48,
        eRx: -1.48,
        eLy: -0.46,
        eRy: 0.46,
        hLx: -0.22 + tapL * 0.18,
        hRx: -0.22 + tapR * 0.18,
        hLy: -0.24 - tapL * 0.1,
        hRy: 0.24 + tapR * 0.1,
      };
    }

    case 'reach': {
      const antic = pulse(u, 0, 0.18);
      const ext = envelope(u, 0.12, 0.46, 0.66, 0.96);
      const base: PoseParams = {
        z: -0.05 * antic + 0.12 * ext,
        tx: -0.06 * antic + 0.24 * ext,
        ty: -0.1 * antic + (0.22 + aimYaw * 0.35) * ext,
        hy: aimYaw * 0.55,
        hx: aimPitch * 0.5,
        aRx: 0.28 * antic + (-1.62 + aimPitch * 0.75) * ext,
        aRy: aimYaw * 0.65 * ext,
        aRz: 0.12 * ext,
        eRx: -0.65 * antic - 0.12 * ext,
        hRx: 0.18 * ext,
        aLx: 0.18 * ext,
        eLx: -0.28 * ext,
      };
      return useLeft ? mirrorPoseArms(base) : base;
    }

    case 'carry': {
      const breath = Math.sin(t * 2.4) * 0.02;
      return {
        tx: -0.07 + breath * 0.4,
        hx: 0.06,
        aLx: -0.64 + breath,
        aRx: -0.64 + breath,
        aLz: -0.18,
        aRz: -0.18,
        eLx: -1.36,
        eRx: -1.36,
        eLy: -0.32,
        eRy: 0.32,
        hLx: -0.22,
        hRx: -0.22,
        hLy: -0.2,
        hRy: 0.2,
      };
    }

    case 'eat': {
      const raise = envelope(u, 0.12, 0.42, 0.54, 0.82);
      const chew = Math.sin(u * Math.PI * 10) * envelope(u, 0.56, 0.62, 0.9, 0.98) * 0.04;
      const scoop = pulse(u, 0.04, 0.22);
      const base: PoseParams = {
        tx: 0.05 * raise + 0.03 * scoop,
        hx: 0.16 * raise + chew,
        aRx: -0.45 * scoop - 1.05 * raise,
        aRz: -0.16 * raise,
        eRx: -0.95 * scoop - 1.72 * raise,
        eRy: 0.42 * raise,
        hRx: 0.24 * scoop - 0.32 * raise,
        aLx: -0.42,
        aLz: -0.12,
        eLx: -1.18,
      };
      return useLeft ? mirrorPoseArms(base) : base;
    }

    case 'drink': {
      const raise = envelope(u, 0.06, 0.34, 0.72, 0.96);
      const sip = envelope(u, 0.32, 0.48, 0.66, 0.78);
      const base: PoseParams = {
        tx: -0.05 * sip,
        hx: -0.22 * sip + 0.04 * (raise - sip),
        aRx: -1.12 * raise - 0.18 * sip,
        aRz: -0.18 * raise,
        eRx: -1.78 * raise,
        eRy: 0.36 * raise,
        hRx: -0.62 * sip - 0.18 * raise,
        aLx: -0.12 * raise,
        eLx: -0.24 * raise,
      };
      return useLeft ? mirrorPoseArms(base) : base;
    }

    case 'knock': {
      const lift = envelope(u, 0.0, 0.22, 0.78, 0.98);
      // 3 crisp knock taps at 0.30, 0.50, 0.70
      const k1 = pulse(u, 0.24, 0.36);
      const k2 = pulse(u, 0.44, 0.56);
      const k3 = pulse(u, 0.64, 0.76);
      const strike = k1 + k2 + k3;
      const base: PoseParams = {
        tx: 0.08 * lift + 0.03 * strike,
        ty: 0.08 * lift,
        aRx: -1.32 * lift - 0.2 * strike,
        aRz: 0.14 * lift,
        eRx: -1.48 * lift + 0.38 * strike,
        hRx: 0.22 * strike,
        aLx: 0.05 * lift,
        eLx: -0.18 * lift,
      };
      return useLeft ? mirrorPoseArms(base) : base;
    }

    case 'clap': {
      const c1 = Math.pow(pulse(u, 0.06, 0.3), 0.75);
      const c2 = Math.pow(pulse(u, 0.31, 0.55), 0.75);
      const c3 = Math.pow(pulse(u, 0.56, 0.8), 0.75);
      const c4 = Math.pow(pulse(u, 0.81, 1.0), 0.75);
      const hit = clamp01(c1 + c2 + c3 + c4);
      const open = 1 - hit;
      return {
        tx: 0.05 + hit * 0.025,
        y: -hit * 0.012,
        hx: -0.02 + hit * 0.03,
        aLx: -0.82,
        aRx: -0.82,
        aLz: -0.46 * hit + 0.18 * open,
        aRz: -0.46 * hit + 0.18 * open,
        eLx: -1.24,
        eRx: -1.24,
        eLy: -0.62 * hit - 0.12 * open,
        eRy: 0.62 * hit + 0.12 * open,
        hLy: -0.25 * hit,
        hRy: 0.25 * hit,
      };
    }

    // ---------- 12 EMOSIONAL ----------
    case 'cry': {
      const sob = Math.pow(Math.max(0, Math.sin(t * 7.4)), 2);
      const shiver = Math.sin(t * 16.0) * 0.012;
      return {
        y: -0.08 - sob * 0.035,
        tx: 0.26 + sob * 0.08,
        tz: shiver,
        hx: 0.44 + sob * 0.06,
        hz: Math.sin(t * 2.2) * 0.08,
        aLx: -1.22 + sob * 0.1,
        aRx: -1.18 + sob * 0.1,
        aLz: -0.28,
        aRz: -0.28,
        eLx: -1.82,
        eRx: -1.78,
        eLy: -0.48,
        eRy: 0.48,
        hLx: 0.24,
        hRx: 0.24,
        lL: -0.1,
        lR: -0.1,
        kL: 0.18,
        kR: 0.18,
      };
    }

    case 'laugh': {
      const ha = Math.sin(t * 11.5);
      const rock = Math.sin(t * 4.2);
      return {
        y: -0.02 + Math.abs(ha) * 0.028,
        tx: -0.14 + rock * 0.12 + ha * 0.04,
        hx: -0.24 + ha * 0.06,
        hz: rock * 0.06,
        aLx: -0.48 + ha * 0.14,
        aRx: -0.78 - ha * 0.12,
        aLz: 0.22 + Math.max(0, ha) * 0.1,
        aRz: -0.16,
        eLx: -1.12,
        eRx: -1.48,
        eRy: 0.48,
        lL: -0.06,
        lR: -0.06,
        lLz: 0.08,
        lRz: 0.08,
        kL: 0.12,
        kR: 0.12,
      };
    }

    case 'angry': {
      const breath = Math.sin(t * 6.2);
      const chop = Math.pow(Math.max(0, Math.sin(t * 4.6)), 3);
      return {
        y: -0.06 - chop * 0.025,
        tx: 0.18 + breath * 0.025,
        hx: 0.08 - chop * 0.04,
        aLx: -0.12 + breath * 0.06,
        aRx: -0.72 + chop * 0.44,
        aLz: 0.26,
        aRz: 0.24,
        eLx: -0.82,
        eRx: -1.32 + chop * 0.28,
        hLx: 0.2,
        hRx: 0.25,
        lL: -0.12,
        lR: -0.12,
        lLz: 0.15,
        lRz: 0.15,
        kL: 0.22,
        kR: 0.22,
      };
    }

    case 'surprised': {
      const antic = pulse(u, 0, 0.08);
      const jolt = easeOutBack(seg(u, 0.05, 0.24), 0.9) * (1 - easeInOutCubic(seg(u, 0.42, 0.96)));
      return {
        y: -0.04 * antic + 0.07 * jolt,
        z: 0.03 * antic - 0.16 * jolt,
        tx: 0.06 * antic - 0.2 * jolt,
        hx: -0.14 * jolt,
        aLx: -1.08 * jolt,
        aRx: -1.08 * jolt,
        aLz: 0.54 * jolt + 0.06,
        aRz: 0.54 * jolt + 0.06,
        eLx: -1.24 * jolt,
        eRx: -1.24 * jolt,
        hLx: -0.35 * jolt,
        hRx: -0.35 * jolt,
        lL: 0.08 * jolt,
        lR: -0.16 * jolt,
        kL: 0.18 * antic + 0.14 * jolt,
        kR: 0.18 * antic + 0.24 * jolt,
      };
    }

    case 'afraid': {
      const step = easeOutCubic(seg(u, 0, 0.3));
      const shiver = Math.sin(t * 21.0) * 0.016;
      return {
        y: -0.12 * step - Math.abs(shiver) * 0.4,
        z: -0.18 * step,
        tx: 0.2 * step,
        tz: shiver,
        hx: -0.06 * step,
        hy: Math.sin(t * 3.8) * 0.1,
        aLx: -1.16 * step + shiver,
        aRx: -1.16 * step - shiver,
        aLz: -0.18 * step + 0.08,
        aRz: -0.18 * step + 0.08,
        eLx: -1.62 * step,
        eRx: -1.62 * step,
        eLy: -0.38 * step,
        eRy: 0.38 * step,
        hLx: -0.42 * step,
        hRx: -0.42 * step,
        lL: -0.22 * step,
        lR: 0.18 * step,
        lLy: -0.1 * step,
        lRy: -0.1 * step,
        kL: 0.34 * step,
        kR: 0.28 * step,
      };
    }

    case 'shy': {
      const sway = Math.sin(t * 2.4);
      const fidget = Math.sin(t * 6.5) * 0.08;
      return {
        x: sway * 0.03,
        y: -0.03,
        hipsRy: sway * 0.08,
        tx: 0.08,
        ty: sway * 0.06,
        tz: -sway * 0.04,
        hx: 0.3,
        hy: 0.22 + sway * 0.06,
        hz: -0.16,
        aLx: -0.52,
        aRx: -0.52,
        aLz: -0.34,
        aRz: -0.34,
        eLx: -1.08,
        eRx: -1.08,
        eLy: -0.44,
        eRy: 0.44,
        hLx: fidget,
        hRx: -fidget,
        lLy: -0.14,
        lRy: -0.14,
        kL: 0.08,
        kR: 0.08,
        skirtSway: sway * 0.04,
      };
    }

    case 'panic': {
      // Directed rapid scan: left -> right -> center, structured urgent arcs (not random)
      const scan = Math.sin(t * 8.4) * 0.56;
      const bounce = Math.abs(Math.sin(t * 10.5)) * 0.045;
      const shift = Math.sin(t * 5.25);
      return {
        x: shift * 0.06,
        y: -0.04 + bounce,
        tx: 0.12 + Math.sin(t * 10.5) * 0.04,
        ty: scan * 0.26,
        hy: scan,
        hx: -0.08 + Math.sin(t * 10.5) * 0.05,
        aLx: -1.48 + shift * 0.18,
        aRx: -1.48 - shift * 0.18,
        aLz: 0.38,
        aRz: 0.38,
        eLx: -1.78,
        eRx: -1.78,
        eLy: -0.34,
        eRy: 0.34,
        hLx: -0.25,
        hRx: -0.25,
        lL: -0.14 - shift * 0.1,
        lR: -0.14 + shift * 0.1,
        lLz: 0.1,
        lRz: 0.1,
        kL: 0.22 + Math.max(0, -shift) * 0.12,
        kR: 0.22 + Math.max(0, shift) * 0.12,
      };
    }

    case 'sad': {
      const sigh = Math.sin(t * 1.65);
      return {
        y: -0.06 + sigh * 0.014,
        tx: 0.22 - sigh * 0.03,
        hx: 0.36 - sigh * 0.025,
        hz: 0.06,
        aLx: 0.08 - sigh * 0.02,
        aRx: 0.08 - sigh * 0.02,
        aLz: 0.02,
        aRz: 0.02,
        eLx: -0.14,
        eRx: -0.14,
        lL: -0.06,
        lR: -0.06,
        kL: 0.12,
        kR: 0.12,
      };
    }

    case 'confused': {
      const env = envelope(u, 0.04, 0.32, 0.78, 0.98);
      const tilt = easeOutBack(seg(u, 0.04, 0.34), 0.75) * (1 - easeInOutCubic(seg(u, 0.78, 0.98)));
      const base: PoseParams = {
        tx: -0.03 * env,
        hz: 0.32 * tilt,
        hx: -0.06 * env,
        hy: -0.12 * env,
        // Right hand to chin/side of head
        aRx: -1.16 * env,
        aRz: -0.12 * env,
        eRx: -1.78 * env,
        eRy: 0.44 * env,
        hRx: 0.18 * env,
        // Left hand open questioning
        aLx: -0.44 * env,
        aLz: 0.36 * env,
        eLx: -1.04 * env,
        eLy: 0.26 * env,
        hLx: -0.28 * env,
        hLz: 0.32 * env,
      };
      return useLeft ? mirrorPoseArms(base) : base;
    }

    case 'happy': {
      const bob = Math.abs(Math.sin(t * 5.8));
      const sway = Math.sin(t * 2.9);
      return {
        y: -0.04 + bob * 0.075,
        tx: -0.07 + bob * 0.03,
        tz: sway * 0.05,
        hx: -0.08,
        hz: sway * 0.1,
        aLx: -0.95 - bob * 0.32,
        aRx: -0.95 - bob * 0.32,
        aLz: 0.48 + bob * 0.14,
        aRz: 0.48 + bob * 0.14,
        eLx: -1.18 + bob * 0.22,
        eRx: -1.18 + bob * 0.22,
        lL: -0.08 * (1 - bob),
        lR: -0.08 * (1 - bob),
        lLz: 0.09,
        lRz: 0.09,
        kL: 0.18 * (1 - bob),
        kR: 0.18 * (1 - bob),
        skirtSway: sway * 0.05,
      };
    }

    case 'relieved': {
      const inhale = easeInOutCubic(seg(u, 0.0, 0.26)) * (1 - easeInOutCubic(seg(u, 0.26, 0.46)));
      const exhale = easeInOutCubic(seg(u, 0.3, 0.72));
      const recover = easeInCubic(seg(u, 0.84, 1.0));
      const drop = exhale * (1 - recover * 0.35);
      return {
        y: 0.038 * inhale - 0.045 * drop,
        tx: -0.1 * inhale + 0.09 * drop,
        hx: -0.18 * inhale + 0.16 * drop,
        aLx: -0.16 * inhale + 0.04 * drop,
        aRx: -0.16 * inhale + 0.04 * drop,
        aLz: 0.24 * inhale + 0.12 * drop,
        aRz: 0.24 * inhale + 0.12 * drop,
        eLx: -0.42 * inhale - 0.12 * drop,
        eRx: -0.42 * inhale - 0.12 * drop,
        kL: 0.08 * drop,
        kR: 0.08 * drop,
      };
    }

    case 'suspicious': {
      const scan = Math.sin(t * 1.45) * 0.06;
      return {
        y: -0.03,
        hipsRy: -0.16,
        tx: 0.1,
        ty: -0.28,
        hx: 0.14,
        hy: 0.48 + scan,
        hz: -0.08,
        aLx: -0.62,
        aLz: -0.32,
        eLx: -1.32,
        eLy: -0.58,
        aRx: -1.08,
        aRz: -0.14,
        eRx: -1.72,
        eRy: 0.42,
        hRx: 0.14,
        lL: -0.08,
        lR: 0.08,
        lLz: 0.08,
        lRz: 0.08,
        kL: 0.12,
        kR: 0.1,
      };
    }
    default:
      return {};
  }
}
