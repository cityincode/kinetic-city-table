// The model: Central to The Peak, true to scale in all directions, 3.0 by 2.64 km.
// Inside `object` one unit is one real metre. The harbour (north) faces the person, along +z.
import * as THREE from 'three';

export const FIRST = 1948, LAST = 2026;
const DEEP = -60, APRON = 190, APRON_Y = -38;          // base block and the year ruler in front of it
const HOUSE = { night: '#0E1A2B', night_hi: '#17283F', night_lo: '#08111D', storm: '#6C7480', storm_hi: '#9AA1AB', paper: '#EDEAE2', magenta: '#E2367A', cyan: '#29C4D6', cyan_lo: '#16707C' };
const C = Object.fromEntries(Object.entries(HOUSE).map(([k, v]) => [k, new THREE.Color(v)]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------------------------------------------------------------- buildings
function buildingMesh(city, uniforms) {
  const pos = [], nor = [], info = [], up = [], list = [];
  city.buildings.forEach(([flat, low, base, top, year, name], id) => {
    const p = []; for (let i = 0; i < flat.length; i += 2) p.push(new THREE.Vector2(flat[i] / 10, flat[i + 1] / 10));
    if (THREE.ShapeUtils.area(p) < 0) p.reverse();
    const L = low / 10, B = base / 10, T = top / 10;
    const put = (x, y, n, isTop) => { pos.push(x, y, isTop ? T : L); nor.push(...n); info.push(year, id); up.push(B, T, isTop ? 1 : 0); };
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, n = [(b.y - a.y) / l, -(b.x - a.x) / l, 0];
      put(a.x, a.y, n, 0); put(b.x, b.y, n, 0); put(b.x, b.y, n, 1); put(a.x, a.y, n, 0); put(b.x, b.y, n, 1); put(a.x, a.y, n, 1);
    }
    for (const t of THREE.ShapeUtils.triangulateShape(p, [])) for (const k of t) put(p[k].x, p[k].y, [0, 0, 1], 1);
    const xs = p.map(q => q.x), ys = p.map(q => q.y);
    list.push({ id, p, year, low: L, base: B, top: T, name: name < 0 ? '' : city.names[name], x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
  });
  const g = new THREE.BufferGeometry();
  for (const [k, v, n] of [['position', pos, 3], ['normal', nor, 3], ['aInfo', info, 2], ['aUp', up, 3]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v), n));
  const m = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uPaper: { value: C.paper }, uStorm: { value: C.storm }, uHigh: { value: C.storm_hi }, uNight: { value: C.night }, uMagenta: { value: C.magenta }, uCyan: { value: C.cyan } },
    vertexShader: `attribute vec2 aInfo; attribute vec3 aUp; uniform float uYear, uPick;
      varying vec3 vN; varying float vH, vZ, vNew, vKnown, vPick; varying vec2 vXY;
      void main(){
        float known = step(1.0, aInfo.x), age = uYear - aInfo.x;
        float g = known < 0.5 ? 1.0 : clamp(age + 1.0, 0.0, 1.0);          // rises during the year of its permit
        g = g * g * (3.0 - 2.0 * g);
        vec3 p = position; if (aUp.z > 0.5) p.z = mix(aUp.x - 3.0, aUp.y, g);
        if (g <= 0.0) p.z = -60.0;                                          // not built yet
        vN = normal; vZ = p.z - aUp.x; vH = aUp.y - aUp.x; vXY = p.xy; vKnown = known;
        vNew = known * (1.0 - smoothstep(0.5, 4.0, age)); vPick = 1.0 - step(0.5, abs(aInfo.y - uPick));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform vec3 uPaper, uStorm, uHigh, uNight, uMagenta, uCyan; varying vec3 vN; varying float vH, vZ, vNew, vKnown, vPick; varying vec2 vXY;
      void main(){
        float roof = step(0.5, vN.z), lit = dot(normalize(vN.xy + 1e-5), normalize(vec2(-0.55, 0.83))) * 0.5 + 0.5;
        vec3 wall = mix(uStorm * 0.62, uHigh, lit);
        wall *= mix(0.45, 1.0, smoothstep(-4.0, 60.0, vZ));                  // darker down in the streets
        float f = vZ / 12.0, w = fwidth(f);                                  // a line every three or four floors
        wall = mix(wall, uPaper, 0.30 * (1.0 - smoothstep(0.06, 0.06 + w, abs(fract(f) - 0.5) * 2.0)) * (1.0 - smoothstep(0.25, 0.8, w)));
        vec3 col = mix(wall, uPaper * mix(0.62, 1.0, smoothstep(0.0, 120.0, vZ)), roof);
        col = mix(mix(col, uNight, 0.55), col, vKnown);                      // no permit on record: quieter
        float shade = mix(0.55 + 0.45 * lit, 1.0, roof);
        col = mix(col, uMagenta * shade, vNew); col = mix(col, uCyan * shade, vPick);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  return { mesh, list };
}

// ---------------------------------------------------------------- ground, harbour and the cut sides
function groundMesh(city) {
  const { step, nx, ny, dm } = city.ground, [X0, , Y0] = city.box, g = new THREE.BufferGeometry(), pos = [], idx = [], side = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pos.push(X0 + i * step, Y0 + j * step, dm[j * nx + i] / 10);
  for (let i = 0; i < nx * ny; i++) side.push(0);
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; idx.push(a, a + 1, a + nx, a + 1, a + nx + 1, a + nx); }
  const edge = cells => { for (let k = 0; k < cells.length - 1; k++) {
    const n = pos.length / 3;
    for (const c of [cells[k], cells[k + 1]]) { const p = pos.slice(c * 3, c * 3 + 3); pos.push(...p, p[0], p[1], DEEP); side.push(1, 1); }
    idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  } };
  const row = j => [...Array(nx).keys()].map(i => j * nx + i), col = i => [...Array(ny).keys()].map(j => j * nx + i);
  edge(row(0)); edge(row(ny - 1).reverse()); edge(col(0).reverse()); edge(col(nx - 1));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aSide', new THREE.BufferAttribute(new Float32Array(side), 1));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uNight: { value: C.night }, uHigh: { value: C.night_hi }, uLow: { value: C.night_lo }, uStorm: { value: C.storm }, uShore: { value: C.cyan } },
    vertexShader: `attribute float aSide; varying vec3 vP, vN; varying float vSide; void main(){ vP = position; vN = normal; vSide = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uNight, uHigh, uLow, uStorm, uShore; varying vec3 vP, vN; varying float vSide;
      float line(float v, float gap){ float f = v / gap, w = max(fwidth(f), 1e-4); return 1.0 - smoothstep(0.0, 1.4 * w, abs(fract(f - 0.5) - 0.5)); }
      void main(){
        float sun = clamp(dot(normalize(vN), normalize(vec3(-0.5, 0.6, 0.75))), 0.0, 1.0);
        vec3 land = mix(uNight * 0.9, uHigh * 1.9, sun * 0.85);
        land = mix(land, uStorm, 0.35 * line(vP.z, 50.0) * smoothstep(20.0, 40.0, vP.z));
        float w = max(fwidth(vP.z), 0.02), sea = 1.0 - smoothstep(1.0, 1.0 + w, vP.z);
        vec3 col = mix(land, uLow, sea);
        col = mix(col, uShore, 0.8 * (1.0 - smoothstep(0.0, 2.0 * w + 0.15, abs(vP.z - 1.2))) * step(vP.z, 3.5));
        if (vSide > 0.5) col = mix(uLow, uHigh, 0.5 * smoothstep(-60.0, 200.0, vP.z));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(g, m);
}

// ---------------------------------------------------------------- roads, and cars that follow them
function roadMesh(city, height) {
  const pos = [], idx = [];
  for (const [rank, layer, , flat] of city.roads) {
    const w = [0, 4, 6, 9][rank], p = []; for (let i = 0; i < flat.length; i += 2) p.push([flat[i] / 10, flat[i + 1] / 10]);
    for (let k = 0; k < p.length - 1; k++) {
      const [ax, ay] = p[k], [bx, by] = p[k + 1], l = Math.hypot(bx - ax, by - ay); if (l < 0.5) continue;
      const nx = -(by - ay) / l * w, ny = (bx - ax) / l * w, parts = Math.ceil(l / 15);
      for (let q = 0; q <= parts; q++) {
        const x = ax + (bx - ax) * q / parts, y = ay + (by - ay) * q / parts, z = height(x, y) + 2.5 + layer * 6, n = pos.length / 3;
        pos.push(x + nx, y + ny, z, x - nx, y - ny, z); if (q) idx.push(n - 2, n - 1, n, n - 1, n + 1, n);
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: C.storm.clone().lerp(C.night, 0.45), side: THREE.DoubleSide }));
}

class Traffic {
  constructor(city, height, max = 1500) {
    this.paths = city.drives.map(([rank, one, flat]) => {
      const p = []; for (let i = 0; i < flat.length; i += 2) p.push([flat[i] / 10, flat[i + 1] / 10]);
      const at = [0]; for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
      return { p, at, length: at.at(-1), rank, one };
    });
    const weigh = this.paths.map(q => q.length * q.rank ** 1.6), total = weigh.reduce((a, b) => a + b);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.cars = Array.from({ length: max }, () => {
      let r = rnd() * total, i = 0; while (r > weigh[i] && i < weigh.length - 1) r -= weigh[i++];
      const path = this.paths[i]; return { path, s: rnd() * path.length, k: 1, back: !path.one && rnd() < 0.5, v: (30 + 16 * rnd()) * (0.6 + 0.2 * path.rank) };
    });
    this.height = height; this.amount = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(16, 7, 6), new THREE.MeshBasicMaterial({ color: C.cyan }), max);
    this.mesh.frustumCulled = false; this.m = new THREE.Matrix4();
  }
  update(dt, amount) {
    this.amount += (amount - this.amount) * Math.min(1, dt * 2);
    const n = Math.round(this.amount * this.cars.length), e = this.m.elements; this.mesh.count = n; this.mesh.visible = n > 0;
    for (let i = 0; i < n; i++) {
      const c = this.cars[i], { p, at, length } = c.path;
      c.s += c.v * dt; if (c.s >= length) { c.s -= length; c.k = 1; }
      const s = c.back ? length - c.s : c.s;
      while (c.k < at.length - 1 && at[c.k] < s) c.k++; while (c.k > 1 && at[c.k - 1] > s) c.k--;
      const [ax, ay] = p[c.k - 1], [bx, by] = p[c.k], l = at[c.k] - at[c.k - 1] || 1, f = (s - at[c.k - 1]) / l, d = c.back ? -1 : 1;
      const ux = (bx - ax) / l * d, uy = (by - ay) / l * d, off = c.path.one ? 0 : -4.5;       // traffic keeps left
      const x = ax + (bx - ax) * f - uy * -off, y = ay + (by - ay) * f + ux * -off, k = clamp(Math.min(c.s, length - c.s) / 30, 0.01, 1);
      e[0] = ux * k; e[1] = uy * k; e[2] = 0; e[4] = -uy * k; e[5] = ux * k; e[6] = 0; e[8] = 0; e[9] = 0; e[10] = k;
      e[12] = x; e[13] = y; e[14] = this.height(x, y) + 7; e[15] = 1; this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- type
class Card {
  constructor(w, h, width) {
    this.canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }); this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 8;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * h / w), new THREE.MeshBasicMaterial({ map: this.texture, transparent: true }));
    this.said = null;
  }
  say(lines, { back = HOUSE.night, colour = HOUSE.paper, bar } = {}) {
    const key = JSON.stringify([lines, back, bar]); if (key === this.said) return; this.said = key;
    const { ctx, canvas: { width: w, height: h } } = this; ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = back; ctx.fillRect(0, 0, w, h); if (bar) { ctx.fillStyle = bar; ctx.fillRect(0, 0, 10, h); }
    ctx.fillStyle = colour; ctx.textBaseline = 'alphabetic';
    for (const [text, size, y, weight = 500] of lines) {
      let s = size; do { ctx.font = `${weight} ${s}px "JetBrains Mono", monospace`; s -= 2; } while (ctx.measureText(text).width > w - 64 && s > 18);
      ctx.fillText(text, 36, y);
    }
    this.texture.needsUpdate = true;
  }
}

export class CityModel {
  constructor(data) {
    this.data = data; const [X0, X1, Y0, Y1] = data.box;
    this.half = { x: (X1 - X0) / 2, z: (Y1 - Y0) / 2 };
    this.size = { w: X1 - X0, d: Y1 - Y0 + APRON, zMid: APRON / 2 };
    const { step, nx, ny, dm } = data.ground;
    this.height = (x, y) => {
      const u = clamp((x - X0) / step, 0, nx - 1.001), v = clamp((y - Y0) / step, 0, ny - 1.001), i = u | 0, j = v | 0, f = u - i, h = v - j, k = j * nx + i;
      return ((1 - f) * (1 - h) * dm[k] + f * (1 - h) * dm[k + 1] + (1 - f) * h * dm[k + nx] + f * h * dm[k + nx + 1]) / 10;
    };
    this.object = new THREE.Group();
    this.map = new THREE.Group();                        // map axes: x east, y north, z up
    this.map.matrixAutoUpdate = false;
    this.map.matrix.set(-1, 0, 0, 0, 0, 0, 1, -DEEP, 0, 1, 0, 0, 0, 0, 0, 1);
    this.object.add(this.map);
    this.uniforms = { uYear: { value: FIRST }, uPick: { value: -1 } };
    const b = buildingMesh(data, this.uniforms); this.buildings = b.list;
    this.traffic = new Traffic(data, this.height);
    this.map.add(groundMesh(data), roadMesh(data, this.height), b.mesh, this.traffic.mesh);
    this.years = this.buildings.filter(q => q.year).map(q => q.year).sort((a, c) => a - c);
    this.unknown = this.buildings.length - this.years.length;
    this.shadow();
    this.year = this.target = FIRST; this.playing = null; this.picked = null; this.live = null;
    this.ruler();
    this.label = new Card(900, 250, 620); this.label.mesh.visible = false; this.label.mesh.renderOrder = 5;
    this.stem = new THREE.Mesh(new THREE.BoxGeometry(3, 1, 3), new THREE.MeshBasicMaterial({ color: C.cyan })); this.stem.visible = false;
    this.object.add(this.label.mesh, this.stem);
    this.update(0);
  }

  shadow() {                                                      // a soft contact shadow so it sits on the table
    const w = this.size.w + 260, d = this.size.d + 260;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uSize: { value: new THREE.Vector2(w, d) } },
      vertexShader: 'varying vec2 vP; uniform vec2 uSize; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; uniform vec2 uSize; void main(){ vec2 q = abs(vP) - uSize * 0.5 + 130.0; float d = length(max(q, 0.0)); gl_FragColor = vec4(0.02, 0.03, 0.05, 0.42 * pow(clamp(1.0 - d / 130.0, 0.0, 1.0), 2.0)); }',
    }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, 0.5, APRON / 2); m.renderOrder = -1; this.object.add(m);
  }

  // the front edge is a ruler of years; the slider on it is the handle
  ruler() {
    const w = this.size.w, y = APRON_Y - DEEP, z = this.half.z;
    const block = new THREE.Mesh(new THREE.BoxGeometry(w, y, APRON), new THREE.MeshBasicMaterial({ color: C.night_lo })); block.position.set(0, y / 2, z + APRON / 2);
    const cv = Object.assign(document.createElement('canvas'), { width: 4096, height: Math.round(4096 * APRON / w) }), g = cv.getContext('2d');
    this.drawRuler = () => {
      g.fillStyle = HOUSE.night; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = HOUSE.paper; g.textAlign = 'center'; g.font = '500 62px "JetBrains Mono", monospace';
      for (let q = FIRST; q <= LAST; q++) { const x = (this.yearX(q) / w + 0.5) * cv.width, ten = q % 10 === 0; g.globalAlpha = ten ? 1 : 0.45; g.fillRect(x - 2, 0, ten ? 5 : 3, ten ? 74 : 40); if (ten) g.fillText(q, x, 164); }
      g.globalAlpha = 1; tex.needsUpdate = true;
    };
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w, APRON), new THREE.MeshBasicMaterial({ map: tex })); top.rotation.x = -Math.PI / 2; top.position.set(0, y + 0.6, z + APRON / 2);
    this.drawRuler();
    this.slider = new THREE.Group(); this.slider.position.set(0, y, z + 52);
    const knob = new THREE.Mesh(new THREE.BoxGeometry(34, 46, 90), new THREE.MeshBasicMaterial({ color: C.magenta })); knob.position.y = 23; this.slider.add(knob);
    // the year stands in the harbour, where there is nothing to hide
    this.card = new Card(760, 290, 660); this.card.mesh.position.set(-1120, -DEEP + 135, z - 190); this.card.mesh.rotation.x = -0.6;
    this.object.add(block, top, this.slider, this.card.mesh);
  }
  yearX(y) { return ((y - FIRST) / (LAST - FIRST) - 0.5) * (this.size.w - 220); }
  xYear(x) { return clamp(Math.round((x / (this.size.w - 220) + 0.5) * (LAST - FIRST) + FIRST), FIRST, LAST); }

  setYear(y, now = false) { this.playing = null; this.target = clamp(y, FIRST, LAST); if (now) this.year = this.target; }
  play(seconds = 14) { this.pick(null); this.year = this.target = FIRST; this.playing = (LAST - FIRST) / seconds; }
  pick(b) { this.picked = b; }
  standing(b) { return !b.year || b.year <= this.year + 0.5; }

  // ---- pointing: a ray in the model's own units
  hit(ray) {
    const r = ray.clone().applyMatrix4(this.object.matrixWorld.clone().invert()), { origin: o, direction: d } = r;
    let best = Infinity, out = null;
    // the ruler and its slider
    if (Math.abs(d.y) > 1e-6) { const t = (APRON_Y - DEEP + 12 - o.y) / d.y, x = o.x + d.x * t, z = o.z + d.z * t; if (t > 0 && z > this.half.z && z < this.half.z + APRON + 20 && Math.abs(x) < this.half.x + 30) { best = t; out = { kind: 'ruler', year: this.xYear(x), t }; } }
    // buildings, in map axes: x east = -x, y north = z, z up = y
    const ox = -o.x, oy = o.z, oz = o.y + DEEP, dx = -d.x, dy = d.z, dz = d.y;
    for (const b of this.buildings) {
      if (!this.standing(b)) continue;
      let a = 0, c = best;
      for (const [p, v, lo, hi] of [[ox, dx, b.x0, b.x1], [oy, dy, b.y0, b.y1], [oz, dz, b.low, b.top]]) {
        if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) a = Infinity; continue; }
        const t0 = (lo - p) / v, t1 = (hi - p) / v; a = Math.max(a, Math.min(t0, t1)); c = Math.min(c, Math.max(t0, t1));
      }
      if (a > c) continue;
      if (dz < 0) { const t = (b.top - oz) / dz; if (t > 0 && t < best && inside(ox + dx * t, oy + dy * t, b.p)) { best = t; out = { kind: 'building', b, t }; } }
      for (let i = 0; i < b.p.length; i++) {
        const p = b.p[i], q = b.p[(i + 1) % b.p.length], ex = q.x - p.x, ey = q.y - p.y, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
        const t = ((p.x - ox) * ey - (p.y - oy) * ex) / den, u = ((p.x - ox) * dy - (p.y - oy) * dx) / den, h = oz + dz * t;
        if (t > 0 && t < best && u >= 0 && u <= 1 && h > b.low && h < b.top) { best = t; out = { kind: 'building', b, t }; }
      }
    }
    // the hills can be in the way
    const far = Math.min(best, 12000);
    for (let t = 0; t < far; t += 25) { const x = ox + dx * t, y = oy + dy * t; if (Math.abs(x) < this.half.x && Math.abs(y) < this.half.z && oz + dz * t < this.height(x, y) - 6) return { kind: 'ground', t }; }
    return out;
  }
  // a fingertip in the model: near the ruler it holds the slider, otherwise it picks the building it touches
  touch(point, reach) {
    const p = this.object.worldToLocal(point.clone()), ry = APRON_Y - DEEP;
    if (p.z > this.half.z - 20 && p.z < this.half.z + APRON + 40 && Math.abs(p.x) < this.half.x + 40 && p.y > ry - 60 && p.y < ry + 90) return { kind: 'ruler', year: this.xYear(p.x) };
    const x = -p.x, y = p.z, z = p.y + DEEP; let best = reach, out = null;
    for (const b of this.buildings) {
      if (z > b.top + reach || z < b.low || x < b.x0 - reach || x > b.x1 + reach || y < b.y0 - reach || y > b.y1 + reach || !this.standing(b)) continue;
      const d = (inside(x, y, b.p) ? 0 : Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1)) + 1) + Math.max(0, z - b.top);
      if (d < best) { best = d; out = { kind: 'building', b }; }
    }
    return out;
  }

  // ---- every frame
  update(dt, eye = null) {
    if (this.playing) { this.target = Math.min(LAST, this.target + this.playing * dt); this.year = this.target; if (this.target >= LAST) this.playing = null; }
    else { const gap = this.target - this.year; this.year = Math.abs(gap) < 0.01 ? this.target : this.year + gap * Math.min(1, dt * 20); }
    this.uniforms.uYear.value = this.year;
    const today = this.year > LAST - 0.5; this.traffic.update(dt, today ? clamp((this.live?.perHour ?? 0) / Math.max(...this.data.traffic.perHour), 0, 1) : 0);

    const x = this.yearX(this.year), y = Math.round(this.year); this.slider.position.x = x;
    let n = 0, hi = this.years.length; while (n < hi) { const m = (n + hi) >> 1; if (this.years[m] <= y) n = m + 1; else hi = m; }
    const num = v => v.toLocaleString('en-GB');
    this.card.say(today && this.live
      ? [['TODAY', 112, 122, 700], [`${num(this.live.perHour)} vehicles an hour`, 42, 190], [this.live.note, 42, 246]]
      : [[String(y), 132, 136, 700], [`${num(n)} of ${num(this.years.length)} dated`, 42, 198], ["of today's buildings", 42, 248]], { bar: HOUSE.magenta });

    const b = this.picked && this.standing(this.picked) ? this.picked : null; this.uniforms.uPick.value = b ? b.id : -1; this.label.mesh.visible = this.stem.visible = !!b;
    if (b) {
      const cx = -(b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2, top = b.top - DEEP;
      this.label.say([[b.name || 'Unnamed building', 64, 100, 700], [`${b.year ? 'Built ' + b.year : 'No permit year on record'}, ${Math.round(b.top - b.base)} m tall`, 42, 186]], { bar: HOUSE.cyan });
      this.stem.position.set(cx, top + 40, cz); this.stem.scale.y = 80; this.label.mesh.position.set(cx, top + 165, cz);
      if (eye) { const e = this.object.worldToLocal(eye.clone()); this.label.mesh.rotation.y = Math.atan2(e.x - cx, e.z - cz); }
    }
  }
}

function inside(x, y, p) {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i].y > y) !== (p[j].y > y) && x < (p[j].x - p[i].x) * (y - p[i].y) / (p[j].y - p[i].y) + p[i].x) hit = !hit;
  return hit;
}

// The latest reading from Kinetic City's own feed, or the archived day if it can't be reached.
export async function readTraffic(data) {
  const hour = new Date(Date.now() + 8 * 3600e3).getUTCHours();
  try {
    const r = await fetch('https://raw.githubusercontent.com/cityincode/kinetic-city/live-data/now.json', { cache: 'no-store' }); if (!r.ok) throw 0;
    const { traffic } = await r.json(), v = Object.values(traffic?.vph ?? {}).filter(Number.isFinite), t = traffic?.t;
    const age = Date.now() - (Date.UTC(+t.slice(0, 4), t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(8, 10), +t.slice(10, 12)) - 8 * 3600e3);
    if (v.length === 4 && age < 24 * 3600e3) return { perHour: v.reduce((a, b) => a + b), note: `live at ${t.slice(8, 10)}:${t.slice(10, 12)}, 4 counters`, live: true };
  } catch { /* fall through to the archive */ }
  return { perHour: data.traffic.perHour[hour], note: `at ${String(hour).padStart(2, '0')}:00 on 17 Nov 2026`, live: false };
}
