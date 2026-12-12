import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { db, pool, users, customers, addresses, vendors, departments, categories, subcategories, products, settings, rolePermissions, keywords, coinLedger, wallets, cancelReasons, returnReasons, orders, subOrders, orderItems, orderStatusHistory, payments } from './index.js';
import { DEFAULT_SETTINGS } from '../lib/settings.js';
import { slugify } from '../util.js';

const SRC = path.resolve(fileURLToPath(new URL('../../../src/data/', import.meta.url))) + path.sep;
const { vendors: vData } = await import(pathToFileURL(SRC + 'vendors.js'));
const { products: pData } = await import(pathToFileURL(SRC + 'products.js'));
const { categories: cData } = await import(pathToFileURL(SRC + 'categories.js'));

// Demo credentials (documented in README). Override with SEED_PASSWORD_* env if desired.
const DEMO = [
  { role: 'SUPER_ADMIN', name: 'Arjun Malhotra', email: 'superadmin@mafth.in', pw: process.env.SEED_PW_SUPER || 'Super@12345' },
  { role: 'ADMIN', name: 'Neha Kapoor', email: 'admin@mafth.in', pw: process.env.SEED_PW_ADMIN || 'Admin@12345' },
  { role: 'VENDOR', name: 'Vikram Rawat', email: 'vendor@mafth.in', pw: process.env.SEED_PW_VENDOR || 'Vendor@12345' },
  { role: 'CUSTOMER', name: 'Kabir Mehta', email: 'kabir.mehta@mafth.in', pw: process.env.SEED_PW_CUSTOMER || 'Customer@12345' },
  { role: 'CUSTOMER', name: 'Isha Reddy', email: 'isha@mafth.in', pw: process.env.SEED_PW_CUSTOMER || 'Customer@12345' },
];
const P = (r) => Math.round(r * 100);

export async function seed() {
  if (config.isProd && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Demo seed refused in production (it creates users with publicly known passwords). Use `npm --prefix server run create:superadmin` for the first Super Admin.');
  }
  const uid = {};
  for (const d of DEMO) {
    const [r] = await db.insert(users).values({ role: d.role, name: d.name, email: d.email, phone: '+919876543210', passwordHash: await bcrypt.hash(d.pw, 10) });
    uid[d.email] = r.insertId;
    if (d.role === 'CUSTOMER') {
      await db.insert(customers).values({ userId: r.insertId, coinBalance: d.email.startsWith('kabir') ? 450 : 0 });
      await db.insert(wallets).values({ userId: r.insertId, balancePaise: 0 });
      await db.insert(addresses).values({ userId: r.insertId, name: d.name, phone: '+919876543210', line1: 'Flat 402, Shanti Niketan, 12th Main, Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038', isDefault: true });
      if (d.email.startsWith('kabir')) await db.insert(coinLedger).values({ userId: r.insertId, type: 'BONUS', amount: 450, balanceAfter: 450, reason: 'Seed welcome balance', refKey: 'seed-kabir' });
    }
  }

  // departments -> categories(groups) -> subcategories
  const deptId = {}; const subId = {};
  let i = 0;
  for (const c of cData) {
    const [d] = await db.insert(departments).values({ slug: c.slug, name: c.name, icon: c.icon, image: c.image, description: c.description, sort: i++ });
    deptId[c.slug] = d.insertId;
    let gi = 0;
    const groups = c.groups?.length
      ? c.groups
      : c.subcategories?.length
      ? [{ slug: c.slug, name: c.name, subcategories: c.subcategories.map((s) => (typeof s === 'string' ? { slug: slugify(s), name: s } : s)) }]
      : [];
    for (const g of groups) {
      const [gr] = await db.insert(categories).values({ departmentId: d.insertId, slug: g.slug, name: g.name, sort: gi++ });
      let si = 0;
      for (const s of g.subcategories || []) {
        const [sr] = await db.insert(subcategories).values({ categoryId: gr.insertId, slug: s.slug, name: s.name, sort: si++ });
        subId[`${c.slug}|${s.name}`] = sr.insertId;
      }
    }
  }

  // vendors
  const vid = {};
  const catsByVendor = {};
  for (const p of pData) (catsByVendor[p.vendorId] ||= new Set()).add(p.category);
  for (const v of vData) {
    const isDemo = v.id === 'v-rawat-crafts';
    const [r] = await db.insert(vendors).values({
      userId: isDemo ? uid['vendor@mafth.in'] : null, slug: v.slug, legacyId: v.id, name: v.name, status: 'ACTIVE', commissionBps: 1200,
      allowedCategories: [...(catsByVendor[v.id] || [])], location: v.location, tagline: v.tagline || null,
      originStory: v.originStory || v.description, description: v.description, logo: v.logo, banner: v.banner,
      badges: v.badges, verified: !!v.verified, rating: Math.round((v.rating || 0) * 100), reviewsCount: v.reviewsCount || 0, metrics: v.metrics,
    });
    vid[v.id] = r.insertId;
  }

  // products (rupees in source data -> paise)
  const slugs = new Set();
  for (const p of pData) {
    let slug = p.slug || slugify(p.title); if (slugs.has(slug)) slug += '-' + p.id; slugs.add(slug);
    await db.insert(products).values({
      vendorId: vid[p.vendorId], departmentId: deptId[p.category], subcategoryId: subId[`${p.category}|${p.subcategory}`] || null,
      legacyId: p.id, slug, title: p.title, brand: p.brand, description: p.description, pricePaise: P(p.price), mrpPaise: P(p.mrp), stock: p.stock,
      variants: p.variants, images: p.images, specs: p.specs, rating: Math.round((p.rating || 0) * 100), reviewsCount: p.reviewsCount || 0,
      isDeal: !!p.isDealOfTheDay, isFeatured: !!p.isFeatured, isBestSeller: !!p.isBestSeller, isNew: !!p.isNewArrival,
      deliveryEstimate: p.deliveryEstimate, status: 'APPROVED',
    });
  }

  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) await db.insert(settings).values({ key: k, value: v });

  const row = (view, create, edit, del, approve) => ({ canView: view, canCreate: create, canEdit: edit, canDelete: del, canApprove: approve });
  const adminPerms = {
    orders: row(1, 1, 1, 0, 1), products: row(1, 1, 1, 0, 1), customers: row(1, 0, 1, 0, 0), support: row(1, 1, 1, 0, 1),
    vendors: row(1, 1, 1, 0, 1), applications: row(1, 1, 1, 0, 1), payouts: row(1, 0, 1, 0, 1), reports: row(1, 0, 0, 0, 0),
    keywords: row(1, 1, 1, 1, 0), refunds: row(1, 0, 1, 0, 1), returns: row(1, 0, 1, 0, 1),
    influencers: row(0, 0, 0, 0, 0),
    withdrawals: row(0, 0, 0, 0, 0),
  };
  for (const [module, p] of Object.entries(adminPerms)) await db.insert(rolePermissions).values({ role: 'ADMIN', module, ...p });

  const cReasons = [
    { code: 'ORDERED_BY_MISTAKE', label: 'Ordered by mistake', requiresNote: false, sort: 1 },
    { code: 'BETTER_PRICE_ELSEWHERE', label: 'Found a better price elsewhere', requiresNote: false, sort: 2 },
    { code: 'DELIVERY_TOO_LONG', label: 'Delivery time is too long', requiresNote: false, sort: 3 },
    { code: 'CHANGE_ADDRESS_OR_SIZE', label: 'Need to change shipping address or size', requiresNote: false, sort: 4 },
    { code: 'CHANGE_OF_MIND', label: 'Changed my mind', requiresNote: false, sort: 5 },
    { code: 'PAYMENT_ISSUE', label: 'Payment or checkout issue', requiresNote: false, sort: 6 },
    { code: 'OTHER', label: 'Other reason', requiresNote: true, sort: 7 },
  ];
  for (const cr of cReasons) await db.insert(cancelReasons).values(cr);

  const rReasons = [
    { code: 'DEFECTIVE', label: 'Product is defective / not working', requiresPhoto: true, requiresNote: false, sort: 1 },
    { code: 'WRONG_ITEM', label: 'Wrong item delivered', requiresPhoto: true, requiresNote: false, sort: 2 },
    { code: 'DAMAGED_IN_TRANSIT', label: 'Item damaged in transit', requiresPhoto: true, requiresNote: false, sort: 3 },
    { code: 'NOT_AS_DESCRIBED', label: 'Product not as described', requiresPhoto: true, requiresNote: false, sort: 4 },
    { code: 'SIZE_FIT_ISSUE', label: 'Size or fit issue', requiresPhoto: false, requiresNote: false, sort: 5 },
    { code: 'QUALITY_NOT_EXPECTED', label: 'Quality not as expected', requiresPhoto: false, requiresNote: false, sort: 6 },
    { code: 'CHANGED_MIND', label: 'Changed my mind', requiresPhoto: false, requiresNote: false, sort: 7 },
    { code: 'OTHER', label: 'Other reason', requiresPhoto: false, requiresNote: true, sort: 8 },
  ];
  for (const rr of rReasons) await db.insert(returnReasons).values(rr);

  // Demo orders for Kabir
  const kabirId = uid['kabir.mehta@mafth.in'];
  const demoProds = await db.select().from(products).limit(3);
  if (kabirId && demoProds.length > 0) {
    const addr = { name: 'Kabir Mehta', phone: '+919876543210', addressLine: 'Flat 402, Shanti Niketan, Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' };
    const p0 = demoProds[0];
    const [o1] = await db.insert(orders).values({
      orderNo: 'MAF-DEMO-1001', customerUserId: kabirId, address: addr,
      subtotalPaise: p0.pricePaise, discountPaise: 0, shippingPaise: 0, platformFeePaise: 2000, offerFeePaise: 0, gstPaise: Math.round(p0.pricePaise * 0.05),
      totalPaidPaise: p0.pricePaise + 2000 + Math.round(p0.pricePaise * 0.05),
      paymentMethod: 'ONLINE', paymentStatus: 'PAID', status: 'PLACED',
    });
    const [s1] = await db.insert(subOrders).values({
      orderId: o1.insertId, vendorId: p0.vendorId, subNo: 'MAF-DEMO-1001-V1', status: 'PLACED',
      itemsTotalPaise: p0.pricePaise, commissionPaise: Math.round(p0.pricePaise * 0.12), vendorPayoutPaise: p0.pricePaise - Math.round(p0.pricePaise * 0.12),
    });
    await db.insert(orderItems).values({
      orderId: o1.insertId, subOrderId: s1.insertId, productId: p0.id, vendorId: p0.vendorId,
      title: p0.title, image: p0.images?.[0] || null, unitPricePaise: p0.pricePaise, quantity: 1, lineTotalPaise: p0.pricePaise, discountSharePaise: 0,
    });
    await db.insert(payments).values({ orderId: o1.insertId, razorpayOrderId: 'order_demo_1001', razorpayPaymentId: 'pay_demo_1001', signatureVerified: true, method: 'upi', amountPaise: p0.pricePaise + 2000 + Math.round(p0.pricePaise * 0.05), status: 'CAPTURED' });

    const [o2] = await db.insert(orders).values({
      orderNo: 'MAF-DEMO-1002', customerUserId: kabirId, address: addr,
      subtotalPaise: p0.pricePaise, discountPaise: 0, shippingPaise: 0, platformFeePaise: 2000, offerFeePaise: 0, gstPaise: Math.round(p0.pricePaise * 0.05),
      totalPaidPaise: p0.pricePaise + 2000 + Math.round(p0.pricePaise * 0.05),
      paymentMethod: 'COD', paymentStatus: 'COD_PENDING', status: 'PLACED',
    });
    const [s2] = await db.insert(subOrders).values({
      orderId: o2.insertId, vendorId: p0.vendorId, subNo: 'MAF-DEMO-1002-V1', status: 'PLACED',
      itemsTotalPaise: p0.pricePaise, commissionPaise: Math.round(p0.pricePaise * 0.12), vendorPayoutPaise: p0.pricePaise - Math.round(p0.pricePaise * 0.12),
    });
    await db.insert(orderItems).values({
      orderId: o2.insertId, subOrderId: s2.insertId, productId: p0.id, vendorId: p0.vendorId,
      title: p0.title, image: p0.images?.[0] || null, unitPricePaise: p0.pricePaise, quantity: 1, lineTotalPaise: p0.pricePaise, discountSharePaise: 0,
    });

    const deliveredAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const [o3] = await db.insert(orders).values({
      orderNo: 'MAF-DEMO-1003', customerUserId: kabirId, address: addr,
      subtotalPaise: p0.pricePaise, discountPaise: 0, shippingPaise: 0, platformFeePaise: 2000, offerFeePaise: 0, gstPaise: Math.round(p0.pricePaise * 0.05),
      totalPaidPaise: p0.pricePaise + 2000 + Math.round(p0.pricePaise * 0.05),
      paymentMethod: 'ONLINE', paymentStatus: 'PAID', status: 'COMPLETED',
    });
    const [s3] = await db.insert(subOrders).values({
      orderId: o3.insertId, vendorId: p0.vendorId, subNo: 'MAF-DEMO-1003-V1', status: 'DELIVERED', deliveredAt,
      itemsTotalPaise: p0.pricePaise, commissionPaise: Math.round(p0.pricePaise * 0.12), vendorPayoutPaise: p0.pricePaise - Math.round(p0.pricePaise * 0.12),
    });
    await db.insert(orderItems).values({
      orderId: o3.insertId, subOrderId: s3.insertId, productId: p0.id, vendorId: p0.vendorId,
      title: p0.title, image: p0.images?.[0] || null, unitPricePaise: p0.pricePaise, quantity: 1, lineTotalPaise: p0.pricePaise, discountSharePaise: 0,
    });
    await db.insert(payments).values({ orderId: o3.insertId, razorpayOrderId: 'order_demo_1003', razorpayPaymentId: 'pay_demo_1003', signatureVerified: true, method: 'card', amountPaise: p0.pricePaise + 2000 + Math.round(p0.pricePaise * 0.05), status: 'CAPTURED' });
  }

  for (const t of ['linen shirt', 'stoneware', 'automatic watch', 'leather bag', 'headphones', 'saree']) await db.insert(keywords).values({ term: t, pinned: true });
  return { vendors: vData.length, products: pData.length, departments: cData.length };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await seed(); console.log('seeded', r); await pool.end();
}
