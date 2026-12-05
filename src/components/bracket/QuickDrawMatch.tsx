import React, { useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';
import { AiDifficulty, Contestant } from '../../types/game';
import { ShapeBadge } from '../ShapeBadge';

interface QuickDrawMatchProps {
  p1: Contestant;
  p2: Contestant;
  aiDifficulty?: AiDifficulty;
  aiSpeedMultiplier?: number;
  onMatchEnd: (winnerId: number, detail: string) => void;
}

export const QuickDrawMatch: React.FC<QuickDrawMatchProps> = ({
  p1,
  p2,
  aiDifficulty = 'medium',
  aiSpeedMultiplier = 1,
  onMatchEnd,
}) => {
  const [phase, setPhase] = useState<'WAIT' | 'DRAW' | 'OVER'>('WAIT');
  const [banner, setBanner] = useState('Wait for DRAW...');
  const drawTimeRef = useRef<number>(0);

  useEffect(() => {
    const delay = Math.max(450, Math.round((1400 + Math.random() * 2600) / aiSpeedMultiplier));
    const t = window.setTimeout(() => {
      drawTimeRef.current = performance.now();
      setPhase('DRAW');
      setBanner('DRAW! TAP NOW!');
      soundEngine.playCountdownTick(true);
    }, delay);
    return () => window.clearTimeout(t);
  }, [aiSpeedMultiplier]);

  // Bot auto-reaction
  useEffect(() => {
    if (phase !== 'DRAW') return;
    const timers: number[] = [];
    const getReactMs = () => {
      switch (aiDifficulty) {
        case 'easy':
          return 550 + Math.random() * 250;
        case 'medium':
          return 330 + Math.random() * 170;
        case 'hard':
          return 230 + Math.random() * 110;
        case 'insane':
          return 160 + Math.random() * 70;
      }
    };
    if (!p1.isHuman) {
      timers.push(window.setTimeout(() => handleTap(1), getReactMs()));
    }
    if (!p2.isHuman) {
      timers.push(window.setTimeout(() => handleTap(2), getReactMs()));
    }
    return () => timers.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const handleTap = (side: 1 | 2) => {
    if (phase === 'OVER') return;
    const tapper = side === 1 ? p1 : p2;
    const other = side === 1 ? p2 : p1;

    if (phase === 'WAIT') {
      setPhase('OVER');
      soundEngine.playAlarm();
      setBanner(`${tapper.name} false-started!`);
      window.setTimeout(() => onMatchEnd(other.id, `${tapper.name} tapped early`), 650);
      return;
    }

    const ms = Math.round(performance.now() - drawTimeRef.current);
    setPhase('OVER');
    soundEngine.playVictory();
    setBanner(`${tapper.name} drew in ${ms}ms!`);
    window.setTimeout(() => onMatchEnd(tapper.id, `${ms}ms reaction`), 650);
  };

  return (
    <div className="w-full max-w-md mx-auto h-[460px] flex flex-col rounded-3xl overflow-hidden border-4 border-slate-900 shadow-xl">
      {/* Top Half (Player 2 — rotated 180deg for face-to-face mobile play!) */}
      <button
        type="button"
        disabled={!p2.isHuman || phase === 'OVER'}
        onPointerDown={() => p2.isHuman && handleTap(2)}
        className={`flex-1 flex flex-col items-center justify-center p-6 transition-colors rotate-180 cursor-pointer disabled:cursor-default ${
          phase === 'DRAW' ? 'bg-amber-400 text-slate-950' : 'text-white'
        }`}
        style={phase !== 'DRAW' ? { backgroundColor: p2.color || '#1E293B' } : undefined}
      >
        <ShapeBadge shape={p2.shape} color="#FFFFFF" strokeColor="#0F172A" size={26} className="mb-1.5" />
        <div className="font-display text-2xl font-extrabold">{p2.name}</div>
        <div className="text-xs opacity-85 mt-1">
          {p2.isHuman ? (phase === 'DRAW' ? 'TAP NOW!' : 'Hold steady...') : 'AI Bot'}
        </div>
      </button>

      {/* Center Signal Strip */}
      <div className="py-3 px-4 bg-slate-950 text-white flex items-center justify-center gap-2 font-display font-bold text-base">
        <Zap className="w-4 h-4 text-amber-400" />
        <span>{banner}</span>
      </div>

      {/* Bottom Half (Player 1) */}
      <button
        type="button"
        disabled={!p1.isHuman || phase === 'OVER'}
        onPointerDown={() => p1.isHuman && handleTap(1)}
        className={`flex-1 flex flex-col items-center justify-center p-6 transition-colors cursor-pointer disabled:cursor-default ${
          phase === 'DRAW' ? 'bg-amber-400 text-slate-950' : 'text-white'
        }`}
        style={phase !== 'DRAW' ? { backgroundColor: p1.color || '#E11D48' } : undefined}
      >
        <ShapeBadge shape={p1.shape} color="#FFFFFF" strokeColor="#0F172A" size={26} className="mb-1.5" />
        <div className="font-display text-2xl font-extrabold">{p1.name}</div>
        <div className="text-xs opacity-90 mt-1">
          {p1.isHuman ? (phase === 'DRAW' ? 'TAP NOW!' : 'Hold steady...') : 'AI Bot'}
        </div>
      </button>
    </div>
  );
};
