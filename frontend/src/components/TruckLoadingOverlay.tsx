import React, { useEffect, useState } from 'react';
import type { TruckTypeId } from '../types/routing';
import { getTruckProfile } from '../utils/trucks';

interface TruckLoadingOverlayProps {
  visible: boolean;
  truckType: TruckTypeId;
}

const STEPS = [
  'Generating 3 distinct highway corridors...',
  'Sampling ETA checkpoints along route...',
  'Scoring weather, wind & load safety rules...',
];

export const TruckLoadingOverlay: React.FC<TruckLoadingOverlayProps> = ({
  visible,
  truckType,
}) => {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!visible) {
      setStepIdx(0);
      return;
    }
    const id = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % STEPS.length);
    }, 1500);
    return () => window.clearInterval(id);
  }, [visible]);

  if (!visible) return null;

  const profile = getTruckProfile(truckType);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-cyan-500/35 bg-slate-900/95 p-6 shadow-2xl shadow-cyan-950/60">
        {/* Animated Highway Track & Moving Semi Truck */}
        <div className="relative h-28 w-full overflow-hidden rounded-xl border border-slate-800 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-800">
          {/* Subtle weather radar glow in sky */}
          <div
            className="pointer-events-none absolute -top-10 left-1/2 h-24 w-64 -translate-x-1/2 rounded-full opacity-35 blur-2xl"
            style={{
              background:
                'radial-gradient(circle, rgba(34,211,238,0.65) 0%, rgba(16,185,129,0.2) 60%, transparent 100%)',
            }}
          />

          {/* Road surface */}
          <div className="absolute inset-x-0 bottom-0 h-8 bg-slate-950/95 border-t border-slate-700/80">
            {/* Scrolling dashed lane divider */}
            <div className="animate-road-scroll mt-3.5 flex w-[200%] gap-6">
              {Array.from({ length: 18 }).map((_, idx) => (
                <span key={idx} className="h-1 w-6 shrink-0 rounded-full bg-amber-400/75" />
              ))}
            </div>
          </div>

          {/* Moving SVG Side-Profile Truck */}
          <div className="animate-truck-drive absolute bottom-5 left-0">
            <div className="animate-truck-bounce">
              <svg width="128" height="58" viewBox="0 0 128 58" fill="none">
                {/* Headlight cone */}
                <polygon
                  points="113,34 128,27 128,45 113,39"
                  fill="url(#headlightBeam)"
                />
                {/* Speed wind lines */}
                <line x1="2" y1="16" x2="18" y2="16" stroke="#38bdf8" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
                <line x1="6" y1="24" x2="19" y2="24" stroke="#22d3ee" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />

                {/* Trailer */}
                <rect
                  x="20"
                  y="11"
                  width="60"
                  height="30"
                  rx="3"
                  fill={profile.trailerColor}
                  stroke="#94a3b8"
                  strokeWidth="1.2"
                />
                <rect x="20" y="34" width="60" height="4" fill={profile.accentColor} />
                <rect x="25" y="16" width="50" height="2" rx="1" fill="#cbd5e1" opacity="0.7" />

                {/* Fifth wheel / chassis */}
                <rect x="24" y="41" width="84" height="4" rx="1" fill="#1e293b" />

                {/* Tractor Cab */}
                <path
                  d="M82 18 H98 C102 18 106 23 108 28 L113 31 C115 32 115 35 115 41 H82 V18 Z"
                  fill={profile.cabColor}
                />
                {/* Exhaust stack */}
                <rect x="82" y="11" width="3" height="9" rx="1" fill="#cbd5e1" />
                {/* Windshield */}
                <path
                  d="M95 21 H102 L106 29 H95 V21 Z"
                  fill="#0f172a"
                />
                {/* Headlight */}
                <circle cx="113" cy="36" r="2" fill="#fef08a" />

                {/* Wheels */}
                {[31, 43, 89, 105].map((cx) => (
                  <g key={cx} className="animate-wheel-spin">
                    <circle cx={cx} cy="47" r="6" fill="#0f172a" stroke="#64748b" strokeWidth="1.8" />
                    <circle cx={cx} cy="47" r="2.2" fill="#cbd5e1" />
                    <line x1={cx - 4} y1="47" x2={cx + 4} y2="47" stroke="#94a3b8" strokeWidth="1" />
                  </g>
                ))}

                <defs>
                  <linearGradient id="headlightBeam" x1="113" y1="36" x2="128" y2="36" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#fef08a" stopOpacity="0.65" />
                    <stop offset="1" stopColor="#fef08a" stopOpacity="0" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
          </div>
        </div>

        {/* Branded Sayings & Live Analysis Step */}
        <div className="mt-4 text-center">
          <p className="bg-gradient-to-r from-cyan-300 via-sky-200 to-emerald-300 bg-clip-text text-sm font-bold tracking-wide text-transparent">
            Smarter routes. Safer miles. Every load, every forecast.
          </p>
          <p className="mt-1.5 text-xs font-medium text-slate-300">{STEPS[stepIdx]}</p>

          <div className="mt-3 flex items-center justify-center gap-1.5">
            {STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === stepIdx ? 'w-6 bg-cyan-400' : 'w-2 bg-slate-700'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
