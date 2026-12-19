import { useMemo } from 'react'
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  NotebookText,
  SquarePen,
} from 'lucide-react'
import { buildQuestionUrl, type MasteryRating, type Question } from '../lib/algotop'
import { formatCount } from '../lib/frequency'
import { hasQuestionNote, type UserNotes } from '../lib/notes'
import { Difficulty, DoneButton, MasteryStars } from './QuestionControls'

type Props = {
  items: Question[]
  current: number | null
  maxFrequency: number
  ordering: string
  compact: boolean
  notesOnly: boolean
  notes: UserNotes
  onOrder: (ordering: string) => void
  onDone: (question: Question, done: boolean) => void
  onRate: (question: Question, rating: MasteryRating) => void
  onNote: (question: Question) => void
}

function QuestionTitle({
  question,
  compact,
  notesOnly,
  onNote,
}: Pick<Props, 'compact' | 'notesOnly' | 'onNote'> & { question: Question }) {
  const url = buildQuestionUrl(question)
  const title = (
    <span>
      {compact && <span className="num">{question.displayId}</span>}
      {question.title}
    </span>
  )
  return url && !notesOnly ? (
    <a className="title" href={url} title="在新标签页打开原题" target="_blank" rel="noopener noreferrer">
      {title}
      <ArrowUpRight aria-hidden />
    </a>
  ) : (
    <button className="title" title="打开笔记" onClick={() => onNote(question)}>
      {title}
    </button>
  )
}

function NoteButton({
  question,
  notes,
  onNote,
}: Pick<Props, 'notes' | 'onNote'> & { question: Question }) {
  const saved = hasQuestionNote(notes[question.id])
  const label = question.title + (saved ? '，编辑笔记' : '，写笔记')
  return (
    <button
      className={'icon noteButton' + (saved ? ' hasnote' : '')}
      aria-label={label}
      title={label}
      onClick={() => onNote(question)}
    >
      {saved ? <NotebookText aria-hidden /> : <SquarePen aria-hidden />}
    </button>
  )
}

function NoteSample({
  question,
  notes,
  onNote,
}: Pick<Props, 'notes' | 'onNote'> & { question: Question }) {
  const text = notes[question.id].content.trim().replace(/\s+/g, ' ')
  return (
    <button className="noteSample" onClick={() => onNote(question)}>
      {text.slice(0, 130)}
    </button>
  )
}

const sortBy: Record<string, string> = { id: 'leetcode', freq: 'frequency', date: 'time' }

export function QuestionTable({
  items,
  current,
  maxFrequency,
  ordering,
  compact,
  notesOnly,
  notes,
  onOrder,
  onDone,
  onRate,
  onNote,
}: Props) {
  const columns = useMemo<ColumnDef<Question>[]>(
    () => [
      {
        id: 'done',
        header: '完成',
        cell: ({ row }) => <DoneButton question={row.original} onChange={onDone} />,
      },
      {
        id: 'id',
        header: '题号',
        cell: ({ row }) => <span className="number">{row.original.displayId}</span>,
      },
      {
        id: 'title',
        header: '题目',
        cell: ({ row }) => (
          <>
            <QuestionTitle
              question={row.original}
              compact={false}
              notesOnly={notesOnly}
              onNote={onNote}
            />
            {notesOnly && <NoteSample question={row.original} notes={notes} onNote={onNote} />}
          </>
        ),
      },
      { id: 'level', header: '难度', cell: ({ row }) => <Difficulty question={row.original} /> },
      {
        id: 'freq',
        header: '频度',
        cell: ({ row }) => (
          <div className="frequency">
            <span>{formatCount(row.original.frequency)}</span>
            <i className="track" aria-hidden>
              <b style={{ width: (100 * row.original.frequency) / maxFrequency + '%' }} />
            </i>
          </div>
        ),
      },
      {
        id: 'date',
        header: '最近考察',
        cell: ({ row }) => <span className="stamps">{row.original.date || '—'}</span>,
      },
      {
        id: 'star',
        header: '掌握',
        cell: ({ row }) => <MasteryStars question={row.original} onChange={onRate} />,
      },
      {
        id: 'note',
        header: '笔记',
        cell: ({ row }) => <NoteButton question={row.original} notes={notes} onNote={onNote} />,
      },
    ],
    [maxFrequency, notes, notesOnly, onDone, onNote, onRate],
  )
  const table = useReactTable({
    data: items,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (question) => String(question.id),
  })

  if (compact) {
    return (
      <div className="compactList">
        {items.map((q) => (
          <article key={q.id} data-row={q.id} className={q.id === current ? 'current' : ''}>
            <DoneButton question={q} onChange={onDone} />
            <div className="titleLine">
              <QuestionTitle question={q} compact notesOnly={notesOnly} onNote={onNote} />
            </div>
            <NoteButton question={q} notes={notes} onNote={onNote} />
            <div className="mobileMetrics">
              <Difficulty question={q} />
              <span>频度 {formatCount(q.frequency)}</span>
              <span className="stamps">{q.date || '—'}</span>
            </div>
            <MasteryStars question={q} onChange={onRate} />
            {notesOnly && <NoteSample question={q} notes={notes} onNote={onNote} />}
          </article>
        ))}
      </div>
    )
  }

  return (
    <table aria-label={notesOnly ? '我的笔记' : '高频题库'}>
      <thead>
        {table.getHeaderGroups().map((group) => (
          <tr key={group.id}>
            {group.headers.map((header) => {
              const field = sortBy[header.id]
              const active = field === ordering.replace('-', '')
              const descending = ordering.startsWith('-')
              const Arrow = active ? (descending ? ArrowDown : ArrowUp) : ArrowDownUp
              const next = (active ? !descending : field !== 'leetcode') ? '-' + field : field
              const label = flexRender(header.column.columnDef.header, header.getContext())
              return (
                <th
                  key={header.id}
                  className={header.id + 'Col'}
                  scope="col"
                  aria-sort={active ? (descending ? 'descending' : 'ascending') : undefined}
                >
                  {field ? (
                    <button className={'sort' + (active ? ' chosen' : '')} onClick={() => onOrder(next)}>
                      {label}
                      <Arrow aria-hidden />
                    </button>
                  ) : (
                    label
                  )}
                </th>
              )
            })}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((row) => (
          <tr key={row.id} data-row={row.id} className={row.original.id === current ? 'current' : ''}>
            {row.getVisibleCells().map((cell) => (
              <td key={cell.id} className={cell.column.id + 'Col'}>
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function Pagination({
  page,
  pages,
  onPage,
}: {
  page: number
  pages: number
  onPage: (page: number) => void
}) {
  if (pages < 2) return null
  const start = Math.max(1, Math.min(pages - 4, page - 2))
  const numbers = Array.from({ length: Math.min(5, pages) }, (_, i) => start + i)
  if (start > 1) numbers.unshift(1)
  if (start + 4 < pages) numbers.push(pages)
  return (
    <div id="pages" role="group" aria-label="分页">
      <button disabled={page === 1} onClick={() => onPage(page - 1)} aria-label="上一页">
        <ChevronLeft aria-hidden />
      </button>
      {numbers.map((n, i) => (
        <span key={n}>
          {n - numbers[i - 1] > 1 && '…'}
          <button
            aria-label={'第 ' + n + ' 页'}
            aria-current={page === n ? 'page' : undefined}
            onClick={() => onPage(n)}
          >
            {n}
          </button>
        </span>
      ))}
      <button disabled={page === pages} onClick={() => onPage(page + 1)} aria-label="下一页">
        <ChevronRight aria-hidden />
      </button>
    </div>
  )
}
