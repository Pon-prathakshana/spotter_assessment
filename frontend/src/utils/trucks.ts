import type { TruckTypeId } from '../types/routing';

export interface TruckProfile {
  id: TruckTypeId;
  name: string;
  shortName: string;
  defaultWeightLbs: number;
  cabColor: string;
  cabDarkColor: string;
  trailerColor: string;
  accentColor: string;
  crosswindFactor: number;
  note: string;
}

export const TRUCK_PROFILES: TruckProfile[] = [
  {
    id: 'semi_van',
    name: "53' Dry Van Semi",
    shortName: 'Dry Van',
    defaultWeightLbs: 36000,
    cabColor: '#0ea5e9',
    cabDarkColor: '#0369a1',
    trailerColor: '#f1f5f9',
    accentColor: '#0284c7',
    crosswindFactor: 1.15,
    note: 'High-profile 18-wheeler',
  },
  {
    id: 'reefer',
    name: 'Reefer Rig',
    shortName: 'Reefer',
    defaultWeightLbs: 42000,
    cabColor: '#2563eb',
    cabDarkColor: '#1e40af',
    trailerColor: '#e0f2fe',
    accentColor: '#06b6d4',
    crosswindFactor: 1.12,
    note: 'Refrigerated box trailer',
  },
  {
    id: 'flatbed',
    name: 'Heavy Flatbed',
    shortName: 'Flatbed',
    defaultWeightLbs: 45000,
    cabColor: '#f59e0b',
    cabDarkColor: '#b45309',
    trailerColor: '#64748b',
    accentColor: '#ea580c',
    crosswindFactor: 0.85,
    note: 'Low-profile strapped freight',
  },
  {
    id: 'tanker',
    name: 'Liquid Tanker',
    shortName: 'Tanker',
    defaultWeightLbs: 48000,
    cabColor: '#8b5cf6',
    cabDarkColor: '#5b21b6',
    trailerColor: '#cbd5e1',
    accentColor: '#6366f1',
    crosswindFactor: 0.98,
    note: 'Surge-sensitive cylindrical tank',
  },
  {
    id: 'box_truck',
    name: "26' Box Truck",
    shortName: 'Box Truck',
    defaultWeightLbs: 18000,
    cabColor: '#10b981',
    cabDarkColor: '#047857',
    trailerColor: '#f8fafc',
    accentColor: '#059669',
    crosswindFactor: 1.2,
    note: 'Lighter high-sail straight truck',
  },
];

export function getTruckProfile(id: TruckTypeId): TruckProfile {
  return TRUCK_PROFILES.find((t) => t.id === id) ?? TRUCK_PROFILES[0];
}

export function computeRigStabilityStatus(
  profile: TruckProfile,
  windMph: number,
  loadWeightLbs: number,
): { label: string; colorClass: string } {
  // High-profile + light payload is especially susceptible to crosswind blowover
  const weightPenalty = loadWeightLbs < 20000 ? 1.25 : loadWeightLbs > 40000 ? 1.08 : 1.0;
  const effectiveWind = windMph * profile.crosswindFactor * weightPenalty;

  if (effectiveWind >= 50) {
    return { label: 'Critical Rollover Risk', colorClass: 'text-fuchsia-300' };
  }
  if (effectiveWind >= 38) {
    return { label: 'High Crosswind Sway', colorClass: 'text-orange-300' };
  }
  if (effectiveWind >= 26) {
    return { label: 'Moderate Buffeting', colorClass: 'text-amber-300' };
  }
  return { label: 'Stable Tracking', colorClass: 'text-emerald-300' };
}

function drawWheelPair(ctx: CanvasRenderingContext2D, y: number, halfWidth: number) {
  ctx.fillStyle = '#090d16';
  ctx.fillRect(80 - halfWidth - 4, y, 5, 11);
  ctx.fillRect(80 + halfWidth - 1, y, 5, 11);
}

/**
 * Render a realistic 160x160 top-down 3D-shaded truck sprite (pointing North / 0 deg)
 * with headlights, mirrors, exhaust stacks, tires, and rig-specific trailer details.
 */
export function buildTruckSpriteImageData(profile: TruckProfile): ImageData {
  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = 80;

  // Soft headlight projection cone ahead of the cab
  const beamGrad = ctx.createLinearGradient(cx, 26, cx, 0);
  beamGrad.addColorStop(0, 'rgba(254, 240, 138, 0.42)');
  beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(cx - 12, 26);
  ctx.lineTo(cx - 28, 2);
  ctx.lineTo(cx + 28, 2);
  ctx.lineTo(cx + 12, 26);
  ctx.closePath();
  ctx.fill();

  // Drop shadow for the whole rig
  ctx.save();
  ctx.shadowColor = 'rgba(2, 6, 23, 0.72)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 5;

  if (profile.id === 'box_truck') {
    // Tires
    drawWheelPair(ctx, 50, 16);
    drawWheelPair(ctx, 108, 17);

    // Cargo Box
    const boxGrad = ctx.createLinearGradient(cx - 18, 0, cx + 18, 0);
    boxGrad.addColorStop(0, '#cbd5e1');
    boxGrad.addColorStop(0.2, profile.trailerColor);
    boxGrad.addColorStop(0.8, profile.trailerColor);
    boxGrad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = boxGrad;
    ctx.beginPath();
    ctx.roundRect(cx - 18, 56, 36, 70, 4);
    ctx.fill();

    // Cab
    const cabGrad = ctx.createLinearGradient(cx - 15, 0, cx + 15, 0);
    cabGrad.addColorStop(0, profile.cabDarkColor);
    cabGrad.addColorStop(0.5, profile.cabColor);
    cabGrad.addColorStop(1, profile.cabDarkColor);
    ctx.fillStyle = cabGrad;
    ctx.beginPath();
    ctx.roundRect(cx - 15, 32, 30, 26, 6);
    ctx.fill();
  } else {
    // Semi-tractor steer, drive, and trailer tandem tires
    drawWheelPair(ctx, 32, 16);
    drawWheelPair(ctx, 56, 17);
    drawWheelPair(ctx, 70, 17);
    drawWheelPair(ctx, 118, 18);
    drawWheelPair(ctx, 132, 18);

    // Fifth-wheel chassis bridge
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx - 9, 54, 18, 16);

    // Tractor Sleeper Cab with aerodynamic fairing & metallic shading
    const cabGrad = ctx.createLinearGradient(cx - 16, 0, cx + 16, 0);
    cabGrad.addColorStop(0, profile.cabDarkColor);
    cabGrad.addColorStop(0.45, profile.cabColor);
    cabGrad.addColorStop(1, profile.cabDarkColor);
    ctx.fillStyle = cabGrad;
    ctx.beginPath();
    ctx.roundRect(cx - 16, 22, 32, 38, 7);
    ctx.fill();

    // Hood taper
    ctx.fillStyle = profile.cabColor;
    ctx.beginPath();
    ctx.roundRect(cx - 13, 18, 26, 12, 5);
    ctx.fill();

    // Trailer Body (53' style)
    if (profile.id === 'tanker') {
      // Cylindrical stainless steel tanker with specular highlight
      const tankGrad = ctx.createLinearGradient(cx - 16, 0, cx + 16, 0);
      tankGrad.addColorStop(0, '#64748b');
      tankGrad.addColorStop(0.32, '#f8fafc');
      tankGrad.addColorStop(0.55, '#cbd5e1');
      tankGrad.addColorStop(1, '#475569');
      ctx.fillStyle = tankGrad;
      ctx.beginPath();
      ctx.roundRect(cx - 16, 62, 32, 84, 14);
      ctx.fill();
    } else if (profile.id === 'flatbed') {
      // Industrial flatbed deck
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(cx - 18, 62, 36, 84, 3);
      ctx.fill();
    } else {
      // Dry van / Reefer box with beveled roof shading
      const roofGrad = ctx.createLinearGradient(cx - 18, 0, cx + 18, 0);
      roofGrad.addColorStop(0, '#cbd5e1');
      roofGrad.addColorStop(0.15, profile.trailerColor);
      roofGrad.addColorStop(0.85, profile.trailerColor);
      roofGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = roofGrad;
      ctx.beginPath();
      ctx.roundRect(cx - 18, 62, 36, 84, 3);
      ctx.fill();
    }
  }
  ctx.restore();

  // Crisp non-shadow details on top
  const cabTop = profile.id === 'box_truck' ? 32 : 18;

  // Side mirrors
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(cx - 21, cabTop + 10, 5, 3);
  ctx.fillRect(cx + 16, cabTop + 10, 5, 3);

  // Windshield & visor
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(cx - 12, cabTop + 7, 24, 8, 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(125, 211, 252, 0.35)';
  ctx.fillRect(cx - 9, cabTop + 8, 10, 3);

  // Cab roof fairing / spoiler
  if (profile.id !== 'box_truck') {
    ctx.fillStyle = profile.cabDarkColor;
    ctx.beginPath();
    ctx.roundRect(cx - 13, 38, 26, 18, 4);
    ctx.fill();

    // Dual chrome exhaust stacks
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(cx - 17, 46, 3, 7);
    ctx.fillRect(cx + 14, 46, 3, 7);
  }

  // Trailer roof/deck details
  if (profile.id === 'semi_van' || profile.id === 'reefer') {
    // Structural roof ribs
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 1;
    for (let y = 72; y <= 138; y += 11) {
      ctx.beginPath();
      ctx.moveTo(cx - 16, y);
      ctx.lineTo(cx + 16, y);
      ctx.stroke();
    }
    // Brand accent stripes
    ctx.fillStyle = profile.accentColor;
    ctx.fillRect(cx - 17, 64, 2.5, 80);
    ctx.fillRect(cx + 14.5, 64, 2.5, 80);

    // Reefer front cooling unit
    if (profile.id === 'reefer') {
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.roundRect(cx - 12, 59, 24, 7, 2);
      ctx.fill();
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(cx - 7, 61, 14, 3);
    }
  } else if (profile.id === 'flatbed') {
    // Timber & steel coil cargo with orange tie-down straps
    ctx.fillStyle = '#d97706';
    ctx.fillRect(cx - 14, 70, 28, 32);
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.roundRect(cx - 11, 110, 22, 24, 5);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    for (const sy of [76, 88, 98, 116, 128]) {
      ctx.fillRect(cx - 18, sy, 36, 2);
    }
  } else if (profile.id === 'tanker') {
    // Dome hatches & safety bands
    ctx.fillStyle = '#475569';
    for (const hy of [76, 102, 128]) {
      ctx.beginPath();
      ctx.arc(cx, hy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = profile.accentColor;
    ctx.fillRect(cx - 15, 88, 30, 3);
    ctx.fillRect(cx - 15, 115, 30, 3);
  } else if (profile.id === 'box_truck') {
    ctx.fillStyle = profile.accentColor;
    ctx.fillRect(cx - 17, 58, 2.5, 66);
    ctx.fillRect(cx + 14.5, 58, 2.5, 66);
  }

  // Headlights
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(cx - 12, cabTop, 4, 2.5);
  ctx.fillRect(cx + 8, cabTop, 4, 2.5);

  // Red taillights on rear bumper
  const rearY = profile.id === 'box_truck' ? 124 : 144;
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(cx - 15, rearY, 5, 2.5);
  ctx.fillRect(cx + 10, rearY, 5, 2.5);

  return ctx.getImageData(0, 0, size, size);
}
