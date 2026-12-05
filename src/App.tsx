import { useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { BombPassGame } from './components/BombPassGame';
import { BracketTournamentShell } from './components/BracketTournamentShell';
import { LobbyScreen } from './components/LobbyScreen';
import { MindReaderGame } from './components/MindReaderGame';
import { RealtimeArena } from './components/RealtimeArena';
import { ResultsScreen } from './components/ResultsScreen';
import { SimonMemoryGame } from './components/SimonMemoryGame';
import { SpeedMathGame } from './components/SpeedMathGame';
import { TitleScreen } from './components/TitleScreen';
import { BrickBreakerGame } from './components/single/BrickBreakerGame';
import { EndlessRunnerGame } from './components/single/EndlessRunnerGame';
import { TargetTapGame } from './components/single/TargetTapGame';
import { GAMES_CATALOG, getGameById } from './data/gamesCatalog';
import {
  Contestant,
  GameId,
  MatchSetup,
  PlayerCustomization,
  PlayerOverallRecord,
  RoundHistoryRecord,
  RoundResultEntry,
  ScreenState,
  SessionStats,
} from './types/game';
import { buildRoster, createDefaultCustomizations, getTeamMeta } from './utils/players';

function createEmptySessionStats(): SessionStats {
  return {
    matchesPlayed: 0,
    humanWins: 0,
    botWins: 0,
    totalSurvivals: 0,
    totalKills: 0,
    gamesPlayedCounts: {},
    roundHistory: [],
    playerRecords: {},
  };
}

function buildTournamentQueue(count: number, totalPlayers: number): GameId[] {
  const eligible = GAMES_CATALOG.filter((g) => {
    if (totalPlayers < g.minPlayers || totalPlayers > g.maxPlayers) return false;
    if (g.evenOnly && totalPlayers % 2 !== 0) return false;
    return true;
  }).map((g) => g.id);

  const pool = eligible.length > 0 ? eligible : ['stickman-brawl' as GameId];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const result: GameId[] = [];
  for (let i = 0; i < count; i++) {
    result.push(pool[i % pool.length]);
  }
  return result;
}

export default function App() {
  const [screen, setScreen] = useState<ScreenState>('TITLE');
  const [muted, setMuted] = useState(false);

  const [setup, setSetup] = useState<MatchSetup>({
    humanCount: 1,
    botCount: 19,
    aiDifficulty: 'medium',
    teamMode: 'ffa',
    customTeams: [],
    mode: 'single',
    tournamentRounds: 5,
    selectedGameId: 'stickman-brawl',
    selectedMapId: 'random',
    mobileControlMode: 'pass-heats',
  });

  const [customizations, setCustomizations] = useState<PlayerCustomization[]>(
    createDefaultCustomizations
  );

  const [contestants, setContestants] = useState<Contestant[]>([]);
  const [gameQueue, setGameQueue] = useState<GameId[]>(['stickman-brawl']);
  const [roundIdx, setRoundIdx] = useState(0);
  const [lastRoundResults, setLastRoundResults] = useState<RoundResultEntry[]>([]);
  const [playNonce, setPlayNonce] = useState(0);
  const [sessionStats, setSessionStats] = useState<SessionStats>(createEmptySessionStats);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const launchMatch = (setupOverride?: MatchSetup) => {
    const activeSetup = setupOverride ?? setup;
    if (setupOverride) {
      setSetup(setupOverride);
    }
    const totalPlayers = Math.max(
      1,
      Math.min(100, activeSetup.humanCount + activeSetup.botCount)
    );
    const roster = buildRoster(
      totalPlayers,
      activeSetup.humanCount,
      customizations,
      activeSetup.customTeams
    );
    const queue =
      activeSetup.mode === 'tournament'
        ? buildTournamentQueue(activeSetup.tournamentRounds, totalPlayers)
        : [activeSetup.selectedGameId];

    setContestants(roster);
    setGameQueue(queue);
    setRoundIdx(0);
    setLastRoundResults([]);
    setPlayNonce((n) => n + 1);
    setScreen('PLAYING');
  };

  const handleRoundComplete = (results: RoundResultEntry[]) => {
    const resultMap = new Map(results.map((r) => [r.contestantId, r]));
    const updated = contestants.map((c) => {
      const r = resultMap.get(c.id);
      if (!r) return c;
      return {
        ...c,
        totalScore: c.totalScore + r.pointsAwarded,
        wins: c.wins + (r.rank === 1 ? 1 : 0),
        lastRoundPoints: r.pointsAwarded,
        lastRoundRank: r.rank,
      };
    });

    setContestants(updated);
    setLastRoundResults(results);

    // Record round-specific + overall session stats
    const activeGame = getGameById(gameQueue[roundIdx] ?? setup.selectedGameId);
    const resultOrder = [...results].sort((a, b) => a.rank - b.rank);
    const topResult = resultOrder[0];
    const topContestant = topResult
      ? updated.find((c) => c.id === topResult.contestantId) ?? updated[0]
      : updated[0];

    const hasTeams = setup.customTeams.length > 0 && updated.length > 1 && Boolean(activeGame.supportsTeams);
    let winningTeamName: string | undefined;
    let winningTeamColor: string | undefined;
    if (hasTeams) {
      const teamIds = Array.from(new Set(updated.map((c) => (c.teamId >= 1000 ? 1000 : c.teamId))));
      const teamScores = teamIds
        .map((tid) => {
          const members = updated.filter((c) => (tid >= 1000 ? c.teamId >= 1000 : c.teamId === tid));
          const sum = members.reduce((acc, m) => acc + (resultMap.get(m.id)?.pointsAwarded ?? 0), 0);
          const avg = sum / Math.max(1, members.length);
          const meta = getTeamMeta(tid, setup.customTeams);
          return {
            name: tid >= 1000 ? 'Solo Players' : meta.name,
            color: meta.color,
            avg,
            sum,
          };
        })
        .sort((a, b) => b.avg - a.avg || b.sum - a.sum);
      if (teamScores[0]) {
        winningTeamName = teamScores[0].name;
        winningTeamColor = teamScores[0].color;
      }
    }

    const survivorCount = results.filter((r) => r.survived).length;
    const roundKills = results.reduce((acc, r) => acc + (r.kills ?? 0), 0);
    const avgPoints = Math.round(
      results.reduce((acc, r) => acc + r.pointsAwarded, 0) / Math.max(1, results.length)
    );
    const humanHighlights = updated
      .filter((c) => c.isHuman)
      .map((h) => {
        const r = resultMap.get(h.id);
        return {
          contestantId: h.id,
          name: h.name,
          color: h.color,
          shape: h.shape,
          rank: r?.rank ?? updated.length,
          statLabel: r?.statLabel ?? '-',
          survived: Boolean(r?.survived),
          pointsAwarded: r?.pointsAwarded ?? 0,
          kills: r?.kills,
        };
      })
      .sort((a, b) => a.rank - b.rank);

    const historyEntry: RoundHistoryRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      roundNumber: roundIdx + 1,
      gameId: activeGame.id,
      gameTitle: activeGame.title,
      category: activeGame.category,
      timestamp: Date.now(),
      winnerName: topContestant?.name ?? 'Player 1',
      winnerColor: topContestant?.color ?? '#E11D48',
      winnerShape: topContestant?.shape ?? 'circle',
      winnerIsHuman: Boolean(topContestant?.isHuman),
      winningTeamName,
      winningTeamColor,
      totalPlayers: updated.length,
      humanCount: updated.filter((c) => c.isHuman).length,
      botCount: updated.filter((c) => !c.isHuman).length,
      survivorCount,
      totalKills: roundKills,
      avgPoints,
      topStatLabel: topResult?.statLabel ?? '-',
      humanHighlights,
    };

    setSessionStats((prev) => {
      const nextRecords: Record<number, PlayerOverallRecord> = { ...prev.playerRecords };
      for (const c of updated) {
        const r = resultMap.get(c.id);
        if (!r) continue;
        const existing = nextRecords[c.id];
        const sameRole = existing && existing.isHuman === c.isHuman;
        nextRecords[c.id] = {
          contestantId: c.id,
          name: c.name,
          color: c.color,
          shape: c.shape,
          isHuman: c.isHuman,
          matchesPlayed: (sameRole ? existing.matchesPlayed : 0) + 1,
          wins: (sameRole ? existing.wins : 0) + (r.rank === 1 ? 1 : 0),
          top3Count: (sameRole ? existing.top3Count : 0) + (r.rank <= 3 ? 1 : 0),
          survivals: (sameRole ? existing.survivals : 0) + (r.survived ? 1 : 0),
          totalPoints: (sameRole ? existing.totalPoints : 0) + r.pointsAwarded,
          totalKills: (sameRole ? existing.totalKills : 0) + (r.kills ?? 0),
          bestRank: sameRole ? Math.min(existing.bestRank, r.rank) : r.rank,
          lastStatLabel: r.statLabel,
        };
      }

      return {
        matchesPlayed: prev.matchesPlayed + 1,
        humanWins: prev.humanWins + (topContestant?.isHuman ? 1 : 0),
        botWins: prev.botWins + (topContestant && !topContestant.isHuman ? 1 : 0),
        totalSurvivals: prev.totalSurvivals + survivorCount,
        totalKills: prev.totalKills + roundKills,
        gamesPlayedCounts: {
          ...prev.gamesPlayedCounts,
          [activeGame.id]: (prev.gamesPlayedCounts[activeGame.id] ?? 0) + 1,
        },
        roundHistory: [historyEntry, ...prev.roundHistory].slice(0, 30),
        playerRecords: nextRecords,
      };
    });

    const isLastRound = roundIdx + 1 >= gameQueue.length;
    if (setup.mode === 'tournament' && isLastRound) {
      setScreen('TOURNAMENT_PODIUM');
    } else {
      setScreen('ROUND_SUMMARY');
    }
  };

  const handleNextRound = () => {
    setRoundIdx((r) => r + 1);
    setPlayNonce((n) => n + 1);
    setScreen('PLAYING');
  };

  const currentGameId = gameQueue[roundIdx] ?? setup.selectedGameId;
  const currentGame = getGameById(currentGameId);

  return (
    <main className="w-screen h-screen overflow-hidden select-none">
      {screen === 'TITLE' && (
        <TitleScreen
          muted={muted}
          onToggleMute={toggleMute}
          onStart={() => setScreen('LOBBY')}
        />
      )}

      {screen === 'LOBBY' && (
        <LobbyScreen
          setup={setup}
          customizations={customizations}
          muted={muted}
          onToggleMute={toggleMute}
          onUpdateSetup={setSetup}
          onUpdateCustomizations={setCustomizations}
          onBackToTitle={() => setScreen('TITLE')}
          onLaunch={launchMatch}
        />
      )}

      {screen === 'PLAYING' && (
        <div key={`${currentGame.id}-${roundIdx}-${playNonce}`} className="w-full h-full">
          {currentGame.id === 'endless-runner' ? (
            <EndlessRunnerGame
              game={currentGame}
              contestants={contestants}
              aiDifficulty={setup.aiDifficulty}
              muted={muted}
              onToggleMute={toggleMute}
              onComplete={handleRoundComplete}
              onExitToLobby={() => setScreen('LOBBY')}
            />
          ) : currentGame.id === 'brick-breaker' ? (
            <BrickBreakerGame
              game={currentGame}
              contestants={contestants}
              aiDifficulty={setup.aiDifficulty}
              muted={muted}
              onToggleMute={toggleMute}
              onComplete={handleRoundComplete}
              onExitToLobby={() => setScreen('LOBBY')}
            />
          ) : currentGame.id === 'target-tap' ? (
            <TargetTapGame
              game={currentGame}
              contestants={contestants}
              aiDifficulty={setup.aiDifficulty}
              muted={muted}
              onToggleMute={toggleMute}
              onComplete={handleRoundComplete}
              onExitToLobby={() => setScreen('LOBBY')}
            />
          ) : currentGame.inputMode === 'bracket' ? (
            <BracketTournamentShell
              game={currentGame}
              contestants={contestants}
              aiDifficulty={setup.aiDifficulty}
              muted={muted}
              onToggleMute={toggleMute}
              onComplete={handleRoundComplete}
              onExitToLobby={() => setScreen('LOBBY')}
            />
          ) : currentGame.id === 'bomb-pass' ? (
            <BombPassGame
              game={currentGame}
              contestants={contestants}
              muted={muted}
              onToggleMute={toggleMute}
              onComplete={handleRoundComplete}
              onExitToLobby={() => setScreen('LOBBY')}
            />
          ) : currentGame.id === 'number-majority' ? (
            <MindReaderGame
              game={currentGame}
              contestants={contestants}
              muted={muted}
              onToggleMute={toggleMute}
              onComplete={handleRoundComplete}
              onExitToLobby={() => setScreen('LOBBY')}
            />
          ) : currentGame.id === 'simon-memory' ? (
            <SimonMemoryGame
              game={currentGame}
              contestants={contestants}
              aiDifficulty={setup.aiDifficulty}
              muted={muted}
              onToggleMute={toggleMute}
              onComplete={handleRoundComplete}
              onExitToLobby={() => setScreen('LOBBY')}
            />
          ) : currentGame.id === 'speed-math' ? (
            <SpeedMathGame
              game={currentGame}
              contestants={contestants}
              aiDifficulty={setup.aiDifficulty}
              muted={muted}
              onToggleMute={toggleMute}
              onComplete={handleRoundComplete}
              onExitToLobby={() => setScreen('LOBBY')}
            />
          ) : (
            <RealtimeArena
              game={currentGame}
              mapId={setup.selectedMapId}
              mobileControlMode={setup.mobileControlMode}
              aiDifficulty={setup.aiDifficulty}
              teamMode={setup.customTeams.length > 0 ? 'teams' : 'ffa'}
              customTeams={setup.customTeams}
              contestants={contestants}
              muted={muted}
              onToggleMute={toggleMute}
              onComplete={handleRoundComplete}
              onExitToLobby={() => setScreen('LOBBY')}
            />
          )}
        </div>
      )}

      {(screen === 'ROUND_SUMMARY' || screen === 'TOURNAMENT_PODIUM') && (
        <ResultsScreen
          isTournamentFinal={screen === 'TOURNAMENT_PODIUM'}
          roundNumber={roundIdx + 1}
          totalRounds={gameQueue.length}
          game={currentGame}
          teamMode={setup.customTeams.length > 0 ? 'teams' : 'ffa'}
          customTeams={setup.customTeams}
          contestants={contestants}
          roundResults={lastRoundResults}
          sessionStats={sessionStats}
          onResetSessionStats={() => setSessionStats(createEmptySessionStats())}
          onNextRound={handleNextRound}
          onPlayAgain={() => launchMatch()}
          onBackToLobby={() => setScreen('LOBBY')}
        />
      )}
    </main>
  );
}
