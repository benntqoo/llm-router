// 页面脚本：驱动「签到站点」面板（T17 调度 · 2026-12-14 去系统兜底后）。
//
// 约定：整个文件是一个 `async (phase) => {...}` 箭头函数表达式；
// 驱动脚本会把它求值成 `(${src})("<phase>")` 并等待其 Promise 完成。
//
// 要点（与 cdp_price_panel.js 同源）：
// 1. React 受控输入框必须走「原生 value setter + input 事件」，直接赋 el.value 不触发 onChange；
// 2. 定位元素用文本内容匹配（本项目的按钮/标题都是中文）；
// 3. 「站点调度」表格的列序：站点 / 登录态 / 调度（cron）/ 状态 / 操作 —— cron 输入框在第 3 列。
//
// 本脚本的验收目标（2026-12-14 头头指令）：
//   UI 里**不再有**「同步系统兜底任务」按钮、**不再有**任何「系统兜底」字样；
//   保存一次 cron **不会**在系统里注册任何计划任务。

async (phase) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { phase };

  const setValue = (el, v) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const buttonByText = (root, text) =>
    Array.from(root.querySelectorAll("button")).find((b) => b.textContent.trim() === text);
  const messages = () => ({
    ok: Array.from(document.querySelectorAll("p.ok")).map((e) => e.textContent.trim()),
    error: Array.from(document.querySelectorAll("p.error")).map((e) => e.textContent.trim()),
  });

  /** 切到「签到与积分」tab，等「站点调度」表出现。 */
  const gotoCheckin = async () => {
    const tab = Array.from(document.querySelectorAll("nav.tabs button")).find(
      (b) => b.textContent.trim() === "签到与积分",
    );
    if (tab) {
      tab.click();
      await sleep(500);
    }
    for (let i = 0; i < 60; i++) {
      const h3 = Array.from(document.querySelectorAll("h3")).find(
        (e) => e.textContent.trim() === "站点调度",
      );
      if (h3) return h3;
      await sleep(200);
    }
    return null;
  };

  /** 「站点调度」表的所有行（tbody tr）。 */
  const scheduleRows = () => {
    const h3 = Array.from(document.querySelectorAll("h3")).find(
      (e) => e.textContent.trim() === "站点调度",
    );
    if (!h3) return [];
    const table = h3.nextElementSibling?.tagName === "TABLE" ? h3.nextElementSibling : null;
    if (!table) return [];
    return Array.from(table.querySelectorAll("tbody tr"));
  };

  /** 读一行：站点名 / cron 草稿 / 启用状态。 */
  const readRow = (tr) => {
    const c = tr.querySelectorAll("td");
    return {
      name: c[0]?.querySelector("strong")?.textContent.trim() ?? null,
      cron: c[2]?.querySelector("input")?.value ?? null,
      enabled: c[3]?.querySelector("input[type=checkbox]")?.checked ?? null,
      muted: Array.from(c[2]?.querySelectorAll(".muted") ?? []).map((e) =>
        e.textContent.replace(/\s+/g, " ").trim(),
      ),
    };
  };

  if (phase === "open") {
    const h3 = await gotoCheckin();
    out.scheduleSectionFound = !!h3;
    const rows = scheduleRows();
    out.rowCount = rows.length;
    out.rows = rows.map(readRow);
    // 「系统兜底」相关的东西必须**一个都不剩**
    const allButtons = Array.from(document.querySelectorAll("button")).map((b) =>
      b.textContent.trim(),
    );
    out.syncButtonExists = allButtons.some((t) => t.includes("系统兜底"));
    out.bodyHasSystemFallbackText = document.body.innerText.includes("系统兜底");
    out.pageText = document.body.innerText.slice(0, 1200);
    return out;
  }

  // 保存一次 cron（**原样回写当前值**——不改动用户已有配置）
  if (phase === "save") {
    const h3 = await gotoCheckin();
    out.scheduleSectionFound = !!h3;
    const rows = scheduleRows();
    out.rowCount = rows.length;
    if (rows.length === 0) {
      out.error = "没有签到站点行，无法验证保存链路";
      return out;
    }
    const tr = rows[0];
    const before = readRow(tr);
    const c = tr.querySelectorAll("td");
    const input = c[2].querySelector("input");
    const cron = before.cron || "0 9 * * *";
    setValue(input, cron);
    await sleep(300);
    buttonByText(c[2], "保存").click();
    await sleep(2000);
    out.before = before;
    out.writtenCron = cron;
    out.messages = messages();
    const rows2 = scheduleRows();
    out.after = rows2.length ? readRow(rows2[0]) : null;
    return out;
  }

  // 截图用：滚到「站点调度」表（**横向也滚一点**——表格比视口宽，cron 列在右侧）
  if (phase === "shot") {
    await gotoCheckin();
    const h3 = Array.from(document.querySelectorAll("h3")).find(
      (e) => e.textContent.trim() === "站点调度",
    );
    if (h3) {
      h3.scrollIntoView({ block: "start" });
      await sleep(400);
    }
    window.scrollTo(document.body.scrollWidth, window.scrollY);
    await sleep(600);
    out.messages = messages();
    out.rows = scheduleRows().map(readRow);
    return out;
  }

  // 验证 IPC `checkin_system_sync` 已**不存在**（后端删了 → invoke 必须报错）
  if (phase === "ipc-gone") {
    const T = window.__TAURI_INTERNALS__;
    out.invokeError = null;
    try {
      await T.invoke("checkin_system_sync");
      out.invokeError = null;
      out.stillExists = true;
    } catch (e) {
      out.stillExists = false;
      out.invokeError = String(e);
    }
    return out;
  }

  return { error: "unknown phase: " + phase };
}
