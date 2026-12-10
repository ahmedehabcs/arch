import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const requireTools = createRequire(new URL('../.report-tools/package.json', import.meta.url));
const { chromium } = requireTools('playwright-core');
const root = new URL('../', import.meta.url);
const screenshots = new URL('screenshots/', root);
await mkdir(screenshots, { recursive: true });

function start(args, cwd, options = {}) {
  const child = spawn(process.execPath, args, { cwd: fileURLToPath(cwd), ...options });
  return { child, exit: once(child, 'exit') };
}

async function measure(version) {
  const benchmark = start(['tests/measure.mjs', version], root);
  let output = '';
  for (const stream of [benchmark.child.stdout, benchmark.child.stderr]) {
    stream.setEncoding('utf8').on('data', chunk => {
      output += chunk;
      process.stdout.write(chunk);
    });
  }
  const [status] = await benchmark.exit;
  assert.equal(status, 0);
  await writeFile(new URL(`results/${version}-stdout.txt`, root), output);
  return output;
}

async function captureTerminal(browser, version, output) {
  const page = await browser.newPage({ viewport: { width: 1350, height: 550 }, deviceScaleFactor: 1 });
  await page.setContent('<!doctype html><html><body style="margin: 0; padding: 22px 26px; background: #101920"><div id="terminal"></div></body></html>');
  await page.addStyleTag({ path: requireTools.resolve('@xterm/xterm/css/xterm.css') });
  await page.addScriptTag({ path: requireTools.resolve('@xterm/xterm') });
  await page.evaluate(text => new Promise(resolve => {
    const terminal = new window.Terminal({
      rows: 27, cols: 120, fontSize: 16, fontFamily: 'Consolas, monospace',
      convertEol: true, cursorBlink: false,
      theme: { background: '#101920', foreground: '#e5eff4' },
    });
    terminal.open(document.getElementById('terminal'));
    terminal.write(text, resolve);
  }), output);
  await page.screenshot({ path: fileURLToPath(new URL(`${version}-test-execution.png`, screenshots)) });
  await page.close();
}

async function captureApp(browser, version, port) {
  const improved = version === 'after';
  const base = `http://127.0.0.1:${port}`;
  const evidenceDatabase = `shop_payments_${version}_evidence_bench`;
  const server = start(['src/server.ts'], new URL(`${version}/backend/`, root), {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), MONGO_DB: evidenceDatabase, ENABLE_BENCHMARK: 'true' },
    stdio: 'inherit',
  });
  const page = await browser.newPage({ viewport: { width: 1140, height: 780 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  async function reset() {
    const response = await fetch(`${base}/api/benchmark/reset`, { method: 'POST' });
    assert.equal(response.status, 204);
  }
  async function shot(name) {
    await page.screenshot({ path: fileURLToPath(new URL(name, screenshots)) });
  }
  async function expectFeedback(text) {
    await page.getByRole('status').filter({ hasText: text }).waitFor();
  }
  async function setReference(reference) {
    await page.getByLabel('Payment reference').fill(reference);
  }
  try {
    let health;
    for (let retry = 0; retry < 70 && server.child.exitCode === null; retry++) {
      try {
        health = await (await fetch(`${base}/api/health`)).json();
        break;
      } catch {
        await wait(100);
      }
    }
    assert.equal(health?.databaseName, evidenceDatabase);
    assert.equal(health?.version, version);
    await reset();
    await page.goto(base);
    await page.getByText(improved ? 'After tactics' : 'Before tactics', { exact: true }).waitFor();
    await setReference('normal-checkout');
    await page.getByRole('button', { name: 'Send payment', exact: true }).click();
    await expectFeedback('1 request · 1 new bank charge · succeeded');
    await shot(`${version}-app.png`);

    await reset();
    await page.reload();
    await setReference('duplicate-checkout');
    await page.getByRole('button', { name: 'Send 10 repeats' }).click();
    await expectFeedback(improved ? '10 requests · 1 new bank charge' : '10 requests · 10 new bank charges');
    await shot(`${version}-duplicates.png`);

    await reset();
    await page.reload();
    await setReference('primary-outage');
    await page.getByLabel('Atlas Bank mode').selectOption('offline');
    await page.getByRole('button', { name: 'Send payment', exact: true }).click();
    await expectFeedback(improved ? '1 request · 1 new bank charge · succeeded' : '1 request · 0 new bank charges · failed');
    await shot(`${version}-bank-outage.png`);

    if (improved) {
      await reset();
      await page.reload();
      await setReference('timeout-after-charge');
      await page.getByLabel('Atlas Bank mode').selectOption('timeout-charged');
      await page.getByRole('button', { name: 'Send payment', exact: true }).click();
      await expectFeedback('1 request · 1 new bank charge · succeeded');
      await shot('after-ambiguous-timeout.png');
      await page.setViewportSize({ width: 390, height: 840 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    }
    assert.deepEqual(pageErrors, []);
  } finally {
    await page.close();
    if (server.child.exitCode === null) server.child.kill();
    await server.exit;
  }
}

const outputs = { before: await measure('before'), after: await measure('after') };
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const [version, port] of [['before', 3191], ['after', 3192]]) {
    await captureTerminal(browser, version, outputs[version]);
    await captureApp(browser, version, port);
  }
} finally {
  await browser.close();
}
console.log('Saved real checkout, duplicate, outage, timeout and test output screenshots.');
