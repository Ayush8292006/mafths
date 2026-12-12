import React from 'react';
import { Link } from 'react-router-dom';
import { Package, ArrowRight } from 'lucide-react';
import OrderHistoryList from '../../components/storefront/OrderHistoryList';

export default function MyOrdersCustomerPage() {
  return (
    <div className="bg-white min-h-screen py-6 sm:py-10">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6 pb-4 border-b border-mist-300">
          <div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-brand-600 flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5" /> Order History
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-black mt-1">My Orders</h1>
            <p className="text-xs text-grey-600 mt-0.5">
              Tap any order to inspect tracking timeline, cancel eligible orders, or request a return.
            </p>
          </div>
          <Link to="/profile?tab=coins" className="text-xs font-semibold text-brand-700 hover:underline flex items-center gap-1">
            View MAFTH Coins <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <OrderHistoryList />
      </div>
    </div>
  );
}
