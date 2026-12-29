// Weakly connected components of the high-priority subgraph, within a rolling window.
function clusters(rows, hours) {
  const high = rows.filter((r) => r.score >= 70).sort((a, b) => a.time - b.time)
  const left = new Set(high),
    groups = []
  for (const start of high) {
    if (!left.delete(start)) continue
    const group = [start]
    for (const x of group)
      for (const y of left) {
        if (
          Math.abs(y.time - x.time) <= hours * 3600000 &&
          [x.a, x.b].some((z) => z === y.a || z === y.b)
        ) {
          group.push(y)
          left.delete(y)
        }
      }
    groups.push(group)
  }
  return groups.sort((a, b) => b.length - a.length)
}
function extraCSV(text, head) {
  const lines = text.trim().split(/\r?\n/)
  if (lines.shift() !== head || !lines.length)
    throw Error("Ожидается CSV с заголовком " + head)
  const seen = new Set()
  return lines.map((l, i) => {
    const f = l.split(",").map((s) => s.trim())
    if (
      f.length !== head.split(",").length ||
      seen.has(f[0]) ||
      !f.every(Boolean)
    )
      throw Error("Ошибка или повтор ID в строке " + (i + 2))
    seen.add(f[0])
    return f
  })
}
function wallets(rows, text) {
  const events = extraCSV(text, "event_id,wallet,timestamp,amount_kzt")
  const matches = events.map(([id, wallet, stamp, value]) => {
    const time = Date.parse(stamp.replace(" ", "T") + "Z"),
      amount = Number(value)
    if (
      !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 19).replace("T", " ") !== stamp ||
      !(amount > 0 && Number.isFinite(amount)) ||
      ![id, wallet].every((s) => /^[\w.-]+$/.test(s))
    )
      throw Error("Проверьте кошелёк, ID, время и сумму в тенге")
    const candidates = rows.filter(
      (r) =>
        r.time <= time &&
        time - r.time <= 30 * 60000 &&
        Math.abs(r.amount - amount) <= r.amount * 0.02,
    )
    return { id, wallet, stamp, amount, candidates }
  })
  const used = new Map()
  for (const item of matches)
    for (const r of item.candidates) used.set(r, (used.get(r) || 0) + 1)
  for (const item of matches)
    item.status = !item.candidates.length
      ? "Нет пары"
      : item.candidates.length === 1 && used.get(item.candidates[0]) === 1
        ? "Одна пара"
        : "Неоднозначно"
  return matches
}
function metrics(rows, text, cutoff) {
  const labels = new Map(extraCSV(text, "transaction_id,label"))
  if (
    labels.size !== rows.length ||
    rows.some((r) => !["0", "1"].includes(labels.get(r.id)))
  )
    throw Error(
      "Нужна полная разметка текущей таблицы. Каждому ID соответствует 0 или 1.",
    )
  const m = { tp: [], fp: [], tn: [], fn: [] }
  for (const r of rows) {
    const yes = labels.get(r.id) === "1"
    m[r.score >= cutoff ? (yes ? "tp" : "fp") : yes ? "fn" : "tn"].push(r.id)
  }
  const { tp, fp, fn } = m
  m.precision =
    tp.length + fp.length ? tp.length / (tp.length + fp.length) : null
  m.recall = tp.length + fn.length ? tp.length / (tp.length + fn.length) : null
  return m
}
if (typeof module !== "undefined")
  module.exports = { clusters, wallets, metrics }
