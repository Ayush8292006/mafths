import { useEffect } from 'react';

const SITE_URL = 'https://mafth.in';

function setMeta(attr, key, value) {
  if (!value) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

function setCanonical(url) {
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

/**
 * Lightweight per-page SEO manager (document.title, meta, Open Graph, Twitter, canonical, robots, JSON-LD).
 */
export default function Seo({
  title,
  description,
  image,
  path,
  type = 'website',
  noIndex = false,
  jsonLd = null,
}) {
  const settings = { platformName: 'MAFTH', seoTitle: 'MAFTH — Multi-Vendor Marketplace', seoDescription: 'Every brand has an origin. Discover yours.' };

  const finalTitle = title ? `${title} | MAFTH` : settings.seoTitle || 'MAFTH — Every brand has an origin. Discover yours.';
  const finalDesc = description || settings.seoDescription || 'Discover verified independent Indian brands across 10 departments on MAFTH.';
  const finalImage = image || settings.seoOgImage || `${SITE_URL}/logo.jpg`;
  const canonicalUrl = `${SITE_URL}${path || window.location.pathname}`;

  useEffect(() => {
    document.title = finalTitle;
    setMeta('name', 'description', finalDesc);
    setMeta('name', 'theme-color', '#0A5A41');
    setMeta('name', 'robots', noIndex ? 'noindex, nofollow' : 'index, follow');

    // Open Graph
    setMeta('property', 'og:site_name', 'MAFTH');
    setMeta('property', 'og:type', type);
    setMeta('property', 'og:title', finalTitle);
    setMeta('property', 'og:description', finalDesc);
    setMeta('property', 'og:image', finalImage);
    setMeta('property', 'og:url', canonicalUrl);

    // Twitter
    setMeta('name', 'twitter:card', 'summary_large_image');
    setMeta('name', 'twitter:title', finalTitle);
    setMeta('name', 'twitter:description', finalDesc);
    setMeta('name', 'twitter:image', finalImage);

    setCanonical(canonicalUrl);

    // JSON-LD structured data
    const existing = document.getElementById('mafth-jsonld');
    if (existing) existing.remove();
    if (jsonLd) {
      const script = document.createElement('script');
      script.id = 'mafth-jsonld';
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify(jsonLd);
      document.head.appendChild(script);
    }

    return () => {
      const s = document.getElementById('mafth-jsonld');
      if (s) s.remove();
    };
  }, [finalTitle, finalDesc, finalImage, canonicalUrl, type, noIndex, jsonLd]);

  return null;
}
