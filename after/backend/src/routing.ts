import { bankIds } from './banks.ts';
import type { BankId } from './banks.ts';
import type { Attempt, PaymentStatus } from './payments.ts';

type Verify = (bank: BankId, attemptId: string) => Promise<'charged' | 'no-charge' | 'unknown'>;

export async function routePayment(
  attempt: (bank: BankId) => Promise<Attempt>,
  verify: Verify,
): Promise<{ status: PaymentStatus; attempts: Attempt[] }> {
  const attempts: Attempt[] = [];

  for (const bank of bankIds) {
    const current = await attempt(bank);
    attempts.push(current);
    if (current.result === 'charged') return { status: 'succeeded', attempts };
    if (current.result === 'unavailable') continue;

    const verified = await verify(bank, current.id);
    if (verified === 'charged') {
      current.result = 'verified-charged';
      return { status: 'succeeded', attempts };
    }
    if (verified === 'no-charge') {
      current.result = 'verified-no-charge';
      continue;
    }
    current.result = 'unknown';
    return { status: 'pending', attempts };
  }

  return { status: 'failed', attempts };
}
