import { soundEngine } from '../../audio/soundEngine';
import { AiDifficulty, Contestant, RoundResultEntry, TeamMode } from '../../types/game';
import {
  ARENA_H,
  ARENA_W,
  Actor,
  InputController,
  ParticlePool,
  buildStandardResults,
  createActors,
  drawActor,
  resolveCircleCollisions,
} from './shared';

export interface MinigameHudSnapshot {
  timeLeft: number;
  aliveCount: number;
  totalCount: number;
  bannerText?: string;
  subText?: string;
}

export interface RealtimeMinigameEngine {
  init: (
    contestants: Contestant[],
    activeHumanIds: number[],
    aiDifficulty?: AiDifficulty,
    teamMode?: TeamMode
  ) => void;
  update: (
    dt: number,
    input: InputController,
    singleHumanMode: boolean
  ) => { finished: boolean; results?: RoundResultEntry[] };
  draw: (ctx: CanvasRenderingContext2D) => void;
  getHud: () => MinigameHudSnapshot;
}

function getActorRadius(count: number): number {
  if (count <= 16) return 18;
  if (count <= 45) return 15;
  return 12;
}

// ============================================================================
// 1. TILE DROP — Crumbling stone grid over clouds
// ============================================================================
interface TileCell {
  col: number;
  row: number;
  x: number;
  y: number;
  w: number;
  h: number;
  state: 'solid' | 'cracked' | 'gone';
  timer: number;
  regenTimer: number;
}

export class TileDropEngine implements RealtimeMinigameEngine {
  private actors: Actor[] = [];
  private tiles: TileCell[] = [];
  private particles = new ParticlePool();
  private cols = 13;
  private rows = 8;
  private gridLeft = 115;
  private gridTop = 96;
  private cellW = 80;
  private cellH = 68;
  private elapsed = 0;
  private duration = 35;
  private shake = 0;
  private hitstop = 0;
  private teamMode: TeamMode = 'ffa';

  init(
    contestants: Contestant[],
    activeHumanIds: number[],
    aiDifficulty: AiDifficulty = 'medium',
    teamMode: TeamMode = 'ffa'
  ) {
    this.elapsed = 0;
    this.shake = 0;
    this.hitstop = 0;
    this.teamMode = teamMode;
    this.particles = new ParticlePool();
    this.tiles = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        this.tiles.push({
          col: c,
          row: r,
          x: this.gridLeft + c * this.cellW,
          y: this.gridTop + r * this.cellH,
          w: this.cellW - 4,
          h: this.cellH - 4,
          state: 'solid',
          timer: 0,
          regenTimer: 0,
        });
      }
    }

    const rad = getActorRadius(contestants.length);
    this.actors = createActors(contestants, activeHumanIds, rad, aiDifficulty, teamMode);
    this.actors.forEach((a, i) => {
      const col = (i % (this.cols - 2)) + 1;
      const row = (Math.floor(i / (this.cols - 2)) % (this.rows - 2)) + 1;
      a.x = this.gridLeft + (col + 0.5) * this.cellW + (Math.random() - 0.5) * 18;
      a.y = this.gridTop + (row + 0.5) * this.cellH + (Math.random() - 0.5) * 18;
    });
  }

  private getTileAt(x: number, y: number): TileCell | null {
    const col = Math.floor((x - this.gridLeft) / this.cellW);
    const row = Math.floor((y - this.gridTop) / this.cellH);
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return null;
    return this.tiles[row * this.cols + col] ?? null;
  }

  update(dt: number, input: InputController, singleHumanMode: boolean) {
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      this.particles.update(dt * 0.3);
      return { finished: false };
    }

    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 28);
    this.particles.update(dt);

    const suddenDeath = this.elapsed > 22;

    // Update tiles
    for (const t of this.tiles) {
      if (t.state === 'cracked') {
        t.timer -= dt;
        if (t.timer <= 0) {
          t.state = 'gone';
          t.regenTimer = suddenDeath ? 999 : 4.4;
          this.particles.spawn(t.x + t.w / 2, t.y + t.h / 2, '#94A3B8', 6, 120, 5, 0.35, 180);
        }
      } else if (t.state === 'gone' && !suddenDeath) {
        t.regenTimer -= dt;
        if (t.regenTimer <= 0) {
          t.state = 'solid';
        }
      }
    }

    // Update actors
    for (const a of this.actors) {
      if (!a.alive) continue;
      a.dashCooldown = Math.max(0, a.dashCooldown - dt);
      a.dashTimer = Math.max(0, a.dashTimer - dt);
      a.squashX += (1 - a.squashX) * Math.min(1, dt * 14);
      a.squashY += (1 - a.squashY) * Math.min(1, dt * 14);

      let dx = 0;
      let dy = 0;
      let wantDash = false;

      if (a.isHuman) {
        const s = input.getSlotInput(a.controlSlot, singleHumanMode, a.x, a.y);
        dx = s.dx;
        dy = s.dy;
        wantDash = s.actionJustPressed;
      } else {
        a.aiTimer -= dt;
        const currTile = this.getTileAt(a.x, a.y);
        const onDanger = !currTile || currTile.state !== 'solid';
        if (a.aiTimer <= 0 || onDanger) {
          a.aiTimer = 0.22 + Math.random() * 0.35;
          // Find nearest solid tile
          let bestTile: TileCell | null = null;
          let bestScore = -99999;
          for (let k = 0; k < 14; k++) {
            const candidate = this.tiles[Math.floor(Math.random() * this.tiles.length)];
            if (candidate.state !== 'solid') continue;
            const cx = candidate.x + candidate.w / 2;
            const cy = candidate.y + candidate.h / 2;
            const dist = Math.hypot(cx - a.x, cy - a.y);
            const centerBias = -Math.hypot(cx - ARENA_W / 2, cy - ARENA_H / 2) * 0.2;
            const sc = (a.aiSkill * 350 - dist) + centerBias;
            if (sc > bestScore) {
              bestScore = sc;
              bestTile = candidate;
            }
          }
          if (bestTile) {
            a.aiTargetX = bestTile.x + bestTile.w / 2 + (Math.random() - 0.5) * 20;
            a.aiTargetY = bestTile.y + bestTile.h / 2 + (Math.random() - 0.5) * 20;
          }
          if (onDanger && a.dashCooldown <= 0 && Math.random() < a.aiSkill * 0.55) {
            wantDash = true;
          }
        }
        const tdx = a.aiTargetX - a.x;
        const tdy = a.aiTargetY - a.y;
        const dist = Math.hypot(tdx, tdy);
        if (dist > 8) {
          dx = tdx / dist;
          dy = tdy / dist;
        }
      }

      if (dx !== 0 || dy !== 0) {
        a.facingX = dx;
        a.facingY = dy;
      }

      const moveSpeed = a.dashTimer > 0 ? 480 : 235;
      if (wantDash && a.dashCooldown <= 0) {
        a.dashCooldown = 1.15;
        a.dashTimer = 0.16;
        const dirX = dx !== 0 || dy !== 0 ? dx : a.facingX;
        const dirY = dx !== 0 || dy !== 0 ? dy : a.facingY;
        a.vx += dirX * 360;
        a.vy += dirY * 360;
        a.squashX = 1.3;
        a.squashY = 0.76;
        this.particles.spawn(a.x, a.y, '#FFFFFF', 5, 90, 4, 0.25);
        if (a.isHuman) soundEngine.playJump();
      }

      const accel = 1350;
      a.vx += dx * accel * dt;
      a.vy += dy * accel * dt;
      const damp = Math.pow(0.002, dt);
      a.vx *= damp;
      a.vy *= damp;

      const maxSpd = moveSpeed;
      const spd = Math.hypot(a.vx, a.vy);
      if (spd > maxSpd && a.dashTimer <= 0) {
        a.vx = (a.vx / spd) * maxSpd;
        a.vy = (a.vy / spd) * maxSpd;
      }

      a.x += a.vx * dt;
      a.y += a.vy * dt;

      // Tile interaction
      const tile = this.getTileAt(a.x, a.y);
      if (!tile || tile.state === 'gone') {
        a.alive = false;
        a.elimTime = this.elapsed;
        this.particles.spawn(a.x, a.y, a.color, 12, 190, 6, 0.5, 240);
        if (a.isHuman) {
          soundEngine.playEliminate();
          this.shake = 10;
          this.hitstop = 0.04;
        }
      } else if (tile.state === 'solid') {
        tile.state = 'cracked';
        tile.timer = suddenDeath ? 0.45 : 0.68;
      }
    }

    resolveCircleCollisions(this.actors, 0.95);

    const alive = this.actors.filter((a) => a.alive);
    const total = this.actors.length;
    const teamWon =
      this.teamMode !== 'ffa' &&
      total > 1 &&
      alive.length > 0 &&
      new Set(alive.map((a) => a.team)).size <= 1;
    const isFinished =
      this.elapsed >= this.duration ||
      (total > 1 && alive.length <= 1) ||
      (total === 1 && alive.length === 0) ||
      teamWon;

    if (isFinished) {
      return { finished: true, results: buildStandardResults(this.actors, 'survival') };
    }
    return { finished: false };
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    // Sky abyss backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, ARENA_H);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(1, '#1E293B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    // Subtle abyss grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < ARENA_W; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ARENA_H);
      ctx.stroke();
    }

    // Draw tiles
    for (const t of this.tiles) {
      if (t.state === 'gone') continue;
      const isCracked = t.state === 'cracked';
      const danger = isCracked && t.timer < 0.28;
      const jitterX = danger ? (Math.random() - 0.5) * 3 : 0;
      const jitterY = danger ? (Math.random() - 0.5) * 3 : 0;

      // 3D depth lip
      ctx.fillStyle = danger ? '#991B1B' : isCracked ? '#92400E' : '#0369A1';
      ctx.beginPath();
      ctx.roundRect(t.x + jitterX, t.y + 6 + jitterY, t.w, t.h, 8);
      ctx.fill();

      // Top face
      ctx.fillStyle = danger ? '#EF4444' : isCracked ? '#F59E0B' : '#38BDF8';
      ctx.beginPath();
      ctx.roundRect(t.x + jitterX, t.y + jitterY, t.w, t.h, 8);
      ctx.fill();

      // Inner bevel
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    this.particles.draw(ctx);
    for (const a of this.actors) {
      drawActor(ctx, a, true);
    }

    ctx.restore();
  }

  getHud(): MinigameHudSnapshot {
    const aliveCount = this.actors.filter((a) => a.alive).length;
    return {
      timeLeft: Math.max(0, this.duration - this.elapsed),
      aliveCount,
      totalCount: this.actors.length,
      bannerText: this.elapsed > 22 ? 'SUDDEN DEATH — NO REGEN' : undefined,
    };
  }
}

// ============================================================================
// 2. LASER SWEEPER — Circular ring with spinning laser beams & jump shockwaves
// ============================================================================
interface ShockwaveRing {
  radius: number;
  maxRadius: number;
  speed: number;
}

export class LaserSweeperEngine implements RealtimeMinigameEngine {
  private actors: Actor[] = [];
  private particles = new ParticlePool();
  private cx = ARENA_W / 2;
  private cy = ARENA_H / 2 + 12;
  private arenaR = 290;
  private beamAngle = 0;
  private beamSpeed = 1.35;
  private beamReverseTimer = 7;
  private beamWarnTimer = 0;
  private shockwaves: ShockwaveRing[] = [];
  private shockwaveCooldown = 3.2;
  private elapsed = 0;
  private duration = 35;
  private shake = 0;
  private teamMode: TeamMode = 'ffa';

  init(
    contestants: Contestant[],
    activeHumanIds: number[],
    aiDifficulty: AiDifficulty = 'medium',
    teamMode: TeamMode = 'ffa'
  ) {
    this.elapsed = 0;
    this.beamAngle = 0;
    this.beamSpeed = 1.35;
    this.beamReverseTimer = 7;
    this.beamWarnTimer = 0;
    this.shockwaves = [];
    this.shockwaveCooldown = 3.0;
    this.shake = 0;
    this.teamMode = teamMode;
    this.particles = new ParticlePool();

    const rad = getActorRadius(contestants.length);
    this.actors = createActors(contestants, activeHumanIds, rad, aiDifficulty, teamMode);
    const n = this.actors.length;
    this.actors.forEach((a, i) => {
      const ang = (i / Math.max(1, n)) * Math.PI * 2;
      const dist = n === 1 ? 140 : 120 + (i % 4) * 36;
      a.x = this.cx + Math.cos(ang) * dist;
      a.y = this.cy + Math.sin(ang) * dist;
    });
  }

  update(dt: number, input: InputController, singleHumanMode: boolean) {
    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 25);
    this.particles.update(dt);

    // Beam speed ramp & reverse telegraph
    const speedMag = 1.35 + Math.min(2.2, this.elapsed * 0.065);
    const dir = this.beamSpeed >= 0 ? 1 : -1;
    this.beamSpeed = dir * speedMag;

    this.beamReverseTimer -= dt;
    if (this.beamReverseTimer <= 0 && this.beamWarnTimer <= 0) {
      this.beamWarnTimer = 0.75;
    }
    if (this.beamWarnTimer > 0) {
      this.beamWarnTimer -= dt;
      if (this.beamWarnTimer <= 0) {
        this.beamSpeed = -this.beamSpeed;
        this.beamReverseTimer = 5.5 + Math.random() * 3;
        soundEngine.playClick();
      }
    } else {
      this.beamAngle += this.beamSpeed * dt;
    }

    // Shockwaves
    this.shockwaveCooldown -= dt;
    if (this.shockwaveCooldown <= 0) {
      this.shockwaveCooldown = Math.max(1.7, 3.6 - this.elapsed * 0.05);
      this.shockwaves.push({ radius: 28, maxRadius: this.arenaR + 10, speed: 215 });
      soundEngine.playBump(0.8);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].radius += this.shockwaves[i].speed * dt;
      if (this.shockwaves[i].radius > this.shockwaves[i].maxRadius) {
        this.shockwaves.splice(i, 1);
      }
    }

    const twoBeams = this.elapsed > 14;

    for (const a of this.actors) {
      if (!a.alive) continue;
      a.invulnTimer = Math.max(0, a.invulnTimer - dt);
      a.squashX += (1 - a.squashX) * Math.min(1, dt * 14);
      a.squashY += (1 - a.squashY) * Math.min(1, dt * 14);

      let dx = 0;
      let dy = 0;
      let wantJump = false;

      if (a.isHuman) {
        const s = input.getSlotInput(a.controlSlot, singleHumanMode, a.x, a.y);
        dx = s.dx;
        dy = s.dy;
        wantJump = s.actionJustPressed;
      } else {
        // Smart bot: orbit away from nearest laser beam & jump over incoming shockwaves/beams
        const relX = a.x - this.cx;
        const relY = a.y - this.cy;
        const rDist = Math.hypot(relX, relY) || 1;
        const tangentX = (-relY / rDist) * Math.sign(this.beamSpeed);
        const tangentY = (relX / rDist) * Math.sign(this.beamSpeed);

        const targetR = 155 + (a.id % 5) * 20;
        const radialPush = (targetR - rDist) * 0.015;
        dx = tangentX * 0.85 + (relX / rDist) * radialPush;
        dy = tangentY * 0.85 + (relY / rDist) * radialPush;

        // Check if beam is sweeping close
        const playerAng = Math.atan2(relY, relX);
        const diff1 = Math.abs(Math.atan2(Math.sin(playerAng - this.beamAngle), Math.cos(playerAng - this.beamAngle)));
        const diff2 = twoBeams
          ? Math.abs(Math.atan2(Math.sin(playerAng - (this.beamAngle + Math.PI)), Math.cos(playerAng - (this.beamAngle + Math.PI))))
          : 99;
        if (Math.min(diff1, diff2) < 0.24 && a.z === 0 && Math.random() < a.aiSkill * 0.65) {
          wantJump = true;
        }
        // Check shockwave
        for (const sw of this.shockwaves) {
          if (Math.abs(sw.radius - rDist) < 26 && a.z === 0 && Math.random() < a.aiSkill * 0.7) {
            wantJump = true;
          }
        }
      }

      if (dx !== 0 || dy !== 0) {
        const m = Math.hypot(dx, dy);
        dx /= m;
        dy /= m;
        a.facingX = dx;
        a.facingY = dy;
      }

      if (wantJump && a.z <= 1) {
        a.vz = 345;
        a.squashX = 0.78;
        a.squashY = 1.28;
        if (a.isHuman) soundEngine.playJump();
      }

      // Gravity on Z
      if (a.z > 0 || a.vz > 0) {
        a.z += a.vz * dt;
        a.vz -= 980 * dt;
        if (a.z <= 0) {
          a.z = 0;
          a.vz = 0;
          a.squashX = 1.22;
          a.squashY = 0.8;
        }
      }

      const spd = 230;
      a.vx = dx * spd;
      a.vy = dy * spd;
      a.x += a.vx * dt;
      a.y += a.vy * dt;

      // Clamp to ring
      const rx = a.x - this.cx;
      const ry = a.y - this.cy;
      const d = Math.hypot(rx, ry);
      if (d > this.arenaR - a.radius) {
        a.x = this.cx + (rx / d) * (this.arenaR - a.radius);
        a.y = this.cy + (ry / d) * (this.arenaR - a.radius);
      } else if (d < 34 + a.radius) {
        a.x = this.cx + (rx / (d || 1)) * (34 + a.radius);
        a.y = this.cy + (ry / (d || 1)) * (34 + a.radius);
      }

      // Check laser & shockwave hits if on ground (z < 18)
      if (a.z < 18 && a.invulnTimer <= 0 && this.elapsed > 1.2) {
        let hit = false;
        const angles = twoBeams ? [this.beamAngle, this.beamAngle + Math.PI] : [this.beamAngle];
        for (const ang of angles) {
          const lx = Math.cos(ang);
          const ly = Math.sin(ang);
          const proj = rx * lx + ry * ly;
          if (proj > 20 && proj < this.arenaR) {
            const perp = Math.abs(rx * -ly + ry * lx);
            if (perp < a.radius + 5) {
              hit = true;
            }
          }
        }
        for (const sw of this.shockwaves) {
          if (Math.abs(d - sw.radius) < a.radius + 4) {
            hit = true;
          }
        }

        if (hit) {
          a.hearts -= 1;
          a.invulnTimer = 0.9;
          this.shake = 9;
          this.particles.spawn(a.x, a.y, '#FB7185', 10, 180, 5, 0.45);
          if (a.hearts <= 0) {
            a.alive = false;
            a.elimTime = this.elapsed;
            if (a.isHuman) soundEngine.playEliminate();
          } else {
            if (a.isHuman) soundEngine.playAlarm();
          }
        }
      }
    }

    resolveCircleCollisions(this.actors, 0.7);

    const alive = this.actors.filter((a) => a.alive);
    const total = this.actors.length;
    const teamWon =
      this.teamMode !== 'ffa' &&
      total > 1 &&
      alive.length > 0 &&
      new Set(alive.map((a) => a.team)).size <= 1;
    if (
      this.elapsed >= this.duration ||
      (total > 1 && alive.length <= 1) ||
      (total === 1 && alive.length === 0) ||
      teamWon
    ) {
      return { finished: true, results: buildStandardResults(this.actors, 'survival') };
    }
    return { finished: false };
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    ctx.fillStyle = '#1E1B2E';
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    // Outer ring shadow
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(this.cx, this.cy + 10, this.arenaR + 10, 0, Math.PI * 2);
    ctx.fill();

    // Arena disc
    ctx.fillStyle = '#312E4F';
    ctx.strokeStyle = '#6366F1';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.arenaR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Concentric guide rings
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    [110, 200].forEach((r) => {
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Shockwave rings
    for (const sw of this.shockwaves) {
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Center emitter turret
    ctx.fillStyle = this.beamWarnTimer > 0 ? '#F59E0B' : '#E11D48';
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Laser beams
    const twoBeams = this.elapsed > 14;
    const angles = twoBeams ? [this.beamAngle, this.beamAngle + Math.PI] : [this.beamAngle];
    for (const ang of angles) {
      const ex = this.cx + Math.cos(ang) * this.arenaR;
      const ey = this.cy + Math.sin(ang) * this.arenaR;
      ctx.strokeStyle = this.beamWarnTimer > 0 ? 'rgba(245, 158, 11, 0.7)' : 'rgba(244, 63, 94, 0.35)';
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.cx, this.cy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.strokeStyle = this.beamWarnTimer > 0 ? '#FDE047' : '#FFF1F2';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(this.cx, this.cy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }

    this.particles.draw(ctx);
    for (const a of this.actors) {
      drawActor(ctx, a, true);
    }
    ctx.restore();
  }

  getHud(): MinigameHudSnapshot {
    const alive = this.actors.filter((a) => a.alive);
    const soloHearts = this.actors.length === 1 && alive[0] ? `Hearts: ${alive[0].hearts}/3` : undefined;
    return {
      timeLeft: Math.max(0, this.duration - this.elapsed),
      aliveCount: alive.length,
      totalCount: this.actors.length,
      bannerText: this.beamWarnTimer > 0 ? 'REVERSING BEAM' : soloHearts,
    };
  }
}

// ============================================================================
// 3. SENTINEL DASH (Red Light, Green Light)
// ============================================================================
export class SentinelDashEngine implements RealtimeMinigameEngine {
  private actors: Actor[] = [];
  private particles = new ParticlePool();
  private lightState: 'GREEN' | 'YELLOW' | 'RED' = 'GREEN';
  private stateTimer = 2.6;
  private startX = 95;
  private finishX = 1140;
  private elapsed = 0;
  private duration = 40;
  private shake = 0;

  init(
    contestants: Contestant[],
    activeHumanIds: number[],
    aiDifficulty: AiDifficulty = 'medium',
    teamMode: TeamMode = 'ffa'
  ) {
    this.elapsed = 0;
    this.lightState = 'GREEN';
    this.stateTimer = 2.8;
    this.shake = 0;
    this.particles = new ParticlePool();

    const rad = getActorRadius(contestants.length);
    this.actors = createActors(contestants, activeHumanIds, rad, aiDifficulty, teamMode);
    const n = this.actors.length;
    this.actors.forEach((a, i) => {
      a.x = this.startX - (i % 2) * 18;
      const laneSpan = ARENA_H - 180;
      a.y = 115 + ((i + 0.5) / Math.max(1, n)) * laneSpan;
    });
  }

  update(dt: number, input: InputController, singleHumanMode: boolean) {
    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 25);
    this.particles.update(dt);

    // Light cycle
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      if (this.lightState === 'GREEN') {
        this.lightState = 'YELLOW';
        this.stateTimer = 0.58;
        soundEngine.playClick();
      } else if (this.lightState === 'YELLOW') {
        this.lightState = 'RED';
        this.stateTimer = 1.5 + Math.random() * 1.1;
        soundEngine.playAlarm();
      } else {
        this.lightState = 'GREEN';
        this.stateTimer = 1.8 + Math.random() * 1.9;
        soundEngine.playCountdownTick(true);
      }
    }

    for (const a of this.actors) {
      if (!a.alive || a.finishTime < 9000) continue;
      a.dashCooldown = Math.max(0, a.dashCooldown - dt);
      a.dashTimer = Math.max(0, a.dashTimer - dt);
      a.squashX += (1 - a.squashX) * Math.min(1, dt * 14);
      a.squashY += (1 - a.squashY) * Math.min(1, dt * 14);

      let dx = 0;
      let dy = 0;
      let wantDash = false;

      if (a.isHuman) {
        const s = input.getSlotInput(a.controlSlot, singleHumanMode, a.x, a.y);
        dx = s.dx;
        dy = s.dy;
        wantDash = s.actionJustPressed;
      } else {
        // AI behavior
        if (this.lightState === 'GREEN') {
          dx = 1;
          dy = Math.sin(this.elapsed * 3 + a.id) * 0.15;
          if (a.dashCooldown <= 0 && Math.random() < 0.015) wantDash = true;
        } else if (this.lightState === 'YELLOW') {
          // Skilled bots stop immediately, clumsy bots keep running briefly
          if (Math.random() > a.aiSkill * 0.92) {
            dx = 1;
          }
        } else {
          // RED: rare slip-up for low-skill bots
          if (Math.random() < (1 - a.aiSkill) * 0.008) {
            dx = 0.6;
          }
        }
      }

      if (wantDash && a.dashCooldown <= 0) {
        a.dashCooldown = 1.3;
        a.dashTimer = 0.18;
        a.vx += 320;
        a.squashX = 1.3;
        a.squashY = 0.78;
        this.particles.spawn(a.x, a.y, '#FFFFFF', 4, 80, 4, 0.25);
        if (a.isHuman) soundEngine.playJump();
      }

      const accel = 1100;
      a.vx += dx * accel * dt;
      a.vy += dy * accel * dt;
      const damp = Math.pow(0.0012, dt);
      a.vx *= damp;
      a.vy *= damp;

      const spd = Math.hypot(a.vx, a.vy);
      if (spd > 215 && a.dashTimer <= 0) {
        a.vx = (a.vx / spd) * 215;
        a.vy = (a.vy / spd) * 215;
      }

      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.x = Math.max(36, a.x);
      a.y = Math.max(92, Math.min(ARENA_H - 44, a.y));

      // Check movement during RED
      if (this.lightState === 'RED') {
        const moveSpd = Math.hypot(a.vx, a.vy);
        if (moveSpd > 28) {
          a.alive = false;
          a.elimTime = this.elapsed;
          this.shake = 8;
          this.particles.spawn(a.x, a.y, '#EF4444', 12, 200, 5, 0.45);
          if (a.isHuman) soundEngine.playEliminate();
        }
      }

      // Check finish
      if (a.x >= this.finishX) {
        a.finishTime = this.elapsed;
        a.score = 100 + Math.max(0, this.duration - this.elapsed) * 5;
        this.particles.spawn(a.x, a.y, '#FACC15', 14, 210, 5, 0.55);
        if (a.isHuman) soundEngine.playCollect();
      }
    }

    const activeRunners = this.actors.filter((a) => a.alive && a.finishTime >= 9000);
    if (this.elapsed >= this.duration || activeRunners.length === 0) {
      return { finished: true, results: buildStandardResults(this.actors, 'race') };
    }
    return { finished: false };
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    // Track grass & dirt
    ctx.fillStyle = '#14532D';
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    // Track lane stripes
    ctx.fillStyle = '#166534';
    for (let y = 90; y < ARENA_H - 40; y += 64) {
      ctx.fillRect(0, y, ARENA_W, 32);
    }

    // Start & Finish lines
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(this.startX, 82, 6, ARENA_H - 110);

    for (let y = 82; y < ARENA_H - 28; y += 20) {
      ctx.fillStyle = (y / 20) % 2 === 0 ? '#FFFFFF' : '#0F172A';
      ctx.fillRect(this.finishX, y, 18, 20);
    }

    // Red light scan wash
    if (this.lightState === 'RED') {
      ctx.fillStyle = 'rgba(225, 29, 72, 0.16)';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
    } else if (this.lightState === 'YELLOW') {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.12)';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);
    }

    // Giant Sentinel Eye on right
    const eyeX = 1215;
    const eyeY = ARENA_H / 2 + 12;
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle =
      this.lightState === 'GREEN'
        ? '#22C55E'
        : this.lightState === 'YELLOW'
        ? '#F59E0B'
        : '#EF4444';
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(this.lightState === 'RED' ? eyeX - 8 : eyeX + 6, eyeY, 10, 0, Math.PI * 2);
    ctx.fill();

    this.particles.draw(ctx);
    for (const a of this.actors) {
      drawActor(ctx, a, true);
    }
    ctx.restore();
  }

  getHud(): MinigameHudSnapshot {
    const finishedCount = this.actors.filter((a) => a.finishTime < 9000).length;
    const aliveCount = this.actors.filter((a) => a.alive).length;
    return {
      timeLeft: Math.max(0, this.duration - this.elapsed),
      aliveCount,
      totalCount: this.actors.length,
      bannerText:
        this.lightState === 'GREEN'
          ? 'GREEN LIGHT — RUN!'
          : this.lightState === 'YELLOW'
          ? 'WARNING — BRAKE!'
          : 'RED LIGHT — FREEZE!',
      subText: `${finishedCount} finished`,
    };
  }
}

// ============================================================================
// 4. BUMPER RING — Shrinking sumo knockout ring
// ============================================================================
export class BumperRingEngine implements RealtimeMinigameEngine {
  private actors: Actor[] = [];
  private particles = new ParticlePool();
  private cx = ARENA_W / 2;
  private cy = ARENA_H / 2 + 16;
  private ringR = 305;
  private elapsed = 0;
  private duration = 35;
  private shake = 0;
  private hitstop = 0;
  private teamMode: TeamMode = 'ffa';

  init(
    contestants: Contestant[],
    activeHumanIds: number[],
    aiDifficulty: AiDifficulty = 'medium',
    teamMode: TeamMode = 'ffa'
  ) {
    this.elapsed = 0;
    this.ringR = 305;
    this.shake = 0;
    this.hitstop = 0;
    this.teamMode = teamMode;
    this.particles = new ParticlePool();

    const rad = getActorRadius(contestants.length);
    this.actors = createActors(contestants, activeHumanIds, rad, aiDifficulty, teamMode);
    const n = this.actors.length;
    this.actors.forEach((a, i) => {
      const ang = (i / Math.max(1, n)) * Math.PI * 2;
      const dist = n === 1 ? 0 : 75 + (i % 5) * 38;
      a.x = this.cx + Math.cos(ang) * dist;
      a.y = this.cy + Math.sin(ang) * dist;
    });
  }

  update(dt: number, input: InputController, singleHumanMode: boolean) {
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      this.particles.update(dt * 0.35);
      return { finished: false };
    }

    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 28);
    this.particles.update(dt);

    // Shrink ring smoothly down to 110px
    this.ringR = Math.max(110, 305 - this.elapsed * 5.2);

    for (const a of this.actors) {
      if (!a.alive) continue;
      a.dashCooldown = Math.max(0, a.dashCooldown - dt);
      a.dashTimer = Math.max(0, a.dashTimer - dt);
      a.squashX += (1 - a.squashX) * Math.min(1, dt * 14);
      a.squashY += (1 - a.squashY) * Math.min(1, dt * 14);

      let dx = 0;
      let dy = 0;
      let wantRam = false;

      if (a.isHuman) {
        const s = input.getSlotInput(a.controlSlot, singleHumanMode, a.x, a.y);
        dx = s.dx;
        dy = s.dy;
        wantRam = s.actionJustPressed;
      } else {
        a.aiTimer -= dt;
        const distFromCenter = Math.hypot(a.x - this.cx, a.y - this.cy);
        if (distFromCenter > this.ringR * 0.72) {
          // Pull back to safety
          dx = (this.cx - a.x) / distFromCenter;
          dy = (this.cy - a.y) / distFromCenter;
          if (a.dashCooldown <= 0 && distFromCenter > this.ringR * 0.85) wantRam = true;
        } else {
          // Seek nearest opponent or wander near center
          let nearest: Actor | null = null;
          let nearDist = 140;
          for (const other of this.actors) {
            if (other === a || !other.alive) continue;
            if (this.teamMode !== 'ffa' && other.team === a.team) continue;
            const d = Math.hypot(other.x - a.x, other.y - a.y);
            if (d < nearDist) {
              nearDist = d;
              nearest = other;
            }
          }
          if (nearest && a.aiAggressive) {
            dx = (nearest.x - a.x) / nearDist;
            dy = (nearest.y - a.y) / nearDist;
            if (nearDist < 65 && a.dashCooldown <= 0 && Math.random() < a.aiSkill * 0.4) {
              wantRam = true;
            }
          } else {
            const ang = this.elapsed * 1.4 + a.id;
            const tx = this.cx + Math.cos(ang) * (this.ringR * 0.38);
            const ty = this.cy + Math.sin(ang) * (this.ringR * 0.38);
            const m = Math.hypot(tx - a.x, ty - a.y) || 1;
            dx = (tx - a.x) / m;
            dy = (ty - a.y) / m;
          }
        }
      }

      if (dx !== 0 || dy !== 0) {
        a.facingX = dx;
        a.facingY = dy;
      }

      if (wantRam && a.dashCooldown <= 0) {
        a.dashCooldown = 1.05;
        a.dashTimer = 0.22;
        const dirX = dx !== 0 || dy !== 0 ? dx : a.facingX;
        const dirY = dx !== 0 || dy !== 0 ? dy : a.facingY;
        a.vx += dirX * 470;
        a.vy += dirY * 470;
        a.squashX = 1.35;
        a.squashY = 0.72;
        this.particles.spawn(a.x, a.y, '#FDE047', 6, 130, 4, 0.25);
        if (a.isHuman) soundEngine.playJump();
      }

      a.vx += dx * 880 * dt;
      a.vy += dy * 880 * dt;
      const damp = Math.pow(0.018, dt); // slippery momentum
      a.vx *= damp;
      a.vy *= damp;

      a.x += a.vx * dt;
      a.y += a.vy * dt;

      // Ring out check
      if (Math.hypot(a.x - this.cx, a.y - this.cy) > this.ringR + a.radius * 0.35) {
        a.alive = false;
        a.elimTime = this.elapsed;
        this.particles.spawn(a.x, a.y, a.color, 14, 210, 6, 0.5, 220);
        if (a.isHuman) {
          soundEngine.playEliminate();
          this.shake = 10;
          this.hitstop = 0.04;
        }
      }
    }

    // Heavy sumo collisions
    const n = this.actors.length;
    for (let i = 0; i < n; i++) {
      const a = this.actors[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.actors[j];
        if (!b.alive) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const dSq = dx * dx + dy * dy;
        if (dSq > 0 && dSq < minDist * minDist) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          const overlap = minDist - d;
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;

          const sameTeam = this.teamMode !== 'ffa' && a.team === b.team;
          const boostA = sameTeam ? 0.45 : a.dashTimer > 0 ? 1.9 : 1;
          const boostB = sameTeam ? 0.45 : b.dashTimer > 0 ? 1.9 : 1;
          const force = sameTeam ? 90 : 250;
          a.vx -= nx * force * boostB;
          a.vy -= ny * force * boostB;
          b.vx += nx * force * boostA;
          b.vy += ny * force * boostA;

          if (!sameTeam && a.dashTimer > 0) a.score += 12;
          if (!sameTeam && b.dashTimer > 0) b.score += 12;
          if (!sameTeam && (a.isHuman || b.isHuman) && (a.dashTimer > 0 || b.dashTimer > 0)) {
            soundEngine.playBump(1.2);
            this.shake = 6;
            this.particles.spawn((a.x + b.x) / 2, (a.y + b.y) / 2, '#FFFFFF', 7, 160, 4, 0.3);
          }
        }
      }
    }

    const alive = this.actors.filter((a) => a.alive);
    const total = this.actors.length;
    const teamWon =
      this.teamMode !== 'ffa' &&
      total > 1 &&
      alive.length > 0 &&
      new Set(alive.map((a) => a.team)).size <= 1;
    if (
      this.elapsed >= this.duration ||
      (total > 1 && alive.length <= 1) ||
      (total === 1 && alive.length === 0) ||
      teamWon
    ) {
      return { finished: true, results: buildStandardResults(this.actors, 'survival') };
    }
    return { finished: false };
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    // Water abyss
    ctx.fillStyle = '#0C4A6E';
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    // Warning outer halo showing max size
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.setLineDash([10, 10]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, 305, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Sumo ring base
    ctx.fillStyle = '#78350F';
    ctx.beginPath();
    ctx.arc(this.cx, this.cy + 12, this.ringR + 4, 0, Math.PI * 2);
    ctx.fill();

    // Turf face
    ctx.fillStyle = '#15803D';
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.ringR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner sumo circle
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.ringR * 0.45, 0, Math.PI * 2);
    ctx.stroke();

    this.particles.draw(ctx);
    for (const a of this.actors) {
      drawActor(ctx, a, true);
    }
    ctx.restore();
  }

  getHud(): MinigameHudSnapshot {
    const alive = this.actors.filter((a) => a.alive).length;
    return {
      timeLeft: Math.max(0, this.duration - this.elapsed),
      aliveCount: alive,
      totalCount: this.actors.length,
      bannerText: `RING RADIUS: ${Math.round(this.ringR)}m`,
    };
  }
}
