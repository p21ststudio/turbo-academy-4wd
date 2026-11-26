import { DEFAULT_CAR_SETUP, DEFAULT_OWNED_PARTS, getPartById } from '../data/partsCatalog';
import { getCurrentWeekKey, getTodayDateKey } from '../data/tracks';
import { supabase } from '../supabase';
import {
  CarSetup,
  DailyLeaderboardEntry,
  DecalId,
  MassBalance,
  RaceHistoryRecord,
  UserProfile,
  WeeklyTournamentEntry,
} from '../types/game';

const AVATAR_PALETTE = ['#2563EB', '#EF4444', '#F59E0B', '#10B981', '#0EA5E9'];
const VALID_DECALS: DecalId[] = ['classic', 'flame', 'lightning', 'checker', 'dragon'];
const VALID_BALANCES: MassBalance[] = ['front', 'center', 'rear'];

function sanitizeName(raw: string | null | undefined, fallback: string, maxLen: number): string {
  const trimmed = (raw || fallback).trim().replace(/\s+/g, ' ');
  return (trimmed || fallback).slice(0, maxLen);
}

export function sanitizeSetup(setup: CarSetup): CarSetup {
  const decalId: DecalId = VALID_DECALS.includes(setup.decalId as DecalId)
    ? (setup.decalId as DecalId)
    : 'classic';
  const massBalance: MassBalance = VALID_BALANCES.includes(setup.massBalance as MassBalance)
    ? (setup.massBalance as MassBalance)
    : 'center';
  const rawNum = String(setup.carNumber || '01')
    .replace(/[^0-9A-Za-z]/g, '')
    .slice(0, 3);

  return {
    carName: sanitizeName(setup.carName, 'Sonic Blaze #01', 50),
    bodyId: String(setup.bodyId || DEFAULT_CAR_SETUP.bodyId).slice(0, 50),
    bodyColor: /^#[0-9a-fA-F]{6}$/.test(setup.bodyColor) ? setup.bodyColor : '#2563EB',
    motorId: String(setup.motorId || DEFAULT_CAR_SETUP.motorId).slice(0, 50),
    gearId: String(setup.gearId || DEFAULT_CAR_SETUP.gearId).slice(0, 50),
    tireId: String(setup.tireId || DEFAULT_CAR_SETUP.tireId).slice(0, 50),
    rollerId: String(setup.rollerId || DEFAULT_CAR_SETUP.rollerId).slice(0, 50),
    batteryId: String(setup.batteryId || DEFAULT_CAR_SETUP.batteryId).slice(0, 50),
    decalId,
    carNumber: rawNum || '01',
    massBalance,
  };
}

function sanitizePartLevels(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const entries = Object.entries(raw as Record<string, unknown>).slice(0, 80);
    for (const [k, v] of entries) {
      if (/^[a-zA-Z0-9_\-]{1,50}$/.test(k)) {
        out[k] = Math.max(1, Math.min(5, Math.floor(Number(v) || 1)));
      }
    }
  }
  return out;
}

function sanitizeMissionProgress(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const entries = Object.entries(raw as Record<string, unknown>).slice(0, 10);
    for (const [k, v] of entries) {
      if (/^[a-zA-Z0-9_\-]{1,40}$/.test(k)) {
        out[k] = Math.max(0, Math.min(1000, Math.floor(Number(v) || 0)));
      }
    }
  }
  return out;
}

function rowToUserProfile(d: Record<string, unknown>): UserProfile {
  const today = getTodayDateKey();
  const sameDay = d.daily_missions_date === today;
  const owned = Array.isArray(d.owned_part_ids) && d.owned_part_ids.length > 0
    ? (d.owned_part_ids as string[])
    : [...DEFAULT_OWNED_PARTS];

  return {
    uid: String(d.uid || ''),
    displayName: String(d.display_name || 'Racer Kid'),
    avatarColor: String(d.avatar_color || '#2563EB'),
    coins: Number(d.coins) || 0,
    xp: Number(d.xp) || 0,
    reputation: Math.max(0, Math.min(10000000, Math.floor(Number(d.reputation) || 0))),
    mathLevel: Math.max(1, Math.min(6, Number(d.math_level) || 1)),
    scienceLevel: Math.max(1, Math.min(6, Number(d.science_level) || 1)),
    englishLevel: Math.max(1, Math.min(6, Number(d.english_level) || 1)),
    artLevel: Math.max(1, Math.min(6, Number(d.art_level) || 1)),
    spatialLevel: Math.max(1, Math.min(6, Number(d.spatial_level) || 1)),
    generalLevel: Math.max(1, Math.min(6, Number(d.general_level) || 1)),
    nutritionLevel: Math.max(1, Math.min(6, Number(d.nutrition_level) || 1)),
    healthLevel: Math.max(1, Math.min(6, Number(d.health_level) || 1)),
    totalWins: Number(d.total_wins) || 0,
    totalRaces: Number(d.total_races) || 0,
    ownedPartIds: owned,
    partLevels: sanitizePartLevels(d.part_levels),
    equippedSetup: sanitizeSetup((d.equipped_setup as CarSetup) || DEFAULT_CAR_SETUP),
    bossStage: Math.max(1, Math.min(10, Number(d.boss_stage) || 1)),
    streakCount: Math.max(0, Number(d.streak_count) || 1),
    lastPlayDate: String(d.last_play_date || today).slice(0, 10),
    dailyMissionsDate: today,
    dailyMissionProgress: sameDay ? sanitizeMissionProgress(d.daily_mission_progress) : {},
    claimedMissionIds:
      sameDay && Array.isArray(d.claimed_mission_ids)
        ? (d.claimed_mission_ids as string[]).slice(0, 10)
        : [],
  };
}

export async function ensureUserProfile(
  uid: string,
  displayName?: string | null,
  seedFromGuest?: UserProfile | null
): Promise<UserProfile> {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED');
  const today = getTodayDateKey();

  const { data: existing, error: fetchErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('uid', uid)
    .maybeSingle();

  if (fetchErr) throw fetchErr;

  if (existing) {
    const normalized = rowToUserProfile(existing as Record<string, unknown>);
    const isNewDay =
      existing.last_play_date !== today || existing.daily_missions_date !== today;

    if (isNewDay) {
      let nextStreak = normalized.streakCount || 1;
      if (
        typeof existing.last_play_date === 'string' &&
        existing.last_play_date &&
        existing.last_play_date !== today
      ) {
        const prevMs = new Date(`${existing.last_play_date}T00:00:00`).getTime();
        const todayMs = new Date(`${today}T00:00:00`).getTime();
        const diffDays = Math.round((todayMs - prevMs) / 86400000);
        nextStreak = diffDays === 1 ? Math.min(3650, nextStreak + 1) : 1;
      }
      normalized.streakCount = nextStreak;
      normalized.lastPlayDate = today;

      const { error: updErr } = await supabase
        .from('profiles')
        .update({
          streak_count: nextStreak,
          last_play_date: today,
          daily_missions_date: today,
          daily_mission_progress: normalized.dailyMissionProgress,
          claimed_mission_ids: normalized.claimedMissionIds,
          updated_at: new Date().toISOString(),
        })
        .eq('uid', uid);

      if (updErr) throw updErr;
    }

    return normalized;
  }

  const color = AVATAR_PALETTE[uid.charCodeAt(0) % AVATAR_PALETTE.length];
  const cleanName = sanitizeName(
    seedFromGuest && seedFromGuest.displayName !== 'นักแข่งตัวน้อย'
      ? seedFromGuest.displayName
      : displayName,
    'Racer Kid',
    40
  );
  const initialSetup = sanitizeSetup(seedFromGuest?.equippedSetup || DEFAULT_CAR_SETUP);
  const ownedSeed =
    seedFromGuest?.ownedPartIds && seedFromGuest.ownedPartIds.length > 0
      ? Array.from(new Set([...DEFAULT_OWNED_PARTS, ...seedFromGuest.ownedPartIds])).slice(0, 120)
      : [...DEFAULT_OWNED_PARTS];
  const partLevelsSeed = sanitizePartLevels(seedFromGuest?.partLevels);
  const sameDaySeed = seedFromGuest?.dailyMissionsDate === today;
  const missionProgSeed = sameDaySeed
    ? sanitizeMissionProgress(seedFromGuest?.dailyMissionProgress)
    : {};
  const claimedSeed =
    sameDaySeed && Array.isArray(seedFromGuest?.claimedMissionIds)
      ? Array.from(new Set(seedFromGuest.claimedMissionIds.map((s) => String(s).slice(0, 40)))).slice(
          0,
          10
        )
      : [];

  const initialValues: UserProfile = {
    uid,
    displayName: cleanName,
    avatarColor: color,
    coins: seedFromGuest
      ? Math.max(0, Math.min(10000000, Math.floor(seedFromGuest.coins)))
      : 450,
    xp: seedFromGuest ? Math.max(0, Math.min(100000000, Math.floor(seedFromGuest.xp))) : 0,
    reputation: seedFromGuest
      ? Math.max(0, Math.min(10000000, Math.floor(seedFromGuest.reputation || 0)))
      : 0,
    mathLevel: seedFromGuest ? Math.max(1, Math.min(6, Math.floor(seedFromGuest.mathLevel))) : 1,
    scienceLevel: seedFromGuest
      ? Math.max(1, Math.min(6, Math.floor(seedFromGuest.scienceLevel)))
      : 1,
    englishLevel: seedFromGuest
      ? Math.max(1, Math.min(6, Math.floor(seedFromGuest.englishLevel)))
      : 1,
    artLevel: seedFromGuest ? Math.max(1, Math.min(6, Math.floor(seedFromGuest.artLevel))) : 1,
    spatialLevel: seedFromGuest
      ? Math.max(1, Math.min(6, Math.floor(seedFromGuest.spatialLevel)))
      : 1,
    generalLevel: seedFromGuest
      ? Math.max(1, Math.min(6, Math.floor(seedFromGuest.generalLevel)))
      : 1,
    nutritionLevel: seedFromGuest
      ? Math.max(1, Math.min(6, Math.floor(seedFromGuest.nutritionLevel)))
      : 1,
    healthLevel: seedFromGuest ? Math.max(1, Math.min(6, Math.floor(seedFromGuest.healthLevel))) : 1,
    totalWins: seedFromGuest ? Math.max(0, Math.min(100000, Math.floor(seedFromGuest.totalWins))) : 0,
    totalRaces: seedFromGuest
      ? Math.max(0, Math.min(100000, Math.floor(seedFromGuest.totalRaces)))
      : 0,
    ownedPartIds: ownedSeed,
    partLevels: partLevelsSeed,
    equippedSetup: initialSetup,
    bossStage: seedFromGuest ? Math.max(1, Math.min(10, Math.floor(seedFromGuest.bossStage || 1))) : 1,
    streakCount: seedFromGuest
      ? Math.max(1, Math.min(3650, Math.floor(seedFromGuest.streakCount || 1)))
      : 1,
    lastPlayDate: today,
    dailyMissionsDate: today,
    dailyMissionProgress: missionProgSeed,
    claimedMissionIds: claimedSeed,
  };

  const { error: insErr } = await supabase.from('profiles').insert({
    uid: initialValues.uid,
    display_name: initialValues.displayName,
    avatar_color: initialValues.avatarColor,
    coins: initialValues.coins,
    xp: initialValues.xp,
    reputation: initialValues.reputation,
    math_level: initialValues.mathLevel,
    science_level: initialValues.scienceLevel,
    english_level: initialValues.englishLevel,
    art_level: initialValues.artLevel,
    spatial_level: initialValues.spatialLevel,
    general_level: initialValues.generalLevel,
    nutrition_level: initialValues.nutritionLevel,
    health_level: initialValues.healthLevel,
    total_wins: initialValues.totalWins,
    total_races: initialValues.totalRaces,
    owned_part_ids: initialValues.ownedPartIds,
    part_levels: initialValues.partLevels,
    equipped_setup: initialValues.equippedSetup,
    boss_stage: initialValues.bossStage,
    streak_count: initialValues.streakCount,
    last_play_date: initialValues.lastPlayDate,
    daily_missions_date: initialValues.dailyMissionsDate,
    daily_mission_progress: initialValues.dailyMissionProgress,
    claimed_mission_ids: initialValues.claimedMissionIds,
  });

  if (insErr) throw insErr;
  return initialValues;
}

export function subscribeUserProfile(
  uid: string,
  onChange: (profile: UserProfile) => void,
  onError?: (err: Error) => void
): () => void {
  const client = supabase;
  if (!client) return () => {};

  const channel = client
    .channel(`profile:${uid}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'profiles',
        filter: `uid=eq.${uid}`,
      },
      (payload) => {
        if (payload.new && typeof payload.new === 'object') {
          onChange(rowToUserProfile(payload.new as Record<string, unknown>));
        }
      }
    )
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' && onError) {
        onError(new Error('Supabase realtime profile subscription error'));
      }
    });

  return () => {
    void client.removeChannel(channel);
  };
}

export async function updateUserProfileFields(
  uid: string,
  patch: Partial<Omit<UserProfile, 'uid'>>
): Promise<void> {
  if (!supabase) return;
  const cleanPatch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (patch.displayName !== undefined) {
    cleanPatch.display_name = sanitizeName(patch.displayName, 'Racer Kid', 40);
  }
  if (patch.avatarColor !== undefined) {
    cleanPatch.avatar_color = /^#[0-9a-fA-F]{6}$/.test(patch.avatarColor)
      ? patch.avatarColor
      : '#2563EB';
  }
  if (patch.coins !== undefined) {
    cleanPatch.coins = Math.max(0, Math.min(10000000, Math.floor(patch.coins)));
  }
  if (patch.xp !== undefined) {
    cleanPatch.xp = Math.max(0, Math.min(100000000, Math.floor(patch.xp)));
  }
  if (patch.reputation !== undefined) {
    cleanPatch.reputation = Math.max(0, Math.min(10000000, Math.floor(patch.reputation)));
  }
  if (patch.mathLevel !== undefined) {
    cleanPatch.math_level = Math.max(1, Math.min(6, Math.floor(patch.mathLevel)));
  }
  if (patch.scienceLevel !== undefined) {
    cleanPatch.science_level = Math.max(1, Math.min(6, Math.floor(patch.scienceLevel)));
  }
  if (patch.englishLevel !== undefined) {
    cleanPatch.english_level = Math.max(1, Math.min(6, Math.floor(patch.englishLevel)));
  }
  if (patch.artLevel !== undefined) {
    cleanPatch.art_level = Math.max(1, Math.min(6, Math.floor(patch.artLevel)));
  }
  if (patch.spatialLevel !== undefined) {
    cleanPatch.spatial_level = Math.max(1, Math.min(6, Math.floor(patch.spatialLevel)));
  }
  if (patch.generalLevel !== undefined) {
    cleanPatch.general_level = Math.max(1, Math.min(6, Math.floor(patch.generalLevel)));
  }
  if (patch.nutritionLevel !== undefined) {
    cleanPatch.nutrition_level = Math.max(1, Math.min(6, Math.floor(patch.nutritionLevel)));
  }
  if (patch.healthLevel !== undefined) {
    cleanPatch.health_level = Math.max(1, Math.min(6, Math.floor(patch.healthLevel)));
  }
  if (patch.totalWins !== undefined) {
    cleanPatch.total_wins = Math.max(0, Math.min(100000, Math.floor(patch.totalWins)));
  }
  if (patch.totalRaces !== undefined) {
    cleanPatch.total_races = Math.max(0, Math.min(100000, Math.floor(patch.totalRaces)));
  }
  if (patch.ownedPartIds !== undefined) {
    cleanPatch.owned_part_ids = Array.from(new Set(patch.ownedPartIds)).slice(0, 120);
  }
  if (patch.partLevels !== undefined) {
    cleanPatch.part_levels = sanitizePartLevels(patch.partLevels);
  }
  if (patch.equippedSetup !== undefined) {
    cleanPatch.equipped_setup = sanitizeSetup(patch.equippedSetup);
  }
  if (patch.bossStage !== undefined) {
    cleanPatch.boss_stage = Math.max(1, Math.min(10, Math.floor(patch.bossStage)));
  }
  if (patch.streakCount !== undefined) {
    cleanPatch.streak_count = Math.max(0, Math.min(3650, Math.floor(patch.streakCount)));
  }
  if (patch.lastPlayDate !== undefined) {
    cleanPatch.last_play_date = String(patch.lastPlayDate).slice(0, 10);
  }
  if (patch.dailyMissionsDate !== undefined) {
    cleanPatch.daily_missions_date = String(patch.dailyMissionsDate).slice(0, 10);
  }
  if (patch.dailyMissionProgress !== undefined) {
    cleanPatch.daily_mission_progress = sanitizeMissionProgress(patch.dailyMissionProgress);
  }
  if (patch.claimedMissionIds !== undefined) {
    cleanPatch.claimed_mission_ids = Array.from(new Set(patch.claimedMissionIds))
      .map((s) => String(s).slice(0, 40))
      .slice(0, 10);
  }

  const { error } = await supabase.from('profiles').update(cleanPatch).eq('uid', uid);
  if (error) throw error;
}

export async function recordRaceResultToCloud(
  profile: UserProfile,
  opts: {
    trackId: string;
    mode: 'practice' | 'multiplayer' | 'tournament' | 'boss' | 'custom';
    lapTimeMs: number;
    rank: number;
    coinsEarned: number;
    reputationEarned?: number;
    courseOut: boolean;
    extraPatch?: Partial<Omit<UserProfile, 'uid'>>;
  }
): Promise<void> {
  if (!supabase) return;
  const uid = profile.uid;
  const clampedLap = Math.max(3000, Math.min(600000, Math.round(opts.lapTimeMs)));
  const clampedCoins = Math.max(0, Math.min(5000, Math.round(opts.coinsEarned)));
  const clampedRank = Math.max(1, Math.min(8, Math.round(opts.rank)));

  const { error: histErr } = await supabase.from('race_history').insert({
    uid,
    track_id: opts.trackId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 40) || 'custom_track',
    mode: opts.mode,
    lap_time_ms: clampedLap,
    rank: clampedRank,
    coins_earned: clampedCoins,
    course_out: opts.courseOut,
  });
  if (histErr) throw histErr;

  const won =
    (opts.mode === 'multiplayer' || opts.mode === 'boss') &&
    clampedRank === 1 &&
    !opts.courseOut;
  const defaultRep = opts.courseOut ? 2 : 12 + (won ? 20 : 0);
  const clampedRep = Math.max(0, Math.min(1000, Math.round(opts.reputationEarned ?? defaultRep)));

  await updateUserProfileFields(uid, {
    coins: profile.coins + clampedCoins,
    xp: profile.xp + (opts.courseOut ? 10 : 40 + (won ? 50 : 0)),
    reputation: (profile.reputation || 0) + clampedRep,
    totalRaces: profile.totalRaces + 1,
    totalWins: profile.totalWins + (won ? 1 : 0),
    ...opts.extraPatch,
  });

  if (opts.courseOut) return;

  const dateKey = getTodayDateKey();
  const pointsGain =
    (opts.mode === 'multiplayer'
      ? (5 - Math.min(4, clampedRank)) * 120
      : opts.mode === 'boss'
      ? 140
      : 60) + clampedCoins;

  const { data: prevDaily, error: dailySelErr } = await supabase
    .from('daily_leaderboards')
    .select('daily_points, best_lap_ms, wins')
    .eq('date_key', dateKey)
    .eq('uid', uid)
    .maybeSingle();
  if (dailySelErr) throw dailySelErr;

  const { error: dailyUpsertErr } = await supabase.from('daily_leaderboards').upsert(
    {
      date_key: dateKey,
      uid,
      racer_name: sanitizeName(profile.displayName, 'Racer Kid', 40),
      car_name: sanitizeName(profile.equippedSetup.carName, 'Sonic Blaze #01', 50),
      body_color: profile.equippedSetup.bodyColor,
      daily_points: Math.min(100000, (prevDaily?.daily_points || 0) + pointsGain),
      best_lap_ms: prevDaily?.best_lap_ms
        ? Math.min(prevDaily.best_lap_ms, clampedLap)
        : clampedLap,
      wins: Math.min(500, (prevDaily?.wins || 0) + (won ? 1 : 0)),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'date_key,uid' }
  );
  if (dailyUpsertErr) throw dailyUpsertErr;

  if (opts.mode === 'tournament') {
    const weekKey = getCurrentWeekKey();
    const motorName = getPartById(profile.equippedSetup.motorId).name.slice(0, 50);
    const gearName = getPartById(profile.equippedSetup.gearId).name.slice(0, 40);
    const tourneyScore = Math.max(100, Math.min(100000, Math.round(12000000 / clampedLap)));

    const { data: prevTourney, error: tourneySelErr } = await supabase
      .from('weekly_tournaments')
      .select('best_lap_ms, score, attempts')
      .eq('week_key', weekKey)
      .eq('uid', uid)
      .maybeSingle();
    if (tourneySelErr) throw tourneySelErr;

    const { error: tourneyUpsertErr } = await supabase.from('weekly_tournaments').upsert(
      {
        week_key: weekKey,
        uid,
        racer_name: sanitizeName(profile.displayName, 'Racer Kid', 40),
        car_name: sanitizeName(profile.equippedSetup.carName, 'Sonic Blaze #01', 50),
        motor_name: motorName,
        gear_name: gearName,
        best_lap_ms: prevTourney?.best_lap_ms
          ? Math.min(prevTourney.best_lap_ms, clampedLap)
          : clampedLap,
        score: Math.max(prevTourney?.score || 0, tourneyScore),
        attempts: Math.min(500, (prevTourney?.attempts || 0) + 1),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'week_key,uid' }
    );
    if (tourneyUpsertErr) throw tourneyUpsertErr;
  }
}

export function subscribeDailyLeaderboard(
  dateKey: string,
  onData: (entries: DailyLeaderboardEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const client = supabase;
  if (!client) return () => {};
  let active = true;

  const fetchEntries = async () => {
    const { data, error } = await client
      .from('daily_leaderboards')
      .select('*')
      .eq('date_key', dateKey)
      .order('daily_points', { ascending: false })
      .limit(20);

    if (!active) return;
    if (error) {
      if (onError) onError(new Error(error.message));
      return;
    }

    const mapped: DailyLeaderboardEntry[] = (data || []).map((d) => ({
      uid: String(d.uid),
      dateKey: String(d.date_key),
      racerName: String(d.racer_name),
      carName: String(d.car_name),
      bodyColor: String(d.body_color),
      dailyPoints: Number(d.daily_points) || 0,
      bestLapMs: Number(d.best_lap_ms) || 0,
      wins: Number(d.wins) || 0,
    }));
    onData(mapped);
  };

  void fetchEntries();

  const channel = client
    .channel(`daily_lb:${dateKey}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'daily_leaderboards',
        filter: `date_key=eq.${dateKey}`,
      },
      () => {
        void fetchEntries();
      }
    )
    .subscribe();

  return () => {
    active = false;
    void client.removeChannel(channel);
  };
}

export function subscribeWeeklyTournament(
  weekKey: string,
  onData: (entries: WeeklyTournamentEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const client = supabase;
  if (!client) return () => {};
  let active = true;

  const fetchEntries = async () => {
    const { data, error } = await client
      .from('weekly_tournaments')
      .select('*')
      .eq('week_key', weekKey)
      .order('best_lap_ms', { ascending: true })
      .limit(20);

    if (!active) return;
    if (error) {
      if (onError) onError(new Error(error.message));
      return;
    }

    const mapped: WeeklyTournamentEntry[] = (data || []).map((d) => ({
      uid: String(d.uid),
      weekKey: String(d.week_key),
      racerName: String(d.racer_name),
      carName: String(d.car_name),
      motorName: String(d.motor_name),
      gearName: String(d.gear_name),
      bestLapMs: Number(d.best_lap_ms) || 0,
      score: Number(d.score) || 0,
      attempts: Number(d.attempts) || 1,
    }));
    onData(mapped);
  };

  void fetchEntries();

  const channel = client
    .channel(`weekly_tourney:${weekKey}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'weekly_tournaments',
        filter: `week_key=eq.${weekKey}`,
      },
      () => {
        void fetchEntries();
      }
    )
    .subscribe();

  return () => {
    active = false;
    void client.removeChannel(channel);
  };
}

export function subscribeRaceHistory(
  uid: string,
  onData: (records: RaceHistoryRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const client = supabase;
  if (!client) return () => {};
  let active = true;

  const fetchRecords = async () => {
    const { data, error } = await client
      .from('race_history')
      .select('*')
      .eq('uid', uid)
      .order('created_at', { ascending: false })
      .limit(20);

    if (!active) return;
    if (error) {
      if (onError) onError(new Error(error.message));
      return;
    }

    const mapped: RaceHistoryRecord[] = (data || []).map((d) => ({
      id: String(d.id),
      uid: String(d.uid),
      trackId: String(d.track_id),
      mode: d.mode as RaceHistoryRecord['mode'],
      lapTimeMs: Number(d.lap_time_ms) || 0,
      rank: Number(d.rank) || 1,
      coinsEarned: Number(d.coins_earned) || 0,
      courseOut: Boolean(d.course_out),
    }));
    onData(mapped);
  };

  void fetchRecords();

  return () => {
    active = false;
  };
}
