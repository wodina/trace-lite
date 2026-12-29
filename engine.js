const columns =
  "transaction_id,timestamp,sender_account,receiver_account,amount,channel,city,sender_account_age_days".split(
    ",",
  )
const sum = (rows) => rows.reduce((v, r) => v + r.amount, 0)
const level = (n) => (n >= 70 ? "Высокий" : n >= 40 ? "Средний" : "Низкий")
function parseCSV(raw) {
  const lines = raw.trim().split(/\r?\n/),
    header = lines
      .shift()
      .replaceAll('"', "")
      .split(",")
      .map((x) => x.trim())
  const missing = columns.filter((c) => !header.includes(c))
  if (missing.length || new Set(header).size !== header.length)
    throw Error(
      "Проверьте заголовки CSV. Пропущены или повторяются поля " +
        missing.join(", "),
    )
  const ids = new Set()
  if (!lines.length) throw Error("Нет операций")
  return lines.map((line, i) => {
    const cells = line
      .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
      .map((x) => x.trim().replace(/^"|"$/g, "").replaceAll('""', '"'))
    const [id, date, a, b, value, channel, city, age] = columns.map(
      (c) => cells[header.indexOf(c)],
    )
    const time = Date.parse(date?.replace(" ", "T") + "Z")
    if (
      cells.length !== header.length ||
      !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 19).replace("T", " ") !== date ||
      ![id, a, b].every((x) => /^[A-Za-z0-9_][\w.-]*$/.test(x)) ||
      ids.has(id) ||
      !city ||
      !["mobile", "web", "atm", "card"].includes(channel) ||
      !/^\d+(\.\d{1,2})?$/.test(value) ||
      !(+value > 0) ||
      +value > Number.MAX_SAFE_INTEGER ||
      !/^\d+$/.test(age)
    )
      throw Error(
        "Строка " +
          (i + 2) +
          " — проверьте ID, дату, счета, сумму, канал, город и возраст. ID должны быть уникальными.",
      )
    ids.add(id)
    return {
      id,
      date,
      time,
      a,
      b,
      amount: +value,
      channel,
      city,
      age: +age,
      signals: [],
    }
  })
}
// Temporal ledger. Capacity of a carry edge is the balance after that event.
// One run maximises the amount reaching chosen transfers, the other maximises
// the amount that can avoid them. All capacities are integer tiyn.
const cents = (r) => Math.round(r.amount * 100)
const fmtK = (x) =>
  x.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " ₸"
function maxFlow(edges, source, sink) {
  const graph = new Map()
  function bucket(v) {
    if (!graph.has(v)) graph.set(v, [])
    return graph.get(v)
  }
  for (const [u, v, cap] of edges) {
    const f = { v, cap },
      b = { v: u, cap: 0 }
    f.back = b
    b.back = f
    bucket(u).push(f)
    bucket(v).push(b)
  }
  let total = 0
  while (true) {
    const queue = [source],
      seen = new Map([[source, null]])
    for (let i = 0; i < queue.length && !seen.has(sink); i++) {
      for (const e of bucket(queue[i]))
        if (e.cap > 0 && !seen.has(e.v)) {
          seen.set(e.v, e)
          queue.push(e.v)
        }
    }
    if (!seen.has(sink)) return total
    let add = Infinity
    for (let e = seen.get(sink); e; e = seen.get(e.back.v))
      add = Math.min(add, e.cap)
    for (let e = seen.get(sink); e; e = seen.get(e.back.v)) {
      e.cap -= add
      e.back.cap += add
    }
    total += add
  }
}
function bounds(ordered, seed, targets, reserve = 0) {
  const last = Math.max(...targets.map((r) => r.time))
  const window = ordered.filter((r) => r.time > seed.time && r.time <= last)
  const bal = new Map([[seed.b, cents(seed)]]),
    opening = new Map()
  const bump = (id, v) => bal.set(id, (bal.get(id) || 0) + v)
  for (const r of window) {
    bump(r.a, -cents(r))
    opening.set(r.a, Math.max(opening.get(r.a) || 0, -bal.get(r.a)))
    bump(r.b, cents(r))
  }
  bal.clear()
  const edges = [],
    node = new Map(),
    target = new Set(targets.map((r) => r.id))
  let k = 0
  function init(id) {
    if (!node.has(id)) {
      node.set(id, ++k)
      bal.set(id, (opening.get(id) || 0) + Math.round(100 * reserve))
    }
  }
  init(seed.b)
  bump(seed.b, cents(seed))
  edges.push(["origin", node.get(seed.b), cents(seed)])
  for (const r of window) {
    init(r.a)
    init(r.b)
    const before = node.get(r.a)
    bump(r.a, -cents(r))
    node.set(r.a, ++k)
    edges.push([before, k, bal.get(r.a)])
    const recv = node.get(r.b)
    node.set(r.b, ++k)
    edges.push(
      [recv, k, bal.get(r.b)],
      [before, target.has(r.id) ? "hit" : k, cents(r)],
    )
    bump(r.b, cents(r))
  }
  for (const [id, v] of node) edges.push([v, "other", bal.get(id)])
  return {
    min: (cents(seed) - maxFlow(edges, "origin", "other")) / 100,
    max: maxFlow(edges, "origin", "hit") / 100,
  }
}
const hour = 3600000
function analyze(rows) {
  const ordered = rows
    .slice()
    .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id))
  const accounts = new Map(),
    claims = []
  for (const r of ordered) {
    for (const id of new Set([r.a, r.b])) {
      if (!accounts.has(id))
        accounts.set(id, { id, rows: [], income: [], out: [] })
      accounts.get(id).rows.push(r)
    }
    accounts.get(r.a).out.push(r)
    accounts.get(r.b).income.push(r)
  }
  function propose(group, score, title, detail, track = null) {
    claims.push({
      rows: [...new Set(group)].sort((a, b) => a.time - b.time),
      score,
      title,
      detail,
      track,
    })
  }
  // Keep competing explanations. A transfer cannot belong to two accepted episodes.
  function route(seed, links, ends, title, bonus) {
    const range = bounds(ordered, seed, ends)
    const stress = bounds(ordered, seed, ends, 25000)
    const fraction = range.min / seed.amount,
      robust = stress.min / seed.amount
    const score = Math.min(
      100,
      Math.round(35 + 35 * fraction + 20 * robust + bonus),
    )
    propose(
      links,
      score,
      title,
      "Из " +
        fmtK(seed.amount) +
        " при минимальных остатках до цели доходит минимум " +
        fmtK(range.min) +
        " · при запасе 25 000 ₸ на счёт минимум " +
        fmtK(stress.min),
      { seed, ends },
    )
  }
  // Explore time-ordered continuations. Stop at a return to the source.
  const after = (r, span) =>
    accounts
      .get(r.b)
      .out.filter(
        (x) => x.time > r.time && x.time - r.time <= span && x.a !== x.b,
      )
  const follow = (r) =>
    after(r, 4 * hour).filter(
      (x) => x.amount >= 0.8 * r.amount && x.amount <= 1.05 * r.amount,
    )
  for (const seed of ordered.filter((x) => x.amount >= 100000 && x.a !== x.b)) {
    function visit(path) {
      const last = path.at(-1),
        loop = last.b === seed.a
      if (path.length >= 3) {
        route(
          seed,
          path,
          [last],
          loop ? "Замкнутый маршрут" : "Транзитная цепочка",
          loop ? 11 : Math.min(9, path.length + 2),
        )
      }
      if (loop || path.length >= 7) return
      for (const x of follow(last).slice(0, 4)) {
        if (path.some((y) => y.a === x.b) && x.b !== seed.a) continue
        if (x.b === seed.a && path.length === 1) continue
        visit([...path, x])
      }
    }
    visit([seed])
    const bySink = new Map()
    for (const part of after(seed, hour).filter(
      (x) => x.amount < 0.8 * seed.amount,
    )) {
      for (const end of follow(part).filter(
        (x) => x.time - seed.time <= 2 * hour,
      )) {
        if (!bySink.has(end.b)) bySink.set(end.b, new Map())
        const map = bySink.get(end.b)
        if (!map.has(part.b)) map.set(part.b, [part, end])
      }
    }
    for (const map of bySink.values()) {
      if (map.size < 3) continue
      const pairs = [...map.values()],
        parts = pairs.map((x) => x[0]),
        ends = pairs.map((x) => x[1])
      if (sum(parts) >= 0.8 * seed.amount && sum(parts) <= 1.1 * seed.amount)
        route(seed, [seed, ...pairs.flat()], ends, "Разделение и сбор", 13)
    }
  }
  // A repeated settlement fraction across unrelated collections.
  const pools = []
  for (const { out, income } of accounts.values()) {
    for (const [i, r] of out.entries()) {
      const pool = income.filter(
        (x) =>
          x.time < r.time &&
          r.time - x.time <= 36 * hour &&
          (!i || x.time > out[i - 1].time),
      )
      const count = new Set(pool.map((x) => x.a)).size
      if (count >= 6 && r.amount >= 0.8 * sum(pool) && r.amount <= sum(pool))
        pools.push({ r, pool, count, ratio: r.amount / sum(pool) })
      const batch = out.slice(i).filter((x) => x.time - r.time <= hour)
      const unique = new Set(batch.map((x) => x.b)).size
      if (unique >= 4) {
        const night = batch.every((x) => +x.date.slice(11, 13) < 6)
        propose(
          batch,
          night ? Math.min(90, 71 + unique * 3) : 51,
          night ? "Ночная серия" : "Дневная рассылка",
          unique +
            " получателей за час" +
            (night ? " до 06:00" : " · возможна массовая выплата"),
        )
      }
      for (const limit of [50000, 100000]) {
        const pieces = out
          .slice(i)
          .filter(
            (x) =>
              x.time - r.time <= 6 * hour &&
              x.b === r.b &&
              x.amount < limit &&
              x.amount >= limit * 0.985,
          )
        if (pieces.length >= 3)
          propose(
            pieces,
            Math.min(94, 66 + 4 * pieces.length),
            "Повтор у порога",
            pieces.length +
              " раз одной паре · ниже " +
              fmtK(limit) +
              " на 1,5% или меньше",
          )
      }
      const prev = out[i - 1]
      if (
        prev &&
        prev.channel === "card" &&
        r.channel === "card" &&
        prev.city !== r.city &&
        r.time - prev.time <= hour
      ) {
        propose(
          [prev, r],
          Math.round(85 - (14 * (r.time - prev.time)) / hour),
          "Смена города",
          prev.city +
            " → " +
            r.city +
            " · две операции по карте за " +
            Math.ceil((r.time - prev.time) / 60000) +
            " мин",
        )
      }
    }
  }
  for (const p of pools) {
    const twin = pools.find(
      (q) =>
        q.r.a !== p.r.a &&
        q.r.b !== p.r.b &&
        Math.abs(q.r.time - p.r.time) > hour &&
        Math.abs(q.ratio - p.ratio) <= 0.001 &&
        q.count === p.count,
    )
    propose(
      [...p.pool, p.r],
      twin ? 98 : 81,
      twin ? "Парные сборы" : "Сбор и вывод",
      p.count +
        " отправителей · " +
        fmtK(sum(p.pool)) +
        " → " +
        fmtK(p.r.amount) +
        " (" +
        (100 * p.ratio).toFixed(2) +
        "%)" +
        (twin ? " · похожий вывод " + twin.r.id : ""),
      null,
    )
  }
  const cases = [],
    taken = new Set()
  function accept(c) {
    cases.push(c)
    for (const r of c.rows) {
      taken.add(r)
      r.title = c.title
      r.score = c.score
      r.detail = c.detail
    }
  }
  const maximal = claims.filter(
    (c) =>
      !c.track ||
      !claims.some(
        (d) =>
          d.track &&
          d.score >= 70 &&
          d.rows.length > c.rows.length &&
          c.rows.every((x) => d.rows.includes(x)),
      ),
  )
  for (const c of maximal.sort(
    (a, b) => b.score - a.score || b.rows.length - a.rows.length,
  )) {
    if (!c.rows.some((x) => taken.has(x))) accept(c)
  }
  for (const r of ordered)
    if (!taken.has(r)) {
      const prior = accounts
        .get(r.a)
        .out.filter((x) => x.time < r.time)
        .map((x) => x.amount)
        .sort((a, b) => a - b)
      const m =
        prior.length >= 3
          ? (prior[Math.floor((prior.length - 1) / 2)] +
              prior[Math.floor(prior.length / 2)]) /
            2
          : 0
      const unusual = m && r.amount >= 5 * m,
        night = +r.date.slice(11, 13) < 6
      const score = unusual ? 58 : r.amount >= 100000 ? 43 : night ? 18 : 5
      accept({
        rows: [r],
        score,
        title: unusual
          ? "Выше обычного"
          : score === 43
            ? "Крупная сумма"
            : night
              ? "Ночное время"
              : "Без сигнала",
        detail: unusual
          ? "Медиана предыдущих переводов " + fmtK(m)
          : score === 43
            ? "От 100 000 ₸ без подтверждённого маршрута"
            : night
              ? "Время " + r.date.slice(11, 16)
              : "Нет совпадений с правилами",
      })
    }
  // Account priority depends on its role in the same episode.
  cases.sort((a, b) => b.score - a.score)
  for (const acc of accounts.values()) {
    const best = cases
      .filter((c) => c.rows.some((x) => x.a === acc.id || x.b === acc.id))
      .map((c) => {
        const outgoing = c.rows.filter((r) => r.a === acc.id),
          incoming = c.rows.filter((r) => r.b === acc.id)
        const bridge = incoming.some((x) =>
          outgoing.some((y) => y.time > x.time),
        )
        const role = bridge
          ? "Получил и отправил дальше"
          : outgoing.length > 1
            ? "Несколько отправлений"
            : incoming.length > 1
              ? "Несколько поступлений"
              : "Одно участие в эпизоде"
        const score = Math.max(
          0,
          c.score -
            (c.score < 70 || bridge
              ? 0
              : outgoing.length + incoming.length > 1
                ? 8
                : 27),
        )
        return {
          score,
          title: role,
          detail:
            (outgoing[0] || incoming[0]).id +
            " · " +
            c.title +
            " · эпизод " +
            c.score,
        }
      })
      .sort((a, b) => b.score - a.score)[0]
    Object.assign(acc, best)
  }
  return { rows, ordered, accounts, cases }
}
const results = (rows) =>
  "transaction_id,risk_score\n" +
  rows.map((r) => r.id + "," + r.score).join("\n") +
  "\n"
if (typeof module !== "undefined")
  module.exports = { parseCSV, analyze, results, bounds }

// A separate ledger for a "what if" experiment. The original rows are untouched.
function experiment(rows, seed, amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1e10)
    throw Error("Введите целую сумму от 1 до 10 млрд ₸")
  let id = "CONTROL"
  while (rows.some((x) => [x.id, x.a, x.b].includes(id))) id += "_"
  const time = seed.time + 1000
  const topup = {
    ...seed,
    id,
    a: id,
    amount,
    time,
    date: new Date(time).toISOString().slice(0, 19).replace("T", " "),
    channel: "web",
    age: 365,
  }
  const copy = analyze([...rows.map((r) => ({ ...r })), topup])
  return copy.rows.find((r) => r.id === seed.id)
}
if (typeof module !== "undefined") module.exports.experiment = experiment
