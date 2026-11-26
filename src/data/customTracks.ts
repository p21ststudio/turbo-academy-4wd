import { TrackCondition, TrackConfig } from '../types/game';
import { TRACKS } from './tracks';

export type TrackModuleId = 'straight' | 'sweep' | 'hairpin' | 'ramp' | 'chicane';

export interface TrackModuleDef {
  id: TrackModuleId;
  nameTh: string;
  shortTh: string;
  lengthMeters: number;
  cornerDelta: number;
  slopeDelta: number;
  radiusOffset: number;
  heightOffset: number;
}

export const TRACK_MODULES: TrackModuleDef[] = [
  {
    id: 'straight',
    nameTh: 'ทางตรงความเร็วสูง',
    shortTh: 'ทางตรง',
    lengthMeters: 22,
    cornerDelta: 0.02,
    slopeDelta: 0.01,
    radiusOffset: 2,
    heightOffset: 0.2,
  },
  {
    id: 'sweep',
    nameTh: 'โค้งกว้างรับแรงเหวี่ยง',
    shortTh: 'โค้งกว้าง',
    lengthMeters: 24,
    cornerDelta: 0.07,
    slopeDelta: 0.02,
    radiusOffset: 6,
    heightOffset: 0.4,
  },
  {
    id: 'hairpin',
    nameTh: 'โค้งตัว S หักศอก',
    shortTh: 'โค้ง S',
    lengthMeters: 26,
    cornerDelta: 0.14,
    slopeDelta: 0.03,
    radiusOffset: -8,
    heightOffset: 0.3,
  },
  {
    id: 'ramp',
    nameTh: 'สะพานเนินกระโดดสูง',
    shortTh: 'เนินโดด',
    lengthMeters: 25,
    cornerDelta: 0.05,
    slopeDelta: 0.16,
    radiusOffset: 0,
    heightOffset: 3.4,
  },
  {
    id: 'chicane',
    nameTh: 'ชิเคนสลับเลนเอียง',
    shortTh: 'ชิเคน',
    lengthMeters: 25,
    cornerDelta: 0.12,
    slopeDelta: 0.09,
    radiusOffset: -5,
    heightOffset: 1.6,
  },
];

const CUSTOM_TRACKS_STORAGE_KEY = 'turbo4wd_custom_tracks_v1';

const COLOR_PAIR_MAP: Record<string, string> = {
  '#2563EB': '#3B82F6',
  '#EF4444': '#DC2626',
  '#10B981': '#059669',
  '#F59E0B': '#D97706',
  '#8B5CF6': '#7C3AED',
};

export function encodeTrackCode(name: string, moduleIds: TrackModuleId[], themeColor: string): string {
  const shortMap: Record<TrackModuleId, string> = {
    straight: 'S',
    sweep: 'W',
    hairpin: 'H',
    ramp: 'R',
    chicane: 'C',
  };
  const seq = moduleIds.slice(0, 8).map((m) => shortMap[m] || 'S').join('');
  const hex = themeColor.replace('#', '').slice(0, 6) || '2563EB';
  const safeName = encodeURIComponent(name.trim().slice(0, 24) || 'Custom Track');
  return `T4WD-${seq}-${hex}-${safeName}`;
}

export function decodeTrackCode(
  code: string
): { name: string; moduleIds: TrackModuleId[]; themeColor: string } | null {
  const trimmed = code.trim();
  if (!trimmed.startsWith('T4WD-')) return null;
  const parts = trimmed.split('-');
  if (parts.length < 4) return null;
  const seqRaw = parts[1].toUpperCase();
  const hexRaw = parts[2];
  const encodedName = parts.slice(3).join('-');
  const revMap: Record<string, TrackModuleId> = {
    S: 'straight',
    W: 'sweep',
    H: 'hairpin',
    R: 'ramp',
    C: 'chicane',
  };
  const moduleIds: TrackModuleId[] = [];
  for (let i = 0; i < 8; i++) {
    const ch = seqRaw[i] || 'S';
    moduleIds.push(revMap[ch] || 'straight');
  }
  const themeColor = /^[0-9a-fA-F]{6}$/.test(hexRaw) ? `#${hexRaw}` : '#2563EB';
  let name = 'สนามสร้างเอง';
  try {
    name = decodeURIComponent(encodedName) || 'สนามสร้างเอง';
  } catch {
    name = 'สนามสร้างเอง';
  }
  return { name: name.slice(0, 32), moduleIds, themeColor };
}

export function buildCustomTrackFromModules(
  name: string,
  moduleIds: TrackModuleId[],
  themeColor = '#2563EB',
  id?: string
): TrackConfig {
  const safeMods: TrackModuleId[] = Array.from({ length: 8 }, (_, idx) => {
    const m = moduleIds[idx];
    return TRACK_MODULES.some((def) => def.id === m) ? m : 'straight';
  });

  const defs = safeMods.map((mid) => TRACK_MODULES.find((d) => d.id === mid)!);
  const lapLengthMeters = Math.max(
    160,
    defs.reduce((acc, d) => acc + d.lengthMeters, 0)
  );
  const cornerSeverity = Math.min(
    0.95,
    Math.max(0.15, Number(defs.reduce((acc, d) => acc + d.cornerDelta, 0.08).toFixed(2)))
  );
  const slopeSeverity = Math.min(
    0.95,
    Math.max(0.1, Number(defs.reduce((acc, d) => acc + d.slopeDelta, 0.05).toFixed(2)))
  );

  let condition: TrackCondition = 'balanced';
  let conditionLabel = 'สนามสร้างเองผสม';
  if (slopeSeverity >= 0.55) {
    condition = 'jump_slope';
    conditionLabel = 'เน้นเนินและทางลาด';
  } else if (cornerSeverity >= 0.6) {
    condition = 'technical';
    conditionLabel = 'เน้นโค้งเทคนิคอล';
  } else if (cornerSeverity <= 0.35 && slopeSeverity <= 0.3) {
    condition = 'high_speed';
    conditionLabel = 'เน้นความเร็วสูงสุด';
  }

  const boostZones = defs.map((d, idx) => ({
    start: idx / 8,
    end: (idx + 1) / 8,
    rating:
      d.id === 'straight'
        ? ('optimal' as const)
        : d.id === 'ramp' || d.id === 'hairpin'
        ? ('danger' as const)
        : ('caution' as const),
    labelTh:
      d.id === 'straight'
        ? 'ทางตรง (Boost ได้)'
        : d.id === 'ramp' || d.id === 'hairpin'
        ? `ช่วง${d.shortTh} (อันตราย! ห้าม Boost)`
        : `ช่วง${d.shortTh} (ระวังความเร็ว)`,
  }));
  const level = Math.min(8, Math.max(2, Math.round((cornerSeverity + slopeSeverity) * 4.2)));
  const controlDifficulty = Math.min(0.95, Number(((cornerSeverity + slopeSeverity) * 0.48).toFixed(2)));

  // Build smooth 16-point closed loop across 8 sectors
  const waypoints: Array<[number, number, number]> = [];
  const baseRadius = 30;
  for (let i = 0; i < 8; i++) {
    const def = defs[i];
    const angleMid = (i / 8) * Math.PI * 2;
    const angleEntry = angleMid - Math.PI / 16;
    const angleExit = angleMid + Math.PI / 16;

    const r1 = baseRadius + (def.id === 'hairpin' ? -7 : def.radiusOffset * 0.5);
    const r2 = baseRadius + def.radiusOffset;

    waypoints.push([
      Number((Math.cos(angleEntry) * r1).toFixed(1)),
      Number(Math.max(0.2, def.heightOffset * 0.5).toFixed(1)),
      Number((Math.sin(angleEntry) * r1 * 0.85).toFixed(1)),
    ]);
    waypoints.push([
      Number((Math.cos(angleExit) * r2).toFixed(1)),
      Number(def.heightOffset.toFixed(1)),
      Number((Math.sin(angleExit) * r2 * 0.85).toFixed(1)),
    ]);
  }

  const cleanName = name.trim().slice(0, 32) || 'สนามสร้างเอง';
  const shareCode = encodeTrackCode(cleanName, safeMods, themeColor);

  return {
    id: id || `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    nameTh: cleanName,
    level,
    themeId: 'stadium',
    condition,
    conditionLabel,
    description: `สนามกำหนดเอง 8 ช่วง (${defs.map((d) => d.shortTh).join(' → ')})`,
    lapLengthMeters,
    totalLaps: 3,
    cornerSeverity,
    slopeSeverity,
    controlDifficulty,
    boostZones,
    idealGearHint:
      condition === 'jump_slope'
        ? 'แนะนำเฟืองแรงบิด 5.0:1 / 4.2:1 และตัวถ่วงหน้ากันหลุดราง'
        : condition === 'technical'
        ? 'แนะนำโรลเลอร์ 19 มม. และจูนสมดุลกลางเข้าโค้งไว'
        : 'เหมาะกับเฟืองความเร็วสูง 3.7:1 – 3.3:1',
    themeColor,
    railColor: COLOR_PAIR_MAP[themeColor] || '#3B82F6',
    waypoints,
    isCustom: true,
    shareCode,
  };
}

export function loadSavedCustomTracks(): TrackConfig[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(CUSTOM_TRACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (t): t is TrackConfig =>
          Boolean(t && typeof t.id === 'string' && Array.isArray(t.waypoints) && t.waypoints.length >= 6)
      )
      .map((t) => ({
        ...t,
        level: t.level ?? 3,
        themeId: t.themeId ?? 'stadium',
        controlDifficulty: t.controlDifficulty ?? 0.4,
        boostZones:
          Array.isArray(t.boostZones) && t.boostZones.length > 0
            ? t.boostZones
            : [
                { start: 0, end: 0.25, rating: 'optimal', labelTh: 'ทางตรง (Boost ได้)' },
                { start: 0.25, end: 0.65, rating: 'danger', labelTh: 'โค้งและเนิน (ระวังหลุด)' },
                { start: 0.65, end: 1, rating: 'caution', labelTh: 'ช่วงเข้าเส้นชัย' },
              ],
      }));
  } catch {
    return [];
  }
}

export function saveCustomTrack(track: TrackConfig): TrackConfig[] {
  const existing = loadSavedCustomTracks().filter((t) => t.id !== track.id);
  const next = [track, ...existing].slice(0, 12);
  try {
    window.localStorage.setItem(CUSTOM_TRACKS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage limits
  }
  return next;
}

export function deleteCustomTrack(trackId: string): TrackConfig[] {
  const next = loadSavedCustomTracks().filter((t) => t.id !== trackId);
  try {
    window.localStorage.setItem(CUSTOM_TRACKS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage limits
  }
  return next;
}

export function getAnyTrackById(id: string): TrackConfig {
  const custom = loadSavedCustomTracks().find((t) => t.id === id);
  if (custom) return custom;
  return TRACKS.find((t) => t.id === id) || TRACKS[0];
}
