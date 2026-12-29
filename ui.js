const $ = (id) => document.getElementById(id),
  money = (n) => n.toLocaleString("ru-RU") + " ₸"
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
const badge = (s, short = false) =>
  `<span class="pill ${s >= 70 ? "high" : s >= 40 ? "med" : "low"}">${s}${short ? "" : " · " + level(s)}</span>`
const link = (id) => `<button onclick="account('${id}')">${id}</button>`
let data,
  episodes,
  marked,
  choice,
  index,
  depth,
  center,
  step,
  timer,
  visible,
  zoom
function save(name, text, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function load(raw, name) {
  try {
    const next = analyze(parseCSV(raw))
    data = next
    extraState = {}
    episodes = data.cases.filter((c) => c.score >= 70)
    marked = new Set()
    $("src").textContent = name + " · локальный анализ"
    $("err").textContent = ""
    choice = episodes[0] || data.cases[0]
    page(episodes.length ? 0 : 1)
  } catch (e) {
    $("err").textContent = e.message
  }
}
$("demoBtn").onclick = () => load(demo, "transactions.csv")
$("download").onclick = () => save("results.csv", results(data.rows))
$("file").onchange = async (e) => {
  let f = e.target.files[0]
  if (f) load(await f.text(), f.name)
  e.target.value = ""
}
function page(i) {
  clearInterval(timer)
  timer = null
  index = i
  $("tabs").innerHTML =
    [
      "Эпизоды · " + episodes.length,
      "Операции",
      "Счета",
      "Группы",
      "Кошельки",
      "Качество",
    ]
      .map(
        (x, j) =>
          `<button class="${i === j ? "active" : ""}" onclick="page(${j})">${x}</button>`,
      )
      .join("") +
    `<small class="push">${data.rows.length} операций &nbsp; / &nbsp; ${data.accounts.size} счетов &nbsp; / &nbsp; <b>${money(sum(data.rows))}</b></small>`
  if (i >= 3) return extraPage(i)
  if (i === 0) {
    $("body").innerHTML =
      `<div class="layout"><aside><div class="pad"><div class="line"><h2>На проверку</h2><span class="push">${badge(data.rows.filter((r) => r.score >= 70).length, true)} оп.</span></div><select id="filter" onchange="queue(true)"><option>Все эпизоды</option><option>Отмеченные</option>${[...new Set(episodes.map((c) => c.title))].map((t) => "<option>" + t + "</option>").join("")}</select></div><div id="queue"></div></aside><article id="panel"></article></div>`
    queue()
    openCase(choice)
  } else {
    $("body").innerHTML =
      `<section><div class="line pad"><h2>${i === 1 ? "Реестр операций" : "Счета и основания оценки"}</h2><small id="count"></small><input id="finder" class="push" placeholder="ID операции или счёта" oninput="registry()"><select id="risk" onchange="registry()"><option>Все уровни</option><option>Высокий</option><option>Средний</option><option>Низкий</option></select></div><div id="list"></div></section>`
    registry()
  }
}
function queue(reset = false) {
  const f = $("filter")
  const list = episodes.filter(
    (c) =>
      !f.selectedIndex ||
      (f.selectedIndex === 1 ? marked.has(c) : c.title === f.value),
  )
  if (reset && list.length) choice = list[0]
  $("queue").innerHTML =
    list
      .map(
        (c) =>
          `<button class="card ${c === choice ? "chosen" : ""}" onclick="openCase(episodes[${episodes.indexOf(c)}])"><div class="line">${badge(c.score, true)} <b>${c.title}</b></div><small>${c.rows[0].date.slice(8, 10)}.${c.rows[0].date.slice(5, 7)} · ${c.rows[0].id} · ${c.rows.length} оп. ${marked.has(c) ? " ✓" : ""}</small></button>`,
      )
      .join("") || '<p class="pad">Эпизодов нет</p>'
  if (reset) {
    if (list.length) openCase(choice)
    else {
      $("panel").innerHTML = '<p class="pad">Нет эпизодов по этому фильтру.</p>'
      clearInterval(timer)
    }
  }
}
function openCase(c, id) {
  choice = c
  center = id || c.rows[0].b
  depth = 0
  if (index !== 0) {
    page(0)
    return
  }
  queue()
  draw()
}
function account(id, d = 1) {
  if (index !== 0) {
    choice = data.cases.find((c) =>
      c.rows.some((r) => r.a === id || r.b === id),
    )
    page(0)
  }
  center = id
  depth = d
  draw()
}
function draw() {
  clearInterval(timer)
  timer = null
  zoom = 1
  const a = data.accounts.get(center),
    c = depth ? a : choice
  visible = c.rows
  if (depth === 2) {
    const nearby = new Set(a.rows.flatMap((r) => [r.a, r.b]))
    visible = data.rows
      .filter((r) => nearby.has(r.a) || nearby.has(r.b))
      .sort((x, y) => x.time - y.time)
  }
  step = visible.length
  $("panel").innerHTML =
    `<div class="pad"><div class="line"><h1>${depth ? center : c.title}</h1>${badge(c.score)}<button class="push" id="flag">${marked.has(choice) ? "✓ Отмечено" : "＋ На проверку"}</button></div><p style="margin-top:8px">${esc(c.detail)}</p></div>
 <div id="study"></div><div class="dark"><div class="line">${["Маршрут", "1 шаг", "2 шага"].map((t, i) => `<button onclick="account('${center}',${i})" class="${depth === i ? "active" : ""}">${t}</button>`).join("")}<small>${center}</small><button class="push" onclick="scaleNet(1.4)">＋</button><button onclick="scaleNet(1/1.4)">−</button><button id="svg">↓ SVG</button></div>
 <div class="net" id="net"></div>
 <div class="line"><button id="play" onclick="play()">▶ По шагам</button><input id="slider" aria-label="Этап маршрута" type="range" min="1" max="${step}" value="${step}" oninput="pauseRoute();tick(+this.value)"><small id="stage"></small></div></div>
 <div class="line pad"><b>Хронология</b><small>● низкий 0–39 &nbsp; <span style="color:#976309">● средний 40–69</span> &nbsp; <span style="color:#cd4314">● высокий 70–100</span></small><button class="push" id="report">↓ Отчёт CSV</button></div><div id="events">${table(visible, false, true)}</div>`
  $("flag").hidden = depth > 0 || choice.score < 70
  $("flag").onclick = () => {
    marked.has(choice) ? marked.delete(choice) : marked.add(choice)
    if ($("filter").selectedIndex === 1 && !marked.has(choice))
      return queue(true)
    queue()
    $("flag").textContent = marked.has(choice) ? "✓ Отмечено" : "＋ На проверку"
  }
  $("svg").onclick = () =>
    save(
      "TRACE-" + center + ".svg",
      $("net").innerHTML.replace(/ onclick="[^"]*"/g, ""),
      "image/svg+xml",
    )
  $("report").onclick = () =>
    save(
      "TRACE-" + center + ".csv",
      "\ufefffocus,account_score,transaction_id,timestamp,sender,receiver,amount,risk_score,reason\n" +
        visible
          .map((r) =>
            [
              center,
              a.score,
              r.id,
              r.date,
              r.a,
              r.b,
              r.amount,
              r.score,
              '"' + (r.title + " · " + r.detail).replaceAll('"', '""') + '"',
            ].join(","),
          )
          .join("\n"),
    )
  tick(step)
  if (!depth) study(c)
}
function pauseRoute() {
  clearInterval(timer)
  timer = null
  $("play").textContent = "▶ По шагам"
}
function play() {
  if (timer) {
    pauseRoute()
    return
  }
  if (step === visible.length) tick(1)
  $("play").textContent = "Ⅱ Пауза"
  timer = setInterval(() => {
    tick(Math.min(step + 1, visible.length))
    if (step >= visible.length) pauseRoute()
  }, 1100)
}
function scaleNet(f) {
  zoom = Math.min(15, Math.max(1, zoom * f))
  $("net").firstChild.style.width = zoom * 100 + "%"
}
function tick(n) {
  step = n
  $("slider").value = n
  const r = visible[n - 1]
  $("stage").textContent =
    n +
    " / " +
    visible.length +
    " · " +
    r.id +
    " · " +
    r.date.slice(11) +
    " · " +
    money(r.amount)
  $("net").innerHTML = network(visible, n)
  document
    .querySelectorAll("#events tbody tr")
    .forEach((tr, i) => tr.classList.toggle("focus", i === n - 1))
}
function table(rows, acc, short = false) {
  const cols = acc
    ? ["Счёт", "Операций", "Риск", "Основание"]
    : [
        "Операция",
        "Отправитель",
        "Получатель",
        "Сумма",
        "Риск",
        ...(short ? [] : ["Причина", "Канал", "Город", "Возраст, дн."]),
      ]
  return `<div class="scroll"><table><thead><tr>${cols.map((h) => "<th>" + h + "</th>").join("")}</tr></thead><tbody>${rows.map((r, i) => (acc ? `<tr><td>${link(r.id)}</td><td>${r.rows.length}</td><td>${badge(r.score)}</td><td>${r.title}<small>${esc(r.detail)}</small></td></tr>` : `<tr><td><button onclick="${short ? "pauseRoute();tick(" + (i + 1) + ")" : "jump('" + r.id + "')"}">${r.id}</button><small>${r.date}</small></td><td>${link(r.a)}</td><td>${link(r.b)}</td><td>${money(r.amount)}</td><td>${badge(r.score)}</td>${short ? "" : `<td>${r.title}<small>${esc(r.detail)}</small></td><td>${r.channel}</td><td>${esc(r.city)}</td><td>${r.age}</td>`}</tr>`)).join("")}</tbody></table></div>`
}
function jump(id) {
  const c = data.cases.find((x) => x.rows.some((r) => r.id === id))
  openCase(c)
  tick(c.rows.findIndex((r) => r.id === id) + 1)
}
function registry() {
  const q = $("finder").value.toLowerCase()
  const rows = (index === 1 ? data.rows.slice() : [...data.accounts.values()])
    .filter(
      (r) =>
        (!$("risk").selectedIndex || level(r.score) === $("risk").value) &&
        [r.id, r.a, r.b].some((x) => x && x.toLowerCase().includes(q)),
    )
    .sort((a, b) => b.score - a.score)
  $("count").textContent = rows.length
  $("list").innerHTML = table(rows, index === 2)
}
function network(rows, n) {
  const ids = [...new Set(rows.flatMap((r) => [r.a, r.b]))],
    pos = new Map()
  let w = 960,
    h = 318
  const branch = !depth && choice.title.match(/доля|Разделение/),
    chain = !depth && choice.title.includes("цепочка")
  if (branch) {
    const split = rows[0].b,
      parts = rows.filter((r) => r.a === split)
    h = Math.max(h, parts.length * 96)
    pos.set(rows[0].a, [83, h / 2])
    pos.set(split, [336, h / 2])
    pos.set(rows.at(-1).b, [878, h / 2])
    parts.forEach((r, i) => pos.set(r.b, [602, (h * (i + 0.5)) / parts.length]))
  } else if (chain || ids.length <= 2) {
    w = Math.max(w, ids.length * 195)
    ids.forEach((id, i) => pos.set(id, [(w * (i + 0.5)) / ids.length, h / 2]))
  } else if (!depth && choice.title.includes("Замкнутый")) {
    ids.forEach((id, i) =>
      pos.set(id, [
        480 + 310 * Math.sin((2 * Math.PI * i) / ids.length),
        159 - 112 * Math.cos((2 * Math.PI * i) / ids.length),
      ]),
    )
  } else {
    const first = new Set(
      data.accounts.get(center).rows.flatMap((r) => [r.a, r.b]),
    )
    const inner = ids.filter((id) => id !== center && first.has(id)),
      outer = ids.filter((id) => !first.has(id))
    const radius = Math.max(134, inner.length * 23),
      extent = outer.length ? Math.max(radius + 175, outer.length * 23) : radius
    h = extent * 2 + 110
    w = Math.max(w, h * 1.8)
    pos.set(center, [w / 2, h / 2])
    ;[inner, outer].forEach((group, j) =>
      group.forEach((id, i) => {
        const t = (2 * Math.PI * i) / group.length,
          rad = j ? extent : radius
        pos.set(id, [
          w / 2 + 1.65 * rad * Math.cos(t),
          h / 2 + rad * Math.sin(t),
        ])
      }),
    )
  }
  for (const id of ids) if (!pos.has(id)) pos.set(id, [w / 2, h / 2])
  const edges = rows
    .map((r, i) => {
      const [x, y] = pos.get(r.a),
        [u, v] = pos.get(r.b),
        dx = u - x,
        dy = v - y
      const color = i >= n ? "#454c48" : i === n - 1 ? "#ff8050" : "#bed5c6"
      const t = Math.min(
        0.42,
        1 / Math.max(Math.abs(dx) / 61, Math.abs(dy) / 26),
      )
      const bend =
        ids.length === 2 && rows.length > 1
          ? 430 * (i / (rows.length - 1) - 0.5)
          : 0
      const path =
        r.a === r.b
          ? `M${x - 40} ${y - 20}c-50 -95 130 -95 80 -8`
          : `M${x + dx * t} ${y + dy * t}Q${(x + u) / 2} ${(y + v) / 2 + bend} ${u - dx * t} ${v - dy * t}`
      return `<path d="${path}" stroke="${color}" fill="none" stroke-width="2" marker-end="url(#arrow${i >= n ? 0 : i === n - 1 ? 2 : 1})"><title>${r.id} · ${money(r.amount)}</title></path>${!depth && ids.length <= 7 && (rows.length <= ids.length + 1 || ids.length === 2) && i < n ? `<text x="${(x + u) / 2}" y="${(y + v) / 2 + bend / 2 - 11}" fill="${color}" stroke="#1c201f" stroke-width="6" paint-order="stroke">${money(r.amount)}</text>` : ""}`
    })
    .join("")
  const active = new Set(rows.slice(0, n).flatMap((r) => [r.a, r.b]))
  const nodes = ids
    .map((id) => {
      const [x, y] = pos.get(id),
        s = data.accounts.get(id).score,
        color = s >= 70 ? "#ff885c" : s >= 40 ? "#f5cf70" : "#91dec1"
      return `<g role="button" onclick="account('${id}')" opacity="${active.has(id) ? 1 : 0.36}" transform="translate(${x} ${y})"><title>${level(s)} · ${id}</title><rect x="-52" y="-20" width="104" height="40" rx="11" fill="#303633" stroke="${id === center ? "white" : color}"/><text x="-13" y="5" fill="white">${id}</text><circle cx="33" r="14" fill="${color}"/><text x="33" y="5" font-size="13" font-weight="bold" fill="#212421">${s}</text></g>`
    })
    .join("")
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" style="width:${100 * zoom}%;background:#1c201f" font-family="Arial" font-size="14" text-anchor="middle"><defs>${["#454c48", "#bed5c6", "#ff8050"].map((c, i) => `<marker id="arrow${i}" markerWidth="6" markerHeight="6" refX="2" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="${c}"/></marker>`).join("")}</defs>${edges}${nodes}</svg>`
}
$("demoBtn").click()
