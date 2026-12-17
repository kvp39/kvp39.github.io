/* ==========================================================================
   ИНТЕРАКТИВНЫЙ КАБИНЕТ И ЧИТАЛЬНЫЙ ЗАЛ В. П. КОЗИНА
   Чистый ES6 без внешних зависимостей — работает и локально (file://), и в вебе
   ========================================================================== */

(function () {
  'use strict';

  const WORKS = window.KOZIN_WORKS || [];
  const ARCHIVE = window.KOZIN_ARCHIVE || {
    hiddenPhotoIds: [],
    photos: [],
    authorQuotes: [],
    notebookAphorisms: [],
    bookshelf: { grandson_recommendations: [], folder_to_read: [], shelves: [] },
    timeline: [],
    newspaperArticle: null,
    manuscriptNote: null,
    readingDiaryNotes: null,
    finalPoem: { note: '', stanzas: [] },
  };

  const HIDDEN_PHOTO_IDS = new Set((ARCHIVE.hiddenPhotoIds || []).map((n) => Number(n)));

  function normalizePhoto(p) {
    const id = Number(p.id);
    return Object.assign({}, p, {
      id,
      file: p.file || `assets/photos/photo_${String(id).padStart(3, '0')}.jpg`,
      era: p.era || 'maturity',
      caption: p.caption || '',
    });
  }

  const ALL_PHOTOS = (ARCHIVE.photos || []).map(normalizePhoto);
  const VISIBLE_PHOTOS = ALL_PHOTOS.filter((p) => !p.hidden && !HIDDEN_PHOTO_IDS.has(p.id));

  const root = document.getElementById('app-root');
  const progressBar = document.getElementById('reading-progress');

  let state = {
    route: 'home',
    subAnchor: null,
    workId: null,
    chapterIdx: 0,
    highlightTerm: '',
    scrollBlockIdx: null,
    worksCategory: 'all',
    searchQuery: '',
    galleryEra: 'all',
    quoteIdx: 0,
    fontSizeRem: parseFloat(localStorage.getItem('kozin_font_size') || '1.08'),
    theme: localStorage.getItem('kozin_theme') || 'paper',
    lightboxList: [],
    lightboxIdx: 0,
  };

  function esc(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function highlightText(text, term) {
    const safe = esc(text);
    if (!term || term.trim().length < 2) return safe;
    const escapedTerm = term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(${escapedTerm})`, 'gi');
    return safe.replace(re, '<mark>$1</mark>');
  }

  function getWorkDownloadBase(work) {
    const cleanTitle = String(work.title || 'Рукопись')
      .replace(/[/:*?"<>|\\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return `В. П. Козин — ${cleanTitle}`;
  }

  function pluralizeRu(n, one, few, many) {
    const abs = Math.abs(n) % 100;
    const n1 = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (n1 > 1 && n1 < 5) return few;
    if (n1 === 1) return one;
    return many;
  }

  function getPhoto(id, fallbackIds) {
    const numId = Number(id);
    const exact = VISIBLE_PHOTOS.find((p) => p.id === numId);
    if (exact) return exact;

    if (Array.isArray(fallbackIds)) {
      for (const fid of fallbackIds) {
        const fb = VISIBLE_PHOTOS.find((p) => p.id === Number(fid));
        if (fb) return fb;
      }
    } else if (fallbackIds !== undefined && fallbackIds !== null) {
      const fb = VISIBLE_PHOTOS.find((p) => p.id === Number(fallbackIds));
      if (fb) return fb;
    }

    const orig = ALL_PHOTOS.find((p) => p.id === numId);
    if (orig) {
      const sameEra = VISIBLE_PHOTOS.find((p) => p.era === orig.era);
      if (sameEra) return sameEra;
    }

    return VISIBLE_PHOTOS[0] || null;
  }

  function resolvePhotoList(preferredIds, fallbackIds = []) {
    const chosen = [];
    const usedIds = new Set();

    for (const pid of preferredIds) {
      const p = VISIBLE_PHOTOS.find((x) => x.id === Number(pid));
      if (p && !usedIds.has(p.id)) {
        chosen.push(p);
        usedIds.add(p.id);
      }
    }

    if (chosen.length < preferredIds.length) {
      for (const fid of fallbackIds) {
        if (chosen.length >= preferredIds.length) break;
        const p = VISIBLE_PHOTOS.find((x) => x.id === Number(fid));
        if (p && !usedIds.has(p.id)) {
          chosen.push(p);
          usedIds.add(p.id);
        }
      }
    }

    if (chosen.length < preferredIds.length) {
      for (const p of VISIBLE_PHOTOS) {
        if (chosen.length >= preferredIds.length) break;
        if (!usedIds.has(p.id)) {
          chosen.push(p);
          usedIds.add(p.id);
        }
      }
    }

    return chosen;
  }

  /* Theme Management */
  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('kozin_theme', theme);
    const icon = document.getElementById('theme-icon');
    const lbl = document.getElementById('theme-label');
    if (theme === 'lamp') {
      icon.textContent = '☀️';
      lbl.textContent = 'Дневной свет';
    } else {
      icon.textContent = '🕯️';
      lbl.textContent = 'Вечерняя лампа';
    }
  }

  document.getElementById('theme-toggle').addEventListener('click', () => {
    applyTheme(state.theme === 'paper' ? 'lamp' : 'paper');
  });

  /* Font Size Management */
  function applyFontSize(rem) {
    state.fontSizeRem = Math.min(1.42, Math.max(0.92, rem));
    document.documentElement.style.setProperty('--reader-font-size', state.fontSizeRem.toFixed(2) + 'rem');
    localStorage.setItem('kozin_font_size', state.fontSizeRem.toFixed(2));
  }

  /* Bookmark Management */
  function saveBookmark(workId, chapterIdx) {
    try {
      localStorage.setItem('kozin_bookmark', JSON.stringify({ workId, chapterIdx, ts: Date.now() }));
    } catch (_) {}
  }

  function loadBookmark() {
    try {
      const raw = localStorage.getItem('kozin_bookmark');
      if (!raw) return null;
      const bm = JSON.parse(raw);
      const w = WORKS.find((x) => x.id === bm.workId);
      if (!w) return null;
      return { work: w, chapterIdx: bm.chapterIdx || 0 };
    } catch (_) {
      return null;
    }
  }

  /* Lightbox */
  const lb = document.getElementById('lightbox');
  const lbImg = document.getElementById('lb-img');
  const lbCap = document.getElementById('lb-caption');
  const lbCnt = document.getElementById('lb-counter');
  const lbZoomBtn = document.getElementById('lb-zoom');
  const lbOrigLink = document.getElementById('lb-open-orig');

  function setLightboxZoom(zoomed) {
    lb.classList.toggle('zoomed', Boolean(zoomed));
    if (lbZoomBtn) {
      lbZoomBtn.textContent = zoomed ? '🔍 Уменьшить' : '🔍 Увеличить';
    }
    if (zoomed) {
      lb.scrollTop = 0;
    }
  }

  function openLightbox(photoList, startIndex) {
    state.lightboxList = photoList;
    state.lightboxIdx = startIndex;
    setLightboxZoom(false);
    updateLightboxSlide();
    lb.classList.add('open');
  }

  function openSinglePhotoById(photoId) {
    if (!VISIBLE_PHOTOS.length) return;
    const idx = VISIBLE_PHOTOS.findIndex((p) => p.id === Number(photoId));
    openLightbox(VISIBLE_PHOTOS, idx >= 0 ? idx : 0);
  }

  function openNewspaperLightbox(pageIdx) {
    const art = ARCHIVE.newspaperArticle;
    if (!art || !Array.isArray(art.pages)) return;
    const list = art.pages
      .map((pg) => {
        const ph = getPhoto(pg.photoId);
        if (!ph) return null;
        return Object.assign({}, ph, { caption: pg.caption || ph.caption });
      })
      .filter(Boolean);
    if (!list.length) return;
    openLightbox(list, Math.max(0, Math.min(list.length - 1, pageIdx || 0)));
  }

  function openDiarySlipLightbox(slipIdx) {
    const rd = ARCHIVE.readingDiaryNotes;
    if (!rd || !Array.isArray(rd.slips)) return;
    const list = rd.slips
      .map((sl) => VISIBLE_PHOTOS.find((p) => p.id === Number(sl.photoId)))
      .filter(Boolean);
    if (!list.length) return;
    openLightbox(list, Math.max(0, Math.min(list.length - 1, slipIdx || 0)));
  }

  function updateLightboxSlide() {
    const list = state.lightboxList;
    if (!list.length) return;
    const item = list[state.lightboxIdx];
    setLightboxZoom(false);
    lbImg.src = item.file;
    lbImg.alt = item.caption || 'Архивная фотография';
    if (lbOrigLink) {
      lbOrigLink.href = item.file;
    }
    lbCap.textContent = item.caption || '';
    lbCap.style.display = item.caption ? '' : 'none';
    lbCnt.textContent = `Снимок ${state.lightboxIdx + 1} из ${list.length}`;
  }

  function closeLightbox() {
    setLightboxZoom(false);
    lb.classList.remove('open');
    lbImg.src = '';
  }

  document.getElementById('lb-close').addEventListener('click', closeLightbox);
  if (lbZoomBtn) {
    lbZoomBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setLightboxZoom(!lb.classList.contains('zoomed'));
    });
  }
  lbImg.addEventListener('click', (e) => {
    e.stopPropagation();
    setLightboxZoom(!lb.classList.contains('zoomed'));
  });
  document.getElementById('lb-prev').addEventListener('click', (e) => {
    e.stopPropagation();
    state.lightboxIdx = (state.lightboxIdx - 1 + state.lightboxList.length) % state.lightboxList.length;
    updateLightboxSlide();
  });
  document.getElementById('lb-next').addEventListener('click', (e) => {
    e.stopPropagation();
    state.lightboxIdx = (state.lightboxIdx + 1) % state.lightboxList.length;
    updateLightboxSlide();
  });
  lb.addEventListener('click', (e) => {
    if (e.target === lb) closeLightbox();
  });
  document.addEventListener('keydown', (e) => {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') document.getElementById('lb-prev').click();
    if (e.key === 'ArrowRight') document.getElementById('lb-next').click();
  });

  /* Scroll reading progress */
  window.addEventListener('scroll', () => {
    const docH = document.documentElement.scrollHeight - window.innerHeight;
    if (docH <= 50) {
      progressBar.style.width = '0%';
      return;
    }
    const pct = Math.min(100, Math.max(0, (window.scrollY / docH) * 100));
    progressBar.style.width = pct.toFixed(1) + '%';
  });

  /* Routing */
  function navigate(hash) {
    if (window.location.hash === hash) {
      handleHash();
    } else {
      window.location.hash = hash;
    }
  }

  function handleHash() {
    const raw = (window.location.hash || '#home').slice(1);
    const parts = raw.split('/');
    const top = parts[0] || 'home';

    if (top === 'work' && parts[1]) {
      state.route = 'reader';
      state.subAnchor = null;
      state.workId = parts[1];
      state.chapterIdx = parseInt(parts[2] || '0', 10) || 0;
    } else if (['home', 'portrait', 'timeline', 'works', 'bookshelf', 'gallery'].includes(top)) {
      state.route = top;
      state.workId = null;
      if (top === 'timeline' && parts[1] === 'newspaper') {
        state.subAnchor = 'newspaper-2000';
      } else if (top === 'timeline' && parts[1] === 'manuscript') {
        state.subAnchor = 'manuscript-draft';
      } else if (top === 'bookshelf' && parts[1] === 'notes') {
        state.subAnchor = 'diary-notes';
      } else {
        state.subAnchor = null;
      }
    } else {
      state.route = 'home';
      state.subAnchor = null;
    }

    document.querySelectorAll('.nav-link').forEach((btn) => {
      const r = btn.getAttribute('data-route');
      btn.classList.toggle('active', r === state.route || (state.route === 'reader' && r === 'works'));
    });

    render();
    if (state.subAnchor) {
      const anchorEl = document.getElementById(state.subAnchor);
      if (anchorEl) {
        setTimeout(() => {
          anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 40);
      }
    } else if (state.scrollBlockIdx === null) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  document.querySelectorAll('.nav-link').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.highlightTerm = '';
      state.scrollBlockIdx = null;
      navigate('#' + btn.getAttribute('data-route'));
    });
  });

  window.addEventListener('hashchange', handleHash);

  /* ========================================================================
     VIEW 1: КАБИНЕТ (HOME)
     ======================================================================== */
  function renderHome() {
    const bm = loadBookmark();
    const q = ARCHIVE.authorQuotes[state.quoteIdx % ARCHIVE.authorQuotes.length];
    const heroPhoto = getPhoto(48, [69, 58, 75]);
    const stripPhotos = resolvePhotoList([5, 15, 18, 20, 67], [1, 14, 21, 36, 72]);
    const rousseauCandidateIds = [53, 64, 65, 93, 54, 52, 62];
    const rousseauPhotos = rousseauCandidateIds
      .map((id) => VISIBLE_PHOTOS.find((p) => p.id === id))
      .filter(Boolean)
      .slice(0, 4);
    const photosCountLabel = `${VISIBLE_PHOTOS.length} ${pluralizeRu(VISIBLE_PHOTOS.length, 'снимок', 'снимка', 'снимков')}`;

    const bmHtml = bm
      ? `<div class="resume-banner">
          <div class="resume-banner-text">
            🔖 <span>Закладка в книге:</span> <strong>${esc(bm.work.title)}</strong> — <em>${esc((bm.work.chapters[bm.chapterIdx] || bm.work.chapters[0]).title)}</em>
          </div>
          <button class="btn btn-secondary btn-sm" data-goto="#work/${esc(bm.work.id)}/${bm.chapterIdx}">Продолжить чтение →</button>
        </div>`
      : '';

    const featuredWorks = WORKS.filter((w) => w.featured).slice(0, 6);

    root.innerHTML = `
      <section class="view-section">
        ${bmHtml}

        <div class="hero-grid">
          <div>
            <span class="hero-kicker">Мемориальный кабинет и собрание рукописей</span>
            <h1 class="hero-title">Валерий Петрович Козин</h1>
            <div class="hero-lifespan">25 марта 1939, с. Канадей — 15 сентября 2018</div>
            <p class="hero-lead">
              Офицер-инженер радиолокации и космических систем, мыслитель-гуманист, тонкий знаток русской словесности, любящий муж, отец и дед. Человек редкого внутреннего «самостоянья», оставивший после себя философские трактаты, искреннее «Жизнеописание» и светлую нравственную опору для своих близких.
            </p>
            <blockquote class="hero-epigraph">
              «Во мне сильно опасение, что у детей и внуков не будет точки привязки для определения собственных нравственных координат и, глядя на мою жизнь, они увидят только тире между двумя датами… Я не буду призывать к возвращению в старину, но к тому, что взять от отцов и дедов надо; взять и идти дальше вперёд без страха и сомнения».
              <cite>— В. П. Козин, из главы II «Curriculum vitae (Жизнеописания)»</cite>
            </blockquote>
            <div class="btn-row">
              <button class="btn btn-primary" data-goto="#work/zhizneopisanie/0">📖 Читать «Жизнеописание»</button>
              <button class="btn btn-secondary" data-goto="#works">Все философские трактаты (9)</button>
              <button class="btn btn-secondary" data-goto="#portrait">Характер и взгляды</button>
            </div>
          </div>

          <div class="portrait-stage">
            ${
              heroPhoto
                ? `<div class="archival-frame" data-photo-id="${heroPhoto.id}" title="Нажмите, чтобы увеличить снимок">
                    <img src="${esc(heroPhoto.file)}" alt="${esc(heroPhoto.caption || 'Валерий Петрович Козин')}" />
                    ${heroPhoto.caption ? `<div class="archival-caption">${esc(heroPhoto.caption)}</div>` : ''}
                  </div>`
                : ''
            }
            <div class="mini-filmstrip">
              ${stripPhotos
                .map(
                  (p) =>
                    `<img src="${esc(p.file)}" alt="${esc(p.caption || 'Архивная фотография')}" ${p.caption ? `title="${esc(p.caption)}"` : ''} data-photo-id="${p.id}" />`
                )
                .join('')}
            </div>
          </div>
        </div>

        <!-- Живая мысль с рабочего стола -->
        <div class="thought-desk">
          <div class="desk-label">Живая мысль с рабочего стола Валерия Петровича</div>
          <blockquote class="thought-quote" id="desk-quote-text">«${esc(q.text)}»</blockquote>
          <div class="thought-footer">
            <span class="thought-source" id="desk-quote-source">— ${esc(q.source)}</span>
            <div class="btn-row">
              <button class="btn btn-secondary btn-sm" id="next-quote-btn" type="button">↻ Другая мысль деда</button>
              <button class="btn btn-secondary btn-sm" id="open-quote-work-btn" data-goto="#work/${esc(q.workId)}/${q.chapterIdx || 0}">Открыть рукопись →</button>
            </div>
          </div>
        </div>

        <!-- Дед и внуки: спор с Ж.-Ж. Руссо -->
        <div class="rousseau-feature${rousseauPhotos.length ? '' : ' rousseau-feature-single'}">
          <div>
            <div class="desk-label">Из папки «Mon bijoue» («Моё сокровище») · О дедах и внуках</div>
            <h2 style="font-size: 2rem; margin-bottom: 0.75rem;">Спор с Жан-Жаком Руссо, доказанный самой жизнью</h2>
            <p style="color: var(--text-secondary); margin-bottom: 0.9rem;">
              В 2007 году в письме школьным друзьям Валерий Петрович размышлял о том, в чём состоит главное призвание человека в зрелые годы:
            </p>
            <blockquote class="hero-epigraph" style="margin-bottom: 1.1rem;">
              «Пусть ваш возраст во всей оставшейся жизни будет не старостью, а опытом, необходимым и притягательным для близких, особенно для внуков, которым мы в первую очередь должны стремиться быть полезны.<br><br>
              На мой взгляд, одним из самых лучших занятий здесь является работа с внуками. Ж.-Ж. Руссо считал, что особая близость дедов и внуков противоестественна. Мой личный опыт это отрицает… К кому и почему ребёнок больше привязан? Он всегда будет с тем, кто ему интереснее и расположеннее (ближе). Хорошенько осознав свои преимущества и по-хозяйски их применив, мы можем получить большую духовную близость и любовь, которую Ж.-Ж. Руссо считал невозможной».
            </blockquote>
            <button class="btn btn-secondary btn-sm" data-goto="#work/dorogie-odnokashniki/2">Прочитать письмо целиком →</button>
          </div>
          ${
            rousseauPhotos.length
              ? `<div class="rousseau-mosaic">
                  ${rousseauPhotos
                    .map(
                      (p) =>
                        `<img src="${esc(p.file)}" alt="${esc(p.caption || 'Архивная фотография')}" ${p.caption ? `title="${esc(p.caption)}"` : ''} data-photo-id="${p.id}" />`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </div>

        <div class="ornament-divider">❖ ❖ ❖</div>

        <!-- Главные рукописи кабинета -->
        <div class="section-head">
          <h2>Избранные рукописи из папки «mon passion»</h2>
          <p>Свои главные тексты Валерий Петрович хранил на флешке в папках с французскими названиями <em>«mon passion»</em> («моя страсть, моё призвание») и <em>«Mon bijoue»</em> («моё сокровище»).</p>
        </div>

        <div class="cards-grid-3">
          ${featuredWorks
            .map(
              (w) => `
            <article class="study-card clickable" data-goto="#work/${esc(w.id)}/0">
              <div>
                <div class="card-badge">
                  <span>${esc(w.category)}</span>
                  <span>${esc(w.year)}</span>
                </div>
                <h3>${esc(w.title)}</h3>
                <p>${esc(w.subtitle)}</p>
              </div>
              <div class="card-meta">
                <span>⏱ Чтение: ${esc(w.readingTime)}</span>
                <span style="color: var(--accent-gold); font-weight: 600;">Читать →</span>
              </div>
            </article>
          `
            )
            .join('')}
        </div>

        ${
          ARCHIVE.manuscriptNote || ARCHIVE.readingDiaryNotes || ARCHIVE.newspaperArticle
            ? (() => {
                const ms = ARCHIVE.manuscriptNote;
                const msPhoto = ms ? VISIBLE_PHOTOS.find((p) => p.id === Number(ms.photoId)) : null;
                const rd = ARCHIVE.readingDiaryNotes;
                const rdPhoto = rd ? VISIBLE_PHOTOS.find((p) => p.id === 104) || VISIBLE_PHOTOS.find((p) => p.id === 103) : null;
                const npThumb = ARCHIVE.newspaperArticle ? VISIBLE_PHOTOS.find((p) => p.id === 98) : null;
                return `
                  <div class="ornament-divider">❖ ❖ ❖</div>
                  <div class="section-head" style="margin-bottom: 1.4rem;">
                    <h2>Живые документы семейного архива</h2>
                    <p>Подлинные рукописные листки Валерия Петровича, бережно сохранённые и найденные Светланой Мисаковной, а также благодарственный адрес и заводская газета 2000 года с его прощальной речью.</p>
                  </div>
                  <div class="cards-grid-3">
                    ${
                      ms
                        ? `
                          <article class="study-card clickable" data-goto="#timeline/manuscript">
                            <div>
                              ${
                                msPhoto
                                  ? `<img class="archival-doc-thumb" style="height: 155px; margin-bottom: 0.9rem;" src="${esc(msPhoto.file)}" alt="${esc(msPhoto.caption)}" />`
                                  : ''
                              }
                              <div class="card-badge"><span>Автограф · Раннее детство</span></div>
                              <h3>${esc(ms.title)}</h3>
                              <p>Черновой рукописный пролог о «связанности» мысли и воспоминаниях военного детства с трёх лет — маме и двух её сёстрах, малярии и природе.</p>
                            </div>
                            <div class="card-meta"><span>Почерк и расшифровка</span><span style="color: var(--accent-gold); font-weight: 600;">Открыть →</span></div>
                          </article>
                        `
                        : ''
                    }
                    ${
                      rd
                        ? `
                          <article class="study-card clickable" data-goto="#bookshelf/notes">
                            <div>
                              ${
                                rdPhoto
                                  ? `<img class="archival-doc-thumb" style="height: 155px; margin-bottom: 0.9rem;" src="${esc(rdPhoto.file)}" alt="${esc(rdPhoto.caption)}" />`
                                  : ''
                              }
                              <div class="card-badge"><span>Дневник чтения · 3 листка</span></div>
                              <h3>Самодельная записная книжечка</h3>
                              <p>Стенографические выписки из Сперанского, Толстого, Пушкина, Достоевского и Фомы Кемпийского — зерно глав и Эпилога «Жизнеописания».</p>
                            </div>
                            <div class="card-meta"><span>Творческая кухня</span><span style="color: var(--accent-gold); font-weight: 600;">Открыть →</span></div>
                          </article>
                        `
                        : ''
                    }
                    ${
                      ARCHIVE.newspaperArticle
                        ? `
                          <article class="study-card clickable" data-goto="#timeline/newspaper">
                            <div>
                              ${
                                npThumb
                                  ? `<img class="archival-doc-thumb" style="height: 155px; margin-bottom: 0.9rem;" src="${esc(npThumb.file)}" alt="${esc(npThumb.caption)}" />`
                                  : ''
                              }
                              <div class="card-badge"><span>Август — сентябрь 2000 г.</span></div>
                              <h3>«Расставаться — всегда грустно»</h3>
                              <p>Благодарственный адрес коллектива ВОХР АЗТМ и публикация ответной прощальной речи В. П. Козина в газете «Машиностроитель».</p>
                            </div>
                            <div class="card-meta"><span>Адрес и 2 полосы газеты</span><span style="color: var(--accent-gold); font-weight: 600;">Открыть →</span></div>
                          </article>
                        `
                        : ''
                    }
                  </div>
                `;
              })()
            : ''
        }

        <div class="ornament-divider">❖ ❖ ❖</div>

        <!-- Три зала кабинета -->
        <div class="cards-grid-3">
          <div class="study-card clickable" data-goto="#timeline">
            <div>
              <div class="card-badge"><span>Семейная хроника</span></div>
              <h3>Жизненный путь и корни рода</h3>
              <p>От волжских сёл Старые Костычи и Канадей, рукописного листка о военном детстве и Горьковского училища — до Алма-Аты, Харьковской академии, Заполярья и газеты «Машиностроитель».</p>
            </div>
            <div class="card-meta"><span>${ARCHIVE.timeline.length} вех, автограф и пресса</span><span style="color: var(--accent-gold);">Открыть →</span></div>
          </div>

          <div class="study-card clickable" data-goto="#bookshelf">
            <div>
              <div class="card-badge"><span>Круг чтения</span></div>
              <h3>Книжный шкаф и завет внуку</h3>
              <p>Три главные книги из файла «Рекомендации.txt», папка «От деда прочитать», полки его домашней библиотеки из 150+ авторов и рукописные листки из его самодельной книжечки-дневника.</p>
            </div>
            <div class="card-meta"><span>Дневник чтения и выписки</span><span style="color: var(--accent-gold);">Открыть →</span></div>
          </div>

          <div class="study-card clickable" data-goto="#gallery">
            <div>
              <div class="card-badge"><span>Фотоархив</span></div>
              <h3>Фотолетопись (${photosCountLabel})</h3>
              <p>Бережно восстановленные кадры семейного фильма-слайдшоу и личных папок «Мы» и «Кордиаль» — детство, курсантская юность, любовь, служба, внуки и путешествия.</p>
            </div>
            <div class="card-meta"><span>Альбом и видеофильм</span><span style="color: var(--accent-gold);">Смотреть →</span></div>
          </div>
        </div>
      </section>
    `;

    const nextBtn = document.getElementById('next-quote-btn');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        state.quoteIdx = (state.quoteIdx + 1) % ARCHIVE.authorQuotes.length;
        const nq = ARCHIVE.authorQuotes[state.quoteIdx];
        document.getElementById('desk-quote-text').textContent = `«${nq.text}»`;
        document.getElementById('desk-quote-source').textContent = `— ${nq.source}`;
        document.getElementById('open-quote-work-btn').setAttribute('data-goto', `#work/${nq.workId}/${nq.chapterIdx || 0}`);
      });
    }
  }

  /* ========================================================================
     VIEW 2: ЛИЧНОСТЬ, ХАРАКТЕР И ВЗГЛЯДЫ
     ======================================================================== */
  function renderPortrait() {
    const portraitPhoto = getPhoto(60, [69, 68, 58, 48]);

    root.innerHTML = `
      <section class="view-section">
        <div class="section-head">
          <span class="hero-kicker">Философский и человеческий портрет</span>
          <h2>Характер, ценности и мировоззрение Валерия Петровича</h2>
          <p>Реконструкция внутреннего мира на основе досконального прочтения всех его трактатов, писем и автобиографической исповеди.</p>
        </div>

        <div class="rousseau-feature" style="margin-top: 1.5rem;">
          <div>
            <div class="desk-label">Кто он по складу ума и души</div>
            <h3 style="font-size: 1.85rem; margin-bottom: 0.7rem;">Инженер сложных систем с душой русского гуманиста</h3>
            <p style="color: var(--text-secondary);">
              В личности Валерия Петровича удивительно соединились две стихии, которые редко уживаются в одном человеке. С одной стороны — строгий ум радиоинженера, выпускника Горьковского училища и Харьковской академии ПВО, прослужившего 26 лет вплоть до узлов космического предупреждения в Заполярье. Даже процесс человеческого познания он моделировал через экспоненту переходного процесса <em>Q = 1 − e<sup>−kT/RC</sup></em>, а поведение личности — через контуры положительной и тормозящей обратной связи.
            </p>
            <p style="color: var(--text-secondary); margin-bottom: 0;">
              С другой стороны — тонкая, ранимая, совестливая натура человека, плакавшего в детстве над страницами «Тараса Бульбы» и до глубины души потрясённого тургеневской «Муму», онемевшего ночью на посту от «Олеси» Куприна, читавшего наизусть целые тома Сергея Есенина и искавшего ответы у Толстого, Паскаля, Сперанского, Франкла, Екклесиаста и Корана. Недаром в армейской среде, где это слово порой считали упрёком, за ним закрепилось уважительное звание — <strong>«Интеллигент»</strong>.
            </p>
          </div>
          <div style="display: flex; flex-direction: column; gap: 0.9rem;">
            ${
              portraitPhoto
                ? `<div class="archival-frame" data-photo-id="${portraitPhoto.id}" style="max-width: 100%;">
                    <img src="${esc(portraitPhoto.file)}" alt="${esc(portraitPhoto.caption || 'Архивная фотография')}" />
                    ${portraitPhoto.caption ? `<div class="archival-caption">${esc(portraitPhoto.caption)}</div>` : ''}
                  </div>`
                : ''
            }
          </div>
        </div>

        <div class="thought-desk" style="text-align: center; padding: 1.8rem 2rem;">
          <div class="desk-label">Его формула гражданской и личной идеи (из эссе «Служение», 2013)</div>
          <div class="serif-display" style="font-size: clamp(1.7rem, 3.4vw, 2.5rem); letter-spacing: 0.08em; color: var(--accent-gold); margin: 0.4rem 0 0.7rem;">
            ДУХОВНОСТЬ · СВОБОДА · ОТВЕТСТВЕННОСТЬ
          </div>
          <p style="max-width: 66ch; margin: 0 auto; color: var(--text-secondary); font-size: 0.96rem;">
            «Попытка навязать нам в качестве объекта служения идею личного обогащения, ценности престижа, богатства и власти провалилась… Предлагаю обсудить народную (гражданскую) идею в следующей постановке: Духовность, Свобода, Ответственность. Выращивание этих экзистенциалов в действительности создаст условия и для существования служения».
          </p>
        </div>

        <div class="section-head" style="margin-top: 2.8rem;">
          <span class="hero-kicker">Живая память близких</span>
          <h2>Каким он был в жизни и в общении с людьми</h2>
          <p>Черты, которые невозможно увидеть только по рукописям, — то, чем он ежедневно согревал и удивлял тех, кто знал его вблизи на протяжении его «трёх жизней»: офицерской, гражданской и пенсионной.</p>
        </div>

        <div class="cards-grid-2" style="margin-bottom: 1.8rem;">
          <article class="study-card">
            <div>
              <div class="card-badge"><span>Прямота без высокомерия</span></div>
              <h3>Равенство с каждым и отсутствие тени тщеславия</h3>
              <p style="margin-bottom: 0;">Придя в армию ради мечты о лучшем инженерном образовании, он непросто переживал жёсткий армейский формализм и чёрствость, никогда не искал чинов и впоследствии на гражданке спокойно отказался от поста уровня замминистра в госприёмке ради воспитания внучки. Высокие должности сами находили его по масштабу мастерства — от главного инженера части ПВО до начальника отдела охраны Алматинского завода тяжёлого машиностроения (ОАО «АЗТМ»), куда он пришёл в 1992 году рядовым охранником, — но с любым подчинённым и младшим по званию он всегда говорил на равных, никогда не показывая превосходства.</p>
            </div>
          </article>

          <article class="study-card">
            <div>
              <div class="card-badge"><span>Нравственный стержень</span></div>
              <h3>Мягкость в общении — и твёрдость в вопросах офицерской чести</h3>
              <p style="margin-bottom: 0;">Его деликатность и неприятие казённой муштры никогда не переходили в равнодушие там, где речь шла о совести и товариществе. В памяти сына остался случай времён службы: на рыбалке в холодную погоду один из офицеров части выпал из лодки и погиб в ледяной воде, потому что напарник, испугавшись за собственную жизнь, не помог ему подняться на борт и велел плыть к берегу в намокшей одежде. Формально по закону предъявить выжившему было нечего, кроме малодушия, — но Валерия Петровича случившееся возмутило до глубины души. В части был собран суд офицерской чести, в котором он принял самое принципиальное участие: офицеры единодушно осудили поступок сослуживца, после чего тот уже не смог остаться в части. Там, где молчала буква устава, для него в полную силу действовала живая преемственность офицерской чести.</p>
            </div>
          </article>

          <article class="study-card">
            <div>
              <div class="card-badge"><span>Редкий дар участия</span></div>
              <h3>Искренний интерес к людям и радость за чужое счастье</h3>
              <p style="margin-bottom: 0;">Он обладал редчайшим качеством — неподдельным вниманием к любому собеседнику, даже заметно уступавшему ему в начитанности и широте взглядов: четверти часа беседы хватало, чтобы человек проникся к нему глубоким уважением. А тем свойством, которое в «Жизнеописании» он назвал словом <em>«сосчастливец»</em>, он жил на деле — умея радоваться удачам и счастливым событиям в жизни других людей сильнее, чем собственным.</p>
            </div>
          </article>

          <article class="study-card">
            <div>
              <div class="card-badge"><span>Неугасимый свет ума</span></div>
              <h3>Мастерство рук и живое удивление перед миром</h3>
              <p style="margin-bottom: 0;">В годы на пенсии наряду с философией и воспитанием внуков его большой страстью оставалось умение мастерить своими руками. И до самого последнего осознанного дня в нём не остывала жажда познания: он никогда не держался с видом человека, который «всё в жизни понял» и которого уже ничем не удивить, бережно сохранив частицу детской любознательности и непосредственного удивления миру.</p>
            </div>
          </article>
        </div>

        ${
          ARCHIVE.newspaperArticle
            ? (() => {
                const npThumb2 = VISIBLE_PHOTOS.find((p) => p.id === 99);
                return `
                  <div class="newspaper-teaser" style="margin-top: 0; margin-bottom: 2.8rem;">
                    <div>
                      <div class="desk-label">Голос сослуживцев · Благодарственный адрес (01.08.2000) и газета «Машиностроитель» (05.09.2000)</div>
                      <h3 style="font-size: 1.55rem; margin-bottom: 0.5rem;">Каким его запомнил коллектив завода АЗТМ</h3>
                      <p style="color: var(--text-secondary); margin-bottom: 0.8rem;">
                        В благодарственном адресе от 1 августа 2000 года подчинённые писали, что уважают его <em>«за человечность, высокую профессиональную этику, умение организовать творческий поиск»</em>, называя мудрым наставником, ставшим родным и близким в коллективе. А в газетном очерке <em>«Расставаться — всегда грустно»</em> сотрудницы вспоминали, как душевно на праздники он читал им стихи и охотно брался за перо, чтобы подбодрить человека добрым словом и юмором.
                      </p>
                      <blockquote class="hero-epigraph" style="margin-bottom: 1.05rem;">
                        «Его чисто человеческие качества, высокая эрудированность, скромность, интеллигентность, мягкость в общении с людьми располагали к себе… Очень жаль, что отныне в России на одного честного, порядочного человека будет больше, а наш коллектив уменьшился на эту единицу».
                      </blockquote>
                      <button class="btn btn-secondary btn-sm" data-goto="#timeline/newspaper">📰 Открыть благодарственный адрес, газету и речь 2000 г. →</button>
                    </div>
                    ${
                      npThumb2
                        ? `<img class="newspaper-teaser-thumb" src="${esc(npThumb2.file)}" alt="${esc(npThumb2.caption)}" title="Нажмите, чтобы увеличить снимок второй полосы" data-newspaper-idx="1" />`
                        : ''
                    }
                  </div>
                `;
              })()
            : ''
        }

        <div class="section-head" style="margin-top: 2.8rem;">
          <h2>Шесть опор его жизненной философии</h2>
          <p>Главные убеждения, проходящие сквозь все его рукописи — от ранних заметок 2002 года до последних записей 2018 года.</p>
        </div>

        <div class="cards-grid-2">
          <article class="study-card">
            <div>
              <div class="card-badge"><span>Опора I · Достоинство</span></div>
              <h3>«Самостоянье человека» выше любых титулов и чинов</h3>
              <p>Любимой его мыслью были слова Пушкина и Ю. М. Лотмана о «самостоянье человека». Он был убеждён: ни звания, ни должности, ни награды сами по себе ничего не весят — в человеке нет никакой иной безусловной ценности, кроме человечности, прямостояния и ответственности перед самим собой.</p>
            </div>
            <div class="card-meta"><span>«Жизнеописание», «Дорогие однокашники»</span><a href="#work/dorogie-odnokashniki/2">Читать →</a></div>
          </article>

          <article class="study-card">
            <div>
              <div class="card-badge"><span>Опора II · Антропология</span></div>
              <h3>Самовоспитание как «свободная составляющая» судьбы</h3>
              <p>В трактате «Закон развития» он выделяет три слагаемых личности: генетическую программу (лишь задатки), социальную наследственность (воспитание и культура) и собственную, свободную составляющую — самовоспитание. Человек — не пассивный сосуд среды, а «делатель самого себя»: ребёнок, которому после военной малярии врачи отводили не более 17 лет жизни, регулярной гимнастикой и моржеванием выковал крепкое здоровье, выполнил первый разряд по гиревому троеборью и занял 1-е место на чемпионате по гиревому двоеборью.</p>
            </div>
            <div class="card-meta"><span>«Закон развития»</span><a href="#work/zakon-razvitiya/1">Читать →</a></div>
          </article>

          <article class="study-card">
            <div>
              <div class="card-badge"><span>Опора III · Этика труда</span></div>
              <h3>Служение как взыскательное мастерство, а не жертвенность</h3>
              <p>Он не принимал показного героизма («несчастна страна, нуждающаяся в героях») и корыстного угодничества. Подлинное служение людям — это честная, вдохновенная работа врача, столяра, инженера или учёного, впитавшая тепло души и рук при самой строгой требовательности мастера к себе.</p>
            </div>
            <div class="card-meta"><span>«Служение»</span><a href="#work/sluzhenie/0">Читать →</a></div>
          </article>

          <article class="study-card">
            <div>
              <div class="card-badge"><span>Опора IV · Гносеология</span></div>
              <h3>Интеллектуальная честность, ясность и право на сомнение</h3>
              <p>Осознавая три природных ограничения человека — ограниченность, субъективность и увлекаемость, — он учил отличать доказанное убеждение от фанатичной веры. Истинная сила убеждения — не в упрямстве, а в способности услышать тихий голос сомнения (по В. Короленко) и принять более веский довод разума.</p>
            </div>
            <div class="card-meta"><span>«О возведении познаний…»</span><a href="#work/o-vozvedenii-poznaniy/1">Читать →</a></div>
          </article>

          <article class="study-card">
            <div>
              <div class="card-badge"><span>Опора V · Дом и род</span></div>
              <h3>Семья как «добровольное и сладкое иго» и связь поколений</h3>
              <p>Семью он называл маленьким государством и святыней, где люди добровольно соединяются «по схожести мыслей и согласию в разумении жизни». Без благодарной памяти о предках и без передачи нравственного капитала детям и внукам человеческая жизнь рискует превратиться в пустое «тире между двумя датами».</p>
            </div>
            <div class="card-meta"><span>«Жизнеописание», «Отношения»</span><a href="#work/otnosheniya/0">Читать →</a></div>
          </article>

          <article class="study-card">
            <div>
              <div class="card-badge"><span>Опора VI · Внутренний мир</span></div>
              <h3>Интеллектуальное убежище и роскошь подлинной Встречи</h3>
              <p>С курсантской юности законом его жизни стало наличие тихого «интеллектуального убежища» — круга вечных книг и идей, дарующих независимость от внешней пошлости. Именно эта внутренняя глубина делала его редким другом, умеющим хранить тайны и дарить «высшую роскошь человеческого общения».</p>
            </div>
            <div class="card-meta"><span>«О возведении познаний…», гл. 4</span><a href="#work/o-vozvedenii-poznaniy/4">Читать →</a></div>
          </article>
        </div>

        <div class="ornament-divider">❖ ❖ ❖</div>

        <div class="section-head">
          <h2>Словарь понятий Валерия Петровича</h2>
          <p>Точные определения, которые он выработал для себя и к которым неизменно возвращался в своих размышлениях.</p>
        </div>

        <div class="cards-grid-3">
          <div class="study-card">
            <h3>Гордость и гордыня</h3>
            <p>«Неправильно считают те, кто гордость числит постыдным чувством. Они путают её с гордыней. Если гордость основана на чувстве собственного достоинства и нерасположенности к пошлости, то гордыня — на презрении к ближнему».</p>
          </div>
          <div class="study-card">
            <h3>Встреча и собрание</h3>
            <p>«От „увидеть“ до „встретить“ очень большое расстояние. Встреча — это открытие друг другу лучших воспоминаний и новых граней души, улыбка судьбы, а не просто факт пребывания вместе (ведь хорошо известно одиночество среди людей)».</p>
          </div>
          <div class="study-card">
            <h3>Сосчастливец</h3>
            <p>«Труднее всего понять счастливого человека. Горе и несчастье пробуждают участие у многих, но чтобы быть сосчастливцем — искренне, без фальши радоваться успеху и счастью другого, — надо быть человеком очень высокого качества».</p>
          </div>
          <div class="study-card">
            <h3>Воля (антипотребность)</h3>
            <p>«Эмоции тянут к лёгкому и ближайшему, а воля — к преодолению преграды и вдаль. Для человека воли характерно не переживание „я хочу“, а переживание „надо“, „я должен“. В отличие от желаний преграда не ослабляет волю, а активизирует её».</p>
          </div>
          <div class="study-card">
            <h3>Смех и чувство юмора</h3>
            <p>«Чистый смех есть торжество познающего ума и момент прозрения, а остроумие — сочетание истинности с изящной экономией сил. Смех квазивеером раскрывает весь спектр души человека — его великодушие или злорадство».</p>
          </div>
          <div class="study-card">
            <h3>Самокритика мудреца</h3>
            <p>«Каждый умён ровно настолько, насколько осознаёт собственную глупость. Мало кто поднимается до беспристрастного суда над собой, но именно ежедневное вырывание из сердца слабостей приближает человека к человечности».</p>
          </div>
        </div>
      </section>
    `;
  }

  /* ========================================================================
     VIEW 3: ЖИЗНЕННЫЙ ПУТЬ И КОРНИ РОДА
     ======================================================================== */
  function renderNewspaperSection() {
    const art = ARCHIVE.newspaperArticle;
    if (!art) return '';

    const term = state.highlightTerm;
    const pageCardsHtml = (art.pages || [])
      .map((pg, idx) => {
        const ph = VISIBLE_PHOTOS.find((p) => p.id === Number(pg.photoId));
        if (!ph) return '';
        const dimAttrs = ph.width && ph.height ? ` width="${ph.width}" height="${ph.height}"` : '';
        return `
          <figure class="newspaper-photo-card" style="margin: 0;">
            <div class="newspaper-photo-head">
              <span class="newspaper-photo-badge">${esc(pg.badge)}</span>
              <span class="newspaper-photo-hint">🔍 Нажмите для увеличения</span>
            </div>
            <div class="newspaper-photo-frame" data-newspaper-idx="${idx}" title="Открыть полосу газеты с возможностью увеличения">
              <img src="${esc(ph.file)}" alt="${esc(pg.caption || ph.caption)}" loading="lazy"${dimAttrs} />
            </div>
            <figcaption class="newspaper-photo-foot">
              <span class="newspaper-photo-caption">${esc(pg.caption || ph.caption)}</span>
              <a class="newspaper-orig-link" href="${esc(ph.file)}" target="_blank" rel="noopener" data-no-goto="true">↗ Открыть скан в полном размере</a>
            </figcaption>
          </figure>
        `;
      })
      .join('');

    const fa = art.farewellAddress;
    const faPhoto = fa ? VISIBLE_PHOTOS.find((p) => p.id === Number(fa.photoId)) : null;
    const faHtml = fa
      ? `
        <div class="manuscript-grid" style="margin-bottom: 1.9rem;">
          ${
            faPhoto
              ? `
                <figure class="manuscript-photo-card">
                  <div class="newspaper-photo-head">
                    <span class="newspaper-photo-badge">${esc(fa.badge)}</span>
                    <span class="newspaper-photo-hint">🔍 Нажмите для увеличения</span>
                  </div>
                  <div class="newspaper-photo-frame" data-photo-id="${faPhoto.id}" title="Открыть благодарственный адрес с возможностью увеличения">
                    <img src="${esc(faPhoto.file)}" alt="${esc(faPhoto.caption)}" loading="lazy"${faPhoto.width && faPhoto.height ? ` width="${faPhoto.width}" height="${faPhoto.height}"` : ''} />
                  </div>
                  <figcaption class="newspaper-photo-foot">
                    <span class="newspaper-photo-caption">${esc(faPhoto.caption)}</span>
                    <a class="newspaper-orig-link" href="${esc(faPhoto.file)}" target="_blank" rel="noopener" data-no-goto="true">↗ Открыть скан в полном размере</a>
                  </figcaption>
                </figure>
              `
              : ''
          }
          <div>
            <div class="desk-label" style="margin-bottom: 0.45rem;">Часть I диалога · Обращение подчинённых и коллег (${esc(fa.date)})</div>
            <h3 style="font-size: 1.65rem; margin-bottom: 0.7rem;">${highlightText(fa.title, term)}</h3>
            <div class="manuscript-sheet" style="margin-top: 0;">
              <div class="newspaper-speech-salutation" style="font-size: 1.32rem;">${highlightText(fa.salutation, term)}</div>
              ${(fa.paragraphs || []).map((p) => `<p>${highlightText(p, term)}</p>`).join('')}
              ${fa.wishSalutation ? `<div class="newspaper-speech-salutation" style="font-size: 1.25rem; margin-top: 0.85rem;">${highlightText(fa.wishSalutation, term)}</div>` : ''}
              ${fa.wishText ? `<p>${highlightText(fa.wishText, term)}</p>` : ''}
              ${
                fa.poem
                  ? `<div style="font-family: 'Cormorant Garamond', Georgia, serif; font-size: 1.18rem; font-style: italic; line-height: 1.5; white-space: pre-line; margin: 0.9rem 0; padding-left: 1rem; border-left: 2px solid var(--border-strong);">${highlightText(fa.poem, term)}</div>`
                  : ''
              }
              <div class="newspaper-signature" style="margin-top: 0.65rem;">${highlightText(fa.signature, term)}</div>
            </div>
          </div>
        </div>
      `
      : '';

    return `
      <div class="newspaper-showcase" id="newspaper-2000">
        <div class="section-head" style="margin-bottom: 1.5rem;">
          <span class="hero-kicker">Архивные документы · Прощание с коллективом АЗТМ (август — сентябрь 2000 года)</span>
          <h2>Слово коллектива и ответная речь: «${esc(art.title)}»</h2>
          <p>${esc(art.summary)}</p>
        </div>

        ${faHtml}

        ${fa ? `<div class="desk-label" style="margin-bottom: 0.75rem;">Часть II диалога · Публикация ответной речи в газете «${esc(art.newspaper)}» (${esc(art.date)})</div>` : ''}
        ${pageCardsHtml ? `<div class="newspaper-photos-grid">${pageCardsHtml}</div>` : ''}

        <article class="newspaper-sheet" aria-label="Расшифрованный текст газетной статьи">
          <header class="newspaper-masthead">
            <div>
              <div class="newspaper-brand-title">«${esc(art.newspaper)}»</div>
              <div class="newspaper-brand-sub">${esc(art.publisher)}</div>
            </div>
            <div class="newspaper-issue-meta">${esc(art.date)} · ${esc(art.issue)}</div>
          </header>

          <h3 class="newspaper-article-title">${highlightText(art.title, term)}</h3>
          <div class="newspaper-article-subtitle">Полный извлечённый текст статьи и прощального выступления В. П. Козина</div>

          <div class="newspaper-prose">
            ${(art.intro || []).map((p) => `<p>${highlightText(p, term)}</p>`).join('')}

            <div class="newspaper-speech-box">
              <div class="desk-label" style="margin-bottom: 0.55rem;">Прощальное слово В. П. Козина перед коллективом ВОХР ОАО «АЗТМ»</div>
              <div class="newspaper-speech-salutation">${highlightText(art.speechSalutation, term)}</div>
              ${(art.speechOpening || []).map((p) => `<p>${highlightText(p, term)}</p>`).join('')}

              ${
                art.tributes && art.tributes.length
                  ? `
                    <div class="newspaper-tributes-heading">${highlightText(art.tributesHeading, term)}</div>
                    <div class="newspaper-tributes-list">
                      ${art.tributes
                        .map(
                          (tr) => `
                            <div class="newspaper-tribute-item">
                              <span class="newspaper-tribute-name">${highlightText(tr.name, term)}</span> — ${highlightText(tr.text, term)}
                            </div>
                          `
                        )
                        .join('')}
                    </div>
                  `
                  : ''
              }

              ${(art.speechClosing || []).map((p, i, arr) => `<p${i === arr.length - 1 ? ' style="margin-bottom:0;"' : ''}>${highlightText(p, term)}</p>`).join('')}
            </div>

            <p style="margin-bottom: 0.4rem;">${highlightText(art.outro, term)}</p>
            <div class="newspaper-signature">${esc(art.author)}</div>
          </div>

          <footer class="newspaper-colophon">${esc(art.colophon)}</footer>
        </article>
      </div>
    `;
  }

  function renderManuscriptSection() {
    const ms = ARCHIVE.manuscriptNote;
    if (!ms) return '';

    const term = state.highlightTerm;
    const ph = VISIBLE_PHOTOS.find((p) => p.id === Number(ms.photoId));
    const dimAttrs = ph && ph.width && ph.height ? ` width="${ph.width}" height="${ph.height}"` : '';

    return `
      <div class="manuscript-showcase" id="manuscript-draft">
        <div class="manuscript-grid">
          ${
            ph
              ? `
                <figure class="manuscript-photo-card">
                  <div class="newspaper-photo-head">
                    <span class="newspaper-photo-badge">Подлинный автограф</span>
                    <span class="newspaper-photo-hint">🔍 Нажмите для увеличения</span>
                  </div>
                  <div class="newspaper-photo-frame" data-photo-id="${ph.id}" title="Открыть рукописный листок с возможностью увеличения">
                    <img src="${esc(ph.file)}" alt="${esc(ph.caption)}" loading="lazy"${dimAttrs} />
                  </div>
                  <figcaption class="newspaper-photo-foot">
                    <span class="newspaper-photo-caption">Живой почерк Валерия Петровича на листке из домашнего конспекта</span>
                    <a class="newspaper-orig-link" href="${esc(ph.file)}" target="_blank" rel="noopener" data-no-goto="true">↗ Открыть скан в полном размере</a>
                  </figcaption>
                </figure>
              `
              : ''
          }
          <div>
            <div class="desk-label" style="margin-bottom: 0.45rem;">${esc(ms.kicker)}</div>
            <h3 style="font-size: 1.8rem; margin-bottom: 0.25rem;">${highlightText(ms.title, term)}</h3>
            <div style="font-style: italic; color: var(--accent-gold); font-size: 0.96rem; margin-bottom: 0.85rem;">${esc(ms.subtitle)}</div>
            <p style="color: var(--text-secondary); font-size: 0.95rem; margin-bottom: 0;">${esc(ms.context)}</p>

            <div class="manuscript-sheet">
              ${(ms.paragraphs || []).map((p) => `<p>${highlightText(p, term)}</p>`).join('')}
            </div>

            ${ms.textologyNote ? `<div class="manuscript-textology">${esc(ms.textologyNote)}</div>` : ''}

            <div class="btn-row">
              <button class="btn btn-secondary btn-sm" type="button" data-goto="#work/zhizneopisanie/2">📖 Сравнить с главой III «Жизнеописания» →</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderTimeline() {
    const poem = ARCHIVE.finalPoem;
    const memorialPhoto = getPhoto(94, [91, 75, 48]);

    root.innerHTML = `
      <section class="view-section">
        <div class="section-head">
          <span class="hero-kicker">Биография и родословная (1939–2018)</span>
          <h2>Жизненный путь и семейные корни</h2>
          <p>Соединение документальных данных семейного генеалогического древа Козиных, рукописных набросков, архивной заводской печати и живых воспоминаний самого Валерия Петровича из его «Жизнеописания».</p>
        </div>

        <!-- Семейное древо контекст -->
        <div class="study-card" style="margin-bottom: 2.2rem;">
          <div class="card-badge"><span>Родословная память · По данным семейного архива и «Жизнеописания»</span></div>
          <h3 style="font-size: 1.65rem;">От крестьянской интеллигенции Поволжья — к будущим поколениям</h3>
          <div class="cards-grid-2" style="margin-top: 0.8rem;">
            <div>
              <p><strong>Дед по отцу — Абрам Козин</strong> (с. Старые Костычи / Батраки Сызранского уезда Симбирской губ., ум. ок. 1945): крепкий хозяин, церковный староста и знаток народного врачевания с седой окладистой бородой и тихой, осмысленной речью, читавший дореволюционные издания «Ада» Данте Алигьери и «Истории» В. О. Ключевского.</p>
              <p style="margin-bottom:0;"><strong>Отец — Пётр Абрамович Козин</strong> (12.07.1905, с. Старые Костычи — 03.11.1977, Пензенская обл.): старший лейтенант РККА, заместитель командира отдельной роты связи 2-й истребительной дивизии Брянского фронта, кавалер ордена Отечественной войны II степени. Первый учитель чтения для сына, даривший ему книги в каждый день рождения.</p>
            </div>
            <div>
              <p><strong>Мама — Вера Тимофеевна Ионова</strong> (01.10.1915, г. Камышин Саратовской губ. — 06.06.1985): дочь камышинского жителя Тимофея Ионова, хранительница тепла родного дома. Её лиричные песни у окна и терпеливая нежность привили Валерию Петровичу мягкость сердца и отвращение к грубости. Брат и сестра — <strong>Евгений</strong> и <strong>Маргарита</strong>.</p>
              <p style="margin-bottom:0;"><strong>Супруга — Светлана Мисаковна</strong> (г. Алма-Ата): верная спутница всей его жизни. Вместе с лета 1963 года — 55 лет любви, тепла и согласия; дети, внуки и правнуки.</p>
            </div>
          </div>
        </div>

        ${renderManuscriptSection()}

        <div class="timeline-list">
          ${ARCHIVE.timeline
            .map((item) => {
              const ph = getPhoto(item.photoId, item.fallbackPhotoId);
              return `
                <article class="timeline-item">
                  <div>
                    <div class="timeline-year">${esc(item.year)}</div>
                    <div class="timeline-place">${esc(item.place)}</div>
                    <h3>${esc(item.title)}</h3>
                    <p>${esc(item.text)}</p>
                    ${
                      item.actionLabel && item.actionTarget
                        ? `<div style="margin-top: 0.9rem;">
                            <button class="btn btn-secondary btn-sm" type="button" data-goto="${esc(item.actionTarget)}">${esc(item.actionLabel)}</button>
                          </div>`
                        : ''
                    }
                  </div>
                  ${
                    ph
                      ? `<img class="timeline-thumb" src="${esc(ph.file)}" alt="${esc(ph.caption || 'Архивная фотография')}" ${ph.caption ? `title="${esc(ph.caption)}"` : ''} data-photo-id="${ph.id}" />`
                      : ''
                  }
                </article>
              `;
            })
            .join('')}
        </div>

        ${renderNewspaperSection()}

        <!-- Финальный осенний мемориальный блок -->
        <div class="autumn-memorial">
          <div style="text-align: center;">
            ${
              memorialPhoto
                ? `<img src="${esc(memorialPhoto.file)}" alt="${esc(memorialPhoto.caption || 'Валерий Петрович Козин')}" data-photo-id="${memorialPhoto.id}" />
                  ${memorialPhoto.caption ? `<div class="archival-caption" style="margin-top: 0.6rem;">${esc(memorialPhoto.caption)}</div>` : ''}`
                : ''
            }
          </div>
          <div>
            <div class="desk-label">Прощальный аккорд памятного фильма</div>
            <p style="color: var(--text-secondary); font-size: 0.93rem; margin-top: 0; margin-bottom: 1.2rem;">
              ${esc(poem.note)}
            </p>
            <div class="poem-stanzas">
              ${poem.stanzas.map((st) => `<div>${esc(st)}</div>`).join('')}
            </div>
          </div>
        </div>
      </section>
    `;
  }

  /* ========================================================================
     VIEW 4: ТРАКТАТЫ И ПОЛНОТЕКСТОВЫЙ ПОИСК (SHELF)
     ======================================================================== */
  function performSearch(query) {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const hits = [];
    for (const w of WORKS) {
      w.chapters.forEach((ch, cIdx) => {
        ch.blocks.forEach((b, bIdx) => {
          if (!b.text) return;
          const pos = b.text.toLowerCase().indexOf(q);
          if (pos !== -1) {
            const start = Math.max(0, pos - 90);
            const end = Math.min(b.text.length, pos + q.length + 130);
            let snippet = (start > 0 ? '…' : '') + b.text.slice(start, end) + (end < b.text.length ? '…' : '');
            hits.push({
              workId: w.id,
              workTitle: w.title,
              chapterIdx: cIdx,
              chapterTitle: ch.title,
              blockIdx: bIdx,
              snippet,
            });
          }
        });
      });
    }

    if (ARCHIVE.manuscriptNote) {
      const ms = ARCHIVE.manuscriptNote;
      (ms.paragraphs || []).forEach((txt) => {
        if (!txt) return;
        const pos = txt.toLowerCase().indexOf(q);
        if (pos !== -1) {
          const start = Math.max(0, pos - 90);
          const end = Math.min(txt.length, pos + q.length + 130);
          const snippet = (start > 0 ? '…' : '') + txt.slice(start, end) + (end < txt.length ? '…' : '');
          hits.push({
            gotoHash: '#timeline/manuscript',
            workTitle: 'Рукописный листок из конспекта В. П. Козина',
            chapterTitle: ms.title,
            snippet,
          });
        }
      });
    }

    if (ARCHIVE.readingDiaryNotes && Array.isArray(ARCHIVE.readingDiaryNotes.slips)) {
      ARCHIVE.readingDiaryNotes.slips.forEach((sl) => {
        (sl.entries || []).forEach((en) => {
          const txt = `${en.text || ''}${en.source ? ` (${en.source})` : ''}`;
          if (!txt) return;
          const pos = txt.toLowerCase().indexOf(q);
          if (pos !== -1) {
            const start = Math.max(0, pos - 90);
            const end = Math.min(txt.length, pos + q.length + 130);
            const snippet = (start > 0 ? '…' : '') + txt.slice(start, end) + (end < txt.length ? '…' : '');
            hits.push({
              gotoHash: '#bookshelf/notes',
              workTitle: 'Дневник чтения В. П. Козина (рукописные выписки)',
              chapterTitle: sl.title,
              snippet,
            });
          }
        });
      });
    }

    if (ARCHIVE.newspaperArticle) {
      const art = ARCHIVE.newspaperArticle;
      const fa = art.farewellAddress;
      const npTexts = [
        ...(fa ? [...(fa.paragraphs || []), fa.wishText || '', fa.poem || ''] : []),
        ...(art.intro || []),
        art.speechSalutation || '',
        ...(art.speechOpening || []),
        art.tributesHeading || '',
        ...(art.tributes || []).map((t) => `${t.name} — ${t.text}`),
        ...(art.speechClosing || []),
        art.outro || '',
      ];
      npTexts.forEach((txt) => {
        if (!txt) return;
        const pos = txt.toLowerCase().indexOf(q);
        if (pos !== -1) {
          const start = Math.max(0, pos - 90);
          const end = Math.min(txt.length, pos + q.length + 130);
          const snippet = (start > 0 ? '…' : '') + txt.slice(start, end) + (end < txt.length ? '…' : '');
          hits.push({
            gotoHash: '#timeline/newspaper',
            workTitle: `Газета «${art.newspaper}» (05.09.2000)`,
            chapterTitle: `«${art.title}» (очерк и речь В. П. Козина)`,
            snippet,
          });
        }
      });
    }

    return hits;
  }

  function renderWorksShelf() {
    const categories = ['all', ...Array.from(new Set(WORKS.map((w) => w.category)))];
    const filtered = state.worksCategory === 'all' ? WORKS : WORKS.filter((w) => w.category === state.worksCategory);

    root.innerHTML = `
      <section class="view-section">
        <div class="section-head">
          <span class="hero-kicker">Читальный зал · Авторское наследие</span>
          <h2>Философские трактаты, очерки и письма (9 работ)</h2>
          <p>Полное собрание подлинных текстов Валерия Петровича Козина, очищенное от сторонних книг его библиотеки, выверенное по последним авторским редакциям и дополненное восстановленным из формата <code>.shs</code> трактатом «Отношения».</p>
        </div>

        <!-- Единый том: Полное собрание трудов для скачивания -->
        <div class="collected-edition-banner">
          <div class="collected-edition-info">
            <div class="desk-label" style="margin-bottom: 0.25rem;">Книжное издание для чтения офлайн и печати</div>
            <h3>📚 Полное собрание трудов и «Жизнеописание» одной книгой</h3>
            <p>Все 9 авторских произведений, писем и очерков В. П. Козина под единой обложкой — с титульным листом, интерактивным оглавлением, формулами и векторными схемами.</p>
          </div>
          <div class="collected-edition-actions">
            <a class="dl-btn dl-btn-primary" href="assets/books/kozin-sobranie-trudov.pdf" download="В. П. Козин — Собрание трудов и жизнеописание.pdf" title="Книжная вёрстка А4 с оглавлением и номерами страниц (удобно читать и печатать)">⬇ Скачать PDF</a>
            <a class="dl-btn" href="assets/books/kozin-sobranie-trudov.epub" download="В. П. Козин — Собрание трудов и жизнеописание.epub" title="Электронная книга для Apple Books (iPhone, iPad, Mac), смартфонов и читалок">⬇ EPUB</a>
            <a class="dl-btn" href="assets/books/kozin-sobranie-trudov.docx" download="В. П. Козин — Собрание трудов и жизнеописание.docx" title="Документ Microsoft Word для чтения на любом компьютере">⬇ DOCX</a>
          </div>
        </div>

        <!-- Полнотекстовый поиск по всем 809 абзацам -->
        <div class="search-bar-wrap">
          <div class="desk-label" style="margin-bottom: 0.5rem;">Мгновенный поиск по всем рукописям Валерия Петровича</div>
          <div class="search-input-row">
            <input type="search" id="treatise-search" class="search-input" placeholder="Введите слово или тему: например, внук, самостоянье, совесть, свобода, Алма-Ата, Есенин, наука…" value="${esc(state.searchQuery)}" />
          </div>
          <div id="search-results-container"></div>
        </div>

        <div class="filter-pills">
          ${categories
            .map(
              (cat) => `
            <button class="pill ${state.worksCategory === cat ? 'active' : ''}" data-work-cat="${esc(cat)}">
              ${cat === 'all' ? `Все работы (${WORKS.length})` : esc(cat)}
            </button>
          `
            )
            .join('')}
        </div>

        <div class="cards-grid-2">
          ${filtered
            .map((w) => {
              const dlBase = getWorkDownloadBase(w);
              return `
            <article class="study-card clickable" data-goto="#work/${esc(w.id)}/0">
              <div>
                <div class="card-badge">
                  <span>${esc(w.category)} · папка «${esc(w.folder)}»</span>
                  <span>${esc(w.year)}</span>
                </div>
                <h3 style="font-size: 1.6rem;">${esc(w.title)}</h3>
                <p style="font-weight: 500; color: var(--text-primary); margin-bottom: 0.55rem;">${esc(w.subtitle)}</p>
                <p style="font-size: 0.9rem;">${esc(w.editorialNote)}</p>
                ${
                  w.epigraph
                    ? `<div style="font-style: italic; font-size: 0.88rem; color: var(--text-muted); border-left: 2px solid var(--accent-gold); padding-left: 0.75rem; margin-bottom: 1rem;">
                        ${esc(w.epigraph.text)} — <span>${esc(w.epigraph.author)}</span>
                      </div>`
                    : ''
                }
              </div>
              <div>
                <div class="card-downloads" data-no-goto="true">
                  <span class="dl-label">⬇ Скачать:</span>
                  <a class="dl-chip" href="assets/books/kozin-${esc(w.id)}.pdf" download="${esc(dlBase)}.pdf" title="Скачать «${esc(w.title)}» в формате PDF (книжная вёрстка)">PDF</a>
                  <a class="dl-chip" href="assets/books/kozin-${esc(w.id)}.epub" download="${esc(dlBase)}.epub" title="Скачать «${esc(w.title)}» в формате EPUB (для смартфона и читалки)">EPUB</a>
                  <a class="dl-chip" href="assets/books/kozin-${esc(w.id)}.docx" download="${esc(dlBase)}.docx" title="Скачать «${esc(w.title)}» в формате DOCX (Word)">DOCX</a>
                  ${
                    w.pdfUrl
                      ? `<a class="dl-chip dl-chip-orig" href="${esc(w.pdfUrl)}" target="_blank" rel="noopener" title="Открыть авторский PDF-оригинал">Авторский PDF</a>`
                      : ''
                  }
                </div>
                <div class="card-meta" style="margin-top: 0;">
                  <span>Глав: ${w.chapters.length} · ⏱ ${esc(w.readingTime)}</span>
                  <span style="color: var(--accent-gold); font-weight: 600;">Открыть в читальном зале →</span>
                </div>
              </div>
            </article>
          `;
            })
            .join('')}
        </div>
      </section>
    `;

    document.querySelectorAll('[data-work-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.worksCategory = btn.getAttribute('data-work-cat');
        renderWorksShelf();
      });
    });

    const searchInput = document.getElementById('treatise-search');
    const resultsContainer = document.getElementById('search-results-container');

    function updateSearchUI() {
      const q = searchInput.value;
      state.searchQuery = q;
      if (q.trim().length < 2) {
        resultsContainer.innerHTML = '';
        return;
      }
      const hits = performSearch(q);
      if (!hits.length) {
        resultsContainer.innerHTML = `<div style="margin-top:0.8rem; font-size:0.9rem; color:var(--text-muted);">По запросу «${esc(q)}» совпадений не найдено.</div>`;
        return;
      }
      resultsContainer.innerHTML = `
        <div class="ui-sans" style="margin-top: 0.8rem; font-size: 0.78rem; color: var(--text-muted);">
          Найдено фрагментов: <strong>${hits.length}</strong> (показаны первые ${Math.min(hits.length, 30)})
        </div>
        <div class="search-results-box">
          ${hits
            .slice(0, 30)
            .map(
              (h) => `
            <div class="search-hit" ${h.gotoHash ? `data-hit-goto="${esc(h.gotoHash)}"` : `data-hit-work="${esc(h.workId)}" data-hit-ch="${h.chapterIdx}" data-hit-blk="${h.blockIdx}"`}>
              <div class="search-hit-meta">${esc(h.workTitle)} → ${esc(h.chapterTitle)}</div>
              <div class="search-hit-snippet">${highlightText(h.snippet, q)}</div>
            </div>
          `
            )
            .join('')}
        </div>
      `;

      resultsContainer.querySelectorAll('.search-hit').forEach((el) => {
        el.addEventListener('click', () => {
          state.highlightTerm = q.trim();
          const gotoHash = el.getAttribute('data-hit-goto');
          if (gotoHash) {
            state.scrollBlockIdx = null;
            navigate(gotoHash);
            return;
          }
          state.scrollBlockIdx = parseInt(el.getAttribute('data-hit-blk'), 10);
          const wid = el.getAttribute('data-hit-work');
          const cidx = el.getAttribute('data-hit-ch');
          navigate(`#work/${wid}/${cidx}`);
        });
      });
    }

    searchInput.addEventListener('input', updateSearchUI);
    if (state.searchQuery.trim().length >= 2) updateSearchUI();
  }

  /* ========================================================================
     VIEW 4B: КНИЖНЫЙ ЧИТАЛЬНЫЙ ЗАЛ (READER)
     ======================================================================== */
  function renderReader() {
    const work = WORKS.find((w) => w.id === state.workId) || WORKS[0];
    const chIdx = Math.max(0, Math.min(work.chapters.length - 1, state.chapterIdx));
    const chapter = work.chapters[chIdx];

    saveBookmark(work.id, chIdx);

    let firstParaUsed = false;
    const blocksHtml = chapter.blocks
      .map((b, idx) => {
        if (b.type === 'html') {
          return `<div id="blk-${idx}">${b.html}</div>`;
        }
        if (b.type === 'formula') {
          return `<div id="blk-${idx}" class="formula-block">${highlightText(b.text, state.highlightTerm)}</div>`;
        }
        const cls = !firstParaUsed && b.text.length > 90 ? 'first-para' : '';
        if (cls) firstParaUsed = true;
        return `<p id="blk-${idx}" class="${cls}">${highlightText(b.text, state.highlightTerm)}</p>`;
      })
      .join('');

    const prevCh = chIdx > 0 ? work.chapters[chIdx - 1] : null;
    const nextCh = chIdx < work.chapters.length - 1 ? work.chapters[chIdx + 1] : null;
    const workDlBase = getWorkDownloadBase(work);

    root.innerHTML = `
      <section class="view-section">
        <div class="reader-layout">
          <aside class="reader-sidebar">
            <button class="btn btn-secondary btn-sm" style="width: 100%; justify-content: center;" data-goto="#works">
              ← Ко всем трактатам
            </button>
            <div class="sidebar-downloads">
              <div class="toc-title">Скачать эту работу</div>
              <div class="sidebar-dl-grid">
                <a class="dl-chip" href="assets/books/kozin-${esc(work.id)}.pdf" download="${esc(workDlBase)}.pdf" title="Книжная вёрстка PDF">⬇ PDF</a>
                <a class="dl-chip" href="assets/books/kozin-${esc(work.id)}.epub" download="${esc(workDlBase)}.epub" title="Электронная книга EPUB">⬇ EPUB</a>
                <a class="dl-chip" href="assets/books/kozin-${esc(work.id)}.docx" download="${esc(workDlBase)}.docx" title="Документ Word DOCX">⬇ DOCX</a>
              </div>
              ${
                work.pdfUrl
                  ? `<a class="dl-chip dl-chip-orig" style="width: 100%; justify-content: center; margin-top: 0.42rem;" href="${esc(work.pdfUrl)}" target="_blank" rel="noopener">
                      📄 Авторский оригинал (PDF)
                    </a>`
                  : ''
              }
            </div>
            <div class="toc-title">Оглавление работы (${work.chapters.length})</div>
            <ul class="toc-list">
              ${work.chapters
                .map(
                  (c, i) => `
                <li>
                  <button class="toc-btn ${i === chIdx ? 'active' : ''}" data-ch-jump="${i}">
                    ${esc(c.title)}
                  </button>
                </li>
              `
                )
                .join('')}
            </ul>
          </aside>

          <article class="book-sheet">
            <div class="reader-toolbar">
              <div class="ui-sans" style="font-size: 0.78rem; color: var(--text-muted);">
                ${esc(work.category)} · ${esc(work.year)} · Глава ${chIdx + 1} из ${work.chapters.length}
              </div>
              <div class="font-controls">
                <span class="ui-sans" style="font-size: 0.75rem; color: var(--text-muted); margin-right: 0.3rem;">Шрифт:</span>
                <button class="font-btn" id="font-dec" type="button" title="Уменьшить шрифт">A−</button>
                <button class="font-btn" id="font-reset" type="button" title="Стандартный шрифт">A</button>
                <button class="font-btn" id="font-inc" type="button" title="Увеличить шрифт">A+</button>
              </div>
            </div>

            ${
              chIdx === 0
                ? `<header class="book-header">
                    <h1>${esc(work.title)}</h1>
                    <div class="book-subtitle">${esc(work.subtitle)}</div>
                    <div class="editorial-box">
                      <strong>О рукописи:</strong> ${esc(work.editorialNote)}
                    </div>
                    ${
                      work.epigraph
                        ? `<blockquote class="book-epigraph">
                            ${esc(work.epigraph.text)}
                            <cite>— ${esc(work.epigraph.author)}</cite>
                          </blockquote>`
                        : ''
                    }
                  </header>`
                : `<header class="book-header" style="margin-bottom: 1.2rem;">
                    <div class="ui-sans" style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.25rem;">${esc(work.title)}</div>
                  </header>`
            }

            <div class="book-prose">
              <h2 class="chapter-heading">${esc(chapter.title)}</h2>
              ${
                work.id === 'zhizneopisanie' && (chIdx === 0 || chIdx === 2) && ARCHIVE.manuscriptNote
                  ? (() => {
                      const ms = ARCHIVE.manuscriptNote;
                      const msPh = VISIBLE_PHOTOS.find((p) => p.id === Number(ms.photoId));
                      return `
                        <details class="manuscript-drawer">
                          <summary>✍️ Бумажный автограф из конспекта В. П. Козина: рукописный набросок к этой главе («Позову или не позову, но вдруг оно нахлынет…»)</summary>
                          <div class="manuscript-drawer-body">
                            ${
                              msPh
                                ? `<img class="manuscript-drawer-thumb" src="${esc(msPh.file)}" alt="${esc(msPh.caption)}" title="Нажмите, чтобы увеличить рукописный листок" data-photo-id="${msPh.id}" />`
                                : ''
                            }
                            <div style="font-size: 0.94rem; line-height: 1.7;">
                              <p style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 0.75rem;">
                                Листок из домашнего конспекта, найденный Светланой Мисаковной (не вошёл в компьютерный файл «Жизнеописания»):
                              </p>
                              ${(ms.paragraphs || []).map((p) => `<p style="margin-bottom: 0.75em; text-align: left;">${esc(p)}</p>`).join('')}
                              ${ms.textologyNote ? `<div class="manuscript-textology" style="margin-bottom: 0;">${esc(ms.textologyNote)}</div>` : ''}
                            </div>
                          </div>
                        </details>
                      `;
                    })()
                  : ''
              }
              ${
                work.id === 'zhizneopisanie' && ARCHIVE.readingDiaryNotes && Array.isArray(ARCHIVE.readingDiaryNotes.slips)
                  ? ARCHIVE.readingDiaryNotes.slips
                      .filter((sl) => Array.isArray(sl.chapterIds) && sl.chapterIds.includes(chIdx))
                      .map((sl) => {
                        const slPh = VISIBLE_PHOTOS.find((p) => p.id === Number(sl.photoId));
                        return `
                          <details class="manuscript-drawer">
                            <summary>✍️ Листок из рукописного дневника чтения В. П. Козина к этой главе: ${esc(sl.title)}</summary>
                            <div class="manuscript-drawer-body">
                              ${
                                slPh
                                  ? `<img class="manuscript-drawer-thumb" src="${esc(slPh.file)}" alt="${esc(slPh.caption)}" title="Нажмите, чтобы увеличить рукописный листок" data-photo-id="${slPh.id}" />`
                                  : ''
                              }
                              <div style="font-size: 0.94rem; line-height: 1.68;">
                                <p style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 0.8rem;">${esc(sl.note)}</p>
                                ${(sl.entries || [])
                                  .map(
                                    (en) => `
                                      <div class="diary-entry-block">
                                        <div class="diary-entry-label">${esc(en.label)}</div>
                                        <div class="diary-entry-text">${esc(en.text)}</div>
                                        ${en.source ? `<div class="diary-entry-source">— ${esc(en.source)}</div>` : ''}
                                      </div>
                                    `
                                  )
                                  .join('')}
                              </div>
                            </div>
                          </details>
                        `;
                      })
                      .join('')
                  : ''
              }
              ${blocksHtml}
            </div>

            <nav class="chapter-nav" aria-label="Навигация по главам">
              ${
                prevCh
                  ? `<button class="btn btn-secondary" data-ch-jump="${chIdx - 1}">← ${esc(prevCh.title.slice(0, 42))}${prevCh.title.length > 42 ? '…' : ''}</button>`
                  : `<span></span>`
              }
              ${
                nextCh
                  ? `<button class="btn btn-primary" data-ch-jump="${chIdx + 1}">${esc(nextCh.title.slice(0, 42))}${nextCh.title.length > 42 ? '…' : ''} →</button>`
                  : `<button class="btn btn-secondary" data-goto="#works">Вернуться на полку трактатов →</button>`
              }
            </nav>
          </article>
        </div>
      </section>
    `;

    document.querySelectorAll('[data-ch-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.highlightTerm = '';
        state.scrollBlockIdx = null;
        const targetCh = btn.getAttribute('data-ch-jump');
        navigate(`#work/${work.id}/${targetCh}`);
      });
    });

    document.getElementById('font-dec').addEventListener('click', () => applyFontSize(state.fontSizeRem - 0.08));
    document.getElementById('font-reset').addEventListener('click', () => applyFontSize(1.08));
    document.getElementById('font-inc').addEventListener('click', () => applyFontSize(state.fontSizeRem + 0.08));

    if (state.scrollBlockIdx !== null) {
      const targetEl = document.getElementById(`blk-${state.scrollBlockIdx}`);
      state.scrollBlockIdx = null;
      if (targetEl) {
        setTimeout(() => {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
      }
    }
  }

  /* ========================================================================
     VIEW 5: КНИЖНЫЙ ШКАФ И ЗАВЕТ ВНУКУ
     ======================================================================== */
  function renderReadingDiarySection() {
    const rd = ARCHIVE.readingDiaryNotes;
    if (!rd || !Array.isArray(rd.slips) || !rd.slips.length) return '';

    const term = state.highlightTerm;

    const slipsHtml = rd.slips
      .map((sl, idx) => {
        const ph = VISIBLE_PHOTOS.find((p) => p.id === Number(sl.photoId));
        const dimAttrs = ph && ph.width && ph.height ? ` width="${ph.width}" height="${ph.height}"` : '';
        return `
          <article class="manuscript-grid">
            ${
              ph
                ? `
                  <figure class="manuscript-photo-card">
                    <div class="newspaper-photo-head">
                      <span class="newspaper-photo-badge">${esc(sl.badge)}</span>
                      <span class="newspaper-photo-hint">🔍 Нажмите для увеличения</span>
                    </div>
                    <div class="newspaper-photo-frame" data-diary-idx="${idx}" title="Открыть рукописный листок с возможностью увеличения">
                      <img src="${esc(ph.file)}" alt="${esc(ph.caption)}" loading="lazy"${dimAttrs} />
                    </div>
                    <figcaption class="newspaper-photo-foot">
                      <span class="newspaper-photo-caption">${esc(ph.caption)}</span>
                      <a class="newspaper-orig-link" href="${esc(ph.file)}" target="_blank" rel="noopener" data-no-goto="true">↗ Открыть скан в полном размере</a>
                    </figcaption>
                  </figure>
                `
                : ''
            }
            <div>
              <div class="desk-label" style="margin-bottom: 0.4rem;">${esc(sl.badge)}</div>
              <h3 style="font-size: 1.65rem; margin-bottom: 0.55rem;">${highlightText(sl.title, term)}</h3>
              <p style="color: var(--text-secondary); font-size: 0.94rem; margin-bottom: 0;">${esc(sl.note)}</p>

              <div class="manuscript-sheet">
                ${(sl.entries || [])
                  .map(
                    (en) => `
                      <div class="diary-entry-block">
                        <div class="diary-entry-label">${esc(en.label)}</div>
                        <div class="diary-entry-text">${highlightText(en.text, term)}</div>
                        ${en.source ? `<div class="diary-entry-source">— ${highlightText(en.source, term)}</div>` : ''}
                      </div>
                    `
                  )
                  .join('')}
              </div>

              ${
                sl.linkHash && sl.linkLabel
                  ? `<div class="btn-row">
                      <button class="btn btn-secondary btn-sm" type="button" data-goto="${esc(sl.linkHash)}">${esc(sl.linkLabel)}</button>
                    </div>`
                  : ''
              }
            </div>
          </article>
        `;
      })
      .join('');

    return `
      <div class="diary-notes-showcase" id="diary-notes">
        <div class="section-head" style="margin-bottom: 1.55rem;">
          <span class="hero-kicker">${esc(rd.kicker)}</span>
          <h2>${esc(rd.title)}</h2>
          <p>${esc(rd.lead)}</p>
        </div>
        <div class="diary-slips-stack">
          ${slipsHtml}
        </div>
      </div>
      <div class="ornament-divider">❖ ❖ ❖</div>
    `;
  }

  function renderBookshelf() {
    const bs = ARCHIVE.bookshelf;

    root.innerHTML = `
      <section class="view-section">
        <div class="section-head">
          <span class="hero-kicker">Личная библиотека и выписки</span>
          <h2>Книжный шкаф Валерия Петровича и завет внуку</h2>
          <p>Книги, которые сформировали его душу, произведения, которые он просил обязательно прочитать внука, и его многолетняя записная книжка мудрых мыслей.</p>
        </div>

        <!-- Три книги из Рекомендации.txt -->
        <div class="desk-label">Файл «Рекомендации.txt» (15 сентября 2018 г.) · Три главные книги от деда</div>
        <div class="cards-grid-3" style="margin-bottom: 2.6rem;">
          ${bs.grandson_recommendations
            .map(
              (r) => `
            <article class="study-card" style="border-color: var(--border-strong);">
              <div>
                <div class="card-badge"><span>${esc(r.badge)}</span></div>
                <h3>«${esc(r.title)}»</h3>
                <div style="font-style: italic; color: var(--accent-gold); margin-bottom: 0.7rem;">${esc(r.author)}</div>
                <p style="margin-bottom: 0;">${esc(r.why)}</p>
              </div>
            </article>
          `
            )
            .join('')}
        </div>

        <!-- Папка От деда прочитать -->
        <div class="section-head">
          <h2>Материалы из папки «От деда прочитать»</h2>
          <p>Лекции и учебные материалы по истории религий, философии науки и мировой истории, которые Валерий Петрович отобрал для передачи внуку в 2017–2018 годах.</p>
        </div>
        <div class="cards-grid-2" style="margin-bottom: 2.8rem;">
          ${bs.folder_to_read
            .map(
              (f) => `
            <article class="study-card">
              <div>
                <div class="card-badge"><span>${esc(f.author)}</span></div>
                <h3>${esc(f.title)}</h3>
                <p style="margin-bottom: 0;">${esc(f.note)}</p>
              </div>
            </article>
          `
            )
            .join('')}
        </div>

        <div class="ornament-divider">❖ ❖ ❖</div>

        <!-- Полки его цифровой библиотеки -->
        <div class="section-head">
          <h2>Полки его домашней библиотеки (свыше 150 авторов)</h2>
          <p>На личной флешке Валерия Петровича бережно систематизирована целая библиотека мировой мысли — от Платона, Сенеки и Екклесиаста до Бердяева, Флоренского, Винера, Франкла и Паустовского.</p>
        </div>
        <div class="cards-grid-2" style="margin-bottom: 2.8rem;">
          ${bs.shelves
            .map(
              (s) => `
            <div class="study-card">
              <div>
                <div class="card-badge"><span>Книжная полка</span></div>
                <h3>${esc(s.name)}</h3>
                <p style="margin-bottom: 0;">${esc(s.authors)}</p>
              </div>
            </div>
          `
            )
            .join('')}
        </div>

        <div class="ornament-divider">❖ ❖ ❖</div>

        ${renderReadingDiarySection()}

        <!-- Записная книжка афоризмов -->
        <div class="section-head">
          <h2>Записная книжка изречений и выписок</h2>
          <p>На протяжении многих лет Валерий Петрович вёл файлы <em>«Изречения и афоризмы»</em>, выписывая мысли философов, писателей и священных книг, наиболее созвучные его собственному опыту.</p>
        </div>
        <div class="cards-grid-2">
          ${ARCHIVE.notebookAphorisms
            .map(
              (grp) => `
            <div class="study-card">
              <div>
                <div class="card-badge"><span>Из тетради выписок</span></div>
                <h3 style="margin-bottom: 1rem;">${esc(grp.theme)}</h3>
                <div style="display: flex; flex-direction: column; gap: 0.95rem;">
                  ${grp.items
                    .map(
                      (it) => `
                    <div style="border-left: 2px solid var(--border-strong); padding-left: 0.85rem;">
                      <div style="font-size: 0.94rem; color: var(--text-primary);">«${esc(it.q)}»</div>
                      <div class="ui-sans" style="font-size: 0.75rem; color: var(--text-muted); margin-top: 0.2rem;">— ${esc(it.a)}</div>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </section>
    `;
  }

  /* ========================================================================
     VIEW 6: ФОТОЛЕТОПИСЬ (АРХИВ СНИМКОВ + ПАМЯТНЫЙ ФИЛЬМ)
     ======================================================================== */
  function renderGallery() {
    const allEras = [
      { id: 'all', label: `Все фотографии (${VISIBLE_PHOTOS.length})` },
      { id: 'youth', label: 'Детство и юность' },
      { id: 'service', label: 'Училище и служба' },
      { id: 'young_years', label: '1960–1980-е годы' },
      { id: 'maturity', label: 'Зрелые годы и близкие' },
      { id: 'travels', label: 'Поездки и прогулки' },
    ];
    const eras = allEras.filter(
      (e) => e.id === 'all' || VISIBLE_PHOTOS.some((p) => p.era === e.id)
    );

    if (state.galleryEra !== 'all' && !eras.some((e) => e.id === state.galleryEra)) {
      state.galleryEra = 'all';
    }

    const filtered =
      state.galleryEra === 'all'
        ? VISIBLE_PHOTOS
        : VISIBLE_PHOTOS.filter((p) => p.era === state.galleryEra);

    const galleryLeadCount = `${VISIBLE_PHOTOS.length} ${pluralizeRu(
      VISIBLE_PHOTOS.length,
      'отреставрированная фотография',
      'отреставрированные фотографии',
      'отреставрированных фотографий'
    )}`;

    root.innerHTML = `
      <section class="view-section">
        <div class="section-head">
          <span class="hero-kicker">Семейный фотоархив · 1940-е — 2018</span>
          <h2>Фотолетопись жизни Валерия Петровича</h2>
          <p>${galleryLeadCount} и газетных полос из памятного семейного фильма-слайдшоу, заводской печати и его личных папок <em>«Мы»</em> и <em>«Кордиаль»</em>. Нажмите на любой снимок для полноэкранного просмотра и увеличения (переключение клавишами ← и →).</p>
        </div>

        ${
          window.location.protocol === 'file:'
            ? `<details class="video-drawer" id="local-video-drawer">
                <summary>🎬 Открыть оригинальный памятный видеофильм-слайдшоу («Валерий Петрович Козин.mp4»)</summary>
                <div class="video-player-box">
                  <p class="ui-sans" style="font-size: 0.82rem; color: var(--text-muted); margin: 0.4rem 0 0.9rem;">
                    Проигрывается исходный семейный фильм (13 мин 50 сек) из папки на вашем компьютере.
                  </p>
                  <video id="memorial-video" controls preload="none">
                    <source src="../Валерий Петрович Козин.mp4" type="video/mp4" />
                  </video>
                </div>
              </details>`
            : ''
        }

        <div class="filter-pills">
          ${eras
            .map(
              (e) => `
            <button class="pill ${state.galleryEra === e.id ? 'active' : ''}" data-era="${esc(e.id)}">
              ${esc(e.label)}
            </button>
          `
            )
            .join('')}
        </div>

        <div class="gallery-masonry">
          ${filtered
            .map((p, idx) => {
              const dimAttrs = p.width && p.height ? ` width="${p.width}" height="${p.height}"` : '';
              return `
            <figure class="photo-card" data-filtered-idx="${idx}">
              <img src="${esc(p.file)}" alt="${esc(p.caption || 'Архивная фотография')}" loading="lazy"${dimAttrs} />
              ${p.caption ? `<figcaption class="photo-card-caption">${esc(p.caption)}</figcaption>` : ''}
            </figure>
          `;
            })
            .join('')}
        </div>

        <div class="gallery-archive-note">
          <span aria-hidden="true">❖</span>
          <p>Фотолетопись включает избранную часть снимков — остальные фотографии бережно сохранены отдельно в закрытом семейном архиве и при необходимости могут быть добавлены позднее.</p>
        </div>
      </section>
    `;

    document.querySelectorAll('[data-era]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.galleryEra = btn.getAttribute('data-era');
        renderGallery();
      });
    });

    document.querySelectorAll('[data-filtered-idx]').forEach((card) => {
      card.addEventListener('click', () => {
        const idx = parseInt(card.getAttribute('data-filtered-idx'), 10);
        openLightbox(filtered, idx);
      });
    });

    // Hide video drawer gracefully if deployed online without the 759MB mp4 parent file
    const vid = document.getElementById('memorial-video');
    const drawer = document.getElementById('local-video-drawer');
    if (vid && drawer) {
      const srcEl = vid.querySelector('source');
      if (srcEl) {
        srcEl.addEventListener('error', () => {
          if (window.location.protocol.startsWith('http')) {
            drawer.style.display = 'none';
          }
        });
      }
    }
  }

  /* Global Delegated Click Handlers for data-goto & data-photo-id */
  root.addEventListener('click', (e) => {
    if (e.target.closest('a[download], [data-no-goto]')) {
      return;
    }
    const npEl = e.target.closest('[data-newspaper-idx]');
    if (npEl) {
      const idx = parseInt(npEl.getAttribute('data-newspaper-idx'), 10);
      openNewspaperLightbox(idx);
      return;
    }
    const diaryEl = e.target.closest('[data-diary-idx]');
    if (diaryEl) {
      const idx = parseInt(diaryEl.getAttribute('data-diary-idx'), 10);
      openDiarySlipLightbox(idx);
      return;
    }
    const photoEl = e.target.closest('[data-photo-id]');
    if (photoEl) {
      const pid = parseInt(photoEl.getAttribute('data-photo-id'), 10);
      openSinglePhotoById(pid);
      return;
    }
    const gotoEl = e.target.closest('[data-goto]');
    if (gotoEl) {
      state.highlightTerm = '';
      state.scrollBlockIdx = null;
      navigate(gotoEl.getAttribute('data-goto'));
    }
  });

  function render() {
    if (state.route === 'home') renderHome();
    else if (state.route === 'portrait') renderPortrait();
    else if (state.route === 'timeline') renderTimeline();
    else if (state.route === 'works') renderWorksShelf();
    else if (state.route === 'reader') renderReader();
    else if (state.route === 'bookshelf') renderBookshelf();
    else if (state.route === 'gallery') renderGallery();
    else renderHome();
  }

  /* Initialize */
  const galleryNavBtn = document.querySelector('.nav-link[data-route="gallery"]');
  if (galleryNavBtn) {
    galleryNavBtn.textContent = `Фотолетопись (${VISIBLE_PHOTOS.length})`;
  }
  applyTheme(state.theme);
  applyFontSize(state.fontSizeRem);
  handleHash();
})();
