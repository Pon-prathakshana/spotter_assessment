import React, { useEffect, useMemo, useState } from 'react';

interface RouteOrbitalLoaderProps {
  visible: boolean;
  originLabel?: string;
  destinationLabel?: string;
  onDismiss?: () => void;
}

type LoaderPhase = 'wordmark' | 'arc' | 'expanding' | 'orbit' | 'reveal';

const FRAME_COUNT = 28;
const STATUS_LABELS = [
  '3 Corridors.',
  'ETA Weather.',
  'Wind & Load.',
  'Safest Route.',
];

// Sparse crimson/scarlet plates echoing YZA Voku's B&W + crimson accent rhythm
const ACCENT_INDICES = new Set([2, 8, 13, 19, 24]);

function renderPlateArtwork(index: number, isAccent: boolean): React.ReactNode {
  const variant = index % 14;
  const ink = isAccent ? '#fff5f2' : '#f4f4f5';
  const dim = isAccent ? 'rgba(255,245,242,0.42)' : 'rgba(244,244,245,0.34)';
  const deep = isAccent ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.12)';
  const seed = (index * 37) % 100;

  switch (variant) {
    case 0:
      // Vanishing highway perspective
      return (
        <>
          <rect x="0" y="0" width="32" height="22" fill={deep} />
          <line x1="0" y1="22" x2="32" y2="22" stroke={ink} strokeWidth="0.6" />
          <path d="M16 22 L4 44 M16 22 L28 44" stroke={ink} strokeWidth="0.8" />
          <line x1="16" y1="24" x2="16" y2="43" stroke={dim} strokeWidth="0.7" strokeDasharray="3 3" />
        </>
      );
    case 1:
      // Isobar concentric weather rings
      return (
        <>
          <circle cx="16" cy="22" r="13" fill="none" stroke={dim} strokeWidth="0.6" />
          <circle cx="16" cy="22" r="8.5" fill="none" stroke={ink} strokeWidth="0.7" />
          <circle cx="16" cy="22" r="4" fill={isAccent ? '#ffffff' : 'none'} stroke={ink} strokeWidth="0.7" />
          <line x1="16" y1="2" x2="16" y2="42" stroke={dim} strokeWidth="0.4" />
        </>
      );
    case 2:
      // Diagonal wind shear / rain streaks
      return (
        <>
          {[4, 10, 16, 22, 28, 34].map((x) => (
            <line
              key={x}
              x1={x}
              y1={(x * 3 + seed) % 18}
              x2={x - 10}
              y2={((x * 3 + seed) % 18) + 22}
              stroke={x % 12 === 4 ? ink : dim}
              strokeWidth={x % 12 === 4 ? '1' : '0.6'}
            />
          ))}
        </>
      );
    case 3:
      // Mountain elevation ridge silhouette
      return (
        <>
          <path d="M0 30 L8 18 L15 26 L23 13 L32 25 L32 44 L0 44 Z" fill={ink} opacity="0.9" />
          <path d="M0 34 L11 24 L20 31 L32 21 L32 44 L0 44 Z" fill={isAccent ? '#7f1d1d' : '#18181b'} />
          <line x1="0" y1="10" x2="32" y2="10" stroke={dim} strokeWidth="0.5" strokeDasharray="2 2" />
        </>
      );
    case 4:
      // Minimalist route crosshair & waypoint
      return (
        <>
          <line x1="0" y1="22" x2="32" y2="22" stroke={dim} strokeWidth="0.6" />
          <line x1="16" y1="0" x2="16" y2="44" stroke={dim} strokeWidth="0.6" />
          <path d="M4 34 Q12 10 28 12" fill="none" stroke={ink} strokeWidth="1.2" />
          <circle cx="16" cy="22" r="2.2" fill={ink} />
        </>
      );
    case 5:
      // Horizontal atmospheric horizon bands
      return (
        <>
          <rect x="0" y="0" width="32" height="16" fill={ink} opacity="0.16" />
          <rect x="0" y="16" width="32" height="6" fill={ink} opacity="0.72" />
          <rect x="0" y="25" width="32" height="3" fill={dim} />
          <rect x="0" y="32" width="32" height="12" fill={ink} opacity="0.92" />
        </>
      );
    case 6:
      // Radar sweep arc
      return (
        <>
          <path d="M16 40 L2 14 A28 28 0 0 1 30 14 Z" fill={ink} opacity="0.22" />
          <line x1="16" y1="40" x2="27" y2="10" stroke={ink} strokeWidth="1" />
          <circle cx="16" cy="40" r="14" fill="none" stroke={dim} strokeWidth="0.6" />
          <circle cx="16" cy="40" r="22" fill="none" stroke={dim} strokeWidth="0.6" />
          <circle cx="16" cy="40" r="2" fill={ink} />
        </>
      );
    case 7:
      // Topographic contour curves
      return (
        <>
          <path d="M-2 10 Q14 2 34 14" fill="none" stroke={dim} strokeWidth="0.7" />
          <path d="M-2 19 Q16 9 34 23" fill="none" stroke={ink} strokeWidth="0.85" />
          <path d="M-2 28 Q16 18 34 32" fill="none" stroke={dim} strokeWidth="0.7" />
          <path d="M-2 37 Q16 28 34 40" fill="none" stroke={ink} strokeWidth="0.7" opacity="0.6" />
        </>
      );
    case 8:
      // High-contrast vertical monolith / storm wall
      return (
        <>
          <rect x="5" y="0" width="9" height="44" fill={ink} opacity="0.9" />
          <rect x="18" y="8" width="4" height="36" fill={dim} />
          <rect x="25" y="16" width="2" height="28" fill={ink} opacity="0.55" />
        </>
      );
    case 9:
      // Freight corridor matrix grid
      return (
        <>
          {[8, 16, 24].map((x) => (
            <line key={x} x1={x} y1="0" x2={x} y2="44" stroke={dim} strokeWidth="0.45" />
          ))}
          {[11, 22, 33].map((y) => (
            <line key={y} x1="0" y1={y} x2="32" y2={y} stroke={dim} strokeWidth="0.45" />
          ))}
          <circle cx="8" cy="33" r="2.2" fill={ink} />
          <circle cx="24" cy="11" r="2.2" fill={ink} />
          <path d="M8 33 L16 22 L24 11" fill="none" stroke={ink} strokeWidth="1" />
        </>
      );
    case 10:
      // Half-moon eclipse / night transit
      return (
        <>
          <circle cx="16" cy="19" r="10" fill={ink} />
          <circle cx="20" cy="17" r="9.2" fill={isAccent ? '#c82a1e' : '#111111'} />
          <line x1="2" y1="36" x2="30" y2="36" stroke={dim} strokeWidth="0.6" />
        </>
      );
    case 11:
      // Wind streamline waves
      return (
        <>
          <path d="M0 12 C10 6, 22 18, 32 10" fill="none" stroke={ink} strokeWidth="0.9" />
          <path d="M0 22 C10 15, 22 27, 32 19" fill="none" stroke={ink} strokeWidth="1.2" />
          <path d="M0 32 C10 26, 22 38, 32 30" fill="none" stroke={dim} strokeWidth="0.7" />
        </>
      );
    case 12:
      // Minimalist risk bar histogram
      return (
        <>
          {[10, 22, 16, 30, 20, 12].map((h, i) => (
            <rect
              key={i}
              x={3 + i * 4.5}
              y={38 - h}
              width="2.6"
              height={h}
              fill={i === 3 ? ink : dim}
            />
          ))}
          <line x1="2" y1="38" x2="30" y2="38" stroke={ink} strokeWidth="0.6" />
        </>
      );
    default:
      // Minimalist milepost frame
      return (
        <>
          <rect x="4" y="4" width="24" height="36" fill="none" stroke={dim} strokeWidth="0.6" />
          <rect x="9" y="13" width="14" height="10" fill={ink} />
          <line x1="16" y1="23" x2="16" y2="38" stroke={ink} strokeWidth="1" />
        </>
      );
  }
}

export const RouteOrbitalLoader: React.FC<RouteOrbitalLoaderProps> = ({
  visible,
  originLabel,
  destinationLabel,
  onDismiss,
}) => {
  const [mounted, setMounted] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [phase, setPhase] = useState<LoaderPhase>('wordmark');
  const [statusIdx, setStatusIdx] = useState(0);
  const [prevStatusIdx, setPrevStatusIdx] = useState<number | null>(null);

  // Mount & choreographed start -> arc -> expanding -> orbit -> reveal sequence
  useEffect(() => {
    if (visible) {
      setMounted(true);
      setExiting(false);
      setPhase('wordmark');
      setStatusIdx(0);
      setPrevStatusIdx(null);

      const tArc = window.setTimeout(() => setPhase('arc'), 120);
      const tExpand = window.setTimeout(() => setPhase('expanding'), 380);
      const tOrbit = window.setTimeout(() => setPhase('orbit'), 1150);
      const tReveal = window.setTimeout(() => setPhase('reveal'), 1350);

      return () => {
        window.clearTimeout(tArc);
        window.clearTimeout(tExpand);
        window.clearTimeout(tOrbit);
        window.clearTimeout(tReveal);
      };
    }

    if (mounted) {
      setExiting(true);
      const tUnmount = window.setTimeout(() => {
        setMounted(false);
        setExiting(false);
        setPhase('wordmark');
      }, 480);
      return () => window.clearTimeout(tUnmount);
    }
  }, [visible, mounted]);

  // Vertical slot-machine cycling of status title during orbit/reveal
  useEffect(() => {
    if (!mounted || exiting || (phase !== 'expanding' && phase !== 'orbit' && phase !== 'reveal')) {
      return;
    }
    const id = window.setInterval(() => {
      setStatusIdx((curr) => {
        setPrevStatusIdx(curr);
        return (curr + 1) % STATUS_LABELS.length;
      });
    }, 950);
    return () => window.clearInterval(id);
  }, [mounted, exiting, phase]);

  // Optional Escape key dismissal without cancelling the request
  useEffect(() => {
    if (!mounted || !onDismiss) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mounted, onDismiss]);

  const frames = useMemo(() => {
    return Array.from({ length: FRAME_COUNT }, (_, i) => {
      const isAccent = ACCENT_INDICES.has(i);
      const finalAngle = (i / FRAME_COUNT) * Math.PI * 2 - Math.PI / 2;
      // Tight low arc below center for emergent Stage 2
      const arcSpread = Math.PI * 0.72;
      const arcAngle = Math.PI / 2 + ((i / (FRAME_COUNT - 1)) - 0.5) * arcSpread;
      // Slight momentary mid-flight bunching before locking to even 12.86° spacing
      const unevenShift = ((i % 4) - 1.5) * 0.04;
      return { i, isAccent, finalAngle, arcAngle, unevenShift };
    });
  }, []);

  if (!mounted) return null;

  const isExpanded = phase === 'expanding' || phase === 'orbit' || phase === 'reveal';
  const showTriptych = phase === 'reveal';
  const showNavSiblings = phase !== 'wordmark';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Finding safest truck route"
      className={`yza-overlay fixed inset-0 z-50 overflow-hidden bg-black/65 text-white backdrop-blur-[2px] select-none ${
        exiting ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Layer 0: Full-bleed 3-panel vertical editorial filmstrip triptych */}
      <div
        className={`pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-700 ${
          showTriptych ? 'opacity-[0.18]' : 'opacity-0'
        }`}
      >
        <div
          className={`flex h-full w-[124%] ${
            showTriptych ? 'yza-triptych-pan' : ''
          }`}
        >
          {/* Panel 1: Crimson/scarlet atmospheric storm-front film grain */}
          <div
            className="relative h-full w-1/3 overflow-hidden"
            style={{
              background:
                'radial-gradient(ellipse at 35% 45%, #e6392e 0%, #991b1b 48%, #1c0505 100%)',
            }}
          >
            <svg viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice" className="h-full w-full opacity-40">
              {Array.from({ length: 18 }).map((_, idx) => (
                <path
                  key={idx}
                  d={`M -40 ${40 + idx * 44} C 120 ${10 + idx * 44}, 260 ${70 + idx * 44}, 440 ${30 + idx * 44}`}
                  fill="none"
                  stroke="#fff5f2"
                  strokeWidth={idx % 3 === 0 ? '1.1' : '0.45'}
                  opacity={idx % 3 === 0 ? '0.65' : '0.28'}
                />
              ))}
            </svg>
          </div>

          {/* Panel 2: High-contrast monochrome highway vanishing silhouette */}
          <div className="relative h-full w-1/3 overflow-hidden bg-gradient-to-b from-zinc-900 via-zinc-700 to-black">
            <svg viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
              <rect x="0" y="0" width="400" height="390" fill="#d4d4d8" opacity="0.22" />
              <path d="M0 390 L70 340 L145 375 L235 318 L325 365 L400 330 L400 800 L0 800 Z" fill="#09090b" />
              <path d="M198 390 L25 800 M202 390 L375 800" stroke="#ffffff" strokeWidth="1.6" opacity="0.7" />
              <line x1="200" y1="415" x2="200" y2="795" stroke="#ffffff" strokeWidth="2.2" strokeDasharray="18 26" opacity="0.45" />
            </svg>
          </div>

          {/* Panel 3: Dark monochrome topographic contour plate */}
          <div className="relative h-full w-1/3 overflow-hidden bg-gradient-to-b from-black via-zinc-900 to-zinc-950">
            <svg viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice" className="h-full w-full opacity-55">
              {Array.from({ length: 14 }).map((_, idx) => (
                <circle
                  key={idx}
                  cx="220"
                  cy="410"
                  r={40 + idx * 34}
                  fill="none"
                  stroke="#e4e4e7"
                  strokeWidth={idx % 4 === 0 ? '1' : '0.45'}
                  opacity={idx % 4 === 0 ? '0.6' : '0.28'}
                />
              ))}
              <line x1="0" y1="410" x2="400" y2="410" stroke="#ffffff" strokeWidth="0.6" opacity="0.25" />
              <line x1="220" y1="0" x2="220" y2="800" stroke="#ffffff" strokeWidth="0.6" opacity="0.25" />
            </svg>
          </div>
        </div>
      </div>

      {/* Subtle radial vignette keeping center wordmark pure and legible */}
      <div
        className="pointer-events-none fixed inset-0 z-[5]"
        style={{
          background:
            'radial-gradient(circle at center, rgba(0,0,0,0.58) 0%, rgba(0,0,0,0.22) 50%, rgba(0,0,0,0.52) 100%)',
        }}
      />

      {/* Layer 10: 28 upright sharp-cornered portrait frames orbiting clockwise */}
      <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
        <div
          className={`relative h-[min(80vh,80vw)] w-[min(80vh,80vw)] ${
            isExpanded ? 'yza-ring' : ''
          }`}
        >
          {frames.map(({ i, isAccent, finalAngle, arcAngle, unevenShift }) => {
            // Polar position inside container (center = 50%, 50%, radius up to 48% of 80vmin = 38.4vmin)
            let xPct = 50;
            let yPct = 66;
            let tileOpacity = 0;
            let tileScale = 0.72;
            const staggerMs = phase === 'arc' ? i * 14 : i * 24;

            if (phase === 'arc') {
              const showInArc = i < 12;
              xPct = 50 + Math.cos(arcAngle) * 18;
              yPct = 64 + Math.sin(arcAngle) * 11;
              tileOpacity = showInArc ? 0.92 : 0;
              tileScale = showInArc ? 0.85 : 0.65;
            } else if (phase === 'expanding') {
              const ang = finalAngle + unevenShift;
              xPct = 50 + Math.cos(ang) * 47.5;
              yPct = 50 + Math.sin(ang) * 47.5;
              tileOpacity = 1;
              tileScale = 1;
            } else if (phase === 'orbit' || phase === 'reveal') {
              xPct = 50 + Math.cos(finalAngle) * 47.5;
              yPct = 50 + Math.sin(finalAngle) * 47.5;
              tileOpacity = 1;
              tileScale = 1;
            }

            return (
              <div
                key={i}
                className="yza-thumb-pos absolute"
                style={{
                  left: `${xPct}%`,
                  top: `${yPct}%`,
                  opacity: tileOpacity,
                  transitionDelay: `${staggerMs}ms`,
                  transform: `translate(-50%, -50%) scale(${tileScale})`,
                }}
              >
                <div className={isExpanded ? 'yza-thumb-upright' : ''}>
                  <div
                    className={`h-[36px] w-[26px] overflow-hidden rounded-none md:h-[44px] md:w-[31px] ${
                      isAccent ? 'bg-[#d92d20]' : 'bg-zinc-950'
                    }`}
                  >
                    <svg
                      viewBox="0 0 32 44"
                      className="h-full w-full"
                      preserveAspectRatio="xMidYMid slice"
                    >
                      {renderPlateArtwork(i, isAccent)}
                    </svg>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Layer 20: Dead-center single-row minimalist typographic nav cluster */}
      <div className="pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2">
        <div className="flex items-center whitespace-nowrap font-sans text-[13px] font-medium leading-[1.05] tracking-[0.01em] text-white md:text-[14px]">
          <span className="font-semibold text-white">Spotter™</span>

          <div
            className={`flex items-center overflow-hidden transition-all duration-700 ${
              showNavSiblings ? 'ml-5 max-w-[460px] opacity-100 md:ml-7' : 'ml-0 max-w-0 opacity-0'
            }`}
            style={{ transitionTimingFunction: 'cubic-bezier(0.19, 1, 0.22, 1)' }}
          >
            {/* Slot-machine masked active step title with crisp 1px underline */}
            <span className="yza-slot-mask relative min-w-[92px] border-b border-white pb-[2px] text-white md:min-w-[104px]">
              {prevStatusIdx !== null && (
                <span
                  key={`prev-${prevStatusIdx}-${statusIdx}`}
                  className="yza-slot-exit absolute inset-x-0 top-0"
                >
                  {STATUS_LABELS[prevStatusIdx]}
                </span>
              )}
              <span key={`curr-${statusIdx}`} className="yza-slot-enter block">
                {STATUS_LABELS[statusIdx]}
              </span>
            </span>

            <span className="ml-5 text-white/40 md:ml-7">Corridors</span>
            <span className="ml-5 text-white/40 md:ml-7">Safety Engine</span>
          </div>
        </div>

        {/* Ultra-subtle route pair caption echoing editorial metadata */}
        {originLabel && destinationLabel && (
          <div
            className={`mt-3 text-center text-[11px] font-normal tracking-[0.03em] text-white/40 transition-opacity duration-700 ${
              showNavSiblings ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {originLabel} — {destinationLabel}
          </div>
        )}
      </div>
    </div>
  );
};
