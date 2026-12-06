(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const els = {
    status: $('ocrStatus'),
    viewport: $('viewport'),
    video: $('video'),
    guide: $('guide'),
    guideText: $('guideText'),
    placeholder: $('cameraPlaceholder'),
    startBtn: $('startBtn'),
    captureBtn: $('captureBtn'),
    fileInput: $('fileInput'),
    progressWrap: $('progressWrap'),
    progressBar: $('progressBar'),
    progressText: $('progressText'),
    form: $('itemForm'),
    name: $('nameInput'),
    price: $('priceInput'),
    qty: $('qtyInput'),
    nameChips: $('nameChips'),
    priceChips: $('priceChips'),
    rawText: $('rawText'),
    resetBtn: $('resetBtn'),
    list: $('itemList'),
    emptyMsg: $('emptyMsg'),
    count: $('itemCount'),
    total: $('totalPrice'),
    clearBtn: $('clearBtn'),
    discValue: $('discValueInput'),
    discType: $('discTypeSelect'),
    originalSum: $('originalSum'),
    itemDiscRow: $('itemDiscRow'),
    itemDiscSum: $('itemDiscSum'),
    cartDiscList: $('cartDiscList'),
    cartDiscLabel: $('cartDiscLabel'),
    cartDiscValue: $('cartDiscValue'),
    cartDiscType: $('cartDiscType'),
    cartDiscAddBtn: $('cartDiscAddBtn'),
    savedText: $('savedText'),
    summary: $('summary'),
  };

  const STORAGE_KEY = 'pricecv.items.v1';
  const won = (n) => `${Number(n).toLocaleString('ko-KR')}원`;
  const parseDigits = (s) => parseInt(String(s).replace(/\D/g, ''), 10) || 0;

  // ---------------------------------------------------------- Discount ---
  // 입력칸 문자열 + 방식 → { type, value } 또는 null(할인 없음)
  function parseDiscount(str, type) {
    const value = type === 'percent'
      ? parseFloat(String(str).replace(/[^\d.]/g, '')) || 0
      : parseDigits(str);
    return Pricing.normalizeDiscount({ type, value });
  }

  // 금액 방식이면 천 단위 쉼표, 퍼센트면 숫자/소수점만 (최대 100)
  function bindDiscountInput(input, select) {
    const fmt = () => {
      if (select.value === 'amount') {
        const n = parseDigits(input.value);
        input.value = n ? n.toLocaleString('ko-KR') : '';
      } else {
        let v = input.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
        if (parseFloat(v) > 100) v = '100';
        input.value = v;
      }
    };
    input.addEventListener('input', fmt);
    select.addEventListener('change', fmt);
  }

  function discountInput(discount) {
    const wrap = document.createElement('div');
    wrap.className = 'disc-input';
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.placeholder = '0';
    const select = document.createElement('select');
    select.setAttribute('aria-label', '할인 방식');
    select.append(new Option('%', 'percent'), new Option('원', 'amount'));
    if (discount) {
      select.value = discount.type;
      input.value = discount.type === 'amount' ? discount.value.toLocaleString('ko-KR') : String(discount.value);
    }
    bindDiscountInput(input, select);
    wrap.append(input, select);
    return { wrap, input, select };
  }

  // ------------------------------------------------------------ Mode ---
  // 'name' = 제품명 촬영 단계, 'price' = 가격 촬영 단계
  const MODES = {
    name: { label: '제품명 촬영', guide: '제품명을 이 안에 맞춰주세요', input: () => els.name },
    price: { label: '가격 촬영', guide: '가격을 이 안에 맞춰주세요', input: () => els.price },
  };
  let mode = 'name';
  let busy = false;
  const raw = { name: '', price: '' };

  function setMode(m) {
    mode = m;
    els.viewport.classList.toggle('mode-name', m === 'name');
    els.viewport.classList.toggle('mode-price', m === 'price');
    els.guideText.textContent = MODES[m].guide;
    els.captureBtn.textContent = MODES[m].label;
    document.querySelectorAll('.seg').forEach((b) => b.classList.toggle('active', b.dataset.mode === m));
    document.querySelectorAll('.field[data-field]').forEach((f) => f.classList.toggle('active', f.dataset.field === m));
  }

  function updateDoneMarks() {
    document.querySelector('.seg[data-mode="name"]').classList.toggle('done', !!els.name.value.trim());
    document.querySelector('.seg[data-mode="price"]').classList.toggle('done', parseDigits(els.price.value) > 0);
  }

  // ---------------------------------------------------------------- OCR ---
  let workerPromise = null;
  let onProgress = null;

  function getWorker() {
    if (!workerPromise) {
      setStatus('OCR 모델 다운로드 중…');
      workerPromise = Tesseract.createWorker(['kor', 'eng'], 1, {
        logger: (m) => {
          if (m.status === 'recognizing text' && onProgress) onProgress(m.progress);
        },
      })
        .then((w) => {
          setStatus('OCR 준비 완료', 'ready');
          return w;
        })
        .catch((err) => {
          console.error(err);
          setStatus('OCR 로드 실패', 'error');
          workerPromise = null;
          throw err;
        });
    }
    return workerPromise;
  }

  function setStatus(text, cls = '') {
    els.status.textContent = text;
    els.status.className = `status ${cls}`;
  }

  // ------------------------------------------------------------- Camera ---
  let stream = null;

  async function startCamera() {
    if (!window.isSecureContext) {
      alert('카메라는 HTTPS 에서만 사용할 수 있어요. (GitHub Pages 주소로 접속해 주세요)');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      alert('이 브라우저는 카메라 접근을 지원하지 않아요. "사진 선택"을 이용해 주세요.');
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      els.video.srcObject = stream;
      await els.video.play();
      els.placeholder.classList.add('hidden');
      els.captureBtn.disabled = busy;
      els.startBtn.textContent = '카메라 끄기';
    } catch (err) {
      console.error(err);
      alert(`카메라를 열 수 없어요: ${err.name}\n설정 > Safari > 카메라 권한을 확인해 주세요.`);
    }
  }

  function stopCamera() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    els.video.srcObject = null;
    els.placeholder.classList.remove('hidden');
    els.captureBtn.disabled = true;
    els.startBtn.textContent = '카메라 켜기';
  }

  // 화면의 가이드 박스 영역을 원본 비디오 좌표로 변환해 잘라냄 (object-fit: cover 보정)
  function captureGuideRegion() {
    const v = els.video;
    const vw = v.videoWidth;
    const vh = v.videoHeight;
    const box = els.viewport.getBoundingClientRect();
    const g = els.guide.getBoundingClientRect();
    const scale = Math.max(box.width / vw, box.height / vh);
    const offX = (box.width - vw * scale) / 2;
    const offY = (box.height - vh * scale) / 2;

    const sx = Math.max(0, (g.left - box.left - offX) / scale);
    const sy = Math.max(0, (g.top - box.top - offY) / scale);
    const sw = Math.min(vw - sx, g.width / scale);
    const sh = Math.min(vh - sy, g.height / scale);

    const c = document.createElement('canvas');
    c.width = Math.round(sw);
    c.height = Math.round(sh);
    c.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c;
  }

  // ---------------------------------------------------- Pre-processing ---
  // 크기 정규화 + 흑백 + 대비 늘리기 (+ 어두운 배경이면 반전)
  function preprocess(source, targetW = 1400) {
    const sw = source.width;
    const sh = source.height;
    const ratio = Math.min(2.5, targetW / sw);
    const w = Math.round(sw * ratio);
    const h = Math.round(sh * ratio);

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, w, h);

    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const hist = new Uint32Array(256);
    const gray = new Uint8ClampedArray(w * h);
    let sum = 0;
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
      gray[p] = y;
      hist[gray[p]]++;
      sum += y;
    }
    const total = w * h;
    const pct = (q) => {
      let acc = 0;
      for (let i = 0; i < 256; i++) {
        acc += hist[i];
        if (acc >= total * q) return i;
      }
      return 255;
    };
    const lo = pct(0.02);
    const hi = Math.max(lo + 1, pct(0.98));
    const invert = sum / total < 100; // 어두운 배경 + 밝은 글씨

    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      let v = ((gray[p] - lo) * 255) / (hi - lo);
      if (invert) v = 255 - v;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // ---------------------------------------------------------- Recognize ---
  async function recognize(sourceCanvas, { cropped }) {
    if (busy) return;
    const target = mode; // 인식 도중 모드를 바꿔도 촬영한 단계에 결과를 넣음
    busy = true;
    els.captureBtn.disabled = true;
    drawThumb(target, sourceCanvas);
    showProgress(0, 'OCR 준비 중…');

    try {
      const worker = await getWorker();
      // 가이드로 잘라낸 이미지는 한 덩어리 블록(6), 전체 사진은 자동 분석(3)
      await worker.setParameters({
        tessedit_pageseg_mode: cropped ? '6' : '3',
        preserve_interword_spaces: '1',
      });
      onProgress = (p) => showProgress(p, `인식 중… ${Math.round(p * 100)}%`);
      const { data } = await worker.recognize(preprocess(sourceCanvas));

      const lines = (data.lines || [])
        .map((l) => ({ text: l.text.trim(), height: l.bbox.y1 - l.bbox.y0 }))
        .filter((l) => l.text);

      raw[target] = lines.map((l) => l.text).join('\n') || '(인식된 텍스트 없음)';
      renderRaw();

      const ok = target === 'name' ? applyName(lines) : applyPrice(lines);
      hideProgress();
      if (ok) {
        flash(target);
        if (target === 'name' && !parseDigits(els.price.value)) setMode('price');
      } else {
        showProgress(0, target === 'name' ? '제품명을 못 찾았어요 — 다시 찍거나 직접 입력' : '가격을 못 찾았어요 — 다시 찍거나 직접 입력');
        setTimeout(hideProgress, 2500);
      }
    } catch (err) {
      console.error(err);
      showProgress(0, '인식 실패 — 직접 입력해 주세요');
      setTimeout(hideProgress, 2500);
    } finally {
      onProgress = null;
      busy = false;
      els.captureBtn.disabled = !stream;
      updateDoneMarks();
    }
  }

  function applyName(lines) {
    const names = PriceParser.parseNames(lines);
    if (!names.length) {
      els.nameChips.replaceChildren();
      return false;
    }
    const opts = names.slice(0, 5).map((n) => n.text);
    // 브랜드 + 제품명처럼 두 줄로 나뉜 경우를 위해, 상위 2개를 읽는 순서대로 합친 후보 추가
    if (names.length >= 2) {
      const joined = names.slice(0, 2).sort((a, b) => a.index - b.index).map((n) => n.text).join(' ');
      if (!opts.includes(joined)) opts.splice(1, 0, joined);
    }
    els.name.value = opts[0];
    renderChips(els.nameChips, opts.map((t) => ({ label: t, value: t })), els.name);
    return true;
  }

  function applyPrice(lines) {
    const prices = PriceParser.parsePrices(lines);
    if (!prices.length) {
      els.priceChips.replaceChildren();
      return false;
    }
    const opts = prices.slice(0, 5);
    els.price.value = opts[0].value.toLocaleString('ko-KR');
    renderChips(els.priceChips, opts.map((p) => ({ label: won(p.value), value: p.value.toLocaleString('ko-KR') })), els.price);
    return true;
  }

  function renderRaw() {
    const parts = [];
    if (raw.name) parts.push(`[제품명]\n${raw.name}`);
    if (raw.price) parts.push(`[가격]\n${raw.price}`);
    els.rawText.textContent = parts.join('\n\n');
  }

  function drawThumb(field, src) {
    const c = document.querySelector(`[data-thumb="${field}"]`);
    const h = 56;
    c.height = h;
    c.width = Math.round((src.width / src.height) * h);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    c.classList.remove('hidden');
  }

  function flash(field) {
    const f = document.querySelector(`.field[data-field="${field}"]`);
    f.classList.remove('filled-flash');
    void f.offsetWidth; // 애니메이션 재시작
    f.classList.add('filled-flash');
  }

  function showProgress(p, text) {
    els.progressWrap.classList.remove('hidden');
    els.progressBar.style.width = `${Math.round(p * 100)}%`;
    els.progressText.textContent = text;
  }
  function hideProgress() {
    els.progressWrap.classList.add('hidden');
  }

  function renderChips(container, options, input) {
    container.replaceChildren(
      ...options.map((o, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `chip${i === 0 ? ' active' : ''}`;
        b.textContent = o.label;
        b.addEventListener('click', () => {
          input.value = o.value;
          container.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === b));
          updateDoneMarks();
        });
        return b;
      }),
    );
  }

  function resetDraft() {
    els.form.reset();
    els.qty.value = 1;
    els.nameChips.replaceChildren();
    els.priceChips.replaceChildren();
    document.querySelectorAll('[data-thumb]').forEach((c) => c.classList.add('hidden'));
    raw.name = raw.price = '';
    renderRaw();
    updateDoneMarks();
    setMode('name');
  }

  // ------------------------------------------------------------- Items ---
  const CART_DISC_KEY = 'pricecv.cartDiscounts.v1';
  let items = load(STORAGE_KEY);
  let cartDiscounts = load(CART_DISC_KEY);
  let editingId = null; // 할인 편집 중인 아이템

  function load(key) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }
  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    localStorage.setItem(CART_DISC_KEY, JSON.stringify(cartDiscounts));
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function renderItem(it) {
    const t = Pricing.itemTotals(it);
    const li = el('li', 'item');

    const sum = el('div', 'item-sum');
    if (t.discount) sum.append(el('s', 'orig', won(t.base)), document.createElement('br'));
    sum.append(won(t.final));

    const sub = el('div', 'item-sub', `${won(it.price)} × ${it.qty}`);
    if (t.discount) {
      sub.append(' ', el('span', 'badge', `${Pricing.describeDiscount(it.discount)} 할인 −${won(t.discount)}`));
    }

    const ctrl = el('div', 'item-ctrl');
    ctrl.append(
      button('−', () => changeQty(it.id, -1)),
      button('+', () => changeQty(it.id, 1)),
      button('할인', () => {
        editingId = editingId === it.id ? null : it.id;
        render();
      }, editingId === it.id || it.discount ? 'disc on' : 'disc'),
      button('삭제', () => removeItem(it.id), 'del'),
    );

    li.append(el('div', 'item-name', it.name || '(이름 없음)'), sum, sub, ctrl);

    if (editingId === it.id) {
      const editor = el('div', 'item-editor');
      const di = discountInput(it.discount);
      const apply = () => setItemDiscount(it.id, parseDiscount(di.input.value, di.select.value));
      di.input.addEventListener('keydown', (e) => e.key === 'Enter' && apply());
      editor.append(
        di.wrap,
        button('적용', apply, 'apply'),
        button('제거', () => setItemDiscount(it.id, null)),
      );
      li.append(editor);
      requestAnimationFrame(() => di.input.focus());
    }
    return li;
  }

  function renderCartDiscounts(totals) {
    els.cartDiscList.replaceChildren(
      ...totals.cartDiscounts.map(({ discount, amount }) => {
        const li = el('li', 'row discount');
        const label = el('span', '', `${discount.label || (discount.type === 'percent' ? '전체 할인' : '쿠폰')} (${Pricing.describeDiscount(discount)})`);
        const right = el('span', 'right');
        right.append(
          `−${won(amount)}`,
          button('✕', () => {
            cartDiscounts = cartDiscounts.filter((d) => d !== discount);
            save();
            render();
          }, 'x'),
        );
        li.append(label, right);
        return li;
      }),
    );
  }

  function render() {
    els.list.replaceChildren(...items.map(renderItem));

    const totals = Pricing.cartTotals(items, cartDiscounts);
    const totalQty = items.reduce((a, it) => a + it.qty, 0);
    els.originalSum.textContent = won(totals.original);
    els.itemDiscSum.textContent = `−${won(totals.itemDiscount)}`;
    els.itemDiscRow.classList.toggle('hidden', !totals.itemDiscount);
    renderCartDiscounts(totals);
    els.summary.classList.toggle('hidden', !totals.totalDiscount);
    els.total.textContent = won(totals.total);
    els.savedText.textContent = totals.totalDiscount ? `(${won(totals.totalDiscount)} 절약)` : '';
    els.count.textContent = items.length ? `(${totalQty}개)` : '';
    els.emptyMsg.classList.toggle('hidden', items.length > 0);
    els.clearBtn.classList.toggle('hidden', items.length === 0 && cartDiscounts.length === 0);
  }

  function setItemDiscount(id, discount) {
    const it = items.find((x) => x.id === id);
    if (!it) return;
    it.discount = discount;
    editingId = null;
    save();
    render();
  }

  function addCartDiscount() {
    const d = parseDiscount(els.cartDiscValue.value, els.cartDiscType.value);
    if (!d) {
      els.cartDiscValue.focus();
      return;
    }
    const label = els.cartDiscLabel.value.trim();
    cartDiscounts.push({ ...d, ...(label && { label }), id: crypto.randomUUID?.() || String(Date.now()) });
    els.cartDiscLabel.value = '';
    els.cartDiscValue.value = '';
    document.activeElement?.blur();
    save();
    render();
  }

  function button(label, onClick, cls = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener('click', onClick);
    return b;
  }

  function addItem(name, price, qty, discount) {
    items.unshift({ id: crypto.randomUUID?.() || String(Date.now()), name, price, qty, discount, createdAt: Date.now() });
    save();
    render();
  }
  function changeQty(id, delta) {
    const it = items.find((x) => x.id === id);
    if (!it) return;
    it.qty = Math.max(1, it.qty + delta);
    save();
    render();
  }
  function removeItem(id) {
    items = items.filter((x) => x.id !== id);
    save();
    render();
  }

  // ------------------------------------------------------------ Events ---
  els.startBtn.addEventListener('click', () => (stream ? stopCamera() : startCamera()));

  els.captureBtn.addEventListener('click', () => {
    if (!els.video.videoWidth) return;
    recognize(captureGuideRegion(), { cropped: true });
  });

  document.querySelectorAll('.seg').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

  document.querySelectorAll('[data-goto]').forEach((b) =>
    b.addEventListener('click', () => {
      setMode(b.dataset.goto);
      els.viewport.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (!stream) startCamera();
    }),
  );

  els.fileInput.addEventListener('change', async () => {
    const file = els.fileInput.files?.[0];
    els.fileInput.value = '';
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file); // iOS 는 EXIF 회전을 반영해 디코딩
      const c = document.createElement('canvas');
      const maxSide = 2000;
      const r = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
      c.width = Math.round(bmp.width * r);
      c.height = Math.round(bmp.height * r);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      recognize(c, { cropped: false });
    } catch (err) {
      console.error(err);
      alert('이미지를 불러오지 못했어요.');
    }
  });

  els.name.addEventListener('input', updateDoneMarks);
  els.price.addEventListener('input', () => {
    const n = parseDigits(els.price.value);
    els.price.value = n ? n.toLocaleString('ko-KR') : '';
    updateDoneMarks();
  });

  els.form.querySelectorAll('[data-qty]').forEach((b) =>
    b.addEventListener('click', () => {
      els.qty.value = Math.max(1, (parseInt(els.qty.value, 10) || 1) + Number(b.dataset.qty));
    }),
  );

  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    const price = parseDigits(els.price.value);
    if (!price) {
      setMode('price');
      els.price.focus();
      return;
    }
    const name = els.name.value.trim();
    const qty = Math.max(1, parseInt(els.qty.value, 10) || 1);
    addItem(name, price, qty, parseDiscount(els.discValue.value, els.discType.value));
    resetDraft();
    document.activeElement?.blur();
    if (stream) els.viewport.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  els.resetBtn.addEventListener('click', resetDraft);

  bindDiscountInput(els.discValue, els.discType);
  bindDiscountInput(els.cartDiscValue, els.cartDiscType);
  els.cartDiscAddBtn.addEventListener('click', addCartDiscount);
  els.cartDiscValue.addEventListener('keydown', (e) => e.key === 'Enter' && addCartDiscount());

  // iOS Safari 는 confirm()/alert() 같은 기본 팝업이 뜨면 카메라 영상을 멈추므로,
  // 팝업 대신 "한 번 더 누르면 삭제" 방식으로 확인
  let clearArmTimer = null;
  function disarmClear() {
    clearTimeout(clearArmTimer);
    clearArmTimer = null;
    els.clearBtn.textContent = '전체 삭제';
    els.clearBtn.classList.remove('armed');
  }
  els.clearBtn.addEventListener('click', () => {
    if (!clearArmTimer) {
      els.clearBtn.textContent = '한 번 더 누르면 삭제';
      els.clearBtn.classList.add('armed');
      clearArmTimer = setTimeout(disarmClear, 3000);
      return;
    }
    disarmClear();
    items = [];
    cartDiscounts = [];
    editingId = null;
    save();
    render();
  });

  // 카메라가 켜져 있어야 하는데 영상이 멈췄으면 다시 재생, 트랙이 끝났으면 카메라 재시작
  // (팝업, 백그라운드 전환, 전화 수신 등으로 iOS 가 영상을 멈추는 경우 대비)
  let resuming = false;
  async function ensureCameraRunning() {
    if (!stream || resuming || document.visibilityState !== 'visible') return;
    resuming = true;
    try {
      const live = stream.getVideoTracks().some((t) => t.readyState === 'live');
      if (!live) {
        stopCamera();
        await startCamera();
      } else if (els.video.paused) {
        await els.video.play();
      }
    } catch (err) {
      console.warn('camera resume failed', err);
    } finally {
      resuming = false;
    }
  }
  els.video.addEventListener('pause', () => setTimeout(ensureCameraRunning, 0));
  document.addEventListener('visibilitychange', ensureCameraRunning);
  window.addEventListener('focus', ensureCameraRunning);
  window.addEventListener('pageshow', ensureCameraRunning);
  setInterval(ensureCameraRunning, 1500);

  setMode('name');
  render();
  // 첫 촬영 대기 시간을 줄이기 위해 OCR 모델을 미리 로드
  if (window.Tesseract) getWorker().catch(() => {});
  else setStatus('OCR 스크립트 로드 실패', 'error');
})();
