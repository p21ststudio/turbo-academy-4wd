import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { DEFAULT_CAR_SETUP, DEFAULT_OWNED_PARTS, getPartById } from '../data/partsCatalog';
import { getCurrentWeekKey, getTodayDateKey } from '../data/tracks';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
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
        const lvl = Math.max(1, Math.min(5, Math.floor(Number(v) || 1)));
        out[k] = lvl;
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

function normalizeUserProfile(d: Record<string, unknown>): UserProfile {
  const today = getTodayDateKey();
  const sameDay = d.dailyMissionsDate === today;
  return {
    uid: String(d.uid || ''),
    displayName: String(d.displayName || 'Racer Kid'),
    avatarColor: String(d.avatarColor || '#2563EB'),
    coins: Number(d.coins) || 0,
    xp: Number(d.xp) || 0,
    reputation: Math.max(0, Math.min(10000000, Math.floor(Number(d.reputation) || 0))),
    mathLevel: Math.max(1, Math.min(6, Number(d.mathLevel) || 1)),
    scienceLevel: Math.max(1, Math.min(6, Number(d.scienceLevel) || 1)),
    englishLevel: Math.max(1, Math.min(6, Number(d.englishLevel) || 1)),
    artLevel: Math.max(1, Math.min(6, Number(d.artLevel) || 1)),
    spatialLevel: Math.max(1, Math.min(6, Number(d.spatialLevel) || 1)),
    generalLevel: Math.max(1, Math.min(6, Number(d.generalLevel) || 1)),
    nutritionLevel: Math.max(1, Math.min(6, Number(d.nutritionLevel) || 1)),
    healthLevel: Math.max(1, Math.min(6, Number(d.healthLevel) || 1)),
    totalWins: Number(d.totalWins) || 0,
    totalRaces: Number(d.totalRaces) || 0,
    ownedPartIds: Array.isArray(d.ownedPartIds) && d.ownedPartIds.length > 0
      ? (d.ownedPartIds as string[])
      : [...DEFAULT_OWNED_PARTS],
    partLevels: sanitizePartLevels(d.partLevels),
    equippedSetup: sanitizeSetup((d.equippedSetup as CarSetup) || DEFAULT_CAR_SETUP),
    bossStage: Math.max(1, Math.min(10, Number(d.bossStage) || 1)),
    streakCount: Math.max(0, Number(d.streakCount) || 1),
    lastPlayDate: String(d.lastPlayDate || today).slice(0, 10),
    dailyMissionsDate: today,
    dailyMissionProgress: sameDay ? sanitizeMissionProgress(d.dailyMissionProgress) : {},
    claimedMissionIds:
      sameDay && Array.isArray(d.claimedMissionIds)
        ? (d.claimedMissionIds as string[]).slice(0, 10)
        : [],
  };
}

export async function ensureUserProfile(
  uid: string,
  displayName?: string | null,
  seedFromGuest?: UserProfile | null
): Promise<UserProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const today = getTodayDateKey();
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      const normalized = normalizeUserProfile(data);

      // Migrate missing fields or rollover daily missions/streak on new day
      const needsMigration =
        data.reputation === undefined ||
        data.artLevel === undefined ||
        data.spatialLevel === undefined ||
        data.generalLevel === undefined ||
        data.nutritionLevel === undefined ||
        data.healthLevel === undefined ||
        data.partLevels === undefined ||
        data.bossStage === undefined ||
        data.streakCount === undefined ||
        data.lastPlayDate === undefined ||
        data.dailyMissionsDate === undefined ||
        data.dailyMissionProgress === undefined ||
        data.claimedMissionIds === undefined;

      const isNewDay = data.lastPlayDate !== today || data.dailyMissionsDate !== today;
      if (needsMigration || isNewDay) {
        let nextStreak = normalized.streakCount || 1;
        if (typeof data.lastPlayDate === 'string' && data.lastPlayDate && data.lastPlayDate !== today) {
          const prevMs = new Date(`${data.lastPlayDate}T00:00:00`).getTime();
          const todayMs = new Date(`${today}T00:00:00`).getTime();
          const diffDays = Math.round((todayMs - prevMs) / 86400000);
          nextStreak = diffDays === 1 ? Math.min(3650, nextStreak + 1) : 1;
        }
        normalized.streakCount = nextStreak;
        normalized.lastPlayDate = today;

        await updateDoc(ref, {
          reputation: normalized.reputation,
          artLevel: normalized.artLevel,
          spatialLevel: normalized.spatialLevel,
          generalLevel: normalized.generalLevel,
          nutritionLevel: normalized.nutritionLevel,
          healthLevel: normalized.healthLevel,
          partLevels: normalized.partLevels,
          equippedSetup: normalized.equippedSetup,
          bossStage: normalized.bossStage,
          streakCount: nextStreak,
          lastPlayDate: today,
          dailyMissionsDate: today,
          dailyMissionProgress: normalized.dailyMissionProgress,
          claimedMissionIds: normalized.claimedMissionIds,
          updatedAt: serverTimestamp(),
        });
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
      healthLevel: seedFromGuest
        ? Math.max(1, Math.min(6, Math.floor(seedFromGuest.healthLevel)))
        : 1,
      totalWins: seedFromGuest
        ? Math.max(0, Math.min(100000, Math.floor(seedFromGuest.totalWins)))
        : 0,
      totalRaces: seedFromGuest
        ? Math.max(0, Math.min(100000, Math.floor(seedFromGuest.totalRaces)))
        : 0,
      ownedPartIds: ownedSeed,
      partLevels: partLevelsSeed,
      equippedSetup: initialSetup,
      bossStage: seedFromGuest
        ? Math.max(1, Math.min(10, Math.floor(seedFromGuest.bossStage || 1)))
        : 1,
      streakCount: seedFromGuest
        ? Math.max(1, Math.min(3650, Math.floor(seedFromGuest.streakCount || 1)))
        : 1,
      lastPlayDate: today,
      dailyMissionsDate: today,
      dailyMissionProgress: missionProgSeed,
      claimedMissionIds: claimedSeed,
    };

    await setDoc(ref, {
      ...initialValues,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return initialValues;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onChange: (profile: UserProfile) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (snap.exists()) {
        onChange(normalizeUserProfile(snap.data() as Record<string, unknown>));
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function updateUserProfileFields(
  uid: string,
  patch: Partial<Omit<UserProfile, 'uid'>>
): Promise<void> {
  const path = `users/${uid}`;
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (patch.displayName !== undefined) {
    cleanPatch.displayName = sanitizeName(patch.displayName, 'Racer Kid', 40);
  }
  if (patch.avatarColor !== undefined) {
    cleanPatch.avatarColor = /^#[0-9a-fA-F]{6}$/.test(patch.avatarColor)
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
    cleanPatch.mathLevel = Math.max(1, Math.min(6, Math.floor(patch.mathLevel)));
  }
  if (patch.scienceLevel !== undefined) {
    cleanPatch.scienceLevel = Math.max(1, Math.min(6, Math.floor(patch.scienceLevel)));
  }
  if (patch.englishLevel !== undefined) {
    cleanPatch.englishLevel = Math.max(1, Math.min(6, Math.floor(patch.englishLevel)));
  }
  if (patch.artLevel !== undefined) {
    cleanPatch.artLevel = Math.max(1, Math.min(6, Math.floor(patch.artLevel)));
  }
  if (patch.spatialLevel !== undefined) {
    cleanPatch.spatialLevel = Math.max(1, Math.min(6, Math.floor(patch.spatialLevel)));
  }
  if (patch.generalLevel !== undefined) {
    cleanPatch.generalLevel = Math.max(1, Math.min(6, Math.floor(patch.generalLevel)));
  }
  if (patch.nutritionLevel !== undefined) {
    cleanPatch.nutritionLevel = Math.max(1, Math.min(6, Math.floor(patch.nutritionLevel)));
  }
  if (patch.healthLevel !== undefined) {
    cleanPatch.healthLevel = Math.max(1, Math.min(6, Math.floor(patch.healthLevel)));
  }
  if (patch.totalWins !== undefined) {
    cleanPatch.totalWins = Math.max(0, Math.min(100000, Math.floor(patch.totalWins)));
  }
  if (patch.totalRaces !== undefined) {
    cleanPatch.totalRaces = Math.max(0, Math.min(100000, Math.floor(patch.totalRaces)));
  }
  if (patch.ownedPartIds !== undefined) {
    cleanPatch.ownedPartIds = Array.from(new Set(patch.ownedPartIds)).slice(0, 120);
  }
  if (patch.partLevels !== undefined) {
    cleanPatch.partLevels = sanitizePartLevels(patch.partLevels);
  }
  if (patch.equippedSetup !== undefined) {
    cleanPatch.equippedSetup = sanitizeSetup(patch.equippedSetup);
  }
  if (patch.bossStage !== undefined) {
    cleanPatch.bossStage = Math.max(1, Math.min(10, Math.floor(patch.bossStage)));
  }
  if (patch.streakCount !== undefined) {
    cleanPatch.streakCount = Math.max(0, Math.min(3650, Math.floor(patch.streakCount)));
  }
  if (patch.lastPlayDate !== undefined) {
    cleanPatch.lastPlayDate = String(patch.lastPlayDate).slice(0, 10);
  }
  if (patch.dailyMissionsDate !== undefined) {
    cleanPatch.dailyMissionsDate = String(patch.dailyMissionsDate).slice(0, 10);
  }
  if (patch.dailyMissionProgress !== undefined) {
    cleanPatch.dailyMissionProgress = sanitizeMissionProgress(patch.dailyMissionProgress);
  }
  if (patch.claimedMissionIds !== undefined) {
    cleanPatch.claimedMissionIds = Array.from(new Set(patch.claimedMissionIds))
      .map((s) => String(s).slice(0, 40))
      .slice(0, 10);
  }

  try {
    await updateDoc(doc(db, 'users', uid), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordRaceResultToFirestore(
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
  if (!auth.currentUser) return;
  const uid = profile.uid;
  const clampedLap = Math.max(3000, Math.min(600000, Math.round(opts.lapTimeMs)));
  const clampedCoins = Math.max(0, Math.min(5000, Math.round(opts.coinsEarned)));
  const clampedRank = Math.max(1, Math.min(8, Math.round(opts.rank)));
  const raceId = `race_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const historyPath = `users/${uid}/raceHistory/${raceId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'raceHistory', raceId), {
      uid,
      trackId: opts.trackId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 40) || 'custom_track',
      mode: opts.mode,
      lapTimeMs: clampedLap,
      rank: clampedRank,
      coinsEarned: clampedCoins,
      courseOut: opts.courseOut,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, historyPath);
  }

  // Update user totals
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

  // Update Daily Leaderboard entry
  const dateKey = getTodayDateKey();
  const dailyPath = `dailyLeaderboards/${dateKey}/entries/${uid}`;
  const dailyRef = doc(db, 'dailyLeaderboards', dateKey, 'entries', uid);
  try {
    const existingSnap = await getDoc(dailyRef);
    const pointsGain =
      (opts.mode === 'multiplayer' ? (5 - Math.min(4, clampedRank)) * 120 : opts.mode === 'boss' ? 140 : 60) +
      clampedCoins;
    if (existingSnap.exists()) {
      const prev = existingSnap.data();
      await updateDoc(dailyRef, {
        racerName: sanitizeName(profile.displayName, 'Racer Kid', 40),
        carName: sanitizeName(profile.equippedSetup.carName, 'Sonic Blaze #01', 50),
        bodyColor: profile.equippedSetup.bodyColor,
        dailyPoints: Math.min(100000, (prev.dailyPoints || 0) + pointsGain),
        bestLapMs: Math.min(prev.bestLapMs || clampedLap, clampedLap),
        wins: Math.min(500, (prev.wins || 0) + (won ? 1 : 0)),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(dailyRef, {
        uid,
        dateKey,
        racerName: sanitizeName(profile.displayName, 'Racer Kid', 40),
        carName: sanitizeName(profile.equippedSetup.carName, 'Sonic Blaze #01', 50),
        bodyColor: profile.equippedSetup.bodyColor,
        dailyPoints: Math.min(100000, pointsGain),
        bestLapMs: clampedLap,
        wins: won ? 1 : 0,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, dailyPath);
  }

  // Update Weekly Tournament entry if mode === 'tournament'
  if (opts.mode === 'tournament') {
    const weekKey = getCurrentWeekKey();
    const tourneyPath = `weeklyTournaments/${weekKey}/entries/${uid}`;
    const tourneyRef = doc(db, 'weeklyTournaments', weekKey, 'entries', uid);
    const motorName = getPartById(profile.equippedSetup.motorId).name.slice(0, 50);
    const gearName = getPartById(profile.equippedSetup.gearId).name.slice(0, 40);
    const tourneyScore = Math.max(100, Math.min(100000, Math.round(12000000 / clampedLap)));

    try {
      const existingSnap = await getDoc(tourneyRef);
      if (existingSnap.exists()) {
        const prev = existingSnap.data();
        const betterLap = Math.min(prev.bestLapMs || clampedLap, clampedLap);
        const betterScore = Math.max(prev.score || 0, tourneyScore);
        await updateDoc(tourneyRef, {
          racerName: sanitizeName(profile.displayName, 'Racer Kid', 40),
          carName: sanitizeName(profile.equippedSetup.carName, 'Sonic Blaze #01', 50),
          motorName,
          gearName,
          bestLapMs: betterLap,
          score: betterScore,
          attempts: Math.min(500, (prev.attempts || 0) + 1),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(tourneyRef, {
          uid,
          weekKey,
          racerName: sanitizeName(profile.displayName, 'Racer Kid', 40),
          carName: sanitizeName(profile.equippedSetup.carName, 'Sonic Blaze #01', 50),
          motorName,
          gearName,
          bestLapMs: clampedLap,
          score: tourneyScore,
          attempts: 1,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, tourneyPath);
    }
  }
}

export function subscribeDailyLeaderboard(
  dateKey: string,
  onData: (entries: DailyLeaderboardEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `dailyLeaderboards/${dateKey}/entries`;
  const q = query(
    collection(db, 'dailyLeaderboards', dateKey, 'entries'),
    where('dailyPoints', '>=', 0),
    orderBy('dailyPoints', 'desc'),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: DailyLeaderboardEntry[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: data.uid,
          dateKey: data.dateKey,
          racerName: data.racerName,
          carName: data.carName,
          bodyColor: data.bodyColor,
          dailyPoints: data.dailyPoints,
          bestLapMs: data.bestLapMs,
          wins: data.wins,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        } else {
          throw wrapped;
        }
      }
    }
  );
}

export function subscribeWeeklyTournament(
  weekKey: string,
  onData: (entries: WeeklyTournamentEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `weeklyTournaments/${weekKey}/entries`;
  const q = query(
    collection(db, 'weeklyTournaments', weekKey, 'entries'),
    where('bestLapMs', '>=', 3000),
    orderBy('bestLapMs', 'asc'),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: WeeklyTournamentEntry[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: data.uid,
          weekKey: data.weekKey,
          racerName: data.racerName,
          carName: data.carName,
          motorName: data.motorName,
          gearName: data.gearName,
          bestLapMs: data.bestLapMs,
          score: data.score,
          attempts: data.attempts,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        } else {
          throw wrapped;
        }
      }
    }
  );
}

export function subscribeRaceHistory(
  uid: string,
  onData: (records: RaceHistoryRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/raceHistory`;
  const q = query(
    collection(db, 'users', uid, 'raceHistory'),
    where('uid', '==', uid),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: RaceHistoryRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          uid: data.uid,
          trackId: data.trackId,
          mode: data.mode,
          lapTimeMs: data.lapTimeMs,
          rank: data.rank,
          coinsEarned: data.coinsEarned,
          courseOut: data.courseOut,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        } else {
          throw wrapped;
        }
      }
    }
  );
}
