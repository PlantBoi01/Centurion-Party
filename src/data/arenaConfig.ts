import { ArenaMapId, WeaponId } from '../types/game';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  tagline: string;
  color: string;
  cooldown: number;
  range: number;
  damage: number;
  knockback: number;
  isRanged: boolean;
}

export const WEAPONS_LIST: WeaponSpec[] = [
  {
    id: 'random',
    name: 'Random',
    tagline: 'Surprise weapon every match',
    color: '#9333EA',
    cooldown: 0.4,
    range: 55,
    damage: 1,
    knockback: 300,
    isRanged: false,
  },
  {
    id: 'sword',
    name: 'Blade',
    tagline: 'Fast wide slash & crisp knockback',
    color: '#0EA5E9',
    cooldown: 0.34,
    range: 62,
    damage: 1,
    knockback: 320,
    isRanged: false,
  },
  {
    id: 'hammer',
    name: 'Titan Hammer',
    tagline: 'Heavy slam with shockwave launch',
    color: '#EA580C',
    cooldown: 0.68,
    range: 72,
    damage: 2,
    knockback: 540,
    isRanged: false,
  },
  {
    id: 'spear',
    name: 'Long Spear',
    tagline: 'Extended forward lunge pierce',
    color: '#16A34A',
    cooldown: 0.42,
    range: 88,
    damage: 1,
    knockback: 360,
    isRanged: false,
  },
  {
    id: 'bow',
    name: 'Swift Bow',
    tagline: 'Fires high-speed arrows across the arena',
    color: '#CA8A04',
    cooldown: 0.48,
    range: 420,
    damage: 1,
    knockback: 260,
    isRanged: true,
  },
  {
    id: 'boomerang',
    name: 'Boomerang',
    tagline: 'Curving blade that returns to you',
    color: '#0D9488',
    cooldown: 0.65,
    range: 340,
    damage: 1,
    knockback: 290,
    isRanged: true,
  },
  {
    id: 'blaster',
    name: 'Pulse Blaster',
    tagline: 'Rapid energy bolts with snappy hits',
    color: '#E11D48',
    cooldown: 0.28,
    range: 380,
    damage: 1,
    knockback: 200,
    isRanged: true,
  },
];

export const CONCRETE_WEAPONS: Exclude<WeaponId, 'random'>[] = [
  'sword',
  'hammer',
  'spear',
  'bow',
  'boomerang',
  'blaster',
];

export function resolveWeapon(id: WeaponId): Exclude<WeaponId, 'random'> {
  if (id === 'random') {
    return CONCRETE_WEAPONS[Math.floor(Math.random() * CONCRETE_WEAPONS.length)];
  }
  return id;
}

export function getWeaponSpec(id: WeaponId): WeaponSpec {
  return WEAPONS_LIST.find((w) => w.id === id) ?? WEAPONS_LIST[1];
}

export interface MapObstacle {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'wall' | 'hazard' | 'boost';
}

export interface MapBumper {
  x: number;
  y: number;
  r: number;
  bounce: number;
}

export interface ArenaMapSpec {
  id: ArenaMapId;
  name: string;
  tagline: string;
  floorHex: string;
  borderHex: string;
  bgHex: string;
  friction: number; // 1 = normal, 0.22 = ice slippery
  obstacles: MapObstacle[];
  bumpers: MapBumper[];
}

export const ARENA_MAPS: ArenaMapSpec[] = [
  {
    id: 'random',
    name: 'Random Map',
    tagline: 'Shuffles a preset arena every round',
    floorHex: '#334155',
    borderHex: '#94A3B8',
    bgHex: '#0F172A',
    friction: 1,
    obstacles: [],
    bumpers: [],
  },
  {
    id: 'colosseum',
    name: 'Sunlit Colosseum',
    tagline: 'Classic stadium with four stone pillars',
    floorHex: '#D6C7A9',
    borderHex: '#92400E',
    bgHex: '#1E293B',
    friction: 1,
    obstacles: [
      { x: 310, y: 200, w: 64, h: 64, kind: 'wall' },
      { x: 906, y: 200, w: 64, h: 64, kind: 'wall' },
      { x: 310, y: 456, w: 64, h: 64, kind: 'wall' },
      { x: 906, y: 456, w: 64, h: 64, kind: 'wall' },
    ],
    bumpers: [],
  },
  {
    id: 'lava-bridges',
    name: 'Lava Bridges',
    tagline: 'Two magma trenches with high-speed bridges',
    floorHex: '#292524',
    borderHex: '#EA580C',
    bgHex: '#431407',
    friction: 1,
    obstacles: [
      { x: 420, y: 120, w: 74, h: 170, kind: 'hazard' },
      { x: 420, y: 430, w: 74, h: 170, kind: 'hazard' },
      { x: 786, y: 120, w: 74, h: 170, kind: 'hazard' },
      { x: 786, y: 430, w: 74, h: 170, kind: 'hazard' },
      { x: 604, y: 332, w: 72, h: 56, kind: 'boost' },
    ],
    bumpers: [],
  },
  {
    id: 'ice-rink',
    name: 'Glacier Rink',
    tagline: 'Low-friction ice floor with snow bumpers',
    floorHex: '#BAE6FD',
    borderHex: '#0284C7',
    bgHex: '#0C4A6E',
    friction: 0.25,
    obstacles: [],
    bumpers: [
      { x: 430, y: 360, r: 34, bounce: 420 },
      { x: 850, y: 360, r: 34, bounce: 420 },
    ],
  },
  {
    id: 'pinball',
    name: 'Spring Pinball',
    tagline: 'High-bounce bumpers across the whole floor',
    floorHex: '#1E1B4B',
    borderHex: '#A855F7',
    bgHex: '#09090B',
    friction: 1,
    obstacles: [
      { x: 220, y: 330, w: 48, h: 60, kind: 'boost' },
      { x: 1012, y: 330, w: 48, h: 60, kind: 'boost' },
    ],
    bumpers: [
      { x: 440, y: 230, r: 32, bounce: 520 },
      { x: 840, y: 230, r: 32, bounce: 520 },
      { x: 640, y: 360, r: 40, bounce: 580 },
      { x: 440, y: 490, r: 32, bounce: 520 },
      { x: 840, y: 490, r: 32, bounce: 520 },
    ],
  },
  {
    id: 'twin-towers',
    name: 'Twin Fortresses',
    tagline: 'Fortified walls with central clash lane',
    floorHex: '#14532D',
    borderHex: '#22C55E',
    bgHex: '#052E16',
    friction: 1,
    obstacles: [
      { x: 350, y: 180, w: 44, h: 140, kind: 'wall' },
      { x: 350, y: 400, w: 44, h: 140, kind: 'wall' },
      { x: 886, y: 180, w: 44, h: 140, kind: 'wall' },
      { x: 886, y: 400, w: 44, h: 140, kind: 'wall' },
      { x: 616, y: 150, w: 48, h: 48, kind: 'boost' },
      { x: 616, y: 522, w: 48, h: 48, kind: 'boost' },
    ],
    bumpers: [],
  },
  {
    id: 'spike-pit',
    name: 'Hazard Core',
    tagline: 'Danger core in the center with outer walkways',
    floorHex: '#27272A',
    borderHex: '#E11D48',
    bgHex: '#18181B',
    friction: 1,
    obstacles: [
      { x: 560, y: 295, w: 160, h: 130, kind: 'hazard' },
      { x: 250, y: 190, w: 50, h: 50, kind: 'wall' },
      { x: 980, y: 190, w: 50, h: 50, kind: 'wall' },
      { x: 250, y: 480, w: 50, h: 50, kind: 'wall' },
      { x: 980, y: 480, w: 50, h: 50, kind: 'wall' },
    ],
    bumpers: [
      { x: 420, y: 360, r: 26, bounce: 460 },
      { x: 860, y: 360, r: 26, bounce: 460 },
    ],
  },
];

export const CONCRETE_MAPS = ARENA_MAPS.filter((m) => m.id !== 'random');

export function resolveArenaMap(id: ArenaMapId): ArenaMapSpec {
  if (id === 'random') {
    return CONCRETE_MAPS[Math.floor(Math.random() * CONCRETE_MAPS.length)];
  }
  return ARENA_MAPS.find((m) => m.id === id) ?? CONCRETE_MAPS[0];
}
