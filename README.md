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
