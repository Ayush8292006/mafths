import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useCartStore } from '../../store/useCartStore';
import { useAuthStore } from '../../store/useAuthStore';
import { api } from '../../lib/api';
import { getSavedReferralCode, clearSavedReferralCode } from '../../lib/referral';
import { formatPrice } from '../../lib/utils';
import { ShieldCheck, MapPin, CreditCard, ArrowRight, Wallet, Ban, Plus, Crosshair, Tag } from 'lucide-react';
import Seo from '../../components/ui/Seo';

// Server cart sync is queued: two overlapping syncs (effect re-run, or "Place order" during preview)
// would both add the same items and double the quantity.
let cartSyncQueue = Promise.resolve();
function syncServerCart(items) {
  const run = async () => {
    await api.delete('/cart');
    for (const item of items) {
      await api.post('/cart/items', {
        productId: Number(item.product?.id ?? item.productId ?? item.id),
        size: item.selectedSize || 'Standard',
        color: (typeof item.selectedColor === 'string' ? item.selectedColor : item.selectedColor?.name) || 'Default',
        quantity: Math.min(10, Math.max(1, item.quantity || 1)),
      });
    }
  };
  cartSyncQueue = cartSyncQueue.then(run, run);
  return cartSyncQueue;
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const { items, getFinalTotal, clearCart, deliveryCity, deliveryPincode, appliedCoupon, applyCoupon, removeCoupon, getDiscountAmount } = useCartStore();
  const { user, isAuthenticated } = useAuthStore();
  const [settings, setSettings] = useState({ codEnabled: true });
  const [profile, setProfile] = useState(null);
  const [walletBalance, setWalletBalance] = useState(0);

  const defaultAddr = {
    id: 'default',
    type: 'Home',
    name: user?.name || 'Customer',
    phone: user?.phone || '9876543210',
    addressLine: '12th Main, Indiranagar',
    city: deliveryCity || 'Bengaluru',
    state: 'Karnataka',
    pincode: deliveryPincode || '560038',
  };
  const [addresses, setAddresses] = useState([defaultAddr]);
  const [showAddAddr, setShowAddAddr] = useState(false);
  const [locating, setLocating] = useState(false);
  const [newAddr, setNewAddr] = useState({
    type: 'Home',
    name: user?.name || '',
    phone: user?.phone || '',
    addressLine: '',
    city: '',
    state: '',
    pincode: '',
  });

  const [selectedAddress, setSelectedAddress] = useState(defaultAddr.id);
  const [paymentMethod, setPaymentMethod] = useState('ONLINE');
  const [upiId, setUpiId] = useState('user@okhdfcbank');
  const [useWallet, setUseWallet] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [couponMsg, setCouponMsg] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    api.get('/public-settings').then((s) => s && setSettings(s)).catch(() => {});
    if (isAuthenticated) {
      api.get('/profile').then((p) => {
        setProfile(p);
        if (Array.isArray(p?.addresses) && p.addresses.length > 0) {
          const mapped = p.addresses.map((a) => ({
            id: String(a.id),
            type: a.type || 'Home',
            name: a.name,
            phone: a.phone,
            addressLine: a.line1 || a.addressLine || '',
            city: a.city,
            state: a.state,
            pincode: a.pincode,
          }));
          setAddresses(mapped);
          setSelectedAddress(mapped[0].id);
        }
      }).catch(() => {});
      api.get('/wallet').then((w) => setWalletBalance(Math.round((w?.balancePaise || 0) / 100))).catch(() => {});
    }
  }, [isAuthenticated]);

  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Geolocation is not supported by your browser.');
      return;
    }
    setLocating(true);
    setErrorMsg('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`);
          const data = await res.json();
          const a = data?.address || {};
          const street = [a.house_number, a.road, a.suburb || a.neighbourhood].filter(Boolean).join(', ');
          setShowAddAddr(true);
          setNewAddr((prev) => ({
            ...prev,
            name: prev.name || user?.name || '',
            phone: prev.phone || user?.phone || '',
            addressLine: street || data?.display_name?.split(',').slice(0, 2).join(', ') || '',
            city: a.city || a.town || a.village || a.state_district || '',
            state: a.state || '',
            pincode: a.postcode || '',
          }));
        } catch {
          setErrorMsg('Could not fetch address from your coordinates. Please enter manually.');
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setErrorMsg('Location permission denied. Please allow location access or enter address manually.');
      },
      { timeout: 10000 }
    );
  };

  const handleSaveNewAddress = () => {
    if (!newAddr.name.trim() || !newAddr.phone.trim() || !newAddr.addressLine.trim() || !newAddr.city.trim() || !newAddr.state.trim() || !newAddr.pincode.trim()) {
      setErrorMsg('Please fill all delivery address fields.');
      return;
    }
    const created = { ...newAddr, id: `addr-${Date.now()}` };
    setAddresses((prev) => [created, ...prev]);
    setSelectedAddress(created.id);
    setShowAddAddr(false);
    setErrorMsg('');
  };

  useEffect(() => {
    if (!isAuthenticated || items.length === 0) return;
    (async () => {
      try {
        const invalid = items.filter((item) => {
          const pid = Number(item.product?.id ?? item.productId ?? item.id);
          return !Number.isInteger(pid) || pid <= 0;
        });
        if (invalid.length > 0) {
          invalid.forEach((item) => useCartStore.getState().removeItem?.(item.itemKey || item.key));
          setErrorMsg('Some items in your bag are no longer available');
          return;
        }
        await syncServerCart(items);
        const prev = await api.post('/checkout/preview', { coinsToRedeem: 0, useWallet });
        setPreview(prev);
        if (prev?.walletBalancePaise != null) {
          setWalletBalance(Math.round(prev.walletBalancePaise / 100));
        }
      } catch (err) {
        setErrorMsg(err.message || '');
      }
    })();
  }, [isAuthenticated, items.length, useWallet]);

  const isBlocked = Boolean(profile?.autoBlocked || profile?.user?.status === 'BLOCKED');

  const cartTotalBeforeWallet = getFinalTotal();
  const walletApplied = preview ? Math.round((preview.walletUsedPaise || 0) / 100) : (useWallet ? Math.min(walletBalance, cartTotalBeforeWallet) : 0);
  const finalPayable = preview ? Math.round(preview.totalPaidPaise / 100) : Math.max(0, cartTotalBeforeWallet - walletApplied);

  const loadRazorpayScript = () =>
    new Promise((resolve) => {
      if (window.Razorpay) return resolve(true);
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (isBlocked) return;
    if (!isAuthenticated) {
      navigate('/login?next=/checkout');
      return;
    }
    setErrorMsg('');
    setIsProcessing(true);
    const addr = addresses.find((a) => a.id === selectedAddress) || defaultAddr;

    try {
      const invalid = items.filter((item) => {
        const pid = Number(item.product?.id ?? item.productId ?? item.id);
        return !Number.isInteger(pid) || pid <= 0;
      });
      if (invalid.length > 0) {
        invalid.forEach((item) => useCartStore.getState().removeItem?.(item.itemKey || item.key));
        setErrorMsg('Some items in your bag are no longer available');
        setIsProcessing(false);
        return;
      }
      await syncServerCart(items);
      const apiPaymentMethod = paymentMethod === 'cod' || paymentMethod === 'COD' ? 'COD' : 'ONLINE';
      const created = await api.post('/checkout/create-order', {
        paymentMethod: apiPaymentMethod,
        coinsToRedeem: 0,
        useWallet,
        referralCode: getSavedReferralCode() || undefined,
        address: {
          name: addr.name,
          phone: addr.phone,
          addressLine: addr.addressLine,
          city: addr.city,
          state: addr.state,
          pincode: addr.pincode,
        },
      });

      if (apiPaymentMethod === 'COD' || !created.razorpayOrderId) {
        clearSavedReferralCode();
        clearCart();
        navigate('/order-success', { state: { orders: [created.order] } });
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error('Failed to load Razorpay checkout.js');

      const rzp = new window.Razorpay({
        key: created.keyId,
        amount: created.amountPaise,
        currency: created.currency || 'INR',
        name: 'MAFTH Marketplace',
        description: `Order ${created.order.orderNo}`,
        order_id: created.razorpayOrderId,
        handler: async (response) => {
          try {
            const verified = await api.post('/payments/verify', {
              orderId: created.order.id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            clearSavedReferralCode();
            clearCart();
            navigate('/order-success', { state: { orders: [verified.order] } });
          } catch (err) {
            setErrorMsg(err.message || 'Payment verification failed');
            setIsProcessing(false);
          }
        },
        modal: {
          ondismiss: () => {
            setIsProcessing(false);
            setErrorMsg('Payment cancelled. You can retry payment from My Orders.');
          },
        },
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        theme: { color: '#0A5A41' },
      });
      rzp.open();
    } catch (err) {
      setIsProcessing(false);
      if (err.status === 401) {
        navigate('/login?next=/checkout');
        return;
      }
      setErrorMsg(err.message || 'Could not place order');
    }
  };

  if (items.length === 0) {
    return (
      <div className="py-20 text-center">
        <h1 className="font-display text-2xl font-bold mb-2">No items to checkout</h1>
        <Link to="/" className="text-xs underline font-semibold text-brand-700">
          Explore Store
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-white min-h-screen py-5 sm:py-10">
      <Seo title="Checkout" noIndex />
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-black mb-5 sm:mb-8 pb-3 sm:pb-4 border-b border-mist-300">
          Secure Marketplace Checkout
        </h1>

        {isBlocked && (
          <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-3">
            <Ban className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <div>
              <strong className="block font-bold">Checkout Unavailable</strong>
              Your account is restricted due to repeated cancellations. Contact support at{' '}
              <a href={`mailto:${settings.supportEmail}`} className="underline font-bold">
                {settings.supportEmail}
              </a>
              .
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Main Checkout Form */}
          <form onSubmit={handlePlaceOrder} className="lg:col-span-7 space-y-6">
            {/* Step 1: Delivery Address */}
            <div className="p-5 border border-mist-300 rounded-lg bg-white space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-mist-200">
                <span className="text-xs font-bold uppercase tracking-wider text-black flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-brand-700" /> 1. Select Delivery Address
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDetectLocation}
                    disabled={locating}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline disabled:opacity-50"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    {locating ? 'Detecting…' : 'Detect Current Location'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddAddr((s) => !s)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-black bg-mist-100 hover:bg-mist-200 px-2.5 py-1 rounded"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Address
                  </button>
                </div>
              </div>

              {showAddAddr && (
                <div className="p-4 rounded-lg border border-mist-300 bg-mist-50 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input className="input text-xs" placeholder="Full name" value={newAddr.name} onChange={(e) => setNewAddr((a) => ({ ...a, name: e.target.value }))} />
                    <input className="input text-xs" placeholder="Phone number" value={newAddr.phone} onChange={(e) => setNewAddr((a) => ({ ...a, phone: e.target.value }))} />
                  </div>
                  <input className="input text-xs" placeholder="House no., Street, Locality" value={newAddr.addressLine} onChange={(e) => setNewAddr((a) => ({ ...a, addressLine: e.target.value }))} />
                  <div className="grid grid-cols-3 gap-2">
                    <input className="input text-xs" placeholder="City" value={newAddr.city} onChange={(e) => setNewAddr((a) => ({ ...a, city: e.target.value }))} />
                    <input className="input text-xs" placeholder="State" value={newAddr.state} onChange={(e) => setNewAddr((a) => ({ ...a, state: e.target.value }))} />
                    <input className="input text-xs" placeholder="Pincode" value={newAddr.pincode} onChange={(e) => setNewAddr((a) => ({ ...a, pincode: e.target.value }))} />
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex gap-2 text-xs">
                      {['Home', 'Work'].map((t) => (
                        <button key={t} type="button" onClick={() => setNewAddr((a) => ({ ...a, type: t }))} className={`px-3 py-1 rounded font-semibold ${newAddr.type === t ? 'bg-brand-700 text-white' : 'bg-white border border-mist-300'}`}>{t}</button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setShowAddAddr(false)} className="btn-ghost !py-1.5 !px-3 text-xs">Cancel</button>
                      <button type="button" onClick={handleSaveNewAddress} className="btn-primary !py-1.5 !px-3 text-xs">Save Address</button>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`block p-3.5 border rounded-md cursor-pointer transition-colors ${
                      selectedAddress === addr.id
                        ? 'border-brand-600 bg-mist-50/80 shadow-sm'
                        : 'border-mist-300 hover:border-mist-500 bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="address"
                        checked={selectedAddress === addr.id}
                        onChange={() => setSelectedAddress(addr.id)}
                        className="mt-1 accent-brand-700"
                      />
                      <div className="text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-black">{addr.name}</span>
                          <span className="text-[10px] bg-mist-200 px-1.5 py-0.5 rounded font-medium">{addr.type}</span>
                        </div>
                        <p className="text-grey-600 mt-1 leading-relaxed">
                          {addr.addressLine}, {addr.city}, {addr.state} — {addr.pincode}
                        </p>
                        <p className="text-grey-500 mt-0.5">Phone: {addr.phone}</p>
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Step 2: Offers & Promo Code */}
            <div className="p-5 border border-mist-300 rounded-lg bg-white space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-black flex items-center gap-2">
                  <Tag className="w-4 h-4 text-brand-700" /> Offers &amp; Promo Code
                </span>
                {appliedCoupon && (
                  <button type="button" onClick={removeCoupon} className="text-xs text-red-600 font-semibold hover:underline">
                    Remove ({appliedCoupon.code})
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="Enter promo code (e.g. MAFTH10)"
                  className="input text-xs flex-1"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!couponInput.trim()) return;
                    const res = applyCoupon(couponInput);
                    setCouponMsg(res.message || (res.success ? 'Offer applied!' : 'Invalid code'));
                    if (res.success) setCouponInput('');
                  }}
                  className="btn-ghost !py-2 !px-4 text-xs font-bold"
                >
                  Apply
                </button>
              </div>
              {couponMsg && <p className="text-xs text-brand-700 font-medium">{couponMsg}</p>}
            </div>

            {/* Step 3: MAFTH Wallet */}
            <div className="p-5 border border-mist-300 rounded-lg bg-brand-50/40 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-full bg-brand-700 text-white flex items-center justify-center flex-shrink-0">
                    <Wallet className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-black">Use MAFTH Wallet</div>
                    <div className="text-xs text-grey-600">
                      Available balance: <strong>{formatPrice(walletBalance)}</strong>
                    </div>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={walletBalance <= 0}
                    checked={useWallet}
                    onChange={(e) => setUseWallet(e.target.checked)}
                    className="w-4 h-4 accent-brand-700"
                  />
                  <span className="text-xs font-bold text-brand-800">
                    {useWallet && walletApplied > 0 ? `-${formatPrice(walletApplied)}` : 'Apply'}
                  </span>
                </label>
              </div>
            </div>

            {/* Step 3: Payment Method */}
            <div className="p-5 border border-mist-300 rounded-lg bg-white space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-mist-200">
                <span className="text-xs font-bold uppercase tracking-wider text-black flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-brand-700" /> 2. Choose Payment Method
                </span>
                <span className="text-[11px] text-status-success font-medium flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> 256-bit Encrypted
                </span>
              </div>

              <div className="space-y-2.5">
                {[
                  { id: 'upi', label: 'Instant UPI / QR (GPay, PhonePe, Paytm)', desc: 'Scan QR or enter Virtual Payment Address' },
                  { id: 'card', label: 'Credit / Debit Card (Visa, MasterCard, RuPay)', desc: 'Bank instant discounts apply automatically' },
                  settings.codEnabled && { id: 'cod', label: 'Cash on Delivery (COD)', desc: 'Pay with cash or UPI at the doorstep upon arrival' },
                ]
                  .filter(Boolean)
                  .map((pay) => (
                    <label
                      key={pay.id}
                      className={`block p-3.5 border rounded-md cursor-pointer transition-colors ${
                        paymentMethod === pay.id
                          ? 'border-brand-600 bg-mist-50/80 shadow-sm'
                          : 'border-mist-300 hover:border-mist-500 bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="radio"
                          name="payment"
                          checked={paymentMethod === pay.id}
                          onChange={() => setPaymentMethod(pay.id)}
                          className="mt-1 accent-brand-700"
                        />
                        <div className="text-xs">
                          <span className="font-bold text-black block">{pay.label}</span>
                          <span className="text-grey-500 text-[11px] block mt-0.5">{pay.desc}</span>
                        </div>
                      </div>
                    </label>
                  ))}
              </div>

              {paymentMethod === 'upi' && (
                <div className="pt-3 border-t border-mist-200">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-black block mb-1.5">
                    Enter UPI ID (VPA)
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    className="input text-xs"
                    placeholder="mobilenumber@upi"
                  />
                </div>
              )}
            </div>

            {errorMsg && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md p-3">{errorMsg}</p>}

            <button
              type="submit"
              disabled={isProcessing || isBlocked}
              className="w-full py-4 bg-brand-700 text-white text-xs uppercase tracking-wider font-bold rounded-md hover:bg-brand-800 transition-all flex items-center justify-center gap-2 shadow-subtle disabled:opacity-50"
            >
              {isProcessing ? (
                <span>Confirming Order with Verified Sellers…</span>
              ) : (
                <>
                  <span>Place Order & Pay {formatPrice(finalPayable)}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Right Summary Panel */}
          <div className="lg:col-span-5 sticky top-24 p-5 rounded-lg border border-mist-300 bg-mist-50 space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-black pb-2 border-b border-mist-200">
              Items in this Shipment ({items.length})
            </h2>

            <div className="divide-y divide-mist-200 max-h-72 overflow-y-auto no-scrollbar">
              {items.map((it) => (
                <div key={it.itemKey} className="py-2.5 flex items-center gap-3">
                  <img src={it.image} alt={it.title} width={48} height={56} className="w-12 h-14 object-cover rounded border border-mist-300" />
                  <div className="flex-1 min-w-0 text-xs">
                    <p className="font-medium text-black truncate">{it.title}</p>
                    <p className="text-[11px] text-grey-500">
                      Qty: {it.quantity} • {it.selectedSize}
                    </p>
                    <p className="font-bold text-black mt-0.5">{formatPrice(it.price * it.quantity)}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-mist-300 space-y-1.5 text-xs text-grey-700">
              <div className="flex justify-between">
                <span>Cart Subtotal</span>
                <span>{formatPrice(preview ? Math.round((preview.subtotalPaise || 0) / 100) : cartTotalBeforeWallet)}</span>
              </div>
              {(preview?.discountPaise > 0 || getDiscountAmount() > 0) && (
                <div className="flex justify-between text-brand-700 font-semibold">
                  <span>Offer Discount</span>
                  <span>- {formatPrice(preview?.discountPaise > 0 ? Math.round(preview.discountPaise / 100) : getDiscountAmount())}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Shipping</span>
                {preview?.shippingPaise > 0 ? (
                  <span>{formatPrice(Math.round(preview.shippingPaise / 100))}</span>
                ) : (
                  <span className="text-status-success font-semibold">FREE</span>
                )}
              </div>
              {preview?.gstPaise > 0 && (
                <div className="flex justify-between">
                  <span>GST (5%)</span>
                  <span>{formatPrice(Math.round(preview.gstPaise / 100))}</span>
                </div>
              )}
              {preview?.platformFeePaise > 0 && (
                <div className="flex justify-between">
                  <span>Platform Fee</span>
                  <span>{formatPrice(Math.round(preview.platformFeePaise / 100))}</span>
                </div>
              )}
              {preview?.offerFeePaise > 0 && (
                <div className="flex justify-between">
                  <span>Offer Fee</span>
                  <span>{formatPrice(Math.round(preview.offerFeePaise / 100))}</span>
                </div>
              )}
              {walletApplied > 0 && (
                <div className="flex justify-between text-brand-700 font-semibold">
                  <span>MAFTH Wallet Used</span>
                  <span>- {formatPrice(walletApplied)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-black pt-2 border-t border-mist-200">
                <span>Total Amount to Pay</span>
                <span>{formatPrice(finalPayable)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
