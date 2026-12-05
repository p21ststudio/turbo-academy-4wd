import { useCallback, useEffect, useRef, useState } from 'react';
import { DailyMissionsModal } from './components/DailyMissionsModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GarageView } from './components/GarageView';
import { GuestProfileModal } from './components/GuestProfileModal';
import { LeaderboardTournamentView } from './components/LeaderboardTournamentView';
import { MultiplayerView } from './components/MultiplayerView';
import { PracticeView } from './components/PracticeView';
import { StudyQuestView } from './components/StudyQuestView';
import { AppTab, TopBar } from './components/TopBar';
import { applyMissionProgress } from './data/missions';
import { getCurrentWeekKey, getTodayDateKey } from './data/tracks';
import {
  getDisplayNameFromAuthUser,
  isSupabaseConfigured,
  signInWithGoogle,
  signOutUser,
  supabase,
  SupabaseAuthUser,
} from './supabase';
import {
  ensureUserProfile,
  recordRaceResultToCloud,
  subscribeDailyLeaderboard,
  subscribeUserProfile,
  subscribeWeeklyTournament,
  updateUserProfileFields,
} from './services/supabaseService';
import {
  GuestRaceHistoryEntry,
  hasSubstantialGuestProgress,
  loadGuestRaceHistory,
  loadOrCreateGuestProfile,
  recordGuestRaceHistory,
  resetGuestSave,
  saveGuestProfile,
} from './services/guestStorage';
import {
  CarPart,
  CarSetup,
  DailyLeaderboardEntry,
  SubjectId,
  UserProfile,
  WeeklyTournamentEntry,
} from './types/game';
import { getPartLevel, isPartUnlockedForUser } from './utils/physics';
import { soundEngine } from './utils/sound';


function formatCloudErrorTh(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('SUPABASE_NOT_CONFIGURED')) {
    return 'ยังไม่ได้ตั้งค่า Supabase (VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY) ตอนนี้เล่นในโหมด Guest เซฟอัตโนมัติในเครื่องได้เลยครับ';
  }
  if (raw.includes('Invalid path specified in request URL') || raw.includes('Invalid URL')) {
    return 'ค่า VITE_SUPABASE_URL ไม่ถูกต้อง (ต้องเป็น Project URL รูปแบบ https://xxxx.supabase.co จากหน้า Settings > API) ตอนนี้คุณยังเล่นในโหมด Guest ได้ตามปกติครับ';
  }
  if (raw.includes('provider is not enabled') || raw.includes('Unsupported provider')) {
    return 'ยังไม่ได้เปิดใช้งาน Google Login ใน Supabase Authentication > Providers กรุณาเปิดใช้งานก่อนหรือเล่นในโหมด Guest ได้ทันที';
  }
  if (raw.includes('Failed to fetch') || raw.includes('NetworkError')) {
    return 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ Supabase ได้ในขณะนี้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
  }
  if (raw.includes('row-level security') || raw.includes('permission denied')) {
    return 'สิทธิ์การเข้าถึงข้อมูลถูกปฏิเสธ กรุณาตรวจสอบ RLS Policy หรือเข้าสู่ระบบใหม่อีกครั้ง';
  }
  return fallback;
}

function AppContent() {
  const [initialInviteRoomCode, setInitialInviteRoomCode] = useState<string | undefined>(() => {
    if (typeof window === 'undefined') return undefined;
    const raw = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase();
    return raw && /^[A-Z0-9]{4,8}$/.test(raw) ? raw : undefined;
  });
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    initialInviteRoomCode ? 'multiplayer' : 'garage'
  );
  const [showMissions, setShowMissions] = useState(false);
  const [practiceConfig, setPracticeConfig] = useState<{
    trackId?: string;
    mode: 'practice' | 'tournament';
  }>({ mode: 'practice' });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  // Unlock 16-bit SNES Web Audio BGM & SFX smoothly on first user interaction
  useEffect(() => {
    const unlock = () => {
      soundEngine.unlockFromGesture();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const [initialGuest] = useState(() => loadOrCreateGuestProfile());
  const [authUser, setAuthUser] = useState<SupabaseAuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile>(() => initialGuest.profile);
  const [guestLastSavedAt, setGuestLastSavedAt] = useState<number | null>(() => initialGuest.savedAt);
  const [guestHistory, setGuestHistory] = useState<GuestRaceHistoryEntry[]>(() =>
    loadGuestRaceHistory()
  );
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [showGuestWelcomeBanner, setShowGuestWelcomeBanner] = useState(
    () => initialGuest.isReturning
  );
  const [dailyEntries, setDailyEntries] = useState<DailyLeaderboardEntry[]>([]);
  const [tournamentEntries, setTournamentEntries] = useState<WeeklyTournamentEntry[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);

  const profileRef = useRef(profile);
  profileRef.current = profile;

  // Boot Supabase Auth listener (falls back cleanly to Guest Mode if Supabase env vars are not set yet)
  useEffect(() => {
    let active = true;

    const handleSessionUser = async (user: SupabaseAuthUser | null) => {
      if (!active) return;
      setAuthUser(user);
      if (user) {
        setProfileReady(false);
        setShowGuestModal(false);
        setShowGuestWelcomeBanner(false);
        try {
          const currentLocal = profileRef.current;
          const seed = hasSubstantialGuestProgress(currentLocal) ? currentLocal : null;
          const ensured = await ensureUserProfile(
            user.id,
            getDisplayNameFromAuthUser(user),
            seed
          );
          if (!active) return;
          setProfile(ensured);
          setProfileReady(true);
          setAuthError(null);
        } catch (err) {
          if (!active) return;
          console.error('Failed ensuring Supabase profile:', err);
          setAuthError(
            formatCloudErrorTh(
              err,
              'ไม่สามารถโหลดข้อมูลโปรไฟล์จาก Supabase ได้ ตอนนี้คุณยังเล่นและแต่งรถต่อได้ตามปกติ'
            )
          );
          setProfileReady(false);
        }
      } else {
        const restored = loadOrCreateGuestProfile();
        setProfile(restored.profile);
        setGuestLastSavedAt(restored.savedAt);
        setGuestHistory(loadGuestRaceHistory());
        setShowGuestWelcomeBanner(restored.isReturning);
        setProfileReady(false);
      }
      setAuthReady(true);
    };

    if (!isSupabaseConfigured || !supabase) {
      void handleSessionUser(null);
      return () => {
        active = false;
      };
    }

    supabase.auth.getSession().then(({ data }) => {
      void handleSessionUser(data.session?.user ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      void handleSessionUser(session?.user ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Auto-save Guest Mode progress to localStorage whenever profile updates
  useEffect(() => {
    if (!authReady || authUser) return;
    const savedAt = saveGuestProfile(profile);
    setGuestLastSavedAt(savedAt);
  }, [authReady, authUser, profile]);

  // Attach Supabase Realtime listeners for Leaderboards (visible to all) & User Profile (when signed in)
  useEffect(() => {
    if (!authReady || !isSupabaseConfigured) return;

    const handleDbError = (err: Error) => {
      console.warn('Supabase subscription notice:', err.message);
      setAuthError((prev) =>
        prev || formatCloudErrorTh(err, 'เกิดข้อผิดพลาดในการซิงค์ข้อมูลออนไลน์ชั่วคราว')
      );
    };

    const unsubDaily = subscribeDailyLeaderboard(
      getTodayDateKey(),
      (entries) => setDailyEntries(entries),
      handleDbError
    );
    const unsubTourney = subscribeWeeklyTournament(
      getCurrentWeekKey(),
      (entries) => setTournamentEntries(entries),
      handleDbError
    );

    let unsubProfile: (() => void) | null = null;
    if (authUser && profileReady) {
      unsubProfile = subscribeUserProfile(
        authUser.id,
        (next) => setProfile(next),
        handleDbError
      );
    }

    return () => {
      unsubDaily();
      unsubTourney();
      if (unsubProfile) unsubProfile();
    };
  }, [authReady, authUser, profileReady]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        formatCloudErrorTh(err, 'ไม่สามารถเข้าสู่ระบบด้วย Google ได้ กรุณาลองใหม่อีกครั้ง')
      );
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutUser();
    } catch (err) {
      setAuthError(formatCloudErrorTh(err, 'ออกจากระบบไม่สำเร็จ'));
    }
  };

  const handleUpdateSetup = useCallback(
    async (setup: CarSetup) => {
      const current = profileRef.current;
      const canUse = (partId: string) =>
        current.ownedPartIds.includes(partId) && isPartUnlockedForUser(partId, current);
      const safeSetup: CarSetup = {
        ...setup,
        bodyId: canUse(setup.bodyId) ? setup.bodyId : current.equippedSetup.bodyId,
        motorId: canUse(setup.motorId) ? setup.motorId : current.equippedSetup.motorId,
        gearId: canUse(setup.gearId) ? setup.gearId : current.equippedSetup.gearId,
        tireId: canUse(setup.tireId) ? setup.tireId : current.equippedSetup.tireId,
        rollerId: canUse(setup.rollerId) ? setup.rollerId : current.equippedSetup.rollerId,
        batteryId: canUse(setup.batteryId) ? setup.batteryId : current.equippedSetup.batteryId,
      };
      setProfile((prev) => ({ ...prev, equippedSetup: safeSetup }));
      if (authUser && profileReady) {
        try {
          await updateUserProfileFields(authUser.id, { equippedSetup: safeSetup });
        } catch (err) {
          setAuthError(formatCloudErrorTh(err, 'ไม่สามารถบันทึกชุดแต่งรถขึ้นระบบออนไลน์ได้'));
        }
      }
    },
    [authUser, profileReady]
  );

  const handlePurchasePart = useCallback(
    async (part: CarPart) => {
      const current = profileRef.current;
      if (
        current.ownedPartIds.includes(part.id) ||
        current.coins < part.price ||
        !isPartUnlockedForUser(part.id, current)
      ) {
        return;
      }
      const nextCoins = current.coins - part.price;
      const nextOwned = [...current.ownedPartIds, part.id];
      const nextSetup: CarSetup = { ...current.equippedSetup };
      if (part.category === 'body') nextSetup.bodyId = part.id;
      if (part.category === 'motor') nextSetup.motorId = part.id;
      if (part.category === 'gear') nextSetup.gearId = part.id;
      if (part.category === 'tire') nextSetup.tireId = part.id;
      if (part.category === 'roller') nextSetup.rollerId = part.id;
      if (part.category === 'battery') nextSetup.batteryId = part.id;

      setProfile((prev) => ({
        ...prev,
        coins: nextCoins,
        ownedPartIds: nextOwned,
        equippedSetup: nextSetup,
      }));

      if (authUser && profileReady) {
        try {
          await updateUserProfileFields(authUser.id, {
            coins: nextCoins,
            ownedPartIds: nextOwned,
            equippedSetup: nextSetup,
          });
        } catch (err) {
          setAuthError(formatCloudErrorTh(err, 'ไม่สามารถบันทึกการซื้อชิ้นส่วนขึ้นคลาวด์ได้'));
        }
      }
    },
    [authUser, profileReady]
  );

  const handleUpgradePart = useCallback(
    async (part: CarPart, cost: number) => {
      const current = profileRef.current;
      const curLvl = getPartLevel(part.id, current.partLevels);
      if (curLvl >= 5 || current.coins < cost || !current.ownedPartIds.includes(part.id)) return;
      const nextCoins = current.coins - cost;
      const nextPartLevels = { ...current.partLevels, [part.id]: curLvl + 1 };

      setProfile((prev) => ({
        ...prev,
        coins: nextCoins,
        partLevels: nextPartLevels,
      }));

      if (authUser && profileReady) {
        try {
          await updateUserProfileFields(authUser.id, {
            coins: nextCoins,
            partLevels: nextPartLevels,
          });
        } catch (err) {
          setAuthError(formatCloudErrorTh(err, 'ไม่สามารถบันทึกการอัปเกรดชิ้นส่วนขึ้นคลาวด์ได้'));
        }
      }
    },
    [authUser, profileReady]
  );

  const handleCompleteQuest = useCallback(
    async (result: {
      subject: SubjectId;
      grade: number;
      correctCount: number;
      coinsEarned: number;
      xpEarned: number;
      reputationEarned: number;
      leveledUp: boolean;
    }) => {
      const current = profileRef.current;
      const nextCoins = current.coins + result.coinsEarned;
      const nextXp = current.xp + result.xpEarned;
      const nextRep = (current.reputation || 0) + result.reputationEarned;
      const bump = (sub: SubjectId, val: number) =>
        result.subject === sub && result.leveledUp ? Math.min(6, val + 1) : val;

      const patch: Partial<Omit<UserProfile, 'uid'>> = {
        coins: nextCoins,
        xp: nextXp,
        reputation: nextRep,
        mathLevel: bump('math', current.mathLevel),
        scienceLevel: bump('science', current.scienceLevel),
        englishLevel: bump('english', current.englishLevel),
        artLevel: bump('art', current.artLevel),
        spatialLevel: bump('spatial', current.spatialLevel),
        generalLevel: bump('general', current.generalLevel),
        nutritionLevel: bump('nutrition', current.nutritionLevel),
        healthLevel: bump('health', current.healthLevel),
        dailyMissionProgress: applyMissionProgress(current.dailyMissionProgress || {}, {
          quest_rounds: 1,
          quest_correct: result.correctCount,
        }),
      };

      setProfile((prev) => ({ ...prev, ...patch }));

      if (authUser && profileReady) {
        try {
          await updateUserProfileFields(authUser.id, patch);
        } catch (err) {
          setAuthError(formatCloudErrorTh(err, 'ไม่สามารถบันทึกแต้มจากโจทย์ขึ้นคลาวด์ได้'));
        }
      }
    },
    [authUser, profileReady]
  );

  const handleFinishPracticeOrTournament = useCallback(
    async (res: {
      trackId: string;
      mode: 'practice' | 'tournament' | 'boss' | 'custom';
      lapTimeMs: number;
      coinsEarned: number;
      xpEarned?: number;
      reputationEarned: number;
      courseOut: boolean;
      wonBoss?: boolean;
      bossStageBeaten?: number;
    }) => {
      const current = profileRef.current;
      const nextMissions = applyMissionProgress(current.dailyMissionProgress || {}, {
        race_finish: res.courseOut ? 0 : 1,
        boss_or_mp_win: res.wonBoss ? 1 : 0,
      });
      const nextBossStage =
        res.wonBoss && res.bossStageBeaten
          ? Math.min(8, Math.max(current.bossStage || 1, res.bossStageBeaten + 1))
          : current.bossStage || 1;

      setProfile((prev) => ({
        ...prev,
        coins: prev.coins + res.coinsEarned,
        xp: prev.xp + (res.xpEarned || (res.courseOut ? 10 : 40 + (res.wonBoss ? 50 : 0))),
        reputation: (prev.reputation || 0) + res.reputationEarned,
        totalRaces: prev.totalRaces + 1,
        totalWins: prev.totalWins + (res.wonBoss ? 1 : 0),
        bossStage: nextBossStage,
        dailyMissionProgress: nextMissions,
      }));

      if (authUser && profileReady) {
        try {
          await recordRaceResultToCloud(current, {
            trackId: res.trackId,
            mode: res.mode,
            lapTimeMs: res.lapTimeMs,
            rank: res.mode === 'boss' && !res.wonBoss ? 2 : 1,
            coinsEarned: res.coinsEarned,
            reputationEarned: res.reputationEarned,
            courseOut: res.courseOut,
            extraPatch: {
              bossStage: nextBossStage,
              dailyMissionProgress: nextMissions,
            },
          });
        } catch (err) {
          setAuthError(formatCloudErrorTh(err, 'ไม่สามารถบันทึกสถิติการวิ่งขึ้นระบบออนไลน์ได้'));
        }
      } else {
        const nextHistory = recordGuestRaceHistory({
          trackId: res.trackId,
          mode: res.mode,
          lapTimeMs: res.lapTimeMs,
          rank: res.mode === 'boss' && !res.wonBoss ? 2 : 1,
          coinsEarned: res.coinsEarned,
          reputationEarned: res.reputationEarned,
          courseOut: res.courseOut,
        });
        setGuestHistory(nextHistory);
      }
    },
    [authUser, profileReady]
  );

  const handleFinishMultiplayer = useCallback(
    async (res: {
      trackId: string;
      lapTimeMs: number;
      rank: number;
      coinsEarned: number;
      reputationEarned: number;
      courseOut: boolean;
    }) => {
      const current = profileRef.current;
      const won = res.rank === 1 && !res.courseOut;
      const nextMissions = applyMissionProgress(current.dailyMissionProgress || {}, {
        race_finish: res.courseOut ? 0 : 1,
        boss_or_mp_win: won ? 1 : 0,
      });

      setProfile((prev) => ({
        ...prev,
        coins: prev.coins + res.coinsEarned,
        xp: prev.xp + (res.courseOut ? 10 : 40 + (won ? 50 : 0)),
        reputation: (prev.reputation || 0) + res.reputationEarned,
        totalRaces: prev.totalRaces + 1,
        totalWins: prev.totalWins + (won ? 1 : 0),
        dailyMissionProgress: nextMissions,
      }));

      if (authUser && profileReady) {
        try {
          await recordRaceResultToCloud(current, {
            trackId: res.trackId,
            mode: 'multiplayer',
            lapTimeMs: res.lapTimeMs,
            rank: res.rank,
            coinsEarned: res.coinsEarned,
            reputationEarned: res.reputationEarned,
            courseOut: res.courseOut,
            extraPatch: {
              dailyMissionProgress: nextMissions,
            },
          });
        } catch (err) {
          setAuthError(formatCloudErrorTh(err, 'ไม่สามารถบันทึกผลการแข่งมัลติเพลเยอร์ขึ้นคลาวด์ได้'));
        }
      } else {
        const nextHistory = recordGuestRaceHistory({
          trackId: res.trackId,
          mode: 'multiplayer',
          lapTimeMs: res.lapTimeMs,
          rank: res.rank,
          coinsEarned: res.coinsEarned,
          reputationEarned: res.reputationEarned,
          courseOut: res.courseOut,
        });
        setGuestHistory(nextHistory);
      }
    },
    [authUser, profileReady]
  );

  const handleClaimMission = useCallback(
    async (missionId: string, rewardCoins: number, rewardXp: number) => {
      const current = profileRef.current;
      if ((current.claimedMissionIds || []).includes(missionId)) return;
      const nextClaimed = [...(current.claimedMissionIds || []), missionId];
      const nextCoins = current.coins + rewardCoins;
      const nextXp = current.xp + rewardXp;

      setProfile((prev) => ({
        ...prev,
        coins: nextCoins,
        xp: nextXp,
        claimedMissionIds: nextClaimed,
      }));

      if (authUser && profileReady) {
        try {
          await updateUserProfileFields(authUser.id, {
            coins: nextCoins,
            xp: nextXp,
            claimedMissionIds: nextClaimed,
          });
        } catch (err) {
          setAuthError(formatCloudErrorTh(err, 'ไม่สามารถบันทึกรางวัลภารกิจขึ้นคลาวด์ได้'));
        }
      }
    },
    [authUser, profileReady]
  );

  const handleUpdateGuestNickname = useCallback((nickname: string) => {
    const clean = nickname.trim().slice(0, 40);
    if (!clean) return;
    setProfile((prev) => ({ ...prev, displayName: clean }));
  }, []);

  const handleResetGuest = useCallback(() => {
    const { profile: fresh, savedAt } = resetGuestSave();
    setProfile(fresh);
    setGuestLastSavedAt(savedAt);
    setGuestHistory([]);
    setShowGuestWelcomeBanner(false);
  }, []);

  const dailyTopLapMs = dailyEntries.length > 0 ? dailyEntries[0].bestLapMs : undefined;

  return (
    <div className="min-h-[100dvh] flex flex-col bg-slate-50">
      <TopBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'practice') setPracticeConfig({ mode: 'practice' });
          setActiveTab(tab);
        }}
        profile={profile}
        isGuest={!authUser}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onOpenMissions={() => setShowMissions(true)}
        onOpenGuestModal={() => setShowGuestModal(true)}
      />

      {/* Mobile & Tablet Navigation Bar (< lg) */}
      <nav className="lg:hidden bg-white border-b border-slate-200 px-3 py-1.5 flex items-center justify-start sm:justify-center gap-1.5 sm:gap-2 overflow-x-auto shrink-0">
        {(
          [
            ['garage', 'การาจแต่งรถ'],
            ['quest', 'ทำโจทย์'],
            ['practice', 'ฝึกซ้อม'],
            ['multiplayer', 'แข่งสด'],
            ['leaderboard', 'อันดับ'],
          ] as Array<[AppTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              if (id === 'practice') setPracticeConfig({ mode: 'practice' });
              setActiveTab(id);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {!authUser && showGuestWelcomeBanner && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2 text-xs text-emerald-900 flex flex-wrap items-center justify-center gap-2.5 shrink-0">
          <span>
            ยินดีต้อนรับกลับมานะ <strong className="font-bold">{profile.displayName}</strong>!
            โหลดข้อมูลล่าสุดในเครื่องให้แล้ว (เซฟอัตโนมัติ)
          </span>
          <button
            type="button"
            onClick={() => setShowGuestModal(true)}
            className="px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
          >
            ตั้งชื่อ / ดูเซฟ Guest
          </button>
          <button
            type="button"
            onClick={() => setShowGuestWelcomeBanner(false)}
            className="font-semibold underline hover:text-emerald-950 cursor-pointer shrink-0"
          >
            ปิดข้อความ
          </button>
        </div>
      )}

      {authError && (
        <div className="bg-rose-50 border-b border-rose-200 px-4 py-2 text-xs text-rose-700 flex items-center justify-center gap-3 shrink-0">
          <span>{authError}</span>
          <button
            type="button"
            onClick={() => setAuthError(null)}
            className="font-semibold underline hover:text-rose-900 cursor-pointer shrink-0"
          >
            ปิดข้อความ
          </button>
        </div>
      )}

      <main className="flex-1 flex flex-col min-h-0">
        {activeTab === 'garage' && (
          <GarageView
            profile={profile}
            onUpdateSetup={handleUpdateSetup}
            onPurchasePart={handlePurchasePart}
            onUpgradePart={handleUpgradePart}
            onGoToQuest={() => setActiveTab('quest')}
            onGoToPractice={() => {
              setPracticeConfig({ mode: 'practice' });
              setActiveTab('practice');
            }}
          />
        )}

        {activeTab === 'quest' && (
          <StudyQuestView
            profile={profile}
            onCompleteQuest={handleCompleteQuest}
            onGoToGarage={() => setActiveTab('garage')}
          />
        )}

        {activeTab === 'practice' && (
          <PracticeView
            profile={profile}
            initialTrackId={practiceConfig.trackId}
            mode={practiceConfig.mode}
            dailyTopLapMs={dailyTopLapMs}
            onFinishRun={handleFinishPracticeOrTournament}
            onGoToGarage={() => setActiveTab('garage')}
          />
        )}

        {activeTab === 'multiplayer' && (
          <MultiplayerView
            profile={profile}
            initialRoomCode={initialInviteRoomCode}
            onConsumeInitialRoomCode={() => setInitialInviteRoomCode(undefined)}
            onFinishMultiplayer={handleFinishMultiplayer}
          />
        )}

        {activeTab === 'leaderboard' && (
          <LeaderboardTournamentView
            profile={profile}
            isGuest={!authUser}
            dailyEntries={dailyEntries}
            tournamentEntries={tournamentEntries}
            guestHistory={guestHistory}
            onStartTournamentTrial={(trackId) => {
              setPracticeConfig({ trackId, mode: 'tournament' });
              setActiveTab('practice');
            }}
            onSignIn={handleSignIn}
          />
        )}
      </main>

      {showMissions && (
        <DailyMissionsModal
          profile={profile}
          onClaimMission={handleClaimMission}
          onClose={() => setShowMissions(false)}
        />
      )}

      {showGuestModal && !authUser && (
        <GuestProfileModal
          profile={profile}
          lastSavedAt={guestLastSavedAt}
          onUpdateNickname={handleUpdateGuestNickname}
          onResetGuest={handleResetGuest}
          onSignInWithGoogle={handleSignIn}
          onClose={() => setShowGuestModal(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
