// The film, shot by shot. Places are metres on the table: x right, y up, z towards the person,
// measured from the middle of the model. Times are seconds.
const S = (a, b, t) => { const f = Math.min(1, Math.max(0, (t - a) / (b - a))); return f * f * f * (f * (f * 6 - 15) + 10); };
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
const cam = (e0, l0, e1, l1, a, b) => t => { const f = S(a, b, t); return { eye: mix(e0, e1, f), look: mix(l0, l1, f) }; };
const DOWN = { fingers: [-0.68, -0.4, -0.62], palm: [0, -0.85, 0.55] };
const WIDE = [[-0.1, 0.64, 1.12], [0.02, 0.02, 0.06]];

export const SHOTS = {
  // one finger takes the slider from 1948 to today
  slide: {
    duration: 14, fov: 0.78, year: 1948,
    camera: cam([-0.34, 0.5, 1.05], [-0.08, 0.02, 0.1], ...WIDE, 2, 12),
    hand: (t, at) => {
      const year = 1948 + 78 * (0.82 * S(1.9, 11.4, t) + 0.18 * Math.min(1, Math.max(0, (t - 1.9) / 9.5)));
      const k = Math.max(1 - S(0.3, 1.5, t), S(12.1, 13.2, t)); if (t < 0.3 || t > 13.2) return null;
      const [x, y, z] = at.year(year); return { tip: [x + 0.12 * k, y + 0.16 * k, z + 0.4 * k], ...DOWN };
    },
  },
  // down at harbour level while the towers arrive
  rise: {
    card: false, duration: 5.6, fov: 0.7, year: 1982, years: t => 1982 + 24 * Math.min(1, Math.max(0, (t - 0.1) / 5.2)),
    camera: cam([-0.4, 0.14, 0.6], [-0.16, 0.06, -0.1], [-0.02, 0.16, 0.62], [-0.06, 0.06, -0.1], -1.5, 7),
  },
  // touch a tower and it says what it is
  name: {
    card: false, duration: 5, fov: 0.7, year: 2026,
    camera: cam([0.0, 0.34, 0.68], [-0.14, 0.11, 0.05], [0.06, 0.32, 0.62], [-0.14, 0.12, 0.05], -1, 6),
    hand: (t, at) => {
      const k = Math.max(1 - S(0, 1.1, t), S(2.6, 3.8, t)); if (t > 3.8) return null;
      const [x, y, z] = at.building('Two International Finance Centre', 0.62); return { tip: [x + 0.1 * k, y + 0.02 * k, z + 0.4 * k], fingers: [-0.3, -0.1, -1], palm: [0.0, -1, 0.1] };
    },
  },
  // the live traffic along the waterfront
  traffic: {
    card: false, duration: 4.6, fov: 0.6, year: 2026,
    camera: cam([0.3, 0.17, 0.58], [0.06, 0.02, 0.22], [0.16, 0.16, 0.56], [-0.06, 0.02, 0.22], -1, 5.6),
  },
  end: {
    duration: 5, fov: 0.78, year: 2026, end: 1.0,
    camera: cam(...WIDE, [-0.16, 0.7, 1.24], [-0.06, 0.06, 0.06], -0.5, 4),
  },
};
