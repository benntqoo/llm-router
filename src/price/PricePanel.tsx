import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

import Modal from "../ui/Modal";
import { microsToYuan, yuanToMicros } from "./format";
import type { PriceEntry, PricePreview } from "./types";

/** 一行编辑态的 key（`(provider, model_pattern)` 唯一）。 */
function rowKey(provider: string, pattern: string): string {
  return JSON.stringify([provider, pattern]);
}

/** 新增一行的空表单。 */
function emptyDraft() {
  return { provider: "", pattern: "", input: "", output: "", cache: "" };
}

/**
 * 价目表面板（T28；02 §8.3.1）。
 *
 * 三件事：
 * 1. **看**：按 provider 分组列出价目（单价单位 = 元 / 1M tokens）；
 * 2. **改**：行内改三档单价 → 保存后**立即重算该渠道的历史成本**，并回执「已重算 N 行」；
 * 3. **试算**：填模型名 → 看**命中了哪条 pattern**（没命中 = 成本未知，不是 ¥0）。
 *
 * 后端 5 个 `price_*` IPC 是 T13 就有的（T28 之前前端一个都没调）。
 * **前端不自己复刻匹配规则** —— 命中哪条由 `price_preview` 一并返回（口径 2）。
 */
export default function PricePanel() {
  const [rows, setRows] = useState<PriceEntry[]>([]);
  const [providerFilter, setProviderFilter] = useState("");
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(emptyDraft());
  const [deleting, setDeleting] = useState<PriceEntry | null>(null);
  const [calc, setCalc] = useState({
    provider: "",
    model: "",
    prompt: "1000",
    completion: "1000",
    cache: "0",
  });
  const [preview, setPreview] = useState<PricePreview | null>(null);
  const [previewMiss, setPreviewMiss] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const list = await invoke<PriceEntry[]>("price_list");
      setRows(list);
    } catch (err) {
      setError(`读取价目表失败：${String(err)}`);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const providers = useMemo(
    () => Array.from(new Set(rows.map((row) => row.provider))).sort(),
    [rows],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (providerFilter && row.provider !== providerFilter) {
        return false;
      }
      if (needle && !row.model_pattern.toLowerCase().includes(needle)) {
        return false;
      }
      return true;
    });
  }, [rows, providerFilter, query]);

  /** 按 provider 分组（组内保持库里的顺序）。 */
  const groups = useMemo(() => {
    const map = new Map<string, PriceEntry[]>();
    for (const row of visible) {
      const bucket = map.get(row.provider);
      if (bucket) {
        bucket.push(row);
      } else {
        map.set(row.provider, [row]);
      }
    }
    return Array.from(map.entries());
  }, [visible]);

  /** 某行当前的编辑值（元）；没编辑过就用库里的值回填。 */
  const draftOf = (row: PriceEntry): string[] =>
    drafts[rowKey(row.provider, row.model_pattern)] ?? [
      microsToYuan(row.input_per_1m),
      microsToYuan(row.output_per_1m),
      microsToYuan(row.cache_read_per_1m),
    ];

  const setDraftValue = (row: PriceEntry, index: number, value: string) => {
    const key = rowKey(row.provider, row.model_pattern);
    setDrafts((prev) => {
      const next = { ...prev };
      const current = next[key] ?? draftOf(row);
      const updated = [...current];
      updated[index] = value;
      next[key] = updated;
      return next;
    });
  };

  const clearDraft = (row: PriceEntry) => {
    const key = rowKey(row.provider, row.model_pattern);
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  /** 三档单价 → micros；任一档非法就返回 null（**前端拦一道，后端也拒**）。 */
  const parseTriple = (values: string[]): number[] | null => {
    const parsed = values.map((value) => yuanToMicros(value));
    if (parsed.some((value) => value === null)) {
      return null;
    }
    return parsed as number[];
  };

  const save = async (row: PriceEntry) => {
    setError(null);
    setNotice(null);
    const parsed = parseTriple(draftOf(row));
    if (!parsed) {
      setError("单价必须是非负数字（最多 6 位小数）");
      return;
    }
    setBusy(true);
    try {
      const recomputed = await invoke<number>("price_upsert", {
        provider: row.provider,
        modelPattern: row.model_pattern,
        inputPer1m: parsed[0],
        outputPer1m: parsed[1],
        cacheReadPer1m: parsed[2],
      });
      setNotice(
        `已保存「${row.provider} / ${row.model_pattern}」——已重算 ${recomputed} 行历史成本。`,
      );
      clearDraft(row);
      await refresh();
    } catch (err) {
      setError(`保存失败：${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setError(null);
    setNotice(null);
    const provider = draft.provider.trim();
    const pattern = draft.pattern.trim();
    if (!provider || !pattern) {
      setError("provider 与 model_pattern 都不能为空");
      return;
    }
    const parsed = parseTriple([draft.input, draft.output, draft.cache]);
    if (!parsed) {
      setError("单价必须是非负数字（最多 6 位小数）");
      return;
    }
    setBusy(true);
    try {
      const recomputed = await invoke<number>("price_upsert", {
        provider,
        modelPattern: pattern,
        inputPer1m: parsed[0],
        outputPer1m: parsed[1],
        cacheReadPer1m: parsed[2],
      });
      setNotice(
        `已保存「${provider} / ${pattern}」——已重算 ${recomputed} 行历史成本。`,
      );
      setDraft(emptyDraft());
      setAdding(false);
      await refresh();
    } catch (err) {
      setError(`保存失败：${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: PriceEntry) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await invoke<boolean>("price_delete", {
        provider: row.provider,
        modelPattern: row.model_pattern,
      });
      setNotice(
        `已删除「${row.provider} / ${row.model_pattern}」——该渠道历史成本已重算，` +
          `没命中价目的行现在显示「未知」（不是 ¥0）。`,
      );
      setDeleting(null);
      await refresh();
    } catch (err) {
      setError(`删除失败：${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const runPreview = async () => {
    setError(null);
    setPreview(null);
    setPreviewMiss(false);
    const provider = calc.provider.trim();
    const model = calc.model.trim();
    if (!provider || !model) {
      setError("试算要填 provider 与模型名");
      return;
    }
    const prompt = Number.parseInt(calc.prompt, 10);
    const completion = Number.parseInt(calc.completion, 10);
    const cache = Number.parseInt(calc.cache, 10);
    if (
      !Number.isFinite(prompt) ||
      !Number.isFinite(completion) ||
      !Number.isFinite(cache) ||
      prompt < 0 ||
      completion < 0 ||
      cache < 0
    ) {
      setError("token 数必须是非负整数");
      return;
    }
    try {
      const result = await invoke<PricePreview | null>("price_preview", {
        provider,
        model,
        promptTokens: prompt,
        completionTokens: completion,
        cacheReadTokens: cache,
        cacheWriteTokens: 0,
      });
      if (result) {
        setPreview(result);
      } else {
        setPreviewMiss(true);
      }
    } catch (err) {
      setError(`试算失败：${String(err)}`);
    }
  };

  return (
    <section className="card">
      <h2>价目表</h2>
      <p className="muted">
        单价单位：<strong>元 / 1M tokens</strong>。本表以元计价（按 USD 计价的渠道请自行折算后填）；
        <code>0</code> = 该档不计费；<code>*</code> 是通配符，不含 <code>*</code> 即精确匹配 ——
        模型名拼错就永远命不中（成本显示「未知」）。改价会立即重算该渠道的历史成本。
      </p>

      <div className="row-inline">
        <select
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
        >
          <option value="">全部 provider（{providers.length}）</option>
          {providers.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <input
          type="text"
          placeholder="按模型名筛选"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" onClick={() => setAdding((v) => !v)}>
          {adding ? "收起新增" : "新增一行"}
        </button>
        <span className="sep" />
        <span className="muted">{visible.length} / {rows.length} 行</span>
      </div>

      {adding && (
        <div className="field block">
          <h3>新增一行</h3>
          <div className="row-inline">
            <input
              type="text"
              placeholder="provider（如 kimi）"
              value={draft.provider}
              onChange={(e) => setDraft({ ...draft, provider: e.target.value })}
            />
            <input
              type="text"
              placeholder="model_pattern（如 kimi-k3.1-pro 或 kimi-*）"
              value={draft.pattern}
              onChange={(e) => setDraft({ ...draft, pattern: e.target.value })}
            />
          </div>
          <div className="row-inline">
            <input
              type="text"
              placeholder="输入价（元）"
              value={draft.input}
              onChange={(e) => setDraft({ ...draft, input: e.target.value })}
            />
            <input
              type="text"
              placeholder="输出价（元）"
              value={draft.output}
              onChange={(e) => setDraft({ ...draft, output: e.target.value })}
            />
            <input
              type="text"
              placeholder="缓存命中价（元）"
              value={draft.cache}
              onChange={(e) => setDraft({ ...draft, cache: e.target.value })}
            />
            <button type="button" disabled={busy} onClick={() => void create()}>
              保存
            </button>
          </div>
        </div>
      )}

      {groups.map(([provider, group]) => (
        <div key={provider} className="field block">
          <h3>
            {provider} <span className="muted">（{group.length} 行）</span>
          </h3>
          <table className="price-table">
            <thead>
              <tr>
                <th>model_pattern</th>
                <th>输入（元 / 1M）</th>
                <th>输出（元 / 1M）</th>
                <th>缓存命中（元 / 1M）</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {group.map((row) => {
                const values = draftOf(row);
                const edited = drafts[rowKey(row.provider, row.model_pattern)] !== undefined;
                return (
                  <tr key={rowKey(row.provider, row.model_pattern)}>
                    <td>
                      <code>{row.model_pattern}</code>
                    </td>
                    <td>
                      <input
                        type="text"
                        value={values[0]}
                        onChange={(e) => setDraftValue(row, 0, e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={values[1]}
                        onChange={(e) => setDraftValue(row, 1, e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        value={values[2]}
                        onChange={(e) => setDraftValue(row, 2, e.target.value)}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        disabled={busy || !edited}
                        onClick={() => void save(row)}
                      >
                        保存
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDeleting(row)}
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}

      {groups.length === 0 && (
        <p className="muted">没有匹配的价目行（换个筛选条件，或新增一行）。</p>
      )}

      <div className="field block">
        <h3>试算</h3>
        <p className="muted">
          看某个模型名到底命中了<strong>哪条 pattern</strong>（命中哪条就按哪条计价；
          没命中 = 成本未知，不是 ¥0）。
        </p>
        <div className="row-inline">
          <input
            type="text"
            list="price-providers"
            placeholder="provider"
            value={calc.provider}
            onChange={(e) => setCalc({ ...calc, provider: e.target.value })}
          />
          <input
            type="text"
            placeholder="模型名"
            value={calc.model}
            onChange={(e) => setCalc({ ...calc, model: e.target.value })}
          />
          <input
            type="text"
            placeholder="输入 token"
            value={calc.prompt}
            onChange={(e) => setCalc({ ...calc, prompt: e.target.value })}
          />
          <input
            type="text"
            placeholder="输出 token"
            value={calc.completion}
            onChange={(e) => setCalc({ ...calc, completion: e.target.value })}
          />
          <input
            type="text"
            placeholder="缓存命中 token"
            value={calc.cache}
            onChange={(e) => setCalc({ ...calc, cache: e.target.value })}
          />
          <button type="button" onClick={() => void runPreview()}>
            试算
          </button>
        </div>
        <datalist id="price-providers">
          {providers.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
        {preview && (
          <p className="ok">
            命中 <code>{preview.entry.model_pattern}</code>（
            {preview.entry.provider}）→ 成本 ¥
            {(preview.cost_micros / 1_000_000).toFixed(6).replace(/0+$/, "").replace(/\.$/, "")}
          </p>
        )}
        {previewMiss && (
          <p className="error">
            没命中任何价目行 → 成本未知（该行会显示「未知」，不是 ¥0）。
          </p>
        )}
      </div>

      {notice && <p className="ok">{notice}</p>}
      {error && <p className="error">{error}</p>}

      {deleting && (
        <Modal
          title="确认删除这一行价目？"
          onClose={() => setDeleting(null)}
          footer={
            <>
              <button type="button" onClick={() => setDeleting(null)}>
                取消
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove(deleting)}
              >
                确认删除
              </button>
            </>
          }
        >
          <p>
            删掉「{deleting.provider} / {deleting.model_pattern}」后，该渠道的历史成本会重算，
            没命中价目的行会变成「未知」（不是 ¥0）。
          </p>
        </Modal>
      )}
    </section>
  );
}
