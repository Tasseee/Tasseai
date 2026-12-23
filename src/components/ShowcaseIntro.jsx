import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Code2,
  Coffee,
  Cpu,
  ImagePlus,
  MessageSquare,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import './showcase.css';

const MODULES = [
  {
    id: 'chat',
    label: 'CHAT',
    title: 'Gespräche mit KI',
    description: 'Fragen stellen, Ideen sortieren und Antworten mit lokalen Modellen erhalten.',
    detail: 'LOKALE MODELLINFERENZ',
    icon: MessageSquare,
    tone: 'violet',
  },
  {
    id: 'coding',
    label: 'CODING STUDIO',
    title: 'Aus Ideen wird Software',
    description: 'Projekte erkunden, Code bearbeiten und Änderungen vor dem Übernehmen prüfen.',
    detail: 'PROJEKT-WORKSPACE',
    icon: Code2,
    tone: 'blue',
  },
  {
    id: 'images',
    label: 'IMAGE STUDIO',
    title: 'Bilder gestalten',
    description: 'Prompts und Stile für lokale Bildgenerierung vorbereiten.',
    detail: 'STABLE DIFFUSION / FORGE',
    icon: ImagePlus,
    tone: 'pink',
  },
  {
    id: 'clips',
    label: 'CLIP STUDIO',
    title: 'Videos bearbeiten',
    description: 'Videomaterial analysieren, Clips anpassen und Exporte vorbereiten.',
    detail: 'VIDEO-WORKFLOW',
    icon: Video,
    tone: 'teal',
  },
];

export default function ShowcaseIntro({ health, healthChecked = false, onDone, onNavigate }) {
  const [phase, setPhase] = useState(0);
  const reduceMotion = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (reduceMotion) {
      setPhase(2);
      return undefined;
    }
    const revealModules = window.setTimeout(() => setPhase(1), 2200);
    const revealLaunch = window.setTimeout(() => setPhase(2), 5200);
    return () => {
      window.clearTimeout(revealModules);
      window.clearTimeout(revealLaunch);
    };
  }, [reduceMotion]);

  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === 'Escape') onDone?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onDone]);

  const openModule = id => {
    onNavigate?.(id);
    onDone?.();
  };

  const connected = healthChecked && health?.ok === true;
  const modelNames = Array.isArray(health?.models) ? health.models.slice(0, 3) : [];

  return (
    <div className={'showcase-overlay showcase-phase-' + phase} role="dialog" aria-modal="true" aria-labelledby="showcase-title">
      <div className="showcase-ambient" aria-hidden="true">
        <div className="showcase-stars"/>
        <div className="showcase-grid"/>
        <div className="showcase-vignette"/>
      </div>

      <header className="showcase-topbar">
        <div className="showcase-brand">
          <span className="showcase-brand-mark"><Coffee size={18}/></span>
          <span><strong>TASSE AI</strong><small>PRIVATE WORKSPACE</small></span>
        </div>
        <div className={'showcase-live ' + (connected ? 'is-online' : healthChecked ? 'is-offline' : 'is-checking')}>
          <i/>
          {connected ? 'LOKAL VERBUNDEN' : healthChecked ? 'LOKALER DIENST OFFLINE' : 'SYSTEMSTATUS WIRD GEPRÜFT'}
        </div>
        <button type="button" className="showcase-close" onClick={onDone} aria-label="Showcase schließen"><X size={18}/></button>
      </header>

      {phase === 0 && (
        <section className="showcase-opening" aria-live="polite">
          <div className="showcase-reactor" aria-hidden="true">
            <i className="reactor-ring reactor-ring-a"/>
            <i className="reactor-ring reactor-ring-b"/>
            <i className="reactor-ring reactor-ring-c"/>
            <i className="reactor-core"/>
            <span className="reactor-cross reactor-cross-a"/>
            <span className="reactor-cross reactor-cross-b"/>
          </div>
          <div className="showcase-opening-copy">
            <span className="showcase-kicker"><span/> EIN NEUER DIGITALER ARBEITSPLATZ</span>
            <h1 id="showcase-title">TASSE <em>AI</em></h1>
            <p>Deine Ideen. Deine Werkzeuge. Ein Workspace.</p>
            <div className="showcase-opening-foot"><span>LOCAL-FIRST AI STUDIO</span><span>0{phase + 1} / 03</span></div>
          </div>
        </section>
      )}

      {phase > 0 && (
        <main className="showcase-main">
          <div className="showcase-intro-copy">
            <span className="showcase-kicker"><span/> EIN WORKSPACE · VIELE MÖGLICHKEITEN</span>
            <h2>{phase === 1 ? 'Mehr als nur ein Chat.' : 'Willkommen in Tasse AI.'}</h2>
            <p>{phase === 1
              ? 'Von der ersten Frage bis zum fertigen Projekt – die wichtigsten Werkzeuge sind an einem Ort.'
              : 'Hier ist der aktuelle Status deiner lokalen KI-Umgebung. Wähle aus, womit du starten möchtest.'}</p>
          </div>

          <div className="showcase-module-grid">
            {MODULES.map((module, index) => {
              const Icon = module.icon;
              return (
                <button
                  className={'showcase-module showcase-module-' + module.tone}
                  type="button"
                  key={module.id}
                  style={{ '--module-index': index }}
                  onClick={() => openModule(module.id)}
                >
                  <span className="showcase-module-top"><span className="showcase-module-icon"><Icon size={19}/></span><span className="showcase-module-index">0{index + 1}</span></span>
                  <span className="showcase-module-label">{module.label}</span>
                  <strong>{module.title}</strong>
                  <span className="showcase-module-description">{module.description}</span>
                  <span className="showcase-module-detail">{module.detail}<ArrowRight size={13}/></span>
                </button>
              );
            })}
          </div>

          {phase === 2 && (
            <section className="showcase-system-panel">
              <div className="showcase-system-heading">
                <span><Activity size={15}/> LIVE SYSTEM SNAPSHOT</span>
                <span className="showcase-system-state"><i className={connected ? 'online' : ''}/>{connected ? 'STATUS: ONLINE' : healthChecked ? 'STATUS: OFFLINE' : 'STATUS: PRÜFUNG'}</span>
              </div>
              <div className="showcase-system-metrics">
                <div><small>LOKALER KI-DIENST</small><strong>{connected ? 'Verbunden' : healthChecked ? 'Nicht verbunden' : 'Wird geprüft'}</strong></div>
                <div><small>INSTALLIERTE MODELLE</small><strong>{healthChecked && health?.ok ? String(health.models?.length || 0).padStart(2, '0') : '—'}</strong></div>
                <div><small>WERKZEUGE</small><strong>04 MODULE</strong></div>
              </div>
              {connected && modelNames.length > 0 && (
                <div className="showcase-model-list">
                  <Cpu size={13}/>
                  {modelNames.map(model => <span key={model.name}>{model.name}</span>)}
                  {(health.models?.length || 0) > modelNames.length && <span>+{health.models.length - modelNames.length} weitere</span>}
                </div>
              )}
              {healthChecked && !connected && <p className="showcase-offline-note">Ollama antwortet gerade nicht. Der Workspace lässt sich trotzdem öffnen; lokale KI-Anfragen benötigen eine aktive Verbindung.</p>}
            </section>
          )}

          {phase === 2 && (
            <div className="showcase-actions">
              <div className="showcase-truth-note"><CheckCircle2 size={14}/> KI-Antworten laufen lokal über Ollama. Websuche und Downloads benötigen Internet.</div>
              <button type="button" className="showcase-enter-button" onClick={() => openModule('chat')}>Workspace betreten <ArrowRight size={16}/></button>
            </div>
          )}
        </main>
      )}

      <footer className="showcase-footer">
        <span><Sparkles size={12}/> TASSE AI · PRIVATE AI WORKSPACE</span>
        <span>{phase === 0 ? 'SYSTEM INITIALISIEREN' : phase === 1 ? 'MODULE ENTDECKEN' : 'BEREIT ZUM START'}</span>
        <div className="showcase-phase-track" aria-label={'Showcase Schritt ' + (phase + 1) + ' von 3'}>
          {[0, 1, 2].map(item => <i key={item} className={phase >= item ? 'active' : ''}/>)}
        </div>
      </footer>
    </div>
  );
}
