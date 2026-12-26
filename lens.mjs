// The address holds the state. This draws the frame, the period and the calendar.
import { money as dollars, share } from './costs.mjs'
import { cut, total } from './totals.mjs'
import { biggest, filterChips, trend } from './lens-main.mjs'
import { trace } from './lens-trace.mjs'
import { compare, comparePair } from './lens-compare.mjs'
import { repeated, repeatedOpen } from './lens-repeated.mjs'

// Amounts under a cent are not spelled out.
export const money = n => n > 0 && n < .01 ? '&lt;1¢' : dollars(n)
export const costAmount = t => money(t.calls && t.calls === t.unpriced ? undefined : t.dollars)
export const priceLabel = t => t.unpriced
  ? t.calls === t.unpriced ? 'No list prices available' : 'Partial total at API list prices'
  : 'Usage at API list prices'
export const esc = x => String(x ?? '').replace(/[&<>"']/g,c => '&#'+c.charCodeAt(0)+';')
export const small = x => '<small>'+x+'</small>'
export const spread = (a,b,c = '') => '<div class="spread '+c+'"><div>'+a+'</div><div>'+b+'</div></div>'
export const panel = (html,c = '') => '<section class="panel '+c+'">'+html+'</section>'
export const rule = '<div class="line"></div>', arrow = '<div class="arrow">→</div>'
export const meter = (x,color) => '<div class="meter"><i style="width:'+100*Math.min(1,x || 0)+'%'+(color ? ';background:'+color : '')+'"></i></div>'
export const stat = (x,y) => '<div><div class="num">'+x+'</div>'+small(y)+'</div>'
export const right = x => '<div class="right">'+x+'</div>'
export const marked = (name,value,text,tag = 'span') => `<${tag} data-n="${name}" data-v="${value}">${text}</${tag}>`
export const ribbon = (values,rest,light) => '<div class="ribbon">'+values.map((x,i) => '<i style="flex:'+x+' 1 0;opacity:'+Math.max(.4,1-i*.1)+'"></i>').join('')+'<i class="'+(light ? 'light' : 'rest')+'" style="flex:'+rest+' 1 0"></i></div>'
export const count = (n,word) => n.toLocaleString('en-US')+' '+word+(n === 1 ? '' : 's')
export const title = (x,y) => spread('<h2>'+x+'</h2>',small(y),'title')
export const dur = ms => {
  if (ms < 1000) return ms > 0 ? '<1 sec' : '0 sec'
  const sec = Math.round(ms/1000)
  if (sec < 60) return sec+' sec'
  const min = Math.round(ms/6e4)
  return min < 60 ? min+' min' : Math.floor(min/60).toLocaleString('en-US')+' h '+min%60+' min'
}
export function tokenCosts(sum) {
  if (!sum.dollars) return ''
  const [reads,writes,input,output] = sum.parts
  const cell = (label,value) => '<div>'+small(label)+'<b>'+money(value)+' · '+share(value,sum.dollars)+'</b>'+meter(value/sum.dollars)+'</div>'
  return '<div class="tokenCosts">'+cell('Cache reads '+money(reads)+' + writes '+money(writes),reads+writes)+cell('New input',input)+cell('Output',output)+'</div>'
}

const at = (t,options) => new Date(t).toLocaleString('en-GB',options)
export const clock = t => at(t,{ hour: '2-digit', minute: '2-digit' })
export const date = t => at(t,{ day: 'numeric', month: 'short' })
export const when = t => date(t)+', '+clock(t)
export const midnight = (t,days = 0) => { const d = new Date(t); return +new Date(d.getFullYear(),d.getMonth(),d.getDate()+days) }
export const monday = t => midnight(t,-((new Date(t).getDay()+6)%7))
export const dayName = t => { const d = new Date(t); return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n => String(n).padStart(2,'0')).join('-') }

// `items` holds the prompts of the chosen tool. Claude Code and Codex have separate limits.
export let now, items, state, byKey
let every, quotaCommand, limits = {}
const TOOLS = { claude: 'Claude Code', codex: 'Codex' }
const LIMITS = { 'limit-5h': ['five','5-hour'], 'limit-week': ['week','weekly'] }
const used = () => Object.keys(TOOLS).filter(t => every.some(i => i.provider === TOOLS[t]))
const tool = () => TOOLS[state.get('tool')] ? state.get('tool') : used().length === 1 ? used()[0] : undefined
export const link = changes => {
  const next = new URLSearchParams(state)
  for (const [k,v] of Object.entries(changes)) v === undefined ? next.delete(k) : next.set(k,v)
  return esc('?'+next)
}
// The address of the same page without what is open on it.
export const closed = { trace: undefined, pane: undefined, call: undefined, open: undefined, slice: undefined, from: undefined, only: undefined, more: undefined }

const NAMED = [['24h','Last 24 hours'],['today','Today'],['yesterday','Yesterday'],['7d','Last 7 days'],['30d','Last 30 days'],['week','This week'],['month','This month']]
export function period(name = state.get('period') ?? '24h',of = tool()) {
  const reset = LIMITS[name] && limits[TOOLS[of]]?.[LIMITS[name][0]]
  if (reset) return { name, from: reset, to: now, label: 'Since '+LIMITS[name][1]+' reset · '+when(reset) }
  const d = new Date(now), today = midnight(now)
  const known = { '24h': [now-864e5,now], today: [today,now], yesterday: [midnight(now,-1),today], '7d': [midnight(now,-6),now], '30d': [midnight(now,-29),now],
    week: [monday(now),now], month: [+new Date(d.getFullYear(),d.getMonth(),1),now] }[name]
  if (known) return { name, from: known[0], to: known[1], label: NAMED.find(n => n[0] === name)[1] }
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(name)) {
    const [year,month] = name.split('-').map(Number)
    const from = +new Date(year,month-1,1)
    return { name, from, to: Math.min(now,+new Date(year,month,1)), label: at(from,{ month: 'long', year: 'numeric' }) }
  }
  const days = name.match(/^(\d{4})-(\d\d)-(\d\d)(?:\.\.(\d{4})-(\d\d)-(\d\d))?$/)
  if (days) {
    const [,y,m,day,y2 = y,m2 = m,day2 = day] = days, from = +new Date(y,m-1,day), to = +new Date(y2,m2-1,+day2+1)
    if (from < to) return { name, from, to: Math.min(to,Math.max(now,from)), label: date(from)+(midnight(to,-1) > from ? ' – '+date(midnight(to,-1)) : '') }
  }
  const times = name.match(/^(\d+)-(\d+)$/)
  if (times && +times[1] < +times[2]) {
    const from = +times[1], to = +times[2], same = midnight(from) === midnight(to-1)
    return { name, from, to, label: same ? date(from)+' · '+clock(from)+' – '+clock(to) : when(from)+' – '+when(to) }
  }
  return period('24h')
}

const VIEWS = ['biggest','trend','compare','repeated']
// Each tool with its own amount, and the time since each of its limits last reset.
function toolRow() {
  const time = state.get('tab') === 'time', name = period().name, providers = used(), both = providers.length > 1
  const amount = of => { const t = total(cut(of ? every.filter(i => i.provider === TOOLS[of]) : every,period(name,of))); return time ? dur(t.combined) : costAmount(t)+(t.unpriced && t.calls > t.unpriced ? ' · partial' : '') }
  const tools = !both ? (providers.length ? '<b>'+TOOLS[providers[0]]+'</b>' : '') : '<div class="switch">'+[undefined,...providers].map(of => {
    const fallback = LIMITS[name] && !limits[TOOLS[of]]?.[LIMITS[name][0]]
    // Tool totals cover all work and would conflict with the filtered figure.
    const filtered = state.has('conversation') || state.has('project') || state.has('in')
    const label = fallback ? ' · 24h' : filtered ? '' : '<span class="sum">'+amount(of)+'</span>'
    return `<a class="${of === tool() ? 'on' : ''}" href="${link({ tool: of, ...of !== tool() && { conversation: undefined, in: undefined }, ...fallback && { period: '24h', unit: undefined } })}">${of ? TOOLS[of] : 'Both'}${label}</a>`
  }).join('')+'</div>'
  const resets = providers.filter(of => !tool() || of === tool()).flatMap(of => Object.entries(LIMITS).filter(([,[key]]) => limits[TOOLS[of]]?.[key]).map(([period,[,label]]) =>
    `<a class="${of === tool() && period === name ? 'on' : ''}" href="${link({ tool: both ? of : undefined, period, unit: undefined, ...of !== tool() && { conversation: undefined, in: undefined } })}">${tool() ? label[0].toUpperCase()+label.slice(1) : (of === 'claude' ? 'Claude ' : 'Codex ')+label}</a>`))
  const claude = limits['Claude Code']
  const setup = providers.includes('claude') && (!claude?.five || !claude?.week) && quotaCommand
    ? `<details class="setup"><summary>Show Claude resets</summary>
      <p>Run <code>/usage</code> in Claude Code, then click <b>Refresh</b> here. TokenCostLens reads the reset times saved in the local log. No restart or new prompt needed.</p>
      <details><summary>Optional automatic updates via the status line</summary>
      <p>If you already have a status line, keep it and pass a copy of its JSON input to <code>${esc(quotaCommand)}</code>.</p>
      <p>Without a status line, add this property inside the braces of <code>~/.claude/settings.json</code> (or your configured settings file).</p>
      <pre>${esc('"statusLine": '+JSON.stringify({ type: 'command', command: quotaCommand },null,2))}</pre>
      <p>Restart Claude Code, send a prompt and reload here. Each reset appears when Claude reports it.</p></details></details>` : ''
  return tools || resets.length || setup ? '<div class="toolRow">'+tools+(resets.length ? '<div class="flex">'+small('Since last reset')+'<div class="switch">'+resets.join('')+'</div></div>' : '')+setup+'</div>' : ''
}

// Step by calendar units even when today is only a few minutes old.
function adjacent(p,by) {
  if (by > 0 && p.to >= now) return
  const { name } = p
  if (name === 'month' || /^\d{4}-\d\d$/.test(name)) {
    const d = new Date(p.from), start = +new Date(d.getFullYear(),d.getMonth()+by,1)
    return start === period('month').from ? 'month' : dayName(start).slice(0,7)
  }
  if (name === '24h' || LIMITS[name] || /^\d+-\d+$/.test(name)) {
    const offset = by*(p.to-p.from)
    return (p.from+offset)+'-'+Math.min(now,p.to+offset)
  }
  const days = { today: 1, week: 7, '7d': 7, '30d': 30 }[name] ?? Math.max(1,Math.round((midnight(p.to-1,1)-p.from)/864e5))
  const start = midnight(p.from,by*days), end = midnight(start,days-1)
  if (days === 1) return start === midnight(now) ? 'today' : start === midnight(now,-1) ? 'yesterday' : dayName(start)
  if (days === 7 && start === monday(now)) return 'week'
  return dayName(start)+'..'+dayName(Math.min(now,end))
}

function shell(body) {
  const time = state.get('tab') === 'time', view = state.get('view') ?? 'biggest', p = period()
  const nav = (tab,name) => `<a class="${(tab === 'time') === time ? 'on' : ''}" href="${link({ ...closed, tab, by: undefined, in: undefined })}">${name}</a>`
  const views = [time ? 'Longest runs' : 'Biggest costs','Trend','Compare','Repeated']
    .map((name,i) => `<a class="${VIEWS[i] === view ? 'on' : ''}" href="${link({ ...closed, view: VIEWS[i], unit: undefined, all: undefined, by: undefined, in: undefined })}">${name}</a>`).join('')
  const step = (by,sign) => {
    const next = adjacent(p,by)
    return next ? `<a href="${link({ period: next, unit: undefined })}">${sign}</a>` : `<a class="none">${sign}</a>`
  }
  return `<header><img src="/logo.svg" alt=""><strong>TokenCostLens</strong><nav>${nav('costs','Costs')}${nav('time','Time')}</nav><aside><a href="/how-it-works">How it works</a><a href="/research">Research</a><a href="/about">About</a></aside></header>
  <div class="body"><div class="tools"><div class="switch">${views}</div>
    <div class="refresh"><small role="status">Updated ${date(now)}, ${at(now,{ timeStyle: 'medium' })}</small><button type="button" class="btn">Refresh</button></div>
    <div class="date">${step(-1,'‹')}<a href="${link({ pick: 1, a: undefined })}">${esc(p.label)}　⌄</a>${step(1,'›')}</div></div>${toolRow()}${filterChips()}${body}</div>`
}

export function modal(heading,sub,content,close) {
  return `<div class="backdrop"><div class="modal">${spread(heading+small(sub),`<a class="close" aria-label="Close" href="${close}">×</a>`)}${rule}${content}</div></div>`
}

function picker() {
  // Keep the draft in the picker until Apply. Closing leaves period and unit intact.
  const draft = state.get('a') ?? undefined, first = draft?.includes('..') ? undefined : draft
  const p = period(draft), last = midnight(p.to-1)
  const days = new Map()
  for (const item of items) for (const call of item.calls) if (call.parts) days.set(midnight(call.time),(days.get(midnight(call.time)) ?? 0)+call.dollars)
  const most = Math.max(...days.values(),0)
  const shown = new Date(period().to-1)
  const month = back => {
    const start = new Date(shown.getFullYear(),shown.getMonth()-back,1), n = new Date(start.getFullYear(),start.getMonth()+1,0).getDate()
    const cells = Array.from({ length: n },(_,i) => {
      const t = +new Date(start.getFullYear(),start.getMonth(),i+1), v = days.get(t), name = dayName(t)
      const level = v === undefined ? 0 : Math.min(.94,.05+.85*Math.sqrt(v/(most || 1)))
      const picked = first ? name === first : t >= midnight(p.from) && t <= last
      const inside = (i+1)+small(v === undefined ? '' : v < 1 ? Math.round(v*100)+'¢' : '$'+Math.round(v).toLocaleString('en-US'))
      const cls = 'day '+(t > now ? 'off' : level > .52 ? 'dark' : '')+(picked ? ' in' : '')
      if (t > now) return `<div class="${cls}">${inside}</div>`
      const selection = first ? [first,name].sort().join('..') : name
      return `<a class="${cls}" style="background-color:rgba(0,0,0,${level})" href="${link({ a: selection })}">${inside}</a>`
    }).join('')
    return '<div><h3>'+at(+start,{ month: 'long', year: 'numeric' })+'</h3><div class="grid">'+['Mo','Tu','We','Th','Fr','Sa','Su'].map(small).join('')+'<div></div>'.repeat((start.getDay()+6)%7)+cells+'</div></div>'
  }
  const choices = NAMED.map(([name,label]) => `<a class="${p.name === name ? 'on' : ''}" href="${link({ period: name, pick: undefined, a: undefined, unit: undefined })}">${label}</a>`).join('')+
    `<a class="${NAMED.some(n => n[0] === p.name) ? '' : 'on'}">Custom range</a>`
  const sum = total(cut(items,p))
  return modal('<h1>Choose a period</h1>','Darker days indicate more usage at API list prices. Select a day or the two ends of a range.',
    '<div class="switch">'+choices+'</div><div class="duo">'+month(1)+month(0)+'</div>'+rule+
    spread('<h3>'+(draft ? p.label+(first ? ' · select another day for a range' : '') : when(p.from)+'　→　'+when(p.to))+'</h3>'+small('Local time'),
      `<div class="flex"><h2>${costAmount(sum)}</h2><a class="btn primary" href="${link({ pick: undefined, a: undefined, ...draft && { period: draft, unit: undefined } })}">${first ? 'Apply day' : 'Apply range'}　→</a></div>`),
    link({ pick: undefined, a: undefined }))
}

// Start with the most recently active tool that has a current reset window.
function initialWindow() {
  const providers = used()
  const latest = new Map()
  for (const item of every) for (const call of item.calls) {
    latest.set(item.provider,Math.max(latest.get(item.provider) ?? 0,call.time))
  }
  providers.sort((a,b) => (latest.get(TOOLS[b]) ?? 0)-(latest.get(TOOLS[a]) ?? 0))
  for (const [period,[key]] of Object.entries(LIMITS)) {
    const of = providers.find(t => limits[TOOLS[t]]?.[key])
    if (of) return { tool: of, period }
  }
  if (providers.length) return { tool: providers[0], period: '24h' }
}

function draw() {
  document.querySelector('.log')?.remove()
  const previous = state
  state = new URLSearchParams(location.search)
  if (!state.size) {
    const initial = initialWindow()
    if (initial) {
      state = new URLSearchParams(initial)
      history.replaceState(null,'','?'+state)
    }
  }
  // Older links stored the selection in the grouping controls.
  const group = state.get('by')
  if (['conversation','project'].includes(group) && state.get('in')) {
    state.set(group,state.get('in'))
    state.delete('by')
    state.delete('in')
  }
  const main = document.querySelector('main'), view = state.get('view') ?? 'biggest'
  document.body.className = state.get('tab') === 'time' ? 'time' : ''
  const item = byKey.get(state.get('trace'))
  items = item || !tool() ? every : every.filter(i => i.provider === TOOLS[tool()])
  if (!item && state.has('project')) items = items.filter(i => (i.project ?? 'Unknown') === state.get('project'))
  if (!item && state.has('conversation')) items = items.filter(i => i.session === state.get('conversation'))
  const opened = state.has('open') && { compare: comparePair, repeated: repeatedOpen }[view]
  if (LIMITS[state.get('period')] && period().name === '24h') state.delete('period')
  main.innerHTML = state.has('pick') ? picker() : !every.length ? shell('<p class="empty">No usage records found. <a href="/about">Check log folders and scan results →</a></p>') : item ? trace(item) : opened && opened() ||
    shell(view === 'trend' ? trend() : view === 'compare' ? compare() : view === 'repeated' ? repeated(period()) : biggest())
  // Follow a call link, but keep the reader's place when expanding a group.
  if (item && state.get('pane') === 'calls' && state.has('call') &&
      ['trace','pane','call'].some(key => previous?.get(key) !== state.get(key))) {
    const call = main.querySelector('.selected .step')
    call?.focus({ preventScroll: true })
    call?.scrollIntoView({ block: 'center' })
  }
  main.dataset.ready = 1
}

// One recorded line, its file and its line number.
async function showLog(button) {
  document.querySelector('.log')?.remove()
  const { file, line, output } = button.dataset, query = new URLSearchParams({ file, line, ...output && { output } })
  const box = document.createElement('dialog')
  box.className = 'log'
  box.setAttribute('aria-labelledby','log-title')
  box.innerHTML = spread('<h3 id="log-title">'+(output ? 'Command output' : 'Log entry')+'</h3>'+small('Reading log…'),'<button class="close" aria-label="Close">×</button>')
  box.querySelector('button').onclick = () => box.close()
  box.onclose = () => box.remove()
  document.body.append(box)
  box.showModal()

  const source = box.querySelector('small')
  try {
    const answer = await fetch('/log-entry.json?'+query)
    const found = answer.ok ? await answer.json() : undefined
    if (!box.open || !box.isConnected) return
    source.textContent = file+' · line '+(found?.line ?? line)+(found?.cut ? ' · shortened' : '')
    let text = found?.text ?? 'This line is not in the log any more.'
    try { text = JSON.stringify(JSON.parse(text),null,2) } catch {}
    const pre = document.createElement('pre')
    pre.textContent = text
    box.append(pre)
  } catch {
    source.textContent = 'Could not read the log. Close and try again.'
  }
}

function unpack({ strings, items }) {
  const s = i => i < 0 ? undefined : strings[i], spans = list => list.map(([from,to]) => ({ from, to }))
  return items.map(([key,provider,session,project,typed,prompt,start,model,calls,runs,estimate]) => ({ key, provider: s(provider), session: s(session), project: s(project), kind: typed ? 'prompt' : 'outside', prompt: s(prompt) ?? '', start, model: s(model),
    calls: calls.map(([time,model,effort,parts,file,line,tools]) => ({ time, model: s(model), effort: s(effort), parts: parts || undefined, dollars: parts ? parts.reduce((a,b) => a+b,0) : undefined, file: s(file), line,
      tools: tools.map(([id,name,argument,start,end,line,argId]) => ({ id, argId, name: s(name), argument: s(argument), start, end: end || undefined, line })) })),
    runs: spans(runs), estimate: spans(estimate) }))
}

async function readUsage(fresh = false) {
  const response = await fetch(fresh ? '/usage.json?fresh' : '/usage.json')
  if (!response.ok) throw Error('Could not load usage')
  const data = await response.json()
  now = data.now
  limits = data.limits ?? {}
  quotaCommand = data.quotaCommand
  items = every = unpack(data)
  byKey = new Map(every.map(i => [i.key,i]))
  draw()
}

async function load() {
  await readUsage()
  addEventListener('popstate',draw)
  addEventListener('change',event => {
    const key = event.target.dataset?.state
    if (!key) return
    const next = new URLSearchParams(state)
    next.set(key,event.target.value)
    history.pushState(null,'','?'+next)
    draw()
  })
  addEventListener('click',event => {
    const refresh = event.target.closest('.refresh button')
    if (refresh) {
      refresh.disabled = true
      refresh.textContent = 'Refreshing…'
      return readUsage(true).catch(() => {
        refresh.textContent = 'Retry refresh'
        refresh.disabled = false
      })
    }
    const log = event.target.closest('[data-line]')
    if (log) return showLog(log)
    const a = event.target.closest('a'), href = a?.getAttribute('href')
    if (!href?.startsWith('?') || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    const before = state.get('trace') ?? state.get('pick')
    // Keep the originating row through tab changes and calls within a trace.
    const origin = state.has('trace') ? history.state?.origin :
      a.matches('[data-open="prompt"]') ? { href, y: scrollY } : undefined
    history.pushState(new URLSearchParams(href).has('trace') ? { origin } : null,'',href)
    draw()
    if (origin && !state.has('trace')) {
      const row = [...document.querySelectorAll('a[data-open="prompt"]')].find(el => el.getAttribute('href') === origin.href)
      if (row) {
        row.focus({ preventScroll: true })
        scrollTo(0,origin.y)
        return
      }
    }
    if (before !== (state.get('trace') ?? state.get('pick')) && !(state.get('pane') === 'calls' && state.has('call'))) scrollTo(0,0)
  })
  addEventListener('keydown',e => {
    if (e.key === 'Escape' && !document.querySelector('.log[open]')) document.querySelector('main .close')?.click()
  })
}
load().catch(error => { document.querySelector('main').textContent = 'The logs could not be read: '+error.message })
