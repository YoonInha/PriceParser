// 실행: node test/parser.test.js
const assert = require('node:assert/strict');
const { parse, cleanName } = require('../parser.js');

const cases = [
  {
    name: '기본 가격표',
    lines: [
      { text: '농심 새우깡 90g', height: 30 },
      { text: '1,500원', height: 80 },
      { text: '100g당 1,667원', height: 14 },
    ],
    price: 1500,
    nameIncludes: '새우깡',
  },
  {
    name: '할인가 vs 정상가',
    lines: [
      { text: '서울우유 1L', height: 28 },
      { text: '정상가 3,200원', height: 20 },
      { text: '할인가 2,780원', height: 60 },
    ],
    price: 2780,
    nameIncludes: '서울우유',
  },
  {
    name: '원 표기 없이 숫자만 + 바코드/날짜',
    lines: [
      { text: '코카콜라 제로 500ml', height: 26 },
      { text: '2026.12.07', height: 10 },
      { text: '8801094017200', height: 12 },
      { text: '1980', height: 70 },
    ],
    price: 1980,
    nameIncludes: '코카콜라',
  },
  {
    name: 'OCR 오인식 O→0, 띄어진 한글',
    lines: [
      { text: '신 라 면 멀 티', height: 30 },
      { text: '4,98O원', height: 70 },
    ],
    price: 4980,
    nameIncludes: '신라면',
  },
];

let failed = 0;
for (const c of cases) {
  const r = parse(c.lines);
  try {
    assert.equal(r.prices[0]?.value, c.price, 'price');
    assert.ok(r.names[0]?.text.includes(c.nameIncludes), `name: got "${r.names[0]?.text}"`);
    console.log('ok   ', c.name);
  } catch (e) {
    failed++;
    console.log('FAIL ', c.name, '-', e.message);
    console.log('      prices:', r.prices.slice(0, 3), 'names:', r.names.slice(0, 3));
  }
}

assert.equal(cleanName('|| 오뚜기 진라면 ~'), '오뚜기 진라면');
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
