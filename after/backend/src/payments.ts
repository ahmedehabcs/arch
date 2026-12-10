import { randomUUID } from 'node:crypto';
import { MongoServerError, type Collection } from 'mongodb';
import { withBankTimeout } from './banks.ts';
import type { BankId, Banks, BankReply } from './banks.ts';
import { routePayment } from './routing.ts';
import type { Webhooks } from './webhooks.ts';

export interface PaymentInput {
  shopId: string;
  reference?: string;
  amountCents: number;
  method: 'card' | 'wallet';
}

export type PaymentStatus = 'processing' | 'succeeded' | 'failed' | 'pending';
export type AttemptResult = BankReply | 'verified-charged' | 'verified-no-charge' | 'unknown';
export interface Attempt {
  id: string;
  bank: BankId;
  result: AttemptResult;
}

export interface Payment extends PaymentInput {
  _id: string;
  status: PaymentStatus;
  attempts: Attempt[];
  createdAt: Date;
  completedAt?: Date;
}

export class PaymentConflict extends Error {}

export class Payments {
  private records: Collection<Payment>;
  private banks: Banks;
  private webhooks: Webhooks;
  private timeoutMs: number;

  constructor(records: Collection<Payment>, banks: Banks, webhooks: Webhooks, timeoutMs: number) {
    this.records = records;
    this.banks = banks;
    this.webhooks = webhooks;
    this.timeoutMs = timeoutMs;
  }

  async submit(input: PaymentInput): Promise<Payment> {
    const payment: Payment = {
      ...input, _id: randomUUID(), status: 'processing', attempts: [], createdAt: new Date(),
    };
    try {
      // Only the request that inserts the unique (shop, reference) claim can call a bank.
      await this.records.insertOne(payment);
    } catch (error) {
      if (!(error instanceof MongoServerError) || error.code !== 11000 || !input.reference) throw error;
      const existing = await this.records.findOne({ shopId: input.shopId, reference: input.reference });
      if (!existing) throw error;
      if (existing.amountCents !== input.amountCents || existing.method !== input.method) {
        throw new PaymentConflict();
      }
      return existing;
    }

    const { status, attempts } = await routePayment(
      bank => this.attemptBank(payment, bank),
      (bank, attemptId) => this.banks.verify(bank, attemptId),
    );
    return this.finish(payment, status, attempts);
  }

  private async attemptBank(payment: Payment, bank: BankId): Promise<Attempt> {
    const id = randomUUID();
    const result = await withBankTimeout(this.banks.charge(bank, {
      _id: id, paymentId: payment._id, shopId: payment.shopId, reference: payment.reference,
    }), this.timeoutMs);
    return { id, bank, result };
  }

  private async finish(payment: Payment, status: PaymentStatus, attempts: Attempt[]) {
    const result = { status, attempts, completedAt: new Date() };
    await this.records.updateOne({ _id: payment._id }, { $set: result });
    this.webhooks.notify(payment._id, status);
    return { ...payment, ...result };
  }
}

export function parsePayment(value: unknown): PaymentInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const allowed = ['shopId', 'reference', 'amountCents', 'method'];
  if (Object.keys(body).some(key => !allowed.includes(key))) return null;

  const identifier = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
  const { shopId, reference, amountCents, method } = body;
  if (typeof shopId !== 'string' || !identifier.test(shopId)) return null;
  if (reference !== undefined && (typeof reference !== 'string' || !identifier.test(reference))) return null;
  if (typeof amountCents !== 'number' || !Number.isSafeInteger(amountCents) ||
      amountCents < 1 || amountCents > 1_000_000) return null;
  if (method !== 'card' && method !== 'wallet') return null;

  return { shopId, ...(reference === undefined ? {} : { reference }), amountCents, method };
}
