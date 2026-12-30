// 生成主题预览封面 preview.png（面板主题卡片上的封面 / README 顶部大图）。
// 2026-12-31 新封面：「纸面 + 真卡叠放」编辑式封面，不再用角色立绘。
//
// 用法：node tools/preview-cover.mjs [输出路径]      （默认 preview.png）
//
// 画面：左侧 kicker / 大字标 kanso + 品牌绿点 / 副标题；右侧是主题里的真实节点卡片
// （HK 在前、Frankfurt 在后，轻叠放，前卡只压住后卡右下角留白、不遮文字）。
// 制图要点（改版时照着改）：
// - 卡片是 4x 透明 PNG（preview-src/cover-card-hk.png / cover-card-fra.png）：起
//   tools/serve.mjs + preview-nodes.json，把单张 [data-slot="card"] 的 outerHTML 单独渲染，
//   页面背景设透明、DPR=4，四周留 34px（CSS px）透明白边，连同卡片自带阴影截下来。
//   浏览器按 CSS 尺寸缩小（前 632 / 后 530 宽），DPR2 输出仍足够锐。
//   卡片尺寸 2026-12-31 放大一档（原 566/470）：前卡放大后三列读数更舒展；再放大试过 660/555，
//   后卡右边距只剩 3-4%、偏挤，所以定在 632/530；后卡仍只被前卡压住右下留白、价格行完整露出。
// - 背景：暖纸底 #fbfaf8→#f4f1ed 斜向渐变 + 右上暖光 + 极细纸纹（preview-src/cover-grain.png
//   180×180 半透明噪点 tile，opacity .085、mix-blend-mode:multiply；固定种子生成，别随机重造）。
// - 配色全取主题 token：--ink #1c1917 · --mid #78716c · --soft #a8a29e · 品牌绿点用主题的
//   --ok 亮绿 oklch(0.723 0.192 150)（与进度条同色）；卡片内配色由截图自带。
// - 大标题走主题自带 Inter（public/fonts/inter-latin-var.woff2 内嵌），中文回落系统 CJK。
// - 绿点的 translateY(-3px) 是光学对齐：空 span 的 flex 基线在底边，-3px 让它像落在基线上的句点。
// 尺寸：1440×810 CSS @ DPR 2 = 2880×1620（与历史预览图同机位）。
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const OUT = process.argv[2] || 'preview.png'
const W = 1440
const H = 810
const DPR = 2
const ASSETS = {
  inter: 'public/fonts/inter-latin-var.woff2',
  hk: 'preview-src/cover-card-hk.png',
  fra: 'preview-src/cover-card-fra.png',
  grain: 'preview-src/cover-grain.png',
}

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => existsSync(p)) || 'chrome'

for (const [name, file] of Object.entries(ASSETS)) {
  if (!existsSync(file)) throw new Error(`缺少 ${file}（${name}）。封面素材要跟着 preview-src/ 一起在仓库里。`)
}

const uri = (f, mime) => `data:${mime};base64,${readFileSync(f).toString('base64')}`
const font = uri(ASSETS.inter, 'font/woff2')
const hk = uri(ASSETS.hk, 'image/png')
const fra = uri(ASSETS.fra, 'image/png')
const grain = uri(ASSETS.grain, 'image/png')

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
@font-face{font-family:"Inter";font-style:normal;font-weight:100 900;src:url(${font}) format("woff2")}
:root{--ink:#1c1917;--mid:#78716c;--soft:#a8a29e;--green:oklch(0.723 0.192 150)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:#f6f4f1;color:var(--ink);font-family:"Inter","Segoe UI",system-ui,-apple-system,"Microsoft YaHei",sans-serif;-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
body{position:relative}
.bg{position:absolute;inset:0;background:radial-gradient(920px 640px at 82% 16%, #fffdfa 0%, rgba(255,253,250,0) 68%), linear-gradient(135deg,#fbfaf8 0%,#f4f1ed 100%)}
.grain{position:absolute;inset:0;opacity:.085;mix-blend-mode:multiply;background-image:url(${grain});background-size:180px 180px}
.copy{position:absolute;left:104px;top:50%;transform:translateY(-51%)}
.kicker{font-size:15px;font-weight:500;letter-spacing:.3em;color:#9a9286;text-transform:uppercase}
h1{display:flex;align-items:baseline;font-size:222px;line-height:.84;letter-spacing:-.052em;font-weight:700;color:var(--ink);margin-top:22px;margin-left:-9px}
.hd{width:21px;height:21px;border-radius:999px;background:var(--green);margin-left:18px;transform:translateY(-3px)}
.sub{margin-top:34px;margin-left:2px;font-size:34px;line-height:1.3;letter-spacing:.02em;color:#69625a;font-weight:450}
.cards{position:absolute;inset:0;pointer-events:none}
.card{position:absolute;display:block;height:auto}
.back{width:530px;right:26px;top:76px;transform:rotate(5.5deg)}
.front{width:632px;right:38px;top:312px;transform:rotate(-2deg);filter:drop-shadow(0 20px 28px rgba(48,41,34,.09))}
</style></head><body>
<div class="bg"></div>
<div class="grain"></div>
<div class="copy">
  <div class="kicker">Monitor Theme</div>
  <h1>kanso<span class="hd"></span></h1>
  <div class="sub">极简探针（Monitor）主题</div>
</div>
<div class="cards">
  <img class="card back" src="${fra}" alt="">
  <img class="card front" src="${hk}" alt="">
</div>
</body></html>`

const dir = mkdtempSync(join(tmpdir(), 'preview-cover-'))
const page = join(dir, 'cover.html')
writeFileSync(page, html)
execFileSync(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  `--force-device-scale-factor=${DPR}`, `--window-size=${W},${H}`,
  `--user-data-dir=${join(dir, 'prof')}`, `--screenshot=${resolve(OUT)}`, `file:///${page}`,
], { stdio: 'pipe' })

// 自检：尺寸必须对、不能是空白页（空白页体积会小得离谱）
const buf = readFileSync(OUT)
const size = `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`
if (size !== `${W * DPR}x${H * DPR}`) throw new Error(`输出尺寸 ${size}，应为 ${W * DPR}x${H * DPR}`)
if (buf.length < 20000) throw new Error(`输出只有 ${buf.length} 字节，像是空白页`)
console.log(`${OUT}  ${size}  ${(buf.length / 1024).toFixed(0)}KB`)
