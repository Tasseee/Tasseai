import { useCallback, useEffect, useRef, useState } from 'react';
import { markFirstRunComplete, normalizeHealthSnapshot, readLastPage, shouldShowFirstRun } from './utils/app-state.mjs';
import { Activity, ClipboardList, Coffee, Files, ImagePlus, MessageSquare, Search, Settings, Sparkles } from 'lucide-react';
import ChatView from './views/ChatView.jsx';
import CodingView from './views/CodingView.jsx';
import ClipStudioView from './views/ClipStudioView.jsx';
import SettingsView from './views/SettingsView.jsx';
import ArtifactsView from './views/ArtifactsView.jsx';
import ImageStudioView from './views/ImageStudioView.jsx';
import WorkAssistantView from './views/WorkAssistantView.jsx';
import FirstRunWizard from './components/FirstRunWizard.jsx';
import CommandPalette from './components/CommandPalette.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import IntroSplash from './components/IntroSplash.jsx';
import ShowcaseIntro from './components/ShowcaseIntro.jsx';

const NAV_ITEMS = [
  { id: 'chat', label: 'Chat', description: 'Fragen, Recherche und Dateien', icon: MessageSquare },
  { id: 'work', label: 'Arbeitsassistent', description: 'Tickets, Antworten und Übergaben', icon: ClipboardList },
  { id: 'artifacts', label: 'Artefakte', description: 'Entwürfe, Dokumente und Exporte', icon: Files },
  { id: 'images', label: 'Bilder', description: 'Lokales Bildstudio und PNG-Erstellung', icon: ImagePlus },
  { id: 'settings', label: 'Einstellungen', description: 'Modelle, Leistung und Hardware', icon: Settings },
];
const NAV_GROUPS = [
  { label: 'ASSISTENT', items: [NAV_ITEMS[0], NAV_ITEMS[1]] },
  { label: 'KREATIV', items: [NAV_ITEMS[3]] },
  { label: 'DATEIEN', items: [NAV_ITEMS[2]] },
  { label: 'SYSTEM', items: [NAV_ITEMS[4]] },
];

function getBrowserStorage() {
  try { return window.localStorage; }
  catch { return null; }
}

function getInitialPage() {
  return readLastPage(getBrowserStorage(), NAV_ITEMS.map(item => item.id));
}

function getSetupVisibility() {
  return shouldShowFirstRun(getBrowserStorage());
}

export default function App() {
  const [page, setPage] = useState(getInitialPage);
  const [health, setHealth] = useState({ ok: false, models: [] });
  const [showSetup, setShowSetup] = useState(getSetupVisibility);
  const [commandOpen, setCommandOpen] = useState(false);
  const [showIntro, setShowIntro] = useState(true);
  const [showShowcase, setShowShowcase] = useState(false);
  const [healthChecked, setHealthChecked] = useState(false);
  const healthCheckInFlight = useRef(false);
  const mountedRef = useRef(false);

  const refresh = useCallback(async () => {
    if (healthCheckInFlight.current) return;
    healthCheckInFlight.current = true;
    try {
      if (typeof window.tasse?.health !== 'function') throw new Error('Lokaler KI-Dienst ist nicht verfügbar.');
      const snapshot = normalizeHealthSnapshot(await window.tasse.health());
      if (mountedRef.current) setHealth(snapshot);
    } catch {
      if (mountedRef.current) setHealth(normalizeHealthSnapshot(null));
    } finally {
      healthCheckInFlight.current = false;
      if (mountedRef.current) setHealthChecked(true);
    }
  }, []);

  const dismissIntro = useCallback(() => setShowIntro(false), []);

  const dismissSetup = useCallback(() => {
    markFirstRunComplete(getBrowserStorage());
    setShowSetup(false);
  }, []);

  const openSetupPage = useCallback(nextPage => {
    dismissSetup();
    setPage(nextPage);
  }, [dismissSetup]);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 15000);
    const refreshOnFocus = () => { void refresh(); };
    window.addEventListener('focus', refreshOnFocus);
    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshOnFocus);
    };
  }, [refresh]);

  useEffect(() => {
    try { localStorage.setItem('tasse.lastPage', page); } catch {}
  }, [page]);

  useEffect(() => {
    const handleShortcut = event => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        setCommandOpen(true);
      } else if (event.key === 'Escape') {
        setCommandOpen(false);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  return (
    <div className="app-shell" onPointerMove={event => {
      const target = event.target.closest?.('.settings-card, .subpanel, .beginner-proposal, .proposal, .clip-media-library');
      if (!target) return;
      const bounds = target.getBoundingClientRect();
      target.style.setProperty('--mx', ((event.clientX - bounds.left) / Math.max(1, bounds.width) * 100).toFixed(1) + '%');
      target.style.setProperty('--my', ((event.clientY - bounds.top) / Math.max(1, bounds.height) * 100).toFixed(1) + '%');
    }}>
      <aside className="app-sidebar">
        <div className="brand">
          <div className="brand-mark"><Coffee size={20}/></div>
          <div className="brand-copy"><strong>Tasse AI</strong><small>PRIVATE AI WORKSPACE</small></div>
          <span className="brand-sparkle"><Sparkles size={14}/></span>
        </div>

        <div className="sidebar-nav-heading"><div className="sidebar-label">MENÜ</div><button className="command-trigger" type="button" onClick={() => setCommandOpen(true)} title="Schnellnavigation · Strg+Umschalt+P" aria-label="Schnellnavigation öffnen"><Search size={14}/></button></div>
        <nav className="sidebar-navigation" aria-label="Hauptnavigation">
          {NAV_GROUPS.map(group => (
            <section className="nav-section" key={group.label} aria-label={group.label}>
              <div className="nav-section-label">{group.label}</div>
              <div className="main-nav">
                {group.items.map(item => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.description}
                      className={page === item.id ? 'active' : ''}
                      onClick={() => setPage(item.id)}
                      aria-current={page === item.id ? 'page' : undefined}
                    >
                      <span className="nav-icon"><Icon size={17}/></span>
                      <span className="nav-copy"><strong>{item.label}</strong><small>{item.description}</small></span>
                      {page === item.id && <span className="nav-active-dot"/>}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </nav>

        <div className="sidebar-spacer"/>
        <button type="button" className="sidebar-showcase-button" onClick={() => setShowShowcase(true)} title="Kinoreifes Tasse-AI-Showcase starten">
          <Sparkles size={15}/><span>Showcase starten</span>
        </button>
        <button
          type="button"
          className="sidebar-local-card"
          onClick={() => setPage('settings')}
          title="KI-Status prüfen und Einstellungen öffnen"
          aria-label={health.ok
            ? `Lokale KI bereit mit ${health.models.length} Modellen. Einstellungen öffnen.`
            : 'Lokale KI nicht verbunden. Einstellungen öffnen.'}
        >
          <div className={`status-pip ${health.ok ? 'ok' : 'bad'}`}/>
          <div className="sidebar-local-copy">
            <strong>{health.ok ? 'Lokale KI bereit' : 'KI nicht verbunden'}</strong>
            <small>{health.ok ? `${health.models.length} lokale Modelle erkannt` : 'Klicken, um Ollama zu prüfen'}</small>
          </div>
          <Activity size={15}/>
        </button>
        <div className="sidebar-footer">
          <div className="user-avatar">T</div>
          <div><strong>Tasse AI</strong><small>Version 0.5.2 · Lokal auf deinem PC</small></div>
          <span className="local-only-tag">LOCAL</span>
        </div>
      </aside>

      <main className="app-main">
        <div style={{ display: page === 'chat' ? 'contents' : 'none' }} aria-hidden={page !== 'chat'}>
          <ErrorBoundary><ChatView health={health} onOpenSettings={() => setPage('settings')} onOpenClips={() => setPage('clips')}/></ErrorBoundary>
        </div>
        <div style={{ display: page === 'work' ? 'contents' : 'none' }} aria-hidden={page !== 'work'}>
          <ErrorBoundary><WorkAssistantView health={health}/></ErrorBoundary>
        </div>
        <div style={{ display: page === 'coding' ? 'contents' : 'none' }} aria-hidden={page !== 'coding'}>
          <ErrorBoundary><CodingView health={health}/></ErrorBoundary>
        </div>
        <div style={{ display: page === 'clips' ? 'contents' : 'none' }} aria-hidden={page !== 'clips'}>
          <ErrorBoundary><ClipStudioView health={health} onRefresh={refresh}/></ErrorBoundary>
        </div>
        <div style={{ display: page === 'artifacts' ? 'contents' : 'none' }} aria-hidden={page !== 'artifacts'}>
          <ErrorBoundary><ArtifactsView/></ErrorBoundary>
        </div>
        <div style={{ display: page === 'images' ? 'contents' : 'none' }} aria-hidden={page !== 'images'}>
          <ErrorBoundary><ImageStudioView onOpenSettings={() => setPage('settings')}/></ErrorBoundary>
        </div>
        <div style={{ display: page === 'settings' ? 'contents' : 'none' }} aria-hidden={page !== 'settings'}>
          <ErrorBoundary><SettingsView health={health} onRefresh={refresh} onOpenSetup={() => setShowSetup(true)} onOpenClips={() => setPage('clips')}/></ErrorBoundary>
        </div>
      </main>
      <div className="app-version">TASSE AI <span>•</span> PRIVATE · LOCAL AI STUDIO</div>
      {commandOpen && <CommandPalette items={NAV_ITEMS} onClose={() => setCommandOpen(false)} onNavigate={setPage}/>}
      {showShowcase && <ShowcaseIntro
        health={health}
        healthChecked={healthChecked}
        onDone={() => setShowShowcase(false)}
        onNavigate={nextPage => setPage(nextPage)}
      />}
      {showSetup && <FirstRunWizard health={health} onDismiss={dismissSetup} onOpenSettings={() => openSetupPage('settings')}/>}
      {showIntro && <IntroSplash
        lines={healthChecked
          ? ['TASSE AI Oberfläche geladen', health.ok ? `${health.models.length} lokale Modelle erkannt` : 'Lokaler KI-Dienst nicht verbunden']
          : ['Oberfläche wird geladen', 'Lokale KI wird geprüft']}
        ready={healthChecked}
        onDone={dismissIntro}
      />}
    </div>
  );
}
