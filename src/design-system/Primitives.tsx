import { type ButtonHTMLAttributes, Component, type ReactNode } from 'react';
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
  children,
}: {
  title: string;
  kicker: string;
  children?: ReactNode;
}) {
  return (
    <header className="chapter-head line">
      <div className="grow">
        <p className="eyebrow">{kicker}</p>
        <h1>{title}</h1>
      </div>
      {children}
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

/** A failed import must leave sibling widgets and the rest of the workspace usable. */
export class ViewBoundary extends Component<{ children: ReactNode; label: string }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Problem>
        Couldn’t open {this.props.label}. Check your connection before reloading.
        <Action onClick={() => window.location.reload()}>Reload page</Action>
      </Problem>
    );
  }
}
