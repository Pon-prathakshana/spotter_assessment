import React from 'react';
import { Coffee, Gauge, Wind } from 'lucide-react';

interface WhatIfControlsProps {
  loadWeightLbs: number;
  onChangeLoadWeight: (weight: number) => void;
  emptyHighProfile: boolean;
  onToggleEmptyHighProfile: (next: boolean) => void;
  includeHosBreaks: boolean;
  onToggleHosBreaks: (next: boolean) => void;
}

export const WhatIfControls: React.FC<WhatIfControlsProps> = ({
  loadWeightLbs,
  onChangeLoadWeight,
  emptyHighProfile,
  onToggleEmptyHighProfile,
  includeHosBreaks,
  onToggleHosBreaks,
}) => {
  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-900/65 p-3 space-y-2.5">
      {/* Interactive What-If Load Weight Slider (0-API-call client recalculation) */}
      <div>
        <div className="mb-1 flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-amber-300">
            <Gauge className="h-3.5 w-3.5" />
            What-If Load Weight
          </span>
          <span className="font-mono font-bold text-slate-100">
            {loadWeightLbs.toLocaleString()} lb
          </span>
        </div>

        <input
          type="range"
          min={0}
          max={80000}
          step={1000}
          value={Math.min(80000, loadWeightLbs)}
          onChange={(e) => onChangeLoadWeight(Number(e.target.value))}
          aria-label="What-If Load Weight slider"
          className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-amber-400"
        />

        <div className="mt-1 flex items-center justify-between text-[9px] font-mono text-slate-500">
          <span>0 lb</span>
          <span className={loadWeightLbs > 30000 ? 'text-amber-300 font-semibold' : ''}>
            30k rule
          </span>
          <span className={loadWeightLbs > 40000 ? 'text-red-300 font-semibold' : ''}>
            40k rule
          </span>
          <span>80k max</span>
        </div>
      </div>

      {/* Real-World Trucking Toggles */}
      <div className="grid grid-cols-1 gap-1.5 border-t border-slate-800/80 pt-2">
        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-[11px] transition hover:border-slate-700">
          <span className="inline-flex items-center gap-1.5 text-slate-200">
            <Wind className="h-3.5 w-3.5 text-sky-400" />
            <span>
              Empty / High-Profile Trailer{' '}
              <span className="text-[10px] text-slate-500">(-5 mph wind limit)</span>
            </span>
          </span>
          <input
            type="checkbox"
            checked={emptyHighProfile}
            onChange={(e) => onToggleEmptyHighProfile(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-cyan-400"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-[11px] transition hover:border-slate-700">
          <span className="inline-flex items-center gap-1.5 text-slate-200">
            <Coffee className="h-3.5 w-3.5 text-amber-400" />
            <span>
              Mandatory HOS Rest Breaks{' '}
              <span className="text-[10px] text-slate-500">(30m / 8h drive)</span>
            </span>
          </span>
          <input
            type="checkbox"
            checked={includeHosBreaks}
            onChange={(e) => onToggleHosBreaks(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-cyan-400"
          />
        </label>
      </div>
    </div>
  );
};
