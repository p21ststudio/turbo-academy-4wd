export interface DailyMissionDef {
  id: string;
  titleTh: string;
  descriptionTh: string;
  target: number;
  rewardCoins: number;
  rewardXp: number;
}

export const DAILY_MISSIONS: DailyMissionDef[] = [
  {
    id: 'quest_rounds',
    titleTh: 'ขยันทบทวนวิชา',
    descriptionTh: 'ทำโจทย์วิชาใดก็ได้ครบ 2 รอบ',
    target: 2,
    rewardCoins: 120,
    rewardXp: 60,
  },
  {
    id: 'quest_correct',
    titleTh: 'นักปราชญ์สายซิ่ง',
    descriptionTh: 'ตอบคำถามถูกต้องสะสม 8 ข้อวันนี้',
    target: 8,
    rewardCoins: 140,
    rewardXp: 70,
  },
  {
    id: 'race_finish',
    titleTh: 'ทดสอบความเร็วในสนาม',
    descriptionTh: 'วิ่งจบการแข่งขันโหมดใดก็ได้ 2 ครั้ง',
    target: 2,
    rewardCoins: 130,
    rewardXp: 65,
  },
  {
    id: 'boss_or_mp_win',
    titleTh: 'ผู้พิชิตสนามแข่ง',
    descriptionTh: 'ชนะบอส AI หรือเข้าเส้นชัยอันดับ 1 แบบแข่งสด',
    target: 1,
    rewardCoins: 200,
    rewardXp: 100,
  },
];

export function applyMissionProgress(
  current: Record<string, number>,
  delta: Record<string, number>
): Record<string, number> {
  const next: Record<string, number> = { ...current };
  for (const [k, v] of Object.entries(delta)) {
    if (v > 0) {
      next[k] = Math.min(1000, (next[k] || 0) + v);
    }
  }
  return next;
}
