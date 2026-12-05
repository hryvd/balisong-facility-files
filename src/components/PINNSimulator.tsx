import { useState } from 'react';
import { CheckCircle2, SlidersHorizontal } from 'lucide-react';
import type { DefectCategory, PINNOption, PINNSimulation, Severity } from '../types/balisong';
import { runPINNSimulation } from '../engine/localAI';

interface PINNSimulatorProps {
  pinn: PINNSimulation;
  category: DefectCategory;
  severity: Severity;
  areaCm2?: number;
  onSelectOption: (optionId: string) => void;
  onApprove: () => void;
  onUpdateSimulation: (next: PINNSimulation) => void;
}

const MONTHS = ['0m', '4m', '8m', '12m', '18m', '24m'];

function tierColor(tier: PINNOption['tier']): string {
  if (tier === 'Recommended') return '#2563EB';
  if (tier === 'Fast') return '#D97706';
  return '#059669';
}

function tierBadgeClass(tier: PINNOption['tier']): string {
  if (tier === 'Recommended') {
    return 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]';
  }
  if (tier === 'Fast') {
    return 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]';
  }
  return 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]';
}

export default function PINNSimulator({
  pinn,
  category,
  severity,
  areaCm2,
  onSelectOption,
  onApprove,
  onUpdateSimulation,
}: PINNSimulatorProps) {
  const [stress, setStress] = useState(1.0);

  const handleStressChange = (val: number) => {
    setStress(val);
    const recomputed = runPINNSimulation(category, severity, val, areaCm2);
    onUpdateSimulation({
      ...recomputed,
      selectedOptionId: pinn.selectedOptionId,
      approvedByEngineer: pinn.approvedByEngineer,
      approvedAt: pinn.approvedAt,
    });
  };

  // Compute chart coordinates and avoid endpoint label overlaps
  const chartLeft = 36;
  const chartRight = 406;
  const chartTop = 14;
  const chartBottom = 128;
  const chartHeight = chartBottom - chartTop;
  const stepX = (chartRight - chartLeft) / (MONTHS.length - 1);

  const rawEndLabels = pinn.options.map((opt) => {
    const lastVal = opt.curve[opt.curve.length - 1] ?? 0;
    const rawY = chartBottom - (lastVal / 100) * chartHeight;
    return { id: opt.id, val: lastVal, y: rawY, color: tierColor(opt.tier) };
  });

  // Sort by y ascending and nudge apart if within 11px
  const sortedEnds = [...rawEndLabels].sort((a, b) => a.y - b.y);
  for (let i = 1; i < sortedEnds.length; i++) {
    if (sortedEnds[i].y - sortedEnds[i - 1].y < 11) {
      sortedEnds[i].y = Math.min(chartBottom, sortedEnds[i - 1].y + 11);
    }
  }
  const endYById = new Map(sortedEnds.map((e) => [e.id, e.y]));

  return (
    <div className="space-y-4">
      {/* Load Stress Multiplier Control */}
      <div className="surface-inset rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#57534E]" />
          <span className="text-xs font-semibold text-[#141413]">Load Stress Multiplier</span>
          <span className="px-1.5 py-0.5 rounded bg-white border border-[#E5E2DC] font-mono text-[11px] font-semibold text-[#141413] tabular">
            {stress.toFixed(2)}×
          </span>
        </div>

        <div className="flex items-center gap-3">
          <input
            type="range"
            aria-label="Load stress multiplier"
            min={0.75}
            max={1.5}
            step={0.05}
            value={stress}
            onChange={(e) => handleStressChange(Number(e.target.value))}
            className="w-36 range-precision cursor-pointer"
          />
          <span className="text-[11px] font-mono text-[#6E6A63] tabular">
            {pinn.computeMs} ms · Cached
          </span>
        </div>
      </div>

      {/* Projected 24-Month Failure Risk SVG Chart */}
      <div className="border border-[#E5E2DC] rounded-lg bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold text-[#141413]">
            Projected 24-Month Failure Risk (%)
          </span>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#57534E]">
            {pinn.options.map((o) => (
              <span key={o.id} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full inline-block"
                  style={{ backgroundColor: tierColor(o.tier) }}
                />
                {o.tier}
              </span>
            ))}
          </div>
        </div>

        <svg viewBox="0 0 460 154" className="w-full h-36 overflow-visible">
          <defs>
            {pinn.options.map((opt) => {
              const c = tierColor(opt.tier);
              return (
                <linearGradient key={opt.id} id={`pinn-grad-${opt.id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={c} stopOpacity="0.16" />
                  <stop offset="100%" stopColor={c} stopOpacity="0.0" />
                </linearGradient>
              );
            })}
          </defs>

          {/* Gridlines */}
          {[0, 25, 50, 75, 100].map((v) => {
            const y = chartBottom - (v / 100) * chartHeight;
            return (
              <g key={v}>
                <line
                  x1={chartLeft}
                  y1={y}
                  x2={chartRight}
                  y2={y}
                  stroke={v === 0 ? '#DDD8D0' : '#EFECE6'}
                  strokeWidth={1}
                />
                <text
                  x={chartLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="9.5"
                  fill="#6E6A63"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {v}
                </text>
              </g>
            );
          })}

          {/* Area Fill for Selected Curve */}
          {pinn.options
            .filter((opt) => opt.id === pinn.selectedOptionId)
            .map((opt) => {
              const linePts = opt.curve
                .map((val, i) => `${chartLeft + i * stepX},${chartBottom - (val / 100) * chartHeight}`)
                .join(' ');
              const areaPts = `${chartLeft},${chartBottom} ${linePts} ${chartRight},${chartBottom}`;
              return (
                <polygon
                  key={`area-${opt.id}`}
                  points={areaPts}
                  fill={`url(#pinn-grad-${opt.id})`}
                />
              );
            })}

          {/* Curves */}
          {pinn.options.map((opt) => {
            const color = tierColor(opt.tier);
            const isSelected = opt.id === pinn.selectedOptionId;
            const pts = opt.curve
              .map((val, i) => {
                const x = chartLeft + i * stepX;
                const y = chartBottom - (val / 100) * chartHeight;
                return `${x},${y}`;
              })
              .join(' ');
            const lastVal = opt.curve[opt.curve.length - 1] ?? 0;
            const labelY = endYById.get(opt.id) ?? chartBottom;

            return (
              <g key={opt.id}>
                <polyline
                  fill="none"
                  stroke={color}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                  strokeOpacity={isSelected ? 1 : 0.38}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={pts}
                />
                {opt.curve.map((val, i) => {
                  const cx = chartLeft + i * stepX;
                  const cy = chartBottom - (val / 100) * chartHeight;
                  return (
                    <circle
                      key={i}
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 3.2 : 2}
                      fill={isSelected ? '#FFFFFF' : color}
                      fillOpacity={isSelected ? 1 : 0.45}
                      stroke={color}
                      strokeWidth={isSelected ? 2 : 0}
                    />
                  );
                })}
                <text
                  x={chartRight + 8}
                  y={labelY + 3}
                  fontSize="10"
                  fontWeight={isSelected ? '700' : '500'}
                  fill={isSelected ? color : '#6E6A63'}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {lastVal}%
                </text>
              </g>
            );
          })}

          {/* X-Axis Month Labels */}
          {MONTHS.map((m, i) => (
            <text
              key={m}
              x={chartLeft + i * stepX}
              y={chartBottom + 16}
              textAnchor="middle"
              fontSize="9.5"
              fill="#6E6A63"
              fontFamily="IBM Plex Mono, monospace"
            >
              {m}
            </text>
          ))}
        </svg>
      </div>

      {/* Ranked Repair Options */}
      <div className="space-y-2">
        {pinn.options.map((opt) => {
          const active = opt.id === pinn.selectedOptionId;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectOption(opt.id)}
              className={`w-full text-left rounded-lg border p-3.5 transition cursor-pointer ${
                active
                  ? 'border-[#161615] bg-[#FAF9F6] ring-1 ring-[#161615]/10'
                  : 'border-[#E5E2DC] bg-white hover:border-[#C9C3B8]'
              }`}
            >
              <div className="flex items-center justify-between gap-3 mb-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      active ? 'border-[#161615]' : 'border-[#C9C3B8]'
                    }`}
                  >
                    {active && <span className="w-2 h-2 rounded-full bg-[#161615]" />}
                  </span>
                  <span className="font-semibold text-xs sm:text-sm text-[#141413] truncate">
                    {opt.name}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${tierBadgeClass(
                    opt.tier
                  )}`}
                >
                  {opt.tier}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pl-6 text-xs">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63] block">
                    Est. Cost
                  </span>
                  <span className="font-mono font-semibold text-[#141413] tabular">
                    ₱{opt.costPhp.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63] block">
                    Downtime
                  </span>
                  <span className="font-mono font-semibold text-[#141413] tabular">
                    {opt.timeHours}h
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63] block">
                    Safety
                  </span>
                  <span className="font-mono font-semibold text-[#141413] tabular">
                    {opt.safetyScore}%
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63] block">
                    Service Life
                  </span>
                  <span className="font-mono font-semibold text-[#141413] tabular">
                    {opt.durabilityYears}y
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6E6A63] block">
                    Stress Red.
                  </span>
                  <span className="font-mono font-semibold text-[#047857] tabular">
                    -{opt.stressReductionPct}%
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Engineer Sign-Off Gate */}
      <div
        className={`rounded-lg border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
          pinn.approvedByEngineer
            ? 'bg-[#F0FDF4] border-[#BBF7D0]'
            : 'bg-[#FAF9F6] border-[#E5E2DC]'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-medium">
          {pinn.approvedByEngineer ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
              <span className="text-[#166534]">
                Approved by Maintenance Engineer at{' '}
                <span className="font-mono">{pinn.approvedAt ?? 'now'}</span>
              </span>
            </>
          ) : (
            <span className="text-[#57534E]">
              Engineer review required before work order dispatch
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onApprove}
          disabled={pinn.approvedByEngineer}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
            pinn.approvedByEngineer
              ? 'bg-white text-[#15803D] border border-[#BBF7D0] cursor-default'
              : 'btn-primary cursor-pointer'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {pinn.approvedByEngineer ? 'Approved' : 'Approve Repair Plan'}
        </button>
      </div>
    </div>
  );
}
