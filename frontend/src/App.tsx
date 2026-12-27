import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Columns3,
  MapPin,
  Route as RouteIcon,
  SlidersHorizontal,
  Truck,
} from 'lucide-react';
import { planTrip } from './api/client';
import { CheckpointSidebarList } from './components/CheckpointSidebarList';
import { CorridorProfileChart } from './components/CorridorProfileChart';
import { DepartureOptimizer } from './components/DepartureOptimizer';
import { ForecastSlider } from './components/ForecastSlider';
import { RiskRulesModal } from './components/RiskRulesModal';
import { RouteCards } from './components/RouteCards';
import { RouteComparisonDrawer } from './components/RouteComparisonDrawer';
import { RouteMap } from './components/RouteMap';
import { RouteOrbitalLoader } from './components/RouteOrbitalLoader';
import { TripForm } from './components/TripForm';
import { WhatIfControls } from './components/WhatIfControls';
import type {
  Checkpoint,
  GeoLocation,
  HeatmapMetric,
  PlanRouteRequest,
  PlanRouteResponse,
  TruckTypeId,
} from './types/routing';
import { formatShortDateTime, toLocalDateTimeInputValue } from './utils/risk';
import { recalculateRoutesForLoadClient } from './utils/riskEngine';
import { getTruckProfile } from './utils/trucks';

export function App() {
  const [departureLocal, setDepartureLocal] = useState<string>(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return toLocalDateTimeInputValue(d);
  });
  const [externalTriggerCount, setExternalTriggerCount] = useState(0);

  const [truckType, setTruckType] = useState<TruckTypeId>('semi_van');
  const [loadWeight, setLoadWeight] = useState<number>(36000);
  const [emptyHighProfile, setEmptyHighProfile] = useState<boolean>(false);
  const [includeHosBreaks, setIncludeHosBreaks] = useState<boolean>(false);

  const [rawTripData, setRawTripData] = useState<PlanRouteResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<Checkpoint | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [orbitalLoaderVisible, setOrbitalLoaderVisible] = useState<boolean>(false);
  const [loaderRoutePair, setLoaderRoutePair] = useState<{
    origin: string;
    destination: string;
  }>({ origin: '', destination: '' });
  const loaderHideTimerRef = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedBrief, setCopiedBrief] = useState<boolean>(false);

  // Left sidebar & drawers
  const [formExpanded, setFormExpanded] = useState<boolean>(true);
  const [sidebarTab, setSidebarTab] = useState<'routes' | 'checkpoints'>('routes');
  const [comparisonOpen, setComparisonOpen] = useState<boolean>(false);
  const [rulesModalOpen, setRulesModalOpen] = useState<boolean>(false);

  // 0-48h Heatmap & playback state
  const [forecastHour, setForecastHour] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 2 | 4>(1);
  const [heatmapMetric, setHeatmapMetric] = useState<HeatmapMetric>('risk');
  const [showHeatmap, setShowHeatmap] = useState<boolean>(true);
  const [syncTruckCamera, setSyncTruckCamera] = useState<boolean>(false);
  const [pickedMapPoint, setPickedMapPoint] = useState<{
    kind: 'origin' | 'destination';
    loc: GeoLocation;
    seq: number;
  } | null>(null);

  const handlePlanTrip = useCallback(async (req: PlanRouteRequest, showOverlay = true) => {
    if (loaderHideTimerRef.current !== null) {
      window.clearTimeout(loaderHideTimerRef.current);
      loaderHideTimerRef.current = null;
    }

    setLoading(true);
    setError(null);
    setIsPlaying(false);
    setSelectedCheckpoint(null);

    const startedAt = Date.now();
    if (showOverlay) {
      setLoaderRoutePair({ origin: req.origin, destination: req.destination });
      setOrbitalLoaderVisible(true);
    }

    try {
      const res = await planTrip(req);
      setRawTripData(res);
      const rec = res.routes.find((r) => r.recommended) ?? res.routes[0];
      setSelectedRouteId(rec?.id ?? '');
      setForecastHour(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to plan route.');
    } finally {
      setLoading(false);
      if (showOverlay) {
        const elapsed = Date.now() - startedAt;
        const minDurationMs = 2200;
        const remaining = Math.max(0, minDurationMs - elapsed);
        if (remaining > 0) {
          loaderHideTimerRef.current = window.setTimeout(() => {
            loaderHideTimerRef.current = null;
            setOrbitalLoaderVisible(false);
          }, remaining);
        } else {
          setOrbitalLoaderVisible(false);
        }
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      if (loaderHideTimerRef.current !== null) {
        window.clearTimeout(loaderHideTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const initialDeparture = new Date();
    initialDeparture.setMinutes(0, 0, 0);
    initialDeparture.setHours(initialDeparture.getHours() + 1);

    void handlePlanTrip(
      {
        origin: 'Chicago, IL',
        destination: 'Denver, CO',
        departure_time: initialDeparture.toISOString(),
        load_weight_lbs: 36000,
        sample_interval_miles: 25,
        weather_mode: 'live',
        empty_high_profile: false,
        include_hos_breaks: false,
      },
      false,
    );
  }, [handlePlanTrip]);

  // Smooth fractional-hour highway driving animation
  useEffect(() => {
    if (!isPlaying) return;
    const stepHours = 0.25 * playbackSpeed;
    const id = window.setInterval(() => {
      setForecastHour((prev) => {
        const next = prev + stepHours;
        return next > 48 ? 0 : Math.round(next * 4) / 4;
      });
    }, 140);
    return () => window.clearInterval(id);
  }, [isPlaying, playbackSpeed]);

  // Instantaneous 0-API-call What-If recalculation when loadWeight or emptyHighProfile changes
  const tripData = useMemo<PlanRouteResponse | null>(() => {
    if (!rawTripData) return null;
    if (
      rawTripData.load_weight_lbs === loadWeight &&
      Boolean(rawTripData.empty_high_profile) === emptyHighProfile
    ) {
      return rawTripData;
    }
    const recalculated = recalculateRoutesForLoadClient(
      rawTripData.routes,
      rawTripData.corridor_heatmap,
      loadWeight,
      emptyHighProfile,
    );
    return {
      ...rawTripData,
      load_weight_lbs: loadWeight,
      empty_high_profile: emptyHighProfile,
      routes: recalculated.routes,
      corridor_heatmap: recalculated.corridorHeatmap,
      advisory: recalculated.advisory,
    };
  }, [rawTripData, loadWeight, emptyHighProfile]);

  const activeRoute = useMemo(() => {
    if (!tripData) return null;
    return tripData.routes.find((r) => r.id === selectedRouteId) ?? tripData.routes[0] ?? null;
  }, [tripData, selectedRouteId]);

  const handleSelectRoute = useCallback((routeId: string) => {
    setSelectedRouteId(routeId);
    setSelectedCheckpoint(null);
  }, []);

  const handleShiftDepartureHours = useCallback(
    (offsetHours: number) => {
      const base = new Date(departureLocal);
      const shifted = Number.isNaN(base.getTime()) ? new Date() : base;
      shifted.setHours(shifted.getHours() + offsetHours);
      setDepartureLocal(toLocalDateTimeInputValue(shifted));
      setExternalTriggerCount((c) => c + 1);
    },
    [departureLocal],
  );

  const handleToggleHosBreaks = useCallback((next: boolean) => {
    setIncludeHosBreaks(next);
    setExternalTriggerCount((c) => c + 1);
  }, []);

  const handleCopyDispatchBrief = useCallback(() => {
    if (!tripData || !activeRoute) return;
    const rig = getTruckProfile(truckType);
    const brief = [
      `SPOTTER DISPATCH BRIEF`,
      `Corridor: ${tripData.origin.label} -> ${tripData.destination.label}`,
      `Rig & Load: ${rig.name} (${tripData.load_weight_lbs.toLocaleString()} lb${emptyHighProfile ? ', Empty/High-Profile' : ''})`,
      `HOS Rest Breaks: ${includeHosBreaks ? 'Included (30m / 8h)' : 'Not included'}`,
      `Departure: ${formatShortDateTime(tripData.departure_time_iso)}`,
      `Selected Route: ${activeRoute.name} (${activeRoute.recommended ? 'RECOMMENDED' : `Rank #${activeRoute.rank}`})`,
      `Distance / Time: ${activeRoute.distance_miles} mi / ${activeRoute.duration_formatted}`,
      `Risk Summary: Peak ${activeRoute.max_risk_level} | Avg ${activeRoute.avg_risk_score.toFixed(2)}/4 | Severe ${activeRoute.severe_miles} mi | High ${activeRoute.high_miles} mi`,
      `Reason: ${activeRoute.recommendation_reason}`,
    ].join('\n');

    void navigator.clipboard.writeText(brief).then(() => {
      setCopiedBrief(true);
      window.setTimeout(() => setCopiedBrief(false), 2000);
    });
  }, [tripData, activeRoute, truckType, emptyHighProfile, includeHosBreaks]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 bg-slate-950/95 px-4 py-2 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950 shadow-md shadow-cyan-950">
            <Truck className="h-4.5 w-4.5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-slate-100 sm:text-base">
              Spotter Weather-Aware Truck Routing
            </h1>
            <p className="text-[11px] text-slate-400">
              Street-level hybrid map · ETA-synced corridor risk · What-If load &amp; departure optimizer
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tripData && (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                tripData.weather_mode === 'demo_storm'
                  ? 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {tripData.weather_mode === 'demo_storm'
                ? 'Simulated Storm Test'
                : 'Live OSRM + Open-Meteo'}
            </span>
          )}

          {tripData && (
            <button
              type="button"
              onClick={() => setComparisonOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                comparisonOpen
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5 text-cyan-400" />
              Compare 3 Routes
            </button>
          )}

          {tripData && activeRoute && (
            <button
              type="button"
              onClick={handleCopyDispatchBrief}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-200"
            >
              {copiedBrief ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Copied Brief
                </>
              ) : (
                <>
                  <ClipboardCopy className="h-3.5 w-3.5 text-cyan-400" />
                  Copy Brief
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setRulesModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-200"
          >
            <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
            Risk &amp; Load Rules
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex flex-1 flex-col gap-3 overflow-y-auto p-3 lg:flex-row lg:overflow-hidden">
        {/* Left Sidebar: Trip Controls + What-If + Optimizer + Routes + Checkpoints */}
        <aside className="flex w-full flex-col gap-2.5 lg:w-[440px] lg:shrink-0 lg:overflow-y-auto lg:pr-1">
          <section className="rounded-xl border border-slate-800/90 bg-slate-900/60">
            <button
              type="button"
              onClick={() => setFormExpanded((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs font-semibold text-slate-200 hover:bg-slate-800/40"
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
                Trip, Truck &amp; Weather Setup
              </span>
              {formExpanded ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {formExpanded && (
              <div className="border-t border-slate-800/80 p-3">
                <TripForm
                  loading={loading}
                  onSubmit={handlePlanTrip}
                  departureLocal={departureLocal}
                  onChangeDepartureLocal={setDepartureLocal}
                  loadWeight={loadWeight}
                  onChangeLoadWeight={setLoadWeight}
                  emptyHighProfile={emptyHighProfile}
                  includeHosBreaks={includeHosBreaks}
                  truckType={truckType}
                  onChangeTruckType={setTruckType}
                  externalTriggerCount={externalTriggerCount}
                  pickedMapPoint={pickedMapPoint}
                />
              </div>
            )}
          </section>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {tripData?.advisory && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>{tripData.advisory}</span>
            </div>
          )}

          {tripData && activeRoute && (
            <>
              <WhatIfControls
                loadWeightLbs={loadWeight}
                onChangeLoadWeight={setLoadWeight}
                emptyHighProfile={emptyHighProfile}
                onToggleEmptyHighProfile={setEmptyHighProfile}
                includeHosBreaks={includeHosBreaks}
                onToggleHosBreaks={handleToggleHosBreaks}
              />

              <DepartureOptimizer
                routes={tripData.routes}
                corridorHeatmap={tripData.corridor_heatmap}
                loadWeightLbs={loadWeight}
                emptyHighProfile={emptyHighProfile}
                onShiftDepartureHours={handleShiftDepartureHours}
              />

              <CorridorProfileChart
                route={activeRoute}
                forecastHour={forecastHour}
                onSelectCheckpoint={(cp) => setSelectedCheckpoint(cp)}
              />

              <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
                <button
                  type="button"
                  onClick={() => setSidebarTab('routes')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                    sidebarTab === 'routes'
                      ? 'bg-cyan-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <RouteIcon className="h-3.5 w-3.5" />
                  3 Routes ({loadWeight.toLocaleString()} lb)
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('checkpoints')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                    sidebarTab === 'checkpoints'
                      ? 'bg-cyan-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Checkpoints ({activeRoute.checkpoints.length})
                </button>
              </div>

              {sidebarTab === 'routes' ? (
                <section className="space-y-2">
                  <RouteCards
                    routes={tripData.routes}
                    selectedRouteId={activeRoute.id}
                    onSelectRoute={handleSelectRoute}
                  />
                </section>
              ) : (
                <section className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3">
                  <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="truncate font-semibold text-slate-200">
                      {activeRoute.name}
                    </span>
                    <span className="shrink-0">Every {tripData.sample_interval_miles} mi</span>
                  </div>
                  <CheckpointSidebarList
                    routeName={activeRoute.name}
                    checkpoints={activeRoute.checkpoints}
                    selectedCheckpointIndex={selectedCheckpoint?.index ?? null}
                    onSelectCheckpoint={(cp) => setSelectedCheckpoint(cp)}
                  />
                </section>
              )}
            </>
          )}
        </aside>

        {/* Full-Height Vector 5D Map Canvas + Floating 0-48h Forecast Slider */}
        <section className="relative min-h-[520px] flex-1">
          <RouteMap
            origin={tripData?.origin ?? null}
            destination={tripData?.destination ?? null}
            routes={tripData?.routes ?? []}
            selectedRouteId={activeRoute?.id ?? ''}
            onSelectRoute={handleSelectRoute}
            corridorHeatmap={tripData?.corridor_heatmap ?? null}
            forecastHour={forecastHour}
            heatmapMetric={heatmapMetric}
            showHeatmap={showHeatmap}
            selectedCheckpoint={selectedCheckpoint}
            onSelectCheckpoint={setSelectedCheckpoint}
            truckType={truckType}
            loadWeightLbs={loadWeight}
            syncTruckCamera={syncTruckCamera}
            onToggleSyncTruckCamera={() => setSyncTruckCamera((s) => !s)}
            onPickMapPoint={(kind, loc) => {
              setFormExpanded(true);
              setPickedMapPoint((prev) => ({ kind, loc, seq: (prev?.seq ?? 0) + 1 }));
            }}
          />

          {tripData && (
            <div className="pointer-events-auto absolute bottom-3 left-3 right-12 z-20 mx-auto max-w-3xl">
              <ForecastSlider
                baseTimeIso={tripData.corridor_heatmap.base_time_iso}
                forecastHour={forecastHour}
                onChangeHour={(h) => {
                  setIsPlaying(false);
                  setForecastHour(h);
                }}
                isPlaying={isPlaying}
                onTogglePlay={() => setIsPlaying((p) => !p)}
                playbackSpeed={playbackSpeed}
                onChangeSpeed={setPlaybackSpeed}
                metric={heatmapMetric}
                onChangeMetric={setHeatmapMetric}
                showHeatmap={showHeatmap}
                onToggleHeatmap={() => setShowHeatmap((s) => !s)}
              />
            </div>
          )}
        </section>
      </main>

      <RouteComparisonDrawer
        open={comparisonOpen}
        onClose={() => setComparisonOpen(false)}
        routes={tripData?.routes ?? []}
        selectedRouteId={activeRoute?.id ?? ''}
        onSelectRoute={handleSelectRoute}
      />

      <RiskRulesModal open={rulesModalOpen} onClose={() => setRulesModalOpen(false)} />
      <RouteOrbitalLoader
        visible={orbitalLoaderVisible}
        originLabel={loaderRoutePair.origin}
        destinationLabel={loaderRoutePair.destination}
        onDismiss={() => setOrbitalLoaderVisible(false)}
      />
    </div>
  );
}

export default App;
