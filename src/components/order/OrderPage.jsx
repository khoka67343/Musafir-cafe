import { useCallback, useEffect, useRef, useState } from 'react';
import { formatPrice } from '../../config/ordering.js';
import { orderStatusLabels, orderTypeLabels, paymentMethodLabels, paymentStatusLabels } from '../../config/restaurant.js';
import { ApiError, fetchOrder, fetchSettings, latestOrderNumber, rememberOrder, retryOrderPayment, tokenFor, trackingLink } from '../../lib/api.js';
import Logo from '../Logo.jsx';
import TotalsList from './TotalsList.jsx';
import { confirm } from '../../motion/motion.js';

const FLOW = ['RECEIVED', 'CONFIRMED', 'PREPARING', 'READY', 'COMPLETED'];
const stepCopy = {
  RECEIVED: 'We have your order.',
  CONFIRMED: 'The kitchen accepted it.',
  PREPARING: 'Your food is being made.',
  READY: 'Ready to serve or collect.',
  COMPLETED: 'Enjoy your meal.',
};
const POLL_MS = 20_000;
const tf = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: 'numeric', minute: '2-digit', hour12: true });
const dtf = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

// Route: #order/<number>, #order/<number>/<token> (shared link), #order/latest
export default function OrderPage({ route, onExit }) {
  const [parts] = useState(() => route.split('/'));
  const number = parts[0] === 'latest' ? latestOrderNumber() : parts[0];
  // A token in a shared link is tried first, then the one saved on this device.
  // A link token is only saved once the server has accepted it, so a mistyped
  // link can never overwrite a working one.
  const [candidates] = useState(() => [...new Set([parts[1], number ? tokenFor(number) : null].filter(Boolean))]);
  const [token, setToken] = useState(candidates[0] ?? null);
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  const [checkedAt, setCheckedAt] = useState(null);
  const [loading, setLoading] = useState(false);
  const [justPlaced] = useState(() => { try { return sessionStorage.getItem('musafir:just-placed') === number; } catch { return false; } });

  // Tidy the address bar: the token stays on this device, not in the visible URL.
  useEffect(() => {
    if (number && (parts[1] || parts[0] === 'latest')) window.history.replaceState(null, '', `#order/${number}`);
    try { if (justPlaced) sessionStorage.removeItem('musafir:just-placed'); } catch { /* blocked */ }
    window.scrollTo(0, 0);
    document.getElementById('order-title')?.focus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    if (!number || !token) return;
    setLoading(true);
    try {
      const res = await fetchOrder(number, token);
      if (token === parts[1]) rememberOrder(number, token);
      setOrder(res.order);
      setError(null);
      setCheckedAt(new Date());
    } catch (err) {
      const next = candidates[candidates.indexOf(token) + 1];
      if (err instanceof ApiError && err.status === 404 && next) { setToken(next); return; }
      setError(err instanceof ApiError && err.status === 404 ? 'notfound' : err.message);
    } finally { setLoading(false); }
  }, [number, token, candidates, parts]);

  useEffect(() => { load(); }, [load]);

  // A just-placed order gets one confirmation moment the first time it appears.
  const heroRef = useRef(null);
  const celebrated = useRef(false);
  useEffect(() => {
    if (!order || !justPlaced || celebrated.current) return;
    celebrated.current = true;
    confirm(heroRef.current);
  }, [order, justPlaced]);

  // Re-read the real status from the server while the page is open (no simulated progress).
  const finished = order && ['COMPLETED', 'CANCELLED'].includes(order.orderStatus) && order.paymentStatus !== 'PENDING';
  useEffect(() => {
    if (!order || finished) return undefined;
    const id = setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [order, finished, load]);

  const header = (
    <header className="op-top wrap">
      <Logo href="#" />
      <button type="button" className="mb-back" onClick={onExit}>Back to website</button>
    </header>
  );

  if (!number || !token || error === 'notfound') {
    return (
      <div className="op">
        {header}
        <main className="op-main wrap op-checkout">
          <h1 id="order-title" tabIndex={-1}>We could not open that order</h1>
          <p className="op-lede">
            {!number ? 'There is no order saved on this device yet.'
              : 'Open the tracking link from the device you ordered on, or the full link you were sent. Order numbers alone are not enough, to keep your details private.'}
          </p>
          <div className="op-actions"><a className="btn" href="#menu-book">Open the menu</a></div>
        </main>
      </div>
    );
  }

  return (
    <div className="op od">
      {header}
      <main className="op-main wrap">
        {!order && !error && <p className="co-loading" role="status">Loading your order…</p>}
        {!order && error && (
          <div className="co-banner co-banner--error" role="alert"><p>{error}</p><button type="button" className="btn btn--ghost" onClick={load}>Try again</button></div>
        )}
        {order && (
          <>
            <section className="od-hero" ref={heroRef}>
              <p className="od-kicker">{justPlaced ? 'Thank you' : 'Order'} · {orderTypeLabels[order.orderType]}</p>
              <h1 id="order-title" tabIndex={-1}>{justPlaced ? 'Your order is in' : 'Your order'}</h1>
              <p className="od-number">Order number <strong>{order.orderNumber}</strong></p>
              <p className="od-placed">Placed {dtf.format(new Date(order.createdAt))}</p>
              {order.estimatedReadyAt && order.orderStatus !== 'READY' && (
                <p className="od-eta">Estimated ready around <strong>{tf.format(new Date(order.estimatedReadyAt))}</strong></p>
              )}
            </section>

            <div className="od-grid">
              <div className="od-main">
                <PaymentPanel order={order} token={token} onChanged={setOrder} />

                <section className="co-card od-track" aria-labelledby="od-track-h">
                  <div className="od-track-head">
                    <h2 id="od-track-h" className="co-h2">Order status</h2>
                    <button type="button" className="link-btn" onClick={load} disabled={loading}>{loading ? 'Checking…' : 'Refresh'}</button>
                  </div>
                  <Timeline order={order} />
                  <p className="co-fine" aria-live="polite">
                    {checkedAt && `Last checked ${tf.format(checkedAt)}.`} {!finished && 'This page checks again every 20 seconds while it is open.'}
                  </p>
                </section>

                <section className="co-card" aria-labelledby="od-det-h">
                  <h2 id="od-det-h" className="co-h2">Details</h2>
                  <dl className="od-dl">
                    <div><dt>Name</dt><dd>{order.customer.name}</dd></div>
                    <div><dt>Mobile</dt><dd>{order.customer.phone}</dd></div>
                    <div><dt>Order type</dt><dd>{orderTypeLabels[order.orderType]}</dd></div>
                    {order.tableNumber && <div><dt>Table</dt><dd>{order.tableNumber}</dd></div>}
                    {order.orderType === 'TAKEAWAY' && <div><dt>Pickup</dt><dd>{order.pickupTime ? dtf.format(new Date(order.pickupTime)) : 'As soon as possible'}</dd></div>}
                    {order.deliveryAddress && <div><dt>Deliver to</dt><dd>{order.deliveryAddress}, {order.deliveryArea}</dd></div>}
                    {order.instructions && <div><dt>Instructions</dt><dd>{order.instructions}</dd></div>}
                  </dl>
                </section>
              </div>

              <aside className="od-side">
                <section className="co-card" aria-labelledby="od-items-h">
                  <h2 id="od-items-h" className="co-h2 co-h2--side">Order summary</h2>
                  <ul className="co-items">
                    {order.items.map((it, i) => (
                      <li key={i}>
                        <span className="co-item-qty">{it.quantity}×</span>
                        <span className="co-item-main">
                          <span className="co-item-name">{it.productName}</span>
                          {it.options.length > 0 && <span className="co-item-opts">{it.options.map((o) => o.optionName).join(' · ')}</span>}
                          <span className="co-item-unit">{formatPrice(it.unitPrice)} each</span>
                        </span>
                        <span className="co-item-total">{formatPrice(it.lineTotal)}</span>
                      </li>
                    ))}
                  </ul>
                  <TotalsList totals={order.totals} final showDelivery={order.orderType === 'DELIVERY'} />
                </section>

                <section className="co-card od-help" aria-labelledby="od-help-h">
                  <h2 id="od-help-h" className="co-h2 co-h2--side">Need help?</h2>
                  {order.contact?.phone || order.contact?.email ? (
                    <p>
                      {order.contact.phone && <>Call <a href={`tel:${order.contact.phone.replace(/\s/g, '')}`}>{order.contact.phone}</a>. </>}
                      {order.contact.email && <>Email <a href={`mailto:${order.contact.email}`}>{order.contact.email}</a>.</>}
                    </p>
                  ) : (
                    <p className="od-placeholder">Restaurant contact details will appear here once the owner adds them.</p>
                  )}
                  <p>Quote your order number <strong>{order.orderNumber}</strong>.</p>
                  <CopyLink number={order.orderNumber} token={token} />
                </section>
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function PaymentPanel({ order, token, onChanged }) {
  const [methods, setMethods] = useState(null);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const status = order.paymentStatus;
  const method = paymentMethodLabels[order.paymentMethod];

  useEffect(() => {
    if (!order.canRetryPayment || methods) return;
    fetchSettings().then((s) => setMethods(s.paymentMethods.filter((m) => m.available))).catch(() => setMethods([]));
  }, [order.canRetryPayment, methods]);

  const retry = async () => {
    if (!choice) { setMsg('Choose how you would like to pay.'); return; }
    setBusy(true);
    setMsg(null);
    try {
      const res = await retryOrderPayment(order.orderNumber, token, choice);
      if (res.next?.type === 'redirect') { window.location.assign(res.next.url); return; }
      onChanged(res.order);
      setBusy(false);
    } catch (err) { setBusy(false); setMsg(err.message); }
  };

  let text;
  if (status === 'PAID') text = order.paymentMethod === 'CASH' ? 'Cash received. Thank you.' : `Paid with ${method}. The payment was confirmed by ${order.paymentTestMode ? 'the test gateway' : 'the payment provider'}.`;
  else if (status === 'PENDING' && order.paymentMethod === 'CASH') {
    text = order.orderType === 'DELIVERY' ? 'Pay the rider in cash when your order arrives.'
      : order.orderType === 'TAKEAWAY' ? 'Pay in cash when you collect your order.' : 'Pay in cash at your table or the counter.';
  } else if (status === 'PENDING') text = `Waiting for ${method} to confirm your payment. If you already approved it, this updates as soon as ${method} confirms it to us.`;
  else if (status === 'FAILED') text = order.paymentFailureReason || 'The payment did not go through. No money was taken by us for this attempt.';
  else if (status === 'CANCELLED') text = 'The payment was cancelled. Your order is saved — choose how to pay below.';
  else if (status === 'REFUNDED') text = 'This payment was refunded.';

  return (
    <section className={`co-card od-pay od-pay--${status.toLowerCase()}`} aria-labelledby="od-pay-h">
      <div className="od-pay-head">
        <h2 id="od-pay-h" className="co-h2">Payment</h2>
        <span className={`od-badge od-badge--${status.toLowerCase()}`}>{paymentStatusLabels[status]}</span>
      </div>
      <p className="od-pay-method">{order.paymentMethod === 'CASH' ? 'Cash' : method}{order.paymentTestMode && <span className="co-pm-test">Test mode</span>} · {formatPrice(order.totals.total)}</p>
      <p>{text}</p>
      {order.canRetryPayment && (
        <div className="od-retry">
          <p className="od-retry-h">Try again with</p>
          {methods === null ? <p className="co-fine">Loading payment methods…</p> : (
            <div className="od-retry-opts" role="radiogroup" aria-label="Payment method">
              {methods.map((m) => (
                <label key={m.method} className={`od-chip ${choice === m.method ? 'is-on' : ''}`}>
                  <input type="radio" name="retry-method" value={m.method} checked={choice === m.method} onChange={() => setChoice(m.method)} />
                  {m.method === 'CASH' ? (order.orderType === 'DELIVERY' ? 'Cash on delivery' : 'Cash') : m.label}{m.testMode ? ' (test)' : ''}
                </label>
              ))}
            </div>
          )}
          {msg && <p className="co-err" role="alert">{msg}</p>}
          <button type="button" className="btn" onClick={retry} disabled={busy}>{busy ? 'One moment…' : choice && choice !== 'CASH' ? 'Continue to payment' : 'Use this method'}</button>
        </div>
      )}
    </section>
  );
}

function Timeline({ order }) {
  const cancelled = order.orderStatus === 'CANCELLED';
  const at = Object.fromEntries(order.statusHistory.map((h) => [h.status, h.at]));
  const current = cancelled ? -1 : FLOW.indexOf(order.orderStatus);
  return (
    <>
      {cancelled && <p className="od-cancelled" role="status">This order was cancelled{at.CANCELLED ? ` at ${tf.format(new Date(at.CANCELLED))}` : ''}.</p>}
      <ol className={`od-steps ${cancelled ? 'is-cancelled' : ''}`}>
        {FLOW.map((s, i) => {
          const state = i < current ? 'done' : i === current ? 'current' : 'todo';
          return (
            <li key={s} className={`od-step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
              <span className="od-dot" aria-hidden="true" />
              <span className="od-step-name">{orderStatusLabels[s]}</span>
              <span className="od-step-note">
                {at[s] ? tf.format(new Date(at[s])) : state === 'todo' ? '' : ''}
                {state === 'current' && <span className="visually-hidden"> (current step)</span>}
              </span>
              {state === 'current' && <span className="od-step-copy">{stepCopy[s]}</span>}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function CopyLink({ number, token }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(trackingLink(number, token));
      setCopied(true);
      timer.current = setTimeout(() => setCopied(false), 2500);
    } catch { setCopied(false); }
  };
  return (
    <button type="button" className="btn btn--ghost od-copy" onClick={copy}>
      {copied ? 'Tracking link copied' : 'Copy tracking link'}
    </button>
  );
}
