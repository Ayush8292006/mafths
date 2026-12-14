import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { InstagramHandleForm } from './LeaderboardPage';
import { api } from '../../lib/api';
import { useUiStore } from '../../store/useUiStore';
import { useAuthStore } from '../../store/useAuthStore';
import OrderHistoryList from '../../components/storefront/OrderHistoryList';
import Seo from '../../components/ui/Seo';
import {
  Package,
  MapPin,
  ShieldCheck,
  ChevronRight,
  Store,
  HelpCircle,
  Trophy,
  Gift,
  Instagram,
  Coins,
  Ticket,
  Copy,
  Check,
} from 'lucide-react';
import { formatPrice } from '../../lib/utils';

export default function ProfilePage() {
  const { user, addresses = [] } = useAuthStore();
  const [copiedCode, setCopiedCode] = useState('');
  const copyCode = (code) => {
    try { navigator.clipboard?.writeText(code); } catch { /* ignore */ }
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(''), 1800);
  };
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'orders';
  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['orders', 'coins', 'addresses', 'coupons', 'giftcards'].includes(t)) setActiveTab(t);
  }, [searchParams]);

  const [settings, setSettings] = useState({ coinsEnabled: true, coinEarnRate: 2, coinRedemptionCap: 20 });
  const [orders, setOrders] = useState([]);
  const [profile, setProfile] = useState(null);
  useEffect(() => {
    api.get('/public-settings').then((s) => s && setSettings(s)).catch(() => {});
    api.get('/orders').then((o) => setOrders(o || [])).catch(() => {});
    api.get('/profile').then((p) => setProfile(p)).catch(() => {});
  }, []);
  const customers = profile ? [{ id: user?.id, coinBalance: profile.coinBalance, coinLedger: profile.coinLedger }] : [];
  const openOffers = useUiStore((s) => s.openOffers);

  const customerRec = customers.find((c) => c.id === user?.id);
  const coinBalance = customerRec?.coinBalance ?? 0;
  const coinLedger = customerRec?.coinLedger || [];
  const activeOrdersCount = orders.filter(
    (o) => o.customerId === user?.id && ['Placed', 'Packed', 'Shipped'].includes(o.status)
  ).length;

  const selectTab = (t) => {
    setActiveTab(t);
    setSearchParams({ tab: t }, { replace: true });
  };

  const quickLinks = [
    { to: '/partner-with-us', icon: Store, title: 'Sell on MAFTH', text: 'Open your own shop and reach buyers across India', tone: 'bg-brand-700 text-white' },
    { to: '/help', icon: HelpCircle, title: 'Help Centre', text: 'Orders, returns, refunds & email support', tone: 'bg-brand-50 text-brand-700' },
    settings.leaderboardVisible && { to: '/leaderboard', icon: Trophy, title: 'Top Buyers', text: 'See the Top 20 leaderboard and your rank', tone: 'bg-marigold-100 text-marigold-700' },
    { onClick: () => selectTab('coupons'), icon: Ticket, title: 'Coupons', text: 'Codes you can apply at checkout', tone: 'bg-brand-50 text-brand-700' },
    { onClick: () => selectTab('giftcards'), icon: Gift, title: 'Gift Cards', text: 'Your MAFTH gift cards', tone: 'bg-marigold-100 text-marigold-700' },
    { onClick: openOffers, icon: Gift, title: 'Offers & Launches', text: 'New launches, brand deals & coupons', tone: 'bg-marigold-400 text-black' },
  ].filter(Boolean);

  return (
    <div className="bg-white min-h-screen py-5 sm:py-10">
      <Seo title="My Profile" noIndex />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Profile Header */}
        <div className="p-4 sm:p-6 bg-mist-50 border border-mist-300 rounded-xl mb-4 sm:mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              aria-hidden="true"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-brand-600 bg-brand-50 text-brand-700 font-bold text-lg sm:text-xl flex items-center justify-center flex-shrink-0"
            >
              {(user?.name || 'U').split(' ').filter(Boolean).map((p) => p[0]).join('').slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h1 className="font-display text-lg sm:text-xl font-bold text-black">{user.name}</h1>
                {user.loyaltyTier && (
                  <span className="text-[10px] uppercase font-bold bg-brand-700 text-white px-2 py-0.5 rounded">
                    {user.loyaltyTier}
                  </span>
                )}
              </div>
              <p className="text-xs text-grey-600 mt-0.5 break-all">
                {user.email}
                {user.phone && <span className="hidden sm:inline"> • {user.phone}</span>}
              </p>
              {user.createdAt && !Number.isNaN(new Date(user.createdAt).getTime()) && (
                <p className="text-[11px] text-brand-600 mt-1">
                  Member since {new Date(user.createdAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-6 border-t sm:border-t-0 sm:border-l border-mist-300 pt-3 sm:pt-0 sm:pl-6 text-xs">
            <Link to="/wallet" className="text-left hover:opacity-80">
              <span className="text-[10px] text-grey-500 uppercase flex items-center gap-1">
                MAFTH Wallet
              </span>
              <span className="font-display text-lg font-bold text-brand-700">View Balance</span>
            </Link>
            <div>
              <span className="text-[10px] text-grey-500 uppercase block">Active Orders</span>
              <span className="font-display text-lg font-bold text-black">{activeOrdersCount} Active</span>
            </div>
          </div>
        </div>

        {/* Quick access */}
        <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3 mb-4">
          {quickLinks.map((q) => {
            const inner = (
              <>
                <span className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${q.tone}`}>
                  <q.icon className="w-5 h-5" />
                </span>
                <span className="min-w-0 text-left">
                  <span className="block text-sm font-bold text-black group-hover:text-brand-700">{q.title}</span>
                  <span className="block text-[11px] text-grey-500 leading-snug">{q.text}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-grey-300 ml-auto flex-shrink-0 hidden sm:block" />
              </>
            );
            const cls = 'group flex items-center gap-3 p-3.5 rounded-xl border border-mist-300 bg-white hover:border-brand-600 hover:shadow-card transition-all';
            return q.to ? (
              <Link key={q.title} to={q.to} className={cls}>{inner}</Link>
            ) : (
              <button key={q.title} onClick={q.onClick} className={cls}>{inner}</button>
            );
          })}
        </div>

        <div className="mb-8 p-4 rounded-xl border border-mist-300 bg-white flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex items-center gap-3 md:w-1/2">
            <span className="w-10 h-10 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center">
              <Instagram className="w-5 h-5" />
            </span>
            <div>
              <div className="text-sm font-bold text-black">
                Your Instagram handle <span className="text-grey-400 font-normal">(optional)</span>
              </div>
              <div className="text-[11px] text-grey-500">Shown next to your name if you make it to the Top 20 buyers leaderboard.</div>
            </div>
          </div>
          <div className="md:flex-1"><InstagramHandleForm compact /></div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-mist-300 text-[11px] sm:text-xs font-semibold uppercase tracking-wide sm:tracking-wider mb-6 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => selectTab('orders')}
            className={`py-3 px-3 sm:px-4 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'orders' ? 'border-brand-600 text-black' : 'border-transparent text-grey-500 hover:text-black'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>My Orders</span>
          </button>
          <button
            type="button"
            onClick={() => selectTab('addresses')}
            className={`py-3 px-3 sm:px-4 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'addresses' ? 'border-brand-600 text-black' : 'border-transparent text-grey-500 hover:text-black'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Saved Addresses</span>
          </button>
          <button
            type="button"
            onClick={() => selectTab('coupons')}
            className={`py-3 px-3 sm:px-4 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'coupons' ? 'border-brand-600 text-black' : 'border-transparent text-grey-500 hover:text-black'
            }`}
          >
            <Ticket className="w-4 h-4" />
            <span>Coupons</span>
          </button>
          <button
            type="button"
            onClick={() => selectTab('giftcards')}
            className={`py-3 px-3 sm:px-4 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'giftcards' ? 'border-brand-600 text-black' : 'border-transparent text-grey-500 hover:text-black'
            }`}
          >
            <Gift className="w-4 h-4" />
            <span>Gift Cards</span>
          </button>
          <Link to="/wallet" className="py-3 px-3 sm:px-4 border-b-2 border-transparent text-grey-500 hover:text-black transition-colors flex items-center gap-2 whitespace-nowrap">
            <span>MAFTH Wallet</span>
          </Link>
          <Link to="/returns" className="py-3 px-3 sm:px-4 border-b-2 border-transparent text-grey-500 hover:text-black transition-colors flex items-center gap-2 whitespace-nowrap">
            <span>My Returns</span>
          </Link>
          <Link to="/profile/refund-accounts" className="py-3 px-3 sm:px-4 border-b-2 border-transparent text-grey-500 hover:text-black transition-colors flex items-center gap-2 whitespace-nowrap">
            <span>Bank / UPI Accounts</span>
          </Link>
        </div>

        {/* Tab 1: Compact Order History + Cancellation */}
        {activeTab === 'orders' && <OrderHistoryList />}

        {/* Tab 2: MAFTH Coins Wallet & Ledger */}
        {activeTab === 'coins' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 space-y-4">
              <div className="p-6 rounded-xl bg-brand-900 text-white space-y-2">
                <div className="flex items-center gap-2 text-xs uppercase font-bold tracking-wider text-marigold-300">
                  <Coins className="w-4 h-4" /> Available Balance
                </div>
                <div className="font-display text-4xl font-extrabold">{coinBalance} Coins</div>
                <p className="text-xs text-white/75">Worth {formatPrice(coinBalance)} at checkout (1 Coin = ₹1)</p>
              </div>

              <div className="p-5 rounded-xl border border-mist-300 bg-mist-50 space-y-2.5 text-xs">
                <h2 className="font-display text-base font-bold text-black">How MAFTH Coins work</h2>
                <ul className="space-y-1.5 text-grey-700 list-disc pl-4">
                  <li>Earn <strong>{settings.coinEarnRate}%</strong> of every order value as MAFTH Coins once delivered and the return window passes.</li>
                  <li>Redeem up to <strong>{settings.coinRedemptionCap}%</strong> of your cart value at checkout (1 Coin = ₹1).</li>
                  <li>New signups get <strong>+{settings.coinSignupBonus} bonus coins</strong>; verified reviews earn <strong>+{settings.coinReviewBonus} coins</strong>.</li>
                  <li>Coins remain valid for <strong>{settings.coinExpiryDays} days</strong>. Cancelled/returned orders reverse earned coins and refund redeemed ones.</li>
                </ul>
              </div>
            </div>

            <div className="lg:col-span-8">
              <div className="border border-mist-300 rounded-xl bg-white overflow-hidden">
                <div className="px-5 py-3.5 border-b border-mist-200 bg-mist-50">
                  <h2 className="font-display text-base font-bold text-black">Coin Transaction Ledger</h2>
                </div>
                {coinLedger.length === 0 ? (
                  <p className="p-8 text-center text-xs text-grey-500">No coin activity yet.</p>
                ) : (
                  <div className="divide-y divide-mist-200">
                    {coinLedger.map((entry) => (
                      <div key={entry.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                        <div>
                          <div className="font-semibold text-black">{entry.reason || entry.note}</div>
                          <div className="text-[11px] text-grey-500 mt-0.5 capitalize">
                            {entry.type} · {(entry.createdAt || entry.date) ? new Date(entry.createdAt || entry.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Recent'}
                          </div>
                        </div>
                        <span
                          className={`font-display text-sm font-bold flex-shrink-0 ${
                            entry.amount > 0 ? 'text-brand-700' : 'text-red-600'
                          }`}
                        >
                          {entry.amount > 0 ? `+${entry.amount}` : entry.amount}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab: Coupons */}
        {activeTab === 'coupons' && (
          <div className="grid sm:grid-cols-2 gap-4">
            {[
              { code: 'MAFTH10', title: '10% off your order', text: 'Welcome discount, applied on the cart value at checkout.' },
              { code: 'FESTIVE500', title: '₹500 off', text: 'Festive saving on eligible orders. Enter the code at checkout.' },
            ].map((c) => (
              <div key={c.code} className="p-5 rounded-xl border border-dashed border-brand-300 bg-brand-50/40 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-black">{c.title}</div>
                  <p className="text-[11px] text-grey-600 mt-0.5">{c.text}</p>
                  <div className="mt-2 inline-block font-mono text-xs font-bold tracking-wider px-2.5 py-1 rounded bg-white border border-mist-300">{c.code}</div>
                </div>
                <button type="button" onClick={() => copyCode(c.code)} className="btn-ghost text-xs flex-shrink-0">
                  {copiedCode === c.code ? <><Check className="w-3.5 h-3.5" /> Copied</> : <><Copy className="w-3.5 h-3.5" /> Copy</>}
                </button>
              </div>
            ))}
            <p className="sm:col-span-2 text-[11px] text-grey-500">Apply a code in your bag or on the checkout page. One coupon can be used per order.</p>
          </div>
        )}

        {/* Tab: Gift Cards */}
        {activeTab === 'giftcards' && (
          <div className="max-w-xl p-6 rounded-xl border border-mist-300 bg-mist-50 text-center space-y-3">
            <span className="w-12 h-12 rounded-full bg-marigold-100 text-marigold-700 flex items-center justify-center mx-auto">
              <Gift className="w-6 h-6" />
            </span>
            <h2 className="font-display text-lg font-bold text-black">MAFTH Gift Cards</h2>
            <p className="text-xs text-grey-600">
              You don't have any gift cards yet. Gift cards you receive will appear here so you can use them at checkout.
            </p>
            <Link to="/help" className="btn-ghost text-xs inline-flex">Need help? Visit Help Centre</Link>
          </div>
        )}

        {/* Tab 3: Addresses */}
        {activeTab === 'addresses' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {addresses.map((addr) => (
              <div key={addr.id} className="p-5 border border-mist-300 rounded-lg bg-mist-50/50 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-mist-200 text-black px-2 py-0.5 rounded">
                      {addr.type}
                    </span>
                    {addr.isDefault && (
                      <span className="text-[11px] text-status-success font-semibold flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" /> Default Address
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-base font-bold text-black">{addr.name}</h2>
                  <p className="text-xs text-grey-600 mt-1 leading-relaxed">
                    {addr.addressLine}, {addr.city}, {addr.state} — <strong>{addr.pincode}</strong>
                  </p>
                  <p className="text-xs text-grey-600 mt-2">Mobile: {addr.phone}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
