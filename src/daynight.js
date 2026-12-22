import * as THREE from 'three';
import { clamp, smoothstep } from './utils.js';
import { setCarLights } from './vehicles.js';

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = `
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 groundColor;
uniform vec3 sunColor;
uniform vec3 sunDir;
uniform float sunAmount;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.45));
  col = mix(col, groundColor, smoothstep(0.0, -0.15, h));
  float s = max(dot(d, normalize(sunDir)), 0.0);
  col += sunColor * (pow(s, 900.0) * 6.0 * sunAmount + pow(s, 14.0) * 0.35 + pow(s, 3.0) * 0.08);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class DayNight {
  constructor(game) {
    this.game = game;
    const scene = game.scene;

    this.hemi = new THREE.HemisphereLight(0xdff1ff, 0x6a8f4e, 1.0);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffffff, 2.4);
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    s.mapSize.set(2048, 2048);
    s.camera.left = -45;
    s.camera.right = 45;
    s.camera.top = 45;
    s.camera.bottom = -45;
    s.camera.near = 1;
    s.camera.far = 260;
    s.bias = -0.0004;
    s.normalBias = 0.03;
    scene.add(this.sun, this.sun.target);

    this.c = {
      topDay: new THREE.Color(0x3d7fd6),
      horizonDay: new THREE.Color(0xbfdcf2),
      topNight: new THREE.Color(0x050a1a),
      horizonNight: new THREE.Color(0x101a33),
      sunset: new THREE.Color(0xff8a4c),
      sunsetTop: new THREE.Color(0x4a5d9a),
      ground: new THREE.Color(0x5d6b5a),
    };
    this.indoorBg = new THREE.Color(0x1c1a22);
    this.white = new THREE.Color(0xffffff);
    this.warm = new THREE.Color(0xffb27a);
    this.moon = new THREE.Color(0x9fb4ff);
    this.cloudDay = new THREE.Color(0xffffff);
    this.cloudNight = new THREE.Color(0x2a3248);
    this.cloudSunset = new THREE.Color(0xffc29a);
    this.dir = new THREE.Vector3();
    this.visDir = new THREE.Vector3();
    this.focus = new THREE.Vector3();
    this.tmp = new THREE.Color();

    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: {
        topColor: { value: new THREE.Color() },
        horizonColor: { value: new THREE.Color() },
        groundColor: { value: new THREE.Color() },
        sunColor: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunAmount: { value: 1 },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), this.skyMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    const starGeo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < 1400; i++) {
      const u = Math.random() * Math.PI * 2;
      const v = 0.08 + Math.random() * 0.45 * Math.PI;
      pts.push(Math.cos(u) * Math.cos(v) * 900, Math.sin(v) * 900, Math.sin(u) * Math.cos(v) * 900);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.renderOrder = -9;
    scene.add(this.stars);
  }

  update(minutes, focusPos, inside) {
    const scene = this.game.scene;
    const world = this.game.world;
    const cam = this.game.camera.position;
    this.focus.set(Math.round(focusPos.x), 0, Math.round(focusPos.z));

    if (inside) {
      scene.background = this.indoorBg;
      this.dome.visible = false;
      scene.fog.color.copy(this.indoorBg);
      scene.fog.near = 300;
      scene.fog.far = 500;
      this.stars.visible = false;
      this.sun.position.set(7, 16, 11);
      this.sun.target.position.set(0, 0, 0);
      this.sun.intensity = 1.5;
      this.sun.color.copy(this.white);
      this.hemi.intensity = 0.5;
      scene.environmentIntensity = 0.35;
      return;
    }
    scene.background = null;
    this.dome.visible = true;
    this.dome.position.copy(cam);

    const h = minutes / 60;
    let elev;
    if (h >= 6 && h <= 20) elev = Math.sin(((h - 6) / 14) * Math.PI);
    else {
      const nh = h > 20 ? h - 20 : h + 4;
      elev = -Math.sin((nh / 10) * Math.PI) * 0.6;
    }
    const daylight = smoothstep(-0.12, 0.3, elev);
    const sunset = clamp(1 - Math.abs(elev - 0.05) / 0.28, 0, 1);

    const dayT = h >= 6 && h <= 20 ? (h - 6) / 14 : h > 20 ? 1 : 0;
    const az = dayT * Math.PI;
    this.visDir.set(Math.cos(az), elev * 0.9, -0.35).normalize();
    const u = this.skyMat.uniforms;
    u.topColor.value.copy(this.c.topNight).lerp(this.c.topDay, daylight).lerp(this.c.sunsetTop, sunset * 0.35);
    u.horizonColor.value.copy(this.c.horizonNight).lerp(this.c.horizonDay, daylight).lerp(this.c.sunset, sunset * 0.7);
    u.groundColor.value.copy(u.horizonColor.value).multiplyScalar(0.8);
    if (elev > -0.1) u.sunDir.value.copy(this.visDir);
    else u.sunDir.value.set(-0.3, 0.7, 0.4);
    u.sunColor.value.copy(this.white).lerp(this.warm, sunset).multiplyScalar(elev > -0.1 ? 1 : 0.25);
    u.sunAmount.value = elev > -0.1 ? 1 : 0.15;

    scene.fog.color.copy(u.horizonColor.value);
    scene.fog.near = 120 + daylight * 60;
    scene.fog.far = 520 + daylight * 480;

    if (elev > 0) {
      this.dir.set(Math.cos(az), Math.max(elev, 0.18), -0.35).normalize();
      this.sun.intensity = 0.4 + 2.2 * daylight;
      this.sun.color.copy(this.white).lerp(this.warm, sunset);
    } else {
      this.dir.set(-0.3, 1, 0.4).normalize();
      this.sun.intensity = 0.35;
      this.sun.color.copy(this.moon);
    }
    this.sun.position.copy(this.focus).addScaledVector(this.dir, 110);
    this.sun.target.position.copy(this.focus);
    this.hemi.intensity = 0.3 + 0.85 * daylight;
    scene.environmentIntensity = 0.12 + 0.3 * daylight;

    const night = 1 - daylight;
    world.lampMat.emissiveIntensity = night * 2.2;
    world.windowMat.emissiveIntensity = night * 1.2;
    this.tmp.copy(this.cloudNight).lerp(this.cloudDay, daylight).lerp(this.cloudSunset, sunset * 0.6);
    for (const m of world.cloudMats) m.color.copy(this.tmp);
    setCarLights(night > 0.5);
    this.stars.material.opacity = clamp(night * 1.2 - 0.2, 0, 1);
    this.stars.visible = this.stars.material.opacity > 0.01;
    this.stars.position.copy(cam);
  }
}
