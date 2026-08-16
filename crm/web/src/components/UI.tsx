import type { ButtonHTMLAttributes, PropsWithChildren, ReactNode } from 'react';
import { ArrowRight, Inbox, X } from 'lucide-react';

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`brand-lockup ${compact ? 'brand-lockup--compact' : ''}`} aria-label="CRM home">
      <span className="brand-symbol" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      {!compact && <span className="brand-wordmark">HAUL &amp; HOME</span>}
    </span>
  );
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const initials = name
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  return (
    <span className={`avatar avatar--${size}`} aria-hidden="true">
      {initials}
    </span>
  );
}

export function Pill({ children, tone = 'neutral' }: PropsWithChildren<{ tone?: string }>) {
  return <span className={`pill pill--${tone}`}>{children}</span>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </header>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' }) {
  return (
    <button className={`button button--${variant} button--${size}`} {...props}>
      {children}
    </button>
  );
}

export function MetricCard({
  label,
  value,
  change,
  tone = 'ink',
  children,
}: PropsWithChildren<{ label: string; value: string; change?: string; tone?: string }>) {
  return (
    <article className={`metric-card metric-card--${tone}`}>
      <div className="metric-card__label">{label}</div>
      <strong>{value}</strong>
      {change && <span>{change}</span>}
      {children}
    </article>
  );
}

export function ReadinessPanel({
  icon,
  eyebrow = 'Ready to configure',
  title,
  description,
  bullets,
  action,
}: {
  icon?: ReactNode;
  eyebrow?: string;
  title: string;
  description: string;
  bullets: string[];
  action?: ReactNode;
}) {
  return (
    <section className="readiness-panel">
      <div className="readiness-panel__visual">
        <div className="readiness-panel__orb readiness-panel__orb--one" />
        <div className="readiness-panel__orb readiness-panel__orb--two" />
        <div className="readiness-panel__icon">{icon ?? <Inbox size={32} />}</div>
      </div>
      <div className="readiness-panel__content">
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        <p>{description}</p>
        <ul className="check-list">
          {bullets.map((bullet) => (
            <li key={bullet}>
              <span aria-hidden="true">✓</span>
              {bullet}
            </li>
          ))}
        </ul>
        {action}
      </div>
    </section>
  );
}

export function Modal({ title, description, onClose, children }: PropsWithChildren<{ title: string; description?: string; onClose: () => void }>) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header className="modal__header">
          <div>
            <h2 id="modal-title">{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button className="icon-button" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-state__mark" aria-hidden="true">
        <ArrowRight size={18} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
