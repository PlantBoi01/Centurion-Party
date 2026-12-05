import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, FastForward, LogOut, Play, Trophy, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { AiDifficulty, Contestant, GameDefinition, RoundResultEntry } from '../types/game';
import { ChessMatch } from './bracket/ChessMatch';
import { ConnectFourMatch } from './bracket/ConnectFourMatch';
import { QuickDrawMatch } from './bracket/QuickDrawMatch';
import { TicTacToeMatch } from './bracket/TicTacToeMatch';

interface BracketTournamentShellProps {
  game: GameDefinition;
  contestants: Contestant[];
  aiDifficulty?: AiDifficulty;
  muted: boolean;
  onToggleMute: () => void;
  onComplete: (results: RoundResultEntry[]) => void;
  onExitToLobby: () => void;
}

interface Pairing {
  p1: Contestant;
  p2: Contestant;
  winnerId?: number;
  detail?: string;
}

function pairRound(pool: Contestant[]): { pairings: Pairing[]; bye?: Contestant } {
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  let bye: Contestant | undefined;
  if (shuffled.length % 2 === 1) {
    bye = shuffled.pop();
  }
  const pairings: Pairing[] = [];
  for (let i = 0; i < shuffled.length; i += 2) {
    pairings.push({ p1: shuffled[i], p2: shuffled[i + 1] });
  }
  return { pairings, bye };
}

export const BracketTournamentShell: React.FC<BracketTournamentShellProps> = ({
  game,
  contestants,
  aiDifficulty = 'medium',
  muted,
  onToggleMute,
  onComplete,
  onExitToLobby,
}) => {
  const initialSetup = useMemo(() => pairRound(contestants), [contestants]);

  const [roundNum, setRoundNum] = useState(1);
  const [pairings, setPairings] = useState<Pairing[]>(initialSetup.pairings);
  const [byePlayer, setByePlayer] = useState<Contestant | undefined>(initialSetup.bye);
  const [elimDepth, setElimDepth] = useState<Map<number, number>>(() => new Map());
  const [activeMatchIdx, setActiveMatchIdx] = useState<number | null>(null);
  const [aiSpeedMultiplier, setAiSpeedMultiplier] = useState<1 | 2 | 4>(2);
  const [autoWatchBots, setAutoWatchBots] = useState(false);
  const [matchEndToast, setMatchEndToast] = useState<string | null>(null);
  const advanceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
    };
  }, []);

  const unresolvedHumanIndices = pairings
    .map((m, idx) => (!m.winnerId && (m.p1.isHuman || m.p2.isHuman) ? idx : -1))
    .filter((i) => i !== -1);

  const unresolvedBotIndices = pairings
    .map((m, idx) => (!m.winnerId && !m.p1.isHuman && !m.p2.isHuman ? idx : -1))
    .filter((i) => i !== -1);

  const resolveBotMatches = () => {
    soundEngine.playClick();
    if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
    setAutoWatchBots(false);
    setMatchEndToast(null);
    const nextElim = new Map(elimDepth);
    const updated = pairings.map((m) => {
      if (m.winnerId || m.p1.isHuman || m.p2.isHuman) return m;
      const winner = Math.random() < 0.5 ? m.p1 : m.p2;
      const loser = winner.id === m.p1.id ? m.p2 : m.p1;
      nextElim.set(loser.id, roundNum);
      return { ...m, winnerId: winner.id, detail: 'Fast-simmed AI match' };
    });
    setElimDepth(nextElim);
    setPairings(updated);
    setActiveMatchIdx(null);
  };

  const handleMatchEnd = (matchIdx: number, winnerId: number, detail: string) => {
    const m = pairings[matchIdx];
    if (!m || m.winnerId) return;
    const winner = m.p1.id === winnerId ? m.p1 : m.p2;
    const loserId = m.p1.id === winnerId ? m.p2.id : m.p1.id;

    const nextElim = new Map(elimDepth);
    nextElim.set(loserId, roundNum);
    setElimDepth(nextElim);

    const updated = pairings.map((item, idx) =>
      idx === matchIdx ? { ...item, winnerId, detail } : item
    );
    setPairings(updated);

    const isBotMatch = !m.p1.isHuman && !m.p2.isHuman;
    if (isBotMatch) {
      setMatchEndToast(`${winner.name} won! (${detail})`);
      const pauseMs = aiSpeedMultiplier === 4 ? 420 : 850;
      const nextBotIdx = updated.findIndex(
        (item, idx) => idx !== matchIdx && !item.winnerId && !item.p1.isHuman && !item.p2.isHuman
      );
      if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = window.setTimeout(() => {
        setMatchEndToast(null);
        if (autoWatchBots && nextBotIdx !== -1) {
          setActiveMatchIdx(nextBotIdx);
        } else {
          setAutoWatchBots(false);
          setActiveMatchIdx(null);
        }
      }, pauseMs);
    } else {
      setActiveMatchIdx(null);
    }
  };

  const simSingleActiveBotMatch = () => {
    if (activeMatchIdx === null) return;
    const m = pairings[activeMatchIdx];
    if (!m || m.p1.isHuman || m.p2.isHuman) return;
    soundEngine.playClick();
    const winner = Math.random() < 0.5 ? m.p1 : m.p2;
    handleMatchEnd(activeMatchIdx, winner.id, 'Fast-simmed AI match');
  };

  const allResolved = pairings.every((m) => Boolean(m.winnerId));

  const advanceBracket = () => {
    soundEngine.playClick();
    const winners = pairings
      .map((m) => (m.winnerId === m.p1.id ? m.p1 : m.p2))
      .concat(byePlayer ? [byePlayer] : []);

    if (winners.length <= 1) {
      const champ = winners[0];
      const sorted = [...contestants].sort((a, b) => {
        if (a.id === champ?.id) return -1;
        if (b.id === champ?.id) return 1;
        return (elimDepth.get(b.id) ?? 0) - (elimDepth.get(a.id) ?? 0);
      });
      const n = sorted.length;
      const results: RoundResultEntry[] = sorted.map((c, idx) => {
        const rank = idx + 1;
        const pts =
          Math.max(10, Math.round(100 - ((rank - 1) / Math.max(1, n - 1)) * 85)) +
          (rank === 1 ? 25 : 0);
        const depth = elimDepth.get(c.id);
        return {
          contestantId: c.id,
          rank,
          pointsAwarded: pts,
          survived: c.id === champ?.id,
          statLabel: c.id === champ?.id ? 'Champion' : `Out Round ${depth ?? 1}`,
        };
      });
      soundEngine.playVictory();
      onComplete(results);
      return;
    }

    const next = pairRound(winners);
    setRoundNum((r) => r + 1);
    setPairings(next.pairings);
    setByePlayer(next.bye);
    setActiveMatchIdx(null);
    setAutoWatchBots(false);
    setMatchEndToast(null);
  };

  const activeMatch = activeMatchIdx !== null ? pairings[activeMatchIdx] : null;
  const activeIsBotMatch = activeMatch ? !activeMatch.p1.isHuman && !activeMatch.p2.isHuman : false;

  return (
    <div className="w-full h-full bg-[#F7F5F0] text-slate-900 flex flex-col overflow-hidden">
      {/* Compact Header */}
      <header className="h-[52px] px-4 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
          <span className="font-display font-bold text-base truncate">
            {game.title} · Round {roundNum}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              soundEngine.playClick();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={() => {
              soundEngine.playClick();
              onExitToLobby();
            }}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Exit
          </button>
        </div>
      </header>

      {/* Main View: Either Live Match or Bracket Board */}
      <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-6">
        {activeMatch ? (
          <div className="max-w-lg mx-auto">
            {activeIsBotMatch && (
              <div className="mb-3 bg-white border border-slate-200 rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Eye className="w-3.5 h-3.5 text-sky-600" />
                  <span>Live AI Match</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center bg-slate-100 rounded-lg p-0.5">
                    {([1, 2, 4] as const).map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setAiSpeedMultiplier(spd);
                        }}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                          aiSpeedMultiplier === spd
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>

                  {unresolvedBotIndices.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setAutoWatchBots((v) => !v);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        autoWatchBots
                          ? 'bg-sky-600 border-sky-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      Auto-Next
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={simSingleActiveBotMatch}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
                  >
                    Skip
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
                      setAutoWatchBots(false);
                      setMatchEndToast(null);
                      setActiveMatchIdx(null);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    Bracket
                  </button>
                </div>
              </div>
            )}

            <div className="text-center mb-4">
              <div className="text-xs font-semibold text-slate-500">
                Match #{(activeMatchIdx ?? 0) + 1} · {activeMatch.p1.name} vs {activeMatch.p2.name}
              </div>
              {matchEndToast && (
                <div className="mt-2 inline-block px-4 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-sm">
                  {matchEndToast}
                </div>
              )}
            </div>

            <div key={`match-${roundNum}-${activeMatchIdx}`}>
              {game.id === 'chess-bracket' && (
                <ChessMatch
                  white={activeMatch.p1}
                  black={activeMatch.p2}
                  aiDifficulty={aiDifficulty}
                  aiSpeedMultiplier={activeIsBotMatch ? aiSpeedMultiplier : 1}
                  onMatchEnd={(wid, detail) =>
                    handleMatchEnd(activeMatchIdx!, wid, detail)
                  }
                />
              )}
              {game.id === 'connect-four' && (
                <ConnectFourMatch
                  p1={activeMatch.p1}
                  p2={activeMatch.p2}
                  aiDifficulty={aiDifficulty}
                  aiSpeedMultiplier={activeIsBotMatch ? aiSpeedMultiplier : 1}
                  onMatchEnd={(wid, detail) =>
                    handleMatchEnd(activeMatchIdx!, wid, detail)
                  }
                />
              )}
              {game.id === 'tic-tac-toe' && (
                <TicTacToeMatch
                  p1={activeMatch.p1}
                  p2={activeMatch.p2}
                  aiDifficulty={aiDifficulty}
                  aiSpeedMultiplier={activeIsBotMatch ? aiSpeedMultiplier : 1}
                  onMatchEnd={(wid, detail) =>
                    handleMatchEnd(activeMatchIdx!, wid, detail)
                  }
                />
              )}
              {game.id === 'quick-draw' && (
                <QuickDrawMatch
                  p1={activeMatch.p1}
                  p2={activeMatch.p2}
                  aiDifficulty={aiDifficulty}
                  aiSpeedMultiplier={activeIsBotMatch ? aiSpeedMultiplier : 1}
                  onMatchEnd={(wid, detail) =>
                    handleMatchEnd(activeMatchIdx!, wid, detail)
                  }
                />
              )}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-4">
            {/* Action Banner */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500">
                  {pairings.length * 2 + (byePlayer ? 1 : 0)} Remaining Contestants
                </div>
                <div className="font-display text-xl font-bold">
                  {unresolvedHumanIndices.length > 0
                    ? `${unresolvedHumanIndices.length} Human Match${unresolvedHumanIndices.length > 1 ? 'es' : ''} Ready`
                    : unresolvedBotIndices.length > 0
                    ? `${unresolvedBotIndices.length} AI Match${unresolvedBotIndices.length > 1 ? 'es' : ''} Ready`
                    : 'Round Complete!'}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {unresolvedHumanIndices.length > 0 && (
                  <button
                    onClick={() => {
                      soundEngine.playClick();
                      setAutoWatchBots(false);
                      setActiveMatchIdx(unresolvedHumanIndices[0]);
                    }}
                    className="min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Play Next Match
                  </button>
                )}

                {unresolvedBotIndices.length > 0 && (
                  <>
                    <button
                      onClick={() => {
                        soundEngine.playClick();
                        setAutoWatchBots(true);
                        setActiveMatchIdx(unresolvedBotIndices[0]);
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      Watch Bot Matches
                    </button>
                    <button
                      onClick={resolveBotMatches}
                      className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FastForward className="w-4 h-4" />
                      Fast-Sim ({unresolvedBotIndices.length})
                    </button>
                  </>
                )}

                {allResolved && (
                  <button
                    onClick={advanceBracket}
                    className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
                  >
                    {pairings.length + (byePlayer ? 1 : 0) <= 1
                      ? 'Crown Champion'
                      : 'Advance to Next Round'}
                  </button>
                )}
              </div>
            </div>

            {byePlayer && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs font-semibold text-amber-900">
                Bracket Bye: {byePlayer.name} advances automatically to the next round.
              </div>
            )}

            {/* Pairings Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {pairings.map((m, idx) => {
                const hasHuman = m.p1.isHuman || m.p2.isHuman;
                const resolved = Boolean(m.winnerId);
                return (
                  <div
                    key={`${m.p1.id}-${m.p2.id}`}
                    className={`rounded-2xl p-3.5 border ${
                      hasHuman && !resolved
                        ? 'bg-white border-rose-500 ring-1 ring-rose-500/20'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                      <span>Match #{idx + 1}</span>
                      <span>
                        {resolved
                          ? m.detail
                          : hasHuman
                          ? 'Human Match'
                          : 'AI Match'}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {[m.p1, m.p2].map((player) => {
                        const isWinner = m.winnerId === player.id;
                        return (
                          <div
                            key={player.id}
                            className={`px-3 py-2 rounded-xl flex items-center justify-between text-sm ${
                              isWinner
                                ? 'bg-emerald-50 border border-emerald-200 font-bold text-emerald-950'
                                : 'bg-slate-50 text-slate-800'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: player.color }}
                              />
                              <span className={`truncate ${player.isHuman ? 'font-bold' : ''}`}>
                                {player.name}
                              </span>
                            </div>
                            {isWinner && <span className="text-xs text-emerald-700">Won</span>}
                          </div>
                        );
                      })}
                    </div>

                    {!resolved && (
                      <button
                        onClick={() => {
                          soundEngine.playClick();
                          setAutoWatchBots(false);
                          setActiveMatchIdx(idx);
                        }}
                        className={`mt-3 w-full min-h-[42px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          hasHuman
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                        }`}
                      >
                        {hasHuman ? (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" />
                            Play Match
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            Watch Bot Match
                          </>
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
