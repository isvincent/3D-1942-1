// Three.js 3D 糧倉：一年的收成被分到哪裡？
// 麻袋（InstancedMesh）從「收成堆」依序飛向徵實、租稅、留種、家中口糧；
// 虛線麻袋代表一家五口所需。數量為教學定性示意，非統計數據。
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createStage, makeCameraTween, canvasTexture } from './three-stage.js';

export const GRAIN_YEARS = [
  {
    key: '1940', label: '1940 常年', harvest: 24, levy: 5, rent: 4, seed: 3, family: 12, relief: 0,
    note: '常年：收成大致能養活一家五口，但仍需繳交田賦與地租，存糧不多。'
  },
  {
    key: '1941', label: '1941 歉收', harvest: 16, levy: 6, rent: 3, seed: 2, family: 5, relief: 0,
    note: '1941 年國民政府實施「田賦徵實」，改收實物糧食供應軍隊；同年夏秋歉收，家中存糧開始見底。'
  },
  {
    key: '1942', label: '1942 大旱', harvest: 7, levy: 5, rent: 1, seed: 1, family: 0, relief: 0,
    note: '春夏大旱、秋收近乎絕收，但軍糧與徵實的數額多未相應減免——農家把種子與最後的存糧都交了出去。'
  },
  {
    key: '1943', label: '1943 救濟與蝗災', harvest: 9, levy: 3, rent: 1, seed: 2, family: 3, relief: 2,
    note: '1943 年春，報導傳出後中央下令減免並撥發救濟，但數量有限、到達緩慢；夏秋又遭蝗災。'
  }
];

const NEED = 12; // 一家五口一年所需（示意）

const PILES = [
  { key: 'levy', name: '徵實・軍糧', icon: '🪖', color: '#c9604a', x: -3.3, desc: '田賦徵實與軍糧徵購：戰時政府以實物糧食供應軍隊。災年數額未相應減免，是饑荒加劇的關鍵制度因素。' },
  { key: 'rent', name: '地租・攤派', icon: '📜', color: '#c7a542', x: -1.1, desc: '地主的租額、地方的各種攤派與高利貸。歉收時農家常被迫賤賣家產或借貸。' },
  { key: 'seed', name: '留作種子', icon: '🌱', color: '#7ba668', x: 1.1, desc: '來年播種所需。吃掉種子等於放棄明年——但在飢餓面前，許多家庭別無選擇。' },
  { key: 'family', name: '家中口糧', icon: '🍚', color: '#e9a24d', x: 3.3, desc: '一家人一年的口糧。虛線麻袋是一家五口所需（示意）；空缺越多，越可能被迫吃樹皮、草根或離鄉逃荒。' }
];

export class GrainLab {
  constructor({ container, audio, onInfo, onStats }) {
    this.container = container;
    this.audio = audio;
    this.onInfo = onInfo;
    this.onStats = onStats;
    this.max = 30;
    this.sacks = [];
    this.year = null;
  }

  init() {
    const stage = createStage(this.container, { fov: 40, position: [0, 6.2, 10.5], target: [0, 0.6, 0], shadows: true, exposure: 1.1 });
    this.stage = stage;
    const { scene, controls } = stage;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 5;
    controls.maxDistance = 18;
    this.tween = makeCameraTween(stage.camera, controls);
    controls.addEventListener('start', () => this.tween.cancel());

    scene.fog = new T.Fog(0x1b1712, 16, 34);
    const hemi = new T.HemisphereLight(0xffe7c4, 0x2a2016, 1.1);
    const sun = new T.DirectionalLight(0xffd59a, 2.6);
    sun.position.set(-6, 10, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
    scene.add(hemi, sun);

    // 打穀場地面
    const groundTex = canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#7a6448';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) {
        ctx.fillStyle = `rgba(${60 + Math.random() * 80},${45 + Math.random() * 60},${25 + Math.random() * 30},${Math.random() * 0.35})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 1 + Math.random() * 3);
      }
      ctx.strokeStyle = 'rgba(40,28,15,0.25)';
      for (let i = 0; i < 18; i++) {
        ctx.beginPath();
        ctx.moveTo(Math.random() * w, Math.random() * h);
        ctx.lineTo(Math.random() * w, Math.random() * h);
        ctx.stroke();
      }
    }, { repeat: [5, 5] });
    const ground = new T.Mesh(new T.CircleGeometry(16, 64), new T.MeshStandardMaterial({ map: groundTex, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    this._buildProps();

    // 麻袋
    const burlap = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#c9a571';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 4) {
        ctx.fillStyle = 'rgba(110,80,40,0.25)';
        ctx.fillRect(i, 0, 1.5, h);
        ctx.fillRect(0, i, w, 1.5);
      }
    }, { repeat: [2, 2] });
    const sackGeo = new RoundedBoxGeometry(0.62, 0.42, 0.44, 3, 0.14);
    this.sackMesh = new T.InstancedMesh(sackGeo, new T.MeshStandardMaterial({ map: burlap, roughness: 0.9 }), this.max);
    this.sackMesh.castShadow = true;
    this.sackMesh.receiveShadow = true;
    this.sackMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(this.sackMesh);
    for (let i = 0; i < this.max; i++) {
      this.sackMesh.setColorAt(i, new T.Color(0xffffff));
      this.sacks.push({ from: new T.Vector3(), to: new T.Vector3(), pos: new T.Vector3(0, -5, 0), delay: 0, t: 1, active: false, landed: true, dest: null, rot: 0 });
    }
    this.ghostMesh = new T.InstancedMesh(
      sackGeo,
      new T.MeshBasicMaterial({ color: 0xf2bc64, wireframe: true, transparent: true, opacity: 0.22 }),
      NEED
    );
    scene.add(this.ghostMesh);

    // 堆位標籤與點擊區
    this.hits = [];
    this.labels = {};
    [{ key: 'harvest', name: '本年收成', icon: '🌾', color: '#f2bc64', x: 0, z: 3.0, desc: '這一戶人家今年收成的全部糧食（每袋為示意單位）。按「開始分配」看看它們被送往哪裡。' }, ...PILES.map((p) => ({ ...p, z: -1.2 }))].forEach((p) => {
      const pad = new T.Mesh(
        new T.CylinderGeometry(1.05, 1.1, 0.06, 40),
        new T.MeshStandardMaterial({ color: new T.Color(p.color).multiplyScalar(0.5), roughness: 0.8, transparent: true, opacity: 0.85 })
      );
      pad.position.set(p.x, 0.03, p.z);
      pad.receiveShadow = true;
      pad.userData.pile = p;
      scene.add(pad);
      this.hits.push(pad);
      const el = document.createElement('div');
      el.className = 'three-label grain-label';
      el.style.setProperty('--c', p.color);
      el.innerHTML = `<b>${p.icon} ${p.name}</b><span data-n>0</span>`;
      const lab = new CSS2DObject(el);
      lab.position.set(p.x, p.key === 'harvest' ? 1.9 : 3.0, p.z);
      scene.add(lab);
      this.labels[p.key] = el;
    });
    this.pileDefs = Object.fromEntries([{ key: 'harvest', x: 0, z: 3.0 }, ...PILES.map((p) => ({ key: p.key, x: p.x, z: -1.2 }))].map((p) => [p.key, p]));

    stage.onTap((e) => {
      const hits = stage.pick(e.clientX, e.clientY, [...this.hits, this.sackMesh]);
      if (!hits.length) return;
      const h = hits[0];
      let pile = h.object.userData.pile;
      if (!pile && h.instanceId !== undefined) {
        const s = this.sacks[h.instanceId];
        pile = [...PILES, { key: 'harvest', name: '本年收成', icon: '🌾', desc: '尚未分配的收成。' }].find((p) => p.key === (s.landed ? s.dest : 'harvest'));
        if (s.relief) pile = { name: '救濟糧', icon: '🎁', desc: '1943 年春撥發的救濟糧與賑款（藍白麻袋）。對許多家庭來說，來得太少、太晚。' };
      }
      if (pile) {
        this.onInfo?.(pile);
        this.audio?.playClick?.();
      }
    });

    stage.onFrame((dt, t) => this._frame(dt, t));
    this.setYear('1940', false);
  }

  _buildProps() {
    const { scene } = this.stage;
    const wood = new T.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.8 });
    const straw = new T.MeshStandardMaterial({ color: 0xc9a85c, roughness: 1 });
    const mud = new T.MeshStandardMaterial({ color: 0x8a7254, roughness: 0.95 });
    // 圓形穀倉（家中）
    const barn = new T.Group();
    const body = new T.Mesh(new T.CylinderGeometry(0.9, 1.0, 1.6, 24), mud);
    body.position.y = 0.8;
    const roof = new T.Mesh(new T.ConeGeometry(1.25, 1.0, 24), straw);
    roof.position.y = 2.05;
    const door = new T.Mesh(new T.BoxGeometry(0.4, 0.7, 0.05), wood);
    door.position.set(0, 0.45, 1.0);
    barn.add(body, roof, door);
    barn.position.set(5.6, 0, -3.4);
    barn.rotation.y = -0.6;
    barn.traverse((o) => o.isMesh && (o.castShadow = true));
    scene.add(barn);
    // 糧站（徵實）
    const station = new T.Group();
    const house = new T.Mesh(new T.BoxGeometry(2.2, 1.4, 1.4), new T.MeshStandardMaterial({ color: 0x9b8b74, roughness: 0.9 }));
    house.position.y = 0.7;
    const r2 = new T.Mesh(new T.CylinderGeometry(0.01, 1.6, 0.8, 4, 1), new T.MeshStandardMaterial({ color: 0x3b3a38, roughness: 0.8 }));
    r2.rotation.y = Math.PI / 4;
    r2.scale.set(1, 1, 0.62);
    r2.position.y = 1.8;
    const sign = new T.Mesh(
      new T.PlaneGeometry(1.3, 0.38),
      new T.MeshBasicMaterial({
        map: canvasTexture(256, 72, (ctx) => {
          ctx.fillStyle = '#f2e6cc';
          ctx.fillRect(0, 0, 256, 72);
          ctx.strokeStyle = '#6b2a1d';
          ctx.lineWidth = 6;
          ctx.strokeRect(3, 3, 250, 66);
          ctx.fillStyle = '#6b2a1d';
          ctx.font = 'bold 40px "Noto Serif TC", serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('徵實糧站', 128, 38);
        })
      })
    );
    sign.position.set(0, 1.15, 0.71);
    const pole = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 2.6, 8), wood);
    pole.position.set(1.3, 1.3, 0.3);
    this.flag = new T.Mesh(new T.PlaneGeometry(0.7, 0.45, 10, 4), new T.MeshStandardMaterial({ color: 0xb3261e, side: T.DoubleSide, roughness: 0.8 }));
    this.flag.position.set(1.66, 2.35, 0.3);
    station.add(house, r2, sign, pole, this.flag);
    station.position.set(-5.4, 0, -3.6);
    station.rotation.y = 0.55;
    station.traverse((o) => o.isMesh && (o.castShadow = true));
    scene.add(station);
    // 麥稈
    const stalkGeo = new T.CylinderGeometry(0.012, 0.016, 0.9, 4);
    const stalks = new T.InstancedMesh(stalkGeo, straw, 420);
    const m = new T.Matrix4();
    for (let i = 0; i < 420; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 8 + Math.random() * 6;
      m.compose(
        new T.Vector3(Math.cos(a) * r, 0.4, Math.sin(a) * r),
        new T.Quaternion().setFromEuler(new T.Euler((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4)),
        new T.Vector3(1, 0.6 + Math.random() * 0.8, 1)
      );
      stalks.setMatrixAt(i, m);
    }
    scene.add(stalks);
    this.stalks = stalks;
  }

  _slot(key, i) {
    const p = this.pileDefs[key];
    const perLayer = key === 'harvest' ? 9 : 6;
    const cols = 3;
    const layer = Math.floor(i / perLayer);
    const k = i % perLayer;
    const row = Math.floor(k / cols);
    const col = k % cols;
    const rowsInLayer = perLayer / cols;
    const shrink = layer * 0.12;
    return new T.Vector3(
      p.x + (col - 1) * (0.66 - shrink * 0.3),
      0.27 + layer * 0.42,
      p.z + (row - (rowsInLayer - 1) / 2) * (0.48 - shrink * 0.3)
    );
  }

  setYear(key, animate = true) {
    const y = GRAIN_YEARS.find((g) => g.key === key);
    if (!y) return;
    this.year = y;
    this.distributed = false;
    // 全部麻袋回到收成堆
    let idx = 0;
    const m = new T.Matrix4();
    for (let i = 0; i < this.max; i++) {
      const s = this.sacks[i];
      s.active = i < y.harvest;
      s.relief = false;
      s.dest = null;
      if (s.active) {
        const to = this._slot('harvest', idx++);
        s.from.copy(animate ? to.clone().add(new T.Vector3((Math.random() - 0.5) * 2, 5 + Math.random() * 3, (Math.random() - 0.5) * 2)) : to);
        s.to.copy(to);
        s.t = animate ? 0 : 1;
        s.delay = animate ? idx * 0.05 : 0;
        s.landed = false;
        s.rot = (Math.random() - 0.5) * 0.5;
        this.sackMesh.setColorAt(i, new T.Color(0xffffff));
      } else {
        s.pos.set(0, -5, 0);
        m.makeScale(0.0001, 0.0001, 0.0001);
        this.sackMesh.setMatrixAt(i, m);
      }
    }
    this.sackMesh.instanceColor.needsUpdate = true;
    this.sackMesh.instanceMatrix.needsUpdate = true;
    this._updateGhosts(0);
    this._labels({ harvest: y.harvest, levy: 0, rent: 0, seed: 0, family: 0 });
    this.onStats?.(y, false);
    this.tween.to(new T.Vector3(0, 6.2, 10.5), new T.Vector3(0, 0.6, 0), 1.2);
    if (animate) this.audio?.playGrainPour?.(y.harvest);
  }

  distribute() {
    const y = this.year;
    if (!y || this.distributed) return;
    this.distributed = true;
    const order = [];
    ['levy', 'rent', 'seed', 'family'].forEach((k) => {
      for (let i = 0; i < y[k]; i++) order.push(k);
    });
    const count = { levy: 0, rent: 0, seed: 0, family: 0 };
    let n = 0;
    // 從收成堆頂端的麻袋開始搬
    const active = this.sacks.map((s, i) => ({ s, i })).filter((o) => o.s.active).reverse();
    order.forEach((dest, j) => {
      const o = active[j];
      if (!o) return;
      const s = o.s;
      s.from.copy(s.pos);
      s.to.copy(this._slot(dest, count[dest]++));
      s.t = 0;
      s.delay = 0.25 + n++ * 0.22;
      s.landed = false;
      s.dest = dest;
      s.arc = 2.2 + Math.random();
    });
    // 救濟糧（從天而降）
    let ri = y.harvest;
    for (let r = 0; r < y.relief && ri < this.max; r++, ri++) {
      const s = this.sacks[ri];
      s.active = true;
      s.relief = true;
      s.dest = 'family';
      const to = this._slot('family', count.family++);
      s.from.copy(to).add(new T.Vector3(0, 7, 0));
      s.to.copy(to);
      s.t = 0;
      s.delay = 0.6 + n * 0.22 + r * 0.5;
      s.landed = false;
      s.arc = 0;
      this.sackMesh.setColorAt(ri, new T.Color(0x9cc8ff));
    }
    this.sackMesh.instanceColor.needsUpdate = true;
    this.pending = { ...count };
    this.landedCount = { harvest: y.harvest, levy: 0, rent: 0, seed: 0, family: 0 };
    this.tween.to(new T.Vector3(0, 7.5, 8.5), new T.Vector3(0, 0.4, -1.2), 1.4);
    this.audio?.playStamp?.();
  }

  _updateGhosts(familyHave) {
    const m = new T.Matrix4();
    for (let i = 0; i < NEED; i++) {
      if (i < familyHave) m.makeScale(0.0001, 0.0001, 0.0001);
      else m.makeTranslation(this._slot('family', i));
      this.ghostMesh.setMatrixAt(i, m);
    }
    this.ghostMesh.instanceMatrix.needsUpdate = true;
  }

  _labels(c) {
    Object.entries(c).forEach(([k, v]) => {
      const el = this.labels[k]?.querySelector('[data-n]');
      if (el) el.textContent = k === 'family' ? `${v} / ${NEED} 袋` : `${v} 袋`;
    });
  }

  _frame(dt, t) {
    const m = new T.Matrix4();
    const q = new T.Quaternion();
    const e = new T.Euler();
    const sc = new T.Vector3(1, 1, 1);
    let dirty = false;
    this.sacks.forEach((s, i) => {
      if (!s.active) return;
      if (s.t < 1) {
        if (s.delay > 0) {
          s.delay -= dt;
          if (s.delay > 0) return;
          if (s.dest) this.audio?.playSackThud?.(s.dest);
        }
        s.t = Math.min(1, s.t + dt * (s.dest ? 1.6 : 1.9));
        const k = s.t;
        const ease = 1 - Math.pow(1 - k, 3);
        s.pos.lerpVectors(s.from, s.to, s.dest ? k : ease);
        if (s.dest && s.arc) s.pos.y += Math.sin(k * Math.PI) * s.arc;
        if (!s.dest) s.pos.y += Math.abs(Math.sin(k * Math.PI * 2.5)) * (1 - k) * 0.4;
        e.set(0, s.rot + (1 - k) * 3, (1 - k) * 1.5);
        dirty = true;
        if (s.t >= 1 && !s.landed) {
          s.landed = true;
          if (s.dest && this.landedCount) {
            this.landedCount[s.dest]++;
            if (!s.relief) this.landedCount.harvest--;
            this._labels(this.landedCount);
            if (s.dest === 'family') this._updateGhosts(this.landedCount.family);
            this._checkDone();
          }
        }
      } else {
        e.set(0, s.rot, 0);
      }
      q.setFromEuler(e);
      m.compose(s.pos, q, sc);
      this.sackMesh.setMatrixAt(i, m);
    });
    if (dirty) this.sackMesh.instanceMatrix.needsUpdate = true;
    this.tween.update(dt);
    // 旗幟飄動
    const pos = this.flag.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + 0.35;
      pos.setZ(i, Math.sin(x * 6 - t * 5) * 0.06 * x);
    }
    pos.needsUpdate = true;
  }

  _checkDone() {
    const y = this.year;
    const lc = this.landedCount;
    const done = ['levy', 'rent', 'seed', 'family'].every((k) => lc[k] >= (k === 'family' ? y.family + y.relief : y[k]));
    if (done) {
      this.onStats?.(y, true);
      if (y.family + y.relief < NEED / 2) this.audio?.playSoftThud?.();
      else this.audio?.playEmpathy?.();
    }
  }
}

export const GRAIN_NEED = NEED;
export const GRAIN_PILES = PILES;
