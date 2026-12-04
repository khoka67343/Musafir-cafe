import { nav, site } from '../config/site.js';
import Logo from './Logo.jsx';

export default function Footer({ onReplayIntro }) {
  return (
    <footer className="footer">
      <div className="wrap footer-inner">
        <div className="footer-brand">
          <Logo />
          <p>{site.tagline}</p>
        </div>
        <nav aria-label="Footer">
          <ul className="footer-links">
            {nav.map((n) => <li key={n.id}><a href={n.href || `#${n.id}`}>{n.label}</a></li>)}
          </ul>
        </nav>
        <ul className="footer-links">
          {site.social.map((s) => (
            <li key={s.label}><a href={s.href} target="_blank" rel="noopener noreferrer">{s.label}</a></li>
          ))}
          <li><button type="button" className="link-btn" onClick={onReplayIntro}>Replay the intro</button></li>
        </ul>
      </div>
      <div className="wrap footer-base">
        <p>© {new Date().getFullYear()} {site.brand}</p>
        <p>Photography via Unsplash</p>
      </div>
    </footer>
  );
}
