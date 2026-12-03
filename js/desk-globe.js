// Three.js 精緻 3D 地球儀
// - 4K 日間衛星影像、城市夜光、海洋高光、地形凹凸、雲層、大氣散射（自製 GLSL 著色器）
// - 依日期與時刻計算太陽直射點：真實晝夜線、四季日照
// - 黃銅子午環、木製底座、展台燈光；可切換「太空模式」
// - 1942 年歷史圖層（占領區、黃泛區、旱災區、逃荒路線）、地點圖釘、新聞弧線動畫
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createStage, makeCameraTween, canvasTexture, isSmall } from './three-stage.js';
import { GEO } from './history-data.js';

const TEX = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/textures/planets/';
const D2R = Math.PI / 180;
const TILT = 23.44 * D2R;
const RING_R = 1.13;

export const DG_PLACES = [
  { id: 'henan', name: '河南災區', lon: 113.4, lat: 33.9, kind: 'core', icon: '🌾', year: '1942–43', desc: '長期乾旱、蝗災與戰爭交疊，約 3,000 萬人口的河南陷入大饑荒。東半部為日軍占領，西半部由國民政府控制。' },
  { id: 'luoyang', name: '洛陽', lon: 112.45, lat: 34.62, kind: 'china', icon: '🏯', year: '1943.2', desc: '戰時河南省政府與第一戰區重鎮。《時代》記者白修德由此深入災區。' },
  { id: 'huayuankou', name: '花園口', lon: 113.65, lat: 34.91, kind: 'china', icon: '🌊', year: '1938.6', desc: '國軍為阻日軍掘開黃河大堤，形成延續近十年的黃泛區，是饑荒的長期環境背景。' },
  { id: 'chongqing', name: '重慶', lon: 106.55, lat: 29.56, kind: 'china', icon: '🏛️', year: '1937–46', desc: '國民政府戰時首都。災情消息層層上報至此，1943 年 2 月《大公報》因社評〈看重慶，念中原〉被罰停刊三天。' },
  { id: 'yanan', name: '延安', lon: 109.49, lat: 36.59, kind: 'china', icon: '⭐', year: '1942', desc: '中共陝甘寧邊區中心，同樣承受旱災與封鎖。' },
  { id: 'xian', name: '西安', lon: 108.94, lat: 34.34, kind: 'china', icon: '🚂', year: '1942–43', desc: '災民沿隴海鐵路西逃的主要目的地之一，許多人扒火車、徒步越過潼關。' },
  { id: 'tokyo', name: '東京', lon: 139.69, lat: 35.69, kind: 'war', icon: '🎌', year: '1942', desc: '日本帝國中樞。1942 年日軍在太平洋與東南亞迅速擴張，中國戰場陷入僵持。' },
  { id: 'stalingrad', name: '史達林格勒', lon: 44.52, lat: 48.71, kind: 'war', icon: '⚔️', year: '1942.8–43.2', desc: '二戰最慘烈的戰役之一，吸走了全球目光——河南饑荒因此更難成為國際頭條。' },
  { id: 'alamein', name: '阿拉曼', lon: 28.95, lat: 30.83, kind: 'war', icon: '🛡️', year: '1942.10', desc: '北非戰場的轉捩點，同時期的國際新聞焦點。' },
  { id: 'midway', name: '中途島', lon: -177.37, lat: 28.2, kind: 'war', icon: '⚓', year: '1942.6', desc: '美日海戰轉捩點。太平洋戰局決定了盟國援華物資的優先順序。' },
  { id: 'calcutta', name: '加爾各答', lon: 88.36, lat: 22.57, kind: 'compare', icon: '🍚', year: '1943', desc: '英屬印度孟加拉大饑荒。Mitter 以此對照：戰時政府在糧食、運輸與資訊上的失誤並非中國獨有。' },
  { id: 'newyork', name: '紐約', lon: -73.99, lat: 40.75, kind: 'news', icon: '📰', year: '1943.3', desc: '白修德的河南饑荒報導刊於《時代》雜誌，讓美國讀者看見災情，也促使重慶加速救濟。' },
  { id: 'washington', name: '華盛頓', lon: -77.04, lat: 38.9, kind: 'news', icon: '🏛', year: '1942', desc: '同盟國戰略中心。「先歐後亞」的戰略讓中國戰場得到的資源有限。' }
];

const KIND_COLOR = { core: '#ffcf6b', china: '#f2a03c', war: '#e0604a', compare: '#a995e0', news: '#7cc4ff' };

export const DG_VIEWS = {
  world: { lon: 70, lat: 28, dist: 4.3, caption: '1942 年的世界：歐洲、北非與太平洋戰場同時燃燒。紅色圖釘是戰場，金色是河南災區。' },
  china: { lon: 112, lat: 33, dist: 1.75, caption: '放大中國：紅色為日軍占領區（示意），藍色是黃泛區，橘色斑紋是旱災核心區，亮橘線為災民西逃路線。' },
  henan: { lon: 113, lat: 34, dist: 1.42, caption: '貼近河南：黃河決堤後的河道、隴海鐵路與前線交錯，災民夾在戰線與旱災之間。' },
  news: { lon: 170, lat: 38, dist: 3.4, caption: '新聞之路：記者從洛陽回到重慶發稿，報導再越過太平洋送往紐約。資訊流動的速度，影響了救援的速度。' },
  bengal: { lon: 100, lat: 27, dist: 2.2, caption: '1943 年的兩場饑荒：河南與孟加拉。比較讓我們看見戰時體制的共同困境。' }
};

const SEASONS = [
  { key: 'spring', label: '春分', doy: 80 },
  { key: 'summer', label: '夏至', doy: 173 },
  { key: 'autumn', label: '秋分', doy: 266 },
  { key: 'winter', label: '冬至', doy: 356 }
];

// 經緯度 → 球面座標（與 SphereGeometry 的 UV 對齊）
export function ll2v(lon, lat, r = 1) {
  const phi = (90 - lat) * D2R;
  const th = (lon + 180) * D2R;
  return new T.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
}

function loadTex(url, srgb = true) {
  return new Promise((resolve) => {
    new T.TextureLoader().load(
      url,
      (t) => {
        if (srgb) t.colorSpace = T.SRGBColorSpace;
        t.anisotropy = 8;
        resolve(t);
      },
      undefined,
      () => resolve(null)
    );
  });
}
function solidTex(r, g, b) {
  const t = new T.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

const EARTH_VS = /* glsl */ `
  varying vec2 vUv; varying vec3 vN; varying vec3 vP;
  void main(){ vUv = uv; vN = normal; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const EARTH_FS = /* glsl */ `
  uniform sampler2D uDay; uniform sampler2D uNight; uniform sampler2D uBRC;
  uniform vec3 uSun; uniform vec3 uCam; uniform float uReal; uniform float uLights; uniform vec2 uTexel; uniform float uBump;
  varying vec2 vUv; varying vec3 vN; varying vec3 vP;
  void main(){
    vec3 n = normalize(vN);
    vec3 east = normalize(vec3(n.z, 0.0, -n.x) + 1e-5);
    vec3 north = cross(n, east);
    float h0 = texture2D(uBRC, vUv).r;
    float hx = texture2D(uBRC, vUv + vec2(uTexel.x, 0.0)).r;
    float hy = texture2D(uBRC, vUv + vec2(0.0, uTexel.y)).r;
    vec3 nb = normalize(n - (hx - h0) * uBump * east - (hy - h0) * uBump * north);
    vec3 sun = normalize(uSun);
    vec3 v = normalize(uCam - vP);
    float geo = dot(n, sun);
    float dayAmt = mix(1.0, smoothstep(-0.10, 0.20, geo), uReal);
    vec3 day = texture2D(uDay, vUv).rgb;
    float diff = mix(0.92 + 0.12 * dot(nb, v), max(dot(nb, sun), 0.0) * 1.2 + 0.03, uReal);
    vec3 col = day * diff;
    float rough = texture2D(uBRC, vUv).g;
    vec3 hlf = normalize(sun + v);
    float spec = pow(max(dot(nb, hlf), 0.0), 48.0) * (1.0 - rough) * 0.9 * dayAmt * uReal;
    col += spec * vec3(1.0, 0.92, 0.78);
    vec3 night = texture2D(uNight, vUv).rgb * vec3(1.25, 1.05, 0.78) * 2.2 * uLights;
    col = mix(night + day * 0.018, col, dayAmt);
    float term = smoothstep(0.22, 0.0, abs(geo)) * uReal;
    col = mix(col, col * vec3(1.25, 0.72, 0.48), term * 0.4);
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    float litRim = mix(1.0, smoothstep(-0.25, 0.45, geo), uReal);
    col += vec3(0.32, 0.58, 1.0) * fres * (0.08 + 0.75 * litRim);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const CLOUD_FS = /* glsl */ `
  uniform sampler2D uBRC; uniform vec3 uSun; uniform float uReal; uniform float uShift; uniform float uOpacity;
  varying vec2 vUv; varying vec3 vN; varying vec3 vP;
  void main(){
    float a = texture2D(uBRC, vUv + vec2(uShift, 0.0)).b;
    a = smoothstep(0.12, 0.9, a);
    float lit = mix(1.0, smoothstep(-0.15, 0.35, dot(normalize(vN), normalize(uSun))), uReal);
    vec3 c = mix(vec3(0.05, 0.07, 0.1), vec3(1.0, 0.98, 0.95), lit);
    gl_FragColor = vec4(c, a * uOpacity * (0.25 + 0.75 * lit));
    #include <colorspace_fragment>
  }`;

const ATMO_VS = /* glsl */ `
  varying vec3 vNv; varying vec3 vPv;
  void main(){ vNv = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vPv = mv.xyz; gl_Position = projectionMatrix * mv; }`;
const ATMO_FS = /* glsl */ `
  uniform vec3 uSunView; uniform float uReal;
  varying vec3 vNv; varying vec3 vPv;
  void main(){
    vec3 n = normalize(vNv); vec3 v = normalize(-vPv);
    float rim = pow(clamp(1.0 + dot(n, v) * 1.0, 0.0, 1.0), 2.2);
    float edge = smoothstep(0.0, 0.35, -dot(n, v));
    float lit = mix(1.0, smoothstep(-0.5, 0.6, dot(n, normalize(uSunView))), uReal);
    vec3 c = mix(vec3(0.95, 0.5, 0.25), vec3(0.35, 0.62, 1.0), lit);
    gl_FragColor = vec4(c, rim * edge * (0.25 + 0.95 * lit));
  }`;

export class DeskGlobe {
  constructor({ container, audio, onStatus, onCaption, onPlace, onClock }) {
    this.container = container;
    this.audio = audio;
    this.onStatus = onStatus;
    this.onCaption = onCaption;
    this.onPlace = onPlace;
    this.onClock = onClock;
    this.state = {
      doy: 356, // 1942 冬至
      hourCN: 12.5, // 中國時間（UTC+8）
      flow: false,
      real: true,
      clouds: true,
      lights: true,
      grid: true,
      history: true,
      pins: true,
      space: false
    };
    this.spinVel = 0;
    this.pins = [];
    this.pulses = [];
    this.travelers = [];
  }

  async init() {
    this.onStatus?.('載入 4K 地球影像與著色器中…');
    const stage = createStage(this.container, { fov: 38, near: 0.01, far: 300, position: [0.6, 0.9, 3.9], exposure: 1.05 });
    this.stage = stage;
    const { scene, camera, renderer, controls } = stage;
    controls.minDistance = 1.3;
    controls.maxDistance = 9;
    controls.enablePan = false;
    controls.rotateSpeed = 0.6;
    controls.zoomSpeed = 0.8;
    this.tween = makeCameraTween(camera, controls);
    controls.addEventListener('start', () => this.tween.cancel());

    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;

    const [day, night, brc] = await Promise.all([
      loadTex(TEX + 'earth_day_4096.jpg'),
      loadTex(TEX + 'earth_night_4096.jpg'),
      loadTex(TEX + 'earth_bump_roughness_clouds_4096.jpg', false)
    ]);
    if (!day) this.onStatus?.('衛星影像載入失敗，改用簡化地球（請檢查網路）…');

    // ---- 太陽光 ----
    this.sunLight = new T.DirectionalLight(0xfff1dc, 2.4);
    scene.add(this.sunLight, new T.AmbientLight(0x8090a8, 0.35));
    const spot = new T.SpotLight(0xffd9a0, 18, 12, 0.5, 0.6, 1.4);
    spot.position.set(-2.2, 4.5, 2.6);
    scene.add(spot);
    this.spot = spot;

    // ---- 地球儀階層：tiltGroup（地軸傾斜）→ spin（自轉）→ 地球、雲、圖層、圖釘 ----
    this.tiltGroup = new T.Group();
    this.tiltGroup.rotation.z = -TILT;
    scene.add(this.tiltGroup);
    this.spin = new T.Group();
    this.tiltGroup.add(this.spin);

    const seg = isSmall() ? 96 : 160;
    const sphere = new T.SphereGeometry(1, seg, seg / 2);
    this.earthMat = new T.ShaderMaterial({
      uniforms: {
        uDay: { value: day || solidTex(40, 80, 140) },
        uNight: { value: night || solidTex(0, 0, 0) },
        uBRC: { value: brc || solidTex(0, 255, 0) },
        uSun: { value: new T.Vector3(1, 0, 0) },
        uCam: { value: new T.Vector3(0, 0, 3) },
        uReal: { value: 1 },
        uLights: { value: 1 },
        uBump: { value: 2.6 },
        uTexel: { value: new T.Vector2(1 / 4096, 1 / 2048) }
      },
      vertexShader: EARTH_VS,
      fragmentShader: EARTH_FS
    });
    this.earth = new T.Mesh(sphere, this.earthMat);
    this.earth.name = 'earth';
    this.spin.add(this.earth);

    this.cloudMat = new T.ShaderMaterial({
      uniforms: {
        uBRC: { value: brc || solidTex(0, 0, 0) },
        uSun: { value: new T.Vector3(1, 0, 0) },
        uReal: { value: 1 },
        uShift: { value: 0 },
        uOpacity: { value: brc ? 0.85 : 0 }
      },
      vertexShader: EARTH_VS,
      fragmentShader: CLOUD_FS,
      transparent: true,
      depthWrite: false
    });
    this.clouds = new T.Mesh(new T.SphereGeometry(1.009, seg, seg / 2), this.cloudMat);
    this.spin.add(this.clouds);

    this.atmoMat = new T.ShaderMaterial({
      uniforms: { uSunView: { value: new T.Vector3(1, 0, 0) }, uReal: { value: 1 } },
      vertexShader: ATMO_VS,
      fragmentShader: ATMO_FS,
      side: T.BackSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending
    });
    this.atmo = new T.Mesh(new T.SphereGeometry(1.075, 96, 48), this.atmoMat);
    this.tiltGroup.add(this.atmo);

    this._buildGraticule();
    this._buildHistoryOverlay();
    this._buildPins();
    this._buildArcs();
    this._buildStand();
    this._buildSpace();

    // 互動
    stage.onTap((e) => {
      const hits = stage.pick(e.clientX, e.clientY, this.pins.map((p) => p.hit));
      if (hits.length) this.selectPlace(hits[0].object.userData.place.id);
    });
    renderer.domElement.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const hits = stage.pick(e.clientX, e.clientY, this.pins.map((p) => p.hit));
      renderer.domElement.style.cursor = hits.length ? 'pointer' : 'grab';
    });

    stage.onFrame((dt, t) => this._frame(dt, t));
    this._applySun();
    this.fly('world', 0);
    this.onStatus?.('');
  }

  // ---------- 建構 ----------
  _buildGraticule() {
    const pts = [];
    const r = 1.0025;
    for (let lat = -75; lat <= 75; lat += 15) {
      for (let lon = -180; lon < 180; lon += 3) pts.push(ll2v(lon, lat, r), ll2v(lon + 3, lat, r));
    }
    for (let lon = -180; lon < 180; lon += 15) {
      for (let lat = -88; lat < 88; lat += 3) pts.push(ll2v(lon, lat, r), ll2v(lon, lat + 3, r));
    }
    const g = new T.BufferGeometry().setFromPoints(pts);
    this.grid = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0xe8d6a8, transparent: true, opacity: 0.16, depthWrite: false }));
    // 赤道與南北回歸線
    const special = [];
    [0, 23.44, -23.44].forEach((lat) => {
      for (let lon = -180; lon < 180; lon += 2) special.push(ll2v(lon, lat, 1.003), ll2v(lon + 2, lat, 1.003));
    });
    const sp = new T.LineSegments(
      new T.BufferGeometry().setFromPoints(special),
      new T.LineDashedMaterial({ color: 0xffc46b, dashSize: 0.01, gapSize: 0.008, transparent: true, opacity: 0.45 })
    );
    sp.computeLineDistances();
    this.grid.add(sp);
    this.spin.add(this.grid);
  }

  _buildHistoryOverlay() {
    // 東亞區域高解析度歷史圖層：投影到局部球面上
    const box = { lonMin: 95, lonMax: 128, latMin: 20, latMax: 46 };
    const W = isSmall() ? 1400 : 2400;
    const H = Math.round((W * (box.latMax - box.latMin)) / (box.lonMax - box.lonMin));
    const X = (lon) => ((lon - box.lonMin) / (box.lonMax - box.lonMin)) * W;
    const Y = (lat) => ((box.latMax - lat) / (box.latMax - box.latMin)) * H;
    const P = GEO.polygons;
    const L = GEO.lines;
    const tex = canvasTexture(W, H, (ctx) => {
      const poly = (coords, fill, stroke, lw = 3, dash = null) => {
        ctx.beginPath();
        coords.forEach(([lon, lat], i) => (i ? ctx.lineTo(X(lon), Y(lat)) : ctx.moveTo(X(lon), Y(lat))));
        ctx.closePath();
        if (fill) {
          ctx.fillStyle = fill;
          ctx.fill();
        }
        if (stroke) {
          ctx.setLineDash(dash || []);
          ctx.strokeStyle = stroke;
          ctx.lineWidth = lw;
          ctx.stroke();
          ctx.setLineDash([]);
        }
      };
      const line = (coords, color, lw, dash = null, glow = 0) => {
        ctx.save();
        ctx.beginPath();
        coords.forEach(([lon, lat], i) => (i ? ctx.lineTo(X(lon), Y(lat)) : ctx.moveTo(X(lon), Y(lat))));
        ctx.setLineDash(dash || []);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        if (glow) {
          ctx.shadowColor = color;
          ctx.shadowBlur = glow;
        }
        ctx.stroke();
        ctx.restore();
      };
      // 旱災斑紋
      const hatch = document.createElement('canvas');
      hatch.width = hatch.height = 16;
      const hc = hatch.getContext('2d');
      hc.strokeStyle = 'rgba(240,170,70,0.75)';
      hc.lineWidth = 3;
      hc.beginPath();
      hc.moveTo(0, 16);
      hc.lineTo(16, 0);
      hc.stroke();
      ['manchukuo', 'occ1938', 'occ1937b', 'occGuangzhou'].forEach((k) => P[k] && poly(P[k], 'rgba(201,80,60,0.38)', 'rgba(255,140,110,0.9)', 2.5));
      P.ccpShaanganning && poly(P.ccpShaanganning, 'rgba(210,180,70,0.3)', 'rgba(240,210,100,0.85)', 2, [8, 6]);
      poly(P.henan, 'rgba(255,205,100,0.18)', 'rgba(255,215,120,1)', 4);
      P.drought1942 && poly(P.drought1942, ctx.createPattern(hatch, 'repeat'), null);
      poly(P.floodZone, 'rgba(60,140,220,0.6)', 'rgba(140,200,255,0.95)', 2);
      line(L.yellowOld, 'rgba(120,170,220,0.6)', 2.5, [6, 6]);
      line(L.yellowFlood, '#3d8fe0', 4.5, null, 6);
      line(L.longhai, '#f4ecd8', 3, [10, 6]);
      line(L.pinghan, '#f4ecd8', 3, [10, 6]);
      line(L.front1942, '#ff4a3a', 4, [2, 7], 8);
      line(L.refugeeWest, '#ff9a2e', 7, null, 14);
      line(L.refugeeSouth, '#ff9a2e', 5, [12, 8], 10);
      // 箭頭
      const arrow = (a, b) => {
        const ang = Math.atan2(Y(b[1]) - Y(a[1]), X(b[0]) - X(a[0]));
        ctx.save();
        ctx.translate(X(b[0]), Y(b[1]));
        ctx.rotate(ang);
        ctx.fillStyle = '#ffb054';
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(-10, -10);
        ctx.lineTo(-10, 10);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      const rw = L.refugeeWest;
      arrow(rw[rw.length - 2], rw[rw.length - 1]);
      const rs = L.refugeeSouth;
      arrow(rs[rs.length - 2], rs[rs.length - 1]);
      // 城市點
      GEO.cities.forEach((c) => {
        ctx.beginPath();
        ctx.arc(X(c.c[0]), Y(c.c[1]), 5, 0, Math.PI * 2);
        ctx.fillStyle = '#fff3d6';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#3b2a14';
        ctx.stroke();
      });
    });
    const geo = new T.SphereGeometry(
      1.0035,
      96,
      72,
      (box.lonMin + 180) * D2R,
      (box.lonMax - box.lonMin) * D2R,
      (90 - box.latMax) * D2R,
      (box.latMax - box.latMin) * D2R
    );
    this.history = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    this.spin.add(this.history);
  }

  _buildPins() {
    this.pinGroup = new T.Group();
    this.spin.add(this.pinGroup);
    const up = new T.Vector3(0, 1, 0);
    DG_PLACES.forEach((p) => {
      const color = new T.Color(KIND_COLOR[p.kind]);
      const g = new T.Group();
      g.position.copy(ll2v(p.lon, p.lat, 1.0));
      g.quaternion.setFromUnitVectors(up, g.position.clone().normalize());
      const h = p.kind === 'core' ? 0.085 : 0.055;
      const stalk = new T.Mesh(
        new T.CylinderGeometry(0.0018, 0.0018, h, 6),
        new T.MeshStandardMaterial({ color: 0xd8cfc0, metalness: 0.8, roughness: 0.3 })
      );
      stalk.position.y = h / 2;
      const head = new T.Mesh(
        new T.SphereGeometry(p.kind === 'core' ? 0.016 : 0.011, 16, 12),
        new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.2 })
      );
      head.position.y = h;
      const hit = new T.Mesh(new T.SphereGeometry(0.045, 8, 6), new T.MeshBasicMaterial({ visible: false }));
      hit.position.y = h * 0.7;
      hit.userData.place = p;
      const pulse = new T.Mesh(
        new T.RingGeometry(0.012, 0.016, 32),
        new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false })
      );
      pulse.rotation.x = -Math.PI / 2;
      pulse.position.y = 0.002;
      pulse.userData.phase = Math.random() * 2;
      this.pulses.push(pulse);
      g.add(stalk, head, hit, pulse);

      const el = document.createElement('div');
      el.className = `three-label dg-label k-${p.kind}`;
      el.innerHTML = `<span>${p.icon}</span>${p.name}`;
      const lab = new CSS2DObject(el);
      lab.position.y = h + 0.03;
      g.add(lab);

      this.pinGroup.add(g);
      this.pins.push({ place: p, group: g, hit, head, label: lab, el });
    });
  }

  _arcCurve(a, b, lift) {
    const va = ll2v(a[0], a[1], 1).normalize();
    const vb = ll2v(b[0], b[1], 1).normalize();
    const pts = [];
    const ang = va.angleTo(vb);
    for (let i = 0; i <= 64; i++) {
      const f = i / 64;
      const v = new T.Vector3()
        .copy(va)
        .multiplyScalar(Math.sin((1 - f) * ang) / Math.sin(ang))
        .add(vb.clone().multiplyScalar(Math.sin(f * ang) / Math.sin(ang)));
      pts.push(v.multiplyScalar(1.004 + Math.sin(f * Math.PI) * lift));
    }
    return new T.CatmullRomCurve3(pts);
  }

  _buildArcs() {
    this.arcGroup = new T.Group();
    this.spin.add(this.arcGroup);
    const arcs = [
      { from: [112.45, 34.62], to: [106.55, 29.56], lift: 0.05, color: 0xffd27a, label: '記者回重慶發稿' },
      { from: [106.55, 29.56], to: [-73.99, 40.75], lift: 0.42, color: 0xffe3a3, label: '報導送往紐約' },
      { from: [113.4, 33.9], to: [88.36, 22.57], lift: 0.12, color: 0xb9a6ff, label: '兩場饑荒對照' },
      { from: [-77.04, 38.9], to: [106.55, 29.56], lift: 0.38, color: 0x7cc4ff, label: '援華物資與戰略（駝峰航線等）' }
    ];
    arcs.forEach((a) => {
      const curve = this._arcCurve(a.from, a.to, a.lift);
      const tube = new T.Mesh(
        new T.TubeGeometry(curve, 160, 0.0035, 6, false),
        new T.MeshBasicMaterial({ color: a.color, transparent: true, opacity: 0.75, toneMapped: false })
      );
      this.arcGroup.add(tube);
      const dot = new T.Mesh(new T.SphereGeometry(0.012, 12, 10), new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
      const glow = new T.Sprite(
        new T.SpriteMaterial({ map: this._glowTex(a.color), color: a.color, transparent: true, depthWrite: false, blending: T.AdditiveBlending })
      );
      glow.scale.setScalar(0.08);
      dot.add(glow);
      this.arcGroup.add(dot);
      this.travelers.push({ curve, dot, t: Math.random(), speed: 0.12 / (0.4 + a.lift) });
    });
  }

  _glowTex(color) {
    if (this._glow) return this._glow;
    this._glow = canvasTexture(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    });
    return this._glow;
  }

  _buildStand() {
    const stand = new T.Group();
    this.standGroup = stand;
    const brass = new T.MeshStandardMaterial({ color: 0xc9a25a, metalness: 1, roughness: 0.26 });
    const woodTex = canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#5a3418';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        ctx.strokeStyle = `rgba(${30 + Math.random() * 40},${15 + Math.random() * 20},5,${0.25 + Math.random() * 0.35})`;
        ctx.lineWidth = 1 + Math.random() * 3;
        ctx.beginPath();
        const y = Math.random() * h;
        ctx.moveTo(0, y);
        for (let x = 0; x <= w; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * 6);
        ctx.stroke();
      }
    });
    const wood = new T.MeshStandardMaterial({ map: woodTex, roughness: 0.42, metalness: 0.05 });

    // 子午環（在地軸平面內、跟著傾斜）
    const ringHolder = new T.Group();
    ringHolder.rotation.z = -TILT;
    const ring = new T.Mesh(new T.TorusGeometry(RING_R, 0.016, 16, 240), brass);
    ringHolder.add(ring);
    // 刻度
    const tickGeo = new T.BoxGeometry(0.004, 0.022, 0.034);
    const ticks = new T.InstancedMesh(tickGeo, brass, 36);
    const m = new T.Matrix4();
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), a - Math.PI / 2);
      m.compose(new T.Vector3(Math.cos(a) * RING_R, Math.sin(a) * RING_R, 0), q, new T.Vector3(1, i % 3 === 0 ? 1.8 : 1, 1));
      ticks.setMatrixAt(i, m);
    }
    ringHolder.add(ticks);
    // 軸針
    [-1, 1].forEach((s) => {
      const pin = new T.Mesh(new T.CylinderGeometry(0.009, 0.009, 0.14, 12), brass);
      pin.position.y = s * 1.07;
      const cap = new T.Mesh(new T.SphereGeometry(0.022, 16, 12), brass);
      cap.position.y = s * RING_R;
      ringHolder.add(pin, cap);
    });
    stand.add(ringHolder);

    // 地平環（固定水平）
    const horizon = new T.Mesh(new T.TorusGeometry(1.2, 0.012, 10, 200), brass);
    horizon.rotation.x = Math.PI / 2;
    horizon.position.y = -0.0;
    this.horizon = horizon;
    stand.add(horizon);

    // 支架與底座（車床輪廓）
    const yoke = new T.Mesh(new T.CylinderGeometry(0.03, 0.04, 0.12, 16), brass);
    yoke.position.y = -RING_R - 0.05;
    stand.add(yoke);
    const prof = [
      [0.0, 0], [0.62, 0], [0.64, 0.03], [0.6, 0.07], [0.42, 0.1], [0.36, 0.16], [0.2, 0.2], [0.12, 0.28], [0.1, 0.42], [0.13, 0.48], [0.08, 0.53], [0.06, 0.6]
    ].map(([x, y]) => new T.Vector2(x, y));
    const base = new T.Mesh(new T.LatheGeometry(prof, 64), wood);
    base.position.y = -RING_R - 0.71;
    stand.add(base);
    // 地平環支腳
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const leg = new T.Mesh(new T.CylinderGeometry(0.012, 0.016, 1.28, 10), brass);
      const top = new T.Vector3(Math.cos(a) * 1.2, 0, Math.sin(a) * 1.2);
      const bot = new T.Vector3(Math.cos(a) * 0.4, -RING_R - 0.58, Math.sin(a) * 0.4);
      leg.position.copy(top.clone().add(bot).multiplyScalar(0.5));
      leg.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), top.clone().sub(bot).normalize());
      leg.scale.y = top.distanceTo(bot) / 1.28;
      stand.add(leg);
    }
    // 展台與光暈陰影
    const plinth = new T.Mesh(
      new T.CylinderGeometry(1.5, 1.6, 0.18, 64),
      new T.MeshStandardMaterial({ color: 0x1c1f1d, roughness: 0.6, metalness: 0.1 })
    );
    plinth.position.y = -RING_R - 0.8;
    const shadow = new T.Mesh(
      new T.CircleGeometry(1.0, 48),
      new T.MeshBasicMaterial({
        map: canvasTexture(128, 128, (ctx) => {
          const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
          g.addColorStop(0, 'rgba(0,0,0,0.75)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 128, 128);
        }),
        transparent: true,
        depthWrite: false
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -RING_R - 0.709;
    stand.add(plinth, shadow);
    this.scene.add(stand);
  }

  _buildSpace() {
    const n = isSmall() ? 1500 : 3500;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new T.Vector3().randomDirection().multiplyScalar(60 + Math.random() * 40);
      pos.set([v.x, v.y, v.z], i * 3);
      const c = new T.Color().setHSL(0.55 + Math.random() * 0.15, 0.4, 0.6 + Math.random() * 0.4);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    this.stars = new T.Points(g, new T.PointsMaterial({ size: 0.25, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
    this.stars.visible = false;
    this.scene.add(this.stars);
    // 太陽圖示（太空模式）
    this.sunSprite = new T.Sprite(new T.SpriteMaterial({ map: this._glowTex(), color: 0xffe2a8, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    this.sunSprite.scale.setScalar(6);
    this.sunSprite.visible = false;
    this.scene.add(this.sunSprite);
  }

  get scene() {
    return this.stage.scene;
  }

  // ---------- 太陽與時間 ----------
  _sunParams() {
    const { doy, hourCN } = this.state;
    const decl = 23.44 * Math.sin(((2 * Math.PI) / 365) * (284 + doy));
    const utc = hourCN - 8;
    const lonSS = (((12 - utc) * 15 + 540) % 360) - 180;
    return { decl, lonSS };
  }

  _applySun() {
    const { decl, lonSS } = this._sunParams();
    // 讓太陽固定在畫面右前方，地球依時間自轉（晝夜線因此真實地掃過大地）
    const alpha0 = 0.95; // 太陽在傾斜座標中的方位角
    const L = lonSS * D2R;
    const aLocal = Math.atan2(Math.cos(L), -Math.sin(L));
    this.spin.rotation.y = alpha0 - aLocal;
    const d = decl * D2R;
    const sunG = new T.Vector3(Math.sin(alpha0) * Math.cos(d), Math.sin(d), Math.cos(alpha0) * Math.cos(d));
    this.sunWorld = sunG.applyAxisAngle(new T.Vector3(0, 0, 1), -TILT).normalize();
    this.sunLight.position.copy(this.sunWorld).multiplyScalar(10);
    this.sunSprite.position.copy(this.sunWorld).multiplyScalar(55);

    // 鄭州日照時數
    const phi = 34.76 * D2R;
    const cosH = -Math.tan(phi) * Math.tan(d);
    const dayLen = (2 * Math.acos(Math.max(-1, Math.min(1, cosH)))) / D2R / 15;
    const localSolar = (this.state.hourCN - 8 + 113.65 / 15 + 24) % 24;
    const elev = Math.asin(Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos((localSolar - 12) * 15 * D2R)) / D2R;
    this.onClock?.({ decl, lonSS, dayLen, elev, ...this.state });
  }

  setSeason(key) {
    const s = SEASONS.find((x) => x.key === key);
    if (!s) return;
    this.state.doy = s.doy;
    this._applySun();
    this.audio?.playChime?.(key === 'winter' ? 392 : key === 'summer' ? 659.25 : 523.25);
  }
  setDoy(doy) {
    this.state.doy = doy;
    this._applySun();
  }
  setHour(h) {
    this.state.hourCN = ((h % 24) + 24) % 24;
    this._applySun();
  }
  setFlow(on) {
    this.state.flow = on;
  }
  spinImpulse() {
    this.spinVel = 7.5;
    this.audio?.playGlobeSpin?.();
  }

  setOption(key, on) {
    this.state[key] = on;
    if (!this.earth) return;
    this.clouds.visible = this.state.clouds;
    this.grid.visible = this.state.grid;
    this.history.visible = this.state.history;
    this.pinGroup.visible = this.state.pins;
    this.arcGroup.visible = this.state.pins;
    this.earthMat.uniforms.uLights.value = this.state.lights ? 1 : 0;
    const real = this.state.real ? 1 : 0;
    this.earthMat.uniforms.uReal.value = real;
    this.cloudMat.uniforms.uReal.value = real;
    this.atmoMat.uniforms.uReal.value = real;
    if (key === 'space') {
      this.standGroup.visible = !on;
      this.stars.visible = on;
      this.sunSprite.visible = on;
      this.spot.visible = !on;
      this.container.classList.toggle('is-space', on);
      this.audio?.playWhoosh?.();
    } else {
      this.audio?.playClick?.();
    }
  }

  // ---------- 導覽 ----------
  _placeWorld(lon, lat, r = 1) {
    const v = ll2v(lon, lat, r);
    this.tiltGroup.updateMatrixWorld(true);
    return v.applyMatrix4(this.spin.matrixWorld);
  }

  fly(key, duration = 2.2) {
    const s = DG_VIEWS[key];
    if (!s || !this.stage) return;
    const dir = this._placeWorld(s.lon, s.lat).normalize();
    // 讓北方朝上：鏡頭稍微偏上方
    const pos = dir.clone().multiplyScalar(s.dist).add(new T.Vector3(0, s.dist * 0.08, 0));
    if (duration === 0) {
      this.stage.camera.position.copy(pos);
    } else {
      this.tween.to(pos, new T.Vector3(0, 0, 0), duration);
      this.audio?.playWhoosh?.();
    }
    this.onCaption?.(s.caption);
  }

  selectPlace(id) {
    const pin = this.pins.find((p) => p.place.id === id);
    if (!pin) return;
    this.pins.forEach((p) => p.el.classList.toggle('active', p === pin));
    const p = pin.place;
    const dist = Math.max(1.55, Math.min(this.stage.camera.position.length(), 2.6));
    const pos = this._placeWorld(p.lon, p.lat).normalize().multiplyScalar(dist);
    this.tween.to(pos, new T.Vector3(0, 0, 0), 1.6);
    this.audio?.playPin?.(p.kind);
    this.onPlace?.(p);
  }

  // ---------- 每格更新 ----------
  _frame(dt, t) {
    if (!this.earth) return;
    const st = this.state;
    if (st.flow || Math.abs(this.spinVel) > 0.01) {
      st.hourCN = (st.hourCN + dt * (st.flow ? 1.2 : 0) + dt * this.spinVel + 24) % 24;
      this.spinVel *= Math.pow(0.35, dt);
      this._applySun();
    }
    this.tween.update(dt, true);

    // 著色器所需的物體座標系向量
    this.earth.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(this.earth.matrixWorld).invert();
    this.earthMat.uniforms.uSun.value.copy(this.sunWorld).transformDirection(inv);
    this.earthMat.uniforms.uCam.value.copy(this.stage.camera.position).applyMatrix4(inv);
    this.cloudMat.uniforms.uSun.value.copy(this.earthMat.uniforms.uSun.value);
    this.cloudMat.uniforms.uShift.value = (t * 0.0018) % 1;
    this.atmoMat.uniforms.uSunView.value.copy(this.sunWorld).transformDirection(this.stage.camera.matrixWorldInverse);

    // 圖釘脈衝與背面標籤隱藏
    this.pulses.forEach((p) => {
      const k = ((t * 0.7 + p.userData.phase) % 1.6) / 1.6;
      p.scale.setScalar(1 + k * 3.2);
      p.material.opacity = 0.85 * (1 - k);
    });
    const cam = this.stage.camera.position;
    const camDist = cam.length();
    const wp = new T.Vector3();
    this.pins.forEach((pin) => {
      pin.group.getWorldPosition(wp);
      const facing = wp.clone().normalize().dot(cam.clone().sub(wp).normalize());
      const important = pin.place.kind === 'core' || camDist < 2.4 || pin.el.classList.contains('active');
      pin.label.visible = st.pins && facing > 0.12 && important;
    });
    this.travelers.forEach((tr) => {
      tr.t = (tr.t + dt * tr.speed) % 1;
      tr.dot.position.copy(tr.curve.getPointAt(tr.t));
    });
    if (this.stars.visible) this.stars.rotation.y += dt * 0.004;
  }

  resize() {
    this.stage?.resize();
  }
}

export const DG_SEASONS = SEASONS;
