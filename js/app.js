import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { CHAPTERS, SEASONS, WEATHERS, TIME_PRESETS, formatClock } from './data.js';
import { CHAPTER_VIEWS, CHAPTER_SEL, CASEL } from './sel-data.js';
import { SoundEngine } from './audio.js';
import { SceneWorld } from './world.js';
import { DashboardManager } from './dashboards.js';
import { SELManager } from './sel.js';
import { Illustrations } from './illustrations.js';
import { whenVisible } from './loader.js';
import { initPWA, toast } from './pwa.js';

initPWA();

const $ = (id) => document.getElementById(id);

const PANORAMA_POS = new T.Vector3(21, 15.5, 24);
const PANORAMA_TARGET = new T.Vector3(0, 1.2, -1);
const FILM_WARMTH = [0.1, 0.22, 0.3, 0.24, 0.18, 0.06];

let chapterIdx = 0;
let autoPlayTimer = null;
let timeFlowOn = false;
let env = { ...CHAPTERS[0].defaultEnv };
let answers = {};
try {
  answers = JSON.parse(localStorage.getItem('henan1942') || '{}');
} catch {}

// --- Core Systems ---
const audio = new SoundEngine();
const dashboards = new DashboardManager();
const sel = new SELManager({ audio });

const viewEl = $('view');
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(46, 1, 0.1, 260);
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
viewEl.append(renderer.domElement);
$('loading')?.remove();

// --- Cinematic post-processing: bloom + vignette + film grain + historical sepia ---
const FilmShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.032 },
    uWarmth: { value: FILM_WARMTH[0] }
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uGrain; uniform float uWarmth; varying vec2 vUv;
    float rand(vec2 co){ return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      vec3 sepia = vec3(l * 1.07, l * 0.95, l * 0.78);
      c.rgb = mix(c.rgb, sepia, uWarmth);
      float d = length(vUv - 0.5);
      c.rgb *= mix(1.0, 0.58, smoothstep(0.32, 0.78, d));
      c.rgb += (rand(vUv * 1000.0 + fract(uTime) * 61.0) - 0.5) * uGrain;
      gl_FragColor = c;
    }`
};
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new T.Vector2(640, 400), 0.42, 0.55, 0.82);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());
const filmPass = new ShaderPass(FilmShader);
composer.addPass(filmPass);
let fxOn = !(window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 760);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.maxPolarAngle = Math.PI / 2.06;
controls.minDistance = 3.2;
controls.maxDistance = 58;
controls.touches = { ONE: T.TOUCH.ROTATE, TWO: T.TOUCH.DOLLY_PAN };

const world = new SceneWorld(scene, audio);

// --- Smooth Camera Tween ---
let cameraTween = null;
function flyTo(pos, target, duration = 0.75) {
  cameraTween = {
    startPos: camera.position.clone(),
    startTarget: controls.target.clone(),
    endPos: pos.clone(),
    endTarget: target.clone(),
    elapsed: 0,
    duration
  };
}

function resetPanorama(immediate = false) {
  if (immediate) {
    cameraTween = null;
    camera.position.copy(PANORAMA_POS);
    controls.target.copy(PANORAMA_TARGET);
    controls.update();
  } else {
    flyTo(PANORAMA_POS, PANORAMA_TARGET, 0.8);
  }
}

function chapterView(i, duration = 1.8) {
  const v = CHAPTER_VIEWS[i];
  flyTo(new T.Vector3(...v.pos), new T.Vector3(...v.target), duration);
}

function focusObject(obj) {
  if (!obj) return;
  const wp = new T.Vector3();
  obj.getWorldPosition(wp);
  const off = obj.userData.focusOffset || [4.2, 2.8, 5.0];
  let camPos = wp.clone().add(new T.Vector3(off[0], off[1], off[2]));
  if (obj.userData.character) {
    // 鏡頭移到人物正前方，看見臉部表情
    const yaw = obj.rotation.y + 0.35;
    const d = obj.userData.character.isChild ? 2.3 : 3.0;
    camPos = wp.clone().add(new T.Vector3(Math.sin(yaw) * d, 1.7, Math.cos(yaw) * d));
  }
  const target = wp.clone().add(new T.Vector3(0, obj.userData.character ? 1.3 : 1.0, 0));
  flyTo(camPos, target, 0.8);
}

controls.addEventListener('start', () => {
  cameraTween = null;
});

// --- Interaction & Speech Card ---
let currentTargets = [];
let activeTargetObj = null;

/** mode: 'click'（場景點擊／人物按鈕）或 'action'（觸發動作按鈕） */
function interact(obj, mode = 'click') {
  if (!obj) return;
  activeTargetObj = obj;
  world.selectObject(obj);
  const ch = obj.userData.character;
  if (ch) {
    if (mode === 'action') obj.userData.action?.();
    else ch.stopWalk();
    world.talk(obj);
    sel.renderPersona(obj.userData.id, (kind) => world.reactCharacter(obj, kind));
    $('sc-act').textContent = '切換行走／停駐';
  } else {
    obj.userData.action?.();
    sel.clearPersona();
    $('sc-act').textContent = '觸發動作';
  }
  const { name, role, desc } = obj.userData;
  $('info').textContent = `${name}｜${desc}`;
  $('sc-name').textContent = name;
  $('sc-role').textContent = role ? ` · ${role}` : '';
  $('sc-desc').textContent = desc;
  $('speech-card').classList.remove('hidden');
  $('speech-card').classList.toggle('is-person', !!ch);
}

function closeSpeech() {
  $('speech-card').classList.add('hidden');
  world.selectObject(null);
  activeTargetObj = null;
}
$('sc-close').onclick = closeSpeech;
$('sc-act').onclick = () => activeTargetObj && interact(activeTargetObj, 'action');
$('sc-focus').onclick = () => activeTargetObj && focusObject(activeTargetObj);

// --- Environment Sync ---
function syncEnvUI() {
  const h = ((env.time % 24) + 24) % 24;
  $('time-slider').value = h.toFixed(1);
  $('time-readout').textContent = formatClock(h);
  $('season-readout').textContent = SEASONS[env.season].full;
  $('weather-readout').textContent = WEATHERS[env.weather].label;
  [...$('season-btns').children].forEach((b) => b.classList.toggle('active', b.dataset.season === env.season));
  [...$('weather-btns').children].forEach((b) => b.classList.toggle('active', b.dataset.weather === env.weather));
  world.applyEnvironment(env);
  dashboards.renderClimate(env, chapterIdx);
  audio.applyEnvironment(env, chapterIdx, CHAPTERS[chapterIdx].musicMood);
}

// --- Cinematic chapter title card ---
function showChapterCard(i) {
  const ch = CHAPTERS[i];
  const comp = CASEL[CHAPTER_SEL[i].competency];
  $('cc-num').textContent = `第 ${i + 1} 幕 · ${ch.date}`;
  $('cc-title').textContent = ch.title;
  $('cc-sub').textContent = ch.subtitle;
  $('cc-sel').textContent = `SEL 焦點｜${comp.icon} ${comp.label}`;
  const card = $('chapter-card');
  card.classList.remove('show');
  void card.offsetWidth;
  card.classList.add('show');
}

// --- Chapter Loading ---
function showChapter(n, syncEnv = true) {
  chapterIdx = (n + CHAPTERS.length) % CHAPTERS.length;
  const ch = CHAPTERS[chapterIdx];

  $('date').textContent = ch.date;
  $('heading').textContent = ch.title;
  $('subtitle').textContent = ch.subtitle;
  $('story').textContent = ch.story;
  $('question').textContent = ch.question;
  $('progress').value = chapterIdx;
  $('answer').value = answers[chapterIdx] || '';
  $('hud-chapter-pill').textContent = `第 ${chapterIdx + 1} 幕 · ${ch.title}`;
  $('info').textContent = '點選 3D 場景中的人物、建築、機關或金色「史料光點」展開互動。';
  closeSpeech();

  [...$('timeline').children].forEach((b, i) => b.classList.toggle('active', i === chapterIdx));
  if (syncEnv) env = { ...ch.defaultEnv };

  currentTargets = world.build(chapterIdx);
  const objs = $('objects');
  objs.replaceChildren();
  currentTargets.forEach((obj) => {
    const b = document.createElement('button');
    const isChar = !!obj.userData.character;
    const isSpot = obj.userData.id?.startsWith('spot-');
    b.className = isChar ? 'chip-person' : isSpot ? 'chip-spot' : '';
    b.textContent = `${isChar ? '🧑 ' : isSpot ? '✨ ' : ''}${obj.userData.name.replace('史料光點：', '')}`;
    b.onclick = () => {
      interact(obj, 'click');
      focusObject(obj);
    };
    objs.append(b);
  });

  sel.setChapter(
    chapterIdx,
    currentTargets.filter((o) => o.userData.character).map((o) => o.userData.id)
  );
  syncEnvUI();
  dashboards.renderChapterDashboards(chapterIdx);
  showChapterCard(chapterIdx);
  chapterView(chapterIdx);
  audio.playPageTurn();
  if (chapterIdx === 3) setTimeout(() => audio.playTrainWhistle(), 1200);
  if (chapterIdx === 5) setTimeout(() => audio.playBell(98), 900);
}

// --- Build Static Controls ---
CHAPTERS.forEach((ch, i) => {
  const b = document.createElement('button');
  b.textContent = `${i + 1} ${ch.title}`;
  b.onclick = () => showChapter(i, true);
  $('timeline').append(b);
});

TIME_PRESETS.forEach((p) => {
  const b = document.createElement('button');
  b.textContent = p.label;
  b.onclick = () => {
    env.time = p.time;
    syncEnvUI();
  };
  $('time-presets').append(b);
});

Object.entries(SEASONS).forEach(([key, s]) => {
  const b = document.createElement('button');
  b.textContent = s.label;
  b.dataset.season = key;
  b.onclick = () => {
    env.season = key;
    syncEnvUI();
  };
  $('season-btns').append(b);
});

Object.entries(WEATHERS).forEach(([key, w]) => {
  const b = document.createElement('button');
  b.textContent = w.label;
  b.dataset.weather = key;
  b.onclick = () => {
    env.weather = key;
    syncEnvUI();
  };
  $('weather-btns').append(b);
});

// --- Event Listeners ---
$('prev').onclick = () => showChapter(chapterIdx - 1, true);
$('next').onclick = () => showChapter(chapterIdx + 1, true);
$('progress').oninput = (e) => showChapter(+e.target.value, true);

[$('reset'), $('reset-top'), $('hud-reset')].forEach((b) => (b.onclick = () => resetPanorama(false)));
$('hud-view').onclick = () => chapterView(chapterIdx, 1.2);

$('hud-fullscreen').onclick = async () => {
  if (!document.fullscreenElement) await viewEl.requestFullscreen?.();
  else await document.exitFullscreen?.();
};

function syncFxBtn() {
  $('hud-fx').textContent = `電影質感：${fxOn ? '開' : '關'}`;
  $('hud-fx').classList.toggle('on', fxOn);
}
$('hud-fx').onclick = () => {
  fxOn = !fxOn;
  syncFxBtn();
};
syncFxBtn();

$('time-slider').oninput = (e) => {
  env.time = parseFloat(e.target.value);
  syncEnvUI();
};

$('time-flow').onclick = () => {
  timeFlowOn = !timeFlowOn;
  $('time-flow').textContent = `⏱ 時間流動：${timeFlowOn ? '開' : '關'}`;
  $('time-flow').classList.toggle('active', timeFlowOn);
};

$('sync-env').onclick = () => {
  env = { ...CHAPTERS[chapterIdx].defaultEnv };
  syncEnvUI();
};

$('play').onclick = () => {
  if (autoPlayTimer) {
    clearInterval(autoPlayTimer);
    autoPlayTimer = null;
    $('play').textContent = '▶ 自動播放';
  } else {
    if (chapterIdx === CHAPTERS.length - 1) showChapter(0, true);
    autoPlayTimer = setInterval(() => {
      if (chapterIdx === CHAPTERS.length - 1) {
        clearInterval(autoPlayTimer);
        autoPlayTimer = null;
        $('play').textContent = '▶ 自動播放';
      } else {
        showChapter(chapterIdx + 1, true);
      }
    }, 20000);
    $('play').textContent = 'Ⅱ 暫停播放';
  }
};

// Audio controls (Tone.js)
$('sound').onclick = async () => {
  const nextState = !audio.enabled;
  $('sound').disabled = true;
  if (nextState && !audio.started) $('audio-status-label').textContent = '載入 Tone.js 中…';
  try {
    await audio.setEnabled(nextState);
  } finally {
    $('sound').disabled = false;
  }
  if (nextState && !audio.started) {
    audio.enabled = false;
    $('audio-status-label').textContent = 'Tone.js 載入失敗';
    toast('音訊引擎載入失敗，請確認網路連線。');
  }
  const on = audio.enabled && audio.started;
  $('sound').innerHTML = `<svg class="ic" aria-hidden="true"><use href="assets/icons/sprite.svg#i-${on ? 'mute' : 'sound'}"/></svg><span class="lbl">${on ? '關閉音訊' : '開啟音訊'}</span>`;
  $('sound').setAttribute('aria-pressed', String(on));
  if (on) $('audio-status-label').textContent = 'Tone.js 運作中';
  else if (!nextState) $('audio-status-label').textContent = '待機';
};
$('toggle-ambience').onclick = () => {
  const next = !audio.ambienceOn;
  audio.setLayerToggles({ ambienceOn: next });
  $('toggle-ambience').textContent = `環境聲景：${next ? '開' : '關'}`;
  $('toggle-ambience').classList.toggle('active', next);
};
$('toggle-music').onclick = () => {
  const next = !audio.musicOn;
  audio.setLayerToggles({ musicOn: next });
  $('toggle-music').textContent = `歷史配樂：${next ? '開' : '關'}`;
  $('toggle-music').classList.toggle('active', next);
};
$('vol-slider').oninput = (e) => audio.setLayerToggles({ masterVol: parseFloat(e.target.value) });
$('toggle-ui-sfx')?.addEventListener('click', () => {
  audio.uiSfxOn = !audio.uiSfxOn;
  $('toggle-ui-sfx').textContent = `介面音效：${audio.uiSfxOn ? '開' : '關'}`;
  $('toggle-ui-sfx').classList.toggle('active', audio.uiSfxOn);
});

// 全站按鈕的輕微點擊音（可在儀表板關閉）；章節導覽附帶「呼嘯」轉場音
document.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('button, .site-nav a, .dock a');
    if (b && b.id !== 'sound') audio.playUiTick();
    if (e.target.closest('.site-nav a, .dock a')) audio.playWhoosh();
  },
  true
);

$('bubble-toggle').onchange = (e) => world.setBubblesVisible(e.target.checked);
$('calm-top').onclick = () => sel.openBreathing();

// Voice narration
$('voice').onclick = () => {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(`${CHAPTERS[chapterIdx].title}。${CHAPTERS[chapterIdx].story}`);
  u.lang = 'zh-TW';
  u.rate = 0.88;
  window.speechSynthesis.speak(u);
};

// Reflection persistence & export
$('answer').oninput = (e) => {
  answers[chapterIdx] = e.target.value;
  try {
    localStorage.setItem('henan1942', JSON.stringify(answers));
  } catch {}
};

// --- Illustrations, historiography & lazy 3D modules ---
let prism = null;
const illus = new Illustrations({
  audio,
  onLens: (id) => {
    illus.setActiveCard(id);
    illus.highlightLens(id);
    prism?.selectById(id);
  }
});

$('export').onclick = () => {
  const text =
    CHAPTERS.map((c, i) => `【${c.date}｜${c.title}】\n思辨問題：${c.question}\n我的筆記：${answers[i] || '（未填寫）'}`).join('\n\n') +
    '\n' +
    sel.exportText() +
    '\n' +
    illus.exportText() +
    (bundle ? bundle.exportText() : '');
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '1942-學習紀錄.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// MapLibre：詳細中國地圖（進入畫面才載入）
let histMap = null;
whenVisible($('map-section'), async () => {
  const status = (t) => {
    $('map-status').textContent = t;
    $('map-status').classList.toggle('hidden', !t);
  };
  try {
    const { HistoryMap } = await import('./geomap.js');
    histMap = new HistoryMap({
      container: 'hist-map',
      audio,
      onStatus: status,
      onCaption: (caption, label) => {
        $('map-caption').innerHTML = `<strong>${label || ''}</strong>　${caption}`;
      }
    });
    await histMap.init();
  } catch (e) {
    console.error(e);
    status('地圖載入失敗：請確認網路連線（需連線至 jsDelivr 與 OpenFreeMap）。');
  }
});
document.querySelectorAll('#era-btns button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#era-btns button').forEach((x) => x.classList.toggle('active', x === b));
    histMap?.setEra(b.dataset.era);
  };
});
document.querySelectorAll('#map-layers input').forEach((inp) => {
  inp.onchange = () => histMap?.setLayer(inp.dataset.group, inp.checked);
});
$('map-terrain').onchange = (e) => histMap?.setTerrain(e.target.checked);
$('map-tour-next').onclick = () => {
  const i = histMap?.tour(1);
  if (i !== undefined) {
    const era = ['1942', '1942', '1942', '1942', '1942', '1944'][i];
    document.querySelectorAll('#era-btns button').forEach((x) => x.classList.toggle('active', x.dataset.era === era));
  }
};
$('map-tour-prev').onclick = () => histMap?.tour(-1);

// 地圖 / 3D 地球 分頁
let globe = null;
document.querySelectorAll('#geo-tabs .tab-btn').forEach((btn) => {
  btn.onclick = async () => {
    document.querySelectorAll('#geo-tabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.geo-pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === btn.dataset.tab));
    if (btn.dataset.tab === 'map') histMap?.resize();
    if (btn.dataset.tab === 'globe') {
      if (!globe) {
        const status = (t) => {
          $('globe-status').textContent = t;
          $('globe-status').classList.toggle('hidden', !t);
        };
        try {
          const { HistoryGlobe } = await import('./globe.js');
          globe = new HistoryGlobe({
            container: 'hist-globe',
            audio,
            onStatus: status,
            onCaption: (c) => ($('globe-caption').textContent = c)
          });
          await globe.init();
        } catch (e) {
          console.error(e);
          status('3D 地球載入失敗：請確認網路連線（需連線至 jsDelivr）。');
        }
      } else {
        globe.resize();
      }
    }
  };
});
document.querySelectorAll('#globe-btns button').forEach((b) => {
  b.onclick = () => globe?.fly(b.dataset.view);
});
document.querySelectorAll('#globe-imagery [data-imagery]').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#globe-imagery [data-imagery]').forEach((x) => x.classList.toggle('active', x === b));
    globe?.setImagery(b.dataset.imagery);
  };
});
$('globe-light').onclick = () => {
  const on = $('globe-light').getAttribute('aria-pressed') !== 'true';
  $('globe-light').setAttribute('aria-pressed', String(on));
  $('globe-light').classList.toggle('active', on);
  globe?.setLighting(on);
};

// Babylon.js 史觀稜鏡
whenVisible($('prism-canvas'), async () => {
  const status = (t) => {
    $('prism-status').textContent = t;
    $('prism-status').classList.toggle('hidden', !t);
  };
  try {
    const { PerspectivePrism } = await import('./prism.js');
    prism = new PerspectivePrism({
      canvas: $('prism-canvas'),
      audio,
      onStatus: status,
      onSelect: (id) => {
        illus.setActiveCard(id);
        illus.highlightLens(id === 'synthesis' ? null : id);
      }
    });
    await prism.init();
  } catch (e) {
    console.error(e);
    status('3D 展廳載入失敗：請確認網路連線（需連線至 jsDelivr）。');
  }
});
$('prism-all').onclick = () => prism?.synthesis();

// Dashboard Tabs & Expand All
let allExpanded = false;
$('dash-tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (!btn || allExpanded) return;
  const tab = btn.dataset.tab;
  document.querySelectorAll('#dash-tabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
  document.querySelectorAll('#dashboards-panel .tab-pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === tab));
});

$('toggle-all-tabs').onclick = () => {
  allExpanded = !allExpanded;
  $('toggle-all-tabs').textContent = allExpanded ? '分頁檢視' : '全部展開';
  $('dash-tabs').style.display = allExpanded ? 'none' : 'flex';
  const activeTab = document.querySelector('#dash-tabs .tab-btn.active')?.dataset.tab || 'climate';
  document.querySelectorAll('#dashboards-panel .tab-pane').forEach((p) => {
    p.classList.toggle('active', allExpanded || p.dataset.pane === activeTab);
  });
};

// --- Raycasting (Hover Tooltip & Tap/Click) ---
const raycaster = new T.Raycaster();
const pointerNdc = new T.Vector2();
let pointerDownXY = null;
const tooltipEl = $('hud-tooltip');

function pickTarget(clientX, clientY) {
  const r = renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((clientX - r.left) / r.width) * 2 - 1;
  pointerNdc.y = -((clientY - r.top) / r.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
  const hits = raycaster.intersectObjects(currentTargets, true);
  if (!hits.length) return null;
  let obj = hits[0].object;
  while (obj && !currentTargets.includes(obj)) obj = obj.parent;
  return obj || null;
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownXY = [e.clientX, e.clientY];
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  const hit = pickTarget(e.clientX, e.clientY);
  if (hit) {
    tooltipEl.textContent = `${hit.userData.name}（${hit.userData.character ? '點擊對話' : '點擊互動'}）`;
    tooltipEl.classList.add('visible');
    renderer.domElement.style.cursor = 'pointer';
  } else {
    tooltipEl.classList.remove('visible');
    renderer.domElement.style.cursor = 'grab';
  }
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (!pointerDownXY) return;
  const dist = Math.hypot(e.clientX - pointerDownXY[0], e.clientY - pointerDownXY[1]);
  pointerDownXY = null;
  if (dist > 7) return;
  const hit = pickTarget(e.clientX, e.clientY);
  if (hit) interact(hit, 'click');
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('speech-card').classList.contains('hidden')) closeSpeech();
});

// --- Resize & Boot ---
new ResizeObserver(() => {
  const w = viewEl.clientWidth || 640;
  const h = viewEl.clientHeight || 400;
  renderer.setSize(w, h);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}).observe(viewEl);

resetPanorama(true);
showChapter(0, true);

// --- Animation Loop ---
let prevMs = performance.now();
let fpsSmooth = 60;

// 3D 村落離開畫面或分頁隱藏時暫停渲染（省電，也讓其他 3D 區塊更流暢）
let stageOnScreen = true;
if ('IntersectionObserver' in window) {
  new IntersectionObserver((es) => (stageOnScreen = es.some((e) => e.isIntersecting)), { rootMargin: '60px' }).observe(viewEl);
}

renderer.setAnimationLoop((nowMs) => {
  if (!stageOnScreen || document.hidden) {
    prevMs = nowMs;
    return;
  }
  const dt = Math.min(0.05, (nowMs - prevMs) / 1000);
  prevMs = nowMs;
  if (dt > 0) fpsSmooth = fpsSmooth * 0.92 + (1 / dt) * 0.08;

  if (timeFlowOn) {
    env.time = (env.time + dt * 0.55) % 24;
    syncEnvUI();
  }

  if (cameraTween) {
    cameraTween.elapsed += dt;
    const t = Math.min(1, cameraTween.elapsed / cameraTween.duration);
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    camera.position.lerpVectors(cameraTween.startPos, cameraTween.endPos, ease);
    controls.target.lerpVectors(cameraTween.startTarget, cameraTween.endTarget, ease);
    if (t >= 1) cameraTween = null;
  }

  controls.autoRotate = !!autoPlayTimer && !cameraTween;
  controls.autoRotateSpeed = 0.45;

  world.update(nowMs / 1000, dt, camera);
  controls.update();

  if (fxOn) {
    filmPass.uniforms.uTime.value = nowMs / 1000;
    const tw = FILM_WARMTH[chapterIdx];
    filmPass.uniforms.uWarmth.value += (tw - filmPass.uniforms.uWarmth.value) * Math.min(1, dt * 1.5);
    composer.render(dt);
  } else {
    renderer.render(scene, camera);
  }
  dashboards.updateLiveTelemetry(nowMs, world, camera, controls, audio, fpsSmooth);
});

// =====================================================================
// 新增：Three.js 精緻 3D 地球儀
// =====================================================================
let deskGlobe = null;
const pad2 = (n) => String(n).padStart(2, '0');
const fmtHour = (h) => `${pad2(Math.floor(h))}:${pad2(Math.floor((h % 1) * 60))}`;

function renderDayBar({ dayLen, hourCN }) {
  // 鄭州地方太陽時 ≈ 中國時間 − 0.42 小時，因此正午約在 12:25
  const noon = 12 + 0.42;
  const rise = noon - dayLen / 2;
  const set = noon + dayLen / 2;
  const x = (h) => 10 + (h / 24) * 220;
  $('dg-daybar').innerHTML = `
    <defs><linearGradient id="dbGrad" x1="0" x2="1"><stop offset="0" stop-color="#e98a45"/><stop offset=".5" stop-color="#ffd27a"/><stop offset="1" stop-color="#e98a45"/></linearGradient></defs>
    <rect x="10" y="10" width="220" height="14" rx="7" fill="#1b2436"/>
    <rect x="${x(rise)}" y="10" width="${x(set) - x(rise)}" height="14" rx="7" fill="url(#dbGrad)"/>
    <line x1="${x(hourCN)}" x2="${x(hourCN)}" y1="5" y2="29" stroke="#fff" stroke-width="2"/>
    <circle cx="${x(hourCN)}" cy="5" r="3" fill="#fff"/>
    ${[0, 6, 12, 18, 24].map((h) => `<text x="${x(h)}" y="38" font-size="7.5" fill="#a89e8c" text-anchor="middle">${h}</text>`).join('')}`;
}

function setupDeskGlobe() {
  const seasonsEl = $('dg-seasons');
  [['spring', '🌸 春分'], ['summer', '☀️ 夏至'], ['autumn', '🍂 秋分'], ['winter', '❄️ 冬至']].forEach(([k, l]) => {
    const b = document.createElement('button');
    b.textContent = l;
    b.dataset.season = k;
    b.classList.toggle('active', k === 'winter');
    b.onclick = () => {
      seasonsEl.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      deskGlobe?.setSeason(k);
    };
    seasonsEl.append(b);
  });

  const status = (t) => {
    $('dg-status').textContent = t;
    $('dg-status').classList.toggle('hidden', !t);
  };
  whenVisible($('globe-section'), async () => {
    try {
      const { DeskGlobe, DG_PLACES } = await import('./desk-globe.js');
      const SEASON_NAME = { 80: '春分', 173: '夏至', 266: '秋分', 356: '冬至' };
      deskGlobe = new DeskGlobe({
        container: $('dg-view'),
        audio,
        onStatus: status,
        onCaption: (c) => ($('dg-caption').textContent = c),
        onPlace: (p) => {
          $('dg-card-icon').textContent = p.icon;
          $('dg-card-name').textContent = p.name;
          $('dg-card-year').textContent = p.year;
          $('dg-card-desc').textContent = p.desc;
          $('dg-card').classList.remove('hidden');
          document.querySelectorAll('#dg-places button').forEach((b) => b.classList.toggle('active', b.dataset.id === p.id));
        },
        onClock: (c) => {
          const name = SEASON_NAME[c.doy] || `第 ${c.doy} 天`;
          const isDay = c.elev > 0;
          $('dg-clock').textContent = `1942 ${name} · 中國時間 ${fmtHour(c.hourCN)} · 鄭州${isDay ? '白天 ☀️' : '夜晚 🌙'}`;
          $('dg-hour-read').textContent = fmtHour(c.hourCN);
          if (document.activeElement !== $('dg-hour')) $('dg-hour').value = c.hourCN.toFixed(1);
          $('dg-sun-read').innerHTML = `太陽直射 <b>${Math.abs(c.decl).toFixed(1)}°${c.decl >= 0 ? 'N' : 'S'}</b>　鄭州晝長 <b>${c.dayLen.toFixed(1)} 小時</b>　太陽高度 <b>${c.elev.toFixed(0)}°</b>`;
          renderDayBar(c);
        }
      });
      await deskGlobe.init();
      const places = $('dg-places');
      DG_PLACES.forEach((p) => {
        const b = document.createElement('button');
        b.className = `place-chip k-${p.kind}`;
        b.dataset.id = p.id;
        b.innerHTML = `<span>${p.icon}</span>${p.name}<small>${p.year}</small>`;
        b.onclick = () => deskGlobe.selectPlace(p.id);
        places.append(b);
      });
    } catch (e) {
      console.error(e);
      status('3D 地球儀載入失敗：請確認網路連線（需連線至 jsDelivr）。');
    }
  });

  document.querySelectorAll('#dg-views button').forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll('#dg-views button').forEach((x) => x.classList.toggle('active', x === b));
      deskGlobe?.fly(b.dataset.view);
    };
  });
  $('dg-hour').oninput = (e) => deskGlobe?.setHour(parseFloat(e.target.value));
  $('dg-flow').onchange = (e) => deskGlobe?.setFlow(e.target.checked);
  $('dg-spin').onclick = () => deskGlobe?.spinImpulse();
  $('dg-space').onclick = () => {
    const on = $('dg-space').getAttribute('aria-pressed') !== 'true';
    $('dg-space').setAttribute('aria-pressed', String(on));
    $('dg-space').classList.toggle('on', on);
    deskGlobe?.setOption('space', on);
  };
  $('dg-full').onclick = async () => {
    const f = $('dg-frame');
    if (!document.fullscreenElement) await f.requestFullscreen?.();
    else await document.exitFullscreen?.();
  };
  $('dg-card-close').onclick = () => $('dg-card').classList.add('hidden');
  document.querySelectorAll('#dg-toggles input').forEach((inp) => {
    inp.onchange = () => deskGlobe?.setOption(inp.dataset.opt, inp.checked);
  });
}
setupDeskGlobe();

// =====================================================================
// 新增：3D 糧倉
// =====================================================================
let grain = null;
function setupGrain() {
  const status = (t) => {
    $('grain-status').textContent = t;
    $('grain-status').classList.toggle('hidden', !t);
  };
  whenVisible($('grain-section'), async () => {
    try {
      const { GrainLab, GRAIN_YEARS, GRAIN_NEED, GRAIN_PILES } = await import('./grain-lab.js');
      const renderBars = (y, done) => {
        const rows = [
          { k: 'levy', n: y.levy },
          { k: 'rent', n: y.rent },
          { k: 'seed', n: y.seed },
          { k: 'family', n: y.family + y.relief }
        ];
        $('grain-bars').innerHTML = rows
          .map(({ k, n }) => {
            const p = GRAIN_PILES.find((x) => x.key === k);
            const max = k === 'family' ? GRAIN_NEED : 24;
            const shown = done ? n : 0;
            return `<div class="gbar"><span class="gbar-name">${p.icon} ${p.name}</span><div class="gbar-track"><i style="width:${(shown / max) * 100}%;background:${p.color}"></i></div><b>${done ? n : '–'}${k === 'family' ? ` / ${GRAIN_NEED}` : ''}</b></div>`;
          })
          .join('');
        const fam = y.family + y.relief;
        const pct = Math.round((fam / GRAIN_NEED) * 100);
        const levyShare = Math.round((y.levy / y.harvest) * 100);
        $('grain-verdict').innerHTML = done
          ? `<strong>家中口糧只夠需要的 ${pct}%</strong>（約 ${Math.round((fam / GRAIN_NEED) * 12)} 個月）。徵實占收成 <strong>${levyShare}%</strong>。${fam < GRAIN_NEED / 3 ? '<br>👉 這樣的家庭只能吃樹皮、草根、變賣家當，或離鄉逃荒。' : ''}`
          : `按下 <b>開始分配</b> 看看結果。收成：<b>${y.harvest}</b> 袋${y.relief ? `；另有救濟糧 <b>${y.relief}</b> 袋` : ''}。`;
      };
      grain = new GrainLab({
        container: $('grain-view'),
        audio,
        onInfo: (p) => ($('grain-info').innerHTML = `<strong>${p.icon} ${p.name}</strong><br>${p.desc}`),
        onStats: (y, done) => renderBars(y, done)
      });
      grain.init();
      status('');
      const yrs = $('grain-years');
      GRAIN_YEARS.forEach((y) => {
        const b = document.createElement('button');
        b.textContent = y.label;
        b.classList.toggle('active', y.key === '1940');
        b.onclick = () => {
          yrs.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
          grain.setYear(y.key);
          $('grain-note').textContent = y.note;
        };
        yrs.append(b);
      });
      $('grain-note').textContent = GRAIN_YEARS[0].note;
    } catch (e) {
      console.error(e);
      status('3D 糧倉載入失敗：請確認網路連線。');
    }
  });
  $('grain-go').onclick = () => grain?.distribute();
}
setupGrain();

// =====================================================================
// 新增：逃荒行囊
// =====================================================================
let bundle = null;
function setupBundle() {
  const status = (t) => {
    $('bundle-status').textContent = t;
    $('bundle-status').classList.toggle('hidden', !t);
  };
  whenVisible($('bundle-section'), async () => {
    try {
      const { BundleGame, BUNDLE_ITEMS, BUNDLE_LIMIT, BUNDLE_TAGS } = await import('./bundle-game.js');
      const chips = $('bundle-chips');
      BUNDLE_ITEMS.forEach((it) => {
        const b = document.createElement('button');
        b.className = 'bundle-chip';
        b.dataset.id = it.id;
        b.innerHTML = `<span class="bc-ic">${it.icon}</span><span>${it.name}</span><small>${it.kg} kg</small>`;
        b.title = it.note;
        b.onclick = () => bundle?.toggle(it.id);
        chips.append(b);
      });
      const renderValues = (score, show) => {
        const max = Math.max(1, ...Object.values(score));
        $('bundle-values').innerHTML = Object.entries(BUNDLE_TAGS)
          .map(([k, t]) => `<div class="bv"><span>${t.icon} ${t.label}</span><div class="bv-track"><i style="width:${show ? (score[k] / max) * 100 : 0}%;background:${t.color}"></i></div><b>${score[k]}</b></div>`)
          .join('');
      };
      bundle = new BundleGame({
        container: $('bundle-view'),
        audio,
        onTip: (it) => {
          $('bundle-tip').textContent = it.over
            ? `⚠️ ${it.icon} ${it.name}（${it.kg} kg）放不下了！先拿出其他東西。`
            : `${it.icon} ${it.name}${it.kg ? `（${it.kg} kg）` : ''}：${it.note}`;
          $('bundle-tip').classList.toggle('warn', !!it.over);
        },
        onChange: ({ chosen, weight, packed, summary }) => {
          $('bundle-weight').textContent = `${weight} / ${BUNDLE_LIMIT} kg`;
          $('bundle-weight-fill').style.width = `${Math.min(100, (weight / BUNDLE_LIMIT) * 100)}%`;
          $('bundle-weight-fill').classList.toggle('full', weight >= BUNDLE_LIMIT - 0.5);
          chips.querySelectorAll('.bundle-chip').forEach((b) => {
            b.classList.toggle('picked', chosen.has(b.dataset.id));
            b.disabled = packed;
          });
          renderValues(summary.score, chosen.size > 0);
          $('bundle-pack').disabled = packed;
          if (!packed) $('bundle-reflect').textContent = chosen.size ? `已選 ${chosen.size} 件。準備好就按「打包」。` : '打包後，這裡會出現你的價值輪廓與歷史對照。';
        },
        onPacked: (s) => {
          const top = Object.entries(s.score).sort((a, b) => b[1] - a[1])[0][0];
          const msg = {
            survival: '你優先選擇了<strong>活下去</strong>的工具。這是最務實的選擇，也是多數災民的處境。',
            memory: '你帶上了<strong>記憶與根</strong>。即使逃荒，人也需要知道自己是誰、從哪裡來。',
            future: '你保留了<strong>回家的盼望</strong>。種子與地契代表「災難會過去」的信念。',
            care: '你重視<strong>照顧彼此</strong>。在極端處境中，關係與溫柔同樣是活下去的力量。'
          }[top];
          $('bundle-reflect').innerHTML = `${msg}<br><span class="muted">歷史對照：許多災民一路變賣被褥、鐵鍋換糧，最後只剩一隻碗；也有人寧可挨餓，也把麥種留到最後。你留下了：${s.left.map((x) => x.name).join('、') || '（無）'}。</span>`;
          audio.playSuccess();
        }
      });
      bundle.init();
      $('bundle-note').value = bundle.note || '';
      status('');
    } catch (e) {
      console.error(e);
      status('3D 行囊載入失敗：請確認網路連線。');
    }
  });
  $('bundle-pack').onclick = () => bundle?.pack();
  $('bundle-reset').onclick = () => bundle?.reset();
  $('bundle-note').oninput = (e) => bundle?.setNote(e.target.value);
}
setupBundle();

// 回到頁首按鈕
const toTop = document.querySelector('.to-top');
window.addEventListener('scroll', () => toTop?.classList.toggle('show', window.scrollY > 900), { passive: true });
