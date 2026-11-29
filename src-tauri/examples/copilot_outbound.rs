//! 真机验收工具：Copilot 出站适配（T21；02 §6.2.2）+ **实测矩阵补格**（T10 §10.1 第 8 列）。
//!
//! 做八件事（**全程真实上游**）：
//! ① 报告 Copilot 渠道状态（出站域名 / 是否启用 / 已有模型数）；
//! ② 确认真实的 Copilot token（**不回显**）并打印到期时刻；
//! ③ **真实拉一次模型目录**（`GET {api}/models`）→ 打印收录结果并落库；
//! ④ 打印**真实构造出来的出站请求**（URL + R-6 头；`Authorization` 打码）；
//! ⑤ **经真网关发一次流式对话**（渠道**临时打开** → 测完**恢复原状**）；
//! ⑤' **经真网关发一次非流式对话**（实测矩阵「非流式 chat」格）。
//! ⑥ **`tool_calls` 实测**（实测矩阵第 8 列）——body 带 `tools`（OpenAI function schema）
//!    → 判上游是否回 `choices[0].message.tool_calls`（**回空也是结论**，不重试不换模型不猜）。
//! ⑦ **多轮上下文实测**（实测矩阵第 8 列）——`messages` 带**历史**（user → assistant → user）
//!    → 判模型能否引用第一轮的内容（**能引用 = 通过**；答不出 = 未通过，如实记录）。
//!
//! **安全边界（AGENT.md §5.3）**：终端**不回显任何 token**——只打印模型目录、
//! 出站头（Authorization 打码）与对话内容。
//!
//! **为什么临时打开渠道**：启用开关与 ToS 确认弹窗属 **T24**（本卡不提供产品入口），
//! 而「经网关流式对话成功」这条判据要求渠道是通的 → 这里**直接改库**打开、测完**改回**。
//!
//! 用法：
//!
//! ```powershell
//! cargo run --example copilot_outbound
//! ```
//!
//! 默认写**真机库**（`%APPDATA%\llm-router`）；可用 `LLMR_STORE_PATH` / `LLMR_VAULT_PATH` 覆盖。

use std::sync::{Arc, RwLock};

use axum::http::HeaderMap;
use http_body_util::BodyExt;
use llm_router_lib::gateway::circuit::CircuitBreaker;
use llm_router_lib::gateway::fallback::Forwarder;
use llm_router_lib::gateway::inbound::openai::parse_chat_request;
use llm_router_lib::gateway::outbound::{OutboundClient, StreamUsageDowngrades};
use llm_router_lib::gateway::router::AliasRouter;
use llm_router_lib::gateway::usage::CharRatioEstimator;
use llm_router_lib::providers::adapter::{CallContext, OpenAIRequest, ProviderAdapter};
use llm_router_lib::providers::copilot::{self, CopilotSession};
use llm_router_lib::providers::oauth::copilot as oauth_copilot;
use llm_router_lib::providers::{config_from_row, AdapterDeps, ChannelRow};
use llm_router_lib::store::channels::{sync_models_from_catalog, CatalogModel, OAUTH_PROVIDER};
use llm_router_lib::store::usage::StoreUsageSink;
use llm_router_lib::store::Store;
use llm_router_lib::vault::Vault;

/// 出错时的统一出口（**不回显任何凭据**）。
fn fail(message: impl std::fmt::Display) -> ! {
    eprintln!("{message}");
    std::process::exit(1);
}

/// 回读渠道行（拿到 `meta_json` 原文）。
fn load_channel(store: &Store, id: &str) -> ChannelRow {
    store
        .with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, name, kind, provider, base_url, meta_json FROM channel WHERE id = ?1",
            )?;
            let row = stmt.query_row([id], |r| {
                Ok(ChannelRow {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    kind: r.get(2)?,
                    provider: r.get(3)?,
                    base_url: r.get(4)?,
                    meta_json: r.get(5)?,
                })
            })?;
            Ok(row)
        })
        .unwrap_or_else(|err| fail(format!("回读渠道失败：{err}")))
}

/// 渠道是否启用。
fn channel_enabled(store: &Store, id: &str) -> bool {
    store
        .with_conn(|conn| {
            let value: i64 = conn.query_row(
                "SELECT enabled FROM channel WHERE id = ?1",
                [id],
                |row| row.get(0),
            )?;
            Ok(value != 0)
        })
        .unwrap_or_else(|err| fail(format!("查渠道启用状态失败：{err}")))
}

/// 设置渠道启用状态。
fn set_enabled(store: &Store, id: &str, enabled: bool) {
    store
        .with_conn(|conn| {
            conn.execute(
                "UPDATE channel SET enabled = ?2 WHERE id = ?1",
                rusqlite::params![id, if enabled { 1 } else { 0 }],
            )?;
            Ok(())
        })
        .unwrap_or_else(|err| fail(format!("设置渠道启用状态失败：{err}")));
}

/// 渠道启用的**恢复守卫**。
///
/// **为什么需要它**：真机验收会把渠道**临时打开**（启用开关与 ToS 弹窗属 T24），
/// 测完必须**改回原状**——否则用户的渠道就停在"已启用"（违反 AGENT.md §5.5
/// 「反代默认关闭」）。用 `Drop` 兜底：**任何**退出路径（含 panic）都会还原。
///
/// （注意：`std::process::exit` **不跑析构** → 所以本文件里 `exit` 只出现在
/// `run()` 返回**之后**，守卫那时已经 Drop 过了。）
struct EnabledGuard<'a> {
    /// 数据层。
    store: &'a Store,
    /// 渠道 id。
    channel_id: &'a str,
    /// 原状态（`true` = 本来就是开的 → 不用还原）。
    original: bool,
    /// 本次是否真的动过。
    touched: bool,
}

impl Drop for EnabledGuard<'_> {
    fn drop(&mut self) {
        if self.touched && !self.original {
            let _ = set_enabled(self.store, self.channel_id, false);
        }
    }
}

#[tokio::main]
async fn main() {
    let code = run().await;
    std::process::exit(code);
}

/// 真机验收主体（返回进程退出码）。
async fn run() -> i32 {
    // ── 打开真机库与保险库 ──
    let store = match Store::open(llm_router_lib::store::default_db_path()) {
        Ok(store) => Arc::new(store),
        Err(err) => fail(format!("打开数据库失败：{err}")),
    };
    let vault = match Vault::open(
        Arc::clone(&store),
        llm_router_lib::vault::default_vault_path(),
        None,
    ) {
        Ok(vault) => Arc::new(RwLock::new(vault)),
        Err(err) => fail(format!("打开保险库失败：{err}")),
    };
    let session = CopilotSession::production(Arc::clone(&vault));

    // ── ① 渠道状态 ──
    let channels = llm_router_lib::store::channels::list_channels(&store)
        .unwrap_or_else(|err| fail(format!("列渠道失败：{err}")));
    let Some(channel) = channels
        .into_iter()
        .find(|row| row.provider == OAUTH_PROVIDER)
    else {
        fail("真机库里没有 Copilot 渠道——先跑 `cargo run --example copilot_authorize` 做一次设备授权。");
    };
    let channel_id = channel.id.clone();
    println!("① Copilot 渠道");
    println!("   id：{channel_id}");
    println!("   出站域名：{}", channel.base_url);
    println!("   已启用：{}", channel.enabled);
    println!("   已有模型数：{}", channel.models.len());

    // ── ② 确认真实 token（**不回显**）──
    let token = oauth_copilot::ensure_token(
        &session.endpoints,
        &session.vault,
        &channel_id,
        &session.cache,
    )
    .await
    .unwrap_or_else(|err| fail(format!("取 Copilot token 失败：{err}")));
    println!("② Copilot token 已就绪（**不回显**）");
    println!("   到期时刻（Unix 秒）：{}", token.expires_at);
    println!("   本次用的出站域名：{}", token.api_base);

    // ── ③ 真实模型目录 ──
    println!("③ 模型目录（真实上游）");
    let raw = copilot::fetch_models_raw(&session, &channel_id)
        .await
        .unwrap_or_else(|err| fail(format!("拉模型目录失败：{err}")));
    // **原始字段**（排障用：核对上游到底给了哪些字段——决定收录口径）
    if let Ok(value) = serde_json::from_str::<serde_json::Value>(&raw) {
        if let Some(data) = value.get("data").and_then(|item| item.as_array()) {
            println!("   原始条目共 {} 个；逐条关键字段：", data.len());
            for item in data.iter().take(60) {
                let id = item.get("id").and_then(|v| v.as_str()).unwrap_or("?");
                let kind = item
                    .get("capabilities")
                    .and_then(|c| c.get("type"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("-");
                let endpoints = item
                    .get("supported_endpoints")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|v| v.as_str())
                            .collect::<Vec<_>>()
                            .join("/")
                    })
                    .unwrap_or_else(|| "-".to_string());
                let policy = item
                    .get("policy")
                    .and_then(|p| p.get("state"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("-");
                println!("   - {id}｜type={kind}｜endpoints={endpoints}｜policy={policy}");
            }
        }
    }
    let models = copilot::parse_models(&raw)
        .unwrap_or_else(|err| fail(format!("解析模型目录失败：{err}")));
    println!("   收录 {} 个模型（只收 chat 端点 + 策略启用的）", models.len());
    for model in models.iter().take(12) {
        println!(
            "   - {}（{}）上下文 {:?} / 工具调用 {:?}",
            model.id, model.name, model.context_len, model.supports_tool_calls
        );
    }
    let entries: Vec<CatalogModel> = models
        .iter()
        .map(|model| CatalogModel {
            alias: model.id.clone(),
            upstream_id: model.id.clone(),
            context_len: model.context_len,
        })
        .collect();
    let report = sync_models_from_catalog(&store, &channel_id, &entries)
        .unwrap_or_else(|err| fail(format!("模型目录落库失败：{err}")));
    println!(
        "   落库：新增 {} / 更新 {} / 禁用 {} / 跳过 {:?}",
        report.added.len(),
        report.updated.len(),
        report.disabled.len(),
        report.skipped
    );

    // ── ④ 真实出站请求（Authorization 打码）──
    // 演示模型：优先 `gpt-4o` 家族（真机实测能正常对话），否则取目录第一个
    let first_model = models
        .iter()
        .find(|model| model.id.starts_with("gpt-4o"))
        .or_else(|| models.first())
        .unwrap_or_else(|| fail("模型目录为空——无法继续。"));
    let row = load_channel(&store, &channel_id);
    let config = config_from_row(&row).unwrap_or_else(|err| fail(format!("构造渠道配置失败：{err}")));
    let adapter = copilot::CopilotAdapter::new(session.clone());
    let call = adapter
        .complete(
            &CallContext {
                channel: config,
                upstream_model: first_model.id.clone(),
                credential: None,
            },
            OpenAIRequest {
                body: serde_json::json!({
                    "model": first_model.id,
                    "messages": [{"role": "user", "content": "hi"}],
                    "stream": true
                }),
                stream: true,
                inbound_headers: None,
            },
        )
        .await
        .unwrap_or_else(|err| fail(format!("构造出站请求失败：{err}")));
    println!("④ 出站请求（真实构造）");
    println!("   URL：{}", call.url);
    for (name, value) in call.headers.iter() {
        let text = value.to_str().unwrap_or_default();
        if name.as_str() == "authorization" {
            println!("   {name}: Bearer ***（已打码）");
        } else {
            println!("   {name}: {text}");
        }
    }

    // ── ⑤ 经真网关发一次流式对话 ──
    let alias = first_model.id.clone();
    let originally_enabled = channel_enabled(&store, &channel_id);
    // 守卫：任何退出路径都会把渠道**改回原状**
    let mut guard = EnabledGuard {
        store: &store,
        channel_id: &channel_id,
        original: originally_enabled,
        touched: false,
    };
    if !originally_enabled {
        println!("⑤ 临时打开渠道做真机对话（测完恢复原状；启用开关属 T24）");
        set_enabled(&store, &channel_id, true);
        guard.touched = true;
    }
    let result = run_chat(&store, &session, &alias, true).await;
    match result {
        Ok((frames, content, _raw)) => {
            println!("⑤ 经网关流式对话：**成功**");
            println!("   别名：{alias}");
            println!("   SSE 帧数：{frames}");
            println!("   上游回话：{}", truncate(content.trim(), 300));
            // 落库证据：`usage_log` 里应有一行这条请求
            if let Some(row) = last_usage(&store, &channel_id) {
                println!("   usage_log：{row}");
            }
        }
        Err(err) => {
            println!("⑤ 经网关流式对话：**失败**");
            println!("   {err}");
            // **不**在这里 `process::exit`——守卫还没 Drop，渠道会停在开启态。
            // 返回退出码即可：`run()` 返回时守卫先 Drop（还原渠道），再由 `main` 退出。
            return 1;
        }
    }

    // ── ⑤' 非流式一次（实测矩阵第 8 列的「非流式 chat」格）──
    match run_chat(&store, &session, &alias, false).await {
        Ok((_frames, content, raw)) => {
            println!("⑤' 经网关非流式对话：**成功**");
            println!("   上游回话：{}", truncate(content.trim(), 200));
            println!("   回包片段：{}", truncate(raw.trim(), 200));
        }
        Err(err) => {
            println!("⑤' 经网关非流式对话：**失败**");
            println!("   {err}");
            return 1;
        }
    }

    // ── ⑥ tool_calls 实测（实测矩阵第 8 列）──
    //
    // 判据：body 带 `tools`（OpenAI function schema）→ 上游回
    // `choices[0].message.tool_calls`（数组，含 `function.name` + `function.arguments`）。
    //
    // **口径**：回空**也是结论**（说明该模型/上游当前不回工具调用），
    // **不重试、不换模型、不猜** —— 记录真实形状即可。
    println!("⑥ tool_calls 实测（body 带 tools）");
    let tool_result = run_chat_with_body(&store, &session, &alias, |model| {
        serde_json::json!({
            "model": model,
            "messages": [{
                "role": "user",
                "content": "请调用 get_weather 工具查询北京的天气。"
            }],
            "tools": [{
                "type": "function",
                "function": {
                    "name": "get_weather",
                    "description": "查询指定城市的当前天气",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "city": {"type": "string", "description": "城市名"}
                        },
                        "required": ["city"]
                    }
                }
            }],
            "tool_choice": "auto",
            "stream": false
        })
    })
    .await;
    match tool_result {
        Ok((_frames, content, raw)) => {
            println!("   请求已发出：tools（1 个 function）+ tool_choice=auto");
            match serde_json::from_str::<serde_json::Value>(raw.trim()) {
                Ok(value) => {
                    let calls = value["choices"][0]["message"]["tool_calls"]
                        .as_array()
                        .cloned()
                        .unwrap_or_default();
                    println!("   上游回 tool_calls 条数：{}", calls.len());
                    for call in calls.iter().take(3) {
                        let name = call["function"]["name"].as_str().unwrap_or("?");
                        let args = call["function"]["arguments"]
                            .as_str()
                            .unwrap_or("<非字符串>")
                            .to_string();
                        println!("   - function.name={name}｜arguments={}", truncate(&args, 200));
                    }
                    if calls.is_empty() {
                        // **没回 tool_calls 也是结论**——把真实回包形状记下来
                        println!("   （未回 tool_calls；正文回话：{}）", truncate(content.trim(), 160));
                        println!("   原始 message 片段：{}", truncate(
                            value["choices"][0]["message"].to_string().as_str(), 300));
                    } else {
                        println!("   finish_reason={:?}",
                            value["choices"][0]["finish_reason"]);
                    }
                }
                Err(err) => {
                    println!("   回包不是合法 JSON：{err}");
                    println!("   原文片段：{}", truncate(raw.trim(), 300));
                }
            }
        }
        Err(err) => {
            println!("⑥ tool_calls 实测：**失败**");
            println!("   {err}");
        }
    }

    // ── ⑦ 多轮上下文实测（实测矩阵第 8 列）──
    //
    // 判据：`messages` 带历史（user → assistant → user），第二轮问一个
    // **只有看第一轮才能答**的问题 → 模型答出第一轮的关键词 = 通过。
    //
    // 用「暗号」做判据（比「它记得吗」这类主观问法更硬）：
    // 第一轮让它记住一个自造词，第二轮问「那个词是什么」。
    println!("⑦ 多轮上下文实测（messages 带历史）");
    let marker = "紫罗兰七号";
    let turn1 = run_chat_with_body(&store, &session, &alias, |model| {
        serde_json::json!({
            "model": model,
            "messages": [{
                "role": "user",
                "content": format!("请记住这个词并原样复述，不要解释：{marker}")
            }],
            "stream": false
        })
    })
    .await;
    let mut history: Vec<serde_json::Value> = Vec::new();
    match turn1 {
        Ok((_frames, content, _raw)) => {
            let turn1_text = content.trim().to_string();
            println!("   第一轮回话：{}", truncate(&turn1_text, 160));
            history.push(serde_json::json!({
                "role": "user",
                "content": format!("请记住这个词并原样复述，不要解释：{marker}")
            }));
            history.push(serde_json::json!({
                "role": "assistant",
                "content": turn1_text
            }));
        }
        Err(err) => {
            println!("⑦ 多轮上下文实测：**第一轮就失败**");
            println!("   {err}");
            println!("   （多轮判据无法进行）");
        }
    }
    if !history.is_empty() {
        history.push(serde_json::json!({
            "role": "user",
            "content": "我刚才让你记的那个词是什么？只回答那个词本身。"
        }));
        let turn2 = run_chat_with_body(&store, &session, &alias, |model| {
            serde_json::json!({
                "model": model,
                "messages": history,
                "stream": false
            })
        })
        .await;
        match turn2 {
            Ok((_frames, content, _raw)) => {
                let answer = content.trim().to_string();
                let hit = answer.contains(marker);
                println!("   第二轮回话：{}", truncate(&answer, 200));
                println!(
                    "   判据（能否引用第一轮的「{marker}」）：{}",
                    if hit { "**通过**" } else { "**未通过**" }
                );
                if !hit {
                    println!("   （模型没引用第一轮的词 → 多轮上下文**未通过**，如实记录）");
                }
            }
            Err(err) => {
                println!("⑦ 多轮上下文实测：**第二轮失败**");
                println!("   {err}");
            }
        }
    }

    println!();
    println!("⑥⑦ 结束——上述结果即 02 §10.1 第 8 列「tool_calls」「多轮上下文」两格的实测证据。");
    0
}

/// 渠道最近一条 `usage_log`（**用量落库证据**）。
fn last_usage(store: &Store, channel_id: &str) -> Option<String> {
    store
        .with_conn(|conn| {
            let row = conn.query_row(
                "SELECT status, model_alias, upstream_model, prompt_tokens, completion_tokens,
                        estimated, duration_ms, error_kind
                 FROM usage_log WHERE channel_id = ?1 ORDER BY id DESC LIMIT 1",
                [channel_id],
                |row| {
                    Ok(format!(
                        "status={} alias={} upstream={} tokens={}/{} estimated={} 耗时={}ms error={:?}",
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, i64>(3)?,
                        row.get::<_, i64>(4)?,
                        row.get::<_, i64>(5)?,
                        row.get::<_, i64>(6)?,
                        row.get::<_, Option<String>>(7)?,
                    ))
                },
            );
            Ok(row.ok())
        })
        .unwrap_or(None)
}

/// 经真网关发一次流式对话，返回拼接后的文本。
async fn run_chat(
    store: &Arc<Store>,
    session: &CopilotSession,
    alias: &str,
    stream: bool,
) -> Result<(usize, String, String), String> {
    run_chat_with_body(store, session, alias, |model| {
        serde_json::json!({
            "model": model,
            "messages": [{"role": "user", "content": "用一句话介绍你自己"}],
            "stream": stream
        })
    })
    .await
}

/// 经真网关发一次对话，**body 由调用方给**（供矩阵补格复用同一条链路）。
///
/// 只改 `model` + 注入 `stream_options` 是网关侧的事（R-1 / R-4），
/// `tools` / 多轮 `messages` 都由本函数原样放进 body → **验证的是「改写器不破坏它们」**。
async fn run_chat_with_body(
    store: &Arc<Store>,
    session: &CopilotSession,
    alias: &str,
    build: impl Fn(&str) -> serde_json::Value,
) -> Result<(usize, String, String), String> {
    let router = AliasRouter::new(Arc::clone(store));
    let plan = router
        .resolve("t21-verify", alias)
        .await
        .map_err(|err| format!("路由解析失败：{err:?}"))?;
    let vault = Arc::clone(&session.vault);
    let forwarder = Forwarder::new(
        OutboundClient::new().map_err(|err| format!("构造出站客户端失败：{err}"))?,
        Arc::new(CircuitBreaker::new()),
        Arc::new(StreamUsageDowngrades::default()),
        vault,
        Arc::clone(store),
        Arc::new(StoreUsageSink::new(Arc::clone(store))),
        Arc::new(CharRatioEstimator),
    )
    .with_adapter_deps(AdapterDeps {
        copilot: session.clone(),
    });
    let request = parse_chat_request(build(alias))
        .map_err(|err| format!("构造请求失败：{err:?}"))?;
    let response = forwarder
        .forward(&plan, &request, &HeaderMap::new(), None)
        .await
        .map_err(|err| format!("网关转发失败：{err:?}"))?;
    if !response.status().is_success() {
        return Err(format!("网关返回 HTTP {}", response.status()));
    }
    let mut body = response.into_body();
    let mut raw = String::new();
    let mut content = String::new();
    let mut frames = 0usize;
    while let Some(frame) = body.frame().await {
        let frame = frame.map_err(|err| format!("读流失败：{err}"))?;
        let bytes = frame.into_data().unwrap_or_default();
        let chunk = String::from_utf8_lossy(&bytes).to_string();
        frames += 1;
        raw.push_str(&chunk);
        // 把 SSE 帧里的 `delta.content` 拼起来（**证据**：上游真的回话了）
        for line in chunk.lines() {
            let Some(payload) = line.strip_prefix("data: ") else {
                continue;
            };
            if payload.trim() == "[DONE]" {
                continue;
            }
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(payload) {
                if let Some(text) = value["choices"][0]["delta"]["content"].as_str() {
                    content.push_str(text);
                }
            }
        }
    }
    // 非流式：整包 JSON → `choices[0].message.content`
    if content.is_empty() {
        if let Ok(value) = serde_json::from_str::<serde_json::Value>(raw.trim()) {
            if let Some(text) = value["choices"][0]["message"]["content"].as_str() {
                content.push_str(text);
            }
        }
    }
    Ok((frames, content, raw))
}

/// 截断长文本。
fn truncate(text: &str, limit: usize) -> String {
    let chars: Vec<char> = text.chars().collect();
    if chars.len() <= limit {
        return text.to_string();
    }
    let mut out: String = chars[..limit].iter().collect();
    out.push('…');
    out
}
