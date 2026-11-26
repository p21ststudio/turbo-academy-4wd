import { useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  FlaskConical,
  Languages,
  Palette,
  Boxes,
  Globe,
  Apple,
  HeartPulse,
  Sparkles,
  CheckCircle2,
  XCircle,
  Award,
  ArrowRight,
  Lock,
  Unlock,
  Library,
  Lightbulb,
  GraduationCap,
  Star,
} from 'lucide-react';
import { PARTS_CATALOG } from '../data/partsCatalog';
import { getBuiltinQuestions, getRemainingUnseenCount } from '../data/questionBank';
import { getChaptersBySubject } from '../data/studyLibrary';
import { QuestionItem, SubjectId, UserProfile } from '../types/game';
import { soundEngine } from '../utils/sound';

interface StudyQuestViewProps {
  profile: UserProfile;
  onCompleteQuest: (result: {
    subject: SubjectId;
    grade: number;
    correctCount: number;
    coinsEarned: number;
    xpEarned: number;
    reputationEarned: number;
    leveledUp: boolean;
  }) => Promise<void>;
  onGoToGarage: () => void;
}

const SUBJECTS: Array<{
  id: SubjectId;
  title: string;
  subtitle: string;
  icon: typeof Calculator;
  accent: string;
}> = [
  {
    id: 'math',
    title: 'คณิตศาสตร์',
    subtitle: 'ตัวเลข อัตราทดเฟือง เรขาคณิต',
    icon: Calculator,
    accent: 'text-blue-600',
  },
  {
    id: 'science',
    title: 'วิทยาศาสตร์',
    subtitle: 'แรง การเคลื่อนที่ ไฟฟ้า และธรรมชาติ',
    icon: FlaskConical,
    accent: 'text-emerald-600',
  },
  {
    id: 'english',
    title: 'ภาษาอังกฤษ',
    subtitle: 'คำศัพท์ช่าง ไวยากรณ์ และประโยคสื่อสาร',
    icon: Languages,
    accent: 'text-amber-600',
  },
  {
    id: 'art',
    title: 'ศิลปะ',
    subtitle: 'ทฤษฎีสี ลายเส้น ทัศนศิลป์ และดีไซน์',
    icon: Palette,
    accent: 'text-pink-600',
  },
  {
    id: 'spatial',
    title: 'มิติสัมพันธ์',
    subtitle: 'ภาพคลี่ 3 มิติ การหมุนรูปทรง และตรรกะ',
    icon: Boxes,
    accent: 'text-teal-600',
  },
  {
    id: 'general',
    title: 'ความรู้รอบตัว',
    subtitle: 'ภูมิศาสตร์ อาเซียน นวัตกรรม และประวัติศาสตร์',
    icon: Globe,
    accent: 'text-violet-600',
  },
  {
    id: 'nutrition',
    title: 'อาหารและโภชนาการ',
    subtitle: 'อาหาร 5 หมู่ วิตามิน พลังงาน และฉลากอาหาร',
    icon: Apple,
    accent: 'text-lime-600',
  },
  {
    id: 'health',
    title: 'สุขศึกษา',
    subtitle: 'การดูแลร่างกาย การปฐมพยาบาล และความปลอดภัย',
    icon: HeartPulse,
    accent: 'text-rose-600',
  },
];

function getSubjectLevel(profile: UserProfile, sub: SubjectId): number {
  switch (sub) {
    case 'math':
      return profile.mathLevel;
    case 'science':
      return profile.scienceLevel;
    case 'english':
      return profile.englishLevel;
    case 'art':
      return profile.artLevel;
    case 'spatial':
      return profile.spatialLevel;
    case 'general':
      return profile.generalLevel;
    case 'nutrition':
      return profile.nutritionLevel;
    case 'health':
      return profile.healthLevel;
  }
}

export function StudyQuestView({
  profile,
  onCompleteQuest,
  onGoToGarage,
}: StudyQuestViewProps) {
  const [studyMode, setStudyMode] = useState<'quiz' | 'library'>('library');
  const [subject, setSubject] = useState<SubjectId>('math');
  const [selectedChapterId, setSelectedChapterId] = useState<string>('');
  const [selectedGrade, setSelectedGrade] = useState<number>(profile.mathLevel);
  const [allAgesFreePlay, setAllAgesFreePlay] = useState(false);
  const [questionSource, setQuestionSource] = useState<'curriculum' | 'ai'>('curriculum');
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [pickedChoice, setPickedChoice] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [combo, setCombo] = useState(0);
  const [quizPhase, setQuizPhase] = useState<'setup' | 'loading' | 'playing' | 'summary'>('setup');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [earnedSummary, setEarnedSummary] = useState<{
    coins: number;
    xp: number;
    reputation: number;
    leveledUp: boolean;
    newlyUnlockedNames: string[];
  } | null>(null);

  const currentMastery = getSubjectLevel(profile, subject);
  const unseenLeft = getRemainingUnseenCount(subject);
  const subjectChapters = useMemo(() => getChaptersBySubject(subject), [subject]);
  const activeChapter = useMemo(
    () =>
      subjectChapters.find((c) => c.id === selectedChapterId) || subjectChapters[0] || null,
    [subjectChapters, selectedChapterId]
  );

  const unlockMilestones = useMemo(
    () =>
      PARTS_CATALOG.filter(
        (p) =>
          p.unlockCondition &&
          (p.unlockCondition.subject === subject || p.unlockCondition.subject === 'all')
      ),
    [subject]
  );

  const handleSelectSubject = (nextSub: SubjectId) => {
    setSubject(nextSub);
    const chapters = getChaptersBySubject(nextSub);
    setSelectedChapterId(chapters[0]?.id || '');
    const lvl = getSubjectLevel(profile, nextSub);
    if (!allAgesFreePlay || selectedGrade > lvl) {
      setSelectedGrade(lvl);
    }
    setQuizPhase('setup');
    setErrorMsg(null);
  };

  const startQuest = async () => {
    setErrorMsg(null);
    setCurrentIdx(0);
    setPickedChoice(null);
    setCorrectCount(0);
    setCombo(0);
    setEarnedSummary(null);

    if (questionSource === 'curriculum') {
      const qs = getBuiltinQuestions(subject, selectedGrade, 5);
      setQuestions(qs);
      setQuizPhase('playing');
      return;
    }

    setQuizPhase('loading');
    try {
      const res = await fetch('/api/questions/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, grade: selectedGrade }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.questions)) {
        throw new Error(data.error || 'ไม่สามารถสร้างโจทย์จาก AI ได้');
      }
      setQuestions(data.questions);
      setQuizPhase('playing');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถเชื่อมต่อ AI ได้ในขณะนี้ กรุณาลองเลือกโหมดคลังโจทย์ในตัวครับ'
      );
      setQuizPhase('setup');
    }
  };

  const handlePickAnswer = (choiceIdx: number) => {
    if (pickedChoice !== null) return;
    setPickedChoice(choiceIdx);
    const currentQ = questions[currentIdx];
    if (choiceIdx === currentQ.correctIndex) {
      setCorrectCount((c) => c + 1);
      setCombo((cb) => cb + 1);
      soundEngine.playCorrect();
    } else {
      setCombo(0);
      soundEngine.playWrong();
    }
  };

  const handleNextQuestion = async () => {
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((i) => i + 1);
      setPickedChoice(null);
      return;
    }

    const gradeMultiplier = 1 + (selectedGrade - 1) * 0.35;
    const aiBonus = questionSource === 'ai' ? 40 : 0;
    const coinsEarned = Math.round(correctCount * 45 * gradeMultiplier + aiBonus);
    const xpEarned = Math.round(correctCount * 30 * gradeMultiplier);
    const passed = correctCount >= 3;
    const leveledUp =
      passed && currentMastery < 6 && (selectedGrade >= currentMastery);
    const reputationEarned =
      correctCount * 8 + (correctCount >= 4 ? 12 : 0) + (leveledUp ? 15 : 0);

    const nextLevels: Record<SubjectId, number> = {
      math: profile.mathLevel + (subject === 'math' && leveledUp ? 1 : 0),
      science: profile.scienceLevel + (subject === 'science' && leveledUp ? 1 : 0),
      english: profile.englishLevel + (subject === 'english' && leveledUp ? 1 : 0),
      art: profile.artLevel + (subject === 'art' && leveledUp ? 1 : 0),
      spatial: profile.spatialLevel + (subject === 'spatial' && leveledUp ? 1 : 0),
      general: profile.generalLevel + (subject === 'general' && leveledUp ? 1 : 0),
      nutrition: profile.nutritionLevel + (subject === 'nutrition' && leveledUp ? 1 : 0),
      health: profile.healthLevel + (subject === 'health' && leveledUp ? 1 : 0),
    };

    const newlyUnlockedNames: string[] = [];
    if (leveledUp) {
      for (const p of PARTS_CATALOG) {
        if (!p.unlockCondition) continue;
        const cond = p.unlockCondition;
        const wasUnlocked =
          cond.subject === 'all'
            ? profile.mathLevel >= cond.minLevel &&
              profile.scienceLevel >= cond.minLevel &&
              profile.englishLevel >= cond.minLevel
            : getSubjectLevel(profile, cond.subject) >= cond.minLevel;

        const nowUnlocked =
          cond.subject === 'all'
            ? nextLevels.math >= cond.minLevel &&
              nextLevels.science >= cond.minLevel &&
              nextLevels.english >= cond.minLevel
            : nextLevels[cond.subject] >= cond.minLevel;

        if (!wasUnlocked && nowUnlocked) {
          newlyUnlockedNames.push(p.nameTh);
        }
      }
      soundEngine.playUnlockFanfare();
    }

    setEarnedSummary({
      coins: coinsEarned,
      xp: xpEarned,
      reputation: reputationEarned,
      leveledUp,
      newlyUnlockedNames,
    });
    setQuizPhase('summary');

    await onCompleteQuest({
      subject,
      grade: selectedGrade,
      correctCount,
      coinsEarned,
      xpEarned,
      reputationEarned,
      leveledUp,
    });
  };

  const currentQuestion = questions[currentIdx];
  const currentSubjectMeta = SUBJECTS.find((s) => s.id === subject) || SUBJECTS[0];

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 lg:px-8 py-4 sm:py-6 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold text-slate-900">
            ศูนย์ความรู้ 8 หมวดวิชา · หนังสือ &amp; ภารกิจทำโจทย์
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            อ่านหนังสือเพิ่มความเข้าใจก่อนทำโจทย์ เพื่อตอบให้ถูกมากที่สุดและสะสมแต้ม + ค่าชื่อเสียงปลดล็อคอะไหล่
          </p>
        </div>

        <div className="w-full sm:w-auto flex items-center gap-1 p-1 bg-slate-200/80 rounded-lg">
          <button
            type="button"
            onClick={() => setStudyMode('library')}
            className={`flex-1 sm:flex-initial px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              studyMode === 'library'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Library className="w-4 h-4 shrink-0" />
            <span>หนังสือเพิ่มความรู้ (แนะนำ)</span>
          </button>
          <button
            type="button"
            onClick={() => setStudyMode('quiz')}
            className={`flex-1 sm:flex-initial px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              studyMode === 'quiz'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GraduationCap className="w-4 h-4 shrink-0" />
            <span>ทำโจทย์รับรางวัล</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Control & Mastery Column */}
        <div className="lg:col-span-4 space-y-5">
          {/* Subject Selection (8 Subjects) */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <h2 className="text-sm font-bold text-slate-900 mb-2">1. เลือกหมวดวิชา (8 หมวด)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {SUBJECTS.map((sub) => {
                const Icon = sub.icon;
                const active = subject === sub.id;
                const lvl = getSubjectLevel(profile, sub.id);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => handleSelectSubject(sub.id)}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2.5 cursor-pointer ${
                      active
                        ? 'bg-blue-50 border-blue-600'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${sub.accent}`} />
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                          {sub.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{sub.subtitle}</div>
                      </div>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-slate-700 shrink-0">
                      Lv.{lvl}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Unlock Roadmap */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">ชิ้นส่วนปลดล็อคประจำวิชา</h2>
              <Award className="w-4 h-4 text-amber-500" />
            </div>
            <div className="space-y-2.5">
              {unlockMilestones.map((part) => {
                const required = part.unlockCondition?.minLevel || 6;
                const unlocked =
                  part.unlockCondition?.subject === 'all'
                    ? profile.mathLevel >= required &&
                      profile.scienceLevel >= required &&
                      profile.englishLevel >= required
                    : currentMastery >= required;
                return (
                  <div
                    key={part.id}
                    className={`p-3 rounded-lg border text-xs ${
                      unlocked
                        ? 'bg-amber-50 border-amber-300 text-slate-900'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold mb-0.5 gap-2">
                      <span className="truncate">{part.nameTh}</span>
                      {unlocked ? (
                        <span className="text-emerald-700 shrink-0">ปลดล็อคแล้ว</span>
                      ) : (
                        <span className="flex items-center gap-1 text-slate-500 shrink-0">
                          <Lock className="w-3 h-3" /> ระดับ {required}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">{part.unlockCondition?.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Interactive Stage: Knowledge Library OR Quiz */}
        <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 p-4 sm:p-6">
          {studyMode === 'library' && (
            <div className="space-y-5">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-950">
                  <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">คำแนะนำก่อนทำโจทย์: </span>
                    อ่านสรุปบทเรียนและเคล็ดลับจำง่ายด้านล่างก่อนลงทำโจทย์ ช่วยให้ตอบถูกได้มากที่สุดและได้ค่าชื่อเสียงเพิ่ม!
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStudyMode('quiz')}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <span>ไปหน้าทำโจทย์เลย</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {subjectChapters.map((ch, idx) => {
                  const active = activeChapter?.id === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedChapterId(ch.id)}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      บทที่ {idx + 1}: {ch.titleTh} ({ch.levelRange})
                    </button>
                  );
                })}
              </div>

              {activeChapter && (
                <article className="space-y-4 border border-slate-200 rounded-xl p-4 sm:p-5 bg-slate-50/50">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <span className="text-[11px] font-bold text-blue-600 uppercase">
                        หนังสือคู่มือ {currentSubjectMeta.title} · {activeChapter.levelRange}
                      </span>
                      <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
                        {activeChapter.titleTh}
                      </h2>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">{activeChapter.summaryTh}</p>

                  <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-2">
                    <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                      สรุปเนื้อหาสำคัญที่ออกข้อสอบบ่อย
                    </h3>
                    <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
                      {activeChapter.keyPoints.map((pt, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {pt}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 text-xs sm:text-sm text-blue-950">
                      <div className="font-bold text-blue-800 mb-1">ตัวอย่างประกอบความเข้าใจ</div>
                      <p className="leading-relaxed">{activeChapter.exampleTh}</p>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3.5 text-xs sm:text-sm text-emerald-950">
                      <div className="font-bold text-emerald-800 mb-1">เคล็ดลับจำง่าย</div>
                      <p className="leading-relaxed">{activeChapter.memoryTipTh}</p>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-900 text-slate-100 text-xs flex flex-wrap items-center justify-between gap-3">
                    <span>
                      <strong className="text-amber-400">เชื่อมโยงสู่รถแข่ง 4WD: </strong>
                      {activeChapter.racingLinkTh}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStudyMode('quiz');
                        setQuizPhase('setup');
                      }}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <span>อ่านเข้าใจแล้ว! ทำโจทย์วิชานี้</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              )}
            </div>
          )}

          {studyMode === 'quiz' && quizPhase === 'setup' && (
            <div className="space-y-6">
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
                <span className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    แนะนำให้อ่าน <strong>หมวดหนังสือเพิ่มความรู้ ({currentSubjectMeta.title})</strong>{' '}
                    ก่อนทำโจทย์ เพื่อให้ตอบถูกต้องมากที่สุด
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setStudyMode('library')}
                  className="px-3 py-1 bg-white border border-blue-300 text-blue-700 font-semibold rounded-md hover:bg-blue-100 cursor-pointer shrink-0"
                >
                  เปิดหนังสืออ่านก่อน
                </button>
              </div>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h2 className="text-base font-bold text-slate-900">
                    2. เลือกระดับความยาก — {currentSubjectMeta.title} (ระดับของคุณ: {currentMastery})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setAllAgesFreePlay((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      allAgesFreePlay
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {allAgesFreePlay ? (
                      <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    <span>โหมดท้าทายทุกวัย (เลือกได้ทุกระดับ)</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                  {[1, 2, 3, 4, 5, 6].map((g) => {
                    const locked = !allAgesFreePlay && g > currentMastery;
                    const active = selectedGrade === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        disabled={locked}
                        onClick={() => setSelectedGrade(g)}
                        className={`py-3 px-2 rounded-lg border text-center transition-colors ${
                          locked
                            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                            : active
                            ? 'bg-blue-600 border-blue-600 text-white font-bold cursor-pointer'
                            : 'bg-white border-slate-200 text-slate-800 hover:border-blue-400 cursor-pointer'
                        }`}
                      >
                        <div className="font-display text-sm font-bold">ระดับ {g}</div>
                        <div className="text-[11px] mt-0.5 font-mono-num">
                          {locked ? 'ล็อค' : `+${Math.round(45 * (1 + (g - 1) * 0.35))}★`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h2 className="text-base font-bold text-slate-900">3. รูปแบบชุดคำถาม</h2>
                  <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
                    โจทย์ใหม่ไม่ซ้ำในรอบนี้: {unseenLeft} ข้อ
                    {subject === 'math' || subject === 'spatial' ? ' + สุ่มสร้างใหม่ไม่จำกัด' : ''}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setQuestionSource('curriculum')}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                      questionSource === 'curriculum'
                        ? 'bg-blue-50 border-blue-600'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                      <BookOpen className="w-4 h-4 text-blue-600" />
                      <span>คลังโจทย์ไม่ซ้ำ ระดับ {selectedGrade}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      สุ่ม 5 ข้อใหม่ไม่ซ้ำรอบเดิม (เล่นต่อเนื่องได้มากกว่า 12 รอบไม่ซ้ำ)
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setQuestionSource('ai')}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                      questionSource === 'ai'
                        ? 'bg-amber-50 border-amber-500'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>โจทย์สร้างใหม่ด้วย AI</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      AI ออกโจทย์ท้าทายใหม่สดๆ ทั้ง 8 วิชา + โบนัสพิเศษ +40 Star Coins
                    </p>
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex flex-wrap items-center justify-between gap-2">
                  <span>{errorMsg}</span>
                  {questionSource === 'ai' && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuestionSource('curriculum');
                        setErrorMsg(null);
                      }}
                      className="px-3 py-1 bg-white border border-rose-300 rounded text-rose-800 font-semibold hover:bg-rose-100 cursor-pointer shrink-0"
                    >
                      สลับไปใช้คลังโจทย์มาตรฐาน
                    </button>
                  )}
                </div>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={startQuest}
                  className="w-full sm:w-auto px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>
                    เริ่มทำภารกิจ {currentSubjectMeta.title} ระดับ {selectedGrade} (5 ข้อ)
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {studyMode === 'quiz' && quizPhase === 'loading' && (
            <div className="py-16 text-center space-y-3">
              <Sparkles className="w-8 h-8 text-amber-500 mx-auto animate-spin" />
              <p className="text-base font-bold text-slate-900">
                กำลังออกโจทย์ {currentSubjectMeta.title} ระดับ {selectedGrade} ...
              </p>
              <p className="text-xs text-slate-500">โปรดรอสักครู่ โจทย์ใหม่กำลังถูกสร้าง</p>
            </div>
          )}

          {studyMode === 'quiz' && quizPhase === 'playing' && currentQuestion && (
            <div className="space-y-6">
              <div className="flex items-center justify-between text-xs text-slate-500 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-800">
                    ข้อที่ {currentIdx + 1} / {questions.length}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {currentSubjectMeta.title} ระดับ {currentQuestion.grade}
                  </span>
                  {combo >= 2 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-bold text-amber-600">คอมโบ {combo}x</span>
                    </>
                  )}
                </div>
                <span className="font-mono-num font-semibold text-emerald-700">
                  ตอบถูก {correctCount} ข้อ
                </span>
              </div>

              <h3 className="text-lg lg:text-xl font-bold text-slate-900 leading-relaxed">
                {currentQuestion.prompt}
              </h3>

              <div className="grid grid-cols-1 gap-3">
                {currentQuestion.choices.map((choice, idx) => {
                  const answered = pickedChoice !== null;
                  const isCorrect = idx === currentQuestion.correctIndex;
                  const isSelected = idx === pickedChoice;

                  let style =
                    'bg-white border-slate-200 text-slate-800 hover:border-blue-500 hover:bg-blue-50/40';
                  if (answered) {
                    if (isCorrect) {
                      style = 'bg-emerald-50 border-emerald-500 text-emerald-900 font-semibold';
                    } else if (isSelected) {
                      style = 'bg-rose-50 border-rose-500 text-rose-900';
                    } else {
                      style = 'bg-slate-50 border-slate-200 text-slate-400';
                    }
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={answered}
                      onClick={() => handlePickAnswer(idx)}
                      className={`w-full text-left p-4 rounded-xl border text-sm transition-colors flex items-center justify-between gap-3 cursor-pointer ${style}`}
                    >
                      <span>
                        <strong className="font-mono-num mr-2">{idx + 1}.</strong>
                        {choice}
                      </span>
                      {answered && isCorrect && (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      )}
                      {answered && isSelected && !isCorrect && (
                        <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {pickedChoice !== null && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-sm font-bold ${
                        pickedChoice === currentQuestion.correctIndex
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {pickedChoice === currentQuestion.correctIndex
                        ? 'ถูกต้อง เก่งมาก!'
                        : 'ยังไม่ถูก มาดูคำอธิบายกัน'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">{currentQuestion.explanation}</p>
                  <button
                    type="button"
                    onClick={handleNextQuestion}
                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    {currentIdx + 1 < questions.length ? 'ข้อถัดไป' : 'สรุปผลและรับรางวัล'}
                  </button>
                </div>
              )}
            </div>
          )}

          {studyMode === 'quiz' && quizPhase === 'summary' && earnedSummary && (
            <div className="py-6 text-center space-y-5">
              <Award className="w-12 h-12 text-amber-500 mx-auto" />
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  สรุปผลภารกิจ {currentSubjectMeta.title} ระดับ {selectedGrade}
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  ตอบถูก {correctCount} จาก {questions.length} ข้อ
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 max-w-md mx-auto">
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-[11px] text-amber-800">Star Coins</div>
                  <div className="font-mono-num text-xl sm:text-2xl font-bold text-amber-600 mt-1">
                    +{earnedSummary.coins}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200">
                  <div className="text-[11px] text-blue-800">EXP</div>
                  <div className="font-mono-num text-xl sm:text-2xl font-bold text-blue-600 mt-1">
                    +{earnedSummary.xp}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200">
                  <div className="text-[11px] text-purple-800 flex items-center justify-center gap-1">
                    <Star className="w-3 h-3 fill-purple-600 text-purple-600" /> ชื่อเสียง
                  </div>
                  <div className="font-mono-num text-xl sm:text-2xl font-bold text-purple-600 mt-1">
                    +{earnedSummary.reputation}
                  </div>
                </div>
              </div>

              {earnedSummary.leveledUp && (
                <div className="max-w-md mx-auto p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm">
                  <p className="font-bold">เลื่อนระดับความเชี่ยวชาญสำเร็จ!</p>
                  <p className="text-xs mt-1">ปลดล็อคโจทย์ระดับถัดไปแล้ว</p>
                  {earnedSummary.newlyUnlockedNames.length > 0 && (
                    <p className="text-xs font-bold text-amber-700 mt-2">
                      ปลดล็อคชิ้นส่วนพิเศษ: {earnedSummary.newlyUnlockedNames.join(', ')}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setQuizPhase('setup')}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold rounded-lg cursor-pointer"
                >
                  ทำโจทย์รอบใหม่ (ไม่ซ้ำเดิม)
                </button>
                <button
                  type="button"
                  onClick={onGoToGarage}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  ไปการาจแต่งรถทันที
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
