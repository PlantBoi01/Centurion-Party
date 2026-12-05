import React, { useEffect, useMemo, useState } from 'react';
import { soundEngine } from '../../audio/soundEngine';
import { AiDifficulty, Contestant } from '../../types/game';
import { ShapeBadge } from '../ShapeBadge';

interface ChessMatchProps {
  white: Contestant;
  black: Contestant;
  aiDifficulty?: AiDifficulty;
  aiSpeedMultiplier?: number;
  onMatchEnd: (winnerId: number, detail: string) => void;
}

type Color = 'w' | 'b';
type PieceType = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';
interface Piece {
  color: Color;
  type: PieceType;
}
type Board = (Piece | null)[][];

interface Move {
  fr: number;
  fc: number;
  tr: number;
  tc: number;
}

const PIECE_UNICODE: Record<string, string> = {
  wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
};

const PIECE_VAL: Record<PieceType, number> = {
  P: 1, N: 3, B: 3, R: 5, Q: 9, K: 100,
};

function createInitialBoard(): Board {
  const b: Board = Array.from({ length: 8 }, () => Array(8).fill(null));
  const back: PieceType[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
  for (let c = 0; c < 8; c++) {
    b[0][c] = { color: 'b', type: back[c] };
    b[1][c] = { color: 'b', type: 'P' };
    b[6][c] = { color: 'w', type: 'P' };
    b[7][c] = { color: 'w', type: back[c] };
  }
  return b;
}

function cloneBoard(b: Board): Board {
  return b.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function getPseudoMoves(b: Board, r: number, c: number): Move[] {
  const p = b[r][c];
  if (!p) return [];
  const moves: Move[] = [];
  const inBounds = (rr: number, cc: number) => rr >= 0 && rr < 8 && cc >= 0 && cc < 8;

  if (p.type === 'P') {
    const dir = p.color === 'w' ? -1 : 1;
    const startRow = p.color === 'w' ? 6 : 1;
    if (inBounds(r + dir, c) && !b[r + dir][c]) {
      moves.push({ fr: r, fc: c, tr: r + dir, tc: c });
      if (r === startRow && !b[r + 2 * dir][c]) {
        moves.push({ fr: r, fc: c, tr: r + 2 * dir, tc: c });
      }
    }
    for (const dc of [-1, 1]) {
      const nr = r + dir;
      const nc = c + dc;
      if (inBounds(nr, nc) && b[nr][nc] && b[nr][nc]!.color !== p.color) {
        moves.push({ fr: r, fc: c, tr: nr, tc: nc });
      }
    }
  } else if (p.type === 'N') {
    const jumps = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of jumps) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc) && (!b[nr][nc] || b[nr][nc]!.color !== p.color)) {
        moves.push({ fr: r, fc: c, tr: nr, tc: nc });
      }
    }
  } else if (p.type === 'K') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc) && (!b[nr][nc] || b[nr][nc]!.color !== p.color)) {
          moves.push({ fr: r, fc: c, tr: nr, tc: nc });
        }
      }
    }
  } else {
    const dirs: [number, number][] = [];
    if (p.type === 'B' || p.type === 'Q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    if (p.type === 'R' || p.type === 'Q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        if (!b[nr][nc]) {
          moves.push({ fr: r, fc: c, tr: nr, tc: nc });
        } else {
          if (b[nr][nc]!.color !== p.color) {
            moves.push({ fr: r, fc: c, tr: nr, tc: nc });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  }
  return moves;
}

function applyMove(b: Board, m: Move): Board {
  const next = cloneBoard(b);
  const piece = next[m.fr][m.fc];
  if (!piece) return next;
  next[m.tr][m.tc] = { ...piece };
  next[m.fr][m.fc] = null;
  if (piece.type === 'P' && (m.tr === 0 || m.tr === 7)) {
    next[m.tr][m.tc] = { color: piece.color, type: 'Q' };
  }
  return next;
}

function isKingInCheck(b: Board, color: Color): boolean {
  let kr = -1;
  let kc = -1;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (b[r][c]?.color === color && b[r][c]?.type === 'K') {
        kr = r;
        kc = c;
      }
    }
  }
  if (kr === -1) return true;
  const opp: Color = color === 'w' ? 'b' : 'w';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (b[r][c]?.color === opp) {
        const pm = getPseudoMoves(b, r, c);
        if (pm.some((m) => m.tr === kr && m.tc === kc)) return true;
      }
    }
  }
  return false;
}

function getAllLegalMoves(b: Board, color: Color): Move[] {
  const legal: Move[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (b[r][c]?.color === color) {
        for (const m of getPseudoMoves(b, r, c)) {
          const nb = applyMove(b, m);
          if (!isKingInCheck(nb, color)) legal.push(m);
        }
      }
    }
  }
  return legal;
}

function scoreMaterial(b: Board, color: Color): number {
  let sum = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = b[r][c];
      if (p) {
        const v = PIECE_VAL[p.type];
        sum += p.color === color ? v : -v;
      }
    }
  }
  return sum;
}

export const ChessMatch: React.FC<ChessMatchProps> = ({
  white,
  black,
  aiDifficulty = 'medium',
  aiSpeedMultiplier = 1,
  onMatchEnd,
}) => {
  const [board, setBoard] = useState<Board>(createInitialBoard);
  const [turn, setTurn] = useState<Color>('w');
  const [selected, setSelected] = useState<{ r: number; c: number } | null>(null);
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const [whiteSec, setWhiteSec] = useState(60);
  const [blackSec, setBlackSec] = useState(60);
  const [moveCount, setMoveCount] = useState(0);
  const [done, setDone] = useState(false);

  const legalMoves = useMemo(() => getAllLegalMoves(board, turn), [board, turn]);
  const inCheck = useMemo(() => isKingInCheck(board, turn), [board, turn]);
  const activePlayer = turn === 'w' ? white : black;

  // Blitz timer per side
  useEffect(() => {
    if (done) return;
    const t = window.setInterval(() => {
      if (turn === 'w') {
        setWhiteSec((s) => {
          if (s <= 1) {
            setDone(true);
            soundEngine.playAlarm();
            onMatchEnd(black.id, 'White flagged on time');
            return 0;
          }
          return s - 1;
        });
      } else {
        setBlackSec((s) => {
          if (s <= 1) {
            setDone(true);
            soundEngine.playAlarm();
            onMatchEnd(white.id, 'Black flagged on time');
            return 0;
          }
          return s - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, [turn, done, white.id, black.id, onMatchEnd]);

  const executeMove = (m: Move) => {
    if (done) return;
    const captured = board[m.tr][m.tc];
    const nextBoard = applyMove(board, m);
    const nextTurn: Color = turn === 'w' ? 'b' : 'w';
    const nextLegal = getAllLegalMoves(nextBoard, nextTurn);
    const nextInCheck = isKingInCheck(nextBoard, nextTurn);

    setBoard(nextBoard);
    setLastMove(m);
    setSelected(null);
    setMoveCount((c) => c + 1);

    if (captured) soundEngine.playBump(1.1);
    else soundEngine.playClick();

    if (nextLegal.length === 0) {
      setDone(true);
      if (nextInCheck) {
        soundEngine.playVictory();
        const winner = turn === 'w' ? white : black;
        onMatchEnd(winner.id, 'Checkmate!');
      } else {
        // Stalemate tiebreak by material
        const wMat = scoreMaterial(nextBoard, 'w');
        const winner = wMat >= 0 ? white : black;
        onMatchEnd(winner.id, 'Stalemate material tiebreak');
      }
      return;
    }

    if (moveCount >= 65) {
      setDone(true);
      const wMat = scoreMaterial(nextBoard, 'w');
      const winner = wMat >= 0 ? white : black;
      onMatchEnd(winner.id, '65-move material decision');
      return;
    }

    setTurn(nextTurn);
  };

  // Bot AI turn
  useEffect(() => {
    if (done || activePlayer.isHuman || legalMoves.length === 0) return;
    const baseDelay = aiDifficulty === 'insane' ? 280 : aiDifficulty === 'hard' ? 360 : 450;
    const delay = Math.max(70, Math.round(baseDelay / aiSpeedMultiplier));
    const timer = window.setTimeout(() => {
      if (aiDifficulty === 'easy' && Math.random() < 0.65) {
        executeMove(legalMoves[Math.floor(Math.random() * legalMoves.length)]);
        return;
      }
      const noise =
        aiDifficulty === 'easy'
          ? 9
          : aiDifficulty === 'medium'
          ? 2.2
          : aiDifficulty === 'hard'
          ? 0.6
          : 0.1;
      let bestMove = legalMoves[0];
      let bestScore = -9999;
      for (const m of legalMoves) {
        const nb = applyMove(board, m);
        let sc = scoreMaterial(nb, turn) * 10;
        const cap = board[m.tr][m.tc];
        if (cap) sc += PIECE_VAL[cap.type] * 8;
        if (isKingInCheck(nb, turn === 'w' ? 'b' : 'w')) sc += 6;
        // Center preference
        sc += (3.5 - Math.abs(3.5 - m.tr)) * 0.6 + (3.5 - Math.abs(3.5 - m.tc)) * 0.6;
        sc += Math.random() * noise;
        if (sc > bestScore) {
          bestScore = sc;
          bestMove = m;
        }
      }
      executeMove(bestMove);
    }, delay);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, done, activePlayer.isHuman, board, aiSpeedMultiplier]);

  const selectedMoves = selected
    ? legalMoves.filter((m) => m.fr === selected.r && m.fc === selected.c)
    : [];

  const handleSquareTap = (r: number, c: number) => {
    if (done || !activePlayer.isHuman) return;
    const moveTarget = selectedMoves.find((m) => m.tr === r && m.tc === c);
    if (moveTarget) {
      executeMove(moveTarget);
      return;
    }
    const piece = board[r][c];
    if (piece && piece.color === turn) {
      soundEngine.playClick();
      setSelected({ r, c });
    } else {
      setSelected(null);
    }
  };

  const whitePieceColor = white.color || '#FFFFFF';
  const blackPieceColor =
    black.color && black.color.toLowerCase() !== whitePieceColor.toLowerCase()
      ? black.color
      : '#0F172A';

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-3">
      {/* Top Player (Black) */}
      <div className={`w-full px-4 py-2.5 rounded-xl border flex items-center justify-between ${turn === 'b' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-800 border-slate-200'}`}>
        <div className="flex items-center gap-2">
          <ShapeBadge
            shape={black.shape}
            color={blackPieceColor}
            strokeColor={turn === 'b' ? '#FFFFFF' : '#0F172A'}
            size={18}
          />
          <span className="font-bold text-sm">{black.name} (2P)</span>
        </div>
        <span className="font-mono-num font-bold text-base">{blackSec}s</span>
      </div>

      {/* 8x8 Chessboard */}
      <div className="w-full aspect-square grid grid-cols-8 border-4 border-slate-900 rounded-xl overflow-hidden shadow-md">
        {board.map((row, r) =>
          row.map((cell, c) => {
            const isDark = (r + c) % 2 === 1;
            const isSel = selected?.r === r && selected?.c === c;
            const isTarget = selectedMoves.some((m) => m.tr === r && m.tc === c);
            const isLast =
              (lastMove?.fr === r && lastMove?.fc === c) ||
              (lastMove?.tr === r && lastMove?.tc === c);

            let bg = isDark ? 'bg-amber-800/80' : 'bg-amber-100';
            if (isLast) bg = isDark ? 'bg-amber-600' : 'bg-amber-200';
            if (isSel) bg = 'bg-sky-400';

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                onClick={() => handleSquareTap(r, c)}
                className={`relative aspect-square flex items-center justify-center text-2xl sm:text-3xl select-none cursor-pointer ${bg}`}
              >
                {cell && (
                  <span
                    style={{
                      color: cell.color === 'w' ? whitePieceColor : blackPieceColor,
                      WebkitTextStroke: '1px rgba(15, 23, 42, 0.85)',
                      textShadow: '0 1px 2px rgba(255,255,255,0.45)',
                    }}
                  >
                    {PIECE_UNICODE[`${cell.color}${cell.type}`]}
                  </span>
                )}
                {isTarget && (
                  <span
                    className={`absolute rounded-full pointer-events-none ${
                      cell
                        ? 'inset-1 border-3 border-emerald-500'
                        : 'w-3 h-3 bg-emerald-500/80'
                    }`}
                  />
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Bottom Player (White) */}
      <div className={`w-full px-4 py-2.5 rounded-xl border flex items-center justify-between ${turn === 'w' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-800 border-slate-200'}`}>
        <div className="flex items-center gap-2">
          <ShapeBadge
            shape={white.shape}
            color={whitePieceColor}
            strokeColor={turn === 'w' ? '#FFFFFF' : '#0F172A'}
            size={18}
          />
          <span className="font-bold text-sm">{white.name} (1P)</span>
        </div>
        <div className="flex items-center gap-3">
          {inCheck && <span className="text-xs font-bold text-rose-400">CHECK!</span>}
          <span className="font-mono-num font-bold text-base">{whiteSec}s</span>
        </div>
      </div>
    </div>
  );
};
