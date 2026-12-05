import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PaintBucket, Paintbrush, Shuffle, Trash2, X } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { WEAPONS_LIST } from '../data/arenaConfig';
import { PaintMode, PlayerCustomization, PlayerShape, WeaponId } from '../types/game';
import { PLAYER_SHAPES, syncCustomizationsCount } from '../utils/players';
import { ShapeBadge } from './ShapeBadge';

interface CharacterStudioModalProps {
  humanCount: number;
  initialSlot?: number;
  customizations: PlayerCustomization[];
  onSave: (next: PlayerCustomization[]) => void;
  onClose: () => void;
}

const COLOR_SWATCHES = [
  '#E11D48',
  '#2563EB',
  '#16A34A',
  '#D97706',
  '#9333EA',
  '#0EA5E9',
  '#EA580C',
  '#0D9488',
  '#0F172A',
  '#FACC15',
  '#EC4899',
  '#FFFFFF',
];

export const CharacterStudioModal: React.FC<CharacterStudioModalProps> = ({
  humanCount,
  initialSlot = 0,
  customizations,
  onSave,
  onClose,
}) => {
  const editableSlots = Math.max(1, Math.min(100, humanCount));
  const [activeSlot, setActiveSlot] = useState(() =>
    Math.max(0, Math.min(editableSlots - 1, initialSlot))
  );
  const [drafts, setDrafts] = useState<PlayerCustomization[]>(() =>
    syncCustomizationsCount(customizations, editableSlots).map((c) => ({ ...c }))
  );

  const [brushColor, setBrushColor] = useState('#E11D48');
  const [brushSize, setBrushSize] = useState(10);
  const [erasing, setErasing] = useState(false);

  const paintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  const current = drafts[activeSlot] ?? drafts[0];

  const updateCurrent = (patch: Partial<PlayerCustomization>) => {
    setDrafts((prev) =>
      prev.map((item, idx) => (idx === activeSlot ? { ...item, ...patch } : item))
    );
  };

  // Load existing paintDataUrl onto canvas when switching slot or paintMode
  useEffect(() => {
    const canvas = paintCanvasRef.current;
    if (!canvas || current.paintMode !== 'painted') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (current.paintDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = current.paintDataUrl;
    } else {
      // Seed with a clean base fill of their current color so they can immediately paint patterns on top
      ctx.fillStyle = current.color;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      updateCurrent({ paintDataUrl: canvas.toDataURL('image/png') });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlot, current.paintMode]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const commitPaintStroke = () => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    updateCurrent({ paintDataUrl: canvas.toDataURL('image/png') });
  };

  const drawSegment = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brushSize;
    if (erasing) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.strokeStyle = brushColor;
    }
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  };

  const handleFillCanvas = () => {
    soundEngine.playClick();
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = brushColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    commitPaintStroke();
  };

  const handleClearCanvas = () => {
    soundEngine.playClick();
    const canvas = paintCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    commitPaintStroke();
  };

  const handleSetMode = (mode: PaintMode) => {
    soundEngine.playClick();
    updateCurrent({ paintMode: mode });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white text-slate-900 w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Grab handle on mobile */}
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-display text-xl font-bold">Skin, Shape &amp; Weapon Studio</h2>
            <p className="text-xs text-slate-500">
              Choose color or hand-paint skin, pick a shape for Snake &amp; Board games, and equip a weapon.
            </p>
          </div>
          <button
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            aria-label="Close studio"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto custom-scroll space-y-5">
          {/* Player Slot Tabs if >1 human */}
          {editableSlots > 1 && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto custom-scroll">
              {Array.from({ length: editableSlots }).map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    soundEngine.playClick();
                    setActiveSlot(idx);
                  }}
                  className={`shrink-0 min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeSlot === idx
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {drafts[idx]?.name?.trim() || `Player ${idx + 1}`}
                </button>
              ))}
            </div>
          )}

          {/* Player Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Player Name
            </label>
            <input
              type="text"
              maxLength={14}
              value={current.name}
              onChange={(e) => updateCurrent({ name: e.target.value })}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-medium focus:outline-none focus:border-slate-400"
            />
          </div>

          {/* Two Versions of Color Mode */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-600">Color Style</span>
              <span className="text-xs text-slate-500">
                {current.paintMode === 'solid' ? 'Full Body Color' : 'Manual Paint'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl mb-3">
              <button
                onClick={() => handleSetMode('solid')}
                className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  current.paintMode === 'solid'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PaintBucket className="w-4 h-4" />
                Full Body Color
              </button>
              <button
                onClick={() => handleSetMode('painted')}
                className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  current.paintMode === 'painted'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Paintbrush className="w-4 h-4" />
                Paint Yourself
              </button>
            </div>

            {current.paintMode === 'solid' ? (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => {
                        soundEngine.playClick();
                        updateCurrent({ color: hex });
                      }}
                      aria-label={`Select color ${hex}`}
                      className={`w-10 h-10 rounded-xl border-2 transition-transform cursor-pointer ${
                        current.color.toLowerCase() === hex.toLowerCase()
                          ? 'border-slate-900 scale-110'
                          : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <label className="w-10 h-10 rounded-xl border-2 border-dashed border-slate-400 flex items-center justify-center text-[10px] font-bold text-slate-600 cursor-pointer overflow-hidden relative">
                    Mix
                    <input
                      type="color"
                      value={current.color}
                      onChange={(e) => updateCurrent({ color: e.target.value })}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                  </label>
                </div>

                {/* Live Solid Stickman Preview */}
                <div className="mt-4 flex items-center justify-center py-3 bg-white rounded-xl border border-slate-200">
                  <svg width="72" height="86" viewBox="0 0 72 86" aria-hidden="true">
                    <circle cx="36" cy="20" r="13" fill={current.color} stroke="#0F172A" strokeWidth="2.5" />
                    <line x1="36" y1="33" x2="36" y2="58" stroke={current.color} strokeWidth="5" strokeLinecap="round" />
                    <line x1="36" y1="40" x2="18" y2="52" stroke={current.color} strokeWidth="4.5" strokeLinecap="round" />
                    <line x1="36" y1="40" x2="54" y2="48" stroke={current.color} strokeWidth="4.5" strokeLinecap="round" />
                    <line x1="36" y1="58" x2="23" y2="80" stroke={current.color} strokeWidth="4.5" strokeLinecap="round" />
                    <line x1="36" y1="58" x2="49" y2="80" stroke={current.color} strokeWidth="4.5" strokeLinecap="round" />
                  </svg>
                </div>
              </div>
            ) : (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {/* Interactive Paint Canvas with Stickman Guide */}
                  <div className="relative w-[196px] h-[196px] bg-white rounded-2xl border-2 border-slate-300 overflow-hidden shrink-0 touch-none">
                    {/* Stickman Silhouette Guide behind canvas */}
                    <svg
                      className="pointer-events-none absolute inset-0 w-full h-full opacity-20"
                      viewBox="0 0 100 100"
                    >
                      <circle cx="50" cy="22" r="14" fill="none" stroke="#0F172A" strokeWidth="3" />
                      <line x1="50" y1="36" x2="50" y2="66" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" />
                      <line x1="50" y1="44" x2="24" y2="58" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" />
                      <line x1="50" y1="44" x2="76" y2="58" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" />
                      <line x1="50" y1="66" x2="32" y2="92" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" />
                      <line x1="50" y1="66" x2="68" y2="92" stroke="#0F172A" strokeWidth="4" strokeLinecap="round" />
                    </svg>
                    <canvas
                      ref={paintCanvasRef}
                      width={160}
                      height={160}
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        drawingRef.current = true;
                        const pt = getCanvasPoint(e);
                        lastPtRef.current = pt;
                        drawSegment(pt, { x: pt.x + 0.1, y: pt.y + 0.1 });
                      }}
                      onPointerMove={(e) => {
                        if (!drawingRef.current || !lastPtRef.current) return;
                        const pt = getCanvasPoint(e);
                        drawSegment(lastPtRef.current, pt);
                        lastPtRef.current = pt;
                      }}
                      onPointerUp={() => {
                        if (drawingRef.current) {
                          drawingRef.current = false;
                          lastPtRef.current = null;
                          commitPaintStroke();
                        }
                      }}
                      className="relative z-10 w-full h-full cursor-crosshair touch-none"
                    />
                  </div>

                  {/* Paint Brush Controls */}
                  <div className="flex-1 w-full space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {COLOR_SWATCHES.slice(0, 10).map((hex) => (
                        <button
                          key={hex}
                          onClick={() => {
                            soundEngine.playClick();
                            setErasing(false);
                            setBrushColor(hex);
                          }}
                          className={`w-8 h-8 rounded-lg border-2 cursor-pointer ${
                            !erasing && brushColor.toLowerCase() === hex.toLowerCase()
                              ? 'border-slate-900 scale-110'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <label className="w-8 h-8 rounded-lg border border-dashed border-slate-400 flex items-center justify-center text-[9px] font-bold cursor-pointer relative overflow-hidden">
                        Mix
                        <input
                          type="color"
                          value={brushColor}
                          onChange={(e) => {
                            setErasing(false);
                            setBrushColor(e.target.value);
                          }}
                          className="absolute inset-0 opacity-0 cursor-pointer"
                        />
                      </label>
                    </div>

                    {/* Brush Sizes */}
                    <div className="flex items-center gap-1.5">
                      {[
                        { label: 'Fine', size: 5 },
                        { label: 'Med', size: 11 },
                        { label: 'Thick', size: 20 },
                      ].map((b) => (
                        <button
                          key={b.label}
                          onClick={() => {
                            soundEngine.playClick();
                            setBrushSize(b.size);
                          }}
                          className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold border cursor-pointer ${
                            brushSize === b.size
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>

                    {/* Tools: Eraser, Fill, Clear */}
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => {
                          soundEngine.playClick();
                          setErasing((v) => !v);
                        }}
                        className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold border flex items-center justify-center gap-1 cursor-pointer ${
                          erasing
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        <Eraser className="w-3.5 h-3.5" />
                        Erase
                      </button>
                      <button
                        onClick={handleFillCanvas}
                        className="flex-1 min-h-[40px] rounded-lg text-xs font-semibold border bg-white text-slate-700 border-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <PaintBucket className="w-3.5 h-3.5" />
                        Fill
                      </button>
                      <button
                        onClick={handleClearCanvas}
                        className="flex-1 min-h-[40px] rounded-lg text-xs font-semibold border bg-white text-slate-700 border-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Clear
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Shape Selector (Used in Snake Arena, Chess/Connect4/TicTacToe Brackets, & Survival Arenas) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-600">
                Shape (Snake &amp; Board Token)
              </span>
              <span className="text-xs text-slate-500 capitalize">{current.shape}</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {PLAYER_SHAPES.map((s) => {
                const active = current.shape === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      updateCurrent({ shape: s.id as PlayerShape });
                    }}
                    className={`min-h-[54px] p-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <ShapeBadge
                      shape={s.id}
                      color={current.color}
                      strokeColor={active ? '#FFFFFF' : '#0F172A'}
                      size={20}
                    />
                    <span className="text-[11px] font-semibold">{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Weapon Selector (Specific or Random) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-600">
                Stickman Weapon
              </span>
              <span className="text-xs text-slate-500">Choose one or Random</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {WEAPONS_LIST.map((w) => {
                const active = current.weapon === w.id;
                return (
                  <button
                    key={w.id}
                    onClick={() => {
                      soundEngine.playClick();
                      updateCurrent({ weapon: w.id as WeaponId });
                    }}
                    className={`min-h-[54px] p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold truncate">{w.name}</span>
                      {w.id === 'random' ? (
                        <Shuffle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                      ) : (
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: w.color }}
                        />
                      )}
                    </div>
                    <div
                      className={`text-[10px] mt-0.5 line-clamp-1 ${
                        active ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {w.tagline}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sticky Bottom Done CTA */}
        <div className="p-4 border-t border-slate-100 bg-white shrink-0">
          <button
            onClick={() => {
              soundEngine.playClick();
              onSave(drafts);
            }}
            className="w-full h-12 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Save Character
          </button>
        </div>
      </div>
    </div>
  );
};
