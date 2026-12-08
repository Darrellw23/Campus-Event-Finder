import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';
import { shortWhen } from '../format.js';

export function EventCard({ event, selectable, selected, onSelect, footer }) {
  const id = useId();
  return (
    <article className={`event-card${event.status === 'cancelled' ? ' is-cancelled' : ''}`}>
      {selectable && (
        <input type="checkbox" className="event-card__check" id={id} checked={selected}
          onChange={(e) => onSelect(e.target.checked)} aria-label={`Select ${event.title}`} />
      )}
      <div className="event-card__body">
        <h3 className="event-card__title">
          {event.title}
          {event.status === 'cancelled' && <span className="badge badge--error">Cancelled</span>}
        </h3>
        <p className="event-card__meta">{shortWhen(event.start)} • {event.location}</p>
        <p className="event-card__meta">
          Category: {event.category}
          {event.eventType !== 'In person' && <> • {event.eventType}</>}
        </p>
        {footer}
      </div>
      <Link className="btn btn--secondary btn--sm" to={`/events/${event.id}`} aria-label={`View event: ${event.title}`}>
        View Event
      </Link>
    </article>
  );
}

export function Modal({ title, onClose, children, labelledBy }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('button, a, input')?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={labelledBy} ref={ref}>
        {title && <h2 id={labelledBy} className="modal__title">{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function Toggle({ label, checked, onChange, description }) {
  const id = useId();
  return (
    <div className="toggle-row">
      <button type="button" role="switch" id={id} aria-checked={checked}
        className={`toggle${checked ? ' is-on' : ''}`} onClick={() => onChange(!checked)}>
        <span className="toggle__knob" />
      </button>
      <label htmlFor={id}>
        {label}
        {description && <span className="hint">{description}</span>}
      </label>
    </div>
  );
}

export function Field({ label, error, hint, children, id }) {
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error && <p className="hint">{hint}</p>}
      {error && <p className="field__error" id={`${id}-error`} role="alert">⚠ {error}</p>}
    </div>
  );
}

export function Notice({ kind = 'info', children }) {
  return <div className={`notice notice--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function Loading({ label = 'Loading…' }) {
  return <p className="loading" role="status"><span className="spinner" aria-hidden="true" />{label}</p>;
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <p className="empty__title">{title}</p>
      {children}
    </div>
  );
}
