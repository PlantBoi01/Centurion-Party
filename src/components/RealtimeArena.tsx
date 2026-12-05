import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Pause, Play, RotateCcw, Smartphone, Volume2, VolumeX, Zap } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import {
  BumperRingEngine,
  LaserSweeperEngine,
  MinigameHudSnapshot,
  RealtimeMinigameEngine,
  SentinelDashEngine,
  TileDropEngine,
} from '../games/canvas/enginesPart1';
import {
  ColorDashEngine,
  CrownKeepersEngine,
  MeteorShowerEngine,
  TugOfChaosEngine,
} from '../games/canvas/enginesPart2';
import { SnakeArenaEngine, StickmanBrawlEngine } from '../games/canvas/enginesPart3';
import { ARENA_H, ARENA_W, InputController } from '../games/canvas/shared';
import {
  AiDifficulty,
  ArenaMapId,
  Contestant,
  CustomTeam,
  GameDefinition,
  GameId,
  MobileControlMode,
  RoundResultEntry,
  TeamMode,
} from '../types/game';
import { getTeamMeta } from '../utils/players';

interface RealtimeArenaProps {
  game: GameDefinition;
  mapId: ArenaMapId;
  mobileControlMode: MobileControlMode;
  aiDifficulty: AiDifficulty;
  teamMode: TeamMode;
  customTeams?: CustomTeam[];
  contestants: Contestant[];
  muted: boolean;
  onToggleMute: () => void;
  onComplete: (results: RoundResultEntry[]) => void;
  onExitToLobby: () => void;
}

function createEngine(gameId: GameId, mapId: ArenaMapId): RealtimeMinigameEngine {
  switch (gameId) {
    case 'stickman-brawl':
      return new StickmanBrawlEngine(mapId);
    case 'snake-arena':
      return new SnakeArenaEngine(mapId);
    case 'tile-drop':
      return new TileDropEngine();
    case 'laser-sweeper':
      return new LaserSweeperEngine();
    case 'red-light':
      return new SentinelDashEngine();
    case 'bumper-ring':
      return new BumperRingEngine();
    case 'meteor-shower':
      return new MeteorShowerEngine();
    case 'crown-keepers':
      return new CrownKeepersEngine();
    case 'color-dash':
      return new ColorDashEngine();
    case 'tug-of-chaos':
    default:
      return new TugOfChaosEngine();
  }
}

interface TouchPadProps {
  slot: number;
  label: string;
  color: string;
  actionLabel: string;
  compact?: boolean;
  inputRef: React.MutableRefObject<InputController>;
}

const TouchPadCluster: React.FC<TouchPadProps> = ({
  slot,
  label,
  color,
  actionLabel,
  compact = false,
  inputRef,
}) => {
  const joyRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });
  const [pressed, setPressed] = useState(false);

  const updateStick = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.42;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    setKnob({ x: dx, y: dy, active: true });
    inputRef.current.setVirtualMove(dx / maxR, dy / maxR, slot);
  };

  const resetStick = () => {
    setKnob({ x: 0, y: 0, active: false });
    inputRef.current.setVirtualMove(0, 0, slot);
  };

  return (
    <div className="pointer-events-auto flex items-center gap-2">
      <div
        ref={joyRef}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (knob.active) updateStick(e.clientX, e.clientY);
        }}
        onPointerUp={resetStick}
        onPointerCancel={resetStick}
        className={`relative rounded-full bg-slate-900/60 border-2 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing ${
          compact ? 'w-20 h-20' : 'w-24 h-24 sm:w-28 sm:h-28'
        }`}
        style={{ borderColor: color }}
        aria-label={`${label} Joystick`}
      >
        <span
          className="absolute -top-2.5 px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
          style={{ backgroundColor: color }}
        >
          {label}
        </span>
        <div
          className={`rounded-full bg-white/90 border-2 border-slate-900 shadow-md ${
            compact ? 'w-8 h-8' : 'w-10 h-10 sm:w-11 sm:h-11'
          }`}
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>

      <button
        type="button"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setPressed(true);
          inputRef.current.setVirtualActionHeld(true, slot);
        }}
        onPointerUp={() => {
          setPressed(false);
          inputRef.current.setVirtualActionHeld(false, slot);
        }}
        onPointerCancel={() => {
          setPressed(false);
          inputRef.current.setVirtualActionHeld(false, slot);
        }}
        className={`rounded-full border-2 border-white/40 text-white font-display font-bold flex flex-col items-center justify-center shadow-lg touch-none transition-transform cursor-pointer ${
          compact ? 'w-16 h-16 text-xs' : 'w-20 h-20 text-xs sm:text-sm'
        } ${pressed ? 'scale-92 brightness-110' : ''}`}
        style={{ backgroundColor: color }}
      >
        <Zap className="w-4 h-4" />
        <span>{actionLabel}</span>
      </button>
    </div>
  );
};

export const RealtimeArena: React.FC<RealtimeArenaProps> = ({
  game,
  mapId,
  mobileControlMode,
  aiDifficulty,
  teamMode,
  customTeams = [],
  contestants,
  muted,
  onToggleMute,
  onComplete,
  onExitToLobby,
}) => {
  const effectiveTeamMode: TeamMode = game.supportsTeams ? teamMode : 'ffa';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<InputController>(new InputController());
  const engineRef = useRef<RealtimeMinigameEngine | null>(null);
  const completedRef = useRef(false);

  // Build heats:
  // - If mobileControlMode === 'pass-heats': 1 human per heat (so ALL 1..100 humans get full solo mobile controls!)
  // - If mobileControlMode === 'split-touch': up to 4 humans per heat simultaneously on shared screen
  const humanHeats = useMemo(() => {
    const humans = contestants.filter((c) => c.isHuman);
    if (humans.length === 0) return [[]];
    const groupSize = mobileControlMode === 'pass-heats' ? 1 : 4;
    const heats: number[][] = [];
    for (let i = 0; i < humans.length; i += groupSize) {
      heats.push(humans.slice(i, i + groupSize).map((h) => h.id));
    }
    return heats;
  }, [contestants, mobileControlMode]);

  const [heatIndex, setHeatIndex] = useState(0);
  const [waitingForPass, setWaitingForPass] = useState(
    mobileControlMode === 'pass-heats' && contestants.filter((c) => c.isHuman).length > 1
  );
  const [heatResults, setHeatResults] = useState<Map<number, RoundResultEntry>>(new Map());
  const [countdown, setCountdown] = useState<number>(3);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<MinigameHudSnapshot>({
    timeLeft: game.estimatedSeconds,
    aliveCount: contestants.length,
    totalCount: contestants.length,
  });

  // Single-player P1 left/right ergonomic layout state
  const joySingleRef = useRef<HTMLDivElement | null>(null);
  const [joySingleKnob, setJoySingleKnob] = useState({ x: 0, y: 0, active: false });
  const [singleActionPressed, setSingleActionPressed] = useState(false);

  const activeHumanIds = humanHeats[heatIndex] ?? [];
  const activeHumans = useMemo(
    () => contestants.filter((c) => activeHumanIds.includes(c.id)),
    [contestants, activeHumanIds]
  );

  const initHeat = (hIdx: number, promptPass: boolean) => {
    completedRef.current = false;
    const engine = createEngine(game.id, mapId);
    const ids = humanHeats[hIdx] ?? [];
    engine.init(contestants, ids, aiDifficulty, effectiveTeamMode);
    engineRef.current = engine;
    setCountdown(3);
    setPaused(false);
    setWaitingForPass(promptPass);
    setHud(engine.getHud());
  };

  useEffect(() => {
    const shouldPrompt =
      mobileControlMode === 'pass-heats' &&
      contestants.filter((c) => c.isHuman).length > 1;
    initHeat(heatIndex, shouldPrompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id, mapId, heatIndex, contestants, mobileControlMode, aiDifficulty, effectiveTeamMode]);

  useEffect(() => {
    if (paused || waitingForPass || countdown <= 0) return;
    soundEngine.playCountdownTick(false);
    const timer = window.setTimeout(() => {
      if (countdown === 1) {
        soundEngine.playCountdownTick(true);
      }
      setCountdown((c) => c - 1);
    }, 550);
    return () => window.clearTimeout(timer);
  }, [countdown, paused, waitingForPass]);

  useEffect(() => {
    const input = inputRef.current;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setPaused((p) => !p);
        return;
      }
      input.onKeyDown(e);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', input.onKeyUp);
    window.addEventListener('blur', input.onBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', input.onKeyUp);
      window.removeEventListener('blur', input.onBlur);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let hudAccum = 0;

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (canvas && engine) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (!paused && !waitingForPass && countdown <= 0 && !completedRef.current) {
            const singleHuman = activeHumanIds.length === 1;
            const step = engine.update(dt, inputRef.current, singleHuman);
            inputRef.current.consumeFrameEnd();

            hudAccum += dt;
            if (hudAccum >= 0.1 || step.finished) {
              hudAccum = 0;
              setHud(engine.getHud());
            }

            if (step.finished && step.results) {
              completedRef.current = true;
              const nextMap = new Map<number, RoundResultEntry>(heatResults);
              step.results.forEach((r) => {
                const isActiveHuman = activeHumanIds.includes(r.contestantId);
                if (isActiveHuman || !nextMap.has(r.contestantId)) {
                  nextMap.set(r.contestantId, r);
                }
              });

              if (heatIndex + 1 < humanHeats.length) {
                setHeatResults(nextMap);
                window.setTimeout(() => {
                  setHeatIndex((h) => h + 1);
                }, 400);
              } else {
                const combined = Array.from(nextMap.values()).sort(
                  (a, b) => b.pointsAwarded - a.pointsAwarded
                );
                const finalResults = combined.map((entry, idx) => ({
                  ...entry,
                  rank: idx + 1,
                }));
                window.setTimeout(() => {
                  soundEngine.playVictory();
                  onComplete(finalResults);
                }, 400);
              }
            }
          }
          engine.draw(ctx);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    paused,
    waitingForPass,
    countdown,
    activeHumanIds,
    heatIndex,
    humanHeats.length,
    heatResults,
    onComplete,
  ]);

  const handleSingleJoyMove = (clientX: number, clientY: number) => {
    const el = joySingleRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.42;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dGreater(dist, maxR)) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoySingleKnob({ x: dx, y: dy, active: true });
    inputRef.current.setVirtualMove(dx / maxR, dy / maxR, 0);
  };

  function dGreater(d: number, maxR: number) {
    return d > maxR;
  }

  const resetSingleJoy = () => {
    setJoySingleKnob({ x: 0, y: 0, active: false });
    inputRef.current.setVirtualMove(0, 0, 0);
  };

  const actionLabel =
    game.id === 'stickman-brawl'
      ? 'Attack'
      : game.id === 'snake-arena'
      ? 'Boost'
      : game.id === 'laser-sweeper'
      ? 'Jump'
      : game.id === 'tug-of-chaos'
      ? 'Pull'
      : 'Dash';

  return (
    <div className="relative w-full h-full bg-slate-950 flex items-center justify-center overflow-hidden">
      <canvas
        ref={canvasRef}
        width={ARENA_W}
        height={ARENA_H}
        className="w-full h-full object-contain touch-none"
      />

      {/* Perimeter HUD */}
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 sm:p-5">
        {/* Top Row */}
        <div className="flex items-start justify-between gap-2 sm:gap-4">
          <div className="bg-slate-900/85 border border-white/15 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 text-white">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="font-semibold text-white">{game.title}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                {hud.aliveCount}/{hud.totalCount}
              </span>
              {effectiveTeamMode !== 'ffa' && activeHumans[0] && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className="font-semibold"
                    style={{ color: getTeamMeta(activeHumans[0].teamId, customTeams).color }}
                  >
                    {getTeamMeta(activeHumans[0].teamId, customTeams).name}
                  </span>
                </>
              )}
              {humanHeats.length > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Turn {heatIndex + 1}/{humanHeats.length}
                  </span>
                </>
              )}
            </div>
            {hud.subText && (
              <div className="text-[11px] sm:text-xs text-amber-300 mt-0.5 font-mono-num">
                {hud.subText}
              </div>
            )}
          </div>

          <div className="flex flex-col items-center gap-1">
            <div className="bg-slate-900/90 border border-white/15 rounded-xl px-4 py-1 text-white font-mono-num text-xl sm:text-2xl font-bold tracking-tight">
              {Math.ceil(hud.timeLeft)}s
            </div>
            {hud.bannerText && (
              <div className="bg-rose-600/95 text-white text-[11px] sm:text-xs font-bold tracking-wide px-2.5 py-0.5 rounded-md">
                {hud.bannerText}
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              onClick={() => {
                soundEngine.playClick();
                onToggleMute();
              }}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900/85 border border-white/15 text-white flex items-center justify-center hover:bg-slate-800 cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              onClick={() => {
                soundEngine.playClick();
                setPaused((p) => !p);
              }}
              aria-label="Pause game"
              className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900/85 border border-white/15 text-white flex items-center justify-center hover:bg-slate-800 cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Multi-Human Split-Touch Top Pads (P3 & P4 when >2 simultaneous humans) */}
        {activeHumans.length > 2 && (
          <div className="flex items-start justify-between gap-2 my-auto">
            {activeHumans[2] && (
              <TouchPadCluster
                slot={2}
                label={activeHumans[2].name}
                color={activeHumans[2].color}
                actionLabel={actionLabel}
                compact
                inputRef={inputRef}
              />
            )}
            {activeHumans[3] ? (
              <TouchPadCluster
                slot={3}
                label={activeHumans[3].name}
                color={activeHumans[3].color}
                actionLabel={actionLabel}
                compact
                inputRef={inputRef}
              />
            ) : (
              <div />
            )}
          </div>
        )}

        {/* Bottom Thumb-Zone Controls */}
        {activeHumans.length === 1 && (
          <div className="flex items-end justify-between gap-4 pb-1">
            <div className="pointer-events-auto flex items-end gap-3">
              <div
                ref={joySingleRef}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  handleSingleJoyMove(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (joySingleKnob.active) handleSingleJoyMove(e.clientX, e.clientY);
                }}
                onPointerUp={resetSingleJoy}
                onPointerCancel={resetSingleJoy}
                className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-slate-900/55 border-2 border-white/30 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
                aria-label="Virtual Joystick"
              >
                <div
                  className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-white/85 border-2 border-slate-900 shadow-md"
                  style={{
                    transform: `translate(${joySingleKnob.x}px, ${joySingleKnob.y}px)`,
                  }}
                />
              </div>

              <div className="hidden md:flex items-center gap-2 mb-2 bg-slate-900/80 border border-white/15 rounded-lg px-2.5 py-1 text-[11px] text-white">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: activeHumans[0].color }}
                />
                <span className="font-semibold">{activeHumans[0].name}</span>
                <span className="text-slate-400">Joystick / WASD / Arrows · Space</span>
              </div>
            </div>

            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setSingleActionPressed(true);
                inputRef.current.setVirtualActionHeld(true, 0);
              }}
              onPointerUp={() => {
                setSingleActionPressed(false);
                inputRef.current.setVirtualActionHeld(false, 0);
              }}
              onPointerCancel={() => {
                setSingleActionPressed(false);
                inputRef.current.setVirtualActionHeld(false, 0);
              }}
              className={`pointer-events-auto w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-white/35 text-white font-display font-bold text-sm flex flex-col items-center justify-center gap-0.5 shadow-lg touch-none transition-transform cursor-pointer ${
                singleActionPressed ? 'bg-rose-500 scale-95' : 'bg-rose-600/90 hover:bg-rose-600'
              }`}
            >
              <Zap className="w-5 h-5" />
              <span>{actionLabel}</span>
            </button>
          </div>
        )}

        {/* Simultaneous 2-4 Human Bottom Pads (P1 & P2) */}
        {activeHumans.length >= 2 && (
          <div className="flex items-end justify-between gap-2 pb-1">
            <TouchPadCluster
              slot={0}
              label={activeHumans[0].name}
              color={activeHumans[0].color}
              actionLabel={actionLabel}
              compact={activeHumans.length > 2}
              inputRef={inputRef}
            />
            {activeHumans[1] && (
              <TouchPadCluster
                slot={1}
                label={activeHumans[1].name}
                color={activeHumans[1].color}
                actionLabel={actionLabel}
                compact={activeHumans.length > 2}
                inputRef={inputRef}
              />
            )}
          </div>
        )}
      </div>

      {/* Pass-the-Phone Handoff Overlay */}
      {waitingForPass && activeHumans[0] && (
        <div className="absolute inset-0 bg-slate-950/85 flex items-center justify-center p-5 z-20">
          <div className="bg-white text-slate-900 rounded-3xl border border-slate-200 p-6 w-full max-w-sm text-center shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <Smartphone className="w-6 h-6" />
            </div>
            <div className="text-xs font-semibold text-slate-500">
              Turn {heatIndex + 1} of {humanHeats.length}
            </div>
            <h2 className="font-display text-2xl font-bold mt-1">
              Pass Phone to {activeHumans[0].name}
            </h2>
            {effectiveTeamMode !== 'ffa' && (
              <div
                className="text-xs font-bold mt-1"
                style={{ color: getTeamMeta(activeHumans[0].teamId, customTeams).color }}
              >
                {getTeamMeta(activeHumans[0].teamId, customTeams).name}
              </div>
            )}
            <p className="text-xs text-slate-600 mt-2">
              {game.title} · {game.controlsHint}
            </p>
            <button
              onClick={() => {
                soundEngine.playClick();
                setWaitingForPass(false);
              }}
              className="mt-6 w-full h-12 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              I'm {activeHumans[0].name} — Start!
            </button>
          </div>
        </div>
      )}

      {/* 3-2-1 Countdown Overlay */}
      {countdown > 0 && !paused && !waitingForPass && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-slate-950/45">
          <div className="text-sm font-semibold text-amber-300 mb-2">
            {activeHumans.length === 1 ? `${activeHumans[0].name}'s Turn` : game.title}
          </div>
          <div className="font-display text-8xl font-extrabold text-white drop-shadow-lg font-mono-num">
            {countdown}
          </div>
          <div className="mt-3 text-sm text-slate-200 max-w-md text-center px-4">
            {game.controlsHint}
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && (
        <div className="absolute inset-0 bg-slate-950/70 flex items-center justify-center p-4 z-30">
          <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 p-6 w-full max-w-sm shadow-xl">
            <h2 className="font-display text-2xl font-bold">Game Paused</h2>
            <p className="text-sm text-slate-600 mt-1">{game.rules}</p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setPaused(false);
                }}
                className="w-full min-h-[46px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Resume Match
              </button>
              <button
                onClick={() => {
                  soundEngine.playClick();
                  initHeat(heatIndex, false);
                }}
                className="w-full min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Restart Turn
              </button>
              <button
                onClick={() => {
                  soundEngine.playClick();
                  onExitToLobby();
                }}
                className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Back to Games
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
