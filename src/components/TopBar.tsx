import { useEffect, useState } from 'react';
import {
  Trophy,
  User,
  Coins,
  LogOut,
  Gift,
  Flame,
  Star,
  HardDrive,
  Music,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DAILY_MISSIONS } from '../data/missions';
import { getReputationRank } from '../data/partsCatalog';
import { UserProfile } from '../types/game';
import { soundEngine } from '../utils/sound';

export type AppTab = 'garage' | 'quest' | 'practice' | 'multiplayer' | 'leaderboard';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  profile: UserProfile | null;
  isGuest: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenMissions: () => void;
  onOpenGuestModal: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'garage', label: 'การาจแต่งรถ' },
  { id: 'quest', label: 'ทำโจทย์สะสมแต้ม' },
  { id: 'practice', label: 'ฝึกซ้อมส่วนตัว' },
  { id: 'multiplayer', label: 'แข่งสดออนไลน์' },
  { id: 'leaderboard', label: 'อันดับและทัวร์นาเมนต์' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  profile,
  isGuest,
  onSignIn,
  onSignOut,
  onOpenMissions,
  onOpenGuestModal,
}: TopBarProps) {
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [bgmEnabled, setBgmEnabled] = useState(soundEngine.isBgmEnabled());

  useEffect(() => {
    return soundEngine.subscribe(() => {
      setMuted(soundEngine.isMuted());
      setBgmEnabled(soundEngine.isBgmEnabled());
    });
  }, []);

  const claimableCount = profile
    ? DAILY_MISSIONS.filter(
        (m) =>
          (profile.dailyMissionProgress?.[m.id] || 0) >= m.target &&
          !(profile.claimedMissionIds || []).includes(m.id)
      ).length
    : 0;
  const repRank = profile ? getReputationRank(profile.reputation || 0) : null;

  return (
    <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-5 lg:px-8 flex items-center justify-between gap-2 lg:gap-5 sticky top-0 z-30 shrink-0">
      {/* Zone 1: Single-line Brand Wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('garage')}
        className="font-display text-sm sm:text-lg lg:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-1.5 sm:gap-2 cursor-pointer"
      >
        <Trophy className="w-5 h-5 text-blue-600 shrink-0" />
        <span>Turbo Academy 4WD</span>
      </button>

      {/* Zone 2: Clean Single-line Navigation Links (Desktop lg+) */}
      <nav className="hidden lg:flex items-center gap-4 xl:gap-6 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`py-2 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-blue-600 text-blue-600 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Primary User Action / Profile */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.unlockFromGesture();
              soundEngine.setBgmEnabled(!bgmEnabled);
            }}
            title={bgmEnabled && !muted ? 'ปิดเพลงประกอบ SNES' : 'เปิดเพลงประกอบ SNES'}
            aria-label="Toggle SNES Music"
            className={`p-1.5 rounded-md border text-xs cursor-pointer transition-colors ${
              bgmEnabled && !muted
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
                : 'bg-slate-100 border-slate-200 text-slate-400 hover:text-slate-600'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.setMuted(!muted);
            }}
            title={muted ? 'เปิดเสียงทั้งหมด' : 'ปิดเสียงทั้งหมด'}
            aria-label="Toggle All Sound"
            className={`p-1.5 rounded-md border text-xs cursor-pointer transition-colors ${
              !muted
                ? 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                : 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'
            }`}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>

        {profile && (
          <>
            <button
              type="button"
              onClick={onOpenMissions}
              title="ภารกิจประจำวันและสตรีคต่อเนื่อง"
              className="relative px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
            >
              <Gift className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="hidden sm:inline">ภารกิจ</span>
              <span className="font-mono-num text-[11px] text-orange-600 flex items-center gap-0.5">
                <Flame className="w-3 h-3 fill-orange-500 text-orange-500" />
                {profile.streakCount || 1}
              </span>
              {claimableCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 bg-emerald-600 text-white rounded-full text-[10px] font-mono-num font-bold leading-tight">
                  {claimableCount}
                </span>
              )}
            </button>

            <div
              title={`ชื่อเสียง: ${(profile.reputation || 0).toLocaleString()} (${repRank?.current.titleTh || ''})`}
              className="flex items-center gap-1 text-xs sm:text-sm font-semibold text-purple-700 font-mono-num whitespace-nowrap bg-purple-50 border border-purple-200/80 px-2 sm:px-2.5 py-1 rounded-md"
            >
              <Star className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-purple-500 text-purple-500 shrink-0" />
              <span>{(profile.reputation || 0).toLocaleString()}</span>
            </div>

            <div className="flex items-center gap-1 text-xs sm:text-sm font-semibold text-amber-600 font-mono-num whitespace-nowrap bg-amber-50 border border-amber-200/80 px-2 sm:px-2.5 py-1 rounded-md">
              <Coins className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-500 shrink-0" />
              <span>{profile.coins.toLocaleString()}</span>
            </div>
          </>
        )}

        {isGuest ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenGuestModal}
              title="โหมด Guest บันทึกอัตโนมัติในเครื่อง — แตะเพื่อตั้งชื่อหรือดูข้อมูลเซฟ"
              className="px-2 sm:px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
            >
              <HardDrive className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="max-w-[70px] sm:max-w-[110px] truncate">
                {profile?.displayName || 'Guest'}
              </span>
              <span className="hidden xl:inline text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                เซฟอัตโนมัติ
              </span>
            </button>

            <button
              type="button"
              onClick={onSignIn}
              title="เชื่อมต่อ Google Account (ไม่บังคับ)"
              className="px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
            >
              <User className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">Google</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignOut}
            title="ออกจากระบบ"
            className="px-2 sm:px-3 py-1.5 sm:py-2 text-xs lg:text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
          >
            <span className="max-w-[75px] sm:max-w-[110px] truncate">
              {profile?.displayName || 'นักแข่ง'}
            </span>
            <LogOut className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </button>
        )}
      </div>
    </header>
  );
}
