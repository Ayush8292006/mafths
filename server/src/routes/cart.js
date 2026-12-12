import { Router } from 'express';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db, carts, cartItems, products, vendors } from '../db/index.js';
import { asyncH, HttpError, validate, z } from '../util.js';
import { requireAuth, requireRole } from '../middleware.js';
import { serializeProduct } from './catalog.js';

export const cartRouter = Router();
cartRouter.use(requireAuth, requireRole('CUSTOMER'));

async function ensureCart(userId) {
  const [c] = await db.select().from(carts).where(eq(carts.userId, userId));
  if (c) return c;
  await db.insert(carts).values({ userId }).onDuplicateKeyUpdate({ set: { userId } });
  const [n] = await db.select().from(carts).where(eq(carts.userId, userId)); return n;
}
export async function loadCart(userId) {
  const cart = await ensureCart(userId);
  const rows = await db.select({ i: cartItems, p: products, vName: vendors.name, vSlug: vendors.slug, vStatus: vendors.status })
    .from(cartItems).innerJoin(products, eq(cartItems.productId, products.id)).innerJoin(vendors, eq(products.vendorId, vendors.id)).where(eq(cartItems.cartId, cart.id));
  const items = rows.map(({ i, p, vName, vSlug, vStatus }) => {
    const available = Math.max(0, p.stock - p.reservedStock);
    return { id: i.id, productId: p.id, size: i.size, color: i.color, quantity: i.quantity, unitPricePaise: p.pricePaise, mrpPaise: p.mrpPaise, lineTotalPaise: p.pricePaise * i.quantity,
      available, purchasable: p.status === 'APPROVED' && !p.deletedAt && vStatus === 'ACTIVE' && available >= i.quantity, product: serializeProduct(p, { vendorName: vName, vendorSlug: vSlug }) };
  });
  return { id: cart.id, items, subtotalPaise: items.reduce((a, x) => a + x.lineTotalPaise, 0), count: items.reduce((a, x) => a + x.quantity, 0) };
}

cartRouter.get('/', asyncH(async (req, res) => res.json(await loadCart(req.user.id))));

cartRouter.post('/items', validate(z.object({ productId: z.number().int().positive(), size: z.string().max(40).default('Standard'), color: z.string().max(60).default('Default'), quantity: z.number().int().min(1).max(10).default(1) })), asyncH(async (req, res) => {
  const { productId, size, color, quantity } = req.body;
  const [p] = await db.select({ p: products, vStatus: vendors.status }).from(products).innerJoin(vendors, eq(products.vendorId, vendors.id)).where(and(eq(products.id, productId), eq(products.status, 'APPROVED'), isNull(products.deletedAt)));
  if (!p || p.vStatus !== 'ACTIVE') throw new HttpError(404, 'Product not available');
  const cart = await ensureCart(req.user.id);
  const [ex] = await db.select().from(cartItems).where(and(eq(cartItems.cartId, cart.id), eq(cartItems.productId, productId), eq(cartItems.size, size), eq(cartItems.color, color)));
  const avail = p.p.stock - p.p.reservedStock; const next = Math.min(10, (ex?.quantity || 0) + quantity);
  if (next > avail) throw new HttpError(409, `Only ${Math.max(0, avail)} left in stock`, 'OUT_OF_STOCK');
  if (ex) await db.update(cartItems).set({ quantity: next }).where(eq(cartItems.id, ex.id));
  else await db.insert(cartItems).values({ cartId: cart.id, productId, size, color, quantity: next }).onDuplicateKeyUpdate({ set: { quantity: next } });
  res.status(201).json(await loadCart(req.user.id));
}));

cartRouter.patch('/items/:id', validate(z.object({ quantity: z.number().int().min(0).max(10) })), asyncH(async (req, res) => {
  const cart = await ensureCart(req.user.id);
  const [it] = await db.select().from(cartItems).where(and(eq(cartItems.id, Number(req.params.id)), eq(cartItems.cartId, cart.id))); // scoped to caller's own cart
  if (!it) throw new HttpError(404, 'Cart item not found');
  if (req.body.quantity === 0) await db.delete(cartItems).where(eq(cartItems.id, it.id));
  else {
    const [p] = await db.select().from(products).where(eq(products.id, it.productId));
    if (req.body.quantity > p.stock - p.reservedStock) throw new HttpError(409, 'Not enough stock', 'OUT_OF_STOCK');
    await db.update(cartItems).set({ quantity: req.body.quantity }).where(eq(cartItems.id, it.id));
  }
  res.json(await loadCart(req.user.id));
}));

cartRouter.delete('/items/:id', asyncH(async (req, res) => {
  const cart = await ensureCart(req.user.id);
  await db.delete(cartItems).where(and(eq(cartItems.id, Number(req.params.id)), eq(cartItems.cartId, cart.id)));
  res.json(await loadCart(req.user.id));
}));
cartRouter.delete('/', asyncH(async (req, res) => { const c = await ensureCart(req.user.id); await db.delete(cartItems).where(eq(cartItems.cartId, c.id)); res.json(await loadCart(req.user.id)); }));
