import { soundEngine } from '../../audio/soundEngine';
import { ArenaMapSpec, getWeaponSpec, resolveArenaMap } from '../../data/arenaConfig';
import { AiDifficulty, ArenaMapId, Contestant, RoundResultEntry, TeamMode, WeaponId } from '../../types/game';
import { getTeamMeta } from '../../utils/players';
import { MinigameHudSnapshot, RealtimeMinigameEngine } from './enginesPart1';
import {
  ARENA_H,
  ARENA_W,
  Actor,
  InputController,
  ParticlePool,
  applyMapPhysicsToActor,
  buildStandardResults,
  createActors,
  defineShapePath,
  drawArenaMapBackdrop,
  drawStickman,
  getPaintedImage,
  resolveCircleCollisions,
} from './shared';

// ============================================================================
// 9. STICKMAN BRAWL — Armed stickmen on preset or random arena maps
// ============================================================================
interface Projectile {
  ownerId: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'arrow' | 'boomerang' | 'bolt';
  color: string;
  damage: number;
  knockback: number;
  life: number;
  maxLife: number;
  spin: number;
}

interface SlashEffect {
  x: number;
  y: number;
  angle: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  isRing?: boolean;
}

export class StickmanBrawlEngine implements RealtimeMinigameEngine {
  private actors: Actor[] = [];
  private shadowEnemies: Actor[] = []; // used only when totalPlayers === 1
  private projectiles: Projectile[] = [];
  private slashes: SlashEffect[] = [];
  private particles = new ParticlePool();
  private map!: ArenaMapSpec;
  private elapsed = 0;
  private duration = 38;
  private shake = 0;
  private hitstop = 0;
  private box = { left: 70, top: 76, right: ARENA_W - 70, bottom: ARENA_H - 44 };
  private shadowSpawnTimer = 1.0;
  private teamMode: TeamMode = 'ffa';

  constructor(private mapId: ArenaMapId = 'random') {}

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
    this.projectiles = [];
    this.slashes = [];
    this.shadowEnemies = [];
    this.shadowSpawnTimer = 0.8;
    this.particles = new ParticlePool();
    this.map = resolveArenaMap(this.mapId);

    const rad = contestants.length <= 20 ? 18 : contestants.length <= 50 ? 15 : 13;
    this.actors = createActors(contestants, activeHumanIds, rad, aiDifficulty, teamMode);
    const hp = contestants.length <= 12 ? 4 : 3;

    this.actors.forEach((a, i) => {
      a.hearts = contestants.length === 1 ? 5 : hp;
      a.maxHearts = a.hearts;
      const cols = Math.ceil(Math.sqrt(this.actors.length));
      const c = i % cols;
      const r = Math.floor(i / cols);
      const spanW = this.box.right - this.box.left - 160;
      const spanH = this.box.bottom - this.box.top - 140;
      a.x = this.box.left + 80 + ((c + 0.5) / Math.max(1, cols)) * spanW + (Math.random() - 0.5) * 18;
      a.y = this.box.top + 70 + ((r + 0.5) / Math.max(1, Math.ceil(this.actors.length / cols))) * spanH + (Math.random() - 0.5) * 18;
    });
  }

  private spawnShadowWave() {
    for (let i = 0; i < 3; i++) {
      const edge = Math.floor(Math.random() * 4);
      const sx =
        edge === 0 ? this.box.left + 40 : edge === 1 ? this.box.right - 40 : this.box.left + 140 + Math.random() * 900;
      const sy =
        edge === 2 ? this.box.top + 40 : edge === 3 ? this.box.bottom - 40 : this.box.top + 100 + Math.random() * 400;
      const weapons: Exclude<WeaponId, 'random'>[] = ['sword', 'hammer', 'spear', 'bow', 'boomerang', 'blaster'];
      this.shadowEnemies.push({
        id: -(Date.now() + Math.random() * 1000 + i),
        name: 'Shadow',
        isHuman: false,
        controlSlot: -1,
        color: '#334155',
        accentColor: '#94A3B8',
        paintMode: 'solid',
        weapon: weapons[Math.floor(Math.random() * weapons.length)],
        shape: 'circle',
        x: sx,
        y: sy,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        radius: 17,
        alive: true,
        elimTime: 9999,
        finishTime: 9999,
        score: 0,
        dashCooldown: 0.8,
        dashTimer: 0,
        stunTimer: 0,
        invulnTimer: 0.4,
        attackSwingTimer: 0,
        walkPhase: 0,
        hasShield: false,
        hasCrown: false,
        hearts: 2,
        maxHearts: 2,
        team: 1,
        teamMode: 'ffa',
        squashX: 1,
        squashY: 1,
        facingX: 1,
        facingY: 0,
        aiSkill: 0.65,
        aiTimer: 0.2,
        aiTargetX: ARENA_W / 2,
        aiTargetY: ARENA_H / 2,
        aiAggressive: true,
        kills: 0,
      });
    }
  }

  private performAttack(a: Actor, targets: Actor[]) {
    const spec = getWeaponSpec(a.weapon);
    a.dashCooldown = spec.cooldown;
    a.attackSwingTimer = 0.24;
    a.squashX = 1.24;
    a.squashY = 0.8;

    const ang = Math.atan2(a.facingY, a.facingX);

    if (spec.isRanged) {
      const kind =
        a.weapon === 'bow' ? 'arrow' : a.weapon === 'boomerang' ? 'boomerang' : 'bolt';
      const speed = kind === 'arrow' ? 640 : kind === 'bolt' ? 720 : 480;
      this.projectiles.push({
        ownerId: a.id,
        x: a.x + Math.cos(ang) * (a.radius + 10),
        y: a.y + Math.sin(ang) * (a.radius + 10),
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        kind,
        color: spec.color,
        damage: spec.damage,
        knockback: spec.knockback,
        life: kind === 'boomerang' ? 1.35 : 0.9,
        maxLife: kind === 'boomerang' ? 1.35 : 0.9,
        spin: 0,
      });
      if (a.isHuman) soundEngine.playJump();
      return;
    }

    // Melee lunge
    const lunge = a.weapon === 'spear' ? 240 : 125;
    a.vx += Math.cos(ang) * lunge;
    a.vy += Math.sin(ang) * lunge;

    this.slashes.push({
      x: a.x + Math.cos(ang) * (a.weapon === 'hammer' ? 24 : 18),
      y: a.y + Math.sin(ang) * (a.weapon === 'hammer' ? 24 : 18),
      angle: ang,
      radius: spec.range,
      color: spec.color,
      life: 0.18,
      maxLife: 0.18,
      isRing: a.weapon === 'hammer',
    });

    if (a.isHuman) soundEngine.playBump(a.weapon === 'hammer' ? 1.3 : 0.9);

    for (const t of targets) {
      if (t === a || !t.alive || t.invulnTimer > 0) continue;
      if (this.teamMode !== 'ffa' && a.id >= 0 && t.id >= 0 && t.team === a.team) continue;
      const dx = t.x - a.x;
      const dy = t.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= spec.range + t.radius) {
        if (a.weapon !== 'hammer') {
          const dot = (dx / (dist || 1)) * a.facingX + (dy / (dist || 1)) * a.facingY;
          if (dot < -0.15) continue;
        }
        this.damageActor(t, a, spec.damage, spec.knockback, dx / (dist || 1), dy / (dist || 1));
      }
    }
  }

  private damageActor(
    victim: Actor,
    attacker: Actor | null,
    dmg: number,
    kb: number,
    nx: number,
    ny: number
  ) {
    victim.hearts -= dmg;
    victim.invulnTimer = 0.42;
    victim.vx += nx * kb;
    victim.vy += ny * kb;
    victim.squashX = 0.72;
    victim.squashY = 1.32;
    this.particles.spawn(victim.x, victim.y, '#FACC15', 8, 180, 5, 0.35);

    if (victim.isHuman || attacker?.isHuman) {
      this.shake = Math.max(this.shake, 7);
      this.hitstop = 0.03;
      soundEngine.playBump(1.2);
    }

    if (attacker) {
      attacker.score += 12;
    }

    if (victim.hearts <= 0) {
      victim.alive = false;
      victim.elimTime = this.elapsed;
      this.particles.spawn(victim.x, victim.y, victim.color, 14, 220, 6, 0.5);
      if (attacker) {
        attacker.score += 30;
        attacker.kills += 1;
      }
      if (victim.isHuman) soundEngine.playEliminate();
    }
  }

  update(dt: number, input: InputController, singleHumanMode: boolean) {
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      this.particles.update(dt * 0.35);
      return { finished: false };
    }

    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 26);
    this.particles.update(dt);

    const isSolo = this.actors.length === 1;
    if (isSolo) {
      this.shadowSpawnTimer -= dt;
      if (this.shadowSpawnTimer <= 0 && this.shadowEnemies.filter((s) => s.alive).length < 6) {
        this.spawnShadowWave();
        this.shadowSpawnTimer = 4.5;
      }
    }

    const allCombatants = isSolo ? [...this.actors, ...this.shadowEnemies] : this.actors;

    for (const a of allCombatants) {
      if (!a.alive) continue;
      a.dashCooldown = Math.max(0, a.dashCooldown - dt);
      a.invulnTimer = Math.max(0, a.invulnTimer - dt);
      a.attackSwingTimer = Math.max(0, a.attackSwingTimer - dt);
      a.squashX += (1 - a.squashX) * Math.min(1, dt * 14);
      a.squashY += (1 - a.squashY) * Math.min(1, dt * 14);

      let dx = 0;
      let dy = 0;
      let wantAttack = false;

      if (a.isHuman) {
        const s = input.getSlotInput(a.controlSlot, singleHumanMode, a.x, a.y);
        dx = s.dx;
        dy = s.dy;
        wantAttack = s.actionJustPressed || s.actionHeld;
      } else {
        // AI Stickman seeks nearest living target & uses weapon range
        let nearest: Actor | null = null;
        let nearDist = 99999;
        for (const other of allCombatants) {
          if (other === a || !other.alive) continue;
          if (a.id < 0 && other.id < 0) continue; // shadows don't fight shadows
          if (this.teamMode !== 'ffa' && a.id >= 0 && other.id >= 0 && other.team === a.team) continue;
          const d = Math.hypot(other.x - a.x, other.y - a.y);
          if (d < nearDist) {
            nearDist = d;
            nearest = other;
          }
        }
        if (nearest) {
          const spec = getWeaponSpec(a.weapon);
          const idealDist = spec.isRanged ? 190 : spec.range * 0.78;
          const dirX = (nearest.x - a.x) / (nearDist || 1);
          const dirY = (nearest.y - a.y) / (nearDist || 1);
          a.facingX = dirX;
          a.facingY = dirY;

          if (nearDist > idealDist) {
            dx = dirX;
            dy = dirY;
          } else if (spec.isRanged && nearDist < 110) {
            dx = -dirX;
            dy = -dirY;
          } else {
            dx = -dirY * 0.5;
            dy = dirX * 0.5;
          }

          if (nearDist <= spec.range + 22 && a.dashCooldown <= 0 && Math.random() < a.aiSkill * 0.45) {
            wantAttack = true;
          }
        }
      }

      if (dx !== 0 || dy !== 0) {
        if (a.isHuman) {
          a.facingX = dx;
          a.facingY = dy;
        }
        a.walkPhase += dt * 14;
      }

      if (wantAttack && a.dashCooldown <= 0) {
        this.performAttack(a, allCombatants);
      }

      const accel = 1280 * this.map.friction;
      a.vx += dx * accel * dt;
      a.vy += dy * accel * dt;
      const damp = Math.pow(this.map.friction < 0.5 ? 0.16 : 0.002, dt);
      a.vx *= damp;
      a.vy *= damp;

      const spd = Math.hypot(a.vx, a.vy);
      if (spd > 240 && a.invulnTimer <= 0) {
        a.vx = (a.vx / spd) * 240;
        a.vy = (a.vy / spd) * 240;
      }

      a.x += a.vx * dt;
      a.y += a.vy * dt;

      applyMapPhysicsToActor(a, this.map, this.box, () => {
        this.damageActor(a, null, 1, 220, 0, -1);
      });
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.spin += dt * 16;

      if (p.kind === 'boomerang' && p.life < p.maxLife * 0.55) {
        const owner = allCombatants.find((c) => c.id === p.ownerId);
        if (owner && owner.alive) {
          const rx = owner.x - p.x;
          const ry = owner.y - p.y;
          const m = Math.hypot(rx, ry) || 1;
          p.vx += (rx / m) * 1400 * dt;
          p.vy += (ry / m) * 1400 * dt;
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      let remove =
        p.life <= 0 ||
        p.x < this.box.left ||
        p.x > this.box.right ||
        p.y < this.box.top ||
        p.y > this.box.bottom;

      if (!remove) {
        const owner = allCombatants.find((c) => c.id === p.ownerId) ?? null;
        for (const t of allCombatants) {
          if (!t.alive || t.id === p.ownerId || t.invulnTimer > 0) continue;
          if (this.teamMode !== 'ffa' && owner && owner.id >= 0 && t.id >= 0 && owner.team === t.team) {
            continue;
          }
          if (Math.hypot(t.x - p.x, t.y - p.y) < t.radius + 7) {
            const m = Math.hypot(p.vx, p.vy) || 1;
            this.damageActor(t, owner, p.damage, p.knockback, p.vx / m, p.vy / m);
            if (p.kind !== 'boomerang') {
              remove = true;
              break;
            }
          }
        }
      }

      if (remove) {
        this.projectiles.splice(i, 1);
      }
    }

    // Update slash visuals
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }

    resolveCircleCollisions(allCombatants, 0.75);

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

    drawArenaMapBackdrop(ctx, this.map, this.box);

    // Draw slash arcs
    for (const s of this.slashes) {
      const alpha = s.life / s.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha * 0.75;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.isRing ? 8 : 10;
      ctx.beginPath();
      if (s.isRing) {
        ctx.arc(s.x, s.y, s.radius * (1 - alpha * 0.3), 0, Math.PI * 2);
      } else {
        ctx.arc(s.x, s.y, s.radius, s.angle - 0.85, s.angle + 0.85);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Draw projectiles
    for (const p of this.projectiles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.kind === 'boomerang' ? p.spin : Math.atan2(p.vy, p.vx));
      if (p.kind === 'arrow') {
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(12, 0);
        ctx.stroke();
      } else if (p.kind === 'boomerang') {
        ctx.strokeStyle = '#2DD4BF';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-8, -8);
        ctx.lineTo(8, 0);
        ctx.lineTo(-8, 8);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#FB7185';
        ctx.beginPath();
        ctx.roundRect(-8, -3, 16, 6, 3);
        ctx.fill();
      }
      ctx.restore();
    }

    this.particles.draw(ctx);

    for (const s of this.shadowEnemies) {
      drawStickman(ctx, s, false);
    }
    for (const a of this.actors) {
      drawStickman(ctx, a, true);
    }

    ctx.restore();
  }

  getHud(): MinigameHudSnapshot {
    const aliveList = this.actors.filter((a) => a.alive);
    const p1 = this.actors.find((a) => a.isHuman);
    const wepLabel = p1 ? getWeaponSpec(p1.weapon).name : '';
    let subText = p1 ? `Weapon: ${wepLabel} · KO Score: ${Math.round(p1.score)}` : undefined;
    if (this.teamMode !== 'ffa') {
      const teamIds = Array.from(
        new Set(this.actors.filter((a) => a.team < 1000).map((a) => a.team))
      ).sort((a, b) => a - b);
      const teamSummary = teamIds
        .slice(0, 4)
        .map((tid) => `T${tid + 1}:${aliveList.filter((a) => a.team === tid).length}`)
        .join(' vs ');
      subText = p1 ? `${wepLabel} · ${teamSummary}` : teamSummary;
    }
    return {
      timeLeft: Math.max(0, this.duration - this.elapsed),
      aliveCount: aliveList.length,
      totalCount: this.actors.length,
      bannerText: this.map.name,
      subText,
    };
  }
}

// ============================================================================
// 10. SNAKE ARENA — 1 to 100 Slithering Snakes with Paint/Color & Arena Maps
// ============================================================================
interface SnakeEntity {
  actor: Actor;
  angle: number;
  speed: number;
  length: number;
  segments: { x: number; y: number }[];
  boosting: boolean;
}

interface EnergyOrb {
  x: number;
  y: number;
  r: number;
  color: string;
  value: number;
}

export class SnakeArenaEngine implements RealtimeMinigameEngine {
  private snakes: SnakeEntity[] = [];
  private orbs: EnergyOrb[] = [];
  private particles = new ParticlePool();
  private map!: ArenaMapSpec;
  private elapsed = 0;
  private duration = 40;
  private shake = 0;
  private box = { left: 60, top: 72, right: ARENA_W - 60, bottom: ARENA_H - 42 };
  private orbColors = ['#FACC15', '#38BDF8', '#FB7185', '#4ADE80', '#C084FC'];
  private teamMode: TeamMode = 'ffa';

  constructor(private mapId: ArenaMapId = 'random') {}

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
    this.map = resolveArenaMap(this.mapId);
    this.orbs = [];

    const actors = createActors(
      contestants,
      activeHumanIds,
      contestants.length > 40 ? 9 : 11,
      aiDifficulty,
      teamMode
    );
    const n = actors.length;

    this.snakes = actors.map((a, i) => {
      const cols = Math.ceil(Math.sqrt(n));
      const c = i % cols;
      const r = Math.floor(i / cols);
      const w = this.box.right - this.box.left - 140;
      const h = this.box.bottom - this.box.top - 120;
      a.x = this.box.left + 70 + ((c + 0.5) / Math.max(1, cols)) * w;
      a.y = this.box.top + 60 + ((r + 0.5) / Math.max(1, Math.ceil(n / cols))) * h;

      const angle = (i * 1.7) % (Math.PI * 2);
      const initLen = 8;
      const segments: { x: number; y: number }[] = [];
      for (let s = 0; s < initLen; s++) {
        segments.push({
          x: a.x - Math.cos(angle) * s * 8,
          y: a.y - Math.sin(angle) * s * 8,
        });
      }

      return {
        actor: a,
        angle,
        speed: 175,
        length: initLen,
        segments,
        boosting: false,
      };
    });

    const orbTarget = Math.min(130, 45 + n);
    for (let i = 0; i < orbTarget; i++) {
      this.spawnOrb();
    }
  }

  private spawnOrb(x?: number, y?: number, value = 1) {
    this.orbs.push({
      x: x ?? this.box.left + 35 + Math.random() * (this.box.right - this.box.left - 70),
      y: y ?? this.box.top + 35 + Math.random() * (this.box.bottom - this.box.top - 70),
      r: value > 1 ? 8 : 5,
      color: this.orbColors[Math.floor(Math.random() * this.orbColors.length)],
      value,
    });
  }

  private killSnake(s: SnakeEntity) {
    if (!s.actor.alive) return;
    s.actor.alive = false;
    s.actor.elimTime = this.elapsed;
    this.particles.spawn(s.actor.x, s.actor.y, s.actor.color, 12, 180, 5, 0.45);
    if (s.actor.isHuman) {
      soundEngine.playEliminate();
      this.shake = 9;
    }
    // Drop glowing orbs along body
    for (let i = 0; i < s.segments.length; i += 3) {
      if (this.orbs.length < 240) {
        this.spawnOrb(s.segments[i].x, s.segments[i].y, 2);
      }
    }
  }

  update(dt: number, input: InputController, singleHumanMode: boolean) {
    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 24);
    this.particles.update(dt);

    while (this.orbs.length < 55) {
      this.spawnOrb();
    }

    for (const s of this.snakes) {
      const a = s.actor;
      if (!a.alive) continue;

      let targetDx = Math.cos(s.angle);
      let targetDy = Math.sin(s.angle);
      let wantBoost = false;

      if (a.isHuman) {
        const inp = input.getSlotInput(a.controlSlot, singleHumanMode, a.x, a.y);
        if (inp.dx !== 0 || inp.dy !== 0) {
          targetDx = inp.dx;
          targetDy = inp.dy;
        }
        wantBoost = inp.actionHeld;
      } else {
        // Smart AI snake: avoid walls & other snake bodies, seek nearest orb
        const margin = 65;
        if (a.x < this.box.left + margin) targetDx = 1;
        else if (a.x > this.box.right - margin) targetDx = -1;
        else if (a.y < this.box.top + margin) targetDy = 1;
        else if (a.y > this.box.bottom - margin) targetDy = -1;
        else {
          a.aiTimer -= dt;
          if (a.aiTimer <= 0) {
            a.aiTimer = 0.25 + Math.random() * 0.35;
            let bestOrb: EnergyOrb | null = null;
            let bestD = 260;
            for (let k = 0; k < Math.min(20, this.orbs.length); k++) {
              const o = this.orbs[Math.floor(Math.random() * this.orbs.length)];
              const d = Math.hypot(o.x - a.x, o.y - a.y);
              if (d < bestD) {
                bestD = d;
                bestOrb = o;
              }
            }
            if (bestOrb) {
              a.aiTargetX = bestOrb.x;
              a.aiTargetY = bestOrb.y;
            }
          }
          const dx = a.aiTargetX - a.x;
          const dy = a.aiTargetY - a.y;
          const m = Math.hypot(dx, dy) || 1;
          targetDx = dx / m;
          targetDy = dy / m;
        }
      }

      // Smooth angular turn
      const desiredAngle = Math.atan2(targetDy, targetDx);
      const diff = Math.atan2(Math.sin(desiredAngle - s.angle), Math.cos(desiredAngle - s.angle));
      const turnRate = 5.4;
      s.angle += Math.max(-turnRate * dt, Math.min(turnRate * dt, diff));
      a.facingX = Math.cos(s.angle);
      a.facingY = Math.sin(s.angle);

      s.boosting = wantBoost && s.length > 6;
      const spd = s.boosting ? 285 : 175;
      a.x += Math.cos(s.angle) * spd * dt;
      a.y += Math.sin(s.angle) * spd * dt;

      if (s.boosting && Math.random() < 0.35) {
        this.particles.spawn(a.x, a.y, a.color, 1, 50, 3, 0.2);
      }

      // Wall collision eliminates (or bounces gently in 1P? Eliminates if hitting outer edge!)
      if (
        a.x < this.box.left + a.radius ||
        a.x > this.box.right - a.radius ||
        a.y < this.box.top + a.radius ||
        a.y > this.box.bottom - a.radius
      ) {
        this.killSnake(s);
        continue;
      }

      // Map obstacles check
      for (const obs of this.map.obstacles) {
        if (
          a.x + a.radius > obs.x &&
          a.x - a.radius < obs.x + obs.w &&
          a.y + a.radius > obs.y &&
          a.y - a.radius < obs.y + obs.h
        ) {
          if (obs.kind === 'boost') {
            a.x += Math.cos(s.angle) * 140 * dt;
            a.y += Math.sin(s.angle) * 140 * dt;
          } else {
            this.killSnake(s);
            break;
          }
        }
      }
      if (!a.alive) continue;

      // Update segments chain cleanly
      s.segments[0].x = a.x;
      s.segments[0].y = a.y;
      const segSpacing = a.radius * 0.9;
      for (let i = 1; i < s.segments.length; i++) {
        const prev = s.segments[i - 1];
        const cur = s.segments[i];
        const dx = prev.x - cur.x;
        const dy = prev.y - cur.y;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d > segSpacing) {
          cur.x = prev.x - (dx / d) * segSpacing;
          cur.y = prev.y - (dy / d) * segSpacing;
        }
      }

      // Eat orbs
      for (let i = this.orbs.length - 1; i >= 0; i--) {
        const o = this.orbs[i];
        if (Math.hypot(o.x - a.x, o.y - a.y) < a.radius + o.r + 6) {
          a.score += o.value * 5;
          if (s.segments.length < 44) {
            const tail = s.segments[s.segments.length - 1];
            for (let k = 0; k < o.value; k++) {
              s.segments.push({ x: tail.x, y: tail.y });
              s.length += 1;
            }
          }
          if (a.isHuman) soundEngine.playCollect();
          this.orbs.splice(i, 1);
        }
      }
    }

    // Head-vs-Other-Body collisions (after grace period 1.2s)
    if (this.elapsed > 1.2) {
      for (const s of this.snakes) {
        if (!s.actor.alive) continue;
        for (const other of this.snakes) {
          if (other === s || !other.actor.alive) continue;
          if (this.teamMode !== 'ffa' && s.actor.team === other.actor.team) continue;
          let hit = false;
          for (let k = 1; k < other.segments.length; k++) {
            const seg = other.segments[k];
            if (Math.hypot(s.actor.x - seg.x, s.actor.y - seg.y) < s.actor.radius + other.actor.radius * 0.8) {
              hit = true;
              break;
            }
          }
          if (hit) {
            other.actor.score += 35;
            other.actor.kills += 1;
            this.killSnake(s);
            break;
          }
        }
      }
    }

    const alive = this.snakes.filter((s) => s.actor.alive);
    const total = this.snakes.length;
    const teamWon =
      this.teamMode !== 'ffa' &&
      total > 1 &&
      alive.length > 0 &&
      new Set(alive.map((s) => s.actor.team)).size <= 1;
    if (
      this.elapsed >= this.duration ||
      (total > 1 && alive.length <= 1) ||
      (total === 1 && alive.length === 0) ||
      teamWon
    ) {
      return {
        finished: true,
        results: buildStandardResults(
          this.snakes.map((s) => s.actor),
          'survival'
        ),
      };
    }
    return { finished: false };
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    drawArenaMapBackdrop(ctx, this.map, this.box);

    // Draw orbs
    for (const o of this.orbs) {
      ctx.fillStyle = o.color;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw snakes tail-to-head
    for (const s of this.snakes) {
      const a = s.actor;
      if (!a.alive) continue;
      const paintedImg = a.paintMode === 'painted' ? getPaintedImage(a.paintDataUrl) : null;

      for (let i = s.segments.length - 1; i >= 1; i--) {
        const seg = s.segments[i];
        const segR = a.radius * (i === s.segments.length - 1 ? 0.65 : 0.86);
        ctx.fillStyle = i % 2 === 0 ? a.color : a.isHuman ? '#FFFFFF' : a.color;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1.5;
        defineShapePath(ctx, a.shape, seg.x, seg.y, segR);
        ctx.fill();
        if (paintedImg && i % 2 === 0) {
          ctx.save();
          defineShapePath(ctx, a.shape, seg.x, seg.y, segR);
          ctx.clip();
          ctx.drawImage(paintedImg, seg.x - segR, seg.y - segR, segR * 2, segR * 2);
          ctx.restore();
        }
        defineShapePath(ctx, a.shape, seg.x, seg.y, segR);
        ctx.stroke();
      }

      // Snake head
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.fillStyle = a.color;
      ctx.strokeStyle =
        this.teamMode !== 'ffa' && a.team < 1000
          ? getTeamMeta(a.team).color
          : a.isHuman
          ? '#FFFFFF'
          : '#0F172A';
      ctx.lineWidth = (this.teamMode !== 'ffa' && a.team < 1000) || a.isHuman ? 3 : 2;
      defineShapePath(ctx, a.shape, 0, 0, a.radius * 1.08);
      ctx.fill();
      if (paintedImg) {
        ctx.save();
        defineShapePath(ctx, a.shape, 0, 0, a.radius * 1.08);
        ctx.clip();
        ctx.drawImage(paintedImg, -a.radius * 1.1, -a.radius * 1.1, a.radius * 2.2, a.radius * 2.2);
        ctx.restore();
      }
      defineShapePath(ctx, a.shape, 0, 0, a.radius * 1.08);
      ctx.stroke();

      // Eyes
      const ex = a.facingX * a.radius * 0.4;
      const ey = a.facingY * a.radius * 0.4;
      const px = -a.facingY * a.radius * 0.38;
      const py = a.facingX * a.radius * 0.38;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex + px, ey + py, a.radius * 0.28, 0, Math.PI * 2);
      ctx.arc(ex - px, ey - py, a.radius * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(ex + px + a.facingX * 1.2, ey + py + a.facingY * 1.2, a.radius * 0.14, 0, Math.PI * 2);
      ctx.arc(ex - px + a.facingX * 1.2, ey - py + a.facingY * 1.2, a.radius * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (a.isHuman) {
        ctx.save();
        ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        const label = `P${a.controlSlot + 1}`;
        const w = ctx.measureText(label).width + 10;
        ctx.fillStyle = a.color;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(a.x - w / 2, a.y - a.radius - 22, w, 16, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(label, a.x, a.y - a.radius - 10);
        ctx.restore();
      }
    }

    this.particles.draw(ctx);
    ctx.restore();
  }

  getHud(): MinigameHudSnapshot {
    const alive = this.snakes.filter((s) => s.actor.alive).length;
    const p1 = this.snakes.find((s) => s.actor.isHuman);
    return {
      timeLeft: Math.max(0, this.duration - this.elapsed),
      aliveCount: alive,
      totalCount: this.snakes.length,
      bannerText: this.map.name,
      subText: p1 ? `Length: ${p1.length} · Score: ${Math.round(p1.actor.score)}` : undefined,
    };
  }
}
