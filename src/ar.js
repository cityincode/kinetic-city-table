// Headset mode: finds a real table, stands the model on it and turns hands into touches.
import * as THREE from 'three';

const TABLE = /table|desk|counter/;

export class ARTable {
  constructor(renderer, scene, model) {
    this.renderer = renderer; this.scene = scene; this.model = model;
    this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; scene.add(this.root);
    this.plane = null; this.local = new THREE.Matrix4(); this.offset = 0; this.checked = -1e9;
    this.holding = new Map(); this.near = new Map(); this.dots = new Map();
  }
  async start() {
    const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['plane-detection', 'hand-tracking'] });
    this.session = session; this.started = null;
    this.renderer.xr.setReferenceSpaceType('local-floor'); await this.renderer.xr.setSession(session);
    this.root.add(this.model.object); this.model.object.position.set(0, 0, 0); this.root.visible = false;
    session.addEventListener('selectstart', e => this.press(e));
    session.addEventListener('selectend', e => this.holding.delete(e.inputSource));
    session.addEventListener('squeeze', () => this.model.play());
    return session;
  }
  pose(frame, space) { const p = space && frame.getPose(space, this.renderer.xr.getReferenceSpace()); return p ? new THREE.Matrix4().fromArray(p.transform.matrix) : null; }
  eye() { return this.renderer.xr.getCamera().getWorldPosition(new THREE.Vector3()); }

  // Measures the table top, then sets the model at the edge nearest the person, harbour side towards them.
  fit(plane, m) {
    const pts = plane.polygon.map(p => new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m)), eye = this.eye();
    let best = null;                                              // smallest rectangle around the outline
    for (let i = 0; i < pts.length; i++) {
      const u = pts[(i + 1) % pts.length].clone().sub(pts[i]).setY(0); if (u.length() < 0.05) continue; u.normalize();
      const v = new THREE.Vector3(-u.z, 0, u.x), a = pts.map(p => p.dot(u)), b = pts.map(p => p.dot(v));
      const r = { u, v, a0: Math.min(...a), a1: Math.max(...a), b0: Math.min(...b), b1: Math.max(...b) }; r.area = (r.a1 - r.a0) * (r.b1 - r.b0);
      if (!best || r.area < best.area - 1e-4) best = r;
    }
    if (!best) return null;
    // four ways to face; take the side the person is standing at, unless the model would have to shrink much to fit it
    const { w, d, zMid } = this.model.size, { u, v } = best, sides = [];
    for (const [front, a0, a1, b0, b1] of [[v, best.a0, best.a1, best.b0, best.b1], [u, best.b0, best.b1, best.a0, best.a1]]) for (const sign of [1, -1]) {
      const f = front.clone().multiplyScalar(sign), right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), f), c = pts.map(p => p.dot(right)), e = pts.map(p => p.dot(f));
      const long = a1 - a0, deep = b1 - b0;
      sides.push({ front: f, right, long, deep, a0: Math.min(...c), a1: Math.max(...c), b1: Math.max(...e), scale: Math.min(1 / 3000, (long - 0.06) / w, (deep - 0.06) / d), out: eye.dot(f) - Math.max(...e) });
    }
    const top = Math.max(...sides.map(q => q.scale)), ok = sides.filter(q => q.scale > top * 0.8 && (!this.longSide || q.long >= q.deep));
    const { front, right, long, deep, a0, a1, b1, scale } = ok.reduce((p, q) => (q.out > p.out ? q : p));
    const slack = Math.max(0, (long - w * scale) / 2 - 0.03), mid = (a0 + a1) / 2, along = THREE.MathUtils.clamp(eye.dot(right) - mid, -slack, slack);
    const back = b1 - 0.03 - d * scale / 2 - zMid * scale;       // front edge 3 cm in from the table's edge
    const p = right.clone().multiplyScalar(mid + along).addScaledVector(front, back); p.y = Math.max(...pts.map(q => q.y)) + 0.002;
    this.right = right; this.slack = slack; this.along = along; this.size = { long, deep }; this.scale = scale;
    return new THREE.Matrix4().makeBasis(right.clone().multiplyScalar(scale), new THREE.Vector3(0, scale, 0), front.multiplyScalar(scale)).setPosition(p);
  }
  scan(frame) {
    const eye = this.eye(); let best = null;
    for (const plane of frame.detectedPlanes ?? []) {
      if (plane.orientation && plane.orientation !== 'horizontal') continue;
      const label = (plane.semanticLabel ?? '').toLowerCase(), m = this.pose(frame, plane.planeSpace); if (!m || (label && !TABLE.test(label))) continue;
      const y = m.elements[13]; if (y < 0.3 || y > 1.3) continue;
      const xs = plane.polygon.map(p => p.x), zs = plane.polygon.map(p => p.z), w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs);
      if (Math.max(w, d) < 0.45 || Math.min(w, d) < 0.35) continue;
      const far = new THREE.Vector3().setFromMatrixPosition(m).sub(eye).setY(0).length(), score = far - Math.min(1, Math.min(w, d)) * 2;
      if (!best || score < best.score) best = { plane, m, score, label };
    }
    if (!best) return;
    const world = this.fit(best.plane, best.m); if (!world) return;
    this.plane = best.plane; this.label = best.label; this.local = best.m.clone().invert().multiply(world); this.place(world);
  }
  place(world) { this.root.matrix.copy(world); this.root.matrixWorldNeedsUpdate = true; this.root.updateMatrixWorld(true); if (!this.root.visible) { this.root.visible = true; this.model.play(); } }
  float() {                                                       // no table in this room: stand it in the air at table height
    const eye = this.eye(), look = new THREE.Vector3(0, 0, -1).applyQuaternion(this.renderer.xr.getCamera().getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize(), s = this.scale = 1 / 3600;
    const front = look.clone().negate(), right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), front), p = eye.addScaledVector(look, 0.8); p.y = 0.75;
    this.place(new THREE.Matrix4().makeBasis(right.multiplyScalar(s), new THREE.Vector3(0, s, 0), front.multiplyScalar(s)).setPosition(p));
  }

  ray(frame, source) { const m = this.pose(frame, source.targetRaySpace); return m && new THREE.Ray(new THREE.Vector3().setFromMatrixPosition(m), new THREE.Vector3(0, 0, -1).transformDirection(m)); }
  press(e) {
    if (!this.root.visible || this.near.get(e.inputSource)) return;
    const r = this.ray(e.frame, e.inputSource), h = r && this.model.hit(r); if (!h) return this.model.pick(null);
    if (h.kind === 'ruler') { this.holding.set(e.inputSource, true); this.model.setYear(h.year); }
    else this.model.pick(h.kind === 'building' ? h.b : null);
  }
  hands(frame) {
    const seen = new Set();
    for (const source of this.session.inputSources) {
      const joint = source.hand?.get('index-finger-tip'), jp = joint && frame.getJointPose(joint, this.renderer.xr.getReferenceSpace());
      if (jp) {
        const h = this.model.touch(new THREE.Vector3().copy(jp.transform.position), 0.006 / this.scale); this.near.set(source, !!h);
        if (h?.kind === 'ruler') this.model.setYear(h.year); else if (h && !this.model.playing) this.model.pick(h.b);
        if (h) continue;
      }
      const r = this.ray(frame, source), h = r && this.model.hit(r); if (!h) continue;
      if (this.holding.has(source) && h.kind === 'ruler') this.model.setYear(h.year);
      let dot = this.dots.get(source);
      if (!dot) { dot = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8), new THREE.MeshBasicMaterial({ color: '#EDEAE2' })); this.scene.add(dot); this.dots.set(source, dot); }
      const o = r.origin.clone().applyMatrix4(this.model.object.matrixWorld.clone().invert()), d = r.direction.clone().transformDirection(this.model.object.matrixWorld.clone().invert());
      dot.position.copy(o.addScaledVector(d, h.t)).applyMatrix4(this.model.object.matrixWorld); seen.add(source);
    }
    for (const [s, d] of this.dots) d.visible = seen.has(s);
  }
  update(time, frame) {
    this.started ??= time;
    if (!this.plane && time - this.checked > 500) { this.checked = time; this.scan(frame); }
    if (!this.plane && !this.root.visible && time - this.started > 6000) this.float();
    if (this.plane) { const m = this.pose(frame, this.plane.planeSpace); if (m) this.place(m.multiply(this.local)); }
    if (this.root.visible) this.hands(frame);
  }
  dispose() { this.scene.remove(this.root); for (const d of this.dots.values()) this.scene.remove(d); }
}
