import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CalendarClock,
  CloudLightning,
  Loader2,
  MapPin,
  Navigation,
  Scale,
  Sparkles,
  Truck,
} from 'lucide-react';
import { geocodePlaces } from '../api/client';
import type {
  GeoLocation,
  PlanRouteRequest,
  SamplingInterval,
  TruckTypeId,
} from '../types/routing';
import { TRUCK_PROFILES } from '../utils/trucks';

interface TripFormProps {
  loading: boolean;
  onSubmit: (req: PlanRouteRequest) => void;
  departureLocal: string;
  onChangeDepartureLocal: (val: string) => void;
  loadWeight: number;
  onChangeLoadWeight: (weight: number) => void;
  emptyHighProfile: boolean;
  includeHosBreaks: boolean;
  truckType: TruckTypeId;
  onChangeTruckType: (id: TruckTypeId) => void;
  externalTriggerCount?: number;
  pickedMapPoint?: { kind: 'origin' | 'destination'; loc: GeoLocation; seq: number } | null;
}

interface PlaceInputProps {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  onSelectLocation: (loc: GeoLocation) => void;
  accentColor: string;
}

const PlaceAutocompleteInput: React.FC<PlaceInputProps> = ({
  label,
  placeholder,
  value,
  onChangeText,
  onSelectLocation,
  accentColor,
}) => {
  const [suggestions, setSuggestions] = useState<GeoLocation[]>([]);
  const [open, setOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [searching, setSearching] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const skipNextFetchRef = useRef(false);
  const isFocusedRef = useRef(false);
  isFocusedRef.current = isFocused;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isFocused) {
      return;
    }
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await geocodePlaces(trimmed, controller.signal);
        setSuggestions(res);
        if (isFocusedRef.current) {
          setOpen(res.length > 0);
        }
      } catch {
        // Ignore abort errors
      } finally {
        setSearching(false);
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, isFocused]);

  return (
    <div ref={containerRef} className="relative">
      <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        <MapPin className={`h-3.5 w-3.5 ${accentColor}`} />
        {label}
      </label>
      <div className="relative">
        <input
          type="text"
          value={value}
          onChange={(e) => {
            setIsFocused(true);
            onChangeText(e.target.value);
          }}
          onFocus={() => {
            setIsFocused(true);
            if (suggestions.length > 0) setOpen(true);
          }}
          onBlur={() => {
            setIsFocused(false);
            setOpen(false);
          }}
          placeholder={placeholder}
          required
          className="w-full rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 pr-8 text-xs text-slate-100 placeholder-slate-500 transition focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/50"
        />
        {searching && (
          <Loader2 className="absolute right-2.5 top-2 h-3.5 w-3.5 animate-spin text-slate-400" />
        )}
      </div>

      {open && suggestions.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-52 w-full overflow-y-auto rounded-lg border border-slate-600 bg-slate-900 py-1 shadow-2xl">
          {suggestions.map((loc, idx) => (
            <li key={`${loc.lat}-${loc.lon}-${idx}`}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  skipNextFetchRef.current = true;
                  onSelectLocation(loc);
                  setOpen(false);
                }}
                className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs text-slate-100 transition hover:bg-cyan-500/20"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                <span className="line-clamp-2">{loc.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const QUICK_CORRIDORS = [
  { label: 'Chicago → Denver', origin: 'Chicago, IL', destination: 'Denver, CO' },
  { label: 'Seattle → Salt Lake', origin: 'Seattle, WA', destination: 'Salt Lake City, UT' },
  { label: 'Dallas → Kansas City', origin: 'Dallas, TX', destination: 'Kansas City, MO' },
  { label: 'Buffalo → Cleveland', origin: 'Buffalo, NY', destination: 'Cleveland, OH' },
];

export const TripForm: React.FC<TripFormProps> = ({
  loading,
  onSubmit,
  departureLocal,
  onChangeDepartureLocal,
  loadWeight,
  onChangeLoadWeight,
  emptyHighProfile,
  includeHosBreaks,
  truckType,
  onChangeTruckType,
  externalTriggerCount = 0,
  pickedMapPoint = null,
}) => {
  const [originText, setOriginText] = useState('Chicago, IL');
  const [destinationText, setDestinationText] = useState('Denver, CO');
  const [originCoords, setOriginCoords] = useState<{ lat: number; lon: number } | undefined>();
  const [destCoords, setDestCoords] = useState<{ lat: number; lon: number } | undefined>();
  const [intervalMiles, setIntervalMiles] = useState<SamplingInterval>(25);
  const [weatherMode, setWeatherMode] = useState<'live' | 'demo_storm'>('live');

  const dispatchPlan = (overrides?: Partial<{
    origin: string;
    destination: string;
    origin_coords?: { lat: number; lon: number };
    destination_coords?: { lat: number; lon: number };
    departureLocalVal: string;
    loadWeightVal: number;
    intervalVal: SamplingInterval;
    weatherModeVal: 'live' | 'demo_storm';
    emptyHighProfileVal: boolean;
    includeHosBreaksVal: boolean;
  }>) => {
    const depStr = overrides?.departureLocalVal ?? departureLocal;
    const parsedDate = new Date(depStr);
    const isoDeparture = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    onSubmit({
      origin: overrides?.origin ?? originText,
      destination: overrides?.destination ?? destinationText,
      origin_coords: overrides && 'origin_coords' in overrides ? overrides.origin_coords : originCoords,
      destination_coords:
        overrides && 'destination_coords' in overrides ? overrides.destination_coords : destCoords,
      departure_time: isoDeparture,
      load_weight_lbs: Number(overrides?.loadWeightVal ?? loadWeight) || 0,
      sample_interval_miles: overrides?.intervalVal ?? intervalMiles,
      weather_mode: overrides?.weatherModeVal ?? weatherMode,
      empty_high_profile: overrides?.emptyHighProfileVal ?? emptyHighProfile,
      include_hos_breaks: overrides?.includeHosBreaksVal ?? includeHosBreaks,
    });
  };

  // Trigger re-plan when parent shifts departure window (e.g. Departure Optimizer click)
  const prevTriggerRef = useRef(externalTriggerCount);
  useEffect(() => {
    if (externalTriggerCount !== prevTriggerRef.current) {
      prevTriggerRef.current = externalTriggerCount;
      dispatchPlan({ departureLocalVal: departureLocal });
    }
  });

  // Apply origin/destination picked directly from the satellite map
  const prevPickSeqRef = useRef<number | null>(null);
  useEffect(() => {
    if (!pickedMapPoint || pickedMapPoint.seq === prevPickSeqRef.current) return;
    prevPickSeqRef.current = pickedMapPoint.seq;
    if (pickedMapPoint.kind === 'origin') {
      setOriginText(pickedMapPoint.loc.label);
      setOriginCoords({ lat: pickedMapPoint.loc.lat, lon: pickedMapPoint.loc.lon });
    } else {
      setDestinationText(pickedMapPoint.loc.label);
      setDestCoords({ lat: pickedMapPoint.loc.lat, lon: pickedMapPoint.loc.lon });
    }
  }, [pickedMapPoint]);

  const handleSwap = () => {
    setOriginText(destinationText);
    setDestinationText(originText);
    setOriginCoords(destCoords);
    setDestCoords(originCoords);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    dispatchPlan();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {/* Quick Freight Corridors */}
      <div>
        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Quick Corridors
        </span>
        <div className="flex flex-wrap gap-1">
          {QUICK_CORRIDORS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setOriginText(preset.origin);
                setDestinationText(preset.destination);
                setOriginCoords(undefined);
                setDestCoords(undefined);
                dispatchPlan({
                  origin: preset.origin,
                  destination: preset.destination,
                  origin_coords: undefined,
                  destination_coords: undefined,
                });
              }}
              className="rounded-md border border-slate-700/80 bg-slate-800/70 px-2 py-0.5 text-[10px] text-slate-300 transition hover:border-cyan-500/50 hover:bg-slate-800 hover:text-cyan-200"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Origin & Destination */}
      <div className="space-y-2">
        <PlaceAutocompleteInput
          label="Origin"
          placeholder="City, state, or freight terminal"
          value={originText}
          onChangeText={(t) => {
            setOriginText(t);
            setOriginCoords(undefined);
          }}
          onSelectLocation={(loc) => {
            setOriginText(loc.label);
            setOriginCoords({ lat: loc.lat, lon: loc.lon });
          }}
          accentColor="text-emerald-400"
        />

        <div className="flex justify-end -my-1">
          <button
            type="button"
            onClick={handleSwap}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700/70 bg-slate-800/80 px-2 py-0.5 text-[10px] text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-300"
          >
            <ArrowLeftRight className="h-3 w-3" />
            Swap
          </button>
        </div>

        <PlaceAutocompleteInput
          label="Destination"
          placeholder="City, state, or delivery hub"
          value={destinationText}
          onChangeText={(t) => {
            setDestinationText(t);
            setDestCoords(undefined);
          }}
          onSelectLocation={(loc) => {
            setDestinationText(loc.label);
            setDestCoords({ lat: loc.lat, lon: loc.lon });
          }}
          accentColor="text-rose-400"
        />
      </div>

      {/* Selectable Truck Type (controls moving map rig + typical payload) */}
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <Truck className="h-3.5 w-3.5 text-cyan-400" />
            Select Truck Rig (Map Vehicle)
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {TRUCK_PROFILES.map((profile) => {
            const active = truckType === profile.id;
            return (
              <button
                key={profile.id}
                type="button"
                title={`${profile.name} (${profile.note}, typical ${profile.defaultWeightLbs.toLocaleString()} lb)`}
                onClick={() => {
                  onChangeTruckType(profile.id);
                  onChangeLoadWeight(profile.defaultWeightLbs);
                }}
                className={`flex flex-col items-center gap-1 rounded-lg border px-1 py-1.5 text-center transition ${
                  active
                    ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200 shadow-sm'
                    : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <span
                  className="h-2.5 w-5 rounded-sm border border-white/40"
                  style={{
                    background: `linear-gradient(90deg, ${profile.cabColor} 40%, ${profile.trailerColor} 40%)`,
                  }}
                />
                <span className="truncate text-[10px] font-semibold leading-none">
                  {profile.shortName}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Departure Time & Load Weight */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <CalendarClock className="h-3 w-3 text-cyan-400" />
            Departure
          </label>
          <input
            type="datetime-local"
            value={departureLocal}
            onChange={(e) => onChangeDepartureLocal(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-700/80 bg-slate-900/90 px-2 py-1.5 text-[11px] text-slate-100 transition focus:border-cyan-400 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <Scale className="h-3 w-3 text-amber-400" />
            Load (lb)
          </label>
          <input
            type="number"
            min={0}
            max={200000}
            step={500}
            value={loadWeight}
            onChange={(e) => onChangeLoadWeight(Number(e.target.value))}
            required
            className="w-full rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-100 transition focus:border-cyan-400 focus:outline-none"
          />
        </div>
      </div>

      {/* Quick Load Weight Chips */}
      <div className="flex flex-wrap items-center gap-1">
        {[
          { label: '15k Empty', val: 15000 },
          { label: '35k (>30k)', val: 35000 },
          { label: '45k (>40k)', val: 45000 },
          { label: '78k Heavy', val: 78000 },
        ].map((w) => (
          <button
            key={w.val}
            type="button"
            onClick={() => onChangeLoadWeight(w.val)}
            className={`rounded border px-1.5 py-0.5 text-[10px] transition ${
              loadWeight === w.val
                ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                : 'border-slate-700/70 bg-slate-800/60 text-slate-400 hover:text-slate-200'
            }`}
          >
            {w.label}
          </button>
        ))}
      </div>

      {/* Checkpoint Sampling Interval & Weather Mode */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Sample Step
          </span>
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-0.5">
            {([10, 25, 50] as SamplingInterval[]).map((step) => (
              <button
                key={step}
                type="button"
                onClick={() => {
                  setIntervalMiles(step);
                  dispatchPlan({ intervalVal: step });
                }}
                className={`rounded py-1 text-[11px] font-semibold transition ${
                  intervalMiles === step
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {step}m
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Weather Source
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-0.5">
            <button
              type="button"
              onClick={() => {
                setWeatherMode('live');
                dispatchPlan({ weatherModeVal: 'live' });
              }}
              className={`flex items-center justify-center gap-1 rounded py-1 text-[11px] font-medium transition ${
                weatherMode === 'live'
                  ? 'border border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              Live
            </button>
            <button
              type="button"
              onClick={() => {
                setWeatherMode('demo_storm');
                dispatchPlan({ weatherModeVal: 'demo_storm' });
              }}
              className={`flex items-center justify-center gap-1 rounded py-1 text-[11px] font-medium transition ${
                weatherMode === 'demo_storm'
                  ? 'border border-fuchsia-500/40 bg-fuchsia-500/20 text-fuchsia-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <CloudLightning className="h-3 w-3" />
              Storm
            </button>
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-cyan-950/50 transition hover:from-cyan-400 hover:to-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Analyzing 3 Routes &amp; Weather...
          </>
        ) : (
          <>
            <Navigation className="h-3.5 w-3.5" />
            Find Safest Truck Route
          </>
        )}
      </button>
    </form>
  );
};
