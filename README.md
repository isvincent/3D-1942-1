# 1942：飢餓之路

**3D 沉浸式歷史 × SEL 社會情緒學習 × 多元史觀互動教材（PWA）**

高中歷史與生命教育的互動教學網站，以 1942–43 年河南大饑荒為主題。
全部在瀏覽器即時運算 3D 幾何、光源與鏡頭，不需要安裝、不需要打包編譯，可直接部署到 GitHub Pages，並可「安裝」成 App 離線使用。

![封面](assets/img/og-cover.png)

---

## ✨ 功能總覽

| 區塊 | 技術 | 內容 |
|---|---|---|
| 🏘️ **3D 村落** | Three.js、後製（泛光／暗角／底片顆粒） | 六幕敘事、虛擬人物表情與姿態、晝夜四季氣候、史料光點、同理對話 |
| 🌱 **SEL 學習** | 原生 JS + SVG | CASEL 五大能力、情緒溫度計、兩難抉擇、方塊呼吸、成長雷達圖 |
| 🌐 **精緻 3D 地球儀**（v3 新增） | Three.js + 自製 GLSL 著色器 | 4K 衛星影像、城市夜光、海洋反光、地形凹凸、雲層、大氣散射；黃銅子午環、地平環與木製底座；依日期計算太陽直射點的**真實晝夜線**；歷史圖層、13 個地點圖釘、新聞弧線動畫；太空模式 |
| 🗺️ **詳細地圖** | MapLibre GL JS | 1937／1938／1942／1944 版圖、黃泛區、旱災區、前線、鐵路、逃荒路線、3D 地形、飛行導覽 |
| 🌍 **數位地球** | CesiumJS | 世界戰局、立體占領區、逃荒列車；v3 新增**衛星影像底圖**與 **1942 冬至晝夜光照** |
| 📜 **歷史背景圖解** | SVG | v3 新增**關鍵數字圖卡**（自繪圖示）、時間軸、成因網絡、氣候與糧價 |
| 🌾 **3D 糧倉**（v3 新增） | Three.js InstancedMesh | 選年份（1940／41／42／43），麻袋依序飛往「徵實、地租、種子、口糧」，對照一家五口所需 |
| 🎒 **逃荒行囊**（v3 新增） | Three.js 程序建模 | 12 件 3D 物品、10 公斤限制、包袱布收攏動畫、價值輪廓（活下去／記憶／盼望／照顧）與反思筆記 |
| 🔍 **史觀稜鏡** | Babylon.js | 七種立場的 3D 展廳、對照表、史實／詮釋判讀練習 |
| 🔊 **聲景與音效** | Tone.js（延遲載入） | 風雨雷、蝗蟲、鳥蟲、生成式配樂；v3 新增地球儀撥動、圖釘提示音、麻袋落地、穀粒傾倒、包袱布摩擦、警示音、介面點擊音 |

### v3.0 的優化重點
- **效能**：每個 3D 區塊「捲動到才載入」，**離開畫面或切換分頁就暫停渲染**（含 3D 村落與 CesiumJS），內建顯示卡也能流暢運作；Tone.js 改為按下「開啟音訊」才下載。
- **RWD**：桌機雙欄 → 平板單欄 → 手機底部快捷列（Dock）、圖示化按鈕、安全區域（iPhone 瀏海）、橫向手機全高 3D、觸控放大點擊區、列印樣式。
- **PWA**：`manifest.webmanifest`、Service Worker 離線快取、安裝按鈕（iOS 顯示加入主畫面說明）、新版本更新提示、離線狀態提示、App 捷徑（地球儀／糧倉／行囊／史觀）。
- **無障礙**：跳到主要內容連結、`aria-*` 標記、鍵盤焦點樣式、`prefers-reduced-motion` 減少動畫。
- **修正**：Tone.js v15 的 `MetalSynth` 呼叫參數錯誤（原本金屬類音效不會發聲）。

---

## 📁 檔案架構（上傳到 GitHub 的完整內容）

```
1942-famine/
├─ index.html                 ← 首頁
├─ manifest.webmanifest       ← PWA 設定（名稱、圖示、捷徑）
├─ sw.js                      ← Service Worker（離線快取，必須放在根目錄）
├─ offline.html               ← 離線且未快取時的備用頁
├─ 404.html                   ← GitHub Pages 找不到頁面時顯示
├─ README.md
├─ .nojekyll                  ← 讓 GitHub Pages 不經 Jekyll 處理
├─ .gitignore
├─ .github/
│  └─ workflows/
│     └─ pages.yml            ← 推送到 main 自動部署 GitHub Pages
├─ css/
│  └─ styles.css              ← 全站樣式（含 RWD 與 v3 新增元件）
├─ js/
│  ├─ app.js                  ← 主控制：3D 村落、各模組延遲載入、匯出紀錄
│  ├─ three-stage.js          ← v3 共用 Three.js 舞台（可見才渲染、CSS2D 標籤、鏡頭飛行）
│  ├─ desk-globe.js           ← v3 精緻 3D 地球儀
│  ├─ grain-lab.js            ← v3 3D 糧倉
│  ├─ bundle-game.js          ← v3 逃荒行囊
│  ├─ pwa.js                  ← v3 PWA 安裝／更新／離線提示
│  ├─ world.js                ← 3D 村落場景、天氣與四季
│  ├─ characters.js           ← 虛擬人物骨架、表情、姿態
│  ├─ sel.js / sel-data.js    ← SEL 控制器與資料
│  ├─ geomap.js               ← MapLibre 詳細地圖
│  ├─ globe.js                ← CesiumJS 數位地球
│  ├─ prism.js                ← Babylon.js 史觀稜鏡
│  ├─ illustrations.js        ← 時間軸、成因網絡、對照表、判讀練習
│  ├─ history-data.js         ← 史觀、時間軸、地理資料
│  ├─ audio.js                ← Tone.js 聲景與音效
│  ├─ dashboards.js / textures.js / data.js / loader.js
└─ assets/
   ├─ icons/
   │  ├─ sprite.svg           ← 介面圖示集（27 個自繪線條圖示）
   │  ├─ favicon.svg / favicon-32.png
   │  ├─ icon-192.png / icon-512.png        ← 一般圖示
   │  ├─ maskable-192.png / maskable-512.png ← Android 自適應圖示
   │  └─ apple-touch-icon.png
   └─ img/
      └─ og-cover.png         ← 社群分享預覽圖（1200×630）
```

> `.claude/` 資料夾只是本機預覽設定，不需要上傳（可自行刪除）。

---

## 🚀 部署到 GitHub Pages

**方法 A：GitHub Actions（建議，已內建）**
1. 在 GitHub 建立新的 repository，把上面所有檔案上傳（保留資料夾結構）。
2. 進入 `Settings → Pages`，將 **Source** 設為 **GitHub Actions**。
3. 推送到 `main` 分支後，`.github/workflows/pages.yml` 會自動部署，網址為 `https://<帳號>.github.io/<repo>/`。

**方法 B：從分支部署**
`Settings → Pages → Deploy from a branch → main / (root)`。

```bash
git init
git add .
git commit -m "1942 飢餓之路 v3.0"
git branch -M main
git remote add origin https://github.com/<帳號>/<repo>.git
git push -u origin main
```

> 所有路徑都是相對路徑，放在子路徑（`/<repo>/`）下也能正常運作。PWA 與 Service Worker 需要 **HTTPS**（GitHub Pages 預設即是）。

### 本機測試
Service Worker 與 ES Modules 不能用 `file://` 直接開啟，請啟動本機伺服器：

```bash
python -m http.server 8000
# 開啟 http://localhost:8000
```

### 發布新版本時
修改 `sw.js` 最上方的 `VERSION`（例如 `v3.0.1`），使用者下次開啟時會看到「有新版本可用」提示，按「立即更新」即可。

---

## 📶 離線與網路需求
- **可離線**（第一次完整開啟後）：首頁、3D 村落、SEL、圖解、史觀判讀、3D 糧倉與行囊、學習紀錄。CDN 函式庫與字型會在第一次載入時快取。
- **需要網路**：jsDelivr（Three.js、Tone.js、MapLibre、CesiumJS、Babylon.js、地球影像）、OpenFreeMap 底圖、AWS Terrain Tiles 地形、Esri 衛星影像、Google Fonts。已瀏覽過的地圖圖磚會保留最多 400 張。

## 🖥️ 瀏覽器支援
Chrome／Edge 110+、Safari 16.4+（iOS 16.4+）、Firefox 115+。需支援 WebGL 2 與 Import Maps。

---

## 🧭 教學建議（約 2–3 節課）
1. **進入情境**：心理準備 → 3D 村落第 1–3 幕，搭配情緒溫度計與同理對話。
2. **空間與全球脈絡**：地球儀切到「冬至、河南夜晚」，討論寒冬逃荒；「新聞之路」說明資訊流動與救援速度。
3. **制度分析**：3D 糧倉比較 1940 與 1942，計算徵實占收成比例；搭配「縣長兩難」討論負責任的決定。
4. **價值澄清**：逃荒行囊，分享「最先放下的是什麼」。
5. **史學思辨**：史觀稜鏡與判讀練習，最後匯出學習紀錄（含所有筆記與行囊選擇）。

## ⚠️ 教學與史料聲明
- 人物、對話、抉擇情境、儀表板、地圖疆界、糧倉數量與 3D 場景為**教學重建與定性示意**，非原始史料或精確統計。
- 史觀內容為教學整理，非原著引文；死亡人數估計從約 70 萬到 300 萬不等，本作品不採單一數字。
- 地球儀的「城市夜光」與衛星影像為**今日**影像，僅作地理參考。
- 學習紀錄（思辨筆記、SEL 紀錄、史觀判讀、行囊選擇）只保存在使用者瀏覽器（`localStorage`），可匯出為 .txt，不會上傳。

## 📚 參考書目
- Rana Mitter, *Forgotten Ally: China’s World War II, 1937–1945*（2013；中譯《被遺忘的盟友》）
- Micah S. Muscolino, *The Ecology of War in China: Henan Province, the Yellow River, and Beyond, 1938–1950*（2014）
- Theodore H. White & Annalee Jacoby, *Thunder Out of China*（1946）
- 劉震雲《溫故一九四二》（1993）；馮小剛導演電影《一九四二》（2012）
- Mark Baker, “The Slow, the Quick and the Dead: Environment, Politics and Temporality in the Henan Famine, 1942–43”
- Anthony Garnaut, “A Quantitative Description of the Henan Famine of 1942”, *Modern Asian Studies*

## 🙏 素材來源與授權
- 地球影像：three.js 範例貼圖（NASA Blue Marble／Black Marble 衍生），經 jsDelivr 載入。
- 地圖底圖 © OpenStreetMap 貢獻者／OpenFreeMap；地形 © Mapzen／AWS Terrain Tiles；衛星影像 © Esri World Imagery；CesiumJS 內建 Natural Earth II。
- 函式庫：Three.js（MIT）、Babylon.js（Apache-2.0）、CesiumJS（Apache-2.0）、MapLibre GL JS（BSD-3）、Tone.js（MIT）。
- 本專案程式碼與教材的授權方式，請由作者自行決定並加入 `LICENSE` 檔（例如程式碼 MIT、教材內容 CC BY-NC-SA 4.0）。
