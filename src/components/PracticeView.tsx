import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  RotateCcw,
  Zap,
  AlertTriangle,
  Camera,
  Trophy,
  Wrench,
  ShieldCheck,
  Swords,
  Ghost,
  Hammer,
  Copy,
  Download,
  Trash2,
  Flame,
  Star,
} from 'lucide-react';
import { BOSS_RIVALS, getBossByStage } from '../data/bossRivals';
import {
  TRACK_MODULES,
  TrackModuleId,
  buildCustomTrackFromModules,
  decodeTrackCode,
  deleteCustomTrack,
  getAnyTrackById,
  loadSavedCustomTracks,
  saveCustomTrack,
} from '../data/customTracks';
import { TRACKS, getTrackBoostZone } from '../data/tracks';
import { BossRival, TrackConfig, UserProfile } from '../types/game';
import { computeCarStats, evaluateTrackCompatibility } from '../utils/physics';
import { soundEngine } from '../utils/sound';
import { TrackMinimap } from './TrackMinimap';
import { RaceCameraMode, RaceTrackViewport, TrackRacerVisual } from './three/RaceTrackViewport';

type PracticeSubMode = 'practice' | 'tournament' | 'boss' | 'custom';

interface PracticeViewProps {
  profile: UserProfile;
  initialTrackId?: string;
  mode?: 'practice' | 'tournament';
  dailyTopLapMs?: number;
  onFinishRun: (result: {
    trackId: string;
    mode: 'practice' | 'tournament' | 'boss' | 'custom';
    lapTimeMs: number;
    coinsEarned: number;
    xpEarned?: number;
    reputationEarned: number;
    courseOut: boolean;
    wonBoss?: boolean;
    bossStageBeaten?: number;
  }) => Promise<void>;
  onGoToGarage: () => void;
}

const PB_STORAGE_KEY = 'turbo4wd_pb_tracks_v1';

function loadPersonalBests(): Record<string, number> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(PB_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function savePersonalBest(trackId: string, lapTimeMs: number): Record<string, number> {
  const prev = loadPersonalBests();
  const currentBest = prev[trackId];
  if (!currentBest || lapTimeMs < currentBest) {
    const next = { ...prev, [trackId]: lapTimeMs };
    try {
      window.localStorage.setItem(PB_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  }
  return prev;
}

export function PracticeView({
  profile,
  initialTrackId,
  mode = 'practice',
  dailyTopLapMs,
  onFinishRun,
  onGoToGarage,
}: PracticeViewProps) {
  const [subMode, setSubMode] = useState<PracticeSubMode>(
    mode === 'tournament' ? 'tournament' : 'practice'
  );
  const [selectedTrackId, setSelectedTrackId] = useState(initialTrackId || TRACKS[0].id);
  const [selectedBossStage, setSelectedBossStage] = useState<number>(profile.bossStage || 1);
  const [ghostEnabled, setGhostEnabled] = useState(true);
  const [personalBests, setPersonalBests] = useState<Record<string, number>>(() =>
    loadPersonalBests()
  );

  // Custom Track Builder State
  const [customTracks, setCustomTracks] = useState<TrackConfig[]>(() => loadSavedCustomTracks());
  const [showBuilder, setShowBuilder] = useState(false);
  const [builderName, setBuilderName] = useState('สนามซุปเปอร์เทอร์โบ');
  const [builderColor, setBuilderColor] = useState('#2563EB');
  const [builderModules, setBuilderModules] = useState<TrackModuleId[]>([
    'straight',
    'sweep',
    'ramp',
    'straight',
    'hairpin',
    'chicane',
    'sweep',
    'straight',
  ]);
  const [importCodeInput, setImportCodeInput] = useState('');
  const [builderMsg, setBuilderMsg] = useState<string | null>(null);

  const [cameraMode, setCameraMode] = useState<RaceCameraMode>('chase');
  const [raceStatus, setRaceStatus] = useState<'ready' | 'countdown' | 'racing' | 'finished'>('ready');
  const [countdownNum, setCountdownNum] = useState(3);
  const [perfectLaunch, setPerfectLaunch] = useState(false);
  const [launchWindowOpen, setLaunchWindowOpen] = useState(false);

  const [progress, setProgress] = useState(0);
  const [bossProgress, setBossProgress] = useState(0);
  const [ghostProgress, setGhostProgress] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [boostEnergy, setBoostEnergy] = useState(100);
  const [boostActive, setBoostActive] = useState(false);
  const [brakeActive, setBrakeActive] = useState(false);
  const [courseOut, setCourseOut] = useState(false);
  const [resultSummary, setResultSummary] = useState<{
    lapTimeMs: number;
    coinsEarned: number;
    reputationEarned: number;
    courseOut: boolean;
    wonBoss?: boolean;
    isNewPb?: boolean;
  } | null>(null);

  const activeBoss: BossRival = useMemo(
    () => getBossByStage(selectedBossStage),
    [selectedBossStage]
  );

  const effectiveTrackId =
    subMode === 'boss'
      ? activeBoss.trackId
      : subMode === 'custom' && customTracks.length > 0 && !selectedTrackId.startsWith('custom_')
      ? customTracks[0].id
      : selectedTrackId;

  const track: TrackConfig = useMemo(
    () => getAnyTrackById(effectiveTrackId),
    [effectiveTrackId, customTracks]
  );
  const carStats = useMemo(
    () => computeCarStats(profile.equippedSetup, profile.partLevels),
    [profile.equippedSetup, profile.partLevels]
  );
  const compat = useMemo(
    () => evaluateTrackCompatibility(profile.equippedSetup, track, profile.partLevels),
    [profile.equippedSetup, track, profile.partLevels]
  );

  const ghostLapMs = useMemo(() => {
    const pb = personalBests[track.id];
    if (pb && pb >= 3000) return pb;
    if (dailyTopLapMs && dailyTopLapMs >= 3000 && !track.isCustom) return dailyTopLapMs;
    return Math.round(compat.estimatedLapSec * track.totalLaps * 1000 * 1.04);
  }, [personalBests, track.id, track.totalLaps, track.isCustom, dailyTopLapMs, compat.estimatedLapSec]);

  const boostActiveRef = useRef(false);
  boostActiveRef.current = boostActive;
  const brakeActiveRef = useRef(false);
  brakeActiveRef.current = brakeActive;
  const perfectLaunchRef = useRef(false);
  perfectLaunchRef.current = perfectLaunch;
  const onFinishRunRef = useRef(onFinishRun);
  onFinishRunRef.current = onFinishRun;

  useEffect(() => {
    if (mode === 'tournament') {
      setSubMode('tournament');
    } else if (subMode === 'tournament') {
      setSubMode('practice');
    }
  }, [mode]);

  useEffect(() => {
    if (initialTrackId) {
      setSelectedTrackId(initialTrackId);
      setRaceStatus('ready');
      setProgress(0);
      setBossProgress(0);
      setGhostProgress(0);
      setCourseOut(false);
      setResultSummary(null);
    }
  }, [initialTrackId]);

  useEffect(() => {
    if (raceStatus !== 'countdown') {
      setLaunchWindowOpen(false);
      return;
    }
    soundEngine.playCountdownBeep(false);
    const timer = setInterval(() => {
      setCountdownNum((n) => {
        if (n === 2) {
          setLaunchWindowOpen(true);
        }
        if (n <= 1) {
          clearInterval(timer);
          setLaunchWindowOpen(false);
          soundEngine.playCountdownBeep(true);
          soundEngine.startMotorHum();
          setRaceStatus('racing');
          return 0;
        }
        soundEngine.playCountdownBeep(false);
        return n - 1;
      });
    }, 850);
    return () => clearInterval(timer);
  }, [raceStatus]);

  useEffect(() => {
    soundEngine.setBgmTheme(
      raceStatus === 'countdown' || raceStatus === 'racing' ? 'race' : 'garage'
    );
    return () => {
      soundEngine.setBgmTheme('garage');
    };
  }, [raceStatus]);

  useEffect(() => {
    if (raceStatus !== 'racing') {
      soundEngine.stopMotorHum();
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let localProgress = 0;
    let localBossProgress = 0;
    let localElapsed = 0;
    let localSpeed = perfectLaunchRef.current ? carStats.maxKmh * 0.72 : 10;
    let localEnergy = 100;
    let lastLapChime = 0;
    let courseOutCheckedAtLap1 = false;
    let courseOutCheckedAtLap2 = false;
    let courseOutCheckedAtLap3 = false;
    let dangerBoostTimer = 0;

    const baseLapSec = compat.estimatedLapSec;
    const totalLaps = track.totalLaps;
    const controlDiff = track.controlDifficulty ?? 0.25;

    const bossCompat =
      subMode === 'boss' ? evaluateTrackCompatibility(activeBoss.setup, track) : null;
    const bossLapsPerSecBase = bossCompat
      ? (1 / bossCompat.estimatedLapSec) * activeBoss.speedScale
      : 0;

    const finishWithCourseOut = (coins: number) => {
      setCourseOut(true);
      setSpeedKmh(0);
      setRaceStatus('finished');
      soundEngine.playCourseOut();
      soundEngine.stopMotorHum();
      const res = {
        lapTimeMs: Math.max(3000, Math.round(localElapsed)),
        coinsEarned: coins,
        reputationEarned: 2,
        courseOut: true,
        wonBoss: false,
      };
      setResultSummary(res);
      onFinishRunRef.current({ trackId: track.id, mode: subMode, ...res });
    };

    const step = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      localElapsed += dt * 1000;

      // Boost drain/recharge with localEnergy (no stale closure!)
      if (boostActiveRef.current && localEnergy > 0) {
        localEnergy = Math.max(0, localEnergy - dt * 42);
        setBoostEnergy(localEnergy);
        if (localEnergy <= 0) {
          boostActiveRef.current = false;
          setBoostActive(false);
        }
      } else if (!boostActiveRef.current && localEnergy < 100) {
        localEnergy = Math.min(100, localEnergy + dt * 11);
        setBoostEnergy(localEnergy);
      }

      const zone = getTrackBoostZone(track, localProgress);
      const phase = (localProgress % 1) * Math.PI * 4;
      const cornerFactor =
        1 - Math.max(0, Math.sin(phase)) * track.cornerSeverity * (0.18 + controlDiff * 0.1);
      const launchBonus =
        perfectLaunchRef.current && localProgress < 0.45 ? 1.22 : 1.0;

      let controlMultiplier = 1.0;
      if (boostActiveRef.current) {
        controlMultiplier =
          zone.rating === 'optimal' ? 1.32 : zone.rating === 'caution' ? 1.18 : 1.04;
      } else if (brakeActiveRef.current) {
        controlMultiplier = zone.rating === 'danger' ? 0.88 : 0.8;
      }

      const targetKmh = carStats.maxKmh * cornerFactor * controlMultiplier * launchBonus;
      localSpeed += (targetKmh - localSpeed) * Math.min(1, dt * 4.5);

      const lapsPerSec = (1 / baseLapSec) * cornerFactor * controlMultiplier * launchBonus;
      localProgress += lapsPerSec * dt;

      if (subMode === 'boss' && bossLapsPerSecBase > 0) {
        const bPhase = (localBossProgress % 1) * Math.PI * 4;
        const bCorner = 1 - Math.max(0, Math.sin(bPhase)) * track.cornerSeverity * 0.2;
        localBossProgress += bossLapsPerSecBase * bCorner * dt;
        setBossProgress(Math.min(totalLaps, localBossProgress));
      }

      if (ghostEnabled && subMode !== 'boss') {
        const gProg = Math.min(totalLaps, (localElapsed / ghostLapMs) * totalLaps);
        setGhostProgress(gProg);
      }

      const completedWholeLaps = Math.floor(localProgress);
      if (completedWholeLaps > lastLapChime && completedWholeLaps < totalLaps) {
        lastLapChime = completedWholeLaps;
        soundEngine.playLapChime(completedWholeLaps === totalLaps - 1);
      }

      soundEngine.updateMotorSpeed(localSpeed, boostActiveRef.current);

      const checkCourseOut = () => {
        const zoneRiskBonus = boostActiveRef.current
          ? zone.rating === 'optimal'
            ? 4
            : zone.rating === 'caution'
            ? 14 * (0.7 + controlDiff)
            : 38 * (0.7 + controlDiff)
          : 0;
        const baseRisk = compat.courseOutRiskPct + zoneRiskBonus;
        const effectiveRisk = brakeActiveRef.current ? baseRisk * 0.25 : baseRisk;
        return Math.random() * 100 < effectiveRisk * 0.52;
      };

      // Danger-zone Boost penalty check
      if (boostActiveRef.current && zone.rating === 'danger') {
        dangerBoostTimer += dt;
        if (dangerBoostTimer >= 0.45) {
          dangerBoostTimer = 0;
          if (checkCourseOut()) {
            finishWithCourseOut(18);
            return;
          }
        }
      } else {
        dangerBoostTimer = 0;
      }

      if (!courseOutCheckedAtLap1 && localProgress >= 0.72) {
        courseOutCheckedAtLap1 = true;
        if (checkCourseOut()) {
          finishWithCourseOut(15);
          return;
        }
      }

      if (!courseOutCheckedAtLap2 && localProgress >= 1.52) {
        courseOutCheckedAtLap2 = true;
        if (checkCourseOut()) {
          finishWithCourseOut(20);
          return;
        }
      }

      if (!courseOutCheckedAtLap3 && localProgress >= 2.32) {
        courseOutCheckedAtLap3 = true;
        if (checkCourseOut()) {
          finishWithCourseOut(25);
          return;
        }
      }

      if (localProgress >= totalLaps) {
        const finalMs = Math.max(3000, Math.round(localElapsed));
        const wonBoss = subMode === 'boss' ? localBossProgress < totalLaps : undefined;
        const prevPb = personalBests[track.id];
        const isNewPb = !prevPb || finalMs < prevPb;
        const updatedPbs = savePersonalBest(track.id, finalMs);
        setPersonalBests(updatedPbs);

        setProgress(totalLaps);
        setSpeedKmh(Math.round(localSpeed));
        setElapsedMs(finalMs);
        setRaceStatus('finished');
        if (subMode === 'boss' && !wonBoss) {
          soundEngine.playWrong();
        } else {
          soundEngine.playUnlockFanfare();
        }
        soundEngine.stopMotorHum();

        const coinsEarned =
          subMode === 'boss'
            ? wonBoss
              ? activeBoss.rewardCoins
              : 45
            : subMode === 'tournament'
            ? 120
            : subMode === 'custom'
            ? 75
            : 65;

        const reputationEarned =
          10 +
          (track.level || 1) * 3 +
          (subMode === 'boss' && wonBoss ? 25 : 0) +
          (subMode === 'tournament' ? 12 : 0);

        const res = {
          lapTimeMs: finalMs,
          coinsEarned,
          xpEarned: subMode === 'boss' && wonBoss ? activeBoss.rewardXp : undefined,
          reputationEarned,
          courseOut: false,
          wonBoss,
          bossStageBeaten: subMode === 'boss' && wonBoss ? activeBoss.stage : undefined,
          isNewPb,
        };
        setResultSummary(res);
        onFinishRunRef.current({ trackId: track.id, mode: subMode, ...res });
        return;
      }

      setProgress(localProgress);
      setSpeedKmh(Math.round(localSpeed));
      setElapsedMs(Math.round(localElapsed));
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      soundEngine.stopMotorHum();
    };
  }, [
    raceStatus,
    compat,
    carStats.maxKmh,
    track,
    subMode,
    activeBoss,
    ghostEnabled,
    ghostLapMs,
    personalBests,
  ]);

  const startPractice = () => {
    setProgress(0);
    setBossProgress(0);
    setGhostProgress(0);
    setSpeedKmh(0);
    setElapsedMs(0);
    setBoostEnergy(100);
    setBoostActive(false);
    setBrakeActive(false);
    setPerfectLaunch(false);
    setLaunchWindowOpen(false);
    setCourseOut(false);
    setResultSummary(null);
    setCountdownNum(3);
    setRaceStatus('countdown');
  };

  const handlePerfectLaunchTap = () => {
    if (raceStatus !== 'countdown' || !launchWindowOpen || perfectLaunch) return;
    setPerfectLaunch(true);
    soundEngine.playBoost();
  };

  const triggerBoost = () => {
    if (raceStatus !== 'racing' || boostEnergy < 20 || boostActive) return;
    setBrakeActive(false);
    setBoostActive(true);
    soundEngine.playBoost();
  };

  const toggleBrake = () => {
    if (raceStatus !== 'racing') return;
    setBrakeActive((v) => {
      const next = !v;
      if (next) {
        setBoostActive(false);
        soundEngine.playBrakeScreech();
      }
      return next;
    });
  };

  const cycleCamera = () => {
    setCameraMode((prev) =>
      prev === 'chase' ? 'stadium' : prev === 'stadium' ? 'overhead' : 'chase'
    );
  };

  const keyboardRef = useRef({
    showBuilder,
    raceStatus,
    handlePerfectLaunchTap,
    triggerBoost,
    toggleBrake,
    cycleCamera,
  });
  keyboardRef.current = {
    showBuilder,
    raceStatus,
    handlePerfectLaunchTap,
    triggerBoost,
    toggleBrake,
    cycleCamera,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const state = keyboardRef.current;
      if (state.showBuilder) {
        if (e.code === 'Escape') setShowBuilder(false);
        return;
      }
      if (e.code === 'Space') {
        if (state.raceStatus === 'countdown') {
          e.preventDefault();
          state.handlePerfectLaunchTap();
        } else if (state.raceStatus === 'racing') {
          e.preventDefault();
          state.triggerBoost();
        }
      } else if ((e.code === 'KeyB' || e.code === 'ArrowDown') && state.raceStatus === 'racing') {
        e.preventDefault();
        state.toggleBrake();
      } else if (e.code === 'KeyC') {
        state.cycleCamera();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSaveCustomTrack = () => {
    const newTrack = buildCustomTrackFromModules(builderName, builderModules, builderColor);
    const updated = saveCustomTrack(newTrack);
    setCustomTracks(updated);
    setSelectedTrackId(newTrack.id);
    setSubMode('custom');
    setShowBuilder(false);
    setBuilderMsg(`บันทึกสนาม "${newTrack.nameTh}" แล้ว!`);
    soundEngine.playEquip();
  };

  const handleImportCode = () => {
    const decoded = decodeTrackCode(importCodeInput);
    if (!decoded) {
      setBuilderMsg('รหัสสนามไม่ถูกต้อง (ต้องขึ้นต้นด้วย T4WD-...)');
      soundEngine.playWrong();
      return;
    }
    const imported = buildCustomTrackFromModules(
      decoded.name,
      decoded.moduleIds,
      decoded.themeColor
    );
    const updated = saveCustomTrack(imported);
    setCustomTracks(updated);
    setSelectedTrackId(imported.id);
    setSubMode('custom');
    setImportCodeInput('');
    setShowBuilder(false);
    setBuilderMsg(`นำเข้าสนาม "${imported.nameTh}" สำเร็จ!`);
    soundEngine.playUnlockFanfare();
  };

  const racerVisuals: TrackRacerVisual[] = useMemo(() => {
    const list: TrackRacerVisual[] = [
      {
        id: profile.uid,
        racerName: profile.displayName,
        setup: profile.equippedSetup,
        laneIndex: 1,
        progress,
        speedKmh,
        boostActive,
        courseOut,
      },
    ];
    if (subMode === 'boss') {
      list.push({
        id: activeBoss.id,
        racerName: activeBoss.nameTh,
        setup: activeBoss.setup,
        laneIndex: 2,
        progress: bossProgress,
        speedKmh: raceStatus === 'racing' ? 48 : 0,
        boostActive: false,
        courseOut: false,
      });
    } else if (ghostEnabled) {
      list.push({
        id: 'ghost_pb',
        racerName: personalBests[track.id] ? 'เงา PB ของคุณ' : 'เงามาตรฐานสนาม',
        setup: profile.equippedSetup,
        laneIndex: 2,
        progress: ghostProgress,
        speedKmh: raceStatus === 'racing' ? 44 : 0,
        boostActive: false,
        courseOut: false,
        isGhost: true,
      });
    }
    return list;
  }, [
    profile.uid,
    profile.displayName,
    profile.equippedSetup,
    progress,
    speedKmh,
    boostActive,
    courseOut,
    subMode,
    activeBoss,
    bossProgress,
    ghostEnabled,
    ghostProgress,
    personalBests,
    track.id,
    raceStatus,
  ]);

  const currentLap = Math.min(track.totalLaps, Math.floor(progress) + 1);
  const currentZone = getTrackBoostZone(track, progress);
  const allTracksForSelect = useMemo(
    () => (subMode === 'custom' && customTracks.length > 0 ? customTracks : TRACKS),
    [subMode, customTracks]
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 h-[calc(100dvh-100px)] sm:h-[calc(100dvh-108px)] lg:h-[calc(100dvh-64px)] bg-slate-900 overflow-hidden relative">
      {/* Mode Selector Bar (Hidden during tournament) */}
      {mode !== 'tournament' && (
        <div className="shrink-0 bg-slate-950 text-white border-b border-slate-800 px-3 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                ['practice', 'ฝึกซ้อมจับเวลา', Play],
                ['boss', 'ท้าดวลบอส AI', Swords],
                ['custom', 'สนามสร้างเอง', Hammer],
              ] as Array<[PracticeSubMode, string, typeof Play]>
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                disabled={raceStatus === 'racing' || raceStatus === 'countdown'}
                onClick={() => {
                  setSubMode(id);
                  setRaceStatus('ready');
                  setResultSummary(null);
                }}
                className={`px-3 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                  subMode === id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {subMode !== 'boss' && (
              <button
                type="button"
                onClick={() => setGhostEnabled((v) => !v)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 border cursor-pointer ${
                  ghostEnabled
                    ? 'bg-sky-950 border-sky-500 text-sky-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                <Ghost className="w-3.5 h-3.5" />
                <span>Ghost Car</span>
              </button>
            )}
            {subMode === 'custom' && (
              <button
                type="button"
                onClick={() => setShowBuilder(true)}
                className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Hammer className="w-3.5 h-3.5" />
                <span>สร้าง/นำเข้าสนาม</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile/Tablet Non-Blocking Top Telemetry Strip (< md) */}
      <div className="md:hidden shrink-0 bg-slate-900 text-white border-b border-slate-700 px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono-num text-xl font-bold text-white">{speedKmh}</span>
          <span className="text-[11px] text-slate-400">km/h</span>
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700">
            Lv.{track.level || 1}
          </span>
        </div>
        <div className="text-center">
          <div className="text-[10px] text-amber-400 font-semibold">
            รอบ {currentLap}/{track.totalLaps}
          </div>
          <div className="font-mono-num text-xs font-bold text-sky-300">
            {(elapsedMs / 1000).toFixed(2)}s
          </div>
        </div>
        <div className="text-right text-[11px]">
          <div className="text-slate-300">เข้ากัน {compat.matchScore}%</div>
          <div
            className={`font-mono-num ${
              compat.courseOutRiskPct >= 30 ? 'text-rose-400 font-bold' : 'text-emerald-400'
            }`}
          >
            เสี่ยง {compat.courseOutRiskPct}%
          </div>
        </div>
      </div>

      {/* 3D Race Track Stage */}
      <div className="relative flex-1 min-h-[280px] bg-sky-200 overflow-hidden">
        <RaceTrackViewport
          track={track}
          racers={racerVisuals}
          followRacerId={profile.uid}
          cameraMode={cameraMode}
        />

        {/* Desktop Top-Left Telemetry HUD (md+) */}
        <div className="hidden md:block absolute top-3 left-3 z-10 w-64 bg-slate-900/90 text-white rounded-xl p-3.5 border border-slate-700 shadow-lg">
          <div className="flex items-center justify-between gap-1.5 mb-1.5">
            <span className="text-xs font-bold text-amber-400 truncate">
              {subMode === 'tournament'
                ? 'ทัวร์นาเมนต์สัปดาห์'
                : subMode === 'boss'
                ? `ท้าดวล: ${activeBoss.nameTh}`
                : subMode === 'custom'
                ? 'สนามสร้างเอง'
                : 'โหมดฝึกซ้อมส่วนตัว'}
            </span>
            <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700 shrink-0">
              Lv.{track.level || 1} · รอบ {currentLap}/{track.totalLaps}
            </span>
          </div>

          <div className="flex items-baseline justify-between my-1.5">
            <div>
              <span className="font-mono-num text-3xl font-bold text-white">{speedKmh}</span>
              <span className="text-xs text-slate-400 ml-1">km/h</span>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-400">เวลาจับจริง</div>
              <div className="font-mono-num text-base font-bold text-sky-300">
                {(elapsedMs / 1000).toFixed(2)}s
              </div>
            </div>
          </div>

          {perfectLaunch && raceStatus === 'racing' && progress < 0.45 && (
            <div className="mb-1.5 text-[11px] font-bold text-emerald-400 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5" /> PERFECT LAUNCH! (+22% ออกตัว)
            </div>
          )}

          <div className="space-y-1 mt-2">
            <div className="flex justify-between text-[11px] text-slate-300">
              <span>พลังงาน Boost</span>
              <span className="font-mono-num">{Math.round(boostEnergy)}%</span>
            </div>
            <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-100"
                style={{ width: `${boostEnergy}%` }}
              />
            </div>
          </div>

          <div className="mt-2.5 pt-2 border-t border-slate-700/80 flex items-center justify-between text-xs">
            <span className="text-slate-300">เข้ากันได้: {compat.matchScore}%</span>
            <span
              className={`font-mono-num ${
                compat.courseOutRiskPct >= 30 ? 'text-rose-400 font-bold' : 'text-emerald-400'
              }`}
            >
              เสี่ยงหลุด {compat.courseOutRiskPct}%
            </span>
          </div>

          {personalBests[track.id] && (
            <div className="mt-1.5 text-[11px] text-sky-300 font-mono-num">
              PB ของคุณ: {(personalBests[track.id] / 1000).toFixed(2)}s
            </div>
          )}
        </div>

        {/* Live Strategic Boost Zone Banner while racing */}
        {raceStatus === 'racing' && (
          <div
            className={`absolute top-2.5 left-2.5 md:left-1/2 md:-translate-x-1/2 z-10 max-w-[52%] md:max-w-xs px-3 py-1.5 rounded-lg border shadow-md text-[11px] font-bold pointer-events-none ${
              currentZone.rating === 'optimal'
                ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                : currentZone.rating === 'danger'
                ? 'bg-rose-950/90 border-rose-400 text-rose-200'
                : 'bg-amber-950/90 border-amber-400 text-amber-200'
            }`}
          >
            {currentZone.labelTh}
          </div>
        )}

        {/* Top-Right Live Track Minimap OR Boss Rival Card */}
        {subMode === 'boss' && raceStatus === 'ready' ? (
          <div className="hidden sm:block absolute top-3 right-3 z-10 w-72 bg-slate-900/90 text-white rounded-xl p-3.5 border border-amber-500/60 shadow-lg space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-400">{activeBoss.titleTh}</span>
              <span className="font-mono-num text-xs font-bold text-emerald-400">
                +{activeBoss.rewardCoins} ★
              </span>
            </div>
            <div className="text-sm font-bold">{activeBoss.nameTh}</div>
            <p className="text-[11px] text-slate-300 leading-snug">"{activeBoss.quoteTh}"</p>
            <div className="text-[11px] text-sky-300">
              สนาม Lv.{track.level || 1}: {track.nameTh}
            </div>
          </div>
        ) : (
          <div className="absolute top-2.5 right-2.5 z-10">
            <TrackMinimap track={track} racers={racerVisuals} followRacerId={profile.uid} />
          </div>
        )}

        {/* Countdown Overlay + Perfect Launch Window */}
        {raceStatus === 'countdown' && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 pointer-events-none">
            <div className="bg-slate-900/90 text-amber-400 font-display text-6xl sm:text-7xl font-bold px-10 py-6 sm:px-12 sm:py-8 rounded-2xl border-2 border-amber-400 shadow-2xl">
              {countdownNum > 0 ? countdownNum : 'GO!'}
            </div>
            {launchWindowOpen && !perfectLaunch && (
              <button
                type="button"
                onClick={handlePerfectLaunchTap}
                className="pointer-events-auto px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-base rounded-xl shadow-2xl border-2 border-white animate-bounce cursor-pointer"
              >
                แตะ หรือกด Space — PERFECT LAUNCH!
              </button>
            )}
            {perfectLaunch && (
              <div className="px-4 py-2 bg-emerald-600 text-white font-bold text-sm rounded-lg shadow-lg">
                ออกตัวสมบูรณ์แบบ! พร้อมพุ่ง!
              </div>
            )}
          </div>
        )}

        {/* Finished / Course-Out Modal */}
        {raceStatus === 'finished' && resultSummary && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/50 p-4">
            <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 text-center space-y-4">
              {resultSummary.courseOut ? (
                <>
                  <AlertTriangle className="w-11 h-11 text-rose-500 mx-auto" />
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                    รถหลุดราง (Course-Out!)
                  </h2>
                  <p className="text-sm text-slate-600">{compat.adviceTh}</p>
                </>
              ) : (
                <>
                  <Trophy
                    className={`w-11 h-11 mx-auto ${
                      subMode === 'boss' && !resultSummary.wonBoss
                        ? 'text-slate-400'
                        : 'text-amber-500'
                    }`}
                  />
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                    {subMode === 'boss'
                      ? resultSummary.wonBoss
                        ? `เอาชนะ ${activeBoss.nameTh} สำเร็จ!`
                        : `พ่ายแพ้ให้ ${activeBoss.nameTh} นิดเดียว!`
                      : `เข้าเส้นชัยครบ ${track.totalLaps} รอบ!`}
                  </h2>
                  <div className="font-mono-num text-3xl font-bold text-blue-600">
                    {(resultSummary.lapTimeMs / 1000).toFixed(2)} วินาที
                  </div>
                  {resultSummary.isNewPb && (
                    <div className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md py-1 px-2 inline-block">
                      ทำลายสถิติใหม่ของตัวเอง (New PB)!
                    </div>
                  )}
                  <p className="text-xs text-slate-500 flex items-center justify-center gap-2 flex-wrap">
                    <span>ได้รับ +{resultSummary.coinsEarned} Star Coins</span>
                    <span>·</span>
                    <span className="text-purple-700 font-bold inline-flex items-center gap-0.5">
                      <Star className="w-3.5 h-3.5 fill-purple-600 text-purple-600" />+
                      {resultSummary.reputationEarned} ชื่อเสียง
                    </span>
                    {subMode === 'tournament' && <span>· อัปเดตสถิติทัวร์นาเมนต์แล้ว</span>}
                  </p>
                </>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={startPractice}
                  className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>วิ่งอีกครั้ง</span>
                </button>
                <button
                  type="button"
                  onClick={onGoToGarage}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Wrench className="w-4 h-4" />
                  <span>กลับไปจูนรถ</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Custom Track Builder Modal */}
        {showBuilder && (
          <div className="absolute inset-0 z-30 bg-slate-950/70 flex items-center justify-center p-3 sm:p-4">
            <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90%]">
              <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Hammer className="w-4 h-4 text-amber-400" />
                  <h3 className="font-display text-base font-bold">สร้างสนาม 3 มิติ 8 ช่วง &amp; แชร์รหัส</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBuilder(false)}
                  className="text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  ปิด
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-slate-900">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      ชื่อสนามของคุณ
                    </label>
                    <input
                      type="text"
                      value={builderName}
                      onChange={(e) => setBuilderName(e.target.value)}
                      maxLength={32}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">สีราง</label>
                    <div className="flex items-center gap-2 pt-1">
                      {['#2563EB', '#EF4444', '#10B981', '#F59E0B', '#8B5CF6'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setBuilderColor(hex)}
                          className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                            builderColor === hex ? 'border-slate-900 scale-110' : 'border-slate-200'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-2">
                    จัดเรียงชิ้นส่วนสนามทั้ง 8 ช่วง:
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {builderModules.map((modId, idx) => (
                      <div key={idx} className="p-2 rounded-lg border border-slate-200 bg-slate-50">
                        <div className="text-[11px] font-bold text-slate-500 mb-1">
                          ช่วงที่ {idx + 1}
                        </div>
                        <select
                          value={modId}
                          onChange={(e) => {
                            const next = [...builderModules];
                            next[idx] = e.target.value as TrackModuleId;
                            setBuilderModules(next);
                          }}
                          className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs"
                        >
                          {TRACK_MODULES.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.shortTh}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    หรือนำเข้ารหัสสนามจากเพื่อน (เช่น T4WD-...):
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="วางรหัส T4WD-..."
                      value={importCodeInput}
                      onChange={(e) => setImportCodeInput(e.target.value)}
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={handleImportCode}
                      className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>นำเข้า</span>
                    </button>
                  </div>
                </div>

                {builderMsg && (
                  <p className="text-xs font-semibold text-blue-600">{builderMsg}</p>
                )}

                {customTracks.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <div className="text-xs font-semibold text-slate-700">สนามที่คุณบันทึกไว้:</div>
                    <div className="space-y-1.5">
                      {customTracks.map((ct) => (
                        <div
                          key={ct.id}
                          className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-bold truncate">{ct.nameTh}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {ct.shareCode && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(ct.shareCode || '');
                                  setBuilderMsg(`คัดลอกรหัสแชร์ของ "${ct.nameTh}" แล้ว`);
                                }}
                                className="px-2 py-1 bg-white border border-slate-300 rounded flex items-center gap-1 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" /> แชร์โค้ด
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setCustomTracks(deleteCustomTrack(ct.id))}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              aria-label="ลบสนาม"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowBuilder(false)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveCustomTrack}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    บันทึกและลงสนามนี้ทันที
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Desktop Floating Bottom Controls (md+) */}
        <div className="hidden md:flex absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[94%] max-w-4xl bg-slate-900/95 text-white rounded-xl border border-slate-700 shadow-xl p-3 items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {subMode === 'boss' ? (
              <select
                disabled={raceStatus === 'racing' || raceStatus === 'countdown'}
                value={selectedBossStage}
                onChange={(e) => setSelectedBossStage(Number(e.target.value))}
                className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs sm:text-sm text-white focus:outline-none disabled:opacity-60 max-w-[260px] truncate"
              >
                {BOSS_RIVALS.map((b) => {
                  const locked = b.stage > (profile.bossStage || 1);
                  return (
                    <option key={b.id} value={b.stage} disabled={locked}>
                      {locked ? `🔒 ${b.titleTh}` : `${b.titleTh} — ${b.nameTh}`}
                    </option>
                  );
                })}
              </select>
            ) : (
              <select
                disabled={raceStatus === 'racing' || raceStatus === 'countdown' || subMode === 'tournament'}
                value={track.id}
                onChange={(e) => setSelectedTrackId(e.target.value)}
                className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs sm:text-sm text-white focus:outline-none disabled:opacity-60 max-w-[250px] truncate"
              >
                {allTracksForSelect.map((t) => (
                  <option key={t.id} value={t.id}>
                    Lv.{t.level || 1} {t.nameTh} — {t.conditionLabel}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={cycleCamera}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Camera className="w-4 h-4 text-sky-400" />
              <span>
                {cameraMode === 'chase'
                  ? 'กล้องตามรถ'
                  : cameraMode === 'stadium'
                  ? 'มุมสนาม'
                  : 'มุมสูง'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden lg:inline text-[11px] text-slate-400 mr-1">
              [Space] ออกตัว/Boost · [B] เบรก · [C] กล้อง
            </span>
            {raceStatus === 'racing' ? (
              <>
                <button
                  type="button"
                  onClick={toggleBrake}
                  className={`px-4 py-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                    brakeActive
                      ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                      : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{brakeActive ? 'กำลังชะลอกันหลุด' : 'เบรกเข้าโค้ง'}</span>
                </button>
                <button
                  type="button"
                  disabled={boostEnergy < 20 || boostActive}
                  onClick={triggerBoost}
                  className={`px-6 py-2.5 rounded-lg font-display font-bold text-sm flex items-center gap-1.5 transition-colors cursor-pointer ${
                    boostActive
                      ? 'bg-amber-400 text-slate-950'
                      : boostEnergy >= 20
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Zap className="w-4 h-4" />
                  <span>{boostActive ? 'กำลัง BOOST!' : 'กด BOOST ความเร็ว'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={raceStatus === 'countdown'}
                onClick={startPractice}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm rounded-lg flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                <span>
                  {subMode === 'boss'
                    ? `ท้าดวล ${activeBoss.nameTh}`
                    : `ปล่อยตัวทดสอบ (${track.totalLaps} รอบ)`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Non-Overlapping Bottom Control Dock (< md) */}
      <div className="md:hidden shrink-0 bg-slate-900 text-white border-t border-slate-700 p-3 space-y-2.5">
        <div className="flex items-center gap-2">
          {subMode === 'boss' ? (
            <select
              disabled={raceStatus === 'racing' || raceStatus === 'countdown'}
              value={selectedBossStage}
              onChange={(e) => setSelectedBossStage(Number(e.target.value))}
              className="flex-1 min-w-0 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none disabled:opacity-60"
            >
              {BOSS_RIVALS.map((b) => {
                const locked = b.stage > (profile.bossStage || 1);
                return (
                  <option key={b.id} value={b.stage} disabled={locked}>
                    {locked ? `🔒 ${b.titleTh}` : `${b.titleTh} — ${b.nameTh}`}
                  </option>
                );
              })}
            </select>
          ) : (
            <select
              disabled={raceStatus === 'racing' || raceStatus === 'countdown' || subMode === 'tournament'}
              value={track.id}
              onChange={(e) => setSelectedTrackId(e.target.value)}
              className="flex-1 min-w-0 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none disabled:opacity-60"
            >
              {allTracksForSelect.map((t) => (
                <option key={t.id} value={t.id}>
                  Lv.{t.level || 1} {t.nameTh} ({t.conditionLabel})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={cycleCamera}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Camera className="w-4 h-4 text-sky-400" />
            <span>
              {cameraMode === 'chase'
                ? 'ตามรถ'
                : cameraMode === 'stadium'
                ? 'สนาม'
                : 'มุมสูง'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex-1 space-y-1">
            <div className="flex justify-between text-[11px] text-slate-300">
              <span>Boost</span>
              <span className="font-mono-num">{Math.round(boostEnergy)}%</span>
            </div>
            <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-100"
                style={{ width: `${boostEnergy}%` }}
              />
            </div>
          </div>

          {raceStatus === 'racing' ? (
            <>
              <button
                type="button"
                onClick={toggleBrake}
                className={`px-3 py-2.5 rounded-lg text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer border ${
                  brakeActive
                    ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                    : 'bg-slate-800 border-slate-700 text-slate-200'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>เบรก</span>
              </button>
              <button
                type="button"
                disabled={boostEnergy < 20 || boostActive}
                onClick={triggerBoost}
                className={`px-4 py-2.5 rounded-lg font-display font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer ${
                  boostActive
                    ? 'bg-amber-400 text-slate-950'
                    : boostEnergy >= 20
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                }`}
              >
                <Zap className="w-4 h-4" />
                <span>{boostActive ? 'BOOSTING' : 'BOOST'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={raceStatus === 'countdown'}
              onClick={startPractice}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              <span>ปล่อยตัว ({track.totalLaps} รอบ)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
