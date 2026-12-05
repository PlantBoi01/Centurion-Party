import React, { useEffect, useRef, useState } from 'react';
import { Flame, Pause, Play, RotateCcw, Volume2, VolumeX, LogOut, Zap } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { Contestant, GameDefinition, RoundResultEntry } from '../types/game';

interface BombPassGameProps {
  game: GameDefinition;
  contestants: Contestant[];
  muted: boolean;
  onToggleMute: () => void;
  onComplete: (results: RoundResultEntry[]) => void;
  onExitToLobby: () => void;
}

interface SeatState {
  contestant: Contestant;
  alive: boolean;
  elimOrder: number;
  passesSurvived: number;
}

export const BombPassGame: React.FC<BombPassGameProps> = ({
  game,
  contestants,
  muted,
  onToggleMute,
  onComplete,
  onExitToLobby,
}) => {
  const isSolo = contestants.length === 1;
  const [seats, setSeats] = useState<SeatState[]>(() =>
    contestants.map((c) => ({
      contestant: c,
      alive: true,
      elimOrder: 9999,
      passesSurvived: 0,
    }))
  );
  const [holderIndex, setHolderIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [fuseLeft, setFuseLeft] = useState(6.5);
  const [fuseMax, setFuseMax] = useState(6.5);
  const [paused, setPaused] = useState(false);
  const [banner, setBanner] = useState<string>('Pass the bomb before it blows!');
  const [blastFlash, setBlastFlash] = useState(false);
  const [elimCounter, setElimCounter] = useState(0);
  const [soloStreak, setSoloStreak] = useState(0);

  // Timing needle for Power Throw (0..1)
  const [needle, setNeedle] = useState(0.5);
  const needleDirRef = useRef(1);
  const completedRef = useRef(false);

  const resetMatch = () => {
    completedRef.current = false;
    setSeats(
      contestants.map((c) => ({
        contestant: c,
        alive: true,
        elimOrder: 9999,
        passesSurvived: 0,
      }))
    );
    setHolderIndex(0);
    setDirection(1);
    const f = 5.5 + Math.random() * 4;
    setFuseLeft(f);
    setFuseMax(f);
    setElimCounter(0);
    setSoloStreak(0);
    setBanner(isSolo ? 'Defuse 5 hot fuses in the green zone!' : 'Pass the bomb before it blows!');
    setPaused(false);
  };

  // Needle animation loop
  useEffect(() => {
    if (paused) return;
    let raf = 0;
    let last = performance.now();
    const speed = isSolo ? 1.5 + soloStreak * 0.28 : 1.75;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setNeedle((prev) => {
        let next = prev + needleDirRef.current * speed * dt;
        if (next >= 1) {
          next = 1;
          needleDirRef.current = -1;
        } else if (next <= 0) {
          next = 0;
          needleDirRef.current = 1;
        }
        return next;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [paused, isSolo, soloStreak]);

  const finishWithSeats = (finalSeats: SeatState[], customSoloScore?: number) => {
    if (completedRef.current) return;
    completedRef.current = true;
    const sorted = [...finalSeats].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (b.elimOrder !== a.elimOrder) return b.elimOrder - a.elimOrder;
      return b.passesSurvived - a.passesSurvived;
    });
    const n = sorted.length;
    const results: RoundResultEntry[] = sorted.map((s, idx) => {
      const rank = idx + 1;
      let pts = 100;
      if (n > 1) {
        pts = Math.max(10, Math.round(100 - ((rank - 1) / (n - 1)) * 85));
        if (rank === 1) pts += 20;
      } else {
        pts = customSoloScore ?? (s.alive ? 120 : 40 + soloStreak * 15);
      }
      return {
        contestantId: s.contestant.id,
        rank,
        pointsAwarded: pts,
        survived: s.alive,
        statLabel: isSolo
          ? `${soloStreak}/5 Defused`
          : s.alive
          ? 'Survivor'
          : `Blast #${s.elimOrder}`,
      };
    });
    window.setTimeout(() => {
      soundEngine.playVictory();
      onComplete(results);
    }, 700);
  };

  // Fuse countdown & Explosion
  useEffect(() => {
    if (paused || completedRef.current) return;
    const timer = window.setInterval(() => {
      setFuseLeft((prev) => {
        const next = prev - 0.1;
        if (next <= 0) {
          // BOOM!
          soundEngine.playAlarm();
          setBlastFlash(true);
          window.setTimeout(() => setBlastFlash(false), 320);

          if (isSolo) {
            setBanner('BOOM! Fuse detonated!');
            finishWithSeats(seats, 30 + soloStreak * 18);
            return 0;
          }

          const aliveIndices = seats
            .map((s, idx) => (s.alive ? idx : -1))
            .filter((idx) => idx !== -1);

          // When huge crowd (>20 alive), blast eliminates holder + up to 2 neighbors so 100-player rounds move briskly
          const blastRadius = aliveIndices.length > 24 ? 3 : aliveIndices.length > 10 ? 2 : 1;
          const toEliminate = new Set<number>();
          const posInAlive = aliveIndices.indexOf(holderIndex);
          for (let k = 0; k < Math.min(blastRadius, aliveIndices.length - 1); k++) {
            const targetIdx = aliveIndices[(posInAlive + k) % aliveIndices.length];
            toEliminate.add(targetIdx);
          }

          const nextOrder = elimCounter + 1;
          setElimCounter(nextOrder);
          const updated = seats.map((s, idx) =>
            toEliminate.has(idx) ? { ...s, alive: false, elimOrder: nextOrder } : s
          );
          setSeats(updated);

          const remaining = updated
            .map((s, idx) => (s.alive ? idx : -1))
            .filter((idx) => idx !== -1);

          const victimNames = Array.from(toEliminate)
            .map((idx) => updated[idx].contestant.name)
            .slice(0, 2)
            .join(', ');
          setBanner(
            toEliminate.size > 1
              ? `BOOM! ${victimNames} + ${toEliminate.size - 2} blown out!`
              : `BOOM! ${victimNames} is out!`
          );

          if (remaining.length <= 1 || nextOrder >= 14) {
            finishWithSeats(updated);
            return 0;
          }

          const nextHolder = remaining[Math.floor(Math.random() * remaining.length)];
          setHolderIndex(nextHolder);
          const nextFuse = 4.2 + Math.random() * 4.2;
          setFuseMax(nextFuse);
          return nextFuse;
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, holderIndex, seats, elimCounter, isSolo, soloStreak]);

  const advanceHolder = (steps: number, reverseDir = false) => {
    const aliveIndices = seats
      .map((s, idx) => (s.alive ? idx : -1))
      .filter((idx) => idx !== -1);
    if (aliveIndices.length <= 1) return;

    const newDir = reverseDir ? ((direction * -1) as 1 | -1) : direction;
    if (reverseDir) setDirection(newDir);

    const updated = seats.map((s, idx) =>
      idx === holderIndex ? { ...s, passesSurvived: s.passesSurvived + 1 } : s
    );
    setSeats(updated);

    const curPos = aliveIndices.indexOf(holderIndex);
    const nextPos =
      (((curPos + newDir * steps) % aliveIndices.length) + aliveIndices.length) %
      aliveIndices.length;
    setHolderIndex(aliveIndices[nextPos]);
  };

  const handleQuickPass = () => {
    if (paused || completedRef.current) return;
    if (isSolo) return;
    const holder = seats[holderIndex];
    if (!holder || !holder.contestant.isHuman) return;
    soundEngine.playClick();
    setBanner(`${holder.contestant.name} passed the bomb!`);
    advanceHolder(1, false);
  };

  const handlePowerThrow = () => {
    if (paused || completedRef.current) return;
    const holder = seats[holderIndex];
    if (!holder || !holder.contestant.isHuman) return;

    const hitSweetSpot = Math.abs(needle - 0.5) < 0.16;
    if (isSolo) {
      if (hitSweetSpot) {
        soundEngine.playCollect();
        const nextStreak = soloStreak + 1;
        setSoloStreak(nextStreak);
        if (nextStreak >= 5) {
          setBanner('All 5 fuses defused!');
          finishWithSeats(seats, 125);
        } else {
          setBanner(`Defused! (${nextStreak}/5)`);
          const nf = Math.max(2.6, 5.2 - nextStreak * 0.55);
          setFuseLeft(nf);
          setFuseMax(nf);
        }
      } else {
        soundEngine.playAlarm();
        setBanner('Missed sweet spot! Fuse accelerated!');
        setFuseLeft((f) => Math.max(0.4, f - 1.2));
      }
      return;
    }

    if (hitSweetSpot) {
      soundEngine.playCollect();
      setBanner(`POWER THROW! ${holder.contestant.name} skipped 3 & reversed!`);
      advanceHolder(3, true);
    } else {
      soundEngine.playBump(0.8);
      setBanner(`Fumbled throw! Passed +1`);
      advanceHolder(1, false);
    }
  };

  // Bot auto-pass
  useEffect(() => {
    if (paused || completedRef.current || isSolo) return;
    const holder = seats[holderIndex];
    if (!holder || !holder.alive || holder.contestant.isHuman) return;

    const aliveCount = seats.filter((s) => s.alive).length;
    const delay = aliveCount > 25 ? 190 : aliveCount > 10 ? 340 : 520;
    const timer = window.setTimeout(() => {
      const skip = Math.random() < 0.2 ? 2 : 1;
      const rev = Math.random() < 0.12;
      soundEngine.playClick();
      setBanner(`${holder.contestant.name} tossed it ${rev ? 'backwards!' : 'on!'}`);
      advanceHolder(skip, rev);
    }, delay);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holderIndex, paused, seats, isSolo]);

  // Spacebar shortcut for active human
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setPaused((p) => !p);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (isSolo) handlePowerThrow();
        else handleQuickPass();
      } else if (e.code === 'Enter') {
        e.preventDefault();
        handlePowerThrow();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const aliveSeats = seats.filter((s) => s.alive);
  const currentHolder = seats[holderIndex];
  const isHumanTurn = currentHolder?.contestant.isHuman;
  const heatRatio = 1 - Math.max(0, Math.min(1, fuseLeft / fuseMax));

  // Show a window of up to 12 neighbors around current holder so 100 players stays readable
  const holderAlivePos = aliveSeats.findIndex((s) => s.contestant.id === currentHolder?.contestant.id);
  const visibleSeats: SeatState[] = [];
  if (aliveSeats.length <= 12) {
    visibleSeats.push(...aliveSeats);
  } else {
    for (let offset = -5; offset <= 6; offset++) {
      const idx = (((holderAlivePos + offset) % aliveSeats.length) + aliveSeats.length) % aliveSeats.length;
      visibleSeats.push(aliveSeats[idx]);
    }
  }

  return (
    <div
      className={`relative w-full h-full flex flex-col justify-between p-5 transition-colors duration-150 ${
        blastFlash ? 'bg-rose-950' : 'bg-slate-900'
      } text-white`}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4">
        <div className="bg-slate-800/90 border border-white/10 rounded-xl px-4 py-2">
          <div className="flex items-center gap-3 text-xs text-slate-300">
            <span className="font-semibold text-white">{game.title}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {isSolo ? `Streak ${soloStreak}/5` : `${aliveSeats.length}/${seats.length} Alive`}
            </span>
            {!isSolo && (
              <>
                <span aria-hidden="true">·</span>
                <span>{direction === 1 ? 'Clockwise' : 'Counter-Clockwise'}</span>
              </>
            )}
          </div>
        </div>

        <div className="text-sm font-semibold text-amber-300 text-center">{banner}</div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              soundEngine.playClick();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="w-10 h-10 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center hover:bg-slate-700 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={() => {
              soundEngine.playClick();
              setPaused((p) => !p);
            }}
            aria-label="Pause"
            className="w-10 h-10 rounded-xl bg-slate-800 border border-white/10 flex items-center justify-center hover:bg-slate-700 cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center Bomb & Active Ring */}
      <div className="flex-1 flex flex-col items-center justify-center gap-8 max-w-4xl mx-auto w-full">
        {/* Bomb Core */}
        <div className="relative flex flex-col items-center">
          <div
            className="w-28 h-28 rounded-full flex items-center justify-center border-4 shadow-xl transition-transform"
            style={{
              backgroundColor: heatRatio > 0.65 ? '#E11D48' : '#1E293B',
              borderColor: heatRatio > 0.65 ? '#FDE047' : '#F59E0B',
              transform: `scale(${1 + heatRatio * 0.16})`,
            }}
          >
            <Flame className="w-12 h-12 text-amber-300" />
          </div>
          <div className="mt-3 text-center">
            <div className="text-xs text-slate-400">Currently Holding</div>
            <div className="font-display text-2xl font-bold mt-0.5 flex items-center justify-center gap-2">
              <span
                className="w-3.5 h-3.5 rounded-sm inline-block"
                style={{ backgroundColor: currentHolder?.contestant.color }}
              />
              {currentHolder?.contestant.name}
            </div>
          </div>
        </div>

        {/* Neighbor Seats Strip */}
        {!isSolo && (
          <div className="w-full">
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {visibleSeats.map((s) => {
                const isHolder = s.contestant.id === currentHolder?.contestant.id;
                return (
                  <div
                    key={s.contestant.id}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-transform ${
                      isHolder
                        ? 'bg-rose-600 border-amber-300 text-white scale-105 shadow-md'
                        : 'bg-slate-800 border-white/10 text-slate-200'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: s.contestant.color }}
                    />
                    <span className="truncate max-w-[90px]">{s.contestant.name}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Controls */}
      <div className="max-w-xl mx-auto w-full bg-slate-800/90 border border-white/10 rounded-2xl p-4">
        <div className="flex items-center justify-between text-xs text-slate-300 mb-2">
          <span>{isSolo ? 'Defuse Timing Bar' : 'Power Throw Timing Bar (Green = Skip 3 & Reverse)'}</span>
          <span className="font-mono-num">{isHumanTurn ? 'YOUR TURN' : 'BOT THINKING...'}</span>
        </div>

        <div className="relative h-7 bg-slate-950 rounded-lg overflow-hidden border border-white/10 mb-3">
          <div
            className="absolute top-0 bottom-0 bg-emerald-500/80"
            style={{ left: '34%', width: '32%' }}
          />
          <div
            className="absolute top-0 bottom-0 w-2 bg-white rounded-sm"
            style={{ left: `calc(${needle * 100}% - 4px)` }}
          />
        </div>

        <div className="flex items-center gap-3">
          {!isSolo && (
            <button
              onClick={handleQuickPass}
              disabled={!isHumanTurn}
              className="flex-1 py-3 px-4 rounded-xl bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              Quick Pass +1 (Space)
            </button>
          )}
          <button
            onClick={handlePowerThrow}
            disabled={!isHumanTurn}
            className="flex-1 py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Zap className="w-4 h-4" />
            {isSolo ? 'Defuse Fuse (Space)' : 'Power Throw (Enter)'}
          </button>
        </div>
      </div>

      {paused && (
        <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center p-4 z-20">
          <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 p-6 w-full max-w-sm shadow-xl">
            <h2 className="font-display text-2xl font-bold">Game Paused</h2>
            <p className="text-sm text-slate-600 mt-1">{game.rules}</p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={() => setPaused(false)}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Resume Match
              </button>
              <button
                onClick={resetMatch}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-100 text-slate-900 font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Restart Round
              </button>
              <button
                onClick={onExitToLobby}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Back to Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
