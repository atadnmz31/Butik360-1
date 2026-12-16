import { useState } from 'react';
import { formatTRY } from '../utils/formatters';

interface ChartDatum {
  label: string;
  revenue: number;
  expense: number;
  netProfit: number;
  orders: number;
}

interface SalesProfitChartProps {
  data: ChartDatum[];
}

export function SalesProfitChart({ data }: SalesProfitChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const maxVal = Math.max(
    1000,
    ...data.flatMap((d) => [d.revenue, d.expense, Math.max(0, d.netProfit)])
  );

  // Nice round y-axis ceiling
  const step = Math.pow(10, Math.floor(Math.log10(maxVal))) / 2 || 500;
  const yMax = Math.ceil(maxVal / step) * step;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(yMax * r));

  const chartWidth = 720;
  const chartHeight = 250;
  const padLeft = 64;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 34;
  const innerW = chartWidth - padLeft - padRight;
  const innerH = chartHeight - padTop - padBottom;

  const groupWidth = data.length > 0 ? innerW / data.length : innerW;
  const barWidth = Math.min(20, Math.max(8, groupWidth * 0.28));
  const barGap = 4;

  const yPos = (val: number) => {
    const clamped = Math.max(0, val);
    return padTop + innerH - (clamped / yMax) * innerH;
  };

  const activeDatum = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-5 text-xs text-slate-600">
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-900 inline-block" />
            <span>Satış Cirosu</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" />
            <span>Net Kazanç</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" />
            <span>Toplam Gider</span>
          </span>
        </div>

        {activeDatum ? (
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-700">
            <span className="font-sans font-medium text-slate-900">{activeDatum.label}</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>Ciro: {formatTRY(activeDatum.revenue)}</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-teal-700 font-medium">
              Net: {formatTRY(activeDatum.netProfit)}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>{activeDatum.orders} sipariş</span>
          </div>
        ) : (
          <div className="text-xs text-slate-400">
            Detay görmek için sütunların üzerine gelin
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto overscroll-x-contain">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full min-w-[520px] h-auto select-none"
          role="img"
          aria-label="Satış, gider ve net kazanç grafiği"
        >
          {/* Horizontal grid lines */}
          {yTicks.map((tick) => {
            const y = yPos(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[11px]"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {tick === 0 ? '0 ₺' : `${Math.round(tick / 1000)}k ₺`}
                </text>
              </g>
            );
          })}

          {/* Bar groups */}
          {data.map((d, idx) => {
            const centerX = padLeft + groupWidth * idx + groupWidth / 2;
            const totalBarsW = barWidth * 3 + barGap * 2;
            const startX = centerX - totalBarsW / 2;

            const revY = yPos(d.revenue);
            const revH = Math.max(2, padTop + innerH - revY);

            const profitVal = Math.max(0, d.netProfit);
            const profY = yPos(profitVal);
            const profH = Math.max(d.netProfit > 0 ? 2 : 0, padTop + innerH - profY);

            const expY = yPos(d.expense);
            const expH = Math.max(d.expense > 0 ? 2 : 0, padTop + innerH - expY);

            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={d.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                {/* Hover column highlight */}
                <rect
                  x={padLeft + groupWidth * idx + 2}
                  y={padTop}
                  width={Math.max(4, groupWidth - 4)}
                  height={innerH}
                  rx="4"
                  fill={isHovered ? '#F1F5F9' : 'transparent'}
                />

                {/* Revenue bar */}
                <rect
                  x={startX}
                  y={d.revenue > 0 ? revY : padTop + innerH - 1}
                  width={barWidth}
                  height={d.revenue > 0 ? revH : 1}
                  rx="3"
                  fill={isHovered ? '#020617' : '#0F172A'}
                />

                {/* Net profit bar */}
                <rect
                  x={startX + barWidth + barGap}
                  y={profitVal > 0 ? profY : padTop + innerH - 1}
                  width={barWidth}
                  height={profitVal > 0 ? profH : 1}
                  rx="3"
                  fill={isHovered ? '#0D9488' : '#0F766E'}
                />

                {/* Expense bar */}
                <rect
                  x={startX + (barWidth + barGap) * 2}
                  y={d.expense > 0 ? expY : padTop + innerH - 1}
                  width={barWidth}
                  height={d.expense > 0 ? expH : 1}
                  rx="3"
                  fill={isHovered ? '#94A3B8' : '#CBD5E1'}
                />

                {/* X-axis label */}
                <text
                  x={centerX}
                  y={chartHeight - 10}
                  textAnchor="middle"
                  className={`text-[11px] ${
                    isHovered ? 'fill-slate-900 font-semibold' : 'fill-slate-500'
                  }`}
                >
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
