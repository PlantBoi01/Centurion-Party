import { ArenaMapSpec } from '../../data/arenaConfig';
import {
  AiDifficulty,
  Contestant,
  PaintMode,
  PlayerShape,
  RoundResultEntry,
  TeamMode,
  WeaponId,
} from '../../types/game';
import { TEAM_COLORS, getTeamMeta } from '../../utils/players';

export const ARENA_W = 1280;
export const ARENA_H = 720;

const paintedImageCache = new Map<string, HTMLImageElement>();

export function getPaintedImage(dataUrl?: string): HTMLImageElement | null {
  if (!dataUrl) return null;
  let img = paintedImageCache.get(dataUrl);
  if (!img) {
    img = new Image();
    img.src = dataUrl;
    paintedImageCache.set(dataUrl, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export interface Actor {
  id: number;
  name: string;
  isHuman: boolean;
  controlSlot: number; // 0..3 for active humans, -1 for bots
  color: string;
  accentColor: string;
  paintMode: PaintMode;
  paintDataUrl?: string;
  weapon: Exclude<WeaponId, 'random'>;
  shape: PlayerShape;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  alive: boolean;
  elimTime: number;
  finishTime: number;
  score: number;
  dashCooldown: number;
  dashTimer: number;
  stunTimer: number;
  invulnTimer: number;
  attackSwingTimer: number;
  walkPhase: number;
  hasShield: boolean;
  hasCrown: boolean;
  hearts: number;
  maxHearts: number;
  team: number; // 0..3
  teamMode: TeamMode;
  squashX: number;
  squashY: number;
  facingX: number;
  facingY: number;
  aiSkill: number;
  aiTimer: number;
  aiTargetX: number;
  aiTargetY: number;
  aiAggressive: boolean;
  kills: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

export class ParticlePool {
  public items: Particle[] = [];
  private maxCount = 360;

  public spawn(
    x: number,
    y: number,
    color: string,
    count = 8,
    speed = 180,
    size = 5,
    life = 0.45,
    gravity = 0
  ) {
    for (let i = 0; i < count; i++) {
      if (this.items.length >= this.maxCount) {
        this.items.shift();
      }
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.items.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: size * (0.65 + Math.random() * 0.7),
        color,
        life,
        maxLife: life,
        gravity,
      });
    }
  }

  public update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.items.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.95;
      p.vy *= 0.95;
    }
  }

  public draw(ctx: CanvasRenderingContext2D) {
    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i];
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

export interface SlotInput {
  dx: number;
  dy: number;
  actionJustPressed: boolean;
  actionHeld: boolean;
}

export class InputController {
  private held = new Set<string>();
  private justPressed = new Set<string>();
  public pointerActive = false;
  public pointerX = ARENA_W / 2;
  public pointerY = ARENA_H / 2;
  public pointerActionQueued = false;

  // Per-slot (0..3) mobile touch joystick & action state
  private virtualSlots = [
    { dx: 0, dy: 0, held: false, queued: false },
    { dx: 0, dy: 0, held: false, queued: false },
    { dx: 0, dy: 0, held: false, queued: false },
    { dx: 0, dy: 0, held: false, queued: false },
  ];

  public setVirtualMove(dx: number, dy: number, slot = 0) {
    const s = this.virtualSlots[slot];
    if (s) {
      s.dx = dx;
      s.dy = dy;
    }
  }

  public setVirtualActionHeld(held: boolean, slot = 0) {
    const s = this.virtualSlots[slot];
    if (s) {
      if (held && !s.held) {
        s.queued = true;
      }
      s.held = held;
    }
  }

  public onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)
    ) {
      e.preventDefault();
    }
    if (!this.held.has(code)) {
      this.justPressed.add(code);
    }
    this.held.add(code);
  };

  public onKeyUp = (e: KeyboardEvent) => {
    this.held.delete(e.code);
  };

  public onBlur = () => {
    this.held.clear();
    this.justPressed.clear();
    this.pointerActive = false;
    this.virtualSlots.forEach((s) => {
      s.dx = 0;
      s.dy = 0;
      s.held = false;
      s.queued = false;
    });
  };

  public consumeFrameEnd() {
    this.justPressed.clear();
    this.pointerActionQueued = false;
    this.virtualSlots.forEach((s) => {
      s.queued = false;
    });
  }

  public getSlotInput(
    slot: number,
    singleHumanMode: boolean,
    actorX?: number,
    actorY?: number
  ): SlotInput {
    let dx = 0;
    let dy = 0;
    let actionJustPressed = false;
    let actionHeld = false;
    const vs = this.virtualSlots[slot];

    if (slot === 0) {
      if (this.held.has('KeyA')) dx -= 1;
      if (this.held.has('KeyD')) dx += 1;
      if (this.held.has('KeyW')) dy -= 1;
      if (this.held.has('KeyS')) dy += 1;
      if (singleHumanMode) {
        if (this.held.has('ArrowLeft')) dx -= 1;
        if (this.held.has('ArrowRight')) dx += 1;
        if (this.held.has('ArrowUp')) dy -= 1;
        if (this.held.has('ArrowDown')) dy += 1;
      }
      actionJustPressed =
        this.justPressed.has('Space') ||
        (singleHumanMode && this.justPressed.has('Enter')) ||
        this.pointerActionQueued ||
        Boolean(vs?.queued);
      actionHeld =
        this.held.has('Space') ||
        (singleHumanMode && this.held.has('Enter')) ||
        Boolean(vs?.held);

      if (dx === 0 && dy === 0 && vs && (Math.abs(vs.dx) > 0.05 || Math.abs(vs.dy) > 0.05)) {
        dx = vs.dx;
        dy = vs.dy;
      } else if (
        this.pointerActive &&
        dx === 0 &&
        dy === 0 &&
        actorX !== undefined &&
        actorY !== undefined
      ) {
        const pdx = this.pointerX - actorX;
        const pdy = this.pointerY - actorY;
        const dist = Math.hypot(pdx, pdy);
        if (dist > 14) {
          dx = pdx / dist;
          dy = pdy / dist;
        }
      }
    } else if (slot === 1) {
      if (this.held.has('ArrowLeft')) dx -= 1;
      if (this.held.has('ArrowRight')) dx += 1;
      if (this.held.has('ArrowUp')) dy -= 1;
      if (this.held.has('ArrowDown')) dy += 1;
      if (dx === 0 && dy === 0 && vs && (Math.abs(vs.dx) > 0.05 || Math.abs(vs.dy) > 0.05)) {
        dx = vs.dx;
        dy = vs.dy;
      }
      actionJustPressed =
        this.justPressed.has('Enter') ||
        this.justPressed.has('ShiftRight') ||
        this.justPressed.has('Slash') ||
        Boolean(vs?.queued);
      actionHeld =
        this.held.has('Enter') ||
        this.held.has('ShiftRight') ||
        this.held.has('Slash') ||
        Boolean(vs?.held);
    } else if (slot === 2) {
      if (this.held.has('KeyJ')) dx -= 1;
      if (this.held.has('KeyL')) dx += 1;
      if (this.held.has('KeyI')) dy -= 1;
      if (this.held.has('KeyK')) dy += 1;
      if (dx === 0 && dy === 0 && vs && (Math.abs(vs.dx) > 0.05 || Math.abs(vs.dy) > 0.05)) {
        dx = vs.dx;
        dy = vs.dy;
      }
      actionJustPressed =
        this.justPressed.has('KeyU') ||
        this.justPressed.has('KeyO') ||
        Boolean(vs?.queued);
      actionHeld =
        this.held.has('KeyU') ||
        this.held.has('KeyO') ||
        Boolean(vs?.held);
    } else if (slot === 3) {
      if (this.held.has('KeyF')) dx -= 1;
      if (this.held.has('KeyH')) dx += 1;
      if (this.held.has('KeyT')) dy -= 1;
      if (this.held.has('KeyG')) dy += 1;
      if (dx === 0 && dy === 0 && vs && (Math.abs(vs.dx) > 0.05 || Math.abs(vs.dy) > 0.05)) {
        dx = vs.dx;
        dy = vs.dy;
      }
      actionJustPressed =
        this.justPressed.has('KeyR') ||
        this.justPressed.has('KeyY') ||
        Boolean(vs?.queued);
      actionHeld =
        this.held.has('KeyR') ||
        this.held.has('KeyY') ||
        Boolean(vs?.held);
    }

    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }

    return { dx, dy, actionJustPressed, actionHeld };
  }
}

const CONCRETE_WEAPONS: Exclude<WeaponId, 'random'>[] = [
  'sword',
  'hammer',
  'spear',
  'bow',
  'boomerang',
  'blaster',
];

export function getAiSkillRange(difficulty: AiDifficulty): number {
  switch (difficulty) {
    case 'easy':
      return 0.24 + Math.random() * 0.2;
    case 'medium':
      return 0.52 + Math.random() * 0.2;
    case 'hard':
      return 0.78 + Math.random() * 0.14;
    case 'insane':
      return 0.94 + Math.random() * 0.06;
  }
}

export function createActors(
  contestants: Contestant[],
  activeHumanIds: number[],
  radius: number,
  aiDifficulty: AiDifficulty = 'medium',
  teamMode: TeamMode = 'ffa'
): Actor[] {
  return contestants.map((c, idx) => {
    const slot = activeHumanIds.indexOf(c.id);
    const isControlledHuman = c.isHuman && slot !== -1;
    const resolvedWep: Exclude<WeaponId, 'random'> =
      c.weapon === 'random'
        ? CONCRETE_WEAPONS[Math.floor(Math.random() * CONCRETE_WEAPONS.length)]
        : c.weapon;
    const baseHearts = contestants.length === 1 ? 3 : 1;
    return {
      id: c.id,
      name: c.name,
      isHuman: isControlledHuman,
      controlSlot: isControlledHuman ? slot : -1,
      color: c.color,
      accentColor: c.accentColor,
      paintMode: c.paintMode,
      paintDataUrl: c.paintDataUrl,
      weapon: resolvedWep,
      shape: c.shape,
      x: ARENA_W / 2,
      y: ARENA_H / 2,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      radius,
      alive: true,
      elimTime: 9999,
      finishTime: 9999,
      score: 0,
      dashCooldown: 0,
      dashTimer: 0,
      stunTimer: 0,
      invulnTimer: 0,
      attackSwingTimer: 0,
      walkPhase: Math.random() * 6,
      hasShield: false,
      hasCrown: false,
      hearts: baseHearts,
      maxHearts: baseHearts,
      team: teamMode === 'ffa' ? (idx % 2 === 0 ? 0 : 1) : c.teamId,
      teamMode,
      squashX: 1,
      squashY: 1,
      facingX: 1,
      facingY: 0,
      aiSkill: getAiSkillRange(aiDifficulty),
      aiTimer: Math.random() * 0.5,
      aiTargetX: ARENA_W / 2,
      aiTargetY: ARENA_H / 2,
      aiAggressive:
        aiDifficulty === 'insane'
          ? Math.random() < 0.72
          : aiDifficulty === 'hard'
          ? Math.random() < 0.55
          : Math.random() < 0.35,
      kills: 0,
    };
  });
}

export function resolveCircleCollisions(actors: Actor[], bounce = 0.85) {
  const n = actors.length;
  for (let i = 0; i < n; i++) {
    const a = actors[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < n; j++) {
      const b = actors[j];
      if (!b.alive) continue;
      if (Math.abs(a.z - b.z) > 22) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq > 0 && distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.y += ny * overlap * 0.5;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal < 0) {
          const impulse = -(1 + bounce) * velAlongNormal * 0.5;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;
        }
      }
    }
  }
}

export function defineShapePath(
  ctx: CanvasRenderingContext2D,
  shape: PlayerShape,
  cx: number,
  cy: number,
  r: number
) {
  ctx.beginPath();
  if (shape === 'square') {
    const s = r * 1.65;
    ctx.roundRect(cx - s / 2, cy - s / 2, s, s, 4);
  } else if (shape === 'triangle') {
    ctx.moveTo(cx, cy - r * 1.08);
    ctx.lineTo(cx + r * 0.98, cy + r * 0.82);
    ctx.lineTo(cx - r * 0.98, cy + r * 0.82);
    ctx.closePath();
  } else if (shape === 'diamond') {
    ctx.moveTo(cx, cy - r * 1.08);
    ctx.lineTo(cx + r * 1.05, cy);
    ctx.lineTo(cx, cy + r * 1.08);
    ctx.lineTo(cx - r * 1.05, cy);
    ctx.closePath();
  } else if (shape === 'hexagon') {
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 3) * i - Math.PI / 2;
      const px = cx + Math.cos(ang) * r * 1.04;
      const py = cy + Math.sin(ang) * r * 1.04;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI / 5) * i - Math.PI / 2;
      const rad = i % 2 === 0 ? r * 1.16 : r * 0.54;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else {
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }
}

export function drawActor(ctx: CanvasRenderingContext2D, a: Actor, showLabel = true) {
  if (!a.alive) return;

  ctx.save();
  const shadowScale = Math.max(0.45, 1 - a.z / 90);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.beginPath();
  ctx.ellipse(
    a.x,
    a.y + a.radius * 0.75,
    a.radius * 0.9 * shadowScale,
    a.radius * 0.42 * shadowScale,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  const drawY = a.y - a.z;
  ctx.translate(a.x, drawY);
  ctx.scale(a.squashX, a.squashY);

  if (a.hasShield) {
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, a.radius + 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (a.teamMode !== 'ffa' && a.team < 1000) {
    ctx.strokeStyle = getTeamMeta(a.team).color ?? TEAM_COLORS[0].color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, a.radius + 4, 0, Math.PI * 2);
    ctx.stroke();
  } else if (a.isHuman) {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, a.radius + 3.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (a.invulnTimer > 0 && Math.floor(a.invulnTimer * 18) % 2 === 0) {
    ctx.globalAlpha = 0.5;
  }

  const r = a.radius;
  const definePath = () => defineShapePath(ctx, a.shape, 0, 0, r);

  definePath();
  ctx.fillStyle = a.color;
  ctx.fill();

  // If painted mode and paint texture exists, clip and draw custom hand-painted art!
  if (a.paintMode === 'painted' && a.paintDataUrl) {
    const img = getPaintedImage(a.paintDataUrl);
    if (img) {
      ctx.save();
      definePath();
      ctx.clip();
      ctx.drawImage(img, -r * 1.15, -r * 1.15, r * 2.3, r * 2.3);
      ctx.restore();
    }
  }

  definePath();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.stroke();

  const ex = a.facingX * r * 0.28;
  const ey = a.facingY * r * 0.22 - r * 0.08;
  const eyeSpread = r * 0.28;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(ex - eyeSpread, ey, r * 0.22, 0, Math.PI * 2);
  ctx.arc(ex + eyeSpread, ey, r * 0.22, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(ex - eyeSpread + a.facingX * 1.2, ey + a.facingY * 1.2, r * 0.11, 0, Math.PI * 2);
  ctx.arc(ex + eyeSpread + a.facingX * 1.2, ey + a.facingY * 1.2, r * 0.11, 0, Math.PI * 2);
  ctx.fill();

  if (a.hasCrown) {
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#854D0E';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.65, -r * 0.85);
    ctx.lineTo(-r * 0.75, -r * 1.55);
    ctx.lineTo(-r * 0.25, -r * 1.2);
    ctx.lineTo(0, -r * 1.7);
    ctx.lineTo(r * 0.25, -r * 1.2);
    ctx.lineTo(r * 0.75, -r * 1.55);
    ctx.lineTo(r * 0.65, -r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();

  if (showLabel && a.isHuman) {
    const tagY = drawY - a.radius - (a.hasCrown ? 26 : 15);
    ctx.save();
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    const label = `P${a.controlSlot + 1}`;
    const w = ctx.measureText(label).width + 10;
    ctx.fillStyle = a.color;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(a.x - w / 2, tagY - 12, w, 17, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(label, a.x, tagY + 0.5);
    ctx.restore();
  }
}

export function drawStickman(ctx: CanvasRenderingContext2D, a: Actor, showLabel = true) {
  if (!a.alive) return;

  ctx.save();
  const r = a.radius;
  const drawY = a.y - a.z;

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.beginPath();
  ctx.ellipse(a.x, a.y + r * 0.95, r * 0.8, r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(a.x, drawY);
  ctx.scale(a.squashX, a.squashY);

  if (a.invulnTimer > 0 && Math.floor(a.invulnTimer * 18) % 2 === 0) {
    ctx.globalAlpha = 0.5;
  }

  // Team or Human highlight ring at feet
  if (a.teamMode !== 'ffa' && a.team < 1000) {
    ctx.strokeStyle = getTeamMeta(a.team).color ?? TEAM_COLORS[0].color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.85, r * 1.12, r * 0.48, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (a.isHuman) {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.85, r * 1.05, r * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const headR = r * 0.48;
  const headY = -r * 0.72;
  const shoulderY = -r * 0.25;
  const hipY = r * 0.35;
  const swing = Math.sin(a.walkPhase) * (r * 0.42);
  const limbColor = a.paintMode === 'solid' ? a.color : '#0F172A';

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outline pass for crisp readability against any map floor
  const strokeStick = (lw: number, col: string) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;

    // Torso
    ctx.beginPath();
    ctx.moveTo(0, headY + headR * 0.8);
    ctx.lineTo(0, hipY);
    ctx.stroke();

    // Legs
    ctx.beginPath();
    ctx.moveTo(0, hipY);
    ctx.lineTo(-r * 0.34 + swing * 0.65, r * 0.92);
    ctx.moveTo(0, hipY);
    ctx.lineTo(r * 0.34 - swing * 0.65, r * 0.92);
    ctx.stroke();

    // Off-hand arm
    const offDir = a.facingX >= 0 ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(0, shoulderY);
    ctx.lineTo(offDir * r * 0.55, shoulderY + r * 0.38 - swing * 0.3);
    ctx.stroke();
  };

  strokeStick(Math.max(4.5, r * 0.36), '#FFFFFF');
  strokeStick(Math.max(2.6, r * 0.22), limbColor);

  // If painted mode, draw custom paint art across stickman torso + head!
  const paintedImg = a.paintMode === 'painted' ? getPaintedImage(a.paintDataUrl) : null;
  if (paintedImg) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-r * 0.85, -r * 1.25, r * 1.7, r * 2.1, 6);
    ctx.clip();
    ctx.drawImage(paintedImg, -r * 0.85, -r * 1.25, r * 1.7, r * 2.1);
    ctx.restore();
  }

  // Head circle
  ctx.fillStyle = a.paintMode === 'solid' ? a.color : '#FFFFFF';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  if (paintedImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, headY, headR, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(paintedImg, -headR, headY - headR, headR * 2, headR * 2);
    ctx.restore();
  }
  ctx.stroke();

  // Expressive eyes
  const eyeOffX = a.facingX * headR * 0.32;
  ctx.fillStyle = a.paintMode === 'solid' ? '#FFFFFF' : '#0F172A';
  ctx.beginPath();
  ctx.arc(eyeOffX - headR * 0.22, headY - 1, 1.8, 0, Math.PI * 2);
  ctx.arc(eyeOffX + headR * 0.22, headY - 1, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Weapon Arm + Weapon in Hand
  const aimAng = Math.atan2(a.facingY, a.facingX);
  const swingOffset = a.attackSwingTimer > 0 ? Math.sin(a.attackSwingTimer * 18) * 1.15 : 0;
  ctx.save();
  ctx.translate(0, shoulderY);
  ctx.rotate(aimAng + swingOffset);

  // Weapon arm
  ctx.strokeStyle = limbColor;
  ctx.lineWidth = Math.max(2.5, r * 0.2);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(r * 0.72, 0);
  ctx.stroke();

  const hx = r * 0.72;
  if (a.weapon === 'sword') {
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(hx, 0);
    ctx.lineTo(hx + r * 1.15, -r * 0.15);
    ctx.stroke();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hx + 2, -6);
    ctx.lineTo(hx + 2, 6);
    ctx.stroke();
  } else if (a.weapon === 'hammer') {
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(hx, 0);
    ctx.lineTo(hx + r * 1.0, 0);
    ctx.stroke();
    ctx.fillStyle = '#EA580C';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.5;
    ctx.fillRect(hx + r * 0.8, -r * 0.55, r * 0.45, r * 1.1);
    ctx.strokeRect(hx + r * 0.8, -r * 0.55, r * 0.45, r * 1.1);
  } else if (a.weapon === 'spear') {
    ctx.strokeStyle = '#854D0E';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hx - r * 0.3, 0);
    ctx.lineTo(hx + r * 1.55, 0);
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.moveTo(hx + r * 1.9, 0);
    ctx.lineTo(hx + r * 1.45, -5);
    ctx.lineTo(hx + r * 1.45, 5);
    ctx.closePath();
    ctx.fill();
  } else if (a.weapon === 'bow') {
    ctx.strokeStyle = '#CA8A04';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(hx, 0, r * 0.65, -1.1, 1.1);
    ctx.stroke();
  } else if (a.weapon === 'boomerang') {
    ctx.strokeStyle = '#0D9488';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(hx, -r * 0.45);
    ctx.lineTo(hx + r * 0.45, 0);
    ctx.lineTo(hx, r * 0.45);
    ctx.stroke();
  } else {
    // blaster
    ctx.fillStyle = '#E11D48';
    ctx.fillRect(hx, -4, r * 0.78, 8);
    ctx.fillStyle = '#FDE047';
    ctx.fillRect(hx + r * 0.68, -3, 4, 6);
  }

  ctx.restore();
  ctx.restore();

  // Health pips & P1/P2 label
  if (a.alive) {
    const topY = drawY - r * 1.5;
    if (a.maxHearts > 1) {
      const pipW = 6;
      const totalW = a.maxHearts * (pipW + 2) - 2;
      for (let h = 0; h < a.maxHearts; h++) {
        ctx.fillStyle = h < a.hearts ? '#22C55E' : 'rgba(15,23,42,0.45)';
        ctx.fillRect(a.x - totalW / 2 + h * (pipW + 2), topY - 4, pipW, 4);
      }
    }
    if (showLabel && a.isHuman) {
      const tagY = topY - (a.maxHearts > 1 ? 10 : 4);
      ctx.save();
      ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      const label = `P${a.controlSlot + 1}`;
      const w = ctx.measureText(label).width + 10;
      ctx.fillStyle = a.color;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(a.x - w / 2, tagY - 12, w, 16, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, a.x, tagY);
      ctx.restore();
    }
  }
}

export function drawArenaMapBackdrop(
  ctx: CanvasRenderingContext2D,
  map: ArenaMapSpec,
  box: { left: number; top: number; right: number; bottom: number }
) {
  ctx.fillStyle = map.bgHex;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  ctx.fillStyle = map.floorHex;
  ctx.strokeStyle = map.borderHex;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(box.left, box.top, box.right - box.left, box.bottom - box.top, 18);
  ctx.fill();
  ctx.stroke();

  // Subtle floor grid
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (let x = box.left + 80; x < box.right; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, box.top);
    ctx.lineTo(x, box.bottom);
    ctx.stroke();
  }
  for (let y = box.top + 80; y < box.bottom; y += 80) {
    ctx.beginPath();
    ctx.moveTo(box.left, y);
    ctx.lineTo(box.right, y);
    ctx.stroke();
  }

  // Obstacles
  for (const obs of map.obstacles) {
    if (obs.kind === 'wall') {
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(obs.x, obs.y, obs.w, obs.h, 8);
      ctx.fill();
      ctx.stroke();
    } else if (obs.kind === 'hazard') {
      ctx.fillStyle = '#EA580C';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(obs.x, obs.y, obs.w, obs.h, 10);
      ctx.fill();
      ctx.stroke();
    } else if (obs.kind === 'boost') {
      ctx.fillStyle = '#0EA5E9';
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(obs.x, obs.y, obs.w, obs.h, 10);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Spring bumpers
  for (const bmp of map.bumpers) {
    ctx.fillStyle = '#F43F5E';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(bmp.x, bmp.y, bmp.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(bmp.x, bmp.y, bmp.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function applyMapPhysicsToActor(
  a: Actor,
  map: ArenaMapSpec,
  box: { left: number; top: number; right: number; bottom: number },
  onHazardHit: () => void
) {
  a.x = Math.max(box.left + a.radius, Math.min(box.right - a.radius, a.x));
  a.y = Math.max(box.top + a.radius, Math.min(box.bottom - a.radius, a.y));

  for (const obs of map.obstacles) {
    const cx = Math.max(obs.x, Math.min(a.x, obs.x + obs.w));
    const cy = Math.max(obs.y, Math.min(a.y, obs.y + obs.h));
    const dx = a.x - cx;
    const dy = a.y - cy;
    const dSq = dx * dx + dy * dy;
    if (dSq < a.radius * a.radius) {
      if (obs.kind === 'wall') {
        const d = Math.sqrt(dSq) || 0.01;
        const push = a.radius - d;
        a.x += (dx / d) * push;
        a.y += (dy / d) * push;
      } else if (obs.kind === 'boost') {
        a.vx *= 1.06;
        a.vy *= 1.06;
      } else if (obs.kind === 'hazard' && a.invulnTimer <= 0) {
        onHazardHit();
      }
    }
  }

  for (const bmp of map.bumpers) {
    const dx = a.x - bmp.x;
    const dy = a.y - bmp.y;
    const minDist = a.radius + bmp.r;
    const dSq = dx * dx + dy * dy;
    if (dSq > 0 && dSq < minDist * minDist) {
      const d = Math.sqrt(dSq);
      const nx = dx / d;
      const ny = dy / d;
      a.x = bmp.x + nx * minDist;
      a.y = bmp.y + ny * minDist;
      a.vx = nx * bmp.bounce;
      a.vy = ny * bmp.bounce;
    }
  }
}

export function buildStandardResults(
  actors: Actor[],
  sortBy: 'survival' | 'race' | 'score'
): RoundResultEntry[] {
  const sorted = [...actors].sort((a, b) => {
    if (sortBy === 'race') {
      const aFin = a.finishTime < 9000;
      const bFin = b.finishTime < 9000;
      if (aFin && bFin) return a.finishTime - b.finishTime;
      if (aFin) return -1;
      if (bFin) return 1;
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (a.alive && b.alive) return b.x - a.x;
      return b.elimTime - a.elimTime;
    }
    if (sortBy === 'score') {
      if (b.score !== a.score) return b.score - a.score;
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      return b.elimTime - a.elimTime;
    }
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (a.alive && b.alive) return b.score - a.score;
    return b.elimTime - a.elimTime;
  });

  const n = sorted.length;
  return sorted.map((actor, idx) => {
    const rank = idx + 1;
    let pointsAwarded = 100;
    if (n > 1) {
      pointsAwarded = Math.max(10, Math.round(100 - ((rank - 1) / (n - 1)) * 85));
      if (rank === 1) pointsAwarded += 20;
    } else {
      pointsAwarded = actor.alive ? 100 + Math.round(actor.score) : Math.max(20, Math.round(actor.elimTime * 3));
    }
    let statLabel = actor.alive ? 'Survived' : `Out @ ${actor.elimTime.toFixed(1)}s`;
    if (sortBy === 'race') {
      statLabel =
        actor.finishTime < 9000
          ? `${actor.finishTime.toFixed(2)}s`
          : actor.alive
          ? 'Time up'
          : `Out @ ${actor.elimTime.toFixed(1)}s`;
    } else if (sortBy === 'score') {
      statLabel = `${Math.round(actor.score)} pts`;
    }
    return {
      contestantId: actor.id,
      rank,
      pointsAwarded,
      survived: actor.alive || actor.finishTime < 9000,
      statLabel,
      rawScore: Math.round(actor.score),
      elimTime: actor.elimTime < 9000 ? Number(actor.elimTime.toFixed(1)) : undefined,
      kills: actor.kills,
      weaponUsed: actor.weapon,
    };
  });
}
