/**
 * Geometri roda (PRD 9.3). Semua ukuran dalam px CSS, titik pusat roda = (0, 0).
 * Sudut dalam derajat: 0° = atas, bertambah searah jarum jam.
 */

export const HUB_R = 44; // Ø 88
export const RING_IN = 48; // Ø 96
export const RING_OUT = 150; // Ø 300
export const SUB_IN = 154;
export const SUB_OUT = 220; // Ø 440
export const GAP = 4;
/** Lebar busur per sub-irisan; busur cincin kedua = jumlah anak × nilai ini. */
export const SUB_SLICE_DEG = 38;
/** Ruang yang dibutuhkan di sekitar pusat roda, termasuk tooltip di bawahnya. */
export const WHEEL_EXTENT = SUB_OUT + 8;

export interface Arc {
  start: number;
  end: number;
}

const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;

export function polar(r: number, deg: number): [number, number] {
  return [r * Math.cos(rad(deg)), r * Math.sin(rad(deg))];
}

/** Sudut titik (x, y) relatif pusat, 0–360 dengan 0° di atas. */
export function angleOf(x: number, y: number): number {
  const deg = (Math.atan2(y, x) * 180) / Math.PI + 90;
  return (deg + 360) % 360;
}

/** Busur irisan utama ke-i dari n; irisan pertama berpusat di atas. */
export function mainArc(i: number, n: number): Arc {
  const span = 360 / n;
  const start = i * span - span / 2;
  return { start, end: start + span };
}

/** Busur cincin kedua untuk anak-anak dari irisan induk, berpusat di tengah busur induk. */
export function subArcs(parent: Arc, count: number): Arc[] {
  const mid = (parent.start + parent.end) / 2;
  const total = count * SUB_SLICE_DEG;
  const start = mid - total / 2;
  return Array.from({ length: count }, (_, k) => ({
    start: start + k * SUB_SLICE_DEG,
    end: start + (k + 1) * SUB_SLICE_DEG,
  }));
}

/**
 * Path SVG satu irisan donat dengan celah selebar GAP yang sejajar
 * (offset sudut berbeda di jari-jari dalam dan luar).
 */
export function slicePath(arc: Arc, rIn: number, rOut: number, gap = GAP): string {
  const span = arc.end - arc.start;
  if (span >= 359.9) {
    // Satu irisan penuh: dua setengah lingkaran.
    return [
      `M ${polar(rOut, 0)} A ${rOut} ${rOut} 0 1 1 ${polar(rOut, 180)} A ${rOut} ${rOut} 0 1 1 ${polar(rOut, 0)}`,
      `M ${polar(rIn, 0)} A ${rIn} ${rIn} 0 1 0 ${polar(rIn, 180)} A ${rIn} ${rIn} 0 1 0 ${polar(rIn, 0)} Z`,
    ].join(" ");
  }
  const offOut = (Math.asin(gap / 2 / rOut) * 180) / Math.PI;
  const offIn = (Math.asin(gap / 2 / rIn) * 180) / Math.PI;
  const large = span - 2 * offOut > 180 ? 1 : 0;
  const p1 = polar(rOut, arc.start + offOut);
  const p2 = polar(rOut, arc.end - offOut);
  const p3 = polar(rIn, arc.end - offIn);
  const p4 = polar(rIn, arc.start + offIn);
  return `M ${p1} A ${rOut} ${rOut} 0 ${large} 1 ${p2} L ${p3} A ${rIn} ${rIn} 0 ${large} 0 ${p4} Z`;
}

/** Path busur terbuka di jari-jari r (untuk indikator tunggu ▸). */
export function arcPath(arc: Arc, r: number): string {
  const large = arc.end - arc.start > 180 ? 1 : 0;
  return `M ${polar(r, arc.start)} A ${r} ${r} 0 ${large} 1 ${polar(r, arc.end)}`;
}

export function midAngle(arc: Arc): number {
  return (arc.start + arc.end) / 2;
}

/** Apakah sudut `deg` (0–360) jatuh di dalam busur (yang boleh negatif atau > 360)? */
export function inArc(deg: number, arc: Arc): boolean {
  for (const d of [deg - 360, deg, deg + 360]) {
    if (d >= arc.start && d < arc.end) return true;
  }
  return false;
}

export type Hit =
  | { zone: "hub" }
  | { zone: "outside" }
  | { zone: "main"; index: number }
  | { zone: "sub"; index: number; child: number };

/**
 * Tentukan bagian roda di bawah titik (x, y) relatif pusat.
 * `openGroup` = indeks irisan yang cincin keduanya sedang terbuka.
 * Celah antar irisan dihitung sebagai irisan terdekat agar tidak ada titik mati.
 */
export function hitTest(
  x: number,
  y: number,
  sliceCount: number,
  openGroup: { index: number; childCount: number } | null,
): Hit {
  const r = Math.hypot(x, y);
  if (r <= HUB_R + 2) return { zone: "hub" };
  const deg = angleOf(x, y);

  if (openGroup && r > RING_OUT + 2 && r <= SUB_OUT + 16) {
    const arcs = subArcs(mainArc(openGroup.index, sliceCount), openGroup.childCount);
    const child = arcs.findIndex((a) => inArc(deg, a));
    if (child >= 0) return { zone: "sub", index: openGroup.index, child };
  }
  if (r <= RING_OUT + 2 || (r <= SUB_IN && sliceCount > 0)) {
    for (let i = 0; i < sliceCount; i++) {
      if (inArc(deg, mainArc(i, sliceCount))) return { zone: "main", index: i };
    }
  }
  return { zone: "outside" };
}

/** Geser pusat roda supaya seluruh roda (termasuk cincin kedua & tooltip) muat di area w×h. */
export function clampCenter(x: number, y: number, w: number, h: number): { x: number; y: number } {
  const pad = WHEEL_EXTENT;
  const bottomPad = WHEEL_EXTENT + 36; // tooltip
  return {
    x: Math.min(Math.max(x, pad), Math.max(pad, w - pad)),
    y: Math.min(Math.max(y, pad), Math.max(pad, h - bottomPad)),
  };
}
