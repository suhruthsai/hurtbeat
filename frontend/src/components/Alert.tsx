import type { ReactNode } from 'react'

interface AlertProps {
  tone: 'error' | 'warning' | 'success' | 'info'
  title?: string
  children: ReactNode
  action?: ReactNode
}

/** Errors and warnings are announced immediately (role="alert"); other tones politely. */
export function Alert({ tone, title, children, action }: AlertProps) {
  return (
    <div className={`alert alert--${tone}`} role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}>
      <div className="alert__body">
        {title && <p className="alert__title">{title}</p>}
        <div className="alert__text">{children}</div>
      </div>
      {action && <div className="alert__action">{action}</div>}
    </div>
  )
}
