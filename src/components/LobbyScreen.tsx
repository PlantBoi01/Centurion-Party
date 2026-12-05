import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Map as MapIcon,
  Minus,
  Paintbrush,
  Pencil,
  Play,
  Plus,
  Shuffle,
  Smartphone,
  Swords,
  Trophy,
  User,
  UserMinus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { ARENA_MAPS, WEAPONS_LIST, getWeaponSpec } from '../data/arenaConfig';
import { GAMES_CATALOG } from '../data/gamesCatalog';
import {
  AiDifficulty,
  ArenaMapId,
  CustomTeam,
  GameCategory,
  GameDefinition,
  GameId,
  MatchSetup,
  MobileControlMode,
  PlayerCustomization,
  PlayerShape,
  WeaponId,
} from '../types/game';
import {
  PLAYER_SHAPES,
  TEAM_COLORS,
  buildRoster,
  syncCustomizationsCount,
} from '../utils/players';
import { CharacterStudioModal } from './CharacterStudioModal';
import { ShapeBadge } from './ShapeBadge';

interface LobbyScreenProps {
  setup: MatchSetup;
  customizations: PlayerCustomization[];
  muted: boolean;
  onToggleMute: () => void;
  onUpdateSetup: (next: MatchSetup) => void;
  onUpdateCustomizations: (next: PlayerCustomization[]) => void;
  onBackToTitle: () => void;
  onLaunch: (setupOverride?: MatchSetup) => void;
}

const CATEGORIES: ('All' | GameCategory)[] = [
  'All',
  'Single',
  'Board',
  'Brawl',
  'Survival',
  'Reflex',
  'Mind',
];

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  setup,
  customizations,
  muted,
  onToggleMute,
  onUpdateSetup,
  onUpdateCustomizations,
  onBackToTitle,
  onLaunch,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'All' | GameCategory>('All');
  const [activeGameRoom, setActiveGameRoom] = useState<GameDefinition | null>(null);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioSlot, setStudioSlot] = useState(0);
  const [cupOpen, setCupOpen] = useState(false);

  const [selectedPlayerId, setSelectedPlayerId] = useState<number | null>(1);
  const [draftTeam, setDraftTeam] = useState<{ leaderId: number | null; memberIds: number[] } | null>(
    null
  );

  const totalPlayers = setup.humanCount + setup.botCount;

  const sanitizeTeams = (teams: CustomTeam[], maxTotal: number): CustomTeam[] => {
    return teams
      .map((t, idx) => {
        const filtered = t.memberIds.filter((id) => id >= 1 && id <= maxTotal);
        if (filtered.length === 0) return null;
        const leaderId = filtered.includes(t.leaderId) ? t.leaderId : filtered[0];
        const palette = TEAM_COLORS[idx % TEAM_COLORS.length];
        return {
          ...t,
          id: idx,
          color: palette.color,
          leaderId,
          memberIds: filtered,
        };
      })
      .filter((t): t is CustomTeam => Boolean(t));
  };

  const applyTeamsUpdate = (nextTeams: CustomTeam[], overrides?: Partial<MatchSetup>) => {
    const nextTotal =
      (overrides?.humanCount ?? setup.humanCount) + (overrides?.botCount ?? setup.botCount);
    const clean = sanitizeTeams(nextTeams, nextTotal);
    onUpdateSetup({
      ...setup,
      ...overrides,
      customTeams: clean,
      teamMode: clean.length > 0 ? 'teams' : 'ffa',
    });
  };

  const setHumans = (val: number) => {
    const humanCount = Math.max(0, Math.min(100, val));
    const botCount = Math.min(setup.botCount, 100 - humanCount);
    applyTeamsUpdate(setup.customTeams, { humanCount, botCount });
  };

  const setBots = (val: number) => {
    const botCount = Math.max(0, Math.min(100 - setup.humanCount, val));
    applyTeamsUpdate(setup.customTeams, { botCount });
  };

  const applyRoster = (humans: number, bots: number) => {
    soundEngine.playClick();
    const h = Math.max(0, Math.min(100, humans));
    const b = Math.max(0, Math.min(100 - h, bots));
    applyTeamsUpdate(setup.customTeams, { humanCount: h, botCount: b });
  };

  const previewRoster = useMemo(
    () => buildRoster(totalPlayers, setup.humanCount, customizations, setup.customTeams),
    [totalPlayers, setup.humanCount, customizations, setup.customTeams]
  );

  const selectedContestant = previewRoster.find((c) => c.id === selectedPlayerId) ?? null;
  const selectedContestantTeam = selectedContestant
    ? setup.customTeams.find((t) => t.memberIds.includes(selectedContestant.id)) ?? null
    : null;

  const startNewTeam = () => {
    soundEngine.playClick();
    if (selectedPlayerId && selectedPlayerId <= totalPlayers) {
      setDraftTeam({ leaderId: selectedPlayerId, memberIds: [selectedPlayerId] });
    } else {
      setDraftTeam({ leaderId: null, memberIds: [] });
    }
  };

  const leaveCurrentTeam = (playerId: number) => {
    soundEngine.playClick();
    const next = setup.customTeams.map((t) => ({
      ...t,
      memberIds: t.memberIds.filter((id) => id !== playerId),
    }));
    applyTeamsUpdate(next);
  };

  const renameHumanPlayer = (playerId: number, rawName: string) => {
    const idx = playerId - 1;
    if (idx < 0 || idx >= setup.humanCount) return;
    const synced = syncCustomizationsCount(customizations, setup.humanCount);
    const prevName = synced[idx]?.name?.trim() || `Player ${playerId}`;
    const updatedCustomizations = synced.map((c, i) =>
      i === idx ? { ...c, name: rawName } : c
    );
    onUpdateCustomizations(updatedCustomizations);

    const nextDisplay = rawName.trim() || `Player ${playerId}`;
    const hasAutoTeamName = setup.customTeams.some(
      (t) => t.leaderId === playerId && t.name === `${prevName}'s Team`
    );
    if (hasAutoTeamName) {
      applyTeamsUpdate(
        setup.customTeams.map((t) =>
          t.leaderId === playerId && t.name === `${prevName}'s Team`
            ? { ...t, name: `${nextDisplay}'s Team` }
            : t
        )
      );
    }
  };

  const updateHumanCustomization = (playerId: number, patch: Partial<PlayerCustomization>) => {
    const idx = playerId - 1;
    if (idx < 0 || idx >= setup.humanCount) return;
    const synced = syncCustomizationsCount(customizations, setup.humanCount);
    onUpdateCustomizations(synced.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const commitDraftTeam = () => {
    if (!draftTeam || !draftTeam.leaderId) return;
    soundEngine.playCollect();
    const leader = previewRoster.find((c) => c.id === draftTeam.leaderId);
    const chosenSet = new Set(draftTeam.memberIds);
    // Remove drafted members from any previous team
    const stripped = setup.customTeams.map((t) => ({
      ...t,
      memberIds: t.memberIds.filter((id) => !chosenSet.has(id)),
    }));
    const idx = stripped.filter((t) => t.memberIds.length > 0).length;
    const palette = TEAM_COLORS[idx % TEAM_COLORS.length];
    const newTeam: CustomTeam = {
      id: idx,
      name: leader ? `${leader.name}'s Team` : `${palette.name} Team`,
      color: palette.color,
      leaderId: draftTeam.leaderId,
      memberIds: Array.from(chosenSet),
    };
    applyTeamsUpdate([...stripped, newTeam]);
    setDraftTeam(null);
  };

  const handlePlayerChipTap = (playerId: number) => {
    soundEngine.playClick();
    if (draftTeam) {
      if (draftTeam.leaderId === null) {
        setDraftTeam({ leaderId: playerId, memberIds: [playerId] });
        setSelectedPlayerId(playerId);
        return;
      }
      if (playerId === draftTeam.leaderId) return;
      const exists = draftTeam.memberIds.includes(playerId);
      setDraftTeam({
        ...draftTeam,
        memberIds: exists
          ? draftTeam.memberIds.filter((id) => id !== playerId)
          : [...draftTeam.memberIds, playerId],
      });
      return;
    }
    setSelectedPlayerId((prev) => (prev === playerId ? null : playerId));
  };

  const filteredGames =
    categoryFilter === 'All'
      ? GAMES_CATALOG
      : GAMES_CATALOG.filter((g) => g.category === categoryFilter);

  const p1 = customizations[0];
  const p1Weapon = getWeaponSpec(p1?.weapon ?? 'random');

  const isGameValidForCount = (g: GameDefinition, count: number) => {
    if (count < g.minPlayers || count > g.maxPlayers) return false;
    if (g.evenOnly && count % 2 !== 0) return false;
    return true;
  };

  const fixCountForGame = (g: GameDefinition) => {
    soundEngine.playClick();
    let nextTotal = totalPlayers;
    if (nextTotal < g.minPlayers) nextTotal = g.minPlayers;
    if (g.evenOnly && nextTotal % 2 !== 0) {
      if (nextTotal < 100) nextTotal += 1;
      else nextTotal -= 1;
    }
    const nextBots = Math.max(0, nextTotal - setup.humanCount);
    onUpdateSetup({ ...setup, botCount: nextBots });
  };

  return (
    <div className="w-full h-full bg-[#F7F5F0] text-slate-900 flex flex-col overflow-hidden">
      {/* Compact Header (52px) */}
      <header className="h-[52px] px-4 sm:px-6 border-b border-slate-200/80 bg-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={() => {
              soundEngine.playClick();
              onBackToTitle();
            }}
            aria-label="Back to title"
            className="min-w-[44px] min-h-[44px] -ml-2 rounded-xl flex items-center justify-center hover:bg-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="font-display text-lg font-bold tracking-tight truncate">
            Centurion Arcade
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              soundEngine.playClick();
              setCupOpen(true);
            }}
            className="min-h-[40px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5" />
            Cup
          </button>
          <button
            onClick={() => {
              soundEngine.playClick();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-6">
        <div className="max-w-[1280px] mx-auto space-y-5">
          {/* Independent Humans + Bots Roster Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Human Players Slider */}
              <div className="md:col-span-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5">
                  <span className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-rose-600" />
                    Human Players
                  </span>
                  <span className="font-mono-num text-sm font-bold text-slate-900">
                    {setup.humanCount}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      soundEngine.playClick();
                      setHumans(setup.humanCount - 1);
                    }}
                    aria-label="Decrease human players"
                    className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={setup.humanCount}
                    onChange={(e) => setHumans(Number(e.target.value))}
                    className="w-full accent-rose-600 h-2 cursor-pointer"
                  />
                  <button
                    onClick={() => {
                      soundEngine.playClick();
                      setHumans(setup.humanCount + 1);
                    }}
                    aria-label="Increase human players"
                    className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* AI Bots Slider */}
              <div className="md:col-span-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5">
                  <span className="flex items-center gap-1.5">
                    <Bot className="w-3.5 h-3.5 text-sky-600" />
                    AI Bots
                  </span>
                  <span className="font-mono-num text-sm font-bold text-slate-900">
                    {setup.botCount}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      soundEngine.playClick();
                      setBots(setup.botCount - 1);
                    }}
                    aria-label="Decrease AI bots"
                    className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, 100 - setup.humanCount)}
                    value={setup.botCount}
                    onChange={(e) => setBots(Number(e.target.value))}
                    className="w-full accent-sky-600 h-2 cursor-pointer"
                  />
                  <button
                    onClick={() => {
                      soundEngine.playClick();
                      setBots(setup.botCount + 1);
                    }}
                    aria-label="Increase AI bots"
                    className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Total + Quick Presets + Mobile Control Mode */}
              <div className="md:col-span-4 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    Total Roster:{' '}
                    <strong className="font-mono-num text-slate-900">
                      {totalPlayers} / 100
                    </strong>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => applyRoster(1, 0)}
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold cursor-pointer"
                    >
                      1P
                    </button>
                    <button
                      onClick={() => applyRoster(2, 0)}
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold cursor-pointer"
                    >
                      2P
                    </button>
                    <button
                      onClick={() => applyRoster(1, 99)}
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold cursor-pointer"
                    >
                      1+99
                    </button>
                    <button
                      onClick={() => applyRoster(4, 96)}
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold cursor-pointer"
                    >
                      4+96
                    </button>
                  </div>
                </div>

                {/* Multi-Human Mobile Control Mode */}
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                  <button
                    onClick={() => {
                      soundEngine.playClick();
                      onUpdateSetup({
                        ...setup,
                        mobileControlMode: 'pass-heats' as MobileControlMode,
                      });
                    }}
                    className={`min-h-[34px] px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                      setup.mobileControlMode === 'pass-heats'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <Smartphone className="w-3 h-3" />
                    Pass-Phone Heats
                  </button>
                  <button
                    onClick={() => {
                      soundEngine.playClick();
                      onUpdateSetup({
                        ...setup,
                        mobileControlMode: 'split-touch' as MobileControlMode,
                      });
                    }}
                    className={`min-h-[34px] px-2 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      setup.mobileControlMode === 'split-touch'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Split-Touch (2–4P)
                  </button>
                </div>
              </div>
            </div>

            {/* AI Difficulty + Custom Teams Builder */}
            <div className="mt-4 pt-4 border-t border-slate-100 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                <div>
                  <div className="text-xs font-semibold text-slate-600 mb-1.5">AI Difficulty</div>
                  <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-xl">
                    {(['easy', 'medium', 'hard', 'insane'] as AiDifficulty[]).map((diff) => (
                      <button
                        key={diff}
                        onClick={() => {
                          soundEngine.playClick();
                          onUpdateSetup({ ...setup, aiDifficulty: diff });
                        }}
                        className={`min-h-[36px] rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                          setup.aiDifficulty === diff
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {diff}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Teams Action Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-rose-600" />
                      Teams
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                      {setup.customTeams.length === 0
                        ? `Free-For-All · ${totalPlayers} Solo`
                        : setup.customTeams.length === 1
                        ? `${setup.customTeams[0].name} (${setup.customTeams[0].memberIds.length}) vs Challengers (${Math.max(0, totalPlayers - setup.customTeams[0].memberIds.length)})`
                        : setup.customTeams
                            .map((t) => `${t.name} (${t.memberIds.length})`)
                            .join(' vs ')}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!draftTeam && setup.humanCount > 0 && (
                      <button
                        onClick={() => {
                          soundEngine.playClick();
                          const targetIdx =
                            selectedContestant?.isHuman ? selectedContestant.id - 1 : 0;
                          setStudioSlot(targetIdx);
                          setStudioOpen(true);
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Swords className="w-3.5 h-3.5 text-amber-300" />
                        Weapons &amp; Skins
                      </button>
                    )}
                    {!draftTeam && setup.customTeams.length > 0 && (
                      <button
                        onClick={() => {
                          soundEngine.playClick();
                          applyTeamsUpdate([]);
                        }}
                        className="min-h-[38px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Reset FFA
                      </button>
                    )}
                    {!draftTeam && (
                      <button
                        onClick={startNewTeam}
                        className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        New Team
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Selected Player Action Bar (when not drafting) */}
              {!draftTeam && selectedContestant && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
                      <ShapeBadge
                        shape={selectedContestant.shape}
                        color={selectedContestant.color}
                        size={16}
                      />
                      {selectedContestant.isHuman ? (
                        <div className="flex items-center gap-1.5">
                          <label className="relative flex items-center">
                            <Pencil className="w-3 h-3 text-slate-400 absolute left-2.5 pointer-events-none" />
                            <input
                              type="text"
                              maxLength={14}
                              value={
                                customizations[selectedContestant.id - 1]?.name ??
                                selectedContestant.name
                              }
                              placeholder={`Player ${selectedContestant.id}`}
                              aria-label={`Rename Player ${selectedContestant.id}`}
                              onChange={(e) =>
                                renameHumanPlayer(selectedContestant.id, e.target.value)
                              }
                              className="h-8 w-36 sm:w-44 pl-7 pr-2.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-rose-500"
                            />
                          </label>
                          {setup.humanCount > 1 && (
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                aria-label="Previous human player"
                                onClick={() => {
                                  soundEngine.playClick();
                                  const prevId =
                                    selectedContestant.id <= 1
                                      ? setup.humanCount
                                      : selectedContestant.id - 1;
                                  setSelectedPlayerId(prevId);
                                }}
                                className="w-8 h-8 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Next human player"
                                onClick={() => {
                                  soundEngine.playClick();
                                  const nextId =
                                    selectedContestant.id >= setup.humanCount
                                      ? 1
                                      : selectedContestant.id + 1;
                                  setSelectedPlayerId(nextId);
                                }}
                                className="w-8 h-8 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                              >
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="font-bold text-slate-900">{selectedContestant.name}</span>
                      )}
                      <span className="text-slate-500">
                        {selectedContestantTeam
                          ? `· ${selectedContestantTeam.leaderId === selectedContestant.id ? 'Leader of' : 'In'} ${selectedContestantTeam.name}`
                          : setup.customTeams.length === 1
                          ? '· Challengers Side'
                          : '· No Team (Solo)'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {selectedContestantTeam && (
                        <button
                          onClick={() => leaveCurrentTeam(selectedContestant.id)}
                          className="min-h-[36px] px-3 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                          Leave Team
                        </button>
                      )}
                      <button
                        onClick={startNewTeam}
                        className="min-h-[36px] px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                      >
                        New Team as Leader
                      </button>
                    </div>
                  </div>

                  {/* Inline Color, Shape, Weapon & Paint Skin controls for selected human */}
                  {selectedContestant.isHuman && (
                    <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
                      {/* Quick Colors */}
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-slate-500 mr-0.5">
                          Color
                        </span>
                        {['#E11D48', '#2563EB', '#16A34A', '#D97706', '#9333EA', '#0EA5E9'].map(
                          (hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`Color ${hex}`}
                              onClick={() => {
                                soundEngine.playClick();
                                updateHumanCustomization(selectedContestant.id, { color: hex });
                              }}
                              className={`w-6 h-6 rounded-md border-2 cursor-pointer transition-transform ${
                                selectedContestant.color.toLowerCase() === hex.toLowerCase()
                                  ? 'border-slate-900 scale-110'
                                  : 'border-white shadow-xs'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          )
                        )}
                        <label
                          title="Custom color"
                          className="w-6 h-6 rounded-md border border-dashed border-slate-400 bg-white text-[9px] font-bold text-slate-600 flex items-center justify-center cursor-pointer relative overflow-hidden"
                        >
                          +
                          <input
                            type="color"
                            value={selectedContestant.color}
                            onChange={(e) =>
                              updateHumanCustomization(selectedContestant.id, {
                                color: e.target.value,
                              })
                            }
                            className="absolute inset-0 opacity-0 cursor-pointer"
                          />
                        </label>
                      </div>

                      {/* Quick Shapes (Snake, Chess, Connect4, Arenas) */}
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] font-semibold text-slate-500 mr-0.5">
                          Shape
                        </span>
                        {PLAYER_SHAPES.map((s) => {
                          const active = selectedContestant.shape === s.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              title={s.label}
                              aria-label={`Shape ${s.label}`}
                              onClick={() => {
                                soundEngine.playClick();
                                updateHumanCustomization(selectedContestant.id, {
                                  shape: s.id as PlayerShape,
                                });
                              }}
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer ${
                                active
                                  ? 'bg-slate-900 border-slate-900'
                                  : 'bg-white border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              <ShapeBadge
                                shape={s.id}
                                color={selectedContestant.color}
                                strokeColor={active ? '#FFFFFF' : '#0F172A'}
                                size={15}
                              />
                            </button>
                          );
                        })}
                      </div>

                      {/* Quick Weapon + Paint Skin Modal */}
                      <div className="flex items-center gap-1.5">
                        <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                          <span>Weapon</span>
                          <select
                            value={selectedContestant.weapon}
                            onChange={(e) => {
                              soundEngine.playClick();
                              updateHumanCustomization(selectedContestant.id, {
                                weapon: e.target.value as WeaponId,
                              });
                            }}
                            className="h-8 px-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-900 cursor-pointer"
                          >
                            {WEAPONS_LIST.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            setStudioSlot(selectedContestant.id - 1);
                            setStudioOpen(true);
                          }}
                          className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Paintbrush className="w-3 h-3" />
                          Paint Skin
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Drafting Banner (when creating a custom team) */}
              {draftTeam && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-rose-900">
                      {draftTeam.leaderId === null
                        ? 'Step 1: Tap a player below to be Team Leader'
                        : `Step 2: Pick teammates for ${
                            previewRoster.find((c) => c.id === draftTeam.leaderId)?.name ?? 'Leader'
                          }'s Team (${draftTeam.memberIds.length} selected)`}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {draftTeam.leaderId !== null && totalPlayers > 2 && (
                        <>
                          <button
                            onClick={() => {
                              soundEngine.playClick();
                              const halfTarget = Math.max(2, Math.floor(totalPlayers / 2));
                              const pool = previewRoster
                                .filter((c) => !draftTeam.memberIds.includes(c.id))
                                .slice(0, Math.max(0, halfTarget - draftTeam.memberIds.length))
                                .map((c) => c.id);
                              setDraftTeam({
                                ...draftTeam,
                                memberIds: [...draftTeam.memberIds, ...pool],
                              });
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-white border border-rose-200 text-[11px] font-semibold text-rose-800 cursor-pointer"
                          >
                            Fill Half ({Math.floor(totalPlayers / 2)})
                          </button>
                          <button
                            onClick={() => {
                              soundEngine.playClick();
                              const extra = previewRoster
                                .filter((c) => !draftTeam.memberIds.includes(c.id))
                                .slice(0, 10)
                                .map((c) => c.id);
                              setDraftTeam({
                                ...draftTeam,
                                memberIds: [...draftTeam.memberIds, ...extra],
                              });
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-white border border-rose-200 text-[11px] font-semibold text-rose-800 cursor-pointer"
                          >
                            +10
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => {
                          soundEngine.playClick();
                          setDraftTeam(null);
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                      {draftTeam.leaderId !== null && (
                        <button
                          onClick={commitDraftTeam}
                          className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Save Team ({draftTeam.memberIds.length})
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Interactive Roster Chips (Tap Leader / Choose Teammates / Leave Team) */}
              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1.5">
                  <span>
                    {draftTeam
                      ? 'Tap players to toggle team membership'
                      : 'Tap any human to rename, or pick Leader / Leave Team'}
                  </span>
                  <span className="font-mono-num">{previewRoster.length} Players</span>
                </div>
                <div className="max-h-36 overflow-y-auto custom-scroll p-1.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap gap-1.5">
                  {previewRoster.map((c) => {
                    const existingTeam = setup.customTeams.find((t) =>
                      t.memberIds.includes(c.id)
                    );
                    const isLeader = existingTeam?.leaderId === c.id;
                    const isDraftLeader = draftTeam?.leaderId === c.id;
                    const isDraftMember = draftTeam?.memberIds.includes(c.id) ?? false;
                    const isSelected = !draftTeam && selectedPlayerId === c.id;

                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handlePlayerChipTap(c.id)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                          isDraftLeader || isDraftMember
                            ? 'bg-rose-600 border-rose-700 text-white'
                            : isSelected
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : existingTeam
                            ? 'bg-white text-slate-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
                        }`}
                        style={
                          existingTeam && !isDraftMember && !isSelected
                            ? { borderColor: existingTeam.color, borderWidth: '2px' }
                            : undefined
                        }
                      >
                        <ShapeBadge
                          shape={c.shape}
                          color={
                            isDraftMember || isSelected
                              ? '#FFFFFF'
                              : existingTeam
                              ? existingTeam.color
                              : c.color
                          }
                          strokeColor={isDraftMember || isSelected ? '#0F172A' : '#0F172A'}
                          size={13}
                        />
                        <span className="truncate max-w-[92px]">{c.name}</span>
                        {(isLeader || isDraftLeader) && (
                          <Crown className="w-3 h-3 text-amber-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Separated Games Header + Category Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Choose a Game ({GAMES_CATALOG.length} Standalone Games)
              </h1>
              <p className="text-xs text-slate-500">
                Tap any game to open its dedicated room and rules. Some bracket games require an even total.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl overflow-x-auto max-w-full">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => {
                    soundEngine.playClick();
                    setCategoryFilter(cat);
                  }}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Standalone Game Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-6">
            {filteredGames.map((g) => {
              const valid = isGameValidForCount(g, totalPlayers);
              return (
                <div
                  key={g.id}
                  onClick={() => {
                    soundEngine.playClick();
                    setActiveGameRoom(g);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      soundEngine.playClick();
                      setActiveGameRoom(g);
                    }
                  }}
                  className="bg-white border border-slate-200 hover:border-slate-400 rounded-2xl p-4 flex flex-col justify-between transition-all shadow-xs cursor-pointer"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="text-xs text-slate-500">
                        {g.category} ·{' '}
                        {g.evenOnly
                          ? `Even Only (${g.minPlayers}–${g.maxPlayers})`
                          : `${g.minPlayers}–${g.maxPlayers} Players`}
                      </div>
                      <span
                        className="w-3.5 h-3.5 rounded-sm shrink-0 mt-0.5"
                        style={{ backgroundColor: g.accentHex }}
                      />
                    </div>

                    <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
                      {g.title}
                    </h2>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed line-clamp-2">
                      {g.rules}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 truncate">
                      {g.usesArenaMap
                        ? 'Preset & Random Maps'
                        : g.inputMode === 'bracket'
                        ? '1v1 Knockout Bracket'
                        : `${g.estimatedSeconds}s Match`}
                    </span>

                    {valid ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          soundEngine.playClick();
                          setActiveGameRoom(g);
                        }}
                        className="min-h-[40px] px-4 rounded-xl bg-slate-900 hover:bg-rose-600 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open Game
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          fixCountForGame(g);
                        }}
                        className="min-h-[40px] px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Make Even ({totalPlayers % 2 !== 0 ? totalPlayers + 1 : 2})
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dedicated Per-Game Launch Room Modal / Bottom Sheet */}
      {activeGameRoom && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-white text-slate-900 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />

            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div>
                <div className="text-xs text-slate-500">
                  {activeGameRoom.category} ·{' '}
                  {activeGameRoom.evenOnly
                    ? `Even Total Required (${activeGameRoom.minPlayers}–${activeGameRoom.maxPlayers})`
                    : `${activeGameRoom.minPlayers}–${activeGameRoom.maxPlayers} Players`}
                </div>
                <h2 className="font-display text-2xl font-bold mt-0.5">
                  {activeGameRoom.title}
                </h2>
              </div>
              <button
                onClick={() => {
                  soundEngine.playClick();
                  setActiveGameRoom(null);
                }}
                aria-label="Close game room"
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto custom-scroll space-y-4">
              <p className="text-sm text-slate-600 leading-relaxed">
                {activeGameRoom.rules}
              </p>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-xs text-slate-700 flex items-center justify-between">
                <span>
                  Matchup:{' '}
                  <strong className="font-mono-num">
                    {setup.humanCount} Humans + {setup.botCount} Bots ({totalPlayers} Total)
                  </strong>
                </span>
                {!isGameValidForCount(activeGameRoom, totalPlayers) && (
                  <button
                    onClick={() => fixCountForGame(activeGameRoom)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 text-white font-semibold cursor-pointer"
                  >
                    Fix to Even
                  </button>
                )}
              </div>

              {/* Show Skin, Shape, Color & Weapon Studio across Stickman Brawl, Snake Arena, Board Brackets & Arena games */}
              {(activeGameRoom.usesWeapon ||
                activeGameRoom.usesArenaMap ||
                activeGameRoom.inputMode === 'bracket') &&
                setup.humanCount > 0 && (
                  <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ShapeBadge shape={p1.shape} color={p1.color} size={22} />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-rose-700">
                          {activeGameRoom.usesWeapon
                            ? 'Stickman Skin, Paint & Weapon'
                            : 'Player Shape, Color & Skin'}
                        </div>
                        <div className="text-sm font-bold truncate text-slate-900">
                          {p1.name} · <span className="capitalize">{p1.shape}</span> ·{' '}
                          {p1.paintMode === 'solid' ? 'Solid' : 'Painted'}
                          {activeGameRoom.usesWeapon ? ` · ${p1Weapon.name}` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        soundEngine.playClick();
                        setStudioSlot(0);
                        setStudioOpen(true);
                      }}
                      className="min-h-[42px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Paintbrush className="w-3.5 h-3.5" />
                      Customize
                    </button>
                  </div>
                )}

              {/* Show Map Selector ONLY for Arena Map games */}
              {activeGameRoom.usesArenaMap && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                      <MapIcon className="w-3.5 h-3.5 text-sky-600" />
                      Arena Map
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {setup.selectedMapId === 'random' ? 'Random each match' : 'Preset map'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {ARENA_MAPS.map((m) => {
                      const active = setup.selectedMapId === m.id;
                      return (
                        <button
                          key={m.id}
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSetup({ ...setup, selectedMapId: m.id as ArenaMapId });
                          }}
                          className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold truncate">{m.name}</span>
                            {m.id === 'random' ? (
                              <Shuffle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                            ) : (
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: m.floorHex }}
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="text-xs text-slate-500">
                Controls: {activeGameRoom.controlsHint}
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-white shrink-0">
              <button
                disabled={!isGameValidForCount(activeGameRoom, totalPlayers)}
                onClick={() => {
                  soundEngine.playClick();
                  const id = activeGameRoom.id as GameId;
                  setActiveGameRoom(null);
                  onLaunch({ ...setup, mode: 'single', selectedGameId: id });
                }}
                className="w-full h-12 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Play {activeGameRoom.title}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grand Cup Tournament Modal */}
      {cupOpen && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-white text-slate-900 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-slate-200 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-xl font-bold flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-500" />
                Grand Cup Tournament
              </h2>
              <button
                onClick={() => setCupOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600">
              Play a shuffled multi-game cup across {setup.humanCount} Humans +{' '}
              {setup.botCount} Bots.
            </p>
            <div className="mt-4">
              <div className="text-xs font-semibold text-slate-600 mb-2">
                Number of Games
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[3, 5, 8, 12].map((r) => (
                  <button
                    key={r}
                    onClick={() => {
                      soundEngine.playClick();
                      onUpdateSetup({ ...setup, tournamentRounds: r });
                    }}
                    className={`min-h-[44px] rounded-xl font-mono-num font-bold text-sm border cursor-pointer ${
                      setup.tournamentRounds === r
                        ? 'bg-amber-500 border-amber-500 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <button
              disabled={totalPlayers < 1}
              onClick={() => {
                soundEngine.playClick();
                setCupOpen(false);
                onLaunch({ ...setup, mode: 'tournament' });
              }}
              className="mt-6 w-full h-12 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Start {setup.tournamentRounds}-Game Cup
            </button>
          </div>
        </div>
      )}

      {studioOpen && (
        <CharacterStudioModal
          humanCount={setup.humanCount}
          initialSlot={studioSlot}
          customizations={customizations}
          onSave={(next) => {
            onUpdateCustomizations(next);
            setStudioOpen(false);
          }}
          onClose={() => setStudioOpen(false)}
        />
      )}
    </div>
  );
};
