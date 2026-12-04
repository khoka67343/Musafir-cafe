import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { initHero } from '../motion/motion.js';
import { site } from '../config/site.js';
import { img, photos } from '../data/images.js';

function todaysHours() {
  const d = new Date().getDay(); // 0 Sun
  const idx = d === 0 ? 2 : d >= 5 ? 1 : 0;
  return site.hours[idx].time;
}

export default function Hero({ introPlaying }) {
  const root = useRef(null);

  useLayoutEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const q = gsap.utils.selector(root);
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } });
      tl.from(q('.hero-img'), { scale: 1.14, duration: 2.2, ease: 'power2.out' }, 0)
        .from(q('.hero-title-line > span'), { yPercent: 105, duration: 1.1, stagger: 0.09, ease: 'power4.out' }, 0.35)
        .from(q('.hero-lede, .hero-ctas, .hero-meta'), { y: 24, opacity: 0, duration: 0.9, stagger: 0.1 }, 0.8);

      // Plays once on load, or when the intro's curtain lifts (including replays).
      if (!introPlaying) tl.play();
      const go = () => tl.restart();
      window.addEventListener('musafir:intro-exit', go);
      return () => window.removeEventListener('musafir:intro-exit', go);
    }, root);
    const stopAmbient = initHero(root.current);
    return () => { stopAmbient(); ctx.revert(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section id="home" className="hero" ref={root} aria-labelledby="hero-title">
      <div className="hero-media" aria-hidden="true">
        <img
          className="hero-img"
          src={img(photos.hero, 2000)}
          srcSet={`${img(photos.hero, 900)} 900w, ${img(photos.hero, 1400)} 1400w, ${img(photos.hero, 2200)} 2200w`}
          sizes="100vw"
          alt=""
          fetchPriority="high"
        />
      </div>
      <div className="hero-fire" aria-hidden="true">
        <span className="hero-glow" />
        {Array.from({ length: 9 }, (_, i) => <span key={i} className="ember" style={{ '--i': i }} />)}
      </div>
      <div className="hero-content wrap">
        <h1 id="hero-title" className="hero-title" aria-label="MUsafir CAfe">
          <span className="hero-title-line"><span>MUsafir</span></span>
          <span className="hero-title-line hero-title-line--indent"><span>CAfe</span></span>
        </h1>
        <p className="hero-lede">
          A wood-fired oven, a long coffee bar and a seat kept warm for whoever walks in off the road.
        </p>
        <div className="hero-ctas">
          <a className="btn" href="#menu-book">Open the menu</a>
          <a className="btn btn--ghost" href="#contact">Find the café</a>
        </div>
        <p className="hero-meta">
          Open today {todaysHours()} <span aria-hidden="true">/</span> {site.address.line2}
        </p>
      </div>
    </section>
  );
}
