import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Play, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';
import { AiDifficulty, Contestant, GameDefinition, RoundResultEntry } from '../../types/game';

interface EndlessRunnerGameProps {
  game: GameDefinition;
  contestants: Contestant[];
  aiDifficulty: AiDifficulty;
  muted: boolean;
  onToggleMute: () => void;
  onComplete: (results: RoundResultEntry[]) => void;
  onExitToLobby: () => void;
}

interface Obstacle {
  x: number;
  w: number;
  h: number;
  y: number;
  kind: 'spike' | 'drone';
}

interface Coin {
  x: number;
  y: number;
  r: number;
  collected: boolean;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
}

const W = 1280;
const H = 720;
const GROUND_Y = 560;

function simulateBotScore(aiDifficulty: AiDifficulty): number {
  const base =
    aiDifficulty === 'easy'
      ? 350
      : aiDifficulty === 'medium'
      ? 720
      : aiDifficulty === 'hard'
      ? 1120
      : 1520;
  return Math.round(base + Math.random() * 480);
}

export const EndlessRunnerGame: React.FC<EndlessRunnerGameProps> = ({
  game,
  contestants,
  aiDifficulty,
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
  const [scoreDisplay, setScoreDisplay] = useState(0);
  const [timeLeft, setTimeLeft] = useState(40);
  const [scoresMap, setScoresMap] = useState<Map<number, number>>(() => new Map());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const jumpQueuedRef = useRef(false);
  const finishedTurnRef = useRef(false);

  const currentHuman = activeRunners[humanIdx];

  const finalizeRound = (finalScores: Map<number, number>) => {
    contestants.forEach((c) => {
      if (!c.isHuman && !finalScores.has(c.id)) {
        finalScores.set(c.id, simulateBotScore(aiDifficulty));
      }
    });
    const sorted = [...contestants].sort(
      (a, b) => (finalScores.get(b.id) ?? 0) - (finalScores.get(a.id) ?? 0)
    );
    const n = sorted.length;
    const results: RoundResultEntry[] = sorted.map((c, idx) => {
      const rank = idx + 1;
      const sc = finalScores.get(c.id) ?? 0;
      const pts =
        n === 1
          ? Math.max(25, Math.min(180, Math.round(sc / 10)))
          : Math.max(10, Math.round(100 - ((rank - 1) / Math.max(1, n - 1)) * 85)) +
            (rank === 1 ? 20 : 0);
      return {
        contestantId: c.id,
        rank,
        pointsAwarded: pts,
        survived: sc >= 400,
        statLabel: `${sc} pts`,
      };
    });
    soundEngine.playVictory();
    onComplete(results);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        jumpQueuedRef.current = true;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (waitingPass || !currentHuman) return;
    finishedTurnRef.current = false;

    let rafId = 0;
    let last = performance.now();
    let elapsed = 0;
    const maxTime = 40;
    let speed = 420;
    let playerY = GROUND_Y;
    let playerVy = 0;
    let jumpsUsed = 0;
    let score = 0;
    let shake = 0;
    let obsTimer = 0.9;
    let coinTimer = 0.6;
    const obstacles: Obstacle[] = [];
    const coins: Coin[] = [];
    const particles: BurstParticle[] = [];

    const spawnBurst = (x: number, y: number, color: string, count = 10) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 80 + Math.random() * 190;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color,
          life: 0.4,
          maxLife: 0.4,
        });
      }
    };

    const endRun = (crashed: boolean) => {
      if (finishedTurnRef.current) return;
      finishedTurnRef.current = true;
      if (crashed) {
        soundEngine.playEliminate();
      } else {
        soundEngine.playCollect();
      }
      const finalSc = Math.round(score);
      const nextMap = new Map(scoresMap);
      nextMap.set(currentHuman.id, finalSc);
      setScoresMap(nextMap);

      window.setTimeout(() => {
        if (humanIdx + 1 < activeRunners.length) {
          setHumanIdx(humanIdx + 1);
          setScoreDisplay(0);
          setTimeLeft(40);
          setWaitingPass(true);
        } else {
          finalizeRound(nextMap);
        }
      }, 650);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.045, (now - last) / 1000);
      last = now;

      if (!finishedTurnRef.current) {
        elapsed += dt;
        speed = 420 + Math.min(440, elapsed * 13);
        score += dt * 28;
        shake = Math.max(0, shake - dt * 24);

        if (isBotShowcase) {
          const reactionDist =
            aiDifficulty === 'easy'
              ? 125
              : aiDifficulty === 'medium'
              ? 165
              : aiDifficulty === 'hard'
              ? 195
              : 220;
          const upcoming = obstacles.find((o) => o.x > 225 && o.x < 240 + reactionDist);
          if (upcoming) {
            const needJump =
              upcoming.kind === 'spike' ||
              (upcoming.kind === 'drone' && upcoming.y > GROUND_Y - 145);
            if (needJump && playerY >= GROUND_Y - 6) {
              const reactChance = aiDifficulty === 'easy' ? 0.72 : 0.96;
              if (Math.random() < reactChance) jumpQueuedRef.current = true;
            }
          }
        }

        if (jumpQueuedRef.current) {
          jumpQueuedRef.current = false;
          if (jumpsUsed < 2) {
            playerVy = jumpsUsed === 0 ? -690 : -610;
            jumpsUsed += 1;
            soundEngine.playJump();
            spawnBurst(240, playerY - 10, '#38BDF8', 7);
          }
        }

        playerVy += 1950 * dt;
        playerY += playerVy * dt;
        if (playerY >= GROUND_Y) {
          playerY = GROUND_Y;
          playerVy = 0;
          jumpsUsed = 0;
        }

        obsTimer -= dt;
        if (obsTimer <= 0) {
          const isDrone = elapsed > 6 && Math.random() < 0.35;
          obstacles.push({
            x: W + 60,
            w: isDrone ? 54 : 38 + Math.random() * 22,
            h: isDrone ? 38 : 48 + Math.random() * 36,
            y: isDrone ? GROUND_Y - 125 - Math.random() * 65 : GROUND_Y,
            kind: isDrone ? 'drone' : 'spike',
          });
          obsTimer = Math.max(0.68, 1.48 - elapsed * 0.018) + Math.random() * 0.45;
        }

        coinTimer -= dt;
        if (coinTimer <= 0) {
          const baseY = GROUND_Y - (Math.random() < 0.5 ? 55 : 155);
          for (let k = 0; k < 3; k++) {
            coins.push({ x: W + 50 + k * 48, y: baseY - (k === 1 ? 18 : 0), r: 14, collected: false });
          }
          coinTimer = 1.45 + Math.random() * 0.8;
        }

        const px = 240;
        const pTop = playerY - 56;
        const pBottom = playerY;
        const pLeft = px - 18;
        const pRight = px + 18;

        for (let i = obstacles.length - 1; i >= 0; i--) {
          const o = obstacles[i];
          o.x -= speed * dt;
          if (o.x + o.w < -40) {
            obstacles.splice(i, 1);
            continue;
          }
          const oTop = o.kind === 'spike' ? o.y - o.h : o.y - o.h / 2;
          const oBottom = o.kind === 'spike' ? o.y : o.y + o.h / 2;
          if (pRight > o.x + 6 && pLeft < o.x + o.w - 6 && pBottom > oTop + 6 && pTop < oBottom - 6) {
            shake = 14;
            spawnBurst(px, playerY - 28, '#F43F5E', 18);
            endRun(true);
            break;
          }
        }

        for (let i = coins.length - 1; i >= 0; i--) {
          const c = coins[i];
          c.x -= speed * dt;
          if (c.x < -30 || c.collected) {
            coins.splice(i, 1);
            continue;
          }
          if (Math.hypot(c.x - px, c.y - (playerY - 28)) < 38) {
            c.collected = true;
            score += 35;
            soundEngine.playCollect();
            spawnBurst(c.x, c.y, '#FACC15', 8);
          }
        }

        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.life -= dt;
          if (pt.life <= 0) {
            particles.splice(i, 1);
            continue;
          }
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
        }

        setScoreDisplay(Math.round(score));
        setTimeLeft(Math.max(0, Math.ceil(maxTime - elapsed)));

        if (elapsed >= maxTime) {
          score += 150;
          setScoreDisplay(Math.round(score));
          endRun(false);
        }
      }

      // Draw frame
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        if (shake > 0) {
          ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        }
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, '#090D16');
        grad.addColorStop(1, '#1E293B');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        // Parallax skyline silhouettes
        ctx.fillStyle = '#0F172A';
        const scroll = (elapsed * 90) % 240;
        for (let x = -scroll; x < W + 240; x += 120) {
          const bh = 160 + ((Math.abs(Math.floor((x + scroll) / 120)) * 73) % 140);
          ctx.fillRect(x, GROUND_Y - bh, 96, bh);
        }

        // Ground track
        ctx.fillStyle = '#0284C7';
        ctx.fillRect(0, GROUND_Y, W, 6);
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, GROUND_Y + 6, W, H - GROUND_Y);

        // Coins
        for (const c of coins) {
          if (c.collected) continue;
          ctx.fillStyle = '#FACC15';
          ctx.strokeStyle = '#854D0E';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Obstacles
        for (const o of obstacles) {
          if (o.kind === 'spike') {
            ctx.fillStyle = '#E11D48';
            ctx.beginPath();
            ctx.moveTo(o.x, o.y);
            ctx.lineTo(o.x + o.w / 2, o.y - o.h);
            ctx.lineTo(o.x + o.w, o.y);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#FDA4AF';
            ctx.lineWidth = 2;
            ctx.stroke();
          } else {
            ctx.fillStyle = '#F97316';
            ctx.strokeStyle = '#FEF08A';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.roundRect(o.x, o.y - o.h / 2, o.w, o.h, 10);
            ctx.fill();
            ctx.stroke();
          }
        }

        // Runner character
        ctx.save();
        ctx.translate(240, playerY - 28);
        ctx.fillStyle = currentHuman.color;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-20, -28, 40, 56, 12);
        ctx.fill();
        ctx.stroke();

        // Visor eyes
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(2, -16, 14, 9);
        ctx.restore();

        // Particles
        for (const pt of particles) {
          ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingPass, humanIdx]);

  return (
    <div
      className="relative w-full h-full bg-slate-950 flex flex-col overflow-hidden select-none"
      onPointerDown={() => {
        if (!waitingPass && !isBotShowcase) jumpQueuedRef.current = true;
      }}
    >
      <canvas ref={canvasRef} width={W} height={H} className="w-full h-full object-contain touch-none" />

      {/* Top HUD */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 p-3 sm:p-5 flex items-center justify-between gap-3">
        <div className="bg-slate-900/85 border border-white/15 rounded-xl px-3.5 py-2 text-white">
          <div className="text-xs text-slate-300">
            {game.title} · {isBotShowcase ? `Watching AI: ${currentHuman?.name}` : currentHuman?.name ?? 'Runner'}
          </div>
          <div className="font-mono-num text-xl font-bold text-amber-300">{scoreDisplay} pts</div>
        </div>

        <div className="bg-slate-900/90 border border-white/15 rounded-xl px-4 py-1.5 text-white font-mono-num text-xl font-bold">
          {timeLeft}s
        </div>

        <div
          className="pointer-events-auto flex items-center gap-2"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {isBotShowcase && (
            <button
              onClick={() => {
                soundEngine.playClick();
                finishedTurnRef.current = true;
                finalizeRound(new Map());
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
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900/85 border border-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={() => {
              soundEngine.playClick();
              onExitToLobby();
            }}
            className="min-h-[44px] px-3 rounded-xl bg-slate-900/85 border border-white/15 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Exit
          </button>
        </div>
      </div>

      {/* Bottom Tap Prompt */}
      {!waitingPass && (
        <div className="pointer-events-none absolute bottom-4 left-0 right-0 text-center text-xs text-slate-300/85">
          {isBotShowcase
            ? `Spectating AI showcase run (${contestants.length} bots competing)`
            : 'Tap anywhere or press Space to Jump & Double-Jump'}
        </div>
      )}

      {waitingPass && currentHuman && (
        <div
          className="absolute inset-0 bg-slate-950/85 flex items-center justify-center p-5 z-20"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="bg-white text-slate-900 rounded-3xl p-6 max-w-sm w-full text-center shadow-2xl">
            <Smartphone className="w-10 h-10 text-sky-600 mx-auto mb-3" />
            <h2 className="font-display text-2xl font-bold">Pass Phone to {currentHuman.name}</h2>
            <p className="text-xs text-slate-500 mt-1">
              Tap anywhere to jump &amp; double-jump over skyline hazards!
            </p>
            <button
              onClick={() => {
                soundEngine.playClick();
                setWaitingPass(false);
              }}
              className="mt-5 w-full h-12 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Start Run!
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
