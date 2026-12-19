import {
  ChevronDown,
  Keyboard,
  Moon,
  NotebookPen,
  RefreshCw,
  Search,
  Sun,
  TriangleAlert,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useCompactLayout } from '../hooks/useCompactLayout'
import {
  DIFFICULTY_LABEL,
  filterQuestions,
  initialFilters,
  rankQuestions,
  type Filters,
  type LocalAlgoTopData,
  type MasteryRating,
  type Question,
  type UserProgress,
} from '../lib/algotop'
import { formatCount as fmt } from '../lib/frequency'
import type { UserNotes } from '../lib/notes'
import { FrequencyRange } from './FrequencyRange'
import { PracticeDialog } from './PracticeDialog'
import { PracticeFields } from './PracticeFields'
import { Pagination, QuestionTable } from './QuestionTable'

const shortcuts = [
  ['搜索', '/'],
  ['移到下一题或上一题', 'J', 'K'],
  ['翻页', '←', '→'],
  ['写笔记', 'N'],
  ['切换完成状态', 'D'],
  ['设置星级，再按一次清除', '1', '2', '3'],
  ['关闭或退出搜索', 'Esc'],
]

type Props = {
  account: ReactNode
  dark: boolean
  onToggleTheme: () => void
  data?: LocalAlgoTopData
  error: boolean
  onRetry: () => void
  filters: Filters
  onFilters: (filters: Filters) => void
  progress: UserProgress
  notes: UserNotes
  notesOnly: boolean
  modalOpen: boolean
  storageError: boolean
  onNote: (question: Question) => void
  onDone: (id: number, done: boolean) => void
  onRate: (id: number, rating: MasteryRating) => void
  onManageNotes: () => void
}

function focusQuestion(id: number) {
  const row = document.querySelector<HTMLElement>('[data-row="' + id + '"]')
  if (!row) return
  row.querySelector<HTMLElement>('.title')?.focus({ preventScroll: true })
  const rect = row.getBoundingClientRect()
  if (rect.top < 50 || rect.bottom > window.innerHeight - 25) row.scrollIntoView({ block: 'center' })
}

export function Practice({
  account,
  dark,
  onToggleTheme,
  data,
  error,
  onRetry,
  filters: savedFilters,
  onFilters,
  progress,
  notes,
  notesOnly,
  modalOpen,
  storageError,
  onNote,
  onDone,
  onRate,
  onManageNotes,
}: Props) {
  const compact = useCompactLayout()
  const [previewCap, setPreviewCap] = useState<number | null>(null)
  const filters = useMemo(
    () => (previewCap === null ? savedFilters : { ...savedFilters, cap: previewCap, page: 1 }),
    [savedFilters, previewCap],
  )
  const [searchOpen, setSearchOpen] = useState(false)
  const [showKeys, setShowKeys] = useState(false)
  const [current, setCurrent] = useState<number | null>(null)
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const pending = useRef<{ id: number; top?: boolean; note?: Question } | null>(null)
  const lastRow = useRef<{ id: number; index: number } | null>(null)
  const toggleLabel = dark ? '浅色模式' : '深色模式'
  const { company, department, job, tag } = filters
  const scope = useMemo(() => {
    const lists = data?.taxonomies
    const selectedCompany = lists?.companies.find((item) => String(item.id) === company)
    return {
      company: selectedCompany ? company : '',
      department: lists?.departments.some(
        (item) =>
          (!selectedCompany || item.company === selectedCompany.id) && String(item.id) === department,
      )
        ? department
        : '',
      job: lists?.jobs.some((item) => String(item.id) === job) ? job : '',
      tag: lists?.tags.some((item) => String(item.id) === tag) ? tag : '',
      title: selectedCompany?.name || '全部公司',
    }
  }, [company, department, job, tag, data])

  const ranking = useMemo(() => (data ? rankQuestions(data, scope) : []), [data, scope])
  const { items, doneCount, counts } = useMemo(
    () => filterQuestions(ranking, filters, progress, notes, notesOnly),
    [ranking, filters, progress, notes, notesOnly],
  )
  const pageSize = data?.source.pageSize ?? 20
  const pages = Math.max(1, Math.ceil(items.length / pageSize))
  const page = Math.min(pages, filters.page)
  const visible = useMemo(
    () => items.slice((page - 1) * pageSize, page * pageSize),
    [items, page, pageSize],
  )
  const cap = filters.cap < ranking.length ? filters.cap : 0
  const date = data?.generatedAt.slice(0, 10) ?? ''
  const hasNotes = Object.keys(notes).length > 0
  const emptyNotes = notesOnly && !hasNotes

  useEffect(() => {
    if (
      data &&
      (cap !== filters.cap ||
        page !== filters.page ||
        company !== scope.company ||
        department !== scope.department ||
        job !== scope.job ||
        tag !== scope.tag)
    ) {
      onFilters({
        ...filters,
        page,
        cap,
        company: scope.company,
        department: scope.department,
        job: scope.job,
        tag: scope.tag,
      })
    }
  }, [data, filters, onFilters, cap, page, company, department, job, tag, scope])

  useEffect(() => {
    document.title = 'AlgoTop · ' + (notesOnly ? '我的笔记' : '高频题库')
  }, [notesOnly])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(null), toast.undo ? 4500 : 1800)
    return () => window.clearTimeout(timeout)
  }, [toast])

  useEffect(() => {
    if (modalOpen) setToast(null)
  }, [modalOpen])

  useLayoutEffect(() => {
    if (pending.current) {
      const { id, top, note } = pending.current
      pending.current = null
      if (top) document.getElementById('controls')?.scrollIntoView({ block: 'start' })
      focusQuestion(id)
      if (note) {
        lastRow.current = { id, index: visible.findIndex((q) => q.id === id) }
        onNote(note)
      }
    }
    if (!modalOpen && lastRow.current) {
      const { id, index } = lastRow.current
      lastRow.current = null
      if (!visible.some((q) => q.id === id)) {
        const next = visible[Math.min(index, visible.length - 1)]
        setCurrent(next?.id ?? null)
        if (next) focusQuestion(next.id)
        else document.getElementById('stickyReset')?.focus({ preventScroll: true })
      }
    }
  }, [modalOpen, onNote, visible])

  function change(patch: Partial<Filters>) {
    setCurrent(null)
    onFilters({ ...filters, ...patch, page: 1 })
  }

  function reset() {
    change(initialFilters)
    window.scrollTo(0, 0)
  }

  function goToPage(next: number) {
    if (next < 1 || next > pages || !items.length) return
    const first = items[(next - 1) * pageSize]
    pending.current = { id: first.id, top: true }
    setCurrent(first.id)
    onFilters({ ...filters, page: next })
  }

  function random() {
    const index = Math.floor(Math.random() * items.length)
    const q = items[index]
    pending.current = { id: q.id, note: q }
    setCurrent(q.id)
    onFilters({ ...filters, page: 1 + Math.floor(index / pageSize) })
  }

  const rememberRow = useCallback((q: Question) => {
    const rows = document.querySelectorAll<HTMLElement>('[data-row]')
    const index = Array.from(rows).findIndex((row) => row.dataset.row === String(q.id))
    if (index >= 0) lastRow.current = { id: q.id, index }
  }, [])

  const markDone = useCallback(
    (q: Question, done: boolean) => {
      rememberRow(q)
      onDone(q.id, done)
      setToast({ message: done ? '已标记为已做' : '已移回未做', undo: () => onDone(q.id, q.done) })
    },
    [onDone, rememberRow],
  )

  const markRating = useCallback(
    (q: Question, rate: MasteryRating) => {
      rememberRow(q)
      onRate(q.id, rate)
      setToast({
        message: rate ? '已标记为 ' + rate + ' 星' : '已清除星级',
        undo: () => onRate(q.id, q.rate),
      })
    },
    [onRate, rememberRow],
  )

  const edit = useCallback(
    (q: Question) => {
      rememberRow(q)
      onNote(q)
    },
    [onNote, rememberRow],
  )

  function toggleSearch(open: boolean) {
    setSearchOpen(open && compact)
    if (open) {
      window.requestAnimationFrame(() => {
        search.current?.focus()
        search.current?.select()
      })
    } else {
      search.current?.blur()
    }
  }

  useEffect(() => {
    if (!compact) setSearchOpen(false)
  }, [compact])

  useEffect(() => {
    if (!data || modalOpen || showKeys) return
    const handleKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        document.querySelector('dialog[open],.account-popover')
      )
        return
      const target = event.target as HTMLElement
      if (event.target === search.current && event.key === 'Escape') {
        event.preventDefault()
        toggleSearch(false)
        return
      }
      if (target.closest('input,textarea,select,[contenteditable],.account-menu')) return
      const key = event.key.toLowerCase()
      if (event.repeat && key !== 'j' && key !== 'k') return
      const focused = Number(target.closest<HTMLElement>('[data-row]')?.dataset.row)
      const index = visible.findIndex((q) => q.id === (focused || current))
      const q = visible[Math.max(0, index)]
      switch (key) {
        case '?':
          setShowKeys(true)
          break
        case '/':
          window.scrollTo(0, 0)
          toggleSearch(true)
          break
        case 'j':
        case 'k': {
          if (!q) return
          const pos =
            index < 0 ? 0 : Math.max(0, Math.min(visible.length - 1, index + (key === 'j' ? 1 : -1)))
          setCurrent(visible[pos].id)
          focusQuestion(visible[pos].id)
          break
        }
        case 'arrowleft':
          goToPage(page - 1)
          break
        case 'arrowright':
          goToPage(page + 1)
          break
        case 'n':
          if (q) edit(q)
          break
        case 'd':
          if (q) markDone(q, !q.done)
          break
        case '1':
        case '2':
        case '3':
          if (q) markRating(q, q.rate === Number(key) ? 0 : (Number(key) as MasteryRating))
          break
        default:
          return
      }
      event.preventDefault()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  })

  return (
    <div className="practice">
      <header>
        <div className={'wrap bar' + (searchOpen ? ' searching' : '')}>
          <a className="brand" href="#problems" aria-label="AlgoTop 高频题库">
            <svg aria-hidden viewBox="0 0 46 44">
              <path
                d="M4 33C17 33 15 19 26 19S35 6 42 6"
                fill="none"
                stroke="var(--brand)"
                strokeWidth="5.5"
                strokeLinecap="round"
              />
              <circle fill="#16bb88" cx="5" cy="33" r="4.5" />
              <circle fill="var(--brand)" cx="25" cy="19" r="4.5" />
              <circle fill="#ffa631" cx="41" cy="6" r="4.5" />
            </svg>
            AlgoTop
          </a>
          <nav aria-label="主导航">
            <a href="#problems" aria-current={notesOnly ? undefined : 'page'}>
              高频题库
            </a>
            <a href="#notes" aria-current={notesOnly ? 'page' : undefined}>
              我的笔记
            </a>
          </nav>
          <div className="tools">
            <label className="search" id="searchBox">
              <Search aria-hidden />
              <input
                type="search"
                id="query"
                ref={search}
                autoComplete="off"
                maxLength={100}
                placeholder="搜题名、编号或笔记"
                aria-label="搜索题名、编号或笔记"
                value={filters.search}
                disabled={!data}
                onChange={(event) => change({ search: event.target.value })}
              />
              <kbd>/</kbd>
            </label>
            <button
              className="icon mobile"
              disabled={!data}
              aria-label={searchOpen ? '关闭搜索' : '搜索'}
              onClick={() => toggleSearch(!searchOpen)}
            >
              {searchOpen ? <X aria-hidden /> : <Search aria-hidden />}
            </button>
            <button
              className="icon wide"
              aria-label="快捷键"
              title="快捷键"
              onClick={() => setShowKeys(true)}
            >
              <Keyboard aria-hidden />
            </button>
            <button
              className="icon themeSwitch"
              aria-label={toggleLabel}
              title={toggleLabel}
              onClick={onToggleTheme}
            >
              {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
            </button>
            {account}
          </div>
        </div>
        <div className="landscape">
          <div className="wrap hero">
            <div className="scope">
              <h1>
                <label className="company">
                  <span id="companyTitle">{scope.title}</span>
                  <ChevronDown aria-hidden />
                  <select
                    id="company"
                    aria-label="选择公司"
                    disabled={!data}
                    value={scope.company}
                    onChange={(event) => change({ company: event.target.value, department: '' })}
                  >
                    <option value="">全部公司</option>
                    {data?.taxonomies.companies.map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.name}
                      </option>
                    ))}
                  </select>
                </label>
              </h1>
              <div id="progress" role="status">
                {error ? (
                  '题库加载失败'
                ) : !data ? (
                  '正在读取题库…'
                ) : !items.length ? (
                  notesOnly ? (
                    '没有匹配的笔记'
                  ) : (
                    '没有匹配的题目'
                  )
                ) : notesOnly ? (
                  <>
                    <b>{fmt(items.length)}</b> 篇笔记
                  </>
                ) : (
                  <>
                    已完成 <b>{fmt(doneCount)}</b> / {fmt(items.length)} 题
                  </>
                )}
              </div>
              <div id="breakdown" data-level={filters.level} role="group" aria-label="按难度筛选">
                {data &&
                  ([1, 2, 3] as const).map((level) => {
                    const active = filters.level === String(level)
                    return (
                      <button
                        key={level}
                        className={'difficulty l' + level}
                        aria-pressed={active}
                        disabled={!active && !counts[level]}
                        aria-label={
                          (active ? '取消筛选' : '筛选') +
                          DIFFICULTY_LABEL[level] +
                          '，' +
                          counts[level] +
                          ' 题'
                        }
                        onClick={() => change({ level: active ? '' : String(level) })}
                      >
                        {DIFFICULTY_LABEL[level]}
                        <b>{fmt(counts[level])}</b>
                      </button>
                    )
                  })}
              </div>
            </div>
            {data && (
              <FrequencyRange
                ranking={ranking}
                cap={cap}
                onPreview={setPreviewCap}
                onChange={(value) => change({ cap: value })}
              />
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {storageError && (
          <p className="storageWarning" role="alert">
            浏览器无法保存更改，请及时从个人资料导出备份。
          </p>
        )}
        {data && (
          <PracticeFields
            lists={data.taxonomies}
            filters={filters}
            compact={compact}
            date={date}
            empty={!items.length}
            onChange={change}
            onReset={reset}
            onRandom={random}
          />
        )}
        <section id="board" aria-label="题目列表" aria-busy={!data && !error}>
          {error ? (
            <div className="state" role="alert">
              <TriangleAlert aria-hidden />
              <h2>暂时无法读取题库</h2>
              <p>本机笔记和完成记录不受影响。</p>
              <button className="op solid" onClick={onRetry}>
                <RefreshCw aria-hidden />
                重试
              </button>
            </div>
          ) : !data ? (
            <div className="placeholder" aria-hidden>
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} />
              ))}
            </div>
          ) : !items.length ? (
            <div className="state">
              {emptyNotes ? <NotebookPen aria-hidden /> : <Search aria-hidden />}
              <h2>{emptyNotes ? '还没有笔记' : '没有符合条件的题目'}</h2>
              {emptyNotes ? (
                <a href="#problems" className="op solid">
                  去题库写笔记
                </a>
              ) : notesOnly && hasNotes && !Object.keys(notes).some((id) => data.questions[id]) ? (
                <button className="op solid" onClick={onManageNotes}>
                  查看已存笔记
                </button>
              ) : (
                <button className="op solid" onClick={reset}>
                  显示全部题目
                </button>
              )}
            </div>
          ) : (
            <QuestionTable
              items={visible}
              current={current}
              compact={compact}
              notes={notes}
              notesOnly={notesOnly}
              maxFrequency={ranking[0].frequency}
              ordering={filters.ordering}
              onOrder={(ordering) => change({ ordering })}
              onDone={markDone}
              onRate={markRating}
              onNote={edit}
            />
          )}
        </section>
        {data && (
          <footer>
            <span id="source">CodeTop 数据 · {date}</span>
            {notesOnly && hasNotes && (
              <button className="op link" onClick={onManageNotes}>
                管理与导出笔记
              </button>
            )}
            <Pagination page={page} pages={pages} onPage={goToPage} />
          </footer>
        )}
      </main>
      {showKeys && (
        <PracticeDialog title="快捷键" onClose={() => setShowKeys(false)}>
          {shortcuts.map(([label, ...keys]) => (
            <div key={label} className="row shortcut">
              {label}
              <span>
                {keys.map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
              </span>
            </div>
          ))}
        </PracticeDialog>
      )}
      <div id="toast" role="status">
        {toast?.message}
        {toast?.undo && (
          <button
            onClick={() => {
              toast.undo?.()
              setToast({ message: '已撤销' })
            }}
          >
            撤销
          </button>
        )}
      </div>
    </div>
  )
}
