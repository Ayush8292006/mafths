import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Home, Grid, Store, User } from 'lucide-react';
import { useCartStore } from '../../store/useCartStore';
import { motion, AnimatePresence } from 'framer-motion';
import BagPlusIcon from '../ui/BagPlusIcon';

export default function MobileTabBar() {
  const location = useLocation();
  const { getTotalCount, openDrawer } = useCartStore();
  const cartCount = getTotalCount();

  const tabs = [
    { label: 'Home', path: '/', icon: Home },
    { label: 'Categories', path: '/categories', icon: Grid },
    { label: 'Shops', path: '/shops', icon: Store },
    { label: 'Bag', isCart: true, badge: cartCount },
    { label: 'Account', path: '/profile', icon: User },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-mist-300 pb-[env(safe-area-inset-bottom,0px)] shadow-lift">
      <div className="grid grid-cols-5 h-14 items-center">
        {tabs.map((tab, idx) => {
          if (tab.isCart) {
            return (
              <button
                key={idx}
                onClick={openDrawer}
                className="relative flex flex-col items-center justify-center h-full active:scale-95 transition-transform min-h-[44px]"
                aria-label="Open Shopping Bag"
              >
                <div className="relative">
                  <BagPlusIcon className="w-5 h-5 text-black" showPlus={false} />
                  <AnimatePresence mode="popLayout">
                    {tab.badge > 0 && (
                      <motion.span
                        key={tab.badge}
                        initial={{ scale: 0.5, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.5, opacity: 0 }}
                        transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                        className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 bg-marigold-400 text-black text-[10px] font-bold rounded-full flex items-center justify-center"
                      >
                        {tab.badge}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>
                <span className="text-[10px] font-medium text-grey-600 mt-0.5">
                  {tab.label}
                </span>
              </button>
            );
          }

          const Icon = tab.icon;
          const isActive = location.pathname === tab.path;

          return (
            <NavLink
              key={idx}
              to={tab.path}
              className="relative flex flex-col items-center justify-center h-full active:scale-95 transition-transform min-h-[44px]"
            >
              <div className="relative">
                <Icon
                  className={`w-5 h-5 transition-colors ${
                    isActive ? 'text-black stroke-[2.2]' : 'text-grey-400 stroke-[1.8]'
                  }`}
                />
                {isActive && (
                  <motion.div
                    layoutId="activeTabIndicator"
                    className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-brand-700 rounded-full"
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  />
                )}
              </div>
              <span
                className={`text-[10px] mt-0.5 transition-colors ${
                  isActive ? 'font-bold text-black' : 'font-normal text-grey-600'
                }`}
              >
                {tab.label}
              </span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
