import type { Collection } from 'mongodb';

export const bankIds = ['atlas', 'delta', 'nile'] as const;
export type BankId = typeof bankIds[number];
export const bankModes = ['online', 'offline', 'timeout-charged', 'timeout-no-charge', 'timeout-unknown'] as const;
export type BankMode = typeof bankModes[number];
export type BankReply = 'charged' | 'unavailable' | 'timeout';
type BankOutcome = 'charged' | 'no-charge' | 'unknown';

export interface BankEvent {
  _id: string;
  bank: BankId;
  paymentId: string;
  shopId: string;
  reference: string | undefined;
  outcome: BankOutcome;
  at: Date;
}

export class Banks {
  private modes = Object.fromEntries(bankIds.map(id => [id, 'online'])) as Record<BankId, BankMode>;
  private events: Collection<BankEvent>;
  private pendingWrites?: Set<Promise<unknown>>;

  constructor(events: Collection<BankEvent>, trackWrites = false) {
    this.events = events;
    if (trackWrites) this.pendingWrites = new Set();
  }

  list() {
    return bankIds.map(id => ({ id, mode: this.modes[id] }));
  }

  setMode(id: BankId, mode: BankMode) {
    this.modes[id] = mode;
  }

  reset() {
    for (const id of bankIds) this.modes[id] = 'online';
  }

  async charge(bank: BankId, attempt: Omit<BankEvent, 'bank' | 'outcome' | 'at'>): Promise<BankReply> {
    const mode = this.modes[bank];
    if (mode === 'offline') return 'unavailable';

    const outcome = mode === 'timeout-no-charge' ? 'no-charge' :
      mode === 'timeout-unknown' ? 'unknown' : 'charged';
    const write = this.events.insertOne({ ...attempt, bank, outcome, at: new Date() });
    this.pendingWrites?.add(write);
    try {
      await write;
    } finally {
      this.pendingWrites?.delete(write);
    }
    if (mode === 'online') return 'charged';

    // The bank records its outcome but the caller never receives a reply.
    return new Promise<BankReply>(() => {});
  }

  async verify(bank: BankId, attemptId: string): Promise<BankOutcome> {
    const event = await this.events.findOne({ _id: attemptId, bank });
    // An absent record does not prove that a charge cannot still occur.
    return event?.outcome ?? 'unknown';
  }

  async drainWrites() {
    if (this.pendingWrites) await Promise.allSettled(this.pendingWrites);
  }
}

export async function withBankTimeout(operation: Promise<BankReply>, timeoutMs: number): Promise<BankReply> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<BankReply>(resolve => { timer = setTimeout(() => resolve('timeout'), timeoutMs); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
