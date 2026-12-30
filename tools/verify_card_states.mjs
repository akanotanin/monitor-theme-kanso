// 「不同状态的卡片」护栏（离线 / 等待上报 / 从未接入 / 临期 / 已过期）。
//
// 卡片在四种处境下各有各的画法，2026-12-31 起：
//   · online  —— 在线且有本次上报（metrics 非空）：读数照旧；
//   · waiting —— 在线但还没上报（online 真、metrics 空）：标题行右端琥珀胶囊
//                「等待首次上报」（从未上报过）/「等待上报」（上报过、重连中）；
//                未上报过的那一台流量写「— / 1.00 TB」、条画虚点基轨，不印假零；
//   · offline —— 接过、现在掉线：标题行右端珊瑚胶囊「离线 4 小时 58 分」，
//                meta 行改说「最后上报 HH:MM」（不再重复一遍「已离线」）；
//                读数写弱化灰的「—」+ 虚点基轨；流量仍写离线前的真实月用量；
//   · never   —— 从未接入：那句引导文案收进一个虚线占位框，不挂胶囊、没有读数区。
// 另外底注的到期那截：已过期 → 珊瑚红，≤7 天 → 琥珀（都加粗一档），其余弱化灰。
//
// 夹具九台（一份数据，改前 / 改后同机位对照用）：
//   ① 东京一号 在线全字段   ② 新加坡 离线 4 小时 58 分 + 已过期 3 天
//   ③ 阿姆斯特丹 等待首次上报 ④ 苏黎世 离线 58 分   ⑤ 芝加哥 等待首次上报
//   ⑥ 吉隆坡 离线 3 天 10 小时 + 剩余 17 天   ⑦ 从未接入七号
//   ⑧ 重连中八号 等待上报（保留历史月用量）   ⑨ 临期九号 在线 + 剩余 5 天
//
// 用法：cd <repo> && node tools/verify_card_states.mjs（先 npm run build，dist/ 得是新的）
//   SHOT_DIR=<目录>  每个场景把卡片网格整张拍下来（STATES_TAG 作文件名前缀，默认 now）
//   STATES_TAG=before / after 给改前 / 改后对照图用
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'

const PORT = Number(process.env.STATES_PORT || 5272)
const CDP_PORT = PORT + 4000
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const GB = 1024 ** 3
const now = Math.floor(Date.now() / 1000)

const metrics = (o) => ({
  uptime: 318521, cpu: 3.2, load: [0.08, 0.03, 0.01],
  mem_total: 2 * GB, mem_used: 431800320, swap_total: 0, swap_used: 0,
  disk_total: 40 * GB, disk_used: 9214510720,
  net_rx: 866000, net_tx: 464000, total_rx: 5707805336, total_tx: 5203609923,
  month_rx: 4650258264, month_tx: 4351673970, tcp: 16, udp: 3, procs: 75, ...o,
})
const base = (id, name, o) => ({
  id, name, sort: id, public: true, online: true, country: 'JP', group: '',
  last_seen: now - 3, last_seen_ago: 3,
  metrics: metrics({}), os: 'Debian 12', kernel: '6.1.0', arch: 'x86_64', virt: 'kvm',
  cpu_name: 'EPYC', cpu_cores: 2, mem_total: 2 * GB, swap_total: 0, disk_total: 40 * GB, agent_version: '1.4.0',
  price: 349, currency: 'CNY', billing_cycle: 'yearly', expires_at: '2027-07-21', expires_in: 299,
  traffic_limit: 500 * GB, traffic_mode: 'sum', traffic_reset_day: 21, month_start: '2026-12-01',
  month_rx: 4650258264, month_tx: 4351673970, month_used: 4650258264 + 4351673970,
  total_rx: 5707805336, total_tx: 5203609923, day_rx: 2140585887, day_tx: 2191393745,
  ...o,
})

const nodes = [
  base(1, '东京一号', {}),
  // 离线 + 已过期：hub 保留离线前的月用量（取较大值计费 → 「≥」图标）
  base(2, '新加坡', {
    online: false, metrics: null, last_seen: now - 17880, last_seen_ago: 17880, country: 'SG',
    traffic_mode: 'max', traffic_limit: 1024 * GB, month_rx: 259887231999, month_tx: 259887231999, month_used: 259887231999,
    price: 49.99, currency: 'USD', billing_cycle: 'yearly', expires_at: '2026-12-28', expires_in: -3,
  }),
  // 在线但还没上报过（hub 口径：online 真、metrics 空、last_seen 0）
  base(3, '阿姆斯特丹', {
    online: true, metrics: null, last_seen: 0, last_seen_ago: null, country: 'NL',
    cpu_cores: 2, mem_total: 0, disk_total: 0,
    price: 18, currency: 'EUR', billing_cycle: 'semiannual', expires_at: '2027-03-01', expires_in: 60,
    traffic_limit: 1024 * GB, month_rx: 0, month_tx: 0, month_used: 0, total_rx: 0, total_tx: 0,
  }),
  // 离线 58 分（保留离线前的月用量）
  base(4, '苏黎世', {
    online: false, metrics: null, last_seen: now - 3480, last_seen_ago: 3480, country: 'CH',
    traffic_limit: 500 * GB, month_rx: 207619211264, month_tx: 207619211264, month_used: 207619211264,
    price: 60, currency: 'CHF', billing_cycle: 'yearly', expires_at: '2027-09-17', expires_in: 260,
  }),
  // ★刚连上、连规格都还没报（cpu_cores / mem_total 都是 0）：仍属 waiting，必须画读数区而不是
  //   「还没有接入」的占位块（nodeState 先判 online 再判 deployed —— 按 deployed 会错归 never）
  base(5, '芝加哥', {
    online: true, metrics: null, last_seen: 0, last_seen_ago: null, country: 'US',
    cpu_cores: 0, mem_total: 0, disk_total: 0,
    price: 10.88, currency: 'USD', billing_cycle: 'yearly', expires_at: '2027-10-28', expires_in: 301,
    traffic_limit: 1024 * GB, month_rx: 0, month_tx: 0, month_used: 0, total_rx: 0, total_tx: 0,
  }),
  // 离线 3 天 10 小时 + 剩余 17 天（不属于临期档，底注仍弱化灰）
  base(6, '吉隆坡', {
    online: false, metrics: null, last_seen: now - 295200, last_seen_ago: 295200, country: 'MY',
    traffic_limit: 1024 * GB, month_rx: 220117073920, month_tx: 220117073920, month_used: 220117073920,
    price: 4.5, currency: 'USD', billing_cycle: 'monthly', expires_at: '2027-01-17', expires_in: 17,
  }),
  // 从未接入：没有规格、没有读数
  base(7, '从未接入七号', {
    online: false, metrics: null, last_seen: 0, last_seen_ago: null, os: '', country: 'HK',
    cpu_cores: 0, mem_total: 0, disk_total: 0, price: 0, expires_at: null, expires_in: null,
    traffic_limit: 0, month_rx: 0, month_tx: 0, month_used: 0, total_rx: 0, total_tx: 0,
  }),
  // 等待上报（上报过、重连中）：历史月用量保留，不写「—」
  base(8, '重连中八号', {
    online: true, metrics: null, last_seen: now - 120, last_seen_ago: 120, country: 'DE',
    cpu_cores: 2, mem_total: 2 * GB, disk_total: 40 * GB,
    traffic_limit: 500 * GB, month_rx: 100 * GB, month_tx: 0, month_used: 100 * GB,
    price: 4.5, currency: 'EUR', billing_cycle: 'monthly', expires_at: '2027-01-30', expires_in: 30,
  }),
  // 在线 + 剩余 5 天（临期琥珀）
  base(9, '临期九号', {
    price: 12, currency: 'USD', billing_cycle: 'yearly', expires_at: '2027-01-05', expires_in: 5,
  }),
  // 超长名字 + 离线胶囊：名字该被截断，胶囊不能被挤出去（标题行是 h2 flex-1 + 胶囊 flex-none）
  base(10, '一台名字特别特别特别特别长的离线节点测试机', {
    online: false, metrics: null, last_seen: now - 3600, last_seen_ago: 3600, country: 'SG',
    price: 0, expires_at: null, expires_in: null, traffic_limit: 0,
    month_rx: 0, month_tx: 0, month_used: 0, total_rx: 0, total_tx: 0,
  }),
]

const server = createServer((req, res) => {
  const path = new URL(req.url, `http://127.0.0.1:${PORT}`).pathname
  const json = (b) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(b)) }
  if (path.startsWith('/api/')) {
    if (path === '/api/me') return json({ authed: false, github: false, public_page: true, site: `http://127.0.0.1:${PORT}`, site_name: '卡片状态校验', history_days: 30 })
    if (path === '/api/nodes') return json({ nodes })
    if (path.endsWith('/config')) return json({})
    if (path.includes('/metrics')) return json({ metrics: [], ping: [], probes: {}, loss: {} })
    return json({})
  }
  const file = join('dist', normalize(path === '/' ? '/index.html' : path).replace(/^(\.\.[/\\])+/, ''))
  if (!existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' })
    return res.end(readFileSync('dist/index.html'))
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
  res.end(readFileSync(file))
})
await new Promise((r) => server.listen(PORT, '127.0.0.1', r))

const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => existsSync(p)) || 'chrome'
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--remote-allow-origins=*', '--no-first-run', '--disable-gpu',
  '--hide-scrollbars', '--no-proxy-server', `--user-data-dir=${join(tmpdir(), `cardstates${CDP_PORT}-${Date.now()}`)}`, '--no-sandbox', 'about:blank'], { stdio: 'ignore' })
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
const js = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value
await send('Runtime.enable'); await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1400, deviceScaleFactor: 1, mobile: false })

let pass = 0, fail = 0
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`); if (ok) pass++; else fail++ }

await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` })
for (let i = 0; i < 60; i++) { await sleep(200); if (await js(`document.querySelectorAll('[data-node-card]').length === 10`)) break }
await sleep(900)

const probe = `(() => {
  const paint = (el, under) => {
    const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d')
    if (under) { x.fillStyle = under; x.fillRect(0, 0, 1, 1) }
    x.fillStyle = getComputedStyle(el).backgroundColor
    x.fillRect(0, 0, 1, 1)
    const d = x.getImageData(0, 0, 1, 1).data
    return 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')'
  }
  const cards = [...document.querySelectorAll('[data-node-card]')]
  const box = (el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) } }
  // getComputedStyle 把 oklch() 原样回给我们 —— 色相判断要经 canvas 折成 sRGB。
  const resolve = (c) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d')
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 1, 1)
    x.fillStyle = c; x.fillRect(0, 0, 1, 1)
    const d = x.getImageData(0, 0, 1, 1).data
    return 'rgb(' + d[0] + ',' + d[1] + ',' + d[2] + ')'
  }
  const style = (el) => { const s = getComputedStyle(el); return { size: s.fontSize, weight: s.fontWeight, color: s.color, rgb: resolve(s.color) } }
  // 判「是那支 token 色」用**解析后的 token 值**对，不按色相猜：oklch 的色相角不是 HSL 那一套
  // （琥珀 oklch(0.53 0.13 65) 的 sRGB 是 rgb(158,88,0)，HSL 色相只有 33°）。
  const token = (name) => {
    const el = document.createElement('span')
    el.style.color = 'var(' + name + ')'
    document.body.appendChild(el)
    const c = resolve(getComputedStyle(el).color)
    el.remove()
    return c
  }
  const tokens = { down: token('--down'), warnInk: token('--warn-ink'), muted: token('--muted-foreground'), okInk: token('--ok-ink') }
  return JSON.stringify({ tokens, cards: cards.map((c) => {
    const cardBg = getComputedStyle(c).backgroundColor
    const m = c.querySelector('[data-metrics]')
    const pill = c.querySelector('[data-status-pill]')
    const net = c.querySelector('[data-net="cell"]')
    const trackInfo = (t) => t ? {
      empty: t.hasAttribute('data-empty'),
      grad: (getComputedStyle(t).backgroundImage || '').includes('gradient'),
      bg: getComputedStyle(t).backgroundColor,
      h: Math.round(t.getBoundingClientRect().height),
    } : null
    const cells = m ? [...m.children].filter((el) => !el.hasAttribute('data-net')).map((el) => {
      const divs = el.querySelectorAll('div')
      const track = divs[2]
      const fill = track ? track.firstElementChild : null
      return {
        label: divs[0] ? divs[0].textContent : '',
        value: divs[1] ? divs[1].textContent : '',
        valueStyle: divs[1] ? style(divs[1]) : null,
        title: el.getAttribute('title'),
        track: trackInfo(track),
        barPct: fill ? +(fill.style.width || '0').replace('%', '') : null,
      }
    }) : null
    const netRow = (el) => el ? {
      text: el.innerText.replace(/\\n/g, ' | ').trim(),
      weight: getComputedStyle(el).fontWeight,
      color: getComputedStyle(el).color,
      arrowColor: el.querySelector('span') ? getComputedStyle(el.querySelector('span')).color : null,
    } : null
    const trafficRow = [...c.querySelectorAll('div')].find((d) => d.children.length === 2 && d.textContent.trim().startsWith('流量'))
    const bars = [...c.querySelectorAll('div.overflow-hidden.rounded-full')]
    const trafficTrack = bars.length ? bars[bars.length - 1] : null
    const noteEl = [...c.querySelectorAll('span')].find((s) => /^价格|^剩余|^今天到期|^已过期/.test(s.textContent.trim()))
    const noteLeft = noteEl ? noteEl.querySelector('span') : null
    return {
      name: c.querySelector('h2') ? c.querySelector('h2').textContent : '(没名字)',
      box: box(c),
      cardBgRgb: resolve(cardBg),
      status: c.dataset.status ?? null,
      pill: pill ? {
        text: pill.textContent.trim(),
        kind: pill.getAttribute('data-status-pill'),
        color: getComputedStyle(pill).color,
        rgb: resolve(getComputedStyle(pill).color),
        borderColor: getComputedStyle(pill).borderTopColor,
        bg: paint(pill, cardBg),
        h: Math.round(pill.getBoundingClientRect().height),
        dot: getComputedStyle(pill, '::before').width,
        title: pill.getAttribute('title'),
      } : null,
      badgeText: [...c.querySelectorAll('[data-slot="badge"]')].map((b) => b.textContent.trim()),
      meta: c.querySelector('p') ? c.querySelector('p').textContent : null,
      cells,
      net: net ? { up: netRow(net.children[0]), down: netRow(net.children[1]) } : null,
      trafficText: trafficRow ? trafficRow.innerText.replace(/\\n/g, ' | ') : null,
      trafficTrack: trackInfo(trafficTrack),
      trafficBarPct: trafficTrack && trafficTrack.firstElementChild ? +(trafficTrack.firstElementChild.style.width || '0').replace('%', '') : null,
      note: noteEl ? {
        text: noteEl.textContent.trim(),
        style: style(noteEl),
        left: noteLeft ? { text: noteLeft.textContent.trim(), style: style(noteLeft) } : null,
      } : null,
      neverBox: !!c.querySelector('[data-never]'),
      hint: /还没有接入/.test(c.innerText),
      text: c.innerText.replace(/\\n/g, ' | '),
    }
  }) })
})()`
const probed = JSON.parse(await js(probe) ?? '{"tokens":{},"cards":[]}')
const tokens = probed.tokens ?? {}
const cards = probed.cards ?? []
const byName = (n, list = cards) => list.find((c) => c.name === n)
// 对比度：相对亮度用 WCAG 那条 sRGB 折线，输入是 probe 解析出来的 rgb(...) 串。
const lum = (s) => {
  const [r, g, b] = (s || '').match(/\d+/g).slice(0, 3).map(Number).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
// 把一支半透明色按 alpha 合成到卡片底上（虚点基轨是 muted-foreground 62%）。
const blend = (fg, bg, alpha) => {
  const f = fg.match(/\d+/g).slice(0, 3).map(Number), k = bg.match(/\d+/g).slice(0, 3).map(Number)
  return 'rgb(' + f.map((v, i) => Math.round(v * alpha + k[i] * (1 - alpha))).join(',') + ')'
}
const online = byName('东京一号'), sg = byName('新加坡'), ams = byName('阿姆斯特丹'), zurich = byName('苏黎世')
const chi = byName('芝加哥'), kl = byName('吉隆坡'), never = byName('从未接入七号'), reconn = byName('重连中八号'), soon = byName('临期九号')

console.log(`闸门：十张卡片都渲染出来了 ${cards.length === 10 ? '✓' : '✗ ' + cards.length}`)
check('十张卡片（在线 / 离线 / 等待首次上报 / 等待上报 / 从未接入 / 临期 / 已过期 / 超长名字）都在', cards.length === 10, cards.map((c) => c.name).join(' / '))

// 颜色判据：与 --down / --warn-ink 这些 token 的**解析值**逐字比对（见 probe 里的 tokens）。

/* ---------------------------------------------------------------- ① 状态胶囊 */
console.log('\n① 标题行右端的状态胶囊（离线 = 珊瑚 / 等待上报 = 琥珀）')
check('在线那台没有胶囊（也不再有「已离线」徽章）', online?.pill === null && online?.badgeText.length === 0, JSON.stringify(online?.pill))
check('★ 离线：胶囊写「离线 4 小时 58 分」', sg?.pill?.text === '离线 4 小时 58 分' && sg.pill.kind === 'offline', JSON.stringify(sg?.pill))
check('★ 离线胶囊用的是 --down（珊瑚红）、带一枚圆点（::before 5px）、高度不撑破标题行（≤22px）',
  !!sg?.pill && sg.pill.rgb === tokens.down && sg.pill.dot === '5px' && sg.pill.h <= 22,
  `color=${sg?.pill?.color} dot=${sg?.pill?.dot} h=${sg?.pill?.h}`)
check('★ 等待首次上报：胶囊写「等待首次上报」，用的是 --warn-ink（琥珀）', ams?.pill?.text === '等待首次上报' && ams.pill.kind === 'waiting' && ams.pill.rgb === tokens.warnInk, JSON.stringify(ams?.pill))
check('★ 芝加哥（也是首次等待，连规格都还没报）写「等待首次上报」、仍画读数区（不是占位块）',
  chi?.pill?.text === '等待首次上报' && chi?.cells !== null && chi?.neverBox === false, `${chi?.pill?.text} / cells=${chi?.cells !== null} / never=${chi?.neverBox}`)
check('★ 重连中（上报过、metrics 空）：胶囊写「等待上报」', reconn?.pill?.text === '等待上报' && reconn.pill.kind === 'waiting', JSON.stringify(reconn?.pill))
check('离线 58 分写「离线 58 分」；离线 3 天 10 小时写「离线 3 天 10 小时」', zurich?.pill?.text === '离线 58 分' && kl?.pill?.text === '离线 3 天 10 小时', `${zurich?.pill?.text} / ${kl?.pill?.text}`)
check('★ 从未接入不挂胶囊（仍是那句引导文案）', never?.pill === null && never?.hint === true, JSON.stringify(never?.pill))
check('★ 卡面不再出现「已离线」徽章（与胶囊重复）', cards.every((c) => c.badgeText.length === 0), JSON.stringify(cards.map((c) => c.badgeText)))

/* ---------------------------------------------------------------- ② meta 行 */
console.log('\n② meta 行：在线写运行时间、离线写「最后上报 HH:MM」、等待写「在线」')
check('在线：`Debian 12 · 运行时间 3 天 16 小时`', online?.meta === 'Debian 12 · 运行时间 3 天 16 小时', String(online?.meta))
check('★ 离线：`Debian 12 · 最后上报 HH:MM`（不再重复「已离线」）',
  /^Debian 12 · 最后上报 \d{2}:\d{2}$/.test(sg?.meta ?? '') && !/已离线/.test(sg?.meta ?? ''), String(sg?.meta))
check('★ 等待首次上报：meta 仍以「在线」收尾（状态由胶囊说明）', /· 在线$/.test(ams?.meta ?? ''), String(ams?.meta))
check('从未接入：meta 是「未接入」', never?.meta === '未接入', String(never?.meta))

/* ---------------------------------------------------------------- ③ 读数格 */
console.log('\n③ 读数：没有读数时写弱化灰的「—」+ 虚点基轨（不再是一条 0% 的实心空条）')
const allMissing = (c) => (c?.cells ?? []).every((x) => x.value === '—' && x.valueStyle?.weight === '400' && x.valueStyle?.color === (c.cells[0].valueStyle?.color))
check('在线那台读数照旧：3.20% / 20.11% / 21.45%，600 字重，实轨（非虚点）',
  online?.cells?.[0]?.value === '3.20%' && online.cells[1].value === '20.11%' && online.cells[2].value === '21.45%' &&
  online.cells.every((x) => x.valueStyle.weight === '600' && x.track.empty === false && x.track.grad === false),
  JSON.stringify(online?.cells?.map((x) => [x.value, x.valueStyle.weight, x.track.empty])))
check('★ 离线（新加坡）：三格读数写「—」、400 字重、颜色是弱化灰（与标签同色）',
  allMissing(sg) && sg.cells.every((x) => x.valueStyle.color === sg.cells[0].valueStyle.color), JSON.stringify(sg?.cells?.map((x) => [x.value, x.valueStyle.weight, x.valueStyle.color])))
check('★ 离线 / 等待：三格轨道都是虚点基轨（data-empty + repeating-linear-gradient），高度仍是 3px 不跳版',
  [sg, ams, zurich, chi].every((c) => c?.cells?.every((x) => x.track.empty === true && x.track.grad === true && x.track.h === 3)),
  JSON.stringify(sg?.cells?.map((x) => x.track)))
check('★ 离线那台的读数悬停说明写静态容量：内存「总容量 2.00 GB」/ 存储「总容量 40.0 GB」',
  /^总容量 /.test(sg?.cells?.[1]?.title ?? '') && /^总容量 /.test(sg?.cells?.[2]?.title ?? ''), `${sg?.cells?.[1]?.title} / ${sg?.cells?.[2]?.title}`)
check('★ 第四格两行速率写「—」、字重降到 400、箭头不再是绿色（弱化灰）',
  /^↑\s*—$/.test(sg?.net?.up?.text ?? '') && /^↓\s*—$/.test(sg?.net?.down?.text ?? '') &&
  sg.net.up.weight === '400' && sg.net.up.arrowColor === sg.net.up.color,
  `${sg?.net?.up?.text} / w=${sg?.net?.up?.weight} / arrow=${sg?.net?.up?.arrowColor}`)
check('在线那台的箭头仍是那支绿（--ok-ink）', online?.net?.up?.arrowColor !== online?.net?.up?.color, `${online?.net?.up?.arrowColor}`)

/* ---------------------------------------------------------------- ④ 流量 */
console.log('\n④ 流量：等待首次上报不印假零（— / 额度）、离线保留离线前月用量')
check('★ 等待首次上报：流量写「— / 1.00 TB」，不是「0 B / 1.00 TB」',
  /^流量/.test(ams?.trafficText ?? '') && /—\s*\/\s*1\.00 TB$/.test(ams?.trafficText ?? '') && !/0 B/.test(ams?.text ?? ''),
  String(ams?.trafficText))
check('★ 等待首次上报：流量条是虚点基轨、不画填充（宽度 0）', ams?.trafficTrack?.empty === true && ams?.trafficTrack?.grad === true && ams?.trafficBarPct === 0, JSON.stringify(ams?.trafficTrack) + ' / ' + ams?.trafficBarPct)
check('★ 离线：流量仍写离线前的真实月用量（242 GB / 1.00 TB），条照常画（≈23.6%）',
  /242 GB\s*\/\s*1\.00 TB$/.test(sg?.trafficText ?? '') && sg?.trafficTrack?.empty === false && Math.abs((sg?.trafficBarPct ?? 0) - 23.64) < 0.2,
  `${sg?.trafficText} / ${sg?.trafficBarPct}%`)
check('★ 重连中（上报过）：流量保留历史月用量（100.00 / 500.00 GB，同单位只写一次），不是「—」',
  /100\.00\s*\/\s*500\.00 GB$/.test(reconn?.trafficText ?? '') && reconn?.trafficTrack?.empty === false, String(reconn?.trafficText))
check('在线那台流量照旧（8.38 / 500.00 GB，条 1.68%）', /8\.38\s*\/\s*500\.00 GB$/.test(online?.trafficText ?? '') && Math.abs((online?.trafficBarPct ?? 0) - 1.676) < 0.05, `${online?.trafficText} / ${online?.trafficBarPct}`)

/* ---------------------------------------------------------------- ⑤ 底注 */
console.log('\n⑤ 底注：已过期珊瑚红、≤7 天琥珀（都加粗一档），其余弱化灰')
check('在线普通到期（剩余 299 天）仍是弱化灰、常规字重',
  online?.note?.left?.text === '剩余 299 天' && online.note.left.style.weight === '400' && online.note.left.style.color === online.note.style.color,
  JSON.stringify(online?.note?.left))
check('★ 已过期 3 天：--down（珊瑚红）+ 500 字重',
  sg?.note?.left?.text === '已过期 3 天' && sg.note.left.style.weight === '500' && sg.note.left.style.rgb === tokens.down,
  JSON.stringify(sg?.note?.left))
check('★ 剩余 5 天（临期）：--warn-ink（琥珀）+ 500 字重',
  soon?.note?.left?.text === '剩余 5 天' && soon.note.left.style.weight === '500' && soon.note.left.style.rgb === tokens.warnInk,
  JSON.stringify(soon?.note?.left))
check('剩余 17 天不属临期档：仍弱化灰、常规字重', kl?.note?.left?.text === '剩余 17 天' && kl.note.left.style.weight === '400' && kl.note.left.style.color === kl.note.style.color, JSON.stringify(kl?.note?.left))

/* ---------------------------------------------------------------- ⑤b 对比度 */
console.log('\n⑤b 新颜色的对比度（亮色：文字 ≥4.5:1、虚点基轨 ≥2:1）')
check('★ 离线胶囊：红字压在 6% 红底上 ≥4.5:1', contrast(sg.pill.rgb, sg.pill.bg) >= 4.5, `${contrast(sg.pill.rgb, sg.pill.bg).toFixed(2)}:1`)
check('★ 等待胶囊：琥珀字压在 7% 琥珀底上 ≥4.5:1', contrast(ams.pill.rgb, ams.pill.bg) >= 4.5, `${contrast(ams.pill.rgb, ams.pill.bg).toFixed(2)}:1`)
check('★ 已过期红字（11px）压在卡片底上 ≥4.5:1', contrast(sg.note.left.style.rgb, sg.cardBgRgb) >= 4.5, `${contrast(sg.note.left.style.rgb, sg.cardBgRgb).toFixed(2)}:1`)
check('★ 临期琥珀字（11px）压在卡片底上 ≥4.5:1', contrast(soon.note.left.style.rgb, soon.cardBgRgb) >= 4.5, `${contrast(soon.note.left.style.rgb, soon.cardBgRgb).toFixed(2)}:1`)
{
  const dash = blend(tokens.muted, sg.cardBgRgb, 0.62)
  check('★ 虚点基轨（muted-foreground 62%）压在卡片底上 ≥2:1（点缀型图形那一档）', contrast(dash, sg.cardBgRgb) >= 2, `${contrast(dash, sg.cardBgRgb).toFixed(2)}:1`)
}

/* ---------------------------------------------------------------- ⑥ 从未接入 */
console.log('\n⑥ 从未接入：引导文案居中摆在卡片主体里（不加边框色块；不挂胶囊、没有读数区）')
check('★ 从未接入那台有居中占位块（data-never），里面仍是那句引导文案', never?.neverBox === true && never?.hint === true && never?.cells === null, `box=${never?.neverBox} hint=${never?.hint}`)
{
  const r = JSON.parse(await js(`(() => {
    const boxes = [...document.querySelectorAll('[data-never]')]
    const b = boxes[0]
    if (!b) return JSON.stringify({ found: false })
    const s = getComputedStyle(b)
    const ps = [...b.querySelectorAll('p')]
    const first = ps[0] ? getComputedStyle(ps[0]) : null
    return JSON.stringify({ found: true, border: s.borderTopWidth, bg: s.backgroundColor, align: s.textAlign, text: b.innerText.replace(/\\n/g, ' | '), weight: first ? first.fontWeight : null })
  })()`) ?? '{}')
  check('★ 占位块没有边框与底色（不加线框/色块）、文字居中，两行：还没有接入 / 在后台生成安装命令并执行一次',
    r.found === true && r.border === '0px' && (r.bg === 'rgba(0, 0, 0, 0)' || r.bg === 'transparent') && r.align === 'center' &&
    r.text.includes('还没有接入') && r.text.includes('在后台生成安装命令并执行一次'), JSON.stringify(r))
}

/* ---------------------------------------------------------------- ⑦ 版面 */
console.log('\n⑦ 版面：加胶囊 / 虚点轨之后卡片仍是 336×186，没有横向溢出')
{
  const hs = cards.filter((c) => c.cells).map((c) => c.box.h)
  check('★ 有读数区的卡片高度完全一致（336×186；胶囊不撑高、虚点轨不跳版），从未接入那台也与邻居同高',
    hs.length >= 6 && new Set(hs).size === 1 && hs[0] === 186 && cards.filter((c) => c.cells).every((c) => c.box.w >= 330 && c.box.w <= 342) && never?.box?.h === 186,
    JSON.stringify(cards.map((c) => `${c.name}:${c.box.w}x${c.box.h}`)))
}
{
  const long = JSON.parse(await js(`(() => {
    const c = [...document.querySelectorAll('[data-node-card]')].find((x) => x.textContent.includes('特别特别特别'))
    if (!c) return JSON.stringify({ found: false })
    const cr = c.getBoundingClientRect()
    const name = c.querySelector('h2 span')
    const pill = c.querySelector('[data-status-pill]')
    if (!name || !pill) return JSON.stringify({ found: true, name: !!name, pill: !!pill })
    const nr = name.getBoundingClientRect(), pr = pill.getBoundingClientRect()
    return JSON.stringify({ found: true, trunc: name.scrollWidth > name.clientWidth, nameRight: Math.round(nr.right), pillLeft: Math.round(pr.left), pillRight: Math.round(pr.right), cardRight: Math.round(cr.right), pillText: pill.textContent.trim() })
  })()`) ?? '{}')
  check('★ 超长名字 + 离线胶囊：名字被截断、胶囊不被挤出卡片、两者不重叠',
    long.found === true && long.trunc === true && long.pillText === '离线 1 小时' && long.pillLeft >= long.nameRight - 1 && long.pillRight <= long.cardRight,
    JSON.stringify(long))
}
check('1440 视口上整页没有横向溢出', (await js('document.documentElement.scrollWidth <= document.documentElement.clientWidth')) === true,
  `${await js('document.documentElement.scrollWidth')} vs ${await js('document.documentElement.clientWidth')}`)
check('页面没有未捕获的运行时错误', errors.length === 0, errors.slice(0, 3).join(' | '))

/* ---------------------------------------------------------------- ⑧ 暗色：同一套状态语言 */
console.log('\n⑧ 暗色（prefers-color-scheme: dark）：胶囊 / 到期色换成暗色那一套，对比度仍达标')
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
await sleep(600)
const darkProbed = JSON.parse(await js(probe) ?? '{"tokens":{},"cards":[]}')
const dT = darkProbed.tokens ?? {}
const dCards = darkProbed.cards ?? []
const dSg = byName('新加坡', dCards), dAms = byName('阿姆斯特丹', dCards), dSoon = byName('临期九号', dCards)
check('暗色：页面真的切到暗色（html.dark）', (await js('document.documentElement.classList.contains("dark")')) === true)
check('暗色：离线胶囊仍是 --down（暗色那一支）、对比 ≥4.5:1', dSg?.pill?.rgb === dT.down && contrast(dSg.pill.rgb, dSg.pill.bg) >= 4.5, `${dSg?.pill?.rgb} / ${contrast(dSg?.pill?.rgb, dSg?.pill?.bg).toFixed(2)}:1`)
check('暗色：等待胶囊仍是 --warn-ink、对比 ≥4.5:1', dAms?.pill?.rgb === dT.warnInk && contrast(dAms.pill.rgb, dAms.pill.bg) >= 4.5, `${dAms?.pill?.rgb} / ${contrast(dAms?.pill?.rgb, dAms?.pill?.bg).toFixed(2)}:1`)
check('暗色：已过期红字 / 临期琥珀字 对比 ≥4.5:1', contrast(dSg.note.left.style.rgb, dSg.cardBgRgb) >= 4.5 && contrast(dSoon.note.left.style.rgb, dSoon.cardBgRgb) >= 4.5, `${contrast(dSg.note.left.style.rgb, dSg.cardBgRgb).toFixed(2)} / ${contrast(dSoon.note.left.style.rgb, dSoon.cardBgRgb).toFixed(2)}`)
check('暗色：虚点基轨仍是虚点（gradient）且弱化「—」照旧', dSg?.cells?.every((x) => x.track.empty === true && x.track.grad === true && x.valueStyle.weight === '400'), JSON.stringify(dSg?.cells?.map((x) => [x.value, x.track.grad])))
check('暗色：卡片高度仍是 336×186', dCards.filter((c) => c.cells).every((c) => c.box.h === 186), JSON.stringify(dCards.map((c) => `${c.name}:${c.box.h}`)))

/* ---------------------------------------------------------------- 截图（改前 / 改后同机位） */
const SHOT_DIR = process.env.SHOT_DIR
if (SHOT_DIR) {
  mkdirSync(SHOT_DIR, { recursive: true })
  const tag = process.env.STATES_TAG || 'now'
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false })
  const shoot = async (name) => {
    await sleep(400)
    const grid = await js(`(() => { const g = document.querySelector('.card-grid'); const r = g.getBoundingClientRect(); return JSON.stringify({ x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }) })()`)
    const clip = JSON.parse(grid)
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: Math.max(0, clip.x - 12), y: Math.max(0, clip.y - 12), width: clip.width + 24, height: clip.height + 24, scale: 1 } })
    if (shot.result?.data) {
      writeFileSync(join(SHOT_DIR, name), Buffer.from(shot.result.data, 'base64'))
      console.log(`\n截图：${join(SHOT_DIR, name)}`)
    }
  }
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
  await shoot(`states-${tag}.png`)
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
  await shoot(`states-${tag}-dark.png`)
}

console.log(`\n结果: PASS ${pass} / FAIL ${fail}`)
ws.close(); chrome.kill(); server.close()
process.exit(fail ? 1 : 0)
