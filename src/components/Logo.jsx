import { site } from '../config/site.js';

export default function Logo({ as: Tag = 'a', href = '#home', className = '' }) {
  return (
    <Tag className={`logo ${className}`} {...(Tag === 'a' ? { href } : {})} aria-label={`${site.brand}, home`}>
      <svg className="logo-mark" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M16 41 Q32 12 48 41" fill="none" stroke="var(--c-amber)" strokeWidth="2.4" strokeDasharray="3 4" strokeLinecap="round" />
        <circle cx="48" cy="41" r="3.2" fill="var(--c-amber)" />
      </svg>
      <span className="logo-word">{site.brand}</span>
    </Tag>
  );
}
