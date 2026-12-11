// @vitest-environment node
//
// Loads the Vercel API entry (api/[...path].js) in a plain Node process, the
// same way Vercel does. Vite and esbuild resolve imports that Node's own
// loader rejects, so a missing `.js` extension in any file the API imports
// used to pass every local check and then crash the whole function in
// production. This test fails when the entry cannot be loaded.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = path.join(ROOT, 'api', '[...path].js');
const LOAD_TIMEOUT_MS = 30000;

// A child that imports the handler and reports the result. VERCEL is set so
// the serverless import path runs: no port is bound and no database job starts.
const LOAD_SCRIPT = `
import(${JSON.stringify(pathToFileURL(ENTRY).href)})
  .then(() => {
    console.log('API_ENTRY_LOADED');
    process.exit(0);
  })
  .catch((error) => {
    console.error(error && error.stack ? error.stack : String(error));
    process.exit(1);
  });
`;

function loadEntry() {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', LOAD_SCRIPT], {
      cwd: ROOT,
      env: { ...process.env, VERCEL: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, LOAD_TIMEOUT_MS);
    child.stdout.on('data', (data) => { stdout += data.toString(); });
    child.stderr.on('data', (data) => { stderr += data.toString(); });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: stderr + error.message, timedOut });
    });
  });
}

describe('Vercel API entry', () => {
  it('loads in plain Node', { timeout: LOAD_TIMEOUT_MS + 15000 }, async () => {
    const result = await loadEntry();
    const details = `${result.stdout}\n${result.stderr}`.trim();
    expect(result.timedOut, `Import of api/[...path].js timed out.\n${details}`).toBe(false);
    expect(result.code, `api/[...path].js failed to load in plain Node.\n${details}`).toBe(0);
    expect(result.stdout).toContain('API_ENTRY_LOADED');
  });
});
