// Smart Bulk-Archive Rhythm Tracker + Quick Past Archive Wall Modal for MyShelf Web.
// Keeps normal 1-tap "Watched (Today)" effortless while protecting heatmaps from bulk past-film logging.

export const DEFAULT_RHYTHM_WINDOW_MS = 15 * 60 * 1000;
export const DEFAULT_FILM_THRESHOLD = 4;
export const DEFAULT_DATELESS_THRESHOLD = 2;

export function createBulkArchiveTracker({
  windowMs = DEFAULT_RHYTHM_WINDOW_MS,
  filmThreshold = DEFAULT_FILM_THRESHOLD,
  datelessThreshold = DEFAULT_DATELESS_THRESHOLD,
} = {}) {
  let archiveMode = false;
  let promptDismissed = false;
  let promptActive = false;
  let datelessSwitches = 0;
  let sessionToday = [];

  function prune(now = Date.now()) {
    sessionToday = sessionToday.filter(item => (now - item.at) <= windowMs);
  }

  return {
    isActive: () => archiveMode,
    isPromptActive: () => promptActive && !archiveMode && !promptDismissed,
    pendingCount: (now = Date.now()) => {
      prune(now);
      return sessionToday.length;
    },
    pendingKeys: (now = Date.now()) => {
      prune(now);
      return sessionToday.map(x => x.key);
    },
    recordWatchedToday(key, title = '', now = Date.now()) {
      prune(now);
      if (archiveMode) return { shouldPrompt: false, count: 0 };
      const idx = sessionToday.findIndex(x => x.key === key);
      if (idx >= 0) sessionToday[idx] = { key, title, at: now };
      else sessionToday.push({ key, title, at: now });
      if (!promptDismissed && (sessionToday.length >= filmThreshold || datelessSwitches >= datelessThreshold)) {
        promptActive = true;
      }
      return { shouldPrompt: promptActive, count: sessionToday.length };
    },
    recordDatelessSwitch(key, now = Date.now()) {
      prune(now);
      sessionToday = sessionToday.filter(x => x.key !== key);
      datelessSwitches += 1;
      if (!archiveMode && !promptDismissed && datelessSwitches >= datelessThreshold) {
        promptActive = true;
      }
      return { shouldPrompt: promptActive, count: sessionToday.length, datelessSwitches };
    },
    activateArchiveMode(now = Date.now()) {
      prune(now);
      const toConvert = sessionToday.slice();
      sessionToday = [];
      archiveMode = true;
      promptActive = false;
      return toConvert;
    },
    exitArchiveMode() {
      archiveMode = false;
      promptActive = false;
    },
    dismissPrompt() {
      promptDismissed = true;
      promptActive = false;
    },
    reset() {
      archiveMode = false;
      promptDismissed = false;
      promptActive = false;
      datelessSwitches = 0;
      sessionToday = [];
    },
  };
}

const WALL_PRESETS = [
  { id: 'top_rated', labelKey: 'archiveWallTopRated', path: 'discover/movie?sort_by=vote_average.desc&vote_count.gte=1000' },
  { id: 'popular', labelKey: 'archiveWallPopular', path: 'trending/movie/week?' },
  { id: 'scifi', labelKey: 'archiveWallSciFi', path: 'discover/movie?sort_by=popularity.desc&vote_count.gte=250&with_genres=878' },
  { id: 'thriller', labelKey: 'archiveWallThriller', path: 'discover/movie?sort_by=popularity.desc&vote_count.gte=250&with_genres=53' },
  { id: 'drama', labelKey: 'archiveWallDrama', path: 'discover/movie?sort_by=popularity.desc&vote_count.gte=250&with_genres=18' },
  { id: 'animation', labelKey: 'archiveWallAnimation', path: 'discover/movie?sort_by=popularity.desc&vote_count.gte=250&with_genres=16' },
];

export function createArchiveWall({
  state,
  store,
  t,
  e,
  image,
  api,
  toast,
  queueSync,
  render,
  invalidateRecommendations,
  setGuestMode,
  displayMovieTitle,
  catalogLangKey,
  catalogLangParam,
}) {
  let bound = false;
  let preset = 'top_rated';
  let query = '';
  let items = [];
  let page = 1;
  let totalPages = 1;
  let loading = false;
  let saving = false;
  let reqSeq = 0;
  let searchTimer = null;
  let existingWatched = new Set();
  const selected = new Map(); // tmdbId -> movie object

  function dialogEl() {
    return document.getElementById('archive-wall-dialog');
  }

  function bindDialogOnce() {
    const dlg = dialogEl();
    if (!dlg || bound) return;
    bound = true;
    // Safari fallback for <dialog closedby="any"> using pointerdown+pointerup outside bounds.
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = ev => {
        const r = dlg.getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      dlg.addEventListener('pointerdown', ev => { pressedOutside = isOutside(ev); });
      dlg.addEventListener('pointerup', ev => { if (pressedOutside && isOutside(ev)) dlg.close(); });
    }
    dlg.addEventListener('click', async ev => {
      const closeBtn = ev.target.closest('[data-aw-close]');
      if (closeBtn) { dlg.close(); return; }
      const presetBtn = ev.target.closest('[data-aw-preset]');
      if (presetBtn) {
        const next = presetBtn.dataset.awPreset;
        if (next && next !== preset) {
          preset = next;
          query = '';
          const inp = dlg.querySelector('[data-aw-search]');
          if (inp) inp.value = '';
          page = 1;
          await loadPage(1, false);
        }
        return;
      }
      const cardBtn = ev.target.closest('[data-aw-pick]');
      if (cardBtn && !cardBtn.disabled) {
        const id = Number(cardBtn.dataset.awPick);
        if (!Number.isInteger(id) || id < 1 || existingWatched.has(id)) return;
        if (selected.has(id)) {
          selected.delete(id);
        } else {
          const found = items.find(m => m.id === id);
          if (found) selected.set(id, found);
        }
        const isSel = selected.has(id);
        cardBtn.classList.toggle('is-selected', isSel);
        cardBtn.setAttribute('aria-pressed', String(isSel));
        const badgeEl = cardBtn.querySelector('.aw-badge');
        if (badgeEl) badgeEl.textContent = isSel ? '✓' : '+';
        updateFooter();
        return;
      }
      if (ev.target.closest('[data-aw-more]')) {
        if (!loading && page < totalPages) await loadPage(page + 1, true);
        return;
      }
      if (ev.target.closest('[data-aw-clear]')) {
        selected.clear();
        dlg.querySelectorAll('[data-aw-pick].is-selected').forEach(b => {
          b.classList.remove('is-selected');
          b.setAttribute('aria-pressed', 'false');
          const badgeEl = b.querySelector('.aw-badge');
          if (badgeEl) badgeEl.textContent = '+';
        });
        updateFooter();
        return;
      }
      if (ev.target.closest('[data-aw-save]')) {
        await commitSelected();
      }
    });
    dlg.addEventListener('input', ev => {
      const inp = ev.target.closest('[data-aw-search]');
      if (!inp) return;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        query = inp.value.trim();
        page = 1;
        loadPage(1, false);
      }, 280);
    });
  }

  function updateFooter() {
    const dlg = dialogEl();
    if (!dlg) return;
    const n = selected.size;
    const countEl = dlg.querySelector('[data-aw-count]');
    const saveBtn = dlg.querySelector('[data-aw-save]');
    const clearBtn = dlg.querySelector('[data-aw-clear]');
    if (countEl) countEl.textContent = t('archiveWallSelectedCount').replace('{count}', String(n));
    if (saveBtn) {
      saveBtn.disabled = saving || n === 0;
      saveBtn.textContent = saving
        ? t('saving')
        : (n > 0
            ? t('archiveWallSaveBtn').replace('{count}', String(n))
            : t('archiveWallSaveEmpty'));
    }
    if (clearBtn) clearBtn.hidden = n === 0;
  }

  function renderChips() {
    const dlg = dialogEl();
    if (!dlg) return;
    const wrap = dlg.querySelector('[data-aw-chips]');
    if (!wrap) return;
    wrap.innerHTML = WALL_PRESETS.map(p =>
      `<button type="button" class="aw-chip ${!query && preset === p.id ? 'is-active' : ''}" data-aw-preset="${p.id}" aria-pressed="${!query && preset === p.id}">${e(t(p.labelKey))}</button>`
    ).join('');
  }

  function renderGrid() {
    const dlg = dialogEl();
    if (!dlg) return;
    const grid = dlg.querySelector('[data-aw-grid]');
    const moreWrap = dlg.querySelector('[data-aw-more-wrap]');
    if (!grid) return;
    if (loading && !items.length) {
      grid.innerHTML = `<div class="aw-status"><span class="spinner"></span> ${e(t('loading'))}</div>`;
      if (moreWrap) moreWrap.hidden = true;
      return;
    }
    if (!items.length) {
      grid.innerHTML = `<div class="aw-status">${e(t('noResults'))}</div>`;
      if (moreWrap) moreWrap.hidden = true;
      return;
    }
    grid.innerHTML = items.map(m => {
      const title = displayMovieTitle(m, m.title || ('TMDB #' + m.id), { mode: state.titleMode });
      const year = (m.release_date || '').slice(0, 4);
      const poster = image(m.poster_path, 'w342');
      const already = existingWatched.has(m.id);
      const isSel = !already && selected.has(m.id);
      return `<button type="button" class="aw-card ${already ? 'is-already' : ''} ${isSel ? 'is-selected' : ''}" data-aw-pick="${m.id}" aria-pressed="${already || isSel}" ${already ? 'disabled' : ''}>` +
        `<div class="aw-poster">` +
          (poster ? `<img src="${poster}" alt="" loading="lazy">` : `<span class="poster-fallback">${e(title)}</span>`) +
          `<span class="aw-badge" aria-hidden="true">${already ? '✓' : (isSel ? '✓' : '+')}</span>` +
          (already ? `<span class="aw-already-pill">${e(t('archiveWallAlreadyWatched'))}</span>` : '') +
        `</div>` +
        `<span class="aw-title">${e(title)}</span>` +
        (year ? `<span class="aw-year">${e(year)}</span>` : '') +
      `</button>`;
    }).join('');
    if (moreWrap) {
      moreWrap.hidden = loading || page >= totalPages;
    }
  }

  async function loadPage(nextPage, append) {
    const seq = ++reqSeq;
    loading = true;
    renderChips();
    if (!append) {
      items = [];
      renderGrid();
    }
    const langParam = catalogLangParam ? catalogLangParam() : (state.lang === 'tr' ? 'tr-TR' : 'en-US');
    const rawPath = query
      ? `search/movie?query=${encodeURIComponent(query)}`
      : (WALL_PRESETS.find(p => p.id === preset) || WALL_PRESETS[0]).path;
    const sep = (rawPath.endsWith('?') || rawPath.endsWith('&')) ? '' : '&';
    const base = `catalog/${rawPath}${sep}language=${encodeURIComponent(langParam)}&page=${nextPage}`;
    try {
      const data = await api(base);
      if (seq !== reqSeq) return;
      const incoming = (data?.results || []).filter(m => !m?.adult && Number.isInteger(m?.id) && m.id > 0);
      if (append) {
        const seen = new Set(items.map(x => x.id));
        for (const m of incoming) if (!seen.has(m.id)) { seen.add(m.id); items.push(m); }
      } else {
        items = incoming;
      }
      page = nextPage;
      totalPages = Math.min(Number(data?.total_pages) || 1, 10);
    } catch {
      if (seq !== reqSeq) return;
      if (!append) items = [];
      toast(t('genericError'));
    } finally {
      if (seq === reqSeq) {
        loading = false;
        renderGrid();
        updateFooter();
      }
    }
  }

  async function commitSelected() {
    if (saving || selected.size === 0) return;
    saving = true;
    updateFooter();
    const owner = state.owner;
    const batch = [...selected.values()];
    try {
      if (owner === 'guest') setGuestMode(true);
      const work = await store.read(owner);
      let addedCount = 0;
      for (const m of batch) {
        const key = 'tmdb:' + m.id;
        const cur = work.entries?.[key];
        const isActive = cur && !cur.data?.deleted_at;
        if (isActive && cur.data?.status === 'Watched') continue;
        if (!isActive) await store.add(owner, m.id);
        await store.edit(owner, key, { status: 'Watched', watched_date: null });
        const catKey = catalogLangKey ? catalogLangKey() : state.lang;
        await store.cacheMetadata(catKey + ':' + m.id, {
          id: m.id,
          title: m.title,
          original_title: m.original_title,
          original_language: m.original_language,
          release_date: m.release_date,
          poster_path: m.poster_path,
          backdrop_path: m.backdrop_path,
          vote_average: m.vote_average,
          genre_ids: m.genre_ids,
        }).catch(() => {});
        addedCount++;
      }
      selected.clear();
      invalidateRecommendations(owner);
      dialogEl()?.close();
      queueSync();
      toast(t('archiveWallDoneToast').replace('{count}', String(addedCount)));
      await render();
    } catch {
      toast(t('genericError'));
    } finally {
      saving = false;
      updateFooter();
    }
  }

  async function open() {
    bindDialogOnce();
    const dlg = dialogEl();
    if (!dlg) return;
    selected.clear();
    query = '';
    preset = 'top_rated';
    page = 1;
    const work = await store.read(state.owner);
    existingWatched = new Set();
    for (const entry of Object.values(work.entries || {})) {
      if (!entry?.data || entry.data.deleted_at || entry.data.status !== 'Watched') continue;
      if (entry.key?.startsWith('tmdb:')) {
        const id = Number(entry.key.slice(5));
        if (Number.isInteger(id)) existingWatched.add(id);
      }
    }
    const titleEl = dlg.querySelector('#archive-wall-title');
    const eyEl = dlg.querySelector('[data-aw-eyebrow]');
    const subEl = dlg.querySelector('[data-aw-sub]');
    const inp = dlg.querySelector('[data-aw-search]');
    const moreBtn = dlg.querySelector('[data-aw-more]');
    const clearBtn = dlg.querySelector('[data-aw-clear]');
    if (eyEl) eyEl.textContent = t('archiveWallEyebrow');
    if (titleEl) titleEl.textContent = t('archiveWallTitle');
    if (subEl) subEl.textContent = t('archiveWallSub');
    if (inp) { inp.value = ''; inp.placeholder = t('archiveWallSearchPh'); }
    if (moreBtn) moreBtn.textContent = t('loadMore');
    if (clearBtn) clearBtn.textContent = t('archiveWallClearBtn');
    updateFooter();
    if (!dlg.open) dlg.showModal();
    await loadPage(1, false);
  }

  return { open };
}
