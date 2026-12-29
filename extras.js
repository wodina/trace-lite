let extraState = {}
function study(c) {
  if (c.track) {
    const { seed, ends } = c.track
    $("study").innerHTML =
      `<div class="flowtest"><div class="line"><b>Сколько денег могло дойти?</b><span class="push">Запас на счёт</span><input id="reserve" aria-label="Запас" type="range" min="0" max="${Math.ceil(seed.amount / 5000) * 5000}" step="5000" value="25000"><b id="balance"></b></div><p id="range"></p><small>Берём минимальные начальные остатки, при которых все операции возможны, и добавляем указанный запас каждому счёту. Это сценарий. Оценки CSV не меняются.</small></div>`
    $("reserve").oninput = () => {
      const v = +$("reserve").value,
        range = bounds(data.ordered, seed, ends, v)
      $("balance").textContent = money(v)
      $("range").innerHTML =
        `Из ${seed.id} в ${ends.map((r) => r.id).join(", ")} могло попасть <b>от ${money(range.min)} до ${money(range.max)}</b>.`
    }
    $("reserve").oninput()
    $("study").insertAdjacentHTML(
      "beforeend",
      `<details class="info"><summary style="cursor:pointer"><b>Эксперимент · а если был второй источник денег?</b></summary><p>Через секунду после ${seed.id} добавим на ${seed.b} ещё одно поступление в копии данных.</p><input type="number" min="1" max="10000000000" id="topup" aria-label="Дополнительная сумма" value="${Math.round((seed.amount * 2) / 3)}"> ₸ <button id="run">Пересчитать копию</button><p id="diff"></p></details>`,
    )
    $("run").onclick = () => {
      try {
        const r = experiment(data.rows, seed, +$("topup").value)
        $("diff").textContent =
          seed.id +
          " · " +
          seed.score +
          " → " +
          r.score +
          " баллов. " +
          r.detail +
          ". Основной файл не изменён."
      } catch (e) {
        $("diff").textContent = e.message
      }
    }
  } else if (c.title === "Парные сборы") {
    const twin = data.cases.find(
      (z) =>
        z !== c && z.title === c.title && c.detail.endsWith(z.rows.at(-1).id),
    )
    if (twin)
      $("study").innerHTML =
        `<div class="flowtest"><b>Сравнение двух сборов</b>${[c, twin]
          .map((z) => {
            const end = z.rows.at(-1)
            return `<p><button onclick="jump('${end.id}')">${end.id}</button> &nbsp; ${end.a} · ${money(sum(z.rows.slice(0, -1)))} → ${money(end.amount)} · счёту ${end.age} дн.</p>`
          })
          .join(
            "",
          )}<small>Совпадение условий может объясняться общей комиссией. Проверьте назначение платежей.</small></div>`
  }
}
function openRow(id) {
  return `<button onclick="jump('${id}')">${id}</button>`
}
function extraPage(i) {
  const title = [
    "Связанные группы",
    "Переводы на учебные кошельки",
    "Проверка качества",
  ][i - 3]
  $("body").innerHTML =
    `<section class="lab"><h2>${title}</h2><div id="tools"></div><p id="notice" role="alert" style="color:#a0340f"></p><div id="output"></div></section>`
  if (i === 3) {
    $("tools").innerHTML =
      '<p>Объединяем операции от 70 баллов, если у них есть общий счёт и перерыв между ними не больше выбранного. Одна группа может включать несколько эпизодов.</p><select id="hours"><option value="1">1 час</option><option selected value="36">36 часов</option><option value="168">7 дней</option><option value="Infinity">Весь период</option></select>'
    $("hours").onchange = () => {
      const groups = clusters(data.rows, +$("hours").value)
      $("output").innerHTML =
        `<p>Групп найдено · <b>${groups.length}</b></p><div class="scroll"><table><thead><tr><th>№</th><th>Операций</th><th>Счета</th><th>Открыть эпизоды</th></tr></thead><tbody>${groups
          .map(
            (g, j) =>
              `<tr><td>${j + 1}</td><td>${g.length}</td><td>${[...new Set(g.flatMap((x) => [x.a, x.b]))].map(link).join(" ")}</td><td>${episodes
                .filter((c) => c.rows.some((r) => g.includes(r)))
                .map((c) => openRow(c.rows.find((r) => g.includes(r)).id))
                .join(" ")}</td></tr>`,
          )
          .join("")}</tbody></table></div>`
    }
    $("hours").onchange()
    return
  }
  const wallet = i === 4,
    key = wallet ? "wallets" : "labels"
  $("tools").innerHTML =
    (wallet
      ? `<p>Загрузите вымышленный журнал поступлений на кошельки в эквиваленте тенге. Ищем банковские переводы за предыдущие 30 минут с отклонением суммы до 2%. Показываем счёт получателя. Совпадение не доказывает связь и не меняет оценку.</p><button id="example">Проверить wallets.csv</button>`
      : `<p>Разметки жюри нет. Для проверки подготовлены 13 учебных операций с известными сценариями. Тест работает отдельно от текущей таблицы. Порог конкурса остаётся равным 70.</p><button id="example">Запустить учебный тест</button>`) +
    ` <label>Загрузить ${key}.csv<input id="more" hidden type="file" accept=".csv"></label><p><small>${wallet ? "event_id,wallet,timestamp,amount_kzt" : "transaction_id,label · 0 или 1 для каждой операции текущего файла"}</small></p>`
  function show(text, sample) {
    $("notice").textContent = ""
    $("output").innerHTML = ""
    try {
      if (wallet) {
        const m = wallets(data.rows, text)
        $("output").innerHTML =
          `<p>${sample ? "Встроенный пример для transactions.csv" : "Загруженный журнал"} · событий ${m.length}</p><div class="scroll"><table><thead><tr><th>Кошелёк</th><th>Событие</th><th>Сумма</th><th>Результат</th><th>Банковский перевод и получатель</th></tr></thead><tbody>${m.map((x) => `<tr><td>${esc(x.wallet)}</td><td>${esc(x.id)} · ${x.stamp}</td><td>${money(x.amount)}</td><td>${x.status}</td><td>${x.candidates.map((r) => openRow(r.id) + link(r.b) + " · " + Math.round((Date.parse(x.stamp.replace(" ", "T") + "Z") - r.time) / 60000) + " мин").join("<br>") || "—"}</td></tr>`).join("")}</tbody></table></div>`
      } else {
        const rows = sample
          ? analyze(parseCSV(examples.practice)).rows
          : data.rows
        metrics(rows, text, 70)
        $("output").innerHTML =
          `<div class="info">${sample ? "Учебный набор practice.csv · 13 строк. Проценты относятся только к нему." : "Ваша разметка текущего файла"} <input id="cut" type="range" min="0" max="100" value="70" aria-label="Тестовый порог"></div><div id="numbers"></div>`
        $("cut").oninput = () => {
          const cut = +$("cut").value,
            m = metrics(rows, text, cut),
            pct = (v) =>
              v === null ? "не определено" : (100 * v).toFixed(1) + "%"
          $("numbers").innerHTML =
            `<p><b>Порог ${cut} &nbsp; · &nbsp; Precision ${pct(m.precision)} &nbsp; · &nbsp; Recall ${pct(m.recall)}</b></p><p>Верные сигналы ${m.tp.length} · ложные ${m.fp.length} · пропуски ${m.fn.length} · верно исключены ${m.tn.length}</p><p>Ложные тревоги · ${m.fp.join(", ") || "нет"}<br>Пропуски · ${m.fn.join(", ") || "нет"}</p>${sample ? "<p>В сценарии P04 и P05 два магазина проводят платежи через разные города. P06 и P07 имитируют медленную пересылку небольшой суммы.</p>" : ""}<div class="scroll"><table><thead><tr><th>ID</th><th>Причина</th><th>Оценка</th><th>Сверка</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${sample ? r.id : openRow(r.id)}</td><td>${r.title}</td><td>${r.score}</td><td>${m.fp.includes(r.id) ? "Ложная тревога" : m.fn.includes(r.id) ? "Пропуск" : "Совпало"}</td></tr>`).join("")}</tbody></table></div>`
        }
        $("cut").oninput()
      }
      extraState[key] = [text, sample]
    } catch (e) {
      $("notice").textContent = e.message
      delete extraState[key]
    }
  }
  $("example").onclick = () => show(examples[key], true)
  $("more").onchange = async (e) => {
    const f = e.target.files[0]
    if (f) show(await f.text(), false)
    e.target.value = ""
  }
  if (extraState[key]) show(...extraState[key])
}
