// @ts-check

// Match web-ui workoutGrade: S also requires Fever, even at 100%.
/** @param {number} accuracy @param {boolean|null} feverKept */
function gradeFor(accuracy, feverKept) {
  if (accuracy >= 97 && feverKept) return "S";
  if (accuracy >= 95) return "A+";
  if (accuracy >= 90) return "A";
  if (accuracy >= 80) return "B";
  if (accuracy >= 70) return "C";
  if (accuracy >= 60) return "D";
  return "E";
}

/** Unique valid plays for one athlete and station. Only full songs count as completed.
 * @param {{at:string, points:number, accuracy?:number, feverSec?:number, durationSec:number, completed:boolean}[]} plays
 * @param {number} nowMs
 * @param {string} tz
 */
export function stationTotals(plays, nowMs, tz) {
  // Compare local calendar days, not elapsed hours across a DST change.
  const calendar = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric" });
  const localDay = (/** @type {number} */ ms) => {
    const [month, day, year] = calendar.format(ms).split("/").map(Number);
    return Date.UTC(year, month - 1, day) / 86400000;
  };
  const today = localDay(nowMs);
  const monday = today - (new Date(today * 86400000).getUTCDay() + 6) % 7;
  let points = 0, weeklyPoints = 0, accuracySum = 0, count = 0, fever = 0, duration = 0;
  for (const play of plays) {
    const at = Date.parse(play.at);
    if (!Number.isFinite(at) || at > nowMs) continue;
    points += play.points;
    if (nowMs - at < 8 * 86400000 && localDay(at) >= monday) weeklyPoints += play.points;
    if (!play.completed) continue;
    duration += play.durationSec;
    fever += play.feverSec ?? 0;
    if (typeof play.accuracy === "number" && play.accuracy >= 0 && play.accuracy <= 100) {
      accuracySum += play.accuracy;
      count++;
    }
  }
  const accuracy = count ? accuracySum / count : null;
  const feverKept = duration ? fever * 2 >= duration : null;
  const grade = accuracy === null ? null : gradeFor(accuracy, feverKept);
  return { points, weeklyPoints, accuracy, grade, feverKept };
}

/** @param {{athleteId:string, name:string, profileIconId?:string, points:number, weeklyPoints:number}[]} entries Eligible athletes only.
 * @param {string} viewer Athlete ID.
 */
export function stationRows(entries, viewer) {
  /** @param {"points"|"weeklyPoints"} field */
  function board(field) {
    const sorted = entries.filter(entry => entry[field] > 0)
      .sort((a, b) => b[field] - a[field] || a.athleteId.localeCompare(b.athleteId));
    const rows = [];
    let rank = 0;
    for (const [i, entry] of sorted.entries()) {
      const points = entry[field];
      if (!i || points !== sorted[i - 1][field]) rank = i + 1;
      const isSelf = entry.athleteId === viewer;
      if (i < 10 || isSelf) {
        const { name, profileIconId } = entry;
        rows.push({ rank, name, points, isSelf, ...(profileIconId ? { profileIconId } : {}) });
      }
    }
    return rows;
  }
  return { weekly: board("weeklyPoints"), allTime: board("points") };
}
