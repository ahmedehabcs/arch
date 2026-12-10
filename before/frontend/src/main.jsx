import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const modes = {
  online: 'Online',
  offline: 'Offline',
  'timeout-charged': 'Timeout after charge',
  'timeout-no-charge': 'Timeout before charge',
  'timeout-unknown': 'Timeout, outcome unknown',
};
const bankNames = { atlas: 'Atlas Bank', delta: 'Delta Bank', nile: 'Nile Bank' };
const money = new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP' });
const time = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium' });
const newReference = () => `order-${crypto.randomUUID().slice(0, 8)}`;

async function api(path, method = 'GET', body) {
  const response = await fetch(`/api/${path}`, {
    method,
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'Request failed.');
  return data;
}

function App() {
  const [version, setVersion] = useState(null);
  const [resetDatabase, setResetDatabase] = useState(null);
  const [shopId, setShopId] = useState('demo-shop');
  const [reference, setReference] = useState(newReference);
  const [amount, setAmount] = useState('150.00');
  const [method, setMethod] = useState('card');
  const [banks, setBanks] = useState([]);
  const [payments, setPayments] = useState([]);
  const [charges, setCharges] = useState(0);
  const [webhooks, setWebhooks] = useState({ mode: 'online', deliveries: [] });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const [health, bankList, history, chargeCount, webhookList] = await Promise.all([
      api('health'), api('demo/banks'), api('payments'), api('demo/charges'), api('demo/webhooks'),
    ]);
    setVersion(health.version);
    setResetDatabase(health.testResetEnabled ? health.databaseName : null);
    setBanks(bankList);
    setPayments(history);
    setCharges(chargeCount.count);
    setWebhooks(webhookList);
    return chargeCount.count;
  }, []);

  useEffect(() => {
    refresh().catch(problem => setError(problem.message));
  }, [refresh]);

  async function run(action) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await action();
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  async function resetTestData() {
    if (!window.confirm(`Clear all test payments and delivery history in ${resetDatabase}? This cannot be undone.`)) return;
    await run(async () => {
      const result = await api('demo/reset', 'POST', { confirmed: true });
      setMessage(result.message);
      setReference(newReference());
      await refresh();
    });
  }

  async function submit(copies) {
    await run(async () => {
      const priorCharges = (await api('demo/charges')).count;
      const payload = { shopId, reference, amountCents: Math.round(Number(amount) * 100), method };
      const responses = await Promise.allSettled(
        Array.from({ length: copies }, () => api('payments', 'POST', payload)),
      );
      const newCharges = (await refresh()) - priorCharges;
      const accepted = responses.filter(response => response.status === 'fulfilled');
      const labels = [...new Set(accepted.map(response => response.value.status))];
      setMessage(`${copies} ${copies === 1 ? 'request' : 'requests'} · ${newCharges} new bank ${newCharges === 1 ? 'charge' : 'charges'}${labels.length ? ` · ${labels.join(', ')}` : ''}`);
      const rejected = responses.find(response => response.status === 'rejected');
      if (rejected) throw rejected.reason;
    });
  }

  return (
    <>
      <header className="header">
        <div className="container header-inner">
          <div className="brand">Shop Payments</div>
          {version && <span className="version">{version === 'before' ? 'Before tactics' : 'After tactics'}</span>}
        </div>
      </header>
      <main className="container">
        <div className="intro">
          <h1>Payment console</h1>
          <p>Run a simulated checkout and see how each bank responds.</p>
        </div>
        <div className="layout">
          <section className="panel checkout" aria-labelledby="checkout-heading">
            <h2 id="checkout-heading">Checkout</h2>
            <form onSubmit={event => {
              event.preventDefault();
              submit(event.nativeEvent.submitter?.value === 'repeat' ? 10 : 1);
            }}>
              <div className="fields">
                <label>Shop ID
                  <input value={shopId} onChange={event => setShopId(event.target.value)}
                    pattern="[A-Za-z0-9][A-Za-z0-9_\-]{0,63}" required />
                </label>
                <label>Amount (EGP)
                  <input type="number" min="0.01" max="10000" step="0.01" value={amount}
                    onChange={event => setAmount(event.target.value)} required />
                </label>
                <label>Payment method
                  <select value={method} onChange={event => setMethod(event.target.value)}>
                    <option value="card">Simulated card</option><option value="wallet">Simulated wallet</option>
                  </select>
                </label>
                <label>Payment reference
                  <input value={reference} onChange={event => setReference(event.target.value)}
                    pattern="[A-Za-z0-9][A-Za-z0-9_\-]{0,63}" required />
                </label>
              </div>
              <div className="actions">
                <button className="primary" disabled={busy}>Send payment</button>
                <button value="repeat" disabled={busy}>Send 10 repeats</button>
                <button type="button" className="text-button" onClick={() => setReference(newReference())}
                  disabled={busy}>New reference</button>
                {resetDatabase && <button type="button" className="reset-button" onClick={resetTestData}
                  disabled={busy}>Reset Test Data</button>}
              </div>
            </form>
            {(message || error) && (
              <div className="feedback">
                {message && <div role="status">{message}</div>}
                {error && <div role="alert">{error}</div>}
              </div>
            )}
          </section>
          <section className="panel" aria-labelledby="bank-heading">
            <h2 id="bank-heading">Bank simulation</h2>
            <div className="bank-list">
              {banks.map((bank, index) => (
                <label className="bank" key={bank.id}>
                  <span><span className={`dot ${bank.mode}`} />{bankNames[bank.id]}
                    {index === 0 && <small>Primary</small>}
                  </span>
                  <select aria-label={`${bankNames[bank.id]} mode`} value={bank.mode} disabled={busy}
                    onChange={event => {
                      const mode = event.target.value;
                      run(async () => setBanks(await api(`demo/banks/${bank.id}`, 'PATCH', { mode })));
                    }}>
                    {Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </section>
        </div>
        <section className="panel history" aria-labelledby="history-heading">
          <div className="section-heading">
            <div><h2 id="history-heading">Transaction history</h2><p>{charges} recorded bank {charges === 1 ? 'charge' : 'charges'}</p></div>
            <button onClick={() => run(refresh)} disabled={busy}>Refresh</button>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Time</th><th>Reference</th><th>Amount</th><th>Method</th><th>Status</th><th>Bank attempts</th></tr></thead>
              <tbody>{payments.length ? payments.map(payment => (
                <tr key={payment._id}>
                  <td>{time.format(new Date(payment.createdAt))}</td>
                  <td className="reference">{payment.reference ?? payment._id.slice(0, 8)}</td>
                  <td>{money.format(payment.amountCents / 100)}</td>
                  <td className="capitalize">{payment.method}</td>
                  <td><span className={`status ${payment.status}`}>{payment.status}</span></td>
                  <td>{payment.attempts.map(attempt => bankNames[attempt.bank]).join(' → ') || 'Awaiting bank'}</td>
                </tr>
              )) : <tr><td colSpan={6} className="empty">No transactions yet.</td></tr>}</tbody>
            </table>
          </div>
        </section>
        <section className="panel webhooks" aria-labelledby="webhook-heading">
          <div className="section-heading">
            <div><h2 id="webhook-heading">Shop webhooks</h2><p>Latest simulated delivery outcomes</p></div>
            <select aria-label="Shop webhook mode" value={webhooks.mode} disabled={busy} onChange={event => {
              const mode = event.target.value;
              run(async () => {
                await api('demo/webhooks', 'PATCH', { mode });
                await refresh();
              });
            }}>
              <option value="online">Shop online</option><option value="slow">Shop slow</option><option value="offline">Shop offline</option>
            </select>
          </div>
          <ul className="deliveries">
            {webhooks.deliveries.slice(0, 4).map(delivery => (
              <li key={delivery._id}>{time.format(new Date(delivery.at))} · Payment {delivery.paymentId.slice(0, 8)} · {delivery.delivery}</li>
            ))}
            {!webhooks.deliveries.length && <li>No deliveries yet.</li>}
          </ul>
        </section>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
