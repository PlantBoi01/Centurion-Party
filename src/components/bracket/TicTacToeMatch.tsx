import React, { useEffect, useState } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { AiDifficulty, Contestant } from '../../types/game';
import { ShapeBadge } from '../ShapeBadge';

interface TicTacToeMatchProps {
  p1: Contestant;
  p2: Contestant;
  aiDifficulty?: AiDifficulty;
  aiSpeedMultiplier?: number;
  onMatchEnd: (winnerId: number, detail: string) => void;
}

const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function checkWin(cells: (number | null)[]): number | null {
  for (const [a, b, c] of WIN_LINES) {
    if (cells[a] && cells[a] === cells[b] && cells[a] === cells[c]) {
      return cells[a];
    }
  }
  return null;
}

export const TicTacToeMatch: React.FC<TicTacToeMatchProps> = ({
  p1,
  p2,
  aiDifficulty = 'medium',
  aiSpeedMultiplier = 1,
  onMatchEnd,
}) => {
  const [cells, setCells] = useState<(number | null)[]>(Array(9).fill(null));
  const [turn, setTurn] = useState<1 | 2>(1);
  const [rematchCount, setRematchCount] = useState(0);
  const [done, setDone] = useState(false);

  const active = turn === 1 ? p1 : p2;

  const placeAt = (idx: number) => {
    if (done || cells[idx] !== null) return;
    const next = [...cells];
    next[idx] = turn;
    setCells(next);
    soundEngine.playClick();

    const win = checkWin(next);
    if (win) {
      setDone(true);
      soundEngine.playVictory();
      onMatchEnd(win === 1 ? p1.id : p2.id, '3 in a row!');
      return;
    }

    if (next.every((c) => c !== null)) {
      // Sudden-death instant reset on tie
      soundEngine.playAlarm();
      window.setTimeout(() => {
        setCells(Array(9).fill(null));
        setTurn(rematchCount % 2 === 0 ? 2 : 1);
        setRematchCount((r) => r + 1);
      }, 450);
      return;
    }

    setTurn(turn === 1 ? 2 : 1);
  };

  useEffect(() => {
    if (done || active.isHuman) return;
    const timer = window.setTimeout(() => {
      const empty = cells
        .map((v, idx) => (v === null ? idx : -1))
        .filter((i) => i !== -1);
      if (empty.length === 0) return;

      const smartChance =
        aiDifficulty === 'easy' ? 0.35 : aiDifficulty === 'medium' ? 0.78 : 1.0;

      if (Math.random() < smartChance) {
        // Try win or block
        for (const testMark of [turn, turn === 1 ? 2 : 1]) {
          for (const i of empty) {
            const sim = [...cells];
            sim[i] = testMark;
            if (checkWin(sim) === testMark) {
              placeAt(i);
              return;
            }
          }
        }
        if (cells[4] === null && Math.random() < 0.85) {
          placeAt(4);
          return;
        }
      }
      placeAt(empty[Math.floor(Math.random() * empty.length)]);
    }, Math.max(70, Math.round((aiDifficulty === 'insane' ? 240 : 360) / aiSpeedMultiplier)));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, done, active.isHuman, cells, aiSpeedMultiplier]);

  const p1Color = p1.color || '#7C3AED';
  const p2Color =
    p2.color && p2.color.toLowerCase() !== p1Color.toLowerCase() ? p2.color : '#2563EB';

  return (
    <div className="w-full max-w-sm mx-auto flex flex-col items-center gap-5">
      <div className="w-full flex items-center justify-between gap-3">
        <div className={`flex-1 px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${turn === 1 ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}>
          <ShapeBadge shape={p1.shape} color={p1Color} strokeColor={turn === 1 ? '#FFFFFF' : '#0F172A'} size={16} />
          <span className="truncate">X · {p1.name}</span>
        </div>
        <span className="text-xs font-bold text-slate-400">VS</span>
        <div className={`flex-1 px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-end gap-2 ${turn === 2 ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}>
          <span className="truncate">{p2.name} · O</span>
          <ShapeBadge shape={p2.shape} color={p2Color} strokeColor={turn === 2 ? '#FFFFFF' : '#0F172A'} size={16} />
        </div>
      </div>

      <div className="w-full aspect-square grid grid-cols-3 gap-3 bg-slate-200 p-3 rounded-2xl">
        {cells.map((v, idx) => (
          <button
            key={idx}
            type="button"
            disabled={!active.isHuman || v !== null || done}
            onClick={() => placeAt(idx)}
            className="bg-white rounded-xl border border-slate-300 flex items-center justify-center font-display text-5xl font-extrabold shadow-xs active:scale-95 transition-transform cursor-pointer disabled:cursor-default"
          >
            {v === 1 && <span style={{ color: p1Color }}>X</span>}
            {v === 2 && <span style={{ color: p2Color }}>O</span>}
          </button>
        ))}
      </div>

      <div className="text-xs text-slate-500">
        {rematchCount > 0 ? `Sudden Death Replay #${rematchCount}` : 'Ties replay instantly until a winner emerges'}
      </div>
    </div>
  );
};
