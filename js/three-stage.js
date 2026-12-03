// 共用 Three.js 舞台：渲染器、鏡頭、軌道控制、CSS2D 標籤、自動縮放
// 只在畫面可見且分頁未隱藏時渲染，節省手機電量與 GPU。
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

export const isCoarse = () => !!window.matchMedia?.('(pointer: coarse)').matches;
export const isSmall = () => window.innerWidth < 760;

export function createStage(container, opts = {}) {
  const {
    fov = 42,
    near = 0.05,
    far = 200,
    position = [0, 3, 6],
    target = [0, 0, 0],
    alpha = true,
    shadows = false,
    exposure = 1.0,
    labels = true,
    maxDpr = isCoarse() ? 1.6 : 2
  } = opts;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(fov, 1, near, far);
  camera.position.set(...position);

  const renderer = new T.WebGLRenderer({ antialias: true, alpha, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  if (shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
  }
  renderer.domElement.classList.add('stage-canvas');
  container.append(renderer.domElement);

  let labelRenderer = null;
  if (labels) {
    labelRenderer = new CSS2DRenderer();
    labelRenderer.domElement.className = 'label-layer';
    container.append(labelRenderer.domElement);
  }

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.target.set(...target);
  controls.touches = { ONE: T.TOUCH.ROTATE, TWO: T.TOUCH.DOLLY_PAN };

  const frameFns = [];
  let visible = false;
  let running = false;
  let last = performance.now();

  function resize() {
    const w = container.clientWidth || 600;
    const h = container.clientHeight || 400;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    labelRenderer?.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    for (const fn of frameFns) fn(dt, now / 1000);
    controls.update();
    renderer.render(scene, camera);
    labelRenderer?.render(scene, camera);
  }

  function sync() {
    const should = visible && !document.hidden;
    if (should === running) return;
    running = should;
    last = performance.now();
    renderer.setAnimationLoop(should ? loop : null);
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => {
      visible = es.some((e) => e.isIntersecting);
      sync();
    }, { rootMargin: '80px' }).observe(container);
  } else {
    visible = true;
  }
  document.addEventListener('visibilitychange', sync);
  sync();

  // 點擊（非拖曳）偵測
  const raycaster = new T.Raycaster();
  const ndc = new T.Vector2();
  function pick(clientX, clientY, objects) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.x = ((clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObjects(objects, true);
  }
  function onTap(fn) {
    let down = null;
    renderer.domElement.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
    renderer.domElement.addEventListener('pointerup', (e) => {
      if (!down) return;
      const d = Math.hypot(e.clientX - down[0], e.clientY - down[1]);
      down = null;
      if (d < 8) fn(e);
    });
  }

  return {
    T,
    scene,
    camera,
    renderer,
    controls,
    labelRenderer,
    onFrame: (fn) => frameFns.push(fn),
    pick,
    onTap,
    resize,
    refresh: () => {
      visible = true;
      sync();
    }
  };
}

// 相機平滑飛行（以球面方向插值，不會穿過物體中心）
export function makeCameraTween(camera, controls) {
  let tw = null;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  return {
    to(pos, target, duration = 1.6) {
      tw = {
        p0: camera.position.clone(),
        p1: pos.clone(),
        t0: controls.target.clone(),
        t1: target.clone(),
        e: 0,
        d: duration
      };
    },
    cancel() {
      tw = null;
    },
    update(dt, spherical = false) {
      if (!tw) return false;
      tw.e += dt;
      const k = ease(Math.min(1, tw.e / tw.d));
      if (spherical) {
        const r0 = tw.p0.length();
        const r1 = tw.p1.length();
        const dir = tw.p0.clone().normalize().lerp(tw.p1.clone().normalize(), k).normalize();
        const arcLift = Math.sin(k * Math.PI) * 0.35 * Math.max(0, 1 - tw.p0.clone().normalize().dot(tw.p1.clone().normalize()));
        camera.position.copy(dir.multiplyScalar(r0 + (r1 - r0) * k + arcLift * r1));
      } else {
        camera.position.lerpVectors(tw.p0, tw.p1, k);
      }
      controls.target.lerpVectors(tw.t0, tw.t1, k);
      if (k >= 1) tw = null;
      return true;
    }
  };
}

// 程序化畫布材質
export function canvasTexture(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new T.CanvasTexture(c);
  if (srgb) tex.colorSpace = T.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  tex.anisotropy = 4;
  return tex;
}

export function label(text, cls = '') {
  const el = document.createElement('div');
  el.className = `three-label ${cls}`;
  el.innerHTML = text;
  return el;
}
