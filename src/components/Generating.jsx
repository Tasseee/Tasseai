import React from 'react';

export default function Generating({ label = 'Antwort wird erstellt' }) {
  return (
    <div className="tasse-generating" role="status" aria-live="polite" aria-atomic="true">
      <span className="tg-orbit" aria-hidden="true">
        <i className="tg-ring" />
        <i className="tg-orb" />
      </span>
      <span className="tg-shimmer">{label}</span>
      <span className="tg-dots" aria-hidden="true">
        <i className="tg-dot" />
        <i className="tg-dot" style={{ animationDelay: '.15s' }} />
        <i className="tg-dot" style={{ animationDelay: '.3s' }} />
      </span>
    </div>
  );
}
