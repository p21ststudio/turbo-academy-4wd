export type SubjectId =
  | 'math'
  | 'science'
  | 'english'
  | 'art'
  | 'spatial'
  | 'general'
  | 'nutrition'
  | 'health';

export type PartCategory = 'body' | 'motor' | 'gear' | 'tire' | 'roller' | 'battery';

export type PartRarity = 'Standard' | 'Pro' | 'Ultra' | 'Legendary';

export type DecalId = 'classic' | 'flame' | 'lightning' | 'checker' | 'dragon';

export type MassBalance = 'front' | 'center' | 'rear';

export interface PartUnlockCondition {
  subject: SubjectId | 'all';
  minLevel: number;
  description: string;
}

export interface CarPart {
  id: string;
  name: string;
  nameTh: string;
  category: PartCategory;
  rarity: PartRarity;
  price: number;
  description: string;
  specialtyCondition?: TrackCondition;
  specialtyLabelTh?: string;
  prosTh?: string;
  consTh?: string;
  unlockCondition?: PartUnlockCondition;
  minReputation?: number;
  visualStyle?: string;
  stats: {
    topSpeed: number;     // contribution to top speed (0-40)
    acceleration: number; // contribution to torque/accel (0-40)
    cornering: number;    // contribution to corner speed retention (0-40)
    stability: number;    // contribution to jump/course-out resistance (0-40)
    weight: number;       // grams
  };
  gearRatio?: number;     // e.g. 3.3, 3.5, 3.7, 3.9, 4.2, 5.0
  visualHex: string;
}

export interface CarSetup {
  carName: string;
  bodyId: string;
  bodyColor: string;
  motorId: string;
  gearId: string;
  tireId: string;
  rollerId: string;
  batteryId: string;
  decalId?: DecalId;
  carNumber?: string;
  massBalance?: MassBalance;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  avatarColor: string;
  coins: number;
  xp: number;
  reputation: number;
  mathLevel: number;
  scienceLevel: number;
  englishLevel: number;
  artLevel: number;
  spatialLevel: number;
  generalLevel: number;
  nutritionLevel: number;
  healthLevel: number;
  totalWins: number;
  totalRaces: number;
  ownedPartIds: string[];
  partLevels: Record<string, number>;
  equippedSetup: CarSetup;
  bossStage: number;
  streakCount: number;
  lastPlayDate: string;
  dailyMissionsDate: string;
  dailyMissionProgress: Record<string, number>;
  claimedMissionIds: string[];
}

export type TrackCondition = 'high_speed' | 'technical' | 'jump_slope' | 'balanced';

export type TrackThemeId =
  | 'stadium'
  | 'coastal'
  | 'volcano'
  | 'grand_dome'
  | 'cyber_neon'
  | 'alpine_snow'
  | 'canyon_ruins'
  | 'sky_citadel';

export type BoostZoneRating = 'optimal' | 'caution' | 'danger';

export interface TrackBoostZone {
  start: number; // 0..1 normalized progress within a lap
  end: number;   // 0..1 normalized progress within a lap
  rating: BoostZoneRating;
  labelTh: string;
}

export interface TrackConfig {
  id: string;
  name: string;
  nameTh: string;
  level: number; // 1 to 8 difficulty tier
  themeId: TrackThemeId;
  condition: TrackCondition;
  conditionLabel: string;
  description: string;
  lapLengthMeters: number;
  totalLaps: number;
  cornerSeverity: number; // 0.1 - 1.0
  slopeSeverity: number;  // 0.1 - 1.0
  controlDifficulty: number; // 0.1 - 1.0 (scales control sensitivity & boost timing punishment)
  boostZones: TrackBoostZone[];
  idealGearHint: string;
  themeColor: string;
  railColor: string;
  waypoints: Array<[number, number, number]>;
  isCustom?: boolean;
  shareCode?: string;
}

export interface QuestionItem {
  id: string;
  subject: SubjectId;
  grade: number; // 1 to 6
  prompt: string;
  choices: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  source: 'curriculum' | 'ai';
}

export interface DailyLeaderboardEntry {
  uid: string;
  dateKey: string;
  racerName: string;
  carName: string;
  bodyColor: string;
  dailyPoints: number;
  bestLapMs: number;
  wins: number;
}

export interface WeeklyTournamentEntry {
  uid: string;
  weekKey: string;
  racerName: string;
  carName: string;
  motorName: string;
  gearName: string;
  bestLapMs: number;
  score: number;
  attempts: number;
}

export interface RaceHistoryRecord {
  id: string;
  uid: string;
  trackId: string;
  mode: 'practice' | 'multiplayer' | 'tournament' | 'boss' | 'custom';
  lapTimeMs: number;
  rank: number;
  coinsEarned: number;
  courseOut: boolean;
}

export interface ComputedCarStats {
  topSpeedScore: number;     // 0 - 100
  accelerationScore: number; // 0 - 100
  corneringScore: number;    // 0 - 100
  stabilityScore: number;    // 0 - 100
  maxKmh: number;
  gearRatio: number;
  totalWeightGrams: number;
}

export interface TrackCompatibility {
  matchScore: number;        // 0 - 100
  courseOutRiskPct: number;  // 0 - 95
  estimatedLapSec: number;
  adviceTh: string;
}

export interface RoomRacerState {
  clientId: string;
  uid: string;
  racerName: string;
  setup: CarSetup;
  partLevels?: Record<string, number>;
  laneIndex: number;
  ready: boolean;
  progress: number;    // 0 to totalLaps
  speedKmh: number;
  boostActive: boolean;
  courseOut: boolean;
  finished: boolean;
  finishTimeMs: number | null;
  rank: number | null;
}

export interface RaceRoomSummary {
  roomId: string;
  roomName: string;
  trackId: string;
  status: 'waiting' | 'countdown' | 'racing' | 'finished';
  playerCount: number;
  maxPlayers: number;
  hostName: string;
}

export interface RaceRoomState {
  roomId: string;
  roomName: string;
  trackId: string;
  status: 'waiting' | 'countdown' | 'racing' | 'finished';
  countdownSec: number;
  elapsedMs: number;
  hostClientId: string;
  racers: RoomRacerState[];
}

export interface BossRival {
  stage: number;
  id: string;
  nameTh: string;
  titleTh: string;
  trackId: string;
  rewardCoins: number;
  rewardXp: number;
  speedScale: number;
  setup: CarSetup;
  quoteTh: string;
}
