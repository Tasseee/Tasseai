'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { buildJavaJar } = require('../electron/java-build.cjs');

async function main() {
  const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-java-jar-smoke-'));
  try {
    await fs.writeFile(path.join(projectRoot, 'Main.java'), [
      'public final class Main {',
      '  private Main() {}',
      '  public static void main(String[] args) {',
      '    System.out.println("Tasse AI JAR smoke test passed");',
      '  }',
      '}',
    ].join('\n'), 'utf8');

    const result = await buildJavaJar({ projectRoot });
    assert.equal(result.success, true);
    assert.equal(result.outputPath, 'dist/TasseAI.jar');
    assert.equal(result.mainClass, 'Main');
    assert.equal(result.runnable, true);

    const jarPath = path.join(projectRoot, 'dist', 'TasseAI.jar');
    const javaExecutable = process.platform === 'win32' ? 'java.exe' : 'java';
    const output = execFileSync(javaExecutable, ['-jar', jarPath], {
      cwd: projectRoot,
      encoding: 'utf8',
      timeout: 30000,
      windowsHide: true,
    });
    assert.equal(output.trim(), 'Tasse AI JAR smoke test passed');
    process.stdout.write('Java JAR build and java -jar execution succeeded.\n');
  } finally {
    await fs.rm(projectRoot, { recursive: true, force: true });
  }
}

main().catch(error => {
  process.stderr.write((error.stack || error.message || String(error)) + '\n');
  process.exitCode = 1;
});
