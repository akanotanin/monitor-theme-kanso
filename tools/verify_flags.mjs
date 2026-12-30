// 国旗显示（卡片身份行 / 详情页标题行共用 NodeCard 的 Country）的护栏。
//
// 口径（与 jikasei 同款：按旗面形状定宽 + 描边紧贴旗面）：
//   · 旗面统一高 18px，宽度按旗面自身比例走：常规 4:3 旗 24×18；方旗 CH / VA 18×18；
//     窄旗 BE 30:26 → 20.77×18；尼泊尔 NP 双三角 20:26 → 13.85×18。
//   · 1px 描边（ring-1 ring-border/70）直接描在 img 上、紧贴旗面外缘 —— 不套额外容器、不加内边距。
//   · 这四个非常规旗的 SVG 已把 viewBox 裁到旗面本身（否则 object-cover 会在两侧露透明、缩成中间一小块）；
//     护栏用 canvas 把 SVG 栅格化后量 alpha 包围盒，确认「画布 == 旗面」。
//   · 身份行高度不变（22px），整卡仍是 336×186；旗面与名字 20px 行盒垂直对中（差 ≤1.5px）。
//   · 取不到旗子（不在 258 面里 / 文件缺失）退回文字徽标；畸形国家码不渲染任何旗子。
//   · 暗色下描边仍看得见。
//
// 用法：cd <repo> && node tools/verify_flags.mjs（先 npm run build，dist/ 得是新的；端口 FLAGS_PORT 可改）
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const PORT = Number(process.env.FLAGS_PORT || 5291)
const CDP_PORT = PORT + 4000
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const GB = 1024 ** 3

const metrics = {
  uptime: 318521, cpu: 3.2, load: [0.08, 0.03, 0.01],
  mem_total: 2 * GB, mem_used: 431800320, swap_total: 0, swap_used: 0,
  disk_total: 40 * GB, disk_used: 9214510720,
  net_rx: 866000, net_tx: 464000, total_rx: 5707805336, total_tx: 5203609923,
  month_rx: 4650258264, month_tx: 4351673970, tcp: 16, udp: 3, procs: 75,
}
const base = (id, name, country) => ({
  id, name, country, sort: id, public: true, online: true, group: '', os: 'Debian GNU/Linux 12 (bookworm)',
  last_seen: Math.floor(Date.now() / 1000) - 3, last_seen_ago: 3, metrics,
  kernel: '6.1.0-53-cloud-amd64', arch: 'x86_64', virt: 'kvm', cpu_name: 'AMD EPYC Processor', cpu_cores: 2,
  mem_total: 2 * GB, swap_total: 0, disk_total: 40 * GB, agent_version: '1.4.0',
  price: 349, currency: 'CNY', billing_cycle: 'yearly', expires_at: '2027-07-21', expires_in: 299,
  traffic_limit: 500 * GB, traffic_mode: 'sum', traffic_reset_day: 21, month_start: '2026-09-21',
  day_rx: 2140585887, day_tx: 2191393745, month_rx: 4650258264, month_tx: 4351673970,
  total_rx: 5707805336, total_tx: 5203609923,
})
// 期望宽度 = 旗面宽 ÷ 26 × 18（常规旗沿用 24×18）。
const nodes = [
  { ...base(1, '瑞士苏黎世', 'CH'), want: { code: 'CH', w: 18 } },
  { ...base(2, '梵蒂冈', 'VA'), want: { code: 'VA', w: 18 } },
  { ...base(3, '尼泊尔', 'NP'), want: { code: 'NP', w: 13.85 } },
  { ...base(4, '比利时', 'BE'), want: { code: 'BE', w: 20.77 } },
  { ...base(5, '日本东京', 'JP'), want: { code: 'JP', w: 24 } },
  { ...base(6, '圣马力诺', 'SM'), want: { code: 'SM', w: 24 } },
  base(7, '未知旗', 'ZZ'),
  base(8, '畸形国码', 'CHN'),
  base(9, '归一化小写', '  ch  '),
]

const server = createServer((req, res) => {
  const path = new URL(req.url, `http://127.0.0.1:${PORT}`).pathname
  const json = (b) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(b)) }
  if (path.startsWith('/api/')) {
    if (path === '/api/me') return json({ authed: false, github: false, public_page: true, site: `http://127.0.0.1:${PORT}`, site_name: '国旗校验', history_days: 30 })
    if (path === '/api/nodes') return json({ nodes })
    if (path.endsWith('/config')) return json({})
    if (path.includes('/metrics')) return json({ metrics: [], ping: [], probes: {}, loss: {} })
    return json({})
  }
  const file = join('dist', normalize(path === '/' ? '/index.html' : path).replace(/^(\.\.[/\\])+/, ''))
  if (!existsSync(file) || statSync(file).isDirectory()) {
    // 和 hub 一样：未知路径回落 index.html。缺的旗（ZZ.svg）因此拿到 200 HTML → 解码失败 → onError → 文字徽标。
    res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' })
    return res.end(readFileSync('dist/index.html'))
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
  res.end(readFileSync(file))
})
await new Promise((r) => server.listen(PORT, '127.0.0.1', r))

const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => existsSync(p)) || 'chrome'
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--remote-allow-origins=*', '--no-first-run', '--disable-gpu',
  '--hide-scrollbars', '--no-proxy-server', `--user-data-dir=${join(process.env.TEMP || '/tmp', `flags${CDP_PORT}`)}`, '--no-sandbox', 'about:blank'], { stdio: 'ignore' })
let wsUrl = null
for (let i = 0; i < 80 && !wsUrl; i++) {
  try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl } catch { /* 等 */ }
  if (!wsUrl) await sleep(250)
}
if (!wsUrl) throw new Error('Chrome 没起来')
const ws = new WebSocket(wsUrl)
await new Promise((r) => { ws.onopen = r })
let id = 0
const pending = new Map()
const errors = []
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params?.exceptionDetails?.text || 'exception')
  if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') errors.push((m.params.args || []).map((a) => a.value).join(' '))
}
const send = (m, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })) })
const js = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
  if (r.result?.exceptionDetails) console.error('页面探测抛异常：', (r.result.exceptionDetails.exception?.description || JSON.stringify(r.result.exceptionDetails)).slice(0, 800))
  return r.result?.result?.value
}
await send('Runtime.enable'); await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1600, deviceScaleFactor: 1, mobile: false })

let pass = 0, fail = 0
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`); if (ok) pass++; else fail++ }
const near = (a, b, tol = 0.06) => typeof a === 'number' && Math.abs(a - b) <= tol
const lum = (rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]

const PROBE = `(() => {
  const over = (under, top) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d')
    if (under) { x.fillStyle = under; x.fillRect(0, 0, 1, 1) }
    if (top) { x.fillStyle = top; x.fillRect(0, 0, 1, 1) }
    const d = x.getImageData(0, 0, 1, 1).data
    return [d[0], d[1], d[2]]
  }
  const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(2), y: +b.y.toFixed(2), w: +b.width.toFixed(2), h: +b.height.toFixed(2) } }
  const bodyBg = getComputedStyle(document.body).backgroundColor
  return JSON.stringify([...document.querySelectorAll('[data-node-card]')].map((c) => {
    const h2 = c.querySelector('h2')
    const row = h2 ? h2.parentElement : null
    const first = row ? row.firstElementChild : null
    // 旗子本身就是行首那枚 img（没有额外容器）；不是 img 时按「没旗子」记。
    const img = first && first.tagName === 'IMG' ? first : null
    const ics = img ? getComputedStyle(img) : null
    const cardRgb = over(bodyBg, getComputedStyle(c).backgroundColor)
    // box-shadow 的第 4 层是 ring-1：<color> 0px 0px 0px 1px（其余层全透明）。
    const shadow = ics ? ics.boxShadow : ''
    const at = shadow ? shadow.indexOf(' 0px 0px 0px 1px') : -1
    const ringColor = at >= 0 ? shadow.slice(shadow.lastIndexOf(',', at) + 1, at).trim() : null
    return {
      name: h2 ? h2.textContent : '',
      box: rect(c), rowBox: rect(row), h2Box: rect(h2),
      rowFirst: first ? first.tagName.toLowerCase() : null,
      imgBox: rect(img),
      img: img ? {
        src: img.getAttribute('src'), alt: img.getAttribute('alt'), title: img.getAttribute('title'),
        fit: ics.objectFit, radius: ics.borderTopLeftRadius, w: ics.width, h: ics.height,
        shadow, ringColor,
        pad: [ics.paddingTop, ics.paddingRight, ics.paddingBottom, ics.paddingLeft],
        border: [ics.borderTopWidth, ics.borderRightWidth, ics.borderBottomWidth, ics.borderLeftWidth],
        parentIsRow: img.parentElement === row,
      } : null,
      tileCount: c.querySelectorAll('[data-flag]').length,
      imgCount: c.querySelectorAll('img[src^="/flags/"]').length,
      badges: [...c.querySelectorAll('[data-slot="badge"]')].map((b) => b.textContent.trim()),
      cardRgb,
      ringRgb: ringColor ? over('rgb(' + cardRgb.join(',') + ')', ringColor) : null,
      dark: document.documentElement.classList.contains('dark'),
    }
  }))
})()`

async function waitCards() {
  for (let i = 0; i < 80; i++) {
    await sleep(200)
    if ((await js(`document.querySelectorAll('[data-node-card]').length`)) === nodes.length) break
  }
  // ZZ 那张要等图片解码失败、onError 把文字徽标画出来。
  for (let i = 0; i < 40; i++) {
    const ready = await js(`(() => { const c = [...document.querySelectorAll('[data-node-card]')].find((x) => x.textContent.includes('未知旗')); return !!c && [...c.querySelectorAll('[data-slot="badge"]')].some((b) => b.textContent.trim() === 'ZZ') })()`)
    if (ready) break
    await sleep(150)
  }
  await sleep(500)
}
async function probe() { return JSON.parse((await js(PROBE)) ?? '[]') }

await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` })
await waitCards()
const cards = await probe()
const byName = (n) => cards.find((c) => c.name === n)

console.log('\n① 旗面：高 18px、按旗面自身比例定宽，描边（ring-1）直接贴在 img 上')
for (const n of nodes.filter((x) => x.want)) {
  const c = byName(n.name)
  const { code, w } = n.want
  check(`[${code}] ${n.name}：行首直接是旗子 img（没有额外容器 / 留白），src 带 ?v=4`,
    c?.rowFirst === 'img' && c?.tileCount === 0 && c?.imgCount === 1 && c?.img?.parentIsRow === true &&
    c?.img?.src === `/flags/${code}.svg?v=4` && c?.img?.alt === code && c?.img?.title === code,
    `rowFirst=${c?.rowFirst} tile=${c?.tileCount} img=${c?.imgCount} src=${c?.img?.src} parentIsRow=${c?.img?.parentIsRow}`)
  check(`[${code}] 旗面高 18px、宽 ${w}px、object-fit: cover、圆角 3px；img 自身无 padding/border`,
    c?.imgBox && near(c.imgBox.h, 18) && near(c.imgBox.w, w) && c?.img?.fit === 'cover' && c?.img?.radius === '3px' &&
    (c.img.pad || []).every((v) => v === '0px') && (c.img.border || []).every((v) => v === '0px'),
    `box=${JSON.stringify(c?.imgBox)} fit=${c?.img?.fit} radius=${c?.img?.radius} pad=${JSON.stringify(c?.img?.pad)} border=${JSON.stringify(c?.img?.border)}`)
  const ringOk = !!c?.img?.shadow && c.img.shadow.includes('0px 0px 0px 1px') && !!c?.img?.ringColor
  const delta = c?.cardRgb && c?.ringRgb ? lum(c.cardRgb) - lum(c.ringRgb) : NaN
  check(`[${code}] 1px 描边紧贴旗面（ring 在 img 上，亮色下比卡片底暗 ≥ 8/255）`,
    ringOk && Number.isFinite(delta) && delta >= 8,
    `ring=${c?.img?.ringColor} 底=${JSON.stringify(c?.cardRgb)} 线=${JSON.stringify(c?.ringRgb)} Δ=${Number.isFinite(delta) ? delta.toFixed(1) : '—'}`)
  check(`[${code}] 与名字 20px 行盒垂直对中（差 ≤1.5px）、身份行仍 22px、整卡仍 186px 高`,
    c?.imgBox && c?.h2Box && c?.rowBox && c?.box &&
    Math.abs((c.imgBox.y + c.imgBox.h / 2) - (c.h2Box.y + c.h2Box.h / 2)) <= 1.5 && near(c.rowBox.h, 22) && near(c.box.h, 186),
    `imgMid=${c?.imgBox ? +(c.imgBox.y + c.imgBox.h / 2).toFixed(2) : '—'} h2Mid=${c?.h2Box ? +(c.h2Box.y + c.h2Box.h / 2).toFixed(2) : '—'} row=${c?.rowBox?.h} card=${c?.box?.h}`)
}

// 归一化那台（country = `  ch  `）也该按 CH 画旗。
{
  const c = byName('归一化小写')
  check('国家码去空白 + 转大写后照常画旗（`  ch  ` → CH）',
    c?.rowFirst === 'img' && c?.img?.src === '/flags/CH.svg?v=4' && near(c?.imgBox?.w, 18),
    `src=${c?.img?.src} w=${c?.imgBox?.w}`)
}

console.log('\n② 非常规旗的 SVG：viewBox 已裁到旗面本身（画布 == 旗面，不再靠透明边）')
const VB = { CH: [5, 5, 26, 26], VA: [5, 5, 26, 26], BE: [3, 5, 30, 26], NP: [8, 5, 20, 26], JP: [0, 0, 36, 36], SM: [0, 0, 36, 36] }
const SVG_SCAN = `(async () => {
  const out = {}
  for (const code of ['CH', 'VA', 'BE', 'NP', 'JP', 'SM']) {
    const txt = await (await fetch('/flags/' + code + '.svg?v=4')).text()
    const raw = txt.match(/viewBox="([^"]+)"/)
    const vb = raw ? raw[1].split(/\\s+/).map(Number) : null
    if (!vb || vb.length !== 4) { out[code] = { vb: null }; continue }
    const N = 180, cw = N, ch = Math.round(N * vb[3] / vb[2])
    const sized = txt.replace('<svg ', '<svg width="' + cw + '" height="' + ch + '" ')
    const img = new Image()
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sized)
    await img.decode()
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch
    const x = cv.getContext('2d'); x.drawImage(img, 0, 0, cw, ch)
    const d = x.getImageData(0, 0, cw, ch).data
    let x0 = cw, y0 = ch, x1 = -1, y1 = -1
    for (let yy = 0; yy < ch; yy += 1) for (let xx = 0; xx < cw; xx += 1) {
      if (d[(yy * cw + xx) * 4 + 3] > 8) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy }
    }
    out[code] = { vb, bbox: [+(x0 / cw).toFixed(3), +(y0 / ch).toFixed(3), +((x1 + 1) / cw).toFixed(3), +((y1 + 1) / ch).toFixed(3)] }
  }
  return JSON.stringify(out)
})()`
const svg = JSON.parse((await js(SVG_SCAN)) ?? '{}')
for (const [code, want] of Object.entries(VB)) {
  const s = svg[code]
  check(`[${code}] viewBox = ${want.join(' ')}`,
    s?.vb && JSON.stringify(s.vb.map((v) => +v.toFixed(2))) === JSON.stringify(want.map((v) => +v.toFixed(2))),
    `vb=${JSON.stringify(s?.vb)}`)
  if (['CH', 'VA', 'BE', 'NP'].includes(code)) {
    const b = s?.bbox
    check(`[${code}] 栅格化后旗面占满整个画布（viewBox 紧贴旗面，描边因此紧贴旗面）`,
      b && b[0] <= 0.02 && b[1] <= 0.02 && b[2] >= 0.98 && b[3] >= 0.98,
      `bbox=${JSON.stringify(b)}`)
    const c = byName(nodes.find((n) => n.want?.code === code).name)
    const vbRatio = s.vb[2] / s.vb[3]
    check(`[${code}] 显示框宽高比 == 旗面比例（不拉伸、不裁剪）`,
      c?.imgBox && Math.abs(c.imgBox.w / c.imgBox.h - vbRatio) <= 0.01,
      `box=${c?.imgBox?.w}×${c?.imgBox?.h} ratio=${c?.imgBox ? (c.imgBox.w / c.imgBox.h).toFixed(3) : '—'} vb=${vbRatio.toFixed(3)}`)
  } else {
    // 常规旗：36×36 画布上 36×26 的旗面 → object-cover 在 24×18 里裁掉上下透明带
    const b = s?.bbox
    check(`[${code}] 常规旗仍是 36×36 画布、旗面 36×26（上下各留 5）`,
      b && b[0] <= 0.02 && b[2] >= 0.98 && Math.abs((b[3] - b[1]) - 26 / 36) <= 0.03 && Math.abs(b[1] - 5 / 36) <= 0.03,
      `bbox=${JSON.stringify(b)}`)
    const c = byName(nodes.find((n) => n.want?.code === code).name)
    check(`[${code}] 默认框 24×18 + object-fit: cover（裁掉画布上下透明带）`,
      c?.imgBox && near(c.imgBox.w, 24) && near(c.imgBox.h, 18) && c?.img?.fit === 'cover',
      `box=${JSON.stringify(c?.imgBox)} fit=${c?.img?.fit}`)
  }
}

console.log('\n③ 回退：缺旗 → 文字徽标；畸形国码 → 不画旗子')
{
  const zz = byName('未知旗')
  check('缺旗（ZZ，不在 258 面里）：退回文字徽标「ZZ」、不留破图',
    zz && zz.imgCount === 0 && zz.tileCount === 0 && zz.badges.includes('ZZ'),
    `rowFirst=${zz?.rowFirst} img=${zz?.imgCount} badges=${JSON.stringify(zz?.badges)}`)
  const bad = byName('畸形国码')
  check('畸形国码（CHN）：不画旗、也不冒徽标',
    bad && bad.imgCount === 0 && !bad.badges.includes('CHN'),
    `rowFirst=${bad?.rowFirst} img=${bad?.imgCount} badges=${JSON.stringify(bad?.badges)}`)
}

console.log('\n④ 暗色：描边仍看得见')
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
await send('Page.reload', { ignoreCache: true })
await waitCards()
const darkCards = await probe()
check('已切到暗色', darkCards.every((c) => c.dark === true), JSON.stringify(darkCards.map((c) => c.dark)))
for (const [n, want] of [['瑞士苏黎世', 18], ['日本东京', 24], ['尼泊尔', 13.85]]) {
  const c = darkCards.find((x) => x.name === n)
  const delta = c?.cardRgb && c?.ringRgb ? Math.abs(lum(c.cardRgb) - lum(c.ringRgb)) : NaN
  check(`暗色 [${n}]：旗面仍为 ${want}×18、描边与卡底差 ≥ 8/255`,
    c?.imgBox && near(c.imgBox.w, want) && near(c.imgBox.h, 18) && !!c?.img?.ringColor && Number.isFinite(delta) && delta >= 8,
    `box=${JSON.stringify(c?.imgBox)} 底=${JSON.stringify(c?.cardRgb)} 线=${JSON.stringify(c?.ringRgb)} Δ=${Number.isFinite(delta) ? delta.toFixed(1) : '—'}`)
}

check('没有控制台异常', errors.length === 0, errors.slice(0, 2).join(' | '))

console.log(`\n结果: PASS ${pass} / FAIL ${fail}`)
ws.close(); chrome.kill(); server.close()
process.exit(fail ? 1 : 0)
