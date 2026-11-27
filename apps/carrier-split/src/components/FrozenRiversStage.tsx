import { useMemo } from 'react';

import { useReducedMotion, useThemeColors } from '@x10/shared/ui';

import type { CarrierSummary } from '../domain/solver';

export type RiverLens = 'cost' | 'utilisation' | 'late-risk' | 'share' | 'zone';

export interface FrozenRiversStageProps {
  summaries: CarrierSummary[];
  lens: RiverLens;
  focusedCarrierId: string | null;
  onSelectCarrier: (carrierId: string) => void;
  onChangeCap: (carrierId: string, newCap: number) => void;
  canAdjustCap: boolean;
  totalCost: number;
  baselineCost: number;
  dayLabel: string;
}

/** Deterministic cold river hues for up to 4 carriers (light & dark tuned). */
const RIVER_PALETTES = {
  light: [
    { water: '#0284c7', deep: '#0369a1', ice: '#e0f2fe', iceEdge: '#7dd3fc' },
    { water: '#0d9488', deep: '#0f766e', ice: '#ccfbf1', iceEdge: '#5eead4' },
    { water: '#4f46e5', deep: '#3730a3', ice: '#e0e7ff', iceEdge: '#a5b4fc' },
    { water: '#0891b2', deep: '#155e75', ice: '#cffafe', iceEdge: '#67e8f9' },
  ],
  dark: [
    { water: '#38bdf8', deep: '#0284c7', ice: '#bae6fd', iceEdge: '#7dd3fc' },
    { water: '#2dd4bf', deep: '#0d9488', ice: '#99f6e4', iceEdge: '#5eead4' },
    { water: '#818cf8', deep: '#4f46e5', ice: '#c7d2fe', iceEdge: '#a5b4fc' },
    { water: '#22d3ee', deep: '#0891b2', ice: '#a5f3fc', iceEdge: '#67e8f9' },
  ],
} as const;

export function FrozenRiversStage({
  summaries,
  lens,
  focusedCarrierId,
  onSelectCarrier,
  onChangeCap,
  canAdjustCap,
  totalCost,
  baselineCost,
  dayLabel,
}: FrozenRiversStageProps) {
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const isDark = colors.dark;

  const bgTop = isDark ? '#0c1622' : '#eef5fb';
  const bgMid = isDark ? '#112030' : '#e2eef8';
  const bankLight = isDark ? '#182b3e' : '#f8fbfe';
  const bankMid = isDark ? '#142435' : '#e8f1f8';
  const bankStroke = isDark ? '#27425c' : '#cbdce9';
  const textMain = isDark ? '#f1f5f9' : '#0f172a';
  const textMuted = isDark ? '#94a3b8' : '#475569';
  const copper = isDark ? '#f59e0b' : '#b45309';
  const lanternGlow = '#f59e0b';

  const maxCount = useMemo(
    () => Math.max(1, ...summaries.map((s) => s.allocatedCount)),
    [summaries],
  );

  // Horizontal layout: Warehouse headwaters on left (x=88, y=280), splitting into 4 rivers flowing right to x=860
  const branchYs = [125, 230, 335, 440];
  const palettes = isDark ? RIVER_PALETTES.dark : RIVER_PALETTES.light;
  const costDelta = Math.round((totalCost - baselineCost) * 100) / 100;

  return (
    <div
      className="relative h-full w-[calc(100%-var(--side-w,0px))] select-none overflow-hidden"
      style={{ background: `linear-gradient(180deg, ${bgTop} 0%, ${bgMid} 100%)` }}
      data-testid="frozen-rivers-stage"
    >
      <svg
        viewBox="0 0 960 560"
        className="h-full w-full"
        role="img"
        aria-label={`Frozen rivers carrier allocation map for ${dayLabel}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <filter id="paperShadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="4" stdDeviation="5" floodColor={isDark ? '#020617' : '#64748b'} floodOpacity={isDark ? '0.55' : '0.18'} />
          </filter>
          <filter id="lanternHalo" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <pattern id="iceHatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <line x1="0" y1="0" x2="0" y2="10" stroke={isDark ? '#e0f2fe' : '#0284c7'} strokeOpacity="0.28" strokeWidth="1.5" />
          </pattern>
        </defs>

        {/* Paper-cut winter terrain contour layers */}
        <path
          d="M0,0 L960,0 L960,92 Q740,68 520,88 T0,74 Z"
          fill={bankLight}
          stroke={bankStroke}
          strokeWidth="1"
          filter="url(#paperShadow)"
        />
        <path
          d="M0,488 Q260,468 540,492 T960,476 L960,560 L0,560 Z"
          fill={bankLight}
          stroke={bankStroke}
          strokeWidth="1"
          filter="url(#paperShadow)"
        />
        <path
          d="M170,170 Q420,164 680,176 Q820,180 940,174 L940,188 Q680,192 420,184 Q280,180 170,186 Z"
          fill={bankMid}
          opacity="0.7"
        />
        <path
          d="M170,276 Q420,270 680,282 Q820,286 940,280 L940,294 Q680,298 420,290 Q280,286 170,292 Z"
          fill={bankMid}
          opacity="0.7"
        />
        <path
          d="M170,382 Q420,376 680,388 Q820,392 940,386 L940,400 Q680,404 420,396 Q280,392 170,398 Z"
          fill={bankMid}
          opacity="0.7"
        />

        {/* Warehouse Headwaters Basin */}
        <g filter="url(#paperShadow)">
          <rect
            x="28"
            y="222"
            width="112"
            height="116"
            rx="16"
            fill={bankLight}
            stroke={bankStroke}
            strokeWidth="1.5"
          />
          <rect x="44" y="238" width="80" height="44" rx="8" fill={isDark ? '#1e3a5f' : '#dbeafe'} />
          <text x="84" y="258" textAnchor="middle" fill={textMain} fontSize="11" fontWeight="700" letterSpacing="0.06em">
            HEADWATERS
          </text>
          <text x="84" y="274" textAnchor="middle" fill={textMuted} fontSize="10" fontFamily="monospace">
            {summaries.reduce((a, s) => a + s.allocatedCount, 0)} pkgs
          </text>
          <text x="84" y="302" textAnchor="middle" fill={textMain} fontSize="13" fontWeight="700" fontFamily="monospace">
            ${totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </text>
          {costDelta !== 0 && (
            <text
              x="84"
              y="320"
              textAnchor="middle"
              fill={costDelta < 0 ? (isDark ? '#38bdf8' : '#0369a1') : copper}
              fontSize="10"
              fontWeight="600"
              fontFamily="monospace"
            >
              {costDelta < 0 ? `-$${Math.abs(costDelta).toFixed(2)}` : `+$${costDelta.toFixed(2)}`}
            </text>
          )}
        </g>

        {/* Carrier Rivers */}
        {summaries.map((s, idx) => {
          const y = branchYs[idx % branchYs.length];
          const pal = palettes[idx % palettes.length];
          const isFocused = focusedCarrierId === s.carrierId;
          const isDimmed = focusedCarrierId !== null && !isFocused;

          // River width strictly proportional to allocatedCount (14px..50px)
          const riverWidth = s.allocatedCount === 0 ? 8 : Math.round(14 + (s.allocatedCount / maxCount) * 36);
          const utilClamped = Math.min(1, Math.max(0, s.utilisation));
          const isFrozenSolid = utilClamped >= 0.995 && s.hardCap > 0;
          const iceThickness = Math.round(utilClamped * (riverWidth * 0.42));

          // Main river cubic Bezier path from headwaters (140, 280) to right estuary (820, y)
          const riverPath = `M 140 280 C 230 280, 240 ${y}, 340 ${y} L 820 ${y}`;
          const overflowPath = `M 540 ${y + riverWidth / 2 + 2} C 590 ${y + riverWidth / 2 + 22}, 690 ${y + riverWidth / 2 + 24}, 820 ${y + riverWidth / 2 + 16}`;

          // Lens metric label
          const topZone = Object.entries(s.zoneCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
          const lensLabel =
            lens === 'cost'
              ? `$${s.avgCost.toFixed(2)}/pkg`
              : lens === 'utilisation'
                ? `${Math.round(s.utilisation * 100)}% cap`
                : lens === 'late-risk'
                  ? `${s.atRiskCount} at risk`
                  : lens === 'share'
                    ? `${Math.round(s.share * 100)}% share`
                    : `Top Z${topZone}`;

          return (
            <g
              key={s.carrierId}
              opacity={isDimmed ? 0.38 : 1}
              className="cursor-pointer transition-opacity duration-200"
              onClick={() => onSelectCarrier(s.carrierId)}
              data-testid={`river-${s.carrierCode}`}
              data-allocated={s.allocatedCount}
              data-river-width={riverWidth}
              data-utilisation={Math.round(s.utilisation * 100)}
            >
              {/* Outer snow bank cut */}
              <path
                d={riverPath}
                fill="none"
                stroke={bankStroke}
                strokeWidth={riverWidth + 10}
                strokeLinecap="round"
                opacity={isFocused ? 0.95 : 0.55}
              />

              {/* Main water channel */}
              <path
                d={riverPath}
                fill="none"
                stroke={pal.water}
                strokeWidth={riverWidth}
                strokeLinecap="round"
                opacity={isDark ? 0.85 : 0.88}
              />

              {/* Deep centre current */}
              <path
                d={riverPath}
                fill="none"
                stroke={pal.deep}
                strokeWidth={Math.max(4, riverWidth * 0.42)}
                strokeLinecap="round"
                strokeDasharray={reducedMotion ? undefined : '16 14'}
                opacity="0.55"
              />

              {/* Bank ice shelves proportional to utilisation */}
              {iceThickness > 1 && (
                <>
                  <path
                    d={`M 340 ${y - riverWidth / 2} L 820 ${y - riverWidth / 2}`}
                    stroke={pal.ice}
                    strokeWidth={iceThickness}
                    strokeLinecap="round"
                    opacity={isDark ? 0.65 : 0.9}
                  />
                  <path
                    d={`M 340 ${y + riverWidth / 2} L 820 ${y + riverWidth / 2}`}
                    stroke={pal.ice}
                    strokeWidth={iceThickness}
                    strokeLinecap="round"
                    opacity={isDark ? 0.65 : 0.9}
                  />
                </>
              )}

              {/* Frozen solid crystalline lock at 100% utilisation */}
              {isFrozenSolid && (
                <g data-testid={`frozen-lock-${s.carrierCode}`}>
                  <rect
                    x="510"
                    y={y - riverWidth / 2 - 2}
                    width="300"
                    height={riverWidth + 4}
                    rx="6"
                    fill="url(#iceHatch)"
                    stroke={pal.iceEdge}
                    strokeWidth="1.5"
                  />
                  <text
                    x="660"
                    y={y + 4}
                    textAnchor="middle"
                    fill={isDark ? '#e0f2fe' : '#0c4a6e'}
                    fontSize="10"
                    fontWeight="700"
                    letterSpacing="0.08em"
                  >
                    FROZEN AT CAP
                  </text>
                </g>
              )}

              {/* Copper overflow side channel when above softCap or frozen at cap */}
              {(s.overflowCount > 0 || isFrozenSolid) && (
                <g data-testid={`overflow-${s.carrierCode}`}>
                  <path
                    d={overflowPath}
                    fill="none"
                    stroke={copper}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray="6 4"
                  />
                  <rect
                    x="620"
                    y={y + riverWidth / 2 + 10}
                    width="126"
                    height="20"
                    rx="10"
                    fill={isDark ? '#451a03' : '#fef3c7'}
                    stroke={copper}
                    strokeWidth="1"
                  />
                  <text
                    x="683"
                    y={y + riverWidth / 2 + 23}
                    textAnchor="middle"
                    fill={isDark ? '#fcd34d' : '#92400e'}
                    fontSize="10"
                    fontWeight="600"
                    fontFamily="monospace"
                  >
                    {s.overflowCount} over +${s.overflowSurcharge.toFixed(2)}
                  </text>
                </g>
              )}

              {/* Drifting amber lanterns for at-risk / exception parcels */}
              {Array.from({ length: Math.min(5, s.atRiskCount) }).map((_, li) => {
                const lx = 390 + li * 48;
                const ly = y + (li % 2 === 0 ? -5 : 5);
                return (
                  <g key={li} filter="url(#lanternHalo)">
                    <circle cx={lx} cy={ly} r="5.5" fill={lanternGlow} opacity="0.92" />
                    <circle cx={lx} cy={ly} r="2.2" fill="#fffbeb" />
                  </g>
                );
              })}

              {/* Carrier label plate on right estuary */}
              <g filter="url(#paperShadow)">
                <rect
                  x="828"
                  y={y - 26}
                  width="116"
                  height="52"
                  rx="10"
                  fill={bankLight}
                  stroke={isFocused ? pal.water : bankStroke}
                  strokeWidth={isFocused ? 2 : 1}
                />
                <text x="840" y={y - 9} fill={textMain} fontSize="12" fontWeight="700">
                  {s.carrierCode}
                </text>
                <text x="932" y={y - 9} textAnchor="end" fill={textMuted} fontSize="11" fontFamily="monospace">
                  {s.allocatedCount}/{s.hardCap}
                </text>
                <text x="840" y={y + 10} fill={pal.water} fontSize="11" fontWeight="600" fontFamily="monospace">
                  {lensLabel}
                </text>
              </g>
            </g>
          );
        })}
      </svg>

      {/* Interactive What-If Capacity Handles (centred above LensBar, clear of Legend) */}
      {canAdjustCap && (
        <div
          className="absolute bottom-16 left-1/2 z-10 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-line bg-surface/90 px-2.5 py-1.5 shadow-sm backdrop-blur-md"
          data-testid="whatif-dock"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            What-if caps
          </span>
          {summaries.map((s) => (
            <label
              key={s.carrierId}
              className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-bg/70 px-2 py-1 text-xs"
            >
              <span className="font-semibold text-fg">{s.carrierCode}</span>
              <input
                type="range"
                min={Math.max(20, s.hardCap - 40)}
                max={s.hardCap + 80}
                step={5}
                value={s.hardCap}
                aria-label={`${s.carrierCode} hard cap`}
                data-testid={`cap-slider-${s.carrierCode}`}
                onChange={(e) => onChangeCap(s.carrierId, Number(e.target.value))}
                className="h-1.5 w-16 accent-accent-9"
              />
              <span className="w-7 text-right font-mono text-[11px] text-muted">{s.hardCap}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
