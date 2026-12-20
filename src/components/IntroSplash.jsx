import { useCallback, useEffect, useRef, useState } from 'react';
import './intro.css';

export default function IntroSplash({
  lines = [],
  ready = false,
  onDone,
  minMs = 6500,
  maxMs = 18000,
}) {
  const [exiting, setExiting] = useState(false);
  const startedAt = useRef(performance.now());
  const finished = useRef(false);
  const exitTimer = useRef(null);
  const reduceMotion = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setExiting(true);
    exitTimer.current = window.setTimeout(() => {
      onDone?.();
    }, reduceMotion ? 0 : 500);
  }, [onDone, reduceMotion]);

  useEffect(() => {
    if (!ready) return undefined;
    const remaining = reduceMotion
      ? 0
      : Math.max(0, minMs - (performance.now() - startedAt.current));
    const timer = window.setTimeout(finish, remaining);
    return () => window.clearTimeout(timer);
  }, [finish, minMs, ready, reduceMotion]);

  useEffect(() => {
    const timer = window.setTimeout(finish, maxMs);
    return () => window.clearTimeout(timer);
  }, [finish, maxMs]);

  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === 'Escape') finish();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [finish]);

  useEffect(() => () => {
    if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
  }, []);

  return (
    <div
      role="status"
      aria-label="TASSE AI startet. Zum Überspringen klicken oder Escape drücken."
      onClick={finish}
      className={exiting ? 'in-exit' : ''}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        cursor: 'pointer',
        pointerEvents: exiting ? 'none' : 'auto',
      }}
    >
      <div className="in-root" style={{ '--T': '6.5s' }}>
        <div className="in-stars" />
        <div className="in-grid" />
        <div className="in-scan" />
        <div className="in-stage">
          <i className="in-wave" />
          <div className="in-rings">
            <i className="in-r a" />
            <i className="in-r b" />
            <i className="in-r c" />
            <i className="in-r d" />
          </div>
          <i className="in-core" />
        </div>
        <h1 className="in-title" aria-label="TASSE AI">
          {'TASSE AI'.split('').map((character, index) => (
            <span key={index} style={{ '--i': index }}>
              {character === ' ' ? '\u00A0' : character}
            </span>
          ))}
        </h1>
        <div className="in-sub">LOKALE KI</div>
        <div className="in-boot" aria-live="polite">
          {lines.slice(-3).map((line, index) => (
            <span key={line + index} className={'in-ln l' + (index + 1)}>
              &rsaquo; {line}
            </span>
          ))}
        </div>
        <div className="in-bar"><i /></div>
        <div className="in-skip">KLICKEN ODER ESC ZUM ÜBERSPRINGEN</div>
      </div>
    </div>
  );
}
