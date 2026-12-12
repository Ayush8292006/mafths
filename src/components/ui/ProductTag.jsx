import React from 'react';
import { cn } from '../../lib/utils';

/**
 * Unified ProductTag system using Emerald (brand) & Marigold tokens only.
 * Priority order: Deal > Discount > Best Seller > New > Low Stock
 */
const STYLES = {
  deal: 'bg-brand-700 text-white',
  discount: 'bg-marigold-400 text-black',
  bestseller: 'bg-brand-900 text-marigold-300',
  new: 'bg-brand-50 text-brand-800 border border-brand-200',
  lowstock: 'bg-marigold-100 text-marigold-700 border border-marigold-300',
  featured: 'bg-mist-100 text-brand-800 border border-mist-300',
  freedelivery: 'bg-brand-50 text-brand-700',
};

export function ProductTag({ type = 'featured', label, className }) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide leading-tight whitespace-nowrap',
        STYLES[type] || STYLES.featured,
        className
      )}
    >
      {label}
    </span>
  );
}

/**
 * Computes up to `max` (default 2) tags for a product in strict priority order:
 * Deal > Discount > Best Seller > New > Low Stock
 */
export function ProductTagList({ product, max = 2, className = '' }) {
  if (!product) return null;
  const tags = [];

  if (product.isDealOfTheDay) {
    tags.push({ type: 'deal', label: 'Deal' });
  }
  if (product.discount >= 15) {
    tags.push({ type: 'discount', label: `${product.discount}% Off` });
  }
  if (product.isBestSeller) {
    tags.push({ type: 'bestseller', label: 'Best Seller' });
  }
  if (product.isNewArrival) {
    tags.push({ type: 'new', label: 'New' });
  }
  if (typeof product.stock === 'number' && product.stock > 0 && product.stock <= 8) {
    tags.push({ type: 'lowstock', label: `Only ${product.stock} left` });
  }

  const visible = tags.slice(0, max);
  if (visible.length === 0) return null;

  return (
    <div className={cn('flex flex-wrap gap-1 items-start', className)}>
      {visible.map((t) => (
        <ProductTag key={t.type} type={t.type} label={t.label} />
      ))}
    </div>
  );
}

export default ProductTag;
