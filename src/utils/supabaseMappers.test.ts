import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapBannerRow,
  mapCategoryRow,
  mapOrderRow,
  mapToolRow,
  sanitizeSafeMediaUrl,
} from './supabaseMappers';

test('sanitizeSafeMediaUrl allows https and root-relative paths and blocks dangerous schemes', () => {
  assert.equal(
    sanitizeSafeMediaUrl('/assets/aistudio/image_69901163.png'),
    '/assets/aistudio/image_69901163.png'
  );
  assert.equal(
    sanitizeSafeMediaUrl('https://cdn.example.com/banner.png'),
    'https://cdn.example.com/banner.png'
  );
  assert.equal(sanitizeSafeMediaUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeSafeMediaUrl('data:text/html,<script>alert(1)</script>'), undefined);
  assert.equal(sanitizeSafeMediaUrl('//evil.example.com/x.png'), undefined);
  assert.equal(sanitizeSafeMediaUrl('http://insecure.example.com/x.png'), undefined);
});

test('mapCategoryRow maps valid category and rejects unknown ids', () => {
  const cat = mapCategoryRow({
    id: 'ai',
    label: 'AI Tools',
    description: 'Top AI subscriptions',
  });
  assert.deepEqual(cat, {
    id: 'ai',
    label: 'AI Tools',
    description: 'Top AI subscriptions',
  });
  assert.equal(mapCategoryRow({ id: 'unknown-cat', label: 'Bad' }), null);
});

test('mapBannerRow sanitizes image_url and falls back targetCategory safely', () => {
  const valid = mapBannerRow({
    id: 'b1',
    title: 'Welcome Home',
    image_url: '/assets/aistudio/image_69901163.png',
    target_category: 'ai',
  });
  assert.equal(valid?.imageSrc, '/assets/aistudio/image_69901163.png');
  assert.equal(valid?.targetCategory, 'ai');

  const blocked = mapBannerRow({
    id: 'b2',
    title: 'Bad',
    image_url: 'javascript:alert(1)',
  });
  assert.equal(blocked, null);
});

test('mapToolRow transforms snake_case database rows with fallback plans and discount math', () => {
  const tool = mapToolRow({
    id: 'chatgpt-plus',
    name: 'ChatGPT Plus',
    category_id: 'ai',
    brand_key: 'chatgpt',
    logo_url: 'https://cdn.example.com/chatgpt.png',
    original_price: 1999,
    price: 1449,
    available: 42,
    sold: 158,
    trending: true,
    features: ['GPT-4o'],
  });
  assert.equal(tool.name, 'ChatGPT Plus');
  assert.equal(tool.discountPercent, 28);
  assert.equal(tool.logoUrl, 'https://cdn.example.com/chatgpt.png');
  assert.equal(tool.plans.length, 1);
  assert.equal(tool.plans[0].price, 1449);
});

test('mapOrderRow normalizes database order payload cleanly', () => {
  const order = mapOrderRow({
    id: 'uuid-1',
    order_code: 'ORD-1051',
    created_at: '2026-11-24T12:00:00Z',
    status: 'Delivered',
    items: [
      {
        tool_id: 'capcut-pro',
        plan_id: '1m',
        plan_label: '1 Month',
        name: 'CapCut Pro',
        brand: 'capcut',
        unit_price: 599,
        unit_original_price: 999,
        quantity: 2,
      },
    ],
    subtotal: 1198,
    discount: 120,
    total: 1078,
    promo_code: 'SAVE10',
    customer_email: 'user@example.com',
    access_key: 'TB-AAAA-BBBB-CCCC',
  });
  assert.equal(order.id, 'ORD-1051');
  assert.equal(order.items[0].quantity, 2);
  assert.equal(order.total, 1078);
});
