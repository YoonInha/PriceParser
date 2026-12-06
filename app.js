(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const els = {
    status: $('ocrStatus'),
    viewport: $('viewport'),
    video: $('video'),
    guide: $('guide'),
    placeholder: $('cameraPlaceholder'),
    startBtn: $('startBtn'),
    captureBtn: $('captureBtn'),
    fileInput: $('fileInput'),
    resultCard: $('resultCard'),
    preview: $('previewCanvas'),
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
    cancelBtn: $('cancelBtn'),
    list: $('itemList'),
    emptyMsg: $('emptyMsg'),
    count: $('itemCount'),
    total: $('totalPrice'),
    clearBtn: $('clearBtn'),
    manualBtn: $('manualBtn'),
  };

  const STORAGE_KEY = 'pricecv.items.v1';
  const won = (n) => `${Number(n).toLocaleString('ko-KR')}원`;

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
      els.captureBtn.disabled = false;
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
    openResult({ withImage: true });
    drawPreview(sourceCanvas);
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
      onProgress = null;

      const lines = (data.lines || [])
        .map((l) => ({ text: l.text.trim(), height: l.bbox.y1 - l.bbox.y0 }))
        .filter((l) => l.text);

      els.rawText.textContent = lines.map((l) => l.text).join('\n') || '(인식된 텍스트 없음)';
      const result = PriceParser.parse(lines);
      fillCandidates(result);
      hideProgress();
      if (!result.prices.length) els.price.focus();
    } catch (err) {
      console.error(err);
      onProgress = null;
      showProgress(0, '인식 실패 — 직접 입력해 주세요');
    }
  }

  function drawPreview(src) {
    const c = els.preview;
    c.width = src.width;
    c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
  }

  function showProgress(p, text) {
    els.progressWrap.classList.remove('hidden');
    els.progressBar.style.width = `${Math.round(p * 100)}%`;
    els.progressText.textContent = text;
  }
  function hideProgress() {
    els.progressWrap.classList.add('hidden');
  }

  // ------------------------------------------------------- Result form ---
  function openResult({ withImage }) {
    els.form.reset();
    els.qty.value = 1;
    els.nameChips.replaceChildren();
    els.priceChips.replaceChildren();
    els.rawText.textContent = '';
    els.preview.classList.toggle('hidden', !withImage);
    els.form.querySelector('.raw').classList.toggle('hidden', !withImage);
    hideProgress();
    els.resultCard.classList.remove('hidden');
    els.resultCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function closeResult() {
    els.resultCard.classList.add('hidden');
  }

  function fillCandidates({ prices, names }) {
    const priceOpts = prices.slice(0, 5);
    const nameOpts = names.slice(0, 6);
    if (priceOpts[0]) els.price.value = priceOpts[0].value.toLocaleString('ko-KR');
    if (nameOpts[0]) els.name.value = nameOpts[0].text;

    renderChips(els.priceChips, priceOpts.map((p) => ({ label: won(p.value), value: p.value.toLocaleString('ko-KR') })), els.price);
    renderChips(els.nameChips, nameOpts.map((n) => ({ label: n.text, value: n.text })), els.name);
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
        });
        return b;
      }),
    );
  }

  const parseDigits = (s) => parseInt(String(s).replace(/\D/g, ''), 10) || 0;

  // ------------------------------------------------------------- Items ---
  let items = load();

  function load() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
      return [];
    }
  }
  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }

  function render() {
    els.list.replaceChildren(
      ...items.map((it) => {
        const li = document.createElement('li');
        li.className = 'item';

        const name = document.createElement('div');
        name.className = 'item-name';
        name.textContent = it.name || '(이름 없음)';

        const sum = document.createElement('div');
        sum.className = 'item-sum';
        sum.textContent = won(it.price * it.qty);

        const sub = document.createElement('div');
        sub.className = 'item-sub';
        sub.textContent = `${won(it.price)} × ${it.qty}`;

        const ctrl = document.createElement('div');
        ctrl.className = 'item-ctrl';
        ctrl.append(
          button('−', () => changeQty(it.id, -1)),
          button('+', () => changeQty(it.id, 1)),
          button('삭제', () => removeItem(it.id), 'del'),
        );

        li.append(name, sum, sub, ctrl);
        return li;
      }),
    );
    const totalQty = items.reduce((a, it) => a + it.qty, 0);
    const total = items.reduce((a, it) => a + it.price * it.qty, 0);
    els.total.textContent = won(total);
    els.count.textContent = items.length ? `(${totalQty}개)` : '';
    els.emptyMsg.classList.toggle('hidden', items.length > 0);
    els.clearBtn.classList.toggle('hidden', items.length === 0);
  }

  function button(label, onClick, cls = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener('click', onClick);
    return b;
  }

  function addItem(name, price, qty) {
    items.unshift({ id: crypto.randomUUID?.() || String(Date.now()), name, price, qty, createdAt: Date.now() });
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

  els.price.addEventListener('input', () => {
    const n = parseDigits(els.price.value);
    els.price.value = n ? n.toLocaleString('ko-KR') : '';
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
      els.price.focus();
      return;
    }
    const name = els.name.value.trim();
    const qty = Math.max(1, parseInt(els.qty.value, 10) || 1);
    addItem(name, price, qty);
    closeResult();
    if (stream) els.viewport.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  els.cancelBtn.addEventListener('click', closeResult);
  els.manualBtn.addEventListener('click', () => {
    openResult({ withImage: false });
    els.name.focus();
  });
  els.clearBtn.addEventListener('click', () => {
    if (confirm('장바구니를 모두 비울까요?')) {
      items = [];
      save();
      render();
    }
  });

  // iOS 에서 백그라운드 → 복귀 시 비디오가 멈춰있는 경우 재생
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && stream) els.video.play().catch(() => {});
  });

  render();
  // 첫 촬영 대기 시간을 줄이기 위해 OCR 모델을 미리 로드
  if (window.Tesseract) getWorker().catch(() => {});
  else setStatus('OCR 스크립트 로드 실패', 'error');
})();
