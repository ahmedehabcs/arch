import type { Collection } from 'mongodb';
import { setTimeout as wait } from 'node:timers/promises';

export const webhookModes = ['online', 'slow', 'offline'] as const;
type WebhookMode = typeof webhookModes[number];

export interface WebhookEvent {
  paymentId: string;
  paymentStatus: string;
  delivery: 'delivered' | 'timed-out' | 'unavailable';
  at: Date;
}

export class Webhooks {
  mode: WebhookMode = 'online';
  private pending = new Set<Promise<void>>();
  private events: Collection<WebhookEvent>;

  constructor(events: Collection<WebhookEvent>) {
    this.events = events;
  }

  notify(paymentId: string, paymentStatus: string) {
    const mode = this.mode;
    const task = this.deliver(paymentId, paymentStatus, mode)
      .catch(() => { console.error('Could not record simulated webhook delivery'); })
      .finally(() => { this.pending.delete(task); });
    this.pending.add(task);
  }

  private async deliver(paymentId: string, paymentStatus: string, mode: WebhookMode) {
    if (mode === 'slow') await wait(250);
    const delivery = mode === 'slow' ? 'timed-out' : mode === 'offline' ? 'unavailable' : 'delivered';
    await this.events.insertOne({ paymentId, paymentStatus, delivery, at: new Date() });
  }

  async drain() {
    await Promise.all(this.pending);
  }
}
