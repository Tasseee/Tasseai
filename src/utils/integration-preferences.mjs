export const INTEGRATIONS_PREFERENCE_KEY = 'tasse.enabledIntegrations';
export const INTEGRATIONS_AUTO_CHECK_KEY = 'tasse.autoCheckIntegrations';
export const INTEGRATIONS_CHANGED_EVENT = 'tasse:integrations-changed';

export const INTEGRATION_PROVIDERS = Object.freeze([
  {
    id: 'pexels', label: 'Pexels', category: 'Creator', auth: 'key',
    description: 'Stock-Fotos und B-Roll-Videos suchen.',
    setupUrl: 'https://www.pexels.com/api/',
    credential: 'pexels',
  },
  {
    id: 'deepl', label: 'DeepL', category: 'Creator', auth: 'key',
    description: 'Texte und Untertitel übersetzen.',
    setupUrl: 'https://www.deepl.com/pro-api',
    credential: 'deepl',
  },
  {
    id: 'notion', label: 'Notion', category: 'Produktivität', auth: 'key',
    description: 'Notizen und Clip-Pläne im eigenen Workspace speichern.',
    setupUrl: 'https://www.notion.so/profile/integrations',
    credential: 'notion',
  },
  {
    id: 'discord', label: 'Discord', category: 'Produktivität', auth: 'key',
    description: 'Nachrichten über einen selbst erstellten Webhook senden.',
    setupUrl: 'https://discord.com/developers/applications',
    credential: 'discord',
  },
  {
    id: 'huggingface', label: 'Hugging Face', category: 'KI-Modelle', auth: 'optional',
    description: 'Öffentliche Modelle ohne Token suchen; Token nur für zusätzliche/private Funktionen.',
    setupUrl: 'https://huggingface.co/settings/tokens',
    credential: 'huggingface',
  },
  {
    id: 'twitch', label: 'Twitch', category: 'Creator', auth: 'app',
    description: 'Öffentliche VODs und Clips finden. Eigene Developer-App mit Client-ID und Secret nötig.',
    setupUrl: 'https://dev.twitch.tv/console/apps',
    credential: 'twitch',
  },
  {
    id: 'tiktok', label: 'TikTok', category: 'Creator', auth: 'approval',
    description: 'Video als Entwurf hochladen. Developer-App, Freigabe und Nutzerautorisierung erforderlich.',
    setupUrl: 'https://developers.tiktok.com/',
    credential: 'tiktokAccessToken',
  },
  {
    id: 'fal', label: 'fal', category: 'Bild & Video', auth: 'paid',
    description: 'Cloud-Bilder und KI-Videos generieren. API-Konto und ggf. Guthaben nötig.',
    setupUrl: 'https://fal.ai/dashboard/keys',
    credential: 'fal',
  },
  {
    id: 'github', label: 'GitHub Actions', category: 'Entwicklung', auth: 'optional',
    description: 'Öffentliche Build-Läufe ohne Token lesen; Token optional für private Repositories.',
    setupUrl: 'https://github.com/settings/personal-access-tokens',
    credential: 'github',
  },
  {
    id: 'osv', label: 'OSV.dev', category: 'Security', auth: 'none',
    description: 'Paket-Schwachstellen ohne API-Key prüfen.',
    setupUrl: '',
    credential: '',
  },
  {
    id: 'scorecard', label: 'OpenSSF Scorecard', category: 'Security', auth: 'none',
    description: 'Veröffentlichte Sicherheitsbewertungen ohne API-Key lesen.',
    setupUrl: '',
    credential: '',
  },
]);

export const DEFAULT_ENABLED_INTEGRATIONS = Object.freeze(['huggingface', 'github', 'osv', 'scorecard']);

function safeStorage(storage) {
  if (storage) return storage;
  try { return window.localStorage; } catch { return null; }
}

export function readEnabledIntegrations(storage) {
  const target = safeStorage(storage);
  if (!target) return [...DEFAULT_ENABLED_INTEGRATIONS];
  try {
    const parsed = JSON.parse(target.getItem(INTEGRATIONS_PREFERENCE_KEY) || 'null');
    if (!Array.isArray(parsed)) return [...DEFAULT_ENABLED_INTEGRATIONS];
    const allowed = new Set(INTEGRATION_PROVIDERS.map(provider => provider.id));
    return [...new Set(parsed.filter(id => typeof id === 'string' && allowed.has(id)))];
  } catch {
    return [...DEFAULT_ENABLED_INTEGRATIONS];
  }
}

export function writeEnabledIntegrations(values, storage) {
  const target = safeStorage(storage);
  const allowed = new Set(INTEGRATION_PROVIDERS.map(provider => provider.id));
  const next = [...new Set((Array.isArray(values) ? values : [])
    .filter(id => typeof id === 'string' && allowed.has(id)))];
  try { target?.setItem(INTEGRATIONS_PREFERENCE_KEY, JSON.stringify(next)); } catch {}
  if (!storage && typeof window !== 'undefined') {
    try { window.dispatchEvent(new Event(INTEGRATIONS_CHANGED_EVENT)); } catch {}
  }
  return next;
}

export function readAutoCheckIntegrations(storage) {
  const target = safeStorage(storage);
  if (!target) return true;
  try {
    const stored = target.getItem(INTEGRATIONS_AUTO_CHECK_KEY);
    return stored === null ? true : stored === 'true';
  } catch {
    return true;
  }
}

export function writeAutoCheckIntegrations(enabled, storage) {
  const target = safeStorage(storage);
  const value = enabled === true;
  try { target?.setItem(INTEGRATIONS_AUTO_CHECK_KEY, String(value)); } catch {}
  if (!storage && typeof window !== 'undefined') {
    try { window.dispatchEvent(new Event(INTEGRATIONS_CHANGED_EVENT)); } catch {}
  }
  return value;
}

export function isIntegrationEnabled(providerId, storage) {
  return readEnabledIntegrations(storage).includes(providerId);
}

export function getIntegrationConnectionState(provider, statuses = {}) {
  const credentials = statuses.integrations?.credentials || {};
  if (provider.auth === 'none') return { ready: true, label: 'Automatisch verbunden', detail: 'Kein API-Key erforderlich.' };
  if (provider.auth === 'optional') {
    const configured = Boolean(credentials[provider.credential]);
    return configured
      ? { ready: true, label: 'Token gespeichert', detail: 'Zusätzliche Funktionen verfügbar.' }
      : { ready: true, label: 'Öffentlich sofort nutzbar', detail: 'Token ist optional.' };
  }
  if (provider.id === 'twitch') {
    const configured = Boolean(credentials.twitchClientId && credentials.twitchClientSecret);
    return configured
      ? { ready: true, label: 'App-Zugang gespeichert', detail: 'Twitch kann öffentliche VODs und Clips abfragen.' }
      : { ready: false, label: 'Developer-App nötig', detail: 'Client-ID und Client-Secret aus der Twitch-App eintragen.' };
  }
  const configured = Boolean(credentials[provider.credential]);
  if (configured) return { ready: true, label: 'Zugang gespeichert', detail: 'Wird lokal verschlüsselt gespeichert.' };
  if (provider.auth === 'approval') {
    return { ready: false, label: 'Freigabe erforderlich', detail: 'TikTok muss die App und video.upload-Berechtigung freigeben.' };
  }
  if (provider.auth === 'paid') {
    return { ready: false, label: 'Konto und API-Key nötig', detail: 'Nutzung kann Kosten verursachen.' };
  }
  return { ready: false, label: 'API-Key nötig', detail: 'Der Anbieter stellt den Key nach Kontoanmeldung bereit.' };
}