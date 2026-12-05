import React, { useEffect, useRef } from 'react';
import { Play, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { GAMES_CATALOG } from '../data/gamesCatalog';
import {
  ARENA_H,
  ARENA_W,
  Actor,
  ParticlePool,
  createActors,
  drawActor,
  resolveCircleCollisions,
} from '../games/canvas/shared';
import { buildRoster } from '../utils/players';

interface TitleScreenProps {
  muted: boolean;
  onToggleMute: () => void;
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ muted, onToggleMute, onStart }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        soundEngine.playClick();
        onStart();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStart]);

  // Live 100-player celebratory stadium simulation inside its own dedicated arena frame
  useEffect(() => {
    const roster = buildRoster(100, 0);
    const actors: Actor[] = createActors(roster, [], 12);
    const particles = new ParticlePool();

    const cx = ARENA_W * 0.5;
    const cy = ARENA_H * 0.5;
    const rx = ARENA_W * 0.42;
    const ry = ARENA_H * 0.39;

    actors.forEach((a, i) => {
      const angle = (i / 100) * Math.PI * 2;
      const ring = 0.25 + ((i % 6) / 6) * 0.65;
      a.x = cx + Math.cos(angle) * rx * ring;
      a.y = cy + Math.sin(angle) * ry * ring;
      a.aiTargetX = cx + (Math.random() - 0.5) * rx * 1.4;
      a.aiTargetY = cy + (Math.random() - 0.5) * ry * 1.4;
    });

    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      particles.update(dt);

      for (const a of actors) {
        a.aiTimer -= dt;
        a.squashX += (1 - a.squashX) * Math.min(1, dt * 12);
        a.squashY += (1 - a.squashY) * Math.min(1, dt * 12);

        if (a.aiTimer <= 0) {
          a.aiTimer = 0.7 + Math.random() * 1.4;
          const ang = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * 0.88;
          a.aiTargetX = cx + Math.cos(ang) * rx * r;
          a.aiTargetY = cy + Math.sin(ang) * ry * r;
          if (a.z === 0 && Math.random() < 0.25) {
            a.vz = 230;
            a.squashX = 0.8;
            a.squashY = 1.24;
          }
        }

        if (a.z > 0 || a.vz > 0) {
          a.z += a.vz * dt;
          a.vz -= 780 * dt;
          if (a.z <= 0) {
            a.z = 0;
            a.vz = 0;
            a.squashX = 1.18;
            a.squashY = 0.84;
          }
        }

        const dx = a.aiTargetX - a.x;
        const dy = a.aiTargetY - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist > 14) {
          a.facingX = dx / dist;
          a.facingY = dy / dist;
          a.vx += (dx / dist) * 420 * dt;
          a.vy += (dy / dist) * 420 * dt;
        }
        a.vx *= Math.pow(0.015, dt);
        a.vy *= Math.pow(0.015, dt);
        a.x += a.vx * dt;
        a.y += a.vy * dt;

        // Keep actors cleanly inside the stadium turf oval
        const nx = (a.x - cx) / (rx - a.radius);
        const ny = (a.y - cy) / (ry - a.radius);
        const norm = Math.hypot(nx, ny);
        if (norm > 1) {
          a.x = cx + (nx / norm) * (rx - a.radius);
          a.y = cy + (ny / norm) * (ry - a.radius);
        }
      }

      resolveCircleCollisions(actors, 0.9);

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          // Stadium track apron
          ctx.fillStyle = '#E6E2D6';
          ctx.fillRect(0, 0, ARENA_W, ARENA_H);

          // Outer stadium track ring
          ctx.fillStyle = '#D9D3C2';
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx + 52, ry + 48, 0, 0, Math.PI * 2);
          ctx.fill();

          // Lush turf field
          ctx.fillStyle = '#15803D';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx + 12, ry + 12, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Center pitch markings
          ctx.strokeStyle = 'rgba(255,255,255,0.24)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cx, cy - ry - 10);
          ctx.lineTo(cx, cy + ry + 10);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(cx, cy, 105, 0, Math.PI * 2);
          ctx.stroke();

          particles.draw(ctx);
          for (const a of actors) {
            drawActor(ctx, a, false);
          }
        }
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="relative w-full h-full bg-[#F7F5F0] overflow-y-auto lg:overflow-hidden flex flex-col">
      {/* Mute Button top-right */}
      <button
        onClick={() => {
          soundEngine.playClick();
          onToggleMute();
        }}
        aria-label={muted ? 'Unmute sound' : 'Mute sound'}
        className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20 w-11 h-11 rounded-xl bg-white border border-slate-200 text-slate-800 flex items-center justify-center hover:bg-slate-50 shadow-sm transition-colors cursor-pointer"
      >
        {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
      </button>

      {/* Main Split Stage: Unobstructed Copy + Framed Live 100-Player Stadium */}
      <div className="flex-1 w-full max-w-[1360px] mx-auto px-6 sm:px-12 lg:px-14 py-6 sm:py-10 lg:py-0 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
        {/* Left / Top: High-Contrast Copy over Clean Warm Paper */}
        <div className="lg:col-span-5 flex flex-col justify-center pr-10 lg:pr-0">
          <svg
            width="64"
            height="64"
            viewBox="0 0 68 68"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-12 h-12 sm:w-16 sm:h-16 mb-4 sm:mb-6 shrink-0"
            aria-hidden="true"
          >
            <rect x="2" y="2" width="64" height="64" rx="16" fill="#E11D48" />
            <path
              d="M17 44L14 23L26 32L34 17L42 32L54 23L51 44H17Z"
              fill="#FACC15"
              stroke="#0F172A"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <rect x="17" y="47" width="34" height="5" rx="2.5" fill="#FFFFFF" />
          </svg>

          <div className="text-xs sm:text-sm font-bold text-rose-700 tracking-wide uppercase mb-2">
            1 to 100 Players · Offline Mobile Arcade · {GAMES_CATALOG.length} Games
          </div>

          <h1 className="font-display text-4xl sm:text-6xl xl:text-[68px] font-extrabold tracking-tight text-slate-900 leading-[1.03] text-balance">
            Centurion Arcade
          </h1>

          <p className="mt-3 sm:mt-4 text-sm sm:text-lg text-slate-700 leading-relaxed max-w-lg font-medium">
            Come join the Centurion Arcade today and play tons of games offline with up to 100 of
            your friends—across Single-Player runs, Board Brackets, Stickman Brawl, Snake Arena,
            and more.
          </p>

          <div className="mt-6 sm:mt-8 flex items-center gap-4">
            <button
              onClick={() => {
                soundEngine.playClick();
                onStart();
              }}
              className="min-h-[48px] px-7 py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-base shadow-sm inline-flex items-center gap-2.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Enter Arcade
            </button>
          </div>

          <div className="mt-5 sm:mt-7 text-xs sm:text-sm text-slate-600 font-medium">
            Touch Joystick &amp; Action · Or WASD / Arrows &amp; Space · Esc Pause
          </div>
        </div>

        {/* Right / Bottom: Dedicated 100-Player Live Stadium Canvas (never overlaps text) */}
        <div className="lg:col-span-7 flex items-center justify-center">
          <div className="w-full rounded-3xl border border-slate-200/90 bg-[#E6E2D6] shadow-sm overflow-hidden aspect-16/10 lg:aspect-16/11">
            <canvas
              ref={canvasRef}
              width={ARENA_W}
              height={ARENA_H}
              className="w-full h-full block object-cover"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
