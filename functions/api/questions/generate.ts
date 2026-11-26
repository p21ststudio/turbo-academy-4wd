import { GoogleGenAI, Type } from '@google/genai';

interface CloudflarePagesContext {
  request: Request;
  env: {
    GEMINI_API_KEY?: string;
  };
}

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

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function onRequestPost(context: CloudflarePagesContext): Promise<Response> {
  try {
    const apiKey = context.env?.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return jsonResponse(
        {
          error:
            'GEMINI_API_KEY ยังไม่ได้ตั้งค่าใน Cloudflare Environment Variables กรุณาตั้งค่า GEMINI_API_KEY ใน Settings > Variables and Secrets หรือใช้ "คลังโจทย์มาตรฐาน" แทนครับ',
        },
        503
      );
    }

    let body: { subject?: string; grade?: number } = {};
    try {
      const parsedBody = await context.request.json();
      if (parsedBody && typeof parsedBody === 'object') {
        body = parsedBody as { subject?: string; grade?: number };
      }
    } catch {
      body = {};
    }

    const validSubject = body.subject && body.subject in SUBJECT_LABELS ? body.subject : 'math';
    const validGrade = Math.max(1, Math.min(6, Math.round(Number(body.grade) || 1)));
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
      return jsonResponse(
        { error: 'AI ไม่สามารถสร้างชุดโจทย์ที่สมบูรณ์ได้ กรุณาลองใหม่อีกครั้ง' },
        502
      );
    }

    return jsonResponse({ questions }, 200);
  } catch (err) {
    console.error('Cloudflare Pages Gemini question generation error:', err);
    const rawMessage = err instanceof Error ? err.message : String(err);
    const isBusy =
      rawMessage.includes('503') ||
      rawMessage.includes('UNAVAILABLE') ||
      rawMessage.includes('429');
    return jsonResponse(
      {
        error: isBusy
          ? 'เซิร์ฟเวอร์ Gemini AI กำลังมีผู้ใช้งานจำนวนมากชั่วคราว กรุณาลองกดสร้างใหม่อีกครั้งหรือใช้ "คลังโจทย์มาตรฐาน" ครับ'
          : 'เกิดข้อผิดพลาดในการสร้างโจทย์จาก AI กรุณาลองใหม่อีกครั้งหรือใช้คลังโจทย์มาตรฐาน',
      },
      isBusy ? 503 : 500
    );
  }
}
