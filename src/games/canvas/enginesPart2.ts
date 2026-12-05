import { soundEngine } from '../../audio/soundEngine';
import { AiDifficulty, Contestant, RoundResultEntry, TeamMode } from '../../types/game';
import { MinigameHudSnapshot, RealtimeMinigameEngine } from './enginesPart1';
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

function getActorRadius(count: number): number {
  if (count <= 16) return 18;
  if (count <= 45) return 15;
  return 12;
}

// ============================================================================
// 5. METEOR SHOWER — Telegraph impacts + Star Shields
// ============================================================================
interface MeteorStrike {
  x: number;
  y: number;
  r: number;
  timer: number;
  maxTimer: number;
}

interface StarShield {
  x: number;
  y: number;
  bob: number;
}

export class MeteorShowerEngine implements RealtimeMinigameEngine {
  private actors: Actor[] = [];
  private particles = new ParticlePool();
  private meteors: MeteorStrike[] = [];
  private shields: StarShield[] = [];
  private spawnTimer = 0.8;
  private shieldTimer = 4.0;
  private elapsed = 0;
  private duration = 35;
  private shake = 0;
  private teamMode: TeamMode = 'ffa';

  private box = { left: 100, top: 88, right: ARENA_W - 100, bottom: ARENA_H - 54 };

  init(
    contestants: Contestant[],
    activeHumanIds: number[],
    aiDifficulty: AiDifficulty = 'medium',
    teamMode: TeamMode = 'ffa'
  ) {
    this.elapsed = 0;
    this.meteors = [];
    this.shields = [];
    this.spawnTimer = 0.6;
    this.shieldTimer = 3.5;
    this.shake = 0;
    this.teamMode = teamMode;
    this.particles = new ParticlePool();

    const rad = getActorRadius(contestants.length);
    this.actors = createActors(contestants, activeHumanIds, rad, aiDifficulty, teamMode);
    const n = this.actors.length;
    this.actors.forEach((a, i) => {
      const cols = Math.ceil(Math.sqrt(n));
      const c = i % cols;
      const r = Math.floor(i / cols);
      const w = this.box.right - this.box.left - 80;
      const h = this.box.bottom - this.box.top - 80;
      a.x = this.box.left + 40 + ((c + 0.5) / Math.max(1, cols)) * w;
      a.y = this.box.top + 40 + ((r + 0.5) / Math.max(1, Math.ceil(n / cols))) * h;
    });
  }

  update(dt: number, input: InputController, singleHumanMode: boolean) {
    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 26);
    this.particles.update(dt);

    // Spawn meteors with escalating cadence
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const waveCount = 1 + Math.floor(this.elapsed / 7);
      for (let i = 0; i < waveCount; i++) {
        this.meteors.push({
          x: this.box.left + 40 + Math.random() * (this.box.right - this.box.left - 80),
          y: this.box.top + 40 + Math.random() * (this.box.bottom - this.box.top - 80),
          r: 52 + Math.random() * 34,
          timer: 1.15,
          maxTimer: 1.15,
        });
      }
      this.spawnTimer = Math.max(0.28, 0.92 - this.elapsed * 0.018);
    }

    // Spawn Star Shields
    this.shieldTimer -= dt;
    if (this.shieldTimer <= 0 && this.shields.length < 3) {
      this.shields.push({
        x: this.box.left + 60 + Math.random() * (this.box.right - this.box.left - 120),
        y: this.box.top + 60 + Math.random() * (this.box.bottom - this.box.top - 120),
        bob: Math.random() * 6,
      });
      this.shieldTimer = 5.5;
    }
    this.shields.forEach((s) => (s.bob += dt * 4));

    // Update meteors & detonate
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.timer -= dt;
      if (m.timer <= 0) {
        this.shake = Math.max(this.shake, 7);
        this.particles.spawn(m.x, m.y, '#F97316', 14, 240, 7, 0.45);
        this.particles.spawn(m.x, m.y, '#FACC15', 8, 150, 5, 0.35);
        soundEngine.playBump(1.0);

        for (const a of this.actors) {
          if (!a.alive || a.invulnTimer > 0) continue;
          const dist = Math.hypot(a.x - m.x, a.y - m.y);
          if (dist < m.r + a.radius * 0.5) {
            if (a.hasShield) {
              a.hasShield = false;
              a.invulnTimer = 1.0;
              this.particles.spawn(a.x, a.y, '#FACC15', 10, 180, 5, 0.4);
              if (a.isHuman) soundEngine.playClick();
            } else {
              a.hearts -= 1;
              a.invulnTimer = 0.8;
              if (a.hearts <= 0) {
                a.alive = false;
                a.elimTime = this.elapsed;
                this.particles.spawn(a.x, a.y, a.color, 12, 200, 6, 0.5);
                if (a.isHuman) soundEngine.playEliminate();
              } else if (a.isHuman) {
                soundEngine.playAlarm();
              }
            }
          } else if (dist < m.r + 75) {
            // Shockwave push
            const push = (1 - dist / (m.r + 75)) * 260;
            a.vx += ((a.x - m.x) / (dist || 1)) * push;
            a.vy += ((a.y - m.y) / (dist || 1)) * push;
          }
        }
        this.meteors.splice(i, 1);
      }
    }

    // Update actors
    for (const a of this.actors) {
      if (!a.alive) continue;
      a.dashCooldown = Math.max(0, a.dashCooldown - dt);
      a.dashTimer = Math.max(0, a.dashTimer - dt);
      a.invulnTimer = Math.max(0, a.invulnTimer - dt);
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
        // AI dodges nearest danger circle or runs toward nearby shield
        let dangerX = 0;
        let dangerY = 0;
        let inDanger = false;
        for (const m of this.meteors) {
          const d = Math.hypot(a.x - m.x, a.y - m.y);
          if (d < m.r + 36) {
            inDanger = true;
            const w = (m.r + 40 - d) / (m.timer + 0.15);
            dangerX += ((a.x - m.x) / (d || 1)) * w;
            dangerY += ((a.y - m.y) / (d || 1)) * w;
          }
        }
        if (inDanger) {
          const m = Math.hypot(dangerX, dangerY) || 1;
          dx = dangerX / m;
          dy = dangerY / m;
          if (a.dashCooldown <= 0 && Math.random() < a.aiSkill * 0.5) wantDash = true;
        } else if (!a.hasShield && this.shields.length > 0) {
          const sh = this.shields[0];
          const m = Math.hypot(sh.x - a.x, sh.y - a.y) || 1;
          dx = (sh.x - a.x) / m;
          dy = (sh.y - a.y) / m;
        } else {
          a.aiTimer -= dt;
          if (a.aiTimer <= 0) {
            a.aiTimer = 0.6 + Math.random() * 0.8;
            a.aiTargetX = this.box.left + 80 + Math.random() * (this.box.right - this.box.left - 160);
            a.aiTargetY = this.box.top + 80 + Math.random() * (this.box.bottom - this.box.top - 160);
          }
          const m = Math.hypot(a.aiTargetX - a.x, a.aiTargetY - a.y) || 1;
          if (m > 12) {
            dx = (a.aiTargetX - a.x) / m;
            dy = (a.aiTargetY - a.y) / m;
          }
        }
      }

      if (dx !== 0 || dy !== 0) {
        a.facingX = dx;
        a.facingY = dy;
      }

      if (wantDash && a.dashCooldown <= 0) {
        a.dashCooldown = 1.1;
        a.dashTimer = 0.16;
        const dirX = dx !== 0 || dy !== 0 ? dx : a.facingX;
        const dirY = dx !== 0 || dy !== 0 ? dy : a.facingY;
        a.vx += dirX * 390;
        a.vy += dirY * 390;
        a.squashX = 1.3;
        a.squashY = 0.78;
        if (a.isHuman) soundEngine.playJump();
      }

      a.vx += dx * 1250 * dt;
      a.vy += dy * 1250 * dt;
      const damp = Math.pow(0.002, dt);
      a.vx *= damp;
      a.vy *= damp;

      const spd = Math.hypot(a.vx, a.vy);
      if (spd > 235 && a.dashTimer <= 0) {
        a.vx = (a.vx / spd) * 235;
        a.vy = (a.vy / spd) * 235;
      }

      a.x = Math.max(this.box.left + a.radius, Math.min(this.box.right - a.radius, a.x + a.vx * dt));
      a.y = Math.max(this.box.top + a.radius, Math.min(this.box.bottom - a.radius, a.y + a.vy * dt));

      // Collect shields
      for (let sIdx = this.shields.length - 1; sIdx >= 0; sIdx--) {
        const sh = this.shields[sIdx];
        if (Math.hypot(a.x - sh.x, a.y - sh.y) < a.radius + 16 && !a.hasShield) {
          a.hasShield = true;
          a.score += 15;
          this.particles.spawn(sh.x, sh.y, '#FACC15', 10, 140, 5, 0.35);
          if (a.isHuman) soundEngine.playCollect();
          this.shields.splice(sIdx, 1);
        }
      }
    }

    resolveCircleCollisions(this.actors, 0.75);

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

    ctx.fillStyle = '#1C1917';
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    // Volcanic basalt floor
    ctx.fillStyle = '#292524';
    ctx.strokeStyle = '#78716C';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(
      this.box.left,
      this.box.top,
      this.box.right - this.box.left,
      this.box.bottom - this.box.top,
      16
    );
    ctx.fill();
    ctx.stroke();

    // Meteor target telegraphs
    for (const m of this.meteors) {
      const progress = 1 - m.timer / m.maxTimer;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner filling ring
      ctx.fillStyle = 'rgba(249, 115, 22, 0.35)';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * progress, 0, Math.PI * 2);
      ctx.fill();
    }

    // Star shields
    for (const sh of this.shields) {
      const y = sh.y + Math.sin(sh.bob) * 4;
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#854D0E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sh.x, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(sh.x - 3, y - 3, 4, 0, Math.PI * 2);
      ctx.fill();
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
      bannerText: soloHearts,
    };
  }
}

// ============================================================================
// 6. CROWN KEEPERS — Grab golden crowns & dash-steal from carriers
// ============================================================================
interface DroppedCrown {
  x: number;
  y: number;
  bob: number;
}

export class CrownKeepersEngine implements RealtimeMinigameEngine {
  private actors: Actor[] = [];
  private particles = new ParticlePool();
  private crowns: DroppedCrown[] = [];
  private elapsed = 0;
  private duration = 30;
  private shake = 0;
  private teamMode: TeamMode = 'ffa';
  private box = { left: 95, top: 88, right: ARENA_W - 95, bottom: ARENA_H - 52 };

  init(
    contestants: Contestant[],
    activeHumanIds: number[],
    aiDifficulty: AiDifficulty = 'medium',
    teamMode: TeamMode = 'ffa'
  ) {
    this.elapsed = 0;
    this.shake = 0;
    this.teamMode = teamMode;
    this.particles = new ParticlePool();

    const rad = getActorRadius(contestants.length);
    this.actors = createActors(contestants, activeHumanIds, rad, aiDifficulty, teamMode);
    const n = this.actors.length;
    this.actors.forEach((a, i) => {
      const ang = (i / Math.max(1, n)) * Math.PI * 2;
      const dist = n === 1 ? 120 : 180 + (i % 3) * 45;
      a.x = ARENA_W / 2 + Math.cos(ang) * dist;
      a.y = ARENA_H / 2 + 12 + Math.sin(ang) * Math.min(190, dist * 0.65);
    });

    const crownTotal = Math.max(1, Math.min(25, Math.ceil(n * 0.25)));
    this.crowns = [];
    for (let i = 0; i < crownTotal; i++) {
      this.crowns.push({
        x: this.box.left + 110 + Math.random() * (this.box.right - this.box.left - 220),
        y: this.box.top + 80 + Math.random() * (this.box.bottom - this.box.top - 160),
        bob: Math.random() * 6,
      });
    }
  }

  update(dt: number, input: InputController, singleHumanMode: boolean) {
    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 24);
    this.particles.update(dt);
    this.crowns.forEach((c) => (c.bob += dt * 4));

    for (const a of this.actors) {
      a.dashCooldown = Math.max(0, a.dashCooldown - dt);
      a.dashTimer = Math.max(0, a.dashTimer - dt);
      a.invulnTimer = Math.max(0, a.invulnTimer - dt);
      a.squashX += (1 - a.squashX) * Math.min(1, dt * 14);
      a.squashY += (1 - a.squashY) * Math.min(1, dt * 14);

      if (a.hasCrown) {
        a.score += dt * 10;
      }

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
        if (a.hasCrown) {
          // Run away from nearest non-crown chaser
          let chaser: Actor | null = null;
          let minD = 160;
          for (const o of this.actors) {
            if (o === a || o.hasCrown) continue;
            if (this.teamMode !== 'ffa' && o.team === a.team) continue;
            const d = Math.hypot(o.x - a.x, o.y - a.y);
            if (d < minD) {
              minD = d;
              chaser = o;
            }
          }
          if (chaser) {
            dx = (a.x - chaser.x) / (minD || 1);
            dy = (a.y - chaser.y) / (minD || 1);
          } else {
            if (a.aiTimer <= 0) {
              a.aiTimer = 0.9;
              a.aiTargetX = this.box.left + 80 + Math.random() * (this.box.right - this.box.left - 160);
              a.aiTargetY = this.box.top + 80 + Math.random() * (this.box.bottom - this.box.top - 160);
            }
            const m = Math.hypot(a.aiTargetX - a.x, a.aiTargetY - a.y) || 1;
            dx = (a.aiTargetX - a.x) / m;
            dy = (a.aiTargetY - a.y) / m;
          }
        } else {
          // Chase dropped crown first, else nearest crown holder
          let tx = ARENA_W / 2;
          let ty = ARENA_H / 2;
          let bestD = 9999;
          for (const c of this.crowns) {
            const d = Math.hypot(c.x - a.x, c.y - a.y);
            if (d < bestD) {
              bestD = d;
              tx = c.x;
              ty = c.y;
            }
          }
          if (this.crowns.length === 0) {
            for (const o of this.actors) {
              if (!o.hasCrown || o.invulnTimer > 0) continue;
              if (this.teamMode !== 'ffa' && o.team === a.team) continue;
              const d = Math.hypot(o.x - a.x, o.y - a.y);
              if (d < bestD) {
                bestD = d;
                tx = o.x;
                ty = o.y;
              }
            }
          }
          const m = Math.hypot(tx - a.x, ty - a.y) || 1;
          dx = (tx - a.x) / m;
          dy = (ty - a.y) / m;
          if (bestD < 70 && a.dashCooldown <= 0 && Math.random() < a.aiSkill * 0.35) {
            wantDash = true;
          }
        }
      }

      if (dx !== 0 || dy !== 0) {
        a.facingX = dx;
        a.facingY = dy;
      }

      if (wantDash && a.dashCooldown <= 0) {
        a.dashCooldown = 1.05;
        a.dashTimer = 0.2;
        const dirX = dx !== 0 || dy !== 0 ? dx : a.facingX;
        const dirY = dx !== 0 || dy !== 0 ? dy : a.facingY;
        a.vx += dirX * 430;
        a.vy += dirY * 430;
        a.squashX = 1.3;
        a.squashY = 0.76;
        if (a.isHuman) soundEngine.playJump();
      }

      a.vx += dx * 1200 * dt;
      a.vy += dy * 1200 * dt;
      const damp = Math.pow(0.0025, dt);
      a.vx *= damp;
      a.vy *= damp;

      const maxSpd = a.hasCrown ? 225 : 250;
      const spd = Math.hypot(a.vx, a.vy);
      if (spd > maxSpd && a.dashTimer <= 0) {
        a.vx = (a.vx / spd) * maxSpd;
        a.vy = (a.vy / spd) * maxSpd;
      }

      a.x = Math.max(this.box.left + a.radius, Math.min(this.box.right - a.radius, a.x + a.vx * dt));
      a.y = Math.max(this.box.top + a.radius, Math.min(this.box.bottom - a.radius, a.y + a.vy * dt));

      // Pickup dropped crown
      if (!a.hasCrown) {
        for (let i = this.crowns.length - 1; i >= 0; i--) {
          const c = this.crowns[i];
          if (Math.hypot(a.x - c.x, a.y - c.y) < a.radius + 16) {
            a.hasCrown = true;
            a.invulnTimer = 0.9;
            a.score += 15;
            this.particles.spawn(c.x, c.y, '#FACC15', 10, 150, 5, 0.4);
            if (a.isHuman) soundEngine.playCollect();
            this.crowns.splice(i, 1);
            break;
          }
        }
      }
    }

    // Steal mechanics on collision
    const n = this.actors.length;
    for (let i = 0; i < n; i++) {
      const a = this.actors[i];
      for (let j = i + 1; j < n; j++) {
        const b = this.actors[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const dSq = dx * dx + dy * dy;
        if (dSq > 0 && dSq < minDist * minDist) {
          if (this.teamMode !== 'ffa' && a.team === b.team) continue;
          if (a.hasCrown && !b.hasCrown && a.invulnTimer <= 0) {
            a.hasCrown = false;
            b.hasCrown = true;
            b.invulnTimer = 0.95;
            b.score += 15;
            this.particles.spawn(b.x, b.y, '#FACC15', 10, 170, 5, 0.4);
            if (a.isHuman || b.isHuman) {
              soundEngine.playBump(1.2);
              this.shake = 5;
            }
          } else if (b.hasCrown && !a.hasCrown && b.invulnTimer <= 0) {
            b.hasCrown = false;
            a.hasCrown = true;
            a.invulnTimer = 0.95;
            a.score += 15;
            this.particles.spawn(a.x, a.y, '#FACC15', 10, 170, 5, 0.4);
            if (a.isHuman || b.isHuman) {
              soundEngine.playBump(1.2);
              this.shake = 5;
            }
          }
        }
      }
    }

    resolveCircleCollisions(this.actors, 0.85);

    if (this.elapsed >= this.duration) {
      // End-of-round hold bonus
      for (const a of this.actors) {
        if (a.hasCrown) a.score += 60;
      }
      return { finished: true, results: buildStandardResults(this.actors, 'score') };
    }
    return { finished: false };
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    // Royal court floor
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#CA8A04';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(
      this.box.left,
      this.box.top,
      this.box.right - this.box.left,
      this.box.bottom - this.box.top,
      16
    );
    ctx.fill();
    ctx.stroke();

    // Center emblem
    ctx.strokeStyle = 'rgba(202, 138, 4, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ARENA_W / 2, ARENA_H / 2 + 16, 95, 0, Math.PI * 2);
    ctx.stroke();

    // Dropped crowns
    for (const c of this.crowns) {
      const y = c.y + Math.sin(c.bob) * 4;
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#854D0E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c.x - 13, y + 7);
      ctx.lineTo(c.x - 15, y - 8);
      ctx.lineTo(c.x - 5, y - 1);
      ctx.lineTo(c.x, y - 11);
      ctx.lineTo(c.x + 5, y - 1);
      ctx.lineTo(c.x + 15, y - 8);
      ctx.lineTo(c.x + 13, y + 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    this.particles.draw(ctx);
    for (const a of this.actors) {
      drawActor(ctx, a, true);
    }
    ctx.restore();
  }

  getHud(): MinigameHudSnapshot {
    const holders = this.actors.filter((a) => a.hasCrown).length;
    return {
      timeLeft: Math.max(0, this.duration - this.elapsed),
      aliveCount: this.actors.length,
      totalCount: this.actors.length,
      bannerText: `CROWNS ACTIVE: ${holders + this.crowns.length}`,
    };
  }
}

// ============================================================================
// 7. COLOR DASH — Match the target color before trapdoors open
// ============================================================================
const COLOR_SWATCHES = [
  { name: 'CRIMSON', fill: '#E11D48', dark: '#9F1239' },
  { name: 'COBALT', fill: '#2563EB', dark: '#1E40AF' },
  { name: 'AMBER', fill: '#D97706', dark: '#92400E' },
  { name: 'EMERALD', fill: '#16A34A', dark: '#166534' },
];

interface ColorTile {
  x: number;
  y: number;
  w: number;
  h: number;
  colorIdx: number;
}

export class ColorDashEngine implements RealtimeMinigameEngine {
  private actors: Actor[] = [];
  private particles = new ParticlePool();
  private tiles: ColorTile[] = [];
  private cols = 6;
  private rows = 4;
  private gridLeft = 175;
  private gridTop = 128;
  private cellW = 155;
  private cellH = 128;
  private targetColorIdx = 0;
  private phase: 'RUN' | 'DROP' = 'RUN';
  private phaseTimer = 3.4;
  private wave = 1;
  private elapsed = 0;
  private duration = 32;
  private shake = 0;
  private teamMode: TeamMode = 'ffa';

  init(
    contestants: Contestant[],
    activeHumanIds: number[],
    aiDifficulty: AiDifficulty = 'medium',
    teamMode: TeamMode = 'ffa'
  ) {
    this.elapsed = 0;
    this.wave = 1;
    this.phase = 'RUN';
    this.phaseTimer = 3.4;
    this.shake = 0;
    this.teamMode = teamMode;
    this.particles = new ParticlePool();
    this.shuffleBoard();

    const rad = getActorRadius(contestants.length);
    this.actors = createActors(contestants, activeHumanIds, rad, aiDifficulty, teamMode);
    this.actors.forEach((a, i) => {
      const col = i % this.cols;
      const row = Math.floor(i / this.cols) % this.rows;
      a.x = this.gridLeft + (col + 0.5) * this.cellW + (Math.random() - 0.5) * 35;
      a.y = this.gridTop + (row + 0.5) * this.cellH + (Math.random() - 0.5) * 28;
    });
  }

  private shuffleBoard() {
    this.tiles = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        this.tiles.push({
          x: this.gridLeft + c * this.cellW,
          y: this.gridTop + r * this.cellH,
          w: this.cellW - 6,
          h: this.cellH - 6,
          colorIdx: (r * this.cols + c + Math.floor(Math.random() * 4)) % 4,
        });
      }
    }
    this.targetColorIdx = Math.floor(Math.random() * 4);
  }

  private getTileAt(x: number, y: number): ColorTile | null {
    const col = Math.floor((x - this.gridLeft) / this.cellW);
    const row = Math.floor((y - this.gridTop) / this.cellH);
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return null;
    return this.tiles[row * this.cols + col] ?? null;
  }

  update(dt: number, input: InputController, singleHumanMode: boolean) {
    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 24);
    this.particles.update(dt);

    this.phaseTimer -= dt;
    if (this.phaseTimer <= 0) {
      if (this.phase === 'RUN') {
        this.phase = 'DROP';
        this.phaseTimer = 1.35;
        this.shake = 8;
        soundEngine.playAlarm();
      } else {
        this.wave += 1;
        this.phase = 'RUN';
        this.phaseTimer = Math.max(1.75, 3.4 - this.wave * 0.25);
        this.shuffleBoard();
        soundEngine.playClick();
      }
    }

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
        // AI runs to nearest tile matching targetColorIdx
        let bestTile: ColorTile | null = null;
        let bestD = 99999;
        for (const t of this.tiles) {
          if (t.colorIdx !== this.targetColorIdx) continue;
          const cx = t.x + t.w / 2;
          const cy = t.y + t.h / 2;
          const d = Math.hypot(cx - a.x, cy - a.y);
          if (d < bestD) {
            bestD = d;
            bestTile = t;
          }
        }
        if (bestTile && this.phase === 'RUN') {
          const tx = bestTile.x + bestTile.w / 2 + ((a.id % 5) - 2) * 14;
          const ty = bestTile.y + bestTile.h / 2 + ((a.id % 3) - 1) * 14;
          const m = Math.hypot(tx - a.x, ty - a.y);
          if (m > 10) {
            dx = (tx - a.x) / m;
            dy = (ty - a.y) / m;
          }
          if (bestD > 190 && a.dashCooldown <= 0 && Math.random() < a.aiSkill * 0.35) {
            wantDash = true;
          }
        }
      }

      if (dx !== 0 || dy !== 0) {
        a.facingX = dx;
        a.facingY = dy;
      }

      if (wantDash && a.dashCooldown <= 0) {
        a.dashCooldown = 1.05;
        a.dashTimer = 0.16;
        const dirX = dx !== 0 || dy !== 0 ? dx : a.facingX;
        const dirY = dx !== 0 || dy !== 0 ? dy : a.facingY;
        a.vx += dirX * 400;
        a.vy += dirY * 400;
        a.squashX = 1.3;
        a.squashY = 0.76;
        if (a.isHuman) soundEngine.playJump();
      }

      a.vx += dx * 1300 * dt;
      a.vy += dy * 1300 * dt;
      const damp = Math.pow(0.002, dt);
      a.vx *= damp;
      a.vy *= damp;

      const spd = Math.hypot(a.vx, a.vy);
      if (spd > 265 && a.dashTimer <= 0) {
        a.vx = (a.vx / spd) * 265;
        a.vy = (a.vy / spd) * 265;
      }

      a.x = Math.max(this.gridLeft + a.radius, Math.min(this.gridLeft + this.cols * this.cellW - a.radius, a.x + a.vx * dt));
      a.y = Math.max(this.gridTop + a.radius, Math.min(this.gridTop + this.rows * this.cellH - a.radius, a.y + a.vy * dt));

      if (this.phase === 'DROP') {
        const tile = this.getTileAt(a.x, a.y);
        if (!tile || tile.colorIdx !== this.targetColorIdx) {
          a.alive = false;
          a.elimTime = this.elapsed;
          this.particles.spawn(a.x, a.y, a.color, 12, 200, 6, 0.5, 220);
          if (a.isHuman) soundEngine.playEliminate();
        }
      }
    }

    resolveCircleCollisions(this.actors, 0.9);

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

    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    // Draw target swatch plaque at top center
    const swatch = COLOR_SWATCHES[this.targetColorIdx];
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(ARENA_W / 2 - 150, 56, 300, 52, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = swatch.fill;
    ctx.beginPath();
    ctx.roundRect(ARENA_W / 2 - 138, 66, 32, 32, 6);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 18px "Bricolage Grotesque", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      this.phase === 'DROP' ? `SAFE: ${swatch.name}` : `STAND ON ${swatch.name}`,
      ARENA_W / 2 - 92,
      88
    );

    // Draw mosaic floor
    for (const t of this.tiles) {
      if (this.phase === 'DROP' && t.colorIdx !== this.targetColorIdx) continue;
      const c = COLOR_SWATCHES[t.colorIdx];
      ctx.fillStyle = c.dark;
      ctx.beginPath();
      ctx.roundRect(t.x, t.y + 6, t.w, t.h, 10);
      ctx.fill();

      ctx.fillStyle = c.fill;
      ctx.beginPath();
      ctx.roundRect(t.x, t.y, t.w, t.h, 10);
      ctx.fill();
    }

    this.particles.draw(ctx);
    for (const a of this.actors) {
      drawActor(ctx, a, true);
    }
    ctx.restore();
  }

  getHud(): MinigameHudSnapshot {
    const alive = this.actors.filter((a) => a.alive);
    return {
      timeLeft: Math.max(0, this.duration - this.elapsed),
      aliveCount: alive.length,
      totalCount: this.actors.length,
      bannerText: this.phase === 'RUN' ? `DROP IN ${this.phaseTimer.toFixed(1)}s` : 'TRAPDOORS OPEN!',
    };
  }
}

// ============================================================================
// 8. TUG-OF-CHAOS — Rhythm-timed rope pull over the canyon
// ============================================================================
export class TugOfChaosEngine implements RealtimeMinigameEngine {
  private actors: Actor[] = [];
  private particles = new ParticlePool();
  private ropeOffset = 0; // negative = Left (Team 0) winning, positive = Right (Team 1) winning
  private winThreshold = 235;
  private meters: { pos: number; dir: number; speed: number; feedbackTimer: number; feedbackText: string }[] = [];
  private elapsed = 0;
  private duration = 28;
  private shake = 0;

  init(
    contestants: Contestant[],
    activeHumanIds: number[],
    aiDifficulty: AiDifficulty = 'medium',
    teamMode: TeamMode = 'ffa'
  ) {
    this.elapsed = 0;
    this.ropeOffset = 0;
    this.shake = 0;
    this.particles = new ParticlePool();

    const rad = getActorRadius(contestants.length);
    this.actors = createActors(contestants, activeHumanIds, rad, aiDifficulty, teamMode);

    // In 1-player solo, P1 gets Team 0 vs a small Titan Bot force (simulated)
    this.actors.forEach((a, i) => {
      if (this.actors.length === 1) {
        a.team = 0;
      } else if (teamMode === 'ffa') {
        a.team = i % 2 === 0 ? 0 : 1;
      } else {
        a.team = a.team % 2;
      }
    });

    this.meters = [0, 1, 2, 3].map((slot) => ({
      pos: 0.5,
      dir: 1,
      speed: 1.55 + slot * 0.1,
      feedbackTimer: 0,
      feedbackText: '',
    }));

    this.positionActors();
  }

  private positionActors() {
    const leftTeam = this.actors.filter((a) => a.team === 0);
    const rightTeam = this.actors.filter((a) => a.team === 1);

    leftTeam.forEach((a, idx) => {
      const row = idx % 5;
      const col = Math.floor(idx / 5);
      a.x = ARENA_W / 2 - 190 - col * 28 + this.ropeOffset;
      a.y = ARENA_H / 2 - 60 + row * 34;
      a.facingX = -1;
      a.facingY = 0;
    });

    rightTeam.forEach((a, idx) => {
      const row = idx % 5;
      const col = Math.floor(idx / 5);
      a.x = ARENA_W / 2 + 190 + col * 28 + this.ropeOffset;
      a.y = ARENA_H / 2 - 60 + row * 34;
      a.facingX = 1;
      a.facingY = 0;
    });
  }

  update(dt: number, input: InputController, singleHumanMode: boolean) {
    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 22);
    this.particles.update(dt);

    let leftForce = 0;
    let rightForce = 0;

    // Update rhythm meters for human slots
    for (let s = 0; s < 4; s++) {
      const m = this.meters[s];
      m.feedbackTimer = Math.max(0, m.feedbackTimer - dt);
      m.pos += m.dir * m.speed * dt;
      if (m.pos >= 1) {
        m.pos = 1;
        m.dir = -1;
      } else if (m.pos <= 0) {
        m.pos = 0;
        m.dir = 1;
      }
    }

    for (const a of this.actors) {
      a.squashX += (1 - a.squashX) * Math.min(1, dt * 14);
      a.squashY += (1 - a.squashY) * Math.min(1, dt * 14);

      if (a.isHuman) {
        const s = input.getSlotInput(a.controlSlot, singleHumanMode);
        if (s.actionJustPressed) {
          const m = this.meters[a.controlSlot];
          const distFromCenter = Math.abs(m.pos - 0.5);
          let power = 14;
          if (distFromCenter < 0.13) {
            power = 48; // 3x Mega pull!
            m.feedbackText = 'MEGA PULL!';
            this.shake = 6;
            this.particles.spawn(a.x, a.y, '#FACC15', 8, 160, 5, 0.35);
            soundEngine.playCollect();
          } else {
            m.feedbackText = 'GOOD';
            this.particles.spawn(a.x, a.y, '#FFFFFF', 4, 90, 4, 0.25);
            soundEngine.playBump(0.8);
          }
          m.feedbackTimer = 0.45;
          a.squashX = 1.25;
          a.squashY = 0.8;
          a.score += power;
          if (a.team === 0) leftForce += power;
          else rightForce += power;
        }
      } else {
        // AI pulls periodically based on skill
        a.aiTimer -= dt;
        if (a.aiTimer <= 0) {
          a.aiTimer = 0.35 + (1 - a.aiSkill) * 0.45;
          const power = 12 + a.aiSkill * 16;
          a.score += power * 0.4;
          if (a.team === 0) leftForce += power;
          else rightForce += power;
        }
      }
    }

    // In 1-player solo mode, simulate the opposing Titan machine pull
    if (this.actors.length === 1) {
      rightForce += 44 * dt * 2.2;
    }

    // Apply net rope velocity
    const net = rightForce - leftForce;
    this.ropeOffset += net * 0.65;
    // Gentle spring tension
    this.positionActors();

    const wonByKnockout = Math.abs(this.ropeOffset) >= this.winThreshold;
    if (wonByKnockout || this.elapsed >= this.duration) {
      const winnerTeam: 0 | 1 = this.ropeOffset < 0 ? 0 : 1;
      for (const a of this.actors) {
        if (a.team === winnerTeam) {
          a.alive = true;
          a.score += 100;
        } else {
          a.alive = false;
          a.elimTime = this.elapsed;
        }
      }
      soundEngine.playVictory();
      return { finished: true, results: buildStandardResults(this.actors, 'score') };
    }
    return { finished: false };
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    ctx.fillStyle = '#1E1B4B';
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);

    // Left platform (Team Crimson) & Right platform (Team Cobalt)
    ctx.fillStyle = '#312E81';
    ctx.fillRect(40, 180, ARENA_W / 2 - 140, 320);
    ctx.fillRect(ARENA_W / 2 + 100, 180, ARENA_W / 2 - 140, 320);

    // Central abyss pit
    ctx.fillStyle = '#09090B';
    ctx.fillRect(ARENA_W / 2 - 100, 160, 200, 360);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 3;
    ctx.strokeRect(ARENA_W / 2 - 100, 160, 200, 360);

    // Team labels
    ctx.font = '700 18px "Bricolage Grotesque", sans-serif';
    ctx.fillStyle = '#FDA4AF';
    ctx.textAlign = 'left';
    ctx.fillText('TEAM CRIMSON', 64, 212);

    ctx.fillStyle = '#93C5FD';
    ctx.textAlign = 'right';
    ctx.fillText(this.actors.length === 1 ? 'TITAN MACHINE' : 'TEAM COBALT', ARENA_W - 64, 212);

    // Draw rope
    const ropeY = ARENA_H / 2 + 8;
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(80, ropeY);
    ctx.lineTo(ARENA_W - 80, ropeY);
    ctx.stroke();

    // Center flag marker
    const flagX = ARENA_W / 2 + this.ropeOffset;
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(flagX, ropeY - 26);
    ctx.lineTo(flagX + 24, ropeY - 12);
    ctx.lineTo(flagX, ropeY + 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(flagX - 2, ropeY - 26, 4, 42);

    this.particles.draw(ctx);
    for (const a of this.actors) {
      drawActor(ctx, a, true);
    }

    // Draw rhythm bars for active human slots
    const activeHumans = this.actors.filter((a) => a.isHuman);
    const barW = 220;
    activeHumans.forEach((h, idx) => {
      const m = this.meters[h.controlSlot];
      const bx = ARENA_W / 2 - ((activeHumans.length * (barW + 20) - 20) / 2) + idx * (barW + 20);
      const by = ARENA_H - 94;

      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, barW, 38, 8);
      ctx.fill();
      ctx.stroke();

      // Sweet spot zone
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(bx + barW * 0.37, by + 6, barW * 0.26, 26);

      // Moving needle
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx + m.pos * (barW - 8), by + 3, 8, 32);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        m.feedbackTimer > 0 ? m.feedbackText : `P${h.controlSlot + 1} TAP ACTION IN GOLD`,
        bx + barW / 2,
        by - 8
      );
    });

    ctx.restore();
  }

  getHud(): MinigameHudSnapshot {
    const lead = this.ropeOffset < -15 ? 'CRIMSON LEADING' : this.ropeOffset > 15 ? 'COBALT LEADING' : 'EVEN PULL!';
    return {
      timeLeft: Math.max(0, this.duration - this.elapsed),
      aliveCount: this.actors.length,
      totalCount: this.actors.length,
      bannerText: lead,
    };
  }
}
