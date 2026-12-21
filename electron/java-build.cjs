'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const IGNORED_DIRECTORIES = new Set([
  '.git', '.gradle', '.idea', '.vscode', 'node_modules', 'target',
  'build', 'dist', 'out', 'test', 'tests',
]);
const MAX_JAVA_FILES = 250;
const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_SOURCE_BYTES = 30 * 1024 * 1024;
const MAX_CAPTURE_BYTES = 30000;

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (
    relative !== '..'
    && !relative.startsWith('..' + path.sep)
    && !path.isAbsolute(relative)
  );
}

function validateMainClass(value) {
  const candidate = typeof value === 'string' ? value.trim() : '';
  if (!candidate) return '';
  if (candidate.length > 200 || !/^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*$/.test(candidate)) {
    throw new Error('Die Hauptklasse muss ein gültiger Java-Klassenname sein, zum Beispiel de.tasseai.Main.');
  }
  return candidate;
}

async function collectJavaSources(projectRoot) {
  const root = await fs.realpath(projectRoot);
  const files = [];
  let totalBytes = 0;

  async function walk(directory, relativeDirectory, depth) {
    if (depth > 16) return;
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    for (const entry of entries) {
      if (files.length >= MAX_JAVA_FILES) throw new Error('Das Projekt enthält mehr als ' + MAX_JAVA_FILES + ' Java-Quelldateien. Verwende dafür Maven oder Gradle.');
      const lowerName = entry.name.toLowerCase();
      if (entry.isDirectory() && IGNORED_DIRECTORIES.has(lowerName)) continue;
      const relativePath = relativeDirectory ? path.join(relativeDirectory, entry.name) : entry.name;
      const absolutePath = path.join(directory, entry.name);
      const metadata = await fs.lstat(absolutePath);
      if (metadata.isSymbolicLink()) continue;
      const canonical = await fs.realpath(absolutePath);
      if (!isInside(root, canonical)) continue;
      if (metadata.isDirectory()) {
        await walk(absolutePath, relativePath, depth + 1);
      } else if (metadata.isFile() && path.extname(entry.name).toLowerCase() === '.java') {
        if (metadata.size > MAX_SOURCE_BYTES) throw new Error('Java-Datei ist größer als 2 MB: ' + relativePath);
        totalBytes += metadata.size;
        if (totalBytes > MAX_TOTAL_SOURCE_BYTES) throw new Error('Die Java-Quelldateien sind zusammen größer als 30 MB.');
        files.push({ absolutePath, relativePath, size: metadata.size });
      }
    }
  }

  await walk(root, '', 0);
  return files;
}

async function fileExists(filePath) {
  try {
    const metadata = await fs.lstat(filePath);
    return metadata.isFile() && !metadata.isSymbolicLink();
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function inferMainClasses(sourceFiles) {
  const candidates = new Set();
  for (const file of sourceFiles) {
    const source = await fs.readFile(file.absolutePath, 'utf8');
    const mainPattern = /\bpublic\s+static\s+void\s+main\s*\(\s*String\s*(?:\[\s*\]|\.\.\.)\s*[A-Za-z_$][A-Za-z0-9_$]*/;
    if (!mainPattern.test(source)) continue;
    const packageName = source.match(/^\s*package\s+([A-Za-z_$][A-Za-z0-9_$.]*)\s*;/m)?.[1] || '';
    const typeName = source.match(/\b(?:public\s+)?(?:(?:abstract|final|sealed)\s+)?(?:class|record|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/)?.[1];
    if (!typeName) continue;
    candidates.add(packageName ? packageName + '.' + typeName : typeName);
  }
  return [...candidates].sort();
}

async function inspectJavaProject(projectRoot) {
  const root = await fs.realpath(projectRoot);
  const rootMetadata = await fs.lstat(root);
  if (!rootMetadata.isDirectory() || rootMetadata.isSymbolicLink()) throw new Error('Der Projektordner ist ungültig.');
  const sourceFiles = await collectJavaSources(root);
  const hasMaven = await fileExists(path.join(root, 'pom.xml'));
  const gradleFiles = ['build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts'];
  let hasGradle = false;
  for (const name of gradleFiles) {
    if (await fileExists(path.join(root, name))) { hasGradle = true; break; }
  }
  const buildTool = hasMaven ? 'maven' : hasGradle ? 'gradle' : 'javac';
  const mainCandidates = await inferMainClasses(sourceFiles);
  return {
    projectRoot: root,
    sourceCount: sourceFiles.length,
    buildTool,
    mainCandidates,
    suggestedMainClass: mainCandidates.length === 1 ? mainCandidates[0] : '',
  };
}

function appendBounded(current, chunk) {
  const next = current + chunk.toString('utf8');
  return next.length > MAX_CAPTURE_BYTES ? next.slice(-MAX_CAPTURE_BYTES) : next;
}

function executeTool(command, args, cwd, timeoutMs = 360000) {
  return new Promise((resolve, reject) => {
    const windowsScript = process.platform === 'win32' && (command === 'mvn' || command === 'gradle');
    const executable = windowsScript
      ? (process.env.ComSpec || 'cmd.exe')
      : process.platform === 'win32' && ['javac', 'jar'].includes(command)
        ? command + '.exe'
        : command;
    const executableArgs = windowsScript ? ['/d', '/s', '/c', [command, ...args].join(' ')] : args;
    let child;
    let stdout = '';
    let stderr = '';
    let timer;
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (error) reject(error);
      else resolve(result);
    };

    try {
      child = spawn(executable, executableArgs, { cwd, windowsHide: true, shell: false });
    } catch (error) {
      finish(new Error('Konnte ' + command + ' nicht starten: ' + error.message));
      return;
    }

    child.stdout?.on('data', chunk => { stdout = appendBounded(stdout, chunk); });
    child.stderr?.on('data', chunk => { stderr = appendBounded(stderr, chunk); });
    child.once('error', error => {
      finish(new Error('Konnte ' + command + ' nicht starten. Prüfe, ob das JDK bzw. Build-Tool installiert ist. ' + error.message));
    });
    timer = setTimeout(() => {
      try { child.kill(); } catch {}
      finish(new Error(command + ' wurde nach ' + Math.round(timeoutMs / 1000) + ' Sekunden abgebrochen.\n' + stderr.slice(-8000) + '\n' + stdout.slice(-8000)));
    }, timeoutMs);
    child.once('close', (exitCode, signal) => {
      finish(null, { exitCode, signal, stdout, stderr });
    });
  });
}

async function runChecked(runTool, command, args, cwd) {
  const result = await runTool(command, args, cwd);
  if (!result || result.exitCode !== 0) {
    const output = [result?.stderr, result?.stdout].filter(Boolean).join('\n').slice(-12000);
    throw new Error(command + ' wurde mit Exit-Code ' + (result?.exitCode ?? 'unbekannt') + ' beendet.' + (output ? '\n' + output : ''));
  }
  return result;
}

async function collectLocalLibraries(projectRoot) {
  const libraries = [];
  for (const directoryName of ['lib', 'libs']) {
    const directory = path.join(projectRoot, directoryName);
    try {
      const metadata = await fs.lstat(directory);
      if (metadata.isSymbolicLink() || !metadata.isDirectory()) continue;
      for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.jar')) continue;
        const fullPath = path.join(directory, entry.name);
        const fileMetadata = await fs.lstat(fullPath);
        if (!fileMetadata.isFile() || fileMetadata.isSymbolicLink()) continue;
        libraries.push(fullPath);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return libraries;
}

async function findBuiltJar(directory) {
  let metadata;
  try {
    metadata = await fs.lstat(directory);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (metadata.isSymbolicLink() || !metadata.isDirectory()) throw new Error('Der erwartete Build-Ausgabeordner ist kein normaler Ordner.');
  const candidates = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.jar')) continue;
    if (/(?:-sources|-javadoc|-tests|-test-fixtures)\.jar$/i.test(entry.name)) continue;
    const fullPath = path.join(directory, entry.name);
    const fileMetadata = await fs.lstat(fullPath);
    if (!fileMetadata.isFile() || fileMetadata.isSymbolicLink()) continue;
    candidates.push({ fullPath, mtimeMs: fileMetadata.mtimeMs });
  }
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates[0]?.fullPath || null;
}

async function validateJarFile(filePath) {
  const metadata = await fs.lstat(filePath);
  if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size < 4 || metadata.size > 1024 * 1024 * 1024) {
    throw new Error('Der Build hat keine gültige JAR-Datei erzeugt.');
  }
  const handle = await fs.open(filePath, 'r');
  try {
    const header = Buffer.alloc(4);
    await handle.read(header, 0, 4, 0);
    if (header[0] !== 0x50 || header[1] !== 0x4b) throw new Error('Die erzeugte Datei hat kein gültiges ZIP/JAR-Format.');
  } finally {
    await handle.close();
  }
}

async function ensureOutputDirectory(projectRoot) {
  const outputDirectory = path.join(projectRoot, 'dist');
  try {
    const metadata = await fs.lstat(outputDirectory);
    if (metadata.isSymbolicLink() || !metadata.isDirectory()) throw new Error('Der Projektordner dist ist kein normaler Ordner. Ein Symlink wird aus Sicherheitsgründen nicht verwendet.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await fs.mkdir(outputDirectory, { recursive: false });
  }
  const canonical = await fs.realpath(outputDirectory);
  if (!isInside(projectRoot, canonical)) throw new Error('Der JAR-Ausgabeordner liegt außerhalb des Projekts.');
  const outputPath = path.join(canonical, 'TasseAI.jar');
  try {
    const existing = await fs.lstat(outputPath);
    if (existing.isSymbolicLink() || !existing.isFile()) throw new Error('dist/TasseAI.jar ist kein normaler Datei-Ausgabepfad.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return { outputDirectory: canonical, outputPath };
}

async function buildJavaJar(options = {}) {
  const projectRoot = await fs.realpath(options.projectRoot || '');
  const mainClass = validateMainClass(options.mainClass);
  const runTool = typeof options.runTool === 'function' ? options.runTool : executeTool;
  const inspection = await inspectJavaProject(projectRoot);
  if (!inspection.sourceCount) throw new Error('In diesem Projekt wurden keine Java-Dateien gefunden. Lege zuerst mindestens eine .java-Datei an.');
  const effectiveMainClass = mainClass || inspection.suggestedMainClass;
  const output = await ensureOutputDirectory(projectRoot);
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-java-build-'));
  const stagedJar = path.join(temporaryDirectory, 'TasseAI.jar');
  let buildOutput = '';

  try {
    if (inspection.buildTool === 'maven') {
      const result = await runChecked(runTool, 'mvn', ['-B', 'clean', 'package'], projectRoot);
      buildOutput = [result.stdout, result.stderr].filter(Boolean).join('\n').slice(-12000);
      const generatedJar = await findBuiltJar(path.join(projectRoot, 'target'));
      if (!generatedJar) throw new Error('Maven war erfolgreich, hat aber keine JAR-Datei in target/ erstellt.');
      await fs.copyFile(generatedJar, stagedJar);
    } else if (inspection.buildTool === 'gradle') {
      const result = await runChecked(runTool, 'gradle', ['--no-daemon', 'clean', 'build'], projectRoot);
      buildOutput = [result.stdout, result.stderr].filter(Boolean).join('\n').slice(-12000);
      const generatedJar = await findBuiltJar(path.join(projectRoot, 'build', 'libs'));
      if (!generatedJar) throw new Error('Gradle war erfolgreich, hat aber keine JAR-Datei in build/libs/ erstellt.');
      await fs.copyFile(generatedJar, stagedJar);
    } else {
      const files = await collectJavaSources(projectRoot);
      const combinedPathLength = files.reduce((total, file) => total + file.absolutePath.length + 4, 0);
      if (combinedPathLength > 20000) throw new Error('Die Java-Quelldateiliste ist für einen direkten JDK-Build zu groß. Verwende dafür Maven oder Gradle.');
      const classesDirectory = path.join(temporaryDirectory, 'classes');
      await fs.mkdir(classesDirectory, { recursive: true });
      const args = ['-encoding', 'UTF-8', '-d', classesDirectory];
      const libraries = await collectLocalLibraries(projectRoot);
      if (libraries.length) args.push('-classpath', libraries.join(path.delimiter));
      args.push(...files.map(file => file.absolutePath));
      const compile = await runChecked(runTool, 'javac', args, projectRoot);
      buildOutput = [compile.stdout, compile.stderr].filter(Boolean).join('\n').slice(-12000);
      const jarArgs = ['--create', '--file', stagedJar];
      if (effectiveMainClass) jarArgs.push('--main-class', effectiveMainClass);
      jarArgs.push('-C', classesDirectory, '.');
      const packaged = await runChecked(runTool, 'jar', jarArgs, projectRoot);
      buildOutput = [buildOutput, packaged.stdout, packaged.stderr].filter(Boolean).join('\n').slice(-12000);
    }

    if (inspection.buildTool !== 'javac' && effectiveMainClass) {
      await runChecked(runTool, 'jar', ['--update', '--file', stagedJar, '--main-class', effectiveMainClass], projectRoot);
    }
    await validateJarFile(stagedJar);

    const temporaryOutput = path.join(output.outputDirectory, '.TasseAI-' + crypto.randomUUID() + '.tmp.jar');
    try {
      await fs.copyFile(stagedJar, temporaryOutput);
      await fs.rename(temporaryOutput, output.outputPath);
    } catch (error) {
      await fs.rm(temporaryOutput, { force: true }).catch(() => {});
      throw error;
    }

    return {
      success: true,
      outputPath: 'dist/TasseAI.jar',
      buildTool: inspection.buildTool,
      sourceCount: inspection.sourceCount,
      mainClass: effectiveMainClass || null,
      runnable: Boolean(effectiveMainClass),
      output: buildOutput,
    };
  } finally {
    await fs.rm(temporaryDirectory, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = {
  inspectJavaProject,
  validateMainClass,
  buildJavaJar,
};
