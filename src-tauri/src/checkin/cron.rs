//! cron 表达式与"应跑"判定（T17；02 §7.2.1 §1–§2）。
//!
//! - 解析用 `cron` crate（02 §7.2 指定），**按本地时区**解释（`chrono::Local`）；
//! - `last_due_at` = **最近一次应触发时刻（≤ now）**——调度与补签都用它。
//!
//! ⚠ 2026-12-14：原先还有 `CronShape`（把 cron 映射成 Windows 计划任务 / macOS launchd
//! 的频率），**随系统兜底移除一并删掉**（它只服务于那个映射，02 §7.2.1 §4）。

use std::str::FromStr;
use std::time::Duration;

use chrono::{DateTime, Local, Timelike};
use cron::Schedule;

/// 解析 cron 表达式。
///
/// **字段口径**：用户写**经典 5 字段**（分 时 日 月 周）；`cron` crate 0.12 用的是
/// **6 字段**（秒 分 时 日 月 周 [年]）——这里做一层归一化：
/// 5 字段 → 前面补一个 `0`（秒）；6 / 7 字段原样交给 crate 解析。
pub fn parse(expr: &str) -> Result<Schedule, String> {
    let normalized = normalize(expr)?;
    Schedule::from_str(&normalized).map_err(|err| format!("cron 表达式不合法：{err}"))
}

/// 归一化：5 字段补秒位；字段数不对直接报错。
fn normalize(expr: &str) -> Result<String, String> {
    let fields: Vec<&str> = expr.split_whitespace().collect();
    match fields.len() {
        5 => Ok(format!("0 {}", fields.join(" "))),
        6 | 7 => Ok(fields.join(" ")),
        other => Err(format!(
            "cron 表达式不合法：必须是 5~7 个字段（分 时 日 月 周），实际 {other} 个"
        )),
    }
}

/// 最近一次应触发时刻（≤ `now`）。
///
/// 算法：从 `now` 往回扫窗口，窗口内**没有**命中点就把窗口放大（1 小时 → 1 天 → 7 天 → …），
/// 找到命中点后取**最后一个 ≤ now** 的命中（迭代器有序，撞到 > now 就停）。
///
/// 这样既不依赖 `cron` crate 的"上一次"语义（它只给未来的），也不用逐分钟暴力回溯。
pub fn last_due_at(schedule: &Schedule, now: DateTime<Local>) -> Option<DateTime<Local>> {
    const WINDOWS_MINUTES: [i64; 6] = [
        60,        // 1 小时
        60 * 24,   // 1 天
        60 * 7 * 24,
        60 * 31 * 24,
        60 * 366 * 24,
        60 * 366 * 24 * 10,
    ];
    for minutes in WINDOWS_MINUTES {
        let start = now - Duration::from_secs((minutes * 60) as u64);
        let mut last: Option<DateTime<Local>> = None;
        for occurrence in schedule.after(&start) {
            if occurrence > now {
                break;
            }
            last = Some(occurrence);
        }
        if last.is_some() {
            return last;
        }
    }
    None
}

/// 下一次应触发时刻（> `now`）。
pub fn next_due_at(schedule: &Schedule, now: DateTime<Local>) -> Option<DateTime<Local>> {
    schedule.after(&now).next()
}

/// 当前分钟是否命中（用于"到点就跑"的精确判断）。
pub fn matches_now(schedule: &Schedule, now: DateTime<Local>) -> bool {
    let truncated = now
        .with_second(0)
        .and_then(|value| value.with_nanosecond(0));
    match truncated {
        Some(minute) => schedule.includes(minute),
        None => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    /// 构造一个本地时区的 DateTime（测试用）。
    fn at(year: i32, month: u32, day: u32, hour: u32, minute: u32) -> DateTime<Local> {
        chrono::Local
            .with_ymd_and_hms(year, month, day, hour, minute, 0)
            .single()
            .expect("时间应合法")
    }

    #[test]
    fn daily_expression_has_a_due_time_today() {
        let schedule = parse("0 9 * * *").expect("应能解析");
        let now = at(2026, 11, 27, 10, 30);
        let due = last_due_at(&schedule, now).expect("应有应触发时刻");
        assert_eq!(due, at(2026, 11, 27, 9, 0), "今天 09:00 已过");
    }

    #[test]
    fn due_time_is_yesterday_when_today_has_not_reached_it() {
        let schedule = parse("0 9 * * *").expect("应能解析");
        let now = at(2026, 11, 27, 8, 30);
        let due = last_due_at(&schedule, now).expect("应有应触发时刻");
        assert_eq!(due, at(2026, 11, 26, 9, 0), "今天还没到 09:00 → 昨天");
    }

    #[test]
    fn monthly_expression_expands_the_lookback_window() {
        // 每月 1 号 09:00：11 月 27 日的最近一次是 11 月 1 日
        let schedule = parse("0 9 1 * *").expect("应能解析");
        let now = at(2026, 11, 27, 10, 0);
        let due = last_due_at(&schedule, now).expect("应有应触发时刻");
        assert_eq!(due, at(2026, 11, 1, 9, 0));
    }

    #[test]
    fn every_minute_expression_hits_the_current_minute() {
        let schedule = parse("* * * * *").expect("应能解析");
        let now = at(2026, 11, 27, 10, 30);
        let due = last_due_at(&schedule, now).expect("应有应触发时刻");
        assert_eq!(due, at(2026, 11, 27, 10, 30));
        assert!(matches_now(&schedule, now));
    }

    #[test]
    fn next_due_time_is_in_the_future() {
        let schedule = parse("0 9 * * *").expect("应能解析");
        let now = at(2026, 11, 27, 8, 30);
        let next = next_due_at(&schedule, now).expect("应有下次");
        assert_eq!(next, at(2026, 11, 27, 9, 0));
    }

    #[test]
    fn invalid_expressions_are_rejected_with_a_readable_message() {
        assert!(parse("").is_err());
        let err = parse("not a cron").unwrap_err();
        assert!(err.contains("不合法"), "{err}");
    }

    #[test]
    fn five_field_expressions_are_normalized_with_zero_seconds() {
        assert!(parse("0 9 * * *").is_ok());
        assert!(parse("*/15 * * * *").is_ok());
        // 字段数不对 → 明确报错
        let err = parse("0 9 *").unwrap_err();
        assert!(err.contains("5~7"), "{err}");
    }
}
