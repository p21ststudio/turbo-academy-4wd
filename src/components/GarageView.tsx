import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Lock,
  Check,
  Volume2,
  VolumeX,
  Wrench,
  AlertTriangle,
  SlidersHorizontal,
  Gauge,
  RotateCcw,
  ShoppingCart,
  Sparkles,
  ArrowUpCircle,
  Wand2,
  Star,
} from 'lucide-react';
import {
  BODY_COLOR_SWATCHES,
  DECAL_OPTIONS,
  MASS_BALANCE_OPTIONS,
  PARTS_CATALOG,
  getPartById,
  getReputationRank,
} from '../data/partsCatalog';
import { TRACKS } from '../data/tracks';
import {
  CarPart,
  CarSetup,
  DecalId,
  MassBalance,
  PartCategory,
  SubjectId,
  UserProfile,
} from '../types/game';
import {
  computeCarStats,
  evaluateTrackCompatibility,
  getPartLevel,
  getPartUpgradeCost,
  isPartReputationMet,
  isPartSubjectUnlocked,
  isPartUnlockedForUser,
  recommendAutoTuneSetup,
} from '../utils/physics';
import { soundEngine } from '../utils/sound';
import { GarageCameraPreset, GarageViewport } from './three/GarageViewport';

interface GarageViewProps {
  profile: UserProfile;
  onUpdateSetup: (setup: CarSetup) => Promise<void>;
  onPurchasePart: (part: CarPart) => Promise<void>;
  onUpgradePart: (part: CarPart, cost: number) => Promise<void>;
  onGoToQuest: () => void;
  onGoToPractice: () => void;
}

const CATEGORY_TABS: Array<{ id: PartCategory; label: string }> = [
  { id: 'body', label: 'บอดี้ & ลาย' },
  { id: 'motor', label: 'มอเตอร์' },
  { id: 'gear', label: 'เฟือง' },
  { id: 'tire', label: 'ล้อและยาง' },
  { id: 'roller', label: 'โรลเลอร์' },
  { id: 'battery', label: 'แบตเตอรี่' },
];

const SUBJECT_SHORT_TH: Record<SubjectId | 'all', string> = {
  all: 'ทุกวิชา',
  math: 'คณิต',
  science: 'วิทย์',
  english: 'อังกฤษ',
  art: 'ศิลปะ',
  spatial: 'มิติสัมพันธ์',
  general: 'รอบรู้',
  nutrition: 'โภชนาการ',
  health: 'สุขศึกษา',
};

export function GarageView({
  profile,
  onUpdateSetup,
  onPurchasePart,
  onUpgradePart,
  onGoToQuest,
  onGoToPractice,
}: GarageViewProps) {
  const [activeCategory, setActiveCategory] = useState<PartCategory>('motor');
  const [exploded, setExploded] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [mobilePanel, setMobilePanel] = useState<'parts' | 'specs'>('parts');
  const [camPreset, setCamPreset] = useState<GarageCameraPreset>('hero');
  const [previewTrackId, setPreviewTrackId] = useState(TRACKS[0].id);
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [editingName, setEditingName] = useState(false);

  useEffect(() => {
    return soundEngine.subscribe(() => {
      setMuted(soundEngine.isMuted());
    });
  }, []);
  const [carNameDraft, setCarNameDraft] = useState(profile.equippedSetup.carName);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [previewParts, setPreviewParts] = useState<Partial<Record<PartCategory, string>>>({});

  const setup = profile.equippedSetup;

  const canEquipPart = (partId: string) =>
    profile.ownedPartIds.includes(partId) && isPartUnlockedForUser(partId, profile);

  const activePreviewParts = useMemo(() => {
    const list: CarPart[] = [];
    (Object.keys(previewParts) as PartCategory[]).forEach((cat) => {
      const pid = previewParts[cat];
      if (pid && !(profile.ownedPartIds.includes(pid) && isPartUnlockedForUser(pid, profile))) {
        list.push(getPartById(pid));
      }
    });
    return list;
  }, [previewParts, profile]);

  const hasActivePreview = activePreviewParts.length > 0;

  const displaySetup: CarSetup = useMemo(
    () => ({
      ...setup,
      bodyId:
        previewParts.body && !canEquipPart(previewParts.body)
          ? previewParts.body
          : setup.bodyId,
      motorId:
        previewParts.motor && !canEquipPart(previewParts.motor)
          ? previewParts.motor
          : setup.motorId,
      gearId:
        previewParts.gear && !canEquipPart(previewParts.gear)
          ? previewParts.gear
          : setup.gearId,
      tireId:
        previewParts.tire && !canEquipPart(previewParts.tire)
          ? previewParts.tire
          : setup.tireId,
      rollerId:
        previewParts.roller && !canEquipPart(previewParts.roller)
          ? previewParts.roller
          : setup.rollerId,
      batteryId:
        previewParts.battery && !canEquipPart(previewParts.battery)
          ? previewParts.battery
          : setup.batteryId,
    }),
    [setup, previewParts, profile]
  );

  const ownedStats = useMemo(
    () => computeCarStats(setup, profile.partLevels),
    [setup, profile.partLevels]
  );
  const stats = useMemo(
    () => computeCarStats(displaySetup, profile.partLevels),
    [displaySetup, profile.partLevels]
  );
  const previewTrack = useMemo(
    () => TRACKS.find((t) => t.id === previewTrackId) || TRACKS[0],
    [previewTrackId]
  );
  const trackCompat = useMemo(
    () => evaluateTrackCompatibility(displaySetup, previewTrack, profile.partLevels),
    [displaySetup, previewTrack, profile.partLevels]
  );

  const categoryParts = useMemo(
    () => PARTS_CATALOG.filter((p) => p.category === activeCategory),
    [activeCategory]
  );

  const equippedIdForCategory = (cat: PartCategory): string => {
    switch (cat) {
      case 'body':
        return setup.bodyId;
      case 'motor':
        return setup.motorId;
      case 'gear':
        return setup.gearId;
      case 'tire':
        return setup.tireId;
      case 'roller':
        return setup.rollerId;
      case 'battery':
        return setup.batteryId;
    }
  };

  const previewIdForCategory = (cat: PartCategory): string | undefined => {
    const pid = previewParts[cat];
    if (pid && !canEquipPart(pid)) {
      return pid;
    }
    return undefined;
  };

  const handleClearPreviews = () => {
    setPreviewParts({});
    soundEngine.playEquip();
    setFeedbackMsg('คืนค่ารถกลับเป็นชิ้นส่วนจริงที่คุณเป็นเจ้าของแล้ว');
  };

  const handleBuyPart = async (part: CarPart) => {
    const owned = profile.ownedPartIds.includes(part.id);
    if (owned) return;

    const repOk = isPartReputationMet(part.id, profile);
    const subOk = isPartSubjectUnlocked(part.id, profile);
    if (!repOk) {
      setFeedbackMsg(
        `ต้องมีค่าชื่อเสียงอย่างน้อย ${part.minReputation ?? 0} ชื่อเสียง (ปัจจุบัน ${profile.reputation || 0}) จึงจะซื้อและใช้งานชิ้นนี้ได้`
      );
      soundEngine.playWrong();
      return;
    }
    if (!subOk) {
      setFeedbackMsg(part.unlockCondition?.description || 'ต้องผ่านด่านวิชาเรียนก่อนจึงจะซื้อได้');
      soundEngine.playWrong();
      return;
    }
    if (profile.coins < part.price) {
      setFeedbackMsg(
        `แต้ม Star Coins ไม่พอ (ต้องการ ${part.price} ★) ลองทำโจทย์วิชาเรียนเพื่อเก็บแต้มเพิ่มครับ`
      );
      soundEngine.playWrong();
      return;
    }
    await onPurchasePart(part);
    setPreviewParts((prev) => {
      if (!prev[part.category]) return prev;
      const next = { ...prev };
      delete next[part.category];
      return next;
    });
    soundEngine.playUnlockFanfare();
    setFeedbackMsg(`ซื้อและติดตั้ง ${part.nameTh} สำเร็จ! พร้อมลงสนามแล้ว`);
  };

  const handleUpgradeOwnedPart = async (part: CarPart) => {
    const currentLvl = getPartLevel(part.id, profile.partLevels);
    if (currentLvl >= 5) return;
    const cost = getPartUpgradeCost(part, currentLvl);
    if (profile.coins < cost) {
      setFeedbackMsg(`ต้องการ ${cost} ★ เพื่ออัปเกรด ${part.nameTh} เป็น Lv.${currentLvl + 1}`);
      soundEngine.playWrong();
      return;
    }
    await onUpgradePart(part, cost);
    soundEngine.playUnlockFanfare();
    setFeedbackMsg(`อัปเกรด ${part.nameTh} เป็น Lv.${currentLvl + 1} (+6% ค่าพลัง) สำเร็จ!`);
  };

  const handleAutoTune = async () => {
    const recommended = recommendAutoTuneSetup(
      setup,
      profile.ownedPartIds,
      previewTrack,
      profile.partLevels,
      profile
    );
    setPreviewParts({});
    soundEngine.playEquip();
    await onUpdateSetup(recommended);
    setFeedbackMsg(`จัดชุดแนะนำอัตโนมัติสำหรับสนาม "${previewTrack.nameTh}" เรียบร้อย!`);
  };

  const handleSelectCard = async (part: CarPart) => {
    const owned = profile.ownedPartIds.includes(part.id);
    const unlocked = isPartUnlockedForUser(part.id, profile);
    if (owned && unlocked) {
      setPreviewParts((prev) => {
        if (!prev[part.category]) return prev;
        const next = { ...prev };
        delete next[part.category];
        return next;
      });
      if (equippedIdForCategory(part.category) === part.id) {
        return;
      }
      const nextSetup: CarSetup = { ...setup };
      if (part.category === 'body') nextSetup.bodyId = part.id;
      if (part.category === 'motor') nextSetup.motorId = part.id;
      if (part.category === 'gear') nextSetup.gearId = part.id;
      if (part.category === 'tire') nextSetup.tireId = part.id;
      if (part.category === 'roller') nextSetup.rollerId = part.id;
      if (part.category === 'battery') nextSetup.batteryId = part.id;

      soundEngine.playEquip();
      await onUpdateSetup(nextSetup);
      setFeedbackMsg(`ติดตั้ง ${part.nameTh} เรียบร้อย`);
      return;
    }

    const currentlyPreviewing = previewIdForCategory(part.category) === part.id;
    soundEngine.playEquip();
    if (currentlyPreviewing) {
      setPreviewParts((prev) => {
        const next = { ...prev };
        delete next[part.category];
        return next;
      });
      setFeedbackMsg(`ยกเลิกการทดลอง ${part.nameTh}`);
    } else {
      setPreviewParts((prev) => ({ ...prev, [part.category]: part.id }));
      setFeedbackMsg(
        !unlocked
          ? `โหมดทดลองดูบนรถ: ${part.nameTh} (ต้องผ่านเงื่อนไขชื่อเสียง/วิชาเรียนก่อนใช้งานจริง)`
          : `โหมดทดลองแต่ง: ${part.nameTh} (ต้องกดซื้อก่อนใช้งานจริง)`
      );
    }
  };

  const handleColorChange = async (hex: string) => {
    soundEngine.playEquip();
    await onUpdateSetup({ ...setup, bodyColor: hex });
  };

  const handleDecalChange = async (decalId: DecalId) => {
    soundEngine.playEquip();
    await onUpdateSetup({ ...setup, decalId });
  };

  const handleNumberChange = async (num: string) => {
    const cleaned = num.replace(/[^0-9A-Za-z]/g, '').slice(0, 2);
    await onUpdateSetup({ ...setup, carNumber: cleaned || '01' });
  };

  const handleMassBalanceChange = async (massBalance: MassBalance) => {
    soundEngine.playEquip();
    await onUpdateSetup({ ...setup, massBalance });
    setFeedbackMsg(
      massBalance === 'front'
        ? 'ถ่วงน้ำหนักหน้า: ลงเนินนิ่งขึ้น ลดเสี่ยงหลุดราง'
        : massBalance === 'rear'
        ? 'ถ่วงน้ำหนักท้าย: ออกตัวพุ่งและเร่งปลายแรงขึ้น'
        : 'สมดุลกลาง: เข้าโค้งเทคนิคอลได้คล่องตัว'
    );
  };

  const handleSaveName = async () => {
    setEditingName(false);
    const trimmed = carNameDraft.trim().slice(0, 40);
    if (trimmed && trimmed !== setup.carName) {
      await onUpdateSetup({ ...setup, carName: trimmed });
    }
  };

  const toggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
  };

  const currentMotor = getPartById(displaySetup.motorId);
  const currentGear = getPartById(displaySetup.gearId);
  const kmhDelta = stats.maxKmh - ownedStats.maxKmh;
  const repRank = getReputationRank(profile.reputation || 0);

  const renderTelemetryContent = () => (
    <div className="space-y-3">
      {/* Player Reputation & Rank Card */}
      <div className="p-2.5 rounded-lg bg-slate-800/90 border border-slate-700 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] text-slate-400">ระดับชื่อเสียงนักแข่ง</div>
          <div
            className="text-xs font-bold truncate"
            style={{ color: repRank.current.badgeColor }}
          >
            {repRank.current.titleTh}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="font-mono-num text-xs font-bold text-purple-300 flex items-center justify-end gap-1">
            <Star className="w-3.5 h-3.5 fill-purple-400 text-purple-400" />
            <span>{(profile.reputation || 0).toLocaleString()}</span>
          </div>
          {repRank.next && (
            <div className="text-[10px] text-slate-400 font-mono-num">
              ถัดไป: {repRank.next.minRep}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        {editingName ? (
          <div className="flex items-center gap-1.5 w-full">
            <input
              type="text"
              value={carNameDraft}
              onChange={(e) => setCarNameDraft(e.target.value)}
              maxLength={40}
              className="flex-1 min-w-0 bg-slate-800 border border-slate-600 rounded px-2 py-1 text-sm text-white focus:outline-none focus:border-blue-400"
            />
            <button
              type="button"
              onClick={handleSaveName}
              className="px-2.5 py-1 bg-blue-600 rounded text-xs font-semibold hover:bg-blue-500 cursor-pointer shrink-0"
            >
              บันทึก
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setCarNameDraft(setup.carName);
              setEditingName(true);
            }}
            className="text-left font-display text-base font-bold text-white hover:text-amber-400 transition-colors truncate cursor-pointer"
            title="คลิกเพื่อเปลี่ยนชื่อรถ"
          >
            {setup.carName}
          </button>
        )}
        <div className="text-right shrink-0">
          <span className="font-mono-num text-xs font-bold text-amber-400">
            {stats.maxKmh} km/h
          </span>
          {hasActivePreview && kmhDelta !== 0 && (
            <span
              className={`ml-1 font-mono-num text-[10px] font-bold ${
                kmhDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              ({kmhDelta > 0 ? `+${kmhDelta}` : kmhDelta})
            </span>
          )}
        </div>
      </div>

      {hasActivePreview && (
        <div className="p-2.5 rounded-lg bg-amber-950/60 border border-amber-500/60 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>กำลังทดลองแต่ง ({activePreviewParts.length} ชิ้น)</span>
            </span>
            <button
              type="button"
              onClick={handleClearPreviews}
              className="text-[11px] font-semibold text-slate-200 hover:text-white flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>คืนค่ารถจริง</span>
            </button>
          </div>
          <p className="text-[11px] text-amber-100/90 leading-snug">
            เห็นภาพและสเปคจำลองหลังซื้อ แต่ยังนำไปแข่งไม่ได้จนกว่าจะกดซื้อชิ้นส่วนครับ
          </p>
          <div className="space-y-1">
            {activePreviewParts.map((p) => {
              const unlocked = isPartUnlockedForUser(p.id, profile);
              const affordable = profile.coins >= p.price;
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 text-[11px] bg-slate-900/70 px-2 py-1 rounded"
                >
                  <span className="text-white truncate">{p.nameTh}</span>
                  {unlocked ? (
                    <button
                      type="button"
                      onClick={() => handleBuyPart(p)}
                      className={`px-2 py-0.5 rounded font-mono-num font-bold shrink-0 cursor-pointer ${
                        affordable
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      ซื้อ {p.price} ★
                    </button>
                  ) : (
                    <span className="text-amber-300 shrink-0 flex items-center gap-0.5">
                      <Lock className="w-3 h-3" /> ล็อค
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="text-xs text-slate-300 flex items-center gap-1.5 truncate">
        <span className="truncate">{currentMotor.name}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono-num text-sky-300 shrink-0">
          {currentGear.gearRatio?.toFixed(1)}:1
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono-num shrink-0">{stats.totalWeightGrams}g</span>
      </div>

      {/* 4 Performance Bars */}
      <div className="grid grid-cols-2 lg:grid-cols-1 gap-x-4 gap-y-2">
        {[
          { label: 'ความเร็วสูงสุด', val: stats.topSpeedScore, bar: 'bg-blue-500' },
          { label: 'อัตราเร่ง/แรงบิด', val: stats.accelerationScore, bar: 'bg-amber-500' },
          { label: 'การเข้าโค้ง', val: stats.corneringScore, bar: 'bg-emerald-500' },
          { label: 'เสถียรภาพราง', val: stats.stabilityScore, bar: 'bg-sky-400' },
        ].map((row) => (
          <div key={row.label} className="space-y-0.5">
            <div className="flex justify-between text-[11px] text-slate-300">
              <span>{row.label}</span>
              <span className="font-mono-num font-semibold text-white">{row.val}</span>
            </div>
            <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full ${row.bar} transition-all duration-300`}
                style={{ width: `${row.val}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Pro Mass Balance Tuning */}
      <div className="pt-2 border-t border-slate-700/80 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-slate-300">
          <span className="font-semibold">จุดถ่วงน้ำหนัก (Mass Balance)</span>
          <span className="text-amber-300">
            {MASS_BALANCE_OPTIONS.find((m) => m.id === (setup.massBalance || 'center'))?.hint}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {MASS_BALANCE_OPTIONS.map((opt) => {
            const active = (setup.massBalance || 'center') === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleMassBalanceChange(opt.id)}
                className={`py-1.5 px-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500 border-amber-400 text-slate-950'
                    : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Track Tuning Compatibility Checker + 1-Tap Auto-Tune */}
      <div className="pt-2.5 border-t border-slate-700/80 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="preview-track" className="text-xs text-slate-300 shrink-0">
            เทียบสนาม:
          </label>
          <select
            id="preview-track"
            value={previewTrackId}
            onChange={(e) => setPreviewTrackId(e.target.value)}
            className="flex-1 min-w-0 bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none"
          >
            {TRACKS.map((t) => (
              <option key={t.id} value={t.id}>
                Lv.{t.level} {t.nameTh} ({t.conditionLabel})
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-300">
            ความเหมาะสม:{' '}
            <strong className="font-mono-num text-emerald-400">{trackCompat.matchScore}%</strong>
          </span>
          <span
            className={`font-mono-num flex items-center gap-1 ${
              trackCompat.courseOutRiskPct >= 30 ? 'text-rose-400 font-semibold' : 'text-slate-300'
            }`}
          >
            {trackCompat.courseOutRiskPct >= 30 && <AlertTriangle className="w-3.5 h-3.5" />}
            เสี่ยงหลุด {trackCompat.courseOutRiskPct}%
          </span>
        </div>
        <p className="text-[11px] text-amber-200 leading-relaxed">{trackCompat.adviceTh}</p>
        <button
          type="button"
          onClick={handleAutoTune}
          className="w-full py-1.5 px-2.5 bg-slate-800 hover:bg-slate-700 border border-sky-500/50 rounded-lg text-[11px] font-semibold text-sky-300 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <Wand2 className="w-3.5 h-3.5" />
          <span>จัดชุดแนะนำอัตโนมัติ (1-Tap Auto-Tune)</span>
        </button>
      </div>

      <div className="flex gap-2 pt-1">
        {hasActivePreview ? (
          <button
            type="button"
            onClick={handleClearPreviews}
            className="flex-1 py-2 px-3 bg-amber-500 hover:bg-amber-400 rounded-lg text-xs font-bold text-slate-950 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>คืนค่ารถจริงเพื่อลงสนาม</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onGoToPractice}
            className="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-500 rounded-lg text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            ทดสอบวิ่งในสนาม
          </button>
        )}
        <button
          type="button"
          onClick={onGoToQuest}
          className="py-2 px-3 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg text-xs font-medium text-amber-300 transition-colors cursor-pointer shrink-0"
        >
          หาแต้มเพิ่ม
        </button>
      </div>
    </div>
  );

  const renderPartsSelector = () => (
    <div className="space-y-2.5">
      {/* Category Tabs */}
      <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-lg overflow-x-auto">
        {CATEGORY_TABS.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setActiveCategory(cat.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeCategory === cat.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:text-white hover:bg-slate-700'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Body Color Swatches + Decal Style + Racing Number */}
      {activeCategory === 'body' && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-400">สี:</span>
            {BODY_COLOR_SWATCHES.map((sw) => (
              <button
                key={sw.hex}
                type="button"
                onClick={() => handleColorChange(sw.hex)}
                title={sw.name}
                className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                  setup.bodyColor === sw.hex ? 'border-white scale-110' : 'border-slate-600'
                }`}
                style={{ backgroundColor: sw.hex }}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400 mr-1">ลาย:</span>
            {DECAL_OPTIONS.map((d) => {
              const active = (setup.decalId || 'classic') === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => handleDecalChange(d.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                    active
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="car-number-input" className="text-xs text-slate-400">
              เบอร์รถ:
            </label>
            <input
              id="car-number-input"
              type="text"
              maxLength={2}
              value={setup.carNumber || '01'}
              onChange={(e) => handleNumberChange(e.target.value)}
              className="w-12 bg-slate-800 border border-slate-700 rounded px-2 py-0.5 text-xs font-mono-num text-center text-white focus:outline-none focus:border-blue-400"
            />
          </div>
        </div>
      )}

      {/* Parts Cards: tap any part to equip (if owned) or try on in 3D (if unowned) */}
      <div className="flex gap-2.5 sm:gap-3 overflow-x-auto pb-1.5">
        {categoryParts.map((part) => {
          const owned = profile.ownedPartIds.includes(part.id);
          const equipped = equippedIdForCategory(part.category) === part.id;
          const isPreviewing = previewIdForCategory(part.category) === part.id;
          const repMet = isPartReputationMet(part.id, profile);
          const subMet = isPartSubjectUnlocked(part.id, profile);
          const unlocked = repMet && subMet;
          const isLegendary = part.rarity === 'Legendary';
          const partLvl = getPartLevel(part.id, profile.partLevels);
          const upgradeCost = getPartUpgradeCost(part, partLvl);

          return (
            <div
              key={part.id}
              role="button"
              tabIndex={0}
              onClick={() => handleSelectCard(part)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSelectCard(part);
                }
              }}
              className={`${
                part.prosTh ? 'w-64 sm:w-72' : 'w-56 sm:w-60'
              } shrink-0 rounded-lg p-3 border flex flex-col justify-between transition-colors cursor-pointer select-none ${
                isPreviewing
                  ? 'bg-amber-950/60 border-amber-400 ring-1 ring-amber-400/60'
                  : equipped
                  ? 'bg-blue-950/70 border-blue-500'
                  : isLegendary
                  ? 'bg-amber-950/35 border-amber-500/60 hover:border-amber-400'
                  : 'bg-slate-800/90 border-slate-700 hover:border-slate-500'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className={`text-[11px] font-semibold ${
                      isPreviewing
                        ? 'text-amber-300'
                        : isLegendary
                        ? 'text-amber-400'
                        : part.rarity === 'Ultra'
                        ? 'text-sky-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {isPreviewing
                      ? 'กำลังทดลองใส่'
                      : `${part.rarity}${part.gearRatio ? ` · ${part.gearRatio.toFixed(1)}:1` : ''}`}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {(part.minReputation || 0) > 0 && (
                      <span
                        className={`font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5 ${
                          repMet
                            ? 'bg-purple-950/90 text-purple-200 border border-purple-700/60'
                            : 'bg-rose-950/90 text-rose-300 border border-rose-700/70'
                        }`}
                      >
                        <Star className="w-2.5 h-2.5 fill-current" />
                        {part.minReputation}
                      </span>
                    )}
                    {owned && (
                      <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-700 text-amber-300">
                        Lv.{partLvl}
                      </span>
                    )}
                    <span className="font-mono-num text-[11px] text-slate-400">
                      {part.stats.weight}g
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  <h4 className="text-sm font-bold text-white truncate">{part.nameTh}</h4>
                  {part.specialtyLabelTh && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-700/70 shrink-0">
                      {part.specialtyLabelTh}
                    </span>
                  )}
                </div>
                {part.prosTh && part.consTh ? (
                  <div className="mt-1.5 space-y-0.5 text-[11px] leading-snug">
                    <p className="text-emerald-300 line-clamp-2">+ {part.prosTh}</p>
                    <p className="text-rose-300 line-clamp-2">- {part.consTh}</p>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-300 mt-1 line-clamp-2 leading-snug">
                    {part.description}
                  </p>
                )}
                {!owned && !isPreviewing && (
                  <p className="text-[10px] text-sky-300 mt-1">แตะเพื่อทดลองแต่งบนรถ</p>
                )}
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-700/70 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] font-mono-num text-slate-300">
                    SPD+{part.stats.topSpeed} ACC+{part.stats.acceleration} CRN+{part.stats.cornering} STB+{part.stats.stability}
                  </div>
                  {equipped ? (
                    <span className="text-xs font-semibold text-blue-400 flex items-center gap-1 shrink-0">
                      <Check className="w-3.5 h-3.5" /> ใช้งานอยู่
                    </span>
                  ) : !unlocked ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBuyPart(part);
                      }}
                      title={
                        !repMet
                          ? `ต้องการค่าชื่อเสียง ${part.minReputation}`
                          : part.unlockCondition?.description
                      }
                      className="px-2.5 py-1 bg-slate-700 hover:bg-slate-600 text-amber-300 text-[11px] font-medium rounded-md flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Lock className="w-3 h-3" />
                      <span>
                        {!repMet
                          ? `ชื่อเสียง ${part.minReputation}`
                          : `${SUBJECT_SHORT_TH[part.unlockCondition?.subject || 'math']} ระดับ ${part.unlockCondition?.minLevel ?? ''}`}
                      </span>
                    </button>
                  ) : owned ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectCard(part);
                      }}
                      className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-md cursor-pointer shrink-0"
                    >
                      ติดตั้ง
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBuyPart(part);
                      }}
                      className="px-3 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-md font-mono-num cursor-pointer shrink-0 flex items-center gap-1"
                    >
                      <ShoppingCart className="w-3 h-3" />
                      <span>{part.price} ★</span>
                    </button>
                  )}
                </div>

                {owned && partLvl < 5 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleUpgradeOwnedPart(part);
                    }}
                    className="w-full py-1 px-2 rounded bg-slate-900/90 hover:bg-slate-700 border border-slate-600 text-[11px] font-semibold text-emerald-300 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ArrowUpCircle className="w-3.5 h-3.5" />
                    <span className="font-mono-num">
                      อัปเกรด Lv.{partLvl + 1} ({upgradeCost} ★)
                    </span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 lg:h-[calc(100dvh-64px)] lg:overflow-hidden bg-slate-900">
      {/* Desktop Left Sidebar: Telemetry & Track Compatibility */}
      <aside className="hidden lg:flex lg:w-72 xl:w-80 shrink-0 bg-slate-900 text-white border-r border-slate-700/80 p-4 overflow-y-auto flex-col justify-between">
        {renderTelemetryContent()}
      </aside>

      {/* Main Column: Unobstructed 3D Car Stage + Non-Overlapping Customization Controls */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* 3D Garage Stage */}
        <div
          className={`relative w-full bg-sky-100 overflow-hidden ${
            dockOpen
              ? 'h-[38dvh] sm:h-[42dvh] min-h-[230px] max-h-[380px] lg:max-h-none lg:h-auto lg:flex-1 lg:min-h-[240px]'
              : 'h-[50dvh] lg:h-auto lg:flex-1'
          }`}
        >
          <GarageViewport setup={displaySetup} exploded={exploded} cameraPreset={camPreset} />

          {/* Compact Top-Left Badge on Mobile/Tablet + Try-On Indicator on all screens */}
          <div className="absolute top-2.5 left-2.5 z-10 flex flex-col items-start gap-1.5 max-w-[46%] sm:max-w-xs">
            <div className="lg:hidden bg-slate-900/85 text-white px-2.5 py-1.5 rounded-lg border border-slate-700/80 shadow-md pointer-events-none w-full">
              <div className="font-display text-xs font-bold truncate">{setup.carName}</div>
              <div className="font-mono-num text-[11px] text-amber-400">
                {stats.maxKmh} km/h · {currentGear.gearRatio?.toFixed(1)}:1
              </div>
            </div>
            {hasActivePreview && (
              <div className="bg-amber-500 text-slate-950 px-2.5 py-1 rounded-lg border border-amber-300 shadow-md flex items-center gap-2 text-[11px] font-bold">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">โหมดทดลองแต่ง ({activePreviewParts.length})</span>
                <button
                  type="button"
                  onClick={handleClearPreviews}
                  className="px-1.5 py-0.5 bg-slate-900 text-white rounded text-[10px] hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  คืนค่า
                </button>
              </div>
            )}
          </div>

          {/* Slim Top-Right Camera, Exploded View & Sound Strip */}
          <div className="absolute top-2.5 right-2.5 z-10 flex flex-wrap items-center justify-end gap-1 sm:gap-1.5 max-w-[52%] sm:max-w-none">
            <div className="hidden sm:flex items-center gap-1 bg-slate-900/85 p-1 rounded-lg border border-slate-700/80">
              {(['hero', 'top', 'motor', 'front'] as GarageCameraPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCamPreset(preset)}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    camPreset === preset
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {preset === 'hero'
                    ? 'มุมหลัก'
                    : preset === 'top'
                    ? 'ด้านบน'
                    : preset === 'motor'
                    ? 'มอเตอร์'
                    : 'ด้านหน้า'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setExploded((v) => !v)}
              className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border flex items-center gap-1 transition-colors cursor-pointer shadow-sm ${
                exploded
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-900/85 border-slate-700 text-white hover:bg-slate-800'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>แยกชิ้นส่วน</span>
            </button>

            <button
              type="button"
              onClick={toggleMute}
              aria-label="Toggle Sound"
              className="p-1.5 rounded-lg bg-slate-900/85 border border-slate-700 text-slate-200 hover:text-white cursor-pointer shadow-sm"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          {/* Mobile-only compact camera preset bar tucked at bottom-right edge */}
          <div className="sm:hidden absolute bottom-2 right-2 z-10 flex items-center gap-1 bg-slate-900/85 p-1 rounded-lg border border-slate-700/80">
            {(['hero', 'top', 'motor', 'front'] as GarageCameraPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setCamPreset(preset)}
                className={`px-2 py-1 text-[10px] font-medium rounded transition-colors cursor-pointer ${
                  camPreset === preset ? 'bg-blue-600 text-white' : 'text-slate-200'
                }`}
              >
                {preset === 'hero'
                  ? 'หลัก'
                  : preset === 'top'
                  ? 'บน'
                  : preset === 'motor'
                  ? 'เครื่อง'
                  : 'หน้า'}
              </button>
            ))}
          </div>

          {/* Non-blocking Feedback Toast at bottom-left of 3D stage */}
          {feedbackMsg && (
            <div className="absolute bottom-2.5 left-2.5 z-20 max-w-[78%] sm:max-w-sm bg-slate-900/95 text-white text-xs font-medium px-3 py-2 rounded-lg border border-slate-700 shadow-lg flex items-center gap-2">
              <Wrench className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate sm:whitespace-normal">{feedbackMsg}</span>
              <button
                type="button"
                onClick={() => setFeedbackMsg(null)}
                className="text-slate-400 hover:text-white ml-1 cursor-pointer shrink-0"
              >
                ปิด
              </button>
            </div>
          )}
        </div>

        {/* Desktop Non-Overlapping Bottom Parts Dock */}
        <section className="hidden lg:block shrink-0 bg-slate-900 text-white border-t border-slate-700">
          <div className="flex items-center justify-between px-4 py-1.5 bg-slate-950/60 border-b border-slate-800">
            <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-400" />
              <span>เลือกชิ้นส่วน อัปเกรด Lv.1–5 และแต่งลายรถ</span>
            </span>
            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              className="text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              {dockOpen ? (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>ย่อแผงแต่งรถ</span>
                </>
              ) : (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>เปิดแผงแต่งรถ</span>
                </>
              )}
            </button>
          </div>
          {dockOpen && <div className="p-3 xl:p-4">{renderPartsSelector()}</div>}
        </section>

        {/* Tablet Split Workspace (md to lg) */}
        <section className="hidden md:grid lg:hidden md:grid-cols-12 flex-1 min-h-0 bg-slate-900 text-white border-t border-slate-700">
          <div className="md:col-span-5 p-3.5 border-r border-slate-700/80 overflow-y-auto">
            {renderTelemetryContent()}
          </div>
          <div className="md:col-span-7 p-3.5 overflow-y-auto">{renderPartsSelector()}</div>
        </section>

        {/* Mobile Tabbed Workspace (< md) */}
        <section className="md:hidden flex-1 flex flex-col min-h-0 bg-slate-900 text-white border-t border-slate-700">
          <div className="flex items-center justify-between px-3 py-2 bg-slate-950/70 border-b border-slate-800 gap-2 shrink-0">
            <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setMobilePanel('parts')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer ${
                  mobilePanel === 'parts' ? 'bg-blue-600 text-white' : 'text-slate-300'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>แต่งชิ้นส่วน</span>
              </button>
              <button
                type="button"
                onClick={() => setMobilePanel('specs')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer ${
                  mobilePanel === 'specs' ? 'bg-blue-600 text-white' : 'text-slate-300'
                }`}
              >
                <Gauge className="w-3.5 h-3.5" />
                <span>สเปค &amp; เทียบสนาม</span>
              </button>
            </div>

            {hasActivePreview ? (
              <button
                type="button"
                onClick={handleClearPreviews}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 rounded-lg text-xs font-bold text-slate-950 shrink-0 cursor-pointer flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>คืนค่ารถจริง</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoToPractice}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 rounded-lg text-xs font-semibold text-white shrink-0 cursor-pointer"
              >
                ลงสนาม
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            {mobilePanel === 'parts' ? renderPartsSelector() : renderTelemetryContent()}
          </div>
        </section>
      </div>
    </div>
  );
}
