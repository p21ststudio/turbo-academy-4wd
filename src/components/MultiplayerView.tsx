import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  Plus,
  LogIn,
  Play,
  Check,
  Zap,
  ShieldCheck,
  Camera,
  Trophy,
  DoorOpen,
  Copy,
  Link2,
} from 'lucide-react';
import { TRACKS, getTrackBoostZone, getTrackById } from '../data/tracks';
import { isSupabaseConfigured } from '../supabase';
import {
  createSupabaseMultiplayerTransport,
  MultiplayerTransport,
  RoomEmoteEvent,
} from '../services/supabaseMultiplayer';
import {
  RaceRoomState,
  RaceRoomSummary,
  UserProfile,
} from '../types/game';
import { computeCarStats, evaluateTrackCompatibility } from '../utils/physics';
import { soundEngine } from '../utils/sound';
import { TrackMinimap } from './TrackMinimap';
import { RaceCameraMode, RaceTrackViewport, TrackRacerVisual } from './three/RaceTrackViewport';

const RACE_EMOTES = [
  { emoji: '🔥', label: 'สู้ตาย!' },
  { emoji: '⚡', label: 'แซงแล้ว!' },
  { emoji: '👏', label: 'เก่งมาก!' },
  { emoji: '😱', label: 'โค้งนี้เสียว!' },
] as const;

interface MultiplayerViewProps {
  profile: UserProfile;
  initialRoomCode?: string;
  onConsumeInitialRoomCode?: () => void;
  onFinishMultiplayer: (result: {
    trackId: string;
    lapTimeMs: number;
    rank: number;
    coinsEarned: number;
    reputationEarned: number;
    courseOut: boolean;
  }) => Promise<void>;
}

export function MultiplayerView({
  profile,
  initialRoomCode,
  onConsumeInitialRoomCode,
  onFinishMultiplayer,
}: MultiplayerViewProps) {
  const transportRef = useRef<MultiplayerTransport | null>(null);
  const [connected, setConnected] = useState(false);
  const [clientId, setClientId] = useState<string>('');
  const [rooms, setRooms] = useState<RaceRoomSummary[]>([]);
  const [activeRoom, setActiveRoom] = useState<RaceRoomState | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  const [newRoomName, setNewRoomName] = useState(`ห้องของ ${profile.displayName}`);
  const [newRoomTrackId, setNewRoomTrackId] = useState(TRACKS[0].id);
  const [joinCodeInput, setJoinCodeInput] = useState(() =>
    initialRoomCode ? initialRoomCode.toUpperCase() : ''
  );
  const [cameraMode, setCameraMode] = useState<RaceCameraMode>('chase');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [emoteFeed, setEmoteFeed] = useState<RoomEmoteEvent[]>([]);

  const [boostEnergy, setBoostEnergy] = useState(100);
  const [boostActive, setBoostActive] = useState(false);
  const [brakeActive, setBrakeActive] = useState(false);
  const recordedFinishRef = useRef<string | null>(null);
  const pendingInviteRef = useRef<string | null>(
    initialRoomCode ? initialRoomCode.trim().toUpperCase() : null
  );
  const lastEmoteSentRef = useRef<number>(0);

  const boostActiveRef = useRef(false);
  boostActiveRef.current = boostActive;
  const brakeActiveRef = useRef(false);
  brakeActiveRef.current = brakeActive;
  const boostEnergyRef = useRef(100);
  boostEnergyRef.current = boostEnergy;
  const setupRef = useRef(profile.equippedSetup);
  setupRef.current = profile.equippedSetup;
  const partLevelsRef = useRef(profile.partLevels);
  partLevelsRef.current = profile.partLevels;
  const onFinishMultiplayerRef = useRef(onFinishMultiplayer);
  onFinishMultiplayerRef.current = onFinishMultiplayer;
  const onConsumeInviteRef = useRef(onConsumeInitialRoomCode);
  onConsumeInviteRef.current = onConsumeInitialRoomCode;

  useEffect(() => {
    let unmounted = false;
    const callbacks = {
      onConnected: (id: string, initialRooms: RaceRoomSummary[]) => {
        if (unmounted) return;
        setConnected(true);
        setClientId(id);
        setRooms(initialRooms);
        setRoomError(null);
      },
      onDisconnected: () => {
        if (unmounted) return;
        setConnected(false);
      },
      onRoomList: (list: RaceRoomSummary[]) => {
        if (unmounted) return;
        setRooms(list);
      },
      onRoomState: (room: RaceRoomState) => {
        if (unmounted) return;
        setActiveRoom(room);
        setRoomError(null);
      },
      onRaceTick: (elapsedMs: number, racers: RaceRoomState['racers']) => {
        if (unmounted) return;
        setActiveRoom((prev) => (prev ? { ...prev, elapsedMs, racers } : null));
      },
      onRoomLeft: (list: RaceRoomSummary[]) => {
        if (unmounted) return;
        setActiveRoom(null);
        setEmoteFeed([]);
        setRooms(list);
      },
      onEmote: (emote: RoomEmoteEvent) => {
        if (unmounted) return;
        setEmoteFeed((prev) => [...prev.slice(-2), emote]);
        soundEngine.playEmote();
        window.setTimeout(() => {
          if (!unmounted) {
            setEmoteFeed((prev) => prev.filter((item) => item.id !== emote.id));
          }
        }, 3200);
      },
      onError: (message: string) => {
        if (unmounted) return;
        setRoomError(message);
      },
    };

    let transport: MultiplayerTransport;
    if (isSupabaseConfigured) {
      transport = createSupabaseMultiplayerTransport(callbacks);
    } else {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws`;
      let socket: WebSocket | null = null;
      let reconnectTimer: number | undefined;

      const openWs = () => {
        try {
          socket = new WebSocket(wsUrl);
        } catch {
          reconnectTimer = window.setTimeout(openWs, 2500);
          return;
        }
        socket.onopen = () => {
          if (!unmounted) setRoomError(null);
        };
        socket.onmessage = (event) => {
          if (unmounted) return;
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'connected') callbacks.onConnected(msg.clientId, msg.rooms || []);
            else if (msg.type === 'room:list') callbacks.onRoomList(msg.rooms || []);
            else if (msg.type === 'room:state') callbacks.onRoomState(msg.room);
            else if (msg.type === 'room:left') callbacks.onRoomLeft(msg.rooms || []);
            else if (msg.type === 'room:error') callbacks.onError(msg.error || 'เกิดข้อผิดพลาด');
            else if (msg.type === 'race:tick') callbacks.onRaceTick(msg.elapsedMs, msg.racers);
            else if (msg.type === 'room:emote' && msg.emote) callbacks.onEmote?.(msg.emote);
          } catch (err) {
            console.error('WS parse error:', err);
          }
        };
        socket.onclose = () => {
          if (unmounted) return;
          callbacks.onDisconnected();
          reconnectTimer = window.setTimeout(openWs, 2000);
        };
      };

      transport = {
        connect: () => openWs(),
        disconnect: () => {
          if (reconnectTimer) clearTimeout(reconnectTimer);
          socket?.close();
        },
        send: (payload) => {
          if (socket?.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(payload));
          }
        },
      };
    }

    transportRef.current = transport;
    transport.connect();
    return () => {
      unmounted = true;
      transport.disconnect();
      transportRef.current = null;
    };
  }, []);

  const currentTrack = useMemo(
    () => getTrackById(activeRoom?.trackId || TRACKS[0].id),
    [activeRoom?.trackId]
  );

  useEffect(() => {
    const status = activeRoom?.status;
    soundEngine.setBgmTheme(
      status === 'countdown' || status === 'racing' ? 'race' : 'garage'
    );
    return () => {
      soundEngine.setBgmTheme('garage');
    };
  }, [activeRoom?.status]);

  // Local player physics simulation during live WebSocket race
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'racing') {
      soundEngine.stopMotorHum();
      return;
    }

    recordedFinishRef.current = null;
    setBoostEnergy(100);
    setBoostActive(false);
    setBrakeActive(false);
    boostActiveRef.current = false;
    brakeActiveRef.current = false;
    soundEngine.playCountdownBeep(true);
    soundEngine.startMotorHum();

    const activeSetup = setupRef.current;
    const activeLevels = partLevelsRef.current;
    const carStats = computeCarStats(activeSetup, activeLevels);
    const compat = evaluateTrackCompatibility(activeSetup, currentTrack, activeLevels);
    const totalLaps = currentTrack.totalLaps;
    const controlDiff = currentTrack.controlDifficulty ?? 0.25;

    let rafId = 0;
    let lastTime = performance.now();
    let lastEmit = 0;
    let localProgress = 0;
    let localSpeed = 12;
    let localEnergy = 100;
    let lastLapChime = 0;
    let checked1 = false;
    let checked2 = false;
    let checked3 = false;
    let dangerBoostTimer = 0;
    let ended = false;

    const tick = (now: number) => {
      if (ended) return;
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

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

      const zone = getTrackBoostZone(currentTrack, localProgress);
      const phase = (localProgress % 1) * Math.PI * 4;
      const cornerFactor =
        1 - Math.max(0, Math.sin(phase)) * currentTrack.cornerSeverity * (0.18 + controlDiff * 0.1);

      let boostMul = 1.0;
      if (boostActiveRef.current) {
        boostMul = zone.rating === 'optimal' ? 1.32 : zone.rating === 'caution' ? 1.18 : 1.04;
      } else if (brakeActiveRef.current) {
        boostMul = zone.rating === 'danger' ? 0.88 : 0.8;
      }

      const targetKmh = carStats.maxKmh * cornerFactor * boostMul;
      localSpeed += (targetKmh - localSpeed) * Math.min(1, dt * 4.5);
      localProgress += (1 / compat.estimatedLapSec) * cornerFactor * boostMul * dt;

      const wholeLaps = Math.floor(localProgress);
      if (wholeLaps > lastLapChime && wholeLaps < totalLaps) {
        lastLapChime = wholeLaps;
        soundEngine.playLapChime(wholeLaps === totalLaps - 1);
      }

      soundEngine.updateMotorSpeed(localSpeed, boostActiveRef.current);

      let didCourseOut = false;
      const rollCourseOut = () => {
        const zoneRiskBonus = boostActiveRef.current
          ? zone.rating === 'optimal'
            ? 4
            : zone.rating === 'caution'
            ? 14 * (0.7 + controlDiff)
            : 38 * (0.7 + controlDiff)
          : 0;
        const baseRisk = compat.courseOutRiskPct + zoneRiskBonus;
        const effectiveRisk = brakeActiveRef.current ? baseRisk * 0.25 : baseRisk;
        return Math.random() * 100 < effectiveRisk * 0.5;
      };

      if (boostActiveRef.current && zone.rating === 'danger') {
        dangerBoostTimer += dt;
        if (dangerBoostTimer >= 0.45) {
          dangerBoostTimer = 0;
          if (rollCourseOut()) didCourseOut = true;
        }
      } else {
        dangerBoostTimer = 0;
      }

      if (!didCourseOut && !checked1 && localProgress >= 0.72) {
        checked1 = true;
        if (rollCourseOut()) didCourseOut = true;
      }
      if (!didCourseOut && !checked2 && localProgress >= 1.52) {
        checked2 = true;
        if (rollCourseOut()) didCourseOut = true;
      }
      if (!didCourseOut && !checked3 && localProgress >= 2.32) {
        checked3 = true;
        if (rollCourseOut()) didCourseOut = true;
      }

      if (didCourseOut || localProgress >= totalLaps || now - lastEmit >= 55) {
        lastEmit = now;
        transportRef.current?.send({
          type: 'race:progress',
          progress: Math.min(totalLaps, localProgress),
          speedKmh: didCourseOut ? 0 : Math.round(localSpeed),
          boostActive: boostActiveRef.current,
          courseOut: didCourseOut,
        });
      }

      if (didCourseOut || localProgress >= totalLaps) {
        ended = true;
        soundEngine.stopMotorHum();
        if (didCourseOut) soundEngine.playCourseOut();
        else soundEngine.playUnlockFanfare();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      ended = true;
      cancelAnimationFrame(rafId);
      soundEngine.stopMotorHum();
    };
  }, [activeRoom?.status, activeRoom?.roomId, currentTrack]);

  // Persist result once when finished
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'finished') return;
    const me = activeRoom.racers.find((r) => r.clientId === clientId);
    if (!me) return;
    const finishKey = `${activeRoom.roomId}_${activeRoom.elapsedMs}`;
    if (recordedFinishRef.current === finishKey) return;
    recordedFinishRef.current = finishKey;

    const myRank = me.rank || activeRoom.racers.length;
    const coinsEarned = me.courseOut ? 20 : Math.max(40, (5 - myRank) * 65);
    const reputationEarned = me.courseOut
      ? 3
      : 15 + (currentTrack.level || 1) * 3 + Math.max(0, (4 - myRank) * 10);
    onFinishMultiplayerRef.current({
      trackId: activeRoom.trackId,
      lapTimeMs: Math.max(3000, me.finishTimeMs || activeRoom.elapsedMs || 15000),
      rank: myRank,
      coinsEarned,
      reputationEarned,
      courseOut: me.courseOut,
    });
  }, [activeRoom, clientId, currentTrack.level]);

  const sendMsg = (payload: Record<string, unknown>) => {
    transportRef.current?.send(payload);
  };

  // Auto-join room when arriving via shared ?room=XXXXX invite link
  useEffect(() => {
    if (initialRoomCode) {
      const normalized = initialRoomCode.trim().toUpperCase();
      if (normalized) {
        pendingInviteRef.current = normalized;
        setJoinCodeInput(normalized);
      }
    }
  }, [initialRoomCode]);

  useEffect(() => {
    if (!connected || activeRoom || !pendingInviteRef.current) return;
    const code = pendingInviteRef.current;
    pendingInviteRef.current = null;
    transportRef.current?.send({
      type: 'room:join',
      roomId: code,
      uid: profile.uid,
      racerName: profile.displayName,
      setup: setupRef.current,
      partLevels: partLevelsRef.current,
    });
    onConsumeInviteRef.current?.();
  }, [connected, activeRoom, profile.uid, profile.displayName]);

  const handleSendEmote = (emoji: string, label: string) => {
    if (!activeRoom) return;
    const now = Date.now();
    if (now - lastEmoteSentRef.current < 600) return;
    lastEmoteSentRef.current = now;
    sendMsg({
      type: 'room:emote',
      racerName: profile.displayName,
      emoji,
      label,
    });
  };

  const handleCopyValue = (type: 'code' | 'link', text: string) => {
    navigator.clipboard?.writeText(text);
    soundEngine.playEquip();
    setCopiedType(type);
    window.setTimeout(() => {
      setCopiedType((cur) => (cur === type ? null : cur));
    }, 2500);
  };

  // Desktop keyboard controls during multiplayer session
  const keyActionRef = useRef<{
    status: RaceRoomState['status'] | null;
    sendEmote: (emoji: string, label: string) => void;
  }>({ status: null, sendEmote: handleSendEmote });
  keyActionRef.current = {
    status: activeRoom?.status || null,
    sendEmote: handleSendEmote,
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
      const { status, sendEmote } = keyActionRef.current;
      if (!status) return;

      if (e.code === 'Space' && status === 'racing') {
        e.preventDefault();
        if (boostEnergyRef.current >= 20 && !boostActiveRef.current) {
          brakeActiveRef.current = false;
          boostActiveRef.current = true;
          setBrakeActive(false);
          setBoostActive(true);
          soundEngine.playBoost();
        }
      } else if ((e.code === 'KeyB' || e.code === 'ArrowDown') && status === 'racing') {
        e.preventDefault();
        const nextBrake = !brakeActiveRef.current;
        brakeActiveRef.current = nextBrake;
        setBrakeActive(nextBrake);
        if (nextBrake) {
          boostActiveRef.current = false;
          setBoostActive(false);
          soundEngine.playBrakeScreech();
        }
      } else if (e.code === 'KeyC') {
        setCameraMode((m) =>
          m === 'chase' ? 'stadium' : m === 'stadium' ? 'overhead' : 'chase'
        );
      } else if (e.code === 'Digit1') {
        sendEmote(RACE_EMOTES[0].emoji, RACE_EMOTES[0].label);
      } else if (e.code === 'Digit2') {
        sendEmote(RACE_EMOTES[1].emoji, RACE_EMOTES[1].label);
      } else if (e.code === 'Digit3') {
        sendEmote(RACE_EMOTES[2].emoji, RACE_EMOTES[2].label);
      } else if (e.code === 'Digit4') {
        sendEmote(RACE_EMOTES[3].emoji, RACE_EMOTES[3].label);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleCreateRoom = () => {
    sendMsg({
      type: 'room:create',
      roomName: newRoomName,
      trackId: newRoomTrackId,
      uid: profile.uid,
      racerName: profile.displayName,
      setup: profile.equippedSetup,
      partLevels: profile.partLevels,
    });
  };

  const handleJoinRoom = (roomId: string) => {
    sendMsg({
      type: 'room:join',
      roomId,
      uid: profile.uid,
      racerName: profile.displayName,
      setup: profile.equippedSetup,
      partLevels: profile.partLevels,
    });
  };

  const me = activeRoom?.racers.find((r) => r.clientId === clientId);
  const isHost = activeRoom?.hostClientId === clientId;

  const racerVisuals: TrackRacerVisual[] = useMemo(
    () =>
      (activeRoom?.racers || []).map((r) => ({
        id: r.clientId,
        racerName: r.racerName,
        setup: r.setup,
        laneIndex: r.laneIndex,
        progress: r.progress,
        speedKmh: r.speedKmh,
        boostActive: r.boostActive,
        courseOut: r.courseOut,
      })),
    [activeRoom?.racers]
  );

  // ==================== IN-RACE / COUNTDOWN / FINISHED 3D ARENA ====================
  if (
    activeRoom &&
    (activeRoom.status === 'countdown' ||
      activeRoom.status === 'racing' ||
      activeRoom.status === 'finished')
  ) {
    const sortedRacers = [...activeRoom.racers].sort((a, b) => {
      if (a.rank && b.rank) return a.rank - b.rank;
      if (a.rank) return -1;
      if (b.rank) return 1;
      return b.progress - a.progress;
    });

    return (
      <div className="flex-1 flex flex-col min-h-0 h-[calc(100dvh-100px)] sm:h-[calc(100dvh-108px)] lg:h-[calc(100dvh-64px)] bg-slate-900 overflow-hidden relative">
        {/* Mobile/Tablet Non-Blocking Live Standings Bar (< md) */}
        <div className="md:hidden shrink-0 bg-slate-900 text-white border-b border-slate-700 px-3 py-2 flex items-center justify-between gap-2 overflow-x-auto">
          <span className="font-mono-num text-xs font-bold text-amber-400 shrink-0">
            {(activeRoom.elapsedMs / 1000).toFixed(1)}s
          </span>
          <div className="flex items-center gap-3 overflow-x-auto">
            {sortedRacers.map((r, idx) => (
              <div key={r.clientId} className="flex items-center gap-1 text-[11px] shrink-0">
                <span className="font-bold text-amber-400">#{idx + 1}</span>
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: r.setup.bodyColor }}
                />
                <span className="max-w-[72px] truncate">{r.racerName}</span>
                <span className="font-mono-num text-slate-400">
                  {r.courseOut
                    ? 'หลุด'
                    : r.finished
                    ? `${((r.finishTimeMs || 0) / 1000).toFixed(1)}s`
                    : `${Math.round((r.progress / currentTrack.totalLaps) * 100)}%`}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex-1 min-h-[280px] bg-sky-200 overflow-hidden">
          <RaceTrackViewport
            track={currentTrack}
            racers={racerVisuals}
            followRacerId={clientId}
            cameraMode={cameraMode}
          />

          {/* Desktop Top-Left Live Standings Strip (md+) */}
          <div className="hidden md:block absolute top-3 left-3 z-10 w-64 bg-slate-900/90 text-white rounded-xl p-3 border border-slate-700 shadow-lg space-y-1.5">
            <div className="flex items-center justify-between text-xs pb-1.5 border-b border-slate-700 gap-1.5">
              <span className="font-bold text-amber-400 truncate">
                Lv.{currentTrack.level || 1} {currentTrack.nameTh}
              </span>
              <span className="font-mono-num text-slate-300 shrink-0">
                {(activeRoom.elapsedMs / 1000).toFixed(1)}s
              </span>
            </div>
            {sortedRacers.map((r, idx) => (
              <div key={r.clientId} className="flex items-center justify-between text-xs gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-num font-bold w-4 text-amber-400">{idx + 1}.</span>
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: r.setup.bodyColor }}
                  />
                  <span className="truncate font-medium">
                    {r.racerName}
                    {r.clientId === clientId ? ' (คุณ)' : ''}
                  </span>
                </div>
                <span className="font-mono-num text-slate-300 shrink-0">
                  {r.courseOut
                    ? 'หลุดราง'
                    : r.finished
                    ? `${((r.finishTimeMs || 0) / 1000).toFixed(2)}s`
                    : `${Math.round((r.progress / currentTrack.totalLaps) * 100)}%`}
                </span>
              </div>
            ))}
          </div>

          {/* Live Boost Zone Banner while racing */}
          {activeRoom.status === 'racing' && me && !me.courseOut && (
            (() => {
              const mpZone = getTrackBoostZone(currentTrack, me.progress);
              return (
                <div
                  className={`absolute top-2.5 left-2.5 md:left-1/2 md:-translate-x-1/2 z-10 max-w-[52%] md:max-w-xs px-3 py-1.5 rounded-lg border shadow-md text-[11px] font-bold pointer-events-none ${
                    mpZone.rating === 'optimal'
                      ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                      : mpZone.rating === 'danger'
                      ? 'bg-rose-950/90 border-rose-400 text-rose-200'
                      : 'bg-amber-950/90 border-amber-400 text-amber-200'
                  }`}
                >
                  {mpZone.labelTh}
                </div>
              );
            })()
          )}

          {/* Top-Right Live Track Minimap */}
          <div className="absolute top-2.5 right-2.5 z-10">
            <TrackMinimap track={currentTrack} racers={racerVisuals} followRacerId={clientId} />
          </div>

          {/* Live Floating Emote Feed */}
          {emoteFeed.length > 0 && (
            <div className="absolute top-12 md:top-14 left-2.5 md:left-1/2 md:-translate-x-1/2 z-20 flex flex-col items-start md:items-center gap-1.5 pointer-events-none">
              {emoteFeed.map((em) => (
                <div
                  key={em.id}
                  className="px-3 py-1 rounded-lg bg-slate-950/90 border border-amber-400/60 text-white text-xs font-semibold shadow-lg flex items-center gap-1.5"
                >
                  <span className="text-base leading-none">{em.emoji}</span>
                  <span className="text-amber-300 font-bold max-w-[90px] truncate">
                    {em.racerName}
                  </span>
                  <span>{em.label}</span>
                </div>
              ))}
            </div>
          )}

          {/* Countdown Overlay */}
          {activeRoom.status === 'countdown' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
              <div className="bg-slate-900/90 text-amber-400 font-display text-6xl sm:text-7xl font-bold px-10 py-6 sm:px-12 sm:py-8 rounded-2xl border-2 border-amber-400 shadow-2xl">
                {activeRoom.countdownSec > 0 ? activeRoom.countdownSec : 'GO!'}
              </div>
            </div>
          )}

          {/* Podium Results Modal */}
          {activeRoom.status === 'finished' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/60 p-4">
              <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-4 max-h-[90%] overflow-y-auto">
                <div className="text-center">
                  <Trophy className="w-11 h-11 text-amber-500 mx-auto mb-1.5" />
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                    สรุปผลการแข่งขันมัลติเพลเยอร์
                  </h2>
                </div>

                <div className="space-y-2">
                  {sortedRacers.map((r, idx) => (
                    <div
                      key={r.clientId}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                        idx === 0 ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-display text-lg font-bold text-slate-900 w-6 shrink-0">
                          #{r.rank || idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">
                            {r.racerName}
                          </div>
                          <div className="text-xs text-slate-500 truncate">{r.setup.carName}</div>
                        </div>
                      </div>
                      <div className="font-mono-num text-sm font-bold text-blue-600 shrink-0">
                        {r.courseOut
                          ? 'Course-Out'
                          : r.finishTimeMs
                          ? `${(r.finishTimeMs / 1000).toFixed(2)}s`
                          : 'ไม่จบ'}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => sendMsg({ type: 'race:rematch' })}
                      className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
                    >
                      กลับห้องรอแข่งใหม่
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => sendMsg({ type: 'room:leave' })}
                    className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    ออกจากห้อง
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Desktop Bottom Race HUD (md+) */}
          <div className="hidden md:flex absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[94%] max-w-4xl bg-slate-900/95 text-white rounded-xl border border-slate-700 p-3 items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <span className="font-mono-num text-2xl font-bold shrink-0">
                {me?.speedKmh || 0} km/h
              </span>
              <div className="flex-1 max-w-[160px] min-w-[100px]">
                <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                  <span>Boost</span>
                  <span className="font-mono-num">{Math.round(boostEnergy)}%</span>
                </div>
                <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-amber-400" style={{ width: `${boostEnergy}%` }} />
                </div>
              </div>
              <div className="hidden lg:flex items-center gap-1 border-l border-slate-700 pl-2.5">
                {RACE_EMOTES.map((em) => (
                  <button
                    key={em.emoji}
                    type="button"
                    title={em.label}
                    onClick={() => handleSendEmote(em.emoji, em.label)}
                    className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-base flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                  >
                    {em.emoji}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden xl:inline text-[11px] text-slate-400 mr-1">
                [Space] Boost · [B] เบรก · [C] กล้อง
              </span>
              <button
                type="button"
                onClick={() =>
                  setCameraMode((m) =>
                    m === 'chase' ? 'stadium' : m === 'stadium' ? 'overhead' : 'chase'
                  )
                }
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-4 h-4 text-sky-400" />
                <span>สลับกล้อง</span>
              </button>

              <button
                type="button"
                disabled={activeRoom.status !== 'racing'}
                onClick={() => {
                  const nextBrake = !brakeActive;
                  setBrakeActive(nextBrake);
                  if (nextBrake) {
                    setBoostActive(false);
                    soundEngine.playBrakeScreech();
                  }
                }}
                className={`px-3.5 py-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                  brakeActive
                    ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                    : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700 disabled:opacity-50'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{brakeActive ? 'กำลังชะลอกันหลุด' : 'เบรกเข้าโค้ง'}</span>
              </button>

              <button
                type="button"
                disabled={activeRoom.status !== 'racing' || boostEnergy < 20 || boostActive}
                onClick={() => {
                  setBrakeActive(false);
                  setBoostActive(true);
                  soundEngine.playBoost();
                }}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-display font-bold text-sm rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Zap className="w-4 h-4" />
                <span>{boostActive ? 'BOOSTING' : 'BOOST'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Non-Overlapping Bottom Control Dock (< md) */}
        <div className="md:hidden shrink-0 bg-slate-900 text-white border-t border-slate-700 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {RACE_EMOTES.map((em) => (
                <button
                  key={em.emoji}
                  type="button"
                  onClick={() => handleSendEmote(em.emoji, em.label)}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs flex items-center gap-1 cursor-pointer active:scale-95"
                >
                  <span>{em.emoji}</span>
                  <span className="text-[10px] text-slate-300">{em.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between mb-1">
                <span className="font-mono-num text-base font-bold">{me?.speedKmh || 0} km/h</span>
                <span className="font-mono-num text-[11px] text-amber-300">
                  Boost {Math.round(boostEnergy)}%
                </span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full bg-amber-400" style={{ width: `${boostEnergy}%` }} />
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setCameraMode((m) =>
                    m === 'chase' ? 'stadium' : m === 'stadium' ? 'overhead' : 'chase'
                  )
                }
                className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs cursor-pointer"
                aria-label="สลับกล้อง"
              >
                <Camera className="w-4 h-4 text-sky-400" />
              </button>
              <button
                type="button"
                disabled={activeRoom.status !== 'racing'}
                onClick={() => {
                  const nextBrake = !brakeActive;
                  setBrakeActive(nextBrake);
                  if (nextBrake) {
                    setBoostActive(false);
                    soundEngine.playBrakeScreech();
                  }
                }}
                className={`px-2.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer border ${
                  brakeActive
                    ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                    : 'bg-slate-800 border-slate-700 text-slate-200 disabled:opacity-50'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>เบรก</span>
              </button>
              <button
                type="button"
                disabled={activeRoom.status !== 'racing' || boostEnergy < 20 || boostActive}
                onClick={() => {
                  setBrakeActive(false);
                  setBoostActive(true);
                  soundEngine.playBoost();
                }}
                className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-display font-bold text-xs rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <Zap className="w-4 h-4" />
                <span>{boostActive ? 'BOOSTING' : 'BOOST'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== LOBBY & WAITING ROOM ====================
  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 lg:px-8 py-4 sm:py-6 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-slate-900">
            สนามแข่งมัลติเพลเยอร์เรียลไทม์
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            สร้างห้องหรือใส่รหัสห้องเพื่อแข่งขันสดพร้อมเพื่อนสูงสุด 4 คันแบบเรียลไทม์
          </p>
        </div>
        <span className="text-xs font-medium text-slate-600">
          สถานะเซิร์ฟเวอร์: {connected ? 'เชื่อมต่อสดพร้อมแข่ง' : 'กำลังเชื่อมต่อ...'}
        </span>
      </div>

      {roomError && (
        <div className="mb-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {roomError}
        </div>
      )}

      {activeRoom ? (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {activeRoom.roomName}
                </h2>
                <button
                  type="button"
                  onClick={() => handleCopyValue('code', activeRoom.roomId)}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs font-mono-num font-bold text-slate-800 flex items-center gap-1 cursor-pointer"
                >
                  <span>
                    {copiedType === 'code' ? 'คัดลอกรหัสแล้ว!' : `รหัสห้อง: ${activeRoom.roomId}`}
                  </span>
                  <Copy className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyValue(
                      'link',
                      `${window.location.origin}/?room=${activeRoom.roomId}`
                    )
                  }
                  className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                    copiedType === 'link'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      : 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-700'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>
                    {copiedType === 'link'
                      ? 'คัดลอกลิงก์แล้ว! ส่งให้เพื่อนได้เลย'
                      : 'คัดลอกลิงก์ชวนเพื่อน'}
                  </span>
                </button>
              </div>
              <p className="text-sm text-slate-600 mt-1">
                สนาม: {currentTrack.nameTh} ({currentTrack.conditionLabel})
              </p>
            </div>

            <button
              type="button"
              onClick={() => sendMsg({ type: 'room:leave' })}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <DoorOpen className="w-4 h-4" />
              <span>ออกจากห้อง</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((slot) => {
              const racer = activeRoom.racers[slot];
              if (!racer) {
                return (
                  <div
                    key={slot}
                    className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-center min-h-[140px] text-slate-400 text-xs"
                  >
                    <Users className="w-5 h-5 mb-1.5" />
                    <span>เลนที่ {slot + 1} — ว่าง</span>
                  </div>
                );
              }
              const stats = computeCarStats(racer.setup, racer.partLevels);
              return (
                <div
                  key={racer.clientId}
                  className={`p-4 rounded-xl border min-h-[140px] flex flex-col justify-between ${
                    racer.ready ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-semibold text-slate-500">
                        เลนที่ {racer.laneIndex + 1}
                      </span>
                      <span
                        className={`text-xs font-bold ${
                          racer.ready ? 'text-emerald-700' : 'text-amber-600'
                        }`}
                      >
                        {racer.ready ? 'พร้อมแล้ว' : 'รอเตรียมรถ'}
                      </span>
                    </div>
                    <h3 className="font-bold text-slate-900 truncate">{racer.racerName}</h3>
                    <p className="text-xs text-slate-600 truncate">{racer.setup.carName}</p>
                  </div>
                  <div className="pt-2 border-t border-slate-200/80 text-xs font-mono-num text-slate-700 flex justify-between">
                    <span>{stats.maxKmh} km/h</span>
                    <span>{stats.gearRatio.toFixed(1)}:1</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Waiting Room Quick Emote Bar & Feed */}
          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500 mr-1">ทักทายในห้อง:</span>
              {RACE_EMOTES.map((em) => (
                <button
                  key={em.emoji}
                  type="button"
                  onClick={() => handleSendEmote(em.emoji, em.label)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-800 flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span>{em.emoji}</span>
                  <span>{em.label}</span>
                </button>
              ))}
            </div>

            {emoteFeed.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {emoteFeed.map((em) => (
                  <span
                    key={em.id}
                    className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs text-slate-800 font-medium"
                  >
                    {em.emoji} <strong>{em.racerName}</strong>: {em.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={() =>
                sendMsg({
                  type: 'room:ready',
                  ready: !me?.ready,
                  setup: profile.equippedSetup,
                  partLevels: profile.partLevels,
                })
              }
              className={`px-5 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2 cursor-pointer ${
                me?.ready
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <Check className="w-4 h-4" />
              <span>{me?.ready ? 'ยกเลิกสถานะพร้อม' : 'กดพร้อมลงสนาม'}</span>
            </button>

            {isHost && (
              <button
                type="button"
                onClick={() => sendMsg({ type: 'race:start' })}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>เริ่มปล่อยตัวการแข่งขัน</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Create or Join by Code */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-blue-600" />
                <span>สร้างห้องแข่งใหม่</span>
              </h2>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อห้อง</label>
                  <input
                    type="text"
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    maxLength={40}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">เลือกสนาม</label>
                  <select
                    value={newRoomTrackId}
                    onChange={(e) => setNewRoomTrackId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                  >
                    {TRACKS.map((t) => (
                      <option key={t.id} value={t.id}>
                        Lv.{t.level || 1} {t.nameTh} ({t.conditionLabel})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={!connected}
                  onClick={handleCreateRoom}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  เปิดห้องแข่งขัน
                </button>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-900">เข้าร่วมด้วยรหัสห้อง</h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="เช่น AB12C"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  maxLength={8}
                  className="min-w-0 flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num uppercase focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  disabled={!connected || !joinCodeInput.trim()}
                  onClick={() => handleJoinRoom(joinCodeInput)}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <LogIn className="w-4 h-4" />
                  <span>เข้าห้อง</span>
                </button>
              </div>
            </div>
          </div>

          {/* Active Rooms List */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">ห้องแข่งที่เปิดอยู่ตอนนี้</h2>
              <button
                type="button"
                onClick={() => sendMsg({ type: 'room:list' })}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                รีเฟรชรายการ
              </button>
            </div>

            {rooms.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                ยังไม่มีห้องแข่งที่เปิดอยู่ กดสร้างห้องใหม่ทางซ้ายเพื่อชวนเพื่อนมาแข่งได้เลย!
              </div>
            ) : (
              <div className="space-y-3">
                {rooms.map((rm) => {
                  const t = getTrackById(rm.trackId);
                  return (
                    <div
                      key={rm.roomId}
                      className="p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{rm.roomName}</span>
                          <span className="font-mono-num text-xs text-slate-500">
                            #{rm.roomId}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {t.nameTh} · โฮสต์: {rm.hostName} ·{' '}
                          <span className="font-mono-num">
                            {rm.playerCount}/{rm.maxPlayers} คัน
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={rm.status !== 'waiting' || rm.playerCount >= rm.maxPlayers}
                        onClick={() => handleJoinRoom(rm.roomId)}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        {rm.status === 'waiting' ? 'เข้าร่วมห้อง' : 'กำลังแข่ง'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
