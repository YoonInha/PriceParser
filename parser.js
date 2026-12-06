/**
 * 가격표 OCR 결과 파서.
 * 입력: [{ text, height }] (줄 단위 텍스트와 글자 높이(px))
 * 출력: { prices: [{ value, score, line }], names: [{ text, score }] }
 *
 * 브라우저(window.PriceParser)와 Node(module.exports) 양쪽에서 사용 가능.
 */
(function (root) {
  const HANGUL = /[가-힣]/;
  const UNIT_PRICE_HINT = /(당|단위|기준|\d+\s*(g|kg|ml|l|매|개입|입)\b)/i;
  const SALE_HINT = /(할인가|판매가|행사가|특가|혜택가|최종가)/;
  const REGULAR_HINT = /(정상가|기존가|소비자가)/;
  const NAME_STOPWORDS = /^(판매가|할인가|행사가|정상가|가격|단위가격|원산지|원|₩|특가|할인|행사|세일|sale|price)$/i;

  // 숫자 사이에 낀 흔한 OCR 오인식(O→0, l/I→1)을 보정
  function fixDigits(s) {
    return s.replace(/(?<=\d[,.]?)[Oo]|[Oo](?=[,.]?\d)/g, '0')
            .replace(/(?<=\d[,.]?)[I|](?=[\d,.])|(?<![A-Za-z])[I|](?=[,.]?\d)/g, '1');
  }

  function parsePrices(lines) {
    const maxH = Math.max(1, ...lines.map(l => l.height || 0));
    const byValue = new Map();
    const re = /(₩|\\|W)?\s*((?<!\d)\d{1,3}(?:[,.]\s?\d{3})+(?!\d)|(?<![\d,.])\d{2,7}(?![\d,.]))\s*(원)?/g;

    for (const line of lines) {
      const text = fixDigits(line.text || '');
      if (/\d{4}\s*[.\-/년]\s*\d{1,2}\s*[.\-/월]/.test(text)) continue; // 날짜 줄
      const rel = (line.height || 0) / maxH;

      for (const m of text.matchAll(re)) {
        const [, currency, num, won] = m;
        const after = text.slice(m.index + m[0].length, m.index + m[0].length + 3);
        if (!won && /^\s*(g|kg|ml|l|%|개|매|입|cm|mm|ea)/i.test(after)) continue; // 용량/수량
        const grouped = /[,.]/.test(num);
        // "12.5" 같은 소수는 가격이 아님 (그룹 구분자는 반드시 3자리)
        const value = parseInt(num.replace(/\D/g, ''), 10);
        if (!Number.isFinite(value) || value < 10 || value > 10_000_000) continue;

        let score = rel * 3;
        if (won || currency) score += 2;
        if (grouped) score += 1;
        if (value % 10 === 0) score += 0.7;
        if (value < 100) score -= 1.5;
        if (UNIT_PRICE_HINT.test(text)) score -= 2;
        if (SALE_HINT.test(text)) score += 1;
        if (REGULAR_HINT.test(text)) score -= 0.5;

        const prev = byValue.get(value);
        if (!prev || prev.score < score) byValue.set(value, { value, score, line: line.text });
      }
    }
    return [...byValue.values()].sort((a, b) => b.score - a.score);
  }

  // "새 우 깡" 처럼 한 글자씩 띄어진 한글을 붙임
  function joinSpacedHangul(s) {
    const tokens = s.split(/\s+/).filter(Boolean);
    const singles = tokens.filter(t => t.length === 1 && HANGUL.test(t)).length;
    if (tokens.length >= 3 && singles / tokens.length > 0.6) {
      return s.replace(/(?<=[가-힣])\s+(?=[가-힣])/g, '');
    }
    return s;
  }

  function cleanName(s) {
    let t = fixDigits(s)
      .replace(/(₩|\\)?\s*\d{1,3}(?:[,.]\d{3})+\s*원?/g, ' ') // 가격 제거
      .replace(/\d+\s*원/g, ' ')
      .replace(/[|_~^`"'“”‘’<>{}\[\]=*#@]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    t = joinSpacedHangul(t);
    return t.replace(/^[^가-힣A-Za-z0-9(]+|[^가-힣A-Za-z0-9)%]+$/g, '').trim();
  }

  function parseNames(lines) {
    const maxH = Math.max(1, ...lines.map(l => l.height || 0));
    const seen = new Set();
    const out = [];
    for (const [index, line] of lines.entries()) {
      const text = cleanName(line.text || '');
      const letters = (text.match(/[가-힣A-Za-z]/g) || []).length;
      if (letters < 2) continue;
      if (NAME_STOPWORDS.test(text)) continue;
      if (/(당|단위가격|기준)/.test(text) && /\d/.test(text)) continue; // "100g당 1,667원"
      if (seen.has(text)) continue;
      seen.add(text);

      const hangul = (text.match(/[가-힣]/g) || []).length;
      const rel = (line.height || 0) / maxH;
      let score = rel * 2 + Math.min(letters, 12) / 6;
      if (hangul > 0) score += 1;
      // 기호/잡음 비율이 높으면 감점
      const noise = text.replace(/[가-힣A-Za-z0-9\s()%.,+\-/]/g, '').length;
      score -= noise * 0.5;
      if (SALE_HINT.test(text) || REGULAR_HINT.test(text)) score -= 1.5;
      out.push({ text, score, index });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  function parse(lines) {
    return { prices: parsePrices(lines), names: parseNames(lines) };
  }

  const api = { parse, parsePrices, parseNames, cleanName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PriceParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
