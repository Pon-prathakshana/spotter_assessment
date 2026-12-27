import React from 'react';
import { Eye, EyeOff, Pause, Play, RotateCcw } from 'lucide-react';
import type { HeatmapMetric } from '../types/routing';
import { formatShortDateTime, HEATMAP_META } from '../utils/risk';

interface ForecastSliderProps {
  baseTimeIso: string;
  forecastHour: number;
  onChangeHour: (hour: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  playbackSpeed: 1 | 2 | 4;
  onChangeSpeed: (speed: 1 | 2 | 4) => void;
  metric: HeatmapMetric;
  onChangeMetric: (metric: HeatmapMetric) => void;
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
}

const METRICS: HeatmapMetric[] = ['risk', 'wind', 'rain', 'snow'];

export const ForecastSlider: React.FC<ForecastSliderProps> = ({
  baseTimeIso,
  forecastHour,
  onChangeHour,
  isPlaying,
  onTogglePlay,
  playbackSpeed,
  onChangeSpeed,
  metric,
  onChangeMetric,
  showHeatmap,
  onToggleHeatmap,
}) => {
  const baseDate = new Date(baseTimeIso);
  const currentForecastDate = new Date(baseDate.getTime() + forecastHour * 3600 * 1000);
  const meta = HEATMAP_META[metric];

  return (
    <div className="rounded-xl border border-slate-700/80 bg-slate-950/92 px-3.5 py-2.5 shadow-2xl backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Playback + Speed + Time Readout */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            title={isPlaying ? 'Pause route & weather simulation' : 'Animate truck & 0–48h weather'}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500 text-slate-950 transition hover:bg-cyan-400"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => onChangeHour(0)}
            title="Reset to departure hour (+0h)"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-slate-600 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <div className="flex rounded-md border border-slate-800 bg-slate-900 p-0.5">
            {([1, 2, 4] as const).map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => onChangeSpeed(spd)}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                  playbackSpeed === spd
                    ? 'bg-cyan-500/25 text-cyan-300'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[11px] text-cyan-300">
                +{forecastHour.toFixed(1).replace(/\.0$/, '')}h
              </span>
              <span>{formatShortDateTime(currentForecastDate.toISOString())}</span>
            </div>
            <div className="text-[10px] text-slate-400">
              0–48h corridor forecast &amp; live highway truck simulation
            </div>
          </div>
        </div>

        {/* Right: Metric Pills + Toggle */}
        <div className="flex items-center gap-1.5">
          <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5">
            {METRICS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeMetric(m)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  metric === m
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {HEATMAP_META[m].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleHeatmap}
            title={showHeatmap ? 'Hide weather heatmap' : 'Show weather heatmap'}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
              showHeatmap
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            {showHeatmap ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            Heatmap
          </button>
        </div>
      </div>

      {/* Smooth 0-48h Range Slider (0.25h = 15 min precision) */}
      <div className="mt-2">
        <input
          type="range"
          min={0}
          max={48}
          step={0.25}
          value={forecastHour}
          onChange={(e) => onChangeHour(Number(e.target.value))}
          aria-label="0 to 48 hour forecast slider"
          className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-cyan-400"
        />
        <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-slate-500">
          <span>+0h</span>
          <span>+12h</span>
          <span>+24h</span>
          <span>+36h</span>
          <span>+48h</span>
        </div>
      </div>

      {/* Dynamic Color Scale Legend */}
      {showHeatmap && (
        <div className="mt-1.5 flex items-center justify-between gap-3 border-t border-slate-800/80 pt-1.5 text-[10px] text-slate-400">
          <span className="font-medium text-slate-300">
            {meta.label} ({meta.unit})
          </span>
          <div className="flex flex-1 items-center gap-2 max-w-xs">
            <div
              className="h-2 flex-1 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, rgba(16,185,129,0.7) 0%, #f59e0b 35%, #f97316 60%, #ef4444 82%, #d946ef 100%)',
              }}
            />
          </div>
          <div className="hidden sm:flex items-center gap-2 font-mono text-[10px] text-slate-400">
            {meta.legendStops.map((s) => (
              <span key={s}>{s}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
