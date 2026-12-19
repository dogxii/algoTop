import { ChevronDown, RotateCcw, Shuffle, SlidersHorizontal, X } from 'lucide-react'
import { useState } from 'react'
import {
  DIFFICULTY_LABEL,
  initialFilters,
  ORDERING_LABELS,
  type Filters,
  type LocalAlgoTopData,
} from '../lib/algotop'
import { PracticeDialog } from './PracticeDialog'

const labels = {
  company: '公司',
  department: '部门',
  job: '岗位',
  tag: '标签',
  level: '难度',
  completion: '完成',
  status: '掌握',
  ordering: '排序',
}
const fields = ['department', 'job', 'tag', 'completion', 'status'] as const
type Field = keyof typeof labels
type Taxonomies = LocalAlgoTopData['taxonomies']

function options(field: Field, lists: Taxonomies, company: string): [string, string][] {
  switch (field) {
    case 'company':
      return lists.companies.map((item) => [String(item.id), item.name])
    case 'department':
      return lists.departments
        .filter((item) => !company || item.company === Number(company))
        .map((item) => [String(item.id), item.name])
    case 'job':
      return lists.jobs.map((item) => [String(item.id), item.name])
    case 'tag':
      return lists.tags.map((item) => [String(item.id), item.name])
    case 'level':
      return Object.entries(DIFFICULTY_LABEL)
    case 'completion':
      return [
        ['done', '已做'],
        ['todo', '未做'],
      ]
    case 'status':
      return [
        ['unrated', '未标星'],
        ['rating-1', '一星'],
        ['rating-2', '二星'],
        ['rating-3', '三星'],
      ]
    case 'ordering':
      return Object.entries(ORDERING_LABELS)
  }
}

type SelectionProps = {
  lists: Taxonomies
  filters: Filters
  onChange: (change: Partial<Filters>) => void
}

function FieldSelect({
  field,
  compact,
  filters,
  lists,
  onChange,
}: SelectionProps & { field: Field; compact?: boolean }) {
  const choices = options(field, lists, filters.company)
  const disabled = field === 'department' && !filters.company && !filters.department
  const title = choices.find(([id]) => id === filters[field])?.[1] || labels[field]
  const select = (
    <select
      aria-label={labels[field]}
      data-field={field}
      value={filters[field]}
      disabled={disabled}
      onChange={(event) =>
        onChange({
          [field]: event.target.value,
          ...(field === 'company' ? { department: '' } : {}),
        })
      }
    >
      {field !== 'ordering' && <option value="">全部{labels[field]}</option>}
      {choices.map(([value, name]) => (
        <option key={value} value={value}>
          {name}
        </option>
      ))}
    </select>
  )

  return compact ? (
    <label>
      {labels[field]}
      {select}
    </label>
  ) : (
    <label
      className={'field' + (filters[field] ? ' selected' : '')}
      title={disabled ? '请先选择公司' : labels[field] + ' · ' + title}
    >
      <span>{title}</span>
      <ChevronDown aria-hidden />
      {select}
    </label>
  )
}

function FilterDialog({ filters, lists, onChange, onClose }: SelectionProps & { onClose: () => void }) {
  const [draft, setDraft] = useState(filters)
  return (
    <PracticeDialog title="筛选与排序" onClose={onClose}>
      <div className="dialogFields">
        {(Object.keys(labels) as Field[]).map((field) => (
          <FieldSelect
            key={field}
            field={field}
            compact
            lists={lists}
            filters={draft}
            onChange={(patch) => setDraft({ ...draft, ...patch })}
          />
        ))}
      </div>
      <div className="row">
        <button className="op link" onClick={() => setDraft(initialFilters)}>
          重置
        </button>
        <button
          className="op solid"
          onClick={() => {
            onChange(draft)
            onClose()
          }}
        >
          应用
        </button>
      </div>
    </PracticeDialog>
  )
}

export function PracticeFields({
  filters,
  lists,
  onChange,
  compact,
  date,
  empty,
  onReset,
  onRandom,
}: SelectionProps & {
  compact: boolean
  date: string
  empty: boolean
  onReset: () => void
  onRandom: () => void
}) {
  const [showFilters, setShowFilters] = useState(false)
  const selected = fields.filter((key) => filters[key])
  const hasFilter = !!(
    filters.company ||
    filters.cap ||
    filters.search ||
    filters.level ||
    selected.length ||
    filters.ordering !== initialFilters.ordering
  )

  return (
    <>
      <section id="controls" className="controls" aria-label="筛选与排序">
        {compact ? (
          <button className="op mobile" onClick={() => setShowFilters(true)}>
            <SlidersHorizontal aria-hidden />
            筛选与排序
          </button>
        ) : (
          <div className="selects wide">
            {fields.map((field) => (
              <FieldSelect
                key={field}
                field={field}
                lists={lists}
                filters={filters}
                onChange={onChange}
              />
            ))}
          </div>
        )}
        <div className="actions">
          {hasFilter ? (
            <button
              className="op link"
              id="stickyReset"
              title="重置筛选"
              aria-label="重置筛选"
              onClick={onReset}
            >
              <RotateCcw aria-hidden />
              <span>重置</span>
            </button>
          ) : (
            <span className="counts" id="counts">
              数据截至 {date}
            </span>
          )}
          <button className="op solid" disabled={empty} onClick={onRandom}>
            <Shuffle aria-hidden />
            随机一题
          </button>
        </div>
      </section>
      {compact && (
        <div id="active">
          {selected.map((key) => {
            const text = options(key, lists, filters.company).find(([id]) => id === filters[key])?.[1]
            return (
              <button
                key={key}
                className="chip"
                aria-label={'移除' + labels[key] + '筛选 ' + text}
                onClick={() => onChange({ [key]: '' })}
              >
                {text}
                <X aria-hidden />
              </button>
            )
          })}
          {filters.search && (
            <button className="chip" aria-label="清空搜索" onClick={() => onChange({ search: '' })}>
              {filters.search}
              <X aria-hidden />
            </button>
          )}
        </div>
      )}
      {showFilters && (
        <FilterDialog
          lists={lists}
          filters={filters}
          onChange={onChange}
          onClose={() => setShowFilters(false)}
        />
      )}
    </>
  )
}
