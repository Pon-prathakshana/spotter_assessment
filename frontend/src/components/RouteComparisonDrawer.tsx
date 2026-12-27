import React from 'react';
import { Award, Columns3, X } from 'lucide-react';
import type { RouteOption } from '../types/routing';
import { RISK_META } from '../utils/risk';

interface RouteComparisonDrawerProps {
  open: boolean;
  onClose: () => void;
  routes: RouteOption[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
}

export const RouteComparisonDrawer: React.FC<RouteComparisonDrawerProps> = ({
  open,
  onClose,
  routes,
  selectedRouteId,
  onSelectRoute,
}) => {
  if (!open || routes.length === 0) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-700/90 bg-slate-950/96 px-4 py-3.5 shadow-2xl backdrop-blur-lg">
      <div className="mx-auto max-w-6xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Columns3 className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-slate-100">
              Side-by-Side Route Comparison ({routes.length} Options)
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            Close
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {routes.map((route) => {
            const isSelected = route.id === selectedRouteId;
            const peakMeta = RISK_META[route.max_risk_level];

            return (
              <div
                key={route.id}
                onClick={() => onSelectRoute(route.id)}
                className={`cursor-pointer rounded-xl border p-3 transition ${
                  isSelected
                    ? 'border-cyan-400 bg-slate-900 ring-1 ring-cyan-400/35'
                    : 'border-slate-800 bg-slate-900/65 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-100">{route.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {route.recommended ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                          <Award className="h-3 w-3" />
                          Winner · {route.winning_tiebreaker ?? 'Best Balance'}
                        </span>
                      ) : (
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                          Rank #{route.rank}
                        </span>
                      )}
                    </div>
                  </div>

                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${peakMeta.bgClass} ${peakMeta.textClass} ${peakMeta.borderClass}`}
                  >
                    {peakMeta.label}
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-5 gap-1.5 rounded-lg bg-slate-950/80 p-2 text-center text-[11px]">
                  <div>
                    <div className="text-[9px] uppercase text-slate-500">Dist</div>
                    <div className="font-mono font-semibold text-slate-100">
                      {route.distance_miles}m
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500">ETA</div>
                    <div className="font-mono font-semibold text-slate-100">
                      {route.duration_formatted}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500">Severe</div>
                    <div
                      className={`font-mono font-semibold ${
                        route.severe_miles > 0 ? 'text-red-300' : 'text-slate-200'
                      }`}
                    >
                      {route.severe_miles}m
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500">High</div>
                    <div
                      className={`font-mono font-semibold ${
                        route.high_miles > 0 ? 'text-orange-300' : 'text-slate-200'
                      }`}
                    >
                      {route.high_miles}m
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-slate-500">Avg Risk</div>
                    <div className="font-mono font-semibold text-cyan-300">
                      {route.avg_risk_score.toFixed(2)}
                    </div>
                  </div>
                </div>

                <p className="mt-2 text-[11px] text-slate-300">{route.recommendation_reason}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
