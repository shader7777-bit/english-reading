# 英文閱讀 · English Reading

分級英文閱讀靜態網站，可直接部署到 GitHub Pages（Settings → Pages → Deploy from a branch，選 `main` / root）。

## 結構

```
index.html                  首頁（先以主題分：主題卡 → 該主題文章列表，#flight / #animals hash 路由）
assets/style.css            首頁樣式
articles/<slug>.html        每篇文章一頁（自帶樣式與互動）
audio/<slug>/*.mp3          該篇逐句朗讀音檔
data/articles.json          文章登錄表（與首頁 JS 陣列同步維護）
```

## 新增一篇文章

1. **文章頁**：以現有文章頁為模板複製為 `articles/<slug>.html`，替換文章內容、單字、翻譯、測驗；音檔路徑使用 `../audio/<slug>/...`，頂部保留「← 英文閱讀」回首頁連結。
2. **音檔**：逐句生成自然人聲 MP3，統一壓縮為 **64 kbps 單聲道**後放進 `audio/<slug>/`（一篇約 1.3 MB，GitHub Pages 1 GB 上限可放數百篇）。
3. **進度鍵**：文章頁用專屬 localStorage 鍵記錄已完成回合（例如 `wrightCompletedRoundV2`），新文章換一個鍵名，避免互相干擾。
4. **登錄**：在 `data/articles.json` 加一筆，並同步加到 `index.html` 的 `ARTICLES` 陣列（首頁用 JS 陣列渲染，`file://` 直接開也能運作；JSON 為正式登錄表）。欄位：`slug`、`themeId`（對應首頁 THEMES 主題，如 `flight` / `animals`）、`title`、`titleZh`、`hook`（一句中文吸引句）、`theme`、`level`、`rounds`、`paragraphsPerRound`、`path`、`progressKey`。新主題另在首頁 `THEMES` 陣列加一筆（英文名、中文名、一句說明）。
5. 上傳到 GitHub repo 後，Pages 會自動更新。

## 每篇文章的規格（既定規則）

- 3 回合 × 每回合 3 段；標題附中文翻譯與一句吸引句；圖片小圖放兩側、點選放大。
- 「今日開始」自動判斷進度：舊回合逐段自念打勾（5 秒延遲、段落 🔊 可重聽），本日回合逐段聽朗讀→自念讀懂→下一段。
- 語速預設 0.80；點任何單字在旁浮出中文意思，核心單字連動右欄不捲頁；每句有小 ▶ 按鈕；中文翻譯預設收起。
- 單字測驗最後才做、孩子自己按開始、畫面鎖定、英選中 6／中文選英 4、自動發音兩次。
- 閱讀測驗在全部回合完成後，每題各從一個回合出題，一次一題，答錯立即解釋答案與證據位置。

## 雲端同步（Firebase）與家長區清除進度

比照全民英檢練習站的做法：Firestore REST API、無 SDK，文件 `syncStates/{syncId}`，
欄位固定 `version` / `updatedAt` / `stateJson`。共用同一個 Firebase 專案
（`gept-practice`），但閱讀進度是**另一份獨立文件**，同步碼也不同。

- `assets/sync-config.js`：公開 web config（apiKey 不是秘密，存取靠 Firestore rules
  鎖定特定文件）。**同步碼絕不寫進任何站內檔案**，由網址 `#sync=<code>` 帶入，
  之後記在 localStorage（`englishReadingSyncCode`）。
- `assets/sync.js`：首頁與每篇文章頁都載入（文章頁用 `../assets/sync.js`，
  放在 `</head>` 前，確保攔截在進度寫入之前生效）。
- 進度鍵符合 `/CompletedRoundV\d+$/` 就自動同步，**新文章只要沿用
  `<name>CompletedRoundV1` 這種鍵名，不必改同步程式**；登錄表照舊加
  `progressKey` 即可，家長區清單也會自動多一列。
- 本機 meta（`englishReadingSyncMeta`）與雲端 `stateJson` 形狀相同：
  `{ version: 1, progress: { <progressKey>: { value, updatedAt } } }`，
  `value` 是已完成回合 index（0 起），`-1` 表示清除/未開始。
  合併是**逐課比時間戳、最新者勝**；清除留下 `-1` tombstone，
  所以家長清除後，其他裝置的舊進度不會把進度「復活」。
  沒有時間戳的既有本機進度（同步上線前的紀錄）以 `updatedAt: 0` 參與：
  第一次同步（雲端尚無文件或該課雲端沒有）會原樣上傳保留；
  若雲端已有帶時間戳的紀錄（含清除），以雲端為準。
- 文章頁的完成寫入、家長測試下拉、重設進度按鈕都會被攔截：
  自動打時間戳並延遲上傳；離線時本機照常運作，連線後補傳；
  離開頁面（pagehide/切到背景）也會 flush 未送出的上傳。
- 開頁先拉雲端合併：首頁即時重繪進度與家長區；文章頁若在孩子操作前
  發現雲端進度不同，會自動重新載入一次（有防迴圈保護，操作後不打擾）。
- 首頁頁尾與家長區顯示同步狀態（已同步／同步中／離線，稍後自動同步／
  尚未設定同步碼（僅本機紀錄））。沒帶同步碼開站就是純本機模式，不連網。

### 家長區清除哪幾課

首頁最下方「家長區」（預設收起，點開）：列出全部文章與目前進度
（尚未開始／已完成第 N 回合／全部完成），勾選要清除的課 →
「清除所選進度」→ 確認後本機與雲端同步記憶一起清除，
其他裝置下次開啟也會跟著清除。只清除勾選的課，其他課不受影響。

### 部署注意

Firestore rules 需同時允許英檢與閱讀兩份同步文件的 get/create/update
（list/delete 拒絕、欄位與大小限制相同），其餘文件全部拒絕。
測試：`node tools/sync_test.js`（在 english-reading 根目錄，不在站台資料夾內）。

### 文章小照片來源

文章選單卡片的小照片（`assets/thumbs/<slug>.jpg`，640×427）皆取自
Wikimedia Commons，全部為公有領域（Public domain）：

| 文章 | 檔案 | 作者／來源 |
|---|---|---|
| 萊特兄弟 | [First flight2.jpg](https://commons.wikimedia.org/wiki/File:First_flight2.jpg) | John T. Daniels |
| 戈達德 | [Goddard and Rocket.jpg](https://commons.wikimedia.org/wiki/File:Goddard_and_Rocket.jpg) | Esther C. Goddard |
| 愛蜜莉亞 | [Amelia Earhart standing under nose of her Lockheed Model 10-E Electra, small.jpg](https://commons.wikimedia.org/wiki/File:Amelia_Earhart_standing_under_nose_of_her_Lockheed_Model_10-E_Electra,_small.jpg) | Underwood & Underwood |
| 蜜蜂八字舞 | [European honey bee extracts nectar.jpg](https://commons.wikimedia.org/wiki/File:European_honey_bee_extracts_nectar.jpg) | John Severns |
| 螞蟻氣味路徑 | [Fire ants.jpg](https://commons.wikimedia.org/wiki/File:Fire_ants.jpg) | Wikimedia Commons（公有領域） |
| 海豚哨聲 | [Tursiops truncatus 01.jpg](https://commons.wikimedia.org/wiki/File:Tursiops_truncatus_01.jpg) | NASA |

新增文章時把小圖放 `assets/thumbs/<slug>.jpg`，並在 `index.html`
登錄表加 `thumb` 與 `thumbAlt` 即可。
