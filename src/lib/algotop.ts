export type Difficulty = 1 | 2 | 3;
export type MasteryRating = 0 | 1 | 2 | 3;
export type StatusFilter = "" | "unrated" | "rating-1" | "rating-2" | "rating-3";
export type CompletionFilter = "" | "done" | "todo";

export type Filters = {
  page: number;
  /** Zero selects the entire ranking. */
  cap: number;
  search: string;
  company: string;
  department: string;
  job: string;
  level: string;
  tag: string;
  completion: CompletionFilter;
  status: StatusFilter;
  ordering: string;
};

type QuestionEntity = {
  id: number;
  displayId: string;
  title: string;
  level: Difficulty;
  slug: string | null;
  expandedLink: boolean;
};

type RankingItem = {
  questionId: number;
  frequency: number;
  time: string;
};

export type LocalAlgoTopData = {
  generatedAt: string;
  source: {
    pageSize: number;
  };
  taxonomies: {
    companies: Company[];
    departments: Department[];
    jobs: Job[];
    tags: Tag[];
  };
  questions: Record<string, QuestionEntity>;
  indexes: {
    overall: RankingItem[];
    companies: Record<string, RankingItem[]>;
    departments: Record<string, RankingItem[]>;
    jobs: Record<string, RankingItem[]>;
    tags: Record<string, RankingItem[]>;
  };
};

export type Question = {
  id: number;
  displayId: string;
  title: string;
  level: Difficulty;
  date: string;
  frequency: number;
  rate: MasteryRating;
  done: boolean;
  slug: string | null;
  expandedLink: boolean;
};

export type QuestionProgress = {
  done?: boolean;
  mastery?: MasteryRating;
  updatedAt?: string;
};

export type UserProgress = Record<string, QuestionProgress>;

export type Company = {
  id: number;
  name: string;
  is_new: boolean;
};

export type Department = {
  id: number;
  name: string;
  company: number;
};

export type Job = {
  id: number;
  name: string;
  priority: number;
};

export type Tag = {
  id: number;
  name: string;
};

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  1: "容易",
  2: "中等",
  3: "困难",
};

export const initialFilters: Filters = {
  page: 1,
  cap: 0,
  search: "",
  company: "",
  department: "",
  job: "",
  level: "",
  tag: "",
  completion: "",
  status: "",
  ordering: "-frequency",
};

export const ORDERING_LABELS: Record<string, string> = {
  "-frequency": "频度从高到低",
  frequency: "频度从低到高",
  "-time": "最近考察",
  time: "最早考察",
  leetcode: "题号从小到大",
  "-leetcode": "题号从大到小",
};

export async function loadLocalData(): Promise<LocalAlgoTopData> {
  const response = await fetch("/data/codetop.json");
  if (!response.ok) throw new Error(`题库请求失败 ${response.status}`);
  const data: LocalAlgoTopData = await response.json();
  const validRanking = (rows: RankingItem[]) =>
    Array.isArray(rows) &&
    rows.every(({ questionId, frequency, time }) => {
      const question = data.questions[questionId];
      return (
        question?.id === questionId &&
        [1, 2, 3].includes(question.level) &&
        Number.isFinite(frequency) &&
        frequency > 0 &&
        typeof time === "string"
      );
    });
  const groups = ["companies", "departments", "jobs", "tags"] as const;
  if (
    !Number.isInteger(data.source.pageSize) ||
    data.source.pageSize < 1 ||
    typeof data.generatedAt !== "string" ||
    !validRanking(data.indexes.overall) ||
    !data.indexes.overall.length ||
    !groups.every(
      (key) =>
        Array.isArray(data.taxonomies[key]) &&
        data.taxonomies[key].every(({ id }) => validRanking(data.indexes[key][id])),
    )
  ) {
    throw new Error("题库索引不完整");
  }
  return data;
}

function normalizeQuestion(
  entity: QuestionEntity,
  ranking: RankingItem,
  progress: UserProgress,
): Question {
  const itemProgress = progress[String(entity.id)] ?? {};

  return {
    id: entity.id,
    displayId: entity.displayId,
    title: entity.title,
    level: entity.level,
    date: ranking.time.startsWith("1970-01-01") ? "" : ranking.time.slice(0, 10),
    frequency: ranking.frequency,
    rate: itemProgress.mastery ?? 0,
    done: Boolean(itemProgress.done),
    slug: entity.slug,
    expandedLink: entity.expandedLink,
  };
}

type Scope = Pick<Filters, "company" | "department" | "job" | "tag">;

// The most specific index supplies the frequency and date. Other selected
// indexes restrict membership, without adding duplicate observations.
export function rankQuestions(data: LocalAlgoTopData, scope: Scope): Question[] {
  const indexes = [
    ["department", "departments"],
    ["company", "companies"],
    ["job", "jobs"],
    ["tag", "tags"],
  ] as const;
  const selected = indexes
    .filter(([field]) => scope[field])
    .map(([field, key]) => data.indexes[key][scope[field]] ?? []);
  const [source = data.indexes.overall, ...rest] = selected;
  const sets = rest.map((rows) => new Set(rows.map((row) => row.questionId)));
  return source
    .filter(({ questionId }) => sets.every((set) => set.has(questionId)))
    .map((row) => normalizeQuestion(data.questions[row.questionId], row, {}))
    .sort((a, b) => b.frequency - a.frequency);
}

const byNumber = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });

function searchable(value: string) {
  return value.toLocaleLowerCase().replace(/[\s.。#]/g, "");
}

export function filterQuestions(
  ranking: Question[],
  filters: Filters,
  progress: UserProgress,
  notes: Record<string, { content: string }>,
  notesOnly: boolean,
) {
  const term = searchable(filters.search);
  const counts = [0, 0, 0, 0];
  let doneCount = 0;
  const items: Question[] = [];
  // Always take the top N from the original scope, even if the table has
  // been re-sorted, narrowed by difficulty or switched to the notes view.
  const limit = Math.min(filters.cap || ranking.length, ranking.length);
  for (let i = 0; i < limit; i++) {
    const q = ranking[i];
    const note = notes[q.id]?.content ?? "";
    const done = Boolean(progress[q.id]?.done);
    const rate = progress[q.id]?.mastery ?? 0;
    if (notesOnly && !note.trim()) continue;
    if (filters.completion && done !== (filters.completion === "done")) continue;
    if (filters.status && filters.status !== (rate ? "rating-" + rate : "unrated")) continue;
    if (
      term &&
      !searchable(q.displayId + q.title).includes(term) &&
      !String(q.id).includes(term) &&
      !searchable(note).includes(term)
    )
      continue;
    counts[q.level]++;
    if (filters.level && q.level !== Number(filters.level)) continue;
    items.push({ ...q, done, rate });
    if (done) doneCount++;
  }

  const direction = filters.ordering.startsWith("-") ? -1 : 1;
  if (filters.ordering !== "-frequency") {
    const field = filters.ordering.replace("-", "");
    items.sort((a, b) => {
      if (field === "time") {
        if (!a.date || !b.date) return Number(!a.date) - Number(!b.date);
        return direction * a.date.localeCompare(b.date);
      }
      if (field === "leetcode") return direction * byNumber.compare(a.displayId, b.displayId);
      return direction * (a.frequency - b.frequency);
    });
  }
  return { items, counts, doneCount };
}

export function questionsByIds(data: LocalAlgoTopData, ids: string[], progress: UserProgress) {
  const overallRankingById = new Map(
    data.indexes.overall.map((ranking) => [String(ranking.questionId), ranking]),
  );

  return ids
    .map((id) => {
      const key = String(id);
      const entity = data.questions[key];
      if (!entity) return null;

      return normalizeQuestion(
        entity,
        overallRankingById.get(key) ?? {
          questionId: entity.id,
          frequency: 0,
          time: data.generatedAt,
        },
        progress,
      );
    })
    .filter((question): question is Question => Boolean(question));
}

export function buildQuestionUrl(question: Question) {
  if (!question.slug) return "";
  if (question.expandedLink) return /^https?:\/\//i.test(question.slug) ? question.slug : "";
  return `https://leetcode.cn/problems/${question.slug}`;
}
