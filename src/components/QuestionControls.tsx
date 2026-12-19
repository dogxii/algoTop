import { Check, Star } from 'lucide-react'
import { DIFFICULTY_LABEL, type Question, type MasteryRating } from '../lib/algotop'

export function Difficulty({ question }: { question: Question }) {
  return <span className={'difficulty l' + question.level}>{DIFFICULTY_LABEL[question.level]}</span>
}

export function DoneButton({
  question,
  showText,
  onChange,
}: {
  question: Question
  showText?: boolean
  onChange: (question: Question, done: boolean) => void
}) {
  return (
    <button
      className="doneButton"
      role="checkbox"
      aria-checked={question.done}
      aria-label={question.title + '，已做'}
      title={question.done ? '标为未做' : '标为已做'}
      onClick={() => onChange(question, !question.done)}
    >
      <span className="box">{question.done && <Check aria-hidden />}</span>
      {showText && (question.done ? '已做' : '未做')}
    </button>
  )
}

export function MasteryStars({
  question,
  onChange,
}: {
  question: Question
  onChange: (question: Question, rating: MasteryRating) => void
}) {
  return (
    <div className="stars" role="group" aria-label="掌握程度">
      {([1, 2, 3] as const).map((value) => {
        const selected = question.rate === value
        const title = selected ? '清除星级' : '标为 ' + value + ' 星'
        return (
          <button
            key={value}
            aria-pressed={selected}
            title={title}
            aria-label={question.title + '，' + title}
            className={value <= question.rate ? 'filled' : ''}
            onClick={() => onChange(question, selected ? 0 : value)}
          >
            <Star aria-hidden />
          </button>
        )
      })}
    </div>
  )
}
