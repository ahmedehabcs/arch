import express from 'express';
import type { ErrorRequestHandler } from 'express';
import { MongoClient } from 'mongodb';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Banks, bankIds, bankModes } from './banks.ts';
import type { BankEvent, BankId, BankMode } from './banks.ts';
import { PaymentConflict, Payments, parsePayment } from './payments.ts';
import type { Payment } from './payments.ts';
import { Webhooks, webhookModes } from './webhooks.ts';
import type { WebhookEvent } from './webhooks.ts';

const version = 'after';
const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3102);
const databaseName = process.env.MONGO_DB ?? 'shop_payments_after';
const benchmarkEnabled = process.env.ENABLE_BENCHMARK === 'true';
if (benchmarkEnabled && (!databaseName.endsWith('_bench') || !['127.0.0.1', '::1'].includes(host))) {
  throw new Error('Benchmark controls require loopback and a database name ending in _bench');
}

const mongo = new MongoClient(process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27017', {
  monitorCommands: benchmarkEnabled,
  serverSelectionTimeoutMS: 4000,
  maxPoolSize: 50,
  ignoreUndefined: true,
});
const operations = { insert: 0, find: 0, update: 0 };
mongo.on('commandStarted', event => {
  const name = event.commandName;
  if (event.databaseName === databaseName &&
      (name === 'insert' || name === 'find' || name === 'update') && event.command[name] === 'payments') {
    operations[name]++;
  }
});

await mongo.connect();
const db = mongo.db(databaseName);
const records = db.collection<Payment>('payments');
await records.createIndex({ shopId: 1, reference: 1 }, {
  name: 'shop_payment_reference',
  unique: true,
  partialFilterExpression: { reference: { $type: 'string' } },
});
const bankEvents = db.collection<BankEvent>('bankEvents');
const webhookEvents = db.collection<WebhookEvent>('webhooks');
const banks = new Banks(bankEvents);
const webhooks = new Webhooks(webhookEvents);
const bankTimeoutMs = 500;
const payments = new Payments(records, banks, webhooks, bankTimeoutMs);
const mongoVersion = (await db.admin().command({ buildInfo: 1 })).version as string;

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '8kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ version, databaseName, mongoVersion, bankTimeoutMs, mongoPoolSize: 50, benchmarkEnabled });
});

app.post('/api/payments', async (req, res) => {
  const input = parsePayment(req.body);
  if (!input) {
    res.status(400).json({ error: 'Use a shop ID, optional reference, amount in cents, and card or wallet.' });
    return;
  }
  const result = await payments.submit(input);
  res.status(result.status === 'processing' || result.status === 'pending' ? 202 : 200).json(result);
});

app.get('/api/payments', async (_req, res) => {
  res.json(await records.find().sort({ createdAt: -1 }).limit(50).toArray());
});

app.get('/api/payments/:id', async (req, res) => {
  const payment = await records.findOne({ _id: req.params.id });
  if (!payment) {
    res.status(404).json({ error: 'Payment not found.' });
    return;
  }
  res.json(payment);
});

app.get('/api/demo/banks', (_req, res) => { res.json(banks.list()); });
app.patch('/api/demo/banks/:id', (req, res) => {
  const id = req.params.id as BankId;
  const mode = req.body?.mode as BankMode;
  if (!bankIds.includes(id) || !bankModes.includes(mode)) {
    res.status(400).json({ error: 'Unknown bank or simulation mode.' });
    return;
  }
  banks.setMode(id, mode);
  res.json(banks.list());
});

app.get('/api/demo/webhooks', async (_req, res) => {
  const deliveries = await webhookEvents.find().sort({ at: -1 }).limit(15).toArray();
  res.json({ mode: webhooks.mode, deliveries });
});
app.patch('/api/demo/webhooks', (req, res) => {
  const mode = req.body?.mode;
  if (!webhookModes.includes(mode)) {
    res.status(400).json({ error: 'Unknown webhook simulation mode.' });
    return;
  }
  webhooks.mode = mode;
  res.json({ mode });
});

app.get('/api/demo/charges', async (_req, res) => {
  res.json({ count: await bankEvents.countDocuments({ outcome: 'charged' }) });
});

if (benchmarkEnabled) {
  app.post('/api/benchmark/reset', async (_req, res) => {
    await webhooks.drain();
    await Promise.all([records.deleteMany({}), bankEvents.deleteMany({}), webhookEvents.deleteMany({})]);
    banks.reset();
    webhooks.mode = 'online';
    Object.assign(operations, { insert: 0, find: 0, update: 0 });
    res.sendStatus(204);
  });
  app.get('/api/benchmark/snapshot', async (_req, res) => {
    const paymentCommands = { ...operations };
    await webhooks.drain();
    const [payments, charges, deliveries] = await Promise.all([
      records.find().toArray(),
      bankEvents.find({ outcome: 'charged' }).toArray(),
      webhookEvents.find().toArray(),
    ]);
    res.json({ payments, charges, deliveries, paymentCommands });
  });
}

const frontend = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
if (existsSync(frontend)) app.use(express.static(frontend));

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof PaymentConflict) {
    res.status(409).json({ error: 'This reference is already used for a different payment.' });
    return;
  }
  const invalid = error.status === 400 || error.status === 413;
  if (!invalid) console.error('Payment demo request failed', error.name);
  res.status(invalid ? error.status : 500).json({ error: invalid ? 'Invalid request body.' : 'Request failed.' });
};
app.use(handleError);

const server = app.listen(port, host, () => {
  console.log(`Shop Payments (${version}) ready at http://${host}:${port} using ${databaseName}`);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(async () => {
      await webhooks.drain();
      await mongo.close();
    });
  });
}
