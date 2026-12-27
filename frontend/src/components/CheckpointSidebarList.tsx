import React, { useMemo, useState } from 'react';
import { CloudRain, Download, MapPin, Snowflake, Wind } from 'lucide-react';
import type { Checkpoint } from '../types/routing';
import { formatShortDateTime, RISK_META, wmoWeatherLabel } from '../utils/risk';

interface CheckpointSidebarListProps {
  routeName: string;
  checkpoints: Checkpoint[];
  selectedCheckpointIndex: number | null;
  onSelectCheckpoint: (cp: Checkpoint) => void;
}

type FilterMode = 'all' | 'alerts' | 'severe';

export const CheckpointSidebarList: React.FC<CheckpointSidebarListProps> = ({
  routeName,
  checkpoints,
  selectedCheckpointIndex,
  onSelectCheckpoint,
}) => {
  const [filter, setFilter] = useState<FilterMode>('all');

  const filtered = useMemo(() => {
    if (filter === 'alerts') return checkpoints.filter((c) => c.risk_score >= 1);
    if (filter === 'severe') return checkpoints.filter((c) => c.risk_score >= 3);
    return checkpoints;
  }, [checkpoints, filter]);

  const alertCount = useMemo(
    () => checkpoints.filter((c) => c.risk_score >= 1).length,
    [checkpoints],
  );
  const severeCount = useMemo(
    () => checkpoints.filter((c) => c.risk_score >= 3).length,
    [checkpoints],
  );

  const handleExportCsv = () => {
    const header = [
      'Index',
      'Mile',
      'ETA_ISO',
      'HoursFromDeparture',
      'Wind_MPH',
      'Rain_InHr',
      'Snow_InHr',
      'Temp_F',
      'RiskLevel',
      'Drivers',
    ];
    const rows = checkpoints.map((cp) => [
      cp.index,
      cp.mile_marker,
      cp.eta_iso,
      cp.eta_hours_from_departure,
      cp.wind_mph,
      cp.rain_in_hr,
      cp.snow_in_hr,
      cp.temperature_f,
      cp.risk_level,
      `"${cp.risk_drivers.join('; ').replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${routeName.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}_checkpoints.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-2">
      {/* Filter & CSV Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`rounded px-2 py-0.5 font-semibold transition ${
              filter === 'all' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All ({checkpoints.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('alerts')}
            className={`rounded px-2 py-0.5 font-semibold transition ${
              filter === 'alerts'
                ? 'bg-amber-500/25 text-amber-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Alerts ({alertCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('severe')}
            className={`rounded px-2 py-0.5 font-semibold transition ${
              filter === 'severe'
                ? 'bg-red-500/25 text-red-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Severe+ ({severeCount})
          </button>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          title="Download checkpoint weather log as CSV"
          className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-900 px-2 py-1 text-[10px] font-medium text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-200"
        >
          <Download className="h-3 w-3" />
          CSV
        </button>
      </div>

      {/* Checkpoint Cards inside Left Sidebar */}
      <div className="max-h-[340px] space-y-1.5 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-center text-xs text-slate-400">
            No checkpoints match this risk filter on {routeName}.
          </div>
        ) : (
          filtered.map((cp) => {
            const meta = RISK_META[cp.risk_level];
            const isSelected = cp.index === selectedCheckpointIndex;

            return (
              <button
                key={cp.index}
                type="button"
                onClick={() => onSelectCheckpoint(cp)}
                className={`w-full rounded-lg border p-2.5 text-left transition ${
                  isSelected
                    ? 'border-cyan-400 bg-cyan-500/15 ring-1 ring-cyan-400/30'
                    : 'border-slate-800/90 bg-slate-900/75 hover:border-slate-700 hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-cyan-400" />
                    <span className="font-mono text-xs font-bold text-slate-100">
                      Mile {cp.mile_marker.toFixed(1)}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      · {formatShortDateTime(cp.eta_iso)} (+{cp.eta_hours_from_departure}h)
                    </span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                    {meta.label}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-300">
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Wind className="h-3 w-3 text-sky-400" />
                    {cp.wind_mph.toFixed(1)} mph
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <CloudRain className="h-3 w-3 text-blue-400" />
                    {cp.rain_in_hr.toFixed(2)} in/h
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Snowflake className="h-3 w-3 text-indigo-300" />
                    {cp.snow_in_hr.toFixed(2)} in/h
                  </span>
                  <span className="text-slate-400">
                    {wmoWeatherLabel(cp.weather_code)} · {Math.round(cp.temperature_f)}°F
                  </span>
                </div>

                <div className="mt-1 truncate text-[10px] text-slate-400">
                  {cp.risk_drivers.join('; ')}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
