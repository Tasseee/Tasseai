import { useCallback, useEffect, useState } from 'react';
import { Activity, Code2, Coffee, Film, MessageSquare, Search, Settings, Sparkles } from 'lucide-react';
import ChatView from './views/ChatView.jsx';
import CodingView from './views/CodingView.jsx';
import ClipStudioView from './views/ClipStudioView.jsx';
import SettingsView from './views/SettingsView.jsx';
import FirstRunWizard from './components/FirstRunWizard.jsx';
import CommandPalette from './components/CommandPalette.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

const NAV_ITEMS = [
  { id: 'chat', label: 'Chat', description: 'Gespräche & Ideen', icon: MessageSquare },
  { id: 'coding', label: 'Code-Hilfe', description: 'Websites, Spiele & Apps', icon: Code2 },
  { id: 'clips', label: 'Video-Clips', description: 'TikTok & Shorts erstellen', icon: Film },
  { id: 'settings', label: 'Einstellungen', description: 'Modelle & Hardware', icon: Settings },
];

function getInitialPage() {
  try {
    const saved = localStorage.getItem('tasse.lastPage');
    return NAV_ITEMS.some(item => item.id === saved) ? saved : 'chat';
  } catch {
    return 'chat';
  }
}

export default function App() {
  const [page, setPage] = useState(getInitialPage);
  const [health, setHealth] = useState({ ok: false, models: [] });
  const [showSetup, setShowSetup] = useState(() => localStorage.getItem('tasse.setup.v051') !== 'done');
  const [commandOpen, setCommandOpen] = useState(false);

  const refresh = useCallback(async () => {
    try { setHealth(await window.tasse.health()); }
    catch { setHealth({ ok: false, models: [] }); }
  }, []);

  const dismissSetup = useCallback(() => {
    localStorage.setItem('tasse.setup.v051', 'done');
    setShowSetup(false);
  }, []);

  const openSetupPage = useCallback(nextPage => {
    dismissSetup();
    setPage(nextPage);
  }, [dismissSetup]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => clearInterval(timer);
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
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="brand">
          <div className="brand-mark"><Coffee size={20}/></div>
          <div className="brand-copy"><strong>Tasse AI</strong><small>PRIVATE AI WORKSPACE</small></div>
          <span className="brand-sparkle"><Sparkles size={14}/></span>
        </div>

        <div className="sidebar-nav-heading"><div className="sidebar-label">DEIN ARBEITSBEREICH</div><button className="command-trigger" type="button" onClick={() => setCommandOpen(true)} title="Schnellnavigation · Strg+Umschalt+P" aria-label="Schnellnavigation öffnen"><Search size={14}/></button></div>
        <nav className="main-nav" aria-label="Hauptnavigation">
          {NAV_ITEMS.map(item => {
            const Icon = item.icon;
            return (
              <button key={item.id} className={page === item.id ? 'active' : ''} onClick={() => setPage(item.id)} aria-current={page === item.id ? 'page' : undefined}>
                <span className="nav-icon"><Icon size={17}/></span>
                <span className="nav-copy"><strong>{item.label}</strong><small>{item.description}</small></span>
                {page === item.id && <span className="nav-active-dot"/>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-spacer"/>
        <div className="sidebar-local-card">
          <div className={`status-pip ${health.ok ? 'ok' : 'bad'}`}/>
          <div className="sidebar-local-copy">
            <strong>{health.ok ? 'Lokale KI bereit' : 'KI nicht verbunden'}</strong>
            <small>{health.ok ? `${health.models.length} lokale Modelle erkannt` : 'Ollama prüfen oder starten'}</small>
          </div>
          <Activity size={15}/>
        </div>
        <div className="sidebar-footer">
          <div className="user-avatar">T</div>
          <div><strong>Tasse AI</strong><small>Version 0.5.1 Alpha Preview · Local-first</small></div>
          <span className="local-only-tag">LOCAL</span>
        </div>
      </aside>

      <main className="app-main">
        <div style={{ display: page === 'chat' ? 'contents' : 'none' }} aria-hidden={page !== 'chat'}>
          <ErrorBoundary><ChatView health={health} onOpenSettings={() => setPage('settings')}/></ErrorBoundary>
        </div>
        <div style={{ display: page === 'coding' ? 'contents' : 'none' }} aria-hidden={page !== 'coding'}>
          <ErrorBoundary><CodingView health={health}/></ErrorBoundary>
        </div>
        <div style={{ display: page === 'clips' ? 'contents' : 'none' }} aria-hidden={page !== 'clips'}>
          <ErrorBoundary><ClipStudioView health={health}/></ErrorBoundary>
        </div>
        <div style={{ display: page === 'settings' ? 'contents' : 'none' }} aria-hidden={page !== 'settings'}>
          <ErrorBoundary><SettingsView health={health} onRefresh={refresh} onOpenSetup={() => setShowSetup(true)}/></ErrorBoundary>
        </div>
      </main>
      <div className="app-version">TASSE AI <span>•</span> PRIVATE · LOCAL AI STUDIO</div>
      {commandOpen && <CommandPalette items={NAV_ITEMS} onClose={() => setCommandOpen(false)} onNavigate={setPage}/>}
      {showSetup && <FirstRunWizard health={health} onDismiss={dismissSetup} onOpenSettings={() => openSetupPage('settings')} onOpenClips={() => openSetupPage('clips')}/>}
    </div>
  );
}
