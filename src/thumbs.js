import * as THREE from 'three';
import { makeFurniture } from './furniture.js';
import { disposeObject } from './builders.js';

export class Thumbs {
  constructor() {
    this.cache = new Map();
    this.renderer = null;
  }

  init() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setSize(160, 120);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 1.6));
    const dir = new THREE.DirectionalLight(0xffffff, 2);
    dir.position.set(3, 5, 4);
    this.scene.add(dir);
    this.camera = new THREE.PerspectiveCamera(32, 160 / 120, 0.1, 50);
    this.box = new THREE.Box3();
    this.center = new THREE.Vector3();
    this.sizeV = new THREE.Vector3();
  }

  get(id, color) {
    return this.render(`${id}|${color}`, () => makeFurniture(id, color));
  }

  render(key, factory, dirVec = [1, 0.8, 1.4], zoom = 2.4) {
    const hit = this.cache.get(key);
    if (hit) return hit;
    if (!this.renderer) this.init();
    const obj = factory();
    this.scene.add(obj);
    this.box.setFromObject(obj);
    this.box.getCenter(this.center);
    this.box.getSize(this.sizeV);
    const dist = Math.max(this.sizeV.x, this.sizeV.y, this.sizeV.z) * zoom + 0.5;
    const dir = new THREE.Vector3(...dirVec).normalize();
    this.camera.position.copy(this.center).addScaledVector(dir, dist);
    this.camera.lookAt(this.center);
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL();
    this.scene.remove(obj);
    if (!obj.userData.shared) disposeObject(obj);
    this.cache.set(key, url);
    return url;
  }
}
