---
name: tauri-cdp-ui-acceptance
description: 用 WebView2 CDP（Chrome DevTools Protocol）在本机做 Tauri 应用的**真机 UI 验收**——点真按钮、走真 invoke、读真回执、出真截图。当需要「在真实 WebView 里点一下某个按钮 / 填某个输入框 / 验证前端 → IPC → Rust 的完整链路 / 截真机界面」，或**本机鼠标被屏蔽（SetCursorPos 无效）、键盘 Tab 计数会错位**时使用。触发词：真机验收、截图、点按钮、CDP、remote-debugging-port、WebView2、鼠标被屏蔽、Tab 错位、React 受控输入。
---

# tauri-cdp-ui-acceptance —— 真机 UI 验收（WebView2 CDP 通道）

## 何时用

- 任务卡要求「**真机**」验证（点按钮 / 改表单 / 看回执 / 截图）；
- 本机**鼠标被屏蔽**（`SetCursorPos` 无效）→ 只能用键盘，**盲数 `Tab` 次数会错位**
  （T28 那轮实测：曾把 `kimi-k3.1-pro` 的价打进 `dashscope/qwen3.7-plus` 行，差 20 次退格才复位）；
- 需要验证 **前端 → IPC → Rust → 落库** 的**端到端**链路（不是 mock）。

## 前置条件

**应用必须带 CDP 端口启动**（WebView2 运行时读这个环境变量）：

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9222 --force-renderer-accessibility'
cd <repo>; npm run tauri dev
```

启动后 `http://127.0.0.1:9222/json` 应返回一条 `type: "page"` 的 target。
**`--force-renderer-accessibility` 对本方案不是必需**（见下方「UIA 走不通」），但一并带上无妨。

## 三步

1. **写页面脚本**（`.js`）：整个文件是 `async (phase) => { ... }` 箭头函数**表达式**。
   在里面用 `document.querySelector` 定位元素 → 改值 → **点真按钮** → 读回执。
2. **驱动**：

   ```powershell
   node .minimax/skills/tauri-cdp-ui-acceptance/cdp_ui.mjs `
        .minimax/skills/tauri-cdp-ui-acceptance/cdp_price_panel.js create
   ```

   带截图就在末尾加 PNG 路径（`Page.captureScreenshot` 截的是 **WebView 视口**，不含原生窗口边框）。
3. **读输出**：`cdp_ui.mjs` 打印页面脚本返回的 JSON（**在页面里取的值**，不是模拟的）。

## 关键坑（都实测过）

| 坑 | 正解 |
|---|---|
| **UIA（`System.Windows.Automation`）走不通** | WebView2 默认不开无障碍 → 窗口的 UIA 子树**为空**（`FindAll` 返回 0 个元素）。别在 UIA 上浪费时间 |
| **React 受控输入框直接赋 `el.value` 不触发 `onChange`** | 必须走「原生 setter + 事件」：`Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, v)` + `el.dispatchEvent(new Event('input',{bubbles:true}))`；`<select>` 同理但派发 **`change`** |
| **找不到 WebSocket 库** | **Node 22 自带全局 `WebSocket`**，无需 npm 依赖；CDP 端点用 `fetch('http://127.0.0.1:9222/json')` 取 `webSocketDebuggerUrl` |
| **`Runtime.evaluate` 的 `awaitPromise` 不开就拿不到异步结果** | 必须 `awaitPromise: true` + `returnByValue: true`；页面脚本要写成 `async` |
| **CDP 截图只有 WebView 视口，没有原生标题栏** | 要整窗 → 用 Windows 屏幕实拍（`scripts/take_screenshot_screen.ps1`）；CDP 截图适合「面板内容 + 回执」这类证据 |
| **验收会留下数据残留** | 用**一次性探针行**（如 `zz-t28-probe`）做验证，验完**必须删掉**，并用**只读** SQL 复核库回到原状 |
| **改了 Rust 代码 → 应用自动重启 → React 状态丢失**（回执消失） | 改动落地后再跑验收；别在热重载窗口里攒证据 |

## 本项目已用过的例子

`cdp_price_panel.js` = **价目表面板**（T28 / T29）的页面脚本，整个文件是 `async (phase) => {...}` 箭头函数**表达式**，
可直接当模板复制改写。调用示例：

```powershell
node .minimax/skills/tauri-cdp-ui-acceptance/cdp_ui.mjs `
     .minimax/skills/tauri-cdp-ui-acceptance/cdp_price_panel.js open
```

**phase 清单**：

| phase | 作用 |
|---|---|
| `open` | 切到「运维」组 → 读表格行数 / 计数器 / 分组 |
| `create` | 新增一行（一次性探针行）→ 保存 → 读回执 |
| `delete` | 删探针行（模态确认）→ 读回执 |
| `preview` | 试算（命中哪条 pattern + 成本） |
| `filter` | provider 下拉 + 模型名搜索 → 读筛后行 |
| `show` | 滚到回执处（截图用） |
| `write-columns` | **T29**：读表头两列 + 行内两列输入框 + placeholder 空值语义 |
| `write-create` / `write-edit` / `write-preview` / `write-delete` | **T29**：缓存写入分档价的新增 / 改价 / TTL 档试算 / 删除 |
| `shot` / `shot:kimi` / `shot:deepseek` / `shot:preview` | **T29**：截图用（可带 provider 过滤；`:preview` 会跑一次试算并滚到试算区） |

`cdp_checkin_panel.js` = **签到站点面板**（T17，2026-12-14「去掉系统兜底」那轮新增）的页面脚本，
同样是一个 `async (phase) => {...}` 箭头函数**表达式**：

| phase | 作用 |
|---|---|
| `open` | 切到「签到与积分」组 → 读「站点调度」表的行（站点名 / cron / 启用状态）+ **查 UI 里有没有残留的某个功能**（`syncButtonExists` / `bodyHasSystemFallbackText`） |
| `save` | 把某行 cron **原样回写** → 点真「保存」→ 读 `p.ok` / `p.error` 回执（**不改用户已有配置**） |
| `shot` | 滚到「站点调度」表并**横向滚到底**（表格比视口宽，cron 列在右侧）→ 截图 |
| `ipc-gone` | 直接 `__TAURI_INTERNALS__.invoke("<已删的 IPC>")` → 期望报错 `Command ... not found`（**证明 IPC 已从 Tauri 注册表移除**） |

**坑（补充）**：

- **表格列数变了 → `td` 索引跟着变** —— T29 把价目表从 5 列加到 7 列（多了「缓存写入 5m / 1h」两列，
  插在「缓存命中」之后、「操作」之前）→ 脚本里按 `tr.querySelectorAll("td")` 取值时**索引要跟着挪**，
  否则会把写价打进缓存命中列。
- **表单里的输入框是 `querySelectorAll` 的全局顺序** —— T29 的「新增一行」表单拆成了**三个** `row-inline`
  （provider+pattern / 三档价 / 两个写价），输入框索引 0-4 不变、**5 和 6 是新增的两个写价框**。
- **验收后必须把 provider 过滤器复位** —— `shot:deepseek` 之后表格只显示 deepseek 行 →
  找不到别家行（`write-delete` 会报 `rowFound: false`）。先跑一次 `shot`（不带后缀）复位。
- **改了 CSS 后要等 HMR**（`Start-Sleep 3~4` 秒）再截图，否则截到的是旧样式。
- **WebView 视口比表格窄 → 横向溢出** —— 「站点调度」表 5 列，cron 列在右侧，默认视口只看得见
  「站点 / 登录态」→ 截图前 `window.scrollTo(document.body.scrollWidth, window.scrollY)` 滚到底，
  才能截到 cron 列与「操作」列。

留档见 `docs/reviews/T28-price-table-ui.md` §1 / §4 与 `docs/reviews/T29-cache-write-tiered-pricing.md` §1 / §5。

## 与其它事实的关系

- **Tauri IPC 的入参 / 返回体命名规则**（入参 camelCase、返回体 snake_case）**不在本技能**——
  口径唯一载体是 **02 §8.3.1「IPC 调用约定」**。
- 本技能只管**怎么把真机点起来**；验收结论仍按 AGENT.md §6-2 写进 `docs/reviews/<任务号>-*.md`。
