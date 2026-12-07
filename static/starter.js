/* Full-screen Starter Film Picker (/starter) */
(() => {
    'use strict';

    function initStarterPicker() {
        const root = document.getElementById('starter-picker');
        if (!root || root.dataset.starterBound === '1') return;
        root.dataset.starterBound = '1';

        const grid = root.querySelector('[data-starter-grid]');
        const tablist = root.querySelector('[data-starter-tablist]');
        const tabs = Array.from(root.querySelectorAll('[data-starter-tab]'));
        const searchInput = root.querySelector('[data-starter-search]');
        const searchClear = root.querySelector('[data-starter-search-clear]');
        const searchForm = root.querySelector('[data-starter-search-form]');
        const noteEl = root.querySelector('[data-starter-note]');
        const moreWrap = root.querySelector('[data-starter-more-wrap]');
        const moreBtn = root.querySelector('[data-starter-more]');
        const thumbsEl = root.querySelector('[data-starter-thumbs]');
        const countEl = root.querySelector('[data-starter-count]');
        const hintEl = root.querySelector('[data-starter-hint]');
        const saveBtn = root.querySelector('[data-starter-save]');
        const skipBtns = Array.from(root.querySelectorAll('[data-starter-skip]'));

        const txt = {
            watched: root.dataset.txtWatched || 'Watched',
            watchlist: root.dataset.txtWatchlist || 'Watchlist',
            watchedShort: root.dataset.txtWatchedShort || 'watched',
            watchlistShort: root.dataset.txtWatchlistShort || 'watchlist',
            addWatchlist: root.dataset.txtAddWatchlist || 'Add to watchlist',
            removeWatchlist: root.dataset.txtRemoveWatchlist || 'Remove from watchlist',
            emptyHint: root.dataset.txtEmptyHint || '',
            goCta: root.dataset.txtGoCta || 'Go to my library ({n}) →',
            saving: root.dataset.txtSaving || 'Saving…',
            noResults: root.dataset.txtNoResults || 'No films found.',
            loadError: root.dataset.txtLoadError || 'Could not load films.',
            offline: root.dataset.txtOffline || '',
        };
        const isTr = (root.dataset.lang || document.documentElement.lang) === 'tr';

        let activeTab = root.dataset.initialTab || 'popular';
        let activeQuery = '';
        let currentPage = 1;
        let hasMore = false;
        let reqSeq = 0;
        let searchTimer = 0;
        let saving = false;

        // Map<tmdb_id, { tmdb_id, title, year, poster_url, genre, score_percent, status }>
        const selected = new Map();
        const filmIndex = new Map();

        const csrfToken = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
        const fetcher = (url, opts) => (window.MovieListHTTP?.fetch || window.fetch.bind(window))(url, opts);

        function esc(str) {
            return String(str ?? '').replace(/[&<>"']/g, c => ({
                '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
            }[c]));
        }

        function setNote(message, isError = false) {
            if (!noteEl) return;
            if (!message) {
                noteEl.hidden = true;
                noteEl.textContent = '';
                noteEl.classList.remove('is-error');
                return;
            }
            noteEl.textContent = message;
            noteEl.classList.toggle('is-error', isError);
            noteEl.hidden = false;
        }

        function renderSkeletons(count = 12) {
            grid.setAttribute('aria-busy', 'true');
            grid.innerHTML = Array.from({ length: count }, () => '<div class="starter-skeleton" aria-hidden="true"></div>').join('');
        }

        function cardHtml(movie) {
            const tid = movie.tmdb_id;
            const pick = selected.get(tid);
            const status = pick ? pick.status : '';
            const isWatched = status === 'Watched';
            const isWatchlist = status === 'Watchlist';
            const cls = `starter-card${isWatched ? ' is-watched' : ''}${isWatchlist ? ' is-watchlist' : ''}`;
            const posterHtml = movie.poster_url
                ? `<img class="starter-poster" src="${esc(movie.poster_url)}" alt="" width="160" height="240" loading="lazy" decoding="async" draggable="false">`
                : `<div class="starter-poster starter-poster-empty" aria-hidden="true">◈</div>`;
            const badgeText = isWatched ? `✓ ${esc(txt.watched)}` : isWatchlist ? esc(txt.watchlist) : '';
            const scoreHtml = movie.score_percent != null
                ? `<span class="starter-score" aria-hidden="true">${movie.score_percent}%</span>`
                : '';

            return `<article class="${cls}" data-starter-card="${tid}">
                <div class="starter-poster-box">
                    ${posterHtml}
                    ${scoreHtml}
                    <span class="starter-state-badge" data-starter-badge${badgeText ? '' : ' hidden'}>${badgeText}</span>
                    <button type="button"
                            class="starter-watchlist-btn${isWatchlist ? ' is-active' : ''}"
                            data-starter-watchlist="${tid}"
                            aria-pressed="${isWatchlist ? 'true' : 'false'}"
                            aria-label="${esc((isWatchlist ? txt.removeWatchlist : txt.addWatchlist) + ' — ' + movie.title)}"
                            title="${esc(isWatchlist ? txt.removeWatchlist : txt.addWatchlist)}">
                        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 1.8"/>
                        </svg>
                    </button>
                </div>
                <button type="button"
                        class="starter-card-main"
                        data-starter-toggle="${tid}"
                        aria-pressed="${isWatched ? 'true' : 'false'}">
                    <span class="starter-card-title">${esc(movie.title)}</span>
                    <span class="starter-card-year">${esc(movie.year || '')}</span>
                </button>
            </article>`;
        }

        function syncCardVisual(tid) {
            const card = grid.querySelector(`[data-starter-card="${tid}"]`);
            if (!card) return;
            const pick = selected.get(tid);
            const status = pick ? pick.status : '';
            const isWatched = status === 'Watched';
            const isWatchlist = status === 'Watchlist';
            card.classList.toggle('is-watched', isWatched);
            card.classList.toggle('is-watchlist', isWatchlist);
            const mainBtn = card.querySelector('[data-starter-toggle]');
            if (mainBtn) mainBtn.setAttribute('aria-pressed', String(isWatched));
            const wlBtn = card.querySelector('[data-starter-watchlist]');
            if (wlBtn) {
                wlBtn.classList.toggle('is-active', isWatchlist);
                wlBtn.setAttribute('aria-pressed', String(isWatchlist));
                const movie = filmIndex.get(tid);
                const title = movie?.title || '';
                const lbl = isWatchlist ? txt.removeWatchlist : txt.addWatchlist;
                wlBtn.setAttribute('aria-label', `${lbl} — ${title}`);
                wlBtn.title = lbl;
            }
            const badge = card.querySelector('[data-starter-badge]');
            if (badge) {
                if (isWatched) {
                    badge.textContent = `✓ ${txt.watched}`;
                    badge.hidden = false;
                } else if (isWatchlist) {
                    badge.textContent = txt.watchlist;
                    badge.hidden = false;
                } else {
                    badge.textContent = '';
                    badge.hidden = true;
                }
            }
        }

        function updateDock() {
            let watched = 0;
            let watchlist = 0;
            const pickedList = Array.from(selected.values());
            for (const item of pickedList) {
                if (item.status === 'Watched') watched += 1;
                else if (item.status === 'Watchlist') watchlist += 1;
            }
            const total = watched + watchlist;

            if (thumbsEl) {
                const thumbs = pickedList.filter(p => p.poster_url).slice(-4);
                thumbsEl.innerHTML = thumbs
                    .map(p => `<img src="${esc(p.poster_url)}" alt="" width="28" height="42" decoding="async">`)
                    .join('');
            }

            const tt = (enStr, vals) => (window.MovieListI18n ? window.MovieListI18n.t(enStr, vals) : enStr);
            if (total === 0) {
                if (countEl) countEl.textContent = tt('No films selected yet');
                if (hintEl) hintEl.textContent = txt.emptyHint;
                if (saveBtn) {
                    saveBtn.disabled = true;
                    saveBtn.textContent = tt('Go to my library →');
                }
            } else {
                const parts = [];
                if (watched) parts.push(`${watched} ${txt.watchedShort}`);
                if (watchlist) parts.push(`${watchlist} ${txt.watchlistShort}`);
                if (countEl) countEl.textContent = parts.join(' · ');
                if (hintEl) {
                    hintEl.textContent = total < 3
                        ? tt('Great start! Add a few more or head straight to your shelf.')
                        : tt('Awesome! Your 3D shelf and For You picks are ready to shine.');
                }
                if (saveBtn && !saving) {
                    saveBtn.disabled = false;
                    saveBtn.textContent = txt.goCta.replace('{n}', String(total));
                }
            }
        }

        function setSelection(tid, nextStatus) {
            const movie = filmIndex.get(tid);
            if (!movie) return;
            if (!nextStatus) {
                selected.delete(tid);
            } else {
                selected.set(tid, {
                    tmdb_id: tid,
                    title: movie.title,
                    year: movie.year ?? null,
                    poster_url: movie.poster_url || null,
                    genre: movie.genre || null,
                    score_percent: movie.score_percent ?? null,
                    status: nextStatus,
                });
            }
            syncCardVisual(tid);
            updateDock();
        }

        async function loadFilms({ page = 1, append = false } = {}) {
            const mySeq = ++reqSeq;
            if (!append) {
                renderSkeletons(12);
                if (moreWrap) moreWrap.hidden = true;
            } else if (moreBtn) {
                moreBtn.disabled = true;
            }
            setNote('');

            const params = new URLSearchParams({
                tab: activeTab,
                page: String(page),
            });
            if (activeQuery) params.set('q', activeQuery);

            try {
                const res = await fetcher(`/api/starter/films?${params.toString()}`, {
                    headers: { 'Accept': 'application/json' },
                });
                if (mySeq !== reqSeq) return;
                if (!res.ok) throw new Error('load_failed');
                const data = await res.json();
                if (mySeq !== reqSeq) return;

                const movies = Array.isArray(data.movies) ? data.movies : [];
                currentPage = data.page || page;
                hasMore = Boolean(data.has_more);

                for (const m of movies) {
                    filmIndex.set(m.tmdb_id, m);
                    if (m.library_status && !selected.has(m.tmdb_id)) {
                        selected.set(m.tmdb_id, {
                            tmdb_id: m.tmdb_id,
                            title: m.title,
                            year: m.year ?? null,
                            poster_url: m.poster_url || null,
                            genre: m.genre || null,
                            score_percent: m.score_percent ?? null,
                            status: m.library_status,
                        });
                    }
                }

                if (data.fallback && txt.offline) {
                    setNote(txt.offline, false);
                }

                if (!append && movies.length === 0) {
                    grid.innerHTML = `<div class="starter-empty"><p>${esc(txt.noResults)}</p></div>`;
                } else if (append) {
                    const seen = new Set(Array.from(grid.querySelectorAll('[data-starter-card]')).map(el => Number(el.dataset.starterCard)));
                    const fresh = movies.filter(m => !seen.has(m.tmdb_id));
                    grid.insertAdjacentHTML('beforeend', fresh.map(cardHtml).join(''));
                } else {
                    grid.innerHTML = movies.map(cardHtml).join('');
                }
                grid.setAttribute('aria-busy', 'false');
                if (moreWrap) moreWrap.hidden = !hasMore;
                if (moreBtn) moreBtn.disabled = false;
                updateDock();
            } catch (_) {
                if (mySeq !== reqSeq) return;
                grid.setAttribute('aria-busy', 'false');
                if (!append) {
                    grid.innerHTML = `<div class="starter-empty"><p>${esc(txt.loadError)}</p></div>`;
                }
                if (moreBtn) moreBtn.disabled = false;
            }
        }

        function selectTab(nextTab, focusTab = false) {
            activeTab = nextTab;
            activeQuery = '';
            if (searchInput) searchInput.value = '';
            if (searchClear) searchClear.hidden = true;
            tabs.forEach(btn => {
                const on = btn.dataset.starterTab === nextTab;
                btn.setAttribute('aria-selected', String(on));
                btn.tabIndex = on ? 0 : -1;
                if (on) {
                    if (focusTab) btn.focus();
                    btn.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
                }
            });
            loadFilms({ page: 1, append: false });
        }

        tabs.forEach((btn, idx) => {
            btn.addEventListener('click', () => selectTab(btn.dataset.starterTab, false));
            btn.addEventListener('keydown', ev => {
                if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
                    ev.preventDefault();
                    const nextIdx = (idx + (ev.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
                    tabs[nextIdx].focus();
                } else if (ev.key === 'Home') {
                    ev.preventDefault();
                    tabs[0].focus();
                } else if (ev.key === 'End') {
                    ev.preventDefault();
                    tabs[tabs.length - 1].focus();
                } else if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    selectTab(btn.dataset.starterTab, true);
                }
            });
        });

        grid.addEventListener('click', ev => {
            const wlBtn = ev.target.closest('[data-starter-watchlist]');
            if (wlBtn) {
                ev.stopPropagation();
                const tid = Number(wlBtn.dataset.starterWatchlist);
                const cur = selected.get(tid)?.status;
                setSelection(tid, cur === 'Watchlist' ? '' : 'Watchlist');
                return;
            }
            const mainBtn = ev.target.closest('[data-starter-toggle]');
            const card = ev.target.closest('[data-starter-card]');
            const tid = Number(mainBtn?.dataset.starterToggle || card?.dataset.starterCard);
            if (!tid) return;
            const cur = selected.get(tid)?.status;
            setSelection(tid, cur === 'Watched' ? '' : 'Watched');
        });

        searchForm?.addEventListener('submit', ev => {
            ev.preventDefault();
            clearTimeout(searchTimer);
            activeQuery = (searchInput?.value || '').trim();
            if (searchClear) searchClear.hidden = !activeQuery;
            loadFilms({ page: 1, append: false });
        });

        searchInput?.addEventListener('input', () => {
            const val = searchInput.value.trim();
            if (searchClear) searchClear.hidden = !val;
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                if (val === activeQuery) return;
                activeQuery = val;
                loadFilms({ page: 1, append: false });
            }, 260);
        });

        searchClear?.addEventListener('click', () => {
            if (!searchInput) return;
            searchInput.value = '';
            searchClear.hidden = true;
            activeQuery = '';
            searchInput.focus();
            loadFilms({ page: 1, append: false });
        });

        moreBtn?.addEventListener('click', () => {
            if (hasMore) loadFilms({ page: currentPage + 1, append: true });
        });

        saveBtn?.addEventListener('click', async () => {
            if (saving || selected.size === 0) return;
            saving = true;
            saveBtn.disabled = true;
            saveBtn.textContent = txt.saving;
            try {
                const res = await fetcher('/api/starter/save', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'X-CSRF-Token': csrfToken(),
                    },
                    body: JSON.stringify({ items: Array.from(selected.values()) }),
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.ok) {
                    location.assign(data.next || '/');
                    return;
                }
                setNote(data.error || txt.loadError, true);
            } catch (_) {
                setNote(txt.loadError, true);
            } finally {
                saving = false;
                updateDock();
            }
        });

        skipBtns.forEach(btn => {
            btn.addEventListener('click', async () => {
                btn.disabled = true;
                let nextDest = '/';
                try {
                    const res = await fetcher('/api/starter/skip', {
                        method: 'POST',
                        headers: {
                            'Accept': 'application/json',
                            'X-CSRF-Token': csrfToken(),
                        },
                    });
                    const data = await res.json().catch(() => ({}));
                    if (data && typeof data.next === 'string' && data.next.startsWith('/')) {
                        nextDest = data.next;
                    }
                } catch (_) {}
                location.assign(nextDest);
            });
        });

        updateDock();
        loadFilms({ page: 1, append: false });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initStarterPicker);
    } else {
        initStarterPicker();
    }
})();
