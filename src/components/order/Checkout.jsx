import { cloneElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useCart } from '../../state/CartContext.jsx';
import { formatPrice } from '../../config/ordering.js';
import { orderTypeLabels } from '../../config/restaurant.js';
import { quoteOrder } from '../../lib/orderPricing.js';
import { isWithinHours, validateCheckout } from '../../lib/checkoutValidation.js';
import { ApiError, fetchSettings, newIdempotencyKey, placeOrder, rememberOrder } from '../../lib/api.js';
import Logo from '../Logo.jsx';
import TotalsList from './TotalsList.jsx';

const DRAFT_KEY = 'musafir:checkout:draft';
const IDEM_KEY = 'musafir:checkout:key';
const emptyForm = { orderType: '', name: '', phone: '', tableNumber: '', pickupTime: 'ASAP', address: '', area: '', instructions: '', paymentMethod: '' };

const ss = {
  get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* blocked */ } },
  del(k) { try { sessionStorage.removeItem(k); } catch { /* blocked */ } },
};

const timeFmt = (tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true });
const dayFmt = (tz) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long' });

// Pickup slots every 15 minutes from now + lead time. Without configured hours we only
// offer the next 12 hours; with hours, slots outside them are left out.
function pickupSlots(settings) {
  const cfg = settings.orderTypes.TAKEAWAY;
  const step = 15 * 60000;
  const start = Math.ceil((Date.now() + (cfg.minLeadMinutes ?? 15) * 60000) / step) * step;
  const end = settings.hours ? Date.now() + ((cfg.maxDaysAhead ?? 1) + 1) * 86400000 : Date.now() + 12 * 3600000;
  const tf = timeFmt(settings.timezone);
  const df = dayFmt(settings.timezone);
  const today = df.format(new Date());
  const slots = [];
  for (let t = start; t <= end && slots.length < 120; t += step) {
    const d = new Date(t);
    if (!isWithinHours(d, settings)) continue;
    const day = df.format(d);
    slots.push({ value: d.toISOString(), label: `${day === today ? 'Today' : day} ${tf.format(d)}` });
  }
  return slots;
}

const methodCopy = {
  CASH: {
    DINE_IN: 'Pay at your table or the counter.',
    TAKEAWAY: 'Pay when you collect your order.',
    DELIVERY: 'Cash on delivery — pay the rider.',
    _: 'Pay in cash.',
  },
  BKASH: 'Approve the payment in bKash with your PIN. We never see your PIN.',
  NAGAD: 'Approve the payment in Nagad with your PIN.',
  ONLINE: 'Card, mobile banking or net banking on a secure payment page. Card details never reach us.',
};

export default function Checkout({ onExit }) {
  const { items, clearCart } = useCart();
  const [settings, setSettings] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [form, setForm] = useState(() => {
    try { return { ...emptyForm, ...JSON.parse(ss.get(DRAFT_KEY) || '{}') }; } catch { return emptyForm; }
  });
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [banner, setBanner] = useState(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  const uid = useId();

  const load = useCallback(() => {
    setLoadError(null);
    fetchSettings().then(setSettings).catch((e) => setLoadError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { window.scrollTo(0, 0); document.getElementById('checkout-title')?.focus(); }, []);

  // Pick the first available order type once settings arrive.
  useEffect(() => {
    if (!settings) return;
    setForm((f) => (f.orderType && settings.orderTypes[f.orderType]?.enabled ? f
      : { ...f, orderType: ['DINE_IN', 'TAKEAWAY', 'DELIVERY'].find((t) => settings.orderTypes[t]?.enabled) ?? '' }));
  }, [settings]);

  // Keep the draft through a refresh (this tab only).
  useEffect(() => { ss.set(DRAFT_KEY, JSON.stringify(form)); }, [form]);

  const rawItems = useMemo(() => items.map(({ productId, selectedOptions, quantity }) => ({ productId, selectedOptions, quantity })), [items]);
  const quote = useMemo(() => (settings ? quoteOrder(rawItems, settings, form.orderType || 'DINE_IN') : null), [settings, rawItems, form.orderType]);
  const clientErrors = useMemo(() => (settings ? validateCheckout(form, settings).errors : {}), [settings, form]);
  const slots = useMemo(() => (settings && form.orderType === 'TAKEAWAY' ? pickupSlots(settings) : []), [settings, form.orderType]);
  const methods = settings?.paymentMethods ?? [];
  const chosenMethod = methods.find((m) => m.method === form.paymentMethod);

  const errorFor = (field) => {
    if (serverErrors[field]) return serverErrors[field];
    return (submitted || touched[field]) ? clientErrors[field] : undefined;
  };

  const update = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setServerErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));
    setBanner(null);
  };
  const blur = (field) => setTouched((t) => ({ ...t, [field]: true }));

  // A chosen method that is no longer available is cleared.
  useEffect(() => {
    if (chosenMethod && !chosenMethod.available) update('paymentMethod', '');
  }, [chosenMethod]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    setBanner(null);
    const errs = { ...clientErrors };
    if (quote?.errors.length) errs.items = quote.errors[0];
    if (Object.keys(errs).length) {
      requestAnimationFrame(() => {
        const first = formRef.current?.querySelector('[aria-invalid="true"], .co-choice-group[data-invalid="true"] input');
        first?.focus();
        first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      if (errs.items) setBanner({ kind: 'error', text: errs.items });
      return;
    }
    let key = ss.get(IDEM_KEY);
    if (!key) { key = newIdempotencyKey(); ss.set(IDEM_KEY, key); }
    setBusy(true);
    try {
      const res = await placeOrder({ customer: form, items: rawItems }, key);
      const number = res.order.orderNumber;
      rememberOrder(number, res.token);
      ss.set('musafir:just-placed', number);
      ss.del(DRAFT_KEY);
      ss.del(IDEM_KEY);
      clearCart();
      if (res.next?.type === 'redirect') {
        setBanner({ kind: 'info', text: `Order ${number} received. Taking you to ${chosenMethod?.label ?? 'the payment page'}…` });
        window.location.assign(res.next.url);
      } else {
        window.location.hash = `order/${number}`;
      }
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.status === 422) {
        setServerErrors(err.fields);
        if (err.fields.items) setBanner({ kind: 'error', text: err.fields.items });
        else setBanner({ kind: 'error', text: err.message });
      } else if (err instanceof ApiError && err.status === 409) {
        ss.del(IDEM_KEY); // details changed after an earlier submit; the next try is a new checkout
        setBanner({ kind: 'error', text: err.message });
      } else {
        // Network or server error: the same key is kept, so trying again can never create a second order.
        setBanner({ kind: 'error', text: `${err.message} Your order was not lost — pressing Place order again is safe.` });
      }
    }
  };

  const header = (
    <header className="op-top wrap">
      <Logo href="#" />
      <button type="button" className="mb-back" onClick={onExit}>Back to website</button>
    </header>
  );

  if (items.length === 0) {
    return (
      <div className="op">
        {header}
        <main className="op-main wrap op-checkout">
          <h1 id="checkout-title" tabIndex={-1}>Checkout</h1>
          <div className="op-empty">
            <p>Your order is empty. Add something from the menu first.</p>
            <a className="btn" href="#menu-book">Open the menu</a>
          </div>
        </main>
      </div>
    );
  }

  const otEnabled = (t) => settings?.orderTypes[t]?.enabled;
  const payLabel = !form.paymentMethod || form.paymentMethod === 'CASH'
    ? 'Place order'
    : `Continue to ${chosenMethod?.label ?? 'payment'}`;

  return (
    <div className="op co">
      {header}
      <main className="op-main wrap">
        <h1 id="checkout-title" tabIndex={-1}>Checkout</h1>

        {loadError && (
          <div className="co-banner co-banner--error" role="alert">
            <p>Online ordering is unavailable right now. {loadError}</p>
            <button type="button" className="btn btn--ghost" onClick={load}>Try again</button>
          </div>
        )}
        {!settings && !loadError && <p className="co-loading" role="status">Loading checkout…</p>}

        {settings && quote && (
          <form className="co-grid" onSubmit={submit} noValidate ref={formRef}>
            <div className="co-main">
              {settings.testMode && (
                <p className="co-testmode" role="note"><strong>Test mode.</strong> Online payment methods use a simulated gateway. No real money moves.</p>
              )}

              {/* 1 — Order type */}
              <fieldset className="co-section co-choice-group" data-invalid={!!errorFor('orderType')}>
                <legend className="co-h2"><span className="co-step" aria-hidden="true">1</span>How would you like it?</legend>
                <div className="co-types" role="radiogroup" aria-describedby={errorFor('orderType') ? `${uid}-ot-err` : undefined}>
                  {['DINE_IN', 'TAKEAWAY', 'DELIVERY'].map((t) => (
                    <label key={t} className={`co-type ${form.orderType === t ? 'is-on' : ''} ${!otEnabled(t) ? 'is-off' : ''}`}>
                      <input type="radio" name="orderType" value={t} checked={form.orderType === t} disabled={!otEnabled(t)} onChange={() => update('orderType', t)} />
                      <TypeIcon type={t} />
                      <span className="co-type-name">{orderTypeLabels[t]}</span>
                      <span className="co-type-note">
                        {t === 'DINE_IN' && 'Order from your table'}
                        {t === 'TAKEAWAY' && 'Collect from the counter'}
                        {t === 'DELIVERY' && (otEnabled(t) ? `${formatPrice(settings.orderTypes.DELIVERY.fee)} delivery fee` : 'Not available yet')}
                      </span>
                    </label>
                  ))}
                </div>
                {errorFor('orderType') && <p id={`${uid}-ot-err`} className="co-err" role="alert">{errorFor('orderType')}</p>}
              </fieldset>

              {/* 2 — Details */}
              <fieldset className="co-section">
                <legend className="co-h2"><span className="co-step" aria-hidden="true">2</span>Your details</legend>
                <div className="co-fields">
                  <Field id={`${uid}-name`} label="Full name" error={errorFor('name')}>
                    <input id={`${uid}-name`} type="text" autoComplete="name" maxLength={80} value={form.name}
                      onChange={(e) => update('name', e.target.value)} onBlur={() => blur('name')} />
                  </Field>
                  <Field id={`${uid}-phone`} label="Mobile number" hint="Bangladesh mobile, e.g. 01712 345678" error={errorFor('phone')}>
                    <input id={`${uid}-phone`} type="tel" inputMode="tel" autoComplete="tel" maxLength={18} placeholder="01XXXXXXXXX" value={form.phone}
                      onChange={(e) => update('phone', e.target.value)} onBlur={() => blur('phone')} />
                  </Field>

                  {form.orderType === 'DINE_IN' && (
                    <Field id={`${uid}-table`} label="Table number" hint="It is on the stand at your table." error={errorFor('tableNumber')}>
                      {Array.isArray(settings.orderTypes.DINE_IN.tables) && settings.orderTypes.DINE_IN.tables.length ? (
                        <select id={`${uid}-table`} value={form.tableNumber} onChange={(e) => update('tableNumber', e.target.value)} onBlur={() => blur('tableNumber')}>
                          <option value="">Choose your table</option>
                          {settings.orderTypes.DINE_IN.tables.map((t) => <option key={t} value={t}>{t}</option>)}
                        </select>
                      ) : (
                        <input id={`${uid}-table`} type="text" maxLength={12} autoComplete="off" value={form.tableNumber}
                          onChange={(e) => update('tableNumber', e.target.value)} onBlur={() => blur('tableNumber')} />
                      )}
                    </Field>
                  )}

                  {form.orderType === 'TAKEAWAY' && (
                    <Field id={`${uid}-pickup`} label="Pickup time" error={errorFor('pickupTime')}>
                      <select id={`${uid}-pickup`} value={form.pickupTime} onChange={(e) => update('pickupTime', e.target.value)} onBlur={() => blur('pickupTime')}>
                        <option value="ASAP">As soon as possible{Number.isFinite(settings.prepTimeMinutes) && settings.prepTimeMinutes ? ` (about ${settings.prepTimeMinutes} min)` : ''}</option>
                        {slots.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </Field>
                  )}

                  {form.orderType === 'DELIVERY' && (
                    <>
                      <Field id={`${uid}-addr`} label="Full delivery address" hint="House, road, block and a landmark." error={errorFor('address')} wide>
                        <textarea id={`${uid}-addr`} rows={3} maxLength={240} autoComplete="street-address" value={form.address}
                          onChange={(e) => update('address', e.target.value)} onBlur={() => blur('address')} />
                      </Field>
                      <Field id={`${uid}-area`} label="Area" error={errorFor('area')}>
                        {settings.orderTypes.DELIVERY.areas?.length ? (
                          <select id={`${uid}-area`} value={form.area} onChange={(e) => update('area', e.target.value)} onBlur={() => blur('area')}>
                            <option value="">Choose your area</option>
                            {settings.orderTypes.DELIVERY.areas.map((a) => <option key={a} value={a}>{a}</option>)}
                          </select>
                        ) : (
                          <input id={`${uid}-area`} type="text" maxLength={60} autoComplete="address-level2" value={form.area}
                            onChange={(e) => update('area', e.target.value)} onBlur={() => blur('area')} />
                        )}
                      </Field>
                    </>
                  )}

                  <Field id={`${uid}-note`} label={form.orderType === 'DELIVERY' ? 'Delivery instructions' : 'Special instructions'} optional error={errorFor('instructions')} wide>
                    <textarea id={`${uid}-note`} rows={2} maxLength={300} value={form.instructions}
                      placeholder={form.orderType === 'DELIVERY' ? 'Gate code, floor, when to call…' : 'Allergies, no onions, extra napkins…'}
                      onChange={(e) => update('instructions', e.target.value)} onBlur={() => blur('instructions')} />
                  </Field>
                </div>
              </fieldset>

              {/* 3 — Payment */}
              <fieldset className="co-section co-choice-group" data-invalid={!!errorFor('paymentMethod')}>
                <legend className="co-h2"><span className="co-step" aria-hidden="true">3</span>Payment</legend>
                <div className="co-pay" role="radiogroup" aria-describedby={errorFor('paymentMethod') ? `${uid}-pm-err` : undefined}>
                  {methods.map((m) => {
                    const on = form.paymentMethod === m.method;
                    const copy = m.method === 'CASH' ? methodCopy.CASH[form.orderType] ?? methodCopy.CASH._ : methodCopy[m.method];
                    return (
                      <label key={m.method} className={`co-pm co-pm--${m.method.toLowerCase()} ${on ? 'is-on' : ''} ${!m.available ? 'is-off' : ''}`}>
                        <input type="radio" name="paymentMethod" value={m.method} checked={on} disabled={!m.available} onChange={() => update('paymentMethod', m.method)} />
                        <PayMark method={m.method} />
                        <span className="co-pm-body">
                          <span className="co-pm-name">
                            {m.method === 'CASH' && form.orderType === 'DELIVERY' ? 'Cash on delivery' : m.method === 'CASH' ? 'Cash at the restaurant' : m.label}
                            {m.testMode && <span className="co-pm-test">Test mode</span>}
                          </span>
                          <span className="co-pm-note">{m.available ? copy : m.reason}</span>
                        </span>
                        <span className="co-radio" aria-hidden="true" />
                      </label>
                    );
                  })}
                </div>
                {errorFor('paymentMethod') && <p id={`${uid}-pm-err`} className="co-err" role="alert">{errorFor('paymentMethod')}</p>}
                {chosenMethod && chosenMethod.method !== 'CASH' && (
                  <p className="co-fine">Your order is saved first. Then you go to {chosenMethod.label} to pay. It is marked paid only after {chosenMethod.testMode ? 'the test gateway' : 'the payment provider'} confirms it to us.</p>
                )}
              </fieldset>
            </div>

            {/* Summary */}
            <aside className="co-side" aria-labelledby={`${uid}-sum`}>
              <div className="co-card">
                <h2 id={`${uid}-sum`} className="co-h2 co-h2--side">Your order</h2>
                <ul className="co-items">
                  {quote.lines.map((l) => (
                    <li key={l.configurationKey}>
                      <span className="co-item-qty">{l.quantity}×</span>
                      <span className="co-item-main">
                        <span className="co-item-name">{l.productName}</span>
                        {l.options.length > 0 && <span className="co-item-opts">{l.options.map((o) => o.optionName).join(' · ')}</span>}
                        <span className="co-item-unit">{formatPrice(l.unitPrice)} each</span>
                      </span>
                      <span className="co-item-total">{formatPrice(l.lineTotal)}</span>
                    </li>
                  ))}
                </ul>
                <a className="link-btn co-edit" href="#order-summary">Edit order</a>
                <TotalsList totals={quote} final showDelivery={form.orderType === 'DELIVERY' && otEnabled('DELIVERY')} settings={settings} />
                {banner && <div className={`co-banner co-banner--${banner.kind}`} role={banner.kind === 'error' ? 'alert' : 'status'}><p>{banner.text}</p></div>}
                <button type="submit" className="btn co-submit" disabled={busy}>
                  {busy ? 'Placing your order…' : `${payLabel} · ${formatPrice(quote.total)}`}
                </button>
                {submitted && Object.keys(clientErrors).length > 0 && <p className="co-err co-err--center">Some details above still need attention.</p>}
                <p className="co-fine">Prices are checked again by the restaurant when you place the order.</p>
              </div>
            </aside>

            {/* Mobile: total and action always in reach */}
            <div className="co-bar" aria-hidden="true">
              <span><small>Total</small>{formatPrice(quote.total)}</span>
              <button type="button" tabIndex={-1} className="btn" disabled={busy} onClick={() => formRef.current?.requestSubmit()}>{busy ? 'Placing…' : payLabel}</button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}

function Field({ id, label, hint, error, optional, wide, children }) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const child = cloneElement(children, { 'aria-invalid': !!error || undefined, 'aria-describedby': [hintId, errId].filter(Boolean).join(' ') || undefined });
  return (
    <div className={`co-field ${wide ? 'co-field--wide' : ''} ${error ? 'is-invalid' : ''}`}>
      <label htmlFor={id}>{label}{optional && <span className="co-optional"> (optional)</span>}</label>
      {child}
      {hint && <p id={hintId} className="co-hint">{hint}</p>}
      {error && <p id={errId} className="co-err" role="alert">{error}</p>}
    </div>
  );
}

function TypeIcon({ type }) {
  return (
    <svg className="co-type-icon" viewBox="0 0 32 32" aria-hidden="true">
      {type === 'DINE_IN' && <><path d="M6 13h20M8 13v12M24 13v12M11 9c0-2 2-3 5-3s5 1 5 3" /><circle cx="16" cy="9" r="0.5" /></>}
      {type === 'TAKEAWAY' && <><path d="M8 11h16l-1.5 15h-13z" /><path d="M12 11V9a4 4 0 0 1 8 0v2" /></>}
      {type === 'DELIVERY' && <><path d="M4 21h3m4 0h9M20 21V11h-7v10" /><path d="M20 14h4l3 4v3h-3" /><circle cx="9" cy="22" r="2.5" /><circle cx="24" cy="22" r="2.5" /></>}
    </svg>
  );
}

// Neutral marks (not official logos): a monogram tile in each method's own colour.
function PayMark({ method }) {
  if (method === 'CASH') {
    return (
      <span className="co-pm-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32"><rect x="4" y="9" width="24" height="14" rx="2" /><circle cx="16" cy="16" r="3.5" /><path d="M8 13v6M24 13v6" /></svg>
      </span>
    );
  }
  if (method === 'ONLINE') {
    return (
      <span className="co-pm-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32"><rect x="4" y="8" width="24" height="16" rx="2.5" /><path d="M4 13h24M8 19h6" /></svg>
      </span>
    );
  }
  return <span className="co-pm-mark co-pm-mark--text" aria-hidden="true">{method === 'BKASH' ? 'b' : 'N'}</span>;
}
