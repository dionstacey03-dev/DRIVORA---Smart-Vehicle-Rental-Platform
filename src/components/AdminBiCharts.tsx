import { formatLkr } from '../lib/format.ts';
import type { BusinessAnalyticsReport } from '../server/types.ts';

export function AdminBiCharts({ report }: { report: BusinessAnalyticsReport }) {
  const series = report.monthlySeries.slice(-6);
  const maxVal = Math.max(
    1,
    ...series.flatMap((m) => [m.revenueLkr, m.expensesLkr])
  );

  const topVehicles = report.vehiclePerformance.slice(0, 5);
  const maxVehRev = Math.max(1, ...topVehicles.map((v) => v.revenueLkr));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Monthly Revenue vs Expense SVG Bar Chart */}
      <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
              Monthly Revenue vs. Maintenance Expense
            </h3>
            <p className="text-xs text-[#525860] dark:text-[#A3AAB2]">
              Calculated directly from confirmed rental &amp; workshop records
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#525860] dark:text-[#A3AAB2]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#0F5E4D] dark:bg-[#34C69F]" /> Revenue
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#D97706]" /> Expense
            </span>
          </div>
        </div>

        {series.length === 0 ? (
          <p className="py-12 text-center text-xs text-[#525860] dark:text-[#A3AAB2]">
            No monthly revenue series matched your active filters.
          </p>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 460 190" className="w-full h-48" role="img" aria-label="Monthly Revenue vs Maintenance Expenses">
              {[0, 0.5, 1].map((ratio, idx) => {
                const y = 150 - ratio * 120;
                return (
                  <g key={idx}>
                    <line
                      x1="40"
                      y1={y}
                      x2="450"
                      y2={y}
                      stroke="currentColor"
                      className="text-[#E5E5E0] dark:text-[#262C33]"
                      strokeDasharray={ratio === 0 ? undefined : '3 3'}
                    />
                  </g>
                );
              })}

              {series.map((item, idx) => {
                const groupWidth = 400 / Math.max(1, series.length);
                const xBase = 50 + idx * groupWidth;
                const revH = Math.round((item.revenueLkr / maxVal) * 120);
                const expH = Math.round((item.expensesLkr / maxVal) * 120);
                return (
                  <g key={item.month}>
                    <rect
                      x={xBase}
                      y={150 - revH}
                      width={Math.min(24, groupWidth * 0.34)}
                      height={Math.max(2, revH)}
                      rx={3}
                      className="fill-[#0F5E4D] dark:fill-[#34C69F]"
                    />
                    <rect
                      x={xBase + Math.min(28, groupWidth * 0.38)}
                      y={150 - expH}
                      width={Math.min(24, groupWidth * 0.34)}
                      height={Math.max(2, expH)}
                      rx={3}
                      className="fill-[#D97706]"
                    />
                    <text
                      x={xBase + Math.min(26, groupWidth * 0.35)}
                      y={170}
                      textAnchor="middle"
                      fontSize="10"
                      className="fill-[#525860] dark:fill-[#A3AAB2]"
                    >
                      {item.month}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* Top Vehicles Horizontal Revenue Bars */}
      <div className="rounded-xl border border-[#E5E5E0] bg-white p-5 dark:border-[#262C33] dark:bg-[#15191C]">
        <h3 className="font-display text-sm font-bold text-[#111315] dark:text-[#F3F4F2]">
          Vehicle Revenue Contribution
        </h3>
        <p className="text-xs text-[#525860] dark:text-[#A3AAB2] mb-4">
          Gross non-cancelled LKR revenue per vehicle
        </p>

        {topVehicles.length === 0 ? (
          <p className="py-10 text-center text-xs text-[#525860] dark:text-[#A3AAB2]">
            No vehicle performance records available.
          </p>
        ) : (
          <div className="space-y-3">
            {topVehicles.map((v) => {
              const pct = Math.max(4, Math.round((v.revenueLkr / maxVehRev) * 100));
              return (
                <div key={v.vehicleId} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#111315] dark:text-[#F3F4F2] truncate">
                      {v.name} <span className="font-mono text-[#525860] dark:text-[#A3AAB2]">({v.plateNumber})</span>
                    </span>
                    <span className="font-mono font-semibold text-[#111315] dark:text-[#F3F4F2] tabular-nums whitespace-nowrap">
                      {formatLkr(v.revenueLkr)} ({v.bookingsCount})
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EFEFEA] dark:bg-[#1B2025] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0F5E4D] dark:bg-[#34C69F]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
