import { type ButtonHTMLAttributes, Component, type ReactNode } from 'react';
import { Print, printOf } from './Print';

export function Action({
  tone = '',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'tonal' | 'danger' | 'ghost' | '';
}) {
  return <button type="button" className={`action ${tone} ${className}`} {...props} />;
}
export function Heading({
  title,
  kicker,
  tip,
  room,
  children,
}: {
  title: string;
  kicker: string;
  /** The lantern that explains this page. */
  tip?: ReactNode;
  /** Whose drawing stands on the edge of the page. */
  room?: string;
  children?: ReactNode;
}) {
  return (
    <header className="chapter-head line">
      <div className="grow">
        <div className="lit">
          <p className="eyebrow">{kicker}</p>
          {tip}
        </div>
        <h1>{title}</h1>
      </div>
      {children}
      {room && <Print motif={printOf(room)} />}
    </header>
  );
}
export function Skeleton({
  label = 'Opening your space…',
  shape = 'page',
}: {
  label?: string;
  shape?: 'page' | 'reading' | 'ledger' | 'widget';
}) {
  return (
    <div role="status" className="skeleton stack" data-shape={shape}>
      <span className="quiet">{label}</span>
      <i />
      <i />
      <i />
    </div>
  );
}
export function Problem({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return (
    <div role="alert" className="problem line">
      <span className="grow">{children}</span>
      {retry && <Action onClick={retry}>Retry</Action>}
    </div>
  );
}

/** What someone sees when a part failed: plain words, a way forward, and the facts folded away. */
export function Recover({
  title,
  children,
  actions,
  details,
  page = false,
}: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
  details?: string;
  page?: boolean;
}) {
  const Title = page ? 'h1' : 'h2';
  const notice = (
    <section role="alert" className="recover stack">
      <Title>{title}</Title>
      <p>{children}</p>
      <div className="line">{actions}</div>
      {details && (
        <details>
          <summary>Technical details</summary>
          <pre>{details}</pre>
        </details>
      )}
    </section>
  );
  return page ? <main className="page">{notice}</main> : notice;
}

/** A failed view must leave its siblings and the rest of the workspace usable. */
export class ViewBoundary extends Component<{
  children: ReactNode;
  fallback: (error: unknown, retry: () => void) => ReactNode;
}> {
  state: { failure?: { error: unknown } } = {};
  static getDerivedStateFromError(error: unknown) {
    return { failure: { error } };
  }
  retry = () => this.setState({ failure: undefined });
  render() {
    const { failure } = this.state;
    return failure ? this.props.fallback(failure.error, this.retry) : this.props.children;
  }
}
