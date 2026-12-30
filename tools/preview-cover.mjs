// 生成主题预览封面 preview.png（面板主题卡片上的封面 / README 顶部大图）。
//
// 2026-12-31 晚：封面定稿为「小文字 + 大人物 + 大卡片」——
//   左上 kicker / 大字标 kanso + 品牌绿点 / 副标题（整块缩了一档、上移）
//   左下角色立绘（比上一版放大 1/3，贴底出血）
//   右侧两张真实节点卡片（放大约 1/5，仍然 HK 在前、Frankfurt 在后轻叠放）
// 站长原话：「把人物和服务器卡片放大，文字变小试试呢」。
//
// 用法：node tools/preview-cover.mjs [输出路径]      （默认 preview.png）
//
// 制图要点（改版时照着改）：
// - 卡片是 4x 透明 PNG（preview-src/cover-card-hk.png / cover-card-fra.png）：起
//   tools/serve.mjs + preview-nodes.json，把单张 [data-slot="card"] 的 outerHTML 单独渲染，
//   页面背景设透明、DPR=4，四周留 34px（CSS px）透明白边，连同卡片自带阴影截下来。
//   浏览器按 CSS 尺寸缩小（前 760 / 后 636 宽），DPR2 输出仍足够锐（源图 1616 宽 → 1520 设备像素）。
//   右缘留白（量的是旋转后的外接框）：后卡 right 30 − 5.5° 外扩 17.7 = 12px，前卡 right 39 − 2° 外扩 8.1
//   = 31px（与上一版 632/530 时的 11 / 31 同档）。前卡 top 330 → 卡面 394..744；后卡 top 34 →
//   卡面 88..380：前卡只压后卡右下留白，两卡的价格行都完整露出（卡面 = 图片内 34px 透明边之外的部分）。
// - 角色立绘：preview-src/mascot-cover.png（= mascot-peace.png 裁掉右/下 3px —— 原图右、下
//   各有一条 1px 灰画框，贴上纸面会露出灰线；裁完四边干净，底部照旧按画布底切）。高 550、
//   bottom:-40（底部出血 40px ≈ 图高的 7%，手还完整）；内容左轮廓（图内 7.15% 处）与左栏文字
//   左沿对齐：left = 104 − 0.0715·H = 65。头顶 301，副标题墨底 258 → 空档 43px。
// - 文案块：top 56（不垂直居中）——kicker 12 / h1 150（line-height .84、margin-top 16、
//   margin-left −6）/ 绿点 14px（margin-left 12、translateY −2px）/ 副标题 22（margin-top 20）。
//   整块比上一版（15/222/34、top 60）小了一档，给人物与卡片让位。
// - 背景：暖纸底 #fbfaf8→#f4f1ed 斜向渐变 + 右上暖光 + 极细纸纹（preview-src/cover-grain.png
//   180×180 半透明噪点 tile，opacity .085、mix-blend-mode:multiply；固定种子生成，别随机重造）。
// - 配色全取主题 token：--ink #1c1917 · --mid #78716c · --soft #a8a29e · 品牌绿点用主题的
//   --ok 亮绿 oklch(0.723 0.192 150)（与进度条同色）；卡片内配色由截图自带。
// - 大标题走主题自带 Inter（public/fonts/inter-latin-var.woff2 内嵌），中文回落系统 CJK。
// - 绿点的 translateY(-2px) 是光学对齐：空 span 的 flex 基线在底边，负值让它像落在基线上的句点。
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
  mascot: 'preview-src/mascot-cover.png',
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
const mascot = uri(ASSETS.mascot, 'image/png')
const grain = uri(ASSETS.grain, 'image/png')

// 立绘高 H 时内容左轮廓在 left + 0.0715·H；这里取 left 让轮廓与文字左沿 104 对齐。
const MASCOT_H = 550
const MASCOT_LEFT = Math.round(104 - 0.0715 * MASCOT_H)

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
@font-face{font-family:"Inter";font-style:normal;font-weight:100 900;src:url(${font}) format("woff2")}
:root{--ink:#1c1917;--mid:#78716c;--soft:#a8a29e;--green:oklch(0.723 0.192 150)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:#f6f4f1;color:var(--ink);font-family:"Inter","Segoe UI",system-ui,-apple-system,"Microsoft YaHei",sans-serif;-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
body{position:relative}
.bg{position:absolute;inset:0;background:radial-gradient(920px 640px at 82% 16%, #fffdfa 0%, rgba(255,253,250,0) 68%), linear-gradient(135deg,#fbfaf8 0%,#f4f1ed 100%)}
.grain{position:absolute;inset:0;opacity:.085;mix-blend-mode:multiply;background-image:url(${grain});background-size:180px 180px}
.mascot{position:absolute;left:${MASCOT_LEFT}px;bottom:-40px;height:${MASCOT_H}px;filter:drop-shadow(0 18px 30px rgba(48,41,34,.12))}
.copy{position:absolute;left:104px;top:56px}
.kicker{font-size:12px;font-weight:500;letter-spacing:.3em;color:#9a9286;text-transform:uppercase}
h1{display:flex;align-items:baseline;font-size:150px;line-height:.84;letter-spacing:-.052em;font-weight:700;color:var(--ink);margin-top:16px;margin-left:-6px}
.hd{width:14px;height:14px;border-radius:999px;background:var(--green);margin-left:12px;transform:translateY(-2px)}
.sub{margin-top:20px;margin-left:2px;font-size:22px;line-height:1.3;letter-spacing:.02em;color:#69625a;font-weight:450}
.cards{position:absolute;inset:0;pointer-events:none}
.card{position:absolute;display:block;height:auto}
.back{width:636px;right:30px;top:34px;transform:rotate(5.5deg)}
.front{width:760px;right:39px;top:330px;transform:rotate(-2deg);filter:drop-shadow(0 20px 28px rgba(48,41,34,.09))}
</style></head><body>
<div class="bg"></div>
<div class="grain"></div>
<img class="mascot" src="${mascot}" alt="">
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
console.log(`${OUT}  ${size}  ${(buf.length / 1024).toFixed(0)}KB  立绘 h=${MASCOT_H} left=${MASCOT_LEFT}`)
