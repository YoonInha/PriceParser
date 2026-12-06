// 실행: node test/pricing.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../pricing.js');

test('아이템 퍼센트 할인', () => {
  const t = P.itemTotals({ price: 1500, qty: 2, discount: { type: 'percent', value: 10 } });
  assert.deepEqual(t, { base: 3000, discount: 300, final: 2700 });
});

test('아이템 금액 할인은 줄 합계에서 한 번만 차감', () => {
  const t = P.itemTotals({ price: 1500, qty: 2, discount: { type: 'amount', value: 500 } });
  assert.deepEqual(t, { base: 3000, discount: 500, final: 2500 });
});

test('할인이 금액보다 커도 0원 아래로 안 내려감', () => {
  assert.equal(P.itemTotals({ price: 1000, qty: 1, discount: { type: 'amount', value: 5000 } }).final, 0);
  assert.equal(P.itemTotals({ price: 1000, qty: 1, discount: { type: 'percent', value: 150 } }).final, 0);
});

test('잘못된 할인은 무시', () => {
  assert.equal(P.itemTotals({ price: 1000, qty: 1, discount: { type: 'percent', value: -5 } }).final, 1000);
  assert.equal(P.itemTotals({ price: 1000, qty: 1, discount: null }).final, 1000);
});

test('퍼센트 할인 반올림', () => {
  // 1,990 × 15% = 298.5 → 299
  assert.equal(P.itemTotals({ price: 1990, qty: 1, discount: { type: 'percent', value: 15 } }).discount, 299);
});

test('전체 할인: 아이템 할인 후 소계에 퍼센트 → 금액 순서로 적용', () => {
  const items = [
    { price: 10000, qty: 1, discount: { type: 'percent', value: 10 } }, // 9,000
    { price: 5000, qty: 2, discount: null }, // 10,000
  ];
  const coupon = { type: 'amount', value: 2000, label: '쿠폰' };
  const pct = { type: 'percent', value: 10, label: '회원' };
  const r = P.cartTotals(items, [coupon, pct]);
  assert.equal(r.original, 20000);
  assert.equal(r.itemDiscount, 1000);
  assert.equal(r.subtotal, 19000);
  // 19,000 × 10% = 1,900 → 17,100 − 2,000 = 15,100
  assert.equal(r.total, 15100);
  assert.equal(r.cartDiscount, 3900);
  assert.equal(r.totalDiscount, 4900);
  // 표시 순서는 추가한 순서 유지
  assert.deepEqual(r.cartDiscounts.map((x) => [x.discount.label, x.amount]), [['쿠폰', 2000], ['회원', 1900]]);
});

test('퍼센트 전체 할인 여러 개는 연속 적용', () => {
  const r = P.cartTotals([{ price: 10000, qty: 1 }], [
    { type: 'percent', value: 10 },
    { type: 'percent', value: 10 },
  ]);
  assert.equal(r.total, 8100);
});

test('쿠폰이 소계보다 크면 0원', () => {
  const r = P.cartTotals([{ price: 1000, qty: 1 }], [{ type: 'amount', value: 3000 }]);
  assert.equal(r.total, 0);
  assert.equal(r.cartDiscounts[0].amount, 1000);
});

test('표기', () => {
  assert.equal(P.describeDiscount({ type: 'percent', value: 15 }), '15%');
  assert.equal(P.describeDiscount({ type: 'amount', value: 3000 }), '3,000원');
});
