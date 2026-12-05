import React, { useEffect, useMemo, useState } from 'react';
import { LogOut, Play, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { AiDifficulty, Contestant, GameDefinition, RoundResultEntry } from '../types/game';

interface SpeedMathGameProps {
  game: GameDefinition;
  contestants: Contestant[];
  aiDifficulty?: AiDifficulty;
  muted: boolean;
  onToggleMute: () => void;
  onComplete: (results: RoundResultEntry[]) => void;
  onExitToLobby: () => void;
}

interface Question {
  text: string;
  answer: number;
  options: number[];
}

function makeQuestion(difficulty: number): Question {
  const ops = ['+', '-', '×'];
  const op = ops[Math.floor(Math.random() * (difficulty > 3 ? 3 : 2))];
  let a = Math.floor(2 + Math.random() * (9 + difficulty * 3));
  let b = Math.floor(2 + Math.random() * (8 + difficulty * 2));
  if (op === '×') {
    a = Math.floor(2 + Math.random() * 9);
    b = Math.floor(2 + Math.random() * 9);
  }
  const ans = op === '+' ? a + b : op === '-' ? a - b : a * b;
  const opts = new Set<number>([ans]);
  while (opts.size < 4) {
    const offset = Math.floor((Math.random() - 0.5) * 14);
    if (offset !== 0) opts.add(ans + offset);
  }
  const arr = Array.from(opts).sort(() => Math.random() - 0.5);
  return { text: `${a} ${op} ${b} = ?`, answer: ans, options: arr };
}

export const SpeedMathGame: React.FC<SpeedMathGameProps> = ({
  game,
  contestants,
  aiDifficulty = 'medium',
  muted,
  onToggleMute,
  onComplete,
  onExitToLobby,
}) => {
  const humans = useMemo(() => contestants.filter((c) => c.isHuman), [contestants]);
  const isBotShowcase = humans.length === 0;
  const activeRunners = useMemo(
    () => (isBotShowcase ? contestants.slice(0, 1) : humans),
    [isBotShowcase, contestants, humans]
  );
  const [humanIdx, setHumanIdx] = useState(0);
  const [waitingPass, setWaitingPass] = useState(!isBotShowcase && humans.length > 1);
  const [timeLeft, setTimeLeft] = useState(15);
  const [streak, setStreak] = useState(0);
  const [question, setQuestion] = useState<Question>(() => makeQuestion(0));
  const [scores, setScores] = useState<Map<number, number>>(() => new Map());

  const currentHuman = activeRunners[humanIdx];

  const finishAll = (finalMap: Map<number, number>) => {
    const botMin =
      aiDifficulty === 'easy' ? 2 : aiDifficulty === 'medium' ? 5 : aiDifficulty === 'hard' ? 8 : 11;
    const botSpan = aiDifficulty === 'insane' ? 6 : 6;
    contestants.forEach((c) => {
      if (!c.isHuman && !finalMap.has(c.id)) {
        finalMap.set(c.id, Math.floor(botMin + Math.random() * botSpan));
      }
    });
    const sorted = [...contestants].sort(
      (a, b) => (finalMap.get(b.id) ?? 0) - (finalMap.get(a.id) ?? 0)
    );
    const n = sorted.length;
    const results: RoundResultEntry[] = sorted.map((c, idx) => {
      const rank = idx + 1;
      const solved = finalMap.get(c.id) ?? 0;
      const pts =
        n === 1
          ? Math.min(140, 20 + solved * 10)
          : Math.max(10, Math.round(100 - ((rank - 1) / Math.max(1, n - 1)) * 85));
      return {
        contestantId: c.id,
        rank,
        pointsAwarded: pts,
        survived: solved >= 5,
        statLabel: `${solved} Solved`,
      };
    });
    soundEngine.playVictory();
    onComplete(results);
  };

  useEffect(() => {
    if (waitingPass || !currentHuman) return;
    const t = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          const nextMap = new Map(scores);
          nextMap.set(currentHuman.id, streak);
          setScores(nextMap);
          if (humanIdx + 1 < activeRunners.length) {
            setHumanIdx(humanIdx + 1);
            setStreak(0);
            setTimeLeft(15);
            setQuestion(makeQuestion(0));
            setWaitingPass(true);
          } else {
            finishAll(nextMap);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingPass, currentHuman, streak, humanIdx]);

  const handleAnswer = (val: number) => {
    if (waitingPass || !currentHuman) return;
    if (val === question.answer) {
      soundEngine.playCollect();
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setQuestion(makeQuestion(nextStreak));
    } else {
      soundEngine.playAlarm();
      setQuestion(makeQuestion(streak));
    }
  };

  // Bot showcase auto-answering
  useEffect(() => {
    if (!isBotShowcase || waitingPass || !currentHuman) return;
    const delay =
      aiDifficulty === 'easy'
        ? 1900
        : aiDifficulty === 'medium'
        ? 1350
        : aiDifficulty === 'hard'
        ? 950
        : 700;
    const accuracy =
      aiDifficulty === 'easy'
        ? 0.6
        : aiDifficulty === 'medium'
        ? 0.82
        : aiDifficulty === 'hard'
        ? 0.94
        : 0.99;
    const t = window.setTimeout(() => {
      const pick =
        Math.random() < accuracy
          ? question.answer
          : question.options.find((o) => o !== question.answer) ?? question.answer;
      handleAnswer(pick);
    }, delay);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBotShowcase, waitingPass, currentHuman, question]);

  return (
    <div className="w-full h-full bg-[#F0FDFA] text-slate-900 flex flex-col justify-between p-4 sm:p-6">
      <header className="flex items-center justify-between gap-3 max-w-xl mx-auto w-full">
        <div>
          <div className="text-xs text-slate-500">{game.title}</div>
          <div className="font-display text-lg font-bold">
            {currentHuman
              ? `${isBotShowcase ? 'Watching AI: ' : ''}${currentHuman.name} · ${streak} Solved`
              : 'Simulating...'}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="font-mono-num font-bold text-lg px-3 py-1.5 rounded-xl bg-white border border-slate-200">
            {timeLeft}s
          </div>
          {isBotShowcase && (
            <button
              onClick={() => {
                soundEngine.playClick();
                finishAll(new Map());
              }}
              className="min-h-[44px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
            >
              Skip to Results
            </button>
          )}
          <button
            onClick={onToggleMute}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-slate-200 flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={onExitToLobby}
            className="min-h-[44px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Exit
          </button>
        </div>
      </header>

      <div className="my-auto max-w-md w-full mx-auto">
        {waitingPass && currentHuman ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 text-center shadow-sm">
            <Smartphone className="w-10 h-10 text-teal-600 mx-auto mb-3" />
            <h2 className="font-display text-2xl font-bold">
              Pass Phone to {currentHuman.name}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              15 seconds to solve as many math prompts as possible!
            </p>
            <button
              onClick={() => {
                soundEngine.playClick();
                setWaitingPass(false);
              }}
              className="mt-5 w-full h-12 rounded-xl bg-teal-600 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Start 15s Sprint!
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
            <div className="text-center font-display text-4xl sm:text-5xl font-extrabold py-6 text-slate-900 font-mono-num">
              {question.text}
            </div>
            <div className="grid grid-cols-2 gap-3 mt-4">
              {question.options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  disabled={isBotShowcase}
                  onPointerDown={() => !isBotShowcase && handleAnswer(opt)}
                  className="min-h-[64px] rounded-2xl bg-teal-600 hover:bg-teal-700 active:scale-95 text-white font-mono-num text-2xl font-bold transition-transform cursor-pointer disabled:cursor-default"
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="text-center text-xs text-slate-500">
        {contestants.length} Players · Fast arithmetic challenge
      </div>
    </div>
  );
};
