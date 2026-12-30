// 部署后验收（任意一台装了本主题的 hub 公开页）：卡片刻度、页脚署名（KENSO / MONITOR）在场可见、
// 控制台有无异常、桌面 / 手机两个视口截图。只读断言：不点任何会改设置的按钮。
//
// 用法：node tools/verify_live_hub160.mjs [截图目录=shots/hub160-live] [URL=https://<你的站点>/]
//   URL 必填（没有默认值）：本文件是主题仓库的一部分，不写死任何具体站点。
//   若站点根路径由别的静态页占用（不渲染主题卡片），会得到「0 张卡片」—— 那是地址给错了，不是主题坏了。
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'

const OUT = process.argv[2] || 'shots/hub160-live'
const URL_ = process.argv[3] || ''
if (!URL_) {
  console.error('用法：node tools/verify_live_hub160.mjs [截图目录] <站点 URL>')
  process.exit(2)
}
mkdirSync(OUT, { recursive: true })
const CDP_PORT = 29663
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--remote-allow-origins=*', '--no-first-run', '--disable-gpu',
  `--user-data-dir=${join(tmpdir(), `live160-${CDP_PORT}`)}`, '--no-sandbox', 'about:blank'], { stdio: 'ignore' })
let wsUrl = null
for (let i = 0; i < 80 && !wsUrl; i++) {
  try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl } catch { /* 等它起来 */ }
  if (!wsUrl) await sleep(250)
}
if (!wsUrl) throw new Error('Chrome 没起来')
const ws = new WebSocket(wsUrl)
await new Promise((r) => { ws.onopen = r })
let id = 0
const errors = []
const pending = new Map()
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description ?? 'exception')
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args?.map((a) => a.value).join(' '))
}
const send = (m, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })) })
const js = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value
await send('Runtime.enable'); await send('Page.enable')

let pass = 0, fail = 0
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`); if (ok) pass++; else fail++ }
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  if (r.result?.data) writeFileSync(join(OUT, name), Buffer.from(r.result.data, 'base64'))
}

await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
await send('Page.navigate', { url: URL_ })
let cards = 0
for (let i = 0; i < 150; i++) {
  cards = (await js(`document.querySelectorAll('[data-node-card]').length`)) ?? 0
  if (cards >= 3) break
  await sleep(200)
}
await sleep(1200)
check('现网卡片渲染出来', cards >= 3, `${cards} 张`)
await shot('live-desktop.png')

// 页脚署名（2026-12-31 起是「KENSO / MONITOR」一行小字）：必须在场、可见、文案对。
const footer = await js(`(() => {
  const f = document.querySelector('footer')
  if (!f) return { present: false }
  const cs = getComputedStyle(f)
  return { present: true, display: cs.display, visible: f.getBoundingClientRect().height > 0, text: f.innerText.replace(/\\s+/g, ' ').trim().slice(0, 60) }
})()`)
// ★footer 必须在场：看不见的页脚不能算通过（选错站点会假绿）。
check('★ 页脚署名在场且可见（KENSO / MONITOR）', footer?.present === true && footer?.visible === true && footer?.display !== 'none' && /KENSO \/ MONITOR/.test(footer?.text || ''), JSON.stringify(footer))

// 流量数字：按每个节点自己的 `traffic_base`（1024 或 hub 1.6.0 的 1000 千进制），卡片上的
// 「已用 / 额度」必须与**独立的同进制换算**逐字相同。
// 这里拿真 API 的数据自己算一遍再对卡片文字 —— 不拿被测代码验被测代码。
const UNITS = ["B", "KB", "MB", "GB", "TB", "PB"]
const pairBase = (used, total, base = 1024) => {
  const b = base === 1000 ? 1000 : 1024
  const u = Math.max(0, used), t = Math.max(0, total)
  const unitOf = (n) => (n < 1 ? -1 : Math.min(Math.floor(Math.log(n) / Math.log(b)), UNITS.length - 1))
  const uu = unitOf(u), ut = unitOf(t)
  if (u >= 1 && t >= 1 && uu === ut) {
    const f = (n, power) => (n / b ** power).toFixed(power === 0 ? 0 : 2)
    if (Number(f(t, ut)) >= b && ut < UNITS.length - 1) return `${f(u, ut + 1)} / ${f(t, ut + 1)} ${UNITS[ut + 1]}`
    return `${f(u, ut)} / ${f(t, ut)} ${UNITS[ut]}`
  }
  const b1 = (n) => {
    const i = unitOf(n)
    if (i < 0) return "0 B"
    const v = n / b ** i
    return `${v.toFixed(i === 0 ? 0 : v >= 100 ? 0 : v >= 10 ? 1 : 2)} ${UNITS[i]}`
  }
  return `${b1(u)} / ${b1(t)}`
}
const fleet = (await (await fetch(new URL('/api/nodes', URL_))).json()).nodes ?? []
const cardsText = await js(`(() => {
  const out = {}
  for (const el of document.querySelectorAll('[data-node-card]')) {
    const title = [...el.querySelectorAll('[title]')].map((n) => n.getAttribute('title')).join(' | ')
    out[el.getAttribute('data-node-card')] = (el.innerText + ' | ' + title).replace(/\\s+/g, ' ')
  }
  return out
})()`)
let hit = 0
const miss = []
for (const n of fleet) {
  const want = pairBase(n.month_used ?? (n.month_rx ?? 0) + (n.month_tx ?? 0), n.traffic_limit, n.traffic_base ?? 1024)
  const text = cardsText?.[String(n.id)] ?? ''
  if (text.includes(want)) hit++
  else miss.push(`${n.id}: 期望「${want}」`)
}
check('★ 每台「已用 / 额度」= 节点自己的口径（1000/1024 独立换算逐字相同）', hit === fleet.length && fleet.length > 0, `${hit}/${fleet.length}${miss.length ? ' · ' + miss.join('；') : ''}`)
const bases = [...new Set(fleet.map((n) => n.traffic_base ?? 1024))].sort()
console.log(`   这次读到的进制：${bases.join(' / ')}（全是 1024 时，卡片读数与适配前应当逐字相同）`)

// 手机视口
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
await send('Page.navigate', { url: URL_ })
for (let i = 0; i < 150; i++) {
  if (((await js(`document.querySelectorAll('[data-node-card]').length`)) ?? 0) >= 2) break
  await sleep(200)
}
await sleep(1000)
const overflow = await js(`({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })`)
check('★ 手机档不横向溢出', overflow.sw <= overflow.cw + 1, JSON.stringify(overflow))
check('手机档卡片 ≥ 2 张', ((await js(`document.querySelectorAll('[data-node-card]').length`)) ?? 0) >= 2, '')
await shot('live-mobile.png')

check('控制台无异常', errors.length === 0, errors.slice(0, 2).join(' | ').slice(0, 200))
console.log(`\n${pass} PASS / ${fail} FAIL`)
chrome.kill()
process.exit(fail ? 1 : 0)
