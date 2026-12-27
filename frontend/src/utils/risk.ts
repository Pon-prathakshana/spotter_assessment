import type { HeatmapMetric, RiskLevel } from '../types/routing';

export const RISK_META: Record<
  RiskLevel,
  {
    label: string;
    color: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    dotClass: string;
  }
> = {
  LOW: {
    label: 'Low',
    color: '#10b981',
    bgClass: 'bg-emerald-500/15',
    textClass: 'text-emerald-300',
    borderClass: 'border-emerald-500/40',
    dotClass: 'bg-emerald-400',
  },
  MODERATE: {
    label: 'Moderate',
    color: '#f59e0b',
    bgClass: 'bg-amber-500/15',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-500/40',
    dotClass: 'bg-amber-400',
  },
  HIGH: {
    label: 'High',
    color: '#f97316',
    bgClass: 'bg-orange-500/15',
    textClass: 'text-orange-300',
    borderClass: 'border-orange-500/40',
    dotClass: 'bg-orange-400',
  },
  SEVERE: {
    label: 'Severe',
    color: '#ef4444',
    bgClass: 'bg-red-500/15',
    textClass: 'text-red-300',
    borderClass: 'border-red-500/40',
    dotClass: 'bg-red-400',
  },
  NO_TRAVEL: {
    label: 'No Travel',
    color: '#d946ef',
    bgClass: 'bg-fuchsia-500/20',
    textClass: 'text-fuchsia-300',
    borderClass: 'border-fuchsia-500/50',
    dotClass: 'bg-fuchsia-400',
  },
};

export const HEATMAP_META: Record<
  HeatmapMetric,
  { label: string; unit: string; maxWeight: number; legendStops: string[] }
> = {
  risk: {
    label: 'Risk',
    unit: 'score 0–4',
    maxWeight: 4,
    legendStops: ['Low', 'Mod', 'High', 'Severe', 'No Travel'],
  },
  wind: {
    label: 'Wind',
    unit: 'mph',
    maxWeight: 60,
    legendStops: ['0', '25', '35', '45', '55+ mph'],
  },
  rain: {
    label: 'Rain',
    unit: 'in/hr',
    maxWeight: 1.1,
    legendStops: ['0', '0.10', '0.25', '0.50', '1.0+ in/hr'],
  },
  snow: {
    label: 'Snow',
    unit: 'in/hr',
    maxWeight: 3.2,
    legendStops: ['0', '0.5', '1.0', '2.0', '3.0+ in/hr'],
  },
};

export function formatShortDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function wmoWeatherLabel(code: number): string {
  if (code === 0) return 'Clear';
  if (code <= 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code === 85 || code === 86) return 'Snow Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Mixed';
}

export function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
