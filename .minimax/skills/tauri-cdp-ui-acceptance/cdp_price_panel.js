// 页面脚本示例：驱动「价目表」面板（T28）。
//
// 约定：整个文件是一个 `async (phase) => {...}` 箭头函数表达式；
// 驱动脚本会把它求值成 `(${src})("<phase>")` 并等待其 Promise 完成。
//
// 要点（踩过的坑）：
// 1. React 受控输入框必须走「原生 value setter + input 事件」，直接赋 el.value 不触发 onChange；
// 2. select 走「原生 value setter + change 事件」；
// 3. 定位元素用文本内容匹配（本项目的按钮/标题都是中文，placeholder 也是中文）；
// 4. 每个 phase 做完必须把副作用清干净（验收不许留残留）。

async (phase) => {
  const T = window.__TAURI_INTERNALS__;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { phase };

  const findSection = (title) =>
    Array.from(document.querySelectorAll("section.card")).find(
      (s) => s.querySelector("h2") && s.querySelector("h2").textContent.trim() === title,
    );
  const findBlock = (root, h3) =>
    Array.from(root.querySelectorAll(".field.block")).find(
      (b) => b.querySelector("h3") && b.querySelector("h3").textContent.trim() === h3,
    );
  const buttonByText = (root, text) =>
    Array.from(root.querySelectorAll("button")).find((b) => b.textContent.trim() === text);
  const setValue = (el, v) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const setSelect = (el, v) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
    setter.call(el, v);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const messages = (root) => ({
    ok: Array.from(root.querySelectorAll("p.ok")).map((e) => e.textContent.trim()),
    error: Array.from(root.querySelectorAll("p.error")).map((e) => e.textContent.trim()),
  });

  const priceSection = () => findSection("价目表");

  if (phase === "open") {
    const ops = Array.from(document.querySelectorAll("nav.tabs button")).find(
      (b) => b.textContent.trim() === "运维",
    );
    ops.click();
    for (let i = 0; i < 80; i++) {
      const sec = priceSection();
      if (sec && sec.querySelectorAll("table.price-table tbody tr").length > 0) break;
      await sleep(200);
    }
    const sec = priceSection();
    out.rowCount = sec.querySelectorAll("table.price-table tbody tr").length;
    out.counter = sec.querySelector(".row-inline .muted").textContent.trim();
    out.groups = Array.from(sec.querySelectorAll("table.price-table")).map(
      (t) => t.previousElementSibling?.textContent.trim(),
    );
    return out;
  }

  // 新增一行（一次性探针行）→ 保存 → 回执
  // T29：新增表单多两个写档输入框（索引 5 / 6）
  if (phase === "create") {
    const sec = priceSection();
    buttonByText(sec, "新增一行").click();
    await sleep(300);
    const block = findBlock(sec, "新增一行");
    const inputs = block.querySelectorAll("input");
    setValue(inputs[0], "zz-t28-probe");
    setValue(inputs[1], "zz-t28-probe-model");
    setValue(inputs[2], "1");
    setValue(inputs[3], "2");
    setValue(inputs[4], "0");
    setValue(inputs[5], "3");
    setValue(inputs[6], "4");
    await sleep(300);
    buttonByText(block, "保存").click();
    await sleep(1800);
    const sec2 = priceSection();
    out.messages = messages(sec2);
    out.rowCount = sec2.querySelectorAll("table.price-table tbody tr").length;
    return out;
  }

  // 删除探针行（模态确认）
  if (phase === "delete") {
    const sec = priceSection();
    const row = Array.from(sec.querySelectorAll("table.price-table tbody tr")).find(
      (tr) => tr.querySelector("code")?.textContent.trim() === "zz-t28-probe-model",
    );
    out.rowFound = !!row;
    buttonByText(row, "删除").click();
    await sleep(500);
    const modal = document.querySelector(".modal");
    out.modalTitle = modal ? modal.querySelector(".modal-title")?.textContent.trim() : null;
    buttonByText(modal ?? document, "确认删除").click();
    await sleep(1800);
    const sec2 = priceSection();
    out.messages = messages(sec2);
    out.rowCount = sec2.querySelectorAll("table.price-table tbody tr").length;
    return out;
  }

  // 试算
  if (phase === "preview") {
    const sec = priceSection();
    const block = findBlock(sec, "试算");
    const inputs = block.querySelectorAll("input");
    setValue(inputs[0], "zz-t28-probe");
    setValue(inputs[1], "zz-t28-probe-model");
    setValue(inputs[2], "1000");
    setValue(inputs[3], "2000");
    setValue(inputs[4], "0");
    await sleep(300);
    buttonByText(block, "试算").click();
    await sleep(1500);
    out.messages = messages(priceSection());
    return out;
  }

  // 过滤：provider 下拉 + 模型名搜索
  if (phase === "filter") {
    const sec = priceSection();
    setSelect(sec.querySelector("select"), "kimi");
    await sleep(300);
    setValue(sec.querySelector('input[placeholder="按模型名筛选"]'), "k3");
    await sleep(500);
    out.counter = sec.querySelector(".row-inline .muted").textContent.trim();
    out.rows = Array.from(sec.querySelectorAll("table.price-table tbody tr")).map((tr) =>
      tr.querySelector("code")?.textContent.trim(),
    );
    sec.scrollIntoView({ block: "start" });
    await sleep(400);
    return out;
  }

  // 滚到回执处（截图用）
  if (phase === "show") {
    const sec = priceSection();
    const ok = sec.querySelectorAll("p.ok");
    if (ok.length) {
      ok[ok.length - 1].scrollIntoView({ block: "center" });
      await sleep(400);
    }
    out.messages = messages(sec);
    return out;
  }

  // ── T29：缓存写入分档计价 ────────────────────────────────────────────

  /** 找某一行的 <tr>（按 model_pattern）。 */
  const rowOf = (sec, pattern) =>
    Array.from(sec.querySelectorAll("table.price-table tbody tr")).find(
      (tr) => tr.querySelector("code")?.textContent.trim() === pattern,
    );

  // T29-a：表头两列 + 行内两列输入框 + placeholder 语义
  if (phase === "write-columns") {
    const sec = priceSection();
    const table = sec.querySelector("table.price-table");
    out.headers = Array.from(table.querySelectorAll("thead th")).map((th) =>
      th.textContent.replace(/\s+/g, " ").trim(),
    );
    const kimi = rowOf(sec, "kimi-k3.1-pro");
    out.kimiFound = !!kimi;
    if (kimi) {
      const cells = kimi.querySelectorAll("td");
      out.cellCount = cells.length;
      out.write5m = {
        value: cells[4]?.querySelector("input")?.value,
        placeholder: cells[4]?.querySelector("input")?.placeholder,
      };
      out.write1h = {
        value: cells[5]?.querySelector("input")?.value,
        placeholder: cells[5]?.querySelector("input")?.placeholder,
      };
    }
    // 未配置写档的行 → placeholder 应提示「按输入价（¥x）」
    const dsv = rowOf(sec, "deepseek-flash");
    if (dsv) {
      const cells = dsv.querySelectorAll("td");
      out.deepseekWrite5mPlaceholder = cells[4]?.querySelector("input")?.placeholder;
    }
    return out;
  }

  // T29-b：改一行写价 → 保存 → 回执 + 回填值（用一次性探针行）
  if (phase === "write-edit") {
    const sec = priceSection();
    const row = rowOf(sec, "zz-t29-probe-model");
    out.rowFound = !!row;
    if (!row) return out;
    const cells = row.querySelectorAll("td");
    const w5 = cells[4].querySelector("input");
    const w1 = cells[5].querySelector("input");
    setValue(w5, "7.5");
    setValue(w1, "9");
    await sleep(300);
    buttonByText(row, "保存").click();
    await sleep(1800);
    const sec2 = priceSection();
    out.messages = messages(sec2);
    const row2 = rowOf(sec2, "zz-t29-probe-model");
    const cells2 = row2.querySelectorAll("td");
    out.write5m = cells2[4].querySelector("input").value;
    out.write1h = cells2[5].querySelector("input").value;
    return out;
  }

  // T29-c：试算 —— 写入 token + TTL 档（5m vs 1h 成本应不同）
  if (phase === "write-preview") {
    const sec = priceSection();
    const block = findBlock(sec, "试算");
    const inputs = block.querySelectorAll("input");
    const sel = block.querySelector("select");
    setValue(inputs[0], "zz-t29-probe");
    setValue(inputs[1], "zz-t29-probe-model");
    setValue(inputs[2], "1000000");
    setValue(inputs[3], "0");
    setValue(inputs[4], "0");
    setValue(inputs[5], "1000000");
    await sleep(300);
    setSelect(sel, "5m");
    await sleep(200);
    buttonByText(block, "试算").click();
    await sleep(1200);
    out.tier5m = messages(priceSection()).ok;
    setSelect(sel, "1h");
    await sleep(200);
    buttonByText(block, "试算").click();
    await sleep(1200);
    out.tier1h = messages(priceSection()).ok;
    return out;
  }

  // T29-d：新增带写价的探针行（5m=3 / 1h=4），供 b / c 用
  if (phase === "write-create") {
    const sec = priceSection();
    buttonByText(sec, "新增一行").click();
    await sleep(300);
    const block = findBlock(sec, "新增一行");
    const inputs = block.querySelectorAll("input");
    setValue(inputs[0], "zz-t29-probe");
    setValue(inputs[1], "zz-t29-probe-model");
    setValue(inputs[2], "10");
    setValue(inputs[3], "20");
    setValue(inputs[4], "0");
    setValue(inputs[5], "3");
    setValue(inputs[6], "4");
    await sleep(300);
    buttonByText(block, "保存").click();
    await sleep(1800);
    const sec2 = priceSection();
    out.messages = messages(sec2);
    const row2 = rowOf(sec2, "zz-t29-probe-model");
    if (row2) {
      const cells = row2.querySelectorAll("td");
      out.write5m = cells[4].querySelector("input").value;
      out.write1h = cells[5].querySelector("input").value;
    }
    out.rowFound = !!row2;
    return out;
  }

  // T29-e：删掉探针行（模态确认）
  if (phase === "write-delete") {
    const sec = priceSection();
    const row = rowOf(sec, "zz-t29-probe-model");
    out.rowFound = !!row;
    if (!row) return out;
    buttonByText(row, "删除").click();
    await sleep(500);
    const modal = document.querySelector(".modal");
    out.modalTitle = modal ? modal.querySelector(".modal-title")?.textContent.trim() : null;
    buttonByText(modal ?? document, "确认删除").click();
    await sleep(1800);
    const sec2 = priceSection();
    out.messages = messages(sec2);
    out.rowFound = !!rowOf(sec2, "zz-t29-probe-model");
    return out;
  }

  // T29-f：截图用 —— 滚到价目表（可带 provider 过滤）
  if (phase === "shot" || phase === "shot:kimi" || phase === "shot:deepseek") {
    const sec = priceSection();
    const provider = phase.includes(":") ? phase.split(":")[1] : "";
    setSelect(sec.querySelector("select"), provider);
    await sleep(300);
    setValue(sec.querySelector('input[placeholder="按模型名筛选"]'), "");
    await sleep(500);
    const table = sec.querySelector("table.price-table");
    table.scrollIntoView({ block: "start" });
    await sleep(500);
    out.rows = Array.from(sec.querySelectorAll("table.price-table tbody tr")).map((tr) => {
      const c = tr.querySelectorAll("td");
      return {
        model: tr.querySelector("code")?.textContent.trim(),
        write5m: c[4]?.querySelector("input")?.value,
        write5m_ph: c[4]?.querySelector("input")?.placeholder,
        write1h: c[5]?.querySelector("input")?.value,
        write1h_ph: c[5]?.querySelector("input")?.placeholder,
      };
    });
    return out;
  }

  // T29-g：截图用 —— 试算区（TTL 档 + 成本回执）
  if (phase === "shot:preview") {
    const sec = priceSection();
    const block = findBlock(sec, "试算");
    const inputs = block.querySelectorAll("input");
    setValue(inputs[0], "zz-t29-probe");
    setValue(inputs[1], "zz-t29-probe-model");
    setValue(inputs[2], "1000000");
    setValue(inputs[3], "0");
    setValue(inputs[4], "0");
    setValue(inputs[5], "1000000");
    await sleep(300);
    setSelect(block.querySelector("select"), "1h");
    await sleep(200);
    buttonByText(block, "试算").click();
    await sleep(1500);
    block.scrollIntoView({ block: "start" });
    await sleep(500);
    out.messages = messages(priceSection());
    return out;
  }

  return { error: "unknown phase: " + phase };
}
