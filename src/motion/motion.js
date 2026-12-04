// ─────────────────────────────────────────────────────────────────────────────
// MUsafir CAfe motion system — one place for how the site moves.
//
// Built on GSAP + ScrollTrigger (already in the `gsap` package; no new dependency).
// Framer Motion / Three.js are deliberately not used: GSAP already covers UI
// transitions, and nothing on the site is a real 3D object.
//
// The ten principles, and where each one lives:
//   1 Squash & stretch   press physics on buttons, option and payment cards  → initPress
//   2 Anticipation       a small dip before release; a recoil before a plate travels → initPress, stops
//   3 Staging            one element leads each section, the rest wait for it  → section heads
//   4 Pose to pose       signature dishes travel between set key poses on scroll → stops
//   5 Follow-through     text and insets settle after their image             → stops, story
//   6 Slow in / out      shared eases below; nothing moves linearly except embers rising
//   7 Arcs               plates and embers move on curved paths (split x / y eases)
//   8 Secondary action   fire-glow flicker, embers, hero parallax              → initHero
//   9 Snappy timing      presses 90 ms in, UI feedback < 200 ms
//  10 Exaggerated feedback  cart glow on add, confirmation stamp             → pulse, confirm
//
// Rules: transforms and opacity only (no layout shift); everything is skipped when
// the visitor prefers reduced motion; scroll animations run once and stay put.
// ─────────────────────────────────────────────────────────────────────────────
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export const ease = {
  out: 'power3.out',       // arrivals
  inOut: 'power2.inOut',   // travel
  settle: 'back.out(1.6)', // a small overshoot that settles (follow-through)
  release: 'elastic.out(1, 0.5)',
};

export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── 1, 2, 9: press physics ───────────────────────────────────────────────────
const PRESSABLE = '.btn, .cart-btn, .bk-add, .cz-opt, .co-type, .co-pm, .od-chip, .mb-arrow, .mb-cats button, .qty button';

export function initPress() {
  if (reducedMotion()) return () => {};
  let active = null;
  const down = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const el = e.target.closest(PRESSABLE);
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true' || el.classList.contains('is-off')) return;
    active = el;
    // Squash: wider and shorter, quickly (anticipation of the release).
    gsap.to(el, { scaleX: 1.035, scaleY: 0.93, duration: 0.09, ease: 'power2.out', overwrite: 'auto' });
  };
  const up = () => {
    if (!active) return;
    // Stretch back past rest and settle.
    gsap.to(active, { scaleX: 1, scaleY: 1, duration: 0.55, ease: ease.release, overwrite: 'auto', clearProps: 'transform' });
    active = null;
  };
  document.addEventListener('pointerdown', down, { passive: true });
  document.addEventListener('pointerup', up, { passive: true });
  document.addEventListener('pointercancel', up, { passive: true });
  return () => {
    document.removeEventListener('pointerdown', down);
    document.removeEventListener('pointerup', up);
    document.removeEventListener('pointercancel', up);
  };
}

// ── 10: exaggerated feedback ─────────────────────────────────────────────────
// A warm glow ring that blooms from an element, used when something important happened.
export function pulse(el, { color = 'rgba(232, 150, 58, 0.55)' } = {}) {
  if (!el || reducedMotion()) return;
  gsap.fromTo(el, { boxShadow: `0 0 0 0 ${color}` }, { boxShadow: '0 0 0 14px rgba(232, 150, 58, 0)', duration: 0.7, ease: 'power2.out', clearProps: 'boxShadow' });
  gsap.fromTo(el, { scale: 1 }, { scale: 1.12, duration: 0.14, ease: 'power2.out', yoyo: true, repeat: 1, clearProps: 'transform' });
}

// Order confirmation: the headline arrives, the order number is "stamped".
export function confirm(root) {
  if (!root || reducedMotion()) return;
  const q = gsap.utils.selector(root);
  gsap.timeline({ defaults: { ease: ease.out } })
    .from(q('.od-kicker, h1'), { y: 28, opacity: 0, duration: 0.8, stagger: 0.08 })
    .from(q('.od-number strong'), { scale: 1.6, opacity: 0, rotate: -6, duration: 0.5, ease: ease.settle }, '-=0.35')
    .from(q('.od-placed, .od-eta'), { opacity: 0, duration: 0.5 }, '-=0.2');
}

// ── 3, 4, 5, 7, 8: the homepage ──────────────────────────────────────────────
export function initSite(root) {
  if (!root || reducedMotion()) return () => {};
  const ctx = gsap.context(() => {
    const q = gsap.utils.selector(root);
    const once = (trigger, start = 'top 82%') => ({ trigger, start, once: true });

    // 3 Staging: the heading leads, its intro follows.
    q('.section-head, .story-text, .contact-grid > :first-child').forEach((head) => {
      const lead = head.querySelector('h2');
      const rest = [...head.children].filter((c) => c !== lead);
      gsap.timeline({ scrollTrigger: once(head) })
        .from(lead, { yPercent: 40, opacity: 0, duration: 0.9, ease: ease.out })
        .from(rest, { y: 18, opacity: 0, duration: 0.7, stagger: 0.08, ease: ease.out }, '-=0.55');
    });

    // 4 Pose to pose + 7 arcs + 2 anticipation + 5 follow-through: each signature plate
    // recoils slightly, then travels on a curve into its pose; the text follows and settles.
    q('.stop').forEach((stop) => {
      const right = stop.classList.contains('stop--right');
      const dir = right ? 1 : -1;
      const plate = stop.querySelector('.stop-plate');
      const text = stop.querySelector('.stop-text');
      // Key poses: off to one side, low and tilted → a short pull back → home.
      const start = dir * -140;
      gsap.set(plate, { x: start, y: 90, rotate: dir * -18, scale: 0.86, opacity: 0 });
      gsap.timeline({ scrollTrigger: once(stop, 'top 78%') })
        .to(plate, { x: start * 1.15, opacity: 0.35, duration: 0.18, ease: 'power1.out' })   // recoil (anticipation)
        .to(plate, { x: 0, duration: 1.1, ease: 'power2.out' })                             // horizontal leg
        .to(plate, { y: 0, duration: 1.1, ease: 'sine.in' }, '<')                           // vertical leg → arc
        .to(plate, { rotate: 0, scale: 1, opacity: 1, duration: 1.1, ease: ease.out }, '<')
        .from(text.children, { y: 26, opacity: 0, duration: 0.8, stagger: 0.07, ease: ease.settle }, '-=0.55');
    });

    // 5 Follow-through: the small inset photo lags behind the main one as you scroll.
    const inset = q('.story-inset')[0];
    if (inset) {
      gsap.fromTo(inset, { yPercent: 18 }, { yPercent: -10, ease: 'none', scrollTrigger: { trigger: q('.story-media')[0], start: 'top bottom', end: 'bottom top', scrub: 0.8 } });
    }

    // Gallery: frames open from the bottom edge, one after another.
    const shots = q('.shot');
    if (shots.length) {
      gsap.from(shots, {
        clipPath: 'inset(100% 0% 0% 0%)', duration: 1.1, ease: 'power4.out', stagger: 0.09,
        scrollTrigger: once(q('.gallery-grid')[0], 'top 80%'),
      });
    }

    // The full-card block and the menu-book prompt arrive after the route.
    q('#full-menu').forEach((card) => gsap.from(card, { y: 40, opacity: 0, duration: 0.9, ease: ease.out, scrollTrigger: once(card) }));
  }, root);
  return () => ctx.revert();
}

// 8 Secondary action in the hero: slow parallax, a living fire glow, rising embers.
export function initHero(root) {
  if (!root || reducedMotion()) return () => {};
  const ctx = gsap.context(() => {
    const q = gsap.utils.selector(root);
    const media = q('.hero-media')[0];
    gsap.to(media, { yPercent: 12, ease: 'none', scrollTrigger: { trigger: root, start: 'top top', end: 'bottom top', scrub: true } });
    gsap.to(q('.hero-content'), { y: -60, opacity: 0.35, ease: 'none', scrollTrigger: { trigger: root, start: 'center center', end: 'bottom top', scrub: true } });

    // The live animations, so they can be paused while the hero is off screen.
    const live = new Map();

    // Fire light: irregular breathing, never a metronome.
    const glow = q('.hero-glow')[0];
    const flicker = () => live.set(glow, gsap.to(glow, {
      opacity: gsap.utils.random(0.55, 1), scale: gsap.utils.random(0.96, 1.06),
      duration: gsap.utils.random(0.35, 1.1), ease: 'sine.inOut', onComplete: flicker,
    }));
    if (glow) flicker();

    // Embers: rise on a sideways sine (an arc), fade as they cool, then respawn.
    q('.ember').forEach((el) => {
      const loop = () => {
        const drift = gsap.utils.random(-70, 70);
        const life = gsap.utils.random(4.5, 8);
        gsap.set(el, { x: 0, y: 0, opacity: 0, scale: gsap.utils.random(0.5, 1.2) });
        live.set(el, gsap.timeline({ onComplete: loop, delay: gsap.utils.random(0, 3) })
          .to(el, { y: -gsap.utils.random(260, 520), duration: life, ease: 'none' }, 0)
          .to(el, { x: drift, duration: life, ease: 'sine.inOut' }, 0)
          .to(el, { opacity: gsap.utils.random(0.5, 0.95), duration: 0.6, ease: 'power1.out' }, 0)
          .to(el, { opacity: 0, duration: life * 0.5, ease: 'power1.in' }, life * 0.5));
      };
      loop();
    });

    ScrollTrigger.create({
      trigger: root, start: 'top bottom', end: 'bottom top',
      onToggle: (self) => live.forEach((anim) => (self.isActive ? anim.resume() : anim.pause())),
    });
  }, root);
  return () => ctx.revert();
}

export const refreshScroll = () => ScrollTrigger.refresh();
