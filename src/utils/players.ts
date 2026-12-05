import { CONCRETE_WEAPONS } from '../data/arenaConfig';
import { Contestant, CustomTeam, PlayerCustomization, PlayerShape } from '../types/game';

export const TEAM_COLORS = [
  { name: 'Crimson', color: '#E11D48' },
  { name: 'Cobalt', color: '#2563EB' },
  { name: 'Emerald', color: '#16A34A' },
  { name: 'Amber', color: '#D97706' },
  { name: 'Violet', color: '#7C3AED' },
  { name: 'Teal', color: '#0D9488' },
  { name: 'Orange', color: '#EA580C' },
  { name: 'Magenta', color: '#DB2777' },
];

export function getTeamMeta(teamId: number, customTeams: CustomTeam[] = []) {
  if (teamId >= 1000) {
    return { name: 'Solo', color: '#64748B' };
  }
  if (customTeams.length === 1 && teamId === 1) {
    return { name: 'Challengers', color: '#3B82F6' };
  }
  const team = customTeams[teamId];
  if (team) {
    return { name: team.name, color: team.color };
  }
  const fallback = TEAM_COLORS[Math.abs(teamId) % TEAM_COLORS.length];
  return fallback;
}

export const HUMAN_COLORS = [
  { color: '#E11D48', accent: '#FFE4E6' },
  { color: '#2563EB', accent: '#DBEAFE' },
  { color: '#16A34A', accent: '#DCFCE7' },
  { color: '#D97706', accent: '#FEF3C7' },
  { color: '#0D9488', accent: '#CCFBF1' },
  { color: '#9333EA', accent: '#F3E8FF' },
  { color: '#EA580C', accent: '#FFEDD5' },
  { color: '#0284C7', accent: '#E0F2FE' },
];

const BOT_PALETTE = [
  '#475569',
  '#64748B',
  '#0F766E',
  '#1D4ED8',
  '#B45309',
  '#BE123C',
  '#15803D',
  '#6D28D9',
  '#C2410C',
  '#0369A1',
  '#4338CA',
  '#A16207',
];

const BOT_NAMES = [
  'Bramble', 'Kestrel', 'Pip', 'Wren', 'Toby', 'Clover', 'Quill', 'Juniper',
  'Mochi', 'Flint', 'Cedar', 'Opal', 'Ziggy', 'Nori', 'Biscuit', 'Pebble',
  'Saffron', 'Cobalt', 'Kite', 'Maple', 'Dash', 'Otto', 'Yuzu', 'Fable',
  'Milo', 'Tango', 'Sprout', 'Vesper', 'Lark', 'Comet', 'Dune', 'Acorn',
  'Fizz', 'Haze', 'Rye', 'Sora', 'Bram', 'Fern', 'Kip', 'Loop',
  'Moss', 'Nutmeg', 'Plum', 'Reed', 'Sage', 'Tide', 'Wisp', 'Zest',
  'Bolt', 'Cinder', 'Drift', 'Echo', 'Frost', 'Gale', 'Harbor', 'Ivy',
  'Jolt', 'Kale', 'Lumen', 'Mint', 'Nimbus', 'Orchid', 'Prism', 'Quartz',
  'Ripple', 'Slate', 'Thorn', 'Umber', 'Vale', 'Willow', 'Xeno', 'Yarrow',
  'Zenith', 'Alder', 'Birch', 'Crag', 'Dew', 'Elm', 'Flax', 'Grove',
  'Heath', 'Iris', 'Jade', 'Kelp', 'Loam', 'Mesa', 'Ochre', 'Pine',
  'Quarry', 'Rowan', 'Shale', 'Teal', 'Upland', 'Vetch', 'Wrenley', 'Zinnia',
  'Amber', 'Brook', 'Crest', 'Delta',
];

export const PLAYER_SHAPES: { id: PlayerShape; label: string }[] = [
  { id: 'circle', label: 'Circle' },
  { id: 'square', label: 'Square' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'hexagon', label: 'Hexagon' },
  { id: 'star', label: 'Star' },
];

const SHAPES: PlayerShape[] = PLAYER_SHAPES.map((s) => s.id);

export const CONTROL_SLOTS = [
  { label: 'P1', move: 'Joystick / WASD', action: 'Button / Space', color: '#E11D48' },
  { label: 'P2', move: 'Arrows', action: 'Enter / Shift', color: '#2563EB' },
  { label: 'P3', move: 'IJKL', action: 'U / O', color: '#16A34A' },
  { label: 'P4', move: 'TFGH', action: 'R / Y', color: '#D97706' },
];

export function createDefaultCustomizations(): PlayerCustomization[] {
  return HUMAN_COLORS.slice(0, 4).map((c, idx) => ({
    name: `Player ${idx + 1}`,
    color: c.color,
    shape: SHAPES[idx % SHAPES.length],
    paintMode: 'solid',
    paintDataUrl: undefined,
    weapon: 'random',
  }));
}

export function syncCustomizationsCount(
  existing: PlayerCustomization[],
  targetCount: number
): PlayerCustomization[] {
  const needed = Math.max(existing.length, Math.min(100, targetCount));
  if (needed === existing.length) return existing;
  const next = [...existing];
  for (let i = existing.length; i < needed; i++) {
    const palette = HUMAN_COLORS[i % HUMAN_COLORS.length];
    next.push({
      name: `Player ${i + 1}`,
      color: palette.color,
      shape: SHAPES[i % SHAPES.length],
      paintMode: 'solid',
      paintDataUrl: undefined,
      weapon: 'random',
    });
  }
  return next;
}

export function buildRoster(
  totalPlayers: number,
  humanCount: number,
  customizations?: PlayerCustomization[],
  customTeams: CustomTeam[] = []
): Contestant[] {
  const clampedTotal = Math.max(1, Math.min(100, totalPlayers));
  const clampedHumans = Math.max(0, Math.min(clampedTotal, humanCount));
  const list: Contestant[] = [];
  const hasTeams = customTeams.length > 0;

  const resolveTeamIndex = (playerId: number): number => {
    if (!hasTeams) return 0;
    const foundIdx = customTeams.findIndex((t) => t.memberIds.includes(playerId));
    if (foundIdx !== -1) return foundIdx;
    // If only 1 custom team exists, all remaining players form Challengers (team 1 -> e.g. 2v98!)
    if (customTeams.length === 1) return 1;
    // If 2+ teams exist and someone left / wasn't drafted, they fight as Solo (unique teamId)
    return 1000 + playerId;
  };

  for (let i = 0; i < clampedTotal; i++) {
    const isHuman = i < clampedHumans;
    const id = i + 1;
    const teamId = resolveTeamIndex(id);

    if (isHuman) {
      const palette = HUMAN_COLORS[i % HUMAN_COLORS.length];
      const custom = customizations?.[i];
      list.push({
        id,
        name: custom?.name?.trim() || `Player ${id}`,
        isHuman: true,
        teamId,
        color: custom?.color || palette.color,
        accentColor: palette.accent,
        paintMode: custom?.paintMode ?? 'solid',
        paintDataUrl: custom?.paintDataUrl,
        weapon: custom?.weapon ?? 'random',
        shape: custom?.shape ?? SHAPES[i % SHAPES.length],
        totalScore: 0,
        wins: 0,
        lastRoundPoints: 0,
        lastRoundRank: 0,
      });
    } else {
      const botIndex = i - clampedHumans;
      const baseName = BOT_NAMES[botIndex % BOT_NAMES.length];
      const suffix =
        botIndex >= BOT_NAMES.length ? ` ${Math.floor(botIndex / BOT_NAMES.length) + 1}` : '';
      const botColor = hasTeams
        ? getTeamMeta(teamId, customTeams).color
        : BOT_PALETTE[botIndex % BOT_PALETTE.length];
      list.push({
        id,
        name: `${baseName}${suffix}`,
        isHuman: false,
        teamId,
        color: botColor,
        accentColor: '#F1F5F9',
        paintMode: 'solid',
        weapon: CONCRETE_WEAPONS[botIndex % CONCRETE_WEAPONS.length],
        shape: SHAPES[i % SHAPES.length],
        totalScore: 0,
        wins: 0,
        lastRoundPoints: 0,
        lastRoundRank: 0,
      });
    }
  }

  return list;
}
