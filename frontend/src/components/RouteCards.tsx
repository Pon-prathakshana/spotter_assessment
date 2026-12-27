import React from 'react';
import { Award, Clock, Route, ShieldAlert, TriangleAlert } from 'lucide-react';
import type { RiskLevel, RouteOption } from '../types/routing';
import { RISK_META } from '../utils/risk';

interface RouteCardsProps {
  routes: RouteOption[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
}

const RISK_SEGMENT_ORDER: RiskLevel[] = ['LOW', 'MODERATE', 'HIGH', 'SEVERE', 'NO_TRAVEL'];

export const RouteCards: React.FC<RouteCardsProps> = ({
  routes,
  selectedRouteId,
  onSelectRoute,
}) => {
  return (
    <div className="space-y-2.5">
      {routes.map((route) => {
        const isSelected = route.id === selectedRouteId;
        const peakMeta = RISK_META[route.max_risk_level];
        const totalMiles = Math.max(0.1, route.distance_miles);

        return (
          <button
            key={route.id}
            type="button"
            onClick={() => onSelectRoute(route.id)}
            className={`w-full rounded-xl border p-3 text-left transition ${
              isSelected
                ? 'border-cyan-400/80 bg-slate-800/95 shadow-lg shadow-cyan-950/40 ring-1 ring-cyan-400/30'
                : 'border-slate-800 bg-slate-900/70 hover:border-slate-700 hover:bg-slate-800/60'
            }`}
          >
            {/* Header row */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-semibold text-slate-100">
                    {route.name}
                  </span>
                  {route.recommended && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
                      <Award className="h-3 w-3" />
                      Recommended
                      {route.winning_tiebreaker ? ` · ${route.winning_tiebreaker}` : ''}
                    </span>
                  )}
                </div>
              </div>

              <span
                className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${peakMeta.bgClass} ${peakMeta.textClass} ${peakMeta.borderClass}`}
              >
                Peak: {peakMeta.label}
              </span>
            </div>

            {/* Key Stats */}
            <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg bg-slate-950/60 px-2 py-1.5">
                <div className="flex items-center gap-1 text-[10px] text-slate-400">
                  <Clock className="h-3 w-3 text-cyan-400" />
                  Travel Time
                </div>
                <div className="mt-0.5 font-semibold text-slate-100">
                  {route.duration_formatted}
                </div>
              </div>

              <div className="rounded-lg bg-slate-950/60 px-2 py-1.5">
                <div className="flex items-center gap-1 text-[10px] text-slate-400">
                  <Route className="h-3 w-3 text-slate-400" />
                  Distance
                </div>
                <div className="mt-0.5 font-semibold text-slate-100">
                  {route.distance_miles.toLocaleString()} mi
                </div>
              </div>

              <div className="rounded-lg bg-slate-950/60 px-2 py-1.5">
                <div className="flex items-center gap-1 text-[10px] text-slate-400">
                  <ShieldAlert className="h-3 w-3 text-amber-400" />
                  Avg Risk
                </div>
                <div className="mt-0.5 font-semibold text-slate-100">
                  {route.avg_risk_score.toFixed(2)}{' '}
                  <span className="text-[10px] font-normal text-slate-500">/ 4</span>
                </div>
              </div>
            </div>

            {/* Proportional Risk Mileage Bar */}
            <div className="mt-2.5">
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-950">
                {RISK_SEGMENT_ORDER.map((lvl) => {
                  const miles = route.risk_breakdown_miles[lvl] || 0;
                  if (miles <= 0) return null;
                  const pct = (miles / totalMiles) * 100;
                  return (
                    <div
                      key={lvl}
                      style={{
                        width: `${pct}%`,
                        backgroundColor: RISK_META[lvl].color,
                      }}
                      title={`${RISK_META[lvl].label}: ${miles} mi`}
                    />
                  );
                })}
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                {route.no_travel_miles > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-fuchsia-300">
                    <TriangleAlert className="h-3 w-3" />
                    {route.no_travel_miles} mi No Travel
                  </span>
                )}
                <span>
                  Severe:{' '}
                  <strong className={route.severe_miles > 0 ? 'text-red-300' : 'text-slate-200'}>
                    {route.severe_miles} mi
                  </strong>
                </span>
                <span>
                  High:{' '}
                  <strong className={route.high_miles > 0 ? 'text-orange-300' : 'text-slate-200'}>
                    {route.high_miles} mi
                  </strong>
                </span>
                <span>
                  Mod: <strong className="text-slate-300">{route.moderate_miles} mi</strong>
                </span>
              </div>
            </div>

            {/* Recommendation / Rank reason */}
            <p className="mt-2 text-[11px] leading-snug text-slate-300/90">
              {route.recommendation_reason}
            </p>
          </button>
        );
      })}
    </div>
  );
};
