import { CircleHelp } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { Question } from '../lib/algotop'
import { formatCount as fmt, frequencyChart } from '../lib/frequency'
import { PracticeDialog } from './PracticeDialog'

type Props = {
  ranking: Question[]
  cap: number
  onChange: (cap: number) => void
}

function ExactCount({
  ranking,
  cap,
  chart,
  onChange,
  onClose,
}: Props & {
  chart: ReturnType<typeof frequencyChart>
  onClose: () => void
}) {
  const [text, setText] = useState(String(cap))
  const value = Number(text)
  const valid = Number.isInteger(value) && value >= 1 && value <= ranking.length

  return (
    <PracticeDialog title="按考频选题" onClose={onClose}>
      <div className="explain">
        <form
          id="specify"
          onSubmit={(event) => {
            event.preventDefault()
            if (!valid) return
            onChange(value)
            onClose()
          }}
        >
          <label>
            前{' '}
            <input
              id="exactCap"
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={ranking.length}
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="按考频取前多少题"
            />{' '}
            题
          </label>
          <span>共 {fmt(ranking.length)} 题</span>
          <button className="op solid" disabled={!valid}>
            应用
          </button>
        </form>
        <p role="status" id="description">
          {valid ? (
            <>
              前 {fmt(value)} 题累计考察 {fmt(chart.cumulative[value])} 次，占整榜 {fmt(chart.total)}{' '}
              次的 <strong>{chart.share(value)}</strong>。其中每题至少考察{' '}
              {fmt(ranking[value - 1].frequency)} 次。
            </>
          ) : (
            <>请输入 1 到 {fmt(ranking.length)} 之间的整数。</>
          )}
        </p>
        <p>
          拖动小旗或点题量选范围。横轴按排名缩放，色块分别代表三个难度的累计考察次数。占比只反映历史记录。
        </p>
        <p>公司、部门、岗位和标签决定题榜。选定题量后，再按难度、完成、掌握或关键词筛选。</p>
      </div>
    </PracticeDialog>
  )
}

export function FrequencyRange({
  ranking,
  cap,
  onChange,
  onPreview,
}: Props & {
  onPreview: (value: number | null) => void
}) {
  const [showDetails, setShowDetails] = useState(false)
  const [width, setWidth] = useState(0)
  const plot = useRef<HTMLDivElement>(null)
  const pointer = useRef<number | null>(null)
  const slider = useRef<HTMLInputElement>(null)
  const chart = useMemo(() => frequencyChart(ranking), [ranking])
  const { stops, axis, cumulative, total, outline, bands, share } = chart
  const length = ranking.length
  const count = Math.min(cap || length, length)

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(plot.current!)
    return () => observer.disconnect()
  }, [])

  function choose(rank: number) {
    onChange(rank === length ? 0 : rank)
  }

  function move(event: PointerEvent<HTMLDivElement>, commit = false) {
    if (event.pointerId !== pointer.current || length < 2) return
    const rect = event.currentTarget.getBoundingClientRect()
    const rank = chart.rankAt(event.clientX - rect.left, rect.width)
    // Keep each drag local until release. Only the final rank belongs in
    // browser history and the persisted filters.
    if (commit) {
      onPreview(null)
      choose(rank)
    } else if (rank !== count) {
      onPreview(rank === length ? 0 : rank)
    }
  }

  function position(i: number) {
    return { left: 100 * axis[i] + '%', height: (100 * cumulative[i]) / total + '%' }
  }

  return (
    <section className="spectrum" aria-label="按频度限定题量">
      <div className="rangeHead">
        <button
          id="explain"
          disabled={!length}
          onClick={() => setShowDetails(true)}
          aria-label="考频占比说明和自定义题量"
        >
          <span className="chartTitle">
            考频<span>占比</span>
          </span>
          <CircleHelp aria-hidden />
        </button>
        <div className="rangeName" id="rangeName">
          {!length
            ? '暂无数据'
            : !stops.includes(count) && (
                <>
                  前 {fmt(count)} 题 · {share(count)}
                </>
              )}
        </div>
      </div>
      <div
        className={'plot' + (length ? ' ready' : '')}
        id="plot"
        ref={plot}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0 || length < 2) return
          event.preventDefault()
          pointer.current = event.pointerId
          slider.current?.focus({ preventScroll: true })
          event.currentTarget.setPointerCapture(event.pointerId)
          if (event.pointerType !== 'touch') move(event)
        }}
        onPointerMove={(event) => move(event)}
        onPointerUp={(event) => {
          move(event, true)
          if (event.pointerId === pointer.current) pointer.current = null
        }}
        onLostPointerCapture={(event) => {
          if (event.pointerId === pointer.current) {
            pointer.current = null
            onPreview(null)
          }
        }}
      >
        {length > 0 && (
          <>
            <div id="sticks" aria-hidden>
              <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
                <defs>
                  {[1, 2, 3].map((i) => (
                    <linearGradient key={i} id={'tint' + i} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0" stopColor={'var(--tint' + i + ')'} stopOpacity=".84" />
                      <stop offset="1" stopColor={'var(--tint' + i + ')'} stopOpacity=".46" />
                    </linearGradient>
                  ))}
                  <clipPath id="chosen">
                    <rect id="clip" x="-5" y="-5" width={5 + axis[count] * 1000} height="110" />
                  </clipPath>
                  <path id="line" d={outline} />
                  <path id="area" d={outline + ' V100 Z'} />
                </defs>
                <use href="#area" fill="var(--dimChart)" />
                <use href="#line" fill="none" stroke="var(--dimStroke)" strokeWidth="2.5" />
                <g clipPath="url(#chosen)">
                  {bands.map((band, i) => (
                    <path
                      key={i}
                      className={'band grade' + (i + 1)}
                      d={band}
                      fill={'url(#tint' + (i + 1) + ')'}
                    />
                  ))}
                  <use href="#line" fill="none" stroke="var(--ridge)" strokeWidth="3" />
                </g>
              </svg>
            </div>
            <div id="waypoints" aria-hidden>
              {stops.map((rank) => {
                const near =
                  !stops.includes(count) &&
                  Math.abs(axis[rank] - axis[count]) * width < (rank > count ? 50 : 28)
                return (
                  <div
                    key={rank}
                    data-rank={rank}
                    style={position(rank)}
                    className={
                      (rank === count ? 'selected' : rank > count ? 'beyond' : '') +
                      (near ? ' near' : '')
                    }
                  >
                    <span>{share(rank)}</span>
                  </div>
                )
              })}
            </div>
            <div
              id="cursor"
              className={axis[count] > 0.92 ? 'end' : ''}
              aria-hidden
              style={position(count)}
            >
              <svg className="flag" viewBox="0 0 30 34" fill="none">
                <path d="M4 31V3" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M5 5C13 -2 17 11 28 4L25 12L28 18C19 25 13 12 5 19Z" fill="#ff922c" />
                <path
                  d="M11 6C16 5 20 11 25 8"
                  stroke="#ffbc4b"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                />
              </svg>
              <i />
            </div>
          </>
        )}
        <input
          type="range"
          id="cap"
          ref={slider}
          aria-label="按频度取前多少题"
          min={1}
          max={length || 1}
          value={count || 1}
          disabled={length < 2}
          onChange={(event) => choose(event.target.valueAsNumber)}
          aria-valuetext={
            count
              ? '前 ' +
                fmt(count) +
                ' 题，累计考频占比 ' +
                share(count) +
                '，最低频度 ' +
                fmt(ranking[count - 1].frequency) +
                ' 次'
              : '当前范围没有题目'
          }
        />
      </div>
      <div className="marks" id="marks">
        {stops.map((rank) => (
          <button
            key={rank}
            style={{ left: 100 * axis[rank] + '%' }}
            aria-label={
              (rank === length ? '全部题目' : '频度前 ' + rank + ' 题') + '，累计考频占比 ' + share(rank)
            }
            aria-pressed={rank === count}
            onClick={() => choose(rank)}
          >
            {rank === length ? (
              '全部'
            ) : (
              <>
                前 {rank}
                <span> 题</span>
              </>
            )}
          </button>
        ))}
      </div>
      {length > 0 && showDetails && (
        <ExactCount
          ranking={ranking}
          cap={count}
          chart={chart}
          onChange={choose}
          onClose={() => setShowDetails(false)}
        />
      )}
    </section>
  )
}
