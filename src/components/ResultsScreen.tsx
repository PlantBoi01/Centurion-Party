import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Home,
  RotateCcw,
  Trash2,
  Trophy,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { getWeaponSpec } from '../data/arenaConfig';
import { GAMES_CATALOG } from '../data/gamesCatalog';
import {
  Contestant,
  CustomTeam,
  GameDefinition,
  RoundResultEntry,
  SessionStats,
  TeamMode,
} from '../types/game';
import { getTeamMeta } from '../utils/players';
import { ShapeBadge } from './ShapeBadge';

interface ResultsScreenProps {
  isTournamentFinal: boolean;
  roundNumber: number;
  totalRounds: number;
  game: GameDefinition;
  teamMode?: TeamMode;
  customTeams?: CustomTeam[];
  contestants: Contestant[];
  roundResults: RoundResultEntry[];
  sessionStats: SessionStats;
  onResetSessionStats: () => void;
  onNextRound: () => void;
  onPlayAgain: () => void;
  onBackToLobby: () => void;
}

type StatsTab = 'both' | 'round' | 'overall';

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  isTournamentFinal,
  roundNumber,
  totalRounds,
  game,
  teamMode = 'ffa',
  customTeams = [],
  contestants,
  roundResults,
  sessionStats,
  onResetSessionStats,
  onNextRound,
  onPlayAgain,
  onBackToLobby,
}) => {
  const [view, setView] = useState<'prompt' | 'stats'>('prompt');
  const [statsTab, setStatsTab] = useState<StatsTab>('both');
  const [showAllRoundPlayers, setShowAllRoundPlayers] = useState(false);

  const resultMap = new Map(roundResults.map((r) => [r.contestantId, r]));
  const orderedRoundResults = [...roundResults].sort((a, b) => a.rank - b.rank);
  const orderedRoundContestants = orderedRoundResults
    .map((r) => contestants.find((c) => c.id === r.contestantId))
    .filter((c): c is Contestant => Boolean(c));

  const winnerContestant =
    orderedRoundContestants[0] ??
    [...contestants].sort((a, b) => b.totalScore - a.totalScore)[0];
  const winnerResult = winnerContestant ? resultMap.get(winnerContestant.id) : undefined;

  const humans = orderedRoundContestants.filter((c) => c.isHuman);
  const topHuman = humans[0];
  const topHumanResult = topHuman ? resultMap.get(topHuman.id) : undefined;

  const showTeams =
    teamMode !== 'ffa' &&
    contestants.length > 1 &&
    (isTournamentFinal || Boolean(game.supportsTeams));

  const teamStandings = showTeams
    ? Array.from(new Set(contestants.map((c) => (c.teamId >= 1000 ? 1000 : c.teamId))))
        .map((tid) => {
          const members = contestants.filter((c) =>
            tid >= 1000 ? c.teamId >= 1000 : c.teamId === tid
          );
          const scoreSum = members.reduce(
            (acc, m) =>
              acc + (isTournamentFinal ? m.totalScore : resultMap.get(m.id)?.pointsAwarded ?? 0),
            0
          );
          const roundKills = members.reduce(
            (acc, m) => acc + (resultMap.get(m.id)?.kills ?? 0),
            0
          );
          const survivors = members.filter((m) => resultMap.get(m.id)?.survived).length;
          const avgScore = Math.round(scoreSum / Math.max(1, members.length));
          const meta = getTeamMeta(tid, customTeams);
          return {
            tid,
            name: tid >= 1000 ? 'Solo Players' : meta.name,
            color: meta.color,
            score: scoreSum,
            avgScore,
            survivors,
            kills: roundKills,
            count: members.length,
          };
        })
        .sort((a, b) => b.avgScore - a.avgScore || b.score - a.score)
    : [];

  const winningTeam = showTeams ? teamStandings[0] : undefined;
  const isMidCup = !isTournamentFinal && roundNumber < totalRounds;

  // Round-specific telemetry
  const survivorCount = roundResults.filter((r) => r.survived).length;
  const survivalPct =
    roundResults.length > 0 ? Math.round((survivorCount / roundResults.length) * 100) : 0;
  const totalRoundKills = roundResults.reduce((acc, r) => acc + (r.kills ?? 0), 0);
  const topKillerResult = [...roundResults].sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0))[0];
  const topKillerContestant = topKillerResult
    ? contestants.find((c) => c.id === topKillerResult.contestantId)
    : undefined;

  const elimTimes = roundResults
    .map((r) => r.elimTime)
    .filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  const avgElimTime =
    elimTimes.length > 0
      ? (elimTimes.reduce((acc, t) => acc + t, 0) / elimTimes.length).toFixed(1)
      : null;

  const rawScores = roundResults
    .map((r) => r.rawScore)
    .filter((s): s is number => typeof s === 'number' && Number.isFinite(s));
  const maxRawScore = rawScores.length > 0 ? Math.max(...rawScores) : 0;
  const avgRoundPoints = Math.round(
    roundResults.reduce((acc, r) => acc + r.pointsAwarded, 0) / Math.max(1, roundResults.length)
  );

  // Overall session metrics
  const humanWinRate =
    sessionStats.matchesPlayed > 0
      ? Math.round((sessionStats.humanWins / sessionStats.matchesPlayed) * 100)
      : 0;
  const mostPlayedEntry = Object.entries(sessionStats.gamesPlayedCounts).sort(
    (a, b) => (b[1] ?? 0) - (a[1] ?? 0)
  )[0];
  const mostPlayedGame = mostPlayedEntry
    ? GAMES_CATALOG.find((g) => g.id === mostPlayedEntry[0])
    : undefined;

  const allPlayerRecords = Object.values(sessionStats.playerRecords).sort(
    (a, b) =>
      Number(b.isHuman) - Number(a.isHuman) ||
      b.wins - a.wins ||
      b.totalPoints - a.totalPoints
  );
  const humanOverallRecords = allPlayerRecords.filter((p) => p.isHuman);
  const topBotRecords = allPlayerRecords.filter((p) => !p.isHuman).slice(0, 6);
  const featuredOverallRecords = [...humanOverallRecords, ...topBotRecords];

  if (view === 'prompt') {
    const isSoloRun = contestants.length === 1;
    const headlineText = winningTeam
      ? `${winningTeam.name} Wins!`
      : isSoloRun
      ? `${game.title} Complete`
      : `${winnerContestant?.name ?? 'Player 1'} Wins!`;

    return (
      <div className="w-full h-full bg-[#F7F5F0] text-slate-900 flex items-center justify-center p-5 sm:p-8 overflow-y-auto">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm text-center">
          <div className="text-xs font-medium text-slate-500">
            {totalRounds > 1
              ? `${game.title} · Round ${roundNumber} of ${totalRounds}`
              : `${game.title} · ${game.category}`}
          </div>

          <div className="mt-5 flex justify-center">
            {winningTeam ? (
              <div
                className="w-16 h-16 rounded-2xl border-2 border-slate-900 flex items-center justify-center text-white shadow-xs"
                style={{ backgroundColor: winningTeam.color }}
              >
                <Trophy className="w-8 h-8" />
              </div>
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center">
                <ShapeBadge
                  shape={winnerContestant?.shape ?? 'circle'}
                  color={winnerContestant?.color ?? '#E11D48'}
                  size={38}
                />
              </div>
            )}
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 mt-4 text-balance">
            {headlineText}
          </h1>

          <div className="mt-2 text-sm text-slate-600 font-mono-num">
            {winningTeam ? (
              <>
                MVP: <span className="font-semibold text-slate-900">{winnerContestant?.name}</span>
                {winnerResult ? ` · ${winnerResult.statLabel}` : ''}
              </>
            ) : (
              <>
                {winnerContestant?.isHuman ? 'Human' : 'Bot'}
                {winnerResult ? ` · ${winnerResult.statLabel}` : ''}
                {winnerResult?.kills ? ` · ${winnerResult.kills} KOs` : ''}
              </>
            )}
          </div>

          {!isSoloRun && topHuman && winnerContestant && topHuman.id !== winnerContestant.id && (
            <div className="mt-3 text-xs text-slate-500 font-mono-num">
              Best Human: <span className="font-semibold text-slate-800">{topHuman.name}</span> · Rank #
              {topHumanResult?.rank ?? '-'} · {topHumanResult?.statLabel ?? '-'}
            </div>
          )}

          <div className="mt-7 pt-6 border-t border-slate-100">
            <div className="text-base font-display font-bold text-slate-900 mb-4">
              {isMidCup ? `Ready for Round ${roundNumber + 1}?` : 'Play Again?'}
            </div>

            <div className="grid grid-cols-2 gap-3">
              {isMidCup ? (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onNextRound();
                  }}
                  className="min-h-[48px] px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Next Game</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onPlayAgain();
                  }}
                  className="min-h-[48px] px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>Play Again</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setStatsTab('both');
                  setView('stats');
                }}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <BarChart3 className="w-4 h-4 shrink-0" />
                <span>Get Stats</span>
              </button>
            </div>

            <div className="mt-4 flex items-center justify-center gap-4 text-xs font-medium text-slate-500">
              {isMidCup && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onPlayAgain();
                  }}
                  className="hover:text-slate-900 py-1.5 px-2 cursor-pointer"
                >
                  Restart Cup
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onBackToLobby();
                }}
                className="hover:text-slate-900 py-1.5 px-2 inline-flex items-center gap-1 cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Change Game</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-[#F7F5F0] text-slate-900 flex flex-col overflow-hidden">
      {/* Compact Stats Header */}
      <header className="h-[56px] px-4 sm:px-6 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setView('prompt');
            }}
            className="min-h-[40px] px-2.5 -ml-2 rounded-xl hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <h1 className="font-display text-lg font-bold text-slate-900 truncate">
            Match Stats
          </h1>
        </div>

        {/* Segmented Filter: Both / Round Stats / Overall Stats */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
          {(
            [
              { id: 'both', label: 'All' },
              { id: 'round', label: 'Round' },
              { id: 'overall', label: 'Overall' },
            ] as { id: StatsTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setStatsTab(tab.id);
              }}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statsTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* Scrollable Stats Body */}
      <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-6">
        <div className="max-w-4xl mx-auto space-y-6 pb-8">
          {/* SECTION 1: ROUND-SPECIFIC STATS */}
          {(statsTab === 'both' || statsTab === 'round') && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    {game.category} · {contestants.length}{' '}
                    {contestants.length === 1 ? 'Player' : 'Players'}
                    {totalRounds > 1 ? ` · Round ${roundNumber} of ${totalRounds}` : ''}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-slate-900">
                    01. Round Stats — {game.title}
                  </h2>
                </div>
              </div>

              {/* 4 Round-Specific Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Round Winner</div>
                  <div className="font-display text-lg font-bold text-slate-900 mt-1 truncate">
                    {winningTeam ? winningTeam.name : winnerContestant?.name ?? '-'}
                  </div>
                  <div className="text-xs text-slate-600 font-mono-num mt-0.5 truncate">
                    {winnerResult?.statLabel ?? '-'}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Survival Rate</div>
                  <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
                    {survivalPct}%
                  </div>
                  <div className="text-xs text-slate-600 font-mono-num mt-0.5">
                    {survivorCount} of {roundResults.length} finished strong
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  {totalRoundKills > 0 ? (
                    <>
                      <div className="text-xs text-slate-500">Most Eliminations</div>
                      <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
                        {topKillerResult?.kills ?? 0} KOs
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 truncate">
                        {topKillerContestant?.name ?? '-'} · {totalRoundKills} total
                      </div>
                    </>
                  ) : game.usesWeapon && winnerResult?.weaponUsed ? (
                    <>
                      <div className="text-xs text-slate-500">Winning Weapon</div>
                      <div className="font-display text-lg font-bold text-slate-900 mt-1 truncate">
                        {getWeaponSpec(winnerResult.weaponUsed).name}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 truncate">
                        {winnerContestant?.name ?? '-'}
                      </div>
                    </>
                  ) : maxRawScore > 0 ? (
                    <>
                      <div className="text-xs text-slate-500">High Score</div>
                      <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
                        {maxRawScore}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 truncate">
                        Top in {game.title}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xs text-slate-500">Top Performance</div>
                      <div className="font-mono-num text-lg font-bold text-slate-900 mt-1 truncate">
                        {winnerResult?.statLabel ?? '-'}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 truncate">
                        {game.inputMode === 'bracket' ? 'Bracket Champion' : 'Best Mark'}
                      </div>
                    </>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  {avgElimTime ? (
                    <>
                      <div className="text-xs text-slate-500">Avg Elimination Time</div>
                      <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
                        {avgElimTime}s
                      </div>
                      <div className="text-xs text-slate-600 font-mono-num mt-0.5">
                        {elimTimes.length} eliminated
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xs text-slate-500">Average Round Score</div>
                      <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
                        {avgRoundPoints} pts
                      </div>
                      <div className="text-xs text-slate-600 font-mono-num mt-0.5">
                        Across {roundResults.length} players
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Team Round Stats (when playing Teams) */}
              {showTeams && teamStandings.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs font-semibold text-slate-600 mb-3">
                    Team Breakdown ({game.title})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {teamStandings.map((tm, idx) => (
                      <div
                        key={tm.tid}
                        className="rounded-xl p-3 bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                            <span
                              className="w-3 h-3 rounded-sm shrink-0"
                              style={{ backgroundColor: tm.color }}
                            />
                            <span className="truncate">{tm.name}</span>
                            {idx === 0 && (
                              <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs text-slate-500 font-mono-num mt-0.5">
                            {tm.survivors}/{tm.count} survived
                            {tm.kills > 0 ? ` · ${tm.kills} KOs` : ''}
                          </div>
                        </div>
                        <div className="text-right font-mono-num shrink-0">
                          <div className="text-sm font-bold text-slate-900">{tm.avgScore} avg</div>
                          <div className="text-[11px] text-slate-500">{tm.score} total</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Human Players Round Stats */}
              {humans.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>Player Round Breakdown ({humans.length})</span>
                    <span>Round Metric</span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {humans.map((h) => {
                      const r = resultMap.get(h.id);
                      return (
                        <div
                          key={h.id}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ShapeBadge shape={h.shape} color={h.color} size={16} />
                            <span className="font-bold text-slate-900 truncate">{h.name}</span>
                            <span className="text-xs text-slate-500 font-mono-num">
                              Rank #{r?.rank ?? '-'}
                            </span>
                            {game.usesWeapon && r?.weaponUsed && (
                              <span className="text-xs text-slate-500 hidden sm:inline">
                                · {getWeaponSpec(r.weaponUsed).name}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-4 font-mono-num text-xs sm:text-sm">
                            {typeof r?.kills === 'number' && r.kills > 0 && (
                              <span className="text-slate-600">{r.kills} KOs</span>
                            )}
                            <span className="font-semibold text-slate-900">
                              {r?.statLabel ?? '-'}
                            </span>
                            <span className="text-rose-600 font-bold">
                              +{r?.pointsAwarded ?? 0} pts
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Optional Collapsible Full Round Roster */}
              {contestants.length > humans.length && (
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setShowAllRoundPlayers((s) => !s);
                    }}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 py-1.5 cursor-pointer"
                  >
                    {showAllRoundPlayers ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        <span>Hide Full Round Roster ({orderedRoundContestants.length})</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        <span>Show All {orderedRoundContestants.length} Players This Round</span>
                      </>
                    )}
                  </button>

                  {showAllRoundPlayers && (
                    <div className="mt-2 bg-white border border-slate-200 rounded-2xl max-h-64 overflow-y-auto custom-scroll divide-y divide-slate-100">
                      {orderedRoundContestants.map((c) => {
                        const r = resultMap.get(c.id);
                        return (
                          <div
                            key={c.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="font-mono-num w-7 text-slate-500 font-bold">
                                #{r?.rank ?? '-'}
                              </span>
                              <ShapeBadge shape={c.shape} color={c.color} size={13} />
                              <span className="truncate font-medium text-slate-800">{c.name}</span>
                            </div>
                            <div className="font-mono-num text-right shrink-0 text-slate-600">
                              <span>{r?.statLabel ?? '-'}</span>
                              {typeof r?.kills === 'number' && r.kills > 0 && (
                                <span className="ml-2 text-slate-500">· {r.kills} KOs</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* SECTION 2: OVERALL SESSION STATS */}
          {(statsTab === 'both' || statsTab === 'overall') && (
            <section className="space-y-4 pt-2 border-t border-slate-200/80">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    Cumulative Session Totals
                  </div>
                  <h2 className="font-display text-2xl font-bold text-slate-900">
                    02. Overall Stats
                  </h2>
                </div>
                {sessionStats.matchesPlayed > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onResetSessionStats();
                    }}
                    className="min-h-[36px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Reset Overall Stats</span>
                  </button>
                )}
              </div>

              {/* 4 Overall Session Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Matches Played</div>
                  <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
                    {sessionStats.matchesPlayed}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {Object.keys(sessionStats.gamesPlayedCounts).length} unique games
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Human Win Rate</div>
                  <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
                    {humanWinRate}%
                  </div>
                  <div className="text-xs text-slate-600 font-mono-num mt-0.5">
                    {sessionStats.humanWins} Human · {sessionStats.botWins} Bot wins
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Survivals &amp; KOs</div>
                  <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
                    {sessionStats.totalSurvivals}
                  </div>
                  <div className="text-xs text-slate-600 font-mono-num mt-0.5">
                    {sessionStats.totalKills} total combat KOs
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Most Played</div>
                  <div className="font-display text-lg font-bold text-slate-900 mt-1 truncate">
                    {mostPlayedGame ? mostPlayedGame.title : '-'}
                  </div>
                  <div className="text-xs text-slate-600 font-mono-num mt-0.5">
                    {mostPlayedEntry ? `${mostPlayedEntry[1]} matches` : '0 matches'}
                  </div>
                </div>
              </div>

              {/* Overall Player Career Stats */}
              {featuredOverallRecords.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>Player Overall Records</span>
                    <span>Wins · Top 3 · Best · Total</span>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto custom-scroll">
                    {featuredOverallRecords.map((rec) => {
                      const winRate =
                        rec.matchesPlayed > 0
                          ? Math.round((rec.wins / rec.matchesPlayed) * 100)
                          : 0;
                      return (
                        <div
                          key={`${rec.contestantId}-${rec.isHuman ? 'h' : 'b'}`}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ShapeBadge shape={rec.shape} color={rec.color} size={15} />
                            <span className="font-bold text-slate-900 truncate">{rec.name}</span>
                            <span className="text-xs text-slate-500 font-mono-num">
                              {rec.isHuman ? 'Human' : 'Bot'} · {rec.matchesPlayed} played
                            </span>
                          </div>

                          <div className="flex items-center gap-3 sm:gap-4 font-mono-num text-xs sm:text-sm">
                            <span className="text-slate-900 font-semibold">
                              {rec.wins}W ({winRate}%)
                            </span>
                            <span className="text-slate-600">{rec.top3Count} Top-3</span>
                            <span className="text-slate-600">Best #{rec.bestRank}</span>
                            {rec.totalKills > 0 && (
                              <span className="text-slate-600 hidden sm:inline">
                                {rec.totalKills} KOs
                              </span>
                            )}
                            <span className="text-rose-600 font-bold">{rec.totalPoints} pts</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Match-by-Match History */}
              {sessionStats.roundHistory.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>Match History ({sessionStats.roundHistory.length})</span>
                    <span>Winner &amp; Highlight</span>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto custom-scroll">
                    {sessionStats.roundHistory.map((item, idx) => (
                      <div
                        key={item.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono-num text-xs text-slate-400 w-6">
                            #{sessionStats.roundHistory.length - idx}
                          </span>
                          <ShapeBadge
                            shape={item.winnerShape}
                            color={item.winningTeamColor ?? item.winnerColor}
                            size={14}
                          />
                          <div className="min-w-0">
                            <span className="font-bold text-slate-900">{item.gameTitle}</span>
                            <span className="text-slate-500 ml-2">
                              {item.totalPlayers} players · {item.survivorCount} survived
                            </span>
                          </div>
                        </div>
                        <div className="font-mono-num text-right text-xs sm:text-sm">
                          <span className="font-semibold text-slate-900">
                            {item.winningTeamName ?? item.winnerName}
                          </span>
                          <span className="text-slate-500 ml-2">· {item.topStatLabel}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Bottom Actions */}
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            {isMidCup ? (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onNextRound();
                }}
                className="min-h-[46px] px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Next Game ({roundNumber + 1}/{totalRounds})</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onPlayAgain();
                }}
                className="min-h-[46px] px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onBackToLobby();
              }}
              className="min-h-[46px] px-6 py-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 font-semibold text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Change Game</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
