import { X } from 'lucide-react'
import { useLayoutEffect, useRef, type ReactNode } from 'react'

type Props = {
  title: ReactNode
  children: ReactNode
  className?: string
  onClose: () => void
}

export function PracticeDialog({ title, children, className, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const panel = ref.current!
    const html = document.documentElement
    html.style.setProperty('--gutter', Math.max(0, window.innerWidth - html.clientWidth) + 'px')
    panel.showModal()
    return () => {
      panel.close()
      html.style.removeProperty('--gutter')
    }
  }, [])

  return (
    <dialog
      id="panel"
      className={className}
      ref={ref}
      aria-labelledby="dialogTitle"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const rect = event.currentTarget.getBoundingClientRect()
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          onClose()
      }}
    >
      <div className="titleBar">
        <h2 id="dialogTitle">{title}</h2>
        <button className="icon" aria-label="关闭" title="关闭" onClick={onClose}>
          <X aria-hidden />
        </button>
      </div>
      {children}
    </dialog>
  )
}
