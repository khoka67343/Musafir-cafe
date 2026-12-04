import { site } from '../../config/site.js';
import { formatPrice } from '../../config/ordering.js';
import { bookSettings, menuSections, statusLabels, welcomePhoto, sectionPageIndex } from '../../data/menuBook.js';

// Unsplash serves resized, auto-format (WebP/AVIF) images; thumbnails are requested at 2x display size.
export const bookImg = (id, w, h = w) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&h=${h}&q=70`;

function Mark({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M16 41 Q32 12 48 41" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 4" strokeLinecap="round" />
      <circle cx="48" cy="41" r="3" fill="currentColor" />
    </svg>
  );
}

function Folio({ number }) {
  return number ? <p className="bk-folio" aria-label={`Page ${number}`}>{number}</p> : null;
}

function Cover({ onOpen }) {
  return (
    <div className="bk-cover">
      <div className="bk-cover-frame">
        <Mark className="bk-cover-mark" />
        <p className="bk-cover-brand">{site.brand}</p>
        <span className="bk-cover-rule" aria-hidden="true" />
        <p className="bk-cover-title">{bookSettings.title}</p>
        <button type="button" className="bk-open" onClick={onOpen}>Explore Our Menu</button>
      </div>
    </div>
  );
}

function Contents({ onGo }) {
  return (
    <div className="bk-paper bk-contents">
      <p className="bk-kicker">{site.brand}</p>
      <h2 className="bk-h2">Contents</h2>
      <ol className="bk-toc">
        <li><span>Welcome</span><span className="bk-toc-dots" aria-hidden="true" /><span>1</span></li>
        {menuSections.map((s, i) => (
          <li key={s.id}>
            <button type="button" className="bk-toc-link" onClick={() => onGo(sectionPageIndex(s.id))}>{s.title}</button>
            <span className="bk-toc-dots" aria-hidden="true" />
            <span>{2 + i * 2}</span>
          </li>
        ))}
        <li><span>Thank you</span><span className="bk-toc-dots" aria-hidden="true" /><span>{2 + menuSections.length * 2}</span></li>
      </ol>
      <p className="bk-hint">Tap or drag a page edge, swipe, or use the arrow keys to turn the page.</p>
    </div>
  );
}

function Welcome({ number, eager }) {
  return (
    <div className="bk-paper bk-welcome">
      <h2 className="bk-h2">Welcome to {site.brand}</h2>
      <img className="bk-welcome-img" src={bookImg(welcomePhoto.photo, 640, 420)} alt={welcomePhoto.alt} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      <p className="bk-lede">Musafir means traveller. Whoever you are and wherever you are headed, pull up a chair.</p>
      <p className="bk-body">
        Our kitchen is built around a wood-fired oven and a slow coffee bar. Pizzas, burgers, pasta, chicken and
        sweet things, all made to order. Ask us about allergens or anything you would like changed.
      </p>
      <Folio number={number} />
    </div>
  );
}

function Item({ item, eager, onCustomize }) {
  const soldOut = item.status === 'sold-out';
  return (
    <li className={`bk-item ${soldOut ? 'is-sold-out' : ''}`}>
      <img
        className="bk-item-img"
        src={bookImg(item.photo, 200)}
        alt={item.alt}
        width="200"
        height="200"
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
      />
      <div className="bk-item-body">
        <p className="bk-item-line">
          <span className="bk-item-name">{item.name}</span>
          <span className="bk-dots" aria-hidden="true" />
          <span className="bk-item-price">{formatPrice(item.price)}</span>
        </p>
        <p className="bk-item-desc">{item.description}</p>
        <p className="bk-item-meta">
          {item.status && statusLabels[item.status] && (
            <span className={`bk-status bk-status--${item.status}`}>{statusLabels[item.status]}</span>
          )}
          {item.tags?.includes('vegetarian') && <span className="bk-tag bk-tag--veg">Vegetarian</span>}
          {item.tags?.includes('spicy') && <span className="bk-tag bk-tag--hot">Spicy</span>}
          {item.tags?.includes('signature') && <span className="bk-tag">House favourite</span>}
        </p>
        {/* Plain-text <button>: the page-flip engine ignores presses that land directly on a button. */}
        <button type="button" className="bk-add" onClick={() => onCustomize(item.id)} disabled={soldOut} aria-label={soldOut ? `${item.name} is sold out` : `Customize and add ${item.name}`}>
          {soldOut ? 'Sold out' : 'Customize & Add'}
        </button>
      </div>
    </li>
  );
}

function FoodPage({ page, eager, onCustomize }) {
  const { section, side, items, number } = page;
  const isLeft = side === 'left';
  const subHeading = isLeft ? section.leftHeading : section.rightHeading;
  return (
    <div className={`bk-paper bk-food bk-food--${side}`}>
      <header className="bk-food-head">
        {isLeft ? (
          <>
            <h2 className="bk-h2">{section.title}</h2>
            <p className="bk-food-intro">{section.intro}</p>
          </>
        ) : (
          <p className="bk-kicker">{section.title}</p>
        )}
        {subHeading && <h3 className="bk-h3">{subHeading}</h3>}
      </header>
      <ul className="bk-items">
        {items.map((item) => <Item key={item.id} item={item} eager={eager} onCustomize={onCustomize} />)}
      </ul>
      <Folio number={number} />
    </div>
  );
}

function Thanks({ number, onClose }) {
  return (
    <div className="bk-paper bk-thanks">
      <Mark className="bk-thanks-mark" />
      <h2 className="bk-h2">Thank you</h2>
      <p className="bk-lede">Visit {site.brand} again. There is always a seat for a traveller.</p>
      <p className="bk-body">{site.address.line1}, {site.address.line2}<br />{site.phone}</p>
      <button type="button" className="bk-text-btn" onClick={onClose}>Back to website</button>
      <Folio number={number} />
    </div>
  );
}

function Info({ number }) {
  return (
    <div className="bk-paper bk-info">
      <h2 className="bk-h3">Good to know</h2>
      <ul className="bk-info-list">
        <li><span className="bk-tag bk-tag--veg">Vegetarian</span> No meat or fish.</li>
        <li><span className="bk-tag bk-tag--hot">Spicy</span> Brings some heat. Ask for it milder.</li>
        <li>Tell us about any allergies before you order. Our kitchen handles gluten, dairy, nuts and eggs.</li>
        {bookSettings.pricesAreDemo && <li className="bk-demo">Prices in this menu are demo values for preview only.</li>}
      </ul>
      <p className="bk-body bk-info-hours">
        {site.hours.map((h) => <span key={h.days}>{h.days}: {h.time}<br /></span>)}
      </p>
      <Folio number={number} />
    </div>
  );
}

function BackCover() {
  return (
    <div className="bk-cover bk-cover--back">
      <div className="bk-cover-frame">
        <Mark className="bk-cover-mark" />
        <p className="bk-cover-small">{site.brand}</p>
      </div>
    </div>
  );
}

export function renderBookPage(page, index, { current, onOpen, onGo, onClose, onCustomize }) {
  // Load images for pages near the reader eagerly; everything else stays lazy.
  const eager = Math.abs(index - current) <= 3;
  switch (page.kind) {
    case 'cover': return <Cover onOpen={onOpen} />;
    case 'contents': return <Contents onGo={onGo} />;
    case 'welcome': return <Welcome number={page.number} eager={eager} />;
    case 'food': return <FoodPage page={page} eager={eager} onCustomize={onCustomize} />;
    case 'thanks': return <Thanks number={page.number} onClose={onClose} />;
    case 'info': return <Info number={page.number} />;
    case 'back': return <BackCover />;
    default: return null;
  }
}
