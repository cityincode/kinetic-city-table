import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CityModel, readTraffic } from './city.js';
import { ARTable } from './ar.js';

const $ = id => document.getElementById(id), query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.xr.enabled = true; document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), paper = new THREE.Color('#D9D6CE'); scene.background = paper;
const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 20), orbit = new OrbitControls(camera, renderer.domElement);
Object.assign(orbit, { enableDamping: true, minDistance: 0.35, maxDistance: 4, maxPolarAngle: 1.5, enablePan: false });

const [data] = await Promise.all([fetch('city.json').then(r => r.json()), document.fonts.load('700 40px "JetBrains Mono"'), document.fonts.load('500 40px "JetBrains Mono"')]);
const model = new CityModel(data), SCALE = 1 / 3500;
const home = () => {
  const far = Math.max(1, 1.45 / (innerWidth / innerHeight));
  scene.add(model.object); model.object.scale.setScalar(SCALE); model.object.position.set(0, 0, 0);
  orbit.target.set(0, 0.0, 0.05); camera.position.set(-0.3 * far, 0.74 * far, 1.36 * far); orbit.update();
};
function resize() { if (!renderer.xr.isPresenting) renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize(); home(); model.play();
const live = () => readTraffic(data).then(r => { model.live = r; }); live(); setInterval(live, 10 * 60e3);

// drag the slider, click a building, drag anywhere else to look around
let ar = null, device = null, down = null, dragging = false; const caster = new THREE.Raycaster();
const aim = e => { caster.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera); return model.hit(caster.ray); };
const el = renderer.domElement;
el.addEventListener('pointerdown', e => { if (ar) return; down = [e.clientX, e.clientY]; const h = aim(e); if (h?.kind === 'ruler') { dragging = true; orbit.enabled = false; el.setPointerCapture(e.pointerId); model.setYear(h.year); } }, { capture: true });
el.addEventListener('pointermove', e => { if (ar) return; const h = e.buttons && !dragging ? null : aim(e); if (dragging && h?.kind === 'ruler') model.setYear(h.year); el.style.cursor = dragging || h?.kind === 'ruler' ? 'ew-resize' : h?.kind === 'building' ? 'pointer' : 'grab'; });
el.addEventListener('pointerup', e => { if (down && !dragging && !ar && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) { const h = aim(e); model.pick(h?.kind === 'building' ? h.b : null); } down = null; dragging = false; orbit.enabled = !ar; });
addEventListener('keydown', e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) model.setYear(Math.round(model.target) + k); });
$('play').onclick = () => model.play();

const real = navigator.xr?.isSessionSupported('immersive-ar').catch(() => false) ?? Promise.resolve(false);
real.then(ok => { $('ar').textContent = ok ? 'Put it on your table' : 'Try the simulated headset'; $('ar').hidden = false; });
$('ar').onclick = async () => {
  $('ar').disabled = true; $('note').textContent = '';
  try {
    if (!device && !(await real)) { $('note').textContent = 'Loading the simulated room'; device = window.__device = await (await import('./simulator.js')).startSimulator(query.get('room') ?? 'conference_room', !query.has('clean')); $('note').textContent = ''; }
    const next = new ARTable(renderer, scene, model); model.object.scale.setScalar(1); const session = await next.start();
    ar = window.__ar = next; scene.background = null; orbit.enabled = false; document.body.classList.add('in-ar');
    session.addEventListener('end', () => { ar.dispose(); ar = null; scene.background = paper; orbit.enabled = true; document.body.classList.remove('in-ar'); camera.scale.set(1, 1, 1); resize(); home(); });
  } catch (err) { console.error(err); model.object.scale.setScalar(SCALE); $('note').textContent = 'Headset mode could not start: ' + err.message; }
  $('ar').disabled = false;
};

let last = null; const eye = new THREE.Vector3();
renderer.setAnimationLoop((time, frame) => {
  const dt = Math.min(0.1, (time - (last ?? time)) / 1000); last = time;
  if (ar && frame) { ar.update(time, frame); ar.eye && eye.copy(ar.eye()); } else if (!ar) { orbit.update(); eye.copy(camera.position); }
  model.update(dt, eye); renderer.render(scene, camera);
});
Object.assign(window, { __model: model, __aim: (x, y) => aim({ clientX: x, clientY: y }), __gl: renderer.info });
