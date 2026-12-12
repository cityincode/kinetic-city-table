// Filming page. Plays one shot in a simulated room; scripts/film.cjs steps it frame by frame.
// The hand really holds the slider and touches the tower, through the same code as in the headset.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { XRHandMeshModel } from 'three/addons/webxr/XRHandMeshModel.js';
import { CityModel, readTraffic } from './city.js';
import { ARTable } from './ar.js';
import { startSimulator } from './simulator.js';
import { SHOTS } from './shots.js';

const V = (...a) => new THREE.Vector3(...a);
function wrist(fingers, palm) {                 // looks down -Z along the fingers, +Y out of the back of the hand
  const z = fingers.clone().normalize().negate(), x = palm.clone().negate().cross(z).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z));
}
const name = new URLSearchParams(location.search).get('shot') ?? Object.keys(SHOTS)[0], shot = SHOTS[name];
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight); renderer.xr.enabled = true; document.body.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
scene.add(new THREE.HemisphereLight('#FFFFFF', '#8F857A', 2.1)); const sun = new THREE.DirectionalLight('#FFFFFF', 1.6); sun.position.set(-2, 4, 3); scene.add(sun);

const [data] = await Promise.all([fetch('city.json').then(r => r.json()), document.fonts.load('700 40px "JetBrains Mono"'), document.fonts.load('500 40px "JetBrains Mono"')]);
const model = new CityModel(data); model.live = await readTraffic(data); model.play = () => {};
const device = await startSimulator('conference_room', false);
device.stereoEnabled = false; device.fovy = shot.fov; device.primaryInputMode = 'hand'; device.hands.left.connected = false;
const hand = device.hands.right; hand.poseId = 'point';
const ar = new ARTable(renderer, scene, model); ar.longSide = true; await ar.start();
const add = (className, innerHTML) => document.body.appendChild(Object.assign(document.createElement('div'), { className, innerHTML }));
const label = add('label', 'Simulated Quest room');
const end = add('end', '<b>Kinetic City</b><br>Central to The Peak, Hong Kong, 1948 to today.<br>Designed for Quest, filmed in a simulator.<small>Data: Lands Department and Transport Department, HKSAR.<br>Roads: OpenStreetMap contributors.</small>');

const controller = new THREE.Group(); controller.joints = {}; const handModel = new THREE.Group(); scene.add(controller, handModel); let mesh = null;
new XRHandMeshModel(handModel, controller, '/hand/', 'right', new GLTFLoader().setPath('/hand/'), () => handModel.traverse(o => { if (o.isSkinnedMesh) { mesh = o; o.frustumCulled = false; o.material = new THREE.MeshStandardMaterial({ color: '#D9D5CE', roughness: 0.75 }); } }));
function poseHand(frame) {
  const source = [...ar.session.inputSources].find(s => s.hand); if (!source || !mesh) return;
  for (const [n, space] of source.hand) { const p = frame.getJointPose(space, renderer.xr.getReferenceSpace()), bone = handModel.getObjectByName(n); if (p && bone) { bone.position.copy(p.transform.position); bone.quaternion.copy(p.transform.orientation); } }
}

// shot coordinates (metres on the table) to the room
const frameOf = () => { const e = ar.root.matrix.elements, s = ar.scale; return new THREE.Matrix4().makeBasis(V(e[0], e[1], e[2]).divideScalar(s), V(0, 1, 0), V(e[8], e[9], e[10]).divideScalar(s)).setPosition(e[12], e[13], e[14]); };
const at = {
  year: y => [model.yearX(y) * ar.scale, 72 * ar.scale, (model.half.z + 60) * ar.scale],
  building: (n, up) => { const b = model.buildings.find(q => q.name === n); return [-(b.x0 + b.x1) / 2 * ar.scale, (60 + b.base + (b.top - b.base) * up) * ar.scale, (b.y1 + 4) * ar.scale]; },
};
function apply(t) {
  if (!ar.root.visible) return;                 // still looking for the table
  const F = frameOf(), { eye, look } = shot.camera(t), e = V(...eye).applyMatrix4(F), l = V(...look).applyMatrix4(F);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(e, l, V(0, 1, 0)));
  device.position.set(e.x, e.y, e.z); device.quaternion.set(q.x, q.y, q.z, q.w);
  if (t < 0) model.setYear(shot.year, true); else if (shot.years) model.setYear(shot.years(t), true);
  model.card.mesh.visible = shot.card !== false; if (shot.years) label.textContent = `Simulated Quest room, ${Math.round(model.year)}`;
  const h = t < 0 ? null : shot.hand?.(t, at); handModel.visible = !!h;
  if (h) hand.setPin({ anchor: 'index-tip', target: V(...h.tip).applyMatrix4(F).toArray(), wristRotation: wrist(V(...h.fingers).transformDirection(F), V(...h.palm).transformDirection(F)).toArray() });
  else hand.setPin({ anchor: 'index-tip', target: [0, -3, 0] });
  end.style.opacity = shot.end === undefined ? 0 : Math.min(1, Math.max(0, (t - shot.end) / 0.6));
}
let last = null;
renderer.setAnimationLoop((time, frame) => {
  const dt = Math.min(0.1, (time - (last ?? time)) / 1000); last = time;
  if (frame) { ar.update(time, frame); for (const d of ar.dots.values()) d.visible = false; poseHand(frame); }
  model.update(dt, ar.eye()); renderer.render(scene, camera);
});
window.film = { shot: name, duration: shot.duration, pre: 0, apply, state: () => ({ year: model.year, picked: model.picked?.name, live: model.live, scale: Math.round(1 / ar.scale) }), ready: () => !!mesh && ar.root.visible };
