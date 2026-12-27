import React, { useMemo, useState } from 'react';
import { Clock, Sparkles } from 'lucide-react';
import type { CorridorHeatmap, RouteOption } from '../types/routing';
import { RISK_META } from '../utils/risk';
import { evaluateDepartureWindows } from '../utils/riskEngine';

interface DepartureOptimizerProps {
  routes: RouteOption[];
  corridorHeatmap: CorridorHeatmap;
  loadWeightLbs: number;
  emptyHighProfile: boolean;
  onShiftDepartureHours: (offsetHours: number) => void;
}

export const DepartureOptimizer: React.FC<DepartureOptimizerProps> = ({
  routes,
  corridorHeatmap,
  loadWeightLbs,
  emptyHighProfile,
  onShiftDepartureHours,
}) => {
  const [evaluated, setEvaluated] = useState(false);

  const windows = useMemo(
    () => evaluateDepartureWindows(routes, corridorHeatmap, loadWeightLbs, emptyHighProfile),
    [routes, corridorHeatmap, loadWeightLbs, emptyHighProfile],
  );

  const bestWindow = windows.find((w) => w.isBest);
  const delayedIsBetter = bestWindow && bestWindow.offsetHours > 0;

  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-900/65 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          <Clock className="h-3 w-3 text-cyan-400" />
          Best Departure Time Optimizer
        </span>

        <button
          type="button"
          onClick={() => setEvaluated((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
        >
          <Sparkles className="h-3 w-3" />
          {evaluated ? 'Hide Windows' : 'Evaluate +2h / +4h / +6h / +12h'}
        </button>
      </div>

      {evaluated && (
        <div className="mt-2 space-y-2">
          {delayedIsBetter ? (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
              Delaying departure by <strong>+{bestWindow.offsetHours}h</strong> improves safety:{' '}
              <strong>{bestWindow.improvementLabel}</strong> (peak {RISK_META[bestWindow.peakLevel].label}).
            </div>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-[11px] text-slate-300">
              Current departure (<strong>+0h</strong>) is optimal across +2h, +4h, +6h, and +12h windows.
            </div>
          )}

          <div className="grid grid-cols-5 gap-1">
            {windows.map((w) => {
              const meta = RISK_META[w.peakLevel];
              return (
                <button
                  key={w.offsetHours}
                  type="button"
                  onClick={() => onShiftDepartureHours(w.offsetHours)}
                  title={`Shift departure +${w.offsetHours}h (${w.severeMiles} Severe mi, ${w.highMiles} High mi, avg ${w.avgRiskScore.toFixed(2)})`}
                  className={`flex flex-col items-center rounded-lg border px-1 py-1.5 text-center transition hover:brightness-125 ${
                    w.isBest
                      ? 'border-emerald-400/70 bg-emerald-500/15 ring-1 ring-emerald-400/30'
                      : `${meta.bgClass} ${meta.borderClass}`
                  }`}
                >
                  <span className="font-mono text-[10px] font-bold text-slate-100">
                    {w.offsetHours === 0 ? 'Now' : `+${w.offsetHours}h`}
                  </span>
                  <span className={`mt-0.5 text-[9px] font-bold uppercase ${meta.textClass}`}>
                    {meta.label}
                  </span>
                  <span className="mt-0.5 text-[9px] text-slate-400">
                    {w.severeMiles > 0
                      ? `${w.severeMiles}m Sev`
                      : w.highMiles > 0
                        ? `${w.highMiles}m Hi`
                        : `Avg ${w.avgRiskScore.toFixed(1)}`}
                  </span>
                  {w.isBest && (
                    <span className="mt-0.5 rounded bg-emerald-500/30 px-1 text-[8px] font-bold uppercase text-emerald-200">
                      Best
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
