import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  MapPin,
  Heart,
  User,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  Store,
  ShieldCheck,
  X,
  ArrowRight,
  LayoutDashboard,
  Gift,
  Trophy,
  Menu,
  Clock,
  TrendingUp,
  Coins,
  Package,
} from 'lucide-react';
import Logo from '../ui/Logo';
import BagPlusIcon from '../ui/BagPlusIcon';
import { useCartStore } from '../../store/useCartStore';
import { useWishlistStore } from '../../store/useWishlistStore';
import { useAuthStore, ROLES, ROLE_LABELS, ROLE_HOME } from '../../store/useAuthStore';
import { api, normalizeProduct } from '../../lib/api';
import { formatPrice } from '../../lib/utils';
import { useUiStore } from '../../store/useUiStore';

export default function Header() {
  const navigate = useNavigate();
  const { getTotalCount, openDrawer, deliveryPincode, deliveryCity, setPincode } = useCartStore();
  const { getCount: getWishlistCount } = useWishlistStore();
  const { currentRole, user: customer, isAuthenticated, staff, logout } = useAuthStore();
  const user = staff ? { ...customer, name: staff.name, email: staff.email, loyaltyTier: ROLE_LABELS[currentRole] } : customer;
  const isStaff = isAuthenticated && currentRole !== ROLES.USER;
  const dashboardPath = ROLE_HOME[currentRole] || '/';

  const openOffers = useUiStore((s) => s.openOffers);
  const [departments, setDepartments] = useState([]);
  const [popularKeywords, setPopularKeywords] = useState([]);
  const [recentSearches, setRecentSearches] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('mafth-recent-searches') || '[]');
    } catch {
      return [];
    }
  });
  const addRecentSearch = (_uid, term) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
      localStorage.setItem('mafth-recent-searches', JSON.stringify(next));
      return next;
    });
  };
  const clearRecentSearches = () => {
    setRecentSearches([]);
    localStorage.removeItem('mafth-recent-searches');
  };

  useEffect(() => {
    api.get('/catalog/categories').then((d) => setDepartments(d || [])).catch(() => {});
    api.get('/catalog/keywords/popular').then((k) => setPopularKeywords((k || []).map((t) => (typeof t === 'string' ? { term: t } : t)))).catch(() => {});
  }, []);

  const leaderboardOn = true;
  const coinsEnabled = true;
  const coinBalance = customer?.coinBalance ?? 0;

  const visibleDepartments = departments.filter((d) => d.enabled !== false);
  const cartCount = getTotalCount();
  const wishlistCount = getWishlistCount();

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [suggestions, setSuggestions] = useState({ products: [], categories: [], vendors: [], isSimilar: false });
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [tempPincode, setTempPincode] = useState(deliveryPincode);
  const [activeMegaCategory, setActiveMegaCategory] = useState(null);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  // Mobile 3-level category accordion drawer
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openMobileDept, setOpenMobileDept] = useState(null);

  const searchRef = useRef(null);
  const megaMenuRef = useRef(null);

  // Shrink header on scroll
  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 30);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Close popovers when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setIsSearchOpen(false);
      }
      if (megaMenuRef.current && !megaMenuRef.current.contains(event.target)) {
        setActiveMegaCategory(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced live search suggestions (220ms)
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSuggestions({ products: [], categories: [], vendors: [] });
      return;
    }
    const timer = setTimeout(() => {
      api.get(`/catalog/suggest?q=${encodeURIComponent(q)}`).then((res) => {
        const direct = (res?.products || []).map(normalizeProduct);
        const similar = direct.length === 0 ? (res?.similar || []).map(normalizeProduct) : [];
        setSuggestions({
          products: direct.length ? direct : similar,
          categories: res?.categories || [],
          vendors: res?.vendors || [],
          isSimilar: direct.length === 0 && similar.length > 0,
        });
      }).catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const executeSearch = (term, cat = selectedCategory) => {
    const clean = (term || '').trim();
    if (!clean && cat === 'all') return;
    if (clean) addRecentSearch(customer?.id, clean);
    setSearchQuery(clean);
    setIsSearchOpen(false);
    const params = new URLSearchParams();
    if (clean) params.set('q', clean);
    if (cat && cat !== 'all') params.set('cat', cat);
    navigate(`/search?${params.toString()}`);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    executeSearch(searchQuery, selectedCategory);
  };

  const handlePincodeSave = (e) => {
    e.preventDefault();
    if (tempPincode.trim().length === 6) {
      const cities = {
        '110001': 'New Delhi',
        '400001': 'Mumbai',
        '560038': 'Bengaluru',
        '600001': 'Chennai',
        '700001': 'Kolkata',
        '500001': 'Hyderabad',
      };
      setPincode(tempPincode, cities[tempPincode] || 'Metro Zone');
      setIsLocationModalOpen(false);
    }
  };

  const hasQuery = searchQuery.trim().length >= 2;
  const hasAnySuggestion =
    suggestions.products.length > 0 || suggestions.categories.length > 0 || suggestions.vendors.length > 0;

  return (
    <header className={`sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-mist-300 transition-all duration-300 ${isScrolled ? 'shadow-card' : ''}`}>
      {/* 1. TOP UTILITY BAR */}
      <div className={`bg-brand-800 text-[11px] text-white/80 transition-all duration-300 overflow-hidden ${isScrolled ? 'max-h-0 opacity-0 py-0' : 'max-h-10 opacity-100'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-8 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsLocationModalOpen(true)}
              className="flex items-center gap-1.5 hover:text-white transition-colors focus:outline-none"
            >
              <MapPin className="w-3.5 h-3.5 text-marigold-400" />
              <span className="hidden sm:inline">Deliver to:</span>
              <strong className="text-white font-semibold underline decoration-marigold-400 underline-offset-2">
                {deliveryCity} {deliveryPincode}
              </strong>
            </button>
            <span className="hidden sm:inline-block text-white/30">|</span>
            <span className="hidden sm:inline-flex items-center gap-1 text-white/80">
              <ShieldCheck className="w-3 h-3 text-marigold-400" />
              Verified vendors across {visibleDepartments.length} departments
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={openOffers}
              className="flex items-center gap-1.5 bg-marigold-400 text-black rounded-full px-2.5 py-0.5 font-bold hover:bg-marigold-300 transition-colors"
            >
              <Gift className="w-3 h-3" />
              <span className="sm:hidden">Offers</span>
              <span className="hidden sm:inline">Offers & New Launches</span>
            </button>
            {isStaff && (
              <Link
                to={dashboardPath}
                className="hidden sm:flex items-center gap-1 bg-white/10 hover:bg-white/20 rounded-full px-2.5 py-0.5 font-semibold text-white transition-colors"
              >
                <LayoutDashboard className="w-3 h-3" />
                <span>{ROLE_LABELS[currentRole]} Dashboard</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* 2. MAIN HEADER BAR */}
      <div className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-3 gap-y-2.5 sm:gap-x-6 transition-all duration-300 ${isScrolled ? 'py-2 sm:py-2.5' : 'py-2.5 sm:py-3.5'}`}>
        {/* Mobile menu button + Brand logo */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open categories menu"
            className="md:hidden p-1.5 -ml-1 rounded-md text-black hover:bg-mist-100"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Logo size="md" />
          <div>
            <span className="block font-display text-lg font-extrabold tracking-tight text-brand-700 leading-none">
              MAFTH
            </span>
            <span className="block text-[9px] uppercase tracking-widest text-brand-600 font-medium">
              <span className="hidden sm:inline">Multi-Vendor </span>Marketplace
            </span>
          </div>
        </div>

        {/* Prominent Search-First Bar (sticky on mobile too because header is sticky) */}
        <div ref={searchRef} className="order-last md:order-none basis-full md:basis-auto md:flex-1 max-w-2xl relative">
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center border-2 border-brand-700 rounded-full overflow-hidden transition-colors bg-white focus-within:ring-4 focus-within:ring-brand-100"
          >
            <div className="hidden md:flex items-center pl-3 pr-2 border-r border-mist-300 text-xs text-grey-700 bg-mist-100 h-10">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                aria-label="Filter search by department"
                className="bg-transparent pr-4 focus:outline-none cursor-pointer font-medium text-xs text-black"
              >
                <option value="all">All Departments</option>
                {visibleDepartments.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 flex items-center px-3">
              <Search className="w-4 h-4 text-grey-400 mr-2 flex-shrink-0" />
              <input
                type="text"
                placeholder="Search products, brands, categories & shops…"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchOpen(true);
                }}
                onFocus={() => setIsSearchOpen(true)}
                className="w-full min-w-0 text-sm bg-transparent py-2 focus:outline-none placeholder:text-grey-400 text-black"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search input"
                  className="p-1 text-grey-400 hover:text-black"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="submit"
              aria-label="Search catalogue"
              className="px-4 sm:px-6 h-9 md:h-10 bg-marigold-400 text-black hover:bg-marigold-300 transition-colors flex items-center justify-center text-xs font-bold uppercase tracking-wider"
            >
              <Search className="w-4 h-4 sm:hidden" />
              <span className="hidden sm:inline">Search</span>
            </button>
          </form>

          {/* Search Dropdown: Empty -> Recent + Popular | Typing -> Products + Categories + Vendors */}
          {isSearchOpen && (
            <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-mist-300 rounded-xl shadow-lift z-50 overflow-hidden max-h-[75vh] overflow-y-auto">
              {!hasQuery ? (
                <div className="p-4 space-y-4">
                  {/* Recent Searches */}
                  {recentSearches.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-grey-500 mb-2">
                        <span className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" /> Recent Searches
                        </span>
                        <button
                          type="button"
                          onClick={() => clearRecentSearches(customer?.id)}
                          className="text-brand-700 hover:underline normal-case font-semibold"
                        >
                          Clear
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {recentSearches.map((term) => (
                          <button
                            key={term}
                            type="button"
                            onClick={() => executeSearch(term)}
                            className="px-2.5 py-1 rounded-full bg-mist-100 hover:bg-brand-50 hover:text-brand-700 text-xs font-medium text-grey-700 transition-colors"
                          >
                            {term}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Popular Searches */}
                  {popularKeywords.length > 0 && (
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-grey-500 mb-2">
                        <TrendingUp className="w-3.5 h-3.5 text-brand-700" /> Popular Searches
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {popularKeywords.map((k) => (
                          <button
                            key={k.id}
                            type="button"
                            onClick={() => executeSearch(k.term)}
                            className="px-2.5 py-1 rounded-full bg-marigold-50 border border-marigold-200 hover:bg-marigold-100 text-xs font-semibold text-black transition-colors"
                          >
                            {k.term}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : hasAnySuggestion ? (
                <div className="divide-y divide-mist-200">
                  {suggestions.products.length > 0 && (
                    <div>
                      <div className="px-3 py-1.5 bg-mist-50 text-[10px] font-bold uppercase tracking-wider text-grey-500 flex justify-between">
                        <span>{suggestions.isSimilar ? 'Similar items you may like' : 'Products'}</span>
                        <span>Enter to see all</span>
                      </div>
                      <div className="divide-y divide-mist-100">
                        {suggestions.products.map((item) => (
                          <Link
                            key={item.id}
                            to={`/product/${item.slug || item.id}`}
                            onClick={() => {
                              addRecentSearch(customer?.id, searchQuery);
                              setIsSearchOpen(false);
                            }}
                            className="flex items-center gap-3 p-2.5 hover:bg-mist-50 transition-colors group"
                          >
                            <img
                              src={item.image}
                              alt={item.title}
                              width={40}
                              height={40}
                              className="w-10 h-10 object-cover rounded border border-mist-300 bg-mist-100"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-semibold text-black group-hover:text-brand-700 truncate">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-grey-500 flex items-center gap-2">
                                <span>{item.brand}</span>
                                <span>•</span>
                                <span className="font-semibold text-black">{formatPrice(item.price)}</span>
                              </div>
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-grey-400 group-hover:text-brand-700" />
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  {suggestions.categories.length > 0 && (
                    <div className="p-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-grey-500 mb-1.5 px-1">
                        Categories
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {suggestions.categories.map((c, idx) => (
                          <Link
                            key={idx}
                            to={c.path}
                            onClick={() => setIsSearchOpen(false)}
                            className="px-2.5 py-1 rounded-full bg-brand-50 text-brand-800 text-xs font-semibold hover:bg-brand-100"
                          >
                            {c.label}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  {suggestions.vendors.length > 0 && (
                    <div className="p-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-grey-500 mb-1.5 px-1">
                        Verified Shops
                      </div>
                      <div className="space-y-1">
                        {suggestions.vendors.map((v) => (
                          <Link
                            key={v.id}
                            to={`/vendor/${v.slug}`}
                            onClick={() => setIsSearchOpen(false)}
                            className="flex items-center gap-2.5 p-1.5 rounded-md hover:bg-mist-50"
                          >
                            <img src={v.logo} alt={v.name} className="w-7 h-7 rounded-full object-cover border border-mist-300" />
                            <div className="text-xs">
                              <div className="font-semibold text-black">{v.name}</div>
                              <div className="text-[10px] text-grey-500">{v.location}</div>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 text-center text-xs text-grey-500">
                  Press <strong>Enter</strong> to see items related to &ldquo;{searchQuery}&rdquo;.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Action Icons: Account, Wishlist, Cart */}
        <div className="flex items-center gap-1 sm:gap-3">
          {/* Account Menu */}
          <div className="relative">
            <button
              onClick={() => setIsAccountMenuOpen(!isAccountMenuOpen)}
              className="flex items-center gap-2 p-1.5 sm:px-2.5 sm:py-1.5 rounded hover:bg-mist-100 transition-colors text-black"
            >
              <User className="w-5 h-5 text-black" />
              <div className="hidden xl:block text-left text-xs leading-tight">
                <span className="text-[10px] text-grey-500 block">Hello,</span>
                <span className="font-semibold text-black truncate max-w-[80px] block">{user?.name ? user.name.split(' ')[0] : 'Sign in'}</span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-grey-500 hidden sm:block" />
            </button>

            {isAccountMenuOpen && (
              <div
                onMouseLeave={() => setIsAccountMenuOpen(false)}
                className="absolute right-0 mt-2 w-60 bg-white border border-mist-300 rounded-lg shadow-lift p-2 z-50 text-xs"
              >
                <div className="p-2 border-b border-mist-200">
                  <p className="font-semibold text-black">{user?.name || 'Welcome to MAFTH'}</p>
                  <p className="text-[11px] text-grey-500 truncate">{user?.email || 'Sign in to track orders, returns and refunds'}</p>
                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                    {user?.loyaltyTier && (
                      <span className="text-[10px] bg-marigold-100 text-marigold-700 px-1.5 py-0.5 rounded font-semibold">
                        {user.loyaltyTier}
                      </span>
                    )}
                    {coinsEnabled && !isStaff && (
                      <Link
                        to="/profile?tab=coins"
                        onClick={() => setIsAccountMenuOpen(false)}
                        className="inline-flex items-center gap-1 text-[10px] bg-brand-50 text-brand-800 px-2 py-0.5 rounded font-bold hover:bg-brand-100"
                      >
                        <Coins className="w-3 h-3 text-marigold-600" /> {coinBalance} Coins
                      </Link>
                    )}
                  </div>
                </div>
                <div className="py-1 space-y-0.5">
                  <Link
                    to="/orders"
                    onClick={() => setIsAccountMenuOpen(false)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded hover:bg-mist-100 text-black font-medium"
                  >
                    <Package className="w-3.5 h-3.5 text-brand-700" /> My Orders
                  </Link>
                  {coinsEnabled && (
                    <Link
                      to="/profile?tab=coins"
                      onClick={() => setIsAccountMenuOpen(false)}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded hover:bg-mist-100 text-black"
                    >
                      <span className="flex items-center gap-1.5">
                        <Coins className="w-3.5 h-3.5 text-marigold-600" /> MAFTH Coins
                      </span>
                      <span className="font-bold text-brand-700">{coinBalance}</span>
                    </Link>
                  )}
                  <Link
                    to="/profile"
                    onClick={() => setIsAccountMenuOpen(false)}
                    className="block px-2.5 py-1.5 rounded hover:bg-mist-100 text-black"
                  >
                    Profile & Addresses
                  </Link>
                  <Link
                    to="/wishlist"
                    onClick={() => setIsAccountMenuOpen(false)}
                    className="block px-2.5 py-1.5 rounded hover:bg-mist-100 text-black"
                  >
                    Saved Items ({wishlistCount})
                  </Link>
                  {leaderboardOn && (
                    <Link
                      to="/leaderboard"
                      onClick={() => setIsAccountMenuOpen(false)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded hover:bg-mist-100 text-black"
                    >
                      <Trophy className="w-3.5 h-3.5 text-marigold-500" /> Top Buyers Leaderboard
                    </Link>
                  )}
                  <Link
                    to="/help"
                    onClick={() => setIsAccountMenuOpen(false)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded hover:bg-mist-100 text-black"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-grey-500" /> Help Centre
                  </Link>
                  <Link
                    to="/partner-with-us"
                    onClick={() => setIsAccountMenuOpen(false)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded hover:bg-marigold-50 text-black font-semibold"
                  >
                    <Store className="w-3.5 h-3.5 text-brand-700" /> Sell on MAFTH
                  </Link>
                  <Link
                    to={isStaff ? dashboardPath : '/login'}
                    onClick={() => setIsAccountMenuOpen(false)}
                    className="block px-2.5 py-1.5 rounded hover:bg-brand-50 text-brand-700 font-semibold"
                  >
                    {isStaff ? `${ROLE_LABELS[currentRole]} Dashboard` : 'Login'}
                  </Link>
                  {isAuthenticated && (
                    <button
                      onClick={() => {
                        logout();
                        setIsAccountMenuOpen(false);
                      }}
                      className="block w-full text-left px-2.5 py-1.5 rounded hover:bg-mist-100 text-grey-600"
                    >
                      Log out
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Wishlist Button */}
          <Link
            to="/wishlist"
            className="relative p-2 rounded hover:bg-mist-100 transition-colors text-black"
            aria-label="Wishlist"
          >
            <Heart className="w-5 h-5" />
            {wishlistCount > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 bg-brand-700 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                {wishlistCount}
              </span>
            )}
          </Link>

          {/* Cart Bag with Animated Badge */}
          <button
            onClick={openDrawer}
            className="relative flex items-center gap-2 p-2 sm:px-3.5 sm:py-2 bg-brand-700 text-white rounded-full hover:bg-brand-800 transition-all active:scale-95"
            aria-label="Shopping Cart Bag"
          >
            <BagPlusIcon className="w-4 h-4" showPlus={false} />
            <span className="text-xs font-semibold hidden md:inline">Bag</span>
            <AnimatePresence mode="popLayout">
              {cartCount > 0 && (
                <motion.span
                  key={cartCount}
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.5, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                  className="min-w-[18px] h-[18px] px-1 bg-marigold-400 text-black text-[10px] font-extrabold rounded-full flex items-center justify-center"
                >
                  {cartCount}
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        </div>
      </div>

      {/* 3. 3-LEVEL CATEGORY MEGA-MENU STRIP (Desktop) */}
      <nav ref={megaMenuRef} className="hidden md:block bg-white border-t border-mist-200 relative" aria-label="Departments">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <ul className="flex items-center justify-between text-xs font-medium text-grey-700 py-2 overflow-x-auto no-scrollbar gap-1">
            <li className="flex-shrink-0" onMouseEnter={() => setActiveMegaCategory(null)}>
              <Link
                to="/shops"
                className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-700 text-white font-semibold hover:bg-brand-800"
              >
                <Store className="w-3.5 h-3.5" /> All Shops
              </Link>
            </li>
            {visibleDepartments.map((cat) => (
              <li
                key={cat.id}
                onMouseEnter={() => setActiveMegaCategory(cat)}
                className="relative flex-shrink-0"
              >
                <Link
                  to={`/category/${cat.slug}`}
                  className={`hover:text-brand-700 transition-colors px-2.5 py-1 flex items-center gap-1 ${
                    activeMegaCategory?.id === cat.id ? 'text-brand-700 font-semibold bg-brand-50 rounded-full' : ''
                  }`}
                >
                  <span>{cat.name}</span>
                  <ChevronDown className="w-3 h-3 text-grey-400" />
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* 3-level Mega-menu Flyout: Department -> Category Groups -> Sub-categories */}
        {activeMegaCategory && (
          <div
            onMouseLeave={() => setActiveMegaCategory(null)}
            className="absolute top-full left-0 right-0 bg-white border-b border-mist-300 shadow-lift py-6 z-40"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-12 gap-6">
              <div className="col-span-3 border-r border-mist-200 pr-5">
                <span className="text-[10px] uppercase font-bold text-brand-600 tracking-wider">Department</span>
                <h3 className="font-display text-xl font-bold text-black mt-1 mb-2">{activeMegaCategory.name}</h3>
                <p className="text-xs text-grey-600 mb-4 leading-relaxed">{activeMegaCategory.description}</p>
                <Link
                  to={`/category/${activeMegaCategory.slug}`}
                  onClick={() => setActiveMegaCategory(null)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 underline underline-offset-4 hover:text-brand-900"
                >
                  <span>Shop All {activeMegaCategory.name}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="col-span-6 grid grid-cols-2 lg:grid-cols-3 gap-5">
                {(activeMegaCategory.groups || [])
                  .filter((g) => g.enabled !== false)
                  .map((grp) => (
                    <div key={grp.id}>
                      <Link
                        to={`/category/${activeMegaCategory.slug}/${grp.slug}`}
                        onClick={() => setActiveMegaCategory(null)}
                        className="text-xs font-bold text-black hover:text-brand-700 block pb-1.5 mb-2 border-b border-mist-200"
                      >
                        {grp.name}
                      </Link>
                      <ul className="space-y-1.5 text-xs">
                        {(grp.subcategories || [])
                          .filter((s) => s.enabled !== false)
                          .map((sub) => (
                            <li key={sub.id}>
                              <Link
                                to={`/category/${activeMegaCategory.slug}/${grp.slug}/${sub.slug}`}
                                onClick={() => setActiveMegaCategory(null)}
                                className="text-grey-600 hover:text-brand-700 transition-colors block"
                              >
                                {sub.name}
                              </Link>
                            </li>
                          ))}
                      </ul>
                    </div>
                  ))}
              </div>

              <div className="col-span-3">
                <div className="relative rounded-lg overflow-hidden aspect-[4/3] group border border-mist-300">
                  <img
                    src={activeMegaCategory.image}
                    alt={activeMegaCategory.name}
                    width={320}
                    height={240}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-brand-950/75 to-transparent flex items-end p-3">
                    <span className="text-xs text-white font-semibold">Explore {activeMegaCategory.name}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </nav>

      {/* Mobile 3-Level Accordion Category Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="absolute inset-0 bg-black/50"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className="relative w-80 max-w-[85vw] bg-white h-full flex flex-col shadow-2xl"
            >
              <div className="px-4 py-3.5 bg-brand-900 text-white flex items-center justify-between">
                <span className="font-display text-base font-bold">Browse Departments</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                  className="p-1 rounded hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-mist-200">
                <div className="p-3 bg-mist-50 flex gap-2">
                  <Link
                    to="/shops"
                    onClick={() => setMobileMenuOpen(false)}
                    className="btn-primary !py-2 !px-3 text-xs flex-1"
                  >
                    <Store className="w-3.5 h-3.5" /> All Shops
                  </Link>
                  <Link
                    to="/orders"
                    onClick={() => setMobileMenuOpen(false)}
                    className="btn-ghost !py-2 !px-3 text-xs flex-1"
                  >
                    <Package className="w-3.5 h-3.5" /> My Orders
                  </Link>
                </div>

                {visibleDepartments.map((dept) => {
                  const isOpen = openMobileDept === dept.id;
                  return (
                    <div key={dept.id}>
                      <button
                        type="button"
                        onClick={() => setOpenMobileDept(isOpen ? null : dept.id)}
                        className="w-full px-4 py-3 flex items-center justify-between text-left text-sm font-bold text-black hover:bg-mist-50"
                      >
                        <span>{dept.name}</span>
                        {isOpen ? <ChevronDown className="w-4 h-4 text-brand-700" /> : <ChevronRight className="w-4 h-4 text-grey-400" />}
                      </button>
                      {isOpen && (
                        <div className="px-4 pb-3 space-y-3 bg-mist-50/70">
                          <Link
                            to={`/category/${dept.slug}`}
                            onClick={() => setMobileMenuOpen(false)}
                            className="inline-block text-xs font-bold text-brand-700 underline pt-1"
                          >
                            View all in {dept.name}
                          </Link>
                          {(dept.groups || [])
                            .filter((g) => g.enabled !== false)
                            .map((grp) => (
                              <div key={grp.id}>
                                <Link
                                  to={`/category/${dept.slug}/${grp.slug}`}
                                  onClick={() => setMobileMenuOpen(false)}
                                  className="text-xs font-bold text-black block mb-1"
                                >
                                  {grp.name}
                                </Link>
                                <div className="flex flex-wrap gap-1.5">
                                  {(grp.subcategories || [])
                                    .filter((s) => s.enabled !== false)
                                    .map((sub) => (
                                      <Link
                                        key={sub.id}
                                        to={`/category/${dept.slug}/${grp.slug}/${sub.slug}`}
                                        onClick={() => setMobileMenuOpen(false)}
                                        className="px-2.5 py-1 rounded-full bg-white border border-mist-300 text-[11px] font-medium text-grey-700"
                                      >
                                        {sub.name}
                                      </Link>
                                    ))}
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Pincode Change Modal */}
      {isLocationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-lg border border-mist-300 shadow-2xl max-w-sm w-full p-6 relative">
            <button
              onClick={() => setIsLocationModalOpen(false)}
              className="absolute top-4 right-4 text-grey-400 hover:text-black"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="font-display text-lg font-bold text-black mb-1">Choose Delivery Location</h3>
            <p className="text-xs text-grey-600 mb-4">
              Enter your Indian 6-digit postal code to see real-time vendor shipping speeds.
            </p>
            <form onSubmit={handlePincodeSave} className="space-y-4">
              <input
                type="text"
                maxLength={6}
                value={tempPincode}
                onChange={(e) => setTempPincode(e.target.value.replace(/\D/g, ''))}
                placeholder="e.g. 560038"
                className="w-full text-sm font-semibold tracking-widest text-center py-2.5 border border-mist-300 rounded focus:border-brand-600 focus:outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsLocationModalOpen(false)}
                  className="flex-1 py-2 text-xs border border-mist-300 rounded hover:bg-mist-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 text-xs bg-brand-700 text-white font-semibold rounded hover:bg-brand-800"
                >
                  Update Pincode
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
}
