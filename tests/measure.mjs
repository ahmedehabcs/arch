import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const version = process.argv[2];
if (!['before', 'after'].includes(version)) {
  console.error('Usage: node tests/measure.mjs before|after');
  process.exit(1);
}
const improved = version === 'after';
const port = Number(process.env.BENCHMARK_PORT ?? 3199);
const base = `http://127.0.0.1:${port}`;
const databaseName = `shop_payments_${version}_bench`;
const server = spawn(process.execPath, ['src/server.ts'], {
  cwd: fileURLToPath(new URL(`../${version}/backend/`, import.meta.url)),
  env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), MONGO_DB: databaseName, ENABLE_BENCHMARK: 'true' },
  stdio: 'inherit',
});
const stopped = once(server, 'exit');

async function request(path, method = 'GET', data) {
  const start = performance.now();
  const response = await fetch(`${base}/api/${path}`, {
    method,
    signal: AbortSignal.timeout(15_000),
    ...(data === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  });
  const body = response.status === 204 ? null : await response.json();
  return { status: response.status, body, ms: performance.now() - start };
}

async function ready() {
  for (let attempt = 0; attempt < 80 && server.exitCode === null; attempt++) {
    try {
      const health = await request('health');
      if (health.status === 200) {
        assert.equal(health.body.version, version);
        assert.equal(health.body.databaseName, databaseName);
        assert.equal(health.body.benchmarkEnabled, true);
        return health.body;
      }
    } catch (error) {
      if (error instanceof assert.AssertionError) throw error;
    }
    await wait(100);
  }
  throw new Error('Benchmark backend did not start. Check MongoDB and the benchmark port.');
}

async function reset() {
  assert.equal((await request('benchmark/reset', 'POST')).status, 204);
}

async function setBank(id, mode) {
  assert.equal((await request(`demo/banks/${id}`, 'PATCH', { mode })).status, 200);
}

const payment = (reference, method = 'card') => ({
  shopId: 'measurement-shop', amountCents: 12500, method, ...(reference ? { reference } : {}),
});
const submit = input => request('payments', 'POST', input);
const snapshot = async () => {
  const response = await request('benchmark/snapshot');
  assert.equal(response.status, 200);
  return response.body;
};

async function workload(scenario, size, concurrency) {
  await reset();
  if (scenario === 'availability') await setBank('atlas', 'offline');
  const inputs = Array.from({ length: size }, (_, i) =>
    scenario === 'reliability' ? payment('repeated-order') :
      payment(`order-${i + 1}`, i % 2 ? 'wallet' : 'card'));
  const responses = [];
  const start = performance.now();
  for (let offset = 0; offset < size; offset += concurrency) {
    responses.push(...await Promise.all(inputs.slice(offset, offset + concurrency).map(submit)));
  }
  const elapsedMs = performance.now() - start;
  const { payments, charges, paymentCommands } = await snapshot();
  const latencies = responses.map(response => response.ms).sort((a, b) => a - b);
  const uniqueCharged = new Set(charges.map(event => JSON.stringify([event.shopId, event.reference])));
  const successfulPayments = payments.filter(record => record.status === 'succeeded').length;
  const failedPayments = payments.filter(record => record.status === 'failed').length;
  const completedResponses = responses.filter(response => response.body.status === 'succeeded').length;
  const processingResponses = responses.filter(response => response.body.status === 'processing').length;
  const successfulResponses = responses.filter(response => response.status >= 200 && response.status < 300).length;
  assert.equal(successfulResponses, size);
  const result = {
    scenario, totalRequests: size, concurrency,
    uniqueLogicalPayments: new Set(inputs.map(input => input.reference)).size,
    actualBankCharges: charges.length, duplicateCharges: charges.length - uniqueCharged.size,
    paymentRecords: payments.length, successfulResponses, completedResponses, processingResponses,
    successfulPayments, failedPayments, successfulPaymentRate: successfulPayments / size * 100,
    failovers: payments.filter(record => record.attempts.length > 1).length,
    avgMs: latencies.reduce((sum, ms) => sum + ms, 0) / size,
    p95Ms: latencies[Math.ceil(size * .95) - 1],
    elapsedMs, requestsPerSec: size / (elapsedMs / 1000), paymentCommands,
    responseTimesMs: latencies,
  };
  if (scenario === 'normal') {
    assert.equal(successfulPayments, size);
    assert.equal(charges.length, size);
    assert.equal(result.duplicateCharges, 0);
    assert.equal(result.failovers, 0);
  } else if (scenario === 'reliability') {
    assert.equal(charges.length, improved ? 1 : size);
    assert.equal(payments.length, improved ? 1 : size);
    assert.equal(result.duplicateCharges, improved ? 0 : size - 1);
    assert.equal(payments.every(record => record.status === 'succeeded'), true);
    assert.equal(improved ? completedResponses + processingResponses : completedResponses, size);
    assert.equal(new Set(responses.map(response => response.body._id)).size, improved ? 1 : size);
  } else {
    assert.equal(result.duplicateCharges, 0);
    assert.equal(successfulPayments + failedPayments, size);
    assert.equal(charges.length, successfulPayments);
    if (improved) {
      assert.ok(result.successfulPaymentRate >= 99);
      assert.equal(result.failovers, size);
      assert.ok(charges.every(charge => charge.bank === 'delta'));
    } else {
      assert.equal(successfulPayments, 0);
      assert.equal(result.failovers, 0);
    }
  }
  return result;
}

async function timeoutCase(mode, expectedStatus, expectedCharges, expectedBank) {
  await reset();
  await setBank('atlas', mode);
  const response = await submit(payment(`example-${mode}`));
  const { charges, payments } = await snapshot();
  assert.equal(response.status, expectedStatus === 'pending' ? 202 : 200);
  assert.equal(response.body.status, expectedStatus);
  assert.equal(payments[0].status, expectedStatus);
  assert.equal(charges.length, expectedCharges);
  if (expectedBank) assert.equal(charges[0].bank, expectedBank);
  const attempts = payments[0].attempts.map(({ bank, result }) => ({ bank, result }));
  assert.deepEqual(attempts.map(attempt => attempt.bank), expectedBank === 'delta' ? ['atlas', 'delta'] : ['atlas']);
  return { mode, status: expectedStatus, attempts, chargeBanks: charges.map(charge => charge.bank), ms: response.ms };
}

async function functionalChecks() {
  await reset();
  const input = payment('compatibility');
  const first = await submit(input);
  assert.equal(first.body.status, 'succeeded');
  const different = await submit({ ...input, amountCents: input.amountCents + 1 });
  assert.equal(different.status, improved ? 409 : 200);
  const otherShop = await submit({ ...input, shopId: 'another-shop' });
  assert.equal(otherShop.body.status, 'succeeded');
  assert.notEqual(first.body._id, otherShop.body._id);
  const noKey = await submit(payment(undefined, 'wallet'));
  assert.equal(noKey.body.status, 'succeeded');
  assert.equal((await request(`payments/${first.body._id}`)).body.status, 'succeeded');
  assert.equal((await request('payments')).body.length, improved ? 3 : 4);
  assert.equal((await submit({ ...input, cardNumber: 'invalid-field-for-local-demo' })).status, 400);
  assert.equal((await submit({ ...input, amountCents: 0 })).status, 400);
  assert.equal((await snapshot()).charges.length, improved ? 3 : 4);

  await reset();
  await setBank('atlas', 'offline');
  await setBank('delta', 'offline');
  const lastBank = await submit(payment('third-bank'));
  assert.equal(lastBank.body.status, improved ? 'succeeded' : 'failed');
  assert.deepEqual((await snapshot()).charges.map(charge => charge.bank), improved ? ['nile'] : []);
  await setBank('nile', 'offline');
  const allOffline = await submit(payment('all-offline'));
  assert.equal(allOffline.body.status, 'failed');
  assert.equal((await snapshot()).charges.length, improved ? 1 : 0);

  await reset();
  for (const [mode, expected] of [['slow', 'timed-out'], ['offline', 'unavailable']]) {
    assert.equal((await request('demo/webhooks', 'PATCH', { mode })).status, 200);
    assert.equal((await submit(payment(`webhook-${mode}`))).body.status, 'succeeded');
    assert.equal((await snapshot()).deliveries.find(event => event.delivery === expected)?.paymentStatus, 'succeeded');
  }
  return ['key conflict behavior', 'shop isolation', 'optional reference', 'payment lookup and history',
    'invalid input rejection', 'third-bank routing under double outage', 'all banks unavailable', 'slow and offline webhooks'];
}

try {
  const health = await ready();
  const environment = {
    cpu: os.cpus()[0].model.trim(), logicalCpus: os.cpus().length, ramBytes: os.totalmem(),
    os: os.version(), osRelease: os.release(), architecture: os.arch(), node: process.version,
    mongo: health.mongoVersion, bankTimeoutMs: health.bankTimeoutMs, mongoPoolSize: health.mongoPoolSize,
  };
  console.log(`\n${version.toUpperCase()} | ${environment.os} | Node ${environment.node} | MongoDB ${environment.mongo}`);
  // Warm the server and connection pools before collecting observations.
  await workload('normal', 20, 20);
  const trials = [];
  for (let trial = 1; trial <= 3; trial++) {
    for (const [scenario, size, concurrency] of [['normal', 200, 20], ['reliability', 100, 100], ['availability', 200, 20]]) {
      const result = await workload(scenario, size, concurrency);
      trials.push({ trial, ...result });
      console.log(`Trial ${trial}  ${scenario.padEnd(12)}  requests ${size}  success ${result.successfulPayments}  failed ${result.failedPayments}  charges ${result.actualBankCharges}  duplicates ${result.duplicateCharges}  p95 ${result.p95Ms.toFixed(2)} ms`);
    }
  }
  const timeouts = [
    await timeoutCase('timeout-charged', improved ? 'succeeded' : 'pending', 1, 'atlas'),
    await timeoutCase('timeout-no-charge', improved ? 'succeeded' : 'pending', improved ? 1 : 0, improved ? 'delta' : undefined),
    await timeoutCase('timeout-unknown', 'pending', 0),
  ];
  for (const result of timeouts) {
    console.log(`${result.mode}: ${result.status}, ${result.chargeBanks.length} charge(s)${result.chargeBanks.length ? ` via ${result.chargeBanks.join(', ')}` : ''}`);
  }
  const checks = await functionalChecks();
  console.log(`PASS: normal, duplicate, outage, timeout and ${checks.length} supplementary checks.`);
  const results = new URL('../results/', import.meta.url);
  await mkdir(results, { recursive: true });
  await writeFile(new URL(`${version}.json`, results),
    JSON.stringify({ version, recordedAt: new Date().toISOString(), environment, trials, timeouts, checks }, null, 2) + '\n');
  console.log(`Saved results/${version}.json`);
} finally {
  if (server.exitCode === null) server.kill();
  await stopped;
}
