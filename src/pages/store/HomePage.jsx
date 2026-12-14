import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TrendingUp } from 'lucide-react';
import HeroCarousel from '../../components/storefront/HeroCarousel';
import CategoryIconStrip from '../../components/storefront/CategoryIconStrip';
import DealOfTheDayRail from '../../components/storefront/DealOfTheDayRail';
import BankOffersStrip from '../../components/storefront/BankOffersStrip';
import FeaturedVendorsRail from '../../components/storefront/FeaturedVendorsRail';
import EditorialBanner from '../../components/storefront/EditorialBanner';
import CategoryProductRail from '../../components/storefront/CategoryProductRail';
import ScrollReveal from '../../components/ui/ScrollReveal';
import Seo from '../../components/ui/Seo';
import { api, normalizeProduct } from '../../lib/api';
import { LeaderboardSection } from '../../components/storefront/Leaderboard';

export default function HomePage() {
  const [deals, setDeals] = useState([]);
  const [featured, setFeatured] = useState([]);
  const [mensFashion, setMensFashion] = useState([]);
  const [womensFashion, setWomensFashion] = useState([]);
  const [electronics, setElectronics] = useState([]);
  const [homeKitchen, setHomeKitchen] = useState([]);
  const [popularKeywords, setPopularKeywords] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadHomeData() {
      try {
        const [
          dealsRes,
          featuredRes,
          mensRes,
          womensRes,
          elecRes,
          homeRes,
          kwRes,
        ] = await Promise.all([
          api.get('/catalog/products?deals=true&pageSize=8'),
          api.get('/catalog/products?featured=true&pageSize=8'),
          api.get('/catalog/products?department=mens-fashion&pageSize=4'),
          api.get('/catalog/products?department=womens-fashion&pageSize=4'),
          api.get('/catalog/products?department=electronics&pageSize=4'),
          api.get('/catalog/products?department=home-kitchen&pageSize=4'),
          api.get('/catalog/keywords/popular').catch(() => []),
        ]);

        setDeals((dealsRes.items || []).map(normalizeProduct));
        setFeatured((featuredRes.items || []).map(normalizeProduct));
        setMensFashion((mensRes.items || []).map(normalizeProduct));
        setWomensFashion((womensRes.items || []).map(normalizeProduct));
        setElectronics((elecRes.items || []).map(normalizeProduct));
        setHomeKitchen((homeRes.items || []).map(normalizeProduct));
        setPopularKeywords((kwRes || []).map((term) => (typeof term === 'string' ? { term } : term)));
      } catch (err) {
        console.error('Failed to load home products:', err);
      } finally {
        setLoading(false);
      }
    }

    loadHomeData();
  }, []);

  return (
    <div className="w-full bg-white overflow-hidden">
      <Seo
        path="/"
        jsonLd={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Organization',
              name: 'MAFTH',
              url: 'https://mafth.in',
              logo: 'https://mafth.in/logo.jpg',
            },
            {
              '@type': 'WebSite',
              name: 'MAFTH',
              url: 'https://mafth.in',
              potentialAction: {
                '@type': 'SearchAction',
                target: 'https://mafth.in/search?q={search_term_string}',
                'query-input': 'required name=search_term_string',
              },
            },
          ],
        }}
      />
      {/* 1. HERO CAROUSEL */}
      <ScrollReveal variant="fade-in" duration={0.8}>
        <HeroCarousel />
      </ScrollReveal>

      {/* BRAND ORIGIN STATEMENT + POPULAR SEARCHES STRIP */}
      <section className="bg-brand-900 text-white border-b border-brand-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Every brand has an origin.{' '}
              <span className="text-marigold-400">Discover yours.</span>
            </h1>
            <p className="text-xs text-white/70 mt-0.5">
              Direct from verified Indian ateliers, guilds, and independent makers.
            </p>
          </div>
          {popularKeywords.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-marigold-300 flex-shrink-0">
                <TrendingUp className="w-3.5 h-3.5" /> Popular:
              </span>
              {popularKeywords.map((k) => (
                <Link
                  key={k.term || k.id}
                  to={`/search?q=${encodeURIComponent(k.term)}`}
                  className="px-3 py-1 rounded-full bg-white/10 hover:bg-marigold-400 hover:text-black text-white text-[11px] font-semibold whitespace-nowrap transition-colors flex-shrink-0"
                >
                  {k.term}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 2. CATEGORY ICON STRIP (FLIPKART STYLE CIRCLES) */}
      <ScrollReveal variant="fade-up" delay={0.1}>
        <CategoryIconStrip />
      </ScrollReveal>

      {/* 3. DEAL OF THE DAY WITH LIVE COUNTDOWN TIMER */}
      {deals.length > 0 && (
        <ScrollReveal variant="fade-up" delay={0.15}>
          <DealOfTheDayRail deals={deals} />
        </ScrollReveal>
      )}

      {/* 4. TOP PICKS FOR YOU */}
      {featured.length > 0 && (
        <ScrollReveal variant="fade-up" delay={0.1}>
          <CategoryProductRail
            title="Top Curated Picks for You"
            keywords={['top picks','best sellers','new arrivals','handmade','gifts']}
            subtitle="Algorithmically Selected For Discerning Taste"
            products={featured}
            viewAllLink="/search?filter=top-picks"
            bg="bg-white"
            count={4}
          />
        </ScrollReveal>
      )}

      {/* 5. BANK OFFERS & COUPON STRIP */}
      <ScrollReveal variant="fade-up" delay={0.15}>
        <BankOffersStrip />
      </ScrollReveal>

      {/* 6. CATEGORY-WISE RAIL: MEN'S HANDLOOM & LINEN */}
      {mensFashion.length > 0 && (
        <ScrollReveal variant="fade-up" delay={0.1}>
          <CategoryProductRail
            title="Handloom Linen & Tailored Menswear"
            keywords={['linen shirt','kurta','menswear','handloom','trousers']}
            subtitle="Department Showcase • 01"
            categorySlug="mens-fashion"
            products={mensFashion}
            bg="bg-mist-50"
            count={4}
          />
        </ScrollReveal>
      )}

      {/* 7. EDITORIAL BANNER 01 (LIGHT BAND) */}
      <ScrollReveal variant="clip-reveal" duration={0.9}>
        <EditorialBanner inverted={false} />
      </ScrollReveal>

      {/* 8. CATEGORY-WISE RAIL: WOMEN'S SILKS & FESTIVE DRESSES */}
      {womensFashion.length > 0 && (
        <ScrollReveal variant="fade-up" delay={0.1}>
          <CategoryProductRail
            title="Master Weaves: Varanasi & Chanderi Silks"
            keywords={['silk saree','chanderi','banarasi','festive dress','dupatta']}
            subtitle="Department Showcase • 02"
            categorySlug="womens-fashion"
            products={womensFashion}
            bg="bg-white"
            count={4}
          />
        </ScrollReveal>
      )}

      {/* 9. FEATURED INDEPENDENT VENDORS & BRAND STORES */}
      <ScrollReveal variant="fade-up" delay={0.15}>
        <FeaturedVendorsRail />
      </ScrollReveal>

      {/* 10. EDITORIAL BANNER 02 (EMERALD BAND) */}
      <ScrollReveal variant="clip-reveal" duration={0.9}>
        <EditorialBanner inverted={true} />
      </ScrollReveal>

      {/* 11. CATEGORY-WISE RAIL: HOROLOGY & AUDIO ESSENTIALS */}
      {electronics.length > 0 && (
        <ScrollReveal variant="fade-up" delay={0.1}>
          <CategoryProductRail
            title="Audiophile Equipment & Minimalist Tech"
            keywords={['headphones','speakers','watch','earbuds','smart gadgets']}
            subtitle="Department Showcase • 03"
            categorySlug="electronics"
            products={electronics}
            bg="bg-mist-50"
            count={4}
          />
        </ScrollReveal>
      )}

      {/* TOP 20 BUYERS LEADERBOARD (shown only when Admin turns it on) */}
      <LeaderboardSection />

      {/* 12. RECENTLY VIEWED RAIL */}
      {homeKitchen.length > 0 && (
        <ScrollReveal variant="fade-up" delay={0.1}>
          <CategoryProductRail
            title="Recently Viewed & Trending Across India"
            keywords={['home decor','kitchenware','cookware','furniture','bedsheets']}
            subtitle="Live Community Activity"
            categorySlug="home-kitchen"
            products={homeKitchen}
            bg="bg-white"
            count={4}
          />
        </ScrollReveal>
      )}
    </div>
  );
}
