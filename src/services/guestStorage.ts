import { DEFAULT_CAR_SETUP, DEFAULT_OWNED_PARTS } from '../data/partsCatalog';
import { getTodayDateKey } from '../data/tracks';
import { CarSetup, DecalId, MassBalance, UserProfile } from '../types/game';

const GUEST_PROFILE_KEY = 'turbo4wd_guest_profile_v1';
const GUEST_HISTORY_KEY = 'turbo4wd_guest_history_v1';

const VALID_DECALS: DecalId[] = ['classic', 'flame', 'lightning', 'checker', 'dragon'];
const VALID_BALANCES: MassBalance[] = ['front', 'center', 'rear'];

export interface GuestRaceHistoryEntry {
  id: string;
  trackId: string;
  mode: 'practice' | 'multiplayer' | 'tournament' | 'boss' | 'custom';
  lapTimeMs: number;
  rank: number;
  coinsEarned: number;
  reputationEarned: number;
  courseOut: boolean;
  playedAt: number;
}

function sanitizeGuestName(raw: string | null | undefined): string {
  const trimmed = (raw || 'นักแข่งตัวน้อย').trim().replace(/\s+/g, ' ');
  return (trimmed || 'นักแข่งตัวน้อย').slice(0, 40);
}

function sanitizeGuestSetup(setup: Partial<CarSetup> | undefined): CarSetup {
  const s = setup || DEFAULT_CAR_SETUP;
  const decalId: DecalId = VALID_DECALS.includes(s.decalId as DecalId)
    ? (s.decalId as DecalId)
    : 'classic';
  const massBalance: MassBalance = VALID_BALANCES.includes(s.massBalance as MassBalance)
    ? (s.massBalance as MassBalance)
    : 'center';
  const rawNum = String(s.carNumber || '01')
    .replace(/[^0-9A-Za-z]/g, '')
    .slice(0, 3);

  return {
    carName: (s.carName || 'Sonic Blaze #01').trim().slice(0, 50) || 'Sonic Blaze #01',
    bodyId: String(s.bodyId || DEFAULT_CAR_SETUP.bodyId).slice(0, 50),
    bodyColor: /^#[0-9a-fA-F]{6}$/.test(s.bodyColor || '') ? String(s.bodyColor) : '#2563EB',
    motorId: String(s.motorId || DEFAULT_CAR_SETUP.motorId).slice(0, 50),
    gearId: String(s.gearId || DEFAULT_CAR_SETUP.gearId).slice(0, 50),
    tireId: String(s.tireId || DEFAULT_CAR_SETUP.tireId).slice(0, 50),
    rollerId: String(s.rollerId || DEFAULT_CAR_SETUP.rollerId).slice(0, 50),
    batteryId: String(s.batteryId || DEFAULT_CAR_SETUP.batteryId).slice(0, 50),
    decalId,
    carNumber: rawNum || '01',
    massBalance,
  };
}

function sanitizeGuestPartLevels(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 80)) {
      if (/^[a-zA-Z0-9_\-]{1,50}$/.test(k)) {
        out[k] = Math.max(1, Math.min(5, Math.floor(Number(v) || 1)));
      }
    }
  }
  return out;
}

function sanitizeGuestMissionProgress(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 10)) {
      if (/^[a-zA-Z0-9_\-]{1,40}$/.test(k)) {
        out[k] = Math.max(0, Math.min(1000, Math.floor(Number(v) || 0)));
      }
    }
  }
  return out;
}

export function createFreshGuestProfile(displayName = 'นักแข่งตัวน้อย'): UserProfile {
  const today = getTodayDateKey();
  return {
    uid: 'guest_racer',
    displayName: sanitizeGuestName(displayName),
    avatarColor: '#2563EB',
    coins: 450,
    xp: 0,
    reputation: 0,
    mathLevel: 1,
    scienceLevel: 1,
    englishLevel: 1,
    artLevel: 1,
    spatialLevel: 1,
    generalLevel: 1,
    nutritionLevel: 1,
    healthLevel: 1,
    totalWins: 0,
    totalRaces: 0,
    ownedPartIds: [...DEFAULT_OWNED_PARTS],
    partLevels: {},
    equippedSetup: { ...DEFAULT_CAR_SETUP },
    bossStage: 1,
    streakCount: 1,
    lastPlayDate: today,
    dailyMissionsDate: today,
    dailyMissionProgress: {},
    claimedMissionIds: [],
  };
}

export function normalizeGuestProfile(raw: Partial<UserProfile>): UserProfile {
  const today = getTodayDateKey();
  const sameDay = raw.dailyMissionsDate === today;

  let nextStreak = Math.max(1, Math.min(3650, Math.floor(Number(raw.streakCount) || 1)));
  if (typeof raw.lastPlayDate === 'string' && raw.lastPlayDate && raw.lastPlayDate !== today) {
    const prevMs = new Date(`${raw.lastPlayDate}T00:00:00`).getTime();
    const todayMs = new Date(`${today}T00:00:00`).getTime();
    const diffDays = Math.round((todayMs - prevMs) / 86400000);
    nextStreak = diffDays === 1 ? Math.min(3650, nextStreak + 1) : 1;
  }

  const owned =
    Array.isArray(raw.ownedPartIds) && raw.ownedPartIds.length > 0
      ? Array.from(new Set([...DEFAULT_OWNED_PARTS, ...raw.ownedPartIds.map((id) => String(id).slice(0, 50))])).slice(
          0,
          120
        )
      : [...DEFAULT_OWNED_PARTS];

  return {
    uid: 'guest_racer',
    displayName: sanitizeGuestName(raw.displayName),
    avatarColor: /^#[0-9a-fA-F]{6}$/.test(raw.avatarColor || '') ? String(raw.avatarColor) : '#2563EB',
    coins: Math.max(0, Math.min(10000000, Math.floor(Number(raw.coins) ?? 450))),
    xp: Math.max(0, Math.min(100000000, Math.floor(Number(raw.xp) || 0))),
    reputation: Math.max(0, Math.min(10000000, Math.floor(Number(raw.reputation) || 0))),
    mathLevel: Math.max(1, Math.min(6, Math.floor(Number(raw.mathLevel) || 1))),
    scienceLevel: Math.max(1, Math.min(6, Math.floor(Number(raw.scienceLevel) || 1))),
    englishLevel: Math.max(1, Math.min(6, Math.floor(Number(raw.englishLevel) || 1))),
    artLevel: Math.max(1, Math.min(6, Math.floor(Number(raw.artLevel) || 1))),
    spatialLevel: Math.max(1, Math.min(6, Math.floor(Number(raw.spatialLevel) || 1))),
    generalLevel: Math.max(1, Math.min(6, Math.floor(Number(raw.generalLevel) || 1))),
    nutritionLevel: Math.max(1, Math.min(6, Math.floor(Number(raw.nutritionLevel) || 1))),
    healthLevel: Math.max(1, Math.min(6, Math.floor(Number(raw.healthLevel) || 1))),
    totalWins: Math.max(0, Math.min(100000, Math.floor(Number(raw.totalWins) || 0))),
    totalRaces: Math.max(0, Math.min(100000, Math.floor(Number(raw.totalRaces) || 0))),
    ownedPartIds: owned,
    partLevels: sanitizeGuestPartLevels(raw.partLevels),
    equippedSetup: sanitizeGuestSetup(raw.equippedSetup),
    bossStage: Math.max(1, Math.min(8, Math.floor(Number(raw.bossStage) || 1))),
    streakCount: nextStreak,
    lastPlayDate: today,
    dailyMissionsDate: today,
    dailyMissionProgress: sameDay ? sanitizeGuestMissionProgress(raw.dailyMissionProgress) : {},
    claimedMissionIds:
      sameDay && Array.isArray(raw.claimedMissionIds)
        ? Array.from(new Set(raw.claimedMissionIds.map((s) => String(s).slice(0, 40)))).slice(0, 10)
        : [],
  };
}

export function loadOrCreateGuestProfile(): {
  profile: UserProfile;
  isReturning: boolean;
  savedAt: number | null;
} {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { profile: createFreshGuestProfile(), isReturning: false, savedAt: null };
    }
    const raw = window.localStorage.getItem(GUEST_PROFILE_KEY);
    if (!raw) {
      const fresh = createFreshGuestProfile();
      const ts = saveGuestProfile(fresh);
      return { profile: fresh, isReturning: false, savedAt: ts };
    }
    const parsed = JSON.parse(raw) as { profile?: Partial<UserProfile>; savedAt?: number } | Partial<UserProfile>;
    const rawProfile =
      parsed && typeof parsed === 'object' && 'profile' in parsed && parsed.profile
        ? parsed.profile
        : (parsed as Partial<UserProfile>);
    const savedAt =
      parsed && typeof parsed === 'object' && 'savedAt' in parsed && typeof parsed.savedAt === 'number'
        ? parsed.savedAt
        : null;
    const normalized = normalizeGuestProfile(rawProfile || {});
    const isReturning = hasSubstantialGuestProgress(normalized);
    // Persist normalized/rolled-over date immediately
    const ts = saveGuestProfile(normalized);
    return { profile: normalized, isReturning, savedAt: savedAt || ts };
  } catch {
    return { profile: createFreshGuestProfile(), isReturning: false, savedAt: null };
  }
}

export function saveGuestProfile(profile: UserProfile): number {
  const now = Date.now();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const clean = normalizeGuestProfile(profile);
      window.localStorage.setItem(
        GUEST_PROFILE_KEY,
        JSON.stringify({ profile: clean, savedAt: now })
      );
    }
  } catch {
    // Ignore storage quota or restricted context errors
  }
  return now;
}

export function hasSubstantialGuestProgress(profile: UserProfile): boolean {
  return (
    profile.xp > 0 ||
    profile.reputation > 0 ||
    profile.totalRaces > 0 ||
    profile.coins !== 450 ||
    profile.ownedPartIds.length > DEFAULT_OWNED_PARTS.length ||
    Object.keys(profile.partLevels || {}).length > 0 ||
    profile.mathLevel > 1 ||
    profile.scienceLevel > 1 ||
    profile.englishLevel > 1 ||
    profile.artLevel > 1 ||
    profile.spatialLevel > 1 ||
    profile.generalLevel > 1 ||
    profile.nutritionLevel > 1 ||
    profile.healthLevel > 1 ||
    (profile.bossStage || 1) > 1
  );
}

export function loadGuestRaceHistory(): GuestRaceHistoryEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(GUEST_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GuestRaceHistoryEntry[]).slice(0, 30) : [];
  } catch {
    return [];
  }
}

export function recordGuestRaceHistory(
  entry: Omit<GuestRaceHistoryEntry, 'id' | 'playedAt'>
): GuestRaceHistoryEntry[] {
  const prev = loadGuestRaceHistory();
  const nextItem: GuestRaceHistoryEntry = {
    ...entry,
    id: `gr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    playedAt: Date.now(),
  };
  const next = [nextItem, ...prev].slice(0, 30);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore
  }
  return next;
}

export function resetGuestSave(displayName = 'นักแข่งตัวน้อย'): {
  profile: UserProfile;
  savedAt: number;
} {
  const fresh = createFreshGuestProfile(displayName);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(GUEST_HISTORY_KEY);
    }
  } catch {
    // ignore
  }
  const savedAt = saveGuestProfile(fresh);
  return { profile: fresh, savedAt };
}

export function clearGuestSaveStorage(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(GUEST_PROFILE_KEY);
      window.localStorage.removeItem(GUEST_HISTORY_KEY);
    }
  } catch {
    // ignore
  }
}
