import { useMemo, useState } from 'react';
import { AlertTriangle, Clock, Film, Music, Sparkles, Subtitles, Volume2 } from 'lucide-react';
import {
  formatTimecodeMs,
  type KiboverseEpisodeRecord,
} from '../types/productionLayout';
import { compareVoDurationWithTimeline } from '../studio/audioStudioEngine';
import { recomputeEpisodeTimeline } from '../studio/episodeStorage';

interface TimelineTrackPanelProps {
  episode: KiboverseEpisodeRecord | null;
  playheadSec: number;
  onSeek: (sec: number) => void;
  onUpdateEpisode: (
    updater: (prev: KiboverseEpisodeRecord) => KiboverseEpisodeRecord
  ) => void;
  onOpenStoryboard?: () => void;
}

type SelectedTimelineBlock =
  | { kind: 'shot'; id: string }
  | { kind: 'vo'; id: 'single_vo' }
  | { kind: 'bgm'; id: string }
  | { kind: 'sfx'; id: string }
  | { kind: 'subtitle'; id: string }
  | null;

const LABEL_COL_W = 84;
const PX_PER_SEC = 44;
const RULER_H = 26;
const LANE_H = 34;

export function TimelineTrackPanel({
  episode,
  playheadSec,
  onSeek,
  onUpdateEpisode,
  onOpenStoryboard,
}: TimelineTrackPanelProps) {
  const [selected, setSelected] = useState<SelectedTimelineBlock>(null);

  const flattenedShots = useMemo(() => {
    if (!episode) return [];
    const list: Array<{
      id: string;
      sceneId: string;
      title: string;
      startSec: number;
      durationSec: number;
      endSec: number;
      missingCast: boolean;
    }> = [];
    for (const sc of episode.scenes) {
      for (const sh of sc.shots) {
        const start = sh.startSec ?? 0;
        const dur = Math.max(0.1, sh.durationSec);
        list.push({
          id: sh.id,
          sceneId: sc.id,
          title: sh.title,
          startSec: start,
          durationSec: dur,
          endSec: Number((start + dur).toFixed(3)),
          missingCast: Boolean(sh.referencesNeedFix),
        });
      }
    }
    return list;
  }, [episode]);

  if (!episode) {
    return (
      <div className="px-3.5 py-4 border-t border-[#26262E] bg-[#0E0E13] text-xs text-[#8C8B86]">
        Pilih atau buat episode untuk menampilkan Timeline Produksi multi-lane.
      </div>
    );
  }

  const totalDur = Math.max(4, episode.durationSec);
  const trackSpanW = Math.ceil(totalDur * PX_PER_SEC) + 40;
  const svgW = LABEL_COL_W + trackSpanW;
  const svgH = RULER_H + LANE_H * 5 + 8;

  const singleVoMeta = episode.audioStudio.singleVo.mediaId
    ? episode.audioStudio.mediaAssets[episode.audioStudio.singleVo.mediaId]
    : null;
  const singleVoStart = episode.audioStudio.singleVo.startOffsetSec || 0;
  const singleVoTrimIn = Math.max(0, episode.audioStudio.singleVo.trimInSec ?? 0);
  const singleVoTrimOut =
    typeof episode.audioStudio.singleVo.trimOutSec === 'number' &&
    episode.audioStudio.singleVo.trimOutSec > singleVoTrimIn
      ? Math.min(singleVoMeta?.durationSec ?? episode.audioStudio.singleVo.trimOutSec, episode.audioStudio.singleVo.trimOutSec)
      : singleVoMeta?.durationSec ?? 0;
  const singleVoDur = Math.max(0, singleVoTrimOut - singleVoTrimIn);
  const voMismatch = compareVoDurationWithTimeline(episode);

  const rulerTicks: number[] = [];
  const step = totalDur > 60 ? 5 : 2;
  for (let s = 0; s <= Math.ceil(totalDur); s += step) {
    rulerTicks.push(s);
  }

  const playheadX = LABEL_COL_W + Math.min(totalDur, Math.max(0, playheadSec)) * PX_PER_SEC;

  const updateShotTiming = (shotId: string, nextDurationSec: number) => {
    const dur = Math.max(0.2, Number(nextDurationSec.toFixed(2)));
    onUpdateEpisode((prev) => {
      const nextScenes = prev.scenes.map((sc) => ({
        ...sc,
        shots: sc.shots.map((sh) => (sh.id === shotId ? { ...sh, durationSec: dur } : sh)),
      }));
      const tl = recomputeEpisodeTimeline(nextScenes, prev.cues, prev.audioStudio);
      return {
        ...prev,
        scenes: tl.scenes,
        cues: tl.cues,
        durationSec: tl.durationSec,
      };
    });
  };

  const updateCueTiming = (cueId: string, startSec: number, endSec: number) => {
    const safeStart = Math.max(0, Number(startSec.toFixed(2)));
    const safeEnd = Math.max(safeStart + 0.2, Number(endSec.toFixed(2)));
    onUpdateEpisode((prev) => {
      const nextCues = prev.cues.map((c) =>
        c.id === cueId ? { ...c, startSec: safeStart, endSec: safeEnd } : c
      );
      const tl = recomputeEpisodeTimeline(prev.scenes, nextCues, prev.audioStudio);
      return {
        ...prev,
        scenes: tl.scenes,
        cues: tl.cues,
        durationSec: tl.durationSec,
      };
    });
  };

  const updateBgmTiming = (trackId: string, startSec: number, durationSec: number) => {
    const safeStart = Math.max(0, Number(startSec.toFixed(2)));
    const safeDur = Math.max(0.5, Number(durationSec.toFixed(2)));
    onUpdateEpisode((prev) => {
      const nextBgm = prev.audioStudio.bgmTracks.map((t) =>
        t.id === trackId ? { ...t, startSec: safeStart, durationSec: safeDur } : t
      );
      const nextAudio = { ...prev.audioStudio, bgmTracks: nextBgm };
      const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, nextAudio);
      return {
        ...prev,
        audioStudio: nextAudio,
        durationSec: tl.durationSec,
      };
    });
  };

  const updateSfxTiming = (cueId: string, startSec: number, durationSec: number) => {
    const safeStart = Math.max(0, Number(startSec.toFixed(2)));
    const safeDur = Math.max(0.2, Number(durationSec.toFixed(2)));
    onUpdateEpisode((prev) => {
      const nextSfx = prev.audioStudio.sfxCues.map((c) =>
        c.id === cueId ? { ...c, startSec: safeStart, durationSec: safeDur } : c
      );
      const nextAudio = { ...prev.audioStudio, sfxCues: nextSfx };
      const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, nextAudio);
      return {
        ...prev,
        audioStudio: nextAudio,
        durationSec: tl.durationSec,
      };
    });
  };

  const updateSingleVoOffset = (nextOffsetSec: number) => {
    const safeOffset = Math.max(0, Number(nextOffsetSec.toFixed(2)));
    onUpdateEpisode((prev) => {
      const nextAudio = {
        ...prev.audioStudio,
        singleVo: { ...prev.audioStudio.singleVo, startOffsetSec: safeOffset },
      };
      const tl = recomputeEpisodeTimeline(prev.scenes, prev.cues, nextAudio);
      return {
        ...prev,
        audioStudio: nextAudio,
        durationSec: tl.durationSec,
      };
    });
  };

  const selectedShot =
    selected?.kind === 'shot' ? flattenedShots.find((s) => s.id === selected.id) ?? null : null;
  const selectedCue =
    selected?.kind === 'subtitle'
      ? episode.cues.find((c) => c.id === selected.id) ?? null
      : null;
  const selectedBgm =
    selected?.kind === 'bgm'
      ? episode.audioStudio.bgmTracks.find((t) => t.id === selected.id) ?? null
      : null;
  const selectedSfx =
    selected?.kind === 'sfx'
      ? episode.audioStudio.sfxCues.find((s) => s.id === selected.id) ?? null
      : null;

  const missingAssetsCount =
    episode.audioStudio.bgmTracks.filter((t) => t.missingMedia).length +
    episode.audioStudio.sfxCues.filter((c) => c.missingMedia).length +
    Object.values(episode.audioStudio.mediaAssets).filter((m) => m.missingMedia).length;

  return (
    <div className="px-3.5 py-3 border-t border-[#26262E] bg-[#0E0E13] space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-[#8C8B86]">
          <Clock className="w-3.5 h-3.5 text-[#E5B454]" />
          <span>
            Playhead:{' '}
            <span className="font-mono tabular-nums text-[#F4F3EF]">
              {formatTimecodeMs(playheadSec)}
            </span>{' '}
            / {formatTimecodeMs(episode.durationSec)}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {voMismatch.hasMismatch && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F2BA59]/15 border border-[#F2BA59]/45 text-[10px] font-mono text-[#F2BA59]">
              <AlertTriangle className="w-3 h-3" />
              Selisih VO {voMismatch.deltaVsTimelineSec >= 0 ? '+' : ''}
              {voMismatch.deltaVsTimelineSec.toFixed(1)}s
            </span>
          )}
          {missingAssetsCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/15 border border-[#F87171]/40 text-[10px] font-mono text-[#F87171]">
              <AlertTriangle className="w-3 h-3" />
              {missingAssetsCount} Aset Hilang
            </span>
          )}
          {onOpenStoryboard && (
            <button
              type="button"
              onClick={onOpenStoryboard}
              className="min-h-[34px] px-2.5 rounded-lg border border-[#26262E] bg-[#131318] text-[11px] font-semibold text-[#E5B454] hover:border-[#E5B454] cursor-pointer"
            >
              Kelola Shot di Storyboard
            </button>
          )}
        </div>
      </div>

      {/* Horizontal-scroll isolated SVG Timeline Strips */}
      <div className="w-full overflow-x-auto rounded-lg border border-[#26262E] bg-[#0B0B0D]">
        <svg
          width={svgW}
          height={svgH}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="block select-none"
          role="img"
          aria-label="Timeline Produksi 5 Lane: Shot, VO, BGM, SFX, Subtitle"
        >
          {/* Ruler background */}
          <rect
            x={0}
            y={0}
            width={svgW}
            height={RULER_H}
            fill="#131318"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const clickX = e.clientX - rect.left - LABEL_COL_W;
              if (clickX >= 0) {
                onSeek(Math.min(episode.durationSec, Math.max(0, clickX / PX_PER_SEC)));
              }
            }}
          />
          <text x={10} y={17} fill="#8C8B86" fontSize={10} fontFamily="JetBrains Mono, monospace">
            DETIK
          </text>
          {rulerTicks.map((sec) => {
            const x = LABEL_COL_W + sec * PX_PER_SEC;
            return (
              <g key={sec}>
                <line x1={x} y1={RULER_H - 6} x2={x} y2={svgH} stroke="#26262E" strokeWidth={1} />
                <text
                  x={x + 3}
                  y={16}
                  fill="#8C8B86"
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {sec}s
                </text>
              </g>
            );
          })}

          {/* Lane backgrounds & labels */}
          {(['Shot', 'VO', 'BGM', 'SFX', 'Subtitle'] as const).map((laneLabel, idx) => {
            const y = RULER_H + idx * LANE_H;
            return (
              <g key={laneLabel}>
                <rect
                  x={0}
                  y={y}
                  width={svgW}
                  height={LANE_H}
                  fill={idx % 2 === 0 ? '#0E0E13' : '#111117'}
                />
                <line x1={0} y1={y + LANE_H} x2={svgW} y2={y + LANE_H} stroke="#1F1F27" strokeWidth={1} />
                <rect x={0} y={y} width={LABEL_COL_W} height={LANE_H - 1} fill="#131318" />
                <text
                  x={10}
                  y={y + 21}
                  fill="#F4F3EF"
                  fontSize={11}
                  fontWeight={600}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {laneLabel}
                </text>
              </g>
            );
          })}

          {/* Lane 1: Shots */}
          {flattenedShots.map((sh) => {
            const x = LABEL_COL_W + sh.startSec * PX_PER_SEC;
            const w = Math.max(22, sh.durationSec * PX_PER_SEC - 2);
            const y = RULER_H + 4;
            const isSel = selected?.kind === 'shot' && selected.id === sh.id;
            return (
              <g
                key={sh.id}
                onClick={() => {
                  setSelected({ kind: 'shot', id: sh.id });
                  onSeek(sh.startSec);
                }}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={LANE_H - 8}
                  rx={4}
                  fill={sh.missingCast ? '#5B1E24' : isSel ? '#E5B454' : '#26262E'}
                  stroke={isSel ? '#F8F7F4' : '#E5B454'}
                  strokeWidth={isSel ? 1.5 : 0.75}
                />
                <text
                  x={x + 6}
                  y={y + 17}
                  fill={isSel && !sh.missingCast ? '#0B0B0D' : '#F4F3EF'}
                  fontSize={10}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {sh.title.slice(0, Math.max(3, Math.floor(w / 6.5)))}
                </text>
              </g>
            );
          })}

          {/* Lane 2: VO (Single VO or Cue VO) */}
          {episode.audioStudio.voMode === 'single' && episode.audioStudio.singleVo.mediaId && (
            <g
              onClick={() => {
                setSelected({ kind: 'vo', id: 'single_vo' });
                onSeek(singleVoStart);
              }}
              className="cursor-pointer"
            >
              <rect
                x={LABEL_COL_W + singleVoStart * PX_PER_SEC}
                y={RULER_H + LANE_H + 4}
                width={Math.max(28, (singleVoDur || 2) * PX_PER_SEC)}
                height={LANE_H - 8}
                rx={4}
                fill={selected?.kind === 'vo' ? '#4ADE80' : '#1E3A2F'}
                stroke="#4ADE80"
                strokeWidth={1}
              />
              <text
                x={LABEL_COL_W + singleVoStart * PX_PER_SEC + 6}
                y={RULER_H + LANE_H + 21}
                fill={selected?.kind === 'vo' ? '#0B0B0D' : '#F4F3EF'}
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
              >
                VO Tunggal · {singleVoMeta?.fileName ?? 'audio'}
              </text>
            </g>
          )}
          {episode.audioStudio.voMode === 'multi_voice' &&
            episode.cues.map((c) => {
              const x = LABEL_COL_W + c.startSec * PX_PER_SEC;
              const w = Math.max(20, (c.endSec - c.startSec) * PX_PER_SEC - 2);
              const y = RULER_H + LANE_H + 4;
              const mappedMediaId = episode.audioStudio.cueVoMap[c.id] ?? c.voAssetId;
              const hasSpeakerFile = episode.audioStudio.speakers.some(
                (sp) => sp.speakerId === c.speakerId && sp.mediaId
              );
              const hasMedia = Boolean(mappedMediaId || hasSpeakerFile);
              return (
                <g
                  key={`vo_${c.id}`}
                  onClick={() => {
                    setSelected({ kind: 'subtitle', id: c.id });
                    onSeek(c.startSec);
                  }}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={LANE_H - 8}
                    rx={4}
                    fill={hasMedia ? '#1E3A2F' : '#26262E'}
                    stroke={hasMedia ? '#4ADE80' : '#8C8B86'}
                    strokeWidth={0.8}
                  />
                  <text
                    x={x + 5}
                    y={y + 17}
                    fill="#F4F3EF"
                    fontSize={10}
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {c.speakerName}
                  </text>
                </g>
              );
            })}

          {/* Lane 3: BGM */}
          {episode.audioStudio.bgmTracks.map((tr) => {
            const x = LABEL_COL_W + (tr.startSec || 0) * PX_PER_SEC;
            const span = tr.loop ? Math.max(2, totalDur - (tr.startSec || 0)) : Math.max(1, tr.durationSec);
            const w = Math.max(28, span * PX_PER_SEC - 2);
            const y = RULER_H + LANE_H * 2 + 4;
            const isSel = selected?.kind === 'bgm' && selected.id === tr.id;
            return (
              <g
                key={tr.id}
                onClick={() => {
                  setSelected({ kind: 'bgm', id: tr.id });
                  onSeek(tr.startSec || 0);
                }}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={LANE_H - 8}
                  rx={4}
                  fill={tr.missingMedia ? '#4B1D24' : isSel ? '#E5B454' : '#262238'}
                  stroke={tr.missingMedia ? '#F87171' : '#F2BA59'}
                  strokeWidth={isSel ? 1.5 : 0.8}
                />
                <text
                  x={x + 6}
                  y={y + 17}
                  fill={isSel && !tr.missingMedia ? '#0B0B0D' : '#F4F3EF'}
                  fontSize={10}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {tr.missingMedia ? `${tr.title} (hilang)` : tr.title}
                </text>
              </g>
            );
          })}

          {/* Lane 4: SFX */}
          {episode.audioStudio.sfxCues.map((cue) => {
            const x = LABEL_COL_W + cue.startSec * PX_PER_SEC;
            const w = Math.max(22, cue.durationSec * PX_PER_SEC - 2);
            const y = RULER_H + LANE_H * 3 + 4;
            const isSel = selected?.kind === 'sfx' && selected.id === cue.id;
            return (
              <g
                key={cue.id}
                onClick={() => {
                  setSelected({ kind: 'sfx', id: cue.id });
                  onSeek(cue.startSec);
                }}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={LANE_H - 8}
                  rx={4}
                  fill={cue.missingMedia ? '#4B1D24' : isSel ? '#E5B454' : '#2A2216'}
                  stroke={cue.missingMedia ? '#F87171' : '#E5B454'}
                  strokeWidth={isSel ? 1.5 : 0.8}
                />
                <text
                  x={x + 5}
                  y={y + 17}
                  fill={isSel && !cue.missingMedia ? '#0B0B0D' : '#F4F3EF'}
                  fontSize={10}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                >
                  {cue.missingMedia ? `${cue.label} (hilang)` : cue.label}
                </text>
              </g>
            );
          })}

          {/* Lane 5: Subtitle Cues */}
          {episode.cues.map((cue) => {
            const x = LABEL_COL_W + cue.startSec * PX_PER_SEC;
            const w = Math.max(22, (cue.endSec - cue.startSec) * PX_PER_SEC - 2);
            const y = RULER_H + LANE_H * 4 + 4;
            const isSel = selected?.kind === 'subtitle' && selected.id === cue.id;
            return (
              <g
                key={cue.id}
                onClick={() => {
                  setSelected({ kind: 'subtitle', id: cue.id });
                  onSeek(cue.startSec);
                }}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={LANE_H - 8}
                  rx={4}
                  fill={isSel ? '#F8F7F4' : '#1E2530'}
                  stroke="#94A3B8"
                  strokeWidth={isSel ? 1.5 : 0.8}
                />
                <text
                  x={x + 5}
                  y={y + 17}
                  fill={isSel ? '#0B0B0D' : '#FFFFFF'}
                  fontSize={10}
                  fontFamily="Poppins, sans-serif"
                  fontWeight={700}
                >
                  {cue.text.toUpperCase().slice(0, Math.max(3, Math.floor(w / 6.5)))}
                </text>
              </g>
            );
          })}

          {/* Synced Playhead Line */}
          <line
            x1={playheadX}
            y1={0}
            x2={playheadX}
            y2={svgH}
            stroke="#F6C453"
            strokeWidth={2}
          />
          <polygon
            points={`${playheadX - 5},0 ${playheadX + 5},0 ${playheadX},8`}
            fill="#F6C453"
          />
        </svg>
      </div>

      {/* Inline Editor for Selected Block */}
      {selectedShot && (
        <div className="rounded-lg border border-[#E5B454]/45 bg-[#131318] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#F8F7F4]">
              <Film className="w-3.5 h-3.5 text-[#E5B454]" />
              Shot terpilih: {selectedShot.title}
            </span>
            <span className="font-mono text-[11px] text-[#8C8B86]">
              Mulai {formatTimecodeMs(selectedShot.startSec)}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="text-[11px] text-[#8C8B86]" htmlFor="tl-shot-dur">
              Durasi Shot (detik)
            </label>
            <input
              id="tl-shot-dur"
              type="number"
              min={0.2}
              max={120}
              step={0.1}
              value={selectedShot.durationSec}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0.2) {
                  updateShotTiming(selectedShot.id, v);
                }
              }}
              className="w-24 min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
            />
          </div>
        </div>
      )}

      {selected?.kind === 'vo' && episode.audioStudio.singleVo.mediaId && (
        <div className="rounded-lg border border-[#4ADE80]/45 bg-[#131318] p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-semibold text-[#F8F7F4]">
            <Volume2 className="w-3.5 h-3.5 text-[#4ADE80]" />
            <span>VO Tunggal Offset</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="text-[11px] text-[#8C8B86]" htmlFor="tl-vo-offset">
              Start Offset (detik)
            </label>
            <input
              id="tl-vo-offset"
              type="number"
              min={0}
              max={300}
              step={0.1}
              value={singleVoStart}
              onChange={(e) => updateSingleVoOffset(Number(e.target.value) || 0)}
              className="w-24 min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
            />
          </div>
        </div>
      )}

      {selectedBgm && (
        <div className="rounded-lg border border-[#E5B454]/45 bg-[#131318] p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-semibold text-[#F8F7F4]">
            <Music className="w-3.5 h-3.5 text-[#E5B454]" />
            <span>BGM: {selectedBgm.title}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-[11px] text-[#8C8B86]">
              <span>Mulai (detik)</span>
              <input
                type="number"
                min={0}
                step={0.1}
                value={selectedBgm.startSec}
                onChange={(e) =>
                  updateBgmTiming(selectedBgm.id, Number(e.target.value) || 0, selectedBgm.durationSec)
                }
                className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
              />
            </label>
            <label className="space-y-1 text-[11px] text-[#8C8B86]">
              <span>Durasi (detik)</span>
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={selectedBgm.durationSec}
                onChange={(e) =>
                  updateBgmTiming(selectedBgm.id, selectedBgm.startSec, Number(e.target.value) || 1)
                }
                className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
              />
            </label>
          </div>
        </div>
      )}

      {selectedSfx && (
        <div className="rounded-lg border border-[#E5B454]/45 bg-[#131318] p-3 space-y-2">
          <div className="flex items-center gap-1.5 font-semibold text-[#F8F7F4]">
            <Sparkles className="w-3.5 h-3.5 text-[#E5B454]" />
            <span>SFX: {selectedSfx.label}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-[11px] text-[#8C8B86]">
              <span>Start (detik)</span>
              <input
                type="number"
                min={0}
                step={0.1}
                value={selectedSfx.startSec}
                onChange={(e) =>
                  updateSfxTiming(selectedSfx.id, Number(e.target.value) || 0, selectedSfx.durationSec)
                }
                className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
              />
            </label>
            <label className="space-y-1 text-[11px] text-[#8C8B86]">
              <span>Durasi (detik)</span>
              <input
                type="number"
                min={0.2}
                step={0.1}
                value={selectedSfx.durationSec}
                onChange={(e) =>
                  updateSfxTiming(selectedSfx.id, selectedSfx.startSec, Number(e.target.value) || 0.2)
                }
                className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
              />
            </label>
          </div>
        </div>
      )}

      {selectedCue && (
        <div className="rounded-lg border border-[#E5B454]/45 bg-[#131318] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 font-semibold text-[#F8F7F4] min-w-0">
              <Subtitles className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
              <span className="truncate">
                Cue ({selectedCue.speakerName}): {selectedCue.text}
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#E5B454] shrink-0">
              {selectedCue.timingSource === 'imported_timestamp'
                ? 'Word Timestamp'
                : selectedCue.timingSource === 'estimated_local'
                ? 'Estimasi Lokal'
                : 'Rencana'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-[11px] text-[#8C8B86]">
              <span>Start (detik)</span>
              <input
                type="number"
                min={0}
                step={0.1}
                value={selectedCue.startSec}
                onChange={(e) =>
                  updateCueTiming(selectedCue.id, Number(e.target.value) || 0, selectedCue.endSec)
                }
                className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
              />
            </label>
            <label className="space-y-1 text-[11px] text-[#8C8B86]">
              <span>Selesai (detik)</span>
              <input
                type="number"
                min={0.2}
                step={0.1}
                value={selectedCue.endSec}
                onChange={(e) =>
                  updateCueTiming(selectedCue.id, selectedCue.startSec, Number(e.target.value) || 0.5)
                }
                className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
