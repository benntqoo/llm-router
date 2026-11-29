#!/usr/bin/env node
// 真机 UI 验收驱动（WebView2 CDP）。
//
// 用法：
//   node cdp_ui.mjs <pageScript.js> <phase> [outPng]
//
// 前提：应用是带 CDP 端口启动的（见 SKILL.md）。
// 本脚本用 Node 22 自带的全局 WebSocket（无需 npm 依赖），
// 在**真实 WebView2** 里执行 pageScript 指定的页面脚本，并可顺手截一张图。

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const [, , scriptPath, phase, outPng] = process.argv;
if (!scriptPath || !phase) {
  console.error("usage: node cdp_ui.mjs <pageScript.js> <phase> [outPng]");
  process.exit(2);
}

const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
const page = targets.find((t) => t.type === "page");
if (!page) {
  console.error("no page target（应用是否带 --remote-debugging-port=9222 启动？）");
  process.exit(3);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 1;
const pending = new Map();

const send = (method, params) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  }
});

await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});

const src = readFileSync(resolve(scriptPath), "utf8");
const res = await send("Runtime.evaluate", {
  expression: `(${src})(${JSON.stringify(phase)})`,
  awaitPromise: true,
  returnByValue: true,
  userGesture: true,
});

if (res.exceptionDetails) {
  console.error(JSON.stringify(res.exceptionDetails, null, 2));
  ws.close();
  process.exit(4);
}

console.log(JSON.stringify(res.result.value, null, 2));

if (outPng) {
  const shot = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(outPng, Buffer.from(shot.data, "base64"));
  console.error("screenshot=" + outPng);
}

ws.close();
