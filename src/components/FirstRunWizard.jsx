import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Coffee, FolderOpen, HardDrive, RefreshCw, Settings, ShieldCheck, X } from 'lucide-react';

export default function FirstRunWizard({ health, onOpenSettings, onOpenClips, onDismiss }) {
  const [clipStatus, setClipStatus] = useState(null);
  const [hardware, setHardware] = useState(null);
  const [checking, setChecking] = useState(false);

  const refresh = useCallback(async () => {
    setChecking(true);
    const [clips, pc] = await Promise.allSettled([
      window.tasse.clipStatus(),
      window.tasse.hardware(),
    ]);
    setClipStatus(clips.status === 'fulfilled' ? clips.value : null);
    setHardware(pc.status === 'fulfilled' ? pc.value : null);
    setChecking(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const modelReady = Boolean(health?.ok && health?.models?.length);
  const missingTools = clipStatus?.tools
    ? Object.values(clipStatus.tools).filter(item => !item.available).length
    : 4;
  const gpu = hardware?.gpus?.[0]?.name || 'Keine NVIDIA-GPU erkannt';

  return (
    <div className="setup-wizard-backdrop" role="presentation">
      <section className="setup-wizard" role="dialog" aria-modal="true" aria-labelledby="setup-wizard-title">
        <div className="setup-wizard-header">
          <div className="setup-wizard-icon"><Coffee size={21}/></div>
          <div>
            <h2 id="setup-wizard-title">Willkommen bei Tasse AI!</h2>
            <p>Wir prüfen kurz, ob die wichtigsten Funktionen bereit sind. Alles läuft lokal auf deinem PC – fehlende Programme kannst du anschließend selbst einrichten.</p>
          </div>
          <button className="setup-wizard-close" onClick={onDismiss} aria-label="Einrichtung schließen"><X size={17}/></button>
        </div>

        <div className="setup-check-list">
          <div className={health?.ok ? 'setup-check-row ready' : 'setup-check-row'}>
            <span/>
            <div><strong>{health?.ok ? 'Ollama ist erreichbar' : 'Ollama ist noch nicht verbunden'}</strong><small>{health?.ok ? 'Der lokale KI-Dienst antwortet.' : 'Starte Ollama und prüfe danach die Einstellungen.'}</small></div>
            {!health?.ok && <button onClick={onOpenSettings}>Einstellungen öffnen</button>}
          </div>
          <div className={modelReady ? 'setup-check-row ready' : 'setup-check-row'}>
            <span/>
            <div><strong>{modelReady ? health.models.length + ' lokales KI-Modell(e) gefunden' : 'Noch kein lokales KI-Modell gefunden'}</strong><small>{modelReady ? health.models.map(item => item.name).slice(0, 3).join(', ') : 'Ein Modell wird für Chat und Code-Hilfe benötigt. Der Modellmanager zeigt passende Startmodelle.'}</small></div>
            {!modelReady && <button onClick={onOpenSettings}>Modell einrichten</button>}
          </div>
          <div className={clipStatus?.ready ? 'setup-check-row ready' : 'setup-check-row'}>
            <span/>
            <div><strong>{clipStatus?.ready ? 'Video-Werkzeuge sind startklar' : 'Video-Werkzeuge brauchen noch Einrichtung'}</strong><small>{clipStatus?.ready ? 'FFmpeg, FFprobe und Whisper sind eingerichtet.' : missingTools + ' Werkzeug(e) fehlen möglicherweise. Du kannst die Programmdateien im Bereich Video-Clips auswählen.'}</small></div>
            {!clipStatus?.ready && <button onClick={onOpenClips}>Video-Clips öffnen</button>}
          </div>
          <div className="setup-check-row ready">
            <span/>
            <div><strong>PC erkannt</strong><small>{hardware ? (hardware.ramGiB || '?') + ' GB RAM · ' + gpu : 'Hardwaredaten werden beim nächsten Prüfen angezeigt.'}</small></div>
            <HardDrive size={15}/>
          </div>
        </div>

        <div className="setup-wizard-footer">
          <small><ShieldCheck size={12}/> Keine automatische Installation unbekannter EXE-Dateien. Du behältst die Kontrolle.</small>
          <div>
            <button className="setup-refresh" onClick={refresh} disabled={checking}><RefreshCw size={12}/> {checking ? 'Prüfe …' : 'Erneut prüfen'}</button>
            <button onClick={onDismiss}><CheckCircle2 size={13}/> Tasse AI starten</button>
          </div>
        </div>
      </section>
    </div>
  );
}
