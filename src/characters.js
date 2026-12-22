import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const MODELS = {
  male: '/models/rpm.glb',
  male2: '/models/male2.glb',
  female: '/models/Michelle.glb',
  female2: '/models/female2.glb',
};
const ANIMS = '/models/Xbot.glb';
const HEIGHT = { male: 1.8, male2: 1.78, female: 1.72, female2: 1.68 };
export const KINDS = Object.keys(MODELS);
export const AVATARS = [
  { id: 'male', name: 'Erkek · Sakallı' },
  { id: 'male2', name: 'Erkek · Genç' },
  { id: 'female', name: 'Kadın · Sportif' },
  { id: 'female2', name: 'Kadın · Şık' },
];
export const isFemale = (kind) => String(kind).startsWith('female');
export const validKind = (kind) => (MODELS[kind] ? kind : 'male');

export const SKINS = [null, 0xf2c9a8, 0xd9a47e, 0xb07850, 0x7a4e32];
export const HAIRS = [null, 0x1b1410, 0x4a2c18, 0x8a5a2b, 0xc9a25e, 0x9a3b1c, 0x8c8c8c];
const WALK_NATURAL = 1.7;
const RUN_NATURAL = 4.8;
const HIP = 1.0;

const sources = {};
let loaded = null;

export function loadCharacters() {
  loaded ||= (async () => {
    const loader = new GLTFLoader();
    const [anim, ...models] = await Promise.all([ANIMS, ...KINDS.map((k) => MODELS[k])].map((u) => loader.loadAsync(u)));
    const animByName = Object.fromEntries(anim.animations.map((a) => [a.name, a]));
    const srcBones = collectBones(anim.scene, 'mixamorig');

    for (const [i, kind] of KINDS.entries()) {
      const gltf = models[i];
      const scene = gltf.scene;
      const names = new Set();
      scene.traverse((o) => names.add(o.name));
      const prefix = names.has('mixamorigHips') ? 'mixamorig' : '';
      matchRestPose(scene, prefix, srcBones);
      const clips = {};
      for (const key of ['idle', 'walk', 'run']) {
        clips[key] = bakeRetarget(anim.scene, srcBones, animByName[key], scene, prefix);
      }

      const box = new THREE.Box3().setFromObject(scene, true);
      const scale = HEIGHT[kind] / (box.max.y - box.min.y);
      scene.traverse((o) => {
        if (o.isMesh && o.material?.map) o.material.userData.lumRef = textureLuminance(o.material.map);
      });
      sources[kind] = { scene, clips, prefix, scale, yOffset: -box.min.y * scale, keyed: kind === 'female' };
    }
  })();
  return loaded;
}

function collectBones(root, prefix) {
  const map = new Map();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o.isBone && o.name.startsWith(prefix)) {
      map.set(o.name.slice(prefix.length), {
        bone: o,
        restInv: o.getWorldQuaternion(new THREE.Quaternion()).invert(),
        restPos: o.getWorldPosition(new THREE.Vector3()),
      });
    }
  });
  return map;
}

const LIMBS = [];
for (const s of ['Left', 'Right']) {
  LIMBS.push([`${s}Shoulder`, `${s}Arm`], [`${s}Arm`, `${s}ForeArm`], [`${s}ForeArm`, `${s}Hand`], [`${s}UpLeg`, `${s}Leg`], [`${s}Leg`, `${s}Foot`]);
}

// Hedef modeli kaynak ile aynı dinlenme pozuna (T-poz) getirir; aksi halde farklar yanlış eksene uygulanır.
function matchRestPose(tgtRoot, prefix, srcBones) {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const w = new THREE.Quaternion();
  const p = new THREE.Quaternion();
  for (const [bone, child] of LIMBS) {
    const tb = tgtRoot.getObjectByName(prefix + bone);
    const tc = tgtRoot.getObjectByName(prefix + child);
    const sb = srcBones.get(bone);
    const sc = srcBones.get(child);
    if (!tb || !tc || !sb || !sc) continue;
    tgtRoot.updateMatrixWorld(true);
    tc.getWorldPosition(a).sub(tb.getWorldPosition(b)).normalize();
    b.subVectors(sc.restPos, sb.restPos).normalize();
    q.setFromUnitVectors(a, b);
    tb.getWorldQuaternion(w).premultiply(q);
    tb.parent.getWorldQuaternion(p).invert();
    tb.quaternion.copy(p.multiply(w));
  }
  tgtRoot.updateMatrixWorld(true);
}

// İskeletlerin yerel eksenleri farklı olduğundan dönüşler dünya uzayında, dinlenme pozuna göre fark olarak aktarılır.
function bakeRetarget(srcRoot, srcBones, clip, tgtRoot, tgtPrefix, fps = 30) {
  const tgtBones = [];
  tgtRoot.traverse((o) => {
    if (o.isBone) tgtBones.push(o);
  });
  const tgtRest = new Map();
  const tgtRestLocal = new Map();
  for (const b of tgtBones) {
    tgtRest.set(b, b.getWorldQuaternion(new THREE.Quaternion()));
    tgtRestLocal.set(b, b.quaternion.clone());
  }
  const rootParent = new Map();
  for (const b of tgtBones) {
    if (!b.parent.isBone) rootParent.set(b, b.parent.getWorldQuaternion(new THREE.Quaternion()));
  }

  const mixer = new THREE.AnimationMixer(srcRoot);
  const action = mixer.clipAction(clip);
  action.play();
  const frames = Math.max(2, Math.round(clip.duration * fps) + 1);
  const times = [];
  const values = new Map(tgtBones.map((b) => [b, []]));
  const world = new Map();
  const q = new THREE.Quaternion();
  const inv = new THREE.Quaternion();

  for (let i = 0; i < frames; i++) {
    const t = Math.min(clip.duration, i / fps);
    times.push(t);
    mixer.setTime(t);
    srcRoot.updateMatrixWorld(true);
    for (const b of tgtBones) {
      const parentW = b.parent.isBone ? world.get(b.parent) : rootParent.get(b);
      const src = srcBones.get(b.name.slice(tgtPrefix.length));
      const w = new THREE.Quaternion();
      if (src) {
        src.bone.getWorldQuaternion(q).multiply(src.restInv);
        w.copy(q).multiply(tgtRest.get(b));
      } else {
        w.copy(parentW).multiply(tgtRestLocal.get(b));
      }
      world.set(b, w);
      inv.copy(parentW).invert().multiply(w);
      values.get(b).push(inv.x, inv.y, inv.z, inv.w);
    }
  }
  action.stop();
  mixer.uncacheRoot(srcRoot);

  const tracks = tgtBones
    .filter((b) => srcBones.has(b.name.slice(tgtPrefix.length)))
    .map((b) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, values.get(b)));
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

const RECOLOR_FULL = `{
  float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb = mix(diffuseColor.rgb, uTop * clamp(lum / uRef, 0.3, 1.6), uTopOn);
}`;
// Michelle tek dokulu: sarı pantolon ve gri üst renk/doygunluğa göre ayıklanır.
const RECOLOR_KEYED = `{
  vec3 c = diffuseColor.rgb;
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float sat = mx > 0.001 ? (mx - mn) / mx : 0.0;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float isBottom = step(0.55, sat) * step(0.45 * c.r, c.g) * step(c.b, 0.35 * c.g) * step(0.2, c.r);
  float isTop = (1.0 - step(0.16, sat)) * step(0.1, lum) * (1.0 - step(0.55, lum));
  c = mix(c, uBottom * clamp(lum / 0.55, 0.3, 1.5), isBottom * uBottomOn);
  diffuseColor.rgb = mix(c, uTop * clamp(lum / 0.28, 0.3, 1.5), isTop * uTopOn);
}`;

function recolorable(material, keyed, ref = 0.2) {
  const m = material.clone();
  const u = {
    uTop: { value: new THREE.Color() },
    uBottom: { value: new THREE.Color() },
    uTopOn: { value: 0 },
    uBottomOn: { value: 0 },
    uRef: { value: ref },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTop;\nuniform vec3 uBottom;\nuniform float uTopOn;\nuniform float uBottomOn;\nuniform float uRef;')
      .replace('#include <map_fragment>', `#include <map_fragment>\n${keyed ? RECOLOR_KEYED : RECOLOR_FULL}`);
  };
  m.customProgramCacheKey = () => (keyed ? 'recolor-keyed' : 'recolor-full');
  return { material: m, u };
}

const setSlot = (u, on, color, which = 'Top', amount = 1) => {
  u[`u${which}On`].value = color == null ? 0 : amount;
  if (color != null) u[`u${which}`].value.setHex(color);
};

// Dokunun ortalama doğrusal parlaklığı; yeniden boyamada gölge/desen korunarak hedef renge ölçeklenir.
const lumCache = new Map();
function textureLuminance(tex) {
  if (lumCache.has(tex.uuid)) return lumCache.get(tex.uuid);
  let ref = 0.2;
  try {
    const img = tex.image;
    const c = document.createElement('canvas');
    c.width = c.height = 48;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 48, 48);
    const d = ctx.getImageData(0, 0, 48, 48).data;
    const lin = (v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    let sum = 0;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      sum += 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
      n++;
    }
    if (n) ref = Math.max(0.02, sum / n);
  } catch {
    // doku okunamazsa varsayılan
  }
  lumCache.set(tex.uuid, ref);
  return ref;
}

// Kalıcı ve tohumlu görünüm: aynı isim her istemcide aynı yüzü üretir.
export function randomLook(rand = Math.random, kind = 'male') {
  const r = () => rand();
  const pickR = (arr) => arr[Math.floor(r() * arr.length)];
  return {
    skin: r() < 0.3 ? null : pickR(SKINS.slice(1)),
    hair: r() < 0.35 ? null : pickR(HAIRS.slice(1)),
    beard: kind === 'male' ? r() < 0.6 : false,
    height: 0.93 + r() * 0.13,
    build: 0.94 + r() * 0.12,
  };
}

export function makeHuman(kind = 'male', { top = null, bottom = null, hat, look = null } = {}) {
  kind = validKind(kind);
  const src = sources[kind];
  const model = cloneSkinned(src.scene);
  model.scale.setScalar(src.scale);
  model.position.y = src.yOffset - HIP;
  const slots = {};
  const lookSlots = { skin: [], hair: [] };
  let hatMesh = null;
  let beardMesh = null;
  const make = (o) => {
    const r = recolorable(o.material, false, o.material.userData.lumRef ?? 0.2);
    o.material = r.material;
    return r.u;
  };
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
    if (src.keyed) {
      const r = recolorable(o.material, true);
      o.material = r.material;
      slots.top = { u: r.u, which: 'Top' };
      slots.bottom = { u: r.u, which: 'Bottom' };
    } else if (/Outfit_Top/.test(o.name)) {
      slots.top = { u: make(o), which: 'Top' };
    } else if (/Outfit_Bottom/.test(o.name)) {
      slots.bottom = { u: make(o), which: 'Top' };
    } else if (/Headwear/.test(o.name) || o.material.name === 'Wolf3D_Headwear') {
      slots.hat = { u: make(o), which: 'Top' };
      hatMesh = o;
    } else if (/Wolf3D_(Head|Body)/.test(o.name)) {
      lookSlots.skin.push(make(o));
    } else if (/Wolf3D_Hair/.test(o.name)) {
      lookSlots.hair.push(make(o));
    } else if (/Wolf3D_Beard/.test(o.name)) {
      lookSlots.hair.push(make(o));
      beardMesh = o;
    }
  });
  const outfit = (o = {}) => {
    for (const k of ['top', 'bottom']) if (slots[k]) setSlot(slots[k].u, true, o[k] ?? null, slots[k].which);
    if (hatMesh) {
      hatMesh.visible = o.hat !== false;
      setSlot(slots.hat.u, true, typeof o.hat === 'number' ? o.hat : null);
    }
  };
  outfit({ top, bottom, hat });

  const tilt = new THREE.Group();
  tilt.position.y = HIP;
  tilt.add(model);
  const root = new THREE.Group();
  root.add(tilt);

  const applyLook = (l = {}) => {
    for (const u of lookSlots.skin) setSlot(u, true, l.skin ?? null, 'Top', 0.75);
    for (const u of lookSlots.hair) setSlot(u, true, l.hair ?? null, 'Top', 0.92);
    if (beardMesh) beardMesh.visible = l.beard !== false;
    const hgt = l.height ?? 1;
    const bld = l.build ?? 1;
    tilt.scale.set(bld, hgt, bld);
    tilt.position.y = HIP * hgt;
  };
  applyLook(look || {});

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  const weights = {};
  const offset = Math.random() * 3;
  for (const k of ['idle', 'walk', 'run']) {
    const a = mixer.clipAction(src.clips[k]);
    a.play();
    a.time = offset % src.clips[k].duration;
    a.setEffectiveWeight(k === 'idle' ? 1 : 0);
    actions[k] = a;
    weights[k] = k === 'idle' ? 1 : 0;
  }

  const bone = (n) => model.getObjectByName(src.prefix + n);
  root.userData.human = {
    kind,
    outfit,
    applyLook,
    mixer,
    actions,
    weights,
    model,
    tilt,
    baseY: tilt.position.y,
    t: Math.random() * 10,
    acc: 0,
    gesture: null,
    pose: { carry: 0, fish: 0, swim: 0, tread: 0, gest: 0, sit: 0 },
    bones: {
      armL: bone('LeftArm'), foreL: bone('LeftForeArm'), handL: bone('LeftHand'),
      armR: bone('RightArm'), foreR: bone('RightForeArm'), handR: bone('RightHand'),
    },
  };
  return root;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _f = new THREE.Vector3();
const _side = new THREE.Vector3();
const _d1 = new THREE.Vector3();
const _d2 = new THREE.Vector3();
const _sideL = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

function aimBone(bone, child, dir, w) {
  if (!bone || !child || w <= 0.001) return;
  bone.getWorldPosition(_a);
  child.getWorldPosition(_b);
  _c.subVectors(_b, _a).normalize();
  _q1.setFromUnitVectors(_c, dir);
  bone.getWorldQuaternion(_q2);
  _q1.multiply(_q2);
  bone.parent.getWorldQuaternion(_q3).invert();
  _q3.multiply(_q1);
  bone.quaternion.slerp(_q3, w);
  bone.updateMatrixWorld(true);
}

function mix(out, ...terms) {
  out.set(0, 0, 0);
  for (let i = 0; i < terms.length; i += 2) out.addScaledVector(terms[i], terms[i + 1]);
  return out.normalize();
}

export function getHandPosition(root, out, side = 'R') {
  const h = root.userData.human;
  return h.bones[`hand${side}`].getWorldPosition(out);
}

export const GESTURES = { wave: 1.8, punch: 1.1, hug: 2.4, argue: 2.6, kiss: 2.2, cheer: 1.8, hurt: 1.2, laugh: 1.6, shrug: 1.3 };

export function playGesture(root, name) {
  const h = root?.userData?.human;
  if (!h || !GESTURES[name]) return;
  h.gesture = { name, t: 0, dur: GESTURES[name] };
}

// lod: 0 tam, 1 orta (yarı sıklık), 2 uzak (dörtte bir, IK yok)
export function updateHuman(root, dt, { speed = 0, run = false, swim = false, carrying = false, fishing = false, lod = 0 } = {}) {
  const h = root.userData.human;
  if (lod > 0) {
    h.acc += dt;
    h.skip = (h.skip || 0) + 1;
    if (h.skip < (lod === 1 ? 2 : 4)) return;
    dt = h.acc;
    h.acc = 0;
    h.skip = 0;
  }
  h.t += dt;
  const moving = speed > 0.15;

  const target = { idle: 0, walk: 0, run: 0 };
  if (!moving) target.idle = 1;
  else if (run && !swim) target.run = 1;
  else target.walk = 1;
  const k = Math.min(1, dt * 8);
  for (const key of ['idle', 'walk', 'run']) {
    h.weights[key] += (target[key] - h.weights[key]) * k;
    h.actions[key].setEffectiveWeight(h.weights[key]);
  }
  h.actions.walk.timeScale = swim ? 1.4 : THREE.MathUtils.clamp(speed / WALK_NATURAL, 0.6, 1.8);
  h.actions.run.timeScale = THREE.MathUtils.clamp(speed / RUN_NATURAL, 0.7, 1.6);
  h.mixer.update(dt);

  const p = h.pose;
  const ease = (cur, on, rate = 6) => cur + ((on ? 1 : 0) - cur) * Math.min(1, dt * rate);
  p.carry = ease(p.carry, carrying && !swim);
  p.fish = ease(p.fish, fishing);
  p.swim = ease(p.swim, swim && moving, 4);
  p.tread = ease(p.tread, swim && !moving, 4);
  let gw = 0;
  const g = h.gesture;
  if (g) {
    g.t += dt;
    if (g.t >= g.dur) h.gesture = null;
    else gw = Math.min(1, g.t / 0.2, (g.dur - g.t) / 0.25);
  }
  p.gest = gw;
  let lean = 0;
  if (g && g.name === 'kiss') lean = 0.18 * gw;
  if (g && g.name === 'hurt') lean = -0.35 * gw;
  if (g && g.name === 'laugh') lean = Math.sin(g.t * 14) * 0.05 * gw;
  h.tilt.rotation.x = p.swim * 1.35 + lean;

  if (lod >= 2 || p.carry + p.fish + p.swim + p.tread + p.gest < 0.01) return;

  const b = h.bones;
  h.model.updateMatrixWorld(true);
  const ry = root.rotation.y;
  _f.set(Math.sin(ry), 0, Math.cos(ry));
  b.armR.getWorldPosition(_a);
  b.armL.getWorldPosition(_b);
  const sideR = _side.subVectors(_a, _b).setY(0).normalize();
  const sideL = _sideL.copy(sideR).negate();
  const down = DOWN;

  if (p.carry > 0.01) {
    for (const [arm, fore, hand, s] of [[b.armR, b.foreR, b.handR, sideR], [b.armL, b.foreL, b.handL, sideL]]) {
      aimBone(arm, fore, mix(_d1, _f, 0.55, down, 0.8, s, 0.15), p.carry);
      aimBone(fore, hand, mix(_d2, _f, 1, UP, 0.25, s, -0.35), p.carry);
    }
  }
  if (p.fish > 0.01) {
    aimBone(b.armR, b.foreR, mix(_d1, _f, 0.5, down, 0.75, sideR, 0.2), p.fish);
    aimBone(b.foreR, b.handR, mix(_d2, _f, 0.9, UP, 0.25), p.fish);
    aimBone(b.armL, b.foreL, mix(_d1, _f, 0.5, down, 0.8, sideL, 0.1), p.fish);
    aimBone(b.foreL, b.handL, mix(_d2, _f, 0.8, UP, 0.15, sideL, -0.5), p.fish);
  }
  if (p.swim > 0.01) {
    const phi = h.t * 4.5;
    for (const [arm, fore, hand, s, ph] of [[b.armR, b.foreR, b.handR, sideR, phi], [b.armL, b.foreL, b.handL, sideL, phi + Math.PI]]) {
      mix(_d1, _f, Math.cos(ph), UP, -Math.sin(ph) * 0.8, s, 0.25);
      aimBone(arm, fore, _d1, p.swim);
      aimBone(fore, hand, _d1, p.swim);
    }
  }
  if (p.tread > 0.01) {
    const o = Math.sin(h.t * 3) * 0.35;
    for (const [arm, fore, hand, s] of [[b.armR, b.foreR, b.handR, sideR], [b.armL, b.foreL, b.handL, sideL]]) {
      aimBone(arm, fore, mix(_d1, s, 0.8, down, 0.55, _f, 0.2 + o), p.tread);
      aimBone(fore, hand, mix(_d2, _f, 0.8, s, 0.3, down, 0.2), p.tread);
    }
  }
  if (p.gest > 0.01) gesturePose(h, b, p.gest, sideR, sideL);
}

function gesturePose(h, b, w, sideR, sideL) {
  const g = h.gesture;
  const t = g.t;
  const both = [[b.armR, b.foreR, b.handR, sideR, 0], [b.armL, b.foreL, b.handL, sideL, Math.PI]];
  switch (g.name) {
    case 'wave': {
      const o = Math.sin(t * 11) * 0.45;
      aimBone(b.armR, b.foreR, mix(_d1, sideR, 0.9, UP, 0.7, _f, 0.2), w);
      aimBone(b.foreR, b.handR, mix(_d2, UP, 1, sideR, o, _f, 0.15), w);
      break;
    }
    case 'cheer': {
      for (const [arm, fore, hand, s, ph] of both) {
        const o = Math.sin(t * 9 + ph) * 0.2;
        aimBone(arm, fore, mix(_d1, UP, 1, s, 0.35 + o), w);
        aimBone(fore, hand, mix(_d2, UP, 1, s, 0.1), w);
      }
      break;
    }
    case 'punch': {
      const jab = Math.max(0, Math.sin(t * 9));
      aimBone(b.armR, b.foreR, mix(_d1, _f, 0.4 + jab, DOWN, 0.6 - jab * 0.5, sideR, 0.25 - jab * 0.2), w);
      aimBone(b.foreR, b.handR, mix(_d2, _f, 1, UP, 0.5 - jab * 0.5, sideR, -0.4 + jab * 0.35), w);
      aimBone(b.armL, b.foreL, mix(_d1, _f, 0.5, DOWN, 0.6, sideL, 0.2), w);
      aimBone(b.foreL, b.handL, mix(_d2, _f, 0.5, UP, 1, sideL, -0.4), w);
      break;
    }
    case 'hug':
    case 'kiss': {
      const k = g.name === 'kiss' ? 0.8 : 1;
      for (const [arm, fore, hand, s] of both) {
        aimBone(arm, fore, mix(_d1, _f, 1, s, 0.35, DOWN, 0.15), w * k);
        aimBone(fore, hand, mix(_d2, _f, 0.45, s, -1, UP, 0.1), w * k);
      }
      break;
    }
    case 'argue': {
      for (const [arm, fore, hand, s, ph] of both) {
        const o = Math.sin(t * 7 + ph) * 0.5;
        aimBone(arm, fore, mix(_d1, _f, 0.5, DOWN, 0.75, s, 0.35), w);
        aimBone(fore, hand, mix(_d2, _f, 1, UP, 0.3 + o, s, 0.4), w);
      }
      break;
    }
    case 'shrug': {
      for (const [arm, fore, hand, s] of both) {
        aimBone(arm, fore, mix(_d1, DOWN, 1, s, 0.45), w);
        aimBone(fore, hand, mix(_d2, _f, 0.7, s, 0.9, UP, 0.3), w);
      }
      break;
    }
    case 'laugh': {
      for (const [arm, fore, hand, s] of both) {
        aimBone(arm, fore, mix(_d1, DOWN, 1, _f, 0.3, s, 0.1), w);
        aimBone(fore, hand, mix(_d2, _f, 1, s, -0.7, UP, 0.2), w);
      }
      break;
    }
    case 'hurt': {
      for (const [arm, fore, hand, s] of both) {
        aimBone(arm, fore, mix(_d1, _f, 0.6, DOWN, 0.4, s, 0.15), w);
        aimBone(fore, hand, mix(_d2, UP, 1, _f, 0.3, s, -0.6), w);
      }
      break;
    }
    default:
  }
}
