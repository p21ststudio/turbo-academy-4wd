import { useState } from 'react';
import { Trophy, Calendar, Award, Play, UserCheck, HardDrive, Star } from 'lucide-react';
import { getAnyTrackById } from '../data/customTracks';
import { getCurrentWeekKey, getTodayDateKey, getWeeklyFeaturedTrack } from '../data/tracks';
import { GuestRaceHistoryEntry } from '../services/guestStorage';
import {
  DailyLeaderboardEntry,
  UserProfile,
  WeeklyTournamentEntry,
} from '../types/game';

interface LeaderboardTournamentViewProps {
  profile: UserProfile;
  isGuest: boolean;
  dailyEntries: DailyLeaderboardEntry[];
  tournamentEntries: WeeklyTournamentEntry[];
  guestHistory: GuestRaceHistoryEntry[];
  onStartTournamentTrial: (trackId: string) => void;
  onSignIn: () => void;
}

export function LeaderboardTournamentView({
  profile,
  isGuest,
  dailyEntries,
  tournamentEntries,
  guestHistory,
  onStartTournamentTrial,
  onSignIn,
}: LeaderboardTournamentViewProps) {
  const [subTab, setSubTab] = useState<'daily' | 'tournament'>('daily');
  const todayKey = getTodayDateKey();
  const weekKey = getCurrentWeekKey();
  const featuredTrack = getWeeklyFeaturedTrack();

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 lg:px-8 py-4 sm:py-6 lg:py-8 space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-slate-900">
            กระดานผู้นำรายวันและทัวร์นาเมนต์สัปดาห์
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            อัปเดตสถิติออนไลน์แบบเรียลไทม์จากผู้เล่นทั่วประเทศ
          </p>
        </div>

        <div className="w-full sm:w-auto flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('daily')}
            className={`flex-1 sm:flex-initial justify-center px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer flex items-center gap-1.5 ${
              subTab === 'daily'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="truncate">รายวัน ({todayKey})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tournament')}
            className={`flex-1 sm:flex-initial justify-center px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer flex items-center gap-1.5 ${
              subTab === 'tournament'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="truncate">ทัวร์นาเมนต์ ({weekKey})</span>
          </button>
        </div>
      </div>

      {isGuest && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <HardDrive className="w-5 h-5 text-emerald-600 shrink-0" />
            <p className="text-sm text-slate-800">
              คุณกำลังเล่นใน <strong>โหมด Guest ({profile.displayName})</strong> — ระบบบันทึกสถิติ
              แต้ม และชิ้นส่วนในเครื่องให้อัตโนมัติ! (หากต้องการแข่งอันดับออนไลน์กับผู้เล่นอื่น
              สามารถเชื่อมต่อ Google ภายหลังได้)
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer flex items-center gap-1.5"
          >
            <UserCheck className="w-4 h-4" />
            <span>เชื่อมต่อ Google (ไม่บังคับ)</span>
          </button>
        </div>
      )}

      {isGuest && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900">สถิติการแข่งขันของคุณที่บันทึกไว้ในเครื่อง (Guest)</h2>
            <span className="text-xs text-emerald-700 font-semibold">เซฟอัตโนมัติ</span>
          </div>
          {guestHistory.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              ยังไม่มีประวัติการวิ่ง ลองไปทดสอบวิ่งในโหมดฝึกซ้อมหรือทัวร์นาเมนต์เพื่อบันทึกสถิติได้เลย!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">สนาม</th>
                    <th className="py-3 px-4">โหมด</th>
                    <th className="py-3 px-4 text-right">เวลา</th>
                    <th className="py-3 px-4 text-right">รางวัล</th>
                    <th className="py-3 px-4 text-right">ผลลัพธ์</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {guestHistory.slice(0, 10).map((item) => {
                    const tr = getAnyTrackById(item.trackId);
                    return (
                      <tr key={item.id}>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          Lv.{tr.level || 1} {tr.nameTh}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 uppercase">{item.mode}</td>
                        <td className="py-3 px-4 text-right font-mono-num font-bold text-blue-600">
                          {(item.lapTimeMs / 1000).toFixed(2)}s
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-xs">
                          <span className="text-amber-600 font-bold">+{item.coinsEarned} ★</span>
                          <span className="text-purple-600 font-bold ml-2 inline-flex items-center gap-0.5">
                            <Star className="w-3 h-3 fill-purple-500 text-purple-500" />+
                            {item.reputationEarned}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right text-xs font-semibold">
                          {item.courseOut ? (
                            <span className="text-rose-600">หลุดราง</span>
                          ) : (
                            <span className="text-emerald-600">เข้าเส้นชัย</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'daily' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-bold text-slate-900">อันดับนักแข่งประจำวัน</h2>
            <span className="text-xs text-slate-500">รีเซ็ตสถิติทุกวันเวลา 00:00 น.</span>
          </div>

          {dailyEntries.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-500">
              {isGuest
                ? 'กระดานผู้นำออนไลน์เปิดแสดงเมื่อเชื่อมต่อบัญชี Google (สถิติส่วนตัวของคุณด้านบนถูกเซฟอัตโนมัติไว้แล้ว)'
                : 'ยังไม่มีสถิติของวันนี้ เป็นคนแรกที่ลงสนามแข่งเพื่อขึ้นอันดับ 1 เลย!'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">อันดับ</th>
                    <th className="py-3 px-4">นักแข่ง</th>
                    <th className="py-3 px-4">รถแข่ง</th>
                    <th className="py-3 px-4 text-right">เวลาดีที่สุด</th>
                    <th className="py-3 px-4 text-right">ชนะ</th>
                    <th className="py-3 px-4 text-right">คะแนนรายวัน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dailyEntries.map((entry, idx) => (
                    <tr
                      key={entry.uid}
                      className={entry.uid === profile.uid ? 'bg-blue-50/50' : ''}
                    >
                      <td className="py-3.5 px-4 font-display font-bold text-slate-900">
                        #{idx + 1}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-900">
                        {entry.racerName}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full inline-block shrink-0"
                          style={{ backgroundColor: entry.bodyColor }}
                        />
                        <span>{entry.carName}</span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-blue-600 font-semibold">
                        {(entry.bestLapMs / 1000).toFixed(2)}s
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-slate-700">
                        {entry.wins}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-bold text-amber-600">
                        {entry.dailyPoints.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'tournament' && (
        <div className="space-y-5">
          {/* Featured Weekly Tournament Card */}
          <div className="bg-slate-900 text-white rounded-xl p-6 flex flex-wrap items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-2 text-amber-400 text-xs font-bold">
                <Award className="w-4 h-4" />
                <span>ทัวร์นาเมนต์พิเศษประจำสัปดาห์ · {weekKey}</span>
              </div>
              <h2 className="font-display text-2xl font-bold">
                Grand Cup: Lv.{featuredTrack.level || 1} {featuredTrack.nameTh}
              </h2>
              <p className="text-sm text-slate-300">
                สภาพสนาม: {featuredTrack.conditionLabel} — {featuredTrack.description}{' '}
                ({featuredTrack.idealGearHint})
              </p>
            </div>

            <button
              type="button"
              onClick={() => onStartTournamentTrial(featuredTrack.id)}
              className="w-full sm:w-auto justify-center px-6 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm rounded-lg flex items-center gap-2 cursor-pointer shrink-0"
            >
              <Play className="w-4 h-4" />
              <span>ลงแข่งทำสถิติทัวร์นาเมนต์</span>
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">ตารางอันดับทัวร์นาเมนต์สัปดาห์นี้</h3>
              <span className="text-xs text-slate-500">จัดอันดับตามเวลาต่อรอบรวมเร็วที่สุด</span>
            </div>

            {tournamentEntries.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-500">
                {isGuest
                  ? 'เข้าสู่ระบบเพื่อบันทึกเวลาในทัวร์นาเมนต์ประจำสัปดาห์'
                  : 'ยังไม่มีสถิติทัวร์นาเมนต์สัปดาห์นี้ กด "ลงแข่งทำสถิติทัวร์นาเมนต์" ด้านบนได้เลย!'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">อันดับ</th>
                      <th className="py-3 px-4">นักแข่ง</th>
                      <th className="py-3 px-4">การจูน (มอเตอร์ / เฟือง)</th>
                      <th className="py-3 px-4 text-right">รอบที่วิ่ง</th>
                      <th className="py-3 px-4 text-right">เวลาดีที่สุด</th>
                      <th className="py-3 px-4 text-right">คะแนนถ้วย</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tournamentEntries.map((entry, idx) => (
                      <tr
                        key={entry.uid}
                        className={entry.uid === profile.uid ? 'bg-amber-50/50' : ''}
                      >
                        <td className="py-3.5 px-4 font-display font-bold text-slate-900">
                          #{idx + 1}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{entry.racerName}</div>
                          <div className="text-xs text-slate-500">{entry.carName}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600">
                          {entry.motorName} · {entry.gearName}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num text-slate-600">
                          {entry.attempts}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num font-bold text-blue-600">
                          {(entry.bestLapMs / 1000).toFixed(2)}s
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num font-bold text-amber-600">
                          {entry.score.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
