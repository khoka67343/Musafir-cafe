// Checkout form validation, shared by the website (instant messages) and the
// order server (authoritative). Returns { value, errors } where errors is
// { field: message } and value is the cleaned data the server stores.
import { ORDER_TYPES, PAYMENT_METHODS } from '../config/restaurant.js';

const CONTROL = /[\u0000-\u001f\u007f<>]/;

// Bangladesh mobile numbers: 01[3-9] + 8 digits, optionally written with +88 / 88.
export function normalizeBdPhone(input) {
  const digits = String(input ?? '').replace(/[\s()-]/g, '');
  const local = digits.replace(/^\+?88(?=01)/, '');
  return /^01[3-9]\d{8}$/.test(local) ? local : null;
}

const text = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const multiline = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').trim() : '');

// Minutes since midnight in the restaurant's timezone, and its weekday (0 = Sunday).
function localParts(date, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(date).map((p) => [p.type, p.value])
  );
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { day, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

export function isWithinHours(date, settings) {
  if (!settings.hours) return true; // hours not configured
  const { day, minutes } = localParts(date, settings.timezone);
  const span = settings.hours[day];
  if (!span) return false;
  const [open, close] = span.map(toMin);
  return close > open ? minutes >= open && minutes <= close : minutes >= open || minutes <= close; // past midnight
}

export function validatePickupTime(raw, settings, nowDate = new Date()) {
  if (raw === 'ASAP' || raw === '' || raw == null) {
    if (settings.hours && !isWithinHours(nowDate, settings)) return { error: 'We are closed right now. Please choose a pickup time.' };
    return { value: null };
  }
  const t = new Date(raw);
  if (typeof raw !== 'string' || Number.isNaN(t.getTime())) return { error: 'Choose a valid pickup time.' };
  const cfg = settings.orderTypes.TAKEAWAY;
  const earliest = nowDate.getTime() + (cfg.minLeadMinutes ?? 15) * 60000 - 60000; // 1 min grace
  const latest = nowDate.getTime() + ((cfg.maxDaysAhead ?? 1) + 1) * 86400000;
  if (t.getTime() < earliest) return { error: `Pickup must be at least ${cfg.minLeadMinutes ?? 15} minutes from now.` };
  if (t.getTime() > latest) return { error: 'Choose a pickup time today or tomorrow.' };
  if (!isWithinHours(t, settings)) return { error: 'That time is outside our opening hours.' };
  return { value: t.toISOString() };
}

export function validateCheckout(input, settings, nowDate = new Date()) {
  const errors = {};
  const value = {};
  const data = input && typeof input === 'object' ? input : {};

  const name = text(data.name);
  if (!name) errors.name = 'Enter your name.';
  else if (name.length < 2 || name.length > 80 || CONTROL.test(name)) errors.name = 'Enter a name between 2 and 80 characters.';
  else value.name = name;

  const phone = normalizeBdPhone(data.phone);
  if (!text(data.phone)) errors.phone = 'Enter your mobile number.';
  else if (!phone) errors.phone = 'Enter a Bangladesh mobile number, like 01712 345678.';
  else value.phone = phone;

  const type = data.orderType;
  if (!ORDER_TYPES.includes(type)) errors.orderType = 'Choose dine-in, takeaway or delivery.';
  else if (!settings.orderTypes[type]?.enabled) errors.orderType = type === 'DELIVERY' ? 'Delivery is not available yet.' : 'That order type is not available right now.';
  else value.orderType = type;

  if (value.orderType === 'DINE_IN') {
    const table = text(data.tableNumber);
    const tables = settings.orderTypes.DINE_IN.tables;
    if (!table) errors.tableNumber = 'Enter your table number.';
    else if (Array.isArray(tables) && tables.length ? !tables.includes(table) : !/^[A-Za-z0-9 -]{1,12}$/.test(table)) errors.tableNumber = 'Choose a valid table number.';
    else value.tableNumber = table;
  }

  if (value.orderType === 'TAKEAWAY') {
    const r = validatePickupTime(data.pickupTime, settings, nowDate);
    if (r.error) errors.pickupTime = r.error;
    else value.pickupTime = r.value;
  }

  if (value.orderType === 'DELIVERY') {
    const address = multiline(data.address);
    if (!address) errors.address = 'Enter your full delivery address.';
    else if (address.length < 10 || address.length > 240 || /[<>]/.test(address)) errors.address = 'Enter a full address: house, road and landmark (10 to 240 characters).';
    else value.address = address;

    const area = text(data.area);
    const areas = settings.orderTypes.DELIVERY.areas;
    if (!area) errors.area = 'Enter your area.';
    else if (Array.isArray(areas) && areas.length ? !areas.includes(area) : area.length < 2 || area.length > 60 || CONTROL.test(area)) errors.area = 'Choose an area we deliver to.';
    else value.area = area;
  }

  const note = multiline(data.instructions);
  if (note.length > 300 || /[<>]/.test(note)) errors.instructions = 'Keep instructions under 300 characters, without < or >.';
  else value.instructions = note || null;

  const method = data.paymentMethod;
  if (!PAYMENT_METHODS.includes(method)) errors.paymentMethod = 'Choose how you would like to pay.';
  else if (!settings.payments?.[method]?.enabled) errors.paymentMethod = 'That payment method is not available.';
  else value.paymentMethod = method;

  return { value, errors };
}
