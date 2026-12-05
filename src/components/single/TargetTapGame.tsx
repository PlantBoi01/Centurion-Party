import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Play, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';
import { AiDifficulty, Contestant, GameDefinition, RoundResultEntry } from '../../types/game';

interface TargetTapGameProps {
  game: GameDefinition;
  contestants: Contestant[];
  aiDifficulty: AiDifficulty;
  muted: boolean;
  onToggleMute: () => void;
  onComplete: (results: RoundResultEntry[]) => void;
  onExitToLobby: () => void;
}

interface TargetItem {
  id: number;
  x: number;
  y: number;
  r: number;
  kind: 'bullseye' | 'gold' | 'decoy';
  life: number;
  maxLife: number;
}

interface PopText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const W = 1280;
const H = 720;

function simulateBotScore(aiDifficulty: AiDifficulty): number {
  const base =
    aiDifficulty === 'easy'
      ? 240
      : aiDifficulty === 'medium'
      ? 520
      : aiDifficulty === 'hard'
      ? 840
      : 1180;
  return Math.round(base + Math.random() * 360);
}

export const TargetTapGame: React.FC<TargetTapGameProps> = ({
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
  const [comboDisplay, setComboDisplay] = useState(1);
  const [timeLeft, setTimeLeft] = useState(30);
  const [scoresMap, setScoresMap] = useState<Map<number, number>>(() => new Map());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetsRef = useRef<TargetItem[]>([]);
  const popsRef = useRef<PopText[]>([]);
  const scoreRef = useRef(0);
  const comboRef = useRef(1);
  const shakeRef = useRef(0);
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
          ? Math.max(25, Math.min(180, Math.round(sc / 7)))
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
    if (waitingPass || !currentHuman) return;
    finishedTurnRef.current = false;
    targetsRef.current = [];
    popsRef.current = [];
    scoreRef.current = 0;
    comboRef.current = 1;
    shakeRef.current = 0;

    let elapsed = 0;
    const duration = 30;
    let spawnTimer = 0.2;
    let botTapTimer = 0.55;
    let nextId = 1;
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.045, (now - last) / 1000);
      last = now;

      if (!finishedTurnRef.current) {
        elapsed += dt;
        shakeRef.current = Math.max(0, shakeRef.current - dt * 26);

        spawnTimer -= dt;
        if (spawnTimer <= 0 && targetsRef.current.length < 7) {
          const roll = Math.random();
          const kind: TargetItem['kind'] =
            roll < 0.22 ? 'decoy' : roll < 0.38 ? 'gold' : 'bullseye';
          const maxLife = kind === 'gold' ? 1.3 : kind === 'decoy' ? 2.1 : 1.85;
          targetsRef.current.push({
            id: nextId++,
            x: 130 + Math.random() * (W - 260),
            y: 140 + Math.random() * (H - 250),
            r: kind === 'gold' ? 38 : 48,
            kind,
            life: maxLife,
            maxLife,
          });
          spawnTimer = Math.max(0.32, 0.72 - elapsed * 0.012);
        }

        if (isBotShowcase && targetsRef.current.length > 0) {
          botTapTimer -= dt;
          if (botTapTimer <= 0) {
            const interval =
              aiDifficulty === 'easy'
                ? 0.72
                : aiDifficulty === 'medium'
                ? 0.45
                : aiDifficulty === 'hard'
                ? 0.3
                : 0.2;
            botTapTimer = interval;
            const validTargets = targetsRef.current.filter((t) => t.kind !== 'decoy');
            const pick =
              aiDifficulty === 'easy' && Math.random() < 0.14
                ? targetsRef.current[0]
                : validTargets.find((t) => t.kind === 'gold') ?? validTargets[0];
            if (pick) {
              const idx = targetsRef.current.indexOf(pick);
              if (idx !== -1) {
                if (pick.kind === 'decoy') {
                  scoreRef.current = Math.max(0, scoreRef.current - 40);
                  comboRef.current = 1;
                  shakeRef.current = 10;
                  soundEngine.playAlarm();
                  popsRef.current.push({ x: pick.x, y: pick.y, text: '-40 DECOY!', color: '#FB7185', life: 0.65 });
                } else {
                  const pts = (pick.kind === 'gold' ? 50 : 20) * comboRef.current;
                  scoreRef.current += pts;
                  comboRef.current = Math.min(6, comboRef.current + 1);
                  soundEngine.playCollect();
                  popsRef.current.push({
                    x: pick.x,
                    y: pick.y,
                    text: `+${pts}`,
                    color: pick.kind === 'gold' ? '#FACC15' : '#38BDF8',
                    life: 0.65,
                  });
                }
                setScoreDisplay(Math.round(scoreRef.current));
                setComboDisplay(comboRef.current);
                targetsRef.current.splice(idx, 1);
              }
            }
          }
        }

        for (let i = targetsRef.current.length - 1; i >= 0; i--) {
          targetsRef.current[i].life -= dt;
          if (targetsRef.current[i].life <= 0) {
            if (targetsRef.current[i].kind === 'bullseye') {
              comboRef.current = 1;
              setComboDisplay(1);
            }
            targetsRef.current.splice(i, 1);
          }
        }

        for (let i = popsRef.current.length - 1; i >= 0; i--) {
          popsRef.current[i].life -= dt;
          popsRef.current[i].y -= 50 * dt;
          if (popsRef.current[i].life <= 0) popsRef.current.splice(i, 1);
        }

        setTimeLeft(Math.max(0, Math.ceil(duration - elapsed)));

        if (elapsed >= duration) {
          finishedTurnRef.current = true;
          const finalSc = Math.max(0, Math.round(scoreRef.current));
          const nextMap = new Map(scoresMap);
          nextMap.set(currentHuman.id, finalSc);
          setScoresMap(nextMap);
          window.setTimeout(() => {
            if (humanIdx + 1 < activeRunners.length) {
              setHumanIdx(humanIdx + 1);
              setScoreDisplay(0);
              setComboDisplay(1);
              setTimeLeft(30);
              setWaitingPass(true);
            } else {
              finalizeRound(nextMap);
            }
          }, 550);
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        if (shakeRef.current > 0) {
          ctx.translate(
            (Math.random() - 0.5) * shakeRef.current,
            (Math.random() - 0.5) * shakeRef.current
          );
        }

        ctx.fillStyle = '#18181B';
        ctx.fillRect(0, 0, W, H);

        // Subtle range grid
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        for (let x = 80; x < W; x += 80) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
          ctx.stroke();
        }
        for (let y = 80; y < H; y += 80) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
          ctx.stroke();
        }

        for (const t of targetsRef.current) {
          const ratio = Math.max(0.25, t.life / t.maxLife);
          const rad = t.r * (0.55 + ratio * 0.45);
          if (t.kind === 'decoy') {
            ctx.fillStyle = '#DC2626';
            ctx.strokeStyle = '#FCA5A5';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(t.x, t.y, rad, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // Red X
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(t.x - rad * 0.4, t.y - rad * 0.4);
            ctx.lineTo(t.x + rad * 0.4, t.y + rad * 0.4);
            ctx.moveTo(t.x + rad * 0.4, t.y - rad * 0.4);
            ctx.lineTo(t.x - rad * 0.4, t.y + rad * 0.4);
            ctx.stroke();
          } else if (t.kind === 'gold') {
            ctx.fillStyle = '#FACC15';
            ctx.strokeStyle = '#FEF08A';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(t.x, t.y, rad, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#854D0E';
            ctx.font = '800 18px "Bricolage Grotesque", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('2X', t.x, t.y + 6);
          } else {
            ctx.fillStyle = '#0EA5E9';
            ctx.beginPath();
            ctx.arc(t.x, t.y, rad, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(t.x, t.y, rad * 0.62, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#E11D48';
            ctx.beginPath();
            ctx.arc(t.x, t.y, rad * 0.28, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        for (const p of popsRef.current) {
          ctx.globalAlpha = Math.max(0, p.life / 0.65);
          ctx.fillStyle = p.color;
          ctx.font = '800 22px "Bricolage Grotesque", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(p.text, p.x, p.y);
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

  const handleTapCanvas = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (waitingPass || finishedTurnRef.current || isBotShowcase) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    // Account for object-contain scaling
    const scale = Math.min(rect.width / W, rect.height / H);
    const renderedW = W * scale;
    const renderedH = H * scale;
    const offsetX = rect.left + (rect.width - renderedW) / 2;
    const offsetY = rect.top + (rect.height - renderedH) / 2;
    const cx = (e.clientX - offsetX) / scale;
    const cy = (e.clientY - offsetY) / scale;

    for (let i = targetsRef.current.length - 1; i >= 0; i--) {
      const t = targetsRef.current[i];
      const hitRadius = t.r + 16;
      if (Math.hypot(cx - t.x, cy - t.y) <= hitRadius) {
        if (t.kind === 'decoy') {
          scoreRef.current = Math.max(0, scoreRef.current - 40);
          comboRef.current = 1;
          shakeRef.current = 12;
          soundEngine.playAlarm();
          popsRef.current.push({ x: t.x, y: t.y, text: '-40 DECOY!', color: '#FB7185', life: 0.65 });
        } else {
          const pts = (t.kind === 'gold' ? 50 : 20) * comboRef.current;
          scoreRef.current += pts;
          comboRef.current = Math.min(6, comboRef.current + 1);
          soundEngine.playCollect();
          popsRef.current.push({
            x: t.x,
            y: t.y,
            text: `+${pts}`,
            color: t.kind === 'gold' ? '#FACC15' : '#38BDF8',
            life: 0.65,
          });
        }
        setScoreDisplay(Math.round(scoreRef.current));
        setComboDisplay(comboRef.current);
        targetsRef.current.splice(i, 1);
        return;
      }
    }
  };

  return (
    <div className="relative w-full h-full bg-zinc-950 flex flex-col overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        onPointerDown={handleTapCanvas}
        className="w-full h-full object-contain touch-none cursor-crosshair"
      />

      <div className="pointer-events-none absolute top-0 left-0 right-0 p-3 sm:p-5 flex items-center justify-between gap-3">
        <div className="bg-zinc-900/90 border border-white/15 rounded-xl px-3.5 py-2 text-white">
          <div className="text-xs text-zinc-300">
            {game.title} · {isBotShowcase ? `Watching AI: ${currentHuman?.name}` : currentHuman?.name ?? 'Shooter'} · {comboDisplay}x Combo
          </div>
          <div className="font-mono-num text-xl font-bold text-amber-300">{scoreDisplay} pts</div>
        </div>

        <div className="bg-zinc-900/90 border border-white/15 rounded-xl px-4 py-1.5 text-white font-mono-num text-xl font-bold">
          {timeLeft}s
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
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
            className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-900/90 border border-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={() => {
              soundEngine.playClick();
              onExitToLobby();
            }}
            className="min-h-[44px] px-3 rounded-xl bg-zinc-900/90 border border-white/15 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Exit
          </button>
        </div>
      </div>

      {!waitingPass && (
        <div className="pointer-events-none absolute bottom-3 left-0 right-0 text-center text-xs text-zinc-300/85">
          {isBotShowcase
            ? `Spectating AI showcase (${contestants.length} bots competing)`
            : 'Tap blue bullseyes & gold 2X discs · Avoid red X decoys!'}
        </div>
      )}

      {waitingPass && currentHuman && (
        <div className="absolute inset-0 bg-zinc-950/85 flex items-center justify-center p-5 z-20">
          <div className="bg-white text-slate-900 rounded-3xl p-6 max-w-sm w-full text-center shadow-2xl">
            <Smartphone className="w-10 h-10 text-orange-600 mx-auto mb-3" />
            <h2 className="font-display text-2xl font-bold">Pass Phone to {currentHuman.name}</h2>
            <p className="text-xs text-slate-500 mt-1">
              Pop bullseyes fast for combo streaks—skip the red X decoys!
            </p>
            <button
              onClick={() => {
                soundEngine.playClick();
                setWaitingPass(false);
              }}
              className="mt-5 w-full h-12 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Start 30s Sprint!
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
