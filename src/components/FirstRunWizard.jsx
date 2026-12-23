import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Coffee, HardDrive, Link2, Mic, RefreshCw, ShieldCheck, X } from 'lucide-react';

export default function FirstRunWizard({ health, onOpenSettings, onDismiss }) {
  const [clipStatus, setClipStatus] = useState(null);
  const [hardware, setHardware] = useState(null);
  const [checking, setChecking] = useState(false);
  const [approvalMode, setApprovalMode] = useState('ask');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const mountedRef = useRef(false);
  const refreshSequenceRef = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++refreshSequenceRef.current;
    setChecking(true);
    try {
      const [clips, pc, permissions] = await Promise.allSettled([
        window.tasse.clipStatus(),
        window.tasse.hardware(),
        window.tasse.getPcApprovalMode(),
      ]);
      if (!mountedRef.current || requestId !== refreshSequenceRef.current) return;
      setClipStatus(clips.status === 'fulfilled' ? clips.value : null);
      setHardware(pc.status === 'fulfilled' ? pc.value : null);
      if (permissions.status === 'fulfilled') {
        setApprovalMode(permissions.value?.mode === 'standard' ? 'standard' : 'ask');
      }
    } finally {
      if (mountedRef.current && requestId === refreshSequenceRef.current) setChecking(false);
    }
  }, []);

  const saveAndDismiss = useCallback(async () => {
    setSaving(true);
    setSaveError('');
    try {
      const result = await window.tasse.setPcApprovalMode(approvalMode);
      if (result?.cancelled || !mountedRef.current) return;
      onDismiss();
    } catch (error) {
      if (mountedRef.current) setSaveError(error.message || 'Die PC-Freigabe konnte nicht gespeichert werden.');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }, [approvalMode, onDismiss]);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    return () => {
      mountedRef.current = false;
      refreshSequenceRef.current += 1;
    };
  }, [refresh]);

  const modelReady = Boolean(health?.ok && health?.models?.length);
  const qwen38Ready = Boolean(health?.models?.some(item => item.name === 'qwen3.8:27b-q8_0'));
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
            <p>Beim Start über Start-TasseAI.cmd werden benötigte Laufzeit- und Video-Werkzeuge geprüft und bei Bedarf heruntergeladen. Hier siehst du, ob Chat, Modelle, Clips und PC-Agent bereit sind.</p>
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
          <div className={qwen38Ready ? 'setup-check-row ready' : 'setup-check-row'}>
            <span/>
            <div><strong>{qwen38Ready ? 'Qwen3.8 27B Q8 ist installiert' : 'Großes KI-Modell verfügbar: Qwen3.8 27B Q8'}</strong><small>{qwen38Ready ? 'Das Modell kann nach dem lokalen Funktionstest als Standard aktiviert werden.' : 'Ca. 30 GB Download. Öffne den Modellmanager, um es zu installieren und qwen3:4b nach erfolgreichem Test zu ersetzen.'}</small></div>
            {!qwen38Ready && <button onClick={onOpenSettings}>Modell-Upgrade</button>}
          </div>
          <div className={clipStatus?.ready ? 'setup-check-row ready' : 'setup-check-row'}>
            <span/>
            <div><strong>{clipStatus?.ready ? 'Video-Werkzeuge sind startklar' : 'Video-Werkzeuge brauchen noch Einrichtung'}</strong><small>{clipStatus?.ready ? 'FFmpeg, FFprobe und Whisper sind eingerichtet.' : missingTools + ' Werkzeug(e) fehlen möglicherweise. Du kannst die Programmdateien im Bereich Video-Clips auswählen.'}</small></div>
            {!clipStatus?.ready && <button onClick={onOpenSettings}>Video-Werkzeuge in Einstellungen</button>}
          </div>
          <div className="setup-check-row ready">
            <span/>
            <div><strong>Optionale API-Verbindungen</strong><small>Beim ersten Start kannst du Pexels, DeepL, Bild-/Video-KI, Discord, Twitch und andere Dienste auswählen. Öffentliche APIs ohne Schlüssel sind sofort nutzbar; andere brauchen ein eigenes Anbieter-Konto.</small></div>
            <button onClick={onOpenSettings}><Link2 size={12}/> APIs auswählen</button>
          </div>
          <div className="setup-check-row ready">
            <span/>
            <div><strong>PC erkannt</strong><small>{hardware ? (hardware.ramGiB || '?') + ' GB RAM · ' + gpu : 'Hardwaredaten werden beim nächsten Prüfen angezeigt.'}</small></div>
            <HardDrive size={15}/>
          </div>
          <div className="setup-check-row ready">
            <span/>
            <div><strong>Sprach- und Fenstersteuerung integriert</strong><small>Mikrofon und Vorlesen verwenden die Sprachfunktionen von Windows/Chromium. Auf Windows kann Tasse außerdem zugängliche Fenster über die eingebaute Windows UI Automation untersuchen und bedienen; nicht jede App unterstützt das. Die Spracherkennung kann einen externen Dienst nutzen; sie wird erst nach deinem Klick aktiviert.</small></div>
            <Mic size={15}/>
          </div>
        </div>

        <label className="setup-permission-card">
          <input
            type="checkbox"
            checked={approvalMode === 'standard'}
            onChange={event => setApprovalMode(event.target.checked ? 'standard' : 'ask')}
            disabled={saving}
          />
          <span>
            <strong>Normale PC-Aktionen einmal freigeben</strong>
            <small>Apps starten, Entwicklungsbefehle und übliche Installationen dürfen dann ohne ständige Rückfragen laufen. Löschen, System-/Prozessänderungen, direkte Downloads und andere riskante Befehle brauchen weiter eine eigene Bestätigung oder bleiben gesperrt. Keine Adminrechte, keine Sandbox.</small>
          </span>
        </label>
        {saveError && <p className="setup-permission-error" role="alert">{saveError}</p>}

        <div className="setup-wizard-footer">
          <small><ShieldCheck size={12}/> Fehlende Laufzeit-Werkzeuge werden über den offiziellen Start-Assistenten eingerichtet. Unbekannte EXE-Dateien werden nicht automatisch installiert.</small>
          <div>
            <button className="setup-refresh" onClick={refresh} disabled={checking || saving}><RefreshCw size={12}/> {checking ? 'Prüfe …' : 'Erneut prüfen'}</button>
            <button onClick={saveAndDismiss} disabled={saving || checking}><CheckCircle2 size={13}/> {saving ? 'Speichere …' : 'Freigabe speichern & starten'}</button>
          </div>
        </div>
      </section>
    </div>
  );
}
