import type { Question } from './algotop'

export const formatCount = new Intl.NumberFormat('en-US').format

function chartStops(n: number) {
  if (!n) return []
  const marks =
    n > 200
      ? [50, 100, 200]
      : n > 100
        ? [25, 50, 100]
        : n > 50
          ? [10, 25, 50]
          : n > 20
            ? [5, 10, 20]
            : n > 10
              ? [2, 5, 10]
              : n > 5
                ? [1, 3, 5]
                : [1, 2, 3].filter((mark) => mark < n)
  return [...marks, n]
}

export function frequencyChart(questions: Question[]) {
  const n = questions.length
  const stops = chartStops(n)
  const axis = [0]
  const cumulative = [0]
  let segment = 0
  for (let i = 1; i <= n; i++) {
    cumulative.push(cumulative[i - 1] + questions[i - 1].frequency)
    if (i > stops[segment]) segment++
    // Expand the dense head of a long ranking. On short lists, distribute
    // presets evenly and interpolate between them so none can overlap.
    const start = stops[segment - 1] || 0
    axis.push(
      n >= 380
        ? (i * (n + 150)) / (n * (i + 150))
        : (segment + (i - start) / (stops[segment] - start)) / stops.length,
    )
  }

  const total = cumulative[n]
  const byLevel = [0, 0, 0]
  const traces = [['0 100'], ['0 100'], ['0 100']]
  for (let i = 1; i <= n; i++) {
    const question = questions[i - 1]
    byLevel[question.level - 1] += question.frequency
    let sum = 0
    traces.forEach((points, level) => {
      sum += byLevel[level]
      points.push((1000 * axis[i]).toFixed(2) + ' ' + (100 - (100 * sum) / total).toFixed(2))
    })
  }
  const outline = 'M' + traces[2].join('L')
  const bands = traces.map((trace, i) => {
    const bottom = i ? traces[i - 1].slice().reverse() : ['1000 100']
    return 'M' + trace.concat(bottom).join('L') + 'Z'
  })

  function share(rank: number) {
    if (rank === n) return '100%'
    const ratio = (100 * cumulative[rank]) / total
    return ratio >= 99.95 ? '＞99.9%' : Number(ratio.toFixed(1)) + '%'
  }

  function rankAt(x: number, width: number) {
    const marker = stops.find((i) => Math.abs(x - axis[i] * width) < 6)
    if (marker) return marker
    const fraction = x / width
    let lo = 1
    let hi = n
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (axis[mid] < fraction) lo = mid + 1
      else hi = mid
    }
    return lo > 1 && fraction - axis[lo - 1] < axis[lo] - fraction ? lo - 1 : lo
  }

  return { stops, axis, cumulative, total, bands, outline, share, rankAt }
}
