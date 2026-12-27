import React from 'react';
import { ShieldCheck, X } from 'lucide-react';

interface RiskRulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RiskRulesModal: React.FC<RiskRulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-cyan-400" />
            <h2 className="text-base font-bold text-slate-100">
              Weather Risk, Load &amp; Route Recommendation Rules
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-5 text-xs text-slate-300">
          <div>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Checkpoint Weather Thresholds
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left">
                <thead className="bg-slate-950 text-[11px] text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Condition</th>
                    <th className="px-3 py-2 text-emerald-300">Low</th>
                    <th className="px-3 py-2 text-amber-300">Moderate</th>
                    <th className="px-3 py-2 text-orange-300">High</th>
                    <th className="px-3 py-2 text-red-300">Severe</th>
                    <th className="px-3 py-2 text-fuchsia-300">No Travel</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-100">Wind</td>
                    <td className="px-3 py-2">&lt;25 mph</td>
                    <td className="px-3 py-2">25–34</td>
                    <td className="px-3 py-2">35–44</td>
                    <td className="px-3 py-2">45–54</td>
                    <td className="px-3 py-2">≥55 mph</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-100">Rain</td>
                    <td className="px-3 py-2">&lt;0.10 in/hr</td>
                    <td className="px-3 py-2">0.10–0.25</td>
                    <td className="px-3 py-2">0.25–0.50</td>
                    <td className="px-3 py-2">0.50–1.00</td>
                    <td className="px-3 py-2">&gt;1.00</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-100">Snow</td>
                    <td className="px-3 py-2">&lt;0.5 in/hr</td>
                    <td className="px-3 py-2">0.5–1.0</td>
                    <td className="px-3 py-2">1.0–2.0</td>
                    <td className="px-3 py-2">2.0–3.0</td>
                    <td className="px-3 py-2">&gt;3.0</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Load Weight Rules
              </h3>
              <ul className="space-y-1.5 list-disc pl-4">
                <li>
                  <strong>≥55 mph</strong> → <strong>No Travel</strong> for any load
                </li>
                <li>
                  <strong>45–54 mph + &gt;30,000 lb</strong> → <strong>No Travel</strong>
                </li>
                <li>
                  <strong>35–44 mph + &gt;40,000 lb</strong> → <strong>Severe</strong>
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                Route Recommendation Order
              </h3>
              <ol className="space-y-1.5 list-decimal pl-4">
                <li>Avoid No-Travel miles (safety gate)</li>
                <li>Fewest <strong>Severe</strong> miles</li>
                <li>Fewest <strong>High</strong> miles</li>
                <li>Lowest average corridor risk</li>
                <li>Shortest travel time</li>
              </ol>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
              Real-World Trucking Toggles
            </h3>
            <ul className="space-y-1.5 list-disc pl-4">
              <li>
                <strong>Empty / High-Profile Trailer:</strong> Tightens wind thresholds by{' '}
                <code>5 mph</code> (e.g., 30 mph → High, 40 mph → Severe, 50 mph → No Travel) to
                account for light-load blowover risk.
              </li>
              <li>
                <strong>Mandatory HOS Rest Breaks:</strong> Inserts a 30-minute FMCSA break after
                every 8 hours of cumulative driving, shifting downstream checkpoint ETAs and
                resampling weather accordingly.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
