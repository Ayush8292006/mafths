import React, { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Header from './Header';
import Footer from './Footer';
import CartDrawer from './CartDrawer';
import MobileTabBar from './MobileTabBar';
import InitialIntroLoader from '../ui/InitialIntroLoader';
import OffersPopup from './OffersPopup';
import CartToast from './CartToast';
import { useUiStore } from '../../store/useUiStore';
import { useCartStore } from '../../store/useCartStore';
import { Gift } from 'lucide-react';
import Lenis from 'lenis';

export default function StorefrontLayout() {
  const { pathname } = useLocation();
  const openOffers = useUiStore((s) => s.openOffers);
  const closeDrawer = useCartStore((s) => s.closeDrawer);
  // Pages with their own sticky bottom bar don't need the floating Offers button
  const hideFloatingOffers = /^\/(product|cart|checkout|order-success)/.test(pathname);

  // Scroll to top on route change
  useEffect(() => {
    window.scrollTo(0, 0);
    closeDrawer();
  }, [pathname, closeDrawer]);

  // Lenis smooth scroll for storefront
  useEffect(() => {
    // Only initialize smooth scroll on non-touch devices with prefers-reduced-motion false
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1,
    });

    function raf(time) {
      lenis.raf(time);
      requestAnimationFrame(raf);
    }
    const animId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(animId);
      lenis.destroy();
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-white text-black selection:bg-mist-300 selection:text-black pb-14 md:pb-0">
      <InitialIntroLoader />
      <Header />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <CartDrawer />
      <MobileTabBar />
      <OffersPopup />
      <CartToast />
      {!hideFloatingOffers && (
        <button
          onClick={openOffers}
          aria-label="Open offers"
          className="fixed right-3 bottom-[4.5rem] md:right-4 md:bottom-6 z-30 flex items-center gap-2 p-3 md:pl-3 md:pr-4 md:py-2.5 rounded-full bg-marigold-400 text-black text-xs font-extrabold shadow-lift hover:bg-marigold-300 transition-colors"
        >
          <Gift className="w-5 h-5 md:w-4 md:h-4" />
          <span className="hidden md:inline">Offers</span>
        </button>
      )}
    </div>
  );
}

