import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Star, Check } from 'lucide-react';
import { motion } from 'framer-motion';
import { useWishlistStore } from '../../store/useWishlistStore';
import { useCartStore } from '../../store/useCartStore';
import { formatPrice } from '../../lib/utils';
import BagPlusIcon from '../ui/BagPlusIcon';
import { ProductTagList } from '../ui/ProductTag';

export default function ProductCard({ product }) {
  const { isInWishlist, toggleWishlist } = useWishlistStore();
  const { addItem } = useCartStore();
  const [isHovered, setIsHovered] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  const inWishlist = isInWishlist(product.id);
  const primaryImg = product.primaryImage || product.images?.[0];
  const secondaryImg = product.images?.[1] || primaryImg;

  const handleQuickAdd = (e) => {
    e.preventDefault();
    e.stopPropagation();
    addItem(product);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1600);
  };

  const handleWishlistToggle = (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist(product);
  };

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="group relative bg-white border border-mist-300 rounded-lg overflow-hidden flex flex-col hover:border-brand-600 transition-all duration-300 hover:shadow-card"
    >
      {/* Image Container */}
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-mist-100">
        <Link to={`/product/${product.slug || product.id}`} className="block w-full h-full">
          <img
            src={isHovered ? secondaryImg : primaryImg}
            alt={product.title}
            width={400}
            height={533}
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
          />
        </Link>

        {/* Consistent Product Tags (max 2, priority Deal > Discount > Best Seller > New > Low Stock) */}
        <div className="absolute top-2 left-2 z-10 pointer-events-none max-w-[75%]">
          <ProductTagList product={product} max={2} />
        </div>

        {/* Wishlist Button */}
        <button
          onClick={handleWishlistToggle}
          aria-label={inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
          className="absolute top-2 right-2 z-10 w-8 h-8 rounded-full bg-white/90 backdrop-blur-sm border border-mist-300 flex items-center justify-center text-black hover:bg-white hover:scale-110 active:scale-95 transition-all shadow-sm"
        >
          <Heart
            className={`w-4 h-4 transition-colors ${
              inWishlist ? 'fill-status-error text-status-error' : 'text-black'
            }`}
          />
        </button>

        {/* Quick Add Overlay on Desktop Hover */}
        <div className="absolute inset-x-2 bottom-2 z-10 hidden sm:block opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <motion.button
            whileTap={{ scale: 0.94 }}
            onClick={handleQuickAdd}
            className={`w-full py-2.5 text-xs uppercase tracking-wider font-semibold rounded-md flex items-center justify-center gap-2 shadow-lift transition-colors ${
              justAdded
                ? 'bg-status-success text-white'
                : 'bg-brand-700 text-white hover:bg-brand-800'
            }`}
          >
            {justAdded ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Added to Bag</span>
              </>
            ) : (
              <>
                <BagPlusIcon className="w-4 h-4" />
                <span>Add to Bag</span>
              </>
            )}
          </motion.button>
        </div>
      </div>

      {/* Product Details */}
      <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between min-w-0">
        <div>
          <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-brand-600 font-medium mb-1 min-w-0">
            <span className="uppercase tracking-wide truncate min-w-0">{product.brand}</span>
            <div className="flex items-center gap-0.5 sm:gap-1 text-black font-semibold flex-shrink-0">
              <Star className="w-3 h-3 fill-marigold-500 text-marigold-500" />
              <span>{product.rating}</span>
              <span className="hidden sm:inline text-grey-400 text-[10px]">({product.reviewsCount})</span>
            </div>
          </div>

          <Link
            to={`/product/${product.slug || product.id}`}
            className="font-medium text-xs sm:text-sm text-black line-clamp-2 leading-snug group-hover:text-brand-700 block"
          >
            {product.title}
          </Link>
          <Link
            to={`/vendor/${product.vendorId}`}
            className="mt-1 flex items-center gap-1 text-[10px] sm:text-[11px] text-grey-500 hover:text-brand-700 min-w-0"
          >
            <span className="flex-shrink-0">by</span> <span className="font-semibold text-brand-700 truncate">{product.vendorName}</span>
          </Link>
        </div>

        {/* Price & Delivery */}
        <div className="mt-2 sm:mt-3 pt-2 border-t border-mist-100">
          <div className="flex items-baseline gap-1.5 sm:gap-2 flex-wrap">
            <span className="font-bold text-sm sm:text-base text-black">
              {formatPrice(product.price)}
            </span>
            {product.mrp > product.price && (
              <span className="text-[11px] sm:text-xs text-grey-400 line-through">
                {formatPrice(product.mrp)}
              </span>
            )}
          </div>

          <div className="text-[10px] text-grey-500 mt-1 flex items-center justify-between">
            <span className="text-status-success font-medium">Free Delivery</span>
            <span className="hidden sm:inline truncate text-grey-400 font-sans">{product.deliveryEstimate}</span>
          </div>

          {/* Mobile Quick Add Button */}
          <div className="sm:hidden mt-2">
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={handleQuickAdd}
              className={`w-full py-2 text-[11px] uppercase tracking-wide font-bold rounded-full flex items-center justify-center gap-1.5 ${
                justAdded ? 'bg-status-success text-white' : 'border border-brand-700 text-brand-700'
              }`}
            >
              {justAdded ? (
                <>
                  <Check className="w-3.5 h-3.5" /> Added
                </>
              ) : (
                <>
                  <BagPlusIcon className="w-3.5 h-3.5" /> Add to Bag
                </>
              )}
            </motion.button>
          </div>
        </div>
      </div>
    </div>
  );
}
