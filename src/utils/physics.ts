import { PARTS_CATALOG, getPartById } from '../data/partsCatalog';
import {
  CarPart,
  CarSetup,
  ComputedCarStats,
  MassBalance,
  PartCategory,
  TrackCompatibility,
  TrackConfig,
  UserProfile,
} from '../types/game';

export function getPartLevel(partId: string, partLevels?: Record<string, number>): number {
  const raw = partLevels?.[partId];
  return Math.max(1, Math.min(5, Math.floor(Number(raw) || 1)));
}

export function getPartUpgradeCost(part: CarPart, currentLevel: number): number {
  const base = Math.max(120, Math.round(part.price * 0.45));
  return Math.round(base * currentLevel);
}

export function computeCarStats(
  setup: CarSetup,
  partLevels?: Record<string, number>
): ComputedCarStats {
  const body = getPartById(setup.bodyId);
  const motor = getPartById(setup.motorId);
  const gear = getPartById(setup.gearId);
  const tire = getPartById(setup.tireId);
  const roller = getPartById(setup.rollerId);
  const battery = getPartById(setup.batteryId);

  const parts = [body, motor, gear, tire, roller, battery];
  let rawTop = 0;
  let rawAccel = 0;
  let rawCorner = 0;
  let rawStability = 0;
  let totalWeightGrams = 0;

  for (const p of parts) {
    const lvl = getPartLevel(p.id, partLevels);
    const mult = 1 + (lvl - 1) * 0.06; // up to +24% at Lv.5
    rawTop += p.stats.topSpeed * mult;
    rawAccel += p.stats.acceleration * mult;
    rawCorner += p.stats.cornering * mult;
    rawStability += p.stats.stability * mult;
    totalWeightGrams += p.stats.weight;
  }

  // Mass Balance tuning modifier
  const balance = setup.massBalance || 'center';
  const balTop = balance === 'rear' ? 3 : 0;
  const balAccel = balance === 'rear' ? 5 : balance === 'front' ? -2 : 1;
  const balCorner = balance === 'center' ? 5 : balance === 'front' ? 2 : 0;
  const balStab = balance === 'front' ? 7 : balance === 'rear' ? -3 : 2;

  // Normalize to 0-100 scale
  const weightPenalty = Math.max(0, (totalWeightGrams - 95) * 0.15);
  const topSpeedScore = Math.min(
    100,
    Math.round((rawTop / 176) * 100 - weightPenalty * 0.4 + balTop)
  );
  const accelerationScore = Math.min(
    100,
    Math.round((rawAccel / 160) * 100 - weightPenalty * 0.6 + balAccel)
  );
  const corneringScore = Math.min(100, Math.round((rawCorner / 150) * 100 + balCorner));
  const stabilityScore = Math.min(100, Math.round((rawStability / 158) * 100 + balStab));

  // Real Mini 4WD scale speed (km/h): ~22 km/h stock up to ~74 km/h upgraded legendary
  const maxKmh = Math.round(20 + topSpeedScore * 0.52);
  const gearRatio = gear.gearRatio ?? 4.2;

  return {
    topSpeedScore: Math.max(15, topSpeedScore),
    accelerationScore: Math.max(15, accelerationScore),
    corneringScore: Math.max(15, corneringScore),
    stabilityScore: Math.max(15, stabilityScore),
    maxKmh,
    gearRatio,
    totalWeightGrams,
  };
}

export function evaluateTrackCompatibility(
  setup: CarSetup,
  track: TrackConfig,
  partLevels?: Record<string, number>
): TrackCompatibility {
  const stats = computeCarStats(setup, partLevels);
  const body = getPartById(setup.bodyId);
  const isBodyMatched = body.specialtyCondition === track.condition;

  const trackLevelFactor = Math.max(0, (track.level || 1) - 1);
  const controlDiff = track.controlDifficulty ?? 0.25;

  const speedWeight =
    track.condition === 'high_speed'
      ? 0.52
      : track.condition === 'balanced'
      ? 0.35
      : 0.25;
  const accelWeight =
    track.condition === 'jump_slope' ? 0.32 : track.condition === 'technical' ? 0.3 : 0.2;
  const cornerWeight = track.cornerSeverity * 0.38;
  const stabilityWeight = track.slopeSeverity * 0.38 + controlDiff * 0.14;

  const totalW = speedWeight + accelWeight + cornerWeight + stabilityWeight;
  const weightedScore =
    (stats.topSpeedScore * speedWeight +
      stats.accelerationScore * accelWeight +
      stats.corneringScore * cornerWeight +
      stats.stabilityScore * stabilityWeight) /
      totalW +
    (isBodyMatched ? 6 : 0) -
    trackLevelFactor * 1.4;

  const speedOverload = Math.max(
    0,
    stats.topSpeedScore * (0.42 * track.slopeSeverity + 0.34 * track.cornerSeverity + controlDiff * 0.2) -
      stats.stabilityScore * 0.7
  );
  const rawRisk =
    (speedOverload * 1.08 + trackLevelFactor * 1.6) * (isBodyMatched ? 0.82 : 1.0);
  const courseOutRiskPct = Math.min(88, Math.max(2, Math.round(rawRisk)));

  const cornerSlowdown =
    track.cornerSeverity * Math.max(0, (82 - stats.corneringScore) * (0.0042 + controlDiff * 0.0018));
  const slopeSlowdown =
    track.slopeSeverity * Math.max(0, (82 - stats.accelerationScore) * (0.0038 + controlDiff * 0.0016));
  const synergyFactor = isBodyMatched ? 1.04 : 1.0;
  const effectiveMps = Math.max(
    5.2,
    (stats.maxKmh / 3.6) * (1 - cornerSlowdown - slopeSlowdown) * synergyFactor
  );
  const estimatedLapSec = Number((track.lapLengthMeters / effectiveMps).toFixed(2));

  let adviceTh = isBodyMatched
    ? `บอดี้ "${body.nameTh}" เข้าคู่กับสนาม Lv.${track.level || 1} นี้พอดี!`
    : 'การจูนสมดุลดีเยี่ยม พร้อมลงสนาม!';
  if (courseOutRiskPct >= 35) {
    adviceTh =
      'ความเร็วสูงเกินเสถียรภาพในสนามนี้! แนะนำบอดี้สายลุยเนิน ถ่วงหน้า หรือชะลอช่วงโซนอันตราย';
  } else if ((track.level || 1) >= 5 && stats.stabilityScore < 55) {
    adviceTh = `สนาม Lv.${track.level} ควบคุมยาก! แนะนำใส่โรลเลอร์/ตุ้มถ่วง และกดเบรกในจุดสีแดง`;
  } else if (track.condition === 'high_speed' && stats.gearRatio > 4.1) {
    adviceTh = 'สนามทางตรงยาว ลองเปลี่ยนเป็นเฟือง 3.9:1 – 3.3:1 เพื่อรีดท็อปสปีด';
  } else if (track.condition === 'jump_slope' && stats.accelerationScore < 55) {
    adviceTh = 'ทางลาดชันมาก แนะนำบอดี้สายลุยเนิน มอเตอร์ทอร์คจูน หรือเฟือง 5.0:1 / 4.6:1';
  } else if (track.condition === 'technical' && stats.corneringScore < 55) {
    adviceTh = 'โค้งเยอะ แนะนำบอดี้สายเข้าโค้ง โรลเลอร์ 19 มม. และจูนสมดุลกลาง';
  }

  return {
    matchScore: Math.min(99, Math.max(20, Math.round(weightedScore))),
    courseOutRiskPct,
    estimatedLapSec,
    adviceTh,
  };
}

export function isPartSubjectUnlocked(partId: string, profile: UserProfile): boolean {
  const part = getPartById(partId);
  if (!part.unlockCondition) return true;
  const { subject, minLevel } = part.unlockCondition;
  switch (subject) {
    case 'math':
      return profile.mathLevel >= minLevel;
    case 'science':
      return profile.scienceLevel >= minLevel;
    case 'english':
      return profile.englishLevel >= minLevel;
    case 'art':
      return profile.artLevel >= minLevel;
    case 'spatial':
      return profile.spatialLevel >= minLevel;
    case 'general':
      return profile.generalLevel >= minLevel;
    case 'nutrition':
      return profile.nutritionLevel >= minLevel;
    case 'health':
      return profile.healthLevel >= minLevel;
    case 'all':
      return (
        profile.mathLevel >= minLevel &&
        profile.scienceLevel >= minLevel &&
        profile.englishLevel >= minLevel
      );
  }
}

export function isPartReputationMet(partId: string, profile: UserProfile): boolean {
  const part = getPartById(partId);
  const requiredRep = part.minReputation ?? 0;
  return (profile.reputation || 0) >= requiredRep;
}

export function isPartUnlockedForUser(partId: string, profile: UserProfile): boolean {
  return isPartSubjectUnlocked(partId, profile) && isPartReputationMet(partId, profile);
}

export function recommendAutoTuneSetup(
  currentSetup: CarSetup,
  ownedPartIds: string[],
  track: TrackConfig,
  partLevels?: Record<string, number>,
  profile?: UserProfile
): CarSetup {
  const ownedSet = new Set(ownedPartIds);
  const pickBest = (cat: PartCategory, fallback: string): string => {
    const candidates = PARTS_CATALOG.filter(
      (p) =>
        p.category === cat &&
        ownedSet.has(p.id) &&
        (!profile || isPartReputationMet(p.id, profile))
    );
    if (candidates.length === 0) return fallback;
    let bestId = candidates[0].id;
    let bestScore = -Infinity;
    for (const p of candidates) {
      const lvl = getPartLevel(p.id, partLevels);
      const mult = 1 + (lvl - 1) * 0.06;
      let score = 0;
      if (track.condition === 'high_speed') {
        score = p.stats.topSpeed * 1.65 + p.stats.acceleration * 0.55 + p.stats.stability * 0.35;
      } else if (track.condition === 'jump_slope') {
        score = p.stats.stability * 1.75 + p.stats.acceleration * 1.15 + p.stats.topSpeed * 0.35;
      } else if (track.condition === 'technical') {
        score = p.stats.cornering * 1.7 + p.stats.stability * 0.95 + p.stats.acceleration * 0.85;
      } else {
        score =
          p.stats.topSpeed +
          p.stats.acceleration +
          p.stats.cornering +
          p.stats.stability;
      }
      if (p.specialtyCondition === track.condition) {
        score *= 1.18;
      }
      score *= mult;
      if (score > bestScore) {
        bestScore = score;
        bestId = p.id;
      }
    }
    return bestId;
  };

  const massBalance: MassBalance =
    track.condition === 'jump_slope'
      ? 'front'
      : track.condition === 'high_speed'
      ? 'rear'
      : 'center';

  return {
    ...currentSetup,
    bodyId: pickBest('body', currentSetup.bodyId),
    motorId: pickBest('motor', currentSetup.motorId),
    gearId: pickBest('gear', currentSetup.gearId),
    tireId: pickBest('tire', currentSetup.tireId),
    rollerId: pickBest('roller', currentSetup.rollerId),
    batteryId: pickBest('battery', currentSetup.batteryId),
    massBalance,
  };
}
