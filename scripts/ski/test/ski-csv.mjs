// A Garmin ski activity as CSV for the tests, with invented numbers: a row per run, then the summary.
const HEAD = ['滑降次数', '时间', '滑降移动时间', '距离', '累计下降', '最大速度', '平均速度'];
export const RUNS = [['2.50', '480'], ['3.10', '1,020'], ['1.90', '400']];   // 7.5 km, 1900 m

export function csv({ runs = RUNS, total = ['7.50', '1,900'], head = HEAD } = {}) {
  const row = (name, [km, m]) => [name, '7:38.4', '7:15', km, m, '46.5', '21.8'];
  return [head, ...runs.map((r, i) => row(String(i + 1), r)), row('摘要信息', total)]
    .map(cells => cells.map(c => `"${c}"`).join(',')).join('\r\n') + '\r\n';
}
