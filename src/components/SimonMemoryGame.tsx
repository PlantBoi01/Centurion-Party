import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Play, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { AiDifficulty, Contestant, GameDefinition, RoundResultEntry } from '../types/game';

interface SimonMemoryGameProps {
  game: GameDefinition;
  contestants: Contestant[];
  aiDifficulty?: AiDifficulty;
  muted: boolean;
  onToggleMute: () => void;
  onComplete: (results: RoundResultEntry[]) => void;
  onExitToLobby: () => void;
}

const PADS = [
  { id: 0, label: 'Crimson', bg: 'bg-rose-600', activeBg: 'bg-rose-400' },
  { id: 1, label: 'Cobalt', bg: 'bg-blue-600', activeBg: 'bg-blue-400' },
  { id: 2, label: 'Emerald', bg: 'bg-emerald-600', activeBg: 'bg-emerald-400' },
  { id: 3, label: 'Amber', bg: 'bg-amber-500', activeBg: 'bg-amber-300' },
];

export const SimonMemoryGame: React.FC<SimonMemoryGameProps> = ({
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
  const [scores, setScores] = useState<Map<number, number>>(() => new Map());

  const [sequence, setSequence] = useState<number[]>([]);
  const [phase, setPhase] = useState<'SHOW' | 'INPUT' | 'FAIL'>('SHOW');
  const [litPad, setLitPad] = useState<number | null>(null);
  const [inputStep, setInputStep] = useState(0);
  const [level, setLevel] = useState(1);
  const timerRef = useRef<number | null>(null);

  const currentHuman = activeRunners[humanIdx];

  const finishAll = (finalMap: Map<number, number>) => {
    const botMin =
      aiDifficulty === 'easy' ? 1 : aiDifficulty === 'medium' ? 3 : aiDifficulty === 'hard' ? 5 : 7;
    const botSpan = aiDifficulty === 'insane' ? 4 : 5;
    contestants.forEach((c) => {
      if (!c.isHuman && !finalMap.has(c.id)) {
        finalMap.set(c.id, Math.min(10, Math.floor(botMin + Math.random() * botSpan)));
      }
    });
    const sorted = [...contestants].sort(
      (a, b) => (finalMap.get(b.id) ?? 0) - (finalMap.get(a.id) ?? 0)
    );
    const n = sorted.length;
    const results: RoundResultEntry[] = sorted.map((c, idx) => {
      const rank = idx + 1;
      const lvl = finalMap.get(c.id) ?? 0;
      const pts =
        n === 1
          ? Math.min(130, 25 + lvl * 15)
          : Math.max(10, Math.round(100 - ((rank - 1) / Math.max(1, n - 1)) * 85));
      return {
        contestantId: c.id,
        rank,
        pointsAwarded: pts,
        survived: lvl >= 4,
        statLabel: `${lvl} Steps`,
      };
    });
    soundEngine.playVictory();
    onComplete(results);
  };

  const startSequence = (nextSeq: number[]) => {
    setSequence(nextSeq);
    setPhase('SHOW');
    setInputStep(0);

    let step = 0;
    const playNext = () => {
      if (step >= nextSeq.length) {
        setLitPad(null);
        setPhase('INPUT');
        return;
      }
      const padId = nextSeq[step];
      setLitPad(padId);
      soundEngine.playCountdownTick(padId === 3);
      timerRef.current = window.setTimeout(() => {
        setLitPad(null);
        step += 1;
        timerRef.current = window.setTimeout(playNext, 180);
      }, 380);
    };

    timerRef.current = window.setTimeout(playNext, 350);
  };

  useEffect(() => {
    if (!currentHuman || waitingPass) return;
    const initial = [
      Math.floor(Math.random() * 4),
      Math.floor(Math.random() * 4),
      Math.floor(Math.random() * 4),
    ];
    setLevel(1);
    startSequence(initial);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [humanIdx, waitingPass]);

  const handlePadTap = (padId: number) => {
    if (phase !== 'INPUT' || !currentHuman) return;
    setLitPad(padId);
    window.setTimeout(() => setLitPad(null), 160);

    if (sequence[inputStep] !== padId) {
      soundEngine.playAlarm();
      setPhase('FAIL');
      const cleared = level - 1 + sequence.length - 3;
      const nextScores = new Map(scores);
      nextScores.set(currentHuman.id, Math.max(0, cleared));
      setScores(nextScores);

      window.setTimeout(() => {
        if (humanIdx + 1 < activeRunners.length) {
          setHumanIdx(humanIdx + 1);
          setWaitingPass(true);
        } else {
          finishAll(nextScores);
        }
      }, 700);
      return;
    }

    soundEngine.playClick();
    const nextStep = inputStep + 1;
    if (nextStep >= sequence.length) {
      soundEngine.playCollect();
      if (sequence.length >= 10) {
        const nextScores = new Map(scores);
        nextScores.set(currentHuman.id, 10);
        setScores(nextScores);
        window.setTimeout(() => {
          if (humanIdx + 1 < activeRunners.length) {
            setHumanIdx(humanIdx + 1);
            setWaitingPass(true);
          } else {
            finishAll(nextScores);
          }
        }, 500);
        return;
      }
      setLevel((l) => l + 1);
      startSequence([...sequence, Math.floor(Math.random() * 4)]);
    } else {
      setInputStep(nextStep);
    }
  };

  // Bot showcase auto-input
  useEffect(() => {
    if (!isBotShowcase || waitingPass || phase !== 'INPUT' || !currentHuman) return;
    const delay =
      aiDifficulty === 'easy'
        ? 520
        : aiDifficulty === 'medium'
        ? 400
        : aiDifficulty === 'hard'
        ? 310
        : 240;
    const mistakeChance =
      aiDifficulty === 'easy'
        ? level >= 2
          ? 0.28
          : 0.05
        : aiDifficulty === 'medium'
        ? level >= 4
          ? 0.16
          : 0.02
        : aiDifficulty === 'hard'
        ? level >= 6
          ? 0.1
          : 0
        : 0.02;

    const t = window.setTimeout(() => {
      const targetPad = sequence[inputStep];
      if (targetPad === undefined) return;
      const chosen =
        Math.random() < mistakeChance ? (targetPad + 1) % 4 : targetPad;
      handlePadTap(chosen);
    }, delay);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBotShowcase, waitingPass, phase, inputStep, sequence, level]);

  return (
    <div className="w-full h-full bg-slate-900 text-white flex flex-col justify-between p-4 sm:p-6">
      <header className="flex items-center justify-between gap-3 max-w-xl mx-auto w-full">
        <div>
          <div className="text-xs text-slate-400">{game.title}</div>
          <div className="font-display text-lg font-bold">
            {currentHuman
              ? `${isBotShowcase ? 'Watching AI: ' : ''}${currentHuman.name} · Round ${level}`
              : 'Simulating...'}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isBotShowcase && (
            <button
              onClick={() => {
                soundEngine.playClick();
                if (timerRef.current) window.clearTimeout(timerRef.current);
                finishAll(new Map());
              }}
              className="min-h-[44px] px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
            >
              Skip to Results
            </button>
          )}
          <button
            onClick={() => {
              soundEngine.playClick();
              onToggleMute();
            }}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={onExitToLobby}
            className="min-h-[44px] px-3 rounded-xl bg-slate-800 border border-white/10 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Exit
          </button>
        </div>
      </header>

      <div className="my-auto max-w-sm w-full mx-auto">
        {waitingPass && currentHuman ? (
          <div className="bg-white text-slate-900 rounded-3xl p-6 text-center shadow-xl">
            <Smartphone className="w-10 h-10 text-sky-600 mx-auto mb-3" />
            <h2 className="font-display text-2xl font-bold">
              Pass Phone to {currentHuman.name}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Watch the 4 color pads and repeat the sequence!
            </p>
            <button
              onClick={() => {
                soundEngine.playClick();
                setWaitingPass(false);
              }}
              className="mt-5 w-full h-12 rounded-xl bg-rose-600 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Ready!
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-center text-sm font-semibold text-amber-300">
              {phase === 'SHOW'
                ? 'Watch the pattern...'
                : phase === 'INPUT'
                ? `Your turn (${inputStep}/${sequence.length})`
                : 'Wrong pad!'}
            </div>
            <div className="grid grid-cols-2 gap-3.5 aspect-square">
              {PADS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={phase !== 'INPUT' || isBotShowcase}
                  onPointerDown={() => !isBotShowcase && handlePadTap(p.id)}
                  className={`rounded-3xl border-4 border-white/20 flex items-center justify-center font-display font-bold text-lg transition-transform active:scale-95 cursor-pointer ${
                    litPad === p.id ? `${p.activeBg} scale-105 brightness-125` : p.bg
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="text-center text-xs text-slate-400">
        {contestants.length} Players · Reach 10 steps for max points
      </div>
    </div>
  );
};
