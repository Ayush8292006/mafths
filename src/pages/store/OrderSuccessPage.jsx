import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle2, Package, ShieldCheck, Mail } from 'lucide-react';
import { api } from '../../lib/api';
import Seo from '../../components/ui/Seo';

export default function OrderSuccessPage() {
  const location = useLocation();
  const [settings, setSettings] = useState({ coinsEnabled: true, returnWindowDays: 7 });
  useEffect(() => {
    api.get('/public-settings').then((s) => s && setSettings(s)).catch(() => {});
  }, []);
  const createdOrders = location.state?.orders || [];
  const orderIds = createdOrders.length
    ? createdOrders.map((o) => o.id).join(', ')
    : `MF-ORD-${Math.floor(1000 + Math.random() * 9000)}`;

  return (
    <div className="bg-white min-h-[75vh] flex items-center justify-center py-16 px-4">
      <Seo title="Order Confirmed" noIndex />
      <div className="max-w-lg w-full text-center">
        <div className="w-16 h-16 rounded-full bg-status-success/10 text-status-success flex items-center justify-center mx-auto mb-4 border border-status-success/20">
          <CheckCircle2 className="w-10 h-10" />
        </div>

        <span className="text-[11px] uppercase font-bold text-brand-600 tracking-wider block mb-1">
          Order Confirmed
        </span>
        <h1 className="font-display text-3xl font-bold text-black mb-2">
          Order Successfully Placed!
        </h1>
        <p className="text-xs text-grey-600 mb-6 leading-relaxed">
          Thank you! Your order <strong className="text-black font-semibold">{orderIds}</strong> has been sent to each seller. Items from different sellers are packed and shipped separately, and you can track every package from My Orders.
        </p>

        <div className="p-4 bg-mist-50 border border-mist-300 rounded-lg text-left text-xs space-y-2 mb-6">
          <div className="flex items-center justify-between pb-2 border-b border-mist-200">
            <span className="text-grey-600">Expected Delivery:</span>
            <span className="font-bold text-black">Within 2 to 4 Business Days</span>
          </div>
          <div className="flex items-center justify-between pb-2 border-b border-mist-200">
            <span className="text-grey-600">Live Status:</span>
            <span className="text-status-success font-semibold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" /> Confirmed & sent to seller
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-grey-600 pt-0.5">
            <Mail className="w-3.5 h-3.5 text-brand-700 flex-shrink-0" />
            <span>
              Need help? Support is available by email only at{' '}
              <a href={`mailto:${settings.supportEmail}`} className="font-bold text-brand-700 underline">
                {settings.supportEmail}
              </a>
              .
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            to="/orders"
            className="px-6 py-3 bg-brand-700 text-white text-xs uppercase tracking-wider font-semibold rounded-md hover:bg-brand-800 transition-colors flex items-center justify-center gap-2"
          >
            <Package className="w-4 h-4" />
            <span>Track in My Orders</span>
          </Link>
          <Link
            to="/"
            className="px-6 py-3 border border-mist-300 text-black text-xs uppercase tracking-wider font-semibold rounded-md hover:bg-mist-100 transition-colors"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    </div>
  );
}
