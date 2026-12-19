import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, MapPin, Plus, Trash2, Upload } from 'lucide-react';
import type {
  EpisodeWorldState,
  StoryboardSceneSkeleton,
  WorldLocationDef,
  WorldPropDef,
  WorldPropInstance,
  WorldWallSide,
} from '../types/productionLayout';
import { saveEpisodeMediaBinary } from '../studio/episodeStorage';
import { computeSha256Hex, isValidGltfOrGlbBuffer } from '../studio/gltfAssetUtils';
import {
  buildLocationWallSegments,
  buildWorldAssetManifestEntries,
  createEmptyEpisodeWorldState,
  DEFAULT_CEILING_HEIGHT_CM,
  DEFAULT_WALL_THICKNESS_CM,
  getResolvedPropDef,
  resolveSceneLocation,
  WORLD_PROP_REGISTRY,
  type WorldValidationIssue,
} from '../studio/worldEngine';

interface SceneWorldPanelProps {
  episodeId: string;
  scene: StoryboardSceneSkeleton;
  world: EpisodeWorldState | undefined;
  worldIssues: WorldValidationIssue[];
  onChangeWorld: (next: EpisodeWorldState) => void;
  onChangeSceneLocationId: (locationId: string | undefined) => void;
  onNotice?: (msg: string) => void;
  onError?: (msg: string) => void;
}

function makeUniqueId(prefix: string, existing: Iterable<string>): string {
  const used = new Set(existing);
  let n = 1;
  while (used.has(`${prefix}_${n}`)) n += 1;
  return `${prefix}_${n}`;
}

function parseFiniteInput(raw: string, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function summarizePropState(inst: WorldPropInstance, isMissing: boolean): { text: string; tone: 'muted' | 'gold' | 'green' | 'red' } {
  if (isMissing) return { text: 'ASET HILANG', tone: 'red' };
  if (inst.visible === false || inst.initialState?.visible === false) return { text: 'tersembunyi', tone: 'muted' };
  const st = inst.initialState;
  if (!st) return { text: 'siap', tone: 'muted' };
  if (st.ownerActorId) return { text: `dibawa:${st.ownerActorId}`, tone: 'gold' };
  if (typeof st.ringing === 'boolean') return st.ringing ? { text: 'ON (berdering)', tone: 'gold' } : { text: 'OFF', tone: 'green' };
  if (typeof st.pressedRatio === 'number' && st.pressedRatio > 0.05) return { text: 'tertekan', tone: 'green' };
  if (typeof st.openRatio === 'number' && st.openRatio > 0.02) return { text: `buka ${Math.round(st.openRatio * 100)}%`, tone: 'gold' };
  if (typeof st.slideRatio === 'number' && st.slideRatio > 0.02) return { text: `geser ${Math.round(st.slideRatio * 100)}%`, tone: 'gold' };
  if (typeof st.active === 'boolean') return st.active ? { text: 'aktif', tone: 'gold' } : { text: 'nonaktif', tone: 'muted' };
  return { text: 'siap', tone: 'muted' };
}

function wallOpeningCoords(
  loc: WorldLocationDef,
  wall: WorldWallSide,
  range: [number, number]
): { x1: number; z1: number; x2: number; z2: number } {
  const ox = loc.originCm.x;
  const oz = loc.originCm.z;
  const sx = loc.sizeCm.x;
  const sz = loc.sizeCm.z;
  const [a, b] = range;
  switch (wall) {
    case 'south':
      return { x1: ox + a, z1: oz, x2: ox + b, z2: oz };
    case 'north':
      return { x1: ox + a, z1: oz + sz, x2: ox + b, z2: oz + sz };
    case 'west':
      return { x1: ox, z1: oz + a, x2: ox, z2: oz + b };
    case 'east':
      return { x1: ox + sx, z1: oz + a, x2: ox + sx, z2: oz + b };
  }
}

export function SceneWorldPanel({
  episodeId,
  scene,
  world,
  worldIssues,
  onChangeWorld,
  onChangeSceneLocationId,
  onNotice,
  onError,
}: SceneWorldPanelProps) {
  const [open, setOpen] = useState(false);
  const [selectedPropId, setSelectedPropId] = useState<string>(WORLD_PROP_REGISTRY[0]?.propId ?? 'prop_generic_box');
  const [uploadingGlb, setUploadingGlb] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const safeWorld = world ?? createEmptyEpisodeWorldState();
  const activeLocation = useMemo(
    () => (scene.locationId ? safeWorld.locations.find((l) => l.locationId === scene.locationId) ?? null : resolveSceneLocation(world, scene.locationId)),
    [safeWorld.locations, scene.locationId, world]
  );

  const locProps = useMemo(() => {
    if (!activeLocation) return [];
    return safeWorld.propInstances.filter((p) => p.locationId === activeLocation.locationId);
  }, [safeWorld.propInstances, activeLocation]);

  const locPropIdSet = useMemo(() => new Set(locProps.map((p) => p.instanceId)), [locProps]);

  const locCues = useMemo(() => {
    return safeWorld.propCues.filter((c) => locPropIdSet.has(c.targetInstanceId) || c.sceneId === scene.id);
  }, [safeWorld.propCues, locPropIdSet, scene.id]);

  const scopedIssues = useMemo(() => {
    return worldIssues.filter((issue) => {
      if (issue.severity === 'info') return false;
      if (issue.sceneId && issue.sceneId === scene.id) return true;
      if (activeLocation && issue.locationId && issue.locationId === activeLocation.locationId) return true;
      if (scene.locationId && issue.locationId === scene.locationId) return true;
      if (issue.instanceId && locPropIdSet.has(issue.instanceId)) return true;
      return false;
    });
  }, [worldIssues, scene.id, scene.locationId, activeLocation, locPropIdSet]);

  const missingInstanceIds = useMemo(() => {
    const s = new Set<string>();
    for (const iss of scopedIssues) {
      if (iss.code === 'missing_asset' && iss.instanceId) s.add(iss.instanceId);
    }
    return s;
  }, [scopedIssues]);

  const allSelectableDefs = useMemo(() => {
    const byId = new Map<string, WorldPropDef>();
    for (const d of WORLD_PROP_REGISTRY) byId.set(d.propId, d);
    for (const d of safeWorld.propDefinitions) byId.set(d.propId, d);
    return Array.from(byId.values());
  }, [safeWorld.propDefinitions]);

  const wallSegments = useMemo(
    () => (activeLocation ? buildLocationWallSegments(activeLocation) : []),
    [activeLocation]
  );

  const errorCount = scopedIssues.filter((i) => i.severity === 'error').length;
  const warningCount = scopedIssues.filter((i) => i.severity === 'warning').length;
  const statusLabel =
    errorCount > 0
      ? `${errorCount} error`
      : warningCount > 0
      ? `${warningCount} peringatan`
      : activeLocation
      ? 'Valid'
      : 'Netral';

  const commitWorld = (next: EpisodeWorldState) => {
    const withManifest: EpisodeWorldState = {
      ...next,
      assetRefs: buildWorldAssetManifestEntries(next),
    };
    onChangeWorld(withManifest);
  };

  const handleCreateLocation = (kind: 'interior' | 'exterior') => {
    const locId = makeUniqueId(
      kind === 'interior' ? 'loc_interior' : 'loc_exterior',
      safeWorld.locations.map((l) => l.locationId)
    );
    const isInt = kind === 'interior';
    const sx = isInt ? 420 : 1800;
    const sy = isInt ? DEFAULT_CEILING_HEIGHT_CM : 800;
    const sz = isInt ? 360 : 1400;
    const newLoc: WorldLocationDef = {
      locationId: locId,
      name: isInt ? `Ruang Interior ${safeWorld.locations.length + 1}` : `Area Eksterior ${safeWorld.locations.length + 1}`,
      kind,
      originCm: { x: 0, y: 0, z: 0 },
      sizeCm: { x: sx, y: sy, z: sz },
      axes: { right: '+X', up: '+Y', forward: '+Z' },
      facingDeg: 0,
      bounds: { minCm: { x: 0, y: 0, z: 0 }, maxCm: { x: sx, y: sy, z: sz } },
      floorLevelCm: 0,
      wallThicknessCm: isInt ? DEFAULT_WALL_THICKNESS_CM : 0,
      hasCeiling: isInt,
      ceilingHeightCm: sy,
      floorTextureKind: isInt ? 'wood' : 'grass',
      palette: isInt
        ? { wallHex: '#E5DCD0', floorHex: '#92785F', ceilingHex: '#F2EFEA', trimHex: '#D8CFC2', skyHex: '#D8DCE2' }
        : { floorHex: '#6E8F5E', groundHex: '#6E8F5E', skyHex: '#CFE3F6', fogHex: '#D8E6F2' },
      openings: [],
    };
    commitWorld({
      ...safeWorld,
      defaultLocationId: safeWorld.defaultLocationId ?? locId,
      locations: [...safeWorld.locations, newLoc],
    });
    onChangeSceneLocationId(locId);
    onNotice?.(`Lokasi "${newLoc.name}" (${sx}×${sy}×${sz} cm) ditambahkan.`);
  };

  const handleAddProp = () => {
    if (!activeLocation) return;
    const def = allSelectableDefs.find((d) => d.propId === selectedPropId) ?? WORLD_PROP_REGISTRY[0];
    if (!def) return;
    const instanceId = makeUniqueId(
      def.propId.replace(/^prop_/, 'inst_'),
      safeWorld.propInstances.map((p) => p.instanceId)
    );
    const offset = (locProps.length % 5) * 35;
    const nextInst: WorldPropInstance = {
      instanceId,
      propId: def.propId,
      locationId: activeLocation.locationId,
      name: def.name,
      positionCm: {
        x: Math.round(activeLocation.originCm.x + activeLocation.sizeCm.x * 0.5 + offset - 70),
        y: activeLocation.floorLevelCm,
        z: Math.round(activeLocation.originCm.z + activeLocation.sizeCm.z * 0.5),
      },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      visible: true,
      sceneRefs: [scene.id],
    };
    commitWorld({
      ...safeWorld,
      propInstances: [...safeWorld.propInstances, nextInst],
    });
  };

  const handleUploadGlb = async (file: File) => {
    if (!activeLocation) return;
    if (!episodeId) {
      onError?.('Pilih atau buat episode aktif sebelum mengimpor aset GLB.');
      return;
    }
    setUploadingGlb(true);
    try {
      const buf = await file.arrayBuffer();
      if (!isValidGltfOrGlbBuffer(buf, file.name)) {
        onError?.(`File "${file.name}" bukan biner GLB/GLTF yang valid.`);
        return;
      }
      const sha256 = await computeSha256Hex(buf);
      const mediaId = `wglb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      await saveEpisodeMediaBinary({
        mediaId,
        episodeId,
        role: 'world_glb',
        fileName: file.name,
        mimeType: file.name.toLowerCase().endsWith('.gltf') ? 'model/gltf+json' : 'model/gltf-binary',
        buffer: buf,
        byteLength: buf.byteLength,
        sha256,
        createdAt: Date.now(),
      });
      const baseName = file.name.replace(/\.(glb|gltf)$/i, '').slice(0, 32) || 'Properti GLB';
      const propId = makeUniqueId('prop_glb', allSelectableDefs.map((d) => d.propId));
      const newDef: WorldPropDef = {
        propId,
        name: baseName,
        category: 'generic',
        source: 'glb',
        dimensionsCm: { x: 60, y: 60, z: 60 },
        pivot: 'bottom_center',
        assetRef: {
          assetId: propId,
          fileName: file.name,
          mediaId,
          hash: sha256,
          version: 1,
        },
        collider: { enabled: true, shape: 'obb', layer: 'furniture' },
      };
      const instanceId = makeUniqueId('inst_glb', safeWorld.propInstances.map((p) => p.instanceId));
      const newInst: WorldPropInstance = {
        instanceId,
        propId,
        locationId: activeLocation.locationId,
        name: baseName,
        positionCm: {
          x: Math.round(activeLocation.originCm.x + activeLocation.sizeCm.x * 0.5),
          y: activeLocation.floorLevelCm,
          z: Math.round(activeLocation.originCm.z + activeLocation.sizeCm.z * 0.5),
        },
        rotationDeg: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        visible: true,
        sceneRefs: [scene.id],
      };
      commitWorld({
        ...safeWorld,
        propDefinitions: [...safeWorld.propDefinitions, newDef],
        propInstances: [...safeWorld.propInstances, newInst],
      });
      onNotice?.(`Aset GLB "${file.name}" disimpan ke episode (${Math.round(buf.byteLength / 1024)} KB).`);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Gagal mengimpor aset GLB.');
    } finally {
      setUploadingGlb(false);
    }
  };

  const handlePatchProp = (instanceId: string, updater: (p: WorldPropInstance) => WorldPropInstance) => {
    commitWorld({
      ...safeWorld,
      propInstances: safeWorld.propInstances.map((p) => (p.instanceId === instanceId ? updater(p) : p)),
    });
  };

  const handleRemoveProp = (instanceId: string) => {
    commitWorld({
      ...safeWorld,
      propInstances: safeWorld.propInstances.filter((p) => p.instanceId !== instanceId),
      propCues: safeWorld.propCues.filter((c) => c.targetInstanceId !== instanceId),
    });
  };

  // Top-down SVG blueprint geometry (+X right, +Z up)
  const blueprintSvg = useMemo(() => {
    if (!activeLocation) return null;
    const ox = activeLocation.originCm.x;
    const oz = activeLocation.originCm.z;
    const sx = Math.max(50, activeLocation.sizeCm.x);
    const sz = Math.max(50, activeLocation.sizeCm.z);
    const pad = Math.max(sx, sz) * 0.08 + 20;
    const vbX = ox - pad;
    const vbW = sx + pad * 2;
    const vbH = sz + pad * 2;
    const mapZ = (z: number) => oz + sz + pad - z;
    const strokeW = Math.max(3, Math.max(sx, sz) * 0.009);
    const labelSize = Math.max(12, Math.min(48, Math.min(sx, sz) * 0.042));

    return (
      <div className="rounded border border-[#26262E] bg-[#0B0B0D] p-1.5 space-y-1">
        <svg
          viewBox={`${vbX} 0 ${vbW} ${vbH}`}
          className="w-full h-[128px] block"
          role="img"
          aria-label={`Denah ringkas ${activeLocation.name}`}
          preserveAspectRatio="xMidYMid meet"
        >
          <rect
            x={ox}
            y={mapZ(oz + sz)}
            width={sx}
            height={sz}
            fill={activeLocation.kind === 'exterior' ? '#1A241A' : '#1E1A16'}
            stroke="#3A3A44"
            strokeWidth={strokeW * 0.6}
          />
          {wallSegments.map((seg, idx) => (
            <rect
              key={`ws_${idx}`}
              x={seg.centerCm.x - seg.sizeCm.x * 0.5}
              y={mapZ(seg.centerCm.z + seg.sizeCm.z * 0.5)}
              width={seg.sizeCm.x}
              height={seg.sizeCm.z}
              fill="#C7BEB0"
            />
          ))}
          {(activeLocation.openings ?? []).map((op) => {
            const c = wallOpeningCoords(activeLocation, op.wall, op.rangeCm);
            const color = op.kind === 'door' ? '#E5B454' : op.kind === 'window' ? '#60A5FA' : '#9CA3AF';
            return (
              <line
                key={op.openingId}
                x1={c.x1}
                y1={mapZ(c.z1)}
                x2={c.x2}
                y2={mapZ(c.z2)}
                stroke={color}
                strokeWidth={strokeW * 1.9}
                strokeLinecap="square"
              />
            );
          })}
          {locProps.map((inst) => {
            if (inst.visible === false) return null;
            const def = getResolvedPropDef(safeWorld, inst.propId);
            const dim = inst.dimensionsOverrideCm ?? def?.dimensionsCm ?? { x: 40, y: 40, z: 40 };
            const sc = inst.scale ?? { x: 1, y: 1, z: 1 };
            const w = Math.max(8, dim.x * sc.x);
            const d = Math.max(8, dim.z * sc.z);
            const missing = !def || missingInstanceIds.has(inst.instanceId);
            const fill = missing ? '#D99B26' : inst.colorOverrideHex || def?.colorHex || '#8C8B86';
            const cx = inst.positionCm.x;
            const cz = inst.positionCm.z;
            const rotY = -(inst.rotationDeg?.y ?? 0);
            const pivotX = def?.pivot === 'hinge' && def.hingeSide === 'maxX' ? cx - w * 0.5 : def?.pivot === 'hinge' && def.hingeSide === 'minX' ? cx + w * 0.5 : cx;
            const isRound = def?.category === 'alarm_clock' || def?.category === 'tree' || def?.category === 'cup' || def?.category === 'lamp';
            return (
              <g key={inst.instanceId} transform={`rotate(${rotY} ${cx} ${mapZ(cz)})`}>
                {isRound ? (
                  <circle
                    cx={pivotX}
                    cy={mapZ(cz)}
                    r={Math.max(w, d) * 0.5}
                    fill={fill}
                    fillOpacity={missing ? 0.55 : 0.85}
                    stroke={missing ? '#F87171' : '#0B0B0D'}
                    strokeWidth={strokeW * 0.5}
                  />
                ) : (
                  <rect
                    x={pivotX - w * 0.5}
                    y={mapZ(cz + d * 0.5)}
                    width={w}
                    height={d}
                    fill={fill}
                    fillOpacity={missing ? 0.55 : 0.8}
                    stroke={missing ? '#F87171' : '#0B0B0D'}
                    strokeDasharray={missing ? `${strokeW * 2} ${strokeW}` : undefined}
                    strokeWidth={strokeW * 0.5}
                  />
                )}
              </g>
            );
          })}
          <text x={ox} y={mapZ(oz) + labelSize * 1.15} fill="#8C8B86" fontSize={labelSize} fontFamily="monospace">
            0,0 · +X→ · +Z↑
          </text>
        </svg>
        <div className="flex items-center justify-between gap-2 text-[9px] font-mono text-[#8C8B86] px-0.5 flex-wrap">
          <span>
            {activeLocation.kind} · {Math.round(activeLocation.sizeCm.x)}×{Math.round(activeLocation.sizeCm.y)}×
            {Math.round(activeLocation.sizeCm.z)} cm
          </span>
          <span>
            dinding {activeLocation.wallThicknessCm} cm · {(activeLocation.openings ?? []).length} bukaan
          </span>
        </div>
      </div>
    );
  }, [activeLocation, wallSegments, locProps, safeWorld, missingInstanceIds]);

  return (
    <div className="rounded-lg border border-[#26262E] bg-[#131318] overflow-hidden text-[11px]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[36px] px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-[#191920] cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 min-w-0 text-[#F4F3EF] font-medium truncate">
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[#8C8B86] shrink-0" />
          )}
          <MapPin className="w-3 h-3 text-[#E5B454] shrink-0" aria-hidden="true" />
          <span className="truncate">
            Lokasi &amp; Properti (
            {activeLocation ? `${activeLocation.name} · ${locProps.length} prop` : 'lantai netral'})
          </span>
        </span>
        <span
          className={`font-mono text-[10px] shrink-0 ${
            errorCount > 0
              ? 'text-[#F87171]'
              : warningCount > 0
              ? 'text-[#F2BA59]'
              : activeLocation
              ? 'text-[#4ADE80]'
              : 'text-[#8C8B86]'
          }`}
        >
          {statusLabel}
        </span>
      </button>

      {open && (
        <div className="p-2.5 border-t border-[#26262E] bg-[#0E0E13] space-y-2.5">
          {scopedIssues.length > 0 && (
            <div className="space-y-1">
              {scopedIssues.map((issue, idx) => (
                <div
                  key={`${issue.code}_${issue.instanceId ?? idx}`}
                  className={`rounded border px-2 py-1 flex items-start gap-1.5 text-[10px] ${
                    issue.severity === 'error'
                      ? 'border-[#F87171]/50 bg-[#2A1215] text-[#F87171]'
                      : 'border-[#F2BA59]/50 bg-[#2A1D0D] text-[#F2BA59]'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                  <span className="leading-snug break-words min-w-0">
                    [{issue.code}] {issue.message}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Location link + quick creation */}
          <div className="space-y-1.5">
            <label className="block text-[10px] font-semibold text-[#E5B454]">Lokasi Adegan</label>
            <div className="flex items-center gap-1.5 flex-wrap">
              <select
                value={scene.locationId ?? activeLocation?.locationId ?? ''}
                onChange={(e) => onChangeSceneLocationId(e.target.value || undefined)}
                aria-label="Pilih lokasi adegan"
                className="flex-1 min-w-[140px] min-h-[32px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF] text-[11px]"
              >
                <option value="">— Default / Lantai netral —</option>
                {scene.locationId && !safeWorld.locations.some((l) => l.locationId === scene.locationId) && (
                  <option value={scene.locationId}>{scene.locationId} (TIDAK DITEMUKAN)</option>
                )}
                {safeWorld.locations.map((loc) => (
                  <option key={loc.locationId} value={loc.locationId}>
                    {loc.name} ({loc.kind})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleCreateLocation('interior')}
                className="min-h-[32px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] inline-flex items-center gap-1 text-[10px] cursor-pointer shrink-0"
              >
                <Plus className="w-3 h-3 text-[#E5B454]" />
                <span>Interior</span>
              </button>
              <button
                type="button"
                onClick={() => handleCreateLocation('exterior')}
                className="min-h-[32px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] inline-flex items-center gap-1 text-[10px] cursor-pointer shrink-0"
              >
                <Plus className="w-3 h-3 text-[#E5B454]" />
                <span>Eksterior</span>
              </button>
            </div>
          </div>

          {blueprintSvg}

          {activeLocation && (
            <>
              {/* Add prop / upload GLB */}
              <div className="space-y-1.5">
                <span className="block text-[10px] font-semibold text-[#E5B454]">
                  Properti 3D ({locProps.length})
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <select
                    value={selectedPropId}
                    onChange={(e) => setSelectedPropId(e.target.value)}
                    aria-label="Pilih properti untuk ditambahkan"
                    className="flex-1 min-w-[130px] min-h-[32px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF] text-[10px]"
                  >
                    {allSelectableDefs.map((d) => (
                      <option key={d.propId} value={d.propId}>
                        {d.name} ({Math.round(d.dimensionsCm.x)}×{Math.round(d.dimensionsCm.y)}×{Math.round(d.dimensionsCm.z)} cm)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddProp}
                    className="min-h-[32px] px-2 rounded border border-[#E5B454]/60 bg-[#E5B454] text-[#0B0B0D] font-semibold inline-flex items-center gap-1 text-[10px] cursor-pointer shrink-0"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tambah</span>
                  </button>
                  <label className="min-h-[32px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] inline-flex items-center gap-1 text-[10px] cursor-pointer shrink-0">
                    <Upload className="w-3 h-3 text-[#E5B454]" />
                    <span>{uploadingGlb ? 'Memuat…' : 'GLB'}</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".glb,.gltf"
                      disabled={uploadingGlb}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleUploadGlb(f);
                      }}
                    />
                  </label>
                </div>

                {locProps.length === 0 ? (
                  <p className="text-[10px] text-[#8C8B86]">Belum ada properti pada lokasi ini.</p>
                ) : (
                  <div className="space-y-1.5">
                    {locProps.map((inst) => {
                      const def = getResolvedPropDef(safeWorld, inst.propId);
                      const isMissing = !def || missingInstanceIds.has(inst.instanceId);
                      const dim = inst.dimensionsOverrideCm ?? def?.dimensionsCm;
                      const badge = summarizePropState(inst, isMissing);
                      const badgeCls =
                        badge.tone === 'red'
                          ? 'text-[#F87171] border-[#F87171]/50 bg-[#2A1215]'
                          : badge.tone === 'gold'
                          ? 'text-[#E5B454] border-[#E5B454]/40 bg-[#231B0E]'
                          : badge.tone === 'green'
                          ? 'text-[#4ADE80] border-[#4ADE80]/40 bg-[#102418]'
                          : 'text-[#8C8B86] border-[#26262E] bg-[#131318]';
                      const anchorCount = def?.interactionAnchors?.length ?? 0;
                      return (
                        <div
                          key={inst.instanceId}
                          className="rounded border border-[#26262E] bg-[#131318] p-2 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-1.5 min-w-0">
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-medium text-[#F4F3EF] truncate">
                                {inst.name || def?.name || inst.propId}
                              </div>
                              <div className="text-[9px] font-mono text-[#8C8B86] truncate">
                                {dim ? `${Math.round(dim.x)}×${Math.round(dim.y)}×${Math.round(dim.z)} cm` : 'dim ?'}
                                {` · ${anchorCount} anchor · ${def?.collider?.enabled ? def.collider.shape : 'no-col'}`}
                              </div>
                            </div>
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono shrink-0 ${badgeCls}`}>
                              {badge.text}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveProp(inst.instanceId)}
                              aria-label={`Hapus ${inst.name || inst.instanceId}`}
                              className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F87171] cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>

                          <div className="grid grid-cols-4 gap-1 text-[10px]">
                            <label className="min-w-0">
                              <span className="block text-[9px] text-[#8C8B86]">X cm</span>
                              <input
                                type="number"
                                step="1"
                                value={inst.positionCm.x}
                                onChange={(e) =>
                                  handlePatchProp(inst.instanceId, (p) => ({
                                    ...p,
                                    positionCm: { ...p.positionCm, x: parseFiniteInput(e.target.value, p.positionCm.x) },
                                  }))
                                }
                                className="w-full min-w-0 min-h-[26px] px-1 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                              />
                            </label>
                            <label className="min-w-0">
                              <span className="block text-[9px] text-[#8C8B86]">Y cm</span>
                              <input
                                type="number"
                                step="1"
                                value={inst.positionCm.y}
                                onChange={(e) =>
                                  handlePatchProp(inst.instanceId, (p) => ({
                                    ...p,
                                    positionCm: { ...p.positionCm, y: parseFiniteInput(e.target.value, p.positionCm.y) },
                                  }))
                                }
                                className="w-full min-w-0 min-h-[26px] px-1 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                              />
                            </label>
                            <label className="min-w-0">
                              <span className="block text-[9px] text-[#8C8B86]">Z cm</span>
                              <input
                                type="number"
                                step="1"
                                value={inst.positionCm.z}
                                onChange={(e) =>
                                  handlePatchProp(inst.instanceId, (p) => ({
                                    ...p,
                                    positionCm: { ...p.positionCm, z: parseFiniteInput(e.target.value, p.positionCm.z) },
                                  }))
                                }
                                className="w-full min-w-0 min-h-[26px] px-1 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                              />
                            </label>
                            <label className="min-w-0">
                              <span className="block text-[9px] text-[#8C8B86]">Rot Y°</span>
                              <input
                                type="number"
                                step="5"
                                value={inst.rotationDeg?.y ?? 0}
                                onChange={(e) =>
                                  handlePatchProp(inst.instanceId, (p) => ({
                                    ...p,
                                    rotationDeg: {
                                      x: p.rotationDeg?.x ?? 0,
                                      y: parseFiniteInput(e.target.value, p.rotationDeg?.y ?? 0),
                                      z: p.rotationDeg?.z ?? 0,
                                    },
                                  }))
                                }
                                className="w-full min-w-0 min-h-[26px] px-1 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                              />
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Prop cues (IK / state / contact summary) */}
              {locCues.length > 0 && (
                <div className="space-y-1">
                  <span className="block text-[10px] font-semibold text-[#E5B454]">
                    Cue Interaksi / IK / State ({locCues.length})
                  </span>
                  <div className="space-y-1">
                    {locCues.map((cue) => {
                      const propName =
                        locProps.find((p) => p.instanceId === cue.targetInstanceId)?.name ?? cue.targetInstanceId;
                      return (
                        <div
                          key={cue.cueId}
                          className="rounded border border-[#26262E] bg-[#131318] px-2 py-1 text-[10px] font-mono text-[#F4F3EF] flex items-center justify-between gap-2 flex-wrap"
                        >
                          <span className="truncate">
                            <span className="text-[#E5B454]">{cue.operation}</span> · {propName}
                            {cue.actorId ? ` (${cue.actorId}${cue.hand ? `/${cue.hand}` : ''})` : ''}
                          </span>
                          <span className="text-[#8C8B86] shrink-0">
                            {cue.startSec.toFixed(2)}–{cue.endSec.toFixed(2)}s
                            {typeof cue.contactTimeSec === 'number' ? ` · k:${cue.contactTimeSec.toFixed(2)}s` : ''}
                            {typeof cue.contactFrame === 'number' ? ` · f${cue.contactFrame}` : ''}
                            {cue.ikEnabled === false ? ' · no-IK' : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
