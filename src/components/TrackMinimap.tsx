import { useMemo } from 'react';
import { getTrackBoostZone } from '../data/tracks';
import { TrackConfig } from '../types/game';
import { TrackRacerVisual } from './three/RaceTrackViewport';

interface TrackMinimapProps {
  track: TrackConfig;
  racers: TrackRacerVisual[];
  followRacerId: string;
}

const SAMPLE_COUNT = 96;
const VIEW_W = 148;
const VIEW_H = 108;
const PAD = 14;

function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function sampleClosedLoop2D(waypoints: Array<[number, number, number]>) {
  const n = waypoints.length;
  const rawPts: Array<{ x: number; z: number; t: number }> = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const t = i / SAMPLE_COUNT;
    const scaled = t * n;
    const idx = Math.floor(scaled);
    const localT = scaled - idx;

    const w0 = waypoints[(idx - 1 + n) % n];
    const w1 = waypoints[idx % n];
    const w2 = waypoints[(idx + 1) % n];
    const w3 = waypoints[(idx + 2) % n];

    const x = catmullRom1D(w0[0], w1[0], w2[0], w3[0], localT);
    const z = catmullRom1D(w0[2], w1[2], w2[2], w3[2], localT);

    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;

    rawPts.push({ x, z, t });
  }

  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const scale = Math.min((VIEW_W - PAD * 2) / spanX, (VIEW_H - PAD * 2) / spanZ);
  const offX = (VIEW_W - spanX * scale) / 2;
  const offY = (VIEW_H - spanZ * scale) / 2;

  const pts = rawPts.map((p) => ({
    sx: offX + (p.x - minX) * scale,
    sy: offY + (p.z - minZ) * scale,
    t: p.t,
  }));

  const fullPath =
    pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.sx.toFixed(1)},${p.sy.toFixed(1)}`)
      .join(' ') + ' Z';

  return { pts, fullPath };
}

export function TrackMinimap({ track, racers, followRacerId }: TrackMinimapProps) {
  const { pts, fullPath, optimalSegments, dangerSegments } = useMemo(() => {
    const sampled = sampleClosedLoop2D(track.waypoints);
    const optSegs: string[] = [];
    const dangerSegs: string[] = [];

    for (let i = 0; i < sampled.pts.length; i++) {
      const a = sampled.pts[i];
      const b = sampled.pts[(i + 1) % sampled.pts.length];
      const zone = getTrackBoostZone(track, a.t);
      const seg = `M${a.sx.toFixed(1)},${a.sy.toFixed(1)} L${b.sx.toFixed(1)},${b.sy.toFixed(1)}`;
      if (zone.rating === 'optimal') {
        optSegs.push(seg);
      } else if (zone.rating === 'danger') {
        dangerSegs.push(seg);
      }
    }

    return {
      pts: sampled.pts,
      fullPath: sampled.fullPath,
      optimalSegments: optSegs.join(' '),
      dangerSegments: dangerSegs.join(' '),
    };
  }, [track]);

  const getPointAtProgress = (progress: number) => {
    const frac = ((progress % 1) + 1) % 1;
    const fIdx = frac * pts.length;
    const i0 = Math.floor(fIdx) % pts.length;
    const i1 = (i0 + 1) % pts.length;
    const alpha = fIdx - Math.floor(fIdx);
    return {
      x: pts[i0].sx + (pts[i1].sx - pts[i0].sx) * alpha,
      y: pts[i0].sy + (pts[i1].sy - pts[i0].sy) * alpha,
    };
  };

  const startPt = pts[0] || { sx: VIEW_W / 2, sy: VIEW_H / 2 };
  const player = racers.find((r) => r.id === followRacerId) || racers[0];
  const totalMeters = track.lapLengthMeters * track.totalLaps;
  const remainingMeters = player
    ? Math.max(0, Math.round((1 - Math.min(1, player.progress / track.totalLaps)) * totalMeters))
    : totalMeters;

  return (
    <div className="bg-slate-900/90 border border-slate-700/90 rounded-xl p-2 sm:p-2.5 text-white shadow-lg w-[148px] sm:w-[172px] select-none pointer-events-none">
      <div className="flex items-center justify-between gap-1 text-[10px] mb-1">
        <span className="font-bold text-amber-400 truncate">Lv.{track.level || 1} แผนที่สนาม</span>
        <span className="font-mono-num text-sky-300 shrink-0">เหลือ {remainingMeters}m</span>
      </div>

      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="w-full h-auto block bg-slate-950/70 rounded-lg border border-slate-800"
        aria-label={`แผนที่สนาม ${track.nameTh}`}
      >
        {/* Base Track Border & Asphalt */}
        <path
          d={fullPath}
          fill="none"
          stroke="#475569"
          strokeWidth={7.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d={fullPath}
          fill="none"
          stroke="#1E293B"
          strokeWidth={4.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Optimal Boost Zones (Green) & Danger Zones (Rose) */}
        {optimalSegments && (
          <path
            d={optimalSegments}
            fill="none"
            stroke="#10B981"
            strokeWidth={3}
            strokeLinecap="round"
          />
        )}
        {dangerSegments && (
          <path
            d={dangerSegments}
            fill="none"
            stroke="#F43F5E"
            strokeWidth={2.6}
            strokeLinecap="round"
          />
        )}

        {/* Start/Finish Marker */}
        <circle cx={startPt.sx} cy={startPt.sy} r={3.5} fill="#FACC15" stroke="#0F172A" strokeWidth={1.2} />

        {/* Racer Dots (Ghost/Rivals first, Player on top) */}
        {[...racers]
          .sort((a, b) => (a.id === followRacerId ? 1 : b.id === followRacerId ? -1 : 0))
          .map((r) => {
            const p = getPointAtProgress(r.progress);
            const isPlayer = r.id === followRacerId;
            const fill = r.isGhost
              ? '#38BDF8'
              : r.courseOut
              ? '#94A3B8'
              : r.setup.bodyColor || '#F59E0B';
            return (
              <g key={r.id}>
                {isPlayer && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={6.2}
                    fill="none"
                    stroke="#FACC15"
                    strokeWidth={1.6}
                  />
                )}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isPlayer ? 4.3 : 3.4}
                  fill={fill}
                  stroke="#FFFFFF"
                  strokeWidth={isPlayer ? 1.3 : 0.9}
                  opacity={r.isGhost ? 0.78 : 1}
                />
              </g>
            );
          })}
      </svg>

      <div className="flex items-center justify-between text-[9px] text-slate-300 mt-1 px-0.5">
        <span className="flex items-center gap-1">
          <span className="inline-block w-2 h-1.5 rounded-sm bg-emerald-500" />
          จุด Boost
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-2 h-1.5 rounded-sm bg-rose-500" />
          จุดอันตราย
        </span>
        <span className="font-mono-num text-amber-300">
          {player ? `${Math.min(100, Math.round((player.progress / track.totalLaps) * 100))}%` : '0%'}
        </span>
      </div>
    </div>
  );
}
