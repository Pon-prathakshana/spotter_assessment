import React, { useMemo } from 'react';
import { Activity, ShieldCheck } from 'lucide-react';
import type { Checkpoint, RouteOption } from '../types/routing';
import { RISK_META } from '../utils/risk';

interface CorridorProfileChartProps {
  route: RouteOption;
  forecastHour: number;
  onSelectCheckpoint: (cp: Checkpoint) => void;
}

export const CorridorProfileChart: React.FC<CorridorProfileChartProps> = ({
  route,
  forecastHour,
  onSelectCheckpoint,
}) => {
  const cps = route.checkpoints;

  const safePullover = useMemo(() => {
    const firstDangerIdx = cps.findIndex((c) => c.risk_score >= 3); // Severe or No Travel
    if (firstDangerIdx <= 0) return null;
    for (let i = firstDangerIdx - 1; i >= 0; i--) {
      if (cps[i].risk_score <= 1) {
        return { safeCp: cps[i], dangerCp: cps[firstDangerIdx] };
      }
    }
    return null;
  }, [cps]);

  const truckMileRatio = useMemo(() => {
    if (cps.length === 0) return 0;
    const totalHours = Math.max(0.1, cps[cps.length - 1].eta_hours_from_departure);
    return Math.max(0, Math.min(1, forecastHour / totalHours));
  }, [cps, forecastHour]);

  if (cps.length < 2) return null;

  const width = 380;
  const height = 74;
  const totalMiles = Math.max(1, route.distance_miles);
  const maxWind = Math.max(55, ...cps.map((c) => c.wind_mph));

  const windPoints = cps
    .map((cp) => {
      const x = (cp.mile_marker / totalMiles) * width;
      const y = height - 8 - (cp.wind_mph / maxWind) * (height - 16);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPoints = `0,${height} ${windPoints} ${width},${height}`;

  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-900/65 p-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[10px]">
        <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-slate-400">
          <Activity className="h-3 w-3 text-cyan-400" />
          Corridor Wind &amp; Risk X-Ray
        </span>
        <span className="font-mono text-slate-400">
          0 → {Math.round(totalMiles)} mi
        </span>
      </div>

      {/* Interactive SVG Route Profile */}
      <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-slate-950/80">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-[74px] w-full block">
          {/* Checkpoint vertical risk strips */}
          {cps.map((cp, idx) => {
            const x = (cp.mile_marker / totalMiles) * width;
            const nextX =
              idx < cps.length - 1
                ? (cps[idx + 1].mile_marker / totalMiles) * width
                : width;
            const w = Math.max(2, nextX - x);
            return (
              <rect
                key={cp.index}
                x={x}
                y={0}
                width={w}
                height={height}
                fill={RISK_META[cp.risk_level].color}
                fillOpacity={0.13 + cp.risk_score * 0.08}
                className="cursor-pointer transition-opacity hover:fill-opacity-45"
                onClick={() => onSelectCheckpoint(cp)}
              >
                <title>{`Mile ${cp.mile_marker}: ${cp.wind_mph} mph, ${RISK_META[cp.risk_level].label}`}</title>
              </rect>
            );
          })}

          {/* 35 mph & 45 mph threshold lines */}
          <line
            x1={0}
            x2={width}
            y1={height - 8 - (35 / maxWind) * (height - 16)}
            y2={height - 8 - (35 / maxWind) * (height - 16)}
            stroke="#f97316"
            strokeOpacity={0.35}
            strokeDasharray="3 3"
          />
          <line
            x1={0}
            x2={width}
            y1={height - 8 - (45 / maxWind) * (height - 16)}
            y2={height - 8 - (45 / maxWind) * (height - 16)}
            stroke="#ef4444"
            strokeOpacity={0.4}
            strokeDasharray="3 3"
          />

          {/* Wind speed area & polyline */}
          <polygon points={areaPoints} fill="#38bdf8" fillOpacity={0.18} />
          <polyline
            points={windPoints}
            fill="none"
            stroke="#38bdf8"
            strokeWidth={1.8}
            strokeLinejoin="round"
          />

          {/* Live Truck Mile Cursor */}
          <line
            x1={truckMileRatio * width}
            x2={truckMileRatio * width}
            y1={0}
            y2={height}
            stroke="#22d3ee"
            strokeWidth={2}
          />
          <circle
            cx={truckMileRatio * width}
            cy={8}
            r={3.5}
            fill="#22d3ee"
            stroke="#020617"
            strokeWidth={1.2}
          />
        </svg>
      </div>

      {/* Safe Pullover Staging Recommendation (shows automatically if Severe/No Travel ahead) */}
      {safePullover && (
        <button
          type="button"
          onClick={() => onSelectCheckpoint(safePullover.safeCp)}
          className="mt-2 flex w-full items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-left text-[11px] text-emerald-200 transition hover:bg-emerald-500/20"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>
              <strong>Safe Pullover:</strong> Stage @ Mile {safePullover.safeCp.mile_marker.toFixed(0)}{' '}
              before {RISK_META[safePullover.dangerCp.risk_level].label} zone (Mile{' '}
              {safePullover.dangerCp.mile_marker.toFixed(0)})
            </span>
          </span>
          <span className="shrink-0 font-mono text-[10px] text-emerald-300 underline">Fly</span>
        </button>
      )}
    </div>
  );
};
