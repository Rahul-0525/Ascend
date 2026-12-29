import type { Game, GameSession } from "../types";
import { formatPlaytime } from "./format";

export interface HeatmapCell {
  dateKey: string;
  label: string;
  seconds: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface PacingBucket {
  label: string;
  count: number;
}

export interface HeatmapMonthLabel {
  weekIndex: number;
  label: string;
}

export interface SessionAnalytics {
  longestSessionSeconds: number;
  avgSessionSeconds: number;
  velocityLabel: string;
  velocityValue: string;
  longestStreakDays: number;
  maxReturnGapDays: number;
  pacingBuckets: PacingBucket[];
  timeOfDayBadge: string;
  scheduleBadge: string;
  heatmapWeeks: HeatmapCell[][];
  heatmapMonthLabels: HeatmapMonthLabel[];
  heatmapRangeLabel: string;
  hasTimestampedSessions: boolean;
}

function toLocalDateKey(tsSeconds: number): string {
  const d = new Date(tsSeconds * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatReadableDate(date: Date): string {
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function computeSessionAnalytics(game: Game, sessions: GameSession[]): SessionAnalytics {
  const now = Math.floor(Date.now() / 1000);

  let longestSessionSeconds = 0;
  let totalSessionSeconds = 0;
  const pacingCounts = { short: 0, medium: 0, long: 0, marathon: 0 };
  for (const s of sessions) {
    const dur = Math.max(0, s.duration_seconds || Math.round((s.duration_minutes || 0) * 60));
    if (dur > longestSessionSeconds) longestSessionSeconds = dur;
    totalSessionSeconds += dur;
    if (dur < 1800) pacingCounts.short += 1;
    else if (dur < 5400) pacingCounts.medium += 1;
    else if (dur < 10800) pacingCounts.long += 1;
    else pacingCounts.marathon += 1;
  }
  const pacingBuckets: PacingBucket[] = [
    { label: "<30m", count: pacingCounts.short },
    { label: "30–90m", count: pacingCounts.medium },
    { label: "90m–3h", count: pacingCounts.long },
    { label: "3h+", count: pacingCounts.marathon },
  ];

  const avgSessionSeconds =
    sessions.length > 0
      ? Math.round(totalSessionSeconds / sessions.length)
      : game.launch_count > 0
        ? Math.round((game.playtime_seconds || 0) / game.launch_count)
        : 0;

  // Completion / Backlog Velocity
  let velocityLabel = "Active Span";
  let velocityValue = "—";
  if (game.status === "Completed" || game.status === "100%") {
    velocityLabel = "Completion";
    const start = game.first_played_at || game.created_at;
    const end = game.completed_at || game.status_changed_at || game.last_played_at || game.updated_at;
    if (start && end && end >= start) {
      const diffSec = end - start;
      if (diffSec < 43200) {
        velocityValue = "Finished in <1d";
      } else {
        const days = Math.max(1, Math.round(diffSec / 86400));
        velocityValue = `Finished in ${days} day${days === 1 ? "" : "s"}`;
      }
    } else {
      velocityValue = "Completed";
    }
  } else if (game.status === "Backlog" || game.status === "On Hold") {
    velocityLabel = game.status === "On Hold" ? "On Hold" : "Backlog Idle";
    const ref = game.last_played_at || game.status_changed_at || game.created_at || now;
    const idleDays = Math.max(0, Math.floor((now - ref) / 86400));
    velocityValue = idleDays === 0 ? "Active today" : `${idleDays}d untouched`;
  } else if (game.first_played_at) {
    velocityLabel = "Active Span";
    const spanDays = Math.max(1, Math.ceil((now - game.first_played_at) / 86400));
    velocityValue = `${spanDays} day${spanDays === 1 ? "" : "s"}`;
  } else {
    velocityLabel = "Status";
    velocityValue = game.status || "Backlog";
  }

  // Timestamped sessions for streaks, patterns, and heatmap
  const timestamped = sessions.filter((s) => s.started_at && s.started_at > 0);
  const hasTimestampedSessions = timestamped.length > 0;

  const dailySeconds = new Map<string, number>();
  let nightMinutes = 0;
  let eveningMinutes = 0;
  let daytimeMinutes = 0;
  let weekendMinutes = 0;
  let totalMinutes = 0;

  for (const s of timestamped) {
    const durSec = Math.max(60, s.duration_seconds || Math.round((s.duration_minutes || 0) * 60));
    const mins = durSec / 60;
    const key = toLocalDateKey(s.started_at);
    dailySeconds.set(key, (dailySeconds.get(key) || 0) + durSec);

    const d = new Date(s.started_at * 1000);
    const hour = d.getHours();
    const dow = d.getDay();

    if (hour >= 22 || hour < 4) nightMinutes += mins;
    else if (hour >= 18 && hour < 22) eveningMinutes += mins;
    else daytimeMinutes += mins;

    if (dow === 0 || dow === 6) weekendMinutes += mins;
    totalMinutes += mins;
  }

  // Longest daily streak & max return gap
  let longestStreakDays = 0;
  let maxReturnGapDays = 0;
  if (dailySeconds.size > 0) {
    const sortedDays = Array.from(dailySeconds.keys()).sort();
    let currentRun = 1;
    longestStreakDays = 1;
    for (let i = 1; i < sortedDays.length; i++) {
      const prev = new Date(`${sortedDays[i - 1]}T12:00:00`);
      const curr = new Date(`${sortedDays[i]}T12:00:00`);
      const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86400000);
      if (diffDays > maxReturnGapDays) maxReturnGapDays = diffDays;
      if (diffDays === 1) {
        currentRun += 1;
        if (currentRun > longestStreakDays) longestStreakDays = currentRun;
      } else if (diffDays > 1) {
        currentRun = 1;
      }
    }
  }

  // Time-of-day badge (>50% rule)
  let timeOfDayBadge = "No sessions yet";
  if (totalMinutes > 0) {
    if (nightMinutes / totalMinutes > 0.5) timeOfDayBadge = "Night Owl";
    else if (eveningMinutes / totalMinutes > 0.5) timeOfDayBadge = "Evening Player";
    else if (daytimeMinutes / totalMinutes > 0.5) timeOfDayBadge = "Daytime";
    else timeOfDayBadge = "Balanced Hours";
  }

  // Schedule preference (>60% Sat-Sun rule)
  let scheduleBadge = "Steady Daily";
  if (totalMinutes > 0) {
    scheduleBadge = weekendMinutes / totalMinutes > 0.6 ? "Weekend Warrior" : "Steady Daily";
  } else {
    scheduleBadge = "No schedule data";
  }

  // Build 26-week (6-month) GitHub-style heatmap aligned to Sunday -> Saturday
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const totalWeeks = 26;
  const currentSunday = new Date(today);
  currentSunday.setDate(today.getDate() - today.getDay());
  const startDate = new Date(currentSunday);
  startDate.setDate(currentSunday.getDate() - (totalWeeks - 1) * 7);

  const heatmapWeeks: HeatmapCell[][] = [];
  const heatmapMonthLabels: HeatmapMonthLabel[] = [];
  let lastMonthKey = "";
  let lastLabeledWeek = -4;
  let prevLabeledYear = startDate.getFullYear();

  const cursor = new Date(startDate);
  for (let wIdx = 0; wIdx < totalWeeks; wIdx++) {
    const week: HeatmapCell[] = [];
    for (let d = 0; d < 7; d++) {
      if (cursor > today) {
        week.push({ dateKey: "", label: "", seconds: 0, level: 0 });
      } else {
        const y = cursor.getFullYear();
        const mNum = cursor.getMonth() + 1;
        const m = String(mNum).padStart(2, "0");
        const day = String(cursor.getDate()).padStart(2, "0");
        const key = `${y}-${m}-${day}`;
        const mKey = `${y}-${m}`;

        if (mKey !== lastMonthKey && (cursor.getDate() <= 7 || wIdx === 0)) {
          lastMonthKey = mKey;
          if (wIdx - lastLabeledWeek >= 3) {
            const monShort = cursor.toLocaleDateString(undefined, { month: "short" });
            const label = y !== prevLabeledYear || wIdx === 0
              ? `${monShort} '${String(y).slice(-2)}`
              : monShort;
            heatmapMonthLabels.push({ weekIndex: wIdx, label });
            lastLabeledWeek = wIdx;
            prevLabeledYear = y;
          }
        }

        const sec = dailySeconds.get(key) || 0;
        let level: 0 | 1 | 2 | 3 | 4 = 0;
        if (sec > 0 && sec < 1800) level = 1;
        else if (sec >= 1800 && sec < 5400) level = 2;
        else if (sec >= 5400 && sec < 10800) level = 3;
        else if (sec >= 10800) level = 4;

        const pt = sec > 0 ? formatPlaytime(sec) : "No playtime";
        week.push({
          dateKey: key,
          label: `${formatReadableDate(cursor)} · ${pt}`,
          seconds: sec,
          level,
        });
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    heatmapWeeks.push(week);
  }

  const startMon = startDate.toLocaleDateString(undefined, { month: "short" });
  const endMon = today.toLocaleDateString(undefined, { month: "short" });
  const heatmapRangeLabel =
    startDate.getFullYear() === today.getFullYear()
      ? `${startMon} – ${endMon} ${today.getFullYear()}`
      : `${startMon} ${startDate.getFullYear()} – ${endMon} ${today.getFullYear()}`;

  return {
    longestSessionSeconds,
    avgSessionSeconds,
    velocityLabel,
    velocityValue,
    longestStreakDays,
    maxReturnGapDays,
    pacingBuckets,
    timeOfDayBadge,
    scheduleBadge,
    heatmapWeeks,
    heatmapMonthLabels,
    heatmapRangeLabel,
    hasTimestampedSessions,
  };
}
