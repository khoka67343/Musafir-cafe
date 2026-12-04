import { useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import gsap from 'gsap';
import { site } from '../config/site.js';
import { img, photos } from '../data/images.js';

export const INTRO_KEY = 'musafir:intro-seen';

// Deterministic pseudo-random so the pizza looks hand-made but identical every render.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function scatter(count, seed, minR, maxR) {
  const rnd = seeded(seed);
  const pts = [];
  let guard = 0;
  while (pts.length < count && guard < 2000) {
    guard++;
    const a = rnd() * Math.PI * 2;
    const r = minR + Math.sqrt(rnd()) * (maxR - minR);
    const p = { x: Math.cos(a) * r, y: Math.sin(a) * r, rot: rnd() * 360, s: 0.8 + rnd() * 0.45 };
    if (pts.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 70)) pts.push(p);
  }
  return pts;
}

// Archimedean spiral = the path a ladle traces when spreading sauce.
function spiralPath(turns = 3.4, maxR = 300) {
  const steps = 160;
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2;
    const r = t * maxR;
    d += `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)} `;
  }
  return d;
}

export default function Intro({ onDone }) {
  const root = useRef(null);
  const tlRef = useRef(null);
  const doneRef = useRef(false);
  const exitedRef = useRef(false);

  const cheese = useMemo(() => scatter(26, 7, 20, 290), []);
  const pepperoni = useMemo(() => scatter(11, 31, 60, 270), []);
  const basil = useMemo(() => scatter(6, 101, 40, 250), []);
  const olives = useMemo(() => scatter(9, 59, 50, 280), []);
  const browning = useMemo(() => scatter(18, 211, 10, 300), []);
  const spiral = useMemo(() => spiralPath(), []);
  const letters = useMemo(() => site.brand.split(''), []);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    // Skipped before the curtain lifted: still tell the hero to reveal itself.
    if (!exitedRef.current) { exitedRef.current = true; window.dispatchEvent(new CustomEvent('musafir:intro-exit')); }
    try { sessionStorage.setItem(INTRO_KEY, '1'); } catch (e) { /* private mode */ }
    document.documentElement.classList.remove('intro-pending');
    onDone();
  }, [onDone]);

  const skip = useCallback(() => {
    const tl = tlRef.current;
    if (!tl) return finish();
    tl.kill();
    gsap.to(root.current, { autoAlpha: 0, duration: 0.5, ease: 'power2.out', onComplete: finish });
  }, [finish]);

  useLayoutEffect(() => {
    const q = gsap.utils.selector(root);
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, onComplete: finish });
      tlRef.current = tl;
      if (import.meta.env.DEV) window.__introTl = tl; // dev-only hook for frame-by-frame review

      // Initial states
      gsap.set(q('.i-dough'), { scale: 0.12, rotation: -50, opacity: 0, transformOrigin: '50% 50%' });
      gsap.set(q('.i-ladle'), { strokeDasharray: 3000, strokeDashoffset: 3000, opacity: 0 });
      gsap.set(q('.i-blob'), { scale: 0, opacity: 0, svgOrigin: '0 0' });
      gsap.set(q('.i-top'), { y: -520, opacity: 0, scale: 1.5, svgOrigin: '0 0' });
      gsap.set(q('.i-bake, .i-bake-crust'), { opacity: 0 });
      gsap.set(q('.i-letter'), { yPercent: 110, opacity: 0 });
      gsap.set(q('.i-sub, .i-mark'), { opacity: 0, y: 12 });

      // Scene 1 → 2: darkness, then warm light finds the counter
      tl.to(q('.i-light'), { opacity: 1, duration: 1.6, ease: 'power1.inOut' }, 0.3)
        .to(q('.i-light'), { scale: 1.08, duration: 0.25, repeat: 3, yoyo: true, ease: 'sine.inOut' }, 1.1);

      // Scene 3–4: dough is tossed and stretched into a round
      tl.addLabel('dough', 1.2)
        .to(q('.i-dough'), { opacity: 1, duration: 0.3 }, 'dough')
        .to(q('.i-dough'), {
          keyframes: [
            { scale: 0.55, rotation: 20, scaleX: 0.62, duration: 0.35 },
            { scale: 0.85, rotation: -10, scaleY: 0.8, duration: 0.35 },
            { scale: 1, rotation: 0, scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.6)' },
          ],
        }, 'dough');

      // Scene 5: ladle traces a spiral, sauce follows it outward
      tl.addLabel('sauce', 2.6)
        .to(q('.i-ladle'), { opacity: 1, duration: 0.1 }, 'sauce')
        .to(q('.i-ladle'), { strokeDashoffset: 0, duration: 1.2, ease: 'power1.inOut' }, 'sauce')
        .fromTo(q('.i-sauce-clip'), { attr: { r: 0 } }, { attr: { r: 345 }, duration: 1.3, ease: 'power2.inOut' }, 'sauce+=0.1')
        .fromTo(q('.i-sauce'), { rotation: -90, transformOrigin: '50% 50%' }, { rotation: 0, duration: 1.4, ease: 'power2.out' }, 'sauce')
        .to(q('.i-ladle'), { opacity: 0, duration: 0.4 }, 'sauce+=1.1');

      // Scene 6: cheese, then toppings
      tl.addLabel('cheese', 3.8)
        .to(q('.i-blob'), {
          scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(2)',
          stagger: { each: 0.025, from: 'random' },
        }, 'cheese')
        .addLabel('tops', 4.5)
        .to(q('.i-top'), {
          y: 0, opacity: 1, scale: 1, duration: 0.55, ease: 'bounce.out',
          stagger: { each: 0.045, from: 'random' },
        }, 'tops');

      // Scene 7: into the oven — arch rises, fire breathes, the pizza bakes
      tl.addLabel('oven', 6)
        .to(q('.i-oven'), { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out' }, 'oven')
        .to(q('.i-fire'), { opacity: 1, duration: 0.6 }, 'oven+=0.2')
        .to(q('.i-embers'), { opacity: 1, duration: 0.6 }, 'oven+=0.3')
        .to(q('.i-pizza'), { scale: 0.9, duration: 1.6, ease: 'power2.inOut' }, 'oven')
        .to(q('.i-warm'), { opacity: 1, duration: 1.2 }, 'oven+=0.3')
        .to(q('.i-blob'), { fill: '#f2c766', duration: 1.4, ease: 'none' }, 'oven+=0.4')
        .to(q('.i-bake'), { opacity: 1, duration: 1.4, stagger: 0.03, ease: 'none' }, 'oven+=0.6')
        .to(q('.i-bake-crust'), { opacity: 1, duration: 1.4, ease: 'none' }, 'oven+=0.5');

      // Scene 8: out of the oven — the real thing, under a sweep of light
      tl.addLabel('reveal', 8.1)
        .to(q('.i-oven, .i-fire, .i-embers'), { opacity: 0, duration: 0.7, ease: 'power1.in' }, 'reveal')
        .to(q('.i-pizza'), { scale: 1, duration: 1, ease: 'power3.out' }, 'reveal')
        .to(q('.i-photo'), { opacity: 1, scale: 1, duration: 1, ease: 'power2.out' }, 'reveal+=0.15')
        .fromTo(q('.i-sheen-bar'), { xPercent: -260 }, { xPercent: 260, duration: 1.1, ease: 'power2.inOut' }, 'reveal+=0.4');

      // Scene 9: the name arrives
      tl.addLabel('logo', 9.3)
        .to(q('.i-stage'), { y: '-11vh', scale: 0.62, duration: 1, ease: 'power3.inOut' }, 'logo')
        .to(q('.i-mark'), { opacity: 1, y: 0, duration: 0.6 }, 'logo+=0.4')
        .to(q('.i-letter'), { yPercent: 0, opacity: 1, duration: 0.7, stagger: 0.035, ease: 'power4.out' }, 'logo+=0.45')
        .to(q('.i-sub'), { opacity: 1, y: 0, duration: 0.6 }, 'logo+=1');

      // Scene 10: the curtain lifts onto the homepage
      tl.addLabel('exit', 11.4)
        .to(q('.i-brand'), { yPercent: -40, opacity: 0, duration: 0.9, ease: 'power3.in' }, 'exit')
        .to(q('.i-stage'), { y: '-40vh', opacity: 0, duration: 0.9, ease: 'power3.in' }, 'exit')
        .to(root.current, { yPercent: -100, duration: 1.1, ease: 'power4.inOut' }, 'exit+=0.3')
        .add(() => { exitedRef.current = true; window.dispatchEvent(new CustomEvent('musafir:intro-exit')); }, 'exit+=0.35');
    }, root);

    return () => ctx.revert();
  }, [finish]);

  return (
    <div className="intro" ref={root} role="region" aria-label={`${site.brand} opening animation`}>
      <div className="i-light" aria-hidden="true" />
      <div className="i-warm" aria-hidden="true" />

      <div className="i-oven" aria-hidden="true">
        <div className="i-oven-mouth" />
      </div>
      <div className="i-fire" aria-hidden="true">
        {Array.from({ length: 9 }).map((_, i) => <span key={i} style={{ '--i': i }} />)}
      </div>
      <div className="i-embers" aria-hidden="true">
        {Array.from({ length: 14 }).map((_, i) => <span key={i} style={{ '--i': i }} />)}
      </div>

      <div className="i-stage" aria-hidden="true">
        <div className="i-pizza">
          <svg viewBox="-400 -400 800 800" className="i-svg">
            <defs>
              <radialGradient id="g-dough" cx="45%" cy="40%" r="65%">
                <stop offset="0" stopColor="#f2dcb3" />
                <stop offset="0.75" stopColor="#e6c592" />
                <stop offset="1" stopColor="#c99a5e" />
              </radialGradient>
              <radialGradient id="g-crust" cx="50%" cy="50%" r="50%">
                <stop offset="0.82" stopColor="#000" stopOpacity="0" />
                <stop offset="0.92" stopColor="#8a4a1c" stopOpacity="0.55" />
                <stop offset="1" stopColor="#4a2310" stopOpacity="0.85" />
              </radialGradient>
              <radialGradient id="g-sauce" cx="45%" cy="40%" r="60%">
                <stop offset="0" stopColor="#c8321c" />
                <stop offset="0.7" stopColor="#a52414" />
                <stop offset="1" stopColor="#7d180c" />
              </radialGradient>
              <radialGradient id="g-pep" cx="40%" cy="35%" r="70%">
                <stop offset="0" stopColor="#c4402a" />
                <stop offset="0.8" stopColor="#962817" />
                <stop offset="1" stopColor="#6a1a0e" />
              </radialGradient>
              <filter id="f-texture" x="-10%" y="-10%" width="120%" height="120%">
                <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="4" result="n" />
                <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.3  0 0 0 0 0.15  0 0 0 0.55 -0.12" result="speck" />
                <feComposite in="speck" in2="SourceGraphic" operator="in" result="sp" />
                <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="sp" /></feMerge>
              </filter>
              <filter id="f-organic" x="-15%" y="-15%" width="130%" height="130%">
                <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="9" result="w" />
                <feDisplacementMap in="SourceGraphic" in2="w" scale="34" xChannelSelector="R" yChannelSelector="G" />
              </filter>
              <filter id="f-melt" x="-30%" y="-30%" width="160%" height="160%">
                <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="3" result="w" />
                <feDisplacementMap in="SourceGraphic" in2="w" scale="22" xChannelSelector="R" yChannelSelector="G" />
              </filter>
              <clipPath id="c-sauce"><circle className="i-sauce-clip" r="0" /></clipPath>
              <filter id="f-shadow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="18" stdDeviation="22" floodColor="#000" floodOpacity="0.6" />
              </filter>
            </defs>

            <g className="i-dough" filter="url(#f-shadow)">
              <circle r="370" fill="url(#g-dough)" filter="url(#f-texture)" />
              <circle r="370" fill="url(#g-crust)" className="i-bake-crust" />
              <circle r="370" fill="none" stroke="#d7ad74" strokeWidth="2" opacity="0.5" />

              <g className="i-sauce" clipPath="url(#c-sauce)">
                <circle r="318" fill="url(#g-sauce)" filter="url(#f-organic)" />
              </g>
              <path className="i-ladle" d={spiral} fill="none" stroke="#e0503a" strokeWidth="5" strokeLinecap="round" opacity="0" />

              <g className="i-cheese" filter="url(#f-melt)">
                {cheese.map((p, i) => (
                  <g key={i} transform={`translate(${p.x} ${p.y}) rotate(${p.rot})`}>
                    <ellipse className="i-blob" rx={48 * p.s} ry={36 * p.s} fill="#fbf0cc" />
                  </g>
                ))}
              </g>

              <g className="i-browning">
                {browning.map((p, i) => (
                  <circle key={i} className="i-bake" cx={p.x} cy={p.y} r={10 + p.s * 10} fill="#9a5a1e" opacity="0" style={{ mixBlendMode: 'multiply' }} />
                ))}
              </g>

              {olives.map((p, i) => (
                <g key={`o${i}`} transform={`translate(${p.x} ${p.y})`}><g className="i-top">
                  <circle r="15" fill="none" stroke="#1c1712" strokeWidth="9" />
                  <circle r="15" fill="none" stroke="#3a322a" strokeWidth="2" transform="translate(-2 -2)" />
                </g></g>
              ))}
              {pepperoni.map((p, i) => (
                <g key={`p${i}`} transform={`translate(${p.x} ${p.y})`}><g className="i-top">
                  <circle r={33 * p.s} fill="url(#g-pep)" />
                  <circle r="4" cx="-9" cy="6" fill="#5e150a" opacity="0.7" />
                  <circle r="3" cx="10" cy="-8" fill="#5e150a" opacity="0.6" />
                  <circle r="2.5" cx="6" cy="12" fill="#f3b089" opacity="0.5" />
                </g></g>
              ))}
              {basil.map((p, i) => (
                <g key={`b${i}`} transform={`translate(${p.x} ${p.y}) rotate(${p.rot})`}><g className="i-top">
                  <path d="M0 -34 C 26 -20 24 18 0 34 C -24 18 -26 -20 0 -34 Z" fill="#2f6b2a" />
                  <path d="M0 -30 L0 30" stroke="#4f8e3c" strokeWidth="2.5" />
                </g></g>
              ))}
            </g>
          </svg>
          <img className="i-photo" src={img(photos.introPizza, 900)} alt="" />
          <div className="i-sheen"><span className="i-sheen-bar" /></div>
        </div>
      </div>

      <div className="i-brand">
        <svg className="i-mark" viewBox="0 0 64 64" aria-hidden="true">
          <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M16 41 Q32 12 48 41" fill="none" stroke="#e8963a" strokeWidth="2" strokeDasharray="3 4" strokeLinecap="round" />
          <circle cx="48" cy="41" r="3" fill="#e8963a" />
        </svg>
        <p className="i-word" aria-label={site.brand}>
          {letters.map((ch, i) => (
            <span className="i-letter-mask" key={i} aria-hidden="true">
              <span className="i-letter">{ch === ' ' ? ' ' : ch}</span>
            </span>
          ))}
        </p>
        <p className="i-sub">Wood-fired kitchen and coffee house</p>
      </div>

      <button type="button" className="i-skip" onClick={skip}>Skip intro</button>
    </div>
  );
}
