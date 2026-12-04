import { useCallback, useEffect, useRef, useState } from 'react';
import Intro, { INTRO_KEY } from './components/Intro.jsx';
import Nav from './components/Nav.jsx';
import Hero from './components/Hero.jsx';
import MenuSection from './components/MenuSection.jsx';
import Story from './components/Story.jsx';
import Gallery from './components/Gallery.jsx';
import Contact from './components/Contact.jsx';
import Footer from './components/Footer.jsx';
import MenuBook from './components/menu-book/MenuBook.jsx';
import CustomizeModal from './components/order/CustomizeModal.jsx';
import CartDrawer from './components/order/CartDrawer.jsx';
import Toast from './components/order/Toast.jsx';
import OrderSummary from './components/order/OrderSummary.jsx';
import CheckoutPlaceholder from './components/order/CheckoutPlaceholder.jsx';
import Checkout from './components/order/Checkout.jsx';
import OrderPage from './components/order/OrderPage.jsx';
import { ordering } from './config/ordering.js';
import { useCart } from './state/CartContext.jsx';
import { initPress, initSite, refreshScroll } from './motion/motion.js';

// Hash-addressed views: links anywhere can open them and Back/Forward work.
// #order/<number>[/<token>] opens order confirmation + tracking.
const VIEWS = { '#menu-book': 'book', '#order-summary': 'summary', '#checkout': 'checkout' };
const viewFromHash = () => (window.location.hash.startsWith('#order/') ? 'order' : VIEWS[window.location.hash] ?? 'site');
const orderRoute = () => decodeURIComponent(window.location.hash.slice('#order/'.length));

function shouldPlayIntro() {
  // Never in front of checkout, order summary or an order page (e.g. coming back from a payment gateway).
  if (['summary', 'checkout', 'order'].includes(viewFromHash())) return false;
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    return sessionStorage.getItem(INTRO_KEY) !== '1';
  } catch {
    return false;
  }
}

export default function App() {
  const [intro, setIntro] = useState(shouldPlayIntro);
  const [introKey, setIntroKey] = useState(0);

  const done = useCallback(() => setIntro(false), []);

  // If the visitor arrived directly on a view, closing it clears the hash instead of
  // stepping Back out of the site; otherwise closing the book behaves like Back.
  const [view, setView] = useState(viewFromHash);
  // The order page is keyed by the full hash, so moving between orders remounts it.
  const [route, setRoute] = useState(() => window.location.hash);
  const openedInApp = useRef(false);
  useEffect(() => {
    const sync = () => {
      const v = viewFromHash();
      if (v !== 'site') openedInApp.current = true;
      setView(v);
      setRoute(window.location.hash);
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const toSite = useCallback(() => {
    window.history.pushState(null, '', window.location.pathname + window.location.search);
    setView('site');
  }, []);
  const closeBook = useCallback(() => {
    if (openedInApp.current && window.history.length > 1) window.history.back();
    else toSite();
  }, [toSite]);
  const { overlayOpen } = useCart();
  const bookOpen = view === 'book';
  const pageView = view === 'summary' || view === 'checkout' || view === 'order';

  // Motion: press physics everywhere, scroll choreography on the homepage.
  const mainRef = useRef(null);
  useEffect(() => initPress(), []);
  useEffect(() => initSite(mainRef.current), []);
  // Hidden views measure as zero height; re-measure scroll triggers when the site returns.
  useEffect(() => { if (view === 'site') requestAnimationFrame(refreshScroll); }, [view]);

  const replay = useCallback(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    window.scrollTo({ top: 0 });
    document.documentElement.classList.add('intro-pending');
    setIntroKey((k) => k + 1);
    setIntro(true);
  }, []);

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      {intro && <Intro key={introKey} onDone={done} />}
      {bookOpen && !intro && <MenuBook onClose={closeBook} />}
      {view === 'summary' && <div inert={overlayOpen ? true : undefined}><OrderSummary onExit={toSite} /></div>}
      {view === 'checkout' && (ordering.checkoutEnabled
        ? <div inert={overlayOpen ? true : undefined}><Checkout onExit={toSite} /></div>
        : <CheckoutPlaceholder onExit={toSite} />)}
      {view === 'order' && <OrderPage key={route} route={orderRoute()} onExit={toSite} />}
      <div className="page" hidden={pageView} inert={intro || bookOpen || overlayOpen ? true : undefined}>
        <Nav />
        <main id="main" ref={mainRef}>
          <Hero introPlaying={intro} />
          <MenuSection />
          <Story />
          <Gallery />
          <Contact />
        </main>
        <Footer onReplayIntro={replay} />
      </div>
      <CustomizeModal />
      <CartDrawer />
      <Toast />
    </>
  );
}
