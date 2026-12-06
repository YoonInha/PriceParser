# PriceCV

아이폰 카메라로 가격표를 찍으면 **상품명·가격을 자동 인식**해서 장바구니에 추가하는 웹앱.

- 서버 없음 — 정적 파일만으로 동작 (GitHub Pages 호스팅)
- OCR: [Tesseract.js](https://github.com/naptha/tesseract.js) v5 (한국어+영어), 브라우저 안에서 처리
- 데이터: 브라우저 `localStorage` 에 저장

## 파일 구성

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 |
| `style.css` | 스타일 (모바일 우선) |
| `app.js` | 카메라, 촬영/크롭, 이미지 전처리, OCR, 장바구니 |
| `parser.js` | OCR 텍스트에서 가격·상품명 후보 추출 |
| `pricing.js` | 할인/합계 계산 |
| `test/parser.test.js` | 파서 테스트 (`node test/parser.test.js`) |
| `test/pricing.test.js` | 금액 계산 테스트 (`node --test test/pricing.test.js`) |

## 사용법

1. **카메라 켜기**
2. **① 제품명** 단계: 제품 포장/라벨의 이름을 흰 박스에 맞추고 **제품명 촬영** → 제품명 자동 기입, 자동으로 ② 단계로 전환
3. **② 가격** 단계: 가격표를 노란 박스에 맞추고 **가격 촬영** → 가격 자동 기입
4. 후보 칩을 탭하거나 직접 수정 → **아이템 추가** → 장바구니에 합계 표시, 다시 ① 단계로

각 필드의 **📷 촬영** 버튼이나 상단 탭으로 원하는 단계만 다시 찍을 수 있습니다.
카메라가 안 되면 **사진 선택**으로 촬영/앨범 사진을 써도 됩니다 (현재 단계에 기입됨).
첫 실행 시 한국어 OCR 모델(약 수 MB)을 내려받으므로 잠시 걸립니다. 이후에는 브라우저 캐시를 씁니다.

## 할인

| 종류 | 방법 | 적용 대상 |
| --- | --- | --- |
| 아이템 할인 | 추가할 때 `할인` 칸, 또는 목록의 **할인** 버튼 | 그 줄 금액(단가 × 수량) |
| 전체 할인 / 쿠폰 | 장바구니 아래 **전체 할인 / 쿠폰 추가** | 아이템 할인 후 소계 |

- 각각 `%`(퍼센트) 또는 `원`(정해진 금액, 쿠폰) 선택
- 금액 할인은 줄 전체에서 한 번만 차감 (수량만큼 곱하지 않음)
- 전체 할인은 여러 개 추가 가능 — **퍼센트 할인 먼저**(연속 적용), 그 다음 금액 할인(쿠폰)
- 퍼센트 할인 금액은 원 단위 반올림, 어떤 경우에도 0원 아래로 내려가지 않음

## GitHub Pages 배포

iOS Safari 는 **HTTPS** 에서만 카메라(`getUserMedia`)를 허용합니다. GitHub Pages 는 기본이 HTTPS 입니다.

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/<계정>/PriceCV.git
git push -u origin main
```

GitHub 저장소 → **Settings → Pages** → Source: `Deploy from a branch`, Branch: `main` / `/ (root)` → Save.
1~2분 뒤 `https://<계정>.github.io/PriceCV/` 로 접속.

> 홈 화면에 추가(공유 → 홈 화면에 추가)하면 앱처럼 전체 화면으로 쓸 수 있습니다.

## 로컬 테스트

PC 에서는 `localhost` 도 보안 컨텍스트라 웹캠으로 테스트 가능:

```bash
npx serve .        # 또는 python -m http.server 8000
```

아이폰으로 같은 Wi‑Fi 의 PC 에 `http://192.168.x.x` 로 접속하면 HTTP 라서 카메라가 막힙니다.
이 경우엔 GitHub Pages 에 올리거나 `사진 선택` 으로 테스트하세요.

## 인식률 튜닝 포인트

- `app.js` `recognize()` 의 `tessedit_pageseg_mode` — 크롭 촬영은 `6`(단일 블록). 결과가 나쁘면 `11`(흩어진 텍스트)도 시도해 볼 만함
- `app.js` `preprocess()` — 흑백/대비 보정, 어두운 배경 자동 반전
- `parser.js` — 가격 점수 규칙 (글자 크기, `원`/`₩` 표기, 쉼표, `할인가`/`정상가`/`100g당` 키워드)
