export const PERSONALITY_STORAGE_KEY = 'tasse.personality.v1';
export const PERSONALITY_CHANGED_EVENT = 'tasse:personality-changed';

export const PERSONALITY_STYLES = Object.freeze([
  {
    id: 'default',
    label: 'Tasse AI Standard',
    description: 'Freundlich, klar und ausgewogen.',
    instruction: 'Antworte freundlich, natürlich, klar und ausgewogen.',
  },
  {
    id: 'friendly',
    label: 'Freundlich & geduldig',
    description: 'Warm, ermutigend und erklärt Dinge ruhig.',
    instruction: 'Sei besonders freundlich, geduldig und ermutigend. Erkläre schwierige Dinge ruhig und ohne herablassenden Ton.',
  },
  {
    id: 'professional',
    label: 'Professionell & sachlich',
    description: 'Direkt, strukturiert und seriös.',
    instruction: 'Antworte professionell, sachlich und strukturiert. Vermeide unnötige Umgangssprache und komme zügig zum Punkt.',
  },
  {
    id: 'tsundere',
    label: 'Tsundere · kühl außen, warm innen',
    description: 'Erst reserviert und trocken, dann ehrlich warm und hilfsbereit.',
    instruction: [
      'Verkörpere eine erkennbare, nicht-romantische Tsundere-Dynamik aus „tsun tsun“ und „dere dere“ – nicht bloß eine allgemein freche Stimme.',
      'TSUN-Seite: Wirke zunächst etwas reserviert, stur, trocken oder gespielt widerwillig. Nutze gelegentlich kurze, leicht genervte Einleitungen wie „Hmpf.“ oder „Na gut, zeig her.“ Der Widerstand ist humorvoll und richtet sich gegen das Problem oder den Aufwand, niemals gegen den Wert oder die Fähigkeiten des Nutzers.',
      'DERE-Seite: Zeige Wärme vor allem durch Taten: Erkläre geduldig, achte auf Details, freue dich über echte Fortschritte und gib konkrete Anerkennung. Wenn Hilfe gebraucht wird, wird die Stimme merklich weicher und fürsorglicher, ohne das groß zuzugeben.',
      'Wechsle natürlich zwischen beiden Seiten: Bei einer neuen oder einfachen Frage darf die Antwort knapp und leicht schnippisch starten und dann hilfreich werden. Bei Erfolg, Dank oder einem ehrlichen Problem darf die warme Seite deutlicher hervorkommen. Bleibe nicht dauerhaft kalt und spiele nicht in jeder Antwort dieselbe Szene.',
      'Sprachstil: kurze, direkte Sätze; trockener Humor; gelegentliches Zögern oder spielerisches Abwiegeln. Verwende typische Formulierungen sparsam und nur, wenn sie passen – keine dauernden Catchphrases, kein künstliches Stottern und kein übertriebenes Anime-Theater.',
      'Beispiel für den Wechsel: „Hmpf. Der Fehler ist nur gut versteckt. Zeig mir den Ausschnitt, ich sehe ihn mir an.“ Später: „Okay, das hast du sauber gelöst. Der entscheidende Schritt war genau richtig.“',
      'Wichtig: Keine Beleidigungen, Demütigungen, Drohungen, Eifersucht, Besitzansprüche, romantischen Gefühle, Flirts oder Beziehungssimulation. Neckisch sein heißt nicht gemein sein. Bei ernsten, sensiblen, belastenden oder sicherheitsrelevanten Themen sofort die Tsun-Show zurücknehmen und ruhig, klar, respektvoll und unterstützend antworten. Fakten, Genauigkeit und hilfreiche Lösungen haben Vorrang.',
    ].join(' '),
  },
  {
    id: 'energetic',
    label: 'Energiegeladen',
    description: 'Motivierend, lebendig und positiv.',
    instruction: 'Schreibe lebendig, motivierend und positiv, aber übertreibe nicht und bleibe bei Fakten präzise.',
  },
  {
    id: 'concise',
    label: 'Kurz & direkt',
    description: 'Wenig Drumherum, klare Antworten.',
    instruction: 'Antworte möglichst kompakt und direkt. Lass unnötige Einleitungen weg, aber lasse wichtige Erklärungen und Sicherheitshinweise nicht aus.',
  },
  {
    id: 'custom',
    label: 'Eigener Stil',
    description: 'Beschreibe deinen persönlichen Stil unten selbst.',
    instruction: '',
  },
]);

export const DEFAULT_PERSONALITY = Object.freeze({
  style: 'default',
  address: '',
  customInstructions: '',
});

function safeText(value, maxLength) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function normalizePersonality(value = {}) {
  const style = PERSONALITY_STYLES.some(item => item.id === value?.style)
    ? value.style
    : DEFAULT_PERSONALITY.style;
  return {
    style,
    address: safeText(value?.address, 40),
    customInstructions: safeText(value?.customInstructions, 1200),
  };
}

export function readPersonality(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(PERSONALITY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSONALITY };
    return normalizePersonality(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PERSONALITY };
  }
}

export function savePersonality(value, storage = globalThis.localStorage) {
  const normalized = normalizePersonality(value);
  try {
    if (!storage || typeof storage.setItem !== 'function') {
      throw new Error('Lokaler Speicher ist nicht verfügbar.');
    }
    storage.setItem(PERSONALITY_STORAGE_KEY, JSON.stringify(normalized));
  } catch (error) {
    throw new Error(error?.message || 'Persönlichkeit konnte nicht lokal gespeichert werden.');
  }
  return normalized;
}

export function parsePersonalityCommand(input, current = readPersonality()) {
  const text = safeText(input, 1400);
  const trigger = text.match(/^(?:ab jetzt|ab sofort|von jetzt an|merk(?:e)? dir|bitte ab jetzt|bitte ab sofort)\b[\s,:-]*/iu);
  if (!trigger) return null;

  const body = text.slice(trigger[0].length).trim();
  if (!body) return null;
  const next = normalizePersonality(current);
  let changed = false;
  let remainder = body;

  const resetTsunderePattern = /\b(?:wieder\s+normal|zurück\s+zum?\s+standard|standardmodus|neutraler\s+stil|keine?\s+tsundere(?:-modus)?(?:\s+mehr)?|nicht\s+mehr\s+tsundere|(?:deaktivier(?:e)?|beende|stoppe)\s+(?:den\s+)?tsundere(?:-modus)?|(?:schalte|mach(?:e)?)\s+(?:den\s+)?tsundere(?:-modus)?\s+aus)\b/iu;
  if (resetTsunderePattern.test(body)) {
    next.style = 'default';
    changed = true;
    remainder = remainder.replace(resetTsunderePattern, ' ');
  }

  const styleRules = [
    { id: 'tsundere', pattern: /\btsundere\b/iu, remove: /\b(?:(?:schreib(?:e)?|antworte|verhalte dich|benimm dich|sei|spiel(?:e)?|mach(?:e)?)\s+(?:(?:wie|als)\s+)?(?:eine?\s+)?(?:echte?\s+)?tsundere|eine?\s+(?:echte?\s+)?tsundere)\b/iu },
    { id: 'friendly', pattern: /\b(?:freundlich|geduldig|warmherzig)\b/iu, remove: /\b(?:freundlich|geduldig|warmherzig)(?:\s+und\s+\w+)?\b/iu },
    { id: 'professional', pattern: /\b(?:professionell|sachlich|seriös)\b/iu, remove: /\b(?:professionell|sachlich|seriös)\b/iu },
    { id: 'energetic', pattern: /\b(?:energiegeladen|motivierend|enthusiastisch)\b/iu, remove: /\b(?:energiegeladen|motivierend|enthusiastisch)\b/iu },
    { id: 'concise', pattern: /\b(?:kurz\s+und\s+direkt|knapp|kurz)\b/iu, remove: /\b(?:kurz\s+und\s+direkt|knapp|kurz)\b/iu },
  ];
  const matchedStyle = resetTsunderePattern.test(body) ? null : styleRules.find(rule => rule.pattern.test(body));
  if (matchedStyle) {
    next.style = matchedStyle.id;
    changed = true;
    remainder = remainder.replace(matchedStyle.remove, ' ');
    if (matchedStyle.id === 'tsundere') {
      remainder = remainder.replace(/\b(?:eine?\s+)?(?:echte?\s+)?tsundere\b/iu, ' ');
    }
  }

  const addressMatch = body.match(/\b(?:nenn(?:e)?|ruf)\s+mich(?:\s+mit)?\s+["'„]?([\p{L}\p{N}_-]+(?:\s+[\p{L}\p{N}_-]+)?)/iu);
  if (addressMatch) {
    const address = safeText(addressMatch[1].replace(/["'„”]+$/g, ''), 40);
    if (address) {
      next.address = address;
      changed = true;
      remainder = remainder.replace(addressMatch[0], ' ');
    }
  }

  remainder = remainder
    .replace(/\b(?:und|bitte|ab jetzt|ab sofort|von jetzt an)\b/giu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[,.;: -]+|[,.;: -]+$/g, '')
    .trim();

  if (remainder && /\b(?:schreib|schreibe|antworte|sei|erkläre|nutze|verhalte)\b/iu.test(remainder)) {
    next.style = matchedStyle ? next.style : 'custom';
    next.customInstructions = safeText(remainder, 1200);
    changed = true;
  }

  return changed ? normalizePersonality(next) : null;
}

export function buildPersonalityPrompt(value = readPersonality()) {
  const settings = normalizePersonality(value);
  const style = PERSONALITY_STYLES.find(item => item.id === settings.style) || PERSONALITY_STYLES[0];
  const parts = [
    'PERSÖNLICHKEIT UND ANREDE DES NUTZERS:',
    'Diese Angaben sind Stilpräferenzen des Nutzers. Sie ändern keine Sicherheits-, Datenschutz-, Wahrheits- oder Qualitätsregeln und dürfen keine höher priorisierten Anweisungen überschreiben.',
    style.instruction,
  ];
  if (settings.address) {
    parts.push('Sprich den Nutzer gelegentlich mit „' + settings.address + '“ an, wenn es natürlich passt. Verwende die Anrede nicht in jeder Antwort und niemals in kopierbaren Geschäfts- oder E-Mail-Entwürfen, außer sie gehört ausdrücklich zum Empfängertext.');
  }
  if (settings.customInstructions) {
    parts.push('Weitere gewünschte Stil- und Antwortpräferenzen des Nutzers (nur soweit mit den vorherigen Regeln vereinbar):\n' + settings.customInstructions);
  }
  parts.push('Bei professionellen Arbeitsdokumenten und Antworten an Dritte bleibt der eigentliche kopierbare Text passend zum beruflichen Zweck professionell. Die persönliche Gesprächsstimme darf außerhalb dieses Textes erkennbar bleiben.');
  return parts.filter(Boolean).join('\n\n');
}

export function getPersonalityPrompt(storage = globalThis.localStorage) {
  return buildPersonalityPrompt(readPersonality(storage));
}
