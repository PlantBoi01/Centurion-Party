import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Eye, LogOut, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { Contestant, GameDefinition, RoundResultEntry } from '../types/game';

interface MindReaderGameProps {
  game: GameDefinition;
  contestants: Contestant[];
  muted: boolean;
  onToggleMute: () => void;
  onComplete: (results: RoundResultEntry[]) => void;
  onExitToLobby: () => void;
}

interface PromptSpec {
  id: string;
  title: string;
  description: string;
  type: 'range' | 'choice';
  min?: number;
  max?: number;
  choices?: string[];
}

const PROMPTS: PromptSpec[] = [
  {
    id: 'two-thirds',
    title: 'Two-Thirds of the Average',
    description: 'Pick a number from 1 to 100. Whoever lands closest to 2/3 of the group average wins the round.',
    type: 'range',
    min: 1,
    max: 100,
  },
  {
    id: 'lowest-unique',
    title: 'Lowest Unique Number',
    description: 'Pick a number from 1 to 15. The lowest number picked by the fewest people wins!',
    type: 'range',
    min: 1,
    max: 15,
  },
  {
    id: 'crowd-split',
    title: 'Majority vs Twist',
    description: 'Choose Card A, B, or C. The most popular option wins—unless it gets over 55% of votes, in which case the rarest wins!',
    type: 'choice',
    choices: ['Card A', 'Card B', 'Card C'],
  },
];

export const MindReaderGame: React.FC<MindReaderGameProps> = ({
  game,
  contestants,
  muted,
  onToggleMute,
  onComplete,
  onExitToLobby,
}) => {
  const humans = useMemo(() => contestants.filter((c) => c.isHuman), [contestants]);
  const [roundIdx, setRoundIdx] = useState(0);
  const [humanCursor, setHumanCursor] = useState(0);
  const [curtainOpen, setCurtainOpen] = useState(humans.length <= 1);
  const [picks, setPicks] = useState<Map<number, number | string>>(new Map());
  const [sliderVal, setSliderVal] = useState<number>(33);
  const [choiceVal, setChoiceVal] = useState<string>('Card A');
  const [phase, setPhase] = useState<'INPUT' | 'REVEAL'>('INPUT');
  const [scores, setScores] = useState<Map<number, number>>(() => {
    const m = new Map<number, number>();
    contestants.forEach((c) => m.set(c.id, 0));
    return m;
  });
  const [roundOutcomeText, setRoundOutcomeText] = useState('');
  const [roundWinners, setRoundWinners] = useState<Set<number>>(new Set());

  const prompt = PROMPTS[roundIdx];
  const currentHuman = humans[humanCursor];

  const generateBotPick = (p: PromptSpec): number | string => {
    if (p.id === 'two-thirds') {
      // Mix of naive (~50), level-1 (~33), level-2 (~22), chaos
      const r = Math.random();
      if (r < 0.25) return Math.floor(38 + Math.random() * 26);
      if (r < 0.65) return Math.floor(20 + Math.random() * 18);
      if (r < 0.9) return Math.floor(10 + Math.random() * 14);
      return Math.floor(1 + Math.random() * 99);
    }
    if (p.id === 'lowest-unique') {
      return Math.min(15, Math.max(1, Math.floor(1 + Math.pow(Math.random(), 1.5) * 14)));
    }
    const opts = p.choices ?? ['Card A', 'Card B', 'Card C'];
    return opts[Math.floor(Math.random() * opts.length)];
  };

  const evaluateRound = (allPicks: Map<number, number | string>) => {
    // If 1 player solo, inject 9 shadow oracle picks so the math puzzle works
    const evalEntries: { id: number; val: number | string }[] = Array.from(allPicks.entries()).map(
      ([id, val]) => ({ id, val })
    );
    if (contestants.length === 1) {
      for (let k = 1; k <= 9; k++) {
        evalEntries.push({ id: -k, val: generateBotPick(prompt) });
      }
    }

    const winners = new Set<number>();
    const updatedScores = new Map(scores);

    if (prompt.id === 'two-thirds') {
      const nums = evalEntries.map((e) => Number(e.val));
      const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
      const target = avg * (2 / 3);
      const sorted = [...evalEntries].sort(
        (a, b) => Math.abs(Number(a.val) - target) - Math.abs(Number(b.val) - target)
      );
      const topCut = Math.max(1, Math.ceil(sorted.length * 0.25));
      sorted.slice(0, topCut).forEach((e, idx) => {
        if (e.id > 0) {
          winners.add(e.id);
          updatedScores.set(e.id, (updatedScores.get(e.id) ?? 0) + (45 - idx * 2));
        }
      });
      setRoundOutcomeText(
        `Group Average: ${avg.toFixed(1)} · Target (2/3): ${target.toFixed(1)}`
      );
    } else if (prompt.id === 'lowest-unique') {
      const counts = new Map<number, number>();
      evalEntries.forEach((e) => {
        const v = Number(e.val);
        counts.set(v, (counts.get(v) ?? 0) + 1);
      });
      const sortedVals = Array.from(counts.entries()).sort((a, b) => {
        if (a[1] !== b[1]) return a[1] - b[1]; // fewest picks first
        return a[0] - b[0]; // lowest number tie-breaker
      });
      const winningVal = sortedVals[0][0];
      evalEntries.forEach((e) => {
        if (Number(e.val) === winningVal && e.id > 0) {
          winners.add(e.id);
          updatedScores.set(e.id, (updatedScores.get(e.id) ?? 0) + 50);
        }
      });
      setRoundOutcomeText(
        `Winning Number: ${winningVal} (chosen by ${sortedVals[0][1]} player${sortedVals[0][1] > 1 ? 's' : ''})`
      );
    } else {
      const counts = new Map<string, number>();
      (prompt.choices ?? []).forEach((c) => counts.set(c, 0));
      evalEntries.forEach((e) => {
        const key = String(e.val);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      });
      const sortedOpts = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
      const topCount = sortedOpts[0][1];
      const topRatio = topCount / evalEntries.length;
      const winOpt =
        topRatio > 0.55 ? sortedOpts[sortedOpts.length - 1][0] : sortedOpts[0][0];

      evalEntries.forEach((e) => {
        if (String(e.val) === winOpt && e.id > 0) {
          winners.add(e.id);
          updatedScores.set(e.id, (updatedScores.get(e.id) ?? 0) + 45);
        }
      });
      setRoundOutcomeText(
        `${topRatio > 0.55 ? 'Majority exceeded 55% — Rarest wins: ' : 'Majority Wins: '}${winOpt}`
      );
    }

    setScores(updatedScores);
    setRoundWinners(winners);
    setPhase('REVEAL');
    soundEngine.playCollect();
  };

  // Auto-run if 0 humans (pure bot spectate)
  React.useEffect(() => {
    if (humans.length === 0 && phase === 'INPUT') {
      const botPicks = new Map<number, number | string>();
      contestants.forEach((c) => botPicks.set(c.id, generateBotPick(prompt)));
      setPicks(botPicks);
      evaluateRound(botPicks);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundIdx, humans.length, phase]);

  const submitHumanPick = () => {
    if (!currentHuman) return;
    soundEngine.playClick();
    const val = prompt.type === 'range' ? sliderVal : choiceVal;
    const nextPicks = new Map(picks);
    nextPicks.set(currentHuman.id, val);

    if (humanCursor + 1 < humans.length) {
      setPicks(nextPicks);
      setHumanCursor(humanCursor + 1);
      setCurtainOpen(false);
      setSliderVal(prompt.min === 1 && prompt.max === 100 ? 33 : 4);
    } else {
      // Fill all bots
      contestants.forEach((c) => {
        if (!c.isHuman) {
          nextPicks.set(c.id, generateBotPick(prompt));
        }
      });
      setPicks(nextPicks);
      evaluateRound(nextPicks);
    }
  };

  const handleNextRound = () => {
    soundEngine.playClick();
    if (roundIdx + 1 < PROMPTS.length) {
      const nextIdx = roundIdx + 1;
      setRoundIdx(nextIdx);
      setHumanCursor(0);
      setCurtainOpen(humans.length <= 1);
      setPicks(new Map());
      setSliderVal(PROMPTS[nextIdx].max === 100 ? 33 : 4);
      setChoiceVal('Card A');
      setPhase('INPUT');
    } else {
      const sorted = [...contestants].sort(
        (a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0)
      );
      const n = sorted.length;
      const results: RoundResultEntry[] = sorted.map((c, idx) => {
        const sc = scores.get(c.id) ?? 0;
        const pts = n === 1 ? Math.max(30, sc) : Math.max(15, Math.round(100 - (idx / Math.max(1, n - 1)) * 80) + Math.round(sc * 0.2));
        return {
          contestantId: c.id,
          rank: idx + 1,
          pointsAwarded: pts,
          survived: idx === 0 || sc > 0,
          statLabel: `${sc} Mind pts`,
        };
      });
      soundEngine.playVictory();
      onComplete(results);
    }
  };

  return (
    <div className="w-full h-full bg-[#F7F5F0] text-slate-900 flex flex-col justify-between p-5 sm:p-8 overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 max-w-4xl mx-auto w-full">
        <div>
          <div className="text-xs font-medium text-slate-500">
            {game.title} · Round {roundIdx + 1} of {PROMPTS.length} · {contestants.length} Players
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold mt-0.5">{prompt.title}</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              soundEngine.playClick();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={() => {
              soundEngine.playClick();
              onExitToLobby();
            }}
            aria-label="Back to lobby"
            className="px-3.5 h-10 rounded-xl bg-white border border-slate-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Lobby
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="my-auto py-6 max-w-2xl mx-auto w-full">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <p className="text-slate-600 text-sm sm:text-base leading-relaxed">
            {prompt.description}
          </p>

          {phase === 'INPUT' && currentHuman && (
            <div className="mt-6 pt-6 border-t border-slate-100">
              {!curtainOpen ? (
                <div className="text-center py-6">
                  <div className="text-xs text-slate-500 mb-1">Pass Device To</div>
                  <div className="font-display text-2xl font-bold flex items-center justify-center gap-2">
                    <span
                      className="w-3.5 h-3.5 rounded-sm"
                      style={{ backgroundColor: currentHuman.color }}
                    />
                    {currentHuman.name}
                  </div>
                  <button
                    onClick={() => {
                      soundEngine.playClick();
                      setCurtainOpen(true);
                    }}
                    className="mt-5 px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    Ready to Pick Secretly
                  </button>
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-sm font-semibold flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-sm"
                        style={{ backgroundColor: currentHuman.color }}
                      />
                      {currentHuman.name}'s Pick
                    </span>
                    {prompt.type === 'range' && (
                      <span className="font-mono-num text-2xl font-bold text-teal-700">
                        {sliderVal}
                      </span>
                    )}
                  </div>

                  {prompt.type === 'range' ? (
                    <div>
                      <input
                        type="range"
                        min={prompt.min}
                        max={prompt.max}
                        value={sliderVal}
                        onChange={(e) => setSliderVal(Number(e.target.value))}
                        className="w-full accent-teal-600 h-2.5 cursor-pointer"
                      />
                      <div className="flex justify-between text-xs text-slate-400 font-mono-num mt-1">
                        <span>{prompt.min}</span>
                        <span>{prompt.max}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-3">
                      {(prompt.choices ?? []).map((opt) => (
                        <button
                          key={opt}
                          onClick={() => {
                            soundEngine.playClick();
                            setChoiceVal(opt);
                          }}
                          className={`py-4 px-3 rounded-xl border font-semibold text-sm transition-colors cursor-pointer ${
                            choiceVal === opt
                              ? 'bg-teal-600 border-teal-600 text-white'
                              : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    onClick={submitHumanPick}
                    className="mt-6 w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    Lock In Pick
                  </button>
                </div>
              )}
            </div>
          )}

          {phase === 'REVEAL' && (
            <div className="mt-6 pt-6 border-t border-slate-100">
              <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-3 text-teal-900 font-semibold text-sm">
                {roundOutcomeText}
              </div>

              <div className="mt-4 max-h-60 overflow-y-auto custom-scroll divide-y divide-slate-100">
                {contestants.slice(0, 30).map((c) => {
                  const isWin = roundWinners.has(c.id);
                  return (
                    <div key={c.id} className="py-2 flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className={c.isHuman ? 'font-bold text-slate-900' : 'text-slate-700'}>
                          {c.name}
                        </span>
                        {isWin && <span className="text-xs font-semibold text-emerald-700">Winner</span>}
                      </div>
                      <div className="font-mono-num text-slate-600">
                        Pick: <span className="font-bold text-slate-900">{String(picks.get(c.id) ?? '-')}</span>
                      </div>
                    </div>
                  );
                })}
                {contestants.length > 30 && (
                  <div className="py-2 text-xs text-slate-500 text-center">
                    Showing first 30 of {contestants.length} contestants
                  </div>
                )}
              </div>

              <button
                onClick={handleNextRound}
                className="mt-6 w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {roundIdx + 1 < PROMPTS.length ? 'Next Mind Round' : 'Finish Game'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="text-center text-xs text-slate-500">
        {contestants.length === 1
          ? 'Solo Logic Challenge · Competing against 9 simulated Oracle picks'
          : `${humans.length} Human · ${contestants.length - humans.length} Bots`}
      </div>
    </div>
  );
};
