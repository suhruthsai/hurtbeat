import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  /** What failed, in the patient's words, e.g. "the trend chart". */
  what: string
  children: ReactNode
}

interface State {
  failed: boolean
}

/**
 * Contains rendering errors to one part of the page. Without it, a bug in
 * one panel blanks the whole app, including the form a patient may be
 * filling in.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`Hurtbeat: failed to render ${this.props.what}`, error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="alert alert--error" role="alert">
        <div className="alert__body">
          <p className="alert__title">We couldn’t show {this.props.what}</p>
          <div className="alert__text">Your entries are safe. Reloading the page usually fixes this.</div>
        </div>
        <div className="alert__action">
          <button type="button" className="button button--secondary button--small" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </div>
    )
  }
}
