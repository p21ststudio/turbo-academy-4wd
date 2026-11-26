import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../supabase';
import { CarSetup, RaceRoomState, RaceRoomSummary, RoomRacerState } from '../types/game';

const TOTAL_LAPS = 3;

export interface RoomEmoteEvent {
  id: string;
  clientId: string;
  racerName: string;
  emoji: string;
  label: string;
  sentAt: number;
}

export interface MultiplayerCallbacks {
  onConnected: (clientId: string, rooms: RaceRoomSummary[]) => void;
  onDisconnected: () => void;
  onRoomList: (rooms: RaceRoomSummary[]) => void;
  onRoomState: (room: RaceRoomState) => void;
  onRaceTick: (elapsedMs: number, racers: RoomRacerState[]) => void;
  onRoomLeft: (rooms: RaceRoomSummary[]) => void;
  onEmote?: (emote: RoomEmoteEvent) => void;
  onError: (message: string) => void;
}

export interface MultiplayerTransport {
  connect: () => void;
  disconnect: () => void;
  send: (msg: Record<string, unknown>) => void;
}

function serializeRoomSummary(room: RaceRoomState): RaceRoomSummary {
  const host = room.racers.find((r) => r.clientId === room.hostClientId);
  return {
    roomId: room.roomId,
    roomName: room.roomName,
    trackId: room.trackId,
    status: room.status,
    playerCount: room.racers.length,
    maxPlayers: 4,
    hostName: host?.racerName || 'Host',
  };
}

export function createSupabaseMultiplayerTransport(
  cb: MultiplayerCallbacks
): MultiplayerTransport {
  const clientId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  let lobbyChannel: RealtimeChannel | null = null;
  let roomChannel: RealtimeChannel | null = null;
  let hostRoom: RaceRoomState | null = null;
  let joinedRoom: RaceRoomState | null = null;
  let joinTimeout: number | undefined;
  let countdownTimer: number | undefined;
  let broadcastTimer: number | undefined;
  let startTimeMs = 0;
  let destroyed = false;

  const collectLobbyRooms = (): RaceRoomSummary[] => {
    if (!lobbyChannel) return [];
    const state = lobbyChannel.presenceState<{ room?: RaceRoomSummary }>();
    const out: RaceRoomSummary[] = [];
    for (const metas of Object.values(state)) {
      for (const m of metas) {
        if (m && m.room && m.room.roomId) {
          out.push(m.room);
        }
      }
    }
    return out;
  };

  const clearHostTimers = () => {
    if (countdownTimer) {
      window.clearInterval(countdownTimer);
      countdownTimer = undefined;
    }
    if (broadcastTimer) {
      window.clearInterval(broadcastTimer);
      broadcastTimer = undefined;
    }
  };

  const trackHostLobby = () => {
    if (!lobbyChannel) return;
    if (hostRoom) {
      void lobbyChannel.track({ room: serializeRoomSummary(hostRoom) });
    } else {
      void lobbyChannel.untrack();
    }
  };

  const emitRoomStateAsHost = (room: RaceRoomState) => {
    hostRoom = room;
    joinedRoom = room;
    cb.onRoomState(room);
    trackHostLobby();
    void roomChannel?.send({
      type: 'broadcast',
      event: 'host:state',
      payload: { room },
    });
  };

  const leaveRoomChannel = async () => {
    if (joinTimeout) {
      window.clearTimeout(joinTimeout);
      joinTimeout = undefined;
    }
    if (hostRoom && roomChannel) {
      await roomChannel.send({
        type: 'broadcast',
        event: 'client:action',
        payload: { type: 'room:leave', clientId },
      });
    } else if (joinedRoom && roomChannel) {
      await roomChannel.send({
        type: 'broadcast',
        event: 'client:action',
        payload: { type: 'room:leave', clientId },
      });
    }
    clearHostTimers();
    hostRoom = null;
    joinedRoom = null;
    trackHostLobby();
    if (roomChannel && supabase) {
      await supabase.removeChannel(roomChannel);
      roomChannel = null;
    }
  };

  const startHostCountdown = () => {
    if (!hostRoom || hostRoom.status !== 'waiting') return;
    clearHostTimers();
    const nextRoom: RaceRoomState = {
      ...hostRoom,
      status: 'countdown',
      countdownSec: 3,
      elapsedMs: 0,
      racers: hostRoom.racers.map((r) => ({
        ...r,
        progress: 0,
        speedKmh: 0,
        boostActive: false,
        courseOut: false,
        finished: false,
        finishTimeMs: null,
        rank: null,
      })),
    };
    emitRoomStateAsHost(nextRoom);

    countdownTimer = window.setInterval(() => {
      if (!hostRoom) {
        clearHostTimers();
        return;
      }
      const nextSec = hostRoom.countdownSec - 1;
      if (nextSec > 0) {
        emitRoomStateAsHost({ ...hostRoom, countdownSec: nextSec });
      } else {
        if (countdownTimer) {
          window.clearInterval(countdownTimer);
          countdownTimer = undefined;
        }
        startTimeMs = Date.now();
        emitRoomStateAsHost({ ...hostRoom, status: 'racing', countdownSec: 0, elapsedMs: 0 });

        broadcastTimer = window.setInterval(() => {
          if (!hostRoom || hostRoom.status !== 'racing') {
            clearHostTimers();
            return;
          }
          const elapsed = Date.now() - startTimeMs;
          const allDone =
            hostRoom.racers.length > 0 &&
            hostRoom.racers.every((r) => r.finished || r.courseOut);
          if (allDone || elapsed > 180000) {
            clearHostTimers();
            emitRoomStateAsHost({
              ...hostRoom,
              status: 'finished',
              elapsedMs: elapsed,
            });
            return;
          }
          const updated = { ...hostRoom, elapsedMs: elapsed };
          hostRoom = updated;
          joinedRoom = updated;
          cb.onRaceTick(elapsed, updated.racers);
          void roomChannel?.send({
            type: 'broadcast',
            event: 'host:tick',
            payload: { elapsedMs: elapsed, racers: updated.racers },
          });
        }, 50);
      }
    }, 1000);
  };

  const handleHostAction = (msg: Record<string, unknown>) => {
    if (!hostRoom || hostRoom.hostClientId !== clientId) return;
    const senderId = String(msg.clientId || '');
    const type = String(msg.type || '');

    if (type === 'room:join') {
      if (senderId === clientId) return;
      if (hostRoom.status !== 'waiting') {
        void roomChannel?.send({
          type: 'broadcast',
          event: 'host:error',
          payload: { targetClientId: senderId, error: 'ห้องนี้กำลังแข่งขันอยู่' },
        });
        return;
      }
      const exists = hostRoom.racers.some((r) => r.clientId === senderId);
      if (!exists && hostRoom.racers.length >= 4) {
        void roomChannel?.send({
          type: 'broadcast',
          event: 'host:error',
          payload: { targetClientId: senderId, error: 'ห้องเต็มแล้ว (สูงสุด 4 คน)' },
        });
        return;
      }
      const nextRacers = exists
        ? hostRoom.racers
        : [
            ...hostRoom.racers,
            {
              clientId: senderId,
              uid: String(msg.uid || senderId),
              racerName: String(msg.racerName || 'Racer').slice(0, 40),
              setup: msg.setup as CarSetup,
              partLevels: (msg.partLevels as Record<string, number>) || {},
              laneIndex: hostRoom.racers.length,
              ready: false,
              progress: 0,
              speedKmh: 0,
              boostActive: false,
              courseOut: false,
              finished: false,
              finishTimeMs: null,
              rank: null,
            },
          ];
      emitRoomStateAsHost({ ...hostRoom, racers: nextRacers });
      return;
    }

    if (type === 'room:leave') {
      const remaining = hostRoom.racers
        .filter((r) => r.clientId !== senderId)
        .map((r, idx) => ({
          ...r,
          laneIndex: hostRoom?.status === 'waiting' ? idx : r.laneIndex,
        }));
      if (remaining.length === 0) {
        clearHostTimers();
        hostRoom = null;
        trackHostLobby();
        return;
      }
      const nextHostId =
        hostRoom.hostClientId === senderId ? remaining[0].clientId : hostRoom.hostClientId;
      emitRoomStateAsHost({
        ...hostRoom,
        hostClientId: nextHostId,
        racers: remaining,
      });
      return;
    }

    if (type === 'room:ready') {
      if (hostRoom.status !== 'waiting') return;
      const nextRacers = hostRoom.racers.map((r) =>
        r.clientId === senderId
          ? {
              ...r,
              ready: Boolean(msg.ready),
              setup: (msg.setup as CarSetup) || r.setup,
              partLevels: (msg.partLevels as Record<string, number>) || r.partLevels,
            }
          : r
      );
      emitRoomStateAsHost({ ...hostRoom, racers: nextRacers });
      return;
    }

    if (type === 'race:start') {
      if (senderId === clientId) startHostCountdown();
      return;
    }

    if (type === 'race:rematch') {
      if (senderId !== clientId) return;
      clearHostTimers();
      emitRoomStateAsHost({
        ...hostRoom,
        status: 'waiting',
        countdownSec: 3,
        elapsedMs: 0,
        racers: hostRoom.racers.map((r, idx) => ({
          ...r,
          laneIndex: idx,
          ready: false,
          progress: 0,
          speedKmh: 0,
          boostActive: false,
          courseOut: false,
          finished: false,
          finishTimeMs: null,
          rank: null,
        })),
      });
      return;
    }

    if (type === 'race:progress') {
      if (hostRoom.status !== 'racing') return;
      const finishedBefore = hostRoom.racers.filter((r) => r.finished).length;
      const nextRacers = hostRoom.racers.map((r) => {
        if (r.clientId !== senderId || r.finished || r.courseOut) return r;
        const clampedProgress = Math.max(
          r.progress,
          Math.min(TOTAL_LAPS, Number(msg.progress) || 0)
        );
        if (msg.courseOut) {
          return {
            ...r,
            progress: clampedProgress,
            speedKmh: 0,
            boostActive: false,
            courseOut: true,
            rank: hostRoom!.racers.length,
          };
        }
        if (clampedProgress >= TOTAL_LAPS) {
          return {
            ...r,
            progress: TOTAL_LAPS,
            speedKmh: Math.max(0, Math.min(85, Number(msg.speedKmh) || 0)),
            boostActive: Boolean(msg.boostActive),
            finished: true,
            finishTimeMs: Date.now() - startTimeMs,
            rank: finishedBefore + 1,
          };
        }
        return {
          ...r,
          progress: clampedProgress,
          speedKmh: Math.max(0, Math.min(85, Number(msg.speedKmh) || 0)),
          boostActive: Boolean(msg.boostActive),
        };
      });
      hostRoom = { ...hostRoom, racers: nextRacers };
    }
  };

  const subscribeToRoom = (roomId: string, onSubscribed: () => void) => {
    if (!supabase) return;
    roomChannel = supabase.channel(`turbo4wd:room:${roomId}`, {
      config: {
        broadcast: { self: true },
        presence: { key: clientId },
      },
    });

    roomChannel
      .on('broadcast', { event: 'host:state' }, ({ payload }) => {
        const incoming = payload?.room as RaceRoomState | undefined;
        if (!incoming) return;
        if (joinTimeout) {
          window.clearTimeout(joinTimeout);
          joinTimeout = undefined;
        }
        joinedRoom = incoming;
        if (incoming.hostClientId === clientId) {
          hostRoom = incoming;
        }
        cb.onRoomState(incoming);
      })
      .on('broadcast', { event: 'host:tick' }, ({ payload }) => {
        if (!payload) return;
        cb.onRaceTick(Number(payload.elapsedMs) || 0, (payload.racers || []) as RoomRacerState[]);
      })
      .on('broadcast', { event: 'host:error' }, ({ payload }) => {
        if (payload?.targetClientId === clientId) {
          if (joinTimeout) {
            window.clearTimeout(joinTimeout);
            joinTimeout = undefined;
          }
          cb.onError(String(payload.error || 'เกิดข้อผิดพลาด'));
          void leaveRoomChannel();
        }
      })
      .on('broadcast', { event: 'room:emote' }, ({ payload }) => {
        if (payload && typeof payload === 'object') {
          cb.onEmote?.(payload as RoomEmoteEvent);
        }
      })
      .on('broadcast', { event: 'client:action' }, ({ payload }) => {
        if (payload && typeof payload === 'object') {
          handleHostAction(payload as Record<string, unknown>);
        }
      })
      .on('presence', { event: 'leave' }, ({ key }) => {
        if (!key) return;
        if (hostRoom && hostRoom.hostClientId === clientId) {
          handleHostAction({ type: 'room:leave', clientId: key });
        } else if (joinedRoom && joinedRoom.hostClientId === key) {
          // Promote next remaining racer cleanly if host dropped
          const remaining = joinedRoom.racers.filter((r) => r.clientId !== key);
          if (remaining.length > 0 && remaining[0].clientId === clientId) {
            const promoted: RaceRoomState = {
              ...joinedRoom,
              hostClientId: clientId,
              racers: remaining.map((r, idx) => ({
                ...r,
                laneIndex: joinedRoom?.status === 'waiting' ? idx : r.laneIndex,
              })),
            };
            emitRoomStateAsHost(promoted);
          }
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await roomChannel?.track({ clientId });
          onSubscribed();
        }
      });
  };

  return {
    connect: () => {
      if (!supabase) return;
      lobbyChannel = supabase.channel('turbo4wd:lobby', {
        config: { presence: { key: clientId } },
      });

      lobbyChannel
        .on('presence', { event: 'sync' }, () => {
          if (destroyed) return;
          cb.onRoomList(collectLobbyRooms());
        })
        .subscribe((status) => {
          if (destroyed) return;
          if (status === 'SUBSCRIBED') {
            cb.onConnected(clientId, collectLobbyRooms());
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
            cb.onDisconnected();
          }
        });
    },

    disconnect: () => {
      destroyed = true;
      void leaveRoomChannel();
      if (lobbyChannel && supabase) {
        void supabase.removeChannel(lobbyChannel);
        lobbyChannel = null;
      }
    },

    send: (msg) => {
      const type = String(msg.type || '');
      if (type === 'room:list') {
        cb.onRoomList(collectLobbyRooms());
        return;
      }

      if (type === 'room:create') {
        void (async () => {
          await leaveRoomChannel();
          const roomId = Math.random().toString(36).substring(2, 7).toUpperCase();
          const newRoom: RaceRoomState = {
            roomId,
            roomName: String(msg.roomName || 'สนามแข่ง Turbo').slice(0, 40),
            trackId: String(msg.trackId || 'sunshine_oval'),
            status: 'waiting',
            countdownSec: 3,
            elapsedMs: 0,
            hostClientId: clientId,
            racers: [
              {
                clientId,
                uid: String(msg.uid || clientId),
                racerName: String(msg.racerName || 'Racer').slice(0, 40),
                setup: msg.setup as CarSetup,
                partLevels: (msg.partLevels as Record<string, number>) || {},
                laneIndex: 0,
                ready: false,
                progress: 0,
                speedKmh: 0,
                boostActive: false,
                courseOut: false,
                finished: false,
                finishTimeMs: null,
                rank: null,
              },
            ],
          };
          subscribeToRoom(roomId, () => {
            emitRoomStateAsHost(newRoom);
          });
        })();
        return;
      }

      if (type === 'room:join') {
        const targetId = String(msg.roomId || '').trim().toUpperCase();
        if (!targetId) return;
        void (async () => {
          await leaveRoomChannel();
          joinTimeout = window.setTimeout(() => {
            cb.onError('ไม่พบห้องแข่งขันนี้หรือโฮสต์ปิดห้องแล้ว');
            void leaveRoomChannel();
          }, 3500);
          subscribeToRoom(targetId, () => {
            void roomChannel?.send({
              type: 'broadcast',
              event: 'client:action',
              payload: { ...msg, clientId },
            });
          });
        })();
        return;
      }

      if (type === 'room:leave') {
        void (async () => {
          await leaveRoomChannel();
          cb.onRoomLeft(collectLobbyRooms());
        })();
        return;
      }

      if (type === 'room:emote') {
        if (roomChannel) {
          const emotePayload: RoomEmoteEvent = {
            id: `${clientId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            clientId,
            racerName: String(msg.racerName || 'Racer').slice(0, 40),
            emoji: String(msg.emoji || '🔥').slice(0, 8),
            label: String(msg.label || '').slice(0, 40),
            sentAt: Date.now(),
          };
          void roomChannel.send({
            type: 'broadcast',
            event: 'room:emote',
            payload: emotePayload,
          });
        }
        return;
      }

      if (roomChannel) {
        void roomChannel.send({
          type: 'broadcast',
          event: 'client:action',
          payload: { ...msg, clientId },
        });
      }
    },
  };
}
