const assert = require("node:assert/strict")
const fs = require("node:fs")
const { parseCSV, analyze, bounds, experiment, results } = require("./engine")
const { metrics, clusters, wallets } = require("./checks")
const read = (f) => fs.readFileSync(f + ".csv", "utf8")
const raw = read("transactions"),
  d = analyze(parseCSV(raw))
assert.equal(d.rows.length, 1000)
assert.equal(d.accounts.size, 205)
assert.equal(
  d.rows.reduce((s, x) => s + x.amount, 0),
  52570190,
)
assert.equal(d.rows.filter((r) => r.score >= 70).length, 99)
for (const r of [...d.rows, ...d.accounts.values()])
  assert(
    Number.isInteger(r.score) &&
      r.score >= 0 &&
      r.score <= 100 &&
      r.detail &&
      r.title,
  )
assert.equal(new Set(d.cases.flatMap((c) => c.rows)).size, 1000)
assert.equal(d.cases.flatMap((c) => c.rows).length, 1000)
for (const invalid of [
  "bad",
  raw.replace("T000002", "T000001"),
  raw.replace("2026-11-01", "2026-11-31"),
  raw.replace(",2670,", ",-9,"),
])
  assert.throws(() => parseCSV(invalid))
const { seed, ends } = d.cases.find((c) => c.rows[0].id === "T000803").track
for (const [reserve, min] of [
  [0, 846900],
  [25000, 746900],
  [100000, 446900],
  [900000, 0],
]) {
  assert.deepEqual(bounds(d.ordered, seed, ends, reserve), { min, max: 846900 })
}
assert.equal(experiment(d.rows, seed, 600000).score, 61)
assert.equal(seed.score, 98)
assert.equal(results(d.rows), read("results"))
assert.equal(
  results(analyze(parseCSV(raw).reverse()).rows.reverse()),
  read("results"),
)
const changed = analyze(parseCSV(raw.replace(",309600,", ",312000,")))
assert.equal(changed.rows.find((x) => x.id === "T000319").score, 81)
const toy = analyze(parseCSV(read("practice"))).rows
const m = metrics(toy, read("labels"), 70)
assert.equal(m.precision, 0.75)
assert.equal(m.recall, 0.75)
assert.deepEqual(m.fp, ["P04", "P05"])
assert.deepEqual(m.fn, ["P06", "P07"])
assert.throws(() => metrics(d.rows, read("labels"), 70))
assert.deepEqual(
  wallets(d.rows, read("wallets")).map((x) => x.candidates.length),
  [1, 1, 2, 0],
)
assert.deepEqual(
  [36, 168, Infinity].map((h) => clusters(d.rows, h).length),
  [20, 15, 9],
)
// Independent hand-check. A receives 100, plus 30 from elsewhere, then pays 80.
// Between 50 and 80 may be from the original transfer.
const simple = [
  { a: "S", b: "A", time: 1, id: "1", amount: 100 },
  { a: "X", b: "A", time: 2, id: "2", amount: 30 },
  { a: "A", b: "B", time: 3, id: "3", amount: 80 },
]
assert.deepEqual(bounds(simple, simple[0], [simple[2]]), { min: 50, max: 80 })
console.log(
  "OK: import, flow, robustness, groups, wallets, metrics, results.csv",
)
