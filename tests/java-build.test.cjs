'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { buildJavaJar, inspectJavaProject, validateMainClass } = require('../electron/java-build.cjs');

async function createProject() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-java-test-'));
  const source = path.join(root, 'src', 'main', 'java', 'de', 'tasseai');
  await fs.mkdir(source, { recursive: true });
  await fs.writeFile(path.join(source, 'Main.java'), [
    'package de.tasseai;',
    'public class Main {',
    '  public static void main(String[] args) { System.out.println("Hallo"); }',
    '}',
  ].join('\n'), 'utf8');
  return root;
}

function fakeToolRunner() {
  const calls = [];
  const runTool = async (command, args, cwd) => {
    calls.push({ command, args, cwd });
    if (command === 'jar' && args.includes('--create')) {
      const outputPath = args[args.indexOf('--file') + 1];
      await fs.writeFile(outputPath, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]), 'binary');
    }
    return { exitCode: 0, stdout: command + ' ok', stderr: '' };
  };
  return { calls, runTool };
}

test('Java project inspection detects a single runnable main class', async t => {
  const root = await createProject();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const result = await inspectJavaProject(root);
  assert.equal(result.sourceCount, 1);
  assert.equal(result.buildTool, 'javac');
  assert.equal(result.suggestedMainClass, 'de.tasseai.Main');
});

test('plain JDK Java project creates a validated runnable JAR in dist', async t => {
  const root = await createProject();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const fake = fakeToolRunner();
  const result = await buildJavaJar({ projectRoot: root, runTool: fake.runTool });
  assert.equal(result.success, true);
  assert.equal(result.outputPath, 'dist/TasseAI.jar');
  assert.equal(result.mainClass, 'de.tasseai.Main');
  assert.equal(result.runnable, true);
  assert.equal(result.sourceCount, 1);
  assert.deepEqual(fake.calls.map(call => call.command), ['javac', 'jar']);
  assert.ok(fake.calls[1].args.includes('--main-class'));
  const jar = await fs.readFile(path.join(root, 'dist', 'TasseAI.jar'));
  assert.equal(jar[0], 0x50);
  assert.equal(jar[1], 0x4b);
});

test('invalid Java main class is rejected before any compiler process starts', async t => {
  assert.throws(() => validateMainClass('Main; process exit'), /gültiger Java-Klassenname/);
  const root = await createProject();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  let started = false;
  await assert.rejects(
    buildJavaJar({ projectRoot: root, mainClass: 'bad class', runTool: async () => { started = true; return { exitCode: 0 }; } }),
    /gültiger Java-Klassenname/,
  );
  assert.equal(started, false);
});

test('Maven projects run the approved package build and copy the generated artifact', async t => {
  const root = await createProject();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, 'pom.xml'), '<project/>', 'utf8');
  const fake = fakeToolRunner();
  fake.runTool = async (command, args, cwd) => {
    fake.calls.push({ command, args, cwd });
    if (command === 'mvn') {
      const target = path.join(cwd, 'target');
      await fs.mkdir(target, { recursive: true });
      await fs.writeFile(path.join(target, 'demo.jar'), Buffer.from([0x50, 0x4b, 0x03, 0x04]), 'binary');
    }
    return { exitCode: 0, stdout: 'ok', stderr: '' };
  };
  const result = await buildJavaJar({ projectRoot: root, runTool: fake.runTool });
  assert.equal(result.buildTool, 'maven');
  assert.equal(fake.calls[0].command, 'mvn');
  assert.deepEqual(fake.calls[0].args, ['-B', 'clean', 'package']);
  assert.ok(fake.calls.some(call => call.command === 'jar' && call.args.includes('--main-class')));
  await fs.access(path.join(root, 'dist', 'TasseAI.jar'));
});

test('Java build rejects projects without Java source files', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-java-empty-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await assert.rejects(buildJavaJar({ projectRoot: root, runTool: async () => ({ exitCode: 0 }) }), /keine Java-Dateien/);
});

test('dist symlinks are rejected rather than writing outside the workspace', async t => {
  const root = await createProject();
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-java-outside-'));
  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
    await fs.rm(outside, { recursive: true, force: true });
  });
  try {
    await fs.symlink(outside, path.join(root, 'dist'), 'dir');
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) {
      t.skip('Das Betriebssystem erlaubt in dieser CI-Umgebung keine Symlinks.');
      return;
    }
    throw error;
  }
  await assert.rejects(
    buildJavaJar({ projectRoot: root, runTool: async () => ({ exitCode: 0 }) }),
    /Symlink wird aus Sicherheitsgründen nicht verwendet/,
  );
});


test('Gradle project is detected and its build task is selected', async t => {
  const root = await createProject();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, 'build.gradle'), 'plugins { id "java" }', 'utf8');
  const fake = fakeToolRunner();
  fake.runTool = async (command, args, cwd) => {
    fake.calls.push({ command, args, cwd });
    if (command === 'gradle') {
      const libs = path.join(cwd, 'build', 'libs');
      await fs.mkdir(libs, { recursive: true });
      await fs.writeFile(path.join(libs, 'demo.jar'), Buffer.from([0x50, 0x4b, 0x03, 0x04]), 'binary');
    }
    return { exitCode: 0, stdout: 'ok', stderr: '' };
  };
  const result = await buildJavaJar({ projectRoot: root, runTool: fake.runTool });
  assert.equal(result.buildTool, 'gradle');
  assert.equal(fake.calls[0].command, 'gradle');
  assert.deepEqual(fake.calls[0].args, ['--no-daemon', 'clean', 'build']);
  assert.ok(fake.calls.some(call => call.command === 'jar' && call.args.includes('--main-class')));
  await fs.access(path.join(root, 'dist', 'TasseAI.jar'));
});
