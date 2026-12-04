import { useEffect, useState } from 'react';
import { nav, site } from '../config/site.js';
import Logo from './Logo.jsx';
import OrderButton from './OrderButton.jsx';
import CartButton from './order/CartButton.jsx';

export default function Nav() {
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState('home');

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: '-45% 0px -50% 0px' }
    );
    nav.forEach(({ id }) => { const el = document.getElementById(id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  return (
    <header className={`nav ${solid || open ? 'is-solid' : ''} ${open ? 'is-open' : ''}`}>
      <div className="nav-inner wrap">
        <Logo />
        <nav aria-label="Main">
          <ul className="nav-links" id="nav-links">
            {nav.map((item) => (
              <li key={item.id}>
                <a
                  href={item.href || `#${item.id}`}
                  aria-current={active === item.id ? 'true' : undefined}
                  onClick={() => setOpen(false)}
                >
                  {item.label}
                </a>
              </li>
            ))}
            <li className="nav-mobile-extra">
              <p>{site.address.line1}, {site.address.line2}</p>
              <a href={`tel:${site.phone.replace(/\s/g, '')}`}>{site.phone}</a>
            </li>
          </ul>
        </nav>
        <div className="nav-actions">
          <OrderButton />
          <CartButton />
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={open}
            aria-controls="nav-links"
            onClick={() => setOpen((v) => !v)}
          >
            <span className="visually-hidden">{open ? 'Close menu' : 'Open menu'}</span>
            <span className="nav-toggle-bars" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
