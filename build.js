const fs = require("node:fs"),
  { parseCSV, analyze, results } = require("./engine")
const read = (file) => fs.readFileSync(file, "utf8")
const examples = Object.fromEntries(
  ["practice", "labels", "wallets"].map((k) => [k, read(k + ".csv")]),
)
const embedded =
  "const examples=" +
  JSON.stringify(examples).replaceAll("<", "\\u003c") +
  ";const demo="
const csv = read("transactions.csv"),
  data = analyze(parseCSV(csv))
fs.writeFileSync("results.csv", results(data.rows))
console.table(
  data.rows.reduce((a, r) => {
    a[r.title] = (a[r.title] || 0) + 1
    return a
  }, {}),
)
fs.writeFileSync("demo.js", embedded + JSON.stringify(csv))
if (fs.existsSync("index.html"))
  fs.writeFileSync(
    "TRACE-flow.html",
    read("index.html")
      .replace(
        '<script src="demo.js"></script>',
        () =>
          "<script>" +
          embedded +
          JSON.stringify(csv).replaceAll("<", "\\u003c") +
          "</script>",
      )
      .replace(
        /<script src="(.*?)"><\/script>/g,
        (_, file) => "<script>" + read(file) + "</script>",
      ),
  )
