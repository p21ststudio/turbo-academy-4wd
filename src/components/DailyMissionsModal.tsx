import { CheckCircle2, Flame, Gift, X } from 'lucide-react';
import { DAILY_MISSIONS } from '../data/missions';
import { UserProfile } from '../types/game';
import { soundEngine } from '../utils/sound';

interface DailyMissionsModalProps {
  profile: UserProfile;
  onClaimMission: (missionId: string, rewardCoins: number, rewardXp: number) => Promise<void>;
  onClose: () => void;
}

export function DailyMissionsModal({
  profile,
  onClaimMission,
  onClose,
}: DailyMissionsModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Gift className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-bold">ภารกิจประจำวัน &amp; สตรีคต่อเนื่อง</h2>
              <p className="text-xs text-slate-300">ทำภารกิจเพื่อรับ Star Coins และ EXP เพิ่มเติมทุกวัน</p>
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
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Flame className="w-6 h-6 text-orange-500 shrink-0" />
              <div>
                <div className="text-sm font-bold text-slate-900">
                  เล่นต่อเนื่อง {profile.streakCount || 1} วัน
                </div>
                <div className="text-xs text-slate-600">
                  เข้ามาเล่นและทำภารกิจทุกวันเพื่อสะสมสถิติสตรีค!
                </div>
              </div>
            </div>
            <span className="font-mono-num text-xs font-bold text-orange-700 bg-orange-100 px-2.5 py-1 rounded-md shrink-0">
              {profile.streakCount || 1} วัน
            </span>
          </div>

          <div className="space-y-3">
            {DAILY_MISSIONS.map((m) => {
              const progress = Math.min(m.target, profile.dailyMissionProgress?.[m.id] || 0);
              const claimed = (profile.claimedMissionIds || []).includes(m.id);
              const ready = progress >= m.target && !claimed;
              const pct = Math.min(100, Math.round((progress / m.target) * 100));

              return (
                <div
                  key={m.id}
                  className={`p-3.5 rounded-xl border ${
                    ready
                      ? 'bg-emerald-50/70 border-emerald-300'
                      : claimed
                      ? 'bg-slate-50 border-slate-200 opacity-80'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900">{m.titleTh}</h3>
                      <p className="text-xs text-slate-600 mt-0.5">{m.descriptionTh}</p>
                    </div>
                    {claimed ? (
                      <span className="text-xs font-bold text-emerald-700 flex items-center gap-1 shrink-0">
                        <CheckCircle2 className="w-4 h-4" /> รับแล้ว
                      </span>
                    ) : ready ? (
                      <button
                        type="button"
                        onClick={async () => {
                          soundEngine.playUnlockFanfare();
                          await onClaimMission(m.id, m.rewardCoins, m.rewardXp);
                        }}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg font-mono-num cursor-pointer shrink-0"
                      >
                        รับ +{m.rewardCoins} ★
                      </button>
                    ) : (
                      <span className="text-xs font-mono-num font-bold text-amber-600 shrink-0">
                        +{m.rewardCoins} ★
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 flex items-center gap-2.5">
                    <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          claimed || ready ? 'bg-emerald-500' : 'bg-blue-600'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono-num text-[11px] font-semibold text-slate-700 shrink-0">
                      {progress}/{m.target}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
