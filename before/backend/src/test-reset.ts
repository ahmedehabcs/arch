import type { Request } from 'express';

const loopback = ['127.0.0.1', '::1'];
const localNames = ['127.0.0.1', '[::1]', 'localhost'];

export function validateTestReset(version: string, host: string, database: string, mongoUrl: string) {
  const databases = [`shop_payments_${version}`, `shop_payments_${version}_test`, `project${version}`];
  if (!loopback.includes(host) || !databases.includes(database)) {
    throw new Error('Test data reset requires loopback and a test database for this version');
  }

  const mongo = new URL(mongoUrl);
  const usesProxy = Array.from(mongo.searchParams.keys()).some(key => key.toLowerCase().startsWith('proxy'));
  if (mongo.protocol !== 'mongodb:' || !localNames.includes(mongo.hostname) || usesProxy) {
    throw new Error('Test data reset requires a local MongoDB connection');
  }
}

export function isLocalResetRequest(req: Request) {
  const peer = req.socket.remoteAddress ?? '';
  if (!loopback.includes(peer) && peer !== '::ffff:127.0.0.1') return false;

  const authority = req.get('Host');
  if (!authority || req.get('Origin') !== `http://${authority}`) return false;
  try {
    const origin = new URL(`http://${authority}`);
    return origin.origin === `http://${authority}` && localNames.includes(origin.hostname);
  } catch {
    return false;
  }
}
