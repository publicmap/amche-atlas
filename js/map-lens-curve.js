/**
 * The shape of the magnifying lens's glass (js/map-lens-warp.js): which
 * ground each distance from the lens's middle shows. Inside `flat` (a share
 * of the lens's radius) the ground is shown at the lens's magnification. Out
 * from there to the frame the magnification first falls slowly, by ratio,
 * then faster, the ground most squeezed close to the frame, and at the frame
 * it is back to the map's own scale, at the very place the map shows there.
 *
 * Distances are over the lens's radius; ground distances are on the main
 * map, over the lens's radius too. The band's curve is worked out here and
 * handed to the shader as a table (encode).
 */
export const CURVE_STEPS = 512;
const EASE = 2;
const PEAK = 6;
const BUMP_MAX = PEAK ** PEAK / (PEAK + 1) ** (PEAK + 1);

// u (0 to 1 across the band) to the band's slope when `squeeze` is the extra
// log-squeeze at its peak, PEAK / (PEAK + 1) of the way out.
function slopeAt(u, logMag, b, squeeze) {
    const fall = logMag * (1 - u ** EASE);
    const bump = (u ** PEAK * (1 - u)) / BUMP_MAX;
    return b * Math.exp(-fall + squeeze * bump);
}

function integrate(logMag, b, squeeze) {
    const sums = new Float64Array(CURVE_STEPS + 1);
    let prev = slopeAt(0, logMag, b, squeeze);
    for (let i = 1; i <= CURVE_STEPS; i++) {
        const next = slopeAt(i / CURVE_STEPS, logMag, b, squeeze);
        sums[i] = sums[i - 1] + (prev + next) / (2 * CURVE_STEPS);
        prev = next;
    }
    return sums;
}

export class LensCurve {
    constructor(mag, flat) {
        this.mag = mag;
        this.flat = flat;
        const g0 = flat / mag;
        const b = (1 - flat) / (1 - g0);
        const logMag = Math.log(mag);
        let lo = -30;
        let hi = 30;
        for (let i = 0; i < 40; i++) {
            const mid = (lo + hi) / 2;
            if (integrate(logMag, b, mid)[CURVE_STEPS] < 1) lo = mid;
            else hi = mid;
        }
        const sums = integrate(logMag, b, (lo + hi) / 2);
        const total = sums[CURVE_STEPS] || 1;
        this.values = sums.map((v) => g0 + ((1 - g0) * v) / total);
    }

    // The ground distance shown at distance t from the lens's middle.
    ground(t) {
        if (t <= this.flat) return t / this.mag;
        const x = (Math.min(t, 1) - this.flat) / (1 - this.flat) * CURVE_STEPS;
        const i = Math.min(Math.floor(x), CURVE_STEPS - 1);
        return this.values[i] + (this.values[i + 1] - this.values[i]) * (x - i);
    }

    // The distance from the lens's middle that shows ground distance g, out
    // past the frame for ground the lens does not reach.
    at(g) {
        if (g <= this.flat / this.mag) return g * this.mag;
        if (g >= 1) return g;
        let lo = 0;
        let hi = CURVE_STEPS;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (this.values[mid] < g) lo = mid;
            else hi = mid;
        }
        const span = this.values[hi] - this.values[lo] || 1;
        const x = lo + (g - this.values[lo]) / span;
        return this.flat + (x / CURVE_STEPS) * (1 - this.flat);
    }

    // The table as one row of RGBA texels, each value in 16 bits (R high,
    // G low), for the shader to read with NEAREST filtering.
    encode() {
        const bytes = new Uint8Array((CURVE_STEPS + 1) * 4);
        this.values.forEach((v, i) => {
            const n = Math.round(Math.max(0, Math.min(1, v)) * 65535);
            bytes[i * 4] = n >> 8;
            bytes[i * 4 + 1] = n & 255;
            bytes[i * 4 + 3] = 255;
        });
        return bytes;
    }
}
