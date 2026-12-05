export type GameId =
  | 'stickman-brawl'
  | 'snake-arena'
  | 'endless-runner'
  | 'brick-breaker'
  | 'target-tap'
  | 'chess-bracket'
  | 'connect-four'
  | 'tic-tac-toe'
  | 'quick-draw'
  | 'simon-memory'
  | 'speed-math'
  | 'tile-drop'
  | 'laser-sweeper'
  | 'red-light'
  | 'bumper-ring'
  | 'meteor-shower'
  | 'crown-keepers'
  | 'color-dash'
  | 'tug-of-chaos'
  | 'bomb-pass'
  | 'number-majority';

export type GameCategory = 'Single' | 'Board' | 'Brawl' | 'Survival' | 'Reflex' | 'Mind';

export type GameInputMode = 'realtime' | 'turnbased' | 'bracket' | 'single';

export type MobileControlMode = 'pass-heats' | 'split-touch';

export type AiDifficulty = 'easy' | 'medium' | 'hard' | 'insane';

export type TeamMode = 'ffa' | 'teams';

export interface CustomTeam {
  id: number;
  name: string;
  color: string;
  leaderId: number;
  memberIds: number[];
}

export type ScreenState =
  | 'TITLE'
  | 'LOBBY'
  | 'PLAYING'
  | 'ROUND_SUMMARY'
  | 'TOURNAMENT_PODIUM';

export type PlayerShape = 'circle' | 'square' | 'triangle' | 'diamond' | 'hexagon' | 'star';

export type WeaponId =
  | 'random'
  | 'sword'
  | 'hammer'
  | 'spear'
  | 'bow'
  | 'boomerang'
  | 'blaster';

export type ArenaMapId =
  | 'random'
  | 'colosseum'
  | 'lava-bridges'
  | 'ice-rink'
  | 'pinball'
  | 'twin-towers'
  | 'spike-pit';

export type PaintMode = 'solid' | 'painted';

export interface PlayerCustomization {
  name: string;
  color: string;
  shape: PlayerShape;
  paintMode: PaintMode;
  paintDataUrl?: string;
  weapon: WeaponId;
}

export interface Contestant {
  id: number; // 1..100
  name: string;
  isHuman: boolean;
  teamId: number; // 0..N for teams, or >= 1000 for solo unaffiliated
  color: string;
  accentColor: string;
  paintMode: PaintMode;
  paintDataUrl?: string;
  weapon: WeaponId;
  shape: PlayerShape;
  totalScore: number;
  wins: number;
  lastRoundPoints: number;
  lastRoundRank: number;
}

export interface GameDefinition {
  id: GameId;
  title: string;
  category: GameCategory;
  inputMode: GameInputMode;
  tagline: string;
  rules: string;
  controlsHint: string;
  estimatedSeconds: number;
  accentHex: string;
  surfaceHex: string;
  minPlayers: number;
  maxPlayers: number;
  evenOnly?: boolean;
  usesArenaMap?: boolean;
  usesWeapon?: boolean;
  supportsTeams?: boolean;
}

export interface RoundResultEntry {
  contestantId: number;
  rank: number;
  pointsAwarded: number;
  survived: boolean;
  statLabel: string;
  rawScore?: number;
  elimTime?: number;
  kills?: number;
  weaponUsed?: WeaponId;
}

export interface RoundHumanHighlight {
  contestantId: number;
  name: string;
  color: string;
  shape: PlayerShape;
  rank: number;
  statLabel: string;
  survived: boolean;
  pointsAwarded: number;
  kills?: number;
}

export interface RoundHistoryRecord {
  id: string;
  roundNumber: number;
  gameId: GameId;
  gameTitle: string;
  category: GameCategory;
  timestamp: number;
  winnerName: string;
  winnerColor: string;
  winnerShape: PlayerShape;
  winnerIsHuman: boolean;
  winningTeamName?: string;
  winningTeamColor?: string;
  totalPlayers: number;
  humanCount: number;
  botCount: number;
  survivorCount: number;
  totalKills: number;
  avgPoints: number;
  topStatLabel: string;
  humanHighlights: RoundHumanHighlight[];
}

export interface PlayerOverallRecord {
  contestantId: number;
  name: string;
  color: string;
  shape: PlayerShape;
  isHuman: boolean;
  matchesPlayed: number;
  wins: number;
  top3Count: number;
  survivals: number;
  totalPoints: number;
  totalKills: number;
  bestRank: number;
  lastStatLabel: string;
}

export interface SessionStats {
  matchesPlayed: number;
  humanWins: number;
  botWins: number;
  totalSurvivals: number;
  totalKills: number;
  gamesPlayedCounts: Partial<Record<GameId, number>>;
  roundHistory: RoundHistoryRecord[];
  playerRecords: Record<number, PlayerOverallRecord>;
}

export interface MatchSetup {
  humanCount: number; // 0 to 100
  botCount: number; // 0 to 100 - humanCount
  aiDifficulty: AiDifficulty;
  teamMode: TeamMode;
  customTeams: CustomTeam[];
  mode: 'single' | 'tournament';
  tournamentRounds: number;
  selectedGameId: GameId;
  selectedMapId: ArenaMapId;
  mobileControlMode: MobileControlMode;
}
