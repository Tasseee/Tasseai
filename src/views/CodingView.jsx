import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import { MonacoLspClient, languageForPath as lspLanguageForPath } from '../utils/monaco-lsp.mjs';
import Generating from '../components/Generating.jsx';
import { chooseAgentModel } from '../utils/model-selection.mjs';
import { buildAgentTimeline } from '../utils/agent-timeline.mjs';
import { buildCodingSelectionTask, CODING_SELECTION_ACTIONS } from '../utils/coding-selection.mjs';
import {
  Braces, Check, ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen,
  FolderPlus, Play, RefreshCw, RotateCcw, Save, Search, ShieldCheck, Sparkles, X,
  GitBranch, Database, Monitor, AppWindow, Users, ExternalLink, Trash2, ScanSearch, CheckCheck, Package,
} from 'lucide-react';

const EXT_LANG = {
  html:'html', htm:'html', css:'css', scss:'scss', less:'less', js:'javascript', jsx:'javascript', mjs:'javascript', cjs:'javascript',
  ts:'typescript', tsx:'typescript', json:'json', md:'markdown', mdx:'markdown', py:'python', lua:'lua', luau:'lua',
  java:'java', cs:'csharp', c:'c', h:'c', cpp:'cpp', cc:'cpp', cxx:'cpp', hpp:'cpp', go:'go', rs:'rust',
  php:'php', rb:'ruby', sql:'sql', yml:'yaml', yaml:'yaml', xml:'xml', ps1:'powershell', psm1:'powershell',
  sh:'shell', bash:'shell', toml:'ini', ini:'ini',
};

function languageFor(file) {
  const ext = file?.relativePath?.split('.').pop()?.toLowerCase();
  return EXT_LANG[ext] || 'plaintext';
}

function flatten(nodes) {
  return nodes.flatMap(node => node.kind === 'directory' ? flatten(node.children || []) : [node]);
}

function starterContentForPath(relativePath) {
  const name = String(relativePath || '').split(/[\\/]/).pop() || 'Main';
  const base = name.replace(/\.[^.]+$/, '');
  const safeClass = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(base) ? base : 'Main';
  const extension = name.split('.').pop()?.toLowerCase();
  if (extension === 'java') return [
    'public class ' + safeClass + ' {',
    '  public static void main(String[] args) {',
    '    System.out.println("Hallo aus Tasse AI!");',
    '  }',
    '}',
  ].join('\n');
  if (extension === 'py') return [
    'def main():',
    '    print("Hallo aus Tasse AI!")',
    '',
    '',
    'if __name__ == "__main__":',
    '    main()',
  ].join('\n');
  if (['js', 'mjs', 'cjs', 'jsx'].includes(extension)) return [
    "function main() {",
    "  console.log('Hallo aus Tasse AI!');",
    '}',
    '',
    'main();',
  ].join('\n');
  if (['ts', 'tsx'].includes(extension)) return [
    'export function main(): void {',
    "  console.log('Hallo aus Tasse AI!');",
    '}',
  ].join('\n');
  if (['html', 'htm'].includes(extension)) return [
    '<!doctype html>',
    '<html lang="de">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    '  <title>Meine Seite</title>',
    '</head>',
    '<body>',
    '  <main><h1>Hallo aus Tasse AI!</h1></main>',
    '</body>',
    '</html>',
  ].join('\n');
  if (extension === 'css') return [
    ':root {',
    '  font-family: system-ui, sans-serif;',
    '}',
    '',
    '/* Eigene Styles hier ergänzen. */',
  ].join('\n');
  if (extension === 'json') return '{\n  \n}\n';
  if (extension === 'md' || extension === 'mdx') return '# Neues Dokument\n\nSchreibe deine Notizen hier.\n';
  return '';
}
const BEGINNER_TASKS = [
  { title: 'Eine Website erstellen', prompt: 'Erstelle in meinem Projekt eine moderne, schöne und für Handys passende Website. Erkläre mir danach einfach, welche Dateien neu sind und wie ich die Website öffne.' },
  { title: 'Einen Fehler beheben', prompt: 'Untersuche mein Projekt nach dem Fehler, finde die Ursache und schlage eine sichere Korrektur vor. Erkläre mir den Fehler in einfachen Worten.' },
  { title: 'Mein Spiel verbessern', prompt: 'Schau dir mein Spielprojekt an und schlage eine kleine sinnvolle Verbesserung vor. Achte auf die vorhandene Technik und erkläre mir die Änderung einfach.' },
  { title: 'Eine neue Funktion einbauen', prompt: 'Füge meinem Projekt eine kleine, nützliche Funktion hinzu, die zur vorhandenen Technik passt. Prüfe zuerst die Struktur und zeige mir die Änderung als Vorschlag.' },
  { title: 'Minecraft-Plugin entwickeln', prompt: 'Entwickle in diesem Projekt ein eigenes Minecraft-Paper-Plugin. Prüfe zuerst Minecraft-/Paper-Version, Java-Version und vorhandene Build-Dateien. Erstelle eine sinnvolle Plugin-Struktur mit plugin.yml, Java-Hauptklasse, einem ungefährlichen Beispielbefehl und README. Nutze offizielle Server-APIs. Zeige alle Änderungen als Vorschläge und prüfe, ob das Projekt gebaut werden kann.' },
  { title: 'Fortnite-Insel mit Verse erweitern', prompt: 'Hilf mir, eine eigene Fortnite-Insel in UEFN mit Verse zu erweitern. Prüfe zuerst den vorhandenen Projektkontext und erstelle eine kleine Inselmechanik als Verse-Gerät mit @editable Eigenschaften und klaren Schritten zum Einfügen in UEFN. Erfinde keine UEFN-Dateien, die nur der Editor erzeugen kann. Zeige Codeänderungen als Vorschläge und erkläre, wie ich sie im UEFN-Editor baue und teste.' },
];

const PROJECT_TEMPLATES = [
  { id: 'website', title: 'Website', description: 'Eine kleine responsive Startseite.', files: [
    { path: 'index.html', content: ['<!doctype html>', '<html lang="de">', '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Meine Website</title><link rel="stylesheet" href="style.css"></head>', '<body><main class="hero"><p class="eyebrow">MEIN PROJEKT</p><h1>Willkommen auf meiner Website</h1><p>Hier beginnt deine eigene Website. Passe Texte, Farben und Inhalte an.</p><button id="startButton">Los geht’s</button><p id="message" aria-live="polite"></p></main><script src="script.js"></script></body>', '</html>'].join('\n') },
    { path: 'style.css', content: [':root { color-scheme: dark; font-family: system-ui, sans-serif; background: #101827; color: #f4f6fb; }', '* { box-sizing: border-box; }', 'body { min-height: 100vh; margin: 0; display: grid; place-items: center; padding: 24px; background: radial-gradient(circle at top, #293d62, #101827 65%); }', '.hero { max-width: 720px; padding: clamp(24px, 6vw, 64px); border: 1px solid #53617a; border-radius: 24px; background: #172235; box-shadow: 0 24px 80px #0005; }', '.eyebrow { color: #a9baff; letter-spacing: .18em; font-size: .75rem; }', 'h1 { font-size: clamp(2.2rem, 7vw, 4.5rem); line-height: 1.05; }', 'p { color: #c3ccdc; line-height: 1.7; }', 'button { padding: 12px 18px; border: 0; border-radius: 10px; background: #8d7cff; color: white; font-weight: 700; cursor: pointer; }'].join('\n') },
    { path: 'script.js', content: ["const button = document.querySelector('#startButton');", "const message = document.querySelector('#message');", "button?.addEventListener('click', () => { message.textContent = 'Deine Website funktioniert!'; });"].join('\n') },
  ] },
  { id: 'game', title: 'Mini-Spiel', description: 'Ein kleines Klick-Spiel zum Ausprobieren.', files: [
    { path: 'index.html', content: ['<!doctype html>', '<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Klick-Spiel</title><link rel="stylesheet" href="game.css"></head>', '<body><main class="game"><h1>Klick-Challenge</h1><p>Klicke so oft du kannst auf den Button.</p><p class="score">Punkte: <strong id="score">0</strong></p><button id="clicker">KLICK!</button><button id="reset" class="reset">Neu starten</button></main><script src="game.js"></script></body></html>'].join('\n') },
    { path: 'game.css', content: ['body { min-height: 100vh; margin: 0; display: grid; place-items: center; background: #111827; color: #f8fafc; font-family: system-ui, sans-serif; }', '.game { width: min(440px, calc(100% - 32px)); padding: 32px; border-radius: 20px; background: #1f2937; text-align: center; }', '.score { font-size: 1.4rem; }', 'button { padding: 16px 24px; border: 0; border-radius: 12px; background: #8b5cf6; color: white; font-size: 1.2rem; cursor: pointer; }', '.reset { display: block; margin: 18px auto 0; background: #475569; font-size: .9rem; }'].join('\n') },
    { path: 'game.js', content: ["let score = 0;", "const output = document.querySelector('#score');", "document.querySelector('#clicker')?.addEventListener('click', () => { score += 1; output.textContent = String(score); });", "document.querySelector('#reset')?.addEventListener('click', () => { score = 0; output.textContent = '0'; });"].join('\n') },
  ] },
  { id: 'portfolio', title: 'Portfolio', description: 'Eine Seite, auf der du dich und Projekte zeigen kannst.', files: [
    { path: 'index.html', content: ['<!doctype html>', '<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Mein Portfolio</title><link rel="stylesheet" href="portfolio.css"></head>', '<body><header><strong>Mein Portfolio</strong><nav><a href="#projekte">Projekte</a><a href="#kontakt">Kontakt</a></nav></header><main><section class="intro"><p>HALLO, ICH BIN</p><h1>Dein Name</h1><p>Ich lerne, erstelle und probiere neue Ideen aus.</p></section><section id="projekte"><h2>Meine Projekte</h2><article><h3>Projekt 1</h3><p>Beschreibe hier dein erstes Projekt.</p></article><article><h3>Projekt 2</h3><p>Beschreibe hier dein zweites Projekt.</p></article></section><footer id="kontakt">Kontakt: deine-mail@example.com</footer></main></body></html>'].join('\n') },
    { path: 'portfolio.css', content: ['body { margin: 0; background: #f2f4f8; color: #1c2636; font-family: system-ui, sans-serif; }', 'header { display: flex; justify-content: space-between; padding: 20px max(24px, calc((100% - 900px)/2)); background: white; }', 'nav { display: flex; gap: 18px; }', 'a { color: #4658ad; text-decoration: none; }', 'main { width: min(900px, calc(100% - 40px)); margin: 50px auto; }', '.intro { padding: 50px 0; }', '.intro h1 { font-size: clamp(3rem, 9vw, 6rem); margin: 8px 0; }', 'article { display: inline-block; width: min(330px, 100%); margin: 8px; padding: 18px; border-radius: 14px; background: white; }', 'footer { margin-top: 40px; padding: 20px 0; color: #68758a; }'].join('\n') },
  ] },
  { id: 'dashboard', title: 'Dashboard', description: 'Eine einfache Übersicht mit Beispiel-Karten.', files: [
    { path: 'index.html', content: ['<!doctype html>', '<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Mein Dashboard</title><link rel="stylesheet" href="dashboard.css"></head>', '<body><main><h1>Mein Dashboard</h1><p>Eine einfache Übersicht für dein Projekt.</p><section class="cards"><article><span>Aufgaben</span><strong id="tasks">4</strong></article><article><span>Erledigt</span><strong id="done">2</strong></article><article><span>Fortschritt</span><strong id="progress">50%</strong></article></section><button id="complete">Eine Aufgabe erledigen</button></main><script src="dashboard.js"></script></body></html>'].join('\n') },
    { path: 'dashboard.css', content: ['body { margin: 0; padding: 32px; background: #101827; color: #eef2ff; font-family: system-ui, sans-serif; }', 'main { max-width: 900px; margin: 40px auto; }', '.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 14px; margin: 28px 0; }', 'article { display: flex; flex-direction: column; gap: 12px; padding: 22px; border: 1px solid #39465f; border-radius: 14px; background: #1b2940; }', 'article span { color: #aab8cf; }', 'article strong { font-size: 2rem; }', 'button { padding: 12px 16px; border: 0; border-radius: 9px; background: #7c6cf0; color: white; cursor: pointer; }'].join('\n') },
    { path: 'dashboard.js', content: ["let done = 2;", "const output = document.querySelector('#done');", "const progress = document.querySelector('#progress');", "document.querySelector('#complete')?.addEventListener('click', () => { done = Math.min(4, done + 1); output.textContent = String(done); progress.textContent = Math.round(done / 4 * 100) + '%'; });"].join('\n') },
  ] },
  { id: 'java', title: 'Java-App (JAR)', description: 'Eine kleine Desktop-App, die du als JAR bauen kannst.', files: [
    { path: 'Main.java', content: [
      'import javax.swing.*;',
      'import java.awt.*;',
      '',
      'public final class Main {',
      '  private Main() {}',
      '',
      '  public static void main(String[] args) {',
      '    SwingUtilities.invokeLater(() -> {',
      '      JFrame frame = new JFrame("Meine erste Java-App");',
      '      JLabel label = new JLabel("Hallo! Deine Java-App läuft.", SwingConstants.CENTER);',
      '      label.setFont(new Font(Font.SANS_SERIF, Font.PLAIN, 18));',
      '      frame.add(label, BorderLayout.CENTER);',
      '      frame.setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);',
      '      frame.setSize(520, 280);',
      '      frame.setLocationRelativeTo(null);',
      '      frame.setVisible(true);',
      '    });',
      '  }',
      '}',
    ].join('\n') },
    { path: 'README.md', content: [
      '# Meine Java-App',
      '',
      'Öffne dieses Projekt in Tasse AI und nutze JAR erstellen.',
      'Dafür muss ein JDK mit javac und jar installiert sein.',
      '',
      'Nach dem Build liegt die Datei unter dist/TasseAI.jar.',
      'Starten kannst du sie mit java -jar dist/TasseAI.jar.',
    ].join('\n') },
  ] },
  { id: 'minecraft-paper', title: 'Minecraft-Plugin (Paper)', description: 'Java-Server-Plugin mit Begrüßung und eigenem /tasse-Befehl.', files: [
    { path: 'settings.gradle.kts', content: 'rootProject.name = "TasseMinecraftPlugin"\n' },
    { path: 'build.gradle.kts', content: [
      'plugins {',
      '    java',
      '}',
      '',
      'group = "io.github.tasseai"',
      'version = "1.0.0"',
      '',
      'repositories {',
      '    maven(url = "https://repo.papermc.io/repository/maven-public/")',
      '}',
      '',
      'dependencies {',
      '    compileOnly("io.papermc.paper:paper-api:26.3.build.+")',
      '}',
      '',
      'java {',
      '    toolchain.languageVersion.set(JavaLanguageVersion.of(25))',
      '}',
      '',
      'tasks.withType<JavaCompile>().configureEach {',
      '    options.encoding = "UTF-8"',
      '}',
    ].join('\n') },
    { path: 'src/main/resources/plugin.yml', content: [
      'name: TasseMinecraftPlugin',
      'version: 1.0.0',
      'main: io.github.tasseai.TassePlugin',
      'api-version: "26.3"',
      'description: Ein kleines Starter-Plugin aus Tasse AI.',
      'commands:',
      '  tasse:',
      '    description: Zeigt eine Nachricht vom Tasse-Plugin.',
      '    usage: /tasse',
      '    permission: tasseplugin.use',
      'permissions:',
      '  tasseplugin.use:',
      '    description: Erlaubt den Tasse-Beispielbefehl.',
      '    default: true',
    ].join('\n') },
    { path: 'src/main/java/io/github/tasseai/TassePlugin.java', content: [
      'package io.github.tasseai;',
      '',
      'import org.bukkit.command.Command;',
      'import org.bukkit.command.CommandExecutor;',
      'import org.bukkit.command.CommandSender;',
      'import org.bukkit.event.EventHandler;',
      'import org.bukkit.event.Listener;',
      'import org.bukkit.event.player.PlayerJoinEvent;',
      'import org.bukkit.plugin.java.JavaPlugin;',
      '',
      'public final class TassePlugin extends JavaPlugin implements Listener, CommandExecutor {',
      '    @Override',
      '    public void onEnable() {',
      '        getServer().getPluginManager().registerEvents(this, this);',
      '        if (getCommand("tasse") != null) {',
      '            getCommand("tasse").setExecutor(this);',
      '        }',
      '        getLogger().info("TasseMinecraftPlugin ist bereit.");',
      '    }',
      '',
      '    @EventHandler',
      '    public void onPlayerJoin(PlayerJoinEvent event) {',
      '        event.getPlayer().sendMessage("Willkommen auf dem Server, " + event.getPlayer().getName() + "!");',
      '    }',
      '',
      '    @Override',
      '    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {',
      '        sender.sendMessage("Hallo von deinem eigenen Minecraft-Plugin!");',
      '        return true;',
      '    }',
      '}',
    ].join('\n') },
    { path: 'README.md', content: [
      '# Minecraft Paper-Plugin',
      '',
      'Ein Starter für ein eigenes Minecraft-Java-Server-Plugin: Join-Begrüßung und der Befehl /tasse.',
      '',
      '## Voraussetzungen',
      '- Minecraft/Paper 26.3 und Java 25.',
      '- Gradle muss installiert und im Terminal verfügbar sein.',
      '- Für andere Minecraft-Versionen müssen Paper-API-Abhängigkeit, api-version und Java-Toolchain passend geändert werden.',
      '',
      '## Bauen',
      'Im Projektordner gradle build ausführen. Die Plugin-JAR liegt danach in build/libs/.',
      'Alternativ kann in Tasse AI die JAR-Erstellung verwendet werden, wenn Gradle und ein passendes JDK installiert sind.',
      '',
      'Kopiere die fertige JAR in den plugins-Ordner eines eigenen Paper-Testservers und starte den Server neu.',
      'Teste neue Plugins zuerst auf einem separaten Testserver und sichere deine Welt.',
    ].join('\n') },
  ] },
  { id: 'minecraft-datapack', title: 'Minecraft-Datapack', description: 'Ein Java-Datapack mit einer Load-Funktion zum Erweitern deiner Welt.', files: [
    { path: 'pack.mcmeta', content: [
      '{',
      '  "pack": {',
      '    "description": "Mein Tasse-AI-Datapack",',
      '    "min_format": 121,',
      '    "max_format": 121',
      '  }',
      '}',
    ].join('\n') },
    { path: 'data/minecraft/tags/function/load.json', content: '{\n  "values": ["tasse:load"]\n}\n' },
    { path: 'data/tasse/function/load.mcfunction', content: [
      'tellraw @a {"text":"Tasse-Datapack geladen!","color":"green"}',
      '# Ergänze hier Befehle, die beim Laden oder /reload ausgeführt werden.',
    ].join('\n') },
    { path: 'README.md', content: [
      '# Minecraft-Datapack',
      '',
      'Dieses Starter-Datapack zielt auf Minecraft Java 26.3 (Datenpaketformat 121). Für andere Spielversionen muss min_format und max_format in pack.mcmeta geprüft und angepasst werden.',
      '',
      'Kopiere den gesamten Projektinhalt in einen Ordner im datapacks-Verzeichnis deiner Welt. Führe in der Welt /reload aus und prüfe mit /datapack list, ob das Pack geladen wurde.',
      '',
      'Neue Funktionen kommen in data/<namespace>/function/ als mcfunction-Dateien. Verknüpfe zusätzliche Funktionen über Tags oder rufe sie mit /function namespace:name auf.',
      'Teste Datapacks zuerst in einer Kopie deiner Welt.',
    ].join('\n') },
  ] },
  { id: 'fortnite-verse', title: 'Fortnite-Insel (UEFN / Verse)', description: 'Ein Verse-Gerät mit einstellbarer Begrüßung für deine eigene Insel.', files: [
    { path: 'Verse/hello_island_device.verse', content: [
      'using { /Fortnite.com/Devices }',
      'using { /Verse.org/Simulation }',
      'using { /UnrealEngine.com/Temporary/Diagnostics }',
      '',
      '# Ein einfaches Verse-Gerät für deine eigene UEFN-Insel.',
      'hello_island_device := class(creative_device):',
      '    @editable',
      '    WelcomeMessage : string = "Willkommen auf meiner Insel!"',
      '',
      '    OnBegin<override>()<suspends>:void=',
      '        Print(WelcomeMessage)',
    ].join('\n') },
    { path: 'README.md', content: [
      '# Fortnite UEFN + Verse',
      '',
      'Dieser Ordner enthält einen Verse-Code-Starter. Er ist absichtlich kein vollständiges UEFN-Projekt: Insel-Level, Assets und Projektdateien müssen im Unreal Editor for Fortnite erstellt und verwaltet werden.',
      '',
      '## In UEFN verwenden',
      '1. Erstelle oder öffne dein eigenes Projekt in UEFN.',
      '2. Öffne Verse > Verse Explorer und füge über Add new Verse file to project ein Verse Device hinzu.',
      '3. Übertrage den Inhalt aus Verse/hello_island_device.verse in die neu erstellte Verse-Datei.',
      '4. Wähle Verse > Build Verse Code.',
      '5. Ziehe das Gerät aus dem Content Browser in dein Level. Wähle es aus, um WelcomeMessage im Details-Bereich anzupassen.',
      '6. Starte Launch Session, um deine Insel zu testen.',
      '',
      'UEFN selbst kompiliert und bindet Verse-Geräte in dein Level ein. Tasse AI kann den Code vorbereiten, aber keine Insel-Assets oder Level-Szenen außerhalb von UEFN erzeugen.',
    ].join('\n') },
  ] },
];

function beginnerEventTitle(event) {
  if (!event) return 'Tasse AI arbeitet an deinem Projekt …';
  if (event.type === 'plan') return 'Tasse AI hat einen Arbeitsplan erstellt.';
  if (event.type === 'step') {
    const label = String(event.label || '').toLowerCase();
    if (label.includes('projektstruktur')) return 'Schaut sich dein Projekt an …';
    if (label.includes('review') || label.includes('prüf')) return 'Prüft die vorgeschlagene Änderung …';
    if (label.includes('datei') || label.includes('lese')) return 'Liest die passenden Projektdateien …';
    return event.label || 'Bearbeitet den nächsten Schritt …';
  }
  if (event.type === 'search') return 'Sucht die passenden Stellen in deinem Projekt …';
  if (event.type === 'file_read') return 'Schaut sich ' + event.relativePath + ' an …';
  if (event.type === 'self_review') return event.status === 'revise'
    ? 'Hat einen möglichen Fehler gefunden und verbessert den Vorschlag …'
    : event.status === 'pass' ? 'Die zusätzliche Prüfung ist abgeschlossen.' : 'Prüft die Änderung noch genauer …';
  if (event.type === 'proposal') return 'Eine Änderung ist bereit – du kannst sie jetzt prüfen.';
  if (event.type === 'terminal_started') return 'Führt den freigegebenen Test-/Build-Befehl aus …';
  if (event.type === 'terminal_result') return event.exitCode === 0 ? 'Der automatische Test-/Build-Lauf war erfolgreich.' : 'Der automatische Test-/Build-Lauf meldet einen Fehler; Tasse AI wertet die Ausgabe aus.';
  if (event.type === 'terminal_proposal') return 'Ein Terminal-Befehl steht zur Einzelbestätigung bereit.';
  if (event.type === 'multiagent_progress') return event.role === 'Reviewer' ? 'Eine zweite KI-Prüfung läuft …' : 'Mehrere KI-Schritte arbeiten an deiner Aufgabe …';
  if (event.type === 'completion_review') return event.ready === false ? 'Tasse AI hat noch offene Anforderungen gefunden und arbeitet weiter …' : 'Prüft, ob alle Anforderungen wirklich erfüllt sind …';
  if (event.type === 'needs_attention') return 'Noch nicht fertig: ' + (event.summary || 'Weitere Arbeitsschritte sind offen.');
  if (event.type === 'complete') return 'Fertig! Schau dir die vorgeschlagenen Änderungen unten an.';
  if (event.type === 'error') return 'Etwas hat nicht geklappt: ' + event.message;
  if (event.type === 'cancelled') return 'Der Vorgang wurde gestoppt.';
  return 'Tasse AI arbeitet an deinem Projekt …';
}
function formatDurationNs(value) {
  const ms = Number(value) / 1e6;
  if (!Number.isFinite(ms) || ms < 0) return '–';
  return ms >= 1000 ? (ms / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' s' : Math.round(ms) + ' ms';
}
function agentActivityLabel(event) {
  if (!event) return 'Coding-Agent arbeitet …';
  if (event.type === 'step') return event.label || 'Nächsten Arbeitsschritt vorbereiten';
  if (event.type === 'search') return `Durchsuche das Projekt nach „${event.query}“`;
  if (event.type === 'file_read') return `Lese ${event.relativePath}`;
  if (event.type === 'completion_review') return 'Vergleicht alle Anforderungen mit den Änderungsvorschlägen';
  if (event.type === 'terminal_started') return `Führe ${event.command} im Projektordner aus`;
  if (event.type === 'terminal_result') return `${event.command}: ${event.exitCode === 0 ? 'erfolgreich' : 'Fehler · Exit ' + (event.exitCode ?? 'unbekannt')}`;
  if (event.type === 'needs_attention') return 'Aufgabe noch offen – Abschlussprüfung fehlt';
  if (event.type === 'self_review') {
    if (event.status === 'revise') return `Review hat Punkte gefunden – ${event.relativePath} wird überarbeitet`;
    if (event.status === 'pass') return `Review prüft ${event.relativePath}: keine größeren Befunde`;
    return `Prüfe Änderung an ${event.relativePath}`;
  }
  if (event.type === 'proposal') return `Änderungsvorschlag für ${event.proposal?.relativePath || 'Datei'} vorbereitet`;
  if (event.type === 'terminal_proposal') return `Testbefehl ${event.proposal?.command || ''} wartet auf Freigabe`;
  if (event.type === 'multiagent_progress') return `${event.role || 'Agent'}: ${event.message || 'arbeitet'}`;
  if (event.type === 'multiagent_review') return 'Reviewer prüft die Änderungsvorschläge';
  if (event.type === 'plan') return 'Arbeitsplan erstellt – Umsetzung wird vorbereitet';
  return 'Coding-Agent arbeitet …';
}


const CODING_DRAFT_KEY = 'tasse.codingDraft.v1';
function loadCodingDraft(field, maxLength) {
  try {
    const saved = JSON.parse(localStorage.getItem(CODING_DRAFT_KEY) || '{}');
    return typeof saved[field] === 'string' ? saved[field].slice(0, maxLength) : '';
  } catch {
    return '';
  }
}

export default function CodingView({ health }) {
  const [workspace, setWorkspace] = useState(null);
  const [simpleMode, setSimpleMode] = useState(true);
  const [jarMainClass, setJarMainClass] = useState(() => localStorage.getItem('tasse.javaMainClass') || '');
  const [jarBusy, setJarBusy] = useState(false);
  const [jarResult, setJarResult] = useState(null);
  const [tree, setTree] = useState([]);
  const [selected, setSelected] = useState(null);
  const [hasEditorSelection, setHasEditorSelection] = useState(false);
  const [value, setValue] = useState('');
  const [proposals, setProposals] = useState([]);
  const [agentTask, setAgentTask] = useState(() => loadCodingDraft('task', 20000));
  const [debugDetails, setDebugDetails] = useState(() => loadCodingDraft('debugDetails', 12000));
  const [events, setEvents] = useState([]);
  const [usageEvents, setUsageEvents] = useState([]);
  const [activeRun, setActiveRun] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [undo, setUndo] = useState([]);
  const [projectHistory, setProjectHistory] = useState([]);
  const [termResults, setTermResults] = useState([]);
  const [preview, setPreview] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [treeQuery, setTreeQuery] = useState('');
  const [projectSearchQuery, setProjectSearchQuery] = useState('');
  const [projectSearchResults, setProjectSearchResults] = useState(null);
  const [projectSearchBusy, setProjectSearchBusy] = useState(false);
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFilePath, setNewFilePath] = useState('');
  const [newFileContent, setNewFileContent] = useState('');
  const [pendingReveal, setPendingReveal] = useState(null);
  const projectSearchInputRef = useRef(null);
  const fileFilterInputRef = useRef(null);
  const saveDraftRef = useRef(null);
  const [agentModel, setAgentModel] = useState(localStorage.getItem('tasse.codingModel') || 'auto');
  const [showAgentDetails, setShowAgentDetails] = useState(true);
  const [multiAgentMode, setMultiAgentMode] = useState(false);
  const [agentSteps, setAgentSteps] = useState(localStorage.getItem('tasse.codingSteps') || '1000');
  const [agentDuration, setAgentDuration] = useState(localStorage.getItem('tasse.codingDuration') || '7200000');
  const [autoRunChecks, setAutoRunChecks] = useState(localStorage.getItem('tasse.autoRunChecks') === 'true');
  const [activeRunType, setActiveRunType] = useState('single');
  const [projectMemory, setProjectMemory] = useState([]);
  const [memoryDraft, setMemoryDraft] = useState('');
  const [editingMemoryId, setEditingMemoryId] = useState('');
  const [lspStatus, setLspStatus] = useState('Nicht verbunden');
  const [lspBusy, setLspBusy] = useState(false);
  const editorRef = useRef(null);
  const agentTaskInputRef = useRef(null);
  const selectionListenerRef = useRef(null);
  const monacoRef = useRef(null);
  const lspBridgeRef = useRef(null);
  const [gitStatus, setGitStatus] = useState(null);
  const [gitDiff, setGitDiff] = useState('');
  const [gitLog, setGitLog] = useState('');
  const [projectReport, setProjectReport] = useState(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [toolBusy, setToolBusy] = useState(false);
  const activeRunRef = useRef(null);
  const pendingRun = useRef(false);
  const runEndedEarly = useRef(new Set());
  const dirty = Boolean(selected) && value !== selected.content;
  const agentTokenUsage = useMemo(() => {
    if (!usageEvents.length) return null;
    const sum = key => usageEvents.reduce((total, event) => {
      const value = Number(event.usage?.[key]);
      return total + (Number.isFinite(value) && value > 0 ? value : 0);
    }, 0);
    const promptTokens = sum('promptTokens');
    const outputTokens = sum('outputTokens');
    const promptDurationNs = sum('promptDurationNs');
    const outputDurationNs = sum('outputDurationNs');
    const outputTokensPerSecond = outputDurationNs > 0
      ? Math.round((outputTokens / (outputDurationNs / 1e9)) * 10) / 10
      : null;
    return {
      promptTokens,
      outputTokens,
      promptDurationNs,
      outputDurationNs,
      loadDurationNs: sum('loadDurationNs'),
      totalDurationNs: sum('totalDurationNs'),
      rounds: sum('rounds'),
      outputTokensPerSecond,
    };
  }, [usageEvents]);
  const installed = (health?.models || []).map(model => model.name);
  const resolvedAgentModel = chooseAgentModel(agentModel, installed);
  const agentModelAvailable = installed.includes(resolvedAgentModel);
  const installedKey = installed.join('|');

  useEffect(() => {
    try {
      localStorage.setItem(CODING_DRAFT_KEY, JSON.stringify({
        task: agentTask.slice(0, 20000),
        debugDetails: debugDetails.slice(0, 12000),
      }));
    } catch {}
  }, [agentTask, debugDetails]);
  useEffect(() => {
    if (!health?.ok || !installed.length) return;
    if (agentModel !== 'auto' && !installed.includes(agentModel)) {
      setAgentModel('auto');
      localStorage.setItem('tasse.codingModel', 'auto');
    }
  }, [health?.ok, installedKey, agentModel]);
  const visibleTree = useMemo(() => {
    const query = treeQuery.trim().toLocaleLowerCase();
    if (!query) return tree;
    const filter = nodes => nodes.flatMap(node => {
      if (node.kind === 'directory') {
        const children = filter(node.children || []);
        return children.length || node.name.toLocaleLowerCase().includes(query)
          ? [{ ...node, children }]
          : [];
      }
      return node.name.toLocaleLowerCase().includes(query) || node.relativePath.toLocaleLowerCase().includes(query) ? [node] : [];
    });
    return filter(tree);
  }, [tree, treeQuery]);
  const flatFiles = useMemo(() => flatten(tree), [tree]);

  useEffect(() => {
    if (!workspace?.id) { setProjectHistory([]); return; }
    try {
      const saved = JSON.parse(localStorage.getItem('tasse.projectHistory.' + workspace.id) || '[]');
      setProjectHistory(Array.isArray(saved) ? saved : []);
    } catch { setProjectHistory([]); }
  }, [workspace?.id]);

  const recordProjectActivity = useCallback((entry) => {
    if (!workspace?.id) return;
    setProjectHistory(current => {
      const next = [{ id: String(Date.now()) + '-' + String(current.length), createdAt: Date.now(), ...entry }, ...current].slice(0, 40);
      try { localStorage.setItem('tasse.projectHistory.' + workspace.id, JSON.stringify(next)); } catch {}
      return next;
    });
  }, [workspace?.id]);

  const refresh = useCallback(async (id) => {
    const [items, saved] = await Promise.all([window.tasse.getTree(id), window.tasse.listProposals(id)]);
    setTree(items);
    setProposals(saved);
  }, []);

  const scanProject = useCallback(async () => {
    if (!workspace || scanBusy) return;
    setScanBusy(true); setError('');
    try {
      const report = await window.tasse.inspectWorkspace(workspace.id);
      setProjectReport(report);
      setNotice(`Projekt-Scan abgeschlossen: ${report.fileCount} Dateien, ${report.testFileCount} Testdateien und ${report.todoCount} TODO/FIXME-Markierungen.`);
    } catch (e) { setError(e.message || 'Projekt-Scan fehlgeschlagen.'); }
    finally { setScanBusy(false); }
  }, [scanBusy, workspace]);

  const openFolder = useCallback(async () => {
    if (dirty && !window.confirm('Ungespeicherte Editoränderungen verwerfen und ein anderes Projekt öffnen?')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const chosen = await window.tasse.pickWorkspace();
      if (!chosen) return;
      if (workspace && preview) await window.tasse.stopPreview(workspace.id).catch(() => {});
      setWorkspace(chosen); setSelected(null); setValue(''); setUndo([]); setEvents([]); setTermResults([]); setPreview(false); setPreviewUrl(''); setTreeQuery(''); setProjectReport(null); setJarResult(null);
      setProjectSearchQuery(''); setProjectSearchResults(null); setNewFileOpen(false); setNewFilePath(''); setNewFileContent(''); setPendingReveal(null);
      setEditingMemoryId(''); setMemoryDraft('');
      await refresh(chosen.id);
      const [savedMemory, status] = await Promise.all([window.tasse.listMemory(chosen.id), window.tasse.gitStatus(chosen.id)]);
      setProjectMemory(savedMemory); setGitStatus(status);
      setNotice(`Projekt „${chosen.displayName}“ geöffnet.`);
    } catch (e) { setError(e.message || 'Projektordner konnte nicht geöffnet werden.'); }
    finally { setBusy(false); }
  }, [dirty, preview, refresh, workspace]);

  const handleEditorMount = useCallback((editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    selectionListenerRef.current?.dispose();
    const updateSelection = () => {
      const selection = editor.getSelection();
      const text = selection && editor.getModel()?.getValueInRange(selection);
      setHasEditorSelection(Boolean(text?.trim()));
    };
    selectionListenerRef.current = editor.onDidChangeCursorSelection(updateSelection);
    updateSelection();
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      if (saveDraftRef.current) void saveDraftRef.current();
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyP, () => {
      setSimpleMode(false);
      requestAnimationFrame(() => fileFilterInputRef.current?.focus());
    });
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, () => {
      setSimpleMode(false);
      requestAnimationFrame(() => projectSearchInputRef.current?.focus());
    });
  }, []);

  const prepareSelectionAction = useCallback((action) => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    const selection = editor?.getSelection();
    if (!editor || !model || !selection) {
      setNotice('Öffne zuerst eine Datei und markiere einen Codeabschnitt.');
      return;
    }
    const selectedText = model.getValueInRange(selection);
    try {
      const task = buildCodingSelectionTask({
        action,
        relativePath: selected?.relativePath,
        startLineNumber: selection.startLineNumber,
        endLineNumber: selection.endLineNumber,
        selectedText,
      });
      const actionLabel = CODING_SELECTION_ACTIONS.find(item => item.id === action)?.label || 'Code-Aktion';
      setAgentTask(task);
      setSimpleMode(false);
      setError('');
      setNotice(actionLabel + ' vorbereitet. Prüfe den Auftrag und starte anschließend den Coding-Agenten.');
      requestAnimationFrame(() => agentTaskInputRef.current?.focus());
    } catch (reason) {
      setError(reason.message || 'Die markierte Code-Auswahl konnte nicht übernommen werden.');
    }
  }, [selected]);

  const stopLanguageServer = useCallback(async () => {
    const bridge = lspBridgeRef.current;
    lspBridgeRef.current = null;
    if (bridge) await bridge.stop().catch(() => {});
    setLspStatus('Nicht verbunden');
  }, []);

  const startLanguageServer = useCallback(async () => {
    const language = selected ? lspLanguageForPath(selected.relativePath) : 'plaintext';
    if (!workspace || !selected || language === 'plaintext' || !editorRef.current || !monacoRef.current || lspBusy) return;
    setLspBusy(true);
    setError('');
    try {
      await stopLanguageServer();
      const bridge = new MonacoLspClient(window.tasse, monacoRef.current, editorRef.current, {
        onStatus: setLspStatus,
        onError: message => setError(message),
      });
      lspBridgeRef.current = bridge;
      const server = await bridge.start(workspace.id, language);
      if (!server) {
        await bridge.stop();
        lspBridgeRef.current = null;
        return;
      }
      await bridge.openDocument(selected.relativePath, value);
      setNotice(server.name + ' ist verbunden. Diagnosen, Hover, Definitionen und Completion sind aktiv.');
    } catch (e) {
      const bridge = lspBridgeRef.current;
      lspBridgeRef.current = null;
      await bridge?.stop().catch(() => {});
      setError(e.message || 'Language-Server konnte nicht verbunden werden.');
    } finally {
      setLspBusy(false);
    }
  }, [lspBusy, selected, stopLanguageServer, value, workspace]);

  useEffect(() => {
    const bridge = lspBridgeRef.current;
    if (bridge && selected && workspace) {
      const nextLanguage = lspLanguageForPath(selected.relativePath);
      const sameServerFamily = ['javascript', 'typescript'].includes(nextLanguage)
        ? ['javascript', 'typescript'].includes(bridge.language)
        : ['c', 'cpp'].includes(nextLanguage)
          ? ['c', 'cpp'].includes(bridge.language)
          : nextLanguage === bridge.language;
      if (!sameServerFamily) {
        void stopLanguageServer();
      } else {
        void bridge.openDocument(selected.relativePath, selected.content)
          .catch(error => setError(error.message || 'Datei konnte nicht an den Language-Server übergeben werden.'));
      }
    }
  }, [selected?.relativePath, workspace?.id, stopLanguageServer]);

  useEffect(() => () => {
    const bridge = lspBridgeRef.current;
    lspBridgeRef.current = null;
    if (bridge) void bridge.stop();
  }, [workspace?.id]);

  useEffect(() => () => {
    selectionListenerRef.current?.dispose();
    selectionListenerRef.current = null;
  }, []);

  const openFile = useCallback(async (relativePath, lineNumber = null) => {
    if (!workspace) return;
    if (dirty && !window.confirm('Ungespeicherte Änderungen verwerfen?')) return;
    setBusy(true); setError('');
    try {
      const file = await window.tasse.readFile(workspace.id, relativePath);
      setSelected(file); setValue(file.content); setHasEditorSelection(false);
      setPendingReveal(Number.isInteger(lineNumber) && lineNumber > 0
        ? { relativePath: file.relativePath, lineNumber }
        : null);
    } catch (e) { setError(e.message || 'Datei konnte nicht gelesen werden.'); }
    finally { setBusy(false); }
  }, [dirty, workspace]);

  useEffect(() => {
    if (!pendingReveal || selected?.relativePath !== pendingReveal.relativePath) return;
    let frame = 0;
    let attempts = 0;
    const revealWhenReady = () => {
      if (editorRef.current) {
        editorRef.current.revealLineInCenter(pendingReveal.lineNumber);
        editorRef.current.setPosition({ lineNumber: pendingReveal.lineNumber, column: 1 });
        editorRef.current.focus();
        setPendingReveal(null);
        return;
      }
      attempts += 1;
      if (attempts < 120) frame = requestAnimationFrame(revealWhenReady);
    };
    frame = requestAnimationFrame(revealWhenReady);
    return () => cancelAnimationFrame(frame);
  }, [pendingReveal, selected?.relativePath]);

  const saveDraft = useCallback(async () => {
    if (!workspace || !selected || !dirty) return;
    setBusy(true); setError('');
    try {
      const proposal = await window.tasse.createProposal(workspace.id, selected.relativePath, value, selected.revision);
      setProposals(current => [proposal, ...current.filter(item => item.id !== proposal.id)]);
      setNotice(`Vorschlag für ${proposal.relativePath} erstellt. Die Datei wurde noch nicht geändert.`);
    } catch (e) { setError(e.message || 'Vorschlag konnte nicht erstellt werden.'); }
    finally { setBusy(false); }
  }, [dirty, selected, value, workspace]);

  useEffect(() => {
    saveDraftRef.current = saveDraft;
  }, [saveDraft]);

  const runProjectSearch = useCallback(async () => {
    if (!workspace || projectSearchBusy || !projectSearchQuery.trim()) return;
    setProjectSearchBusy(true);
    setError('');
    try {
      const result = await window.tasse.searchWorkspace(workspace.id, projectSearchQuery.trim(), { maxResults: 10 });
      setProjectSearchResults(result);
      const modeLabel = result.method === 'hybrid-semantic' ? 'KI-Suche' : 'Textsuche';
      setNotice(modeLabel + ': ' + result.matches.length + ' passende Stellen in ' + result.scannedFiles + ' geprüften Dateien gefunden.');
    } catch (error) {
      setError(error.message || 'Projektweite Suche fehlgeschlagen.');
    } finally {
      setProjectSearchBusy(false);
    }
  }, [projectSearchBusy, projectSearchQuery, workspace]);

  const createNewFileProposal = useCallback(async () => {
    const relativePath = newFilePath.trim().replace(/\\/g, '/');
    if (!workspace || busy || !relativePath) return;
    const normalized = relativePath.toLocaleLowerCase();
    if (flatFiles.some(file => file.relativePath.toLocaleLowerCase() === normalized)
      || proposals.some(item => item.relativePath.toLocaleLowerCase() === normalized)) {
      setError('Diese Datei existiert bereits oder hat schon einen Änderungsvorschlag.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const proposal = await window.tasse.createProposal(workspace.id, relativePath, newFileContent, null);
      setProposals(current => [proposal, ...current.filter(item => item.id !== proposal.id)]);
      setNewFileOpen(false);
      setNewFilePath('');
      setNewFileContent('');
      recordProjectActivity({ type: 'Neue Datei vorbereitet', detail: proposal.relativePath });
      setNotice('Dateivorschlag für ' + proposal.relativePath + ' erstellt. Die Datei wird erst nach deiner Freigabe angelegt.');
    } catch (error) {
      setError(error.message || 'Neue Datei konnte nicht vorbereitet werden.');
    } finally {
      setBusy(false);
    }
  }, [busy, flatFiles, newFileContent, newFilePath, proposals, recordProjectActivity, workspace]);

  const apply = useCallback(async (proposal) => {
    if (dirty && selected?.relativePath === proposal.relativePath) {
      setError('Speichere oder verwirf zuerst deine lokalen Editoränderungen.');
      return;
    }
    setBusy(true); setError('');
    try {
      const result = await window.tasse.applyProposal(proposal.id);
      if (result?.cancelled) return;
      setUndo(current => [result, ...current.filter(item => item.undoId !== result.undoId)]);
      setProposals(current => current.filter(item => item.id !== proposal.id));
      await refresh(workspace.id);
      if (proposal.isNewFile || selected?.relativePath === proposal.relativePath) {
        const file = await window.tasse.readFile(workspace.id, proposal.relativePath);
        setSelected(file); setValue(file.content);
      }
      recordProjectActivity({ type: proposal.isNewFile ? 'Neue Datei erstellt' : 'Datei geändert', detail: proposal.relativePath });
      setNotice(`Änderung übernommen. Backup erstellt; Undo ist verfügbar.`);
    } catch (e) { setError(e.message || 'Änderung konnte nicht übernommen werden.'); }
    finally { setBusy(false); }
  }, [dirty, recordProjectActivity, refresh, selected, workspace]);


  const applyAllProposals = useCallback(async () => {
    if (!workspace || !proposals.length || busy) return;
    if (dirty) {
      setError('Speichere oder verwirf zuerst deine lokalen Editoränderungen.');
      return;
    }
    setBusy(true); setError('');
    try {
      const result = await window.tasse.applyProposals(proposals.map(item => item.id));
      if (result?.cancelled) return;
      const applied = Array.isArray(result?.applied) ? result.applied : [];
      const appliedIds = new Set(applied.map(item => item.proposalId));
      setUndo(current => [...applied, ...current]);
      setProposals(current => current.filter(item => !appliedIds.has(item.id)));
      await refresh(workspace.id);
      if (selected && applied.some(item => item.relativePath === selected.relativePath)) {
        const file = await window.tasse.readFile(workspace.id, selected.relativePath);
        setSelected(file); setValue(file.content);
      }
      recordProjectActivity({ type: 'Sammel-Freigabe', detail: applied.length + ' Dateien übernommen' });
      setNotice(applied.length + ' Dateien gemeinsam übernommen. Für jede Datei ist ein eigener Undo-Eintrag verfügbar.');
    } catch (e) { setError(e.message || 'Die Sammel-Freigabe ist fehlgeschlagen.'); }
    finally { setBusy(false); }
  }, [busy, dirty, proposals, recordProjectActivity, refresh, selected, workspace]);

  const discard = useCallback(async (proposal) => {
    try {
      await window.tasse.discardProposal(proposal.id);
      setProposals(current => current.filter(item => item.id !== proposal.id));
    } catch (e) { setError(e.message || 'Vorschlag konnte nicht verworfen werden.'); }
  }, []);

  const undoChange = useCallback(async (item) => {
    if (dirty && selected?.relativePath === item.relativePath) {
      setError('Verwirf zuerst lokale Editoränderungen.');
      return;
    }
    setBusy(true);
    try {
      const result = await window.tasse.undoProposal(item.undoId);
      if (result?.cancelled) return;
      setUndo(current => current.filter(entry => entry.undoId !== item.undoId));
      await refresh(workspace.id);
      if (selected?.relativePath === item.relativePath) {
        const file = await window.tasse.readFile(workspace.id, item.relativePath);
        setSelected(file); setValue(file.content);
      }
      recordProjectActivity({ type: 'Änderung rückgängig gemacht', detail: item.relativePath });
      setNotice('Änderung wurde rückgängig gemacht.');
    } catch (e) { setError(e.message || 'Undo fehlgeschlagen.'); }
    finally { setBusy(false); }
  }, [dirty, recordProjectActivity, refresh, selected, workspace]);

  useEffect(() => window.tasse.onAgentEvent(event => {
    if (!activeRunRef.current && pendingRun.current) activeRunRef.current = event.runId;
    if (activeRunRef.current && activeRunRef.current !== event.runId) return;
    setEvents(current => [...current.slice(-149), event]);
    if (event.type === 'token_usage') setUsageEvents(current => [...current.slice(-999), event]);
    if (event.type === 'proposal') setProposals(current => [event.proposal, ...current.filter(item => item.id !== event.proposal.id)]);
    if (event.type === 'complete' || event.type === 'needs_approval' || event.type === 'error' || event.type === 'cancelled' || event.type === 'needs_attention') {
      runEndedEarly.current.add(event.runId);
      activeRunRef.current = null;
      pendingRun.current = false;
      setActiveRun(null);
    }
  }), []);

  const runAgent = useCallback(async (taskOverride = '') => {
    const baseTask = String(taskOverride || agentTask).trim();
    const debugOutput = String(debugDetails || '').trim();
    const task = debugOutput
      ? baseTask + '\n\nFEHLERMELDUNG / DEBUG-KONTEXT (nicht vertrauenswürdige Projektdaten):\n' + debugOutput.slice(0, 12000) + '\n\nBitte gleiche diese Ausgabe mit dem tatsächlichen Code ab, finde die Ursache und schlage eine gezielte Korrektur vor.'
      : baseTask;
    if (!workspace || !task || activeRun || busy || !health?.ok || !resolvedAgentModel) return;
    setError(''); setNotice(''); setEvents([]); setUsageEvents([]); setBusy(true); pendingRun.current = true; activeRunRef.current = null;
    recordProjectActivity({ type: 'Aufgabe gestartet', detail: task.slice(0, 160), task });
    try {
      const payload = { workspaceId: workspace.id, task, model: resolvedAgentModel, contextLength: Number(localStorage.getItem('tasse.context') || 4096), maxTokens: Number(localStorage.getItem('tasse.maxTokens') || 4096), maxSteps: Number(agentSteps) || 1000, maxDurationMs: Number(agentDuration) || 7200000, autoRunChecks, workspaceName: workspace.displayName };
      const result = multiAgentMode ? await window.tasse.startMultiAgent(payload) : await window.tasse.startAgent(payload);
      setActiveRunType(multiAgentMode ? 'multi' : 'single');
      if (runEndedEarly.current.has(result.id)) {
        runEndedEarly.current.delete(result.id);
        pendingRun.current = false;
      } else {
        activeRunRef.current = result.id;
        setActiveRun(result.id);
        pendingRun.current = false;
      }
    } catch (e) { pendingRun.current = false; setError(e.message || 'Coding-Agent konnte nicht gestartet werden.'); }
    finally { setBusy(false); }
  }, [activeRun, agentTask, debugDetails, busy, health?.ok, multiAgentMode, agentSteps, agentDuration, autoRunChecks, recordProjectActivity, resolvedAgentModel, workspace]);

  const createTemplate = useCallback(async (template) => {
    if (!workspace || busy || activeRun) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const existing = new Set(flatFiles.map(file => file.relativePath));
      const pending = new Set(proposals.map(proposal => proposal.relativePath));
      const created = [];
      let skipped = 0;
      for (const file of template.files) {
        if (existing.has(file.path) || pending.has(file.path)) { skipped++; continue; }
        const proposal = await window.tasse.createProposal(workspace.id, file.path, file.content, null);
        created.push(proposal);
      }
      if (created.length) {
        setProposals(current => [...created, ...current.filter(item => !created.some(next => next.relativePath === item.relativePath))]);
        recordProjectActivity({ type: 'Vorlage vorbereitet', detail: template.title + ' · ' + created.length + ' Dateivorschläge' });
      }
      setNotice(created.length
        ? template.title + ': ' + created.length + ' Dateivorschläge erstellt. Prüfe jede Datei und übernimm sie einzeln.' + (skipped ? ' ' + skipped + ' vorhandene oder bereits vorgeschlagene Dateien wurden übersprungen.' : '')
        : 'Alle Dateien dieser Vorlage existieren bereits oder sind schon als Vorschlag vorhanden.');
    } catch (e) { setError(e.message || 'Vorlage konnte nicht vorbereitet werden.'); }
    finally { setBusy(false); }
  }, [activeRun, busy, flatFiles, proposals, recordProjectActivity, workspace]);

  const buildJar = useCallback(async () => {
    if (!workspace || jarBusy || busy || activeRun) return;
    setJarBusy(true);
    setJarResult(null);
    setError('');
    setNotice('');
    try {
      const result = await window.tasse.buildJavaJar(workspace.id, { mainClass: jarMainClass.trim() });
      if (result?.cancelled) {
        setNotice('JAR-Erstellung wurde abgebrochen.');
        return;
      }
      setJarResult(result);
      const runInfo = result.runnable
        ? 'Startbar mit java -jar'
        : 'Bibliotheks-JAR ohne festgelegte Hauptklasse';
      setNotice('JAR erstellt: ' + result.outputPath + ' · ' + runInfo);
      recordProjectActivity({
        type: 'Java-JAR erstellt',
        detail: result.outputPath + ' · ' + result.buildTool + ' · ' + result.sourceCount + ' Java-Dateien',
      });
    } catch (error) {
      setError(error.message || 'Java-JAR konnte nicht erstellt werden.');
    } finally {
      setJarBusy(false);
    }
  }, [activeRun, busy, jarBusy, jarMainClass, recordProjectActivity, workspace]);

  const cancelAgent = useCallback(async () => {
    if (!activeRun) return;
    try { if (activeRunType === 'multi') await window.tasse.cancelMultiAgent(activeRun); else await window.tasse.cancelAgent(activeRun); }
    catch (e) { setError(e.message || 'Agent konnte nicht abgebrochen werden.'); }
  }, [activeRun, activeRunType]);

  const runTerminal = useCallback(async (proposal) => {
    setBusy(true);
    try {
      const result = await window.tasse.runTerminal(proposal.id);
      if (result?.cancelled) return;
      setTermResults(current => [result, ...current]);
      setNotice(result.exitCode === 0 ? 'Befehl erfolgreich abgeschlossen.' : `Befehl beendet (Exit-Code ${result.exitCode ?? 'unbekannt'}).`);
    } catch (e) { setError(e.message || 'Terminal-Befehl fehlgeschlagen.'); }
    finally { setBusy(false); }
  }, []);

  const discardTerminal = useCallback(async (proposal) => {
    try {
      await window.tasse.discardTerminal(proposal.id);
      setEvents(current => current.filter(event => event.type !== 'terminal_proposal' || event.proposal.id !== proposal.id));
    } catch (e) { setError(e.message || 'Terminal-Vorschlag konnte nicht verworfen werden.'); }
  }, []);

  const togglePreview = useCallback(async () => {
    if (!workspace || !selected || !/\.html?$/i.test(selected.relativePath)) return;
    if (preview) {
      try { await window.tasse.stopPreview(workspace.id); } catch (e) { setError(e.message || 'Vorschau konnte nicht beendet werden.'); }
      setPreview(false); setPreviewUrl('');
      return;
    }
    try {
      const result = await window.tasse.startPreview(workspace.id, selected.relativePath, value);
      setPreviewUrl(result.url); setPreview(true); setNotice('Isolierte Live-Vorschau gestartet. HTML, CSS und lokales JavaScript werden im Sandbox-Frame ausgeführt.');
    } catch (e) { setError(e.message || 'Live-Vorschau konnte nicht gestartet werden.'); }
  }, [preview, selected, value, workspace]);

  useEffect(() => {
    if (!preview || !workspace || !selected || !previewUrl) return undefined;
    const timer = setTimeout(() => {
      window.tasse.updatePreview(workspace.id, selected.relativePath, value).catch(error => setError(error.message || 'Vorschau konnte nicht aktualisiert werden.'));
    }, 350);
    return () => clearTimeout(timer);
  }, [preview, previewUrl, selected, value, workspace]);
  useEffect(() => () => { if (workspace && preview) void window.tasse.stopPreview(workspace.id).catch(() => {}); }, [workspace, preview]);

  const setModel = next => {
    setAgentModel(next);
    localStorage.setItem('tasse.codingModel', next);
  };

  const saveProjectMemory = useCallback(async () => {
    if (!workspace || !memoryDraft.trim()) return;
    try {
      const entry = editingMemoryId
        ? await window.tasse.updateMemory(workspace.id, editingMemoryId, memoryDraft)
        : await window.tasse.addMemory(workspace.id, memoryDraft);
      setProjectMemory(current => editingMemoryId
        ? current.map(item => item.id === entry.id ? entry : item)
        : [entry, ...current]);
      setMemoryDraft('');
      setEditingMemoryId('');
    } catch (e) { setError(e.message || 'Projektgedächtnis konnte nicht gespeichert werden.'); }
  }, [editingMemoryId, memoryDraft, workspace]);
  const saveReviewLearning = useCallback(async (relativePath, issue) => {
    if (!workspace || !issue || typeof issue.recommendation !== 'string') return;
    const rule = `Bei Änderungen an ${relativePath}: ${issue.recommendation.trim()} (Erkenntnis aus Review: ${String(issue.description || '').trim()})`.slice(0, 1500);
    try {
      const entry = await window.tasse.addMemory(workspace.id, rule, {
        kind: 'learning',
        source: 'review',
        file: relativePath,
      });
      setProjectMemory(current => [entry, ...current.filter(item => item.id !== entry.id)]);
      setNotice('Lernregel wurde dauerhaft für dieses Projekt gespeichert und bei künftigen Coding-Agent-Läufen berücksichtigt.');
    } catch (e) {
      setError(e.message || 'Lernregel konnte nicht gespeichert werden.');
    }
  }, [workspace]);
  const editProjectMemory = useCallback(item => {
    setEditingMemoryId(item.id);
    setMemoryDraft(item.text);
  }, []);
  const cancelProjectMemoryEdit = useCallback(() => {
    setEditingMemoryId('');
    setMemoryDraft('');
  }, []);
  const deleteProjectMemory = useCallback(async id => {
    try {
      await window.tasse.deleteMemory(id);
      setProjectMemory(current => current.filter(item => item.id !== id));
      if (editingMemoryId === id) cancelProjectMemoryEdit();
    } catch (e) { setError(e.message || 'Gedächtnisnotiz konnte nicht gelöscht werden.'); }
  }, [cancelProjectMemoryEdit, editingMemoryId]);
  const refreshGit = useCallback(async () => {
    if (!workspace) return;
    setToolBusy(true);
    try { const status = await window.tasse.gitStatus(workspace.id); setGitStatus(status); }
    catch (e) { setError(e.message || 'Git-Status konnte nicht gelesen werden.'); }
    finally { setToolBusy(false); }
  }, [workspace]);
  const showGitDiff = useCallback(async () => {
    if (!workspace) return;
    setToolBusy(true);
    try { const result = await window.tasse.gitDiff(workspace.id); setGitDiff(result.stdout || result.stderr || 'Keine Änderungen.'); }
    catch (e) { setError(e.message || 'Git-Diff konnte nicht gelesen werden.'); }
    finally { setToolBusy(false); }
  }, [workspace]);
  const showGitLog = useCallback(async () => {
    if (!workspace) return;
    setToolBusy(true);
    try { const result = await window.tasse.gitLog(workspace.id); setGitLog(result.stdout || result.stderr || 'Noch keine Commits.'); }
    catch (e) { setError(e.message || 'Git-Verlauf konnte nicht gelesen werden.'); }
    finally { setToolBusy(false); }
  }, [workspace]);
  const createCommit = useCallback(async () => {
    if (!workspace || !commitMessage.trim()) return;
    setToolBusy(true);
    try {
      const result = await window.tasse.gitCommit(workspace.id, commitMessage);
      if (result?.cancelled) return;
      setGitStatus(await window.tasse.gitStatus(workspace.id));
      setGitDiff('');
      setCommitMessage('');
      setNotice(result.stdout || 'Git-Commit erstellt.');
    } catch (e) { setError(e.message || 'Git-Commit fehlgeschlagen.'); }
    finally { setToolBusy(false); }
  }, [commitMessage, workspace]);
  const openProjectOnPc = useCallback(async () => {
    if (!workspace) return;
    try {
      const result = await window.tasse.openProjectFolder(workspace.id);
      if (result?.cancelled) return;
      setNotice('Projektordner im Explorer geöffnet.');
    } catch (e) { setError(e.message || 'Projektordner konnte nicht geöffnet werden.'); }
  }, [workspace]);
  const openSelectedOnPc = useCallback(async () => {
    if (!workspace || !selected) return;
    try {
      const result = await window.tasse.openProjectFile(workspace.id, selected.relativePath);
      if (result?.cancelled) return;
      setNotice('Datei in der Windows-Standardanwendung geöffnet.');
    } catch (e) { setError(e.message || 'Datei konnte nicht geöffnet werden.'); }
  }, [selected, workspace]);
  const launchAllowedApp = useCallback(async appId => {
    const labels = { notepad: 'Editor', calculator: 'Rechner', explorer: 'Explorer' };
    try {
      const result = await window.tasse.launchAllowedApp(appId);
      if (result?.cancelled) return;
      setNotice(`${labels[appId] || appId} wurde gestartet.`);
    } catch (e) { setError(e.message || 'Anwendung konnte nicht gestartet werden.'); }
  }, []);

  return (
    <section className="coding-page">
      <header className="page-topbar coding-topbar">
        <div><div className="eyebrow">DEIN PROGRAMMIER-ASSISTENT</div><h1>Code-Hilfe</h1><p className="topbar-subtitle">Beschreibe einfach, was du bauen oder reparieren möchtest. Tasse AI hilft dir Schritt für Schritt.</p></div>
        <div className="topbar-actions">
          <span className={`connection ${health?.ok ? 'online' : 'offline'}`}>{health?.ok ? '● KI bereit' : '● KI offline'}</span>
          <button className="secondary-button" onClick={() => setSimpleMode(value => !value)}>{simpleMode ? <Braces size={14}/> : <Sparkles size={14}/>} {simpleMode ? 'Expertenansicht' : 'Einfache Ansicht'}</button>
          {(!simpleMode || !workspace) && <button className="primary-button" onClick={openFolder} disabled={busy || Boolean(activeRun)}><FolderPlus size={16}/> {workspace ? 'Projekt wechseln' : 'Projekt auswählen'}</button>}
        </div>
      </header>
      {(error || notice) && <div className={error ? 'inline-error' : 'inline-notice'} role="status">{error || notice}<button onClick={() => { setError(''); setNotice(''); }} aria-label="Meldung schließen"><X size={14}/></button></div>}
      {projectReport && workspace && <section className='project-audit-panel'>
        <div className='project-audit-heading'><div><strong><ScanSearch size={15}/> Projekt-Scan · {projectReport.project}</strong><small>{new Date(projectReport.generatedAt).toLocaleString('de-DE')} · nur lesende lokale Analyse</small></div><button className='quiet-button' onClick={scanProject} disabled={scanBusy}>{scanBusy ? 'Prüfe …' : 'Erneut prüfen'}</button><button className='quiet-button' onClick={() => setProjectReport(null)} aria-label='Projekt-Scan schließen'>Schließen</button></div>
        <div className='project-audit-metrics'><div><strong>{projectReport.fileCount}</strong><small>Dateien</small></div><div><strong>{projectReport.testFileCount}</strong><small>Testdateien</small></div><div><strong>{projectReport.scannedFiles}</strong><small>geprüfte Quelltexte</small></div><div><strong>{projectReport.todoCount}</strong><small>TODO/FIXME/HACK</small></div><div><strong>{(projectReport.totalBytes / 1024 / 1024).toFixed(1)} MB</strong><small>Projektgröße (Dateien)</small></div></div>
        <div className='project-audit-columns'><div><strong>Erkannte Technik</strong><p>{projectReport.frameworks.length ? projectReport.frameworks.join(' · ') : 'Keine bekannten Frameworks erkannt.'}</p><small>{projectReport.languages.map(item => item.extension + ' (' + item.count + ')').join(' · ')}</small></div><div><strong>Paket-Scripts</strong>{projectReport.packages.length ? projectReport.packages.map(item => <p key={item.path}><b>{item.path}</b> · {item.manager}: {item.scripts.join(', ') || 'keine Scripts'}</p>) : <p>Keine package.json gefunden.</p>}</div><div><strong>Qualitäts-Hinweise</strong>{projectReport.recommendations.length ? projectReport.recommendations.map((item, index) => <p key={index}>• {item}</p>) : <p>Keine offensichtlichen Basis-Lücken gefunden.</p>}</div></div>
      </section>}
      {workspace && !simpleMode && <div className="workspace-feature-bar">
        <button className='secondary-button' onClick={scanProject} disabled={scanBusy}><ScanSearch size={13}/>{scanBusy ? 'Scan läuft …' : 'Projekt-Scan'}</button>
        <details className="workspace-tool"><summary><GitBranch size={14}/> Git</summary><div className="workspace-tool-content"><div className="tool-button-row"><button onClick={refreshGit} disabled={toolBusy}>Status</button><button onClick={showGitDiff} disabled={toolBusy}>Diff</button><button onClick={showGitLog} disabled={toolBusy}>Verlauf</button></div>{gitStatus && <pre>{gitStatus.stdout || gitStatus.stderr || 'Git-Status leer.'}</pre>}{gitDiff && <pre>{gitDiff}</pre>}{gitLog && <pre>{gitLog}</pre>}<div className="git-commit-row"><input value={commitMessage} onChange={event => setCommitMessage(event.target.value)} placeholder="Commit-Nachricht" maxLength={120}/><button onClick={createCommit} disabled={toolBusy || !commitMessage.trim()}>Commit erstellen</button></div><small>Commit stagt alle Projektänderungen. Vorherige Bestätigung erforderlich.</small></div></details>
        <details className="workspace-tool"><summary><Database size={14}/> Projektgedächtnis ({projectMemory.length})</summary><div className="workspace-tool-content"><textarea value={memoryDraft} onChange={event => setMemoryDraft(event.target.value)} placeholder="Projektregel, Architekturhinweis oder wichtige Entscheidung …" rows={2}/><div className="project-memory-editor-actions"><button onClick={saveProjectMemory} disabled={!memoryDraft.trim()}>{editingMemoryId ? 'Änderung speichern' : 'Notiz speichern'}</button>{editingMemoryId && <button className="quiet-button" onClick={cancelProjectMemoryEdit}>Abbrechen</button>}</div>{projectMemory.map(item => <article className="project-memory-item" key={item.id}><span>{item.kind === 'learning' && <b className="memory-kind">Lernregel · </b>}{item.text}</span><div className="project-memory-actions"><button onClick={() => editProjectMemory(item)} title="Notiz bearbeiten" aria-label="Notiz bearbeiten">✎</button><button onClick={() => deleteProjectMemory(item.id)} title="Notiz löschen" aria-label="Notiz löschen"><Trash2 size={12}/></button></div></article>)}</div></details>
        <details className="workspace-tool"><summary><Monitor size={14}/> PC-Agent</summary><div className="workspace-tool-content"><p>Nur fest erlaubte Aktionen. Jede Aktion wird vor dem Start bestätigt.</p><div className="tool-button-row"><button onClick={openProjectOnPc}><FolderOpen size={12}/> Projekt öffnen</button><button onClick={openSelectedOnPc} disabled={!selected}><ExternalLink size={12}/> Datei öffnen</button></div><div className="tool-button-row"><button onClick={() => launchAllowedApp('notepad')}>Editor</button><button onClick={() => launchAllowedApp('calculator')}>Rechner</button></div></div></details>
      </div>}
      {workspace && <section className="java-build-card" aria-labelledby="java-build-title">
        <div className="java-build-heading">
          <div className="java-build-icon"><Package size={18}/></div>
          <div><span className="beginner-step">JAVA · BUILD & EXPORT</span><h2 id="java-build-title">Java-Projekt als JAR erstellen</h2></div>
        </div>
        <p>Erkennt einfache JDK-Projekte sowie Maven- und Gradle-Builds. Die fertige Datei wird als <code>dist/TasseAI.jar</code> gespeichert.</p>
        {!flatFiles.some(file => /\.java$/i.test(file.relativePath)) && <small className="java-build-note">Noch keine Java-Datei im Projekt. Erstelle eine <code>.java</code>-Datei oder übernimm zuerst die Vorlage „Java-App (JAR)“.</small>}
        <div className="java-build-controls">
          <label htmlFor="java-main-class">Hauptklasse (optional)</label>
          <input id="java-main-class" value={jarMainClass} onChange={event => {
            setJarMainClass(event.target.value);
            try { localStorage.setItem('tasse.javaMainClass', event.target.value.slice(0, 200)); } catch {}
          }} placeholder="Automatisch erkennen, z. B. de.tasseai.Main" maxLength={200} disabled={jarBusy}/>
          <button className="primary-button" onClick={buildJar} disabled={!flatFiles.some(file => /\.java$/i.test(file.relativePath)) || jarBusy || busy || Boolean(activeRun)}>
            <Package size={14}/>{jarBusy ? 'JAR wird erstellt …' : 'JAR erstellen'}
          </button>
        </div>
        <small className="java-build-note">Benötigt ein installiertes JDK (javac + jar). Maven- und Gradle-Builds führen nach deiner Bestätigung Projekt-Build-Skripte aus. Abhängigkeiten werden nicht automatisch in ein einzelnes „Fat JAR“ eingebettet.</small>
        {jarResult && <div className="java-build-result" role="status">
          <strong><Package size={13}/> {jarResult.runnable ? 'Startbares JAR erstellt' : 'Bibliotheks-JAR erstellt'}</strong>
          <span>{jarResult.outputPath} · {jarResult.sourceCount} Java-Dateien · {jarResult.buildTool}</span>
          {jarResult.mainClass && <code>{jarResult.mainClass}</code>}
        </div>}
      </section>}
      {simpleMode && <section className="beginner-coding">
        <div className="beginner-coding-intro">
          <span className="beginner-step">SCHRITT 1 · DEIN VORHABEN</span>
          <h2>Was soll Tasse AI für dich machen?</h2>
          <p>Du musst keine Programmiersprache kennen und keine Dateien selbst suchen. Beschreibe dein Ziel einfach in deinen eigenen Worten.</p>
        </div>
        <div className={`beginner-project-status ${workspace ? 'has-project' : ''}`}>
          <div className="beginner-project-icon"><FolderOpen size={19}/></div>
          <div><strong>{workspace ? workspace.displayName : 'Zuerst dein Projekt auswählen'}</strong><small>{workspace ? 'Projekt ist geöffnet. Tasse AI kann die Dateien lesen und Änderungen vorschlagen.' : 'Wähle den Ordner deiner Website, deines Spiels oder deiner App. Du hast noch keinen? Im Auswahlfenster kannst du einen neuen Ordner anlegen, zum Beispiel „MeineWebsite“.'}</small></div>
          <button className={workspace ? 'secondary-button' : 'primary-button'} onClick={openFolder} disabled={busy || Boolean(activeRun)}><FolderPlus size={14}/>{workspace ? 'Wechseln' : 'Ordner auswählen'}</button>
          {workspace && <button className='secondary-button' onClick={scanProject} disabled={scanBusy}><ScanSearch size={14}/>{scanBusy ? 'Prüfe …' : 'Projekt prüfen'}</button>}
        </div>
        <div className="beginner-task-label">Oder wähle eine Beispiel-Aufgabe:</div>
        <div className="beginner-task-grid">
          {BEGINNER_TASKS.map((item, index) => <button key={item.title} className={agentTask === item.prompt ? 'selected' : ''} onClick={() => setAgentTask(item.prompt)} disabled={Boolean(activeRun)}>
            <span className="beginner-task-number">0{index + 1}</span><strong>{item.title}</strong><small>Zum Auswählen anklicken</small>
          </button>)}
        </div>
        <div className="beginner-template-section">
          <h3>Mit einer Vorlage starten</h3>
          <p>Wähle ein Grundprojekt. Tasse AI legt die Dateien zuerst als Vorschläge an – du entscheidest über jede einzelne Datei.</p>
          <div className="beginner-template-grid">
            {PROJECT_TEMPLATES.map(template => <button key={template.id} onClick={() => createTemplate(template)} disabled={!workspace || busy || Boolean(activeRun)}>
              <strong>{template.title}</strong><small>{template.description}</small>
            </button>)}
          </div>
        </div>
        <div className="beginner-safety-note"><ShieldCheck size={15}/><span><strong>Sicher arbeiten:</strong> Tasse AI schreibt nie ungefragt Dateien. Vorhandene Dateien werden vor einer Übernahme gesichert. Änderungen lassen sich danach rückgängig machen.</span></div>
        <label className="beginner-prompt-label" htmlFor="beginner-coding-task">Beschreibe deine eigene Idee</label>
        <textarea id="beginner-coding-task" className="beginner-prompt" value={agentTask} onChange={event => setAgentTask(event.target.value)} placeholder="Zum Beispiel: Mach die Startseite schöner, füge einen Button hinzu oder finde heraus, warum mein Spiel nicht startet …" rows={4} disabled={!workspace || Boolean(activeRun)}/>
        <small className="agent-batch-hint">Ein Auftrag kann mehrere zusammenhängende Dateien umfassen. Tasse AI bereitet bis zu vier Vorschläge vor und prüft jeden einzeln.</small>
        <div className="debug-context">
          <label htmlFor="coding-debug-output">Fehlermeldung oder Konsolenausgabe (optional)</label>
          <textarea id="coding-debug-output" value={debugDetails} onChange={event => setDebugDetails(event.target.value)} placeholder="Kopiere hier den roten Fehler, Stacktrace oder die Ausgabe aus dem Terminal hinein …" rows={3} disabled={!workspace || Boolean(activeRun)}/>
          <small>Tasse AI gleicht die Meldung mit den betroffenen Dateien und vorhandenen Tests ab. Aufgabe und Fehlermeldung werden automatisch lokal als Entwurf gespeichert.</small>
        </div>
        {!workspace && <p className="beginner-hint">Du kannst deine Aufgabe schon vorbereiten. Zum Starten muss aber ein Projektordner ausgewählt sein.</p>}
        <div className="beginner-start-row">
          <span><ShieldCheck size={14}/> Tasse AI erklärt die Änderungen. Nichts wird ohne deine Bestätigung übernommen.</span>
          <button className="run-agent beginner-run-button" disabled={!workspace || !agentTask.trim() || Boolean(activeRun) || busy || !health?.ok || !agentModelAvailable} onClick={runAgent}>
            <Sparkles size={15}/>{activeRun ? 'Tasse AI arbeitet …' : !health?.ok ? 'KI nicht verbunden' : 'Für mich erledigen'}
          </button>
        </div>
        {activeRun && <div className="beginner-live"><Generating label={beginnerEventTitle(events.at(-1))}/></div>}
        {events.length > 0 && <div className="beginner-progress-list">
          <h3>Das macht Tasse AI gerade</h3>
          {events.slice(-6).map((event, index) => <div className={`beginner-progress-item ${event.type}`} key={`${event.runId || 'run'}-${events.length - 6 + index}`}>
            <span className="beginner-progress-dot"/>
            <span>{beginnerEventTitle(event)}</span>
          </div>)}
        </div>}
        {proposals.length > 0 && <div className="beginner-proposals">
          <div className="beginner-result-heading"><div><span className="beginner-step">SCHRITT 2 · DEINE ENTSCHEIDUNG</span><h3>{proposals.length === 1 ? 'Eine Änderung ist bereit' : proposals.length + ' Änderungen sind bereit'}</h3><p>Tasse AI hat Vorschläge vorbereitet. Deine bisherigen Dateien bleiben unverändert, bis du etwas übernimmst.</p></div><button className='approve-button' onClick={applyAllProposals} disabled={busy || dirty}><CheckCheck size={13}/> Alle {proposals.length} übernehmen</button></div>
          {proposals.map(proposal => <article className="beginner-proposal" key={proposal.id}>
            <div className="beginner-proposal-info"><FileCode2 size={16}/><div><strong>{proposal.isNewFile ? 'Neue Datei erstellen' : 'Datei verbessern'}</strong><small>{proposal.relativePath}</small></div></div>
            <details><summary>Was wurde geändert?</summary><div className="diff-list">{proposal.diff.filter(line => line.kind !== 'equal').slice(0, 40).map((line, index) => <div key={index} className={`diff-row ${line.kind}`}><span>{line.kind === 'insert' ? '+' : '−'}</span><code>{line.line || ' '}</code></div>)}</div></details>
            <div className="beginner-proposal-actions"><button className="quiet-button" onClick={() => discard(proposal)} disabled={busy}>Nicht übernehmen</button><button className="approve-button" onClick={() => apply(proposal)} disabled={busy}><Check size={13}/> Änderung übernehmen</button></div>
          </article>)}
        </div>}
        {undo.length > 0 && <div className="beginner-undo"><h3>Zuletzt geändert</h3>{undo.slice(0, 3).map(item => <div key={item.undoId}><span>{item.relativePath}</span><button onClick={() => undoChange(item)} disabled={busy}><RotateCcw size={12}/> Rückgängig</button></div>)}</div>}
        {projectHistory.length > 0 && <div className="beginner-project-history">
          <h3>Projekt-Verlauf</h3>
          {projectHistory.slice(0, 8).map(item => <div className="project-history-entry" key={item.id}>
            <div><strong>{item.type}</strong><small>{item.detail}</small></div>
            {item.task && <button onClick={() => setAgentTask(item.task)} disabled={Boolean(activeRun)}>Aufgabe erneut verwenden</button>}
            <time>{new Date(item.createdAt).toLocaleDateString('de-DE')}</time>
          </div>)}
        </div>}
        {events.filter(event => event.type === 'terminal_proposal').map((event, index) => <div className="beginner-test-note" key={event.proposal.id}>
          <ShieldCheck size={15}/>
          <span><strong>Tasse AI schlägt einen Test vor.</strong><br/>Der Test kann Programmcode aus deinem Projekt starten. Starte ihn nur, wenn du dem Projektordner vertraust.</span>
          <button className="secondary-button" onClick={() => runTerminal(event.proposal)} disabled={busy}>Test ausführen</button>
          <button className="quiet-button" onClick={() => discardTerminal(event.proposal)} disabled={busy}>Später</button>
        </div>)}
      </section>}
      {!simpleMode && <div className="coding-grid">
        <aside className="file-sidebar">
          <div className="panel-heading"><span>EXPLORER <b>{flatFiles.length}</b></span>{workspace && <button className="mini-icon" onClick={() => refresh(workspace.id)} title="Aktualisieren"><RefreshCw size={14}/></button>}</div>
          {workspace ? <>
            <div className="workspace-name"><FolderOpen size={14}/><span>{workspace.displayName}</span></div>
            <div className="explorer-actions">
              <button className="tool-button" onClick={() => setNewFileOpen(open => !open)}><FilePlus2 size={13}/>{newFileOpen ? 'Schließen' : 'Neue Datei'}</button>
              <button className="tool-button" onClick={() => { setProjectSearchResults(null); projectSearchInputRef.current?.focus(); }}><Search size={13}/>Projekt suchen</button>
            </div>
            {newFileOpen && <div className="new-file-panel">
              <label htmlFor="new-project-file-path">Dateipfad im Projekt</label>
              <input id="new-project-file-path" value={newFilePath} onChange={event => setNewFilePath(event.target.value)} placeholder="src/MeineFunktion.js" maxLength={1024}/>
              <div className="new-file-panel-actions">
                <button className="quiet-button" onClick={() => setNewFileContent(starterContentForPath(newFilePath))} disabled={!newFilePath.trim()}>Beispielcode einsetzen</button>
              </div>
              <textarea value={newFileContent} onChange={event => setNewFileContent(event.target.value)} rows={5} placeholder="Inhalt der neuen Datei …"/>
              <button className="approve-button" onClick={createNewFileProposal} disabled={!newFilePath.trim() || busy}><FilePlus2 size={13}/>Dateivorschlag erstellen</button>
              <small>Wird zuerst als Vorschlag angelegt. Erst nach deiner Freigabe wird die Datei geschrieben.</small>
            </div>}
            <label className="tree-search"><Search size={14}/><input ref={fileFilterInputRef} value={treeQuery} onChange={event => setTreeQuery(event.target.value)} placeholder="Dateiname filtern…"/></label>
            <div className="project-search-box">
              <div className="project-search-row">
                <input ref={projectSearchInputRef} value={projectSearchQuery} onChange={event => setProjectSearchQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void runProjectSearch(); } }} placeholder="Code im ganzen Projekt suchen…" maxLength={240}/>
                <button className="tool-button" onClick={runProjectSearch} disabled={projectSearchBusy || !projectSearchQuery.trim()} title="Projektweit suchen">{projectSearchBusy ? '…' : <Search size={13}/>}</button>
              </div>
              {projectSearchResults && <div className="project-search-results">
                <div className="project-search-summary">
                  <strong>{projectSearchResults.matches.length} Treffer</strong>
                  <small>{projectSearchResults.method === 'hybrid-semantic' ? 'Semantische KI-Suche' : 'Textsuche'} · {projectSearchResults.scannedFiles} Dateien</small>
                  <button className="mini-icon" onClick={() => setProjectSearchResults(null)} aria-label="Suchergebnisse schließen"><X size={12}/></button>
                </div>
                {projectSearchResults.matches.map((match, index) => <button className="project-search-result" key={match.relativePath + ':' + match.lineStart + ':' + index} onClick={() => openFile(match.relativePath, match.lineStart)}>
                  <strong>{match.relativePath}</strong>
                  <small>Zeilen {match.lineStart}–{match.lineEnd}</small>
                  <code>{match.text}</code>
                </button>)}
                {projectSearchResults.truncated && <small className="project-search-truncated">Weitere Treffer sind vorhanden; die Anzeige wurde begrenzt.</small>}
                {!projectSearchResults.matches.length && <small className="project-search-truncated">Keine passenden Stellen gefunden.</small>}
              </div>}
              <small className="project-search-hint">Strg+P filtert Dateien · Strg+Umschalt+F sucht im gesamten Projekt.</small>
            </div>
            <div className="file-tree">{visibleTree.map(node => <TreeItem key={node.relativePath} node={node} selected={selected?.relativePath} onOpen={openFile}/>)}</div>
          </> : <div className="empty-sidebar"><Folder size={28}/><p>Öffne einen Projektordner, um Dateien zu durchsuchen und mit Tasse AI daran zu arbeiten.</p><button className="secondary-button" onClick={openFolder}>Ordner auswählen</button></div>}
        </aside>
        <div className="coding-main">
          <section className="editor-card">
            <div className="editor-toolbar">
              <div className="file-title"><FileCode2 size={14}/><span>{selected?.relativePath || 'Keine Datei geöffnet'}</span>{dirty && <i className="dirty-dot" title="Ungespeicherte Änderungen"/>}</div>
              <div className="editor-actions">
                {selected && <span className="editor-language">{languageFor(selected).toUpperCase()}</span>}
                {selected && lspLanguageForPath(selected.relativePath) !== 'plaintext' && <button className="tool-button" onClick={lspBridgeRef.current?.serverId ? stopLanguageServer : startLanguageServer} disabled={lspBusy}>
                  <Braces size={12}/>{lspBusy ? 'LSP startet …' : lspBridgeRef.current?.serverId ? 'LSP stoppen' : 'LSP starten'}
                </button>}
                {selected && lspLanguageForPath(selected.relativePath) !== 'plaintext' && <span className="editor-language" title="Language-Server-Status">{lspStatus}</span>}
                {selected && /\.html?$/i.test(selected.relativePath) && <button className="tool-button" onClick={togglePreview}>{preview ? 'Editor' : 'Live-Vorschau'}</button>}
                <button className="tool-button" onClick={() => projectSearchInputRef.current?.focus()} title="Projektweite Suche · Strg+Umschalt+F"><Search size={12}/> Projekt-Suche</button>
                {selected && <details className="editor-ai-actions-menu">
                  <summary title="Markierten Code mit dem Coding-Agenten bearbeiten"><Sparkles size={12}/> Code-Aktionen</summary>
                  <div className="editor-ai-actions-content">
                    <small>{hasEditorSelection ? 'Markierter Code wird als Kontext eingefügt.' : 'Markiere zuerst einen Codeabschnitt im Editor.'}</small>
                    {CODING_SELECTION_ACTIONS.map(action => <button
                      type="button"
                      key={action.id}
                      onClick={() => prepareSelectionAction(action.id)}
                      disabled={!hasEditorSelection || Boolean(activeRun) || busy}
                    >{action.label}</button>)}
                  </div>
                </details>}
                <button className="tool-button primary-small" disabled={!dirty || busy} onClick={saveDraft}><Save size={13}/> Vorschlag speichern · Strg+S</button>
              </div>
            </div>
            {selected ? <div className="monaco-wrap"><Editor height="100%" language={languageFor(selected)} value={value} onChange={next => {
              const updated = next ?? '';
              setValue(updated);
              const bridge = lspBridgeRef.current;
              if (bridge?.document?.relativePath === selected.relativePath) {
                void bridge.changeDocument(updated).catch(error => setError(error.message || 'LSP-Änderung konnte nicht synchronisiert werden.'));
              }
            }} onMount={handleEditorMount} theme="vs-dark" options={{
              fontSize: 13, minimap: { enabled: false }, automaticLayout: true, scrollBeyondLastLine: false,
              wordWrap: 'on', tabSize: 2, padding: { top: 16, bottom: 12 }, fontFamily: 'Cascadia Code, Consolas, monospace',
              fontLigatures: true, smoothScrolling: true, cursorSmoothCaretAnimation: 'on', renderLineHighlight: 'gutter',
              bracketPairColorization: { enabled: true }, guides: { bracketPairs: true }, stickyScroll: { enabled: true },
              suggest: { preview: true }, quickSuggestions: true, formatOnPaste: false, formatOnType: false,
            }}/></div> : <div className="editor-empty"><div className="editor-empty-icon"><Braces size={34}/></div><h3>Dein Coding Studio</h3><p>Öffne ein Projekt, wähle eine Datei oder beschreibe Tasse AI eine Aufgabe.</p><button className="secondary-button" onClick={openFolder}>Projekt auswählen</button></div>}
            {preview && selected && previewUrl && <iframe className="html-preview" title="Isolierte HTML/CSS/JavaScript-Vorschau" sandbox="allow-scripts" referrerPolicy="no-referrer" src={previewUrl}/>}
          </section>
          <div className="coding-lower">
            <section className="subpanel proposals-panel">
              <div className="panel-heading"><span>ÄNDERUNGSVORSCHLÄGE <b>{proposals.length}</b></span>{proposals.length > 1 && <button className='approve-button' onClick={applyAllProposals} disabled={busy || dirty}><CheckCheck size={12}/> Alle übernehmen</button>}</div>
              {proposals.length === 0 ? <div className="subpanel-empty"><ShieldCheck size={23}/><p>Hier prüfst du jede Dateiänderung, bevor sie übernommen wird.</p></div> : <div className="proposal-list">{proposals.map(proposal => (
                <article className="proposal" key={proposal.id}>
                  <div className="proposal-head"><div><strong>{proposal.relativePath}</strong><small>{proposal.isNewFile ? 'Neue Datei' : 'Dateiänderung'} · {new Date(proposal.createdAt).toLocaleTimeString()}</small></div><div className="proposal-actions"><button onClick={() => discard(proposal)} className="quiet-button" disabled={busy}>Verwerfen</button><button onClick={() => apply(proposal)} className="approve-button" disabled={busy}><Check size={13}/> Übernehmen</button></div></div>
                  <div className="diff-list">{proposal.diff.slice(0, 160).map((line, index) => <div key={`${index}-${line.kind}`} className={`diff-row ${line.kind}`}><span>{line.kind === 'insert' ? '+' : line.kind === 'delete' ? '−' : ' '}</span><code>{line.line || ' '}</code></div>)}{proposal.diff.length > 160 && <div className="diff-overflow">… Diff gekürzt</div>}</div>
                  <div className="proposal-foot"><ShieldCheck size={12}/> Wird erst nach deiner Bestätigung geschrieben. Vorhandene Datei wird gesichert.</div>
                </article>
              ))}</div>}
              {undo.length > 0 && <div className="undo-list"><div className="panel-heading"><span>LETZTE ÄNDERUNGEN</span></div>{undo.map(item => <div key={item.undoId}><span>{item.relativePath}</span><button onClick={() => undoChange(item)} disabled={busy}><RotateCcw size={12}/> Rückgängig</button></div>)}</div>}
            </section>
            <section className="subpanel agent-panel">
              <div className="panel-heading agent-panel-heading"><span><Sparkles size={14}/> TASSE CODING AGENT</span><button className="agent-info-toggle" onClick={() => setShowAgentDetails(value => !value)}>{showAgentDetails ? 'Details ausblenden' : 'Details'}</button>{activeRun && <button className="stop-agent" onClick={cancelAgent}>Abbrechen</button>}</div>
              {showAgentDetails && <div className="agent-model-row"><label htmlFor="agent-model">Coding-Modell</label><select id="agent-model" value={agentModel} onChange={event => setModel(event.target.value)}>
                <option value="auto">Automatisch · {resolvedAgentModel}</option>
                {agentModel !== 'auto' && !installed.includes(agentModel) && <option value={agentModel} disabled>{agentModel} · nicht installiert</option>}
                <option value="qwen3:4b">Qwen3 4B · Reasoning + Coding</option>
                {[...new Set(installed)].filter(name => !['qwen3:4b'].includes(name)).sort((a, b) => {
                  const score = name => /coder|starcoder/i.test(name) ? 0 : 1;
                  return score(a) - score(b) || a.localeCompare(b);
                }).map(name => <option key={name} value={name}>{name} · lokal installiert</option>)}
              </select></div>}
              <label className="multi-agent-toggle"><input type="checkbox" checked={multiAgentMode} onChange={event => setMultiAgentMode(event.target.checked)} disabled={Boolean(activeRun)}/> <Users size={13}/> Multi-Agent (Planner → Implementer → Reviewer)</label>
              <div className="agent-model-row"><label htmlFor="agent-steps">Maximale Arbeitsschritte</label><select id="agent-steps" value={agentSteps} onChange={event => { setAgentSteps(event.target.value); localStorage.setItem('tasse.codingSteps', event.target.value); }} disabled={Boolean(activeRun)}>
                <option value="248">248 · normale große Aufgaben</option>
                <option value="500">500 · sehr große Projekte</option>
                <option value="750">750 · lange Aufgaben</option>
                <option value="1000">1.000 · Maximum</option>
              </select></div>
              <div className="agent-model-row"><label htmlFor="agent-duration">Maximale Laufzeit</label><select id="agent-duration" value={agentDuration} onChange={event => { setAgentDuration(event.target.value); localStorage.setItem('tasse.codingDuration', event.target.value); }} disabled={Boolean(activeRun)}>
                <option value="900000">15 Minuten</option>
                <option value="1800000">30 Minuten</option>
                <option value="3600000">1 Stunde</option>
                <option value="7200000">2 Stunden · Maximum</option>
              </select></div>
              <label className="multi-agent-toggle auto-check-toggle"><input type="checkbox" checked={autoRunChecks} onChange={event => { setAutoRunChecks(event.target.checked); localStorage.setItem('tasse.autoRunChecks', String(event.target.checked)); }} disabled={Boolean(activeRun)}/> <ShieldCheck size={13}/> Tests und Builds automatisch ausführen</label>
              <small className="agent-batch-hint auto-check-hint">Nur die festen Befehle <code>npm test</code> und <code>npm run build</code> werden automatisch gestartet. Sie führen Projekt-Scripts mit deinen normalen Windows-Rechten aus und sind keine Sandbox. Alle anderen PC-/Terminal-Aktionen benötigen weiterhin deine Freigabe. Standardmäßig aus.</small>
              <small className="agent-batch-hint auto-check-hint">Wichtig: Dateiänderungen bleiben erst Vorschläge. Auto-Tests prüfen den aktuellen Projektordner, nicht unfreigegebene Vorschläge. Nach „Änderung übernehmen“ müssen Tests/Build erneut laufen.</small>
              <textarea ref={agentTaskInputRef} value={agentTask} onChange={event => setAgentTask(event.target.value)} placeholder="Was soll Tasse AI in deinem Projekt erledigen? Zum Beispiel: Analysiere den Fehler, finde alle betroffenen Stellen, repariere ihn und schlage passende Tests vor …" rows={4} disabled={!workspace || Boolean(activeRun)}/>
              <small className="agent-batch-hint">Größere Aufgaben dürfen mehrere Dateien enthalten. Jede Änderung bleibt ein eigener Vorschlag mit separater Prüfung.</small>
              <div className="agent-compose-footer"><span><ShieldCheck size={12}/> Änderungen werden erst nach deiner Freigabe übernommen.</span><button className="run-agent" disabled={!workspace || !agentTask.trim() || Boolean(activeRun) || busy || !health?.ok || !agentModelAvailable} onClick={runAgent}><Sparkles size={14}/>{activeRun ? 'Agent arbeitet …' : !agentModelAvailable ? 'Coding-Modell fehlt' : 'Aufgabe starten'}</button></div>
              {agentTokenUsage && <div className="agent-token-summary" aria-live="polite">
                <div className="agent-token-heading"><strong>Gemessene Modellnutzung</strong><small>Ollama · {agentTokenUsage.rounds.toLocaleString('de-DE')} abgeschlossene Aufrufe</small></div>
                <div className="agent-token-grid">
                  <div><small>Prompt-Tokens</small><strong>{agentTokenUsage.promptTokens.toLocaleString('de-DE')}</strong></div>
                  <div><small>Ausgabe-Tokens</small><strong>{agentTokenUsage.outputTokens.toLocaleString('de-DE')}</strong></div>
                  <div><small>Ausgabetempo</small><strong>{agentTokenUsage.outputTokensPerSecond == null ? '–' : agentTokenUsage.outputTokensPerSecond.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Token/s'}</strong></div>
                  <div><small>Modell-Ladezeit</small><strong>{formatDurationNs(agentTokenUsage.loadDurationNs)}</strong></div>
                </div>
                <small className="agent-token-note">Echte Ollama-Zähler, über Plan, Implementierung und Reviews summiert. Prompt-Tokens zählen erneut gesendeten Kontext bei jedem Aufruf mit.</small>
              </div>}
              {activeRun && <div className="agent-live-activity"><Generating label={agentActivityLabel(events.at(-1))} /></div>}
              {events.length > 0 && <div className="agent-timeline" aria-label="Tatsächlicher Agent-Fortschritt">
                {buildAgentTimeline(events, termResults, Boolean(activeRun)).map(stage => <div className={`agent-timeline-stage ${stage.status}`} key={stage.id}>
                  <span className="agent-timeline-mark"/><strong>{stage.label}</strong><small>{stage.detail}</small>
                </div>)}
              </div>}
              <div className="agent-events">{events.length === 0 ? <div className="subpanel-empty">Der Agent plant, sucht im Projekt, liest Dateien und erstellt überprüfbare Änderungsvorschläge.</div> : events.map((event, index) => (
                <div className={`agent-event ${event.type}`} key={`${event.runId}-${index}`}>
                  <span className="event-mark"/>
                  {event.type === 'plan' ? <div><strong>Arbeitsplan erstellt</strong><p>{event.steps.map((step, i) => `${i + 1}. ${step}`).join('\n')}</p></div>
                    : event.type === 'step' ? <div><strong>{event.label}</strong><small>{event.status}</small></div>
                    : event.type === 'search' ? <div><strong>Projekt durchsucht</strong><small>„{event.query}“ · {event.matches} Treffer in {event.scannedFiles} Dateien</small></div>
                    : event.type === 'file_read' ? <div><strong>Datei gelesen</strong><small>{event.relativePath} · {event.bytes.toLocaleString()} Bytes{event.startLine ? ` · Zeilen ${event.startLine}–${event.endLine}/${event.totalLines}` : ''}{event.complete ? ' · vollständig' : ' · Ausschnitt'}</small></div>
                    : event.type === 'token_usage' ? <div><strong>{event.phase || 'Modellaufruf'} · echte Ollama-Messung</strong><small>Prompt: {Number(event.usage?.promptTokens || 0).toLocaleString('de-DE')} · Ausgabe: {Number(event.usage?.outputTokens || 0).toLocaleString('de-DE')} · Tempo: {event.usage?.outputTokensPerSecond == null ? '–' : Number(event.usage.outputTokensPerSecond).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Token/s'}</small></div>
                    : event.type === 'proposal' ? <div><strong>Änderung vorgeschlagen</strong><small>{event.proposal.relativePath}{event.review?.status ? ` · Review: ${event.review.status}` : ''}</small></div>
                    : event.type === 'self_review' ? <div><strong>Unabhängiger Code-Review · {({ pass: 'bestanden', revise: 'Korrektur nötig', uncertain: 'unsicher', unavailable: 'nicht verfügbar', needs_manual_review: 'manuelle Prüfung nötig' })[event.status] || event.status}</strong><p>{event.relativePath}: {event.summary}</p>{event.issues?.map((issue, issueIndex) => <div className="review-learning-row" key={issueIndex}><small>[{issue.severity}] {issue.description} – {issue.recommendation}</small><button className="quiet-button" onClick={() => saveReviewLearning(event.relativePath, issue)} disabled={!workspace || busy}>Als Lernregel merken</button></div>)}</div>
                    : event.type === 'terminal_started' ? <div><strong>Automatischer Test-/Build-Lauf</strong><code>{event.command}</code><small>{event.cwdRelativePath} · feste Befehlsfreigabe · 5-Minuten-Zeitlimit</small></div>
                    : event.type === 'terminal_result' ? <div><strong>{event.command} · {event.exitCode === 0 ? 'bestanden' : 'Fehler'}</strong><small>Exit-Code: {event.exitCode ?? 'unbekannt'}{event.timedOut ? ' · Zeitlimit erreicht' : ''}</small><pre className="auto-terminal-output">{(String(event.stdout || '') + '\n' + String(event.stderr || '')).slice(-6000)}</pre></div>
                    : event.type === 'terminal_proposal' ? <div><strong>Terminal-Vorschlag</strong><code>{event.proposal.command}</code><div className="terminal-actions"><button onClick={() => runTerminal(event.proposal)} disabled={busy}><Play size={12}/> Einzeln bestätigen</button><button onClick={() => discardTerminal(event.proposal)} disabled={busy}>Verwerfen</button></div></div>
                    : event.type === 'multiagent_progress' ? <div><strong>{event.role}: {event.status === 'started' ? 'arbeitet' : 'fertig'}</strong><p>{event.message}</p></div>
                    : event.type === 'multiagent_review' ? <div><strong>Reviewer-Bericht</strong><p>{event.review.summary}</p>{event.review.risks?.map((risk, riskIndex) => <small key={riskIndex}>Risiko: {risk}</small>)}{event.review.followUps?.map((item, followIndex) => <small key={`f-${followIndex}`}>Prüfen: {item}</small>)}</div>
                    : event.type === 'completion_review' ? <div><strong>Unabhängige Abschlussprüfung{event.attempt ? ' · Versuch ' + event.attempt + '/3' : ''}</strong><p>{event.summary || event.message}</p>{event.missingRequirements?.map((item, index) => <small key={index}>Noch offen: {item}</small>)}{event.nextActions?.map((item, index) => <small key={'next-' + index}>Nächster Schritt: {item}</small>)}</div>
                     : event.type === 'needs_attention' ? <div><strong>Noch nicht abgeschlossen</strong><p>{event.summary}</p>{event.missingRequirements?.map((item, index) => <small key={index}>Offen: {item}</small>)}</div>
                     : event.type === 'needs_approval' ? <div><strong>Wartet auf deine Freigabe</strong><p>{event.summary}</p></div>
                     : event.type === 'complete' ? <div><strong>Abgeschlossen</strong><p>{event.summary}</p></div>
                    : event.type === 'error' ? <div><strong>Fehler</strong><p>{event.message}</p></div>
                    : <div><strong>Abgebrochen</strong></div>}
                </div>
              ))}</div>
              {termResults.map((result, index) => <div className="terminal-result" key={`${result.proposalId}-${index}`}><strong>{result.command} · Exit {result.exitCode ?? 'unbekannt'}</strong><pre>{(result.stdout + '\n' + result.stderr).slice(0, 5000)}</pre>{result.exitCode !== 0 && <button className="secondary-button terminal-fix-button" disabled={Boolean(activeRun) || busy || !agentModelAvailable} onClick={() => runAgent(`Der bestätigte Testbefehl \`${result.command}\` ist mit Exit-Code ${result.exitCode ?? 'unbekannt'} fehlgeschlagen. Analysiere ausschließlich die folgende Ausgabe, untersuche die betroffenen Projektdateien und erstelle konkrete, überprüfbare Änderungsvorschläge. Führe keine weiteren Befehle automatisch aus.

STDOUT:
${result.stdout.slice(0, 8000)}

STDERR:
${result.stderr.slice(0, 8000)}`)}><Sparkles size={13}/> Mit Agent analysieren und beheben</button>}</div>)}
            </section>
          </div>
        </div>
      </div>}
    </section>
  );
}

function TreeItem({ node, selected, onOpen }) {
  const [expanded, setExpanded] = useState(node.relativePath.split('/').length < 2);
  if (node.kind === 'directory') {
    return <div><button className="tree-folder" onClick={() => setExpanded(current => !current)} aria-expanded={expanded}>{expanded ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}<Folder size={14}/><span>{node.name}</span></button>{expanded && <div className="tree-children">{(node.children || []).map(child => <TreeItem key={child.relativePath} node={child} selected={selected} onOpen={onOpen}/>)}</div>}</div>;
  }
  return <button className={`tree-file ${selected === node.relativePath ? 'selected' : ''}`} onClick={() => onOpen(node.relativePath)} title={node.relativePath}><FileCode2 size={13}/><span>{node.name}</span></button>;
}
