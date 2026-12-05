import React, { useEffect, useState } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { AiDifficulty, Contestant } from '../../types/game';
import { ShapeBadge } from '../ShapeBadge';

interface ConnectFourMatchProps {
  p1: Contestant;
  p2: Contestant;
  aiDifficulty?: AiDifficulty;
  aiSpeedMultiplier?: number;
  onMatchEnd: (winnerId: number, detail: string) => void;
}

const ROWS = 6;
const COLS = 7;

function checkWinner(grid: number[][]): number {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const v = grid[r][c];
      if (!v) continue;
      const dirs = [
        [0, 1],
        [1, 0],
        [1, 1],
        [1, -1],
      ];
      for (const [dr, dc] of dirs) {
        let count = 1;
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && grid[nr][nc] === v) {
            count++;
          }
        }
        if (count === 4) return v;
      }
    }
  }
  return 0;
}

export const ConnectFourMatch: React.FC<ConnectFourMatchProps> = ({
  p1,
  p2,
  aiDifficulty = 'medium',
  aiSpeedMultiplier = 1,
  onMatchEnd,
}) => {
  const [grid, setGrid] = useState<number[][]>(() =>
    Array.from({ length: ROWS }, () => Array(COLS).fill(0))
  );
  const [turn, setTurn] = useState<1 | 2>(1);
  const [done, setDone] = useState(false);

  const active = turn === 1 ? p1 : p2;

  const dropInCol = (col: number) => {
    if (done) return;
    let targetRow = -1;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (grid[r][col] === 0) {
        targetRow = r;
        break;
      }
    }
    if (targetRow === -1) return;

    const next = grid.map((row) => [...row]);
    next[targetRow][col] = turn;
    setGrid(next);
    soundEngine.playBump(0.8);

    const win = checkWinner(next);
    if (win) {
      setDone(true);
      soundEngine.playVictory();
      onMatchEnd(win === 1 ? p1.id : p2.id, 'Connected 4!');
      return;
    }

    const full = next[0].every((v) => v !== 0);
    if (full) {
      setDone(true);
      onMatchEnd(p1.id, 'Board full tiebreak');
      return;
    }

    setTurn(turn === 1 ? 2 : 1);
  };

  useEffect(() => {
    if (done || active.isHuman) return;
    const timer = window.setTimeout(() => {
      const validCols = [];
      for (let c = 0; c < COLS; c++) {
        if (grid[0][c] === 0) validCols.push(c);
      }
      if (validCols.length === 0) return;

      const smartChance =
        aiDifficulty === 'easy'
          ? 0.3
          : aiDifficulty === 'medium'
          ? 0.78
          : 1.0;

      // Check immediate win or block
      let chosen = validCols[Math.floor(Math.random() * validCols.length)];
      if (Math.random() < smartChance) {
        for (const testMark of [turn, turn === 1 ? 2 : 1]) {
          for (const c of validCols) {
            let r = ROWS - 1;
            while (r >= 0 && grid[r][c] !== 0) r--;
            const sim = grid.map((row) => [...row]);
            sim[r][c] = testMark;
            if (checkWinner(sim) === testMark) {
              chosen = c;
              dropInCol(chosen);
              return;
            }
          }
        }
      }
      if (validCols.includes(3) && Math.random() < smartChance * 0.6) chosen = 3;
      dropInCol(chosen);
    }, Math.max(80, Math.round((aiDifficulty === 'insane' ? 280 : 420) / aiSpeedMultiplier)));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, done, active.isHuman, grid, aiSpeedMultiplier]);

  const p1Color = p1.color || '#F43F5E';
  const p2Color =
    p2.color && p2.color.toLowerCase() !== p1Color.toLowerCase() ? p2.color : '#FACC15';

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-4">
      <div className="w-full flex items-center justify-between gap-3">
        <div
          className={`flex-1 px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            turn === 1 ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <ShapeBadge
            shape={p1.shape}
            color={p1Color}
            strokeColor={turn === 1 ? '#FFFFFF' : '#0F172A'}
            size={18}
          />
          <span className="truncate">{p1.name}</span>
        </div>
        <span className="text-xs font-bold text-slate-400">VS</span>
        <div
          className={`flex-1 px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-end gap-2 ${
            turn === 2 ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          <span className="truncate">{p2.name}</span>
          <ShapeBadge
            shape={p2.shape}
            color={p2Color}
            strokeColor={turn === 2 ? '#FFFFFF' : '#0F172A'}
            size={18}
          />
        </div>
      </div>

      {/* 7x6 Board */}
      <div className="w-full bg-blue-700 p-3 rounded-2xl shadow-lg border-4 border-blue-900">
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: COLS }).map((_, c) => (
            <button
              key={c}
              type="button"
              disabled={!active.isHuman || grid[0][c] !== 0 || done}
              onClick={() => dropInCol(c)}
              className="flex flex-col gap-2 cursor-pointer disabled:cursor-default group"
              aria-label={`Drop in column ${c + 1}`}
            >
              {Array.from({ length: ROWS }).map((__, r) => {
                const v = grid[r][c];
                return (
                  <div
                    key={r}
                    className="w-full aspect-square rounded-full border-2 border-blue-950/40 bg-slate-900/85 group-hover:bg-slate-800 flex items-center justify-center transition-colors"
                  >
                    {v !== 0 && (
                      <ShapeBadge
                        shape={v === 1 ? p1.shape : p2.shape}
                        color={v === 1 ? p1Color : p2Color}
                        strokeColor="#FFFFFF"
                        size={30}
                        className="w-[82%] h-[82%]"
                      />
                    )}
                  </div>
                );
              })}
            </button>
          ))}
        </div>
      </div>

      <div className="text-xs font-medium text-slate-600">
        {active.isHuman ? `${active.name}'s turn — Tap any column` : `${active.name} thinking...`}
      </div>
    </div>
  );
};
