import { useState } from 'react';
import {
  CheckCircle2,
  Coins,
  HardDrive,
  RotateCcw,
  Star,
  Trophy,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { getReputationRank } from '../data/partsCatalog';
import { UserProfile } from '../types/game';

interface GuestProfileModalProps {
  profile: UserProfile;
  lastSavedAt: number | null;
  onUpdateNickname: (nickname: string) => void;
  onResetGuest: () => void;
  onSignInWithGoogle: () => void;
  onClose: () => void;
}

export function GuestProfileModal({
  profile,
  lastSavedAt,
  onUpdateNickname,
  onResetGuest,
  onSignInWithGoogle,
  onClose,
}: GuestProfileModalProps) {
  const [nameDraft, setNameDraft] = useState(profile.displayName);
  const [nameSavedBanner, setNameSavedBanner] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const repRank = getReputationRank(profile.reputation || 0);
  const formattedTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString('th-TH', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'อัตโนมัติ';

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim().slice(0, 40);
    if (!trimmed) return;
    onUpdateNickname(trimmed);
    setNameSavedBanner(true);
    window.setTimeout(() => setNameSavedBanner(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-bold">
                โหมด Guest (เล่นฟรี ไม่ต้องใช้ Google)
              </h2>
              <p className="text-xs text-slate-300">
                เซฟอัตโนมัติในอุปกรณ์นี้ กลับมาเล่นต่อได้ทันทีทุกเมื่อ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <div className="text-sm font-bold">เปิดระบบเซฟอัตโนมัติอยู่</div>
                <div className="text-xs text-emerald-700">
                  บันทึกล่าสุดเวลา {formattedTime} · เล่นต่อเนื่อง {profile.streakCount || 1} วัน
                </div>
              </div>
            </div>
            <span className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold shrink-0">
              AUTO SAVE
            </span>
          </div>

          <form onSubmit={handleSaveName} className="space-y-1.5">
            <label htmlFor="guest-name-input" className="block text-xs font-bold text-slate-700">
              ตั้งชื่อเล่นนักแข่งของคุณ
            </label>
            <div className="flex gap-2">
              <input
                id="guest-name-input"
                type="text"
                maxLength={40}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="เช่น น้องสายฟ้า 4WD"
                className="flex-1 min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:border-blue-600"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg cursor-pointer shrink-0"
              >
                บันทึกชื่อ
              </button>
            </div>
            {nameSavedBanner && (
              <p className="text-xs font-semibold text-emerald-600">
                บันทึกชื่อ "{profile.displayName}" ลงเครื่องเรียบร้อยแล้ว!
              </p>
            )}
          </form>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-center">
              <Coins className="w-4 h-4 text-amber-500 mx-auto mb-1" />
              <div className="font-mono-num text-sm font-bold text-amber-700">
                {profile.coins.toLocaleString()}
              </div>
              <div className="text-[11px] text-amber-800">Star Coins</div>
            </div>
            <div className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-center">
              <Star className="w-4 h-4 fill-purple-500 text-purple-500 mx-auto mb-1" />
              <div className="font-mono-num text-sm font-bold text-purple-700">
                {(profile.reputation || 0).toLocaleString()}
              </div>
              <div className="text-[11px] text-purple-800 truncate">{repRank.current.titleTh}</div>
            </div>
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-center">
              <Wrench className="w-4 h-4 text-sky-600 mx-auto mb-1" />
              <div className="font-mono-num text-sm font-bold text-sky-700">
                {profile.ownedPartIds.length}
              </div>
              <div className="text-[11px] text-sky-800">ชิ้นส่วนที่มี</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <Trophy className="w-4 h-4 text-slate-600 mx-auto mb-1" />
              <div className="font-mono-num text-sm font-bold text-slate-800">
                {profile.totalRaces}
              </div>
              <div className="text-[11px] text-slate-600">รอบที่ลงแข่ง</div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
            <div className="text-xs font-bold text-blue-900">
              มีบัญชี Google แล้วอยากย้ายเซฟไปเล่นเครื่องอื่น?
            </div>
            <p className="text-xs text-blue-800 leading-relaxed">
              หากเชื่อมต่อ Google ครั้งแรก ระบบจะย้ายแต้ม ชิ้นส่วน และระดับวิชาที่เล่นไว้ในโหมด Guest
              ขึ้นบัญชีออนไลน์ให้อัตโนมัติ (หรือเล่นโหมด Guest บนเครื่องนี้ต่อได้ตลอดเลยครับ)
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onSignInWithGoogle();
              }}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <User className="w-3.5 h-3.5" />
              <span>เชื่อมต่อบัญชี Google (ไม่บังคับ)</span>
            </button>
          </div>

          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            {confirmReset ? (
              <div className="flex items-center gap-2 w-full justify-between bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                <span className="text-xs font-semibold text-rose-800">
                  ต้องการล้างเซฟ Guest และเริ่มใหม่ทั้งหมดใช่ไหม?
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2.5 py-1 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      onResetGuest();
                    }}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded cursor-pointer"
                  >
                    ยืนยันเริ่มใหม่
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>เริ่มเล่นใหม่ (ล้างเซฟ Guest)</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  เล่นต่อเลย
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
