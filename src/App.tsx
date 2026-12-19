import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { AccountMenu } from './components/AccountMenu'
import { LoginDialog } from './components/LoginDialog'
import { NoteListDialog } from './components/NoteListDialog'
import { ProfileDialog } from './components/ProfileDialog'
import { useAlgoTopQuery } from './hooks/useAlgoTopQuery'
import { Practice } from './components/Practice'
import {
  clearGithubOAuthCallbackUrl,
  completeGithubOAuthLogin,
  DEFAULT_LOCAL_PROFILE,
  getGithubOAuthConfig,
  readStoredLocalProfile,
  readStoredGithubToken,
  readStoredGithubUser,
  startGithubOAuthLogin,
  type GithubUser,
  type LocalProfile,
  writeStoredLocalProfile,
  writeStoredGithubToken,
  writeStoredGithubUser,
} from './lib/account'
import {
  initialFilters,
  ORDERING_LABELS,
  loadLocalData,
  questionsByIds,
  type Filters,
  type MasteryRating,
  type Question,
  type UserProgress,
} from './lib/algotop'
import { downloadTextFile, formatDateStamp } from './lib/export'
import {
  createSyncPayload,
  pullAlgoTopGist,
  pushAlgoTopGist,
  readStoredGistSyncMeta,
  type AlgoTopSyncPayload,
  type GistSyncMeta,
  writeStoredGistSyncMeta,
} from './lib/gistSync'
import {
  hasQuestionNote,
  isDefaultNoteContent,
  makeAllNotesMarkdown,
  makeDefaultNoteContent,
  makeNoteFilename,
  makeNoteMarkdown,
  readStoredNotes,
  type UserNotes,
  writeStoredNotes,
} from './lib/notes'

const PROGRESS_STORAGE_KEY = 'algotop:user-progress:v1'
const THEME_STORAGE_KEY = 'algotop:theme'
const FILTER_STORAGE_KEY = 'algotop:filters:v1'
const ACTIVITY_DAY_COUNT = 112
const NoteEditorDialog = lazy(() =>
  import('./components/NoteEditorDialog').then((module) => ({
    default: module.NoteEditorDialog,
  })),
)

const NOTES_FILTER_KEY = 'algotop:notes-filters:v1'
type PersistedFilters = Omit<Filters, 'page' | 'search'>
type Theme = 'light' | 'dark'
type ThemePreference = Theme | 'system'

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeImportedLocalProfile(value: unknown): LocalProfile | undefined {
  if (!isRecord(value)) return undefined

  return {
    name: typeof value.name === 'string' ? value.name : DEFAULT_LOCAL_PROFILE.name,
    avatarUrl: typeof value.avatarUrl === 'string' ? value.avatarUrl : '',
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : undefined,
  }
}

function normalizeImportedFilters(value: unknown): Filters {
  if (!isRecord(value)) return initialFilters

  const status =
    value.status === 'unrated' ||
    value.status === 'rating-1' ||
    value.status === 'rating-2' ||
    value.status === 'rating-3'
      ? value.status
      : ''
  const completion =
    value.completion === 'done' || value.completion === 'todo'
      ? value.completion
      : ''
  const level =
    value.level === '1' || value.level === '2' || value.level === '3'
      ? value.level
      : ''
  const ordering =
    typeof value.ordering === 'string' && Object.hasOwnProperty.call(ORDERING_LABELS, value.ordering)
      ? value.ordering
      : initialFilters.ordering

  return {
    ...initialFilters,
    cap: typeof value.cap === 'number' && Number.isSafeInteger(value.cap) && value.cap > 0 ? value.cap : 0,
    company: typeof value.company === 'string' ? value.company : '',
    department: typeof value.department === 'string' ? value.department : '',
    job: typeof value.job === 'string' ? value.job : '',
    level,
    tag: typeof value.tag === 'string' ? value.tag : '',
    completion,
    status,
    ordering,
    page: 1,
    search: typeof value.search === 'string' ? value.search : '',
  }
}

function normalizeImportedProgress(value: unknown): UserProgress {
  if (!isRecord(value)) return {}

  return Object.entries(value).reduce<UserProgress>((items, [id, rawItem]) => {
    if (!isRecord(rawItem)) return items

    const mastery =
      rawItem.mastery === 1 || rawItem.mastery === 2 || rawItem.mastery === 3
        ? rawItem.mastery
        : undefined
    const done = rawItem.done === true
    if (!done && !mastery) return items

    items[id] = {
      ...(done ? { done } : {}),
      ...(mastery ? { mastery } : {}),
      ...(typeof rawItem.updatedAt === 'string'
        ? { updatedAt: rawItem.updatedAt }
        : {}),
    }

    return items
  }, {})
}

function normalizeImportedNotes(
  value: unknown,
  fallbackUpdatedAt: string,
): UserNotes {
  if (!isRecord(value)) return {}

  return Object.entries(value).reduce<UserNotes>((items, [id, rawNote]) => {
    if (!isRecord(rawNote) || typeof rawNote.content !== 'string') return items

    const content = rawNote.content.trim()
    if (!content) return items

    items[id] = {
      content: rawNote.content,
      updatedAt:
        typeof rawNote.updatedAt === 'string'
          ? rawNote.updatedAt
          : fallbackUpdatedAt,
    }

    return items
  }, {})
}

function normalizeThemePreference(value: unknown): ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system'
    ? value
    : 'system'
}

function normalizeSyncPayload(value: unknown): AlgoTopSyncPayload {
  if (!isRecord(value) || !isRecord(value.progress) || !isRecord(value.notes)
    || (value.app !== undefined && value.app !== 'AlgoTop')
    || (value.schemaVersion !== undefined && value.schemaVersion !== 1)
    || !Object.values(value.notes).every(item => isRecord(item) && typeof item.content === 'string')
    || !Object.values(value.progress).every(isRecord)) {
    throw new Error('无法识别此备份')
  }

  const preferences = isRecord(value.preferences) ? value.preferences : {}
  const exportedAt =
    typeof value.exportedAt === 'string'
      ? value.exportedAt
      : new Date().toISOString()

  return {
    schemaVersion: 1,
    app: 'AlgoTop',
    exportedAt,
    user: undefined,
    localProfile: normalizeImportedLocalProfile(value.localProfile),
    progress: normalizeImportedProgress(value.progress),
    notes: normalizeImportedNotes(value.notes, exportedAt),
    preferences: {
      filters: normalizeImportedFilters(preferences.filters),
      theme: normalizeThemePreference(preferences.theme),
    },
  }
}

function compareUserPayload(payload: AlgoTopSyncPayload) {
  const sortRecord = <T,>(record: Record<string, T> = {}) =>
    Object.fromEntries(
      Object.entries(record).sort(([left], [right]) => left.localeCompare(right)),
    )
  const profile = payload.localProfile ?? DEFAULT_LOCAL_PROFILE

  return JSON.stringify({
    progress: sortRecord(payload.progress),
    notes: sortRecord(payload.notes),
    localProfile: {
      name: profile.name,
      avatarUrl: profile.avatarUrl,
    },
  })
}

function hasUserPayloadData(payload: AlgoTopSyncPayload) {
  const profile = payload.localProfile

  return (
    Object.keys(payload.progress ?? {}).length > 0 ||
    Object.keys(payload.notes ?? {}).length > 0 ||
    Boolean(
      profile &&
        (profile.name !== DEFAULT_LOCAL_PROFILE.name || profile.avatarUrl),
    )
  )
}


function readInitialFilters(notesOnly: boolean): Filters {
  const params = new URLSearchParams(window.location.search)
  if (notesOnly === (window.location.hash === '#notes')
    && Object.keys(initialFilters).some(key => params.has(key))) {
    const values = Object.fromEntries(params)
    const page = Number(values.page)
    return {
      ...normalizeImportedFilters({
        ...values,
        cap: Number(values.cap),
        completion: values.completion || values.status,
      }),
      page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    }
  }

  try {
    const raw = window.localStorage.getItem(notesOnly ? NOTES_FILTER_KEY : FILTER_STORAGE_KEY)
    if (raw) return { ...normalizeImportedFilters(JSON.parse(raw)), search: '' }
  } catch {
    return initialFilters
  }
  return initialFilters
}

function syncFiltersToUrl(filters: Filters) {
  if (typeof window === 'undefined') return

  const params = new URLSearchParams(window.location.search)
  Object.keys(initialFilters).forEach(key => params.delete(key))
  Object.entries(filters).forEach(([key, value]) => {
    if (key === 'page' && value === 1) return
    if (key === 'ordering' && value === '-frequency') return
    if (!value) return
    params.set(key, String(value))
  })

  const query = params.toString()
  const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
  if (nextUrl !== window.location.pathname + window.location.search + window.location.hash) {
    window.history.replaceState(window.history.state, '', nextUrl)
  }
}

function syncFiltersToStorage(filters: Filters, key: string) {
  if (typeof window === 'undefined') return

  const persisted: Partial<PersistedFilters> = {
    cap: filters.cap || undefined,
    company: filters.company || undefined,
    department: filters.department || undefined,
    job: filters.job || undefined,
    level: filters.level || undefined,
    tag: filters.tag || undefined,
    completion: filters.completion || undefined,
    status: filters.status || undefined,
    ordering:
      filters.ordering === initialFilters.ordering
        ? undefined
        : filters.ordering,
  }

  if (Object.values(persisted).some(Boolean)) {
    window.localStorage.setItem(key, JSON.stringify(persisted))
  } else {
    window.localStorage.removeItem(key)
  }
}

function readStoredProgress(): UserProgress {
  if (typeof window === 'undefined') return {}

  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY)
    if (!raw) return {}

    const parsed = JSON.parse(raw) as Record<
      string,
      { mastery?: number; done?: boolean; updatedAt?: unknown }
    >
    return Object.entries(parsed).reduce<UserProgress>((items, [id, item]) => {
      const mastery = item.mastery ?? 0
      const done = Boolean(item.done)
      const next: UserProgress[string] = {}

      if (mastery === 1 || mastery === 2 || mastery === 3) {
        next.mastery = mastery
      }
      if (done) {
        next.done = done
      }
      if (!next.done && !next.mastery) return items

      if (typeof item.updatedAt === 'string') {
        next.updatedAt = item.updatedAt
      }

      items[id] = next

      return items
    }, {})
  } catch {
    return {}
  }
}

function formatDateKey(date: Date) {
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')

  return `${year}-${month}-${day}`
}

function buildActivityDays(progress: UserProgress, notes: UserNotes) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const counts = new Map<string, number>()
  for (let index = ACTIVITY_DAY_COUNT - 1; index >= 0; index -= 1) {
    const day = new Date(today)
    day.setDate(today.getDate() - index)
    counts.set(formatDateKey(day), 0)
  }

  const addActivity = (value?: string) => {
    if (!value) return

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return

    const key = formatDateKey(date)
    if (!counts.has(key)) return

    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  Object.values(progress).forEach((item) => addActivity(item.updatedAt))
  Object.values(notes).forEach((note) => addActivity(note.updatedAt))

  return Array.from(counts, ([date, count]) => ({ date, count }))
}

function getSystemTheme(): Theme {
  if (typeof window === 'undefined') return 'light'

  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

function readInitialThemePreference(): ThemePreference {
  try {
    return normalizeThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    return 'system'
  }
}

// Do not rewrite existing user data just because the page was opened.
function useSaveChanges<T>(value: T, write: (value: T) => void, onError: () => void) {
  const previous = useRef(value)
  useEffect(() => {
    if (Object.is(value, previous.current)) return
    previous.current = value
    try {
      write(value)
    } catch {
      onError()
    }
  }, [value, write, onError])
}

export function App() {
  const [filters, setFilters] = useState<Filters>(() => readInitialFilters(false))
  const [noteFilters, setNoteFilters] = useState<Filters>(() => readInitialFilters(true))
  const [notesOnly, setNotesOnly] = useState(() => window.location.hash === '#notes')
  const [storageError, setStorageError] = useState(false)
  const reportStorageError = useCallback(() => setStorageError(true), [])
  const [progress, setProgress] = useState<UserProgress>(() =>
    readStoredProgress(),
  )
  const [notes, setNotes] = useState<UserNotes>(() => readStoredNotes())
  const [localProfile, setLocalProfile] = useState<LocalProfile>(() =>
    readStoredLocalProfile(),
  )
  const [githubUser, setGithubUser] = useState<GithubUser | null>(() =>
    readStoredGithubUser(),
  )
  const [githubToken, setGithubToken] = useState(() => {
    try {
      return readStoredGithubToken()
    } catch {
      return ''
    }
  })
  const [gistSyncMeta, setGistSyncMeta] = useState<GistSyncMeta>(() =>
    readStoredGistSyncMeta(),
  )
  const [themePreference, setThemePreference] = useState<ThemePreference>(() =>
    readInitialThemePreference(),
  )
  const [systemTheme, setSystemTheme] = useState<Theme>(() => getSystemTheme())
  const [isLoginDialogOpen, setIsLoginDialogOpen] = useState(false)
  const [isProfileDialogOpen, setIsProfileDialogOpen] = useState(false)
  const [isNoteListOpen, setIsNoteListOpen] = useState(false)
  const [githubLoginError, setGithubLoginError] = useState('')
  const [isGithubLoginLoading, setIsGithubLoginLoading] = useState(false)
  const [syncMessage, setSyncMessage] = useState(
    gistSyncMeta.lastSyncedAt ? '已连接 Gist' : '',
  )
  const [isGistSyncing, setIsGistSyncing] = useState(false)
  const [activeNoteQuestion, setActiveNoteQuestion] = useState<Question | null>(
    null,
  )
  const [activeNoteDraft, setActiveNoteDraft] = useState('')
  const theme = themePreference === 'system' ? systemTheme : themePreference
  const githubOAuthConfig = useMemo(() => getGithubOAuthConfig(), [])
  const authRequest = useRef<ReturnType<typeof completeGithubOAuthLogin>>()

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useSaveChanges(themePreference, value => {
    if (value === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY)
    else window.localStorage.setItem(THEME_STORAGE_KEY, value)
  }, reportStorageError)

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light')
    }

    media.addEventListener('change', handleChange)
    return () => media.removeEventListener('change', handleChange)
  }, [])

  useEffect(() => {
    const callback = new URLSearchParams(window.location.search)
    if (!callback.has('code') && !callback.has('error')) return

    if (!githubOAuthConfig) {
      setGithubLoginError('GitHub OAuth 登录未配置')
      setIsLoginDialogOpen(true)
      clearGithubOAuthCallbackUrl()
      return
    }

    let isMounted = true
    setIsGithubLoginLoading(true)
    setGithubLoginError('')

    authRequest.current ??= completeGithubOAuthLogin(githubOAuthConfig)
    authRequest.current.then((result) => {
        if (!isMounted || !result) return
        setGithubUser(result.user)
        setGithubToken(result.token)
        setIsLoginDialogOpen(false)
        setIsProfileDialogOpen(true)
        setSyncMessage('可同步 Gist')
      })
      .catch((error) => {
        if (!isMounted) return
        setGithubLoginError(error instanceof Error ? error.message : 'GitHub 登录失败')
        setIsLoginDialogOpen(true)
      })
      .finally(() => {
        if (!isMounted) return
        setIsGithubLoginLoading(false)
        clearGithubOAuthCallbackUrl()
      })

    return () => {
      isMounted = false
    }
  }, [githubOAuthConfig])

  useSaveChanges(progress, value => {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(value))
  }, reportStorageError)
  useSaveChanges(notes, writeStoredNotes, reportStorageError)
  useSaveChanges(localProfile, writeStoredLocalProfile, reportStorageError)
  useSaveChanges(githubUser, writeStoredGithubUser, reportStorageError)
  useSaveChanges(githubToken, writeStoredGithubToken, reportStorageError)
  useSaveChanges(gistSyncMeta, writeStoredGistSyncMeta, reportStorageError)
  useSaveChanges(filters, value => syncFiltersToStorage(value, FILTER_STORAGE_KEY), reportStorageError)
  useSaveChanges(noteFilters, value => syncFiltersToStorage(value, NOTES_FILTER_KEY), reportStorageError)

  useEffect(() => {
    const switchView = () => {
      setNotesOnly(window.location.hash === '#notes')
      setActiveNoteQuestion(null)
      setActiveNoteDraft('')
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', switchView)
    return () => window.removeEventListener('hashchange', switchView)
  }, [])

  const viewFilters = notesOnly ? noteFilters : filters
  useLayoutEffect(() => {
    syncFiltersToUrl(viewFilters)
  }, [viewFilters, notesOnly])

  const profileOpen = isLoginDialogOpen || isProfileDialogOpen || isNoteListOpen
  useLayoutEffect(() => {
    if (!profileOpen) return
    const background = document.querySelector<HTMLElement>('.practice')!
    const previous = document.activeElement as HTMLElement
    background.inert = true
    document.querySelector<HTMLElement>('[role="dialog"] :is(input:not([type=hidden]), button)')?.focus()
    return () => {
      background.inert = false
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [profileOpen, isLoginDialogOpen, isProfileDialogOpen, isNoteListOpen])

  useEffect(() => {
    if (
      !isLoginDialogOpen &&
      !isProfileDialogOpen &&
      !isNoteListOpen &&
      !activeNoteQuestion
    ) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) {
        setIsLoginDialogOpen(false)
        setIsProfileDialogOpen(false)
        setIsNoteListOpen(false)
        setActiveNoteQuestion(null)
        setActiveNoteDraft('')
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeNoteQuestion, isLoginDialogOpen, isNoteListOpen, isProfileDialogOpen])

  const catalog = useAlgoTopQuery({
    queryKey: ['codetop'],
    queryFn: loadLocalData,
    staleTime: Infinity,
  })

  const noteQuestionMap = useMemo(() => {
    const questions = catalog.data ? questionsByIds(catalog.data, Object.keys(notes), progress) : []
    return new Map(questions.map(question => [String(question.id), question]))
  }, [catalog.data, progress, notes])
  const noteEntries = useMemo(
    () =>
      Object.entries(notes)
        .filter(([, note]) => hasQuestionNote(note))
        .map(([id, note]) => ({
          id,
          note,
          question: noteQuestionMap.get(id),
        }))
        .sort(
          (a, b) =>
            new Date(b.note.updatedAt).getTime() - new Date(a.note.updatedAt).getTime(),
        ),
    [noteQuestionMap, notes],
  )
  const progressStats = useMemo(() => {
    const items = Object.values(progress)
    const doneCount = items.filter((item) => item.done).length

    return {
      doneCount,
    }
  }, [progress])
  const activityDays = useMemo(
    () => buildActivityDays(progress, notes),
    [notes, progress],
  )
  const setQuestionMastery = useCallback(
    (id: number, mastery: MasteryRating) => {
      setProgress((current) => {
        const key = String(id)
        const next = { ...current }
        const item = { ...(next[key] ?? {}) }
        const previousMastery = item.mastery ?? 0

        if (previousMastery === mastery) return current

        if (mastery === 0) {
          delete item.mastery
        } else {
          item.mastery = mastery
        }

        if (!item.done && !item.mastery) {
          delete next[key]
        } else {
          item.updatedAt = new Date().toISOString()
          next[key] = item
        }

        return next
      })
    },
    [],
  )
  const setQuestionDone = useCallback((id: number, done: boolean) => {
    setProgress((current) => {
      const key = String(id)
      const next = { ...current }
      const item = { ...(next[key] ?? {}) }

      if (Boolean(item.done) === done) return current

      if (done) {
        item.done = true
      } else {
        delete item.done
      }

      if (!item.done && !item.mastery) {
        delete next[key]
      } else {
        item.updatedAt = new Date().toISOString()
        next[key] = item
      }

      return next
    })
  }, [])
  const openQuestionNote = useCallback(
    (question: Question) => {
      setActiveNoteQuestion(question)
      setActiveNoteDraft(
        notes[String(question.id)]?.content ?? makeDefaultNoteContent(question),
      )
    },
    [notes],
  )
  const closeQuestionNote = useCallback(() => {
    setActiveNoteQuestion(null)
    setActiveNoteDraft('')
  }, [])
  const setQuestionNote = useCallback((question: Question, content: string) => {
    setNotes((current) => {
      const key = String(question.id)
      const shouldSave =
        content.trim().length > 0 && !isDefaultNoteContent(question, content)

      if (!shouldSave && !current[key]) return current
      if (shouldSave && current[key]?.content === content) return current

      const next = { ...current }

      if (!shouldSave) {
        delete next[key]
      } else {
        next[key] = {
          content,
          updatedAt: new Date().toISOString(),
        }
      }

      return next
    })
  }, [])
  const exportQuestionNote = useCallback(
    (question: Question) => {
      const note = notes[String(question.id)]
      if (!hasQuestionNote(note)) return

      const blob = new window.Blob([makeNoteMarkdown(question, note)], {
        type: 'text/markdown;charset=utf-8',
      })
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = url
      link.download = makeNoteFilename(question)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    },
    [notes],
  )
  const beginGithubLogin = useCallback(async () => {
    if (!githubOAuthConfig) {
      setGithubLoginError('GitHub OAuth 登录未配置')
      setIsLoginDialogOpen(true)
      return
    }

    setIsGithubLoginLoading(true)
    setGithubLoginError('')

    try {
      await startGithubOAuthLogin(githubOAuthConfig)
    } catch (error) {
      setGithubLoginError(error instanceof Error ? error.message : 'GitHub 登录失败')
      setIsLoginDialogOpen(true)
      setIsGithubLoginLoading(false)
    }
  }, [githubOAuthConfig])
  const logoutGithub = useCallback(() => {
    setGithubUser(null)
    setGithubToken('')
    setGistSyncMeta({})
    setIsProfileDialogOpen(false)
    setSyncMessage('')
  }, [])
  const updateLocalProfile = useCallback((profile: LocalProfile) => {
    setLocalProfile({
      name: profile.name,
      avatarUrl: profile.avatarUrl,
      updatedAt: new Date().toISOString(),
    })
  }, [])
  const exportAllNotes = useCallback(() => {
    const items = noteEntries.map(({ id, question, note }) => ({
      id,
      question,
      note,
    }))

    if (items.length === 0) return

    downloadTextFile(
      `algotop-notes-${formatDateStamp()}.md`,
      makeAllNotesMarkdown(items),
      'text/markdown;charset=utf-8',
    )
  }, [noteEntries])
  const exportLocalBackup = useCallback(() => {
    const payload = createSyncPayload({
      user: githubUser,
      progress,
      notes,
      filters,
      theme: themePreference,
      localProfile,
    })

    downloadTextFile(
      `algotop-backup-${formatDateStamp()}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8',
    )
  }, [filters, githubUser, localProfile, notes, progress, themePreference])
  const applyExternalPayload = useCallback(
    (rawPayload: unknown) => {
      const payload = normalizeSyncPayload(rawPayload)
      const currentPayload = createSyncPayload({
        user: githubUser,
        progress,
        notes,
        filters,
        theme: themePreference,
        localProfile,
      })
      const comparablePayload = {
        ...payload,
        localProfile: payload.localProfile ?? currentPayload.localProfile,
      }
      const hasConflict =
        hasUserPayloadData(currentPayload) &&
        compareUserPayload(currentPayload) !== compareUserPayload(comparablePayload)

      if (hasConflict && !window.confirm('覆盖当前进度和笔记？')) {
        setSyncMessage('已取消')
        return false
      }

      setProgress(payload.progress ?? {})
      setNotes(payload.notes ?? {})
      if (payload.localProfile) {
        setLocalProfile(payload.localProfile)
      }
      setFilters(payload.preferences?.filters ?? initialFilters)
      setThemePreference(normalizeThemePreference(payload.preferences?.theme))

      return true
    },
    [filters, githubUser, localProfile, notes, progress, themePreference],
  )
  // A user can update a note while a Gist is in flight. Check conflicts
  // against the latest state when the response actually arrives.
  const applyCurrentPayload = useRef(applyExternalPayload)
  useLayoutEffect(() => {
    applyCurrentPayload.current = applyExternalPayload
  }, [applyExternalPayload])

  const importLocalBackup = useCallback(
    async (file: File) => {
      try {
        if (applyCurrentPayload.current(JSON.parse(await file.text()))) {
          setSyncMessage('已导入')
        }
      } catch {
        setSyncMessage('导入失败')
      }
    },
    [],
  )
  const pushGistSync = useCallback(async () => {
    if (!githubToken) {
      setIsProfileDialogOpen(false)
      setIsLoginDialogOpen(true)
      return
    }

    setIsGistSyncing(true)
    setSyncMessage('上传中')

    try {
      const nextMeta = await pushAlgoTopGist({
        token: githubToken,
        gistId: gistSyncMeta.gistId,
        payload: createSyncPayload({
          user: githubUser,
          progress,
          notes,
          filters,
          theme: themePreference,
          localProfile,
        }),
      })

      setGistSyncMeta(nextMeta)
      setSyncMessage('已上传到 Gist')
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : '上传失败')
    } finally {
      setIsGistSyncing(false)
    }
  }, [
    filters,
    gistSyncMeta.gistId,
    githubToken,
    githubUser,
    localProfile,
    notes,
    progress,
    themePreference,
  ])
  const pullGistSync = useCallback(async () => {
    if (!githubToken) {
      setIsProfileDialogOpen(false)
      setIsLoginDialogOpen(true)
      return
    }

    setIsGistSyncing(true)
    setSyncMessage('拉取中')

    try {
      const { payload, meta } = await pullAlgoTopGist(githubToken, gistSyncMeta.gistId)
      if (applyCurrentPayload.current(payload)) {
        setGistSyncMeta(meta)
        setSyncMessage('已拉取')
      }
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : '拉取失败')
    } finally {
      setIsGistSyncing(false)
    }
  }, [gistSyncMeta.gistId, githubToken])

  return (
    <>
      <Practice
        key={notesOnly ? 'notes' : 'problems'}
        filters={viewFilters}
        onFilters={notesOnly ? setNoteFilters : setFilters}
        progress={progress}
        notes={notes}
        notesOnly={notesOnly}
        storageError={storageError}
        modalOpen={profileOpen || Boolean(activeNoteQuestion)}
        dark={theme === 'dark'}
        onToggleTheme={() => setThemePreference(theme === 'dark' ? 'light' : 'dark')}
        data={catalog.data}
        error={catalog.isError}
        onRetry={() => catalog.refetch()}
        onDone={setQuestionDone}
        onRate={setQuestionMastery}
        onNote={openQuestionNote}
        onManageNotes={() => setIsNoteListOpen(true)}
        account={
          <AccountMenu
            user={githubUser}
            localProfile={localProfile}
            noteCount={noteEntries.length}
            syncMessage={syncMessage}
            isSyncing={isGistSyncing}
            themePreference={themePreference}
            onThemeChange={setThemePreference}
            onOpenProfile={() => setIsProfileDialogOpen(true)}
            onOpenNotes={() => setIsNoteListOpen(true)}
            onLogin={() => {
              setGithubLoginError('')
              setIsLoginDialogOpen(true)
            }}
            onLogout={logoutGithub}
            onPushSync={pushGistSync}
            onPullSync={pullGistSync}
          />
        }
      />

      {isLoginDialogOpen && (
        <LoginDialog
          error={githubLoginError}
          isConfigured={Boolean(githubOAuthConfig)}
          isLoading={isGithubLoginLoading}
          onClose={() => setIsLoginDialogOpen(false)}
          onLogin={beginGithubLogin}
        />
      )}

      {isProfileDialogOpen && (
        <ProfileDialog
          user={githubUser}
          localProfile={localProfile}
          stats={progressStats}
          noteCount={noteEntries.length}
          activityDays={activityDays}
          gistUrl={gistSyncMeta.gistUrl}
          lastSyncedAt={gistSyncMeta.lastSyncedAt}
          syncMessage={syncMessage}
          isSyncing={isGistSyncing}
          onClose={() => setIsProfileDialogOpen(false)}
          onLogin={() => {
            setGithubLoginError('')
            setIsProfileDialogOpen(false)
            setIsLoginDialogOpen(true)
          }}
          onLogout={logoutGithub}
          onLocalProfileChange={updateLocalProfile}
          onExportNotes={exportAllNotes}
          onExportBackup={exportLocalBackup}
          onImportBackup={importLocalBackup}
          onPushSync={pushGistSync}
          onPullSync={pullGistSync}
        />
      )}

      {isNoteListOpen && (
        <NoteListDialog
          notes={noteEntries}
          onClose={() => setIsNoteListOpen(false)}
          onExportNotes={exportAllNotes}
          onOpenNote={(question) => {
            setIsNoteListOpen(false)
            openQuestionNote(question)
          }}
        />
      )}

      {activeNoteQuestion && (
        <div className="practice note-window">
          <Suspense fallback={<div className="note-page-layer" role="status">正在打开笔记…</div>}>
            <NoteEditorDialog
              question={{
                ...activeNoteQuestion,
                done: !!progress[activeNoteQuestion.id]?.done,
                rate: progress[activeNoteQuestion.id]?.mastery ?? 0,
              }}
              dark={theme === 'dark'}
              storageError={storageError}
              onDone={(q, done) => setQuestionDone(q.id, done)}
              onRate={(q, rate) => setQuestionMastery(q.id, rate)}
              note={notes[String(activeNoteQuestion.id)]}
              value={activeNoteDraft}
              onChange={(value) => {
                setActiveNoteDraft(value)
                setQuestionNote(activeNoteQuestion, value)
              }}
              onClose={closeQuestionNote}
              onExport={() => exportQuestionNote(activeNoteQuestion)}
            />
          </Suspense>
        </div>
      )}
    </>
  )
}
