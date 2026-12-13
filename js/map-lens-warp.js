/**
 * LensWarp - the glass of the magnifying lens (js/map-lens-control.js). A
 * WebGL pass shows the middle of the lens as the lens map draws it - 75% of
 * its radius at ×2 down to 20% at ×32 (flatFor) - and in the band
 * outside that squeezes the ground from there out to the lens's frame,
 * gently at first and most near the frame (js/map-lens-curve.js), so at the frame the lens shows what the map around it shows, at the
 * same place and scale, and the lens meets the map without a seam. The band
 * reads the lens map as far as it reaches (its stage is drawn a little larger
 * than the lens) and the main map's own picture under the lens beyond that.
 * Without WebGL the lens is flat.
 */
import { CURVE_STEPS, LensCurve } from './map-lens-curve.js';

const FLAT_AT_2X = 0.75;
const FLAT_AT_32X = 0.2;
const SPREAD = 1.25;

const VERTEX = `
attribute vec2 a_pos;
varying vec2 v_pos;
void main() {
    v_pos = a_pos;
    gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAGMENT = `
precision highp float;
uniform sampler2D u_lens;
uniform sampler2D u_main;
uniform sampler2D u_curve;
uniform float u_steps;
uniform float u_flat;
uniform float u_mag;
uniform float u_spread;
uniform vec3 u_backing;
varying vec2 v_pos;
float curveAt(float i) {
    vec4 c = texture2D(u_curve, vec2((i + 0.5) / (u_steps + 1.0), 0.5));
    return (c.r * 65280.0 + c.g * 255.0) / 65535.0;
}
float ground(float t) {
    if (t <= u_flat) return t / u_mag;
    float x = (min(t, 1.0) - u_flat) / (1.0 - u_flat) * u_steps;
    float i = min(floor(x), u_steps - 1.0);
    return mix(curveAt(i), curveAt(i + 1.0), x - i);
}
vec3 over(vec4 color) {
    return color.rgb + u_backing * (1.0 - color.a);
}
void main() {
    float t = length(v_pos);
    vec2 q = t > 0.0 ? v_pos * (ground(t) / t) : v_pos;
    q.y = -q.y;
    float reach = length(q) * u_mag;
    vec3 lens = over(texture2D(u_lens, 0.5 + 0.5 * q * u_mag / u_spread));
    vec3 base = over(texture2D(u_main, 0.5 + 0.5 * q));
    gl_FragColor = vec4(mix(lens, base, smoothstep(u_spread - 0.2, u_spread - 0.02, reach)), 1.0);
}`;

// The share of the lens's radius shown undistorted: the stronger the lens,
// the wider the band that bends the ground in to meet the map: 75% of the
// radius at ×2 down to 20% at ×32, evenly over the doublings between.
export function flatFor(mag) {
    const share = Math.min(Math.max((Math.log2(mag) - 1) / 4, 0), 1);
    return FLAT_AT_2X + (FLAT_AT_32X - FLAT_AT_2X) * share;
}

function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
}

function texture(gl, unit, filter = gl.LINEAR) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((p) => gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE));
    [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((p) => gl.texParameteri(gl.TEXTURE_2D, p, filter));
    return tex;
}

export class LensWarp {
    constructor(stage, circle, map) {
        this._stage = stage;
        this._circle = circle;
        this._map = map;
        this._mag = 2;
        this._flat = flatFor(2);
        this._curve = new LensCurve(this._mag, this._flat);
        this._lens = null;
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'map-lens-glass';
        this._crop = document.createElement('canvas');
        this._gl = this._setup();
        this._draw = () => this.draw();
        this._onMainRender = () => {
            this._copyMain();
            this.draw();
        };
        const size = `${this.ok ? SPREAD * 100 : 100}%`;
        stage.style.width = size;
        stage.style.height = size;
    }

    get ok() {
        return !!this._gl;
    }

    // The share of the radius shown undistorted, set by flatFor or, while
    // setFlat has given one, by hand.
    get flat() {
        return this._flat;
    }

    setMagnification(magnification) {
        this._mag = magnification;
        this._flat = this._manualFlat ?? flatFor(magnification);
        this._reshape();
    }

    setFlat(flat) {
        this._manualFlat = flat;
        this._flat = flat ?? flatFor(this._mag);
        this._reshape();
    }

    _reshape() {
        this._curve = new LensCurve(this._mag, this._flat);
        const gl = this._gl;
        if (gl) {
            gl.activeTexture(gl.TEXTURE2);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, CURVE_STEPS + 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this._curve.encode());
        }
        this.draw();
    }

    attach(lensMap) {
        this._lens = lensMap;
        if (!this.ok) return;
        this._backingRgb = this._backing();
        lensMap.getCanvas().after(this.canvas);
        lensMap.on('render', this._draw);
        this._map.on('render', this._onMainRender);
        this._map.triggerRepaint();
    }

    remove() {
        this._lens?.off('render', this._draw);
        this._map.off('render', this._onMainRender);
        this._lens = null;
        this.canvas.remove();
    }

    // The place on the ground shown at `point`, a point in the lens map's
    // container where the pointer is.
    toGround(point) {
        const { x, y, radius } = this._middle();
        const dx = point.x - x;
        const dy = point.y - y;
        const t = Math.hypot(dx, dy) / radius;
        if (!this.ok || t <= this._flat) return this._lens.unproject([point.x, point.y]);
        const k = (this._curve.ground(t) * radius) / Math.hypot(dx, dy);
        const middle = this._mainMiddle();
        return this._map.unproject([middle.x + dx * k, middle.y + dy * k]);
    }

    // How far a thing on the main map at `point` (its canvas pixels) moves
    // to sit where the lens shows its place, or null when its place is not
    // under the lens or the lens does not show it.
    lift(point) {
        const middle = this._mainMiddle();
        const radius = this._circle.clientWidth / 2;
        const dx = point.x - middle.x;
        const dy = point.y - middle.y;
        const g = Math.hypot(dx, dy) / radius;
        if (g >= 1) return null;
        const t = this.ok ? this._curve.at(g) : g * this._mag;
        if (t >= 1) return null;
        const k = g > 0 ? t / g - 1 : 0;
        return [dx * k, dy * k];
    }

    _middle() {
        const container = this._lens.getContainer();
        return {
            x: container.clientWidth / 2,
            y: container.clientHeight / 2,
            radius: this._circle.clientWidth / 2
        };
    }

    // The lens's middle in the main map's canvas pixels (CSS).
    _mainMiddle() {
        const circle = this._circle.getBoundingClientRect();
        const canvas = this._map.getCanvas().getBoundingClientRect();
        return {
            x: circle.left + circle.width / 2 - canvas.left,
            y: circle.top + circle.height / 2 - canvas.top
        };
    }

    // The main map's picture under the lens, taken while it is still there
    // (as the main map renders it).
    _copyMain() {
        if (!this._lens) return;
        const source = this._map.getCanvas();
        const ratio = source.width / (source.clientWidth || 1);
        const radius = this._circle.clientWidth / 2;
        const { x, y } = this._mainMiddle();
        const side = Math.max(1, Math.round(radius * 2 * ratio));
        if (this._crop.width !== side) {
            this._crop.width = side;
            this._crop.height = side;
        }
        const ctx = this._crop.getContext('2d');
        ctx.clearRect(0, 0, side, side);
        ctx.drawImage(source, (x - radius) * ratio, (y - radius) * ratio, side, side, 0, 0, side, side);
        const gl = this._gl;
        gl.activeTexture(gl.TEXTURE1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this._crop);
    }

    // The lens's own background, which shows through the lens map where it
    // is not opaque.
    _backing() {
        const color = getComputedStyle(this._circle).backgroundColor;
        const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) || []).map(Number);
        return [r / 255, g / 255, b / 255];
    }

    _setup() {
        try {
            const gl = this.canvas.getContext('webgl', { alpha: false, antialias: false });
            if (!gl) return null;
            const program = gl.createProgram();
            gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
            gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
            gl.useProgram(program);
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
            const pos = gl.getAttribLocation(program, 'a_pos');
            gl.enableVertexAttribArray(pos);
            gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            texture(gl, 2, gl.NEAREST);
            texture(gl, 1);
            texture(gl, 0);
            const names = ['u_lens', 'u_main', 'u_curve', 'u_steps', 'u_flat', 'u_mag', 'u_spread', 'u_backing'];
            this._uniforms = names.reduce((all, name) => ({ ...all, [name]: gl.getUniformLocation(program, name) }), {});
            gl.uniform1i(this._uniforms.u_lens, 0);
            gl.uniform1i(this._uniforms.u_main, 1);
            gl.uniform1i(this._uniforms.u_curve, 2);
            gl.uniform1f(this._uniforms.u_steps, CURVE_STEPS);
            gl.uniform1f(this._uniforms.u_spread, SPREAD);
            return gl;
        } catch (err) {
            console.warn('[lens] flat lens, no WebGL glass', err);
            return null;
        }
    }

    draw() {
        const gl = this._gl;
        const lens = this._lens;
        if (!gl || !lens) return;
        const { x, y, radius } = this._middle();
        const ratio = window.devicePixelRatio || 1;
        const px = Math.round(radius * 2 * ratio);
        if (this.canvas.width !== px) {
            this.canvas.width = px;
            this.canvas.height = px;
        }
        Object.assign(this.canvas.style, {
            width: `${radius * 2}px`,
            height: `${radius * 2}px`,
            left: `${x - radius}px`,
            top: `${y - radius}px`
        });
        gl.viewport(0, 0, px, px);
        gl.activeTexture(gl.TEXTURE0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, lens.getCanvas());
        gl.uniform1f(this._uniforms.u_mag, this._mag);
        gl.uniform1f(this._uniforms.u_flat, this._flat);
        gl.uniform3fv(this._uniforms.u_backing, this._backingRgb);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
}
