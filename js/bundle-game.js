// Three.js 逃荒行囊：當不能全部帶走時，你會帶什麼？
// 12 件程序建模的 3D 物品，點擊即跳上藍印花包袱布；按「打包」包袱布會收攏成包袱。
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createStage, makeCameraTween, canvasTexture } from './three-stage.js';

export const BUNDLE_LIMIT = 10;
export const BUNDLE_TAGS = {
  survival: { label: '活下去', color: '#e9a24d', icon: '🔥' },
  memory: { label: '記憶與根', color: '#c9604a', icon: '🏮' },
  future: { label: '回家的盼望', color: '#7ba668', icon: '🌱' },
  care: { label: '照顧彼此', color: '#6ba0c4', icon: '🤲' }
};

export const BUNDLE_ITEMS = [
  { id: 'quilt', name: '棉被', icon: '🛏️', kg: 3, tags: ['survival', 'care'], note: '冬天露宿野外、扒火車時保命之物。' },
  { id: 'wok', name: '鐵鍋', icon: '🍳', kg: 2.5, tags: ['survival'], note: '有鍋才能煮野菜、樹皮與領到的稀粥。' },
  { id: 'bowl', name: '碗與筷', icon: '🥣', kg: 0.5, tags: ['survival'], note: '沿途乞討、排隊領粥時一定要有碗。' },
  { id: 'seed', name: '麥種', icon: '🌾', kg: 2, tags: ['future'], note: '若能回家，春天要靠它播種——再餓也捨不得吃。' },
  { id: 'tablet', name: '祖先牌位', icon: '🪧', kg: 1, tags: ['memory'], note: '離鄉也要帶著祖先，代表「家」還在。' },
  { id: 'deed', name: '家譜與地契', icon: '📜', kg: 0.5, tags: ['memory', 'future'], note: '證明「這塊地是我們的」，將來回鄉的憑據。' },
  { id: 'pole', name: '扁擔與麻繩', icon: '🪵', kg: 1.5, tags: ['survival'], note: '挑起全部家當，也能挑起走不動的孩子。' },
  { id: 'toy', name: '撥浪鼓', icon: '🪇', kg: 0.2, tags: ['care', 'memory'], note: '孩子唯一的玩具，讓路上還有一點笑聲。' },
  { id: 'food', name: '雜麵餅', icon: '🫓', kg: 2, tags: ['survival'], note: '家裡最後的糧食，省著吃只夠撐幾天。' },
  { id: 'shoes', name: '備用草鞋', icon: '🩴', kg: 0.5, tags: ['survival'], note: '西行上千里路，鞋子會走破。' },
  { id: 'coins', name: '銀元銅錢', icon: '🪙', kg: 0.8, tags: ['survival', 'future'], note: '通貨膨脹下糧價飛漲，錢可能買不到幾斤糧。' },
  { id: 'sewing', name: '針線剪刀', icon: '🧵', kg: 0.3, tags: ['care', 'future'], note: '縫補衣物，也能幫人做工換一口飯。' }
];

const KEY = 'henan1942-bundle';
const S = 1.3; // 物品整體放大倍率

export class BundleGame {
  constructor({ container, audio, onChange, onTip, onPacked }) {
    this.container = container;
    this.audio = audio;
    this.onChange = onChange;
    this.onTip = onTip;
    this.onPacked = onPacked;
    this.items = new Map();
    this.chosen = new Set();
    this.packed = false;
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
      (saved.chosen || []).forEach((id) => this.chosen.add(id));
      this.note = saved.note || '';
    } catch {
      this.note = '';
    }
  }

  init() {
    const stage = createStage(this.container, { fov: 40, position: [0, 5.4, 6.2], target: [0, 0.2, 0.2], shadows: true, labels: false, exposure: 1.08 });
    this.stage = stage;
    const { scene, controls, renderer } = stage;
    controls.maxPolarAngle = Math.PI / 2.3;
    controls.minDistance = 4;
    controls.maxDistance = 14;
    controls.enablePan = false;
    this.tween = makeCameraTween(stage.camera, controls);
    controls.addEventListener('start', () => this.tween.cancel());

    scene.add(new T.HemisphereLight(0xfff0dc, 0x2b2218, 1.0));
    const key = new T.DirectionalLight(0xffdcb0, 2.4);
    key.position.set(4, 9, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
    const lamp = new T.PointLight(0xff9a4a, 6, 8, 1.6);
    lamp.position.set(-3.2, 1.6, -2.4);
    this.lamp = lamp;
    scene.add(key, lamp);

    // 土炕／地面
    const floor = new T.Mesh(
      new T.PlaneGeometry(20, 20),
      new T.MeshStandardMaterial({
        roughness: 0.95,
        map: canvasTexture(256, 256, (ctx, w, h) => {
          ctx.fillStyle = '#5b4632';
          ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 1400; i++) {
            ctx.fillStyle = `rgba(${40 + Math.random() * 60},${30 + Math.random() * 40},${20 + Math.random() * 20},0.3)`;
            ctx.fillRect(Math.random() * w, Math.random() * h, 3, 2);
          }
        }, { repeat: [6, 6] })
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // 油燈
    const lampBody = new T.Mesh(new T.CylinderGeometry(0.12, 0.18, 0.3, 16), new T.MeshStandardMaterial({ color: 0x6a5a3a, metalness: 0.6, roughness: 0.4 }));
    lampBody.position.set(-3.2, 0.15, -2.4);
    const flame = new T.Mesh(new T.SphereGeometry(0.06, 12, 8), new T.MeshBasicMaterial({ color: 0xffc070 }));
    flame.scale.y = 1.8;
    flame.position.set(-3.2, 0.42, -2.4);
    this.flame = flame;
    scene.add(lampBody, flame);

    // 藍印花包袱布（可變形）
    const clothTex = canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#1f3d6b';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(235,240,250,0.85)';
      for (let y = 32; y < h; y += 64) {
        for (let x = 32; x < w; x += 64) {
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            ctx.beginPath();
            ctx.ellipse(x + Math.cos(a) * 10, y + Math.sin(a) * 10, 7, 3.5, a, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(x, y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.strokeStyle = 'rgba(235,240,250,0.8)';
      ctx.lineWidth = 6;
      ctx.strokeRect(14, 14, w - 28, h - 28);
    });
    const clothGeo = new T.PlaneGeometry(3.6, 3.6, 40, 40);
    clothGeo.rotateX(-Math.PI / 2);
    this.clothBase = clothGeo.attributes.position.array.slice();
    this.cloth = new T.Mesh(clothGeo, new T.MeshStandardMaterial({ map: clothTex, roughness: 0.85, side: T.DoubleSide }));
    this.cloth.position.y = 0.01;
    this.cloth.receiveShadow = true;
    this.cloth.castShadow = true;
    scene.add(this.cloth);
    this.fold = 0;
    this.foldTarget = 0;

    // 物品擺在包袱布外圍半圈
    const n = BUNDLE_ITEMS.length;
    BUNDLE_ITEMS.forEach((it, i) => {
      const obj = this._model(it.id);
      obj.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.userData.itemId = it.id;
        }
      });
      const a = Math.PI * (0.1 + (0.8 * i) / (n - 1));
      const home = new T.Vector3(Math.cos(a) * 3.55 * -1, 0, -Math.sin(a) * 2.7 + 0.1);
      // 前排兩側也擺一些，避免全部擠在後方
      if (i % 2 === 1) home.multiplyScalar(1.18).setY(0);
      obj.position.copy(home);
      obj.rotation.y = (Math.random() - 0.5) * 0.8;
      obj.scale.setScalar(S);
      scene.add(obj);
      this.items.set(it.id, { it, obj, home, slot: null, anim: null, baseRotY: obj.rotation.y });
    });

    // 互動
    const meshes = [];
    this.items.forEach((v) => v.obj.traverse((o) => o.isMesh && meshes.push(o)));
    stage.onTap((e) => {
      const hits = stage.pick(e.clientX, e.clientY, meshes);
      if (hits.length) this.toggle(hits[0].object.userData.itemId);
    });
    let hoverId = null;
    renderer.domElement.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const hits = stage.pick(e.clientX, e.clientY, meshes);
      const id = hits[0]?.object.userData.itemId || null;
      renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
      if (id !== hoverId) {
        hoverId = id;
        this.hoverId = id;
        if (id) this.onTip?.(this.items.get(id).it);
      }
    });

    stage.onFrame((dt, t) => this._frame(dt, t));
    // 還原先前選擇
    [...this.chosen].forEach((id) => this._place(id, true));
    this._emit();
  }

  // ---------- 程序建模 ----------
  _model(id) {
    const g = new T.Group();
    const M = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.7, ...o });
    const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const m = new T.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      g.add(m);
      return m;
    };
    const textTex = (txt, bg, fg, vertical = false, w = 128, h = 256) =>
      canvasTexture(w, h, (ctx) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = fg;
        ctx.font = `bold ${vertical ? 34 : 40}px "Noto Serif TC", serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (vertical) [...txt].forEach((c, i) => ctx.fillText(c, w / 2, 40 + i * 40));
        else ctx.fillText(txt, w / 2, h / 2);
      });
    switch (id) {
      case 'quilt': {
        const tex = canvasTexture(256, 256, (ctx) => {
          ctx.fillStyle = '#b03a2e';
          ctx.fillRect(0, 0, 256, 256);
          ctx.fillStyle = '#e9b44c';
          for (let i = 0; i < 14; i++) {
            ctx.beginPath();
            ctx.arc(Math.random() * 256, Math.random() * 256, 10 + Math.random() * 14, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#2f6b4f';
          for (let i = 0; i < 20; i++) ctx.fillRect(Math.random() * 256, Math.random() * 256, 16, 6);
        });
        add(new RoundedBoxGeometry(1.0, 0.32, 0.72, 4, 0.14), M(0xffffff, { map: tex, roughness: 0.95 }), 0, 0.16);
        break;
      }
      case 'wok': {
        const pts = [];
        for (let i = 0; i <= 12; i++) {
          const a = (i / 12) * Math.PI * 0.5;
          pts.push(new T.Vector2(Math.sin(a) * 0.42 + 0.001, 0.2 - Math.cos(a) * 0.2));
        }
        add(new T.LatheGeometry(pts, 32), M(0x2b2b2b, { metalness: 0.8, roughness: 0.45, side: T.DoubleSide }), 0, 0.02);
        [-1, 1].forEach((s) => add(new T.TorusGeometry(0.06, 0.015, 8, 16), M(0x3a3a3a, { metalness: 0.8 }), s * 0.45, 0.2, 0, Math.PI / 2));
        break;
      }
      case 'bowl': {
        const pts = [];
        for (let i = 0; i <= 10; i++) {
          const a = (i / 10) * Math.PI * 0.5;
          pts.push(new T.Vector2(Math.sin(a) * 0.2 + 0.001, 0.13 - Math.cos(a) * 0.13));
        }
        const tex = canvasTexture(128, 32, (ctx) => {
          ctx.fillStyle = '#f2efe6';
          ctx.fillRect(0, 0, 128, 32);
          ctx.strokeStyle = '#2d5aa0';
          ctx.lineWidth = 3;
          ctx.beginPath();
          for (let x = 0; x <= 128; x += 4) ctx.lineTo(x, 16 + Math.sin(x * 0.2) * 6);
          ctx.stroke();
        });
        add(new T.LatheGeometry(pts, 28), M(0xffffff, { map: tex, roughness: 0.3, side: T.DoubleSide }), 0, 0.02);
        add(new T.CylinderGeometry(0.012, 0.008, 0.55, 6), M(0x8a5a2b), 0.05, 0.16, 0.05, 0, 0, Math.PI / 2.1);
        add(new T.CylinderGeometry(0.012, 0.008, 0.55, 6), M(0x8a5a2b), 0.05, 0.17, 0.09, 0, 0.1, Math.PI / 2.1);
        break;
      }
      case 'seed': {
        add(new RoundedBoxGeometry(0.42, 0.5, 0.36, 3, 0.12), M(0xd8c08a, { roughness: 1 }), 0, 0.25);
        add(new T.CylinderGeometry(0.06, 0.12, 0.12, 10), M(0xc9a85c), 0, 0.55);
        add(new T.TorusGeometry(0.075, 0.015, 6, 16), M(0x7a4a22), 0, 0.5, 0, Math.PI / 2);
        add(new T.PlaneGeometry(0.22, 0.22), M(0xffffff, { map: textTex('種', '#f4ecd8', '#3d6b2b', false, 128, 128) }), 0, 0.27, 0.185);
        break;
      }
      case 'tablet': {
        add(new T.BoxGeometry(0.3, 0.08, 0.2), M(0x5a1e14), 0, 0.04);
        add(new T.BoxGeometry(0.22, 0.6, 0.05), M(0x7a2a1c, { roughness: 0.4 }), 0, 0.38);
        add(new T.PlaneGeometry(0.16, 0.52), M(0xffffff, { map: textTex('祖先之位', '#7a2a1c', '#e9c46a', true) }), 0, 0.38, 0.0251);
        break;
      }
      case 'deed': {
        add(new T.BoxGeometry(0.42, 0.08, 0.56), M(0x3b4a5a), 0, 0.04);
        add(new T.PlaneGeometry(0.22, 0.4), M(0xffffff, { map: textTex('家譜', '#f4ecd8', '#3b2a14', true, 128, 160) }), 0, 0.081, 0, -Math.PI / 2);
        add(new T.CylinderGeometry(0.04, 0.04, 0.4, 12), M(0xe8dcc0), 0.32, 0.04, 0, Math.PI / 2, 0, 0);
        break;
      }
      case 'pole': {
        add(new T.CylinderGeometry(0.03, 0.03, 1.8, 10), M(0x8a6a3a), 0, 0.05, 0, 0, 0, Math.PI / 2);
        [-0.8, 0.8].forEach((x) => add(new T.TorusGeometry(0.07, 0.022, 8, 16), M(0xc9a85c, { roughness: 1 }), x, 0.06, 0, 0, Math.PI / 2));
        break;
      }
      case 'toy': {
        add(new T.CylinderGeometry(0.11, 0.11, 0.07, 20), M(0xc0392b), 0, 0.33, 0, Math.PI / 2);
        add(new T.CylinderGeometry(0.012, 0.012, 0.36, 8), M(0x8a5a2b), 0, 0.15);
        [-1, 1].forEach((s) => add(new T.SphereGeometry(0.025, 8, 6), M(0xf2e6cc), s * 0.15, 0.33));
        break;
      }
      case 'food': {
        for (let i = 0; i < 4; i++) add(new T.CylinderGeometry(0.2, 0.21, 0.07, 20), M(0xc79a5a, { roughness: 1 }), (Math.random() - 0.5) * 0.04, 0.04 + i * 0.075, 0);
        break;
      }
      case 'shoes': {
        [-1, 1].forEach((s) => {
          add(new RoundedBoxGeometry(0.16, 0.05, 0.46, 2, 0.02), M(0xc2a35c, { roughness: 1 }), s * 0.1, 0.03, 0, 0, s * 0.15);
          add(new T.TorusGeometry(0.06, 0.012, 6, 12, Math.PI), M(0x8a6a3a), s * 0.1, 0.05, -0.05, 0, Math.PI / 2);
        });
        break;
      }
      case 'coins': {
        for (let i = 0; i < 6; i++) add(new T.CylinderGeometry(0.1, 0.1, 0.022, 20), M(i % 2 ? 0xd9d4c7 : 0xc9a25a, { metalness: 0.9, roughness: 0.3 }), 0, 0.011 + i * 0.023, 0);
        for (let i = 0; i < 3; i++) add(new T.TorusGeometry(0.07, 0.025, 6, 12), M(0xb08d57, { metalness: 0.9, roughness: 0.35 }), 0.24, 0.02 + i * 0.05, 0.1 * i, Math.PI / 2);
        break;
      }
      case 'sewing': {
        add(new T.CylinderGeometry(0.08, 0.08, 0.16, 16), M(0x2f6b9a), 0, 0.08);
        add(new T.CylinderGeometry(0.095, 0.095, 0.02, 16), M(0xd8c8a0), 0, 0.17);
        add(new T.CylinderGeometry(0.095, 0.095, 0.02, 16), M(0xd8c8a0), 0, 0.01);
        add(new T.BoxGeometry(0.32, 0.02, 0.035), M(0x9aa0a6, { metalness: 0.9, roughness: 0.25 }), 0.24, 0.02, 0.05, 0, 0.3);
        add(new T.BoxGeometry(0.32, 0.02, 0.035), M(0x9aa0a6, { metalness: 0.9, roughness: 0.25 }), 0.24, 0.04, 0.05, 0, -0.3);
        break;
      }
    }
    return g;
  }

  // ---------- 遊戲邏輯 ----------
  weight() {
    let w = 0;
    this.chosen.forEach((id) => (w += BUNDLE_ITEMS.find((x) => x.id === id).kg));
    return Math.round(w * 10) / 10;
  }

  _slotPos(i) {
    const cols = 3;
    const r = Math.floor(i / cols);
    const c = i % cols;
    return new T.Vector3((c - 1) * 1.08, 0.04 + Math.floor(i / 9) * 0.45, (r % 3 - 1) * 0.98 + 0.05);
  }

  _relayout() {
    let i = 0;
    this.chosen.forEach((id) => {
      const rec = this.items.get(id);
      if (!rec) return;
      const to = this._slotPos(i++);
      if (!rec.slot || !rec.slot.equals(to)) {
        rec.slot = to;
        this._animate(rec, to);
      }
    });
  }

  _animate(rec, to, immediate = false) {
    if (immediate) {
      rec.obj.position.copy(to);
      rec.anim = null;
      return;
    }
    rec.anim = { from: rec.obj.position.clone(), to: to.clone(), t: 0 };
  }

  _place(id, immediate = false) {
    const rec = this.items.get(id);
    if (!rec) return;
    rec.slot = this._slotPos([...this.chosen].indexOf(id));
    rec.obj.scale.setScalar(0.85 * S);
    this._animate(rec, rec.slot, immediate);
  }

  toggle(id) {
    if (this.packed) {
      this.onTip?.({ name: '已經打包', note: '包袱已經收好了。按「重新整理」可以再選一次。', icon: '🎒' });
      return;
    }
    const rec = this.items.get(id);
    if (!rec) return;
    if (this.chosen.has(id)) {
      this.chosen.delete(id);
      rec.slot = null;
      rec.obj.scale.setScalar(S);
      this._animate(rec, rec.home);
      this._relayout();
      this.audio?.playPickup?.(false);
    } else {
      if (this.weight() + rec.it.kg > BUNDLE_LIMIT) {
        this.audio?.playWarn?.();
        this.onTip?.({ ...rec.it, over: true });
        rec.shake = 0.5;
        return;
      }
      this.chosen.add(id);
      this._place(id);
      this.audio?.playPickup?.(true);
    }
    this.onTip?.(rec.it);
    this._save();
    this._emit();
  }

  pack() {
    if (!this.chosen.size) {
      this.audio?.playWarn?.();
      this.onTip?.({ name: '包袱還是空的', note: '先點選至少一件物品放到藍色包袱布上。', icon: '🎒' });
      return;
    }
    this.packed = true;
    this.foldTarget = 1;
    this.audio?.playClothRustle?.();
    this.tween.to(new T.Vector3(2.6, 3.2, 4.2), new T.Vector3(0, 0.6, 0), 1.6);
    this._emit();
    this.onPacked?.(this.summary());
  }

  reset() {
    this.packed = false;
    this.foldTarget = 0;
    [...this.chosen].forEach((id) => {
      const rec = this.items.get(id);
      rec.slot = null;
      rec.obj.scale.setScalar(S);
      this._animate(rec, rec.home);
    });
    this.chosen.clear();
    this._save();
    this._emit();
    this.tween.to(new T.Vector3(0, 5.4, 6.2), new T.Vector3(0, 0.2, 0.2), 1.2);
    this.audio?.playPageTurn?.();
  }

  setNote(text) {
    this.note = text;
    this._save();
  }

  _save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ chosen: [...this.chosen], note: this.note }));
    } catch {}
  }

  summary() {
    const score = { survival: 0, memory: 0, future: 0, care: 0 };
    this.chosen.forEach((id) => BUNDLE_ITEMS.find((x) => x.id === id).tags.forEach((t) => score[t]++));
    const left = BUNDLE_ITEMS.filter((x) => !this.chosen.has(x.id));
    return { score, weight: this.weight(), chosen: [...this.chosen].map((id) => BUNDLE_ITEMS.find((x) => x.id === id)), left };
  }

  _emit() {
    this.onChange?.({ chosen: new Set(this.chosen), weight: this.weight(), packed: this.packed, summary: this.summary() });
  }

  exportText() {
    const s = this.summary();
    return `\n【逃荒行囊】\n帶走（${s.weight} 公斤）：${s.chosen.map((x) => x.name).join('、') || '（未選擇）'}\n留下：${s.left.map((x) => x.name).join('、')}\n我的想法：${this.note || '（未填寫）'}\n`;
  }

  _frame(dt, t) {
    this.items.forEach((rec) => {
      if (rec.anim) {
        rec.anim.t = Math.min(1, rec.anim.t + dt * 2.2);
        const k = rec.anim.t;
        rec.obj.position.lerpVectors(rec.anim.from, rec.anim.to, 1 - Math.pow(1 - k, 3));
        rec.obj.position.y += Math.sin(k * Math.PI) * 1.2;
        rec.obj.rotation.y = rec.baseRotY + Math.sin(k * Math.PI) * 0.8;
        if (k >= 1) {
          rec.anim = null;
          this.audio?.playSoftThud?.();
        }
      }
      if (rec.shake > 0) {
        rec.shake -= dt;
        rec.obj.rotation.z = Math.sin(t * 40) * 0.15 * rec.shake;
      } else rec.obj.rotation.z = 0;
      const hover = this.hoverId === rec.it.id && !rec.anim;
      const targetLift = hover ? 0.12 : 0;
      if (!rec.anim) rec.obj.position.y += ((rec.slot ? rec.slot.y : 0) + targetLift - rec.obj.position.y) * Math.min(1, dt * 8);
      // 打包時物品縮進包袱
      if (rec.slot && !rec.anim) {
        const s = 0.85 * S * (1 - this.fold * 0.55);
        rec.obj.scale.setScalar(s);
        rec.obj.position.x += (rec.slot.x * (1 - this.fold * 0.8) - rec.obj.position.x) * Math.min(1, dt * 6);
        rec.obj.position.z += (rec.slot.z * (1 - this.fold * 0.8) - rec.obj.position.z) * Math.min(1, dt * 6);
        if (this.fold > 0.02) rec.obj.position.y = rec.slot.y + this.fold * 0.25;
      }
    });

    // 包袱布收攏
    const before = this.fold;
    this.fold += (this.foldTarget - this.fold) * Math.min(1, dt * 1.8);
    if (Math.abs(before - this.fold) > 1e-4 || this._clothDirty) {
      const pos = this.cloth.geometry.attributes.position;
      const base = this.clothBase;
      const f = this.fold;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        const z = base[i * 3 + 2];
        const r = Math.hypot(x, z);
        const ang = Math.atan2(z, x);
        // 布料往中心收攏並往上包覆，四角在頂端打結
        const shrink = 1 - f * Math.min(1, r / 2.5) * 0.9;
        const nr = r * shrink;
        const lift = f * Math.max(0, r - 0.6) * 0.75 + f * Math.pow(Math.max(0, r - 1.6), 2) * 0.6;
        pos.setXYZ(i, Math.cos(ang) * nr, lift + Math.sin(r * 3 + t) * 0.01 * f, Math.sin(ang) * nr);
      }
      pos.needsUpdate = true;
      this.cloth.geometry.computeVertexNormals();
      this._clothDirty = Math.abs(this.foldTarget - this.fold) > 1e-3;
    }
    // 油燈閃爍
    const fl = 0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 29) * 0.05;
    this.lamp.intensity = 6 * fl;
    this.flame.scale.set(1, 1.8 * fl, 1);
    this.tween.update(dt);
  }
}
