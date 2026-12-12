import React from 'react';
import { ShoppingBag, Plus } from 'lucide-react';
import { cn } from '../../lib/utils';

/**
 * Clear shopping-bag-with-plus icon used across ProductCard, PDP, Wishlist, CartDrawer & MobileTabBar.
 */
export default function BagPlusIcon({ className = 'w-4 h-4', showPlus = true }) {
  return (
    <span className={cn('relative inline-flex items-center justify-center flex-shrink-0', className)} aria-hidden="true">
      <ShoppingBag className="w-full h-full" />
      {showPlus && (
        <span className="absolute -bottom-0.5 -right-1 w-3 h-3 rounded-full bg-marigold-400 text-black flex items-center justify-center ring-1 ring-white">
          <Plus className="w-2.5 h-2.5 stroke-[3]" />
        </span>
      )}
    </span>
  );
}
