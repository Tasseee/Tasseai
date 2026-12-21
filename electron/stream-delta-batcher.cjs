'use strict';
function createStreamDeltaBatcher(onDelta, { intervalMs = 32, maxChars = 384 } = {}) {
  if (typeof onDelta !== 'function') throw new TypeError('onDelta muss eine Funktion sein.');
  const interval = Math.max(8, Math.min(250, Math.floor(Number(intervalMs) || 32)));
  const maximum = Math.max(32, Math.min(8192, Math.floor(Number(maxChars) || 384)));
  let buffered = ''; let timer = null; let closed = false;
  const flush = () => { if (timer !== null) { clearTimeout(timer); timer = null; } if (!buffered) return; const chunk = buffered; buffered = ''; onDelta(chunk); };
  return {
    push(value) { if (closed || value == null) return; buffered += String(value); if (buffered.length >= maximum) flush(); else if (timer === null) timer = setTimeout(() => { timer = null; try { flush(); } catch { /* Timer failures must not break model streaming. */ } }, interval); },
    flush() { if (!closed) flush(); },
    close() { if (closed) return; flush(); closed = true; },
    cancel() { if (timer !== null) clearTimeout(timer); timer = null; buffered = ''; closed = true; },
  };
}
module.exports = { createStreamDeltaBatcher };
