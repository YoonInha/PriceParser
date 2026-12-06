/**
 * 금액 계산 (원 단위, 정수).
 *
 * 할인 형식: { type: 'percent' | 'amount', value: number }
 *  - percent: 퍼센트 할인 (0 < value <= 100)
 *  - amount : 정해진 금액 할인 (쿠폰 등)
 *
 * 개별 아이템 할인은 해당 줄 금액(단가 × 수량)에 적용.
 * 전체 할인은 아이템 할인 후 소계에 적용 — 퍼센트 할인을 먼저(추가한 순서대로 연속 적용),
 * 그 다음 금액 할인을 적용. 어떤 경우에도 0원 아래로 내려가지 않음.
 */
(function (root) {
  function normalizeDiscount(d) {
    if (!d || (d.type !== 'percent' && d.type !== 'amount')) return null;
    let value = Number(d.value);
    if (!Number.isFinite(value) || value <= 0) return null;
    if (d.type === 'percent') value = Math.min(100, value);
    else value = Math.round(value);
    return { ...d, type: d.type, value };
  }

  function discountAmount(d, base) {
    const n = normalizeDiscount(d);
    if (!n || base <= 0) return 0;
    const off = n.type === 'percent' ? Math.round((base * n.value) / 100) : n.value;
    return Math.min(base, off);
  }

  function itemTotals(item) {
    const base = Math.max(0, Math.round(item.price * item.qty));
    const discount = discountAmount(item.discount, base);
    return { base, discount, final: base - discount };
  }

  function cartTotals(items, cartDiscounts = []) {
    let original = 0;
    let itemDiscount = 0;
    for (const it of items) {
      const t = itemTotals(it);
      original += t.base;
      itemDiscount += t.discount;
    }
    const subtotal = original - itemDiscount;

    const valid = cartDiscounts.map((d) => ({ d, n: normalizeDiscount(d) })).filter((x) => x.n);
    const ordered = [
      ...valid.filter((x) => x.n.type === 'percent'),
      ...valid.filter((x) => x.n.type === 'amount'),
    ];
    let running = subtotal;
    const applied = [];
    for (const { d } of ordered) {
      const off = discountAmount(d, running);
      running -= off;
      applied.push({ discount: d, amount: off });
    }
    // 화면에는 사용자가 추가한 순서대로 보여주기 위해 원래 순서로 정렬
    applied.sort((a, b) => cartDiscounts.indexOf(a.discount) - cartDiscounts.indexOf(b.discount));

    const cartDiscount = subtotal - running;
    return {
      original,          // 정가 합계
      itemDiscount,      // 개별 아이템 할인 합계
      subtotal,          // 아이템 할인 후 소계
      cartDiscounts: applied, // [{ discount, amount }]
      cartDiscount,      // 전체 할인 합계
      totalDiscount: itemDiscount + cartDiscount,
      total: running,    // 최종 결제 금액
    };
  }

  function describeDiscount(d) {
    const n = normalizeDiscount(d);
    if (!n) return '';
    return n.type === 'percent' ? `${n.value}%` : `${n.value.toLocaleString('ko-KR')}원`;
  }

  const api = { normalizeDiscount, discountAmount, itemTotals, cartTotals, describeDiscount };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pricing = api;
})(typeof window !== 'undefined' ? window : globalThis);
