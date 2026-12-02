/**
 * The one error boundary behind the shell: a view that throws while rendering
 * takes down the whole React tree, and React's default is to unmount it — an
 * empty window with nothing to click and nothing in the log.
 *
 * Two things make this recoverable rather than merely visible:
 * - `epoch`: retrying re-mounts the children under a new key, so the crashed
 *   state cannot survive the retry;
 * - scope change: moving to another tab (or the whole app changing scope) clears
 *   the error instead of pinning every tab to the first failure.
 *
 * Reporting happens in `componentDidCatch` and never blocks the fallback: the
 * payload is also what `logs:report` receives, and that path is throttled on the
 * main side because a crashed view can throw on every render.
 */
import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react'
import ErrorFallback from './ErrorFallback.tsx'
import { describeError, reportRendererError, toRendererErrorPayload } from '../lib/errorReport.ts'

interface Props {
  /** Where this boundary sits: a tab name, or `app` for the root one. */
  scope: string
  children: ReactNode
}

interface State {
  message: string | null
  /** Incremented on retry; keys the children so they actually re-mount. */
  epoch: number
  /** The scope this state belongs to, so a tab switch can clear the error. */
  scope: string
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { message: null, epoch: 0, scope: '' }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { message: describeError(error) }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    // A different scope is a different screen: do not pin the new tab to the
    // failure of the old one. Bumping the epoch also remounts a clean tree.
    if (state.scope !== props.scope) return { message: null, epoch: state.epoch + 1, scope: props.scope }
    return null
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    // DevTools first (dev only by nature), then the archive.
    console.error(`[${this.props.scope}] render failed`, error)
    reportRendererError(toRendererErrorPayload(error, 'boundary', this.props.scope, info.componentStack))
  }

  private readonly retry = (): void => {
    this.setState(state => ({ message: null, epoch: state.epoch + 1 }))
  }

  render(): ReactNode {
    if (this.state.message !== null) {
      return <ErrorFallback scope={this.props.scope} message={this.state.message} onRetry={this.retry} />
    }
    // Keyed so a retry remounts the subtree (React reuses a tree otherwise, which
    // would leave the crashed component's own state in place).
    return <Fragment key={this.state.epoch}>{this.props.children}</Fragment>
  }
}
