import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Play, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';
import { AiDifficulty, Contestant, GameDefinition, RoundResultEntry } from '../../types/game';

interface BrickBreakerGameProps {
  game: GameDefinition;
  contestants: Contestant[];
  aiDifficulty: AiDifficulty;
  muted: boolean;
  onToggleMute: () => void;
  onComplete: (results: RoundResultEntry[]) => void;
  onExitToLobby: () => void;
}

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  color: string;
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

interface Powerup {
  x: number;
  y: number;
  kind: 'wide' | 'multi';
}

const W = 1280;
const H = 720;

function simulateBotScore(aiDifficulty: AiDifficulty): number {
  const base =
    aiDifficulty === 'easy'
      ? 260
      : aiDifficulty === 'medium'
      ? 540
      : aiDifficulty === 'hard'
      ? 860
      : 1200;
  return Math.round(base + Math.random() * 420);
}

export const BrickBreakerGame: React.FC<BrickBreakerGameProps> = ({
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
  const [livesDisplay, setLivesDisplay] = useState(3);
  const [timeLeft, setTimeLeft] = useState(50);
  const [scoresMap, setScoresMap] = useState<Map<number, number>>(() => new Map());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetPaddleXRef = useRef(W / 2);
  const keysRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });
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
          ? Math.max(25, Math.min(180, Math.round(sc / 8)))
          : Math.max(10, Math.round(100 - ((rank - 1) / Math.max(1, n - 1)) * 85)) +
            (rank === 1 ? 20 : 0);
      return {
        contestantId: c.id,
        rank,
        pointsAwarded: pts,
        survived: sc >= 300,
        statLabel: `${sc} pts`,
      };
    });
    soundEngine.playVictory();
    onComplete(results);
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysRef.current.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keysRef.current.right = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysRef.current.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keysRef.current.right = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  useEffect(() => {
    if (waitingPass || !currentHuman) return;
    finishedTurnRef.current = false;

    const brickColors = ['#F43F5E', '#F97316', '#FACC15', '#22C55E', '#38BDF8'];
    const bricks: Brick[] = [];
    const cols = 10;
    const rows = 5;
    const bw = 106;
    const bh = 32;
    const gap = 10;
    const startX = (W - (cols * bw + (cols - 1) * gap)) / 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        bricks.push({
          x: startX + c * (bw + gap),
          y: 96 + r * (bh + gap),
          w: bw,
          h: bh,
          hp: r < 2 ? 2 : 1,
          color: brickColors[r % brickColors.length],
        });
      }
    }

    let paddleX = W / 2;
    let paddleW = 190;
    let wideTimer = 0;
    const paddleY = H - 64;
    let lives = 3;
    let score = 0;
    let elapsed = 0;
    const maxTime = 50;

    let balls: Ball[] = [{ x: W / 2, y: paddleY - 22, vx: 290, vy: -410, r: 12 }];
    const powerups: Powerup[] = [];

    const finishTurn = () => {
      if (finishedTurnRef.current) return;
      finishedTurnRef.current = true;
      const finalSc = Math.round(score);
      const nextMap = new Map(scoresMap);
      nextMap.set(currentHuman.id, finalSc);
      setScoresMap(nextMap);

      window.setTimeout(() => {
        if (humanIdx + 1 < activeRunners.length) {
          setHumanIdx(humanIdx + 1);
          setScoreDisplay(0);
          setLivesDisplay(3);
          setTimeLeft(50);
          setWaitingPass(true);
        } else {
          finalizeRound(nextMap);
        }
      }, 650);
    };

    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;

      if (!finishedTurnRef.current) {
        elapsed += dt;
        wideTimer = Math.max(0, wideTimer - dt);
        paddleW = wideTimer > 0 ? 275 : 190;

        if (isBotShowcase && balls.length > 0) {
          const targetBall = [...balls].sort((a, b) => b.y - a.y)[0];
          const aimJitter =
            aiDifficulty === 'easy' ? 70 : aiDifficulty === 'medium' ? 28 : 10;
          const trackRate =
            aiDifficulty === 'easy' ? 4.5 : aiDifficulty === 'medium' ? 9 : 16;
          const desired = targetBall.x + Math.sin(elapsed * 2.7) * aimJitter;
          targetPaddleXRef.current +=
            (desired - targetPaddleXRef.current) * Math.min(1, dt * trackRate);
        } else {
          if (keysRef.current.left) targetPaddleXRef.current -= 760 * dt;
          if (keysRef.current.right) targetPaddleXRef.current += 760 * dt;
        }
        targetPaddleXRef.current = Math.max(paddleW / 2 + 24, Math.min(W - paddleW / 2 - 24, targetPaddleXRef.current));
        paddleX += (targetPaddleXRef.current - paddleX) * Math.min(1, dt * 20);

        for (let bIdx = balls.length - 1; bIdx >= 0; bIdx--) {
          const b = balls[bIdx];
          b.x += b.vx * dt;
          b.y += b.vy * dt;

          if (b.x - b.r < 24) {
            b.x = 24 + b.r;
            b.vx = Math.abs(b.vx);
            soundEngine.playClick();
          } else if (b.x + b.r > W - 24) {
            b.x = W - 24 - b.r;
            b.vx = -Math.abs(b.vx);
            soundEngine.playClick();
          }
          if (b.y - b.r < 24) {
            b.y = 24 + b.r;
            b.vy = Math.abs(b.vy);
            soundEngine.playClick();
          }

          // Paddle bounce
          if (
            b.vy > 0 &&
            b.y + b.r >= paddleY - 10 &&
            b.y - b.r <= paddleY + 12 &&
            b.x >= paddleX - paddleW / 2 - 10 &&
            b.x <= paddleX + paddleW / 2 + 10
          ) {
            const hitRatio = (b.x - paddleX) / (paddleW / 2);
            const speed = Math.min(640, Math.hypot(b.vx, b.vy) * 1.015);
            const ang = hitRatio * 1.05 - Math.PI / 2;
            b.vx = Math.cos(ang) * speed;
            b.vy = Math.sin(ang) * speed;
            b.y = paddleY - 10 - b.r;
            soundEngine.playBump(0.8);
          }

          // Brick hit
          for (let k = bricks.length - 1; k >= 0; k--) {
            const br = bricks[k];
            if (b.x + b.r > br.x && b.x - b.r < br.x + br.w && b.y + b.r > br.y && b.y - b.r < br.y + br.h) {
              const overlapX = Math.min(b.x + b.r - br.x, br.x + br.w - (b.x - b.r));
              const overlapY = Math.min(b.y + b.r - br.y, br.y + br.h - (b.y - b.r));
              if (overlapX < overlapY) b.vx = -b.vx;
              else b.vy = -b.vy;

              br.hp -= 1;
              score += 25;
              if (br.hp <= 0) {
                score += 25;
                soundEngine.playCollect();
                if (Math.random() < 0.18) {
                  powerups.push({
                    x: br.x + br.w / 2,
                    y: br.y + br.h / 2,
                    kind: Math.random() < 0.5 ? 'wide' : 'multi',
                  });
                }
                bricks.splice(k, 1);
              } else {
                soundEngine.playClick();
              }
              break;
            }
          }

          if (b.y > H + 30) {
            balls.splice(bIdx, 1);
          }
        }

        if (balls.length === 0) {
          lives -= 1;
          setLivesDisplay(lives);
          soundEngine.playAlarm();
          if (lives <= 0) {
            finishTurn();
          } else {
            balls = [{ x: paddleX, y: paddleY - 24, vx: 260 * (Math.random() < 0.5 ? 1 : -1), vy: -420, r: 12 }];
          }
        }

        for (let i = powerups.length - 1; i >= 0; i--) {
          const p = powerups[i];
          p.y += 180 * dt;
          if (
            p.y + 14 >= paddleY - 10 &&
            p.y - 14 <= paddleY + 12 &&
            Math.abs(p.x - paddleX) <= paddleW / 2 + 12
          ) {
            soundEngine.playCollect();
            if (p.kind === 'wide') {
              wideTimer = 8;
            } else if (balls.length < 5 && balls[0]) {
              const base = balls[0];
              balls.push(
                { x: base.x, y: base.y, vx: base.vx + 130, vy: -Math.abs(base.vy), r: 12 },
                { x: base.x, y: base.y, vx: base.vx - 130, vy: -Math.abs(base.vy), r: 12 }
              );
            }
            powerups.splice(i, 1);
          } else if (p.y > H + 20) {
            powerups.splice(i, 1);
          }
        }

        setScoreDisplay(Math.round(score));
        setTimeLeft(Math.max(0, Math.ceil(maxTime - elapsed)));

        if (bricks.length === 0) {
          score += 250 + lives * 60;
          setScoreDisplay(Math.round(score));
          finishTurn();
        } else if (elapsed >= maxTime) {
          finishTurn();
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, W, H);

        // Arena frame
        ctx.strokeStyle = '#4F46E5';
        ctx.lineWidth = 4;
        ctx.strokeRect(20, 20, W - 40, H - 30);

        for (const br of bricks) {
          ctx.fillStyle = br.color;
          ctx.globalAlpha = br.hp === 2 ? 1 : 0.78;
          ctx.beginPath();
          ctx.roundRect(br.x, br.y, br.w, br.h, 8);
          ctx.fill();
          ctx.globalAlpha = 1;
          if (br.hp === 2) {
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        }

        for (const p of powerups) {
          ctx.fillStyle = p.kind === 'wide' ? '#22C55E' : '#FACC15';
          ctx.beginPath();
          ctx.roundRect(p.x - 18, p.y - 12, 36, 24, 8);
          ctx.fill();
          ctx.fillStyle = '#0F172A';
          ctx.font = '800 11px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(p.kind === 'wide' ? 'WIDE' : '3X', p.x, p.y + 4);
        }

        // Paddle
        ctx.fillStyle = currentHuman.color;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(paddleX - paddleW / 2, paddleY - 10, paddleW, 20, 10);
        ctx.fill();
        ctx.stroke();

        // Balls
        for (const b of balls) {
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingPass, humanIdx]);

  const mapPointerToX = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / rect.width;
    targetPaddleXRef.current = (clientX - rect.left) * scaleX;
  };

  return (
    <div
      className="relative w-full h-full bg-slate-950 flex flex-col overflow-hidden select-none"
      onPointerDown={(e) => {
        if (!waitingPass && !isBotShowcase) mapPointerToX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (!waitingPass && !isBotShowcase && (e.buttons > 0 || e.pointerType === 'touch')) {
          mapPointerToX(e.clientX);
        }
      }}
    >
      <canvas ref={canvasRef} width={W} height={H} className="w-full h-full object-contain touch-none" />

      <div className="pointer-events-none absolute top-0 left-0 right-0 p-3 sm:p-5 flex items-center justify-between gap-3">
        <div className="bg-slate-900/85 border border-white/15 rounded-xl px-3.5 py-2 text-white">
          <div className="text-xs text-slate-300">
            {game.title} · {isBotShowcase ? `Watching AI: ${currentHuman?.name}` : currentHuman?.name ?? 'Player'} · Lives: {livesDisplay}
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

      {!waitingPass && (
        <div className="pointer-events-none absolute bottom-3 left-0 right-0 text-center text-xs text-slate-300/85">
          {isBotShowcase
            ? `Spectating AI showcase (${contestants.length} bots competing)`
            : 'Drag finger across screen (or A/D / Arrows) to steer paddle'}
        </div>
      )}

      {waitingPass && currentHuman && (
        <div
          className="absolute inset-0 bg-slate-950/85 flex items-center justify-center p-5 z-20"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="bg-white text-slate-900 rounded-3xl p-6 max-w-sm w-full text-center shadow-2xl">
            <Smartphone className="w-10 h-10 text-violet-600 mx-auto mb-3" />
            <h2 className="font-display text-2xl font-bold">Pass Phone to {currentHuman.name}</h2>
            <p className="text-xs text-slate-500 mt-1">
              Drag to bounce the energy ball and smash all prism bricks!
            </p>
            <button
              onClick={() => {
                soundEngine.playClick();
                setWaitingPass(false);
              }}
              className="mt-5 w-full h-12 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Start Breaking!
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
