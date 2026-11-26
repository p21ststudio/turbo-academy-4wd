import 'dotenv/config';
if (!process.env.DISABLE_HMR) {
  process.env.DISABLE_HMR = 'true';
}
import express from 'express';
import http from 'http';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;

interface CarSetupPayload {
  carName: string;
  bodyId: string;
  bodyColor: string;
  motorId: string;
  gearId: string;
  tireId: string;
  rollerId: string;
  batteryId: string;
  decalId?: string;
  carNumber?: string;
  massBalance?: string;
}

interface RoomRacer {
  clientId: string;
  uid: string;
  racerName: string;
  setup: CarSetupPayload;
  partLevels?: Record<string, number>;
  laneIndex: number;
  ready: boolean;
  progress: number;
  speedKmh: number;
  boostActive: boolean;
  courseOut: boolean;
  finished: boolean;
  finishTimeMs: number | null;
  rank: number | null;
}

interface RoomState {
  roomId: string;
  roomName: string;
  trackId: string;
  status: 'waiting' | 'countdown' | 'racing' | 'finished';
  countdownSec: number;
  elapsedMs: number;
  hostClientId: string;
  racers: RoomRacer[];
  startTimeMs: number;
  countdownTimer?: NodeJS.Timeout;
  broadcastTimer?: NodeJS.Timeout;
}

const TOTAL_LAPS = 3;

const SUBJECT_LABELS: Record<string, string> = {
  math: 'คณิตศาสตร์ (Mathematics)',
  science: 'วิทยาศาสตร์ (Science)',
  english: 'ภาษาอังกฤษ (English)',
  art: 'ศิลปะและการออกแบบ (Art & Design)',
  spatial: 'มิติสัมพันธ์และตรรกะ (Spatial Reasoning & Geometry)',
  general: 'ความรู้รอบตัว (General Knowledge)',
  nutrition: 'อาหารและโภชนาการ (Food & Nutrition)',
  health: 'สุขศึกษาและความปลอดภัย (Health Education)',
};

async function startServer() {
  const app = express();
  app.use(express.json());

  const server = http.createServer(app);

  // ==================== GEMINI AI QUESTION GENERATOR ====================
  app.post('/api/questions/generate', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(503).json({
          error: 'GEMINI_API_KEY ยังไม่ได้ตั้งค่าใน Settings > Secrets ของโปรเจกต์ กรุณาใช้โหมดคลังโจทย์ในตัวหรือตั้งค่าคีย์ก่อนครับ',
        });
        return;
      }

      const { subject, grade } = req.body as { subject?: string; grade?: number };
      const validSubject = subject && subject in SUBJECT_LABELS ? subject : 'math';
      const validGrade = Math.max(1, Math.min(6, Math.round(Number(grade) || 1)));
      const subjectLabel = SUBJECT_LABELS[validSubject];

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt = `สร้างโจทย์คำถามปรนัย 4 ตัวเลือก จำนวน 5 ข้อ สำหรับระดับความยากขั้นที่ ${validGrade}/6 วิชา ${subjectLabel}
บริบทเกม: เกมแต่งรถแข่ง Mini 4WD (เล่นได้ทุกวัย ตั้งแต่วัยประถมจนถึงผู้ใหญ่ — สามารถเชื่อมโยงกับรถแข่ง ล้อ สีสัน รูปทรง สุขภาพนักแข่ง โภชนาการ หรือใช้โจทย์วิชาการมาตรฐานระดับ ${validGrade}/6 ตามหลักสูตรไทย)
ข้อกำหนดสำคัญ:
- ความยากต้องตรงกับระดับ ${validGrade}/6 อย่างชัดเจน (ระดับ 1 ง่ายและเป็นมิตร -> ระดับ 6 ท้าทายชวนคิด)
- ใช้ภาษาไทยที่ชัดเจน สนุก อ่านเข้าใจง่ายสำหรับทุกวัย (ยกเว้นวิชาภาษาอังกฤษให้โจทย์เป็นภาษาอังกฤษและคำอธิบายเฉลยเป็นภาษาไทย)
- ห้ามถามซ้ำเรื่องเดิมในชุดเดียวกัน ให้หลากหลายทั้ง 5 ข้อ
- แต่ละข้อมี 4 ตัวเลือก และมีคำตอบที่ถูกต้องเพียง 1 ข้อ (correctIndex คือ 0, 1, 2 หรือ 3)
- คำอธิบาย (explanation) กระชับ ไม่เกิน 2 ประโยค`;

      let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: {
              systemInstruction:
                'You are a friendly Thai educator creating accurate, fun, engaging multiple-choice questions across 8 subjects for learners of all ages (levels 1-6).',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    prompt: { type: Type.STRING, description: 'The question text' },
                    choices: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: 'Exactly 4 answer choices',
                    },
                    correctIndex: {
                      type: Type.INTEGER,
                      description: '0-based index (0, 1, 2, or 3) of the correct choice',
                    },
                    explanation: {
                      type: Type.STRING,
                      description: 'Short kid-friendly explanation in Thai',
                    },
                  },
                  required: ['prompt', 'choices', 'correctIndex', 'explanation'],
                },
              },
            },
          });
          break;
        } catch (attemptErr) {
          lastErr = attemptErr;
          const msg = attemptErr instanceof Error ? attemptErr.message : String(attemptErr);
          const isTransient = msg.includes('503') || msg.includes('429') || msg.includes('UNAVAILABLE');
          if (!isTransient || attempt === 2) {
            throw attemptErr;
          }
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        }
      }

      if (!response) {
        throw lastErr || new Error('Gemini unavailable');
      }

      const rawText = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawText) as Array<{
        prompt: string;
        choices: string[];
        correctIndex: number;
        explanation: string;
      }>;

      const questions = parsed
        .filter((q) => q && q.prompt && Array.isArray(q.choices) && q.choices.length >= 4)
        .slice(0, 5)
        .map((q, idx) => ({
          id: `ai_${validSubject}_g${validGrade}_${Date.now()}_${idx}`,
          subject: validSubject,
          grade: validGrade,
          prompt: q.prompt,
          choices: [q.choices[0], q.choices[1], q.choices[2], q.choices[3]] as [
            string,
            string,
            string,
            string,
          ],
          correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex) || 0)),
          explanation: q.explanation,
          source: 'ai' as const,
        }));

      if (questions.length === 0) {
        res.status(502).json({ error: 'AI ไม่สามารถสร้างชุดโจทย์ที่สมบูรณ์ได้ กรุณาลองใหม่อีกครั้ง' });
        return;
      }

      res.json({ questions });
    } catch (err) {
      console.error('Gemini question generation error:', err);
      const rawMessage = err instanceof Error ? err.message : String(err);
      const isBusy =
        rawMessage.includes('503') ||
        rawMessage.includes('429') ||
        rawMessage.includes('UNAVAILABLE') ||
        rawMessage.includes('high demand');
      res.status(isBusy ? 503 : 500).json({
        error: isBusy
          ? 'ขณะนี้มีผู้ใช้งาน Gemini AI จำนวนมาก กรุณากดลองใหม่อีกครั้งหรือเลือกใช้ "คลังโจทย์มาตรฐาน" ด้านบนก่อนครับ'
          : 'เกิดข้อผิดพลาดในการสร้างโจทย์จาก AI กรุณาลองใหม่อีกครั้งหรือใช้คลังโจทย์มาตรฐาน',
      });
    }
  });

  // ==================== REAL-TIME WEBSOCKET RACE SERVER ====================
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '').split('?')[0];
    if (urlPath === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });
  const clients = new Map<WebSocket, { clientId: string; roomId: string | null }>();
  const rooms = new Map<string, RoomState>();

  function serializeRoomSummary(room: RoomState) {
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

  function serializeRoomState(room: RoomState) {
    return {
      roomId: room.roomId,
      roomName: room.roomName,
      trackId: room.trackId,
      status: room.status,
      countdownSec: room.countdownSec,
      elapsedMs: room.elapsedMs,
      hostClientId: room.hostClientId,
      racers: room.racers,
    };
  }

  function broadcastLobbyList() {
    const list = Array.from(rooms.values()).map(serializeRoomSummary);
    const payload = JSON.stringify({ type: 'room:list', rooms: list });
    for (const [ws, info] of clients.entries()) {
      if (ws.readyState === WebSocket.OPEN && !info.roomId) {
        ws.send(payload);
      }
    }
  }

  function broadcastToRoom(roomId: string, message: unknown) {
    const room = rooms.get(roomId);
    if (!room) return;
    const payload = JSON.stringify(message);
    for (const [ws, info] of clients.entries()) {
      if (ws.readyState === WebSocket.OPEN && info.roomId === roomId) {
        ws.send(payload);
      }
    }
  }

  function cleanupRoomTimers(room: RoomState) {
    if (room.countdownTimer) {
      clearInterval(room.countdownTimer);
      room.countdownTimer = undefined;
    }
    if (room.broadcastTimer) {
      clearInterval(room.broadcastTimer);
      room.broadcastTimer = undefined;
    }
  }

  function leaveCurrentRoom(ws: WebSocket) {
    const info = clients.get(ws);
    if (!info || !info.roomId) return;
    const roomId = info.roomId;
    info.roomId = null;

    const room = rooms.get(roomId);
    if (!room) return;

    room.racers = room.racers.filter((r) => r.clientId !== info.clientId);
    if (room.racers.length === 0) {
      cleanupRoomTimers(room);
      rooms.delete(roomId);
    } else {
      if (room.hostClientId === info.clientId) {
        room.hostClientId = room.racers[0].clientId;
      }
      // Re-index lanes when waiting
      if (room.status === 'waiting') {
        room.racers.forEach((r, idx) => {
          r.laneIndex = idx;
        });
      }
      broadcastToRoom(roomId, { type: 'room:state', room: serializeRoomState(room) });
    }
    broadcastLobbyList();
  }

  function startCountdown(room: RoomState) {
    if (room.status !== 'waiting') return;
    room.status = 'countdown';
    room.countdownSec = 3;
    room.elapsedMs = 0;
    room.racers.forEach((r) => {
      r.progress = 0;
      r.speedKmh = 0;
      r.boostActive = false;
      r.courseOut = false;
      r.finished = false;
      r.finishTimeMs = null;
      r.rank = null;
    });
    broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoomState(room) });
    broadcastLobbyList();

    room.countdownTimer = setInterval(() => {
      room.countdownSec -= 1;
      if (room.countdownSec > 0) {
        broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoomState(room) });
      } else {
        if (room.countdownTimer) {
          clearInterval(room.countdownTimer);
          room.countdownTimer = undefined;
        }
        room.status = 'racing';
        room.startTimeMs = Date.now();
        broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoomState(room) });

        // Server-authoritative 20Hz race tick broadcast
        room.broadcastTimer = setInterval(() => {
          room.elapsedMs = Date.now() - room.startTimeMs;
          const allDone =
            room.racers.length > 0 && room.racers.every((r) => r.finished || r.courseOut);
          if (allDone || room.elapsedMs > 180000) {
            room.status = 'finished';
            cleanupRoomTimers(room);
            broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoomState(room) });
            broadcastLobbyList();
            return;
          }
          broadcastToRoom(room.roomId, {
            type: 'race:tick',
            elapsedMs: room.elapsedMs,
            racers: room.racers,
          });
        }, 50);
      }
    }, 1000);
  }

  wss.on('connection', (ws) => {
    const clientId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    clients.set(ws, { clientId, roomId: null });

    ws.send(
      JSON.stringify({
        type: 'connected',
        clientId,
        rooms: Array.from(rooms.values()).map(serializeRoomSummary),
      })
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        const clientInfo = clients.get(ws);
        if (!clientInfo) return;

        if (msg.type === 'room:list') {
          ws.send(
            JSON.stringify({
              type: 'room:list',
              rooms: Array.from(rooms.values()).map(serializeRoomSummary),
            })
          );
          return;
        }

        if (msg.type === 'room:create') {
          leaveCurrentRoom(ws);
          const roomId = Math.random().toString(36).substring(2, 7).toUpperCase();
          const newRoom: RoomState = {
            roomId,
            roomName: String(msg.roomName || 'สนามแข่ง Turbo').slice(0, 40),
            trackId: String(msg.trackId || 'sunshine_oval'),
            status: 'waiting',
            countdownSec: 3,
            elapsedMs: 0,
            hostClientId: clientInfo.clientId,
            startTimeMs: 0,
            racers: [
              {
                clientId: clientInfo.clientId,
                uid: String(msg.uid || clientInfo.clientId),
                racerName: String(msg.racerName || 'Racer').slice(0, 40),
                setup: msg.setup,
                partLevels: msg.partLevels || {},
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
          rooms.set(roomId, newRoom);
          clientInfo.roomId = roomId;
          ws.send(JSON.stringify({ type: 'room:state', room: serializeRoomState(newRoom) }));
          broadcastLobbyList();
          return;
        }

        if (msg.type === 'room:join') {
          const targetId = String(msg.roomId || '').trim().toUpperCase();
          const room = rooms.get(targetId);
          if (!room) {
            ws.send(JSON.stringify({ type: 'room:error', error: 'ไม่พบห้องแข่งขันนี้' }));
            return;
          }
          if (room.status !== 'waiting') {
            ws.send(JSON.stringify({ type: 'room:error', error: 'ห้องนี้กำลังแข่งขันอยู่' }));
            return;
          }
          if (room.racers.length >= 4) {
            ws.send(JSON.stringify({ type: 'room:error', error: 'ห้องเต็มแล้ว (สูงสุด 4 คน)' }));
            return;
          }
          leaveCurrentRoom(ws);
          clientInfo.roomId = targetId;
          room.racers.push({
            clientId: clientInfo.clientId,
            uid: String(msg.uid || clientInfo.clientId),
            racerName: String(msg.racerName || 'Racer').slice(0, 40),
            setup: msg.setup,
            partLevels: msg.partLevels || {},
            laneIndex: room.racers.length,
            ready: false,
            progress: 0,
            speedKmh: 0,
            boostActive: false,
            courseOut: false,
            finished: false,
            finishTimeMs: null,
            rank: null,
          });
          broadcastToRoom(targetId, { type: 'room:state', room: serializeRoomState(room) });
          broadcastLobbyList();
          return;
        }

        if (msg.type === 'room:leave') {
          leaveCurrentRoom(ws);
          ws.send(
            JSON.stringify({
              type: 'room:left',
              rooms: Array.from(rooms.values()).map(serializeRoomSummary),
            })
          );
          return;
        }

        if (msg.type === 'room:ready') {
          if (!clientInfo.roomId) return;
          const room = rooms.get(clientInfo.roomId);
          if (!room || room.status !== 'waiting') return;
          const racer = room.racers.find((r) => r.clientId === clientInfo.clientId);
          if (racer) {
            racer.ready = Boolean(msg.ready);
            if (msg.setup) racer.setup = msg.setup;
            if (msg.partLevels) racer.partLevels = msg.partLevels;
            broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoomState(room) });
          }
          return;
        }

        if (msg.type === 'race:start') {
          if (!clientInfo.roomId) return;
          const room = rooms.get(clientInfo.roomId);
          if (!room || room.hostClientId !== clientInfo.clientId || room.status !== 'waiting') {
            return;
          }
          startCountdown(room);
          return;
        }

        if (msg.type === 'race:rematch') {
          if (!clientInfo.roomId) return;
          const room = rooms.get(clientInfo.roomId);
          if (!room || room.hostClientId !== clientInfo.clientId) return;
          cleanupRoomTimers(room);
          room.status = 'waiting';
          room.countdownSec = 3;
          room.elapsedMs = 0;
          room.racers.forEach((r) => {
            r.ready = false;
            r.progress = 0;
            r.speedKmh = 0;
            r.boostActive = false;
            r.courseOut = false;
            r.finished = false;
            r.finishTimeMs = null;
            r.rank = null;
          });
          broadcastToRoom(room.roomId, { type: 'room:state', room: serializeRoomState(room) });
          broadcastLobbyList();
          return;
        }

        if (msg.type === 'race:progress') {
          if (!clientInfo.roomId) return;
          const room = rooms.get(clientInfo.roomId);
          if (!room || room.status !== 'racing') return;
          const racer = room.racers.find((r) => r.clientId === clientInfo.clientId);
          if (!racer || racer.finished || racer.courseOut) return;

          const clampedProgress = Math.max(
            racer.progress,
            Math.min(TOTAL_LAPS, Number(msg.progress) || 0)
          );
          racer.progress = clampedProgress;
          racer.speedKmh = Math.max(0, Math.min(85, Number(msg.speedKmh) || 0));
          racer.boostActive = Boolean(msg.boostActive);

          if (msg.courseOut) {
            racer.courseOut = true;
            racer.speedKmh = 0;
            racer.rank = room.racers.length;
          } else if (clampedProgress >= TOTAL_LAPS) {
            racer.finished = true;
            racer.finishTimeMs = Date.now() - room.startTimeMs;
            const finishedCount = room.racers.filter((r) => r.finished).length;
            racer.rank = finishedCount;
          }
          return;
        }

        if (msg.type === 'room:emote') {
          if (!clientInfo.roomId) return;
          const room = rooms.get(clientInfo.roomId);
          if (!room) return;
          const racer = room.racers.find((r) => r.clientId === clientInfo.clientId);
          broadcastToRoom(room.roomId, {
            type: 'room:emote',
            emote: {
              id: `${clientInfo.clientId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              clientId: clientInfo.clientId,
              racerName: racer?.racerName || String(msg.racerName || 'Racer').slice(0, 40),
              emoji: String(msg.emoji || '🔥').slice(0, 8),
              label: String(msg.label || '').slice(0, 40),
              sentAt: Date.now(),
            },
          });
        }
      } catch (err) {
        console.error('WebSocket message parse error:', err);
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(ws);
      clients.delete(ws);
    });
  });

  // ==================== VITE DEV OR STATIC SERVING ====================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: {
          server,
          path: '/vite-hmr',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Turbo Academy 4WD server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
